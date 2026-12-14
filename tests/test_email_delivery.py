import json
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import Mock, patch

import requests
from fastapi import HTTPException

from fastapi.testclient import TestClient

from api import email_delivery
from api.main import app, unsubscribe_briefing, unsubscribe_confirmation
from api.models import RecommendationReason, RecommendedArticle

USER_ID = "00000000-0000-4000-8000-000000000001"
SECRET = "a" * 32
PREFERENCES = {
    "dailyEmail": True, "emailTime": "08:00", "emailTimeZone": "Asia/Kolkata",
    "emailDays": "weekdays", "sections": ["world"], "followTopics": [],
    "city": "", "mutedTopics": [], "hiddenSources": [],
}
ENV = {
    "SUPABASE_URL": "https://example.supabase.co",
    "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test",
    "SUPABASE_SERVICE_ROLE_KEY": "test-key",
    "RESEND_API_KEY": "test-key",
    "BRIEFING_FROM": "News <news@example.com>",
    "PUBLIC_APP_URL": "https://news.example.com",
    "BRIEFING_UNSUBSCRIBE_SECRET": SECRET,
    # Set empty so that a developer's own EmailJS settings cannot pick the service these tests use.
    **{name: "" for name in email_delivery.EMAILJS_SETTINGS},
}
EMAILJS_ENV = {
    **ENV,
    "RESEND_API_KEY": "",
    "EMAILJS_SERVICE_ID": "service_test",
    "EMAILJS_TEMPLATE_ID": "template_test",
    "EMAILJS_PUBLIC_KEY": "public-key",
    "EMAILJS_PRIVATE_KEY": "private-key",
    "PUBLIC_APP_URL": "http://localhost:5173",
}
# A server set up to email briefings on request, but not the daily ones.
REQUEST_ONLY_ENV = {**EMAILJS_ENV, "SUPABASE_SERVICE_ROLE_KEY": "", "BRIEFING_UNSUBSCRIBE_SECRET": "",
                    "BRIEFING_SCHEDULER": ""}


def story(title="News", url="https://example.com/story"):
    return RecommendedArticle(title=title, source="Example", published="", url=url, context="What happened.",
                              reason=RecommendationReason(kind="topic", label="OpenAI"))


