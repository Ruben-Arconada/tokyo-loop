import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { AUTHORED_ROWS, insidePlatformKeepOut, onAuthoredGround, type AuthoredRow, type TracksideFootprint } from '../src/game/tracksideClearance.ts'

// ————————————————————————————————————————————————————————————————
// "May I stand here?" for the procedural scatter. The house rows used to deal
// houses straight onto the ground the authored art passes had built on — a
// stone lantern inside a living room, houses embedded in tower blocks. The
// cases below are the default world's own offenders, by their real numbers.
// ————————————————————————————————————————————————————————————————

const YOKOHAMA = STATIONS.findIndex((s) => s.id === 'yokohama')
const NISHIKI = STATIONS.findIndex((s) => s.id === 'nishiki')
const NARA = STATIONS.findIndex((s) => s.id === 'nara')
// Lengths of the two stretches in the built world.
const LEN_YOKOHAMA = 395.1
const LEN_NISHIKI = 197.5

/** A house the way buildHouseRows describes one: w along the track, d across, front yard toward the rail. */
function house(segment: number, segmentLength: number, fraction: number, signedOffset: number, w: number, d: number): TracksideFootprint {
  const off = Math.abs(signedOffset)
  return {
    segment,
    segmentLength,
    fraction,
    side: signedOffset >= 0 ? 1 : -1,
    alongBack: w / 2 + 1.7,
    alongAhead: w / 2 + 1.7,
    near: off - (d / 2 + 1.9),
    far: off + d * 0.62,
  }
}

test('the table points at real stretches and sane bands', () => {
  assert.ok(YOKOHAMA >= 0 && NISHIKI >= 0 && NARA === NISHIKI + 1)
  assert.ok(AUTHORED_ROWS.length > 0)
  for (const row of AUTHORED_ROWS) {
    assert.ok(row.segment === YOKOHAMA || row.segment === NISHIKI)
    assert.ok(row.from >= 0 && row.to <= 1 && row.from < row.to)
    assert.ok(row.reach > 0 && row.inner < row.outer)
    // Neither authored edge may run into a station's own 70-unit footprint.
    const len = row.segment === YOKOHAMA ? LEN_YOKOHAMA : LEN_NISHIKI
    assert.ok(row.from * len - row.reach > 35, 'clear of the departure platform')
    assert.ok((1 - row.to) * len - row.reach > 35, 'clear of the arrival platform')
  }
})

test('the Nara park is across the rails from Nara\'s platform', () => {
  // ArtKit: artStationSide = doorSide 'left' ? +1 : −1, applied to the same
  // normal the house rows use. If Nara's doors ever change side the park
  // moves with them, and so must the reserved ground.
  const parkSide = STATIONS[NARA].doorSide === 'left' ? 1 : -1
  const nara = AUTHORED_ROWS.filter((r) => r.segment === NISHIKI)
  assert.ok(nara.length >= 2)
  for (const row of nara) assert.equal(row.side, parkSide)
})

test('the house that swallowed a stone lantern is not built', () => {
  // Wall block #38 of 0.2.3: 53 % of the way from Nishiki to Nara, 19.2 units
  // to the right, 6.8 × 7.0 — 316 authored vertices inside it.
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.529, 19.2, 6.8, 7.0)), true)
  // The cedar through the roof (#27) and the one in the far row (#36).
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.36, 30.9, 7.7, 5.6)), true)
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.487, 26.3, 8.5, 8.3)), true)
})

test('the same plots on the other side of the track are left alone', () => {
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.529, -19.2, 6.8, 7.0)), false)
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.36, -30.9, 7.7, 5.6)), false)
})

test('the park ends where the park ends', () => {
  // Past the last fence panel the row of houses resumes…
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.656, 22.5, 5.1, 8.3)), false)
  // …and before the first, a house set well back behind where the fence
  // starts keeps its plot: the fence line is at 17, its yard starts at 22.5.
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.233, 27.2, 8.2, 5.5)), false)
  // The same house pulled forward to the fence line would sit across it.
  assert.equal(onAuthoredGround(house(NISHIKI, LEN_NISHIKI, 0.233, 19.0, 8.2, 5.5)), true)
})

test('the Susukino tower row is reserved on both sides', () => {
  // #9, #11 and #14 of 0.2.3 — the three embedded in authored towers.
  assert.equal(onAuthoredGround(house(YOKOHAMA, LEN_YOKOHAMA, 0.315, -19.4, 5.3, 5.4)), true)
  assert.equal(onAuthoredGround(house(YOKOHAMA, LEN_YOKOHAMA, 0.405, 20.8, 6.1, 8.1)), true)
  assert.equal(onAuthoredGround(house(YOKOHAMA, LEN_YOKOHAMA, 0.675, -17.0, 6.3, 7.9)), true)
  // The first and the last house of the stretch are outside the row.
  assert.equal(onAuthoredGround(house(YOKOHAMA, LEN_YOKOHAMA, 0.225, 20.2, 7.1, 5.8)), false)
  assert.equal(onAuthoredGround(house(YOKOHAMA, LEN_YOKOHAMA, 0.855, -17.5, 7.9, 5.5)), false)
})

