import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { QUIET_JOURNEY as STRIP, quietJourneyAt, quietJourneyBackdrop, quietJourneyReserved } from '../src/game/quietJourneyLayout.ts'
import { Track } from '../src/game/Track.ts'

// The shared art kit also has extensionless imports for Vite.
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

const { QuietJourney } = await import('../src/game/QuietJourney.ts')
const { CAB_EYE_Y } = await import('../src/game/stopDiamond.ts')
const { findUnhazed } = await import('../src/game/atmosphere.ts')
const track = new Track()
const root = new THREE.Group()
const journey = new QuietJourney(root, track)
const parts = root.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>[]
const camera = new THREE.PerspectiveCamera(60, 2, .3, 2500)
const length = track.getLength()
function marker(id: string) {
  const marker = track.stationMarkers.find(m => m.id === id)
  assert.ok(marker, id)
  return marker
}

test('viajes tranquilos · la reserva y el paisaje comparten un tramo llano, sin pisar el andén', () => {
  for (const id of ['bamboo', 'forest-inn']) {
    const { index, tFraction: t } = marker(id)
    const span = quietJourneyAt(track, index)!
    assert.equal(span.kind, id)
    assert.equal(span.origin, t)
    assert.ok((t - track.markerFor(index - 1).tFraction) * length > 420)
    for (const d of [-53, -7, 7, 53]) {
      assert.ok(quietJourneyReserved(track, span.start, d))
      assert.ok(quietJourneyReserved(track, span.end + 1, d))
      assert.ok(quietJourneyReserved(track, span.end + 4 / length, d, 5))
      assert.ok(!quietJourneyReserved(track, t, d, 37))
    }
    assert.ok(quietJourneyBackdrop(track, t - 26 / length, -79, 10))
    assert.ok(quietJourneyBackdrop(track, t - 64 / length, 38, 12))
    assert.ok(!quietJourneyBackdrop(track, t + 25 / length, 60, 12))
    assert.ok(!quietJourneyReserved(track, span.start, 6))
    assert.ok(quietJourneyReserved(track, span.end, 57, 2))
    assert.ok(!quietJourneyReserved(track, span.end, 60, 4))
    for (let s = STRIP.start; s <= STRIP.end; s += 4) assert.equal(track.pointAt(t + s / length).y, 0)
  }
  assert.equal(quietJourneyAt(track, 1), undefined)
})

test('viajes tranquilos · la geometría fusionada deja libres vía, cableado y cámaras', () => {
  const pt = new THREE.Vector3(), tangent = new THREE.Vector3(), v = new THREE.Vector3()
  for (const p of parts) {
    const g = p.geometry, pos = g.getAttribute('position'), norm = g.getAttribute('normal')
    const origin = marker(p.name === 'quiet-bamboo' ? 'bamboo' : 'forest-inn').tFraction
    let min = Infinity, max = -Infinity, inner = Infinity, outer = 0, zeros = 0
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      let s: number = STRIP.inn
      // Closest point on the curved rail, not the station's tangent plane.
      for (let j = 0; j < 5; j++) {
        const t = origin + s / length
        track.tangentAt(t, tangent)
        s -= track.pointAt(t, pt).sub(v).dot(tangent)
      }
      const d = Math.abs(pt.z * tangent.x - pt.x * tangent.z)
      min = Math.min(min, s)
      max = Math.max(max, s)
      outer = Math.max(outer, d)
      if (v.y < 11) inner = Math.min(inner, d)
      if (pt.fromBufferAttribute(norm, i).length() < .9) zeros++
    }
    assert.ok(min >= STRIP.start && max <= STRIP.end)
    assert.ok(inner > 9.8 && outer <= STRIP.outer)
    assert.equal(zeros, 0)
    assert.ok(p.userData.seedTable.every(Number.isFinite))
  }
})

