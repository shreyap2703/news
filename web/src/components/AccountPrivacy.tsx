import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage } from '../api.ts'
import { deleteOwnAccount, logOut } from '../supabase.ts'
import { Alert } from './Status.tsx'

export default function AccountPrivacy() {
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleted, setDeleted] = useState(false)

  async function confirmDeletion() {
    if (deleting || deleted) return
    setDeleting(true)
    setError(null)
    try {
      await deleteOwnAccount()
    } catch (reason) {
      setError(`Could not delete your account: ${errorMessage(reason)}`)
      setDeleting(false)
      return
    }
    setDeleted(true)
    try {
      await logOut()
      navigate('/account-deleted', { replace: true, state: { accountDeleted: true } })
    } catch (reason) {
      setError(`Your account was deleted, but this browser could not sign out: ${errorMessage(reason)}. Please reload the page.`)
      setDeleting(false)
    }
  }

  return (
    <section className="profile-section" aria-labelledby="account-privacy">
      <h2 id="account-privacy">Account &amp; privacy</h2>
      <button type="button" className="button button-danger" onClick={() => dialogRef.current?.showModal()}>
        Delete account
      </button>
      <dialog
        ref={dialogRef}
        className="confirm-dialog"
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-description"
        onCancel={(event) => { if (deleting || deleted) event.preventDefault() }}
        onClose={() => setError(null)}
      >
        <h2 id="delete-account-title">Delete your account?</h2>
        <p id="delete-account-description">This permanently deletes your account, profile, and saved stories. This cannot be undone.</p>
        {error && <Alert kind="error">{error}</Alert>}
        <div className="confirm-actions">
          {!deleted && (
            <>
              <button type="button" className="button button-ghost" disabled={deleting} onClick={() => dialogRef.current?.close()}>
                Cancel
              </button>
              <button type="button" className="button button-danger" disabled={deleting} onClick={() => void confirmDeletion()}>
                {deleting ? 'Deleting...' : 'Yes, delete my account'}
              </button>
            </>
          )}
        </div>
      </dialog>
    </section>
  )
}
