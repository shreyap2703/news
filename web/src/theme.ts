import { createContext, useContext } from 'react'
import type { Preferences } from './preferences.ts'

export type Theme = Preferences['theme']

export function resolveTheme(theme: Theme, deviceIsLight: boolean): 'dark' | 'light' {
  return theme === 'system' ? (deviceIsLight ? 'light' : 'dark') : theme
}

export const ThemePreviewContext = createContext<((theme: Theme | null) => void) | null>(null)

export function useThemePreview() {
  const setPreview = useContext(ThemePreviewContext)
  if (!setPreview) throw new Error('ThemeProvider is missing.')
  return setPreview
}
