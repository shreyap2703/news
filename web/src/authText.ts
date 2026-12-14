import type { FormEvent } from 'react'
import { errorMessage } from './api.ts'
import type { MessageKey } from './language.ts'

export const MIN_PASSWORD_LENGTH = 8

// Supabase explains errors in English. The ones readers commonly meet are shown in the chosen language; others, and
// problems reaching Supabase, keep Supabase's or the app's English message.
const AUTH_ERRORS: Partial<Record<string, MessageKey>> = {
  invalid_credentials: 'invalidCredentials',
  email_not_confirmed: 'emailNotConfirmed',
  user_already_exists: 'userExists',
  over_email_send_rate_limit: 'emailRateLimit',
  over_request_rate_limit: 'requestRateLimit',
  same_password: 'samePassword',
}

export function authErrorText(error: unknown, t: (key: MessageKey) => string): string {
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

/** Spread on an input so the browser's validation messages follow the page language. */
export function fieldValidation(t: (key: MessageKey) => string) {
  return {
    onInvalid: (event: FormEvent<HTMLInputElement>) =>
      event.currentTarget.setCustomValidity(invalidFieldText(event.currentTarget, t)),
    // Once the field changes, the browser checks it again.
    onInput: (event: FormEvent<HTMLInputElement>) => event.currentTarget.setCustomValidity(''),
  }
}
