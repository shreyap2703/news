import type { Theme } from '../theme.ts'

const OPTIONS: { value: Theme; title: string; description: string }[] = [
  { value: 'dark', title: '🌙 Dark', description: 'Easy on the eyes at night.' },
  { value: 'light', title: '☀️ Light', description: 'Classic newspaper look.' },
  { value: 'system', title: '💻 Match my device', description: 'Switches with your phone or computer setting.' },
]

export default function ThemePicker({ value, onChange, disabled = false, compact = false }: {
  value: Theme
  onChange: (value: Theme) => void
  disabled?: boolean
  compact?: boolean
}) {
  return (
    <div className={compact ? 'pref-chips' : 'pref-tiles'} role="group" aria-label="Theme">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={compact ? 'pref-chip' : 'pref-tile'}
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {compact ? option.title : <><strong>{option.title}</strong><span>{option.description}</span></>}
        </button>
      ))}
    </div>
  )
}
