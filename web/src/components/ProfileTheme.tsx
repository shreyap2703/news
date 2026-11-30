import { useState } from 'react'
import { errorMessage } from '../api.ts'
import { useTheme, type Theme } from '../theme.ts'
import { Alert } from './Status.tsx'
import ThemePicker from './ThemePicker.tsx'

export default function ProfileTheme() {
  const { savedTheme, saving, changeTheme } = useTheme()
  const [error, setError] = useState<string | null>(null)

  async function selectTheme(next: Theme) {
    if (next === savedTheme) return
    setError(null)
    try {
      await changeTheme(next)
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  return (
    <section className="profile-section" aria-labelledby="profile-theme">
      <h2 id="profile-theme">Theme</h2>
      <ThemePicker compact value={savedTheme} disabled={saving} onChange={(next) => void selectTheme(next)} />
      {saving && <p className="field-help" role="status">Saving theme...</p>}
      {error && <Alert kind="error">Could not save your theme: {error}</Alert>}
    </section>
  )
}
