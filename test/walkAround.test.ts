import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

// ————————————————————————————————————————————————————————————————
// `?walkaround=on` at all thirty stations, with the real class: the riders
// getting off and the files walking to the doors, going round what stands on
// the slab (walkAround.ts), against the published walks of the same stops
// (the same class with the fuse off, the same dice). What the two reviews of
// 7f35f75 found, each held here:
//   · nobody leaves the slab or treads the edge, and no walk — planned or
//     frame to frame — goes through a piece; no leg grazes one nearer than
//     its own ends stand (the «w = 0» exception let one pass at 5 cm);
//   · who boards and the dice are the published, whatever the doors' time
//     (counting by the detour's waypoints boarded fewer with 1–4 s);
//   · nobody walks faster than anyone walked as published (×1.5 made the
//     sprite's fixed-cadence feet slide), and a detour hurries exactly as
//     much as its rule says — no less, no more;
//   · no walk goes there and back (Nara: a 5 m loop round a column), none is
//     absurdly long.
// Every bound below is a literal, not the code's constant.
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

const { Passengers } = await import('../src/game/Passengers.ts')
const { Track } = await import('../src/game/Track.ts')
const { STATIONS } = await import('../src/data/stations.ts')
const { PLATFORM_GEOM } = await import('../src/game/platformGeom.ts')
const { planStationKit } = await import('../src/game/stationKitRecipe.ts')
const { STATION_KIT_SUBSTRATES } = await import('../src/game/stationKitSubstrate.ts')
const { recordStationKit } = await import('../src/game/stationShells.ts')
const { ART_STATION, artPlatformObstacles } = await import('../src/game/artStations.ts')
const { walkGraph, walkLeg, walkLength, walkStepOut, walkUnreverse } = await import('../src/game/walkAround.ts')
type StationKitFamilyModule = import('../src/game/stationKitRecipe.ts').StationKitFamilyModule

const here = dirname(fileURLToPath(import.meta.url))
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  modules.push(mod.family!)
}
const track = new Track()
const kitObstacles = recordStationKit(track, planStationKit(modules, STATION_KIT_SUBSTRATES)).map((r) => ({ index: r.entry.index, pieces: r.rec.lod0 }))
const N = STATIONS.length
/** Never nearer the platform's edges or ends than this (a quarter metre: half a sprite). */
const EDGE = 0.25
/** A walker's centre keeps this from a piece's face, unless one end of its leg already stands nearer. */
const CLEAR = 0.3
/** The fastest anyone walked as published: a late boarder, 1.5 m/s × 1.12 × 1.45. */
const PUBLISHED_TOP_SPEED = 1.5 * 1.12 * 1.45
/** The most a detour may hurry (the stride cadence is fixed: past this, feet slide). */
const PACE_CAP = 1.2
const DOOR_SECONDS = [0.7, 0.8, 1, 1.5, 2, 3, 4, 16]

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

interface Inside {
  slots: { station: number; state: string; home: THREE.Vector2 }[]
  walkers: { index: number; slot?: unknown; local: THREE.Vector2; waypoints: THREE.Vector2[]; speed: number; plan?: unknown }[]
  frames: { side: number; matrix: THREE.Matrix4 }[]
  platformBoxes: (Float32Array | null)[]
  aOffset: THREE.InstancedBufferAttribute
  walkGraphs: unknown[]
}

interface WalkRecord {
  kind: 'off' | 'on'
  boarder: boolean
  index: number
  start: [number, number]
  /** The planned walk (u, z), as set off. */
  wps: [number, number][]
  speed: number
  /** Where it was drawn, frame by frame (u, z). */
  samples: [number, number][]
}

interface StopRecord {
  station: number
  seconds: number
  dice: number
  boarded: number[]
  walks: WalkRecord[]
}

type Mutant = Record<string, unknown>

