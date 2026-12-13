import test from 'node:test'
import assert from 'node:assert/strict'
import { leverGrabOffset, notchAtFraction, notchFraction, railFractionAt } from '../src/ui/leverScale.ts'

// The lever's real range (Train.ts): EB = −8, B7…B1, N = 0, P1…P5 = 5.
const MIN = -8
const MAX = 5

// A rail as the stylesheet lays it out on a phone in portrait.
const RAIL_TOP = 500
const RAIL_HEIGHT = 283
const PAD = 21
const HANDLE_HALF = 17
const SLOP = 8

/** Screen Y of a notch's detent — what the stylesheet computes from the same fraction. */
const detentY = (notch: number) => RAIL_TOP + RAIL_HEIGHT - PAD - notchFraction(notch, MIN, MAX) * (RAIL_HEIGHT - 2 * PAD)
const notchAtY = (y: number) => notchAtFraction(railFractionAt(y, RAIL_TOP, RAIL_HEIGHT, PAD), MIN, MAX)

// ————————————————————————————————————————————————————————————————
// The printed scale ran EB→P5 from the TOP while the handle put P5 at the top,
// and the handle's mapping (÷14) left EB centred on the rail's bottom edge.
// Scale and handle now share notchFraction; these pin its orientation and its
// ends. The first fails against the old mapping, where P5 sat at 13/14.
// ————————————————————————————————————————————————————————————————

test('the travel runs from EB at the bottom to P5 at the top, end to end', () => {
  assert.equal(notchFraction(MIN, MIN, MAX), 0)
  assert.equal(notchFraction(MAX, MIN, MAX), 1)
})

test('more power is always higher up the rail', () => {
  for (let n = MIN + 1; n <= MAX; n++) {
    assert.ok(notchFraction(n, MIN, MAX) > notchFraction(n - 1, MIN, MAX), `notch ${n}`)
    assert.ok(detentY(n) < detentY(n - 1), `notch ${n} is drawn above notch ${n - 1}`)
  }
})

test('the handle stays inside the rail at both extremes', () => {
  // Its centre is one pad in from each end; the pad is at least half a handle.
  assert.equal(detentY(MIN), RAIL_TOP + RAIL_HEIGHT - PAD)
  assert.equal(detentY(MAX), RAIL_TOP + PAD)
  assert.ok(PAD >= HANDLE_HALF)
})

test('a touch on a detent selects that notch — handle, scale and hit-test agree', () => {
  for (let n = MIN; n <= MAX; n++) assert.equal(notchAtY(detentY(n)), n, `notch ${n}`)
})

test('every notch owns the same slice of the rail', () => {
  const pitch = (RAIL_HEIGHT - 2 * PAD) / (MAX - MIN)
  for (let n = MIN; n <= MAX; n++) {
    // Just inside half a pitch either way is still this notch…
    assert.equal(notchAtY(detentY(n) - pitch * 0.49), n, `above ${n}`)
    assert.equal(notchAtY(detentY(n) + pitch * 0.49), n, `below ${n}`)
  }
  // …and just past it is the neighbour. The old mapping gave EB half a slice.
  assert.equal(notchAtY(detentY(MIN) - pitch * 0.51), MIN + 1)
  assert.equal(notchAtY(detentY(MAX) + pitch * 0.51), MAX - 1)
})

test('dragging past either end of the rail still reaches EB and P5', () => {
  assert.equal(notchAtY(RAIL_TOP + RAIL_HEIGHT + 300), MIN)
  assert.equal(notchAtY(RAIL_TOP - 300), MAX)
})

// ————————————————————————————————————————————————————————————————
// Taking hold of the handle used to map the raw touch point. A notch is
// narrower than the handle is tall, so a thumb resting near the handle's edge
// added power or brake without moving. The next test fails against that.
// ————————————————————————————————————————————————————————————————

test('picking the handle up anywhere on it moves nothing', () => {
  const resting = 0 // coasting in N
  const centre = detentY(resting)
  for (const off of [-HANDLE_HALF, -12, -5, 0, 5, 12, HANDLE_HALF]) {
    const press = centre + off
    const grab = leverGrabOffset(press, centre, HANDLE_HALF, SLOP)
    assert.notEqual(grab, null, `a press ${off}px off-centre is on the handle`)
    assert.equal(notchAtY(press - grab!), resting, `press ${off}px off-centre`)
    // The bug, for the record: the raw point lands on a neighbour.
    if (Math.abs(off) >= 12) assert.notEqual(notchAtY(press), resting)
  }
})

test('the drag then follows the finger from where it took hold', () => {
  const centre = detentY(0)
  const press = centre + 12
  const grab = leverGrabOffset(press, centre, HANDLE_HALF, SLOP)!
  const pitch = (RAIL_HEIGHT - 2 * PAD) / (MAX - MIN)
  // Three notches' worth of travel downwards is three notches of brake.
  assert.equal(notchAtY(press + 3 * pitch - grab), -3)
  assert.equal(notchAtY(press - 2 * pitch - grab), 2)
})

test('a press on the bare rail is a jump to the finger, not a grab', () => {
  const centre = 600 // a whole number, so the boundary below is exact
  assert.equal(leverGrabOffset(centre + HANDLE_HALF + SLOP + 1, centre, HANDLE_HALF, SLOP), null)
  assert.equal(leverGrabOffset(centre - HANDLE_HALF - SLOP - 1, centre, HANDLE_HALF, SLOP), null)
  // A thumb landing a few pixels outside the handle still counts as taking it.
  assert.equal(leverGrabOffset(centre + HANDLE_HALF + SLOP, centre, HANDLE_HALF, SLOP), HANDLE_HALF + SLOP)
})
