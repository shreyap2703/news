import { useEffect, useState } from 'react'
import { errorMessage } from './api.ts'
import { fetchSavedStories, removeSavedStory, saveStory, type SavedStory } from './supabase.ts'
import type { Article } from './types.ts'

type StoriesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; stories: SavedStory[] }

export function useSavedStories(userId: string) {
  const [state, setState] = useState<StoriesState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchSavedStories(userId).then(
      (stories) => {
        if (active) setState({ status: 'ready', stories })
      },
      (error: unknown) => {
        if (active) setState({ status: 'error', message: errorMessage(error) })
      },
    )
    return () => { active = false }
  }, [userId, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  async function toggle(article: Pick<Article, 'url' | 'title' | 'source' | 'published'>) {
    if (state.status !== 'ready' || busy) return
    const saved = state.stories.some((story) => story.url === article.url)
    setBusy(true)
    setActionError(null)
    try {
      if (saved) {
        await removeSavedStory(userId, article.url)
        setState((current) => current.status === 'ready'
          ? { status: 'ready', stories: current.stories.filter((story) => story.url !== article.url) }
          : current)
      } else {
        await saveStory(userId, article)
        setState((current) => current.status === 'ready'
          ? { status: 'ready', stories: [{ ...article, user_id: userId, saved_at: new Date().toISOString() }, ...current.stories] }
          : current)
      }
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return { state, busy, actionError, retry, toggle }
}
