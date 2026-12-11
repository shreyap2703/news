import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { errorMessage, fetchCategories, fetchRecommendations, type RecommendationsQuery } from '../api.ts'
import { useAuth } from '../auth.ts'
import { useBriefingSettingsMenu } from '../briefingMenu.ts'
import NotInterested from '../components/NotInterested.tsx'
import Sidebar from '../components/Sidebar.tsx'
import { Alert, Spinner } from '../components/Status.tsx'
import StoryCarousel from '../components/StoryCarousel.tsx'
import StoryList from '../components/StoryList.tsx'
import type { Json } from '../database.types.ts'
import { loadFilters, saveFilters } from '../filters.ts'
import { feedbackTopics, rankWithFeedback } from '../feedback.ts'
import {
  FOCUS_PARAM,
  focusFromKeys,
  focusKey,
  loadFeedView,
  reasonKey,
  saveFeedView,
  sortStories,
  type FeedView,
  type Focus,
} from '../interestFocus.ts'
import { categoryLabel, useLanguage, type MessageKey } from '../language.ts'
import {
  DEFAULT_PREFERENCES,
  MAX_CITIES,
  SECTION_ICONS,
  hasCity,
  hasInterests,
  parsePreferences,
  placeName,
  withCity,
  withTopic,
  type Preferences,
} from '../preferences.ts'
import { useTheme } from '../theme.ts'
import { useStoryFeedback } from '../useStoryFeedback.ts'
import type { Category, RecommendationReason, RecommendationsResponse, RecommendedArticle } from '../types.ts'
import NearMePage from './NearMePage.tsx'

// The log in, sign-up, and preferences pages send the reader back here afterwards.
const RETURN_HERE = { from: '/recommendations' }
const TOPIC_ICON = '⭐'
const CITY_ICON = '📍'
const REASON_TEXT: Record<RecommendationReason['kind'], MessageKey> = {
  topic: 'reasonTopic',
  city: 'reasonCity',
  section: 'reasonSection',
}
// The topics the welcome page offers to mute (MUTE_OPTIONS in preferences.ts). Publishers keep their own names.
const MUTED_TOPIC_TEXT: Partial<Record<string, MessageKey>> = {
  'Celebrity gossip': 'muteCelebrity',
  Crime: 'muteCrime',
  Crypto: 'muteCrypto',
  Elections: 'muteElections',
  'Live blogs': 'muteLiveBlogs',
  'Opinion pieces': 'muteOpinion',
}

/** Puts `value` in place of `{name}` in a translated message. */
function fill(message: string, name: string, value: string): string {
  return message.replace(`{${name}}`, () => value)
}

function reasonIcon(reason: RecommendationReason): string {
  if (reason.kind === 'topic') return TOPIC_ICON
  if (reason.kind === 'city') return CITY_ICON
  return SECTION_ICONS[reason.sectionId] ?? '📰'
}

function ReasonTag({ reason }: { reason: RecommendationReason }) {
  const { language, t } = useLanguage()
  const label = reason.kind === 'section' ? categoryLabel(language, reason.sectionId, reason.label) : reason.label
  const text = fill(t(REASON_TEXT[reason.kind]), 'label', label)
  return (
    <span className="news-reason" title={text}>
      <span aria-hidden="true">
        {reasonIcon(reason)} {label}
      </span>
      <span className="visually-hidden">{text}</span>
    </span>
  )
}

/** A card in the middle of the page, like the log in and profile pages. */
function Notice({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <main className="page">
      <section className="card" aria-labelledby={titleId}>
        <h1 id={titleId} className="page-title">
          {title}
        </h1>
        {children}
      </section>
    </main>
  )
}

/**
 * Stories combined from the interests the reader chose after sign-up: followed topics first, then their sections and
 * local news. Readers who are not logged in are asked to log in first.
 */
