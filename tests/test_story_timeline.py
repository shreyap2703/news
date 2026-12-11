import unittest
from unittest.mock import patch

from api import news
from api.models import Article


def article(title: str, url: str, published: str) -> Article:
    return Article(title=title, source="Example", url=url, published=published, context="")


class StoryTimelineTests(unittest.TestCase):
    def test_orders_dated_reports_and_excludes_missing_dates(self):
        current = article("Space agency announces launch date", "https://example.com/1", "2026-12-02T12:00:00Z")
        earlier = article("Space agency prepares for launch", "https://example.com/2", "2026-12-01T10:00:00Z")
        undated = article("Space agency launch delayed", "https://example.com/3", "")
        with patch.object(news, "_listed_articles", {current.url: (current, True)}), \
             patch.object(news, "_related_coverage", return_value=[undated, earlier]):
            self.assertEqual(news.get_story_timeline(current.url), [earlier, current])

    def test_unknown_and_insufficient_coverage(self):
        current = article("Space agency announces launch", "https://example.com/1", "2026-12-02T12:00:00Z")
        copy = article(current.title, "https://example.com/2", "2026-12-02T13:00:00Z")
        with patch.object(news, "_listed_articles", {current.url: (current, True)}), \
             patch.object(news, "_related_coverage", return_value=[copy]):
            self.assertIsNone(news.get_story_timeline("https://example.com/unknown"))
            self.assertEqual(news.get_story_timeline(current.url), [])


if __name__ == "__main__":
    unittest.main()
