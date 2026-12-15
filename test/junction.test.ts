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
import { RailTubeCurve, Track } from '../src/game/Track.ts'
import {
  CUT, FLYOVER, VIADUCT, EXPRESS_PATH, PIERS, junctionFrame, junctionLift, junctionT, junctionTraffic,
} from '../src/game/junctionLayout.ts'

const track = new Track()
const inverse = junctionFrame(track).invert()

test('la placa de 250 y el cruce quedan en la cima entre Tokio y Sendai', () => {
  const start = STATIONS.findIndex(s => s.placeId === 'tokyo')
  const end = track.markerFor(start + 1).tFraction
  assert.equal(STATIONS[start + 1].placeId, 'sendai')
  assert.equal(junctionT(track), (track.markerFor(start).tFraction + end) / 2)
  assert.ok(track.pointAt(end - 250 / track.getLength()).applyMatrix4(inverse).z < CUT.centre - CUT.halfLength - 5)
  for (let d = -15; d <= 15; d++) {
    const t = junctionT(track) + d / track.getLength()
    const p = track.pointAt(t).applyMatrix4(inverse)
    assert.ok(Math.abs(p.x) < .2)
    assert.equal(p.y, VIADUCT.height)
    assert.equal(track.gradeYAt(t), 0)
    assert.ok(p.y - CUT.floor > 6 && FLYOVER.level - FLYOVER.girderDepth - p.y > 9)
  }
  assert.equal(track.pointAt(end - 250 / track.getLength()).y, VIADUCT.height)
  let islands = 0
  for (const p of PIERS) {
    assert.ok(Math.abs(p.x) > CUT.railHalf + 6)
    if (Math.abs(p.x) > CUT.halfWidth + 3.75 || Math.abs(p.z - CUT.centre) > CUT.halfLength + 3.75) continue
    assert.ok(Math.abs(p.z - CUT.centre) + 3.75 < CUT.median)
    islands++
  }
  assert.equal(islands, 2)
})

test('la calle sigue a ras de suelo y la pendiente de conducción coincide con la vía dibujada', () => {
  const street = new Track(track)
  const at = (d: number) => junctionT(track) + d / track.getLength()
  for (let d = -173; d <= 173; d++) {
    const t = at(d), p = track.pointAt(t), q = street.pointAt(t)
    assert.equal(q.y, 0)
    assert.equal(p.x, q.x)
    assert.equal(p.z, q.z)
    assert.equal(street.gradeYAt(t), 0)
    const tangent = track.tangentAt(t)
    const slope = (track.pointAt(at(d + .001)).y - track.pointAt(at(d - .001)).y) / .002
    const grade = track.gradeYAt(t)
    assert.ok(Math.abs(tangent.y - grade) < 1e-8)
    assert.ok(Math.abs(slope - grade / Math.sqrt(1 - grade ** 2)) < 1e-6)
    assert.ok(Math.abs(grade) < .083)
    if (Math.abs(d) > VIADUCT.halfSpan) assert.equal(p.y, 0)
    else if (Math.abs(d) < VIADUCT.summit) assert.equal(p.y, VIADUCT.height)
    else if (Math.abs(d) < VIADUCT.halfSpan && Math.abs(d) > VIADUCT.summit) assert.ok(grade * d < 0)
  }
  for (const [i] of STATIONS.entries()) {
    const t = track.markerFor(i).tFraction
    assert.deepEqual(track.pointAt(t), street.pointAt(t))
    assert.equal(track.gradeYAt(t), street.gradeYAt(t))
  }
})

test('la cabeza de ambos carriles sigue las transiciones con menos de 6 mm de error', () => {
  const segments = Math.ceil(track.getLength() / 12)
  for (const offset of [-.75, .75]) {
    const curve = new RailTubeCurve(track, offset, segments)
    assert.ok(curve.segments <= segments + 36)
    let samples = 0
    for (let i = 0; i < curve.segments; i++) {
      const t = (i + .5) / curve.segments
      const d = (curve.getUtoTmapping(t) - junctionT(track)) * track.getLength()
      if (Math.abs(d) > VIADUCT.halfSpan + 6) continue
      const mid = (curve.getPointAt(i / curve.segments).y + curve.getPointAt((i + 1) / curve.segments).y) / 2
      assert.ok(Math.abs(mid - curve.getPointAt(t).y) < .006)
      samples++
    }
    assert.ok(samples > 45)
  }
})

