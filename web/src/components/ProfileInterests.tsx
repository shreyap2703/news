import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, fetchCategories } from '../api.ts'
import { parsePreferences } from '../preferences.ts'
import type { Profile } from '../supabase.ts'
import type { Category } from '../types.ts'
import { Alert } from './Status.tsx'

export default function ProfileInterests({ profile }: { profile: Profile | null }) {
  const preferences = parsePreferences(profile?.preferences)
  const [categories, setCategories] = useState<Category[]>([])
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchCategories(controller.signal).then(
      (items) => { setCategories(items); setError(null) },
      (reason: unknown) => { if (!controller.signal.aborted) setError(errorMessage(reason)) },
    )
    return () => controller.abort()
  }, [attempt])

  const sections = preferences?.sections ?? []
  const topics = preferences?.followTopics.filter((topic) => topic.trim()) ?? []

  return (
    <section className="profile-section" aria-labelledby="profile-interests">
      <h2 id="profile-interests">Your interests</h2>
      <h3>Preferred sections</h3>
      {error && (
        <>
          <Alert kind="error">Could not load section names: {error}</Alert>
          <button type="button" className="button button-ghost button-small" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </>
      )}
      {sections.length ? (
        <ul className="interest-chips">
          {sections.map((id) => <li className="interest-chip" key={id}>{categories.find((category) => category.id === id)?.label ?? id}</li>)}
        </ul>
      ) : <p className="field-help">No sections selected yet.</p>}
      <h3>Followed topics</h3>
      {topics.length ? (
        <ul className="interest-chips">
          {topics.map((topic) => <li className="interest-chip" key={topic}>{topic}</li>)}
        </ul>
      ) : <p className="field-help">No topics followed yet.</p>}
      <Link to="/welcome" state={{ from: '/profile' }} className="button button-ghost button-small">Edit interests</Link>
    </section>
  )
}
