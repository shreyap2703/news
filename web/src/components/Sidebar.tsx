import { useEffect, useRef, type ReactNode } from 'react'
import { BRIEFING_SETTINGS_ID } from '../briefingMenu.ts'
import { HEADLINE_LIMIT, LOOK_BACK_OPTIONS } from '../filters.ts'
import type { FeedLayout } from '../interestFocus.ts'
import { categoryLabel, useLanguage, type MessageKey } from '../language.ts'
import { SECTION_ICONS } from '../preferences.ts'
import type { Category } from '../types.ts'
import BriefingPicker from './BriefingPicker.tsx'

const LOOK_BACK_ICONS: Record<number, string> = {
  6: '⏳',
  24: '🌤️',
  72: '✨',
  168: '🗓️',
  720: '🌙',
}
const LOOK_BACK_LABELS: Record<number, MessageKey> = {
  6: 'hours6', 24: 'hours24', 72: 'hours72', 168: 'hours168', 720: 'hours720',
}

interface SidebarProps {
  title?: string
  /** The section list; left out when the page has no section to pick (the recommendations combine them). */
  categories?: Category[]
  category?: string
  onCategoryChange?: (category: string) => void
  hours: number
  limit: number
  onHoursChange: (hours: number) => void
  onLimitChange: (limit: number) => void
  onRefresh: () => void
  refreshLabel?: string
  /** On phones the settings are a menu opened from the top bar: whether it is open. */
  menuOpen: boolean
  onCloseMenu: () => void
  /** Shown below the title, before the settings. */
  children?: ReactNode
  /** The carousel or list switch, on pages that offer both. */
  layout?: FeedLayout
  onLayoutChange?: (layout: FeedLayout) => void
}

export default function Sidebar({
  title = 'Your briefing',
  categories,
  category,
  onCategoryChange,
  hours,
  limit,
  onHoursChange,
  onLimitChange,
  onRefresh,
  refreshLabel = 'Refresh headlines',
  menuOpen,
  onCloseMenu,
  children,
  layout,
  onLayoutChange,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null)
  const { language, t } = useLanguage()

  // Opening the menu moves the focus into it, so keyboard and screen reader users land on the settings.
  useEffect(() => {
    if (menuOpen) sidebarRef.current?.focus()
  }, [menuOpen])

  return (
    <aside
      id={BRIEFING_SETTINGS_ID}
      ref={sidebarRef}
      className={menuOpen ? 'sidebar is-open' : 'sidebar'}
      aria-label={t('settings')}
      role={menuOpen ? 'dialog' : undefined}
      aria-modal={menuOpen || undefined}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (menuOpen && event.key === 'Escape') onCloseMenu()
      }}
    >
      <div className="sidebar-header">
        <h2 className="sidebar-title">{title === 'Your briefing' ? t('yourBriefing') : title === 'Your interests' ? t('yourInterests') : title}</h2>
        <button type="button" className="sidebar-close" aria-label={t('closeSettings')} onClick={onCloseMenu}>
          <span aria-hidden="true">×</span>
        </button>
      </div>

      {children}

      {categories && onCategoryChange && (
        <BriefingPicker
          label={t('newsSection')}
          value={category}
          options={categories.map((item) => ({
            value: item.id,
            label: categoryLabel(language, item.id, item.label),
            icon: SECTION_ICONS[item.id] ?? '📰',
          }))}
          onChange={onCategoryChange}
          placeholder={t('loadingSections')}
        />
      )}

      <BriefingPicker
        label={t('lookBack')}
        value={hours}
        options={LOOK_BACK_OPTIONS.map((option) => ({
          value: option.hours,
          label: t(LOOK_BACK_LABELS[option.hours]),
          icon: LOOK_BACK_ICONS[option.hours],
        }))}
        onChange={onHoursChange}
      />

      <label className="field">
        <span className="field-label">
          {t('headlines')} <output className="field-value">{limit}</output>
        </span>
        <input
          type="range"
          min={HEADLINE_LIMIT.min}
          max={HEADLINE_LIMIT.max}
          step={HEADLINE_LIMIT.step}
          value={limit}
          onChange={(event) => onLimitChange(Number(event.target.value))}
        />
      </label>

      {layout && onLayoutChange && (
        <div className="field">
          <span className="field-label" id={`${BRIEFING_SETTINGS_ID}-layout`}>Show stories</span>
          <div className="feed-toggle sidebar-layout" role="group" aria-labelledby={`${BRIEFING_SETTINGS_ID}-layout`}>
            {(['carousel', 'list'] as const).map((item) => (
              <button key={item} type="button" className="button button-ghost button-small" aria-pressed={layout === item}
                onClick={() => onLayoutChange(item)}>
                {item === 'carousel' ? 'One at a time' : 'List'}
              </button>
            ))}
          </div>
        </div>
      )}

      <button type="button" className="button button-block" onClick={onRefresh}>
        {refreshLabel === 'Refresh headlines' ? t('refresh') : refreshLabel === 'Refresh recommendations' ? t('refreshRecommendations') : refreshLabel}
      </button>
    </aside>
  )
}
