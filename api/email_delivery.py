"""Briefing emails: sent when a reader asks for one, and every day at the time the reader chose.

They go through EmailJS (https://www.emailjs.com), which sends them from the mailbox connected to your EmailJS
account, or through Resend for a deployment with its own verified domain. While the API server runs it sends the daily
emails itself; `python -m api.email_delivery` sends the ones that are due once, for a scheduler such as cron, and
`python -m api.email_delivery --test-to EMAIL` sends one test briefing. See "Set up briefing emails" in the README.
"""

import argparse
import hashlib
import hmac
import html
import logging
import math
import os
import re
import sys
import threading
import time
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Protocol
from urllib.parse import urlencode, urlparse
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests
from dotenv import load_dotenv

from .models import RecommendedArticle
from .recommendations import NoInterestsError, recommend

logger = logging.getLogger(__name__)
# The API server's console shows only uvicorn's own INFO lines, so the daily emails report there.
server_logger = logging.getLogger("uvicorn.error")

# Settings for the API server, such as the email service's keys, which are kept out of source control.
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
MIGRATION = "supabase/migrations/20261127120000_briefing_delivery.sql"
TIMEOUT = 15
PAGE_SIZE = 500
DUE_WINDOW_MINUTES = 15
# The API server looks for due emails this often, so each reader's time gets three chances in its 15-minute window.
CHECK_INTERVAL_SECONDS = 5 * 60
BRIEFING_HOURS = 24
BRIEFING_STORIES = 5
MAX_TEASER_CHARS = 240
# How soon a reader can ask for another briefing email; EmailJS's free plan sends 200 emails a month.
SEND_NOW_COOLDOWN_SECONDS = 60
EMAILJS_URL = "https://api.emailjs.com/api/v1.0/email/send"
# EmailJS accepts one request a second.
EMAILJS_INTERVAL_SECONDS = 1.1
EMAILJS_SETTINGS = ("EMAILJS_SERVICE_ID", "EMAILJS_TEMPLATE_ID", "EMAILJS_PUBLIC_KEY", "EMAILJS_PRIVATE_KEY")
SECRET_KEY = "SUPABASE_SERVICE_ROLE_KEY"
PUBLISHABLE_KEY = "SUPABASE_PUBLISHABLE_KEY"
# Besides the email service's settings, emailing a briefing to a reader who asks for one needs these...
REQUEST_SETTINGS = ("SUPABASE_URL", PUBLISHABLE_KEY, "PUBLIC_APP_URL")
# ...and the daily emails need these too.
DAILY_SETTINGS = (SECRET_KEY, "BRIEFING_UNSUBSCRIBE_SECRET")
_KEY_KINDS = {SECRET_KEY: "secret key (sb_secret_...)", PUBLISHABLE_KEY: "publishable key (sb_publishable_...)"}
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


class NotConfigured(ValueError):
    """Briefing emails are missing a setting, or one is invalid."""


class NotSignedIn(Exception):
    """The access token does not belong to a signed-in reader."""


class EmailNotConfirmed(Exception):
    """The reader's account has no confirmed email address to send to."""


class TooSoon(Exception):
    """The reader asked for another briefing email too soon after the last one."""

    def __init__(self, seconds: int) -> None:
        super().__init__(f"You just asked for a briefing email. Try again in {seconds} seconds.")
        self.seconds = seconds


class NoStories(ValueError):
    """No stories matched the reader's interests, so there is nothing to send."""


class EmailServiceError(requests.RequestException):
    """The email service did not confirm that it sent the email; it may still arrive."""


class EmailRejected(EmailServiceError):
    """The email service answered that it did not send the email."""


def _setting(name: str) -> str:
    return os.environ.get(name, "").strip()


def _required(name: str) -> str:
    value = _setting(name)
    if not value:
        raise ValueError(f"{name} must be configured.")
    return value


def _https_origin(name: str) -> str:
    value = _required(name).rstrip("/")
    parsed = urlparse(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment
            or parsed.hostname in _LOCAL_HOSTS):
        raise ValueError(f"{name} must be a public HTTPS origin without a path.")
    return value


def _app_origin(name: str) -> str:
    """Where readers open the app: a public HTTPS origin, or http://localhost while it runs on one computer."""
    value = _required(name).rstrip("/")
    parsed = urlparse(value)
    local = parsed.hostname in _LOCAL_HOSTS
    if (parsed.scheme not in {"https", "http"} or (parsed.scheme == "http" and not local) or not parsed.hostname
            or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment):
        raise ValueError(f"{name} must be a public HTTPS origin without a path, or http://localhost:<port>.")
    return value


@dataclass(frozen=True)
class SupabaseConfig:
    url: str
    key: str
    # The setting the key comes from, for messages about it.
    key_name: str = SECRET_KEY


def supabase_config() -> SupabaseConfig:
    return SupabaseConfig(_https_origin("SUPABASE_URL"), _required(SECRET_KEY))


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


