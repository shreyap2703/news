import { hyphenateSync } from 'hyphen/en'
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { errorMessage, translateStory } from '../api.ts'
import { useLanguage } from '../language.ts'
import type { Article } from '../types.ts'
import { formatPublished } from '../published.ts'
import { readerPath } from '../reader.ts'
import { lookUpSummary } from '../storySummary.ts'
import { AskAiButton, AskAiPanel } from './AskAi.tsx'
import NoPicture from './NoPicture.tsx'
import SaveStoryButton from './SaveStoryButton.tsx'
import ShareStory from './ShareStory.tsx'
import StoryTimeline from './StoryTimeline.tsx'
import { Spinner } from './Status.tsx'

// Space kept between the headline and a picture centred on the whole card.
const IMAGE_HEADLINE_GAP = 16

/**
 * How far from the top of the card's content the picture should start: centred on the whole card when it stays clear
 * of the full-width headline, otherwise just below the headline. Only the text is measured (the picture's height
 * comes from its fixed aspect ratio, and the buttons' height rather than their position is used, since they sit at
 * the bottom of the card), so placing the picture never changes the answer. Null when the card has no picture.
 */
function pictureOffset(card: HTMLElement): number | null {
  const image = card.querySelector('.story-image')
  const title = card.querySelector('.story-title')
  const body = card.querySelector('.story-context, .spinner')
  const actions = card.querySelector('.story-actions')
  if (!image || !title || !body || !actions) return null
  const style = getComputedStyle(card)
  const actionStyle = getComputedStyle(actions)
  const top = card.getBoundingClientRect().top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop)
  const textHeight =
    body.getBoundingClientRect().bottom -
    top +
    parseFloat(getComputedStyle(body).marginBottom) +
    actions.getBoundingClientRect().height - parseFloat(actionStyle.paddingTop) - parseFloat(actionStyle.paddingBottom)
  const centred = (textHeight - image.getBoundingClientRect().height) / 2
  return Math.round(Math.max(centred, title.getBoundingClientRect().bottom - top + IMAGE_HEADLINE_GAP))
}

/** Re-measures pictureOffset whenever the card changes size: a new summary, a resized window, and so on. */
function usePictureOffset(card: HTMLElement | null): number | null {
  const [result, setResult] = useState<{ card: HTMLElement; offset: number | null } | null>(null)
  useEffect(() => {
    if (!card) return
    const observer = new ResizeObserver(() => setResult({ card, offset: pictureOffset(card) }))
    observer.observe(card)
    return () => observer.disconnect()
  }, [card])
  // A result measured on the previous story's card does not apply to this one.
  return result !== null && result.card === card ? result.offset : null
}

type StoryTranslation = Pick<Article, 'title' | 'context'>

// Shared by every carousel, like the summaries: "language:url" -> the story's headline and summary in that language.
const translationLookups = new Map<string, Promise<StoryTranslation>>()

function lookUpTranslation(url: string, language: 'hi' | 'te'): Promise<StoryTranslation> {
  const key = `${language}:${url}`
  let lookup = translationLookups.get(key)
  if (!lookup) {
    const started = translateStory(url, language)
    // A failed translation is asked for again the next time.
    started.catch(() => {
      if (translationLookups.get(key) === started) translationLookups.delete(key)
    })
    translationLookups.set(key, started)
    lookup = started
  }
  return lookup
}

interface StoryCarouselProps<T extends Article> {
  articles: T[]
  /** Display a shared snapshot without looking it up in the current server's news cache. */
  snapshot?: boolean
  /** Something to show beside the publisher's name, such as why a story is recommended. */
  renderTag?: (article: T) => ReactNode
  renderActions?: (article: T) => ReactNode
}

const openedStories = new Map<string, string>()

