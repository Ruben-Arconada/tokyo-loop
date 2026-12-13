import test from 'node:test'
import assert from 'node:assert/strict'
import { decideTesterMode, isTesterMode } from '../src/tester.ts'

test('the dev server has tools by default and can preview the public UI', () => {
  assert.equal(decideTesterMode(true, false, ''), true)
  assert.equal(decideTesterMode(true, false, '?lang=es&tester=0'), false)
  assert.equal(decideTesterMode(true, false, '?lang=ja'), true)
})

test('no URL opens the lab in Pages or in the store, including a dev server with the store flag', () => {
  for (const search of ['', '?tester=1', '?tester', '?tester=0', '?tester=1&tester=0', '?tester=true']) {
    assert.equal(decideTesterMode(false, false, search), false)
    assert.equal(decideTesterMode(false, true, search), false)
    assert.equal(decideTesterMode(true, true, search), false)
  }
})

test('outside the Vite dev server, missing Vite or DOM globals leave the tools disabled', () => {
  assert.equal(isTesterMode(), false)
})