def _key_headers(key: str) -> dict[str, str]:
    # Supabase's secret keys (sb_secret_...) are not JWTs, so Supabase takes them only in the apikey header. Legacy
    # service_role keys are JWTs, sent in both headers.
    return {"apikey": key} if key.startswith("sb_") else {"apikey": key, "Authorization": f"Bearer {key}"}


def _error_code(response: requests.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return ""
    return body.get("code", "") if isinstance(body, dict) else ""


def _key_problem(response: requests.Response, key_name: str) -> str | None:
    """What is wrong with the server's Supabase key, when Supabase turned the server's request down because of it."""
    if response.status_code not in {401, 403}:
        return None
    if "Invalid API key" in response.text:
        return (f"Supabase did not accept {key_name}. Copy your project's {_KEY_KINDS[key_name]} from "
                "Settings > API Keys.")
    if key_name == SECRET_KEY and _error_code(response) == "42501":
        return (f"{SECRET_KEY} cannot read the data briefing emails need. Use the secret key (sb_secret_...), not the "
                "publishable key.")
    return None


def supabase_request(config: SupabaseConfig, path: str, *, data: dict | None = None,
                     headers: dict[str, str] | None = None, method: str = "POST") -> requests.Response:
    request_headers = _key_headers(config.key)
    request_headers.update(headers or {})
    response = requests.request(method, f"{config.url}/rest/v1/{path}", json=data,
                                headers=request_headers, timeout=TIMEOUT)
    problem = _key_problem(response, config.key_name)
    if problem:
        raise NotConfigured(problem)
    # PGRST202 and PGRST205: Supabase has no such function or table.
    if response.status_code == 404 and _error_code(response) in {"PGRST202", "PGRST205"}:
        raise ValueError(f"Supabase is missing the tables that briefing emails need. Run {MIGRATION} in the "
                         "Supabase SQL Editor.")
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


def _local_date(preferences: dict, now: datetime) -> str:
    """Today's date where the reader is, or in UTC when they have not chosen a time zone."""
    zone = preferences.get("emailTimeZone")
    try:
        return now.astimezone(ZoneInfo(zone)).date().isoformat() if isinstance(zone, str) and zone else now.date().isoformat()
    except (ZoneInfoNotFoundError, ValueError):
        return now.date().isoformat()


def _strings(preferences: dict, name: str) -> list[str]:
    value = preferences.get(name, [])
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValueError(f"Invalid briefing preference: {name}.")
    return value


def _cities(preferences: dict) -> list[str]:
    # Preferences saved before several cities were allowed have a single "city".
    if "cities" in preferences:
        return _strings(preferences, "cities")
    city = preferences.get("city", "")
    if not isinstance(city, str):
        raise ValueError("Invalid briefing preference: city.")
    return [city]


@dataclass(frozen=True)
class BriefingEmail:
    to: str
    subject: str
    html: str
    text: str
    # The one-click unsubscribe link, for readers who get the daily email.
    unsubscribe_url: str | None = None


def _display_date(day: str) -> str:
    value = date.fromisoformat(day)
    return f"{value.day} {value:%b %Y}"


def _long_date(day: str) -> str:
    value = date.fromisoformat(day)
    return f"{value:%A}, {value.day} {value:%B %Y}"


def _reason(article: RecommendedArticle) -> str:
    if article.reason.kind == "topic":
        return f"Because you follow {article.reason.label}"
    if article.reason.kind == "city":
        return f"Near you: {article.reason.label}"
    return article.reason.label


def _teaser(context: str, limit: int = MAX_TEASER_CHARS) -> str:
    text = " ".join(context.split())
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(",;:.-–—") + "…"


# A light, newsletter-style layout in the website's colors: solid colors throughout, because not every email client
# supports transparency or gradients, and the website's font where the reader has it.
_FONT = "font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
_PAGE = "#eef2f7"
_BRAND = "#0b1f3a"
_BLUE = "#2563eb"
_HEADING = "#0f172a"
_BODY = "#475569"
_MUTED = "#64748b"
_LINE = "#e2e8f0"
# The top pick's photo spans the 600-pixel email inside its margins; the other stories get thumbnails.
_PHOTO_WIDTH = 544
_THUMBNAIL_WIDTH = 104
# The other stories' teasers are shorter, to keep the list compact.
LIST_TEASER_CHARS = 140


def _photo(article: RecommendedArticle) -> str:
    parsed = urlparse(article.image_url)
    return article.image_url if parsed.scheme in {"http", "https"} and parsed.netloc else ""


def _lead_first(articles: list[RecommendedArticle]) -> list[RecommendedArticle]:
    """The stories, with the first one that has a photo moved up to lead the email."""
    index = next((i for i, article in enumerate(articles) if _photo(article)), 0)
    return [articles[index], *articles[:index], *articles[index + 1:]]


def _byline(article: RecommendedArticle) -> str:
    """The publisher, and why the story was picked."""
    return (
        f'<div class="dp-muted" style="{_FONT};font-size:12px;line-height:1.5;color:{_MUTED}"><span class="dp-accent" '
        'style="font-weight:700;'
        f'letter-spacing:0.06em;text-transform:uppercase;color:{_BLUE}">{html.escape(article.source)}</span>'
        f" &nbsp;&middot;&nbsp; {html.escape(_reason(article))}</div>"
    )


def _section_title(text: str) -> str:
    return (
        f'<div class="dp-muted dp-line" style="padding-bottom:10px;border-bottom:1px solid {_LINE};{_FONT};'
        'font-size:12px;font-weight:800;'
        f'letter-spacing:0.14em;text-transform:uppercase;color:{_MUTED}">{text}</div>'
    )


def _lead_html(article: RecommendedArticle) -> str:
    """The top pick: a large photo, the headline, a longer teaser, and a button to read it."""
    url = html.escape(article.url, quote=True)
    parts = []
    photo = _photo(article)
    if photo:
        parts.append(
            f'<a href="{url}"><img src="{html.escape(photo, quote=True)}" width="{_PHOTO_WIDTH}" alt="" '
            f'style="display:block;width:100%;max-width:{_PHOTO_WIDTH}px;height:auto;margin:0 0 18px;border:0;'
            'border-radius:12px"></a>'
        )
    parts.append(_byline(article))
    parts.append(
        f'<a class="dp-lead dp-heading" href="{url}" style="display:block;margin-top:8px;{_FONT};font-size:24px;'
        f'font-weight:800;line-height:1.25;letter-spacing:-0.01em;color:{_HEADING};text-decoration:none">'
        f'{html.escape(article.title)}</a>'
    )
    teaser = _teaser(article.context)
    if teaser:
        parts.append(f'<p class="dp-body" style="margin:10px 0 0;{_FONT};font-size:16px;line-height:1.65;'
                     f'color:{_BODY}">'
                     f"{html.escape(teaser)}</p>")
    parts.append(
        f'<a href="{url}" style="display:inline-block;margin-top:18px;padding:11px 20px;border-radius:8px;'
        f'background-color:{_BLUE};{_FONT};font-size:14px;font-weight:700;color:#ffffff;text-decoration:none">'
        "Read full story &rarr;</a>"
    )
    return "".join(parts)


def _list_html(article: RecommendedArticle, last: bool) -> str:
    """Another story: its headline and a short teaser beside its thumbnail."""
    url = html.escape(article.url, quote=True)
    divider = "" if last else f"border-bottom:1px solid {_LINE};"
    text = [
        _byline(article),
        f'<a class="dp-heading" href="{url}" style="display:block;margin-top:6px;{_FONT};font-size:17px;'
        'font-weight:700;'
        f'line-height:1.35;color:{_HEADING};text-decoration:none">{html.escape(article.title)}</a>',
    ]
    teaser = _teaser(article.context, LIST_TEASER_CHARS)
    if teaser:
        text.append(f'<p class="dp-body" style="margin:6px 0 0;{_FONT};font-size:14px;line-height:1.55;color:{_BODY}">'
                    f"{html.escape(teaser)}</p>")
    text.append(
        f'<a class="dp-accent" href="{url}" style="display:inline-block;margin-top:8px;{_FONT};font-size:13px;'
        'font-weight:700;'
        f'color:{_BLUE};text-decoration:none">Read more &rarr;</a>'
    )
    cells = [f'<td class="dp-line" valign="top" style="padding:18px 0;{divider}">{"".join(text)}</td>']
    photo = _photo(article)
    if photo:
        cells.append(
            f'<td class="dp-thumb-cell dp-line" valign="top" width="{_THUMBNAIL_WIDTH + 16}" '
            f'style="padding:20px 0 18px 16px;{divider}"><a href="{url}"><img class="dp-thumb" '
            f'src="{html.escape(photo, quote=True)}" width="{_THUMBNAIL_WIDTH}" alt="" '
            f'style="display:block;width:{_THUMBNAIL_WIDTH}px;height:auto;border:0;border-radius:8px"></a></td>'
        )
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
            f'{"".join(cells)}</tr></table>')


