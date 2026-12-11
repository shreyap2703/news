import { useEffect, useId, useRef, useState } from 'react'
import { errorMessage } from '../api.ts'
import { useAuth } from '../auth.ts'
import { useLanguage } from '../language.ts'
import { useTheme, type Theme } from '../theme.ts'

export default function NavTheme() {
  const { loading, user } = useAuth()
  const { t } = useLanguage()
  const { theme, saving, changeTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<{ userId: string | null; message: string } | null>(null)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const options: { value: Theme; icon: string; label: string; hint: string }[] = [
    { value: 'dark', icon: '🌙', label: t('themeDark'), hint: t('themeDarkHint') },
    { value: 'light', icon: '☀️', label: t('themeLight'), hint: t('themeLightHint') },
    { value: 'system', icon: '💻', label: t('themeDevice'), hint: t('themeDeviceHint') },
  ]

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  async function selectTheme(next: Theme) {
    setError(null)
    try {
      await changeTheme(next)
    } catch (reason) {
      setError({ userId: user?.id ?? null, message: errorMessage(reason) })
    }
  }

  return (
    <div
      className="navbar-theme"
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
        className="navbar-theme-select"
        aria-label={t('theme')}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={loading}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">{theme === 'dark' ? '🌙' : theme === 'light' ? '☀️' : '💻'}</span>
      </button>
      {open && (
        <div className="navbar-choice-panel" id={menuId}>
          <fieldset className="navbar-choice-options" aria-busy={saving}>
            <legend>{t('theme')} <span aria-hidden="true">✨</span></legend>
            {options.map((option) => (
              <label className="navbar-choice-option" key={option.value}>
                <input
                  type="radio"
                  name={menuId}
                  value={option.value}
                  checked={theme === option.value}
                  onChange={() => void selectTheme(option.value)}
                />
                <span className="navbar-choice-icon" aria-hidden="true">{option.icon}</span>
                <span className="navbar-choice-text"><strong>{option.label}</strong><small>{option.hint}</small></span>
                <span className="navbar-choice-check" aria-hidden="true">✓</span>
              </label>
            ))}
          </fieldset>
          {error && error.userId === (user?.id ?? null) && (
            <div className="navbar-theme-error" role="alert">{t('themeSaveError')} {error.message}</div>
          )}
        </div>
      )}
    </div>
  )
}
