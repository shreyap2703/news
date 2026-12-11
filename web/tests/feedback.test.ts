import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feedbackTopics, rankWithFeedback } from '../src/feedback.ts'
import type { StoryFeedback } from '../src/supabase.ts'
import type { Article } from '../src/types.ts'

function article(title: string, url: string): Article {
  return { title, url, source: 'Example', published: '', context: '', language: 'en' }
}

function feedback(title: string, sentiment: 'more' | 'less'): StoryFeedback {
  return { title, sentiment, url: 'https://example.com/old', user_id: 'test', updated_at: '' }
}

test('feedback adjusts similar stories but keeps unrelated stories in order', () => {
  const stories = [
    article('Local theatre opens new stage', 'https://example.com/a'),
    article('Space agency launches lunar rocket', 'https://example.com/b'),
    article('Garden flowers bloom early', 'https://example.com/c'),
  ]
  const result = rankWithFeedback(stories, [feedback('Space agency plans lunar mission', 'more')])
  assert.deepEqual(result.map((story) => story.url), [stories[1].url, stories[0].url, stories[2].url])
  assert.deepEqual(rankWithFeedback(stories, [feedback('Space agency plans lunar mission', 'less')]).map((story) => story.url),
    [stories[0].url, stories[2].url, stories[1].url])
})

test('a single generic shared word does not change order', () => {
  const stories = [article('Local theatre opens new stage', 'https://example.com/a'), article('Space agency launches rocket', 'https://example.com/b')]
  assert.deepEqual(rankWithFeedback(stories, [feedback('Space mission goes forward', 'more')]), stories)
})

test('Home likes add related search topics, while dislikes and undone votes do not', () => {
  const liked = feedback('Space agency plans lunar mission', 'more')
  const disliked = feedback('Local theatre opens new stage', 'less')
  assert.deepEqual(feedbackTopics([liked, disliked], ['Climate']), ['Climate', 'space agency plans'])
  assert.deepEqual(feedbackTopics([disliked], ['Climate']), ['Climate'])
  assert.deepEqual(feedbackTopics([], []), [])
})

test('feedback search topics are deduplicated and bounded to the API topic limit', () => {
  const likes = [
    feedback('Space agency plans lunar mission', 'more'),
    feedback('Space agency plans another launch', 'more'),
    feedback('Local theatre opens new stage', 'more'),
    feedback('Garden flowers bloom early', 'more'),
    feedback('Stock markets rise sharply', 'more'),
  ]
  assert.deepEqual(feedbackTopics(likes, []), ['space agency plans', 'local theatre opens', 'garden flowers bloom'])
  const followed = Array.from({ length: 20 }, (_, i) => `Topic ${i}`)
  assert.deepEqual(feedbackTopics(likes, followed), followed)
})
