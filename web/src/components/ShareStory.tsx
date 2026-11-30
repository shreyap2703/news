import { useEffect, useState } from 'react'
import { useLanguage } from '../language.ts'
import type { Article } from '../types.ts'

export default function ShareStory({ article, loading }: { article: Article; loading: boolean }) {
  const { t } = useLanguage()
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null)
  useEffect(() => {
    if (notice?.kind !== 'success') return
    const timer = window.setTimeout(() => setNotice(null), 2500)
    return () => window.clearTimeout(timer)
  }, [notice])

  const link = new URL('/story', window.location.origin)
  link.searchParams.set('url', article.url)
  link.searchParams.set('title', article.title)
  link.searchParams.set('source', article.source)
  link.searchParams.set('context', article.context)
  if (article.published) link.searchParams.set('published', article.published)
  if (article.language) link.searchParams.set('language', article.language)
  if (article.imageUrl) link.searchParams.set('image', article.imageUrl)
  const shareUrl = link.toString()
  const tooLong = article.title.length > 500 || article.source.length > 200 || article.context.length > 4000 ||
    article.url.length > 4096 || (article.imageUrl?.length ?? 0) > 4096 ||
    article.published.length > 64 || article.language.length > 32 || shareUrl.length > 7500

  async function copy() {
    if (tooLong) {
      setNotice({ kind: 'error', message: t('shareTooLong') })
      return
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      setNotice({ kind: 'success', message: t('linkCopied') })
    } catch {
      setNotice({ kind: 'error', message: t('copyLinkFailed') })
    }
  }

  return (
    <span className="share-button-container">
      <button type="button" className="button button-ghost bookmark-button" aria-label={t('shareStory')} title={loading ? t('preparingShare') : t('shareStory')} disabled={loading} onClick={() => void copy()}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v4C6.5 8.5 3 12 3 18c1.7-3 4.7-4.5 9-4v5l9-7-9-7Z" />
        </svg>
      </button>
      <span role="status" aria-live="polite" className={notice ? `share-notice share-notice-${notice.kind}` : undefined}>
        {notice?.message}
      </span>
    </span>
  )
}
