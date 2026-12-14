import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AskAiButton, AskAiPanel } from './AskAi.tsx'
import { fetchStoryImage } from '../api.ts'
import { useLanguage } from '../language.ts'
import { formatPublished } from '../published.ts'
import { readerPath } from '../reader.ts'
import type { Article } from '../types.ts'
import NoPicture from './NoPicture.tsx'
import SaveStoryButton from './SaveStoryButton.tsx'
import ShareStory from './ShareStory.tsx'

interface StoryListProps<T extends Article> {
  articles: T[]
  renderTag?: (article: T) => ReactNode
  renderActions?: (article: T) => ReactNode
}

/** Every story at once as a compact list, for scanning headlines faster than the one-at-a-time carousel. */
export default function StoryList<T extends Article>({ articles, renderTag, renderActions }: StoryListProps<T>) {
  return (
    <ol className="story-list">
      {articles.map((article, index) => (
        <StoryListItem key={article.url || index} article={article} renderTag={renderTag} renderActions={renderActions} />
      ))}
    </ol>
  )
}

// Pictures found on story pages, by story URL ("" when the page has none), kept while the app is open.
const foundPictures = new Map<string, string>()
const PENDING_RETRY_MS = 3000
const MAX_PENDING_TRIES = 3

function StoryListItem<T extends Article>({ article, renderTag, renderActions }: {
  article: T
  renderTag?: (article: T) => ReactNode
  renderActions?: (article: T) => ReactNode
}) {
  const { language, t } = useLanguage()
  const itemRef = useRef<HTMLLIElement>(null)
  const askButtonRef = useRef<HTMLButtonElement>(null)
  const askPanelId = useId()
  const [found, setFound] = useState(() => article.imageUrl || foundPictures.get(article.url))
  const [broken, setBroken] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  // Times the server was still reading the page; each one asks again a little later.
  const [pendingTries, setPendingTries] = useState(0)

  // Feeds such as Google News carry no pictures, so a row without one reads its story's page once it nears the screen.
  useEffect(() => {
    const element = itemRef.current
    if (found !== undefined || !article.url || !element || pendingTries > MAX_PENDING_TRIES) return
    const controller = new AbortController()
    let retry: ReturnType<typeof setTimeout> | undefined
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      fetchStoryImage(article.url, controller.signal)
        .then(({ imageUrl, pending }) => {
          if (pending) {
            retry = setTimeout(() => setPendingTries((tries) => tries + 1), PENDING_RETRY_MS)
            return
          }
          foundPictures.set(article.url, imageUrl)
          setFound(imageUrl)
        })
        .catch(() => {})
    }, { rootMargin: '300px' })
    observer.observe(element)
    return () => {
      observer.disconnect()
      controller.abort()
      clearTimeout(retry)
    }
  }, [article.url, found, pendingTries])

  const imageUrl = found && found !== broken ? found : ''
  const shown = imageUrl && imageUrl !== article.imageUrl ? { ...article, imageUrl } : article
  return (
    <li ref={itemRef} className="news-card story-list-item">
      {imageUrl ? (
        <img className="story-list-image" src={imageUrl} alt="" loading="lazy" onError={() => setBroken(imageUrl)} />
      ) : (
        <NoPicture source={article.source} className="story-list-image" />
      )}
      <div className="story-list-body">
        <p className="news-meta">
          <span className="news-source">{article.source}</span>
          {renderTag?.(article)}
          {article.published && <time dateTime={article.published}>{formatPublished(article.published, language)}</time>}
        </p>
        <h3 className="story-list-title" lang={article.language}>
          {article.url ? (
            <Link to={readerPath(shown)} state={{ article: shown }}>{article.title}</Link>
          ) : (
            article.title
          )}
        </h3>
        {article.context && <p className="story-list-context" lang={article.language}>{article.context}</p>}
        {article.url && (
          <div className="story-list-actions">
            <a className="story-link" href={article.url} target="_blank" rel="noopener noreferrer">
              {t('openOriginal')} <span aria-hidden="true">↗</span>
            </a>
            <AskAiButton
              ref={askButtonRef}
              expanded={chatOpen}
              panelId={askPanelId}
              onToggle={() => setChatOpen((open) => !open)}
            />
            <SaveStoryButton article={shown} />
            <ShareStory article={shown} loading={false} />
            {renderActions?.(article)}
          </div>
        )}
        {chatOpen && (
          <AskAiPanel
            id={askPanelId}
            article={article}
            onClose={() => {
              setChatOpen(false)
              askButtonRef.current?.focus()
            }}
          />
        )}
      </div>
    </li>
  )
}
