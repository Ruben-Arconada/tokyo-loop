import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'
import type { DoorPassage } from '../src/game/thresholdWalk.ts'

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
const { STATIONS } = await import('../src/data/stations.ts')
const { PLATFORM_GEOM } = await import('../src/game/platformGeom.ts')
const { TrainConsist, CAR_OFFSETS, HALF_W, FLOOR_Y, DOOR_ZS, placeCar } = await import('../src/game/TrainConsist.ts')
const { stopPassages } = await import('../src/game/thresholdWalk.ts')
const { Passengers } = await import('../src/game/Passengers.ts')
const track = new Track()
const stop = (s: number, error: number) => ({ track, progress: track.markerFor(s).tFraction + error / track.getLength() })

function platform() {
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 5000, 0)
  camera.lookAt(0, 6000, 1)
  camera.updateMatrixWorld()
  const p = new Passengers(new THREE.Scene(), track, camera, false)
  p.setWaitingCounts(new Float64Array(STATIONS.length).fill(200))
  const state = p as unknown as {
    frames: { side: number; matrix: THREE.Matrix4 }[]
    slots: { station: number; state: string }[]
    walkers: {
      index: number; passage: DoorPassage; delay: number; speed: number
      slot?: { home: THREE.Vector2 }; local: THREE.Vector2; finishing?: string
    }[]
    aOffset: THREE.InstancedBufferAttribute
    aData: THREE.InstancedBufferAttribute
  }
  const tick = (s: number, doorsOpen = 1, doorsClosing = false) => p.update(1 / 30, 0, {
    targetStation: s, distanceToTarget: 0, distanceBehind: 300, stopped: true,
    doorsOpen, doorsClosing, speed01: 0, hour: 12,
  })
  return { p, state, tick }
}

test('desvío de parada y pendiente: cada fila cruza el centro de una puerta frente al andén', () => {
  const { state } = platform()
  for (const [s, { matrix, side }] of state.frames.entries()) {
    for (const error of [-26, -7, -4.65, -2, 0, 2, 4.65, 7, 26]) {
      const train = stop(s, error)
      const { passages } = stopPassages(train, matrix, side)
      const actual = CAR_OFFSETS.flatMap((_, i) => {
        const car = new THREE.Matrix4()
        placeCar(track, train.progress, i, car)
        return [-4.6, 4.6].map(z => new THREE.Vector3(side * HALF_W, FLOOR_Y, z).applyMatrix4(car))
      })
      assert.equal(passages.length, DOOR_ZS.length)
      if (Math.abs(error) <= 4.65) assert.equal(new Set(passages).size, DOOR_ZS.length)
      for (const { edge, inside, run, rise } of passages) {
        assert.ok(Math.abs(edge.y) < PLATFORM_GEOM.len / 2)
        assert.ok(run > 0.3 && (edge.x - inside.x) * side > run + 0.8)
        const through = edge.clone().lerp(inside, run / Math.abs(edge.x - inside.x))
        const at = new THREE.Vector3(through.x, PLATFORM_GEOM.top + rise, through.y).applyMatrix4(matrix)
        assert.ok(actual.some(door => door.distanceTo(at) < 1e-5), STATIONS[s].placeId)
      }
    }
  }
})

test('las posiciones enviadas a la GPU cruzan el umbral en ambos sentidos, nunca con la puerta cerrada', () => {
  const { p, state, tick } = platform()
  const s = 3
  const { side, matrix } = state.frames[s]
  const local = matrix.clone().invert()
  p.beginAlighting(s, 6, stop(s, 2.5))
  for (let i = 0; i < 40; i++) tick(s, 0)
  assert.equal(state.walkers.length, 6)
  for (const w of state.walkers) assert.equal(state.aData.getY(w.index), 2)
  const inside = new Set<number>()
  const outside = new Set<number>()
  for (let i = 0; i < 400; i++) {
    if (i === 180) p.releaseQueue(s, 8)
    tick(s)
    for (const w of state.walkers) {
      if (state.aData.getY(w.index) === 2) continue
      const v = new THREE.Vector3().fromBufferAttribute(state.aOffset, w.index).applyMatrix4(local)
      const { edge, run } = w.passage
      if ((edge.x - v.x) * side > run + 0.2) inside.add(w.index)
      if (v.x * side > PLATFORM_GEOM.inner + 1) outside.add(w.index)
    }
  }
  assert.equal(inside.size, 6 + 18)
  assert.deepEqual(inside, outside)
  assert.equal(state.walkers.length, 0)
})

test('un cierre prematuro conserva los mismos viajeros a bordo que el recorrido anterior', () => {
  const compare = (extended: boolean) => {
    const random = Math.random
    try {
      Math.random = () => 0.42
      const { p, state, tick } = platform()
      p.beginAlighting(1, 0, extended ? stop(1, -3) : undefined)
      p.releaseQueue(1, 8)
      for (let i = 0; i < 45; i++) tick(1)
      p.endBoarding()
      return state.slots.filter(slot => slot.station === 1).map(slot => slot.state)
    } finally {
      Math.random = random
    }
  }
  const before = compare(false)
  assert.ok(before.includes('boarded') && before.includes('ambient'))
  assert.deepEqual(compare(true), before)
})

test('si un coche queda fuera del andén, quienes comparten puerta salen por turnos', () => {
  const { p, state } = platform()
  p.beginAlighting(1, 10, stop(1, -26))
  const last = new Map<DoorPassage, number>()
  for (const { passage, delay } of state.walkers) {
    const previous = last.get(passage)
    if (previous !== undefined) assert.ok(delay - previous >= 0.6)
    last.set(passage, delay)
  }
  assert.ok(last.size > 0 && last.size < DOOR_ZS.length)
})

