import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, fetchRecommendations } from '../api.ts'
import AccountPage from '../components/AccountPage.tsx'
import AudioBriefing from '../components/AudioBriefing.tsx'
import EmailBriefingButton from '../components/EmailBriefingButton.tsx'
import { Alert, Spinner } from '../components/Status.tsx'
import { useBriefingEmailStatus } from '../briefingEmail.ts'
import { hasInterests, parsePreferences, type Preferences } from '../preferences.ts'
import type { RecommendationsResponse } from '../types.ts'

const DAYS: Record<Preferences['emailDays'], string> = {
  'every-day': 'Every day',
  weekdays: 'Weekdays',
  weekends: 'Weekends',
}

export default function BriefingPage() {
  const emailStatus = useBriefingEmailStatus()
  // Until the server has answered, the button stays usable; its own request explains any problem.
  const emailConfigured = emailStatus?.configured !== false
  return (
    <AccountPage title="Your Briefing">
      {(user, profile) => {
        const preferences = parsePreferences(profile?.preferences)
        return (
          <>
            {!emailConfigured && (
              <Alert kind="warning">
                Briefing emails aren’t set up on this server yet. Follow “Set up briefing emails” in the README.
              </Alert>
            )}
            <dl className="details">
              <div>
                <dt>Daily email</dt>
                <dd>{preferences ? (preferences.dailyEmail ? 'On' : 'Off') : 'Not set'}</dd>
              </div>
              <div>
                <dt>Saved schedule</dt>
                <dd>{preferences ? `${DAYS[preferences.emailDays]} at ${preferences.emailTime} ${preferences.emailTimeZone || '(time zone not set)'}` : 'Not set'}</dd>
              </div>
            </dl>
            {preferences?.dailyEmail && emailStatus?.configured && (
              emailStatus.dailyEmails ? (
                <p className="field-help briefing-note">
                  The API server sends it within 15 minutes after that time, as long as it is running then.
                </p>
              ) : (
                <Alert kind="warning">This server isn’t sending the daily emails right now. Check its console.</Alert>
              )
            )}
            <EmailBriefingButton email={user.email ?? ''} configured={emailConfigured} />
            <Link to="/briefing/preview" className="button button-ghost">Preview today’s briefing</Link>
            <Link to="/welcome" state={{ from: '/briefing', step: 'updates' }} className="button button-ghost">
              Edit email preferences
            </Link>
          </>
        )
      }}
    </AccountPage>
  )
}

type PreviewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: RecommendationsResponse }

function Preview({ preferences }: { preferences: Preferences }) {
  const [state, setState] = useState<PreviewState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchRecommendations({
      sections: preferences.sections,
      topics: preferences.followTopics,
      cities: preferences.cities,
      mutedTopics: preferences.mutedTopics,
      hiddenSources: preferences.hiddenSources,
      hours: 24,
      limit: 5,
    }, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setState({ status: 'ready', data }) },
      (error: unknown) => { if (!controller.signal.aborted) setState({ status: 'error', message: errorMessage(error) }) },
    )
    return () => controller.abort()
  }, [preferences, attempt])

  if (state.status === 'loading') return <Spinner label="Loading your headline preview..." />
  if (state.status === 'error') {
    return (
      <>
        <Alert kind="error">Could not load your briefing preview: {state.message}</Alert>
        <button type="button" className="button button-ghost" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1) }}>Try again</button>
      </>
    )
  }
  return (
    <>
      {state.data.usingFallback && <Alert kind="warning">Some stories are backup headlines while live feeds recover.</Alert>}
      {state.data.articles.length === 0 ? (
        <Alert kind="warning">No stories matched your interests in the last 24 hours. Try changing your interests.</Alert>
      ) : (
        <>
          <AudioBriefing articles={state.data.articles} />
          <ol className="briefing-preview-list">
            {state.data.articles.map((article) => (
              <li key={article.url}>
                <a className="text-link" href={article.url} target="_blank" rel="noopener noreferrer">{article.title} ↗</a>
                <span className="field-help">{article.source} · {article.reason.label}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  )
}

export function BriefingPreviewPage() {
  const emailStatus = useBriefingEmailStatus()
  return (
    <AccountPage title="Today’s briefing preview">
      {(user, profile) => {
        const preferences = parsePreferences(profile?.preferences)
        return (
          <>
            <p className="caption">Up to five personalized headlines from the last 24 hours. This is a live preview, not a sent email.</p>
            {preferences && hasInterests(preferences) ? (
              <>
                <Preview preferences={preferences} />
                {emailStatus?.configured && <EmailBriefingButton email={user.email ?? ''} configured />}
              </>
            ) : (
              <Alert kind="warning">Choose a section, topic, or city to see your personalized preview.</Alert>
            )}
            <Link to="/welcome" state={{ from: '/briefing/preview' }} className="text-link">Edit your interests</Link>
            <Link to="/briefing" className="button button-ghost">Back to Your Briefing</Link>
          </>
        )
      }}
    </AccountPage>
  )
}
