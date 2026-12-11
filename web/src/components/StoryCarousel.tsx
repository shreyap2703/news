import { hyphenateSync } from 'hyphen/en'
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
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

interface StoryCarouselProps<T extends Article> {
  articles: T[]
  /** Display a shared snapshot without looking it up in the current server's news cache. */
  snapshot?: boolean
  /** Something to show beside the publisher's name, such as why a story is recommended. */
  renderTag?: (article: T) => ReactNode
  renderActions?: (article: T) => ReactNode
}

export default function StoryCarousel<T extends Article>({ articles, renderTag, renderActions, snapshot = false }: StoryCarouselProps<T>) {
  const { language, t } = useLanguage()
  const [index, setIndex] = useState(0)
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
  const [translation, setTranslation] = useState<{
    key: string
    title?: string
    context?: string
    error?: string
  } | null>(null)
  const [translationAttempt, setTranslationAttempt] = useState(0)
  const pictureTop = usePictureOffset(card)
  const total = articles.length
  useEffect(() => {
    setIndex(0)
  }, [articles])

  const current = index < total ? index : 0
  const article = articles[current]
  const nextArticle = total > 1 ? articles[(current + 1) % total] : undefined
  const summary = article ? summaries[article.url] : undefined
  const shown = summary ?? article
  const summarizing = !snapshot && Boolean(article?.url) && summary === undefined
  const translationKey = `${language}:${article?.url ?? ''}`

  useEffect(() => {
    if (language === 'en' || !article?.url || summarizing) return
    const controller = new AbortController()
    translateStory(article.url, language, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setTranslation({ key: translationKey, ...result })
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setTranslation({ key: translationKey, error: errorMessage(error) })
      },
    )
    return () => controller.abort()
  }, [language, article?.url, summarizing, translationKey, translationAttempt])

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
  const activeTranslation = language !== 'en' && translation?.key === translationKey ? translation : null
  const translating = language !== 'en' && !summarizing && activeTranslation === null
  const title = activeTranslation?.title ?? article.title
  const context = activeTranslation?.context ?? shown.context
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
        <h3 className="story-title" lang={activeTranslation?.title ? language : article.language}>
          {!snapshot && article.url ? (
            <Link className="story-title-link" to={readerPath(article)} state={{ article: shown }}>{title}</Link>
          ) : title}
        </h3>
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
          // Soft hyphens let long words break across lines, so the justified summary has no wide gaps.
          context && <p className="story-context" lang={activeTranslation?.context ? language : article.language}>{language === 'en' ? hyphenateSync(context) : context}</p>
        )}
        {activeTranslation?.error && (
          <p role="alert" className="field-help">
            {t('translationFailed')} {activeTranslation.error}{' '}
            <button type="button" className="text-link" onClick={() => { setTranslation(null); setTranslationAttempt((value) => value + 1) }}>{t('retry')}</button>
          </p>
        )}
        {activeTranslation?.title && <p className="field-help">{t('aiTranslated')}</p>}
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
