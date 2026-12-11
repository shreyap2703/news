import assert from 'node:assert/strict'
import { test } from 'node:test'
import { articleFromParams, readerPath } from '../src/reader.ts'

const story = {
  title: 'Tickets on sale for F1 Grand Prix Plaza attractions',
  source: 'Yahoo Sports',
  published: '2026-12-10T02:26:00Z',
  url: 'https://sports.yahoo.com/f1/tickets?id=1&x=a b',
  language: 'en',
  context: 'Not carried in the address.',
  imageUrl: 'https://img.example.com/f1.jpg',
}

test('a reader address brings back the story without its summary', () => {
  const path = readerPath(story)
  assert.ok(path.startsWith('/read?'))
  const params = new URLSearchParams(path.slice('/read?'.length))
  assert.deepEqual(articleFromParams(params), { ...story, url: new URL(story.url).href, context: '' })
})

test('a reader address with a missing title or unsafe link is rejected', () => {
  assert.equal(articleFromParams(new URLSearchParams({ url: story.url })), null)
  assert.equal(articleFromParams(new URLSearchParams({ url: 'javascript:alert(1)', title: 'x' })), null)
  assert.equal(articleFromParams(new URLSearchParams({ url: 'https://user:pw@example.com/', title: 'x' })), null)
  const params = new URLSearchParams({ url: story.url, title: 'x', image: 'data:image/png;base64,AAAA' })
  assert.equal(articleFromParams(params)?.imageUrl, undefined)
})
