import test from 'node:test'
import assert from 'node:assert/strict'
import { DRAW_DISTANCE, DrawDistance, visibleThroughFog } from '../src/game/drawDistance.ts'

// ————————————————————————————————————————————————————————————————
// The draw-distance pass decides on VIEW DEPTH against the open-air fog, with
// a dead band, and it has two vetoes (Diego's conditions on the level
// crossing). Each test below fails if one of those turns into the obvious
// version: straight-line distance, a single threshold, or a veto that is
// consulted only when the fog already agrees.
// ————————————————————————————————————————————————————————————————

/** Looking down −Z from the origin: identity quaternion. */
const AHEAD = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } }
/** Same place, turned 90° to the left (+90° about Y): now looking down −X. */
const LEFT = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } }

const FOG = 1000
const hideAt = FOG * DRAW_DISTANCE.hideBeyondFog
const showAt = hideAt * (1 - DRAW_DISTANCE.hysteresis)

test('the dead band lies entirely past full fog', () => {
  // Both transitions must happen where the object is already pure fog colour.
  assert.ok(showAt > FOG, `re-show depth ${showAt} must be beyond fog.far ${FOG}`)
  assert.ok(hideAt > showAt)
})

test('hysteresis: one depth, two answers, depending on what it was', () => {
  const between = (hideAt + showAt) / 2
  assert.equal(visibleThroughFog(true, between, FOG), true, 'a visible thing inside the band stays drawn')
  assert.equal(visibleThroughFog(false, between, FOG), false, 'a hidden thing inside the band stays hidden')
  assert.equal(visibleThroughFog(false, showAt - 1, FOG), true)
  assert.equal(visibleThroughFog(true, hideAt + 1, FOG), false)
})

test('the test is on view depth, not on distance', () => {
  // Far to the side, close in depth: three's linear fog would draw it
  // unfogged at the edge of a wide lens, so it must stay on.
  const dd = new DrawDistance(true)
  const side = { visible: true }
  dd.add(side, { x: -3 * FOG, y: 0, z: -100 }, 2)
  dd.update(AHEAD, FOG)
  assert.equal(side.visible, true, 'straight-line distance 3×fog, view depth 100: drawn')
  // Turn toward it and the same object is 3×fog deep: hidden.
  dd.update(LEFT, FOG)
  assert.equal(side.visible, false)
})

test('the sphere is tested at its NEAREST point', () => {
  const dd = new DrawDistance(true)
  const big = { visible: true }
  // Centre past the hide depth, but its radius reaches back inside the fog.
  dd.add(big, { x: 0, y: 0, z: -(hideAt + 40) }, 60)
  dd.update(AHEAD, FOG)
  assert.equal(big.visible, true)
})

test('behind the camera is hidden only when it is truly past the fog', () => {
  // Negative depth: behind the eye. That is not "far", and must not be treated
  // as a reason to hide — the outside orbit swings round in one drag.
  const dd = new DrawDistance(true)
  const behind = { visible: true }
  dd.add(behind, { x: 0, y: 0, z: 50 }, 2)
  dd.update(AHEAD, FOG)
  assert.equal(behind.visible, true)
})

test('the decision is made on the fog handed in, never Infinity-as-zero', () => {
  const dd = new DrawDistance(true)
  const far = { visible: true }
  dd.add(far, { x: 0, y: 0, z: -50000 }, 1)
  dd.update(AHEAD, 0)
  assert.equal(far.visible, true, 'no fog → hide nothing')
  dd.update(AHEAD, Number.NaN)
  assert.equal(far.visible, true, 'a value that cannot be compared → hide nothing')
})

test('the open-air fog decides, not the tunnel fog (Diego, C15)', () => {
  // The caller passes the fog BEFORE the tunnel override. Pinning that here:
  // with the tunnel's 260 the board at 600 would go dark inside and sweep
  // back in at the portal.
  const dd = new DrawDistance(true)
  const board = { visible: true }
  dd.add(board, { x: 0, y: 0, z: -600 }, 3)
  dd.update(AHEAD, 1500) // open air
  assert.equal(board.visible, true)
  dd.update(AHEAD, 260) // what the tunnel would have handed in
  assert.equal(board.visible, false, 'sanity: the tunnel fog WOULD hide it — so the caller must not pass it')
})

