import type { PostgrestError, Session, SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from './database.types.ts'
import type { Article } from './types.ts'

export type Profile = Database['public']['Tables']['profiles']['Row']
export type SavedStory = Database['public']['Tables']['saved_stories']['Row']
export type StoryFeedback = Database['public']['Tables']['story_feedback']['Row']

const PROFILE_COLUMNS = 'id, full_name, preferences, created_at, updated_at'
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''

function isHttpUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

function findSetupProblem(): string | null {
  if (!SUPABASE_URL || !PUBLISHABLE_KEY) {
    return (
      'Accounts are not set up yet. Add your Supabase project URL and publishable key to web/.env.local, then ' +
      'restart the dev server (or rebuild the app). See the README for the steps.'
    )
  }
  if (!isHttpUrl(SUPABASE_URL)) {
    return 'Accounts are unavailable because VITE_SUPABASE_URL in web/.env.local is not a valid http(s) URL.'
  }
  return null
}

/** Why accounts are unavailable, or null when Supabase is configured. Headlines work either way. */
export const supabaseSetupProblem = findSetupProblem()

let clientPromise: Promise<SupabaseClient<Database>> | undefined

/** Loads the Supabase library on first use, so the headlines page does not wait for it. */
function getSupabase(): Promise<SupabaseClient<Database>> {
  if (supabaseSetupProblem) return Promise.reject(new Error(supabaseSetupProblem))
  // A failed download is not retried: the session listener in AuthProvider could not start either, so a reload is
  // needed to get everything working again.
  clientPromise ??= import('@supabase/supabase-js').then(
    ({ createClient }) => createClient<Database>(SUPABASE_URL, PUBLISHABLE_KEY),
    (error: unknown) => {
      throw new Error('Could not load the account features. Check your internet connection and reload the page.', {
        cause: error,
      })
    },
  )
  return clientPromise
}

async function toAuthError(error: unknown): Promise<Error> {
  const { isAuthRetryableFetchError } = await import('@supabase/supabase-js')
  if (isAuthRetryableFetchError(error)) {
    return new Error('Could not reach Supabase. Check your internet connection and the Supabase URL in web/.env.local.')
  }
  return error instanceof Error ? error : new Error(String(error))
}

/**
 * Calls `onChange` with the current session, which Supabase restores from local storage, and again whenever it
 * changes (log in, log out, token refresh, or a change in another tab). Resolves to a function that stops watching.
 */
export async function watchSession(onChange: (session: Session | null) => void): Promise<() => void> {
  const supabase = await getSupabase()
  // Only pass the session on: awaiting other Supabase calls inside this callback can deadlock.
  const { data } = supabase.auth.onAuthStateChange((_event, session) => onChange(session))
  return () => data.subscription.unsubscribe()
}

export async function logIn(email: string, password: string): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw await toAuthError(error)
}

/** Creates an account. Resolves to false when the user must confirm their email address before logging in. */
export async function signUp(email: string, password: string, fullName: string): Promise<boolean> {
  const supabase = await getSupabase()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // The on_auth_user_created trigger copies the name into the user's new row in the profiles table.
      data: { full_name: fullName },
      // The confirmation link (when the project requires one) finishes sign-up on the welcome page.
      emailRedirectTo: `${window.location.origin}/welcome`,
    },
  })
  if (error) throw await toAuthError(error)
  // When email confirmation is on, Supabase answers a sign-up for an address that already has an account as if the
  // account were new, without emailing anyone; only the missing identities give it away.
  if (data.user?.identities?.length === 0) {
    throw Object.assign(new Error('User already registered'), { code: 'user_already_exists' })
  }
  return data.session !== null
}

