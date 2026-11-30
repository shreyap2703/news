import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth.ts'
import type { Article } from '../types.ts'
import { useSavedStories } from '../useSavedStories.ts'
import { Alert } from './Status.tsx'

function BookmarkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 4.5h12v15l-6-4-6 4v-15Z" />
    </svg>
  )
}

function SignedInSaveButton({ userId, article }: { userId: string; article: Article }) {
  const { state, busy, actionError, retry, toggle } = useSavedStories(userId)
  const [showError, setShowError] = useState(false)
  if (state.status === 'loading') {
    return <button type="button" className="button button-ghost bookmark-button" aria-label="Loading saved stories" title="Loading saved stories" disabled><BookmarkIcon /></button>
  }
  if (state.status === 'error') {
    return (
      <>
        <button type="button" className="button button-ghost bookmark-button" aria-label="Read later unavailable" title="Read later unavailable" onClick={() => setShowError(true)}>
          <BookmarkIcon />
        </button>
        {showError && (
          <>
            <Alert kind="error">Could not load saved stories: {state.message}</Alert>
            <button type="button" className="button button-ghost button-small" onClick={retry}>Try again</button>
          </>
        )}
      </>
    )
  }
  const saved = state.stories.some((story) => story.url === article.url)
  return (
    <>
      <button
        type="button"
        className="button button-ghost bookmark-button"
        aria-label="Read later"
        aria-pressed={saved}
        title={busy ? 'Updating...' : saved ? 'Remove from saved stories' : 'Save to read later'}
        disabled={busy}
        onClick={() => void toggle(article)}
      >
        <BookmarkIcon />
      </button>
      {actionError && <Alert kind="error">Could not update saved story: {actionError}</Alert>}
    </>
  )
}

export default function SaveStoryButton({ article }: { article: Article }) {
  const { loading, user } = useAuth()
  const location = useLocation()
  if (loading) return null
  if (!user) {
    return <Link className="button button-ghost bookmark-button" aria-label="Log in to save stories" title="Log in to save stories" to="/login" state={{ from: location.pathname }}><BookmarkIcon /></Link>
  }
  return <SignedInSaveButton key={user.id} userId={user.id} article={article} />
}
