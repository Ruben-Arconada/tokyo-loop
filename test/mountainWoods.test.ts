import test from 'node:test'
import assert from 'node:assert/strict'
import { Track } from '../src/game/Track.ts'
import { WOODS, hillsAt } from '../src/game/mountainWoods.ts'
import { STATIONS } from '../src/data/stations.ts'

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
