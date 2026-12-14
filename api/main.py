"""FastAPI entry point: JSON API for the React app, plus the built UI when web/dist exists."""

import html
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path, PurePath
from typing import Annotated

import openai
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query
import requests
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import StringConstraints
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import Response
from starlette.types import Scope

from .ask import answer_in_english, answer_question, describe_error, nvidia_api_key
from .briefing import summarize_headlines
from .email_delivery import (
    ENV_FILE,
    EmailNotConfirmed,
    EmailServiceError,
    NoStories,
    NotConfigured,
    NotSignedIn,
    TooSoon,
    request_config,
    send_briefing_now,
    start_daily_briefings,
    unsubscribe,
    unsubscribe_secret,
    verify_unsubscribe_token,
)
from .models import (
    Article,
    AskRequest,
    BriefingEmailSent,
    BriefingEmailStatus,
    BriefingRequest,
    BriefingResponse,
    Category,
    MAX_LOOKBACK_HOURS,
    NewsResponse,
    RecommendationsResponse,
    StoryImage,
    TrendingResponse,
    TranslationRequest,
    TranslationResponse,
)
from .news import (
    CATEGORIES,
    CATEGORIES_BY_ID,
    NewsCategory,
    clear_cache,
    get_article_for_questions,
    get_news,
    get_story_image,
    get_story_summary,
    get_story_timeline,
    get_trending,
)
from .recommendations import NoInterestsError, recommend
from .translation import translate_answer, translate_story

WEB_DIST_DIR = Path(__file__).resolve().parent.parent / "web" / "dist"
logger = logging.getLogger(__name__)
# One followed topic, muted topic, or publisher name in a recommendations request.
InterestText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


class SinglePageApp(StaticFiles):
    """Serves the built UI. Client-side routes such as /login get index.html, so reloading those pages works."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            # Unknown /api paths and missing files (names with an extension) keep their 404.
            requested = PurePath(path)
            if exc.status_code != 404 or requested.parts[:1] == ("api",) or "." in requested.name:
                raise
            return await super().get_response("index.html", scope)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Settings kept in .env (such as the email service's keys) fill in whatever the environment does not set.
    load_dotenv(ENV_FILE)
    app.state.daily_briefings = start_daily_briefings()
    yield
    if app.state.daily_briefings is not None:
        app.state.daily_briefings.stop()


app = FastAPI(
    title="The Daily Pulse API",
    version="1.0.0",
    description="Recent headlines from publishers' RSS feeds, with Google News RSS as the backup source.",
    lifespan=lifespan,
)


def _find_category(category_id: str) -> NewsCategory:
    category = CATEGORIES_BY_ID.get(category_id)
    if category is None:
        raise HTTPException(status_code=404, detail=f"Unknown news section: {category_id!r}.")
    return category


def _to_api_category(category: NewsCategory) -> Category:
    return Category(id=category.id, label=category.label)


def _openai_error_message(exc: openai.OpenAIError) -> str:
    body = getattr(exc, "body", None)
    if isinstance(body, dict) and isinstance(body.get("message"), str):
        return body["message"]
    return str(exc)


@app.get("/api/categories")
def list_categories() -> list[Category]:
    return [_to_api_category(category) for category in CATEGORIES]


@app.get("/api/news")
def read_news(
    category: Annotated[str, Query(description="Section id from /api/categories.")],
    hours: Annotated[int, Query(ge=1, le=MAX_LOOKBACK_HOURS, description="Look-back window in hours.")] = 24,
    limit: Annotated[int, Query(ge=1, le=50, description="Maximum number of headlines.")] = 30,
    q: Annotated[str | None, Query(description="Optional search term to override the default category topic.")] = None,
    refresh: Annotated[bool, Query(description="Clear cached headlines and publisher feeds, then fetch again.")] = False,
) -> NewsResponse:
    news_category = _find_category(category)
    result = get_news(news_category, hours, limit, refresh=refresh, search=q)
    return NewsResponse(
        category=_to_api_category(news_category),
        hours=hours,
        articles=list(result.articles),
        using_fallback=result.using_fallback,
    )


@app.get("/api/trending")
def read_trending(
    hours: Annotated[int, Query(ge=1, le=MAX_LOOKBACK_HOURS, description="Look-back window in hours.")] = 24,
    limit: Annotated[int, Query(ge=1, le=50, description="Maximum number of stories.")] = 30,
    refresh: Annotated[bool, Query(description="Clear cached headlines and publisher feeds, then fetch again.")] = False,
) -> TrendingResponse:
    result = get_trending(hours, limit, refresh=refresh)
    return TrendingResponse(hours=hours, articles=list(result.articles), using_fallback=result.using_fallback)


@app.get("/api/news/summary")
def read_story_summary(
    url: Annotated[str, Query(description="Article URL from a recent /api/news response.")],
) -> Article:
    """Return the story with a short summary combined from several outlets' coverage of it."""
    article = get_story_summary(url)
    if article is None:
        raise HTTPException(status_code=404, detail="Unknown story. Only stories listed by /api/news can be summarized.")
    return article


