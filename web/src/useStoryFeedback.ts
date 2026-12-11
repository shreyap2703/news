import { useEffect, useRef, useState } from 'react'
import { errorMessage } from './api.ts'
import { fetchStoryFeedback, saveStoryFeedback, type StoryFeedback } from './supabase.ts'
import type { Article } from './types.ts'

type FeedbackState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: StoryFeedback[] }

export function useStoryFeedback(userId: string) {
  const [state, setState] = useState<FeedbackState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const saving = useRef(false)

  useEffect(() => {
    let active = true
    fetchStoryFeedback(userId).then(
      (items) => { if (active) setState({ status: 'ready', items }) },
      (error: unknown) => { if (active) setState({ status: 'error', message: errorMessage(error) }) },
    )
    return () => { active = false }
  }, [userId, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  async function toggle(article: Article, sentiment: StoryFeedback['sentiment']) {
    if (state.status !== 'ready' || saving.current) return
    const next = state.items.find((item) => item.url === article.url)?.sentiment === sentiment ? null : sentiment
    saving.current = true
    setBusy(true)
    setActionError(null)
    try {
      await saveStoryFeedback(userId, article, next)
      setState((current) => {
        if (current.status !== 'ready') return current
        const items = current.items.filter((item) => item.url !== article.url)
        if (next) items.unshift({
          user_id: userId, url: article.url, title: article.title.slice(0, 500),
          sentiment: next, updated_at: new Date().toISOString(),
        })
        return { status: 'ready', items: items.slice(0, 200) }
      })
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return { state, busy, actionError, retry, toggle }
}
