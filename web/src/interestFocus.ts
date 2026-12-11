import { placeName, type Preferences } from './preferences.ts'
import type { Article, RecommendationReason } from './types.ts'

/** One interest the reader picked from the sidebar to see stories for on their own. */
export type Focus = { kind: 'section'; id: string } | { kind: 'topic'; topic: string } | { kind: 'city'; city: string }

/** The page address parameter that holds the picked interests, so a reload or a shared link keeps them. */
export const FOCUS_PARAM = 'interest'

export function focusKey(focus: Focus): string {
  if (focus.kind === 'section') return `section-${focus.id}`
  if (focus.kind === 'topic') return `topic-${focus.topic}`
  return `city-${focus.city}`
}

/** The picked interests in the page address, leaving out any the reader no longer follows. */
export function focusFromKeys(keys: string[], preferences: Preferences): Focus[] {
  const focus: Focus[] = []
  const seen = new Set<string>()
  for (const key of keys) {
    const [kind, value] = [key.slice(0, key.indexOf('-')), key.slice(key.indexOf('-') + 1)]
    let item: Focus | null = null
    if (kind === 'section' && preferences.sections.includes(value)) item = { kind, id: value }
    else if (kind === 'topic' && preferences.followTopics.includes(value)) item = { kind, topic: value }
    else if (kind === 'city' && preferences.cities.includes(value)) item = { kind, city: value }
    if (item && !seen.has(key)) {
      seen.add(key)
      focus.push(item)
    }
  }
  return focus
}

/** The sidebar chip a recommended story belongs to, matching how the API names each reason. */
export function reasonKey(reason: RecommendationReason, preferences: Preferences): string | null {
  const same = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
  if (reason.kind === 'section') return `section-${reason.sectionId}`
  if (reason.kind === 'topic') {
    const topic = preferences.followTopics.find((item) => same(item, reason.label))
    return topic === undefined ? null : `topic-${topic}`
  }
  const city = preferences.cities.find((item) => same(placeName(item), reason.label))
  return city === undefined ? null : `city-${city}`
}

export type FeedLayout = 'carousel' | 'list'
export type FeedSort = 'mixed' | 'newest'

export interface FeedView {
  layout: FeedLayout
  sort: FeedSort
}

const DEFAULT_VIEW: FeedView = { layout: 'carousel', sort: 'mixed' }
// Local storage, so the layout and order the reader prefers are kept between visits.
const VIEW_KEY = 'daily-pulse:feed-view'

export function loadFeedView(): FeedView {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}')
    if (saved === null || typeof saved !== 'object') return DEFAULT_VIEW
    const { layout, sort } = saved as Record<string, unknown>
    return {
      layout: layout === 'list' ? 'list' : DEFAULT_VIEW.layout,
      sort: sort === 'newest' ? 'newest' : DEFAULT_VIEW.sort,
    }
  } catch {
    return DEFAULT_VIEW
  }
}

export function saveFeedView(view: FeedView): void {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(view))
  } catch {
    // Without storage the defaults apply on the next visit.
  }
}

/** The stories in the chosen order: as recommended (interests taking turns), or newest first with undated ones last. */
export function sortStories<T extends Article>(articles: T[], sort: FeedSort): T[] {
  if (sort === 'mixed') return articles
  const time = (article: Article) => {
    const value = Date.parse(article.published)
    return Number.isNaN(value) ? -Infinity : value
  }
  return [...articles].sort((a, b) => time(b) - time(a))
}
