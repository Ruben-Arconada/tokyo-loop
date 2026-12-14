import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'
import type { DoorPassage, StopTransfer } from '../src/game/thresholdWalk.ts'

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
const { stopPassages, creditCrossings } = await import('../src/game/thresholdWalk.ts')
const { PassengerFlow } = await import('../src/game/PassengerFlow.ts')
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

test('al cerrar cuenta el umbral del coche, aunque el viajero haya pasado la marca pintada', () => {
  const { p, state, tick } = platform()
  const s = 14
  p.setWaitingCounts(new Float64Array(STATIONS.length).fill(8))
  p.beginAlighting(s, 0, stop(s, 25.9))
  p.releaseQueue(s, 6.6, 8)
  const [walker] = state.walkers
  for (let i = 0; i < 198; i++) tick(s)
  assert.equal(p.throughDoors('boarding', 8), 0)
  p.endBoarding()
  assert.equal(walker.finishing, 'return')
  for (let i = 0; i < 600 && state.walkers.length; i++) tick(s, 0, true)
  assert.equal(walker.local.distanceTo(walker.slot!.home), 0)
  assert.equal(state.slots[walker.index].state, 'ambient')
})

test('cada grupo cuenta una vez al cruzar el umbral, incluso con un último grupo incompleto', () => {
  const { p, state, tick } = platform()
  const s = 14
  p.setWaitingCounts(new Float64Array(STATIONS.length).fill(21))
  p.beginAlighting(s, 3, stop(s, 12))
  for (const phase of ['alighting', 'boarding'] as const) {
    const boarding = phase === 'boarding'
    const planned = boarding ? 21 : 17
    if (boarding) p.releaseQueue(s, 10, planned)
    const groups = state.walkers.filter(w => Boolean(w.slot) === boarding)
    assert.equal(groups.length, 3)
    let clearing = false
    for (let i = 0; i < 450; i++) {
      tick(s, i < 60 ? .45 : 1)
      const crossed = groups.filter(w => {
        const depth = (w.passage.edge.x - w.local.x) * state.frames[s].side - w.passage.run
        return boarding ? depth >= 0 : depth <= 0
      }).length
      if (i < 60) assert.equal(crossed, 0)
      if (crossed === groups.length && p.clearingDoors()) clearing = true
      assert.equal(p.throughDoors(phase, planned), Math.floor(planned * crossed / groups.length))
    }
    assert.ok(clearing, 'tras cruzar el umbral todavía queda un paso antes del aviso de cierre')
    assert.equal(p.clearingDoors(), false)
    assert.equal(p.throughDoors(phase, planned), planned)
  }
  p.endBoarding()
  assert.equal(p.throughDoors('alighting', 17), 0)
  assert.equal(p.throughDoors('boarding', 21), 0)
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

test('cierre voluntario con el tren lleno: cada grupo que cruzó cuenta entero una sola vez', t => {
  t.mock.method(Math, 'random', () => .5)
  const station = 14
  for (const cut of ['alighting', 'boarding']) {
    const { p, state, tick } = platform()
    const flow = new PassengerFlow()
    flow.waiting[station] = flow.onboard = 320
    ;(flow as unknown as { destinations: Float64Array }).destinations[station] = 320
    const tr: StopTransfer = { station, phase: 'alighting', alightLeft: 320, alighted: 0, boardLeft: 320, boarded: 0 }
    p.setWaitingCounts(flow.waiting)
    p.beginAlighting(station, 10, stop(station, -5.09))
    for (let frame = 0; frame < 500; frame++) {
      tick(station)
      const phase = tr.phase
      if (phase !== 'alighting' && phase !== 'boarding') break
      const crossed = p.throughDoors(phase, 320)
      creditCrossings(tr, flow, crossed)
      if (phase === 'alighting' && tr.phase === 'boarding') p.releaseQueue(station, 14, tr.boardLeft)
      if (phase !== cut || crossed === 0) continue
      assert.ok(crossed < 320)
      assert.equal(creditCrossings(tr, flow, crossed), false)
      assert.equal(tr.alighted, phase === 'alighting' ? crossed : 320)
      assert.equal(tr.boarded, phase === 'boarding' ? crossed : 0)
      break
    }
    assert.equal(tr.phase, cut)
    assert.ok(cut === 'alighting' ? tr.alighted > 0 : tr.boarded > 0)
    p.endBoarding()
    for (let i = 1; i <= 600 && state.walkers.length; i++) tick(station, Math.max(0, 1 - i / 42), i < 42)
    assert.equal(state.walkers.length, 0)
    assert.equal(flow.onboard, 320 - tr.alighted + tr.boarded)
    assert.equal(flow.waiting[station], tr.boardLeft)
    assert.equal(flow.wantOff(station), tr.alightLeft)
    assert.equal(tr.alightLeft + tr.boardLeft, 640 - tr.alighted - tr.boarded)
  }
})

test('a 4 y 6 FPS hay tiempo de bajar y subir antes del cierre automático en el extremo del andén', t => {
  t.mock.method(Math, 'random', () => .999)
  const station = 3
  const dwell = 5.5 + 2 / 40 * 5.5
  const deadline = dwell + 9.5
  for (const hz of [4, 6, 30, 60]) {
    const { p } = platform()
    p.setWaitingCounts(new Float64Array(STATIONS.length).fill(1))
    p.beginAlighting(station, 1, stop(station, 25.9))
    let released = false
    // Physics can force a close at the start of the next rendered frame.
    for (let frame = 1; frame / hz < deadline; frame++) {
      const time = frame / hz
      p.update(1 / hz, 0, {
        targetStation: station, distanceToTarget: 0, distanceBehind: 300, stopped: true,
        doorsOpen: Math.min(1, time / 1.4), doorsClosing: false, speed01: 0, hour: 12,
      })
      if (!released && p.throughDoors('alighting', 1)) {
        p.releaseQueue(station, dwell - time, 1)
        released = true
      }
    }
    assert.equal(p.throughDoors('boarding', 1), 1, hz + ' FPS')
    assert.equal(p.clearingDoors(), false, hz + ' FPS')
  }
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
      if (phase === 'enter' && p.throughDoors('boarding', 8) === 8) break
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

test('los estribos se apoyan en el coche y en la losa solo en las puertas útiles de las 30 estaciones', () => {
  const { p, state } = platform()
  const consist = new TrainConsist(new THREE.Scene(), track)
  consist.prepareFootboards()
  const { footboards } = consist as unknown as { footboards: THREE.InstancedMesh }
  assert.equal(footboards.visible, false)
  assert.equal(footboards.castShadow, false)
  assert.equal(Array.isArray(footboards.material), false)
  const m = new THREE.Matrix4()
  consist.setVisible(true)
  for (const [s, { matrix, side }] of state.frames.entries()) {
    const local = matrix.clone().invert()
    for (const error of [-26, -5.19, 0, 5.09, 26]) {
      const train = stop(s, error)
      const mask = p.beginAlighting(s, 0, train)
      consist.setBoardingPlatform(p.platformMatrix(s), mask)
      const expected = new Set(DOOR_ZS.filter((_, i) => mask & (1 << i)))
      const update = (open: number) => consist.update(train.progress, open, STATIONS[s].doorSide, 0)
      update(1)
      assert.ok(footboards.visible)
      assert.equal(footboards.count, expected.size)
      for (let i = 0; i < footboards.count; i++) {
        footboards.getMatrixAt(i, m)
        const anchor = new THREE.Vector3().applyMatrix4(m)
        const door = [...expected].find(z => {
          const car = CAR_OFFSETS.findIndex(c => Math.abs(z - c) < 9.2)
          const start = anchor.clone().applyMatrix4(consist.carMatrix(car).clone().invert())
          return Math.abs(start.z - z + CAR_OFFSETS[car]) < .002 && Math.abs(start.y - FLOOR_Y) < .02
            && start.x * side < HALF_W - .125 && start.x * side > HALF_W - .2
        })
        assert.notEqual(door, undefined)
        expected.delete(door!)
        for (const edge of [-.735, .735]) {
          const landing = new THREE.Vector3(1, 0, edge).applyMatrix4(m).applyMatrix4(local)
          assert.ok(landing.x * side >= PLATFORM_GEOM.inner)
          assert.ok(Math.abs(landing.y - PLATFORM_GEOM.top) < .045)
          assert.ok(Math.abs(landing.z) < PLATFORM_GEOM.len / 2)
        }
      }
      const full = Array.from(footboards.instanceMatrix.array)
      p.endBoarding()
      update(.25)
      assert.deepEqual(Array.from(footboards.instanceMatrix.array), full)
      update(.125)
      assert.ok(footboards.visible)
      assert.notDeepEqual(Array.from(footboards.instanceMatrix.array), full)
      update(0)
      assert.equal(footboards.visible, false)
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

test('sin vano frente al andén no se crea un recorrido ficticio, ni admite pasajeros un tren lleno', () => {
  const { p, state } = platform()
  const station = 2
  assert.equal(p.beginAlighting(station, 8, stop(station, 100)), 0)
  p.releaseQueue(station, 10)
  assert.equal(state.walkers.length, 0)
  assert.ok(p.beginAlighting(station, 0, stop(station, 0)) > 0)
  p.releaseQueue(station, 10, 0)
  assert.equal(state.walkers.length, 0)
  p.beginAlighting(station, 0, stop(station, 26))
  p.releaseQueue(station, 10, 1)
  assert.equal(state.walkers.length, 1)
  const [lastPlace] = state.walkers
  assert.ok(lastPlace.slot!.home.distanceTo(lastPlace.passage.edge) < 5)
  p.endBoarding(true)
  p.setWaitingCounts(new Float64Array(STATIONS.length).fill(1))
  p.beginAlighting(station, 0, stop(station, 0))
  p.releaseQueue(station, 10, 1)
  assert.equal(state.walkers.length, 1)
})

test('parada desplazada · bajada y subida cruzan por turnos las puertas abiertas del lado correcto', () => {
  // Follow the GPU foot anchors in car space, independently of the
  // waypoints and their platform coordinates. Release the queue early
  // deliberately, while several alighters still own the same vestibule.
  for (const [s, error] of [[10, -25.9], [14, -5.09], [28, 5.09], [9, -5.19], [1, 26]]) {
    const { p, state, tick } = platform()
    const train = stop(s, error)
    const { side } = state.frames[s]
    const mask = p.beginAlighting(s, 10, train)
    const doors = DOOR_ZS.map(z => {
      const car = CAR_OFFSETS.findIndex(c => Math.abs(z - c) < 9.2)
      const pose = new THREE.Matrix4()
      placeCar(track, train.progress, car, pose)
      return { local: pose.invert(), z: z - CAR_OFFSETS[car] }
    })
    for (const w of state.walkers) {
      assert.equal(w.local.distanceTo(w.passage.inside), 0)
      assert.ok(mask & (1 << w.passage.doorIndex))
    }
    p.releaseQueue(s, 24)
    const entered = new Set<number>(), exited = new Set<number>()
    const point = new THREE.Vector3()
    for (let frame = 0; frame < 900 && state.walkers.length; frame++) {
      const open = frame < 60 ? .45 : 1
      tick(s, open)
      let occupied = 0
      for (const w of state.walkers) {
        const index = w.passage.doorIndex
        assert.ok(mask & (1 << index))
        if (state.aData.getY(w.index) === 2) continue
        point.fromBufferAttribute(state.aOffset, w.index).applyMatrix4(doors[index].local)
        const lateral = point.x * side
        assert.ok(lateral > 0)
        if (Math.abs(lateral - HALF_W) > .4) continue
        assert.equal(open, 1)
        assert.ok(Math.abs(point.z - doors[index].z) < .02)
        assert.equal(occupied & (1 << index), 0, 'un solo paso por vano')
        occupied |= 1 << index
        if (w.slot) entered.add(w.index)
        else exited.add(w.index)
      }
    }
    assert.equal(exited.size, 10)
    assert.equal(entered.size, 18)
    assert.equal(state.walkers.length, 0)
  }
})

test('si empieza a cerrar antes de llegar al umbral, quien iba a bajar vuelve al interior', () => {
  const { p, state, tick } = platform()
  const station = 9
  p.beginAlighting(station, 1, stop(station, -5.19))
  const [w] = state.walkers
  for (let frame = 0; frame < 60 && state.aData.getY(w.index) === 2; frame++) tick(station)
  assert.equal(state.aData.getY(w.index), 1)
  p.endBoarding()
  assert.equal(w.finishing, 'return')
  for (let i = 1; i <= 42; i++) {
    tick(station, 1 - i / 42, true)
    assert.ok(Math.abs(w.local.x) < Math.abs(w.passage.edge.x) - w.passage.run)
  }
  assert.equal(state.aData.getY(w.index), 2)
  assert.equal(state.walkers.length, 0)
})
