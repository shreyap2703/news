import { useEffect, useRef, useState } from 'react'
import type { Article } from './types.ts'

/** How often an open page looks for newer stories while the reader can see it. */
export const NEW_STORIES_CHECK_MS = 5 * 60 * 1000

/** True when `latest` has a story that is not among `shown`. */
export function hasNewStories(shown: readonly Pick<Article, 'url'>[], latest: readonly Pick<Article, 'url'>[]): boolean {
  const seen = new Set(shown.map((article) => article.url))
  return latest.some((article) => !seen.has(article.url))
}

/**
 * Every few minutes while the tab is visible, fetches the stories again in the background. Returns the newer result
 * when it has stories the page is not showing, so the page can offer them instead of swapping them in mid-read.
 * Pass `null` for `fetchLatest` while the page is loading or showing an error.
 */
export function useNewStories<T extends { articles: Article[] }>(
  shown: T | null,
  fetchLatest: ((signal: AbortSignal) => Promise<T>) | null,
): T | null {
  const [found, setFound] = useState<{ shown: T; latest: T } | null>(null)
  // The latest fetch function is read when the timer fires, so a new one each render does not restart the timer.
  const fetchRef = useRef(fetchLatest)
  useEffect(() => {
    fetchRef.current = fetchLatest
  })
  const enabled = fetchLatest !== null

  useEffect(() => {
    if (!shown || !enabled) return
    let lastCheck = Date.now()
    let controller: AbortController | null = null

    const check = () => {
      const fetchNow = fetchRef.current
      if (!fetchNow || controller) return
      lastCheck = Date.now()
      const current = new AbortController()
      controller = current
      fetchNow(current.signal)
        .then((latest) => {
          if (!current.signal.aborted && hasNewStories(shown.articles, latest.articles)) setFound({ shown, latest })
        })
        // A failed check is simply tried again at the next one.
        .catch(() => {})
        .finally(() => {
          if (controller === current) controller = null
        })
    }
    const tick = () => {
      if (document.visibilityState === 'visible') check()
    }
    // Coming back to a tab that has been hidden for a while checks straight away.
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck >= NEW_STORIES_CHECK_MS) check()
    }

    const timer = window.setInterval(tick, NEW_STORIES_CHECK_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      controller?.abort()
    }
  }, [shown, enabled])

  // Stories found for an earlier result no longer apply once the page shows something else.
  return found !== null && found.shown === shown ? found.latest : null
}
