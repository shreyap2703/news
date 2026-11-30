import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { errorMessage } from '../api.ts'
import { MAX_NAME_LENGTH, useAuth } from '../auth.ts'
import { Alert, Spinner } from '../components/Status.tsx'
import { logIn, resendSignUpConfirmation, signUp, supabaseSetupProblem } from '../supabase.ts'

type AuthMode = 'login' | 'signup'

type SubmitState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'error'; message: string }
  | { status: 'check-email'; email: string }

type ResendState = { status: 'idle' } | { status: 'sending' } | { status: 'sent' } | { status: 'error'; message: string }

const MIN_PASSWORD_LENGTH = 8

const TEXT = {
  login: {
    title: 'Log in',
    intro: 'Welcome back. Log in to your Daily Pulse account.',
    submit: 'Log in',
    submitting: 'Logging in...',
    switchPrompt: "Don't have an account?",
    switchLabel: 'Sign up',
    switchTo: '/signup',
  },
  signup: {
    title: 'Create your account',
    intro: 'Sign up to save your Daily Pulse profile. Headlines stay free to read without an account.',
    submit: 'Sign up',
    submitting: 'Creating your account...',
    switchPrompt: 'Already have an account?',
    switchLabel: 'Log in',
    switchTo: '/login',
  },
} as const

/** The page that sent the user to log in (see ProfilePage), or the headlines. */
function redirectTarget(state: unknown): string {
  if (state !== null && typeof state === 'object' && 'from' in state && typeof state.from === 'string') {
    return state.from
  }
  return '/'
}

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const { loading, user } = useAuth()
  const location = useLocation()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' })
  const [resend, setResend] = useState<ResendState>({ status: 'idle' })
  const text = TEXT[mode]

  // Signed-in users do not need this page. This also completes a successful login or sign-up: the auth listener
  // stores the new session, and this redirect runs on the next render. An account just created on this form goes on
  // to the welcome page to set up its preferences; logging in never does.
  if (user) {
    const justSignedUp = mode === 'signup' && submit.status === 'submitting'
    // The welcome page gets the page that sent the user here, to return to once the preferences are saved.
    return justSignedUp ? (
      <Navigate to="/welcome" replace state={location.state} />
    ) : (
      <Navigate to={redirectTarget(location.state)} replace />
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmit({ status: 'submitting' })
    const trimmedEmail = email.trim()
    try {
      if (mode === 'login') {
        await logIn(trimmedEmail, password)
      } else {
        const signedIn = await signUp(trimmedEmail, password, fullName.trim())
        // Projects that require email confirmation do not sign the user in yet.
        if (!signedIn) setSubmit({ status: 'check-email', email: trimmedEmail })
      }
    } catch (error) {
      setSubmit({ status: 'error', message: errorMessage(error) })
    }
  }

  const submitting = submit.status === 'submitting'

  async function resendConfirmation(emailAddress: string) {
    setResend({ status: 'sending' })
    try {
      await resendSignUpConfirmation(emailAddress)
      setResend({ status: 'sent' })
    } catch (error) {
      setResend({ status: 'error', message: errorMessage(error) })
    }
  }

  return (
    <main className="page">
      <section className="card" aria-labelledby="auth-title">
        <h1 id="auth-title" className="page-title">
          {text.title}
        </h1>

        {loading ? (
          <Spinner label="Checking your session..." />
        ) : submit.status === 'check-email' ? (
          <>
            <Alert kind="success">
              Check <strong>{submit.email}</strong> for a confirmation link. Open it to activate your account.
            </Alert>
            <p className="caption">If the email hasn’t arrived, check your spam folder or request another link.</p>
            {resend.status === 'sent' && <Alert kind="success">If confirmation is needed, another link has been requested.</Alert>}
            {resend.status === 'error' && <Alert kind="error">Could not resend the confirmation: {resend.message}</Alert>}
            <button type="button" className="button button-ghost button-block" disabled={resend.status === 'sending'} onClick={() => void resendConfirmation(submit.email)}>
              {resend.status === 'sending' ? 'Sending...' : 'Resend confirmation email'}
            </button>
            <Link to="/login" state={location.state} className="button button-block">
              Go to log in
            </Link>
          </>
        ) : (
          <>
            <p className="caption">{text.intro}</p>
            {supabaseSetupProblem && <Alert kind="warning">{supabaseSetupProblem}</Alert>}

            <form onSubmit={handleSubmit}>
              <fieldset className="form" disabled={supabaseSetupProblem !== null}>
                {mode === 'signup' && (
                  <label className="field">
                    <span className="field-label">Full name</span>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      autoComplete="name"
                      maxLength={MAX_NAME_LENGTH}
                      required
                    />
                  </label>
                )}
                <label className="field">
                  <span className="field-label">Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    spellCheck={false}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
                    required
                  />
                  {mode === 'signup' && (
                    <span className="field-help">At least {MIN_PASSWORD_LENGTH} characters.</span>
                  )}
                </label>

                {submit.status === 'error' && <Alert kind="error">{submit.message}</Alert>}

                <button type="submit" className="button button-block" disabled={submitting}>
                  {submitting ? text.submitting : text.submit}
                </button>
              </fieldset>
            </form>

            <p className="auth-switch">
              {text.switchPrompt}{' '}
              <Link to={text.switchTo} state={location.state} className="text-link">
                {text.switchLabel}
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  )
}
