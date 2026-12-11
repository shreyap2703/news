import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useLanguage } from '../language.ts'
import { formatPublished } from '../published.ts'
import { readerPath } from '../reader.ts'
import type { Article } from '../types.ts'
import NoPicture from './NoPicture.tsx'
import SaveStoryButton from './SaveStoryButton.tsx'

interface StoryListProps<T extends Article> {
  articles: T[]
  renderTag?: (article: T) => ReactNode
  renderActions?: (article: T) => ReactNode
}

/** Every story at once as a compact list, for scanning headlines faster than the one-at-a-time carousel. */
export default function StoryList<T extends Article>({ articles, renderTag, renderActions }: StoryListProps<T>) {
  const { language } = useLanguage()
  // Image URLs that failed to load, which show the publisher tile instead.
  const [brokenImages, setBrokenImages] = useState<ReadonlySet<string>>(() => new Set())

  return (
    <ol className="story-list">
      {articles.map((article, index) => {
        const imageUrl = article.imageUrl && !brokenImages.has(article.imageUrl) ? article.imageUrl : ''
        return (
          <li key={article.url || index} className="news-card story-list-item">
            {imageUrl ? (
              <img className="story-list-image" src={imageUrl} alt="" loading="lazy"
                onError={() => setBrokenImages((previous) => new Set(previous).add(imageUrl))} />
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
                  <Link to={readerPath(article)} state={{ article }}>{article.title}</Link>
                ) : (
                  article.title
                )}
              </h3>
              {article.context && <p className="story-list-context" lang={article.language}>{article.context}</p>}
              {article.url && (
                <div className="story-list-actions">
                  <SaveStoryButton article={article} />
                  {renderActions?.(article)}
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