export default function StoryCarousel<T extends Article>({ articles, renderTag, renderActions, snapshot = false }: StoryCarouselProps<T>) {
  const { language, t } = useLanguage()
  const location = useLocation()
  const [index, setIndex] = useState(() => Math.max(0, articles.findIndex((article) => article.url === openedStories.get(location.key))))
  const previousArticles = useRef(articles)
  // Story URL -> the story with its combined summary, or null when none could be built.
  const [summaries, setSummaries] = useState<Partial<Record<string, Article | null>>>({})
  // Image URLs that failed to load, so the card drops the empty picture frame instead of showing a broken image.
  const [brokenImages, setBrokenImages] = useState<ReadonlySet<string>>(() => new Set())
  // The story whose Ask AI conversation is open, if any.
  const [chatUrl, setChatUrl] = useState<string | null>(null)
  const [timelineUrl, setTimelineUrl] = useState<string | null>(null)
  const timelinePanelId = useId()
  const chatPanelId = useId()
  const askButtonRef = useRef<HTMLButtonElement>(null)
  const [card, setCard] = useState<HTMLElement | null>(null)
  // "language:url" -> the story in that language, or why it could not be translated.
  const [translations, setTranslations] = useState<Partial<Record<string, StoryTranslation | { error: string }>>>({})
  const [translationAttempt, setTranslationAttempt] = useState(0)
  const pictureTop = usePictureOffset(card)
  const total = articles.length
  useEffect(() => {
    if (previousArticles.current !== articles) {
      previousArticles.current = articles
      setIndex(0)
    }
  }, [articles])

  const current = index < total ? index : 0
  const article = articles[current]
  const nextArticle = total > 1 ? articles[(current + 1) % total] : undefined
  const summary = article ? summaries[article.url] : undefined
  const shown = summary ?? article
  const summarizing = !snapshot && Boolean(article?.url) && summary === undefined

  // Translate the open story, and the next one so that it is ready when the reader moves on. The server summarizes a
  // story first if it has not yet, so this does not wait for the summary.
  useEffect(() => {
    if (language === 'en') return
    for (const story of [article, nextArticle]) {
      if (!story?.url) continue
      const key = `${language}:${story.url}`
      lookUpTranslation(story.url, language).then(
        (result) => setTranslations((previous) => (previous[key] === result ? previous : { ...previous, [key]: result })),
        (error: unknown) => {
          // Only the open story reports a failure; the next one is tried again when the reader gets to it.
          if (story === article) setTranslations((previous) => ({ ...previous, [key]: { error: errorMessage(error) } }))
        },
      )
    }
  }, [article, nextArticle, language, translationAttempt])

  // Summarize the open story, and the next one so that it is ready when the reader moves on.
  useEffect(() => {
    if (snapshot) return
    for (const story of [article, nextArticle]) {
      if (!story?.url) continue
      lookUpSummary(story.url).then((summary) => {
        setSummaries((previous) => (previous[story.url] === summary ? previous : { ...previous, [story.url]: summary }))
      })
    }
  }, [article, nextArticle, snapshot])

  if (!article || !shown) return null

  const step = (offset: number) => {
    setChatUrl(null)
    setTimelineUrl(null)
    setIndex((previous) => ((previous < total ? previous : 0) + offset + total) % total)
  }
  const chatOpen = chatUrl === article.url
  const timelineOpen = timelineUrl === article.url
  const translationKey = `${language}:${article.url}`
  const translated = language === 'en' ? undefined : translations[translationKey]
  const translation = translated && 'title' in translated ? translated : undefined
  const translationError = translated && 'error' in translated ? translated.error : undefined
  // Until the translation arrives, the English headline and summary are not shown.
  const translating = language !== 'en' && translated === undefined
  const title = translation?.title ?? article.title
  const context = translation?.context ?? shown.context
  const retryTranslation = () => {
    setTranslations((previous) => {
      const others = { ...previous }
      delete others[translationKey]
      return others
    })
    setTranslationAttempt((value) => value + 1)
  }
  const imageUrl = shown.imageUrl && !brokenImages.has(shown.imageUrl) ? shown.imageUrl : ''
  // While the summary loads, a placeholder holds the picture's place so the layout does not jump when it arrives;
  // stories without a photo get a tile with the publisher's name instead, so every card has the same shape.
  const cardClass = pictureTop !== null ? 'news-card story has-media picture-placed' : 'news-card story has-media'

  return (
    <div className="carousel">
      {!snapshot && <div className="carousel-nav">
        <button type="button" className="button button-ghost carousel-nav-button" onClick={() => step(-1)}>
          {t('previous')}
        </button>
        <p className="carousel-count" aria-live="polite">
          {t('story')} {current + 1} {t('of')} {total}
        </p>
        <button type="button" className="button carousel-nav-button" onClick={() => step(1)}>
          {t('next')}
        </button>
      </div>}

      {/* Keyed by story so each one gets a fresh card and its entrance animation. */}
      <article
        key={article.url || current}
        ref={setCard}
        className={cardClass}
        style={pictureTop !== null ? ({ '--picture-top': `${pictureTop}px` } as CSSProperties) : undefined}
      >
        <p className="news-meta">
          <span className="news-source">{article.source}</span>
          {renderTag?.(article)}
          {article.language && <span className="news-lang">{article.language}</span>}
          {article.published && <time dateTime={article.published}>{formatPublished(article.published, language)}</time>}
        </p>
        {translating ? (
          // Holds the headline's place, so the English one is not shown first.
          <div className="story-title story-title-placeholder" aria-hidden="true" />
        ) : (
          <h3 className="story-title" lang={translation ? language : article.language}>
            {!snapshot && article.url ? (
              <Link className="story-title-link" to={readerPath(article)} state={{ article: shown }}
                onClick={() => openedStories.set(location.key, article.url)}>{title}</Link>
            ) : title}
          </h3>
        )}
        {imageUrl ? (
          <img
            className="story-image"
            src={imageUrl}
            alt={title}
            loading="lazy"
            referrerPolicy={snapshot ? 'no-referrer' : undefined}
            onError={() => setBrokenImages((previous) => new Set(previous).add(imageUrl))}
          />
        ) : summarizing ? (
          <div className="story-image story-image-placeholder" aria-hidden="true" />
        ) : (
          <NoPicture source={article.source} className="story-image" />
        )}
        {summarizing ? (
          <Spinner label={t('readingCoverage')} />
        ) : translating ? (
          <Spinner label={t('translating')} />
        ) : (
          // Soft hyphens let long English words break across lines, so the justified summary has no wide gaps.
          context && (
            <p className="story-context" lang={translation ? language : article.language}>
              {translation ? context : hyphenateSync(context)}
            </p>
          )
        )}
        {translationError && (
          <p role="alert" className="field-help">
            {t('translationFailed')} {translationError}{' '}
            <button type="button" className="text-link" onClick={retryTranslation}>
              {t('retry')}
            </button>
          </p>
        )}
        {article.url && (
          <div className="story-actions">
            <a className="story-link" href={article.url} target="_blank" rel="noopener noreferrer">
              {t('openOriginal')} <span aria-hidden="true">↗</span>
            </a>
            <AskAiButton
              ref={askButtonRef}
              expanded={chatOpen}
              panelId={chatPanelId}
              onToggle={() => setChatUrl(chatOpen ? null : article.url)}
            />
            <SaveStoryButton article={article} />
            <ShareStory article={shown} loading={summarizing} />
            {renderActions?.(article)}
            {!snapshot && (
              <button type="button" className="button button-ghost button-small"
                aria-expanded={timelineOpen} aria-controls={timelineOpen ? timelinePanelId : undefined}
                onClick={() => setTimelineUrl(timelineOpen ? null : article.url)}>
                <span aria-hidden="true">🕒</span> {t('storyTimeline')}
              </button>
            )}
          </div>
        )}
        {!snapshot && article.url && timelineOpen && <StoryTimeline key={article.url} article={article} id={timelinePanelId} />}
        {chatOpen && (
          <AskAiPanel
            id={chatPanelId}
            article={article}
            onClose={() => {
              setChatUrl(null)
              askButtonRef.current?.focus()
            }}
          />
        )}
      </article>
    </div>
  )
}