function run(on: boolean, seed: number, mutant: Mutant = {}): StopRecord[] {
  const random = Math.random
  const rng = mulberry(seed)
  let dice = 0
  Math.random = () => {
    dice++
    return rng()
  }
  try {
    const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
    const p = new Passengers(new THREE.Scene(), track, camera)
    Object.assign(p, { walkAroundOn: on, ...mutant })
    p.setPlatformObstacles(kitObstacles, artPlatformObstacles())
    const inside = p as unknown as Inside
    const inv = new THREE.Matrix4()
    const v = new THREE.Vector3()
    const out: StopRecord[] = []
    for (let s = 0; s < N; s++) {
      const fr = inside.frames[s]
      inv.copy(fr.matrix).invert()
      camera.position.copy(new THREE.Vector3(0, PLATFORM_GEOM.top + 2.4, -45).applyMatrix4(fr.matrix))
      camera.lookAt(new THREE.Vector3(fr.side * 4, PLATFORM_GEOM.top + 1, 0).applyMatrix4(fr.matrix))
      camera.updateMatrixWorld()
      for (const seconds of DOOR_SECONDS) {
        const away = { targetStation: (s + 2) % N, distanceToTarget: 2000, distanceBehind: 600, stopped: false, doorsOpen: 0, doorsClosing: false, speed01: 0.6, hour: 8 }
        for (let f = 0; f < 20; f++) p.update(0.1, 0, away)
        p.setWaitingCounts(new Float64Array(N).fill(200))
        const d0 = dice
        const ctx = { ...away, targetStation: s, distanceToTarget: 0, stopped: true, speed01: 0, doorsOpen: 1 }
        const walks = new Map<number, WalkRecord>()
        const see = () => {
          for (const w of inside.walkers) {
            let r = walks.get(w.index)
            if (!r) {
              r = { kind: on ? 'on' : 'off', boarder: !!w.slot, index: w.index, start: [fr.side * w.local.x, w.local.y], wps: [], speed: 0, samples: [] }
              walks.set(w.index, r)
            }
            if (!w.plan && r.wps.length === 0) {
              r.wps = w.waypoints.map((q) => [fr.side * q.x, q.y] as [number, number])
              r.speed = w.speed
            }
          }
        }
        const step = () => {
          p.update(0.1, 0, ctx)
          for (const w of inside.walkers) {
            v.fromBufferAttribute(inside.aOffset, w.index).applyMatrix4(inv)
            walks.get(w.index)?.samples.push([fr.side * v.x, v.z])
          }
          see()
        }
        p.beginAlighting(s, 3 + ((s * 7 + Math.round(seconds * 10)) % 8))
        see()
        for (let f = 0; f < 25; f++) step()
        p.releaseQueue(s, seconds)
        see()
        for (let f = 0; f < Math.round(seconds * 10); f++) step()
        p.endBoarding()
        const boarded: number[] = []
        for (const [i, sl] of inside.slots.entries()) if (sl.station === s && sl.state === 'boarded') boarded.push(i)
        out.push({ station: s, seconds, dice: dice - d0, boarded, walks: [...walks.values()].filter((w) => w.wps.length > 0) })
      }
    }
    return out
  } finally {
    Math.random = random
  }
}

const SEEDS = [11, 12]
const ON = SEEDS.map((seed) => run(true, seed))
const OFF = SEEDS.map((seed) => run(false, seed))
const boxesOf = (() => {
  const p = new Passengers(new THREE.Scene(), track, new THREE.PerspectiveCamera())
  p.setPlatformObstacles(kitObstacles, artPlatformObstacles())
  return (p as unknown as Inside).platformBoxes
})()

function each(body: (on: WalkRecord, off: WalkRecord | undefined, stop: StopRecord, offStop: StopRecord) => void) {
  for (const [k, runs] of ON.entries()) {
    for (const [j, stop] of runs.entries()) {
      const offStop = OFF[k][j]
      for (const w of stop.walks) body(w, offStop.walks.find((x) => x.index === w.index && x.boarder === w.boarder), stop, offStop)
    }
  }
}

