import type { StoryFeedback } from './supabase.ts'
import type { Article } from './types.ts'

const COMMON = new Set(['about', 'after', 'amid', 'before', 'could', 'first', 'from', 'have', 'into', 'latest', 'more', 'news', 'over', 'says', 'their', 'there', 'these', 'they', 'this', 'those', 'under', 'what', 'when', 'where', 'which', 'while', 'with', 'would'])

function terms(title: string): Set<string> {
  return new Set((title.toLocaleLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((word) => !COMMON.has(word)))
}

export function feedbackTopics(feedback: StoryFeedback[], followedTopics: string[]): string[] {
  const topics = new Map(followedTopics.map((topic) => [topic.toLocaleLowerCase(), topic]))
  let added = 0
  // Use only a few recent positive signals so feedback cannot fan out into hundreds of searches.
  for (const item of feedback) {
    if (item.sentiment !== 'more') continue
    const words = [...terms(item.title)].slice(0, 3)
    if (words.length < 2) continue
    const topic = words.join(' ').slice(0, 100)
    if (topics.has(topic)) continue
    if (topics.size >= 20 || added >= 3) break
    topics.set(topic, topic)
    added += 1
  }
  return [...topics.values()]
}

export function rankWithFeedback<T extends Article>(articles: T[], feedback: StoryFeedback[]): T[] {
  const signals = feedback.map((item) => ({ ...item, words: terms(item.title) }))
  return articles.map((article, index) => {
    const words = terms(article.title)
    let score = 0
    for (const signal of signals) {
      const overlap = [...words].filter((word) => signal.words.has(word)).length
      if (article.url === signal.url || overlap >= 2) score += signal.sentiment === 'more' ? 1 : -1
    }
    return { article, index, score }
  }).sort((a, b) => b.score - a.score || a.index - b.index).map(({ article }) => article)
}
