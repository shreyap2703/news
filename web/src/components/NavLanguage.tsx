import { useEffect, useId, useRef, useState } from 'react'
import { useLanguage, type AppLanguage } from '../language.ts'

const OPTIONS: Record<AppLanguage, { label: string; hint: string; icon: string }> = {
  en: { label: 'English', hint: 'EN', icon: 'A' },
  hi: { label: 'हिन्दी', hint: 'Hindi', icon: 'अ' },
  te: { label: 'తెలుగు', hint: 'Telugu', icon: 'అ' },
}
const LANGUAGES: AppLanguage[] = ['en', 'hi', 'te']

export default function NavLanguage() {
  const { language, setLanguage, t } = useLanguage()
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const selected = OPTIONS[language]

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  return (
    <div
      className="navbar-language"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false)
          buttonRef.current?.focus()
        }
      }}
      onBlur={(event) => {
        if (open && !rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="navbar-language-trigger"
        aria-label={`${t('language')}: ${selected.label}`}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="navbar-language-globe" aria-hidden="true">🌐</span>
        <span className="navbar-language-code" aria-hidden="true">{language.toUpperCase()}</span>
      </button>
      {open && (
        <div className="navbar-choice-panel" id={menuId}>
          <fieldset className="navbar-choice-options">
            <legend>{t('language')} <span aria-hidden="true">✨</span></legend>
            {LANGUAGES.map((value) => (
              <label className="navbar-choice-option" key={value}>
                <input
                  type="radio"
                  name={menuId}
                  value={value}
                  checked={language === value}
                  onChange={() => setLanguage(value)}
                />
                <span className="navbar-choice-icon" aria-hidden="true">{OPTIONS[value].icon}</span>
                <span className="navbar-choice-text"><strong>{OPTIONS[value].label}</strong><small>{OPTIONS[value].hint}</small></span>
                <span className="navbar-choice-check" aria-hidden="true">✓</span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  )
}
