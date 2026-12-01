import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { Track, groundHeightAt } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { worldStream } from '../src/game/Rng.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { PARCEL, PARCEL_CROSSINGS, parcelAt } from '../src/game/terrainArt.ts'
import { AmbienceTrack } from '../src/game/zoneAmbience.ts'
import { KANBAN_APPROACH_BOX } from '../src/game/facadeLayout.ts'
import {
  ObstacleGrid,
  STREET,
  STREET_WALK_SPEED,
  StreetLife,
  BOARD_SIGHT,
  STREET_UNWALKABLE,
  inBoardSightline,
  planStreetSpots,
  streetGroundWalkable,
  streetDensity,
  zoneOfT,
  type StreetFrame,
  type StreetSink,
} from '../src/game/streetLife.ts'
import { HybridPassengers021 } from '../src/game/HybridPassengers021.ts'
import { enforceHybridArtBudget } from '../src/game/art021Contract.ts'

// ————————————————————————————————————————————————————————————————
// The street that is lived in (D5-4, `?street`). What the acta's conditions
// ask of the pedestrians, on the real ring: nowhere near the rails, the
// platforms, the stations' volume or the level crossing; feet on the ground;
// a stride that matches the drawn walk; nobody appearing or leaving in view;
// no two neighbours in step; bounded writes and no allocation per frame; and
// never a figure of the 3D kit.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(here, '..', 'src', 'game', 'streetLife.ts'), 'utf8')
const track = new Track()
const L = track.getLength()
const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)

/** The approach boards as Scenery places them (500 / 250 / 100 before each marker, on the driver's left), in facadeShader's layout. */
function approachBoards(): { x: number; y: number; z: number; w: number }[] {
  const out: { x: number; y: number; z: number; w: number }[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let s = 0; s < STATIONS.length; s++) {
    const prev = markers[(s - 1 + STATIONS.length) % STATIONS.length]
    const gap = ((((markers[s] - prev) % 1) + 1) % 1) * L
    for (const d of [500, 250, 100]) {
      if (d > gap - 70) continue
      const t = markers[s] - d / L
      if (track.trenchDepthAt(t) > 0.5) continue
      track.pointAt(t, p)
      track.tangentAt(t, tg)
      const l = Math.hypot(tg.x, tg.z)
      out.push({ x: p.x, y: p.z, z: tg.x / l, w: tg.z / l })
    }
  }
  return out
}
const boards = approachBoards()

// A wall of boxes standing on the ground down one stretch, to prove the
// obstacle grid keeps people out of what stands there (and lets them walk
// under what hangs above their heads).
function testObstacles(): { grid: ObstacleGrid; wallT: [number, number] } {
  const s = STATIONS.findIndex((st) => st.id === 'nagoya')
  const t0 = markers[s] - 220 / L
  const t1 = markers[s] - 120 / L
  const meshes: THREE.Mesh[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let t = t0; t < t1; t += 2 / L) {
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    // Right side, 9–10 u out: a box taller than a person (a body inside it touches none of its walls).
    // Left side, the same distance: a sign plate hanging from 2.5 to 5 u (walk under it).
    for (const side of [1, -1] as const) {
      const lat = 9.5
      const x = p.x - tg.z * side * lat
      const z = p.z + tg.x * side * lat
      const g = groundHeightAt(p.y, lat)
      const piece = side > 0 ? new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.5, 1.2)) : new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.5))
      piece.position.set(x, g + (side > 0 ? 1.25 : 3.75), z)
      meshes.push(piece)
    }
  }
  return { grid: new ObstacleGrid(meshes, () => true), wallT: [t0, t1] }
}
const { grid, wallT } = testObstacles()
let draws = 0
const stream = worldStream('street-life')
// The ground as Game asks it: terrainArt.parcelAt with the district's mineral at the spot's t (the shader's twin).
const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
const familyAt = (x: number, z: number, t: number, lateral: number) => parcelAt(x, z, ambience.sample(t).groundMineral.w, lateral, t * L)
const paved = (x: number, z: number, t: number, lateral: number) => streetGroundWalkable(x, z, lateral, (qx, qz, ql) => familyAt(qx, qz, t, ql))
const spots = planStreetSpots(track, { blocked: (x, z, y, r) => grid.blocked(x, z, y, r), crossings: PARCEL_CROSSINGS, boards, paved }, () => (draws++, stream()))

test('D5-4 los dados de la calle: dos por candidato, pase lo que pase con él', () => {
  const perLane = Math.floor(L / STREET.pitch)
  assert.equal(draws, perLane * STREET.lanes.length * 2 * 2)
  assert.ok(spots.count > 1000, `${spots.count} sitios`)
  assert.ok(spots.runCount > 100)
})