/** Does the segment pass through the inside of box k (slab test)? */
function crosses(b: Float32Array, k: number, u0: number, z0: number, u1: number, z1: number): boolean {
  let t0 = 0
  let t1 = 1
  const o = [u0, z0]
  const d = [u1 - u0, z1 - z0]
  const lo = [b[k] + 1e-3, b[k + 2] + 1e-3]
  const hi = [b[k + 1] - 1e-3, b[k + 3] - 1e-3]
  for (let a = 0; a < 2; a++) {
    if (Math.abs(d[a]) < 1e-12) {
      if (o[a] <= lo[a] || o[a] >= hi[a]) return false
      continue
    }
    let x = (lo[a] - o[a]) / d[a]
    let y = (hi[a] - o[a]) / d[a]
    if (x > y) [x, y] = [y, x]
    t0 = Math.max(t0, x)
    t1 = Math.min(t1, y)
    if (t0 >= t1) return false
  }
  return true
}

/** Euclidean distance from a point to box k, and the per-axis gap the planner judges an end by. */
function pointDist(b: Float32Array, k: number, u: number, z: number): number {
  return Math.hypot(Math.max(b[k] - u, 0, u - b[k + 1]), Math.max(b[k + 2] - z, 0, z - b[k + 3]))
}
function gap(b: Float32Array, k: number, u: number, z: number): number {
  return Math.max(b[k] - u, u - b[k + 1], b[k + 2] - z, z - b[k + 3])
}
function segPointDist(u0: number, z0: number, u1: number, z1: number, pu: number, pz: number): number {
  const du = u1 - u0
  const dz = z1 - z0
  const l2 = du * du + dz * dz
  const t = l2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((pu - u0) * du + (pz - z0) * dz) / l2))
  return Math.hypot(u0 + t * du - pu, z0 + t * dz - pz)
}
/** Euclidean distance from a segment to box k (0 if it crosses). */
function segDist(b: Float32Array, k: number, u0: number, z0: number, u1: number, z1: number): number {
  if (crosses(b, k, u0, z0, u1, z1)) return 0
  let d = Math.min(pointDist(b, k, u0, z0), pointDist(b, k, u1, z1))
  for (const [cu, cz] of [
    [b[k], b[k + 2]],
    [b[k + 1], b[k + 2]],
    [b[k + 1], b[k + 3]],
    [b[k], b[k + 3]],
  ])
    d = Math.min(d, segPointDist(u0, z0, u1, z1, cu, cz))
  return d
}
const length = (w: WalkRecord) => {
  let l = 0
  let a = w.start
  for (const q of w.wps) {
    l += Math.hypot(q[0] - a[0], q[1] - a[1])
    a = q
  }
  return l
}
const same = (a: WalkRecord, b: WalkRecord) => a.wps.length === b.wps.length && a.wps.every((q, i) => q[0] === b.wps[i][0] && q[1] === b.wps[i][1])

