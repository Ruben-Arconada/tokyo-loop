import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track } from '../src/game/Track.ts'
import { FUJI } from '../src/game/ridgeLayout.ts'
import { platformStops, poleFootXZ, streetCableRoute, utilityPoles, UTILITY_POLES } from '../src/game/poleLayout.ts'
import { quietJourneyReserved } from '../src/game/quietJourneyLayout.ts'
import { streetWireRuns, addStreetWireRun } from '../src/game/streetWires.ts'

const track = new Track()
const stops = platformStops(track)
const poles = streetCableRoute(utilityPoles(track, stops), t => quietJourneyReserved(track, t, 9, 22))
const free = () => false
const runs = streetWireRuns(track, poles, free)

test('local feeders use contiguous existing supports well clear of stations, quiet stretches and the cutting', () => {
  assert.equal(runs.length, 7)
  assert.deepEqual(streetWireRuns(track, poles, free), runs)
  for (const run of runs) {
    assert.ok(run.length >= 2 && run.length <= 6)
    for (const [j, i] of run.entries()) {
      if (j) assert.equal(i, run[j - 1] + 1)
      const pole = poles[i]
      assert.equal(pole.offset, UTILITY_POLES.offset)
      assert.ok(!pole.buried && !pole.blocked && !pole.relocated)
      for (const stop of stops) {
        const d = Math.abs(pole.t - stop.t)
        assert.ok(Math.min(d, 1 - d) * track.getLength() >= 85)
      }
    }
  }
})

test('a buried support or a building between two poles breaks the feeder instead of bridging the gap', () => {
  const [a, b] = runs[0]
  const hidden = poles.map((p, i) => i === b ? { ...p, buried: true } : p)
  assert.ok(!streetWireRuns(track, hidden, free).flat().includes(b))
  const u = poleFootXZ(track, poles[a]), v = poleFootXZ(track, poles[b])
  const blocked = (x: number, z: number, r: number) => Math.hypot(x - (u.x + v.x) / 2, z - (u.z + v.z) / 2) <= r
  assert.ok(!streetWireRuns(track, poles, blocked).some(r => r.includes(a) && r.includes(b)))
  assert.deepEqual(streetWireRuns(track, poles, free, { hit: () => ({ station: 'wall', index: 0 }) }), [])
})

test('both sagging conductors start and end at the porcelain pins, with a continuous electrical path', () => {
  const tops = poles.map(p => {
    const { x, z } = poleFootXZ(track, p)
    return new THREE.Vector3(x, 7.85, z)
  })
  for (const run of runs) {
    const wires: number[] = []
    const pins: THREE.Vector3[] = []
    const batch = {
      cylinder(frame: THREE.Matrix4, xyz: readonly [number, number, number], scale: readonly [number, number, number]) {
        if (xyz[1] > 0 && scale[1] > .2) pins.push(new THREE.Vector3(xyz[0], xyz[1] + scale[1] / 2, xyz[2]).applyMatrix4(frame))
      },
      box() {},
    }
    addStreetWireRun(batch, track, poles, run, tops, wires)
    const points = (i: number) => new THREE.Vector3().fromArray(wires, i * 3)
    assert.equal(wires.length, ((run.length - 1) * 2 * 8 + 10) * 6)
    for (let i = 0; i < (run.length - 1) * 2; i++) {
      const first = i * 16
      assert.ok(points(first).distanceTo(pins[i]) < 1e-6)
      assert.ok(points(first + 15).distanceTo(pins[i + 2]) < 1e-6)
      assert.ok(Math.abs(points(first).y - points(first + 7).y - 1.16) < 1e-6)
      const j = Math.floor(i / 2)
      const a = poles[run[j]].t, b = poles[run[j + 1]].t
      for (let k = 0; k <= 8; k++) {
        const point = points(first + Math.min(k * 2, 15))
        if (k > 0 && k < 8) assert.deepEqual(point, points(first + 2 * k - 1))
        const t = THREE.MathUtils.lerp(a, b, k / 8)
        const p = track.pointAt(t), dir = track.tangentAt(t)
        // The chord stays left of the railway even in curves. If Fuji is
        // ahead, its summit is on the other side of the windscreen.
        assert.ok((point.x - p.x) * dir.z - (point.z - p.z) * dir.x > 7)
        const fx = FUJI.x - p.x, fz = FUJI.z - p.z
        if (fx * dir.x + fz * dir.z > 0) assert.ok(fx * dir.z - fz * dir.x < 0)
      }
    }
  }
})
