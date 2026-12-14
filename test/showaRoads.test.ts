import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track, groundHeightAt, mountainRoadPath } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { insidePlatformKeepOut } from '../src/game/tracksideClearance.ts'
import { showaRoads } from '../src/game/showaRoads.ts'

const track = new Track(new Track())
const scene = new THREE.Scene()
const roads = showaRoads(track, scene)

test('calles · las ruedas siguen el asfalto a paso uniforme y los dos carriles quedan dentro de las líneas blancas', () => {
  assert.equal(scene.children.length, 0)
  assert.equal(new Set(roads.map(r => r.id)).size, roads.length)
  assert.ok(roads.length >= 20)
  for (const { id, path, lane, geometry } of roads) {
    assert.ok(lane > 0.9 && lane + 0.9 < 2.7, id)
    const points = geometry.getAttribute('position')
    const pavement = new Set<number>()
    for (let i = 0; i < points.count; i++) pavement.add(points.getY(i))
    const step = path[0].distanceTo(path[1])
    assert.ok(step < 4 && step > 1, id)
    for (const [j, p] of path.entries()) {
      if (j) assert.ok(Math.abs(p.distanceTo(path[j - 1]) - step) < 0.005, id)
      assert.ok([...pavement].some(y => Math.abs(y - p.y) < 0.003), id)
      assert.ok(p.y - groundHeightAt(0, 0) > 0.02 && p.y - groundHeightAt(0, 38) < 0.075, id)
    }
  }
})

test('calles · ningún tramo ocupa las estaciones, la vía o la carretera de montaña', () => {
  const mountain = mountainRoadPath(track)
  const samples = Math.ceil(track.getLength() / 2)
  const ring = Array.from({ length: samples }, (_, i) => track.pointAt(i / samples))
  for (const { path, id } of roads) {
    for (const p of path) {
      for (const q of ring) assert.ok(p.distanceToSquared(q) > 15 ** 2, id)
      for (const q of mountain) assert.ok((p.x - q.x) ** 2 + (p.z - q.z) ** 2 > 10 ** 2, id)
      for (const { index, tFraction } of track.stationMarkers) {
        const d = p.clone().sub(track.pointAt(tFraction))
        if (d.lengthSq() > 80 ** 2) continue
        const t = track.tangentAt(tFraction)
        const offset = d.z * t.x - d.x * t.z
        const onPlatformSide = (offset > 0) === (STATIONS[index].doorSide === 'right')
        const authored = ['susukino', 'nishiki', 'nara'].includes(STATIONS[index].id)
        assert.ok(!insidePlatformKeepOut(d.dot(t), onPlatformSide, Math.abs(offset) - 3.55, PLATFORM_GEOM, authored), id)
      }
    }
  }
})

test('calles · geometría finita, indexada y fusionada para el material compartido de tráfico', () => {
  let triangles = 0
  for (const { id, geometry } of roads) {
    const pos = geometry.getAttribute('position')
    const idx = geometry.index!
    assert.equal(geometry.groups.length, 0, id)
    assert.equal(idx.count % 3, 0)
    assert.ok(idx.count / 3 <= 900, id)
    triangles += idx.count / 3
    for (const name of ['position', 'color', 'lamp']) {
      const attr = geometry.getAttribute(name)
      assert.equal(attr.count, pos.count, id)
      assert.ok(attr.array.every(Number.isFinite), id)
    }
    assert.ok(idx.array.every(i => i < pos.count), id)
  }
  assert.ok(triangles <= 10_000, String(triangles))
})
