import test from 'node:test'
import assert from 'node:assert/strict'
import { SIGN_RESIDENCY, SignUploadWindow, dwellFillOrder, ringOffset, signWanted } from '../src/game/signResidency.ts'

// ————————————————————————————————————————————————————————————————
// Which boards are real, and when one may be uploaded. The timing rules are
// the acta's (≥ 1 s after the doors open, never near a cue or a close, only
// standing): each test below breaks if its rule is dropped.
// ————————————————————————————————————————————————————————————————

const N = 30

test('the ring wraps: Susukino is next to Tokyo', () => {
  assert.equal(ringOffset(29, 0, N), -1)
  assert.equal(ringOffset(1, 29, N), 2)
  assert.equal(ringOffset(15, 0, N), 15)
})

test('the resident set is target ± 2 — five boards, across the wrap', () => {
  const wanted = (t: number) => [...Array(N).keys()].filter((i) => signWanted(i, t, N))
  assert.deepEqual(wanted(10), [8, 9, 10, 11, 12])
  assert.deepEqual(wanted(0), [0, 1, 2, 28, 29])
  assert.deepEqual(wanted(29), [0, 1, 27, 28, 29])
})

test('a dwell prepares the NEXT target’s set, platform first', () => {
  const order = dwellFillOrder()
  assert.deepEqual(order, [0, 1, 2, 3, -1, -2])
  // Everything the dwell fills is wanted either now or after departure, and
  // after departure everything wanted has been offered.
  const dwellAt = 10
  for (const k of order) {
    const i = (dwellAt + k + N) % N
    assert.ok(signWanted(i, dwellAt, N) || signWanted(i, dwellAt + 1, N))
  }
  for (let i = 0; i < N; i++) {
    if (signWanted(i, dwellAt + 1, N)) assert.ok(order.includes(ringOffset(i, dwellAt, N)), `station ${i} missed`)
  }
})

test('the upload window: not before 1 s, spaced, closed by the doors', () => {
  const w = new SignUploadWindow()
  assert.equal(w.due(0, true), false, 'never armed: never')
  w.arm(100)
  assert.equal(w.due(100.5, true), false, 'the melody starts here')
  assert.equal(w.due(100 + SIGN_RESIDENCY.firstAfterOpen - 0.01, true), false)
  assert.ok(SIGN_RESIDENCY.firstAfterOpen >= 1, 'the acta: at least one second after the doors open')
  const first = 100 + SIGN_RESIDENCY.firstAfterOpen
  assert.equal(w.due(first, true), true)
  w.uploaded(first)
  assert.equal(w.due(first + 0.016, true), false, 'never two in a row')
  assert.equal(w.due(first + SIGN_RESIDENCY.spacing + 1e-9, true), true)
  // A close shuts the window for the rest of the dwell, even if a stale
  // frame then reports the doors open again.
  assert.equal(w.due(first + 1, false), false)
  assert.equal(w.due(first + 1.5, true), false)
  assert.equal(w.isArmed, false)
})

test('the window closes before the boarding cue, with half a second to spare', () => {
  // BOARDING_BASE_SECONDS in Game.ts: the shortest dwell's cue.
  const BOARDING_BASE_SECONDS = 5.5
  assert.ok(SIGN_RESIDENCY.lastAfterOpen <= BOARDING_BASE_SECONDS - 0.5)
  const w = new SignUploadWindow()
  w.arm(0)
  assert.equal(w.due(SIGN_RESIDENCY.lastAfterOpen + 0.01, true), false)
  assert.equal(w.isArmed, false)
  // And the window is wide enough for the worst refill (six boards).
  const slots = Math.floor((SIGN_RESIDENCY.lastAfterOpen - SIGN_RESIDENCY.firstAfterOpen) / SIGN_RESIDENCY.spacing) + 1
  assert.ok(slots >= dwellFillOrder().length)
})
