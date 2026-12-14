import { useEffect, useState } from 'react'
import { errorMessage, fetchTrending } from '../api.ts'
import { useBriefingSettingsMenu } from '../briefingMenu.ts'
import FilterChips from '../components/FilterChips.tsx'
import NewStoriesNotice from '../components/NewStoriesNotice.tsx'
import Sidebar from '../components/Sidebar.tsx'
import { Alert, Spinner } from '../components/Status.tsx'
import StoryCarousel from '../components/StoryCarousel.tsx'
import StoryList from '../components/StoryList.tsx'
import { loadFilters, saveFilters } from '../filters.ts'
import { categoryLabel, useLanguage } from '../language.ts'
import { SECTION_ICONS } from '../preferences.ts'
import { useNewStories } from '../newStories.ts'
import { sectionOptions, useFeedLayout, useFilterParam } from '../storyFilters.ts'
import type { TrendingArticle, TrendingResponse } from '../types.ts'

// The sections picked with the chips above the stories.
const SECTION_PARAM = 'section'

export default function TrendingPage() {
  const { menuOpen, closeMenu } = useBriefingSettingsMenu()
  const { language, t } = useLanguage()
  const [layout, setLayout] = useFeedLayout()
  const [pickedSections, setPickedSections] = useFilterParam(SECTION_PARAM)
  const [savedFilters] = useState(loadFilters)
  const [settings, setSettings] = useState({ hours: savedFilters.hours, limit: savedFilters.limit, refresh: false })
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [settled, setSettled] = useState<{ settings: typeof settings; version: number } | null>(null)
  const [data, setData] = useState<TrendingResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    saveFilters({ ...loadFilters(), hours: settings.hours, limit: settings.limit })
  }, [settings.hours, settings.limit])

  useEffect(() => {
    const controller = new AbortController()
    fetchTrending(settings, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return
        setData(result)
        setError(null)
        setSettled({ settings, version: refreshVersion })
      },
      (reason: unknown) => {
        if (controller.signal.aborted) return
        setError(errorMessage(reason))
        setSettled({ settings, version: refreshVersion })
      },
    )
    return () => controller.abort()
  }, [settings, refreshVersion])

  const loading = settled?.settings !== settings || settled.version !== refreshVersion
  const showError = !loading && error !== null
  const newerData = useNewStories(
    data,
    loading || showError || !settled ? null : (signal) => fetchTrending({ ...settled.settings, refresh: false }, signal),
  )
  const update = (changes: Partial<Pick<typeof settings, 'hours' | 'limit'>>) =>
    setSettings((current) => ({ ...current, ...changes, refresh: false }))
  const refresh = () => {
    if (menuOpen) closeMenu()
    setSettings((current) => ({ ...current, refresh: true }))
    setRefreshVersion((version) => version + 1)
  }

  const sectionName = (article: TrendingArticle) => categoryLabel(language, article.category.id, article.category.label)
  const sectionIcon = (article: TrendingArticle) => SECTION_ICONS[article.category.id] ?? '📰'
  const allArticles = data?.articles ?? []
  const options = sectionOptions(allArticles, sectionName, sectionIcon)
  const activeSections = pickedSections.filter((key) => options.some((option) => option.key === key))
  const shownArticles =
    activeSections.length > 0 ? allArticles.filter((article) => activeSections.includes(article.category.id)) : allArticles
  const renderTag = (article: TrendingArticle) => (
    <span className="news-reason">
      <span aria-hidden="true">{sectionIcon(article)} </span>
      {sectionName(article)}
    </span>
  )

  return (
    <div className="dashboard">
      {menuOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={closeMenu} />}
      <Sidebar
        hours={settings.hours}
        limit={settings.limit}
        onHoursChange={(hours) => update({ hours })}
        onLimitChange={(limit) => update({ limit })}
        onRefresh={refresh}
        menuOpen={menuOpen}
        onCloseMenu={closeMenu}
        layout={layout}
        onLayoutChange={setLayout}
      />
      <main className="main" inert={menuOpen}>
        <h1 className="section-title">{t('trending')}</h1>
        <p className="caption">{t('trendingDescription')}</p>
        {loading && <Spinner label={t('gathering')} />}
        {showError && <Alert kind="error">{t('trendingError')} {error}</Alert>}
        {data && !showError && (
          <section className={loading ? 'results is-loading' : 'results'} aria-busy={loading}>
            {newerData && <NewStoriesNotice onShow={() => setData(newerData)} />}
            {data.usingFallback && data.articles.length > 0 && <p className="caption">{t('backup')}</p>}
            {data.articles.length === 0 ? (
              <Alert kind="warning">{t('trendingEmpty')}</Alert>
            ) : (
              <>
                <FilterChips
                  label="Show stories from these sections"
                  options={options}
                  selected={activeSections}
                  onChange={setPickedSections}
                />
                {layout === 'list' ? (
                  <StoryList articles={shownArticles} renderTag={renderTag} />
                ) : (
                  <StoryCarousel
                    key={`${data.hours}-${activeSections.join('|')}`}
                    articles={shownArticles}
                    renderTag={renderTag}
                  />
                )}
              </>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
