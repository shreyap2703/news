import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasInterests, parsePreferences } from '../src/preferences.ts'

test('preferences saved with a single city are read as a list of cities', () => {
  assert.deepEqual(parsePreferences({ city: ' Hyderabad, Telangana ' })?.cities, ['Hyderabad, Telangana'])
  assert.deepEqual(parsePreferences({ city: '' })?.cities, [])
})

test('saved cities take the place of the old single city', () => {
  const preferences = parsePreferences({ city: 'Pune', cities: ['Hyderabad, Telangana', 'Bangalore', ' , '] })
  assert.deepEqual(preferences?.cities, ['Hyderabad, Telangana', 'Bangalore'])
  assert.ok(preferences && hasInterests(preferences))
})
