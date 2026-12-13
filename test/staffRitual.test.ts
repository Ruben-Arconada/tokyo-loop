import test from 'node:test'
import assert from 'node:assert/strict'
import { STAFF_POSE, STAFF_STAND, STAFF_TIMING, departedSituation, staffFrame, targetSituation } from '../src/game/staffRitual.ts'
import { DRIVER_BOARD, RAIL_LAYER, STOPPED_EYE, WINDSCREEN_CONE } from '../src/game/stationKitRecipe.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'

// ————————————————————————————————————————————————————————————————
// Rubén, 2026-12-01: "the staff's salute comes at a moment when you no longer
// see him from the cab, leaving the stations". Two things were wrong, and
// each test below breaks if one comes back: where he stood, and when he moved.
// ————————————————————————————————————————————————————————————————

test('the attendant stands inside the windscreen of a train stopped on its mark', () => {
  const dz = STAFF_STAND.z - STOPPED_EYE.z
  assert.ok(dz > 0, 'ahead of the driver')
  // His body's centre is in the glass whichever way the track sits off the slab's axis…
  for (const eyeX of STOPPED_EYE.xs) {
    const centre = Math.abs(STAFF_STAND.x - eyeX) / dz
    assert.ok(centre <= WINDSCREEN_CONE.side, `eye at ${eyeX}: body centre at tan ${centre.toFixed(3)}, the glass ends at ${WINDSCREEN_CONE.side}`)
  }
  // …and on the track's own axis the whole of him is, with room to spare.
  const outer = (STAFF_STAND.x + STAFF_STAND.halfBody) / dz
  assert.ok(outer <= WINDSCREEN_CONE.side - 0.04, `outer shoulder at tan ${outer.toFixed(3)}`)
  // Where he used to stand (z 29.5, x inner + 1.7) was 67° off the axis: nowhere near.
  assert.ok((PLATFORM_GEOM.inner + 1.7) / (29.5 - STOPPED_EYE.z) > 2 * WINDSCREEN_CONE.side)
})

test('he stands on the platform: behind the tactile strip, short of the driver’s board and the end fence', () => {
  // The tactile strip is 0.5 wide, centred 0.9 from the coping (City.ts).
  assert.ok(STAFF_STAND.x - STAFF_STAND.halfBody >= PLATFORM_GEOM.inner + 0.9 + 0.25 - 0.08, 'not on the yellow line')
  assert.ok(STAFF_STAND.x + STAFF_STAND.halfBody < PLATFORM_GEOM.outer)
  assert.ok(STAFF_STAND.z + 0.3 <= DRIVER_BOARD.z, 'in front of the name board, not through it')
  assert.ok(STAFF_STAND.z < PLATFORM_GEOM.len / 2 - RAIL_LAYER.fence.inset)
  // He does not hide the board's face: his head stays under its lower edge as the stopped eye sees them.
  const headY = PLATFORM_GEOM.top + 1.85
  const boardBottom = DRIVER_BOARD.y - DRIVER_BOARD.height / 2
  const tanHead = (headY - STOPPED_EYE.y) / (STAFF_STAND.z - STOPPED_EYE.z)
  const tanBoard = (boardBottom - STOPPED_EYE.y) / (DRIVER_BOARD.z - STOPPED_EYE.z)
  assert.ok(tanHead < tanBoard, `head at tan ${tanHead.toFixed(3)}, board's lower edge at ${tanBoard.toFixed(3)}`)
})

test('the departure ritual starts with the doors closing and is over before the train has to move', () => {
  // Doors on their way shut, train at a stand: the arm is up at once.
  assert.equal(targetSituation({ stopped: true, doorsOpen: 0.8, doorsClosing: true, distanceToTarget: 0 }), 'allClear')
  assert.equal(staffFrame('allClear', 0), STAFF_POSE.pointUp)
  // Doors shut, target moved on, wheels still: the same situation carries on (one timer, no restart).
  assert.equal(departedSituation(false), 'allClear')
  // The salute follows the all-clear with the train still standing.
  assert.equal(staffFrame('allClear', STAFF_TIMING.allClear + 0.01), STAFF_POSE.bow)
  assert.equal(staffFrame('allClear', STAFF_TIMING.allClear + STAFF_TIMING.salute + 0.01), STAFF_POSE.stand)
  // Nothing in it waits for the train to move: every gesture of 'allClear' is reachable at speed zero.
  const seen = new Set<number>()
  for (let t = 0; t < 8; t += 0.05) seen.add(staffFrame(departedSituation(false), t))
  assert.deepEqual([...seen].sort(), [STAFF_POSE.stand, STAFF_POSE.bow, STAFF_POSE.pointUp].sort())
})

test('a train that leaves at once is seen off with a bow, not with a raised arm that starts behind the cab', () => {
  assert.equal(departedSituation(true), 'farewell')
  assert.equal(staffFrame('farewell', 0), STAFF_POSE.bow)
  assert.equal(staffFrame('farewell', STAFF_TIMING.farewell + 0.01), STAFF_POSE.stand)
})

test('arriving is what it was: point and call on the approach, a bow at a stand, then at ease', () => {
  assert.equal(targetSituation({ stopped: false, doorsOpen: 0, doorsClosing: false, distanceToTarget: 400 }), 'far')
  assert.equal(targetSituation({ stopped: false, doorsOpen: 0, doorsClosing: false, distanceToTarget: STAFF_TIMING.approachUnits - 1 }), 'approach')
  assert.equal(staffFrame('approach', 3), STAFF_POSE.point)
  assert.equal(targetSituation({ stopped: true, doorsOpen: 0, doorsClosing: false, distanceToTarget: 0 }), 'stand')
  assert.equal(targetSituation({ stopped: false, doorsOpen: 0.5, doorsClosing: false, distanceToTarget: 0 }), 'stand')
  assert.equal(staffFrame('stand', 0.1), STAFF_POSE.bow)
  assert.equal(staffFrame('stand', STAFF_TIMING.arrivalBow + 0.01), STAFF_POSE.stand)
  assert.equal(staffFrame('far', 0), STAFF_POSE.stand)
})
