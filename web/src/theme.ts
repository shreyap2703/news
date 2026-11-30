import { createContext, useContext } from 'react'
import type { Json } from './database.types.ts'
import type { Preferences } from './preferences.ts'

export type Theme = Preferences['theme']
export const GUEST_THEME_KEY = 'daily-pulse:theme'

export function isTheme(value: string | null): value is Theme {
  return value === 'dark' || value === 'light' || value === 'system'
}

export function resolveTheme(theme: Theme, deviceIsLight: boolean): 'dark' | 'light' {
  return theme === 'system' ? (deviceIsLight ? 'light' : 'dark') : theme
}

export interface ThemeContextValue {
  theme: Theme
  savedTheme: Theme
  saving: boolean
  setPreview: (theme: Theme | null) => void
  changeTheme: (theme: Theme) => Promise<void>
  saveProfilePreferences: (preferences: Json) => Promise<void>
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('ThemeProvider is missing.')
  return context
}
