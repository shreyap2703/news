"""Scheduled, opt-in briefing delivery and signed unsubscribe links."""

import argparse
import hashlib
import hmac
import html
import logging
import os
import re
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urlparse
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests

from .recommendations import NoInterestsError, recommend

logger = logging.getLogger(__name__)
TIMEOUT = 15
PAGE_SIZE = 500
DUE_WINDOW_MINUTES = 15


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise ValueError(f"{name} must be configured.")
    return value


def _https_origin(name: str) -> str:
    value = _required(name).rstrip("/")
    parsed = urlparse(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment
            or parsed.hostname in {"localhost", "127.0.0.1", "::1"}):
        raise ValueError(f"{name} must be a public HTTPS origin without a path.")
    return value


@dataclass(frozen=True)
class SupabaseConfig:
    url: str
    key: str


def supabase_config() -> SupabaseConfig:
    return SupabaseConfig(_https_origin("SUPABASE_URL"), _required("SUPABASE_SERVICE_ROLE_KEY"))


def unsubscribe_secret() -> str:
    secret = _required("BRIEFING_UNSUBSCRIBE_SECRET")
    if len(secret.encode()) < 32:
        raise ValueError("BRIEFING_UNSUBSCRIBE_SECRET must be at least 32 bytes.")
    return secret


def make_unsubscribe_token(user_id: str, secret: str) -> str:
    canonical = str(UUID(user_id))
    signature = hmac.new(secret.encode(), canonical.encode(), hashlib.sha256).hexdigest()
    return f"{canonical}.{signature}"


def verify_unsubscribe_token(token: str, secret: str) -> str:
    user_id, separator, _signature = token.partition(".")
    if not separator:
        raise ValueError("Invalid unsubscribe token.")
    try:
        expected = make_unsubscribe_token(user_id, secret)
    except ValueError as exc:
        raise ValueError("Invalid unsubscribe token.") from exc
    if not hmac.compare_digest(token, expected):
        raise ValueError("Invalid unsubscribe token.")
    return user_id


def supabase_request(config: SupabaseConfig, path: str, *, data: dict | None = None,
                     headers: dict[str, str] | None = None, method: str = "POST") -> requests.Response:
    request_headers = {"apikey": config.key, "Authorization": f"Bearer {config.key}"}
    request_headers.update(headers or {})
    response = requests.request(method, f"{config.url}/rest/v1/{path}", json=data,
                                headers=request_headers, timeout=TIMEOUT)
    response.raise_for_status()
    return response


def unsubscribe(user_id: str) -> None:
    supabase_request(supabase_config(), "rpc/unsubscribe_briefing", data={"recipient_id": user_id})


