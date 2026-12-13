import assert from 'node:assert/strict'
import test from 'node:test'
import { NAGOYA, SHOPS, shopAt } from '../src/game/nagoyaLayout.ts'
import { buildNagoyaShops, buildShopGlass, shopDetail } from '../src/game/nagoyaGeometry.ts'
import { nagoyaAtlas } from '../src/game/nagoyaAtlas.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { family } from '../src/game/stationkit/terminal.ts'
import { makeStationKitParams, planStationKit, stationKitRngs, VENDING } from '../src/game/stationKitRecipe.ts'
import {
  CONTRACT_DOOR_ZS,
  KitRecorder,
  checkStationKitStation,
  pieceAabb,
  recordStation,
  type Aabb,
} from '../src/game/stationKitContract.ts'
import { Track, groundHeightAt } from '../src/game/Track.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

test('Nagoya JL01 · cinco puntos de servicio accesibles desde la cara de venta', () => {
  assert.equal(NAGOYA, 0)
  assert.deepEqual(
    SHOPS.map((s) => s.id),
    ['store', 'soda', 'press', 'bento', 'kishi'],
  )
  for (const s of SHOPS) {
    const [x, y, z] = s.servicePoint
    assert.equal(y, PLATFORM_GEOM.top)
    assert.deepEqual(s.facing, [-1, 0])
    assert.equal(shopAt(NAGOYA, true, x, z), s)
    assert.equal(shopAt(NAGOYA, false, x, z), undefined)
    assert.equal(shopAt(NAGOYA + 1, true, x, z), undefined)
    assert.equal(shopAt(NAGOYA, true, s.bounds.min[0] + 0.01, z), undefined)
    assert.equal(shopAt(NAGOYA, true, x - 1.3, z), undefined)
    assert.ok(s.price > 0 && Number.isInteger(s.price))
  }
})

test('Nagoya · comercios y clientes dejan libres las entradas de la terminal, escalera, andén y CCTV', () => {
  const entry = planStationKit([family])[NAGOYA]!
  const track = new Track()
  const y = track.pointAt(track.markerFor(NAGOYA).tFraction).y
  const params = makeStationKitParams(
    entry,
    (x) => groundHeightAt(y, x) - y,
    stationKitRngs().get(NAGOYA)!,
    CONTRACT_DOOR_ZS,
  )
  const kit = recordStation(entry.recipe, params)
  const obstacles = kit.lod0.map(pieceAabb)
  const top = PLATFORM_GEOM.top
  const { x, z, size } = VENDING
  obstacles.push(
    { min: [x - size[0] / 2, top, z - size[2] / 2], max: [x + size[0] / 2, top + size[1], z + size[2] / 2] },
    { min: [7.2, top, 19.5], max: [PLATFORM_GEOM.outer, top + 2.2, 22.5] },
    { min: [12.35, top, 30.5], max: [13.65, top + 2.2, PLATFORM_GEOM.len / 2] },
  )
  const envelopes = new KitRecorder()
  for (const {
    id,
    bounds,
    servicePoint: [a, b, c],
  } of SHOPS) {
    const customer: Aabb = { min: [a - 0.3, b, c - 0.3], max: [a + 0.3, b + 1.78, c + 0.3] }
    for (const box of [bounds, customer]) {
      for (const other of obstacles)
        assert.ok(
          box.min.some((v, i) => v >= other.max[i] || box.max[i] <= other.min[i]),
          id,
        )
      obstacles.push(box)
    }
    const { min, max } = bounds
    envelopes.box(
      [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
      [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      0,
      { rest: 'slab' },
    )
  }
  assert.deepEqual(
    checkStationKitStation(
      {
        ...kit,
        lod0: kit.lod0.concat(envelopes.pieces),
        own: kit.own.concat(envelopes.pieces),
      },
      params,
    ),
    [],
  )
})

test('Nagoya · dos mallas sin grupos, sin vértices fuera de la reserva y planta apoyada en la losa', () => {
  const { geometry, triangles, coarse } = buildNagoyaShops()
  const glass = buildShopGlass()
  assert.ok(coarse > 0 && coarse <= 200 && triangles > coarse)
  assert.equal(geometry.index!.count, triangles * 3)
  assert.ok(triangles + glass.index!.count / 3 <= 1000)
  assert.ok(geometry.getAttribute('uv').array.every((n) => n >= 0 && n <= 1))
  let bytes = 0
  for (const mesh of [geometry, glass]) {
    assert.equal(mesh.groups.length, 0)
    const p = mesh.getAttribute('position')
    assert.ok(mesh.index!.array instanceof Uint16Array)
    assert.ok(mesh.index!.array.every((v) => v < p.count))
    bytes += mesh.index!.array.byteLength
    for (const attr of Object.values(mesh.attributes)) {
      assert.equal(attr.count, p.count)
      assert.ok(attr.array.every(Number.isFinite))
      bytes += attr.array.byteLength
    }
    const supported = new Set<string>()
    for (let i = 0; i < p.count; i++) {
      const point = [p.getX(i), p.getY(i), p.getZ(i)]
      const [x, y, z] = point
      const eps = 1e-5
      assert.ok(x >= PLATFORM_GEOM.inner && x <= PLATFORM_GEOM.outer)
      assert.ok(y >= PLATFORM_GEOM.top - eps && Math.abs(z) <= PLATFORM_GEOM.len / 2)
      if (mesh === glass && y <= PLATFORM_GEOM.top + 0.01) continue
      const owner = SHOPS.find(({ bounds: { min, max } }) => point.every((v, k) => v >= min[k] - eps && v <= max[k] + eps))
      assert.ok(owner, point.join(', '))
      if (Math.abs(y - PLATFORM_GEOM.top) < eps) supported.add(owner.id)
    }
    if (mesh === geometry) assert.equal(supported.size, SHOPS.length)
  }
  assert.ok(bytes < 90 * 1024)
})

test('Nagoya · proximidad y resolución con histéresis y apagado en la distancia', () => {
  assert.equal(shopDetail(0, 62, 200), 2)
  assert.equal(shopDetail(2, 81, 200), 2)
  assert.equal(shopDetail(0, 81, 200), 1)
  assert.equal(shopDetail(0, 100, 720), 2)
  assert.equal(shopDetail(2, 100, 570), 2)
  assert.equal(shopDetail(1, 100, 570), 1)
  assert.equal(shopDetail(0, 242, 990), 0)
  assert.equal(shopDetail(1, 242, 990), 1)
  assert.equal(shopDetail(2, 261, 4000), 0)
})

test('Nagoya · una hoja compacta con nombres e importes del catálogo', () => {
  const recordings = installRecordingDocument()
  const map = nagoyaAtlas()
  assert.equal(recordings.length, 1)
  const print = recordings[0]
  assert.deepEqual([print.width, print.height], [1024, 512])
  const calls = print.lines.join('\n')
  for (const s of SHOPS) {
    assert.ok(calls.includes(s.label))
    assert.ok(calls.includes(s.price + '円'))
  }
  assert.ok(calls.includes('24h'))
  assert.ok(calls.includes('朝 つ ば め'))
  map.dispose()
})
