import assert from 'node:assert/strict'
import { test } from 'node:test'
import { focusFromKeys, focusKey, reasonKey, sortStories } from '../src/interestFocus.ts'
import { DEFAULT_PREFERENCES } from '../src/preferences.ts'
import type { Article, RecommendationReason } from '../src/types.ts'

const preferences = {
  ...DEFAULT_PREFERENCES,
  sections: ['sports'],
  followTopics: ['Formula-1'],
  cities: ['Hyderabad, Telangana', 'Bangalore'],
}

test('interests picked in the page address are read back, leaving out ones no longer followed', () => {
  const keys = ['city-Bangalore', 'topic-Formula-1', 'city-Bangalore', 'section-world', 'city-Pune', 'nonsense']
  const focus = focusFromKeys(keys, preferences)
  assert.deepEqual(focus, [{ kind: 'city', city: 'Bangalore' }, { kind: 'topic', topic: 'Formula-1' }])
  assert.deepEqual(focus.map(focusKey), ['city-Bangalore', 'topic-Formula-1'])
})

test('a story is matched to the interest that brought it in', () => {
  const reason = (kind: RecommendationReason['kind'], label: string, sectionId = ''): RecommendationReason => ({ kind, label, sectionId })
  const keys = [reason('city', 'hyderabad'), reason('topic', 'formula-1'), reason('section', 'Sports', 'sports'), reason('topic', 'from feedback')]
    .map((item) => reasonKey(item, preferences))
  assert.deepEqual(keys, ['city-Hyderabad, Telangana', 'topic-Formula-1', 'section-sports', null])
})

test('newest first puts undated stories last and keeps the recommended order otherwise', () => {
  const story = (title: string, published: string): Article =>
    ({ title, published, source: '', url: title, language: '', context: '' })
  const stories = [story('old', '2026-12-01T00:00:00Z'), story('undated', ''), story('new', '2026-12-08T00:00:00Z')]
  assert.deepEqual(sortStories(stories, 'newest').map((item) => item.title), ['new', 'old', 'undated'])
  assert.equal(sortStories(stories, 'mixed'), stories)
})
