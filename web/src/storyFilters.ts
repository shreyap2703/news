import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { loadFeedView, saveFeedView, type FeedLayout } from './interestFocus.ts'
import type { TrendingArticle } from './types.ts'

export interface FilterOption {
  key: string
  label: string
  icon?: string
}

/** The carousel or list layout, shared with the For you page and kept between visits. */
export function useFeedLayout(): [FeedLayout, (layout: FeedLayout) => void] {
  const [layout, setLayout] = useState<FeedLayout>(() => loadFeedView().layout)
  const change = (next: FeedLayout) => {
    setLayout(next)
    saveFeedView({ ...loadFeedView(), layout: next })
  }
  return [layout, change]
}

/** Filter chips picked on a page, kept in the page address so a reload or the Back button keeps them. */
export function useFilterParam(param: string): [string[], (keys: string[]) => void] {
  const [params, setParams] = useSearchParams()
  const joined = params.getAll(param).join('\n')
  const keys = useMemo(() => (joined ? joined.split('\n') : []), [joined])
  const setKeys = (next: string[]) =>
    setParams((current) => {
      const updated = new URLSearchParams(current)
      updated.delete(param)
      for (const key of next) updated.append(param, key)
      return updated
    }, { replace: true })
  return [keys, setKeys]
}

/** A chip for each section among the stories, the most common first, then by name. */
export function sectionOptions(
  articles: TrendingArticle[],
  label: (article: TrendingArticle) => string,
  icon: (article: TrendingArticle) => string,
): FilterOption[] {
  const counts = new Map<string, { option: FilterOption; count: number }>()
  for (const article of articles) {
    const entry = counts.get(article.category.id)
    if (entry) entry.count += 1
    else counts.set(article.category.id, { option: { key: article.category.id, label: label(article), icon: icon(article) }, count: 1 })
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.option.label.localeCompare(b.option.label))
    .map((entry) => entry.option)
}