test('rodeo en las 47 estaciones: nadie sale de la losa ni pisa el borde, y nada atraviesa una pieza (lo publicado sí)', (t) => {
  const g = PLATFORM_GEOM
  let samples = 0
  let off = 0
  let through = 0
  let throughPublished = 0
  let detours = 0
  let placesInside = 0
  let first = ''
  const bad = (what: string) => {
    if (!first) first = what
  }
  const onSlab = (u: number, z: number) => u >= g.inner + EDGE - 1e-6 && u <= g.outer - EDGE + 1e-6 && Math.abs(z) <= g.len / 2 - EDGE + 1e-6
  each((w, pub, stop) => {
    const b = boxesOf[stop.station]
    if (pub && !same(w, pub)) detours++
    for (const q of [w.start, ...w.wps, ...w.samples]) {
      samples++
      if (!onSlab(q[0], q[1])) {
        off++
        bad(`${STATIONS[stop.station].id}: (${q[0].toFixed(2)}, ${q[1].toFixed(2)}) fuera de la losa o sobre el borde`)
      }
    }
    if (!b) return
    // A published place may stand a few millimetres into a piece (Nara's pavilion base): not its choice. It
    // steps out; after that nothing it plans or is drawn at may be in a piece, nor any leg go through one.
    for (let k = 0; k < b.length; k += 4) if (gap(b, k, w.start[0], w.start[1]) < -1e-3) placesInside++
    for (const q of [...w.wps, ...w.samples]) {
      if (Math.hypot(q[0] - w.start[0], q[1] - w.start[1]) < 2e-3) continue // still on its place (drawn in float32)
      for (let k = 0; k < b.length; k += 4) {
        if (gap(b, k, q[0], q[1]) < -1e-3) {
          through++
          bad(`${STATIONS[stop.station].id}: (${q[0].toFixed(2)}, ${q[1].toFixed(2)}) dentro de una pieza`)
        }
      }
    }
    const legs = (pts: [number, number][]) => pts.slice(1).map((q, i) => [pts[i], q] as const)
    for (const [a, c] of [...legs([w.start, ...w.wps]), ...legs(w.samples)]) {
      for (let k = 0; k < b.length; k += 4) {
        if (gap(b, k, a[0], a[1]) < -1e-3) continue // leaving the place it was put in
        if (crosses(b, k, a[0], a[1], c[0], c[1])) {
          through++
          bad(`${STATIONS[stop.station].id}: (${a[0].toFixed(2)}, ${a[1].toFixed(2)}) → (${c[0].toFixed(2)}, ${c[1].toFixed(2)}) atraviesa una pieza`)
        }
      }
    }
    if (pub) for (const [a, c] of legs([pub.start, ...pub.wps])) for (let k = 0; k < b.length; k += 4) if (crosses(b, k, a[0], a[1], c[0], c[1])) throughPublished++
  })
  const say = `${samples} puntos, ${detours} rodeos; ${off} fuera, ${through} puntos o tramos dentro de una pieza (lo publicado: ${throughPublished} tramos); ${placesInside} salidas desde una plaza publicada metida en una pieza`
  t.diagnostic(say)
  assert.ok(detours > 500, say)
  assert.equal(off, 0, `${first} · ${say}`)
  assert.equal(through, 0, `${first} · ${say}`)
  assert.ok(throughPublished > 500, `lo publicado atraviesa piezas: la prueba mira donde hay algo · ${say}`)
})

test('rodeo: ningún tramo roza una pieza más cerca que la holgura, salvo que uno de sus extremos ya esté así de cerca', (t) => {
  let legs = 0
  let worst = Infinity
  let first = ''
  each((w, _pub, stop) => {
    const b = boxesOf[stop.station]
    if (!b) return
    const pts = [w.start, ...w.wps]
    for (let i = 1; i < pts.length; i++) {
      const [a, c] = [pts[i - 1], pts[i]]
      legs++
      for (let k = 0; k < b.length; k += 4) {
        const allowed = Math.min(CLEAR, Math.max(0, gap(b, k, a[0], a[1])), Math.max(0, gap(b, k, c[0], c[1])))
        const d = segDist(b, k, a[0], a[1], c[0], c[1])
        worst = Math.min(worst, d - allowed)
        if (d < allowed - 2e-3 && !first) first = `${STATIONS[stop.station].id}: (${a[0].toFixed(2)}, ${a[1].toFixed(2)}) → (${c[0].toFixed(2)}, ${c[1].toFixed(2)}) a ${d.toFixed(3)} de una pieza (permitido ${allowed.toFixed(3)})`
      }
    }
  })
  t.diagnostic(`${legs} tramos; el peor margen sobre lo permitido ${worst.toFixed(4)} u`)
  assert.equal(first, '', first)
})

test('rodeo: sube exactamente la misma gente, con los mismos dados, con 0,7 a 16 s de puertas', (t) => {
  let stops = 0
  let boarded = 0
  for (const [k, runs] of ON.entries()) {
    for (const [j, stop] of runs.entries()) {
      const pub = OFF[k][j]
      stops++
      boarded += stop.boarded.length
      const where = `${STATIONS[stop.station].id}, ${stop.seconds} s, semilla ${SEEDS[k]}`
      assert.deepEqual(stop.boarded, pub.boarded, `${where}: sube la misma gente`)
      assert.equal(stop.dice, pub.dice, `${where}: los mismos dados`)
    }
  }
  t.diagnostic(`${stops} paradas, ${boarded} a bordo`)
  assert.ok(boarded > 0)
})