@app.get("/api/news/image")
def read_story_image(
    url: Annotated[str, Query(description="Article URL from a recent /api/news response.")],
) -> StoryImage:
    """Return a listed story's picture, from its page when the feed had none (Google News items never do)."""
    image = get_story_image(url)
    if image is None:
        raise HTTPException(status_code=404, detail="Unknown story. Only stories listed by /api/news have pictures.")
    return image


@app.get("/api/news/timeline")
def read_story_timeline(
    url: Annotated[str, Query(description="Article URL from a recent news feed.")],
) -> list[Article]:
    reports = get_story_timeline(url)
    if reports is None:
        raise HTTPException(status_code=404, detail="This story is no longer available. Refresh the headlines.")
    return reports


@app.post("/api/news/translate")
def translate_news(request: TranslationRequest) -> TranslationResponse:
    if not nvidia_api_key():
        raise HTTPException(status_code=503, detail="News translation requires NVIDIA_API_KEY on the API server.")
    article = get_story_summary(request.url)
    if article is None:
        raise HTTPException(status_code=404, detail="This story is no longer available for translation. Refresh the headlines.")
    try:
        title, context = translate_story(request.language, article.title, article.context)
    except openai.OpenAIError as exc:
        raise HTTPException(status_code=502, detail=describe_error(exc)) from exc
    except ValueError as exc:
        logger.warning("News translation failed: %s", exc)
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return TranslationResponse(title=title, context=context)


@app.get("/api/recommendations")
def read_recommendations(
    section: Annotated[
        list[str] | None, Query(max_length=20, description="Section ids from /api/categories, in the reader's order.")
    ] = None,
    topic: Annotated[
        list[InterestText] | None, Query(max_length=20, description="Topics the reader follows; their stories come first.")
    ] = None,
    city: Annotated[
        list[InterestText] | None,
        Query(max_length=10, description='Cities or states for local news, for example "Hyderabad, Telangana".'),
    ] = None,
    mute: Annotated[
        list[InterestText] | None, Query(max_length=20, description='Topics to leave out, for example "Crime" or "Live blogs".')
    ] = None,
    hide_source: Annotated[
        list[InterestText] | None, Query(alias="hideSource", max_length=50, description="Publishers to leave out.")
    ] = None,
    hours: Annotated[int, Query(ge=1, le=MAX_LOOKBACK_HOURS, description="Look-back window in hours.")] = 24,
    limit: Annotated[int, Query(ge=1, le=50, description="Maximum number of stories.")] = 30,
    refresh: Annotated[bool, Query(description="Clear cached headlines and publisher feeds, then fetch again.")] = False,
) -> RecommendationsResponse:
    """Return one feed combining the reader's sections, followed topics, and cities, each story with its reason."""
    if refresh:
        clear_cache()
    try:
        articles, using_fallback = recommend(
            section or [], topic or [], city or [], mute or [], hide_source or [], hours, limit
        )
    except NoInterestsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return RecommendationsResponse(hours=hours, articles=articles, using_fallback=using_fallback)


