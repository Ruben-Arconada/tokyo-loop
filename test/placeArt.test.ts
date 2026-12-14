import test from 'node:test'
import assert from 'node:assert/strict'
import { LEGACY_STAMPS, STATIONS } from '../src/data/stations.ts'
import { STATION_SEALS } from '../src/data/stationSeals.ts'
import { Track } from '../src/game/Track.ts'
import { ShellClearance } from '../src/game/stationShells.ts'
import { pieceAabb, lodCost } from '../src/game/stationKitContract.ts'
import { PLOTS, reservePlaces } from '../src/game/placePlots.ts'
import { LETTERING, yardAt, YARDS } from '../src/game/placeArt.ts'

test('all public station names have distinct ink plates, even on renamed platforms', () => {
  const ids = STATIONS.map((s) => s.placeId)
  assert.equal(ids.length, 47)
  const all = [...ids, ...LEGACY_STAMPS.map(s => s.placeId)]
  assert.deepEqual(Object.keys(STATION_SEALS).sort(), all.sort())
  assert.equal(new Set(Object.values(STATION_SEALS).map((s) => s.path)).size, all.length)
  for (const plate of Object.values(STATION_SEALS)) {
    assert.match(plate.ink, /^#[0-9a-f]{6}$/i)
    assert.match(plate.path, /^M[\d., a-z-]+$/i)
  }
})

test('city art fits the shared atlas, the track clearance and the mobile budget', () => {
  assert.ok(Object.keys(LETTERING).length <= 24) // final row reserved for unprinted surfaces
  assert.equal(Object.keys(YARDS).length, 41)
  for (const s of STATIONS) {
    const city = s.placeId
    const yard = yardAt(city)
    if (!yard) continue
    const [x0, x1] = PLOTS[city]![0]
    const x = (x0 + x1) / 2
    assert.equal(yard.summer, city === 'sendai')
    assert.ok(yard.coarse > 0 && yard.coarse <= yard.pieces.length, city)
    const { draws, triangles } = lodCost(yard.pieces)
    assert.equal(draws, 1, city)
    assert.ok(triangles + yard.prints.length * 2 <= 1500, city)
    for (const p of yard.pieces) {
      assert.ok(
        p.size.every((v) => Number.isFinite(v) && v > 0),
        city,
      )
      const { min, max } = pieceAabb(p)
      assert.ok([...min, ...max].every(Number.isFinite), city)
      assert.ok(x > 0 ? x + min[0] > 8 : x + max[0] < -8, city)
    }
    for (const sign of yard.prints) {
      assert.ok(Object.hasOwn(LETTERING, sign.print))
      assert.ok(Math.abs(x + sign.pos[0]) > 8, city)
    }
  }
})

test('each plot and approach is protected on the correct side regardless of door side', () => {
  const track = new Track()
  const lots = reservePlaces(track, ShellClearance.none)
  assert.equal(lots.shells.length, 0) // does not redirect wires over empty sightlines
  for (const [i, s] of STATIONS.entries()) {
    if (s.placeId === 'nagoya') continue
    const t = track.markerFor(i).tFraction,
      p = track.pointAt(t),
      dir = track.tangentAt(t)
    const n = Math.hypot(dir.x, dir.z)
    for (const [a, b, z0, z1] of PLOTS[s.placeId] ?? []) {
      const x = (a + b) / 2,
        z = (z0 + z1) / 2
      assert.ok(lots.propBlocked(p.x + (x * dir.z + z * dir.x) / n, p.z + (z * dir.z - x * dir.x) / n, 0), s.placeId)
    }
  }
})
