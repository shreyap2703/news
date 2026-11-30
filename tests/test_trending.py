import unittest
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient

from api import news
from api.main import app
from api.models import Article


def article(title: str, source: str, age_hours: int, url: str) -> Article:
    return Article(
        title=title,
        source=source,
        url=url,
        published=(datetime.now(timezone.utc) - timedelta(hours=age_hours)).isoformat(),
        context="",
    )


class TrendingTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.world = news.CATEGORIES_BY_ID["world"]
        self.sports = news.CATEGORIES_BY_ID["sports"]
        self.latest = article("City opens a new public park", "First", 1, "https://example.com/new")
        self.covered = article("Delhi metro opens new airport express rail line", "First", 3, "https://example.com/a")
        self.copy = article("New Delhi airport express metro rail line opens", "Second", 4, "https://example.com/b")

    def test_combines_categories_and_ranks_coverage_before_limiting(self):
        def result(category, hours, limit, deduplicate):
            self.assertEqual(hours, 24)
            self.assertFalse(deduplicate)
            articles = (self.latest, self.covered) if category == self.world else (self.copy,)
            return news.NewsResult(articles, using_fallback=False)

        with patch.object(news, "CATEGORIES", (self.world, self.sports)), \
             patch.object(news, "get_news", side_effect=result), \
             patch.object(news, "_remember_listed") as remember:
            result = news.get_trending(24, 1)
        self.assertEqual(len(result.articles), 1)
        self.assertEqual(result.articles[0].url, self.covered.url)
        self.assertEqual(result.articles[0].category.id, "world")
        self.assertFalse(result.using_fallback)
        self.assertTrue(remember.call_args.kwargs["live"])

    def test_repeated_outlet_or_url_does_not_count_as_multiple_sources(self):
        duplicates = [
            self.covered,
            self.copy.model_copy(update={"source": "First News"}),
            self.covered.model_copy(update={"source": "Other"}),
        ]
        def result(category, hours, limit, deduplicate):
            return news.NewsResult((self.latest, *duplicates), using_fallback=False)

        with patch.object(news, "CATEGORIES", (self.world,)), patch.object(news, "get_news", side_effect=result):
            result = news.get_trending(24, 1)
        self.assertEqual(result.articles[0].url, self.latest.url)

    def test_live_stories_exclude_stale_backups_and_refresh_clears_once(self):
        def result(category, hours, limit, deduplicate):
            if category == self.world:
                return news.NewsResult((self.latest,), using_fallback=False)
            return news.NewsResult((self.copy,), using_fallback=True)

        with patch.object(news, "CATEGORIES", (self.world, self.sports)), \
             patch.object(news, "get_news", side_effect=result), patch.object(news, "clear_cache") as clear:
            result = news.get_trending(24, 10, refresh=True)
        clear.assert_called_once()
        self.assertEqual([item.url for item in result.articles], [self.latest.url])
        self.assertFalse(result.using_fallback)

    def test_backup_is_labeled_when_all_live_sources_are_unavailable(self):
        with patch.object(news, "CATEGORIES", (self.world,)), \
             patch.object(news, "get_news", return_value=news.NewsResult((self.latest,), using_fallback=True)):
            result = news.get_trending(24, 10)
        self.assertTrue(result.using_fallback)
        self.assertEqual(result.articles[0].url, self.latest.url)

    def test_api_validates_filters_and_returns_category(self):
        story = news.TrendingArticle(**self.latest.model_dump(), category={"id": "world", "label": "World"})
        with patch("api.main.get_trending", return_value=news.TrendingResult((story,), False)) as get_trending:
            response = self.client.get("/api/trending", params={"hours": 168, "limit": 10, "refresh": "true"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["articles"][0]["category"]["id"], "world")
        get_trending.assert_called_once_with(168, 10, refresh=True)
        self.assertEqual(self.client.get("/api/trending", params={"hours": 721}).status_code, 422)

    def test_simultaneous_identical_requests_share_one_feed_load(self):
        started = threading.Event()
        release = threading.Event()
        second_waiting = threading.Event()

        class SignalingFuture(Future):
            def result(self, timeout=None):
                second_waiting.set()
                return super().result(timeout)

        def result(category, hours, limit, deduplicate):
            started.set()
            if not release.wait(5):
                raise TimeoutError("Test did not release the feed request")
            return news.NewsResult((self.latest,), using_fallback=False)

        with patch.object(news, "CATEGORIES", (self.world,)), \
             patch.object(news, "get_news", side_effect=result) as get_news, \
             patch.object(news, "Future", SignalingFuture), \
             ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(news.get_trending, 24, 10)
            self.assertTrue(started.wait(5))
            second = pool.submit(news.get_trending, 24, 10)
            self.assertTrue(second_waiting.wait(5))
            release.set()
            self.assertEqual(first.result(timeout=5), second.result(timeout=5))
            self.assertEqual(get_news.call_count, 1)

    def test_failed_load_can_be_retried(self):
        with patch.object(news, "_load_trending", side_effect=ValueError("feed failed")) as load:
            for _ in range(2):
                with self.assertRaisesRegex(ValueError, "feed failed"):
                    news.get_trending(24, 10)
        self.assertEqual(load.call_count, 2)


if __name__ == "__main__":
    unittest.main()