test('cierre al terminar el contador: el último viajero ya ha cruzado aunque paremos desplazados', () => {
  // First/last in the queue, a whole dwell and one shortened by 36 alighters.
  for (const [error, seconds] of [[8, 6.6], [4.6, 4.7]]) {
    const { p, state, tick } = platform()
    p.setWaitingCounts(new Float64Array(STATIONS.length).fill(8))
    p.beginAlighting(1, 0, stop(1, error))
    p.releaseQueue(1, seconds)
    const [walker] = state.walkers
    assert.ok(walker.speed <= 1.5 * 1.12 * 1.45)
    let through = false
    for (let frame = 1; frame <= Math.ceil(seconds * 30); frame++) {
      tick(1, error === 8 ? Math.min(1, frame / 42) : 1)
      const { edge, run } = walker.passage
      if (Math.abs(walker.local.x) < Math.abs(edge.x) - run - 0.2) through = true
    }
    assert.ok(through)
    assert.equal(state.walkers.length, 0)
    p.endBoarding()
    assert.equal(state.slots[walker.index].state, 'boarded')
  }
})

test('cierre en pleno paso: sigue hacia la salida, termina de entrar o vuelve a su puesto sin saltos', () => {
  for (const phase of ['exit', 'enter', 'return']) {
    const { p, state, tick } = platform()
    p.setWaitingCounts(new Float64Array(STATIONS.length).fill(8))
    p.beginAlighting(1, phase === 'exit' ? 1 : 0, stop(1, 2))
    if (phase !== 'exit') p.releaseQueue(1, 10)
    const [w] = state.walkers
    for (let frame = 0; frame < 250; frame++) {
      tick(1)
      if (phase === 'enter' && w.local.distanceTo(w.passage.inside) < 1.25) break
      if (phase === 'return' && Math.abs(w.local.x) < 4) break
      if (phase === 'exit' && Math.abs(w.local.x) > 4) break
    }
    const pos = () => new THREE.Vector3().fromBufferAttribute(state.aOffset, w.index)
    let previous = pos()
    p.endBoarding()
    assert.equal(w.finishing, phase === 'return' ? 'return' : 'clear')
    assert.equal(state.aData.getY(w.index), 1)
    assert.ok(pos().equals(previous))
    let frames = 0
    while (state.walkers.length && frames < 450) {
      frames++
      tick(1, Math.max(0, 1 - frames / 42), frames < 42)
      const current = pos()
      assert.ok(current.distanceTo(previous) < 0.09)
      previous = current
    }
    assert.equal(state.walkers.length, 0)
    if (phase === 'return') {
      assert.equal(state.aData.getY(w.index), 0)
      assert.ok(w.local.equals(w.slot!.home))
    } else {
      assert.equal(state.aData.getY(w.index), 2)
      if (phase === 'enter') assert.ok(frames < 21)
      else assert.ok(frames > 42)
    }
  }
})

test('puertas selectivas · ni una hoja ni su cristal se abren fuera del andén, incluso al cerrar', () => {
  const { p, state } = platform()
  const consist = new TrainConsist(new THREE.Scene(), track, true, false, false, false)
  consist.setVisible(true)
  const meshes = consist as unknown as {
    leaves: THREE.InstancedMesh
    doorGlass: THREE.InstancedMesh
    leafDefs: { z: number; side: number }[]
  }
  const m = new THREE.Matrix4()
  for (const [s, { matrix, side }] of state.frames.entries()) {
    for (const error of [-26, -15, 0, 15, 26]) {
      const train = stop(s, error)
      consist.platformDoors = p.beginAlighting(s, 0, train)
      const doorSide = STATIONS[s].doorSide
      const valid = DOOR_ZS.map(z => {
        const car = CAR_OFFSETS.findIndex(center => Math.abs(z - center) < 9.2)
        const pose = new THREE.Matrix4()
        placeCar(track, train.progress, car, pose)
        const sill = new THREE.Vector3(side * HALF_W, FLOOR_Y, z - CAR_OFFSETS[car])
          .applyMatrix4(pose).applyMatrix4(matrix.clone().invert())
        return Math.abs(sill.z) <= PLATFORM_GEOM.len / 2 - 1
      })
      assert.ok(valid.some(Boolean))
      if (Math.abs(error) === 26) assert.ok(valid.includes(false))
      consist.update(train.progress, 0, doorSide, 0)
      const surfaces = [meshes.leaves, meshes.doorGlass]
      const shut = surfaces.map(mesh => Array.from(mesh.instanceMatrix.array))
      p.endBoarding()
      for (const amount of [1, 0.45, 0]) {
        consist.update(train.progress, amount, doorSide, 0)
        for (const [n, mesh] of surfaces.entries()) {
          for (const [i, leaf] of meshes.leafDefs.entries()) {
            mesh.getMatrixAt(i, m)
            const moved = [12, 13, 14].some(j => Math.abs(m.elements[j] - shut[n][i * 16 + j]) > 0.01)
            const shouldOpen = amount > 0 && leaf.side === side && valid[DOOR_ZS.indexOf(leaf.z)]
            assert.equal(moved, shouldOpen, STATIONS[s].placeId + ' ' + error + ' / ' + leaf.z)
          }
        }
      }
    }
  }
})
