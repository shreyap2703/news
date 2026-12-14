import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addRecentSearch, loadSearchHistory, saveSearchHistory } from '../src/searchHistory.ts'

test('recent searches are trimmed, deduplicated and kept newest first', () => {
  assert.deepEqual(addRecentSearch(['Cricket', 'space'], '  cricket  '), ['cricket', 'space'])
  assert.deepEqual(addRecentSearch(['Cricket'], '   '), ['Cricket'])
  const entries = Array.from({ length: 10 }, (_, index) => `search ${index}`)
  assert.deepEqual(addRecentSearch(entries, 'new'), ['new', ...entries.slice(0, 9)])
})

test('search history persists deletions and reports invalid or unavailable storage', () => {
  let value: string | null = null
  const storage = {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next },
  }
  assert.equal(saveSearchHistory(['news', 'sport'], storage), true)
  assert.deepEqual(loadSearchHistory(storage), { entries: ['news', 'sport'], error: false })
  assert.equal(saveSearchHistory(['sport'], storage), true)
  assert.deepEqual(loadSearchHistory(storage), { entries: ['sport'], error: false })
  assert.equal(saveSearchHistory([], storage), true)
  assert.deepEqual(loadSearchHistory(storage), { entries: [], error: false })
  value = '{"bad": true}'
  assert.equal(loadSearchHistory(storage).error, true)
  const blocked = {
    getItem: () => { throw new Error('blocked') },
    setItem: () => { throw new Error('blocked') },
  }
  assert.equal(loadSearchHistory(blocked).error, true)
  assert.equal(saveSearchHistory([], blocked), false)
})
