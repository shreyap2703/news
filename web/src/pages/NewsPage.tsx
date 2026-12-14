import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { errorMessage, fetchCategories, fetchNews, type NewsQuery } from '../api.ts'
import { useAuth } from '../auth.ts'
import { useBriefingSettingsMenu } from '../briefingMenu.ts'
import Sidebar from '../components/Sidebar.tsx'
import { Alert, Spinner } from '../components/Status.tsx'
import StoryCarousel from '../components/StoryCarousel.tsx'
import StoryFeedbackActions from '../components/StoryFeedbackActions.tsx'
import StoryList from '../components/StoryList.tsx'
import { loadFilters, saveFilters, searchFrom } from '../filters.ts'
import { categoryLabel, useLanguage } from '../language.ts'
import { orderSections, parsePreferences } from '../preferences.ts'
import { useFeedLayout } from '../storyFilters.ts'
import NewStoriesNotice from '../components/NewStoriesNotice.tsx'
import { useNewStories } from '../newStories.ts'
import type { Article, Category, NewsResponse } from '../types.ts'

interface LoadedNews {
  data: NewsResponse
  /** Increments on every successful load so the AI briefing resets whenever the headlines change. */
  version: number
}

const feedScrollPositions = new Map<string, number>()

export default function NewsPage() {
  // Read once, so a page reload comes back to the section and filters chosen before it.
  const [savedFilters] = useState(loadFilters)
  const location = useLocation()
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  const [categories, setCategories] = useState<Category[]>([])
  const [categoriesError, setCategoriesError] = useState<string | null>(null)
  const [categoriesAttempt, setCategoriesAttempt] = useState(0)
  // An empty category means "not picked yet": the default section below is used until the reader picks one.
  const [query, setQuery] = useState<NewsQuery>({ ...savedFilters, category: '' })
  const [submittedSearch, setSubmittedSearch] = useState(() => searchFrom(location.state))
  const [searchVersion, setSearchVersion] = useState(0)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [settledRefreshVersion, setSettledRefreshVersion] = useState(0)
  const [news, setNews] = useState<LoadedNews | null>(null)
  const [newsError, setNewsError] = useState<string | null>(null)
  const [settledQuery, setSettledQuery] = useState<NewsQuery | null>(null)
  const { menuOpen, closeMenu } = useBriefingSettingsMenu()
  const { profile } = useAuth()
  const [layout, setLayout] = useFeedLayout()
  const captureScroll = useRef(false)

  useLayoutEffect(() => {
    const key = location.key
    captureScroll.current = !feedScrollPositions.has(key)
    const recordPosition = () => {
      if (captureScroll.current) feedScrollPositions.set(key, window.scrollY)
    }
    window.addEventListener('scroll', recordPosition, { passive: true })
    recordPosition()
    return () => window.removeEventListener('scroll', recordPosition)
  }, [location.key])

  // Signed-in readers see the sections they chose on the welcome page first, and open on the first of them.
  const savedPreferences = profile.status === 'ready' ? profile.profile?.preferences : null
  const preferredSections = useMemo(() => parsePreferences(savedPreferences)?.sections ?? [], [savedPreferences])
  const orderedCategories = useMemo(() => orderSections(categories, preferredSections), [categories, preferredSections])
  // The section chosen earlier in this tab wins; one that no longer exists is never requested.
  const defaultCategory = categories.some((item) => item.id === savedFilters.category)
    ? savedFilters.category
    : (orderedCategories[0]?.id ?? '')
  const category = query.category || defaultCategory

  useEffect(() => {
    const controller = new AbortController()
    fetchCategories(controller.signal)
      .then(setCategories)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setCategoriesError(errorMessage(error))
      })
    return () => controller.abort()
  }, [categoriesAttempt])

  useEffect(() => {
    // Nothing is saved until a section is known, so the saved choices survive the first render after a reload.
    if (category) saveFilters({ category, hours: query.hours, limit: query.limit })
  }, [category, query.hours, query.limit])

  useEffect(() => {
    const handleSearchFromNav = (event: Event) => {
      const detail = (event as CustomEvent<string | undefined>).detail ?? ''
      const next = String(detail).trim()
      setSubmittedSearch(next)
      setQuery((current) => current.refresh ? { ...current, refresh: false } : current)
      setSearchVersion((value) => value + 1)
      if (next !== searchFrom(location.state)) {
        navigate(
          { pathname: location.pathname, search: location.search, hash: location.hash },
          { replace: true, state: { ...location.state, search: next } },
        )
      }
    }

    window.addEventListener('news-search', handleSearchFromNav)
    return () => window.removeEventListener('news-search', handleSearchFromNav)
  }, [location, navigate])

  useEffect(() => {
    if (!category) return
    const controller = new AbortController()
    const activeSearch = submittedSearch.trim()
    const request = { ...query, category, search: activeSearch || undefined }
    fetchNews(request, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setNews((previous) => ({ data, version: (previous?.version ?? 0) + 1 }))
        setNewsError(null)
        setSettledQuery(request)
        setSettledRefreshVersion(refreshVersion)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setNewsError(errorMessage(error))
        setSettledQuery(request)
        setSettledRefreshVersion(refreshVersion)
      })
    return () => controller.abort()
  }, [query, category, submittedSearch, searchVersion, refreshVersion])

  // Previous results stay visible (dimmed) while a new request is in flight.
  const loading =
    category !== '' &&
    (!settledQuery ||
      category !== settledQuery.category ||
      query.hours !== settledQuery.hours ||
      query.limit !== settledQuery.limit ||
      (submittedSearch || '') !== (settledQuery.search || '') ||
      Boolean(query.refresh) !== Boolean(settledQuery.refresh) ||
      refreshVersion !== settledRefreshVersion)

  useLayoutEffect(() => {
    if (!news || loading) return
    const savedPosition = feedScrollPositions.get(location.key)
    if (savedPosition === undefined) return
    window.scrollTo(0, savedPosition)
    feedScrollPositions.delete(location.key)
    captureScroll.current = true
  }, [location.key, loading, news])

  const showNewsError = !loading && newsError !== null
  const newerNews = useNewStories(
    news?.data ?? null,
    loading || showNewsError || !settledQuery ? null : (signal) => fetchNews({ ...settledQuery, refresh: false }, signal),
  )
  const showNewerNews = () => {
    if (newerNews) setNews((previous) => ({ data: newerNews, version: (previous?.version ?? 0) + 1 }))
  }
  const updateQuery = (changes: Partial<Omit<NewsQuery, 'refresh'>>) =>
    setQuery((current) => ({ ...current, ...changes, refresh: false }))

  const handleCategoryChange = (category: string) => {
    setSubmittedSearch('')
    window.dispatchEvent(new Event('news-search-cleared'))
    if (searchFrom(location.state)) {
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { replace: true, state: { ...location.state, search: undefined } },
      )
    }
    updateQuery({ category })
  }

  const refresh = () => {
    // On phones the settings are a menu; refreshing closes it so the headlines come into view.
    if (menuOpen) closeMenu()
    if (categories.length === 0) {
      setCategoriesError(null)
      setCategoriesAttempt((attempt) => attempt + 1)
    }
    setQuery((current) => ({ ...current, refresh: true }))
    setRefreshVersion((value) => value + 1)
  }

  const activeSearch = settledQuery?.search?.trim() ?? ''
  // The no-break space keeps the dash on the first line when the title wraps on narrow screens.
  const sectionTitle = activeSearch
    ? `${t('latestOn')} ${activeSearch}`
    : `${news ? categoryLabel(language, news.data.category.id, news.data.category.label) : ''}\u00a0— ${t('latest')}`

  const renderActions = (article: Article) => <StoryFeedbackActions article={article} />

  return (
    <div className="dashboard">
      {menuOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={closeMenu} />}
      <Sidebar
        categories={orderedCategories}
        category={category}
        hours={query.hours}
        limit={query.limit}
        onCategoryChange={handleCategoryChange}
        onHoursChange={(hours) => updateQuery({ hours })}
        onLimitChange={(limit) => updateQuery({ limit })}
        onRefresh={refresh}
        menuOpen={menuOpen}
        onCloseMenu={closeMenu}
        layout={layout}
        onLayoutChange={setLayout}
      />

      <main className="main" inert={menuOpen}>
        <header className="hero">
          <div className="hero-badge" aria-hidden="true">
            🌍
          </div>
          <h1>The Daily Pulse</h1>
        </header>
        <p className="caption">A global news and AI intelligence dashboard · headlines refreshed every 5 minutes</p>

        {categoriesError && <Alert kind="error">{t('categoryError')} {categoriesError}</Alert>}
        {loading && <Spinner label={t('gathering')} />}
        {showNewsError && <Alert kind="error">{t('newsError')} {newsError}</Alert>}

        {news && !showNewsError && (
          <section className={loading ? 'results is-loading' : 'results'} aria-busy={loading}>
            {newerNews && <NewStoriesNotice onShow={showNewerNews} />}
            {news.data.usingFallback && !activeSearch && news.data.articles.length > 0 && (
              <p className="caption">{t('backup')}</p>
            )}
            {news.data.articles.length === 0 ? (
              <Alert kind="warning">
                {activeSearch
                  ? t('noSearch')
                  : news.data.usingFallback
                    ? t('noSection')
                    : t('noHeadlines')}
              </Alert>
            ) : (
              <>
                <h2 className="section-title">{sectionTitle}</h2>
                {layout === 'list' ? (
                  <StoryList articles={news.data.articles} renderActions={renderActions} />
                ) : (
                  <StoryCarousel key={`${news.data.category.id}-${news.data.hours}`}
                    articles={news.data.articles} renderActions={renderActions} />
                )}
              </>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
