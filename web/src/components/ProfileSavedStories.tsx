import { useSavedStories } from '../useSavedStories.ts'
import { Alert, Spinner } from './Status.tsx'

export default function ProfileSavedStories({ userId }: { userId: string }) {
  const { state, busy, actionError, retry, toggle } = useSavedStories(userId)
  return (
    <section className="profile-section" aria-label="Saved stories">
      {state.status === 'loading' && <Spinner label="Loading saved stories..." />}
      {state.status === 'error' && (
        <>
          <Alert kind="error">Could not load saved stories: {state.message}</Alert>
          <button type="button" className="button button-ghost button-small" onClick={retry}>Try again</button>
        </>
      )}
      {state.status === 'ready' && (
        state.stories.length === 0 ? <p className="field-help">No saved stories yet. Choose Read later on a story to save it here.</p> : (
          <ul className="saved-stories">
            {state.stories.map((story) => (
              <li key={story.url}>
                <a className="text-link" href={story.url} target="_blank" rel="noopener noreferrer">{story.title} ↗</a>
                <span className="field-help">{story.source}</span>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  disabled={busy}
                  aria-label={`Remove ${story.title} from saved stories`}
                  onClick={() => void toggle(story)}
                >Remove</button>
              </li>
            ))}
          </ul>
        )
      )}
      {actionError && <Alert kind="error">Could not update saved story: {actionError}</Alert>}
    </section>
  )
}
