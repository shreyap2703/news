import { useState } from 'react'
import { errorMessage } from '../api.ts'
import { useAuth } from '../auth.ts'
import { DEFAULT_PREFERENCES, parsePreferences, preferencesWithTheme } from '../preferences.ts'
import { savePreferences, type Profile } from '../supabase.ts'
import type { Theme } from '../theme.ts'
import { Alert } from './Status.tsx'
import ThemePicker from './ThemePicker.tsx'

export default function ProfileTheme({ userId, profile }: { userId: string; profile: Profile | null }) {
  const { onProfileSaved } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const theme = parsePreferences(profile?.preferences)?.theme ?? DEFAULT_PREFERENCES.theme

  async function changeTheme(next: Theme) {
    if (next === theme) return
    setSaving(true)
    setError(null)
    try {
      const saved = await savePreferences(userId, preferencesWithTheme(profile?.preferences, next))
      onProfileSaved(saved)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="profile-section" aria-labelledby="profile-theme">
      <h2 id="profile-theme">Theme</h2>
      <ThemePicker compact value={theme} disabled={saving} onChange={(next) => void changeTheme(next)} />
      {saving && <p className="field-help" role="status">Saving theme...</p>}
      {error && <Alert kind="error">Could not save your theme: {error}</Alert>}
    </section>
  )
}
