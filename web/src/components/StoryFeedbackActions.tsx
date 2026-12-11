import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth.ts'
import { useLanguage } from '../language.ts'
import type { Article } from '../types.ts'
import { useStoryFeedback } from '../useStoryFeedback.ts'
import { Alert } from './Status.tsx'

function SignedInFeedback({ userId, article }: { userId: string; article: Article }) {
  const { state, busy, actionError, retry, toggle } = useStoryFeedback(userId)
  const { t } = useLanguage()
  return (
    <>
      {(['more', 'less'] as const).map((sentiment) => (
        <button key={sentiment} type="button" className="button button-ghost bookmark-button"
          aria-label={t(sentiment === 'more' ? 'moreLikeThis' : 'lessLikeThis')}
          title={t(sentiment === 'more' ? 'moreLikeThis' : 'lessLikeThis')}
          disabled={state.status !== 'ready' || busy}
          aria-pressed={state.status === 'ready' && state.items.some((item) => item.url === article.url && item.sentiment === sentiment)}
          onClick={() => void toggle(article, sentiment)}>
          <span aria-hidden="true">{sentiment === 'more' ? '👍' : '👎'}</span>
        </button>
      ))}
      {state.status === 'error' && <>
        <Alert kind="error">{state.message}</Alert>
        <button type="button" className="button button-ghost button-small" onClick={retry}>{t('retry')}</button>
      </>}
      {actionError && <Alert kind="error">{actionError}</Alert>}
    </>
  )
}

export default function StoryFeedbackActions({ article }: { article: Article }) {
  const { loading, user } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()
  if (loading) return null
  if (!user) {
    return <Link to="/login" state={{ from: location.pathname }} className="text-link">{t('loginToPersonalize')}</Link>
  }
  return <SignedInFeedback key={user.id} userId={user.id} article={article} />
}