test('viajes tranquilos · dos niveles con índices compartidos, sin luz ni sombra añadida', () => {
  assert.deepEqual(parts.map(p => p.name), ['quiet-bamboo', 'quiet-forest-inn', 'quiet-ryokan'])
  assert.deepEqual(findUnhazed(root), [])
  let bytes = 0, triangles = 0, textures = 0
  for (const p of parts) {
    assert.ok(p.isMesh && !p.castShadow && !p.material.transparent)
    const g = p.geometry, index = g.index!, version = index.version
    if (p.material.map) {
      textures++
      assert.ok(p.material.map instanceof THREE.DataTexture)
      assert.equal(p.material.map.image.width * p.material.map.image.height, 1024)
    }
    bytes += index.array.byteLength
    for (const a of Object.values(g.attributes)) bytes += a.array.byteLength
    const center = g.boundingSphere!.center
    camera.position.copy(center).addScalar(1800)
    journey.beforeRender(camera, 720, 1)
    assert.ok(!p.visible)
    camera.position.copy(center)
    camera.position.y += 540
    journey.beforeRender(camera, 720, .5)
    assert.ok(p.visible)
    const far = g.drawRange.count
    camera.position.copy(center)
    journey.beforeRender(camera, 720, 0)
    const full = g.drawRange.count
    assert.ok(p.visible && far > 0 && far < full)
    assert.equal(index.version, version)
    assert.ok(full / 3 <= 21000 && far / 3 <= 5000)
    triangles += full / 3
  }
  assert.ok(bytes < 1_000_000 && triangles < 30000)
  assert.equal(textures, 1)
})

test('viajes tranquilos · repintado reversible y sin alterar las celosías de la posada', () => {
  const originals = parts.map(p => p.geometry.getAttribute('color').array.slice())
  journey.setSeason('winter')
  for (let i = 0; i < 2; i++) assert.notDeepEqual(parts[i].geometry.getAttribute('color').array, originals[i])
  assert.deepEqual(parts[2].geometry.getAttribute('color').array, originals[2])
  journey.setSeason('spring')
  parts.forEach((p, i) => assert.deepEqual(p.geometry.getAttribute('color').array, originals[i]))
})

test('viajes tranquilos · las ventanas se ven entre los cedros antes de pasar junto a la posada', () => {
  const t = marker('forest-inn').tFraction
  const windows = parts[2].geometry.getAttribute('aFx')
  const pos = parts[2].geometry.getAttribute('position')
  // Sample the upper room windows, away from the central mullion.
  // Nothing on the lamp-lit path can count as a visible window.
  const targets: THREE.Vector3[] = []
  const index = parts[2].geometry.index!
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < index.count; i += 3) {
    const j = index.getX(i)
    if (!windows.getX(j)) continue
    a.fromBufferAttribute(pos, j)
    b.fromBufferAttribute(pos, index.getX(i + 1))
    c.fromBufferAttribute(pos, index.getX(i + 2))
    const tri = new THREE.Triangle(a, b, c)
    if (Math.min(a.y, b.y, c.y) >= 4.8 && tri.getArea() > 1) targets.push(tri.getMidpoint(new THREE.Vector3()))
  }
  assert.ok(targets.length >= 14)
  const ray = new THREE.Raycaster()
  const direction = new THREE.Vector3()
  for (const distance of [-298, -266, -242, -221]) {
    track.pointAt(t + distance / length, camera.position)
    camera.position.y += CAB_EYE_Y
    journey.beforeRender(camera, 720, 1)
    let visible = 0
    for (const target of targets) {
      ray.set(camera.position, direction.subVectors(target, camera.position).normalize())
      const [hit] = ray.intersectObjects(parts.slice(1), false)
      if (hit?.object === parts[2] && hit.point.distanceTo(target) < .02) visible++
    }
    assert.ok(visible >= 6, 'paños de las celosías a ' + distance)
  }
})

test('viajes tranquilos · las dos siembras y la huella de la posada son reproducibles', () => {
  const other = new THREE.Group()
  new QuietJourney(other, track)
  const meshes = other.children as THREE.Mesh[]
  assert.deepEqual(meshes.map(m => m.userData.seedTable), parts.map(p => p.userData.seedTable))
  meshes.forEach((m, i) => {
    assert.deepEqual(m.geometry.getAttribute('position').array, parts[i].geometry.getAttribute('position').array)
    assert.deepEqual(m.geometry.index!.array, parts[i].geometry.index!.array)
  })
})
