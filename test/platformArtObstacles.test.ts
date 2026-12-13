import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

// ————————————————————————————————————————————————————————————————
// The waiting crowd at the three AUTHORED stations (Susukino, Nishiki, Nara).
//
// The verification of the integrated tree: «at Susukino a step of the queue
// ends inside a bench» — the foot of a canopy column that ArtPass021 plants,
// which the crowd never heard of (it routed round the StationKit's pieces
// only, and at these three stations the kit lays nothing but the substrate).
// The recipes now live in artStations.ts: ArtPass021/023 draw them, and
// artPlatformObstacles() records the very same calls for the crowd. Here:
//   (a) every column of the three stations, and its foot, is inside a box the
//       REAL Passengers class holds for that platform (the list Game hands it);
//   (b) thousands of frames of life with the real class: no centre of a
//       shown figure enters a piece, nobody gets nearer a piece than a body
//       unless its own published place already is that near (and then never
//       nearer than its place), and no walked segment — frame to frame, or a
//       planned leg — crosses a piece;
//   (c) the mutant that registers only the kit (the tree before the fix)
//       fails (b), and so does «clearance 0» (the body judged with a literal
//       BODY, not with the code's own clearance);
//   (e) the riders getting off and the files walking to the doors go round
//       the same pieces (walkAround.ts), and the mutant without it fails;
//   plus: the published places do not move, nobody is left off their place
//   for good, and the ones who walk to the train are the ones who waited.
// ————————————————————————————————————————————————————————————————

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

const { Passengers, PLATFORM_LIFE } = await import('../src/game/Passengers.ts')
const { Track } = await import('../src/game/Track.ts')
const { STATIONS } = await import('../src/data/stations.ts')
const { PLATFORM_GEOM } = await import('../src/game/platformGeom.ts')
const { planStationKit } = await import('../src/game/stationKitRecipe.ts')
const { STATION_KIT_SUBSTRATES } = await import('../src/game/stationKitSubstrate.ts')
const { recordStationKit } = await import('../src/game/stationShells.ts')
const { ART_STATION, artPlatformObstacles, recordArtStation, artSideOf } = await import('../src/game/artStations.ts')
const { walkLeg, walkPointOut } = await import('../src/game/walkAround.ts')
type StationKitFamilyModule = import('../src/game/stationKitRecipe.ts').StationKitFamilyModule
type PassengerContext = import('../src/game/Passengers.ts').PassengerContext

const here = dirname(fileURLToPath(import.meta.url))
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  modules.push(mod.family!)
}
const track = new Track()
const records = recordStationKit(track, planStationKit(modules, STATION_KIT_SUBSTRATES))
const kitObstacles = records.map((r) => ({ index: r.entry.index, pieces: r.rec.lod0 }))
const N = STATIONS.length
const PER = 18
const MODE_HIDDEN = 2
const ART = [ART_STATION.susukino, ART_STATION.nishiki, ART_STATION.nara] as const
/**
 * A body, judged by the test and not by the code under test: a figure off
 * its place nearer a piece than this (and nearer than its own place is) has
 * half its sprite in it. Literal on purpose — reading PLATFORM_LIFE.clearance
 * here let the «clearance 0» mutant through (review: people touching columns,
 * every test green).
 */
const BODY = 0.35
/** …and a walker (getting off, walking to the doors) keeps at least this from a piece: a quarter metre, literal too. */
const WALK_BODY = 0.25

interface Inside {
  slots: { station: number; home: THREE.Vector2; state: string }[]
  lifeX: Float32Array
  lifeZ: Float32Array
  lifeState: Int8Array
  route: Float32Array
  routeN: Int8Array
  frames: { side: number; matrix: THREE.Matrix4 }[]
  platformBoxes: (Float32Array | null)[]
  walkers: { index: number; slot?: unknown }[]
  aData: THREE.InstancedBufferAttribute
  aOffset: THREE.InstancedBufferAttribute
}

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

