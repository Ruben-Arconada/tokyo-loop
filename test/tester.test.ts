import test from 'node:test'
import assert from 'node:assert/strict'
import { TESTER_TAPS, TESTER_TAP_WINDOW_MS, tapCompletesGesture, decideTesterMode } from '../src/tester.ts'

// ————————————————————————————————————————————————————————————————
// Who sees the lab tools. The pause menu used to show everyone a frame-time
// recorder and two probes that drive the train by themselves for minutes;
// they now belong to a tester mode. These are the rules of that mode — the
// store-build half is a build-time literal and is checked against the bundle,
// not here.
// ————————————————————————————————————————————————————————————————

test('a player on the deployed build has no tester tools', () => {
  // The case that matters most: this is what fails if the default ever flips.
  assert.deepEqual(decideTesterMode({ dev: false, query: null, stored: null }), { on: false, remember: null })
})

test('the dev server always has them', () => {
  assert.deepEqual(decideTesterMode({ dev: true, query: null, stored: null }), { on: true, remember: null })
})

test('?tester=1 turns them on and is remembered', () => {
  assert.deepEqual(decideTesterMode({ dev: false, query: '1', stored: null }), { on: true, remember: true })
})

test('once remembered, an installed PWA keeps them without the URL', () => {
  assert.deepEqual(decideTesterMode({ dev: false, query: null, stored: '1' }), { on: true, remember: null })
})

test('?tester=0 turns them off and forgets — even over a stored flag, even in dev', () => {
  assert.deepEqual(decideTesterMode({ dev: false, query: '0', stored: '1' }), { on: false, remember: false })
  assert.deepEqual(decideTesterMode({ dev: true, query: '0', stored: null }), { on: false, remember: false })
})

test('only 1 and 0 mean anything: a typo must not hand out the tools', () => {
  for (const query of ['', 'true', 'yes', '2', ' 1']) {
    assert.deepEqual(decideTesterMode({ dev: false, query, stored: null }), { on: false, remember: null }, `?tester=${query}`)
  }
  // …and a stored value that is not exactly '1' is not a flag either.
  assert.equal(decideTesterMode({ dev: false, query: null, stored: 'true' }).on, false)
  assert.equal(decideTesterMode({ dev: false, query: null, stored: '0' }).on, false)
})

test('seven taps inside four seconds complete the gesture; six do not, nor seven spread out', () => {
  const quick: number[] = []
  for (let i = 0; i < TESTER_TAPS - 1; i++) assert.equal(tapCompletesGesture(quick, i * 300), false, `tap ${i + 1}`)
  assert.equal(tapCompletesGesture(quick, (TESTER_TAPS - 1) * 300), true)
  // The gesture consumes its taps: the eighth tap starts over.
  assert.equal(quick.length, 0)
  assert.equal(tapCompletesGesture(quick, 3000), false)
  // Seven taps, one every second: never seven inside the window.
  const slow: number[] = []
  for (let i = 0; i < 20; i++) assert.equal(tapCompletesGesture(slow, i * 1000), false, `slow tap ${i + 1}`)
  assert.ok(slow.length <= Math.floor(TESTER_TAP_WINDOW_MS / 1000) + 1)
})

