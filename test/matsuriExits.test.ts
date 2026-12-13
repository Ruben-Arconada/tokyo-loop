import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'
import { STALLS, TAKAYAMA } from '../src/game/matsuriLayout.ts'
import { family } from '../src/game/stationkit/market.ts'
import { planStationKit } from '../src/game/stationKitRecipe.ts'
import { recordStationKit } from '../src/game/stationShells.ts'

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
installRecordingDocument()
;(globalThis as { window?: unknown }).window = { location: { search: '' } }
const { Track } = await import('../src/game/Track.ts')
const { Passengers } = await import('../src/game/Passengers.ts')
const track = new Track()
const kit = recordStationKit(track, planStationKit([family])).map(r => ({ index: r.entry.index, pieces: r.rec.lod0 }))
const boxes = STALLS.map(s => s.bounds)

// Independently intersect each whole leg with the real stalls plus the walker's half-width.
const blocked = boxes.map(b => new THREE.Box3().setFromArray([...b.min, ...b.max]).expandByScalar(.2999))
function crosses(path: THREE.Vector2[], box: THREE.Box3) {
  const points = path.map(p => new THREE.Vector3(Math.abs(p.x), 2, p.y))
  return points.some((p, i) => {
    if (box.containsPoint(p)) return true
    if (!i) return false
    const a = points[i - 1]
    const hit = new THREE.Ray(a, p.clone().sub(a).normalize()).intersectBox(box, new THREE.Vector3())
    return hit && a.distanceTo(hit) <= a.distanceTo(p)
  })
}

test('Takayama: al bajar se evitan los puestos incluso sin rodeos, conservando el sorteo y la salida entre filas', () => {
  const p = new Passengers(new THREE.Scene(), track, new THREE.PerspectiveCamera(), false)
  const state = p as unknown as {
    walkers: { local: THREE.Vector2; waypoints: THREE.Vector2[]; delay: number; speed: number }[]
  }
  const routes = (station: number, festival: boolean, around: boolean, roll: number) => {
    Object.assign(p, { walkAroundOn: around })
    p.setPlatformObstacles(kit, festival ? [{ index: TAKAYAMA, boxes, avoidOnExit: true }] : [])
    const random = Math.random
    let dice = 0
    try {
      Math.random = () => { dice++; return roll }
      const train = around ? { track, progress: track.markerFor(station).tFraction } : undefined
      p.beginAlighting(station, 10, train)
      const timing = state.walkers.map(w => [w.delay, w.speed])
      // Run the deferred planner (including the step through the actual train doors).
      for (const w of state.walkers) w.delay = 0
      p.update(0, 0, { targetStation: station, distanceToTarget: 0, distanceBehind: 300, stopped: true, doorsOpen: 1, doorsClosing: false, speed01: 0 })
      return { dice, timing, paths: state.walkers.map(w => [w.local, ...w.waypoints]) }
    } finally {
      Math.random = random
    }
  }
  // Four metres forward from each door reaches each of the three rear counters.
  const before = routes(TAKAYAMA, false, false, .75)
  assert.equal(blocked.filter(b => before.paths.some(path => crosses(path, b))).length, 3)
  const after = routes(TAKAYAMA, true, false, .75)
  assert.equal(after.dice, before.dice)
  assert.deepEqual(after.timing, before.timing)
  for (const [i, path] of after.paths.entries()) {
    const original = before.paths[i]
    assert.deepEqual(path.slice(0, 2), original.slice(0, 2))
    if (!blocked.some(b => crosses(original, b))) assert.deepEqual(path, original)
  }
  for (const around of [false, true]) {
    // At 0 a rider crosses the soba stall and ends beyond it. At almost 1
    // the front door's walk reaches its limit, nearest the end counter.
    for (const roll of [0, .75, .99999]) {
      const { paths } = routes(TAKAYAMA, true, around, roll)
      assert.equal(paths.length, 10)
      for (const path of paths) for (const b of blocked) assert.ok(!crosses(path, b))
    }
    const next = TAKAYAMA + 1
    assert.deepEqual(routes(next, true, around, .75), routes(next, false, around, .75))
  }
  assert.deepEqual(routes(TAKAYAMA, false, false, .75), before)
})
