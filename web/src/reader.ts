import type { Article } from './types.ts'

const LIMITS = { title: 500, source: 200, context: 4000, url: 4096, image: 4096, published: 64, language: 32 }

function webUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed : null
  } catch {
    return null
  }
}

/**
 * The Daily Pulse page that opens a story inside the app. The story's details travel in the address (not the
 * summary, which the page builds again), so the page still works after a reload or from a bookmark.
 */
export function readerPath(article: Article): string {
  const params = new URLSearchParams({ url: article.url, title: article.title, source: article.source })
  if (article.published) params.set('published', article.published)
  if (article.language) params.set('language', article.language)
  if (article.imageUrl && article.imageUrl.length <= LIMITS.image) params.set('image', article.imageUrl)
  return `/read?${params}`
}

/** The story described by a reader address, or null when it is missing or invalid. */
export function articleFromParams(params: URLSearchParams): Article | null {
  const value = (key: keyof typeof LIMITS) => params.get(key)?.trim() ?? ''
  const url = webUrl(value('url'))
  const title = value('title')
  const image = value('image') ? webUrl(value('image')) : null
  if (!url || !title) return null
  if ((Object.keys(LIMITS) as (keyof typeof LIMITS)[]).some((key) => value(key).length > LIMITS[key])) return null
  return {
    url: url.href,
    title,
    source: value('source'),
    published: value('published'),
    language: value('language'),
    context: '',
    imageUrl: image?.href,
  }
}
