import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient

from api import news
from api.main import app
from api.models import Article


def article(title: str, days_ago: int) -> Article:
    return Article(
        title=title,
        source="Example",
        url=f"https://example.com/{days_ago}",
        published=(datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat(),
        context="",
    )


class LookbackTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.category = news.CATEGORIES_BY_ID["world"]

    def test_api_accepts_week_and_month_for_news_and_recommendations(self):
        with patch("api.main.get_news", return_value=news.NewsResult((article("Test headline", 1),), False)), \
             patch("api.main.recommend", return_value=([], False)):
            for hours in (168, 720):
                with self.subTest(hours=hours):
                    response = self.client.get("/api/news", params={"category": "world", "hours": hours})
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json()["hours"], hours)
                    response = self.client.get("/api/recommendations", params={"section": "world", "hours": hours})
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json()["hours"], hours)
            for path, params in [
                ("/api/news", {"category": "world", "hours": 721}),
                ("/api/recommendations", {"section": "world", "hours": 721}),
            ]:
                self.assertEqual(self.client.get(path, params=params).status_code, 422)

    def test_briefing_accepts_month_but_not_more(self):
        with patch("api.main.get_news", return_value=news.NewsResult((article("Test headline", 1),), False)), \
             patch("api.main.summarize_headlines", return_value="Briefing"):
            body = {"category": "world", "hours": 720, "limit": 10, "apiKey": "test-key"}
            self.assertEqual(self.client.post("/api/briefing", json=body).status_code, 200)
            body["hours"] = 721
            self.assertEqual(self.client.post("/api/briefing", json=body).status_code, 422)

    def test_publisher_feeds_respect_week_and_month(self):
        category = news.NewsCategory("test", "Test", "test", (("Example", "https://example.com/feed"),))
        items = [article("Recent story", 4), article("Earlier story", 15), article("Expired story", 31)]
        with patch.object(news, "_cached_publisher_feed", return_value=items):
            week = news.fetch_publisher_feeds(category, 168)
            month = news.fetch_publisher_feeds(category, 720)
        self.assertEqual([item.title for item in week], ["Recent story"])
        self.assertEqual([item.title for item in month], ["Recent story", "Earlier story"])

    def test_newsapi_uses_and_enforces_requested_window(self):
        response = Mock()
        response.json.return_value = {
            "status": "ok",
            "articles": [
                {"title": "World recent", "url": "https://example.com/4", "publishedAt": article("recent", 4).published},
                {"title": "World earlier", "url": "https://example.com/15", "publishedAt": article("earlier", 15).published},
                {"title": "World expired", "url": "https://example.com/31", "publishedAt": article("expired", 31).published},
            ],
        }
        with patch.object(news.requests, "get", return_value=response) as get:
            month = news._fetch_newsapi_articles(self.category, 720)
            start = datetime.fromisoformat(get.call_args.kwargs["params"]["from"].replace("Z", "+00:00"))
            week = news._fetch_newsapi_articles(self.category, 168)
        self.assertEqual([item.title for item in month], ["World recent", "World earlier"])
        self.assertEqual([item.title for item in week], ["World recent"])
        self.assertLess(abs((datetime.now(timezone.utc) - start - timedelta(days=30)).total_seconds()), 5)

    def test_google_search_uses_requested_window(self):
        for hours, expected in ((168, "7d"), (720, "30d")):
            with self.subTest(hours=hours):
                query = parse_qs(urlparse(news.google_news_url("", hours, "topic")).query)["q"][0]
                self.assertEqual(query, f"topic when:{expected}")


if __name__ == "__main__":
    unittest.main()
