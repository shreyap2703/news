import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { errorMessage } from '../api.ts'
import { MAX_NAME_LENGTH, useAuth } from '../auth.ts'
import { Alert, Spinner } from '../components/Status.tsx'
import { useLanguage, type MessageKey } from '../language.ts'
import { logIn, resendSignUpConfirmation, signUp, supabaseSetupProblem } from '../supabase.ts'

type AuthMode = 'login' | 'signup'

// Errors are kept as they are and worded when shown, so they follow the language if it changes.
type SubmitState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'error'; error: unknown }
  | { status: 'check-email'; email: string }

type ResendState = { status: 'idle' } | { status: 'sending' } | { status: 'sent' } | { status: 'error'; error: unknown }

const MIN_PASSWORD_LENGTH = 8

const TEXT = {
  login: {
    title: 'login',
    intro: 'loginIntro',
    submit: 'login',
    submitting: 'loggingIn',
    switchPrompt: 'noAccount',
    switchLabel: 'signup',
    switchTo: '/signup',
  },
  signup: {
    title: 'createAccount',
    intro: 'signupIntro',
    submit: 'signup',
    submitting: 'creatingAccount',
    switchPrompt: 'haveAccount',
    switchLabel: 'login',
    switchTo: '/login',
  },
} as const

// Supabase explains errors in English. The ones readers commonly meet are shown in the chosen language; others, and
// problems reaching Supabase, keep Supabase's or the app's English message.
const AUTH_ERRORS: Partial<Record<string, MessageKey>> = {
  invalid_credentials: 'invalidCredentials',
  email_not_confirmed: 'emailNotConfirmed',
  user_already_exists: 'userExists',
  over_email_send_rate_limit: 'emailRateLimit',
  over_request_rate_limit: 'requestRateLimit',
}

function authErrorText(error: unknown, t: (key: MessageKey) => string): string {
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : ''
  const key = AUTH_ERRORS[code]
  return key ? t(key) : errorMessage(error)
}

/** The browser words its messages for invalid fields in its own language, so the form gives them in the page's. */
function invalidFieldText(input: HTMLInputElement, t: (key: MessageKey) => string): string {
  if (input.validity.valueMissing) return t('fieldRequired')
  if (input.validity.typeMismatch) return t('emailInvalid')
  if (input.validity.tooShort) return t('passwordTooShort').replace('{count}', String(input.minLength))
  return ''
}

/** The page that sent the user to log in (see ProfilePage), or the headlines. */
function redirectTarget(state: unknown): string {
  if (state !== null && typeof state === 'object' && 'from' in state && typeof state.from === 'string') {
    return state.from
  }
  return '/'
}

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const { loading, user } = useAuth()
  const { t } = useLanguage()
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
      setSubmit({ status: 'error', error })
    }
  }

  const submitting = submit.status === 'submitting'

  async function resendConfirmation(emailAddress: string) {
    setResend({ status: 'sending' })
    try {
      await resendSignUpConfirmation(emailAddress)
      setResend({ status: 'sent' })
    } catch (error) {
      setResend({ status: 'error', error })
    }
  }

  const fieldValidation = {
    onInvalid: (event: FormEvent<HTMLInputElement>) =>
      event.currentTarget.setCustomValidity(invalidFieldText(event.currentTarget, t)),
    // Once the field changes, the browser checks it again.
    onInput: (event: FormEvent<HTMLInputElement>) => event.currentTarget.setCustomValidity(''),
  }
  const [beforeEmail, afterEmail] = t('checkEmail').split('{email}')

  return (
    <main className="page">
      <section className="card" aria-labelledby="auth-title">
        <h1 id="auth-title" className="page-title">
          {t(text.title)}
        </h1>

        {loading ? (
          <Spinner label={t('checkingSession')} />
        ) : submit.status === 'check-email' ? (
          <>
            <Alert kind="success">
              {beforeEmail}
              <strong>{submit.email}</strong>
              {afterEmail}
            </Alert>
            <p className="caption">{t('noEmailYet')}</p>
            {resend.status === 'sent' && <Alert kind="success">{t('linkResent')}</Alert>}
            {resend.status === 'error' && (
              <Alert kind="error">
                {t('resendFailed')} {authErrorText(resend.error, t)}
              </Alert>
            )}
            <button type="button" className="button button-ghost button-block" disabled={resend.status === 'sending'} onClick={() => void resendConfirmation(submit.email)}>
              {resend.status === 'sending' ? t('sending') : t('resendConfirmation')}
            </button>
            <Link to="/login" state={location.state} className="button button-block">
              {t('goToLogin')}
            </Link>
          </>
        ) : (
          <>
            <p className="caption">{t(text.intro)}</p>
            {supabaseSetupProblem && <Alert kind="warning">{supabaseSetupProblem}</Alert>}

            <form onSubmit={handleSubmit}>
              <fieldset className="form" disabled={supabaseSetupProblem !== null}>
                {mode === 'signup' && (
                  <label className="field">
                    <span className="field-label">{t('fullName')}</span>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      {...fieldValidation}
                      autoComplete="name"
                      maxLength={MAX_NAME_LENGTH}
                      required
                    />
                  </label>
                )}
                <label className="field">
                  <span className="field-label">{t('email')}</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    {...fieldValidation}
                    autoComplete="email"
                    spellCheck={false}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">{t('password')}</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    {...fieldValidation}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
                    required
                  />
                  {mode === 'signup' && (
                    <span className="field-help">{t('passwordHint').replace('{count}', String(MIN_PASSWORD_LENGTH))}</span>
                  )}
                </label>

                {submit.status === 'error' && <Alert kind="error">{authErrorText(submit.error, t)}</Alert>}

                <button type="submit" className="button button-block" disabled={submitting}>
                  {submitting ? t(text.submitting) : t(text.submit)}
                </button>
              </fieldset>
            </form>

            <p className="auth-switch">
              {t(text.switchPrompt)}{' '}
              <Link to={text.switchTo} state={location.state} className="text-link">
                {t(text.switchLabel)}
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  )
}
