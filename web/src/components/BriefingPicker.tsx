import { useId, useRef } from 'react'
import { useLanguage } from '../language.ts'

interface PickerOption<T extends string | number> {
  value: T
  label: string
  icon: string
}

interface BriefingPickerProps<T extends string | number> {
  label: string
  value: T | undefined
  options: PickerOption<T>[]
  onChange: (value: T) => void
  placeholder?: string
}

export default function BriefingPicker<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Loading...',
}: BriefingPickerProps<T>) {
  const labelId = useId()
  const { t } = useLanguage()
  const valueId = useId()
  const pickerRef = useRef<HTMLDetailsElement>(null)
  const triggerRef = useRef<HTMLElement>(null)
  const selected = options.find((option) => option.value === value)

  return (
    <div className="field">
      <span className="field-label" id={labelId}>{label}</span>
      <details
        ref={pickerRef}
        className="briefing-picker"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.stopPropagation()
            event.currentTarget.open = false
            triggerRef.current?.focus()
          }
        }}
      >
        <summary
          ref={triggerRef}
          className="briefing-picker-trigger"
          aria-labelledby={`${labelId} ${valueId}`}
          aria-disabled={options.length === 0 || undefined}
          onClick={(event) => {
            if (options.length === 0) event.preventDefault()
          }}
        >
          <span className="briefing-picker-icon" aria-hidden="true">{selected?.icon ?? '📰'}</span>
          <span id={valueId}>{selected?.label ?? placeholder}</span>
          <span className="briefing-picker-chevron" aria-hidden="true" />
        </summary>
        <div className="briefing-picker-options" aria-label={`${t('choose')} ${label}`}>
          {options.map((option) => (
            <button
              type="button"
              className="briefing-picker-option"
              key={option.value}
              aria-pressed={option.value === value}
              onClick={() => {
                if (pickerRef.current) pickerRef.current.open = false
                triggerRef.current?.focus()
                if (option.value !== value) onChange(option.value)
              }}
            >
              <span className="briefing-picker-icon" aria-hidden="true">{option.icon}</span>
              <span>{option.label}</span>
              {option.value === value && <span className="briefing-picker-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      </details>
    </div>
  )
}