test('D5-4 [lectura ferroviaria] ninguna plaza en el gálibo, el andén, el volumen de estación, el paso a nivel ni tras un cartel', () => {
  let violations = 0
  for (let i = 0; i < spots.count; i++) {
    const lat = Math.abs(spots.lateral[i])
    // > 4 u from the outer rail (the rails are ±0.53; everything here is past the 7.0 fence).
    if (lat - 0.6 < 4 || lat < STREET.innerMin) violations++
    const t = spots.t[i]
    for (const m of markers) {
      let d = t - m
      d -= Math.round(d)
      // The 70 m platform and its station volume, on BOTH sides (PLATFORM_GEOM and the cameras round it).
      if (Math.abs(d) * L < PLATFORM_GEOM.len / 2 + 3) violations++
    }
    for (const [cx, cz] of PARCEL_CROSSINGS) if (Math.hypot(spots.x[i] - cx, spots.z[i] - cz) < PARCEL.crossingClear + STREET.bodyR) violations++
    if (inBoardSightline(boards, spots.x[i], spots.z[i], STREET.bodyR)) violations++
  }
  assert.equal(violations, 0)
  // The box the loud signs keep out of, in the same layout: the twin is the shader's (the 袖看板 keep it, the people the board's sightline).
  assert.equal(KANBAN_APPROACH_BOX.ahead, 72)
})

test('D5-4 [lectura ferroviaria] el cartel de aproximación se lee: nadie en su rectángulo ampliado visto desde la cabina, a la distancia de lectura', () => {
  const B = BOARD_SIGHT
  const bd = boards[10]
  // Frame of the board: along the line and toward its side (the driver's left).
  const at = (a: number, l: number) => ({ x: bd.x + bd.z * a + bd.w * l, z: bd.y + bd.w * a - bd.z * l })
  // Right behind the board, in its line: refused. Beside the line on the other side, or far past it: the street.
  for (const [a, l, want] of [[6, 8.5, true], [-4, 7.5, true], [20, 11, true], [90, 9.5, false], [30, -9.5, false], [5, 30, false]] as const) {
    const q = at(a, l)
    assert.equal(inBoardSightline([bd], q.x, q.z, STREET.bodyR), want, `a=${a} l=${l}`)
  }
  // The rectangle it protects: the plate grown by half itself, from the eye distances the driver reads it at.
  assert.ok(B.eyes[0] >= 10 && B.eyes[B.eyes.length - 1] <= 36 && B.grow === 0.5)
})

test('D5-4 [acabado] nadie en un 畑 ni en un arrozal: el suelo que pinta parcelAt, el mismo que ve el sombreador', () => {
  let bad = 0
  for (let i = 0; i < spots.count; i++) {
    const p = familyAt(spots.x[i], spots.z[i], spots.t[i], spots.lateral[i])
    if (p.strength >= 0.5 && STREET_UNWALKABLE.includes(p.family)) bad++
  }
  assert.equal(bad, 0)
  assert.ok(spots.refused.surface > 100, `${spots.refused.surface} rechazos por suelo`)
  assert.deepEqual([...STREET_UNWALKABLE].sort(), ['field', 'paddy'])
})

test('D5-4 [acabado] lo que está en pie aparta a la gente; lo que cuelga por encima de la cabeza, no', () => {
  const [t0, t1] = wallT
  let right = 0
  let left = 0
  for (let i = 0; i < spots.count; i++) {
    // Clear of the wall's two ends, where a body may stand beside the last box.
    if (spots.t[i] < t0 + 3 / L || spots.t[i] > t1 - 3 / L) continue
    if (Math.abs(Math.abs(spots.lateral[i]) - 9.5) > 0.6 + STREET.laneJitter) continue
    if (spots.side[i] > 0) right++
    else left++
  }
  assert.equal(right, 0, 'nadie dentro de la caja a la altura del cuerpo')
  assert.ok(left > 0, 'bajo un rótulo a 4 m sí se camina')
})

