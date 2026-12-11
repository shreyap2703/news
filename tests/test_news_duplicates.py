import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from api import news
from api.models import Article
from api.recommendations import recommend


def article(title: str, url: str, context: str = "", source: str = "Example", age_hours: int = 0) -> Article:
    return Article(
        title=title,
        source=source,
        url=url,
        published=(datetime.now(timezone.utc) - timedelta(hours=age_hours)).isoformat(),
        context=context,
    )


class DuplicateStoryTests(unittest.TestCase):
    def setUp(self):
        news.clear_cache()
        self.category = news.CATEGORIES_BY_ID["india"]

    def test_section_deduplicates_before_applying_headline_limit(self):
        original = article("Delhi metro opens new airport express rail line", "https://example.com/1")
        duplicate = article("New Delhi airport express metro rail line opens", "https://example.com/2")
        other = article("New wildlife sanctuary opens in Kerala", "https://example.com/3")
        with patch.object(news, "fetch_news_articles", return_value=[original, duplicate, other]):
            result = news.get_news(self.category, 24, 2)
        self.assertEqual(result.articles, (original, other))

    def test_differently_worded_headlines_with_matching_descriptions(self):
        first = article(
            "Mumbai schools close as city faces storm", "https://example.com/1",
            "A powerful storm caused Mumbai schools to close on Monday as heavy rain disrupted transport across the city",
        )
        second = article(
            "Heavy storm causes closures at Mumbai schools", "https://example.com/2",
            "Heavy rain disrupted transport across Mumbai on Monday as a powerful storm caused schools to close",
        )
        self.assertTrue(news.same_story(first, second))

    def test_related_event_with_different_headlines_and_no_descriptions(self):
        first = article(
            "Verstappen and Hadjar detail damage caused to Red Bull", "https://example.com/1"
        )
        second = article(
            "Verstappen blames Hadjar incident for damaged Red Bull car at Qatar GP", "https://example.com/2"
        )
        self.assertTrue(news.same_story(first, second))

    def test_distinct_updates_and_old_stories_are_kept(self):
        first = article("India defeat England in first cricket test at Mumbai", "https://example.com/1")
        second = article("India defeat England in second cricket test at Mumbai", "https://example.com/2")
        older = article("England defeat India in first cricket test at Mumbai", "https://example.com/3", age_hours=72)
        self.assertFalse(news.same_story(first, second))
        self.assertFalse(news.same_story(first, older))

    def test_shared_subject_alone_does_not_remove_distinct_stories(self):
        first = article(
            "Modi meets BJP panel ahead of delimitation bill", "https://example.com/1",
            "Government sources expect support for the bill when it is presented to Parliament.",
        )
        second = article(
            "Parliament begins debate on delimitation bill", "https://example.com/2",
            "Legislators debate how seats should be allocated and discuss changes in representation.",
        )
        self.assertFalse(news.same_story(first, second))

    def test_recommendations_filter_hidden_sources_before_deduplicating(self):
        first = article("Delhi metro opens new airport express rail line", "https://example.com/1", source="Hidden")
        second = article("New Delhi airport express metro rail line opens", "https://example.com/2", source="Visible")
        with patch.object(news, "fetch_news_articles", return_value=[first, second]):
            stories, _ = recommend(["india"], [], [], [], ["Hidden"], 24, 10)
        self.assertEqual([story.source for story in stories], ["Visible"])


if __name__ == "__main__":
    unittest.main()
