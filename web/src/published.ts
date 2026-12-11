/** A story's publication time in the reader's language, or the raw value when it cannot be read as a date. */
export function formatPublished(value: string, language: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(language === 'en' ? undefined : language, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
