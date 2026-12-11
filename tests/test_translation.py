import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from api import translation
from api.main import app
from api.models import Article
from api.translation import translate_answer, translate_story


def completion(content):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])


def translates(texts):
    """A fake model that translates each text it is sent with ``texts``."""
    return lambda **request: completion(texts[request["messages"][-1]["content"]])


class TranslationTests(unittest.TestCase):
    def setUp(self):
        translation.clear_cache()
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

    def test_headline_and_summary_are_translated_and_cached(self):
        with patch("api.translation.OpenAI") as factory:
            create = factory.return_value.chat.completions.create
            create.side_effect = translates({"Headline": "शीर्षक", "Summary": "सारांश"})
            self.assertEqual(translate_story("hi", "Headline", "Summary"), ("शीर्षक", "सारांश"))
            translate_story("hi", "Headline", "Summary")
            self.assertEqual(create.call_count, 2)

    def test_translation_cannot_invent_missing_summary(self):
        with patch("api.translation.OpenAI") as factory:
            create = factory.return_value.chat.completions.create
            create.side_effect = translates({"Headline": "शीर्षक"})
            self.assertEqual(translate_story("hi", "Headline", ""), ("शीर्षक", ""))
            create.assert_called_once()

    def test_empty_or_untranslated_response_is_an_error_that_is_tried_again(self):
        title = "Floods close roads across the state"
        with patch("api.translation.OpenAI") as factory:
            create = factory.return_value.chat.completions.create
            for content in ("", title):
                create.return_value = completion(content)
                with self.subTest(content=content), self.assertRaises(ValueError):
                    translate_story("hi", title, "")
            create.return_value = completion("बाढ़ से राज्य भर में सड़कें बंद")
            self.assertEqual(translate_story("hi", title, ""), ("बाढ़ से राज्य भर में सड़कें बंद", ""))

    def test_answer_keeps_its_lines_and_list_markers(self):
        answer = "Key facts:\n\n- First fact.\n- Second fact."
        texts = {"Key facts:": "मुख्य तथ्य:", "First fact.": "पहला तथ्य।", "Second fact.": "दूसरा तथ्य।"}
        with patch("api.translation.OpenAI") as factory:
            factory.return_value.chat.completions.create.side_effect = translates(texts)
            self.assertEqual("".join(translate_answer("hi", answer)), "मुख्य तथ्य:\n\n- पहला तथ्य।\n- दूसरा तथ्य।")

    def test_ask_ai_answers_hindi_readers_in_english_then_translates(self):
        with patch("api.main.nvidia_api_key", return_value="key"), \
             patch("api.main.get_article_for_questions", return_value=(self.article, "Article text")), \
             patch("api.main.answer_in_english", return_value="The answer.") as answer, \
             patch("api.main.translate_answer", return_value=iter(["जवाब।"])) as translate:
            response = self.client.post("/api/news/ask", json={"url": self.article.url, "question": "क्या हुआ?", "language": "hi"})
        self.assertEqual(response.text, "जवाब।")
        answer.assert_called_once()
        translate.assert_called_once_with("hi", "The answer.")


if __name__ == "__main__":
    unittest.main()
