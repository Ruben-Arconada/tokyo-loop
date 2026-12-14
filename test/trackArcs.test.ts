import test from 'node:test'
import assert from 'node:assert/strict'
import { arcStarts, arcOf, arcVisible, SLEEPER_ARCS, SLEEPER_LOD } from '../src/game/trackArcs.ts'
import { focalPixels, focalPixelsFromFov, projectedPixels, distanceForPixels, hysteresis } from '../src/game/projectedSize.ts'

// ————————————————————————————————————————————————————————————————
// The sleepers cut into arcs of track, and the projected-size switch that
// decides which arcs are drawn. The partition has to be exhaustive and
// contiguous (the semantic hash only survives if every board lands in exactly
// one arc), and the switch must neither flicker on its threshold nor cut an
// arc the camera is standing in.
// ————————————————————————————————————————————————————————————————

// The real ring: 11,484 boards at the 1.7-unit pitch.
const BOARDS = 11484

test('arcs are contiguous, exhaustive and even', () => {
  for (const count of [BOARDS, SLEEPER_ARCS, SLEEPER_ARCS + 1, 1000, 7455]) {
    const s = arcStarts(count)
    assert.equal(s.length, SLEEPER_ARCS + 1)
    assert.equal(s[0], 0)
    assert.equal(s[SLEEPER_ARCS], count)
    let min = Infinity
    let max = -Infinity
    for (let k = 0; k < SLEEPER_ARCS; k++) {
      const n = s[k + 1] - s[k]
      assert.ok(n > 0, `arc ${k} of ${count} is empty`)
      min = Math.min(min, n)
      max = Math.max(max, n)
    }
    assert.ok(max - min <= 1, `arc sizes ${min}..${max} for ${count}`)
  }
})

test('arcOf is the inverse of arcStarts for every board', () => {
  const s = arcStarts(BOARDS)
  const seen = new Int32Array(SLEEPER_ARCS)
  for (let i = 0; i < BOARDS; i++) {
    const a = arcOf(i, BOARDS)
    assert.ok(i >= s[a] && i < s[a + 1], `board ${i} → arc ${a} [${s[a]}, ${s[a + 1]})`)
    seen[a]++
  }
  // Every board exactly once: the same multiset the single pool held.
  assert.equal(seen.reduce((x, y) => x + y, 0), BOARDS)
})

test('the stepping walk used by the builder agrees with arcOf', () => {
  // Game.ts walks the boards in order and bumps the arc when it passes the
  // next start, instead of dividing per board. Both must give the same arc.
  const s = arcStarts(BOARDS)
  let arc = 0
  for (let i = 0; i < BOARDS; i++) {
    if (i >= s[arc + 1]) arc++
    assert.equal(arc, arcOf(i, BOARDS))
  }
})

test('focal length from the matrix matches the field of view', () => {
  const fromFov = focalPixelsFromFov(68, 786)
  const fromMatrix = focalPixels(1 / Math.tan((68 * Math.PI) / 360), 786)
  assert.ok(Math.abs(fromFov - fromMatrix) < 1e-9)
  // The phone held sideways at 2×: the number the calibration comment quotes.
  assert.ok(Math.abs(fromFov - 583) < 2, `focal ${fromFov}`)
})

test('projected size falls with distance and inverts exactly', () => {
  const f = 583
  assert.equal(projectedPixels(1.7, 0, f), Infinity)
  assert.equal(projectedPixels(1.7, -5, f), Infinity)
  assert.ok(projectedPixels(1.7, 100, f) > projectedPixels(1.7, 200, f))
  const d = distanceForPixels(1.7, 2.4, f)
  assert.ok(Math.abs(projectedPixels(1.7, d, f) - 2.4) < 1e-9)
})

test('hysteresis holds its state inside the dead band', () => {
  assert.equal(hysteresis(false, 2.2, 2.4, 2.0), false) // off stays off below onAt
  assert.equal(hysteresis(true, 2.2, 2.4, 2.0), true) // on stays on above offAt
  assert.equal(hysteresis(false, 2.4, 2.4, 2.0), true)
  assert.equal(hysteresis(true, 1.99, 2.4, 2.0), false)
})

test('an arc is drawn near the camera, dropped far away, and never flickers on the edge', () => {
  const f = 583
  const r = 132 // half of a ~264-unit arc
  // Standing inside the arc's sphere: always drawn, even if it was off.
  assert.equal(arcVisible(false, 0, 3, 0, 10, 0, 10, r, f), true)
  // Well past the cut: dropped.
  assert.equal(arcVisible(true, 0, 3, 0, 3000, 0, 0, r, f), false)

  // Walk the camera away and back along x and record the switch points.
  const showAt = distanceForPixels(SLEEPER_LOD.featureSize, SLEEPER_LOD.showPx, f)
  const hideAt = distanceForPixels(SLEEPER_LOD.featureSize, SLEEPER_LOD.hidePx, f)
  assert.ok(hideAt > showAt, 'the dead band must have width')
  let on = true
  let offAt = -1
  for (let x = 0; x < 2000; x += 0.5) {
    const next = arcVisible(on, 0, 0, 0, x + r, 0, 0, r, f)
    if (on && !next) offAt = x
    on = next
  }
  let onAgain = -1
  for (let x = 2000; x >= 0; x -= 0.5) {
    const next = arcVisible(on, 0, 0, 0, x + r, 0, 0, r, f)
    if (!on && next) onAgain = x
    on = next
  }
  // Distance is to the sphere's NEAR side, so the switches land on the
  // calibrated distances, not radius-late.
  assert.ok(Math.abs(offAt - hideAt) <= 0.5, `off at ${offAt}, expected ${hideAt}`)
  assert.ok(Math.abs(onAgain - showAt) <= 0.5, `on at ${onAgain}, expected ${showAt}`)
  // Breathing ±1 unit around either threshold does not toggle the arc.
  for (const base of [offAt, onAgain]) {
    const state = arcVisible(true, 0, 0, 0, base + r - 20, 0, 0, r, f)
    let flips = 0
    let s = state
    for (let k = 0; k < 40; k++) {
      const n = arcVisible(s, 0, 0, 0, base + r + (k % 2 ? 1 : -1), 0, 0, r, f)
      if (n !== s) flips++
      s = n
    }
    assert.ok(flips <= 1, `flicker at ${base}: ${flips} flips`)
  }
})
