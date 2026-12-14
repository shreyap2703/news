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

    def _expire(self, seconds_ago: float) -> None:
        with news._cache_lock:
            for key, (_, result) in news._cache.items():
                news._cache[key] = (news.time.monotonic() - seconds_ago, result)
        with news._feed_cache_lock:
            news._feed_cache.clear()

    def test_expired_headlines_are_served_at_once_and_refreshed_in_background(self):
        with patch.object(news, "_read_publisher_feed", return_value=[story("old")]) as read, \
                patch.object(news._refresh_pool, "submit", side_effect=lambda refresh: refresh()):
            news.get_news(self.category, 24, 10)
            self._expire(60)
            read.return_value = [story("new")]
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "old")
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "new")

            self._expire(news.STALE_CACHE_SECONDS + 60)
            read.return_value = [story("newest")]
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "newest")

    def test_background_refresh_keeps_live_headlines_when_feeds_fail(self):
        with patch.object(news, "_read_publisher_feed", return_value=[story("old")]) as read, \
                patch.object(news._refresh_pool, "submit", side_effect=lambda refresh: refresh()):
            news.get_news(self.category, 24, 10)
            self._expire(60)
            read.return_value = []
        with patch.object(news, "fetch_news_articles", return_value=[]), \
                patch.object(news._refresh_pool, "submit", side_effect=lambda refresh: refresh()):
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "old")
            self.assertEqual(news.get_news(self.category, 24, 10).articles[0].title, "old")

    def test_story_image_is_read_from_the_page_only_when_the_feed_has_none(self):
        pictured = story("pictured").model_copy(update={"image_url": "https://example.com/feed.jpg"})
        with patch.object(news, "_read_publisher_feed", return_value=[story("plain"), pictured]), \
                patch.object(news, "_read_article_page", return_value=news.ArticleDetails(image_url="https://example.com/page.jpg")) as page:
            news.get_news(self.category, 24, 10)
            self.assertEqual(news.get_story_image("https://example.com/plain").image_url, "https://example.com/page.jpg")
            self.assertEqual(news.get_story_image("https://example.com/pictured").image_url, "https://example.com/feed.jpg")
            self.assertIsNone(news.get_story_image("https://example.com/not-listed"))
            self.assertEqual(page.call_count, 1)

    def test_story_image_still_being_read_is_reported_as_pending(self):
        release = threading.Event()

        def slow_page(_url, _title):
            release.wait(5)
            return news.ArticleDetails(image_url="https://example.com/slow.jpg")

        with patch.object(news, "_read_publisher_feed", return_value=[story("slow")]), \
                patch.object(news, "_read_article_page", side_effect=slow_page), \
                patch.object(news, "STORY_IMAGE_DEADLINE_SECONDS", 0.05):
            news.get_news(self.category, 24, 10)
            try:
                self.assertTrue(news.get_story_image("https://example.com/slow").pending)
            finally:
                release.set()
            news.STORY_IMAGE_DEADLINE_SECONDS = 5
            image = news.get_story_image("https://example.com/slow")
            self.assertEqual((image.image_url, image.pending), ("https://example.com/slow.jpg", False))


if __name__ == "__main__":
    unittest.main()
