import assert from 'node:assert/strict'
import test from 'node:test'
import { STATIONS } from '../src/data/stations.ts'
import { STALLS, TAKAYAMA, stallAt } from '../src/game/matsuriLayout.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { family } from '../src/game/stationkit/market.ts'
import { makeStationKitParams, planStationKit, stationKitRngs } from '../src/game/stationKitRecipe.ts'
import {
  CONTRACT_DOOR_ZS, KitRecorder, checkStationKitStation, pieceAabb, recordStation, type Aabb,
} from '../src/game/stationKitContract.ts'
import { Track, groundHeightAt } from '../src/game/Track.ts'

function overlaps(a: Aabb, b: Aabb) {
  return a.min.every((v, k) => v < b.max[k] && a.max[k] > b.min[k])
}

test('Takayama: cuatro mostradores locales, etiquetas e importes en yenes', () => {
  assert.equal(STATIONS[TAKAYAMA].id, 'takayama')
  assert.equal(STATIONS[TAKAYAMA].placeId, 'takayama')
  assert.equal(STATIONS[TAKAYAMA].doorSide, 'left')
  assert.deepEqual(STALLS.map(s => [s.id, s.label, s.price]), [
    ['hida', '飛騨牛串', 600], ['dango', 'みたらし', 120], ['soba', '焼きそば', 500], ['tai', 'たい焼き', 200],
  ])
  for (const s of STALLS) {
    const [dx, dz] = s.facing
    const { min, max } = s.bounds
    assert.deepEqual(s.facing, s.id === 'tai' ? [0, -1] : [-1, 0])
    assert.equal(min[1], PLATFORM_GEOM.top)
    assert.equal(max[1], PLATFORM_GEOM.top + 3.32)
    assert.ok(min[0] >= PLATFORM_GEOM.inner && max[0] <= PLATFORM_GEOM.outer)
    assert.ok(min[2] >= -PLATFORM_GEOM.len / 2 && max[2] <= PLATFORM_GEOM.len / 2)
    assert.ok(Math.abs((max[0] - min[0]) - (s.end ? s.width : s.depth)) < 1e-8)
    assert.ok(Math.abs((max[2] - min[2]) - (s.end ? s.depth : s.width)) < 1e-8)
    assert.deepEqual(s.servicePoint, [s.x + dx * (s.depth / 2 + 1.1), PLATFORM_GEOM.top, s.z + dz * (s.depth / 2 + 1.1)])
  }
})

test('Takayama: solo a pie y delante del mostrador de esta estación', () => {
  for (const s of STALLS) {
    const [x, , z] = s.servicePoint
    const [dx, dz] = s.facing
    assert.equal(stallAt(TAKAYAMA, true, x, z), s)
    assert.equal(stallAt(TAKAYAMA, false, x, z), undefined)
    assert.equal(stallAt(TAKAYAMA + 1, true, x, z), undefined)
    assert.equal(stallAt(TAKAYAMA, true, x + 2 * dx, z + 2 * dz), undefined)
    // Inside the reach radius but just past the counter.
    assert.equal(stallAt(TAKAYAMA, true, x - 1.15 * dx, z - 1.15 * dz), undefined)
    assert.equal(stallAt(TAKAYAMA, true, 2 * s.x - x, 2 * s.z - z), undefined)
  }
})

test('Takayama: los volúmenes dejan libres mobiliario, accesos, rótulos y cámara', () => {
  const entry = planStationKit([family])[TAKAYAMA]!
  const track = new Track()
  const y = track.pointAt(track.markerFor(TAKAYAMA).tFraction).y
  const params = makeStationKitParams(entry, x => groundHeightAt(y, x) - y, stationKitRngs().get(TAKAYAMA)!, CONTRACT_DOOR_ZS)
  const kit = recordStation(entry.recipe, params)
  const obstacles = kit.lod0.map(pieceAabb)
  // The rear gate and the approach to the staff steps at x=12.6.
  obstacles.push({ min: [7.2, 1.2, 16.4], max: [14, 3.4, 19.6] })
  obstacles.push({ min: [12, 1.2, 31], max: [13.2, 3.4, 35] })
  const envelopes = new KitRecorder()
  for (const { id, bounds, servicePoint: [x, y, z] } of STALLS) {
    const { min, max } = bounds
    const standing: Aabb = { min: [x - 0.3, y, z - 0.3], max: [x + 0.3, y + 1.72, z + 0.3] }
    for (const box of obstacles) {
      assert.ok(!overlaps(bounds, box), id)
      assert.ok(!overlaps(standing, box), id)
    }
    obstacles.push(bounds, standing)
    envelopes.box(
      [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
      [max[0] - min[0], max[1] - min[1], max[2] - min[2]], 0, { rest: 'slab' },
    )
  }
  // Run the same sight rays, vending, fixture and driver-board checks as
  // the station shell, conservatively treating each stall as fully opaque.
  assert.deepEqual(checkStationKitStation({
    ...kit, lod0: kit.lod0.concat(envelopes.pieces), own: kit.own.concat(envelopes.pieces),
  }, params), [])
})
