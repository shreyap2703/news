import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth.ts'
import { authErrorText, fieldValidation, MIN_PASSWORD_LENGTH } from '../authText.ts'
import { Alert, Spinner } from '../components/Status.tsx'
import { useLanguage } from '../language.ts'
import { sendPasswordReset, supabaseSetupProblem, updatePassword } from '../supabase.ts'

type SubmitState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'error'; error: unknown }
  | { status: 'done' }

/** The email typed on the log in page, passed along so it does not need typing again. */
function emailFrom(state: unknown): string {
  return state !== null && typeof state === 'object' && 'email' in state && typeof state.email === 'string' ? state.email : ''
}

/** Supabase puts the reason in the page address when a reset link is expired or already used. */
function linkError(location: { hash: string; search: string }): boolean {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  const search = new URLSearchParams(location.search)
  return hash.has('error') || hash.has('error_code') || search.has('error') || search.has('error_code')
}

/** Asks for the account email and sends a link to choose a new password. */
export function ForgotPasswordPage() {
  const { t } = useLanguage()
  const location = useLocation()
  const [email, setEmail] = useState(() => emailFrom(location.state))
  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' })
  const [sentTo, setSentTo] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const address = email.trim()
    setSubmit({ status: 'submitting' })
    try {
      await sendPasswordReset(address)
      setSentTo(address)
      setSubmit({ status: 'done' })
    } catch (error) {
      setSubmit({ status: 'error', error })
    }
  }

  const [beforeEmail, afterEmail] = t('resetLinkSent').split('{email}')

  return (
    <main className="page">
      <section className="card" aria-labelledby="forgot-title">
        <h1 id="forgot-title" className="page-title">{t('forgotPasswordTitle')}</h1>
        {submit.status === 'done' ? (
          <>
            <Alert kind="success">
              {beforeEmail}
              <strong>{sentTo}</strong>
              {afterEmail}
            </Alert>
            <p className="caption">{t('noEmailYet')}</p>
            <button type="button" className="button button-ghost button-block" onClick={() => setSubmit({ status: 'idle' })}>
              {t('requestNewLink')}
            </button>
            <Link to="/login" state={location.state} className="button button-block">{t('goToLogin')}</Link>
          </>
        ) : (
          <>
            <p className="caption">{t('forgotPasswordIntro')}</p>
            {supabaseSetupProblem && <Alert kind="warning">{supabaseSetupProblem}</Alert>}
            <form onSubmit={handleSubmit}>
              <fieldset className="form" disabled={supabaseSetupProblem !== null}>
                <label className="field">
                  <span className="field-label">{t('email')}</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    {...fieldValidation(t)}
                    autoComplete="email"
                    spellCheck={false}
                    required
                  />
                </label>
                {submit.status === 'error' && <Alert kind="error">{authErrorText(submit.error, t)}</Alert>}
                <button type="submit" className="button button-block" disabled={submit.status === 'submitting'}>
                  {submit.status === 'submitting' ? t('sending') : t('sendResetLink')}
                </button>
              </fieldset>
            </form>
            <p className="auth-switch">
              {t('rememberedPassword')}{' '}
              <Link to="/login" state={location.state} className="text-link">{t('login')}</Link>
            </p>
          </>
        )}
      </section>
    </main>
  )
}

/** Opened from the reset email: Supabase signs the user in from the link, and they choose a new password here. */
export function ResetPasswordPage() {
  const { loading, user } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()
  // Read once: Supabase removes the link's details from the address after reading them.
  const [badLink] = useState(() => linkError(location))
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password !== confirm) {
      setSubmit({ status: 'error', error: new Error(t('passwordsDontMatch')) })
      return
    }
    setSubmit({ status: 'submitting' })
    try {
      await updatePassword(password)
      setSubmit({ status: 'done' })
    } catch (error) {
      setSubmit({ status: 'error', error })
    }
  }

  let body
  if (loading) {
    body = <Spinner label={t('checkingSession')} />
  } else if (submit.status === 'done') {
    body = <>
      <Alert kind="success">{t('passwordUpdated')}</Alert>
      <Link to="/" className="button button-block">{t('continueReading')}</Link>
    </>
  } else if (!user || badLink) {
    body = <>
      <Alert kind="error">{t('resetLinkInvalid')}</Alert>
      <Link to="/forgot-password" className="button button-block">{t('requestNewLink')}</Link>
    </>
  } else {
    body = <>
      <p className="caption">{t('newPasswordIntro')}</p>
      <form onSubmit={handleSubmit}>
        <fieldset className="form">
          {/* Lets password managers save the new password against the right account. */}
          <input type="email" value={user.email ?? ''} autoComplete="username" readOnly hidden />
          <label className="field">
            <span className="field-label">{t('newPassword')}</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              {...fieldValidation(t)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
            <span className="field-help">{t('passwordHint').replace('{count}', String(MIN_PASSWORD_LENGTH))}</span>
          </label>
          <label className="field">
            <span className="field-label">{t('confirmPassword')}</span>
            <input
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              {...fieldValidation(t)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          </label>
          {submit.status === 'error' && <Alert kind="error">{authErrorText(submit.error, t)}</Alert>}
          <button type="submit" className="button button-block" disabled={submit.status === 'submitting'}>
            {submit.status === 'submitting' ? t('savingPassword') : t('savePassword')}
          </button>
        </fieldset>
      </form>
    </>
  }

  return (
    <main className="page">
      <section className="card" aria-labelledby="reset-title">
        <h1 id="reset-title" className="page-title">{t('newPasswordTitle')}</h1>
        {body}
      </section>
    </main>
  )
}