/** Runs `body` with Math.random seeded (the life's dice and the places' jitter), so a failure can be replayed. */
function seeded<T>(seed: number, body: () => T): T {
  const random = Math.random
  Math.random = mulberry(seed)
  try {
    return body()
  } finally {
    Math.random = random
  }
}

/** The mutants a test can build on the real class (fields read where the code reads them). */
interface Mutant {
  /** PLATFORM_LIFE.clearance as the class holds it (0: a body has no width). */
  lifeClearance?: number
  /** GFX.walkAround as the class holds it (this file runs with the shipped default; (e) turns it on). */
  walkAroundOn?: boolean
}

/** The real class, handed what Game hands it — or, for the mutant, the kit alone (the tree before the fix). */
function make(registerArt: boolean, mutant: Mutant = {}) {
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  camera.position.set(0, 5000, 0)
  camera.lookAt(0, 6000, 1)
  camera.updateMatrixWorld()
  const p = new Passengers(new THREE.Scene(), track, camera)
  Object.assign(p, mutant)
  p.setPlatformObstacles(kitObstacles, registerArt ? artPlatformObstacles() : [])
  p.setWaitingCounts(new Float64Array(N).fill(200))
  return { p, camera, inside: p as unknown as Inside }
}

function aim(camera: THREE.PerspectiveCamera, inside: Inside, s: number, back = 45) {
  const fr = inside.frames[s]
  camera.position.copy(new THREE.Vector3(0, PLATFORM_GEOM.top + 2.4, -back).applyMatrix4(fr.matrix))
  camera.lookAt(new THREE.Vector3(fr.side * 4, PLATFORM_GEOM.top + 1, 0).applyMatrix4(fr.matrix))
  camera.updateMatrixWorld()
}

function ctxFor(s: number, over: Partial<PassengerContext> = {}): PassengerContext {
  return { targetStation: s, distanceToTarget: 2000, distanceBehind: 600, stopped: false, doorsOpen: 0, doorsClosing: false, speed01: 0.6, hour: 12, ...over }
}

/** [uMin, uMax, zMin, zMax] in the unsigned frame, computed here from the recorded call (unrotated boxes only). */
type Rect = [number, number, number, number]
function rectOf(p: { center: readonly number[]; size: readonly number[] }, side: number): Rect {
  const a = side * (p.center[0] - p.size[0] / 2)
  const b = side * (p.center[0] + p.size[0] / 2)
  return [Math.min(a, b), Math.max(a, b), p.center[2] - p.size[2] / 2, p.center[2] + p.size[2] / 2]
}

/**
 * A recorded piece's bounds, placed by three's own Matrix4 (the GeometryBatch
 * path: position · Euler XYZ · scale over a unit primitive), x by the side:
 * [uMin, uMax, yMin, yMax, zMin, zMax]. Not the module's artPieceAabb.
 */
function boundsOf(p: { center: readonly number[]; size: readonly number[]; rot: readonly number[] }, side: number): number[] {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(p.center[0], p.center[1], p.center[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rot[0], p.rot[1], p.rot[2])),
    new THREE.Vector3(p.size[0], p.size[1], p.size[2]),
  )
  const box = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(m)
  const a = side * box.min.x
  const b = side * box.max.x
  return [Math.min(a, b), Math.max(a, b), box.min.y, box.max.y, box.min.z, box.max.z]
}

/**
 * What stands on station s's slab in a body's way, straight from its recipe
 * (every call, every batch), as the eye would judge it: some of it between
 * the ankle and the head, over the platform. Independent of the class.
 */
