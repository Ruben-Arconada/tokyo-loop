import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { Track } from '../src/game/Track.ts'
import { WOODS, hillsAt, yoshinoRoofline } from '../src/game/mountainWoods.ts'
import { STATIONS } from '../src/data/stations.ts'

test('Yoshino keeps low roofs by the cherry walk without changing either neighbouring district', () => {
  const track = new Track()
  const roof = yoshinoRoofline(track)
  const index = STATIONS.findIndex(s => s.placeId === 'yoshino')
  const centre = track.markerFor(index).tFraction
  for (const other of [index - 1, index + 1]) assert.equal(roof(track.markerFor(other).tFraction, 54), 54)
  for (const metres of [-100, 0, 100]) {
    const t = centre + metres / track.getLength()
    assert.ok(roof(t, 54) < 11)
    assert.ok(roof(t, 30) < 9)
    assert.equal(roof(t, 6), 6)
    assert.ok(roof(t, 30) > roof(t, 18))
  }
})

test('Yoshino screens the distant towers with two wooded spurs without blocking the track', () => {
  const track = new Track()
  const origin = track.markerFor(STATIONS.findIndex(s => s.placeId === 'yoshino')).tFraction
  const forward = track.tangentAt(origin)
  const right = new Vector3(-forward.z, 0, forward.x).normalize()
  const { geo, near } = hillsAt(track, 'yoshino', [])
  geo.setDrawRange(0, near)
  const mesh = new Mesh(geo, new MeshBasicMaterial())
  for (const along of [-133, -5, 55]) {
    const eye = track.pointAt(origin + along / track.getLength())
    eye.y += 3
    // Two distant office fronts as surveyed from the stop, and the line
    // between them. Neighbouring skylines stay in place for other stations.
    for (const [x, y, z] of [[-120, 122, 648], [196, 74, 463], [0, 3, 380]]) {
      const direction = track.pointAt(origin).addScaledVector(right, x).addScaledVector(forward, z)
      direction.y += y
      direction.sub(eye)
      const hit = new Raycaster(eye, direction.clone().normalize(), 0, direction.length()).intersectObject(mesh)
      assert.equal(hit.length > 0, x !== 0, `from ${along} to ${x}`)
    }
  }
  geo.dispose()
  mesh.material.dispose()
})

test('each mountain ridge is clear of the orbit camera, finite and connected in both detail levels', () => {
  const track = new Track()
  for (const place of WOODS) {
    const { geo, near, far, season } = hillsAt(track, place, [])
    const index = geo.getIndex()!
    const p = geo.getAttribute('position')
    assert.ok(near / 3 < 8000 && far / 3 < 2500)
    assert.equal(index.count, near + far)
    assert.ok(index.array.every((v) => v < p.count))
    assert.ok(Number.isFinite(geo.boundingSphere!.radius))
    for (const field of Object.values(geo.attributes)) assert.ok(field.array.every(Number.isFinite))
    const marker = track.markerFor(STATIONS.findIndex((s) => s.placeId === place)).tFraction
    const centre = track.pointAt(marker)
    for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i) - centre.x, p.getZ(i) - centre.z) > 36)
    const paint = geo.getAttribute('color')
    const original = paint.array.slice()
    for (const s of ['summer', 'autumn', 'winter'] as const) {
      season(s)
      assert.ok(paint.array.every(Number.isFinite))
      assert.ok(paint.array.some((v, i) => original[i] !== v))
    }
    season('spring')
    assert.deepEqual(paint.array, original)
  }
})
