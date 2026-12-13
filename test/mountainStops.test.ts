import assert from 'node:assert/strict'
import test from 'node:test'
import { MOUNTAIN_STOPS, mountainDetail, mountainObstacles, mountainRecipe } from '../src/game/mountainStopsLayout.ts'
import { mountainPrints, printUV } from '../src/game/mountainPrints.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { family as green } from '../src/game/stationkit/green.ts'
import { family as market } from '../src/game/stationkit/market.ts'
import { planStationKit, VENDING } from '../src/game/stationKitRecipe.ts'
import { recordStationKit } from '../src/game/stationShells.ts'
import {
  checkCctv, checkDoorLanes, checkDriverBoard, checkFixtures, checkGalibo, checkSupports,
  isPaint, lodCost, pieceAabb, type Aabb,
} from '../src/game/stationKitContract.ts'
import { Track } from '../src/game/Track.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

function inside(a: Aabb, b: Aabb) {
  return a.min.every((v, i) => v >= b.min[i] - 1e-6 && a.max[i] <= b.max[i] + 1e-6)
}

test('JL06, JL11 y JL14 · cada objeto se queda en su reserva y respeta los andenes existentes', () => {
  const stations = recordStationKit(new Track(), planStationKit([market, green]))
  const reservations = mountainObstacles()
  assert.deepEqual(reservations.map(r => r.index), [5, 10, 13])
  const { top, len, inner, outer } = PLATFORM_GEOM
  const slab: Aabb = { min: [inner, top, -len / 2], max: [outer, Infinity, len / 2] }
  for (const stop of MOUNTAIN_STOPS) {
    const { rec, params } = stations.find(s => s.entry.index === stop.index)!
    const { boxes, avoidOnExit } = reservations.find(r => r.index === stop.index)!
    assert.ok(avoidOnExit)
    assert.ok(boxes.every(box => inside(box, slab)))
    const { pieces, panels } = mountainRecipe(stop)
    const world = rec.lod0.concat(pieces)
    assert.deepEqual(checkGalibo(world), [])
    assert.deepEqual(checkCctv(world), [])
    assert.deepEqual(checkDoorLanes(world), [])
    assert.deepEqual(checkDriverBoard(world), [])
    assert.deepEqual(checkSupports(pieces, params.ground), [])
    assert.deepEqual(checkFixtures(world, params), [])

    const other = rec.lod0.filter(p => !isPaint(p)).map(pieceAabb)
    const { x, z, size } = VENDING
    other.push({ min: [x - size[0] / 2, top, z - size[2] / 2], max: [x + size[0] / 2, top + size[1], z + size[2] / 2] })
    for (const box of boxes) {
      for (const old of other) {
        assert.ok(box.min.some((v, i) => v >= old.max[i] || box.max[i] <= old.min[i]), stop.place)
      }
    }
    const bounds = pieces.map(pieceAabb)
    for (const { center: [x, y, z], width, height, face } of panels) {
      const dx = face === 'train' ? 0 : width / 2
      const dz = face === 'train' ? width / 2 : 0
      bounds.push({ min: [x - dx, y - height / 2, z - dz], max: [x + dx, y + height / 2, z + dz] })
    }
    for (const b of bounds) assert.ok(boxes.some(box => inside(b, box)), stop.place)
  }
})

test('Andenes de montaña · determinismo y límites de ambos niveles de detalle', () => {
  for (const stop of MOUNTAIN_STOPS) {
    const recipe = mountainRecipe(stop)
    assert.deepEqual(recipe, mountainRecipe(stop))
    const { pieces, coarse, panels, coarsePanels } = recipe
    const full = lodCost(pieces)
    const far = lodCost(pieces.slice(0, coarse))
    assert.equal(full.draws, 1)
    assert.ok(full.triangles + panels.length * 2 <= 1900)
    assert.ok(far.triangles + coarsePanels * 2 <= 380)
    assert.equal(coarsePanels, 3)
    assert.ok(pieces.slice(0, coarse).some(p => p.glow))
  }
  assert.equal(mountainDetail(0, 60, 300), 2)
  assert.equal(mountainDetail(2, 75, 300), 2)
  assert.equal(mountainDetail(1, 75, 300), 1)
  assert.equal(mountainDetail(1, 110, 900), 2)
  assert.equal(mountainDetail(1, 210, 300), 1)
  assert.equal(mountainDetail(0, 210, 300), 0)
  assert.equal(mountainDetail(2, 226, 4000), 0)
})

test('Andenes de montaña · carteles propios y rótulos en una hoja compacta', () => {
  const recordings = installRecordingDocument()
  const map = mountainPrints()
  assert.equal(recordings.length, 1)
  assert.deepEqual([recordings[0].width, recordings[0].height], [512, 512])
  const text = recordings[0].lines.join('\n')
  for (const title of ['山 の 茶 屋', '五 平 餅', '待 合 室', '〒']) assert.ok(text.includes(title))
  for (const stop of MOUNTAIN_STOPS) {
    for (const { print } of mountainRecipe(stop).panels) {
      const lo = printUV(stop.place, print, 0, 0)
      const hi = printUV(stop.place, print, 1, 1)
      assert.ok(lo.every((n, k) => n > 0 && n < hi[k] && hi[k] < 1))
    }
  }
  map.dispose()
})
