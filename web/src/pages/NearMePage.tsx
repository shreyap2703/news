import { useState, type FormEvent } from 'react'
import { errorMessage, fetchRecommendations } from '../api.ts'
import { useAuth } from '../auth.ts'
import StoryCarousel from '../components/StoryCarousel.tsx'
import { Alert, Spinner } from '../components/Status.tsx'
import { useLanguage } from '../language.ts'
import { parsePreferences } from '../preferences.ts'
import type { RecommendationsResponse } from '../types.ts'

export default function NearMePage({ embedded = false }: { embedded?: boolean }) {
  const { profile } = useAuth()
  const { t } = useLanguage()
  const savedCities = profile.status === 'ready' ? parsePreferences(profile.profile?.preferences)?.cities ?? [] : []
  const [city, setCity] = useState('')
  const [result, setResult] = useState<{ city: string; data: RecommendationsResponse } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const chosen = city.trim()
    if (!chosen || loading) return
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const data = await fetchRecommendations({
        sections: [], topics: [], cities: [chosen], mutedTopics: [], hiddenSources: [], hours: 168, limit: 30,
      })
      setResult({ city: chosen.split(',')[0].trim(), data })
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  const Container = embedded ? 'div' : 'main'

  return (
    <Container className={embedded ? undefined : 'page'}>
      <section className="card">
        <h1 className="page-title">{t('nearMeTitle')}</h1>
        <p className="caption">{t('nearMeDescription')}</p>
        <form className="near-me-form" onSubmit={(event) => void search(event)}>
          <label htmlFor="near-me-city">{t('cityLabel')}</label>
          <input id="near-me-city" value={city} onChange={(event) => setCity(event.target.value)} placeholder={t('cityPlaceholder')} maxLength={100} required />
          <button className="button button-small" disabled={loading} type="submit">{t('search')}</button>
        </form>
        {savedCities.map((savedCity) => (
          <button key={savedCity} className="text-link" type="button" onClick={() => setCity(savedCity)}>{t('useSavedCity')}: {savedCity}</button>
        ))}
        {loading && <Spinner label={t('nearMeLoading')} />}
        {error && <Alert kind="error">{t('nearMeError')} {error}</Alert>}
        {result && (
          result.data.articles.length ? (
            <section>
              <h2 className="section-title">{t('nearMeResults')}: {result.city}</h2>
              <StoryCarousel articles={result.data.articles} />
            </section>
          ) : <Alert kind="warning">{t('nearMeEmpty')}</Alert>
        )}
      </section>
    </Container>
  )
}