@app.post(
    "/api/news/ask",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/plain": {}}, "description": "The answer, streamed as plain text."}},
)
def ask_about_article(request: AskRequest) -> StreamingResponse:
    """Answer a question about a listed story from its article's text, with an NVIDIA-hosted model."""
    if not nvidia_api_key():
        raise HTTPException(
            status_code=503,
            detail="Ask AI is not set up yet: start the API server with an NVIDIA API key in NVIDIA_API_KEY "
            "(see the README).",
        )
    found = get_article_for_questions(request.url)
    if found is None:
        raise HTTPException(status_code=404, detail="Unknown story. Refresh the headlines, then ask again.")
    article, text = found
    try:
        if request.language == "en":
            answer = answer_question(article, text, request.question, request.history)
        else:
            # The answer is written in English, then translated a few sentences at a time: the fast models translate
            # into Hindi and Telugu more reliably than they write them.
            english = answer_in_english(article, text, request.question, request.history)
            answer = translate_answer(request.language, english)
    except openai.OpenAIError as exc:
        raise HTTPException(status_code=502, detail=describe_error(exc)) from exc
    except ValueError as exc:
        logger.warning("Ask AI translation failed: %s", exc)
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    # X-Accel-Buffering stops proxies such as nginx from holding the answer back until it is complete.
    return StreamingResponse(
        answer,
        media_type="text/plain; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@app.post("/api/briefing")
def create_briefing(request: BriefingRequest) -> BriefingResponse:
    news_category = _find_category(request.category)
    result = get_news(news_category, request.hours, request.limit)
    if not result.articles:
        raise HTTPException(status_code=404, detail="There are no headlines to summarize for this filter.")
    try:
        briefing = summarize_headlines(result.articles, request.api_key.get_secret_value())
    except openai.OpenAIError as exc:
        detail = f"Could not generate the AI briefing: {_openai_error_message(exc)}"
        raise HTTPException(status_code=502, detail=detail) from exc
    return BriefingResponse(briefing=briefing)


@app.get("/api/briefing/email/status")
def briefing_email_status() -> BriefingEmailStatus:
    """Whether this server can email briefings, and whether it is sending the daily ones."""
    try:
        request_config()
    except NotConfigured:
        return BriefingEmailStatus(configured=False, daily_emails=False)
    daily = getattr(app.state, "daily_briefings", None)
    return BriefingEmailStatus(configured=True, daily_emails=daily is not None and daily.running)


@app.post("/api/briefing/email")
def email_briefing(
    authorization: Annotated[str, Header(description="Bearer and the reader's Supabase access token.")] = "",
) -> BriefingEmailSent:
    """Email the signed-in reader today's briefing, at the confirmed address on their account."""
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(status_code=401, detail="Log in to email yourself the briefing.")
    try:
        return BriefingEmailSent(sent_to=send_briefing_now(token.strip()))
    except NotConfigured as exc:
        logger.warning("Briefing emails are not set up: %s", exc)
        raise HTTPException(status_code=503, detail=f"Briefing emails are not set up on this server yet. {exc}") from exc
    except NotSignedIn as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except EmailNotConfirmed as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except TooSoon as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": str(exc.seconds)}) from exc
    except NoInterestsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except NoStories as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except EmailServiceError as exc:
        logger.warning("A requested briefing email was not sent: %s", exc)
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except (requests.RequestException, ValueError) as exc:
        logger.exception("Could not email a requested briefing.")
        raise HTTPException(status_code=503, detail="Could not check your account with Supabase. Please try again.") from exc


def _unsubscribe_user(token: str) -> str:
    try:
        secret = unsubscribe_secret()
    except ValueError as exc:
        logger.error("Unsubscribe is not configured: %s", exc)
        raise HTTPException(status_code=503, detail="Unsubscribe is not configured.") from exc
    try:
        return verify_unsubscribe_token(token, secret)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="This unsubscribe link is invalid.") from exc


@app.get("/api/briefing/unsubscribe", response_class=HTMLResponse)
def unsubscribe_confirmation(token: Annotated[str, Query(max_length=128)]) -> HTMLResponse:
    _unsubscribe_user(token)
    action = f"/api/briefing/unsubscribe?token={html.escape(token, quote=True)}"
    return HTMLResponse(
        f'<!doctype html><html lang="en"><title>Unsubscribe</title><h1>Unsubscribe from daily briefings?</h1>'
        f'<form method="post" action="{action}"><button type="submit">Unsubscribe</button></form></html>',
        headers={"Referrer-Policy": "no-referrer", "Cache-Control": "no-store"},
    )


@app.post("/api/briefing/unsubscribe", response_class=HTMLResponse)
def unsubscribe_briefing(token: Annotated[str, Query(max_length=128)]) -> HTMLResponse:
    user_id = _unsubscribe_user(token)
    try:
        unsubscribe(user_id)
    except (requests.RequestException, ValueError) as exc:
        logger.exception("Could not unsubscribe a briefing recipient.")
        raise HTTPException(status_code=503, detail="Could not unsubscribe right now. Please try again.") from exc
    return HTMLResponse(
        '<!doctype html><html lang="en"><title>Unsubscribed</title><h1>Unsubscribed</h1>'
        '<p>You will no longer receive daily briefing emails.</p></html>',
        headers={"Referrer-Policy": "no-referrer", "Cache-Control": "no-store"},
    )


# Registered last so the /api routes above take precedence over the static files.
if WEB_DIST_DIR.is_dir():
    app.mount("/", SinglePageApp(directory=WEB_DIST_DIR, html=True), name="web")
else:

    @app.get("/", include_in_schema=False)
    def index() -> dict[str, str]:
        return {
            "message": "The Daily Pulse API is running. Run `npm run dev` in web/ for the UI, "
            "or `npm run build` there and restart this server to serve it from here."
        }