def _interest_pills(articles: list[RecommendedArticle]) -> str:
    labels = dict.fromkeys(article.reason.label for article in articles)
    return "".join(
        '<span class="dp-pill" style="display:inline-block;margin:0 6px 8px 0;padding:5px 12px;'
        'border:1px solid #bfdbfe;'
        f'border-radius:999px;background-color:#eff6ff;{_FONT};font-size:13px;font-weight:600;color:#1e40af">'
        f"{html.escape(label)}</span>"
        for label in labels
    )


def build_email(to: str, preferences: dict, day: str, origin: str, unsubscribe_url: str | None,
                requested: bool = False) -> BriefingEmail:
    """The briefing for a reader: up to five stories from the last day, picked from their interests like For you.

    ``requested`` is for a briefing the reader asked for, rather than their daily email.
    """
    articles, _backup = recommend(
        _strings(preferences, "sections"), _strings(preferences, "followTopics"), _cities(preferences),
        _strings(preferences, "mutedTopics"), _strings(preferences, "hiddenSources"), BRIEFING_HOURS, BRIEFING_STORIES,
    )
    if not articles:
        raise NoStories("No stories matched your interests in the last 24 hours.")
    for article in articles:
        parsed = urlparse(article.url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("A briefing story has an invalid URL.")
    articles = _lead_first(articles)
    when = _display_date(day)
    settings_url = f"{origin}/briefing"
    more_url = f"{origin}/recommendations"
    if requested:
        note = "You asked for this briefing in The Daily Pulse."
        daily = preferences.get("dailyEmail") is True
        links = [("Change when it arrives" if daily else "Get it every day", settings_url)]
    else:
        note = "You get this email because you turned on the daily briefing in The Daily Pulse."
        links = [("Change when it arrives", settings_url)]
    if unsubscribe_url:
        links.append(("Unsubscribe", unsubscribe_url))
    subject = f"Your Daily Pulse briefing – {when}"
    count = f"{len(articles)} {'story' if len(articles) == 1 else 'stories'}"
    eyebrow = "Your briefing" if requested else "Your daily briefing"
    # The inbox shows this hidden text next to the subject, before the email is opened.
    others = len(articles) - 1
    preview = articles[0].title
    if others:
        preview += f" – and {others} more {'story' if others == 1 else 'stories'} for you"
    link_html = " &nbsp;&middot;&nbsp; ".join(
        f'<a class="dp-muted" href="{html.escape(url, quote=True)}" style="color:{_MUTED};text-decoration:underline">'
        f"{html.escape(label)}</a>"
        for label, url in links
    )
    white = 'bgcolor="#ffffff" style="background-color:#ffffff;'
    more = ""
    if len(articles) > 1:
        rows = "".join(_list_html(article, last=i == len(articles) - 1) for i, article in enumerate(articles) if i)
        more = (f'<tr><td class="dp-pad dp-panel" {white}padding:28px 28px 0">{_section_title("More for you")}'
                f"{rows}</td></tr>")
    page = (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">'
        # Narrow screens get slimmer margins and thumbnails; clients that drop <style> keep the wider layout.
        "<style>@media only screen and (max-width:480px){.dp-pad{padding-left:18px!important;"
        "padding-right:18px!important}.dp-thumb-cell{width:80px!important;padding-left:12px!important}"
        ".dp-thumb{width:80px!important}.dp-lead{font-size:21px!important}}</style>"
        # The website's dark colors, for email apps that follow the reader's dark mode setting. A separate block,
        # because an app that rejects part of a <style> block drops all of it.
        "<style>:root{color-scheme:light dark;supported-color-schemes:light dark}"
        "@media (prefers-color-scheme:dark){.dp-page{background-color:#050d18!important}"
        ".dp-panel{background-color:#0b1628!important}.dp-heading{color:#f3f8ff!important}"
        ".dp-body{color:#c6d5e7!important}.dp-muted{color:#9db4d3!important}.dp-accent{color:#7dd3fc!important}"
        ".dp-line{border-color:#22324d!important}.dp-pill{background-color:#13233b!important;"
        "border-color:#2a3f5f!important;color:#dfeeff!important}.dp-box{background-color:#10203a!important;"
        "border-color:#22324d!important}.dp-footer{color:#6f86a6!important}}</style></head>"
        f'<body class="dp-page" style="margin:0;padding:0;background-color:{_PAGE}">'
        '<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">'
        f"{html.escape(preview)}</div>"
        f'<table class="dp-page" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'bgcolor="{_PAGE}" '
        f'style="background-color:{_PAGE}"><tr><td align="center" style="padding:28px 12px 36px">'
        # Outlook on Windows ignores max-width, so it gets a fixed-width table instead.
        '<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" '
        'border="0"><tr><td><![endif]-->'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'style="width:100%;max-width:600px">'
        f'<tr><td class="dp-pad" bgcolor="{_BRAND}" style="background-color:{_BRAND};padding:20px 28px;'
        'border-radius:14px 14px 0 0">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
        f'<td><a href="{html.escape(origin, quote=True)}" style="{_FONT};font-size:21px;font-weight:800;'
        'letter-spacing:-0.02em;color:#ffffff;text-decoration:none">&#127757;&nbsp;The&nbsp;Daily&nbsp;Pulse</a></td>'
        f'<td align="right" style="padding-left:12px;{_FONT};font-size:13px;font-weight:600;color:#93c5fd">'
        f"{when}</td></tr></table></td></tr>"
        '<tr><td height="4" bgcolor="#38bdf8" style="height:4px;line-height:4px;font-size:0;background-color:#38bdf8;'
        f'background-image:linear-gradient(90deg,#38bdf8,{_BLUE})">&nbsp;</td></tr>'
        f'<tr><td class="dp-pad dp-panel" {white}padding:32px 28px 8px">'
        f'<div class="dp-accent" style="{_FONT};font-size:12px;font-weight:800;letter-spacing:0.14em;'
        f'text-transform:uppercase;color:{_BLUE}">{eyebrow}</div>'
        f'<h1 class="dp-heading" style="margin:8px 0 0;{_FONT};font-size:28px;font-weight:800;line-height:1.2;'
        'letter-spacing:-0.02em;'
        f'color:{_HEADING}">{count} picked for&nbsp;you</h1>'
        f'<p class="dp-muted" style="margin:10px 0 16px;{_FONT};font-size:15px;line-height:1.6;color:{_MUTED}">'
        "From the past "
        f"{BRIEFING_HOURS} hours, chosen from what you follow:</p>"
        f"<div>{_interest_pills(articles)}</div></td></tr>"
        f'<tr><td class="dp-pad dp-panel" {white}padding:20px 28px 8px">{_section_title("Top pick for you")}'
        f'<div style="padding-top:20px">{_lead_html(articles[0])}</div></td></tr>'
        f"{more}"
        f'<tr><td class="dp-pad dp-panel" {white}padding:24px 28px 32px;border-radius:0 0 14px 14px">'
        '<table class="dp-box" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'bgcolor="#f0f7ff" '
        'style="background-color:#f0f7ff;border:1px solid #dbeafe;border-radius:12px;border-collapse:separate">'
        '<tr><td align="center" style="padding:24px 20px">'
        f'<div class="dp-heading" style="{_FONT};font-size:17px;font-weight:800;color:{_HEADING}">'
        "Want more stories like these?</div>"
        f'<div class="dp-body" style="margin-top:6px;{_FONT};font-size:14px;line-height:1.5;color:{_BODY}">'
        "Your For you page keeps "
        "them coming all day.</div>"
        f'<a href="{html.escape(more_url, quote=True)}" style="display:inline-block;margin-top:16px;padding:12px 24px;'
        f'border-radius:10px;background-color:{_BLUE};background-image:linear-gradient(135deg,#38bdf8,{_BLUE});'
        f'{_FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">Open The Daily Pulse &rarr;</a>'
        "</td></tr></table></td></tr>"
        f'<tr><td class="dp-footer" align="center" style="padding:24px 28px 0;{_FONT};font-size:12px;line-height:1.8;'
        'color:#94a3b8">'
        f"{html.escape(note)}<br>{link_html}</td></tr>"
        "</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>"
    )
    text = [f"The Daily Pulse – {eyebrow}, {_long_date(day)}", f"{count} picked for you", ""]
    for number, article in enumerate(articles, 1):
        text.append(f"{number}. {article.title}\n   {article.source} · {_reason(article)}\n   {article.url}\n")
    text.append(f"See more stories for you: {more_url}\n")
    text.append(note)
    text.extend(f"{label}: {url}" for label, url in links)
    return BriefingEmail(to, subject, page, "\n".join(text), unsubscribe_url)


class EmailSender(Protocol):
    name: str

    def send(self, email: BriefingEmail, idempotency_key: str) -> None: ...


def _unreachable(service: str, exc: requests.RequestException) -> EmailServiceError:
    if isinstance(exc, requests.Timeout):
        return EmailServiceError(f"{service} did not answer in time. The email may still arrive, so wait a minute "
                                 "before trying again.")
    return EmailServiceError(f"Could not reach {service}. Check the server's internet connection, then try again.")


def _refusal(service: str, response: requests.Response, hint: str = "") -> EmailServiceError:
    detail = " ".join(response.text.split())[:300] or response.reason or "no details"
    error = EmailRejected if 400 <= response.status_code < 500 else EmailServiceError
    return error(f"{service} did not send the email (HTTP {response.status_code}: {detail}).{hint}")


_emailjs_lock = threading.Lock()
_emailjs_last_request = 0.0


@dataclass(frozen=True)
class EmailJSSender:
    """Sends through an EmailJS template whose subject is {{subject}}, recipient {{to_email}}, and content
    {{{message_html}}}."""

    service_id: str
    template_id: str
    public_key: str
    private_key: str
    name = "EmailJS"

    def send(self, email: BriefingEmail, idempotency_key: str) -> None:
        global _emailjs_last_request
        payload = {
            "service_id": self.service_id,
            "template_id": self.template_id,
            "user_id": self.public_key,
            "accessToken": self.private_key,
            "template_params": {"to_email": email.to, "subject": email.subject, "message_html": email.html},
        }
        with _emailjs_lock:
            wait = _emailjs_last_request + EMAILJS_INTERVAL_SECONDS - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            try:
                response = requests.post(EMAILJS_URL, json=payload, timeout=TIMEOUT)
            except requests.RequestException as exc:
                raise _unreachable(self.name, exc) from exc
            finally:
                _emailjs_last_request = time.monotonic()
        if not response.ok:
            hint = ""
            if response.status_code == 403 and "non-browser" in response.text:
                hint = " In the EmailJS dashboard, open Account > Security and allow API calls from servers."
            elif response.status_code == 422 and "recipients address is empty" in response.text:
                hint = " Set the EmailJS template's To Email to {{to_email}}."
            raise _refusal(self.name, response, hint)


@dataclass(frozen=True)
class ResendSender:
    api_key: str
    sender: str
    name = "Resend"

    def send(self, email: BriefingEmail, idempotency_key: str) -> None:
        body: dict = {"from": self.sender, "to": [email.to], "subject": email.subject, "html": email.html,
                      "text": email.text}
        if email.unsubscribe_url:
            body["headers"] = {"List-Unsubscribe": f"<{email.unsubscribe_url}>",
                               "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}
        try:
            response = requests.post(
                "https://api.resend.com/emails", json=body,
                headers={"Authorization": f"Bearer {self.api_key}", "Idempotency-Key": idempotency_key},
                timeout=TIMEOUT,
            )
        except requests.RequestException as exc:
            raise _unreachable(self.name, exc) from exc
        if not response.ok:
            raise _refusal(self.name, response)


@dataclass(frozen=True)
class DeliveryConfig:
    supabase: SupabaseConfig
    sender: EmailSender
    origin: str
    secret: str


@dataclass(frozen=True)
class RequestConfig:
    """What emailing a briefing to a reader who asks for one needs."""

    # The publishable key: with it and the reader's session, Supabase shows the server only that reader's data.
    supabase: SupabaseConfig
    sender: EmailSender
    origin: str


def _require(what: str, names: tuple[str, ...]) -> None:
    missing = [name for name in names if not _setting(name)]
    if missing:
        raise NotConfigured(f"{what} need these settings: {', '.join(missing)} (see .env.example).")


def _service_settings() -> tuple[str, ...]:
    """The email service's settings: EmailJS's when any of them is present, otherwise Resend's if RESEND_API_KEY is."""
    if _setting("RESEND_API_KEY") and not any(_setting(name) for name in EMAILJS_SETTINGS):
        return ("RESEND_API_KEY", "BRIEFING_FROM")
    return EMAILJS_SETTINGS


def _sender() -> EmailSender:
    if _service_settings() == EMAILJS_SETTINGS:
        return EmailJSSender(*(_setting(name) for name in EMAILJS_SETTINGS))
    sender = _setting("BRIEFING_FROM")
    if "\n" in sender or "\r" in sender:
        raise ValueError("BRIEFING_FROM is invalid.")
    return ResendSender(_setting("RESEND_API_KEY"), sender)


def request_config() -> RequestConfig:
    """What emailing a briefing on request needs, from the environment. NotConfigured says what is missing or
    invalid."""
    _require("Briefing emails", (*_service_settings(), *REQUEST_SETTINGS))
    try:
        supabase = SupabaseConfig(_https_origin("SUPABASE_URL"), _setting(PUBLISHABLE_KEY), PUBLISHABLE_KEY)
        return RequestConfig(supabase, _sender(), _app_origin("PUBLIC_APP_URL"))
    except ValueError as exc:
        raise NotConfigured(str(exc)) from exc


def delivery_config() -> DeliveryConfig:
    """What the daily emails need, from the environment: what emailing on request needs, plus the secret key and the
    unsubscribe links' secret. NotConfigured says what is missing or invalid.
    """
    _require("Daily briefing emails", (*_service_settings(), *REQUEST_SETTINGS, *DAILY_SETTINGS))
    try:
        return DeliveryConfig(supabase_config(), _sender(), _app_origin("PUBLIC_APP_URL"), unsubscribe_secret())
    except ValueError as exc:
        raise NotConfigured(str(exc)) from exc


def _unsubscribe_url(config: DeliveryConfig, user_id: str) -> str:
    token = make_unsubscribe_token(user_id, config.secret)
    return f"{config.origin}/api/briefing/unsubscribe?{urlencode({'token': token})}"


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


def _delivery_query(user_id: str, day: str) -> str:
    return urlencode({"user_id": f"eq.{user_id}", "local_date": f"eq.{day}"})


def _mark(config: SupabaseConfig, user_id: str, day: str, status: str) -> None:
    supabase_request(config, f"briefing_deliveries?{_delivery_query(user_id, day)}", data={"status": status},
                     method="PATCH")


def _release(config: SupabaseConfig, user_id: str, day: str) -> None:
    """Drop a claim whose email the service refused, so the next check can try again."""
    supabase_request(config, f"briefing_deliveries?{_delivery_query(user_id, day)}", method="DELETE")


@dataclass
class DeliveryReport:
    sent: int = 0
    failed: int = 0


def deliver_due_briefings(config: DeliveryConfig, now: datetime) -> DeliveryReport:
    """Send the daily emails that are due now. A database claim makes sure each reader gets one a day."""
    if now.tzinfo is None:
        raise ValueError("The scheduler time must include a time zone.")
    report = DeliveryReport()
    for row in _recipients(config.supabase):
        try:
            user_id, email, preferences = row["user_id"], row["email"], row["preferences"]
            if not isinstance(preferences, dict) or not isinstance(email, str) or not isinstance(user_id, str):
                raise ValueError("Supabase returned invalid recipient data.")
            day = due_date(preferences, now)
            if day is None:
                continue
            message = build_email(email, preferences, day, config.origin, _unsubscribe_url(config, user_id))
            claimed = supabase_request(config.supabase, "rpc/claim_briefing", data={
                "recipient_id": user_id, "delivery_date": day,
                "expected_email": email, "expected_preferences": preferences,
            }).json()
            if not isinstance(claimed, bool):
                raise ValueError("Supabase returned an invalid delivery claim.")
            if not claimed:
                continue
            try:
                config.sender.send(message, f"briefing/{user_id}/{day}")
            except EmailRejected:
                _release(config.supabase, user_id, day)
                raise
            except requests.RequestException:
                # The email may have gone out, so it is not sent again.
                _mark(config.supabase, user_id, day, "uncertain")
                raise
            _mark(config.supabase, user_id, day, "sent")
            report.sent += 1
        except (requests.RequestException, ValueError, KeyError, TypeError, NoInterestsError):
            logger.exception("Could not process a scheduled briefing.")
            report.failed += 1
    return report


def run(now: datetime | None = None) -> int:
    """Send the daily emails that are due now; return 1 if any failed, for a scheduler's exit code."""
    report = deliver_due_briefings(delivery_config(), now or datetime.now(timezone.utc))
    if report.sent:
        logger.info("Sent %d briefing email%s.", report.sent, "" if report.sent == 1 else "s")
    return 1 if report.failed else 0


class DailyBriefings:
    """Sends the daily emails from a background thread, checking every few minutes while the API server runs."""

    def __init__(self, config: DeliveryConfig, interval: float = CHECK_INTERVAL_SECONDS) -> None:
        self._config = config
        self._interval = interval
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._check_until_stopped, name="daily-briefings", daemon=True)
        self._last_problem: str | None = None

    @property
    def running(self) -> bool:
        return self._thread.is_alive()

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._thread.join(timeout=TIMEOUT)

    def _check_until_stopped(self) -> None:
        while not self._stop.is_set():
            self.check()
            self._stop.wait(self._interval)

    def check(self) -> None:
        try:
            report = deliver_due_briefings(self._config, datetime.now(timezone.utc))
        except (requests.RequestException, ValueError) as exc:
            # Such as Supabase being unreachable or the migration not yet run: reported once, not every few minutes.
            if str(exc) != self._last_problem:
                server_logger.warning("Daily briefing emails could not be checked: %s", exc)
            self._last_problem = str(exc)
            return
        except Exception:
            # A thread that stopped here would quietly end the daily emails until the server restarts.
            logger.exception("Daily briefing emails could not be checked.")
            return
        self._last_problem = None
        if report.sent:
            server_logger.info("Sent %d daily briefing email%s.", report.sent, "" if report.sent == 1 else "s")


def start_daily_briefings() -> DailyBriefings | None:
    """Start sending the daily emails from this server if they are set up, and say in the server's console which
    briefing emails it sends."""
    try:
        service = request_config().sender.name
    except NotConfigured as exc:
        server_logger.info("Briefing emails: off. %s", exc)
        return None
    if _setting("BRIEFING_SCHEDULER").lower() == "off":
        server_logger.info("Briefing emails: on request only, through %s. Daily emails: off here "
                           "(BRIEFING_SCHEDULER=off).", service)
        return None
    try:
        config = delivery_config()
    except NotConfigured as exc:
        server_logger.info("Briefing emails: on request only, through %s. %s", service, exc)
        return None
    scheduler = DailyBriefings(config)
    scheduler.start()
    server_logger.info("Briefing emails: on, through %s. Daily emails are checked every %d minutes.",
                       config.sender.name, CHECK_INTERVAL_SECONDS // 60)
    return scheduler


_last_requests: dict[str, float] = {}
_last_requests_lock = threading.Lock()


def _start_request(user_id: str) -> None:
    now = time.monotonic()
    with _last_requests_lock:
        for other, asked in list(_last_requests.items()):
            if now - asked >= SEND_NOW_COOLDOWN_SECONDS:
                del _last_requests[other]
        asked = _last_requests.get(user_id)
        if asked is not None:
            raise TooSoon(math.ceil(SEND_NOW_COOLDOWN_SECONDS - (now - asked)))
        _last_requests[user_id] = now


def _forget_request(user_id: str) -> None:
    with _last_requests_lock:
        _last_requests.pop(user_id, None)


def _signed_in_user(config: SupabaseConfig, access_token: str) -> tuple[str, str]:
    """The ID and confirmed email address of the reader an access token belongs to, as Supabase Auth reports them."""
    headers = {**_key_headers(config.key), "Authorization": f"Bearer {access_token}"}
    response = requests.get(f"{config.url}/auth/v1/user", headers=headers, timeout=TIMEOUT)
    problem = _key_problem(response, config.key_name)
    if problem:
        raise NotConfigured(problem)
    if response.status_code in {401, 403}:
        raise NotSignedIn("Your session has expired. Log in again, then try again.")
    response.raise_for_status()
    user = response.json()
    user_id, email = user.get("id"), user.get("email")
    if not isinstance(user_id, str) or not user_id:
        raise NotSignedIn("Your session has expired. Log in again, then try again.")
    if not isinstance(email, str) or not email or not user.get("email_confirmed_at"):
        raise EmailNotConfirmed("Confirm your email address first, using the link Supabase emailed you.")
    return user_id, email


def _saved_preferences(config: SupabaseConfig, user_id: str, access_token: str) -> dict:
    """The reader's saved preferences, read with their session, so Row Level Security allows only their own profile."""
    query = urlencode({"id": f"eq.{user_id}", "select": "preferences"})
    rows = supabase_request(config, f"profiles?{query}", headers={"Authorization": f"Bearer {access_token}"},
                            method="GET").json()
    preferences = rows[0].get("preferences") if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not isinstance(preferences, dict):
        raise NoInterestsError("Choose your interests first: the briefing is picked from them.")
    return preferences


def _daily_config() -> DeliveryConfig | None:
    try:
        return delivery_config()
    except NotConfigured:
        return None


def send_briefing_now(access_token: str, now: datetime | None = None) -> str:
    """Email the signed-in reader today's briefing, and return the address it went to.

    The briefing goes only to the address Supabase Auth has confirmed for the access token's account, so a request
    cannot send it anywhere else.
    """
    config = request_config()
    user_id, email = _signed_in_user(config.supabase, access_token)
    _start_request(user_id)
    try:
        preferences = _saved_preferences(config.supabase, user_id, access_token)
        day = _local_date(preferences, now or datetime.now(timezone.utc))
        # Only a server set up for the daily emails can turn them off, so only its emails link to unsubscribing.
        daily = _daily_config() if preferences.get("dailyEmail") is True else None
        unsubscribe_url = _unsubscribe_url(daily, user_id) if daily else None
        message = build_email(email, preferences, day, config.origin, unsubscribe_url, requested=True)
        config.sender.send(message, f"briefing-now/{user_id}/{time.time_ns()}")
    except Exception as exc:
        # Unless the email service may have sent it after all, the reader can try again straight away.
        if not isinstance(exc, EmailServiceError) or isinstance(exc, EmailRejected):
            _forget_request(user_id)
        raise
    return email


# Resend's shared test sender; it delivers only to the email address of the Resend account that owns the API key.
TEST_SENDER = "Daily Pulse <onboarding@resend.dev>"


def _test_sender() -> EmailSender:
    """The configured email service; for a test, Resend can do without BRIEFING_FROM."""
    if _service_settings() == EMAILJS_SETTINGS:
        _require("Test briefings", EMAILJS_SETTINGS)
    elif not _setting("BRIEFING_FROM"):
        return ResendSender(_setting("RESEND_API_KEY"), TEST_SENDER)
    return _sender()


def send_test(email: str, sections: list[str], topics: list[str], cities: list[str]) -> str:
    """Send one briefing to ``email`` now, without Supabase or a schedule, and return the email service's name."""
    sender = _test_sender()
    origin = _app_origin("PUBLIC_APP_URL") if _setting("PUBLIC_APP_URL") else "http://localhost:5173"
    preferences = {"sections": sections, "followTopics": topics, "cities": cities}
    message = build_email(email, preferences, date.today().isoformat(), origin, None, requested=True)
    sender.send(replace(message, subject=f"[Test] {message.subject}"), f"briefing-test/{email}/{time.time_ns()}")
    return sender.name


def _list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    load_dotenv(ENV_FILE)
    if len(sys.argv) > 1:
        parser = argparse.ArgumentParser(description="Send one test briefing now, without Supabase or a schedule.")
        parser.add_argument("--test-to", required=True, metavar="EMAIL", help="where to send the test briefing")
        parser.add_argument("--sections", default="world,india", help="comma-separated section ids")
        parser.add_argument("--topics", default="", help="comma-separated topics to follow")
        parser.add_argument("--cities", default="", help="comma-separated cities")
        args = parser.parse_args()
        try:
            service = send_test(args.test_to, _list(args.sections), _list(args.topics), _list(args.cities))
        except (requests.RequestException, ValueError, NoInterestsError) as exc:
            print(f"Test briefing not sent: {exc}", file=sys.stderr)
            sys.exit(1)
        print(f"Test briefing sent to {args.test_to} through {service}.")
        return
    try:
        sys.exit(run())
    except (requests.RequestException, ValueError):
        logger.exception("Briefing job failed.")
        sys.exit(1)


if __name__ == "__main__":
    main()
