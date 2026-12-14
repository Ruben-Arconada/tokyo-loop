import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\.\\.?\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}`),
)

import { STATIONS } from '../src/data/stations.ts'
import { Track } from '../src/game/Track.ts'
import {
  CUT, FLYOVER, EXPRESS_PATH, PIERS, junctionFrame, junctionLift, junctionT, junctionTraffic,
} from '../src/game/junctionLayout.ts'

const track = new Track()
const inverse = junctionFrame(track).invert()

test('el cruce queda entre Tokio y Sendai sin tocar la placa de 250 ni la pendiente', () => {
  const start = STATIONS.findIndex(s => s.placeId === 'tokyo')
  const end = track.markerFor(start + 1).tFraction
  assert.equal(STATIONS[start + 1].placeId, 'sendai')
  assert.equal(junctionT(track), (track.markerFor(start).tFraction + end) / 2)
  assert.ok(track.pointAt(end - 250 / track.getLength()).applyMatrix4(inverse).z < CUT.centre - CUT.halfLength - 5)
  for (let d = -15; d <= 15; d++) {
    const t = junctionT(track) + d / track.getLength()
    const p = track.pointAt(t).applyMatrix4(inverse)
    assert.ok(Math.abs(p.x) < .2)
    assert.equal(track.gradeYAt(t), 0)
    assert.ok(p.y - CUT.floor > 6 && FLYOVER.level - FLYOVER.girderDepth - p.y > 9)
  }
  for (const p of PIERS) {
    assert.ok(Math.abs(p.x) > CUT.railHalf + 6)
    assert.ok(Math.abs(p.x) > CUT.halfWidth + 2.8 || Math.abs(p.z - CUT.centre) > CUT.halfLength + 2.8)
  }
})

test('dos sentidos en cada piso, misma curva que el tablero y coches desfasados sin alcances', () => {
  const lanes = junctionTraffic(track)
  assert.equal(lanes.length * 4, 24)
  const upper = lanes.filter(lane => lane.path[0].y === FLYOVER.level)
  const lower = lanes.filter(lane => lane.path[0].y === CUT.floor)
  assert.equal(lower.length, 2)
  assert.equal(upper.length, 4)
  for (const flow of upper) {
    assert.ok(flow.lane - .9 > .32 && flow.lane + .9 < FLYOVER.half - .5)
    assert.equal(flow.path.length, EXPRESS_PATH.length)
    flow.path.forEach((v, i) => assert.ok(v.clone().applyMatrix4(inverse).distanceTo(EXPRESS_PATH[i]) < 1e-6))
    const other = upper.find(b => b !== flow && b.lane === flow.lane)!
    assert.equal(other.speed, flow.speed)
    assert.ok(Math.abs(Math.abs(flow.phase - other.phase) - .25) < 1e-6)
  }
  for (const flow of lower) {
    assert.ok(flow.lane - .9 > .45 && flow.lane + .9 < 7.42)
    for (const p of flow.path) {
      const v = p.clone().applyMatrix4(inverse)
      assert.ok(Math.abs(v.z - CUT.centre) < 1e-6)
      assert.ok(Math.abs(v.x) > CUT.halfWidth + 5)
    }
  }
})

test('la cámara se eleva antes de llegar al tablero y se recoge antes del andén', () => {
  assert.equal(junctionLift(-160), 0)
  assert.equal(junctionLift(100), 0)
  for (let d = -160; d <= 100; d++) {
    const lift = junctionLift(d)
    assert.ok(Math.abs(lift - junctionLift(d - 1)) < .015)
    if (d >= -65 && d <= -15) assert.ok(lift > .94)
  }
})

test('ni pretiles ni vigas en la caja de la vía, una sola malla para los tres pisos', async () => {
  installRecordingDocument()
  const { buildJunction } = await import('../src/game/Junction.ts')
  const root = new THREE.Group()
  buildJunction(root, track)
  const mesh = root.children[0].children[0] as THREE.Mesh<THREE.BufferGeometry>
  assert.equal(mesh.parent!.children.length, 1)
  assert.equal(mesh.userData.semanticGroup, 'tokyo-junction')
  const g = mesh.geometry, index = g.index!, pos = g.getAttribute('position')
  assert.ok(index.count / 3 < 16000)
  const box = new THREE.Box3(new THREE.Vector3(-7, -.30, -16), new THREE.Vector3(7, 8.6, 16))
  const triangle = new THREE.Triangle()
  for (let i = 0; i < index.count; i += 3) {
    triangle.a.fromBufferAttribute(pos, index.getX(i))
    triangle.b.fromBufferAttribute(pos, index.getX(i + 1))
    triangle.c.fromBufferAttribute(pos, index.getX(i + 2))
    assert.ok(Number.isFinite(triangle.getArea()))
    assert.equal(box.intersectsTriangle(triangle), false, 'obstáculo en la vía ' + i / 3)
  }
})
