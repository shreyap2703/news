import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '../auth.ts'
import { DEFAULT_PREFERENCES, parsePreferences } from '../preferences.ts'
import { resolveTheme, ThemePreviewContext, type Theme } from '../theme.ts'

export default function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth()
  const [preview, setPreview] = useState<Theme | null>(null)
  const savedTheme = user && profile.status === 'ready'
    ? parsePreferences(profile.profile?.preferences)?.theme ?? DEFAULT_PREFERENCES.theme
    : DEFAULT_PREFERENCES.theme
  const theme = preview ?? savedTheme

  useEffect(() => {
    const device = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(theme, device.matches)
    }
    apply()
    if (theme === 'system') device.addEventListener('change', apply)
    return () => device.removeEventListener('change', apply)
  }, [theme])

  return <ThemePreviewContext.Provider value={setPreview}>{children}</ThemePreviewContext.Provider>
}