test('rodeo: nadie anda más deprisa que lo más deprisa publicado, y el rodeo apura exactamente lo que dice su regla', (t) => {
  let top = 0
  let topPublished = 0
  let hurried = 0
  let first = ''
  each((w, pub) => {
    for (let i = 1; i < w.samples.length; i++) top = Math.max(top, Math.hypot(w.samples[i][0] - w.samples[i - 1][0], w.samples[i][1] - w.samples[i - 1][1]) / 0.1)
    if (!pub) return
    for (let i = 1; i < pub.samples.length; i++) topPublished = Math.max(topPublished, Math.hypot(pub.samples[i][0] - pub.samples[i - 1][0], pub.samples[i][1] - pub.samples[i - 1][1]) / 0.1)
    if (same(w, pub)) {
      if (w.speed !== pub.speed && !first) first = `ruta publicada con otro paso (${w.speed} frente a ${pub.speed})`
      return
    }
    // The rule: towards the published arrival, up to the cap and never past the published top speed.
    const ratio = length(w) / length(pub)
    const want = ratio > 1 ? Math.min(PACE_CAP, ratio, Math.max(1, PUBLISHED_TOP_SPEED / pub.speed)) : 1
    const pace = w.speed / pub.speed
    if (pace > 1 + 1e-9) hurried++
    if (Math.abs(pace - want) > 1e-6 && !first) first = `paso ×${pace.toFixed(3)} donde la regla da ×${want.toFixed(3)} (rodeo ${ratio.toFixed(2)})`
  })
  t.diagnostic(`velocidad máxima ${top.toFixed(3)} m/s (publicado ${topPublished.toFixed(3)}); ${hurried} rodeos apuran`)
  assert.ok(top <= PUBLISHED_TOP_SPEED + 5e-3, `${top} m/s`)
  assert.ok(topPublished <= PUBLISHED_TOP_SPEED + 5e-3, `${topPublished} m/s publicado`)
  assert.ok(hurried > 100)
  assert.equal(first, '', first)
})

test('rodeo: ninguna ruta va y vuelve ni da una vuelta absurda', (t) => {
  let turns = 0
  let maxTurn = 0
  let ratioB = 0
  let ratioA = 0
  let first = ''
  each((w, pub, stop) => {
    const pts = [w.start, ...w.wps]
    const where = `${STATIONS[stop.station].id} ${w.boarder ? 'sube' : 'baja'} ${pts.map((q) => `(${q[0].toFixed(2)}, ${q[1].toFixed(2)})`).join('→')}`
    const seen = new Set<string>()
    for (const q of pts) {
      const key = `${q[0].toFixed(3)},${q[1].toFixed(3)}`
      if (seen.has(key) && !first) first = `vuelve a pasar por un punto: ${where}`
      seen.add(key)
    }
    for (let i = 1; i + 1 < pts.length; i++) {
      const iu = pts[i][0] - pts[i - 1][0]
      const iz = pts[i][1] - pts[i - 1][1]
      const ou = pts[i + 1][0] - pts[i][0]
      const oz = pts[i + 1][1] - pts[i][1]
      const turn = (Math.acos(Math.max(-1, Math.min(1, (iu * ou + iz * oz) / (Math.hypot(iu, iz) * Math.hypot(ou, oz))))) * 180) / Math.PI
      maxTurn = Math.max(maxTurn, turn)
      if (turn <= 100) continue
      turns++
      // The one sharp turn allowed: the first sidestep of a place standing against a piece, clearing its corner.
      const sidestep = i === 1 && Math.hypot(iu, iz) <= 0.6
      if ((!sidestep || turn > 130) && !first) first = `giro de ${turn.toFixed(0)}° en el punto ${i}: ${where}`
    }
    if (pub && !same(w, pub) && w.boarder) {
      // A file turns the corner at the doorway's line unless that is the long way (over 1.15 × the published
      // walk): then it goes the shortest way to the door. Going round to the line was the 9.76 m walk of Nara.
      const b = boxesOf[stop.station]!
      const o = walkStepOut(b, w.start[0], w.start[1])
      const direct: number[] = o ? [o[0], o[1]] : []
      const door = w.wps[w.wps.length - 1]
      walkLeg(b, o ? o[0] : w.start[0], o ? o[1] : w.start[1], door[0], door[1], direct)
      walkUnreverse(b, w.start[0], w.start[1], direct)
      const bound = Math.max(1.15 * length(pub), walkLength(w.start[0], w.start[1], direct))
      if (length(w) > bound + 1e-6 && !first) first = `${length(w).toFixed(2)} m donde bastaban ${bound.toFixed(2)}: ${where}`
    }
    if (pub && !same(w, pub)) {
      const r = length(w) / length(pub)
      if (w.boarder) ratioB = Math.max(ratioB, r)
      else ratioA = Math.max(ratioA, r)
      if (r > (w.boarder ? 2.5 : 2) && !first) first = `${r.toFixed(2)} veces lo publicado: ${where}`
    }
  })
  t.diagnostic(`giro máximo ${maxTurn.toFixed(0)}° (${turns} de más de 100°, todos el primer paso de una plaza pegada a una pieza); rodeo máximo ×${ratioB.toFixed(2)} subiendo, ×${ratioA.toFixed(2)} bajando`)
  assert.equal(first, '', first)
})

