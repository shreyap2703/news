import { useState } from 'react'
import { emailBriefing, errorMessage } from '../api.ts'
import { accessToken } from '../supabase.ts'
import { Alert } from './Status.tsx'

type SendState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'sent'; to: string }
  | { status: 'error'; message: string }

/** Emails the signed-in reader today's briefing at the address on their account. */
export default function EmailBriefingButton({ email, configured }: { email: string; configured: boolean }) {
  const [state, setState] = useState<SendState>({ status: 'idle' })

  async function send() {
    setState({ status: 'sending' })
    try {
      const token = await accessToken()
      if (!token) throw new Error('Your session has expired. Log in again, then try again.')
      setState({ status: 'sent', to: await emailBriefing(token) })
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) })
    }
  }

  return (
    <div className="briefing-email">
      <button
        type="button"
        className="button"
        disabled={!configured || state.status === 'sending'}
        onClick={() => void send()}
      >
        {state.status === 'sending' ? 'Sending...' : 'Email me today’s briefing'}
      </button>
      <p className="field-help">Up to five headlines from the last 24 hours, sent to {email}.</p>
      {state.status === 'sent' && (
        <Alert kind="success">
          Sent to {state.to}. It can take a minute to arrive; if you don’t see it, check your spam folder.
        </Alert>
      )}
      {state.status === 'error' && <Alert kind="error">Could not send the briefing: {state.message}</Alert>}
    </div>
  )
}
