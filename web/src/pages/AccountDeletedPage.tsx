import { Link, Navigate, useLocation } from 'react-router'

export default function AccountDeletedPage() {
  const { state } = useLocation()
  if (!state || state.accountDeleted !== true) return <Navigate to="/" replace />
  return (
    <main className="page">
      <section className="card" aria-labelledby="account-deleted-title">
        <h1 id="account-deleted-title" className="page-title">Account deleted</h1>
        <p className="caption">Your account and its saved data have been deleted.</p>
        <Link to="/" className="button button-block">Back to headlines</Link>
      </section>
    </main>
  )
}