test('D5-4 [acabado] pies en el suelo: 10.000 posiciones a ±0,05 u de groundHeightAt', () => {
  const p = new THREE.Vector3()
  let worst = 0
  let n = 0
  for (let r = 0; r < spots.runCount && n < 10000; r++) {
    const start = spots.runStart[r]
    const len = spots.runLength[r]
    for (let k = 0; k + 1 < len && n < 10000; k++) {
      for (const u of [0, 0.37, 0.71]) {
        const a = start + k
        const b = start + k + 1
        const y = spots.y[a] + (spots.y[b] - spots.y[a]) * u
        const t = spots.t[a] + (spots.t[b] - spots.t[a]) * u
        const lat = Math.abs(spots.lateral[a] + (spots.lateral[b] - spots.lateral[a]) * u)
        track.pointAt(t, p)
        worst = Math.max(worst, Math.abs(y - groundHeightAt(p.y, lat)))
        n++
      }
    }
  }
  assert.ok(n >= 10000, `${n} colocaciones`)
  assert.ok(worst <= 0.05, `peor ${worst.toFixed(3)} u`)
})

test('D5-4 [acabado] la zancada: velocidad = paso dibujado ±15 %, ningún ciclo por debajo de 0,3 s', () => {
  const cycle = STREET.frames / STREET.frameRate
  assert.ok(cycle >= 0.3, `ciclo de ${cycle.toFixed(3)} s`)
  // The shader that draws them: 4 walk frames at 7.5/s, 2 idle at 1.7/s (Passengers.ts).
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  assert.match(PASSENGERS, /2\.0 \+ mod\(floor\(uTime \* 7\.5 \+ aData\.z \* 7\.0\), 4\.0\)/)
  assert.match(PASSENGERS, /mod\(floor\(uTime \* 1\.7 \+ aData\.z\), 2\.0\)/)
  assert.ok(2 / 1.7 >= 0.3)
  const matched = STREET.stride / cycle
  assert.ok(Math.abs(STREET_WALK_SPEED / matched - 1) < 1e-9)
  assert.ok(STREET.speedJitter <= 0.15)
})

// ——— The simulation ———

function makeSink(): StreetSink {
  const n = 10 + STREET.maxActive
  return { offsets: new Float32Array(n * 3), data: new Float32Array(n * 3), misc: new Float32Array(n * 2), base: 10, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5] }
}

/** A cab running the ring at `kmh` (×SPEED_SCALE 0.32, Train.ts), from just after `station`. */
function drive(life: StreetLife, frames: number, kmh: number, station: string, check: (f: StreetFrame, next: StreetFrame, w: ReturnType<StreetLife['update']>) => void, urbanity = 1) {
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.1, 9000)
  const speed = (kmh / 3.6) * 0.32
  const dt = 1 / 60
  let t = markers[STATIONS.findIndex((s) => s.id === station)] + 60 / L
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const frameAt = (tt: number): StreetFrame => {
    track.pointAt(tt, p)
    track.tangentAt(tt, tg)
    cam.position.set(p.x, p.y + 3.15, p.z)
    cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
    cam.updateMatrixWorld()
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    return { dt, eye: cam.position.clone(), eyeT: tt, urbanity, frustum: fr, rightX: right.x, rightZ: right.z }
  }
  let cur = frameAt(t)
  for (let k = 0; k < frames; k++) {
    const next = frameAt(t + (speed * dt) / L)
    const w = life.update(cur)
    check(cur, next, w)
    cur = next
    t += (speed * dt) / L
  }
}

test('D5-4 [acabado] 2.000 frames a 80 km/h: ninguna alta ni baja en el frustum a menos de 108 u, nunca dos vecinos al paso, escrituras acotadas', () => {
  let recycled = 0
  for (const station of ['yokohama', 'chukagai', 'fushimi-inari']) {
    const sink = makeSink()
    const life = new StreetLife(spots, sink, mulberry(7))
    let events = 0
    let violations = 0
    let phaseClashes = 0
    let maxWrites = 0
    let frames = 0
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
    drive(life, 2000, 80, station, (f, next, w) => {
      frames++
      maxWrites = Math.max(maxWrites, w.vec3Writes)
      if (!w.reseeded) {
        for (let e = 0; e < life.eventCount; e++) {
          events++
          // Seen now or on the next frame (the frustum the street read is one frame old in the game)?
          for (const fr of [f, next]) {
            sphere.center.set(life.events[e * 3], life.events[e * 3 + 1] + 0.9, life.events[e * 3 + 2])
            if (sphere.center.distanceTo(fr.eye) < STREET.lodDistance && fr.frustum!.intersectsSphere(sphere)) violations++
          }
        }
        assert.equal(life.eventCount, w.appeared + w.left)
      }
      // Two walkers within 10 u never in the same phase.
      for (let i = 0; i < STREET.maxActive; i++) {
        if (life.kindOf(i) !== 'walk') continue
        const a = life.positionOf(i)
        for (let j = i + 1; j < STREET.maxActive; j++) {
          if (life.kindOf(j) !== 'walk' || life.phaseOf(j) !== life.phaseOf(i)) continue
          const b = life.positionOf(j)
          if (Math.hypot(a.x - b.x, a.z - b.z) < STREET.phaseRadius) phaseClashes++
        }
      }
      assert.ok(life.activeCount <= STREET.maxActive)
    })
    assert.equal(frames, 2000)
    recycled += events
    assert.equal(violations, 0, `${station}: ${violations} altas o bajas a la vista`)
    assert.equal(phaseClashes, 0, `${station}: ${phaseClashes} parejas al paso`)
    assert.ok(maxWrites <= 120, `${station}: ${maxWrites} escrituras vec3 en un frame`)
  }
  assert.ok(recycled > 50, `la calle se recicla (${recycled} altas y bajas)`)
})

