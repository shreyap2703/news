import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from unittest.mock import patch

from api import news
from api.main import read_recommendations
from api.models import Article


def story(title: str) -> Article:
    return Article(
        title=title,
        source="Example",
        url=f"https://example.com/{title}",
        published=datetime.now(timezone.utc).isoformat(),
        context="",
    )


class RefreshTests(unittest.TestCase):
    def setUp(self):
        news.clear_cache()
        self.category = news.NewsCategory(
            "refresh-test", "Test", "test", (("Example", "https://example.com/feed"),)
        )

    def test_refresh_reloads_feeds_and_invalidates_other_categories(self):
        other = news.NewsCategory("refresh-other", "Other", "test", self.category.feeds)
        with patch.object(news, "_read_publisher_feed", side_effect=[[story("old")], [story("new")]]) as read:
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "old")
            self.assertEqual(news.get_news(other, 24, 10).articles[0].title, "old")
            self.assertEqual(news.get_news(self.category, 24, 10, refresh=True).articles[0].title, "new")
            self.assertEqual(news.get_news(other, 24, 10).articles[0].title, "new")
            self.assertEqual(read.call_count, 2)

    def test_recommendations_refresh_reloads_publisher_feeds(self):
        with patch.object(news, "_read_publisher_feed", return_value=[story("old")]) as read:
            self.assertEqual(news.get_news(news.CATEGORIES_BY_ID["world"], 24, 10).articles[0].title, "old")
            read.return_value = [story("new")]
            result = read_recommendations(
                section=["world"], topic=[], city=None, mute=[], hide_source=[], hours=24, limit=10, refresh=True
            )
        self.assertEqual(result.articles[0].title, "new")

    def test_older_in_flight_fetch_cannot_overwrite_refreshed_cache(self):
        started = threading.Event()
        release = threading.Event()
        call_lock = threading.Lock()
        calls = 0

        def read_feed(_source, _url):
            nonlocal calls
            with call_lock:
                calls += 1
                call = calls
            if call == 1:
                started.set()
                if not release.wait(5):
                    raise TimeoutError("Older feed request was not released")
                return [story("old")]
            return [story("new")]

        with patch.object(news, "_read_publisher_feed", side_effect=read_feed):
            with ThreadPoolExecutor(max_workers=1) as pool:
                pending = pool.submit(news.get_news, self.category, 24, 10)
                try:
                    self.assertTrue(started.wait(5))
                    refreshed = news.get_news(self.category, 24, 10, refresh=True)
                    self.assertEqual(refreshed.articles[0].title, "new")
                finally:
                    release.set()
                self.assertEqual(pending.result(timeout=5).articles[0].title, "old")
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "new")
            self.assertEqual(news._cached_publisher_feed(*self.category.feeds[0])[0].title, "new")


if __name__ == "__main__":
    unittest.main()
