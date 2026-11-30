import assert from 'node:assert/strict'
import { test } from 'node:test'
import { preferenceSetupPending, preferencesWithTheme } from '../src/preferences.ts'
import { isTheme, resolveTheme } from '../src/theme.ts'

test('only supported browser theme values are accepted', () => {
  for (const theme of ['dark', 'light', 'system']) assert.equal(isTheme(theme), true)
  for (const invalid of [null, '', 'Light', 'auto']) assert.equal(isTheme(invalid), false)
})

test('only the device-matched theme follows the device', () => {
  assert.equal(resolveTheme('system', true), 'light')
  assert.equal(resolveTheme('system', false), 'dark')
  assert.equal(resolveTheme('dark', true), 'dark')
  assert.equal(resolveTheme('light', false), 'light')
})

test('changing theme preserves the other saved preferences', () => {
  const saved = { theme: 'dark', sections: ['world'], futureSetting: { enabled: true } }
  assert.deepEqual(preferencesWithTheme(saved, 'light'), { ...saved, theme: 'light' })
  assert.equal(preferenceSetupPending(preferencesWithTheme(saved, 'light')), false)
})

test('setting a theme before onboarding keeps setup pending', () => {
  const saved = preferencesWithTheme(null, 'light')
  assert.equal(preferenceSetupPending(saved), true)
  assert.deepEqual(preferencesWithTheme(saved, 'system'), { theme: 'system', _themeOnly: true })
})