test('D5-4 [acabado] cada caminante va a la velocidad de su zancada (±15 %): lo que de verdad recorre entre dos frames', () => {
  const sink = makeSink()
  const life = new StreetLife(spots, sink, mulberry(3))
  let checked = 0
  let turns = 0
  const prev = new Map<number, { x: number; z: number }>()
  drive(life, 300, 60, 'nagoya', (f, _n, w) => {
    for (let i = 0; i < STREET.maxActive; i++) {
      if (life.kindOf(i) !== 'walk') {
        prev.delete(i)
        continue
      }
      const p = life.positionOf(i)
      const q = prev.get(i)
      // A walker turning at the end of its walkway moves less on that one frame; a reseed moves everyone, and a slot
      // recycled this frame (w.appeared) is somebody else.
      if (q && !w.reseeded && w.appeared === 0 && w.left === 0) {
        const v = Math.hypot(p.x - q.x, p.z - q.z) / f.dt
        // Never faster than the stride allows; slower only on the frame it reaches its walkway's end and turns.
        assert.ok(v / STREET_WALK_SPEED - 1 <= 0.15, `recorre ${v.toFixed(3)} u/s frente a ${STREET_WALK_SPEED.toFixed(3)}`)
        if (v / STREET_WALK_SPEED < 0.85) turns++
        checked++
      }
      prev.set(i, { x: p.x, z: p.z })
    }
  })
  assert.ok(checked > 1000, `${checked} pasos medidos`)
  assert.ok(turns / checked < 0.03, `${turns} de ${checked} frames por debajo de la zancada (los giros al final de la acera)`)
})

test('D5-4 [acabado] una calle, no una concentración: nunca más de clusterMax personas alrededor de quien aparece', () => {
  const sink = makeSink()
  const life = new StreetLife(spots, sink, mulberry(5))
  let worst = 0
  drive(life, 2, 0, 'nishiki', () => {
    for (let i = 0; i < STREET.maxActive; i++) {
      if (!life.kindOf(i)) continue
      const a = life.positionOf(i)
      let n = 0
      for (let j = 0; j < STREET.maxActive; j++) {
        if (j === i || !life.kindOf(j)) continue
        const b = life.positionOf(j)
        if (Math.hypot(a.x - b.x, a.z - b.z) < STREET.clusterRadius) n++
      }
      worst = Math.max(worst, n)
    }
  })
  // Each newcomer saw fewer than clusterMax round it; those after it may join, so a group of a few, never a crowd.
  assert.ok(worst <= 2 * STREET.clusterMax, `${worst} vecinos a menos de ${STREET.clusterRadius} u`)
})

test('D5-4 la densidad sigue la urbanidad del ojo: un suelo para Kioto, todas las plazas en el centro', () => {
  assert.equal(streetDensity(1), 1)
  assert.equal(streetDensity(0), STREET.densityFloor)
  assert.ok(streetDensity(0.5) > streetDensity(0.2))
  // One source of truth with the sound (Diego): neither reads the ground's lookahead.
  const AUDIO = readFileSync(join(here, '..', 'src', 'audio', 'AudioEngine.ts'), 'utf8')
  for (const src of [SOURCE, AUDIO]) {
    assert.ok(!/GROUND_NIGHT_LOOKAHEAD|groundNightAt/.test(src))
  }
  const GAME = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')
  assert.match(GAME, /eyeT: viewT,\s*urbanity: this\.zoneUrbanity,/)
  assert.match(GAME, /audio\.setStreet\(this\.zoneUrbanity\)/)
  // …and zoneUrbanity is the ambience at the EYE's t.
  assert.match(GAME, /const zone = this\.ambience\.sample\(viewT\)\s*\n\s*this\.zoneUrbanity = zone\.urbanity/)
})

