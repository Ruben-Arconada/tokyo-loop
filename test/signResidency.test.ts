import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { SIGN_RESIDENCY, SignUploadWindow, dwellFillOrder, ringOffset, signWanted } from '../src/game/signResidency.ts'

// ————————————————————————————————————————————————————————————————
// Which boards are real, and when one may be uploaded. The timing rules are
// the acta's (≥ 1 s after the doors open, never near a cue or a close, only
// standing): each test below breaks if its rule is dropped.
// ————————————————————————————————————————————————————————————————

const N = STATIONS.length

test('the ring wraps in both directions, including even-length rings', () => {
  assert.equal(ringOffset(N - 1, 0, N), -1)
  assert.equal(ringOffset(1, N - 1, N), 2)
  assert.equal(ringOffset(15, 0, 30), 15)
})

test('the resident set is target ± 2 — five boards, across the wrap', () => {
  const wanted = (t: number) => [...Array(N).keys()].filter((i) => signWanted(i, t, N))
  assert.deepEqual(wanted(10), [8, 9, 10, 11, 12])
  assert.deepEqual(wanted(0), [0, 1, 2, N - 2, N - 1])
  assert.deepEqual(wanted(N - 1), [0, 1, N - 3, N - 2, N - 1])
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

test('a full lap with stops keeps five real name boards plus at most one prefetch', () => {
  const ring = STATIONS.map((_, i) => i)
  const resident = new Set(ring.filter(i => signWanted(i, 0, N)))
  for (const t of ring) {
    assert.equal(resident.size, 5)
    assert.ok(resident.has(t))
    const uploads = dwellFillOrder().map(k => (t + k + N) % N).filter(i => !resident.has(i))
    assert.deepEqual(uploads, [(t + 3) % N])
    resident.add(uploads[0])
    assert.equal(resident.size, 6)
    for (const i of resident) if (!signWanted(i, (t + 1) % N, N)) resident.delete(i)
  }
  assert.deepEqual(resident, new Set(ring.filter(i => signWanted(i, 0, N))))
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

// ————— The train that did not stop (Rubén, 2026-12-01: "the station signs do not say the names") —————

import { SIGN_CATCH_UP, SignCatchUp, catchUpOrder, firstMissing } from '../src/game/signResidency.ts'

test('a moving train fills the board it is about to read first, then ahead, then behind', () => {
  assert.deepEqual(catchUpOrder(), [0, 1, 2, -1, -2])
  // Every offset it fills is in the resident set, and it covers the whole set.
  const offsets = [...Array(N).keys()].filter((i) => signWanted(i, 10, N)).map((i) => ringOffset(i, 10, N)).sort((a, b) => a - b)
  assert.deepEqual([...catchUpOrder()].sort((a, b) => a - b), offsets)
})

test('rolling through the full ring without ever opening the doors leaves no board blank', () => {
  // The resident set as City keeps it: released when unwanted, painted only by the catch-up.
  const resident = new Set<number>()
  const order = catchUpOrder()
  const catchUp = new SignCatchUp()
  let now = 0
  let worstBlankSeconds = 0
  for (let target = 0; target < N * 2; target++) {
    const t = target % N
    for (const i of [...resident]) if (!signWanted(i, t, N)) resident.delete(i)
    // 12 s between stations at speed, in 1/30 s frames; the dwell window never arms.
    let blankFor = resident.has(t) ? 0 : -1
    for (let f = 0; f < 360; f++) {
      now += 1 / 30
      if (catchUp.due(now, false)) {
        const k = firstMissing(order, (o) => resident.has((((t + o) % N) + N) % N))
        if (k !== null) {
          resident.add((((t + k) % N) + N) % N)
          catchUp.painted(now)
        }
      }
      if (blankFor < 0 && resident.has(t)) blankFor = (f + 1) / 30
    }
    worstBlankSeconds = Math.max(worstBlankSeconds, blankFor)
    // Arriving: the target's board and the two after it are real.
    for (const o of [0, 1, 2]) assert.ok(resident.has((t + o) % N), `target ${t}: board +${o} is blank on arrival`)
    assert.ok(resident.size <= 5)
  }
  // Once caught up, the board the train is about to read is real within one catch-up step of the target moving on.
  assert.ok(worstBlankSeconds <= SIGN_CATCH_UP.spacing + 1 / 30 + 1e-9, `target board blank for ${worstBlankSeconds}s`)
})

test('the catch-up never paints two boards closer than its spacing, and stands aside for a dwell', () => {
  const c = new SignCatchUp()
  assert.equal(c.due(0, false), true)
  c.painted(0)
  assert.equal(c.due(SIGN_CATCH_UP.spacing - 0.01, false), false)
  assert.equal(c.due(SIGN_CATCH_UP.spacing, false), true)
  // While the dwell's own window is armed the dwell paints, not this.
  assert.equal(c.due(100, true), false)
})

test('firstMissing walks the order and says null when the set is whole', () => {
  assert.equal(firstMissing([0, 1, 2, -1, -2], (o) => o !== 2), 2)
  assert.equal(firstMissing([0, 1, 2, -1, -2], (o) => o > 0), 0)
  assert.equal(firstMissing([0, 1, 2, -1, -2], () => true), null)
})