function standing(s: number): Rect[] {
  const side = artSideOf(s)
  const top = PLATFORM_GEOM.top
  const out: Rect[] = []
  for (const p of recordArtStation(s)) {
    const [u0, u1, y0, y1, z0, z1] = boundsOf(p, side)
    if (y1 < top + PLATFORM_LIFE.bodyLow || y0 > top + PLATFORM_LIFE.bodyHigh) continue
    if (u1 < PLATFORM_GEOM.inner || u0 > PLATFORM_GEOM.outer || z1 < -PLATFORM_GEOM.len / 2 || z0 > PLATFORM_GEOM.len / 2) continue
    out.push([u0, u1, z0, z1])
  }
  return out
}

function rectDistance(u: number, z: number, b: Rect): number {
  return Math.hypot(Math.max(b[0] - u, 0, u - b[1]), Math.max(b[2] - z, 0, z - b[3]))
}

/** Does the segment (u0, z0)–(u1, z1) pass through the inside of the rectangle (slab test)? */
function segmentCrosses(u0: number, z0: number, u1: number, z1: number, b: Rect, shrink = 1e-3): boolean {
  let t0 = 0
  let t1 = 1
  const o = [u0, z0]
  const d = [u1 - u0, z1 - z0]
  const lo = [b[0] + shrink, b[2] + shrink]
  const hi = [b[1] - shrink, b[3] - shrink]
  for (let k = 0; k < 2; k++) {
    if (Math.abs(d[k]) < 1e-12) {
      if (o[k] <= lo[k] || o[k] >= hi[k]) return false
      continue
    }
    let a = (lo[k] - o[k]) / d[k]
    let c = (hi[k] - o[k]) / d[k]
    if (a > c) [a, c] = [c, a]
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, c)
    if (t0 >= t1) return false
  }
  return true
}

interface LifeAudit {
  /** Frames × shown figures off their place, per station. */
  off: number[]
  /** A shown figure's centre inside a piece. */
  inside: number
  /** A frame-to-frame segment through a piece (the verifier's ray). */
  crossings: number
  /** A planned leg (route) through a piece. */
  legs: number
  /** Off its place, nearer a piece than a body and nearer than its own place is. */
  near: number
  /** The nearest an off-place figure came to a piece, and the nearest a published place is. */
  nearest: number
  nearestHome: number
  first: string
  /** Inside + crossings + legs, per station (ART order). */
  byStation: number[]
}

/**
 * Life at the three authored platforms with the real class: two minutes far
 * from the train, then the train coming in (half steps) and stopping, per
 * round; every frame audited against what the recipes plant (standing()).
 */