test('D5-4 cero asignaciones por frame: el camino de cada frame no crea nada', () => {
  // The per-frame path of StreetLife (update → step / reseed and the helpers they call) builds no object, array or closure.
  const cls = SOURCE.slice(SOURCE.indexOf('export class StreetLife'))
  const body = cls.slice(cls.indexOf('  update(f: StreetFrame)'))
  assert.ok(!/\bnew\s/.test(body), 'ningún new')
  assert.ok(!/=\s*\[|\(\s*\[|=>\s*\{|\bfunction\b|\.map\(|\.filter\(|\.slice\(|\{\s*\.\.\./.test(body), 'ningún array, closure ni objeto literal')
  // The same writes object every frame.
  const sink = makeSink()
  const life = new StreetLife(spots, sink, mulberry(1))
  const first: unknown[] = []
  drive(life, 5, 60, 'nagoya', (_f, _n, w) => first.push(w))
  assert.ok(first.every((w) => w === first[0]))
  // …and the owner of the attribute (Passengers.updateStreet) hands it one frame object and one range object, made once.
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  const upd = PASSENGERS.slice(PASSENGERS.indexOf('  private updateStreet('))
  const method = upd.slice(0, upd.indexOf('\n  }\n') + 4)
  assert.ok(method.length > 200)
  assert.ok(!/\bnew\s/.test(method), 'ningún new en updateStreet')
  assert.ok(!/update\(\{|addUpdateRange\(|=\s*\[|=>\s*\{|\{\s*\.\.\./.test(method), 'ningún objeto literal ni addUpdateRange (que mete un objeto nuevo)')
  assert.match(method, /street\.update\(f\)/)
  assert.match(method, /ranges\.push\(this\.streetRange\)/)
})

test('D5-4 [presupuesto] la calle nunca pasa al kit 3D: aModel = 0 en todas sus plazas, informe híbrido idéntico', () => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  const N = STATIONS.length
  const WAITING = 18
  const STAFF_BASE = N * WAITING + 10
  const TOTAL = STAFF_BASE + N
  const frames = STATIONS.map((_, s) => {
    const p = track.pointAt(markers[s])
    const tg = track.tangentAt(markers[s])
    return { origin: p, xAxis: new THREE.Vector3(tg.z, 0, -tg.x), zAxis: tg, side: STATIONS[s].doorSide === 'left' ? 1 : -1 }
  })
  const build = (total: number) => {
    const off = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
    const data = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
    const misc = new THREE.InstancedBufferAttribute(new Float32Array(total * 2).fill(1), 2)
    return { hybrid: new HybridPassengers021(scene, camera, total, WAITING, STAFF_BASE, off, data, misc, frames), off, data, misc }
  }
  const today = build(TOTAL)
  const full = build(TOTAL + STREET.maxActive)
  assert.deepEqual(full.hybrid.report, today.hybrid.report)
  enforceHybridArtBudget(full.hybrid.report, true)
  // Fill the street's block (everyone walking, right next to the eye) and let the hybrid decide.
  const sink: StreetSink = { offsets: full.off.array as Float32Array, data: full.data.array as Float32Array, misc: full.misc.array as Float32Array, base: TOTAL, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5] }
  const life = new StreetLife(spots, sink, mulberry(5))
  drive(life, 30, 0, 'susukino', () => full.hybrid.update(1 / 60))
  assert.ok(life.activeCount > 0)
  for (let i = TOTAL; i < TOTAL + STREET.maxActive; i++) assert.equal(full.hybrid.representation[i], 0)
})

test('D5-4 los peatones son dinámicos (fuera de la huella del mundo) y solo existen con ?street', () => {
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  assert.match(PASSENGERS, /sprites\.userData\.dynamic = true/)
  assert.match(PASSENGERS, /shadows\.userData\.dynamic = true/)
  assert.match(PASSENGERS, /this\.total = TOTAL \+ \(street \? STREET\.maxActive : 0\)/)
  assert.match(PASSENGERS, /street = GFX\.streetLife/)
  // Bicycles are drawn into the sheet only with the street on: the sheet of ?street=off is today's.
  assert.match(PASSENGERS, /makePassengerSheet\(false, street\)/)
})

test('D5-4 la zona de calle: barrios con frente de calle y los bordes de autor de Susukino y Nishiki', () => {
  const zones = new Set<string>()
  for (let i = 0; i < spots.count; i += 7) zones.add(STATIONS[zoneOfT(markers, spots.t[i])].id)
  for (const id of ['susukino', 'nishiki', 'nagoya', 'dotonbori']) assert.ok(zones.has(id), id)
  for (const id of ['nara', 'kiyomizu', 'takayama']) assert.ok(!zones.has(id), id)
})

/** mulberry32: a seeded stand-in for the street's Math.random, so a test run is repeatable. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