export default function RecommendationsPage() {
  const { loading, user, profile, reloadProfile } = useAuth()
  const { t } = useLanguage()
  const savedPreferences = profile.status === 'ready' ? profile.profile?.preferences : undefined
  const preferences = useMemo(() => parsePreferences(savedPreferences), [savedPreferences])

  if (!loading && !user) {
    return (
      <Notice title={t('recommendedTitle')}>
        <p className="caption">{t('recommendationsLoginIntro')}</p>
        <Link to="/login" state={RETURN_HERE} className="button button-block">
          {t('login')}
        </Link>
        <p className="auth-switch">
          {t('newHere')}{' '}
          <Link to="/signup" state={RETURN_HERE} className="text-link">
            {t('createAnAccount')}
          </Link>
        </p>
      </Notice>
    )
  }

  if (!user || profile.status === 'loading') {
    return (
      <Notice title={t('recommendedTitle')}>
        <Spinner label={t('loadingInterests')} />
      </Notice>
    )
  }

  if (profile.status === 'error') {
    return (
      <Notice title={t('recommendedTitle')}>
        <Alert kind="error">
          {t('interestsError')} {profile.message}
        </Alert>
        <button type="button" className="button button-block" onClick={reloadProfile}>
          {t('retry')}
        </button>
      </Notice>
    )
  }

  return <RecommendationsFeed key={user.id} userId={user.id} preferences={preferences ?? DEFAULT_PREFERENCES} />
}

