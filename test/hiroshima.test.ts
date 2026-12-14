import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { Track, groundHeightAt } from '../src/game/Track.ts'
import { HIROSHIMA_INDEX, TRAM, tramPosition, tramTrack } from '../src/game/hiroshimaLayout.ts'
import { PLOTS } from '../src/game/placePlots.ts'
import { showaRoads } from '../src/game/showaRoads.ts'

const track = new Track()
const { frame, rails, length } = tramTrack(track)
const poleExtent = 1.64

test('JL15 tram stays on level ground in the lots reserved beside the avenue', () => {
  const marker = track.markerFor(HIROSHIMA_INDEX)
  const inverse = frame.clone().invert()
  const p = new Vector3()
  for (let j = 0; j <= 120; j++) {
    for (const x of [-poleExtent, 1.52]) {
      p.set(x, 0, length * j / 120).applyMatrix4(rails)
      const t = marker.tFraction + (TRAM.z + TRAM.dz * j / 120) / track.getLength()
      assert.ok(Math.abs(p.y - groundHeightAt(track.pointAt(t).y, TRAM.x)) < .01)
      p.applyMatrix4(inverse)
      assert.ok(PLOTS.hiroshima!.some(([a,b,z0,z1,h]) =>
        p.x >= a && p.x <= b && p.z >= z0 && p.z <= z1 && h >= TRAM.contact))
    }
  }
})

test('JL15 tram poles clear the real kerbs and portals on the curved road', () => {
  const road = showaRoads(track, new Scene()).find(r => r.id === 'hiroshima')!
  const pos = road.geometry.getAttribute('position')
  const inverse = rails.clone().invert()
  const p = new Vector3()
  let gap = Infinity
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(inverse)
    if (p.z >= 0 && p.z <= length) gap = Math.min(gap, -p.x - poleExtent)
  }
  assert.ok(Number.isFinite(gap) && gap > .1, 'lateral clearance ' + gap)
})

test('JL15 double-ended tram stops for four seconds, reverses and never jumps', () => {
  const turn = TRAM.lengthOfTurn
  const stop = TRAM.dwell * .5
  const at = (seconds: number) => tramPosition(seconds, length)
  assert.equal(at(0), at(stop))
  assert.equal(at(turn - stop), at(turn + stop))
  assert.equal(at(2 * turn - stop), at(0))
  assert.ok(at(turn) - at(0) > length * .8)
  const rate = 60
  let v = 0
  for (let i = 1; i <= 2 * turn * rate; i++) {
    const t = i / rate, z = at(t)
    const speed = rate * (z - at(t - 1 / rate))
    assert.ok(Math.min(z, length - z) >= TRAM.length / 2 + 2)
    assert.ok(t <= turn ? speed >= 0 : speed <= 0)
    assert.ok(Math.abs(speed) < 9 && Math.abs(speed - v) * rate < 3)
    v = speed
  }
})
