import type { FilterOption } from '../storyFilters.ts'

interface FilterChipsProps {
  /** Names the chips for screen readers, such as "Show stories from these sections". */
  label: string
  options: FilterOption[]
  selected: string[]
  onChange: (keys: string[]) => void
}

/** Clickable chips that narrow the stories; several can be picked at once. */
export default function FilterChips({ label, options, selected, onChange }: FilterChipsProps) {
  if (options.length < 2) return null
  const toggle = (key: string) => onChange(selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key])
  return (
    <div className="story-filters">
      <ul className="interest-chips" aria-label={label}>
        {options.map((option) => {
          const active = selected.includes(option.key)
          return (
            <li key={option.key} className={active ? 'interest-pill is-active' : 'interest-pill'}>
              <button
                type="button"
                className="interest-pill-toggle"
                aria-pressed={active}
                title={active ? `Stop showing only ${option.label}` : `Show ${option.label} stories`}
                onClick={() => toggle(option.key)}
              >
                {option.icon && <span className="interest-pill-icon" aria-hidden="true">{option.icon}</span>}
                <span className="interest-pill-label">{option.label}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {selected.length > 0 && (
        <button type="button" className="text-link interest-show-all" onClick={() => onChange([])}>
          Show all
        </button>
      )}
    </div>
  )
}
