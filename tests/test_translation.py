import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.main import app
from api.models import Article
from api.translation import translate_story


class TranslationTests(unittest.TestCase):
    def setUp(self):
        translate_story.cache_clear()
        self.client = TestClient(app)
        self.article = Article(title="Headline", context="Summary", source="Example", published="", url="https://example.com")

    def test_api_only_translates_listed_stories(self):
        with patch("api.main.nvidia_api_key", return_value="key"), \
             patch("api.main.get_story_summary", return_value=self.article), \
             patch("api.main.translate_story", return_value=("शीर्षक", "सारांश")) as translate:
            response = self.client.post("/api/news/translate", json={"language": "hi", "url": self.article.url})
            self.assertEqual(response.json(), {"title": "शीर्षक", "context": "सारांश"})
            translate.assert_called_once_with("hi", "Headline", "Summary")
        with patch("api.main.nvidia_api_key", return_value="key"), patch("api.main.get_story_summary", return_value=None):
            self.assertEqual(self.client.post("/api/news/translate", json={"language": "hi", "url": self.article.url}).status_code, 404)
        self.assertEqual(self.client.post("/api/news/translate", json={"language": "fr", "url": self.article.url}).status_code, 422)

    def test_translation_keeps_fields_and_caches_results(self):
        completion = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(
            content='{"title":"शीर्षक","context":"सारांश"}'
        ))])
        with patch("api.translation.OpenAI") as factory:
            factory.return_value.chat.completions.create.return_value = completion
            self.assertEqual(translate_story("hi", "Headline", "Summary"), ("शीर्षक", "सारांश"))
            translate_story("hi", "Headline", "Summary")
            factory.return_value.chat.completions.create.assert_called_once()

    def test_invalid_or_incomplete_model_response_is_an_error(self):
        with patch("api.translation.OpenAI") as factory:
            for content in ('not json', '{"title":"शीर्षक","context":""}'):
                factory.return_value.chat.completions.create.return_value = SimpleNamespace(
                    choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
                )
                with self.subTest(content=content), self.assertRaises(ValueError):
                    translate_story("hi", "Headline", "Summary")

    def test_translation_cannot_invent_missing_summary(self):
        with patch("api.translation.OpenAI") as factory:
            factory.return_value.chat.completions.create.return_value = SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content='{"title":"शीर्षक","context":"Invented"}'))]
            )
            with self.assertRaises(ValueError):
                translate_story("hi", "Headline", "")


if __name__ == "__main__":
    unittest.main()
