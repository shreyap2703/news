import { useEffect, useState } from 'react'
import { errorMessage, fetchStoryTimeline } from '../api.ts'
import type { Article } from '../types.ts'
import { Alert, Spinner } from './Status.tsx'

type TimelineState = { status: 'loading' } | { status: 'ready'; reports: Article[] } | { status: 'error'; message: string }

export default function StoryTimeline({ article, id }: { article: Article; id: string }) {
  const [state, setState] = useState<TimelineState>({ status: 'loading' })

  useEffect(() => {
    const request = new AbortController()
    fetchStoryTimeline(article.url, request.signal).then(
      (reports) => { if (!request.signal.aborted) setState({ status: 'ready', reports }) },
      (reason: unknown) => { if (!request.signal.aborted) setState({ status: 'error', message: errorMessage(reason) }) },
    )
    return () => request.abort()
  }, [article.url])

  return (
    <div className="story-timeline" id={id} role="region" aria-label="Story timeline">
      {state.status === 'loading' && <Spinner label="Finding related reports..." />}
      {state.status === 'error' && <Alert kind="error">Could not load the timeline: {state.message}</Alert>}
      {state.status === 'ready' && (
        <div>
          <p className="field-help">Related reports in publication order, from available recent coverage. Dates are publication times, not necessarily event times.</p>
          {state.reports.length < 2 ? (
            <p>Not enough dated related coverage is available for a timeline.</p>
          ) : (
            <>
              <h4>Background from the earliest available report</h4>
              <p>{state.reports[0].context || state.reports[0].title}</p>
              <h4>How coverage developed</h4>
              <ol>
                {state.reports.map((report) => (
                  <li key={report.url}>
                    <time dateTime={report.published}>{new Date(report.published).toLocaleString()}</time>
                    {' · '}{report.source}: <a className="text-link" href={report.url} target="_blank" rel="noopener noreferrer">{report.title} ↗</a>
                  </li>
                ))}
              </ol>
              <h4>Latest available report</h4>
              <p>{state.reports[state.reports.length - 1].context || state.reports[state.reports.length - 1].title}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