function audit(registerArt: boolean, seed: number, rounds = 3, mutant: Mutant = {}): LifeAudit {
  return seeded(seed, () => {
    const { p, camera, inside } = make(registerArt, mutant)
    const a: LifeAudit = { off: ART.map(() => 0), inside: 0, crossings: 0, legs: 0, near: 0, nearest: Infinity, nearestHome: Infinity, first: '', byStation: ART.map(() => 0) }
    const fail = (what: string) => {
      if (!a.first) a.first = what
    }
    const d = inside.aData.array as Float32Array
    for (const [k, s] of ART.entries()) {
      const pieces = standing(s)
      const side = inside.frames[s].side
      aim(camera, inside, s)
      const homeDist = Array.from({ length: PER }, (_, q) => {
        const h = inside.slots[s * PER + q].home
        return pieces.map((b) => rectDistance(side * h.x, h.y, b))
      })
      for (const row of homeDist) for (const v of row) a.nearestHome = Math.min(a.nearestHome, v)
      const prevU = new Float64Array(PER)
      const prevZ = new Float64Array(PER)
      const seen = new Uint8Array(PER)
      const frames: PassengerContext[] = []
      for (let r = 0; r < rounds; r++) {
        for (let f = 0; f < 1200; f++) frames.push(ctxFor(s))
        for (let f = 0; f < 600; f++) frames.push(ctxFor(s, { distanceToTarget: Math.max(0, 140 - f * 0.25), speed01: 0.2 }))
        for (let f = 0; f < 100; f++) frames.push(ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0 }))
      }
      for (const [f, ctx] of frames.entries()) {
        p.update(0.1, 0, ctx)
        for (let q = 0; q < PER; q++) {
          const i = s * PER + q
          if (d[i * 3 + 1] === MODE_HIDDEN) {
            seen[q] = 0
            continue
          }
          const u = side * inside.lifeX[i]
          const z = inside.lifeZ[i]
          const h = inside.slots[i].home
          const away = Math.hypot(inside.lifeX[i] - h.x, z - h.y) > 1e-5
          if (away) a.off[k]++
          for (const [n, b] of pieces.entries()) {
            const dist = rectDistance(u, z, b)
            if (dist <= 1e-6) {
              a.inside++
              a.byStation[k]++
              fail(`${STATIONS[s].id} plaza ${q}, fotograma ${f}: centro dentro de una pieza en (${u.toFixed(2)}, ${z.toFixed(2)})`)
            }
            if (away) {
              a.nearest = Math.min(a.nearest, dist)
              if (dist < BODY && dist < homeDist[q][n] - 1e-3) {
                a.near++
                fail(`${STATIONS[s].id} plaza ${q}, fotograma ${f}: a ${dist.toFixed(2)} u de una pieza (su plaza, a ${homeDist[q][n].toFixed(2)})`)
              }
            }
            if (seen[q] && segmentCrosses(prevU[q], prevZ[q], u, z, b)) {
              a.crossings++
              a.byStation[k]++
              fail(`${STATIONS[s].id} plaza ${q}, fotograma ${f}: el paso (${prevU[q].toFixed(2)}, ${prevZ[q].toFixed(2)}) → (${u.toFixed(2)}, ${z.toFixed(2)}) atraviesa una pieza`)
            }
          }
          // The walk it has planned: place → each waypoint.
          if (away && inside.lifeState[i] !== 0) {
            let au = side * h.x
            let az = h.y
            for (let w = 0; w < inside.routeN[i]; w++) {
              const bu = side * inside.route[i * 6 + w * 2]
              const bz = inside.route[i * 6 + w * 2 + 1]
              if (pieces.some((b) => segmentCrosses(au, az, bu, bz, b))) {
                a.legs++
                a.byStation[k]++
                fail(`${STATIONS[s].id} plaza ${q}, fotograma ${f}: un tramo del paseo atraviesa una pieza`)
              }
              au = bu
              az = bz
            }
          }
          prevU[q] = u
          prevZ[q] = z
          seen[q] = 1
        }
      }
    }
    return a
  })
}

