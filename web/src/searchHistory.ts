const STORAGE_KEY = 'daily-pulse:recent-searches'
const MAX_SEARCHES = 10

type SearchStorage = Pick<Storage, 'getItem' | 'setItem'>
export type SearchHistory = { entries: string[]; error: boolean }

export function loadSearchHistory(storage?: SearchStorage): SearchHistory {
  try {
    const raw = (storage ?? window.localStorage).getItem(STORAGE_KEY)
    if (raw === null) return { entries: [], error: false }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
      return { entries: [], error: true }
    }
    return { entries: parsed.slice(0, MAX_SEARCHES), error: false }
  } catch {
    return { entries: [], error: true }
  }
}

export function addRecentSearch(entries: string[], query: string): string[] {
  const trimmed = query.trim()
  if (!trimmed) return entries
  const normalized = trimmed.toLocaleLowerCase()
  return [trimmed, ...entries.filter((entry) => entry.toLocaleLowerCase() !== normalized)].slice(0, MAX_SEARCHES)
}

export function saveSearchHistory(entries: string[], storage?: SearchStorage): boolean {
  try {
    const target = storage ?? window.localStorage
    target.setItem(STORAGE_KEY, JSON.stringify(entries))
    return true
  } catch {
    return false
  }
}

export function isSearchHistoryKey(key: string | null): boolean {
  return key === null || key === STORAGE_KEY
}
