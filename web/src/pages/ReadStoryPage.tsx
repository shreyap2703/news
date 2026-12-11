import { hyphenateSync } from 'hyphen/en'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { AskAiButton, AskAiPanel } from '../components/AskAi.tsx'
import NoPicture from '../components/NoPicture.tsx'
import SaveStoryButton from '../components/SaveStoryButton.tsx'
import ShareStory from '../components/ShareStory.tsx'
import { Alert, Spinner } from '../components/Status.tsx'
import StoryTimeline from '../components/StoryTimeline.tsx'
import { useLanguage } from '../language.ts'
import { formatPublished } from '../published.ts'
import { articleFromParams } from '../reader.ts'
import { lookUpSummary } from '../storySummary.ts'
import type { Article } from '../types.ts'

/** The story as the previous page showed it, which holds the summary when the server can no longer rebuild it. */
function passedArticle(state: unknown, url: string): Article | null {
  const article = (state as { article?: Article } | null)?.article
  return article && article.url === url ? article : null
}

/** Opening another story from the reader starts it afresh, with Ask AI closed and no stale summary. */
export default function ReadStoryRoute() {
  const [params] = useSearchParams()
  return <ReadStoryPage key={params.get('url') ?? ''} />
}

function ReadStoryPage() {
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const fromAddress = articleFromParams(params)
  const passed = fromAddress ? passedArticle(location.state, fromAddress.url) : null
  const article = fromAddress ? { ...fromAddress, ...passed, context: passed?.context ?? '' } : null
  const url = article?.url ?? ''

  // The summary for `url`: null while it loads; its story is null when the server no longer has the story.
  const [summary, setSummary] = useState<{ url: string; story: Article | null } | null>(null)
  const [brokenImage, setBrokenImage] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const chatPanelId = useId()
  const timelineId = useId()
  const askButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    if (!url) return
    let current = true
    void lookUpSummary(url).then((story) => {
      if (current) setSummary({ url, story })
    })
    return () => {
      current = false
    }
  }, [url])

  const goBack = () => {
    // A reader who arrived from a link outside the app has no page in the app to go back to.
    if (location.key !== 'default') navigate(-1)
    else navigate('/')
  }

  if (!article) {
    return (
      <main className="reader-page">
        <Alert kind="error">This story link is invalid or incomplete.</Alert>
        <Link to="/" className="button button-ghost">Back to the headlines</Link>
      </main>
    )
  }

  const loaded = summary?.url === url ? summary : null
  const shown: Article = loaded?.story ? { ...article, ...loaded.story } : article
  const summarizing = loaded === null
  const imageUrl = shown.imageUrl && shown.imageUrl !== brokenImage ? shown.imageUrl : ''
  const source = shown.source || new URL(shown.url).hostname.replace(/^www\./, '')

  return (
    <main className="reader-page">
      <button type="button" className="button button-ghost button-small reader-back" onClick={goBack}>
        <span aria-hidden="true">←</span> Back
      </button>

      <article className="reader">
        <header className="reader-header">
          <p className="news-meta">
            <span className="news-source">{source}</span>
            {shown.language && <span className="news-lang">{shown.language}</span>}
            {shown.published && <time dateTime={shown.published}>{formatPublished(shown.published, language)}</time>}
          </p>
          <h1 className="reader-title" lang={shown.language || undefined}>{shown.title}</h1>
        </header>

        {imageUrl ? (
          <img className="reader-image" src={imageUrl} alt="" onError={() => setBrokenImage(imageUrl)} />
        ) : summarizing ? (
          <div className="reader-image story-image-placeholder" aria-hidden="true" />
        ) : (
          <NoPicture source={source} className="reader-image" />
        )}

        <section className="reader-section" aria-labelledby={`${timelineId}-summary`}>
          <h2 id={`${timelineId}-summary`} className="reader-heading">The story</h2>
          {summarizing ? (
            <Spinner label={t('readingCoverage')} />
          ) : shown.context ? (
            <>
              {shown.context.split(/\n{2,}/).map((paragraph, index) => (
                <p key={index} className="reader-text" lang={shown.language || undefined}>
                  {language === 'en' ? hyphenateSync(paragraph) : paragraph}
                </p>
              ))}
              {loaded?.story && <p className="field-help">Combined from several outlets' coverage of this story.</p>}
            </>
          ) : (
            <p className="field-help">
              {loaded?.story
                ? `The publisher's page could not be read, so there is no summary yet. Read it on ${source} instead.`
                : 'This story is no longer in the recent news, so there is no summary. Read it on the publisher\'s site instead.'}
            </p>
          )}
        </section>

        <div className="reader-actions">
          <a className="button reader-original" href={shown.url} target="_blank" rel="noopener noreferrer">
            Read on {source} <span aria-hidden="true">↗</span>
          </a>
          <AskAiButton ref={askButtonRef} expanded={chatOpen} panelId={chatPanelId} onToggle={() => setChatOpen((open) => !open)} />
          <SaveStoryButton article={shown} />
          <ShareStory article={shown} loading={summarizing} />
        </div>
        {chatOpen && (
          <AskAiPanel
            id={chatPanelId}
            article={shown}
            onClose={() => {
              setChatOpen(false)
              askButtonRef.current?.focus()
            }}
          />
        )}

        {loaded?.story && (
          <section className="reader-section" aria-labelledby={`${timelineId}-heading`}>
            <h2 id={`${timelineId}-heading`} className="reader-heading">{t('storyTimeline')}</h2>
            <StoryTimeline key={url} article={shown} id={timelineId} />
          </section>
        )}
      </article>
    </main>
  )
}