test('autoría de andén (a): cada columna de Susukino, Nishiki y Nara, y su pie, está dentro de una caja que tiene la clase real', () => {
  const { inside } = make(true)
  for (const s of ART) {
    const side = artSideOf(s)
    assert.equal(side, inside.frames[s].side, `${STATIONS[s].id}: el lado del pase de arte es el de la cola`)
    const pieces = recordArtStation(s)
    const top = PLATFORM_GEOM.top
    // A column: a slender upright box standing on the slab (or on its foot), over the platform's width.
    const columns = pieces.filter(
      (p) =>
        p.shape === 'box' &&
        p.rot.every((r) => r === 0) &&
        p.size[1] >= 2.5 &&
        p.size[0] <= 0.6 &&
        p.size[2] <= 0.6 &&
        p.center[1] - p.size[1] / 2 <= top + 0.5 &&
        side * p.center[0] >= PLATFORM_GEOM.inner &&
        side * p.center[0] <= PLATFORM_GEOM.outer,
    )
    // …and its foot: a low box under the same axis, its top above the ankle.
    const feet = pieces.filter(
      (p) =>
        p.shape === 'box' &&
        p.size[1] <= 0.5 &&
        p.center[1] + p.size[1] / 2 >= top + PLATFORM_LIFE.bodyLow &&
        columns.some((c) => c.center[0] === p.center[0] && c.center[2] === p.center[2] && c.center[1] > p.center[1]),
    )
    assert.ok(columns.length >= 10, `${STATIONS[s].id}: ${columns.length} columnas (cinco vanos, dos filas)`)
    assert.ok(feet.length >= 10, `${STATIONS[s].id}: ${feet.length} pies de columna`)
    const boxes = inside.platformBoxes[s]
    assert.ok(boxes, `${STATIONS[s].id}: la cola tiene obstáculos`)
    for (const p of [...columns, ...feet]) {
      const r = rectOf(p, side)
      let held = false
      for (let k = 0; k < boxes.length && !held; k += 4) {
        held = boxes[k] <= r[0] + 1e-4 && boxes[k + 1] >= r[1] - 1e-4 && boxes[k + 2] <= r[2] + 1e-4 && boxes[k + 3] >= r[3] - 1e-4
      }
      assert.ok(held, `${STATIONS[s].id}: la pieza en u ${r[0].toFixed(2)}–${r[1].toFixed(2)}, z ${r[2].toFixed(2)}–${r[3].toFixed(2)} no está registrada`)
    }
    // And everything else the recipe plants in a body's way (Nara's pavilion and bench, Nishiki's gate) too.
    for (const r of standing(s)) {
      let held = false
      for (let k = 0; k < boxes.length && !held; k += 4) {
        held = boxes[k] <= r[0] + 1e-4 && boxes[k + 1] >= r[1] - 1e-4 && boxes[k + 2] <= r[2] + 1e-4 && boxes[k + 3] >= r[3] - 1e-4
      }
      assert.ok(held, `${STATIONS[s].id}: lo que hay en u ${r[0].toFixed(2)}–${r[1].toFixed(2)}, z ${r[2].toFixed(2)}–${r[3].toFixed(2)} no está registrado`)
    }
  }
})