test('every other stretch of the ring is nobody\'s reserved ground', () => {
  for (let s = 0; s < STATIONS.length; s++) {
    if (s === YOKOHAMA || s === NISHIKI) continue
    for (const side of [1, -1]) {
      assert.equal(onAuthoredGround(house(s, 400, 0.5, side * 20, 6, 6)), false, `stretch ${s}`)
    }
  }
})

test('it is the footprint that is tested, not the centre', () => {
  const row: AuthoredRow = { segment: 7, from: 0.4, to: 0.6, reach: 2, side: 1, inner: 10, outer: 20 }
  const at = (fraction: number, near: number, far: number, back = 3, ahead = 3): TracksideFootprint => ({
    segment: 7, segmentLength: 100, fraction, side: 1, alongBack: back, alongAhead: ahead, near, far,
  })
  // Centre 0.36 is outside 0.4 − 2/100, but the plot reaches 3 units ahead.
  assert.equal(onAuthoredGround(at(0.36, 12, 18), [row]), true)
  assert.equal(onAuthoredGround(at(0.36, 12, 18, 3, 1), [row]), false, 'a shorter plot clears it')
  assert.equal(onAuthoredGround(at(0.34, 12, 18), [row]), false)
  // Across the track: only the part of the plot inside the band counts.
  assert.equal(onAuthoredGround(at(0.5, 20.5, 30), [row]), false, 'wholly behind the band')
  assert.equal(onAuthoredGround(at(0.5, 19.5, 30), [row]), true)
  assert.equal(onAuthoredGround(at(0.5, 2, 9.5), [row]), false, 'wholly in front of it')
  // A row for both sides catches both; a zero-length stretch catches nothing.
  assert.equal(onAuthoredGround({ ...at(0.5, 12, 18), side: -1 }, [row]), false)
  assert.equal(onAuthoredGround({ ...at(0.5, 12, 18), side: -1 }, [{ ...row, side: 0 }]), true)
  assert.equal(onAuthoredGround({ ...at(0.5, 12, 18), segmentLength: 0 }, [row]), false)
})

// ————————————————————————————————————————————————————————————————
// Pylon signs vs platforms. The slab is 3…14 from the rail and 70 long, its
// canopy reaches 15.5 and runs a unit past each end.
// ————————————————————————————————————————————————————————————————

const PLATFORM = { outer: 14, len: 70 }

test('the four pylons that stood in a platform are turned away', () => {
  // (units along the track from the marker, offset from the rail) — the
  // default world's offenders, all on their station's platform side.
  assert.equal(insidePlatformKeepOut(3.0, true, 13.1, PLATFORM), true, 'Nagoya: through slab and roof')
  assert.equal(insidePlatformKeepOut(3.5, true, 13.8, PLATFORM), true, 'Himeji: through slab and roof')
  assert.equal(insidePlatformKeepOut(14.8, true, 15.3, PLATFORM), true, 'Dotonbori: through the eave')
  assert.equal(insidePlatformKeepOut(27.5, true, 13.5, PLATFORM), true, 'Dotonbori: standing on the slab')
})

test('a pylon needs air between its banner and the fascia', () => {
  assert.equal(insidePlatformKeepOut(25.6, true, 16.2, PLATFORM), true, '0.7 from the canopy edge is still against it')
  assert.equal(insidePlatformKeepOut(25.6, true, 17.0, PLATFORM), false)
  assert.equal(insidePlatformKeepOut(25.6, true, 18.7, PLATFORM), false)
})

test('the other side of the track and the run-in are free', () => {
  assert.equal(insidePlatformKeepOut(3.0, false, 13.1, PLATFORM), false, 'no platform across the rails')
  assert.equal(insidePlatformKeepOut(-38.5, true, 13.2, PLATFORM), false, 'past the end of the slab')
  assert.equal(insidePlatformKeepOut(37.9, true, 13.2, PLATFORM), true)
  assert.equal(insidePlatformKeepOut(-37.9, true, 13.2, PLATFORM), true)
  assert.equal(insidePlatformKeepOut(124, true, 13.2, PLATFORM), false)
})

test('authored stations keep their waiting rooms clear too', () => {
  // Susukino's waiting room and Nishiki's entrance hall reach 22.6.
  assert.equal(insidePlatformKeepOut(-7, true, 18.7, PLATFORM), false)
  assert.equal(insidePlatformKeepOut(-7, true, 18.7, PLATFORM, true), true)
  assert.equal(insidePlatformKeepOut(-7, true, 22.9, PLATFORM, true), true)
  assert.equal(insidePlatformKeepOut(-7, true, 23.0, PLATFORM, true), false)
  assert.equal(insidePlatformKeepOut(-7, false, 18.7, PLATFORM, true), false)
})