def due_date(preferences: dict, now: datetime) -> str | None:
    if preferences.get("dailyEmail") is not True:
        return None
    zone = preferences.get("emailTimeZone")
    if not isinstance(zone, str) or not zone:
        raise ValueError("A subscribed account has no time zone.")
    try:
        local = now.astimezone(ZoneInfo(zone))
    except ZoneInfoNotFoundError as exc:
        raise ValueError("A subscribed account has an invalid time zone.") from exc
    scheduled = preferences.get("emailTime")
    if not isinstance(scheduled, str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", scheduled):
        raise ValueError("A subscribed account has an invalid email time.")
    days = preferences.get("emailDays")
    if days not in {"every-day", "weekdays", "weekends"}:
        raise ValueError("A subscribed account has an invalid email schedule.")
    hour, minute = map(int, scheduled.split(":"))
    local_wall = local.replace(tzinfo=None)
    target = local_wall.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if target > local_wall:
        target -= timedelta(days=1)
    if (days == "weekdays" and target.weekday() >= 5) or (days == "weekends" and target.weekday() < 5):
        return None
    elapsed = (local_wall - target).total_seconds()
    if not 0 <= elapsed < DUE_WINDOW_MINUTES * 60:
        return None
    target_aware = target.replace(tzinfo=ZoneInfo(zone))
    if target_aware.astimezone(timezone.utc).astimezone(ZoneInfo(zone)).replace(tzinfo=None) != target:
        return None
    return target.date().isoformat()


def _strings(preferences: dict, name: str) -> list[str]:
    value = preferences.get(name, [])
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValueError(f"Invalid briefing preference: {name}.")
    return value


def _message(user_id: str, email: str, preferences: dict, day: str, origin: str, secret: str, sender: str) -> dict:
    # Preferences saved before several cities were allowed have a single "city".
    if "cities" in preferences:
        cities = _strings(preferences, "cities")
    else:
        city = preferences.get("city", "")
        if not isinstance(city, str):
            raise ValueError("Invalid briefing preference: city.")
        cities = [city]
    articles, _backup = recommend(_strings(preferences, "sections"), _strings(preferences, "followTopics"),
                                   cities, _strings(preferences, "mutedTopics"), _strings(preferences, "hiddenSources"), 24, 5)
    if not articles:
        raise ValueError("No matching headlines for a scheduled briefing.")
    unsubscribe_url = f"{origin}/api/briefing/unsubscribe?{urlencode({'token': make_unsubscribe_token(user_id, secret)})}"
    return _compose(articles, email, day, sender, unsubscribe_url)


def _compose(articles, email: str, day: str, sender: str, unsubscribe_url: str | None) -> dict:
    items = []
    text = []
    for article in articles:
        parsed = urlparse(article.url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("A briefing story has an invalid URL.")
        items.append(f'<li><a href="{html.escape(article.url, quote=True)}">{html.escape(article.title)}</a> '
                     f'({html.escape(article.source)})</li>')
        text.append(f"{article.title} ({article.source})\n{article.url}")
    body = {
        "from": sender,
        "to": [email],
        "subject": f"Your Daily Pulse briefing - {day}",
        "html": "<h1>Your Daily Pulse briefing</h1><p>Your personalized headlines from the past 24 hours.</p>"
                f"<ol>{''.join(items)}</ol>",
        "text": "Your Daily Pulse briefing\n\n" + "\n\n".join(text),
    }
    if unsubscribe_url:
        safe_unsubscribe = html.escape(unsubscribe_url, quote=True)
        body["html"] += f"<p><a href=\"{safe_unsubscribe}\">Unsubscribe</a></p>"
        body["text"] += f"\n\nUnsubscribe: {unsubscribe_url}"
        body["headers"] = {"List-Unsubscribe": f"<{unsubscribe_url}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}
    return body


# Resend's shared test sender; it delivers only to the email address of the Resend account that owns the API key.
TEST_SENDER = "Daily Pulse <onboarding@resend.dev>"


def send_test(email: str, sections: list[str], topics: list[str], cities: list[str]) -> str:
    """Send one briefing to ``email`` now, without Supabase or a schedule. Returns Resend's email id."""
    resend_key = _required("RESEND_API_KEY")
    sender = os.environ.get("BRIEFING_FROM", "").strip() or TEST_SENDER
    articles, _backup = recommend(sections, topics, cities, [], [], 24, 5)
    if not articles:
        raise ValueError("No headlines matched those interests in the past 24 hours. Try other sections or topics.")
    day = datetime.now().date().isoformat()
    body = _compose(articles, email, day, sender, None)
    body["subject"] = f"[Test] {body['subject']}"
    response = requests.post("https://api.resend.com/emails", json=body,
                             headers={"Authorization": f"Bearer {resend_key}"}, timeout=TIMEOUT)
    if not response.ok:
        raise ValueError(f"Resend refused the email ({response.status_code}): {response.text}")
    return str(response.json().get("id", ""))


def _recipients(config: SupabaseConfig):
    offset = 0
    while True:
        response = supabase_request(config, "rpc/briefing_recipients", data={},
                                    headers={"Range-Unit": "items", "Range": f"{offset}-{offset + PAGE_SIZE - 1}"})
        rows = response.json()
        if not isinstance(rows, list):
            raise ValueError("Supabase returned an invalid recipient list.")
        yield from rows
        if len(rows) < PAGE_SIZE:
            break
        offset += len(rows)


def _mark(config: SupabaseConfig, user_id: str, day: str, status: str) -> None:
    query = urlencode({"user_id": f"eq.{user_id}", "local_date": f"eq.{day}"})
    supabase_request(config, f"briefing_deliveries?{query}", data={"status": status}, method="PATCH")


def run(now: datetime | None = None) -> int:
    config = supabase_config()
    resend_key = _required("RESEND_API_KEY")
    sender = _required("BRIEFING_FROM")
    if "\n" in sender or "\r" in sender:
        raise ValueError("BRIEFING_FROM is invalid.")
    origin = _https_origin("PUBLIC_APP_URL")
    secret = unsubscribe_secret()
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("The scheduler time must include a time zone.")
    failed = False
    for row in _recipients(config):
        try:
            user_id, email, preferences = row["user_id"], row["email"], row["preferences"]
            if not isinstance(preferences, dict) or not isinstance(email, str) or not isinstance(user_id, str):
                raise ValueError("Supabase returned invalid recipient data.")
            day = due_date(preferences, now)
            if day is None:
                continue
            body = _message(user_id, email, preferences, day, origin, secret, sender)
            claimed = supabase_request(config, "rpc/claim_briefing", data={
                "recipient_id": user_id, "delivery_date": day,
                "expected_email": email, "expected_preferences": preferences,
            }).json()
            if not isinstance(claimed, bool):
                raise ValueError("Supabase returned an invalid delivery claim.")
            if not claimed:
                continue
            try:
                response = requests.post(
                    "https://api.resend.com/emails", json=body,
                    headers={"Authorization": f"Bearer {resend_key}", "Idempotency-Key": f"briefing/{user_id}/{day}"},
                    timeout=TIMEOUT,
                )
                response.raise_for_status()
            except requests.RequestException:
                _mark(config, user_id, day, "uncertain")
                raise
            _mark(config, user_id, day, "sent")
        except (requests.RequestException, ValueError, KeyError, TypeError, NoInterestsError):
            logger.exception("Could not process a scheduled briefing.")
            failed = True
    return 1 if failed else 0


def _list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if len(sys.argv) > 1:
        parser = argparse.ArgumentParser(description="Send one test briefing now, without Supabase or a schedule.")
        parser.add_argument("--test-to", required=True, metavar="EMAIL", help="where to send the test briefing")
        parser.add_argument("--sections", default="world,india", help="comma-separated section ids")
        parser.add_argument("--topics", default="", help="comma-separated topics to follow")
        parser.add_argument("--cities", default="", help="comma-separated cities")
        args = parser.parse_args()
        try:
            email_id = send_test(args.test_to, _list(args.sections), _list(args.topics), _list(args.cities))
        except (requests.RequestException, ValueError, NoInterestsError) as exc:
            print(f"Test briefing not sent: {exc}", file=sys.stderr)
            sys.exit(1)
        print(f"Test briefing sent to {args.test_to} (Resend id {email_id}).")
        return
    try:
        sys.exit(run())
    except (requests.RequestException, ValueError):
        logger.exception("Briefing job failed.")
        sys.exit(1)


if __name__ == "__main__":
    main()
