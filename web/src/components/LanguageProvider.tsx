import { useEffect, useState, type ReactNode } from 'react'
import { LanguageContext, translate, type AppLanguage } from '../language.ts'

const STORAGE_KEY = 'daily-pulse:language'

function savedLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'hi' || saved === 'te') return saved
  } catch {
    // The preference remains usable for this visit when storage is unavailable.
  }
  return 'en'
}

export default function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<AppLanguage>(savedLanguage)
  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // The preference remains usable for this visit when storage is unavailable.
    }
  }, [language])
  return (
    <LanguageContext.Provider value={{ language, setLanguage, t: (key) => translate(language, key) }}>
      {children}
    </LanguageContext.Provider>
  )
}