test('rodeo: la plaza de Nara junto a la columna (revisión: 9,76 m con un bucle de ida y vuelta) va derecha a la puerta', () => {
  const s = ART_STATION.nara
  const p = new Passengers(new THREE.Scene(), track, new THREE.PerspectiveCamera())
  Object.assign(p, { walkAroundOn: true })
  p.setPlatformObstacles(kitObstacles, artPlatformObstacles())
  const inside = p as unknown as Inside & { planWalk: (s: number, b: Float32Array, from: THREE.Vector2, pts: THREE.Vector2[], boarder: boolean) => { pts: number[]; length: number; published: number } | null }
  const side = inside.frames[s].side
  const home = new THREE.Vector2(side * 5.49, -15.51)
  const plan = inside.planWalk(s, inside.platformBoxes[s]!, home, [new THREE.Vector2(home.x, -14.4), new THREE.Vector2(side * 3.55, -14.4)], true)
  assert.ok(plan, 'la línea publicada pasa por la columna: hay rodeo')
  assert.ok(plan.length <= plan.published + 1e-6, `${plan.length.toFixed(2)} m frente a ${plan.published.toFixed(2)} publicados`)
  assert.ok(Math.abs(plan.pts.at(-2)! - 3.55) < 1e-6 && Math.abs(plan.pts.at(-1)! + 14.4) < 1e-6, 'acaba en la puerta')
})

test('walkGraph: con el grafo de la estación la ruta es la misma, punto por punto', () => {
  let legs = 0
  for (let s = 0; s < N; s++) {
    const b = boxesOf[s]
    if (!b) continue
    const graph = walkGraph(b)
    const r = mulberry(s + 1)
    for (let n = 0; n < 40; n++) {
      const g = PLATFORM_GEOM
      const pick = () => [g.inner + 0.3 + r() * (g.outer - g.inner - 0.6), (r() - 0.5) * (g.len - 1)] as const
      const [au, az] = pick()
      const [bu, bz] = pick()
      const a: number[] = []
      const c: number[] = []
      walkLeg(b, au, az, bu, bz, a)
      walkLeg(b, au, az, bu, bz, c, graph)
      assert.deepEqual(c, a, `${STATIONS[s].id}: (${au}, ${az}) → (${bu}, ${bz})`)
      legs++
    }
  }
  assert.ok(legs > 500)
})