class BriefingDeliveryTests(unittest.TestCase):
    def test_schedule_respects_timezone_days_and_window(self):
        self.assertEqual(email_delivery.due_date(PREFERENCES, datetime(2026, 11, 27, 2, 30, tzinfo=timezone.utc)), "2026-11-27")
        self.assertIsNone(email_delivery.due_date(PREFERENCES, datetime(2026, 11, 27, 2, 29, tzinfo=timezone.utc)))
        self.assertIsNone(email_delivery.due_date(PREFERENCES, datetime(2026, 11, 27, 2, 45, tzinfo=timezone.utc)))
        self.assertIsNone(email_delivery.due_date(PREFERENCES, datetime(2026, 11, 28, 2, 30, tzinfo=timezone.utc)))
        with self.assertRaises(ValueError):
            email_delivery.due_date({**PREFERENCES, "emailTimeZone": ""}, datetime.now(timezone.utc))

    def test_schedule_window_crosses_midnight_and_skips_missing_dst_time(self):
        late = {**PREFERENCES, "emailTime": "23:55", "emailTimeZone": "UTC", "emailDays": "weekdays"}
        self.assertEqual(email_delivery.due_date(late, datetime(2026, 11, 28, 0, 3, tzinfo=timezone.utc)), "2026-11-27")
        missing = {**PREFERENCES, "emailTime": "02:55", "emailTimeZone": "America/New_York", "emailDays": "every-day"}
        self.assertIsNone(email_delivery.due_date(missing, datetime(2026, 3, 8, 7, 0, tzinfo=timezone.utc)))

    def test_unsubscribe_requires_valid_token_and_post(self):
        token = email_delivery.make_unsubscribe_token(USER_ID, SECRET)
        with patch.dict(os.environ, {"BRIEFING_UNSUBSCRIBE_SECRET": SECRET}), patch("api.main.unsubscribe") as unsubscribe:
            unsubscribe_confirmation(token)
            unsubscribe.assert_not_called()
            unsubscribe_briefing(token)
            unsubscribe.assert_called_once_with(USER_ID)
            with self.assertRaises(HTTPException):
                unsubscribe_briefing(token[:-1] + ("0" if token[-1] != "0" else "1"))
            unsubscribe.assert_called_once()

    @patch.dict(os.environ, ENV)
    def test_delivery_is_claimed_only_once_and_includes_unsubscribe(self):
        claimed = False
        statuses = []
        article = story("AI & <news>")

        def db_request(_config, path, **kwargs):
            nonlocal claimed
            result = Mock()
            if path == "rpc/briefing_recipients":
                result.json.return_value = [{"user_id": USER_ID, "email": "reader@example.com", "preferences": PREFERENCES}]
            elif path == "rpc/claim_briefing":
                result.json.return_value = not claimed
                claimed = True
            else:
                statuses.append(kwargs["data"]["status"])
            return result

        with patch.object(email_delivery, "supabase_request", side_effect=db_request), \
             patch.object(email_delivery, "recommend", return_value=([article], False)), \
             patch.object(email_delivery.requests, "post") as send:
            send.return_value.raise_for_status.return_value = None
            now = datetime(2026, 11, 27, 2, 30, tzinfo=timezone.utc)
            self.assertEqual(email_delivery.run(now), 0)
            self.assertEqual(email_delivery.run(now), 0)
            send.assert_called_once()
            self.assertEqual(statuses, ["sent"])
            payload = send.call_args.kwargs["json"]
            self.assertIn("AI &amp; &lt;news&gt;", payload["html"])
            self.assertIn("List-Unsubscribe-Post", payload["headers"])
            self.assertIn("briefing/", send.call_args.kwargs["headers"]["Idempotency-Key"])

    @patch.dict(os.environ, ENV)
    def test_ambiguous_provider_failure_is_not_retried(self):
        statuses = []
        article = story()

        def db_request(_config, path, **kwargs):
            result = Mock()
            if path == "rpc/briefing_recipients":
                result.json.return_value = [{"user_id": USER_ID, "email": "reader@example.com", "preferences": PREFERENCES}]
            elif path == "rpc/claim_briefing":
                result.json.return_value = True
            else:
                statuses.append(kwargs["data"]["status"])
            return result

        with patch.object(email_delivery, "supabase_request", side_effect=db_request), \
             patch.object(email_delivery, "recommend", return_value=([article], False)), \
             patch.object(email_delivery.requests, "post", side_effect=requests.Timeout()), \
             self.assertLogs("api.email_delivery", level="ERROR"):
            self.assertEqual(email_delivery.run(datetime(2026, 11, 27, 2, 30, tzinfo=timezone.utc)), 1)
            self.assertEqual(statuses, ["uncertain"])


    @patch.dict(os.environ, EMAILJS_ENV)
    def test_emailjs_sends_the_daily_email_through_the_template(self):
        statuses = []

        def db_request(_config, path, **kwargs):
            result = Mock()
            if path == "rpc/briefing_recipients":
                result.json.return_value = [{"user_id": USER_ID, "email": "reader@example.com", "preferences": PREFERENCES}]
            elif path == "rpc/claim_briefing":
                result.json.return_value = True
            else:
                statuses.append(kwargs["data"]["status"])
            return result

        with patch.object(email_delivery, "supabase_request", side_effect=db_request), \
             patch.object(email_delivery, "recommend", return_value=([story("AI & <news>")], False)), \
             patch.object(email_delivery, "EMAILJS_INTERVAL_SECONDS", 0), \
             patch.object(email_delivery.requests, "post") as send:
            send.return_value.ok = True
            self.assertEqual(email_delivery.run(datetime(2026, 11, 27, 2, 30, tzinfo=timezone.utc)), 0)
        self.assertEqual(statuses, ["sent"])
        self.assertEqual(send.call_args.args[0], email_delivery.EMAILJS_URL)
        payload = send.call_args.kwargs["json"]
        self.assertEqual([payload["service_id"], payload["template_id"], payload["user_id"], payload["accessToken"]],
                         ["service_test", "template_test", "public-key", "private-key"])
        params = payload["template_params"]
        self.assertEqual(params["to_email"], "reader@example.com")
        self.assertIn("AI &amp; &lt;news&gt;", params["message_html"])
        self.assertIn("http://localhost:5173/api/briefing/unsubscribe?token=", params["message_html"])

    @patch.dict(os.environ, EMAILJS_ENV)
    def test_refused_email_releases_its_claim_for_a_later_check(self):
        updates = []

        def db_request(_config, path, **kwargs):
            result = Mock()
            if path == "rpc/briefing_recipients":
                result.json.return_value = [{"user_id": USER_ID, "email": "reader@example.com", "preferences": PREFERENCES}]
            elif path == "rpc/claim_briefing":
                result.json.return_value = True
            else:
                updates.append(kwargs.get("method"))
            return result

        refusal = Mock(ok=False, status_code=400, text="The template ID is invalid", reason="Bad Request")
        with patch.object(email_delivery, "supabase_request", side_effect=db_request), \
             patch.object(email_delivery, "recommend", return_value=([story()], False)), \
             patch.object(email_delivery, "EMAILJS_INTERVAL_SECONDS", 0), \
             patch.object(email_delivery.requests, "post", return_value=refusal), \
             self.assertLogs("api.email_delivery", level="ERROR") as logs:
            self.assertEqual(email_delivery.run(datetime(2026, 11, 27, 2, 30, tzinfo=timezone.utc)), 1)
        self.assertEqual(updates, ["DELETE"])
        self.assertIn("The template ID is invalid", "\n".join(logs.output))

    def test_email_shows_only_web_photos_and_fits_one_emailjs_request(self):
        long_story = RecommendedArticle(
            title="A long headline " * 15, source="Example News", published="", url="https://example.com/" + "a" * 300,
            context="word " * 300, image_url="https://images.example.com/" + "b" * 500,
            reason=RecommendationReason(kind="topic", label="A long followed topic"))
        stories = [long_story] * (email_delivery.BRIEFING_STORIES - 1)
        stories.append(story().model_copy(update={"image_url": "javascript:alert(1)"}))
        with patch.object(email_delivery, "recommend", return_value=(stories, False)):
            email = email_delivery.build_email("reader@example.com", PREFERENCES, "2026-12-14", "https://news.example.com",
                                               "https://news.example.com/api/briefing/unsubscribe?token=x")
        self.assertIn('src="https://images.example.com/', email.html)
        self.assertNotIn("javascript:", email.html)
        # EmailJS's free plan takes requests of up to 50 KB.
        request = json.dumps({"template_params": {"to_email": email.to, "subject": email.subject,
                                                  "message_html": email.html}})
        self.assertLess(len(request.encode()), 40_000)

    @patch.dict(os.environ, {**ENV, "BRIEFING_FROM": "", "PUBLIC_APP_URL": ""})
    def test_test_briefing_needs_only_a_resend_key(self):
        with patch.object(email_delivery, "recommend", return_value=([story()], False)), \
             patch.object(email_delivery.requests, "post") as send:
            send.return_value.ok = True
            self.assertEqual(email_delivery.send_test("me@example.com", ["world"], [], []), "Resend")
        payload = send.call_args.kwargs["json"]
        self.assertEqual((payload["from"], payload["to"]), (email_delivery.TEST_SENDER, ["me@example.com"]))
        self.assertTrue(payload["subject"].startswith("[Test] "))
        self.assertNotIn("headers", payload)

    @patch.dict(os.environ, REQUEST_ONLY_ENV)
    def test_send_now_emails_only_the_confirmed_address_of_the_signed_in_reader(self):
        account = Mock(status_code=200)
        account.json.return_value = {"id": USER_ID, "email": "reader@example.com", "email_confirmed_at": "2026-11-01T10:00:00Z"}
        profile = Mock(status_code=200)
        profile.json.return_value = [{"preferences": PREFERENCES}]
        client = TestClient(app)
        signed_in = {"Authorization": "Bearer reader-token"}
        as_reader = {"apikey": "sb_publishable_test", "Authorization": "Bearer reader-token"}
        with patch.object(email_delivery.requests, "get", return_value=account) as lookup, \
             patch.object(email_delivery.requests, "request", return_value=profile) as read, \
             patch.object(email_delivery, "recommend", return_value=([story()], False)), \
             patch.object(email_delivery, "EMAILJS_INTERVAL_SECONDS", 0), \
             patch.object(email_delivery.requests, "post") as send, \
             patch.dict(email_delivery._last_requests, clear=True):
            send.return_value.ok = True
            response = client.post("/api/briefing/email", headers=signed_in, json={"to": "someone@example.org"})
            self.assertEqual(response.json(), {"sentTo": "reader@example.com"})
            # Without the secret key, the server sees only what the reader's own session may.
            self.assertEqual(lookup.call_args.kwargs["headers"], as_reader)
            self.assertEqual(read.call_args.kwargs["headers"], as_reader)
            params = send.call_args.kwargs["json"]["template_params"]
            self.assertEqual(params["to_email"], "reader@example.com")
            # This server cannot turn off daily emails, so its email offers no unsubscribe link.
            self.assertNotIn("/api/briefing/unsubscribe", params["message_html"])
            self.assertIn("Change when it arrives", params["message_html"])
            again = client.post("/api/briefing/email", headers=signed_in)
            self.assertEqual(again.status_code, 429)
            self.assertIn("Retry-After", again.headers)
            send.assert_called_once()
        self.assertEqual(client.get("/api/briefing/email/status").json(), {"configured": True, "dailyEmails": False})

    def test_server_without_the_secret_key_sends_briefings_only_on_request(self):
        with patch.dict(os.environ, REQUEST_ONLY_ENV), self.assertLogs("uvicorn.error", "INFO") as logs:
            self.assertIsNone(email_delivery.start_daily_briefings())
        self.assertIn("on request only, through EmailJS", logs.output[0])
        self.assertIn("SUPABASE_SERVICE_ROLE_KEY, BRIEFING_UNSUBSCRIBE_SECRET", logs.output[0])

    @patch.dict(os.environ, EMAILJS_ENV)
    def test_send_now_needs_a_valid_session_and_a_working_publishable_key(self):
        client = TestClient(app)
        expired = Mock(status_code=403, text='{"code":403,"error_code":"bad_jwt","msg":"invalid JWT"}')
        expired.json.return_value = {"code": 403, "error_code": "bad_jwt", "msg": "invalid JWT"}
        wrong_key = Mock(status_code=401, text='{"message":"Invalid API key","hint":"Double check your API key."}')
        wrong_key.json.return_value = {"message": "Invalid API key", "hint": "Double check your API key."}
        with patch.object(email_delivery.requests, "post") as send:
            with patch.object(email_delivery.requests, "get", return_value=expired):
                self.assertEqual(client.post("/api/briefing/email", headers={"Authorization": "Bearer old"}).status_code, 401)
            with patch.object(email_delivery.requests, "get", return_value=wrong_key):
                response = client.post("/api/briefing/email", headers={"Authorization": "Bearer current"})
                self.assertEqual(response.status_code, 503)
                self.assertIn("SUPABASE_PUBLISHABLE_KEY", response.json()["detail"])
            self.assertEqual(client.post("/api/briefing/email").status_code, 401)
        send.assert_not_called()

    def test_new_secret_keys_go_only_in_the_apikey_header(self):
        with patch.object(email_delivery.requests, "request") as call:
            call.return_value.status_code = 200
            for key, headers in [("sb_secret_abc", {"apikey": "sb_secret_abc"}),
                                 ("eyJlegacy", {"apikey": "eyJlegacy", "Authorization": "Bearer eyJlegacy"})]:
                email_delivery.supabase_request(email_delivery.SupabaseConfig("https://example.supabase.co", key), "rpc/x")
                self.assertEqual(call.call_args.kwargs["headers"], headers)

    def test_email_links_may_point_to_localhost_but_other_hosts_need_https(self):
        for origin, allowed in [("http://localhost:5173", True), ("https://news.example.com", True),
                                ("http://news.example.com", False), ("https://news.example.com/app", False)]:
            with self.subTest(origin=origin), patch.dict(os.environ, {**EMAILJS_ENV, "PUBLIC_APP_URL": origin}):
                if allowed:
                    self.assertEqual(email_delivery.delivery_config().origin, origin)
                else:
                    with self.assertRaises(email_delivery.NotConfigured):
                        email_delivery.delivery_config()


if __name__ == "__main__":
    unittest.main()
