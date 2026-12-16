import type { AppLanguage } from './language.ts'
import type {
  Article,
  BriefingResponse,
  Category,
  ChatTurn,
  NewsResponse,
  RecommendationsResponse,
  TrendingResponse,
} from './types.ts'

export interface NewsQuery {
  category: string
  hours: number
  limit: number
  search?: string
  /** Ask the API to clear cached headlines and publisher feeds before fetching. */
  refresh?: boolean
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (body !== null && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string') {
      return body.detail
    }
  } catch {
    // Non-JSON error bodies (for example from a proxy) fall through to the generic message.
  }
  const status = `${response.status} ${response.statusText}`.trim()
  if (response.status >= 502 && response.status <= 504) {
    return `The news API is unavailable (${status}). Make sure the backend server is running.`
  }
  return `The news API responded with ${status}.`
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(path, { ...init, headers })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new Error('Could not reach the news API. Make sure the backend server is running.', { cause: error })
  }
  if (!response.ok) {
    throw new Error(await readErrorDetail(response))
  }
  return response
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init)
  return (await response.json()) as T
}

export function fetchCategories(signal?: AbortSignal): Promise<Category[]> {
  return request<Category[]>('/api/categories', { signal })
}

export function fetchNews({ category, hours, limit, search, refresh = false }: NewsQuery, signal?: AbortSignal): Promise<NewsResponse> {
  const params = new URLSearchParams({ category, hours: String(hours), limit: String(limit) })
  if (search && search.trim()) params.set('q', search.trim())
  if (refresh) params.set('refresh', 'true')
  return request<NewsResponse>(`/api/news?${params}`, { signal })
}

export function fetchTrending(
  { hours, limit, refresh = false }: Pick<NewsQuery, 'hours' | 'limit' | 'refresh'>,
  signal?: AbortSignal,
): Promise<TrendingResponse> {
  const params = new URLSearchParams({ hours: String(hours), limit: String(limit) })
  if (refresh) params.set('refresh', 'true')
  return request<TrendingResponse>(`/api/trending?${params}`, { signal })
}

/** Returns the story with a short summary built from several outlets' coverage of it. */
export function fetchStorySummary(url: string, signal?: AbortSignal): Promise<Article> {
  return request<Article>(`/api/news/summary?${new URLSearchParams({ url })}`, { signal })
}

export function fetchStoryImage(url: string, signal?: AbortSignal): Promise<{ imageUrl: string; pending: boolean }> {
  return request<{ imageUrl: string; pending: boolean }>(`/api/news/image?${new URLSearchParams({ url })}`, { signal })
}

export function fetchStoryTimeline(url: string, signal?: AbortSignal): Promise<Article[]> {
  return request<Article[]>(`/api/news/timeline?${new URLSearchParams({ url })}`, { signal })
}

export function translateStory(url: string, language: 'hi' | 'te', signal?: AbortSignal): Promise<Pick<Article, 'title' | 'context'>> {
  return request('/api/news/translate', {
    method: 'POST',
    body: JSON.stringify({ url, language }),
    signal,
  })
}

/** The reader's interests from their saved preferences, and the sidebar's choices. */
export interface RecommendationsQuery {
  /** Section ids, in the order the reader picked them. */
  sections: string[]
  topics: string[]
  cities: string[]
  mutedTopics: string[]
  hiddenSources: string[]
  hours: number
  limit: number
  /** Ask the API to clear cached headlines and publisher feeds before fetching. */
  refresh?: boolean
}

/** Returns one feed combining the reader's sections, followed topics, and city, each story with its reason. */
export function fetchRecommendations(
  { sections, topics, cities, mutedTopics, hiddenSources, hours, limit, refresh = false }: RecommendationsQuery,
  signal?: AbortSignal,
): Promise<RecommendationsResponse> {
  const params = new URLSearchParams({ hours: String(hours), limit: String(limit) })
  for (const section of sections) params.append('section', section)
  for (const topic of topics) params.append('topic', topic)
  for (const city of cities) if (city.trim()) params.append('city', city.trim())
  for (const topic of mutedTopics) params.append('mute', topic)
  for (const source of hiddenSources) params.append('hideSource', source)
  if (refresh) params.set('refresh', 'true')
  return request<RecommendationsResponse>(`/api/recommendations?${params}`, { signal })
}

export function createBriefing(
  { category, hours, limit, apiKey }: Omit<NewsQuery, 'refresh'> & { apiKey: string },
  signal?: AbortSignal,
): Promise<BriefingResponse> {
  return request<BriefingResponse>('/api/briefing', {
    method: 'POST',
    body: JSON.stringify({ category, hours, limit, apiKey }),
    signal,
  })
}

export interface BriefingEmailStatus {
  /** Whether this server can send briefing emails. */
  configured: boolean
  /** Whether this server sends the daily emails while it runs. */
  dailyEmails: boolean
}

export function fetchBriefingEmailStatus(signal?: AbortSignal): Promise<BriefingEmailStatus> {
  return request<BriefingEmailStatus>('/api/briefing/email/status', { signal })
}

/**
 * Emails the signed-in reader today's briefing and resolves to the address it went to. The server sends it only to
 * the confirmed address of the account the access token belongs to.
 */
export async function emailBriefing(accessToken: string): Promise<string> {
  const { sentTo } = await request<{ sentTo: string }>('/api/briefing/email', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  return sentTo
}

export interface ArticleQuestion {
  /** The article's `url` from a recent /api/news response. */
  url: string
  question: string
  /** Earlier questions and answers about the article, oldest first. */
  history: ChatTurn[]
  /** The reader's language: answers come in Hindi or Telugu for those, otherwise in the question's language. */
  language: AppLanguage
}

/**
 * Asks Ask AI a question about an article. The answer streams in: `onText` receives the answer so far each time more
 * of it arrives, and the promise resolves to the whole answer.
 */
export async function askAboutArticle(
  { url, question, history, language }: ArticleQuestion,
  onText: (answer: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const response = await send('/api/news/ask', {
    method: 'POST',
    body: JSON.stringify({ url, question, history, language }),
    signal,
  })
  let answer = ''
  try {
    if (!response.body) {
      answer = await response.text()
      onText(answer)
      return answer
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return answer
      answer += value
      onText(answer)
    }
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('The connection to the news API was lost while the answer was arriving. Please ask again.', {
      cause: error,
    })
  }
}