test('dos sentidos en cada piso, misma curva que el tablero y coches desfasados sin alcances', () => {
  const lanes = junctionTraffic(track)
  assert.equal(lanes.length * 4, 40)
  const upper = lanes.filter(lane => lane.path[0].y === FLYOVER.level)
  const lower = lanes.filter(lane => lane.path[0].y === CUT.floor)
  assert.equal(lower.length, 4)
  assert.equal(upper.length, 6)
  for (const lane of new Set(lanes.map(flow => flow.lane))) {
    const line = lanes.filter(flow => flow.lane === lane)
    assert.equal(line.length, line[0].path[0].y === CUT.floor ? 2 : 3)
    line.forEach((fleet, i) => {
      assert.equal(fleet.speed, line[0].speed)
      assert.ok(Math.abs(fleet.phase - line[0].phase - i / (2 * line.length)) < 1e-6)
    })
  }
  assert.equal(new Set(lanes.map(flow => flow.lane)).size, 4)
  for (const flow of upper) {
    assert.ok(flow.lane - .9 > .32 && flow.lane + .9 < FLYOVER.half - .5)
    assert.equal(flow.path.length, EXPRESS_PATH.length)
    flow.path.forEach((v, i) => assert.ok(v.clone().applyMatrix4(inverse).distanceTo(EXPRESS_PATH[i]) < 1e-6))
  }
  for (const flow of lower) {
    assert.ok(flow.lane - .95 > CUT.median + .28 && flow.lane + .95 < 11.74)
    for (const p of flow.path) {
      const v = p.clone().applyMatrix4(inverse)
      assert.ok(Math.abs(v.z - CUT.centre) < 1e-6)
      assert.ok(Math.abs(v.x) > CUT.halfWidth - 3 && Math.abs(v.x) < CUT.halfWidth)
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
  const box = new THREE.Box3(new THREE.Vector3(-7, VIADUCT.height - .30, -16), new THREE.Vector3(7, VIADUCT.height + 8.6, 16))
  const roads = [-1, 1].map(side => new THREE.Box3(
    new THREE.Vector3(-41, CUT.floor + .10, side * 8.2 - 3.1),
    new THREE.Vector3(41, CUT.floor + 3.5, side * 8.2 + 3.1),
  ))
  const triangle = new THREE.Triangle()
  for (let i = 0; i < index.count; i += 3) {
    triangle.a.fromBufferAttribute(pos, index.getX(i))
    triangle.b.fromBufferAttribute(pos, index.getX(i + 1))
    triangle.c.fromBufferAttribute(pos, index.getX(i + 2))
    assert.ok(Number.isFinite(triangle.getArea()))
    for (const road of roads) assert.ok(!road.intersectsTriangle(triangle), 'obstáculo en la avenida ' + i / 3)
    assert.equal(box.intersectsTriangle(triangle), false, 'obstáculo en la vía ' + i / 3)
  }
})

test('la luz de los tres pisos comparte el mapa de los letreros sin mezclarse con ellos', async () => {
  const canvases = installRecordingDocument()
  const { buildJunction } = await import('../src/game/Junction.ts')
  const { pavementLight } = await import('../src/game/junctionLight.ts')
  const root = new THREE.Group()
  buildJunction(root, track)
  const mesh = root.children[0].children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  const g = mesh.geometry, uv = g.getAttribute('uv'), index = g.index!
  assert.equal(canvases.filter(c => c.width === 512 && c.height === 256).length, 1)
  assert.equal(mesh.material.map!.image, canvases.find(c => c.width === 512 && c.height === 256))
  const tiles = new Set<number>()
  for (let i = 0; i < index.count; i += 3) {
    const light = uv.getX(index.getX(i)) < 0
    for (let j = 0; j < 3; j++) {
      const k = index.getX(i + j)
      const u = uv.getX(k), v = uv.getY(k)
      assert.equal(u < 0, light)
      assert.ok(Math.abs(u) <= 1 && v >= 0 && v <= 1)
      if (!light) continue
      assert.ok(-u * 512 > 350 && v < .34)
      tiles.add(-u * 512 > 470 ? 2 : -u * 512 > 436 ? 1 : 0)
    }
  }
  assert.equal(tiles.size, 3)
  assert.ok(pavementLight(6.82, 7.56)[1] > .95)
  assert.ok(pavementLight(0, 0)[0] < pavementLight(18, 8)[0])
  assert.deepEqual(pavementLight(14, 19.6), pavementLight(-14, -19.6))
})