test('autoría de andén (a): ArtPass021/023 dibujan las mismas recetas y Game entrega la misma lista a la cola', () => {
  // The recipes have one home: the passes bind them to their batches, Game records them for the crowd.
  const src = (f: string) => readFileSync(join(here, '..', 'src', 'game', f), 'utf8')
  const a021 = src('ArtPass021.ts')
  const a023 = src('ArtPass023.ts')
  assert.doesNotMatch(a021, /function add(Susukino|Nishiki)Station/)
  assert.doesNotMatch(a023, /function addNaraStation/)
  assert.match(a021, /addSusukinoStation\(stationSinks\(/)
  assert.match(a021, /addNishikiStation\(stationSinks\(/)
  assert.match(a023, /addNaraStation\(artSink\(stationOpaque, frame\)/)
  const game = src('Game.ts')
  const delivery = game.slice(game.indexOf('this.passengers.setPlatformObstacles('), game.indexOf('this.passengerArtReport ='))
  assert.match(delivery, /kitRecords\.map\(.*?\),\s*\[\s*\.\.\.artPlatformObstacles\(\),/s)
  assert.match(delivery, /this\.festival\s*\?\s*\[\{ index: TAKAYAMA, boxes: STALLS\.map\(s => s\.bounds\), avoidOnExit: true \}\] : \[\]/)
  assert.match(delivery, /shopsOn\s*\?\s*\[\{ index: NAGOYA, boxes: SHOPS\.map\(s => s\.bounds\), avoidOnExit: true \}\] : \[\]/)
})

test('autoría de andén (b): miles de fotogramas de vida en las tres estaciones, nadie entra ni cruza una pieza', (t) => {
  for (const seed of [1, 2]) {
    const a = audit(true, seed)
    const total = a.off.reduce((x, y) => x + y, 0)
    const say = `semilla ${seed}: ${a.off.join('/')} muestras fuera de su sitio; lo más cerca de una pieza ${a.nearest.toFixed(3)} u (una plaza publicada, ${a.nearestHome.toFixed(3)})`
    t.diagnostic(say)
    for (const [k, n] of a.off.entries()) assert.ok(n > 1500, `${STATIONS[ART[k]].id}: la gente se mueve · ${say}`)
    assert.ok(total > 6000, say)
    assert.equal(a.inside, 0, `${a.first} · ${say}`)
    assert.equal(a.crossings, 0, `${a.first} · ${say}`)
    assert.equal(a.legs, 0, `${a.first} · ${say}`)
    assert.equal(a.near, 0, `${a.first} · ${say}`)
  }
})

test('autoría de andén (c): el mutante «no registrar» (solo el kit, el árbol de antes) falla (b)', (t) => {
  let bad = 0
  for (const seed of [1, 2]) {
    const a = audit(false, seed)
    t.diagnostic(`mutante, semilla ${seed}: ${a.inside} centros dentro, ${a.crossings} pasos que cruzan, ${a.legs} tramos planeados que cruzan, ${a.near} demasiado cerca; por estación ${ART.map((s, k) => `${STATIONS[s].id} ${a.byStation[k]}`).join(', ')} · ${a.first}`)
    bad += a.inside + a.crossings + a.legs
  }
  assert.ok(bad > 0, `sin registrar lo que plantan los pases de arte, alguien entra en una pieza (${bad})`)
})

test('autoría de andén (c): el mutante «holgura 0» (las piezas registradas, el cuerpo sin anchura) falla (b)', (t) => {
  let bad = 0
  for (const seed of [1, 2]) {
    const a = audit(true, seed, 3, { lifeClearance: 0 })
    t.diagnostic(`holgura 0, semilla ${seed}: ${a.inside} dentro, ${a.crossings} cruces, ${a.legs} tramos, ${a.near} a menos de un cuerpo; lo más cerca ${a.nearest.toFixed(3)} u · ${a.first}`)
    bad += a.inside + a.crossings + a.legs + a.near
  }
  assert.ok(bad > 0, `con holgura 0 alguien se mete a medias en una pieza (${bad})`)
})

/**
 * The walks that are not the life: riders getting off (beginAlighting) and
 * the files walking to the doors (releaseQueue), stop after stop with the
 * real class. Their published straight lines went through the column by the
 * doorway at all three stations and through Nara's pavilion and bench
 * (review: 262/18, 129/18 and 1,075/42 samples inside a piece, as in
 * rc-0.2.4); walkAround.ts takes them round. Audited against standing().
 */
function walkAudit(seed: number, mutant: Mutant = { walkAroundOn: true }, stops = 30) {
  return seeded(seed, () => {
    const { p, camera, inside } = make(true, mutant)
    const res = { samples: 0, inside: 0, crossings: 0, near: 0, nearest: Infinity, boarded: 0, waited: 0, first: '' }
    const inv = new THREE.Matrix4()
    const w = new THREE.Vector3()
    const ctx = (s: number, doorsOpen: number) => ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0, doorsOpen })
    for (const s of ART) {
      const pieces = standing(s)
      const side = inside.frames[s].side
      inv.copy(inside.frames[s].matrix).invert()
      aim(camera, inside, s)
      for (let stop = 0; stop < stops; stop++) {
        for (let f = 0; f < 40; f++) p.update(0.1, 0, ctx(s, 0))
        p.beginAlighting(s, 4)
        // The alighters plan their way off in the frame they set off: the audit sees them from there.
        const last = new Map<number, [number, number, number, number]>()
        let released: number[] = []
        for (let f = 0; f < 160; f++) {
          if (f === 30) {
            p.releaseQueue(s, 20)
            released = inside.walkers.filter((x) => x.slot).map((x) => x.index)
          }
          p.update(0.1, 0, ctx(s, 1))
          for (const wk of inside.walkers as unknown as { index: number; slot?: unknown }[]) {
            w.fromBufferAttribute(inside.aOffset, wk.index).applyMatrix4(inv)
            const u = side * w.x
            const z = w.z
            res.samples++
            const prev = last.get(wk.index)
            // Its start (a door, or a published place that may stand by a column) is not its choice.
            const start = prev ? [prev[2], prev[3]] : [u, z]
            for (const b of pieces) {
              const dist = rectDistance(u, z, b)
              if (dist <= 1e-6) {
                res.inside++
                if (!res.first) res.first = `${STATIONS[s].id} parada ${stop}: ${wk.slot ? 'sube' : 'baja'} con el centro dentro de una pieza en (${u.toFixed(2)}, ${z.toFixed(2)})`
              }
              if (prev && segmentCrosses(prev[0], prev[1], u, z, b)) {
                res.crossings++
                if (!res.first) res.first = `${STATIONS[s].id} parada ${stop}: el paso (${prev[0].toFixed(2)}, ${prev[1].toFixed(2)}) → (${u.toFixed(2)}, ${z.toFixed(2)}) atraviesa una pieza`
              }
              const startDist = rectDistance(start[0], start[1], b)
              if (Math.hypot(u - start[0], z - start[1]) > 0.5 || startDist >= BODY) {
                res.nearest = Math.min(res.nearest, dist)
                if (dist < WALK_BODY && dist < startDist - 1e-3) {
                  res.near++
                  if (!res.first) res.first = `${STATIONS[s].id} parada ${stop}: ${wk.slot ? 'sube' : 'baja'} a ${dist.toFixed(2)} u de una pieza en (${u.toFixed(2)}, ${z.toFixed(2)})`
                }
              }
            }
            last.set(wk.index, [u, z, prev ? prev[2] : u, prev ? prev[3] : z])
          }
        }
        // Whoever was walking to the doors when they shut is aboard; the rest go back to their place.
        p.endBoarding()
        res.boarded += released.filter((i) => inside.slots[i].state === 'boarded').length
        res.waited += released.length
        p.setWaitingCounts(new Float64Array(N).fill(200))
      }
    }
    return res
  })
}

test('autoría de andén (e): con ?walkaround=on quien baja y quien sube rodea las columnas, el pabellón y el banco (y apagado, lo publicado, los atraviesa)', (t) => {
  for (const seed of [3, 4]) {
    const r = walkAudit(seed)
    const say = `semilla ${seed}: ${r.samples} muestras, ${r.inside} dentro, ${r.crossings} cruces, ${r.near} a menos de ${WALK_BODY} u; lo más cerca ${r.nearest.toFixed(3)} u; ${r.boarded} a bordo de ${r.waited} que esperaban`
    t.diagnostic(say)
    assert.ok(r.samples > 20000, say)
    assert.equal(r.inside, 0, `${r.first} · ${say}`)
    assert.equal(r.crossings, 0, `${r.first} · ${say}`)
    assert.equal(r.near, 0, `${r.first} · ${say}`)
    // With 16 s of doors, everyone released reaches the doorway's line, detour and all.
    assert.equal(r.boarded, r.waited, say)
  }
  const m = walkAudit(3, { walkAroundOn: false })
  t.diagnostic(`mutante sin rodeo: ${m.inside} dentro, ${m.crossings} cruces · ${m.first}`)
  assert.ok(m.inside + m.crossings > 0, 'sin walkAround alguien atraviesa una pieza')
})

test('walkAround: donde no hay nada en medio, la ruta es la publicada punto por punto', () => {
  // A platform with nothing on it, and one with a box far from the route: the same waypoints.
  const route = (boxes: Float32Array | null) => {
    const out: number[] = []
    walkLeg(boxes, 3.55, 14.4, 7.69, 14.4, out)
    walkLeg(boxes, 7.69, 14.4, 11.5, 9.2, out)
    return out
  }
  assert.deepEqual(route(null), [7.69, 14.4, 11.5, 9.2])
  assert.deepEqual(route(Float32Array.of(12, 13, -20, -19)), [7.69, 14.4, 11.5, 9.2])
  assert.deepEqual(walkPointOut(Float32Array.of(12, 13, -20, -19), 7.69, 14.4), [7.69, 14.4])
  // A column foot on the line: round it by its corners, never through it.
  const foot = Float32Array.of(4.72, 5.47, 13.57, 14.43)
  const out: number[] = []
  walkLeg(foot, 3.55, 14.4, 7.69, 14.4, out)
  assert.ok(out.length > 2, 'se desvía')
  let au = 3.55
  let az = 14.4
  for (let k = 0; k < out.length; k += 2) {
    assert.ok(!segmentCrosses(au, az, out[k], out[k + 1], [4.72, 5.47, 13.57, 14.43]), `tramo ${k / 2}`)
    au = out[k]
    az = out[k + 1]
  }
  assert.deepEqual(out.slice(-2), [7.69, 14.4], 'y llega a donde iba')
})

test('autoría de andén: las plazas no se mueven, nadie se queda fuera de la suya, y sube al tren quien esperaba', () => {
  const ref = seeded(7, () => make(false).inside.slots.map((sl) => [sl.home.x, sl.home.y]))
  seeded(7, () => {
    const { p, camera, inside } = make(true)
    // The same dice give the same places, with or without the authored pieces: the places are the published ones.
    assert.deepEqual(
      inside.slots.map((sl) => [sl.home.x, sl.home.y]),
      ref,
    )
    const d = inside.aData.array as Float32Array
    for (const s of ART) {
      aim(camera, inside, s)
      const moved = new Uint8Array(PER)
      for (let f = 0; f < 2400; f++) {
        p.update(0.1, 0, ctxFor(s))
        for (let q = 0; q < PER; q++) {
          const i = s * PER + q
          if (Math.hypot(inside.lifeX[i] - inside.slots[i].home.x, inside.lifeZ[i] - inside.slots[i].home.y) > 1e-5) moved[q] = 1
        }
      }
      // The places nearest a piece still live: they step or stroll the other way (or look, turn and sway).
      const shown = Array.from({ length: PER }, (_, q) => q).filter((q) => d[(s * PER + q) * 3 + 1] !== MODE_HIDDEN)
      const movers = shown.filter((q) => moved[q]).length
      assert.ok(movers >= shown.length / 2, `${STATIONS[s].id}: ${movers} de ${shown.length} plazas salen alguna vez de su sitio`)
      // The train comes and stops: within the calm and the stand, everyone shown is back on their place…
      for (let f = 0; f < 400; f++) p.update(0.1, 0, ctxFor(s, { distanceToTarget: Math.max(0, 140 - f * 0.5), stopped: f > 300, speed01: 0.2 }))
      const waiting: number[] = []
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        if (d[i * 3 + 1] === MODE_HIDDEN || inside.slots[i].state !== 'ambient') continue
        assert.equal(inside.lifeX[i], Math.fround(inside.slots[i].home.x), `${STATIONS[s].id} plaza ${q}: vuelve a su sitio`)
        assert.equal(inside.lifeZ[i], Math.fround(inside.slots[i].home.y), `${STATIONS[s].id} plaza ${q}: vuelve a su sitio`)
        waiting.push(i)
      }
      // …and the ones who walk to the doors are exactly those, each from its place.
      p.beginAlighting(s, 3)
      p.releaseQueue(s, 20)
      const walking = inside.walkers.filter((w) => w.slot).map((w) => w.index).sort((x, y) => x - y)
      assert.deepEqual(walking, waiting, `${STATIONS[s].id}: suben los que esperaban`)
      for (const i of waiting) {
        const o = new THREE.Vector3().fromBufferAttribute(inside.aOffset, i)
        const home = new THREE.Vector3(inside.slots[i].home.x, PLATFORM_GEOM.top + 0.02, inside.slots[i].home.y).applyMatrix4(inside.frames[s].matrix)
        assert.ok(o.distanceTo(home) < 1e-3, `${STATIONS[s].id} plaza ${i - s * PER}: sale de su sitio`)
      }
      p.endBoarding()
    }
  })
})