test('keepWithin overrides the fog: the crossing stays on inside 260 units', () => {
  const dd = new DrawDistance(true)
  const crossing = { visible: true }
  // 200 units away, but under a fog of 120 (blizzard) it would be hidden.
  dd.add(crossing, { x: 0, y: 0, z: -200 }, 2.5, { keepWithin: 260 })
  dd.update(AHEAD, 120)
  assert.equal(crossing.visible, true)
  // And BEHIND the camera within the radius too: distance, not depth.
  const dd2 = new DrawDistance(true)
  const c2 = { visible: false }
  dd2.add(c2, { x: 0, y: 0, z: 0 }, 2.5, { keepWithin: 260 })
  dd2.update({ position: { x: 0, y: 0, z: 2000 }, quaternion: AHEAD.quaternion }, 120)
  assert.equal(c2.visible, false, 'past 260 and past the fog: off')
})

test('keepWhile overrides the fog: the crossing stays on while the bell rings', () => {
  const dd = new DrawDistance(true)
  const crossing = { visible: true }
  let bell = true
  dd.add(crossing, { x: 0, y: 0, z: -5000 }, 2.5, { keepWithin: 260, keepWhile: () => bell })
  dd.update(AHEAD, FOG)
  assert.equal(crossing.visible, true)
  bell = false
  dd.update(AHEAD, FOG)
  assert.equal(crossing.visible, false)
  assert.equal(dd.hidden, 1)
})

test('disabled (?draw=legacy) never touches visible', () => {
  const dd = new DrawDistance(false)
  const thing = { visible: true }
  dd.add(thing, { x: 0, y: 0, z: -50000 }, 1)
  dd.update(AHEAD, FOG)
  dd.beforeRender(AHEAD)
  assert.equal(thing.visible, true)
})

test('a cut camera is re-decided inside the render; a driving one is not', () => {
  const dd = new DrawDistance(true)
  const board = { visible: true }
  dd.add(board, { x: 0, y: 0, z: -2000 }, 3)
  dd.update(AHEAD, FOG)
  assert.equal(board.visible, false)

  // Drove 0.5 units: below the cut threshold, no re-pass (the flag would
  // stay as decided even if the answer changed — that is the point).
  const crept = { position: { x: 0, y: 0, z: -0.5 }, quaternion: AHEAD.quaternion }
  dd.beforeRender(crept)
  assert.equal(board.visible, false)

  // Teleported 1500 units toward it: re-decided before the draw.
  const jumped = { position: { x: 0, y: 0, z: -1500 }, quaternion: AHEAD.quaternion }
  dd.beforeRender(jumped)
  assert.equal(board.visible, true, 'teleport / camera change must not draw one frame without the board')

  // A head turned past the threshold is a cut too.
  const dd2 = new DrawDistance(true)
  const side = { visible: true }
  dd2.add(side, { x: -2000, y: 0, z: 0 }, 3)
  dd2.update(AHEAD, FOG)
  assert.equal(side.visible, true)
  dd2.beforeRender(LEFT)
  assert.equal(side.visible, false)
})

test('nothing is decided before the first pass', () => {
  const dd = new DrawDistance(true)
  const thing = { visible: true }
  dd.add(thing, { x: 0, y: 0, z: -50000 }, 1)
  dd.beforeRender(AHEAD)
  assert.equal(thing.visible, true, 'the start screen is drawn as built')
})

test('a material without fog is refused loudly', () => {
  const dd = new DrawDistance(true)
  const errors: unknown[] = []
  const original = console.error
  console.error = (...args: unknown[]) => errors.push(args)
  try {
    dd.add({ visible: true, material: { fog: false } } as { visible: boolean }, { x: 0, y: 0, z: 0 }, 1)
    dd.add({ visible: true, material: [{ fog: true }] } as { visible: boolean }, { x: 0, y: 0, z: 0 }, 1)
  } finally {
    console.error = original
  }
  assert.equal(errors.length, 1)
})