export async function resendSignUpConfirmation(email: string): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${window.location.origin}/welcome` },
  })
  if (error) throw await toAuthError(error)
}

/** Emails a link that signs the user in on /reset-password to choose a new password. */
export async function sendPasswordReset(email: string): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  })
  if (error) throw await toAuthError(error)
}

/** Sets a new password for the signed-in user (after opening the reset link). */
export async function updatePassword(password: string): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw await toAuthError(error)
}

/** Signs out this browser only. That succeeds even if Supabase cannot be reached to revoke the session. */
export async function logOut(): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) console.warn('Signed out locally, but Supabase could not revoke the session:', error.message)
}

/** The signed-in user's access token (renewed first if it has expired), for requests to the app's own API. */
export async function accessToken(): Promise<string | null> {
  const supabase = await getSupabase()
  const { data, error } = await supabase.auth.getSession()
  if (error) throw await toAuthError(error)
  return data.session?.access_token ?? null
}

/** Permanently deletes the current authenticated account and its dependent data. */
export async function deleteOwnAccount(): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.rpc('delete_own_account')
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      throw new Error('Account deletion is not set up yet. Run the account deletion migration in Supabase (see the README).')
    }
    throw new Error(error.message)
  }
}

function profileError(error: PostgrestError): Error {
  // PGRST205: the Data API cannot find the table; 42P01: Postgres reports it does not exist.
  if (error.code === 'PGRST205' || error.code === '42P01') {
    return new Error(
      'The profiles table was not found. Run the SQL in supabase/migrations in your Supabase project (see the README).',
    )
  }
  // 42703: Postgres has no such column; PGRST204: the Data API does not know it yet.
  if ((error.code === '42703' || error.code === 'PGRST204') && error.message.includes('preferences')) {
    return new Error(
      'The profiles table has no preferences column yet. Run supabase/migrations/20261119170000_add_profile_preferences.sql ' +
        'in your Supabase project (see the README).',
    )
  }
  return new Error(error.message)
}

/** Returns the user's profile, or null if they do not have one yet. Row Level Security limits users to their own row. */
export async function fetchProfile(userId: string): Promise<Profile | null> {
  const supabase = await getSupabase()
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  if (error) throw profileError(error)
  return data
}

/** Creates or updates the user's profile and returns the saved row. */
export async function saveProfile(userId: string, fullName: string): Promise<Profile> {
  const supabase = await getSupabase()
  const { data, error } = await supabase
    .from('profiles')
    .upsert({ id: userId, full_name: fullName })
    .select(PROFILE_COLUMNS)
    .single()
  if (error) throw profileError(error)
  return data
}

/** Saves the user's reading preferences on their profile and returns the saved row. */
export async function savePreferences(userId: string, preferences: Json): Promise<Profile> {
  const supabase = await getSupabase()
  const { data, error } = await supabase
    .from('profiles')
    .update({ preferences })
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single()
  if (error) throw profileError(error)
  return data
}

function savedStoriesError(error: PostgrestError): Error {
  if (error.code === 'PGRST205' || error.code === '42P01') {
    return new Error('Saved stories are not set up yet. Run the saved stories migration in Supabase (see the README).')
  }
  return new Error(error.message)
}

export async function fetchSavedStories(userId: string): Promise<SavedStory[]> {
  const supabase = await getSupabase()
  const { data, error } = await supabase
    .from('saved_stories')
    .select('user_id, url, title, source, published, saved_at')
    .eq('user_id', userId)
    .order('saved_at', { ascending: false })
  if (error) throw savedStoriesError(error)
  if (data.some((story) => !isHttpUrl(story.url))) throw new Error('A saved story has an invalid URL.')
  return data
}

export async function saveStory(userId: string, article: Pick<Article, 'url' | 'title' | 'source' | 'published'>): Promise<void> {
  if (!isHttpUrl(article.url)) throw new Error('This story does not have a valid article link.')
  const supabase = await getSupabase()
  const { error } = await supabase.from('saved_stories').upsert(
    { user_id: userId, url: article.url, title: article.title, source: article.source, published: article.published },
    { onConflict: 'user_id,url', ignoreDuplicates: true },
  )
  if (error) throw savedStoriesError(error)
}

export async function removeSavedStory(userId: string, url: string): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.from('saved_stories').delete().eq('user_id', userId).eq('url', url)
  if (error) throw savedStoriesError(error)
}

export async function fetchStoryFeedback(userId: string): Promise<StoryFeedback[]> {
  const supabase = await getSupabase()
  const { data, error } = await supabase.from('story_feedback')
    .select('user_id, url, title, sentiment, updated_at').eq('user_id', userId)
    .order('updated_at', { ascending: false }).limit(200)
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') {
      throw new Error('Recommendation feedback is not set up yet. Run the story feedback migration in Supabase (see the README).')
    }
    throw new Error(`Could not load recommendation feedback: ${error.message}`)
  }
  return data
}

export async function saveStoryFeedback(userId: string, article: Article, sentiment: StoryFeedback['sentiment'] | null): Promise<void> {
  const supabase = await getSupabase()
  if (sentiment === null) {
    const { error } = await supabase.from('story_feedback').delete().eq('user_id', userId).eq('url', article.url)
    if (error) throw new Error(`Could not remove feedback: ${error.message}`)
  } else {
    if (!isHttpUrl(article.url)) throw new Error('This story does not have a valid article link.')
    const { error } = await supabase.from('story_feedback').upsert({
      user_id: userId, url: article.url, title: article.title.slice(0, 500), sentiment, updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,url' })
    if (error) throw new Error(`Could not save feedback: ${error.message}`)
  }
}
