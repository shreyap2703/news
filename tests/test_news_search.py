import unittest
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from unittest.mock import Mock, patch

from api import news, recommendations
from api.main import list_categories, read_news
from api.models import Article
from api.recommendations import recommend


def article(title: str, url: str) -> Article:
    return Article(title=title, source="Example", url=url, published="", context="")


class NewsSearchTests(unittest.TestCase):
    def setUp(self):
        news.clear_cache()
        self.category = news.CATEGORIES_BY_ID["world"]

    def test_search_combines_provider_and_publisher_results_without_duplicates(self):
        publisher = article("Oscar Piastri on the podium", "https://example.com/piastri")
        duplicate = article("Oscar Piastri on the podium", "https://news.google.com/story")
        google = article("Piastri reflects on the race", "https://news.google.com/other")
        with patch.object(news, "fetch_publisher_feeds", return_value=[publisher]), \
             patch.object(news, "_newsapi_key", return_value=""), \
             patch.object(news, "fetch_bing_news", return_value=[]), \
             patch.object(news, "fetch_google_news", return_value=[duplicate, google]) as fetch_google:
            result = news.get_news(self.category, 24, 10, search="Oscar Piastri")
        self.assertEqual(result.articles, (publisher, google))
        fetch_google.assert_called_once_with(self.category, 24, search="Oscar Piastri")

    def test_search_puts_stories_with_pictures_or_text_first(self):
        google = article("Hyderabad metro expands", "https://news.google.com/metro")
        google_copy = article("Hyderabad council budget", "https://news.google.com/budget")
        bing = Article(title="Hyderabad council budget", source="Example", url="https://example.com/budget",
                       published="2026-12-08T10:00:00Z", context="The council passed its budget.",
                       image_url="https://example.com/budget.jpg")
        with patch.object(news, "fetch_publisher_feeds", return_value=[]), \
             patch.object(news, "_newsapi_key", return_value=""), \
             patch.object(news, "fetch_bing_news", return_value=[bing]), \
             patch.object(news, "fetch_google_news", return_value=[google, google_copy]):
            result = news.fetch_news_articles(self.category, 24, search="Hyderabad")
        self.assertEqual(result, [bing, google])

    def test_recommendations_include_local_news_for_each_city(self):
        def read(interest, hours, limit):
            label = interest.reason.label
            return recommendations._Reading([article(f"{label} local news", f"https://example.com/{label}")])

        with patch.object(recommendations, "_read", side_effect=read):
            stories, _ = recommend([], [], ["Hyderabad, Telangana", "Bengaluru", " hyderabad "], [], [], 24, 10)
        self.assertEqual([story.reason.label for story in stories], ["Hyderabad", "Bengaluru"])

    def test_city_news_leaves_out_the_other_place_with_the_same_name(self):
        telangana = article("Hyderabad metro adds trains against Pakistan match crowds", "https://example.in/metro")
        stories = [
            telangana,
            article("Hyderabad Municipal Corporation audit", "https://www.dawn.com/news/1"),
            Article(title="Water shortage in Hyderabad", source="Dawn on MSN", url="https://msn.com/a", published="", context=""),
            article("Rain floods Hyderabad, Sindh", "https://example.com/sindh"),
            article("Hyderabad traders protest", "https://www.thenews.com.pk/story"),
        ]
        stories[1] = stories[1].model_copy(update={"source": "Dawn ePaper"})
        found = news.NewsResult(tuple(stories), using_fallback=False)
        with patch.object(recommendations, "get_news", return_value=found):
            telangana_stories, _ = recommend([], [], ["Hyderabad, Telangana"], [], [], 24, 10)
            sindh_stories, _ = recommend([], [], ["Hyderabad, Sindh"], [], [], 24, 10)
        self.assertEqual([story.url for story in telangana_stories], [telangana.url])
        self.assertEqual(len(sindh_stories), len(stories))

    def test_search_uses_google_when_configured_newsapi_finds_nothing(self):
        google = article("Climate change report", "https://example.com/climate")
        with patch.object(news, "fetch_publisher_feeds", return_value=[]), \
             patch.object(news, "_newsapi_key", return_value="configured"), \
             patch.object(news, "_fetch_newsapi_articles", return_value=[]), \
             patch.object(news, "fetch_bing_news", return_value=[]), \
             patch.object(news, "fetch_google_news", return_value=[google]):
            self.assertEqual(news.fetch_news_articles(self.category, 24, search="climate change"), [google])

    def test_search_uses_bing_when_google_is_unavailable(self):
        bing = article("Max Verstappen at the Grand Prix", "https://example.com/max")
        with patch.object(news, "fetch_publisher_feeds", return_value=[]), \
             patch.object(news, "_newsapi_key", return_value=""), \
             patch.object(news, "fetch_google_news", return_value=[]), \
             patch.object(news, "fetch_bing_news", return_value=[bing]) as fetch_bing:
            result = news.get_news(self.category, 24, 10, search="max verstappen")
        self.assertEqual(result.articles, (bing,))
        self.assertFalse(result.using_fallback)
        fetch_bing.assert_called_once_with("max verstappen", 24)

    def test_bing_search_parses_relevant_recent_articles_and_images(self):
        now = datetime.now(timezone.utc)
        recent = format_datetime(now - timedelta(hours=2))
        old = format_datetime(now - timedelta(hours=48))
        response = Mock()
        response.content = f"""\
<rss xmlns:News="https://www.bing.com/news"><channel>
  <item>
    <title>Verstappen discusses the race</title>
    <link>http://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fexample.com%2Fstory</link>
    <description>Max Verstappen discusses his performance in the recent race.</description>
    <pubDate>{recent}</pubDate>
    <News:Source>Example Sports</News:Source>
    <News:Image>http://www.bing.com/th?id=test</News:Image>
  </item>
  <item><title>Max Verstappen old race</title><link>https://example.com/old</link><pubDate>{old}</pubDate></item>
  <item><title>Unrelated sports</title><link>https://example.com/other</link><pubDate>{recent}</pubDate></item>
  <item><title>Max Verstappen undated</title><link>https://example.com/undated</link></item>
</channel></rss>""".encode()
        session = Mock()
        session.get.return_value = response
        with patch.object(news, "_session", return_value=session):
            result = news.fetch_bing_news("max verstappen", 24)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0].source, "Example Sports")
        self.assertEqual(result[0].url, "https://example.com/story")
        self.assertEqual(result[0].image_url, "https://www.bing.com/th?id=test")

    def test_search_never_returns_unrelated_backup_headlines(self):
        with patch.object(news, "fetch_news_articles", return_value=[]):
            searched = news.get_news(self.category, 24, 10, search="no such topic")
            section = news.get_news(self.category, 24, 10)
        self.assertTrue(searched.using_fallback)
        self.assertEqual(searched.articles, ())
        self.assertTrue(section.using_fallback)
        self.assertTrue(section.articles)

    def test_publisher_matches_short_and_non_latin_searches(self):
        for search, matching, unrelated in [
            ("AI", "AI changes medicine", "Daily market news"),
            ("UK", "UK election", "Ukraine election"),
            ("भारत", "भारत की खबर", "World news"),
        ]:
            with self.subTest(search=search):
                self.assertTrue(news._matches_search(matching, search))
                self.assertFalse(news._matches_search(unrelated, search))

    def test_newsapi_search_respects_lookback_window(self):
        now = datetime.now(timezone.utc)
        response = Mock()
        response.json.return_value = {
            "status": "ok",
            "articles": [
                {"title": "Climate report", "url": "https://example.com/recent",
                 "publishedAt": (now - timedelta(hours=2)).isoformat()},
                {"title": "Climate research", "url": "https://example.com/old",
                 "publishedAt": (now - timedelta(hours=48)).isoformat()},
            ],
        }
        with patch.object(news.requests, "get", return_value=response):
            result = news._fetch_newsapi_articles(self.category, 24, search="climate")
        self.assertEqual([item.url for item in result], ["https://example.com/recent"])

    def test_new_sections_serve_headlines_and_recommendations(self):
        labels = {category.id: category.label for category in list_categories()}
        for section, label, title in [
            ("sports", "Sports", "Football team wins final"),
            ("entertainment", "Entertainment", "Film festival opens"),
        ]:
            with self.subTest(section=section):
                self.assertEqual(labels[section], label)
                item = article(title, f"https://example.com/{section}").model_copy(
                    update={"published": datetime.now(timezone.utc).isoformat()}
                )
                news.clear_cache()
                with patch.object(news, "_cached_publisher_feed", return_value=[item]):
                    response = read_news(section, 24, 10, None, False)
                    recommendations, used_backup = recommend([section], [], [], [], [], 24, 10)
                self.assertFalse(response.using_fallback)
                self.assertEqual([story.title for story in response.articles], [title])
                self.assertFalse(used_backup)
                self.assertEqual([story.title for story in recommendations], [title])
                self.assertEqual(recommendations[0].reason.section_id, section)

    def test_new_sections_have_no_fabricated_backup_stories(self):
        for section in ("sports", "entertainment"):
            with self.subTest(section=section), patch.object(news, "fetch_news_articles", return_value=[]):
                result = news.get_news(news.CATEGORIES_BY_ID[section], 24, 10)
                self.assertTrue(result.using_fallback)
                self.assertEqual(result.articles, ())


if __name__ == "__main__":
    unittest.main()
