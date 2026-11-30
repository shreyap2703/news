import os
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock, patch

import requests
from fastapi import HTTPException

from api import email_delivery
from api.main import unsubscribe_briefing, unsubscribe_confirmation

USER_ID = "00000000-0000-4000-8000-000000000001"
SECRET = "a" * 32
PREFERENCES = {
    "dailyEmail": True, "emailTime": "08:00", "emailTimeZone": "Asia/Kolkata",
    "emailDays": "weekdays", "sections": ["world"], "followTopics": [],
    "city": "", "mutedTopics": [], "hiddenSources": [],
}
ENV = {
    "SUPABASE_URL": "https://example.supabase.co",
    "SUPABASE_SERVICE_ROLE_KEY": "test-key",
    "RESEND_API_KEY": "test-key",
    "BRIEFING_FROM": "News <news@example.com>",
    "PUBLIC_APP_URL": "https://news.example.com",
    "BRIEFING_UNSUBSCRIBE_SECRET": SECRET,
}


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
        article = SimpleNamespace(title="AI & <news>", source="Example", url="https://example.com/story")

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
        article = SimpleNamespace(title="News", source="Example", url="https://example.com/story")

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


if __name__ == "__main__":
    unittest.main()
