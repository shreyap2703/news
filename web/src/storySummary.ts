import { fetchStorySummary } from './api.ts'
import type { Article } from './types.ts'

// Shared by every carousel and the reader, so opening a story again reuses the summary that was already built.
const summaryLookups = new Map<string, Promise<Article | null>>()

/** The story with a summary combined from several outlets' coverage, or null when the server no longer has it. */
export function lookUpSummary(url: string): Promise<Article | null> {
  let lookup = summaryLookups.get(url)
  if (!lookup) {
    lookup = fetchStorySummary(url).then(
      (story) => {
        // Only summaries with text are kept: when a story's pages could not be read, the next visit asks again.
        if (!story.context) summaryLookups.delete(url)
        return story
      },
      () => {
        summaryLookups.delete(url)
        return null
      },
    )
    summaryLookups.set(url, lookup)
  }
  return lookup
}
