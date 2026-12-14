import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasNewStories } from '../src/newStories.ts'

const stories = (...urls: string[]) => urls.map((url) => ({ url }))

test('a story the page is not showing counts as new', () => {
  assert.equal(hasNewStories(stories('a', 'b'), stories('c', 'a')), true)
})

test('the same stories, reordered or fewer, are not new', () => {
  assert.equal(hasNewStories(stories('a', 'b', 'c'), stories('c', 'a')), false)
  assert.equal(hasNewStories(stories('a'), stories()), false)
})
