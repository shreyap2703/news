import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth.ts'
import type { Json } from '../database.types.ts'
import { DEFAULT_PREFERENCES, parsePreferences, preferencesWithTheme } from '../preferences.ts'
import { savePreferences } from '../supabase.ts'
import { GUEST_THEME_KEY, isTheme, resolveTheme, ThemeContext, type Theme } from '../theme.ts'

function readGuestTheme(): Theme {
  try {
    const saved = localStorage.getItem(GUEST_THEME_KEY)
    return isTheme(saved) ? saved : DEFAULT_PREFERENCES.theme
  } catch (error) {
    console.warn('Could not read the browser theme preference:', error)
    return DEFAULT_PREFERENCES.theme
  }
}

export default function ThemeProvider({ children }: { children: ReactNode }) {
  const { loading, user, profile, onProfileSaved } = useAuth()
  const [preview, setPreview] = useState<Theme | null>(null)
  const [guestTheme, setGuestTheme] = useState<Theme>(readGuestTheme)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const userIdRef = useRef(user?.id)
  const savedTheme = user
    ? profile.status === 'ready'
      ? parsePreferences(profile.profile?.preferences)?.theme ?? DEFAULT_PREFERENCES.theme
      : DEFAULT_PREFERENCES.theme
    : guestTheme
  const theme = preview ?? savedTheme

  useLayoutEffect(() => {
    userIdRef.current = user?.id
  }, [user?.id])

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === GUEST_THEME_KEY) setGuestTheme(isTheme(event.newValue) ? event.newValue : DEFAULT_PREFERENCES.theme)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  useEffect(() => {
    const device = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(theme, device.matches)
    }
    apply()
    if (theme === 'system') device.addEventListener('change', apply)
    return () => device.removeEventListener('change', apply)
  }, [theme])

  async function saveProfilePreferences(preferences: Json) {
    if (!user || profile.status !== 'ready' || !profile.profile) {
      throw new Error('Your profile is not available. Open your profile and try again.')
    }
    if (savingRef.current) throw new Error('Your preferences are already being saved. Try again.')
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await savePreferences(user.id, preferences)
      if (userIdRef.current === user.id) onProfileSaved(saved)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function changeTheme(next: Theme) {
    if (loading) throw new Error('Your account is still loading. Try again.')
    const userId = user?.id
    if (!user) {
      localStorage.setItem(GUEST_THEME_KEY, next)
      setGuestTheme(next)
    } else {
      if (profile.status !== 'ready' || !profile.profile) {
        throw new Error('Your profile is not available. Open your profile and try again.')
      }
      await saveProfilePreferences(preferencesWithTheme(profile.profile.preferences, next))
    }
    if (userIdRef.current === userId) setPreview(null)
  }

  return (
    <ThemeContext.Provider value={{ theme, savedTheme, saving, setPreview, changeTheme, saveProfilePreferences }}>
      {children}
    </ThemeContext.Provider>
  )
}