function RecommendationsFeed({ userId, preferences }: { userId: string; preferences: Preferences }) {
  const { language, t } = useLanguage()
  const { menuOpen, closeMenu } = useBriefingSettingsMenu()
  const [params, setParams] = useSearchParams()
  const local = params.get('view') === 'near-me'
  // The look-back window and the number of stories are shared with the headlines page.
  const [savedFilters] = useState(loadFilters)
  const [settings, setSettings] = useState({ hours: savedFilters.hours, limit: savedFilters.limit, refresh: false })
  const [categories, setCategories] = useState<Category[]>([])
  const [data, setData] = useState<RecommendationsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [settled, setSettled] = useState<RecommendationsQuery | null>(null)
  // The interests picked in the sidebar, kept in the page address so a reload or a shared link shows the same stories;
  // when none are picked, every interest is shown.
  const focusParam = JSON.stringify(params.getAll(FOCUS_PARAM))
  const focus = useMemo(() => focusFromKeys(JSON.parse(focusParam) as string[], preferences), [focusParam, preferences])
  const [settledFocus, setSettledFocus] = useState<Focus[]>([])
  const [view, setView] = useState<FeedView>(loadFeedView)
  const [newInterest, setNewInterest] = useState({ kind: 'topic' as 'topic' | 'city', text: '' })
  const [saveError, setSaveError] = useState<string | null>(null)
  const { saving, saveProfilePreferences } = useTheme()
  const { state: feedback, retry: retryFeedback } = useStoryFeedback(userId)
  const topics = useMemo(() => feedbackTopics(feedback.status === 'ready' ? feedback.items : [], preferences.followTopics),
    [feedback, preferences.followTopics])
  const articles = useMemo(() => rankWithFeedback(data?.articles ?? [], feedback.status === 'ready' ? feedback.items : []),
    [data, feedback])
  const canRecommend = hasInterests({ ...preferences, followTopics: topics })
  const shownArticles = useMemo(() => sortStories(articles, view.sort), [articles, view.sort])

  useEffect(() => saveFeedView(view), [view])

  const request = useMemo<RecommendationsQuery>(
    () => ({
      sections: focus.length === 0 ? preferences.sections : focus.flatMap((item) => (item.kind === 'section' ? [item.id] : [])),
      topics: focus.length === 0 ? topics : focus.flatMap((item) => (item.kind === 'topic' ? [item.topic] : [])),
      cities: focus.length === 0 ? preferences.cities : focus.flatMap((item) => (item.kind === 'city' ? [item.city] : [])),
      mutedTopics: preferences.mutedTopics,
      hiddenSources: preferences.hiddenSources,
      ...settings,
    }),
    [preferences, settings, topics, focus],
  )

  // Only the section names in the sidebar come from here, so a failure just leaves them out.
  useEffect(() => {
    const controller = new AbortController()
    fetchCategories(controller.signal)
      .then(setCategories)
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    saveFilters({ ...loadFilters(), hours: settings.hours, limit: settings.limit })
  }, [settings.hours, settings.limit])

  useEffect(() => {
    if (feedback.status === 'loading' || !canRecommend) return
    const controller = new AbortController()
    fetchRecommendations(request, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
        setError(null)
        setSettled(request)
        setSettledFocus(focus)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setError(errorMessage(reason))
        setSettled(request)
      })
    return () => controller.abort()
  }, [request, feedback.status, canRecommend, focus])

  // Previous stories stay visible (dimmed) while new ones load.
  const loading = settled !== request
  const showError = !loading && error !== null
  const update = (changes: Partial<Pick<typeof settings, 'hours' | 'limit'>>) =>
    setSettings((current) => ({ ...current, ...changes, refresh: false }))

  const refresh = () => {
    // On phones the settings are a menu; refreshing closes it so the stories come into view.
    if (menuOpen) closeMenu()
    setSettings((current) => ({ ...current, refresh: true }))
  }

  const sectionChips = preferences.sections.flatMap((id) => {
    const label = categories.find((item) => item.id === id)?.label
    return label ? [{ focus: { kind: 'section', id } as Focus, icon: SECTION_ICONS[id] ?? '📰', label: categoryLabel(language, id, label) }] : []
  })
  const topicChips = preferences.followTopics
    .filter((topic) => topic.trim())
    .map((topic) => ({ focus: { kind: 'topic', topic } as Focus, icon: TOPIC_ICON, label: topic }))
  const cityChips = preferences.cities
    .filter((city) => placeName(city))
    .map((city) => ({ focus: { kind: 'city', city } as Focus, icon: CITY_ICON, label: placeName(city) }))
  const chips = [...sectionChips, ...topicChips, ...cityChips]
  const activeKeys = new Set(focus.map(focusKey))
  const settledKeys = new Set(settledFocus.map(focusKey))
  const shownLabels = chips.filter((chip) => settledKeys.has(focusKey(chip.focus))).map((chip) => chip.label)

  const setFocus = (next: Focus[]) =>
    setParams((current) => {
      const updated = new URLSearchParams(current)
      updated.delete(FOCUS_PARAM)
      for (const item of next) updated.append(FOCUS_PARAM, focusKey(item))
      return updated
    }, { replace: true })
  const toggleFocus = (chip: Focus) => {
    const key = focusKey(chip)
    setFocus(focus.some((item) => focusKey(item) === key) ? focus.filter((item) => focusKey(item) !== key) : [...focus, chip])
  }
  const leftOut = [
    ...preferences.mutedTopics.map((topic) => {
      const key = MUTED_TOPIC_TEXT[topic]
      return { id: `topic-${topic}`, label: key ? t(key) : topic, changes: { mutedTopics: preferences.mutedTopics.filter((item) => item !== topic) } }
    }),
    ...preferences.hiddenSources.map((label) => ({ id: `source-${label}`, label, changes: { hiddenSources: preferences.hiddenSources.filter((item) => item !== label) } })),
  ]
  const [beforeLink, afterLink] = t('noRecommendations').split('{link}')

  async function savePreferences(changes: Partial<Preferences>) {
    setSaveError(null)
    try {
      await saveProfilePreferences({ ...preferences, ...changes } as unknown as Json)
    } catch (reason) {
      setSaveError(errorMessage(reason))
    }
  }

  const removeInterest = (chip: Focus) => {
    if (chip.kind === 'section') void savePreferences({ sections: preferences.sections.filter((id) => id !== chip.id) })
    else if (chip.kind === 'topic') void savePreferences({ followTopics: preferences.followTopics.filter((topic) => topic !== chip.topic) })
    else void savePreferences({ cities: preferences.cities.filter((city) => city !== chip.city) })
  }

  const citiesFull = preferences.cities.length >= MAX_CITIES
  const addInterest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const text = newInterest.text.trim()
    if (!text) return
    if (newInterest.kind === 'topic') {
      if (preferences.followTopics.some((topic) => topic.toLowerCase() === text.toLowerCase())) {
        setSaveError(`You already follow ${text}.`)
        return
      }
      void savePreferences({ followTopics: withTopic(preferences, text).followTopics })
    } else {
      if (hasCity(preferences.cities, text)) {
        setSaveError(`You already follow ${placeName(text)}.`)
        return
      }
      if (citiesFull) {
        setSaveError(`You can follow up to ${MAX_CITIES} cities. Remove one to add another.`)
        return
      }
      void savePreferences({ cities: withCity(preferences, text).cities })
    }
    setNewInterest((current) => ({ ...current, text: '' }))
  }

  /** The chip of the interest a story came from, if the reader follows it (topics from feedback are not chips). */
  const chipFor = (article: RecommendedArticle) => {
    const key = reasonKey(article.reason, preferences)
    return key === null ? undefined : chips.find((chip) => focusKey(chip.focus) === key)
  }
  const renderActions = (article: RecommendedArticle) => {
    const chip = chipFor(article)
    return (
      <NotInterested
        source={article.source}
        interest={chip?.label ?? null}
        busy={saving}
        onHideSource={() => {
          if (!preferences.hiddenSources.includes(article.source)) {
            void savePreferences({ hiddenSources: [...preferences.hiddenSources, article.source] })
          }
        }}
        onDropInterest={() => chip && removeInterest(chip.focus)}
      />
    )
  }
  const renderTag = (article: RecommendedArticle) => <ReasonTag reason={article.reason} />

  if (feedback.status !== 'loading' && !canRecommend) {
    return (
      <Notice title={t('recommendedTitle')}>
        {feedback.status === 'error' && <>
          <Alert kind="error">{feedback.message}</Alert>
          <button type="button" className="button button-ghost button-small" onClick={retryFeedback}>Retry feedback</button>
        </>}
        <p className="caption">Choose More like this on Home or add interests to start your personalized feed.</p>
        <Link to="/" className="button button-block">Explore Home</Link>
        <Link to="/welcome" state={RETURN_HERE} className="text-link">{t('chooseInterests')}</Link>
      </Notice>
    )
  }

  return (
    <div className="dashboard">
      {menuOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={closeMenu} />}
      <Sidebar
        title={t('yourInterests')}
        hours={settings.hours}
        limit={settings.limit}
        onHoursChange={(hours) => update({ hours })}
        onLimitChange={(limit) => update({ limit })}
        onRefresh={refresh}
        refreshLabel={t('refreshRecommendations')}
        menuOpen={menuOpen}
        onCloseMenu={closeMenu}
      >
        <div className="sidebar-interests">
          <ul className="interest-chips" aria-label={t('interestsList')}>
            {chips.map((chip) => {
              const key = focusKey(chip.focus)
              const active = activeKeys.has(key)
              return (
                <li key={key} className={active ? 'interest-pill is-active' : 'interest-pill'}>
                  <button
                    type="button"
                    className="interest-pill-toggle"
                    aria-pressed={active}
                    title={active ? `Stop showing ${chip.label} stories` : `Show ${chip.label} stories`}
                    onClick={() => toggleFocus(chip.focus)}
                  >
                    <span className="interest-pill-icon" aria-hidden="true">{chip.icon}</span>
                    <span className="interest-pill-label">{chip.label}</span>
                  </button>
                  <button
                    type="button"
                    className="interest-remove"
                    aria-label={`Stop following ${chip.label}`}
                    title={`Stop following ${chip.label}`}
                    disabled={saving}
                    onClick={() => removeInterest(chip.focus)}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {focus.length > 0 && (
            <button type="button" className="text-link interest-show-all" onClick={() => setFocus([])}>
              Show all interests
            </button>
          )}
          <form className="interest-add" onSubmit={addInterest}>
            <label className="visually-hidden" htmlFor={`${userId}-interest-kind`}>Kind of interest</label>
            <select
              id={`${userId}-interest-kind`}
              value={newInterest.kind}
              onChange={(event) => setNewInterest((current) => ({ ...current, kind: event.target.value as 'topic' | 'city' }))}
            >
              <option value="topic">Topic</option>
              <option value="city">City</option>
            </select>
            <label className="visually-hidden" htmlFor={`${userId}-interest-text`}>
              {newInterest.kind === 'topic' ? 'Topic to follow' : 'City for local news'}
            </label>
            <input
              id={`${userId}-interest-text`}
              type="text"
              maxLength={100}
              value={newInterest.text}
              placeholder={newInterest.kind === 'topic' ? 'e.g. ISRO' : citiesFull ? `Up to ${MAX_CITIES} cities` : 'e.g. Pune'}
              onChange={(event) => setNewInterest((current) => ({ ...current, text: event.target.value }))}
            />
            <button type="submit" className="button button-small" disabled={saving || !newInterest.text.trim()}>
              Add
            </button>
          </form>
          {saving && <p className="field-help" role="status">Saving your interests...</p>}
          {saveError && <Alert kind="error">{saveError}</Alert>}
          {leftOut.length > 0 && (
            <div className="interest-left-out">
              <p className="field-help">{fill(t('leavingOut'), 'list', '').trim()}</p>
              <ul className="interest-chips">
                {leftOut.map((item) => (
                  <li key={item.id} className="interest-pill interest-pill-muted">
                    <span className="interest-pill-toggle">
                      <span className="interest-pill-label">{item.label}</span>
                    </span>
                    <button
                      type="button"
                      className="interest-remove"
                      aria-label={`Show ${item.label} again`}
                      title={`Show ${item.label} again`}
                      disabled={saving}
                      onClick={() => void savePreferences(item.changes)}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link to="/welcome" state={RETURN_HERE} className="text-link">
            {t('editInterests')}
          </Link>
        </div>
      </Sidebar>

      <main className="main" inert={menuOpen}>
        {local ? <NearMePage embedded /> : <>
        {loading && <Spinner label={t('pickingStories')} />}
        {showError && (
          <Alert kind="error">
            {t('recommendationsError')} {error}
          </Alert>
        )}
        {feedback.status === 'error' && <>
          <Alert kind="error">{feedback.message}</Alert>
          <button type="button" className="button button-ghost button-small" onClick={retryFeedback}>Retry feedback</button>
        </>}

        {data && !showError && (
          <section className={loading ? 'results is-loading' : 'results'} aria-busy={loading}>
            {data.usingFallback && <p className="caption">{t('recommendationsBackup')}</p>}
            <h1 className="section-title">{shownLabels.length > 0 ? `${t('recommendedTitle')}: ${shownLabels.join(', ')}` : t('recommendedTitle')}</h1>
            {data.articles.length > 0 && (
              <div className="feed-controls">
                <div className="feed-toggle" role="group" aria-label="Layout">
                  {(['carousel', 'list'] as const).map((layout) => (
                    <button key={layout} type="button" className="button button-ghost button-small" aria-pressed={view.layout === layout}
                      onClick={() => setView((current) => ({ ...current, layout }))}>
                      {layout === 'carousel' ? 'One at a time' : 'List'}
                    </button>
                  ))}
                </div>
                <div className="feed-toggle" role="group" aria-label="Order">
                  {(['mixed', 'newest'] as const).map((sort) => (
                    <button key={sort} type="button" className="button button-ghost button-small" aria-pressed={view.sort === sort}
                      onClick={() => setView((current) => ({ ...current, sort }))}>
                      {sort === 'mixed' ? 'Best match' : 'Newest first'}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {data.articles.length === 0 ? (
              <Alert kind="warning">
                {beforeLink}
                <Link to="/welcome" state={RETURN_HERE} className="text-link">
                  {t('addInterests')}
                </Link>
                {afterLink}
              </Alert>
            ) : view.layout === 'list' ? (
              <StoryList articles={shownArticles} renderTag={renderTag} renderActions={renderActions} />
            ) : (
              <StoryCarousel
                key={`${data.hours}-${view.sort}-${[...settledKeys].join('|') || 'all'}`}
                articles={shownArticles}
                renderTag={renderTag}
                renderActions={renderActions}
              />
            )}
          </section>
        )}
        </>}
      </main>
    </div>
  )
}
