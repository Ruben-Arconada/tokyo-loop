// The long sweeps of npcLife.test.ts, as functions of WHICH cases they run (AGENTS.md, «Personajes», regla 12):
// the test runs the minimal cases that fail without each guard (checked with a mutant of it), the measure
// (scripts/measure/npcSweeps.ts) runs every case and prints its numbers. One body for both: they cannot drift.
// Each case's numbers are its own, so a sweep's result is the sum (or the extreme) over the cases it ran.
import * as THREE from 'three'
import { STREET, STREET_LIFE, ASIDE_IN, ASIDE_OUT, StreetLife, planStreetSpots, type StreetFrame, type StreetSpots } from '../../src/game/streetLife.ts'
import { worldStream } from '../../src/game/Rng.ts'
import { CAB_OFFSET } from '../../src/game/TrainConsist.ts'
import { drive, makeSink, mulberry, seenAt, sinkOf, spots, stationPlan, track, wallWorld, type KidInner } from './npcWorld.ts'

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

// ——— «nadie atraviesa una fila de colegiales» ——————————————————————————————

/** The plans of the aside sweep: the open test world, and one with a wall beside the 9.5 and 11.3 lanes past Nagoya. */
export type AsidePlan = 'open' | 'walled'
export interface AsideCase {
  station: string
  plan: AsidePlan
  bustle: number
  seed: number
}
/** Every case the test ran before it was cut (3 places × 2 bustles × 12 seeds). */
export const ASIDE_ALL: readonly AsideCase[] = (
  [['nagoya', 'open'], ['kamakura', 'open'], ['nagoya', 'walled']] as const
).flatMap(([station, plan]) => [0, 1].flatMap((bustle) => range(1, 12).map((seed) => ({ station, plan, bustle, seed }))))

let walledPlan: StreetSpots | null = null
// (A person of the 9.5 lane may only step in there, one of the 11.3 lane only out; planned once, when first asked.)
const asidePlan = (p: AsidePlan) => (p === 'open' ? spots : (walledPlan ??= planStreetSpots(track, wallWorld('nagoya', 60, 200, 10.6).world, worldStream('street-life'), { quiet: true })))

export interface AsideResult {
  pairs: number
  asideMoves: number
  pausedAside: number
  closest: number
  maxEase: number
  maxJump: number
  wrongSide: number
  stillSteps: number
  stillSlides: number
}
export const ASIDE_EASE_MAX = STREET_LIFE.sideRate * (1 / 60) + 1e-4

export function sweepAside(cases: readonly AsideCase[]): AsideResult {
  type Inner = { run: Int32Array; pos: Float32Array; spot: Int32Array; hold: Uint8Array; look: Uint8Array }
  const dt = 1 / 60
  let closest = Infinity
  let pairs = 0
  let asideMoves = 0
  let pausedAside = 0
  let maxEase = 0
  let maxJump = 0
  let wrongSide = 0
  let stillSteps = 0
  let stillSlides = 0
  for (const { station, plan: which, bustle, seed } of cases) {
    const plan = asidePlan(which)
    const life = new StreetLife(plan, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Inner
    const lastAside = new Float32Array(life.cap)
    const lastX = new Float32Array(life.cap)
    const lastZ = new Float32Array(life.cap)
    const lastG = new Int32Array(life.cap).fill(-9)
    drive(life, 2400, 0, station, (_f, _n, w) => {
      for (let i = 0; i < life.cap; i++) {
        const kind = life.kindOf(i)
        const adult = kind === 'walk' || kind === 'stand' ? !life.isKid(i) && !life.isTeacher(i) : false
        if (!adult) {
          lastG[i] = -9
          continue
        }
        const p = life.positionOf(i)
        const a = life.asideOf(i)
        const tag = life.groupOf(i) * 4 + (kind === 'walk' ? 1 : 2)
        if (lastG[i] === tag && !w.reseeded && w.appeared === 0 && w.left === 0) {
          const ease = Math.abs(a - lastAside[i])
          maxEase = Math.max(maxEase, ease)
          if (ease > 0) {
            asideMoves++
            if (life.pausedOf(i)) pausedAside++
            // A stander steps there: a walk frame (2–5, not a look), never its feet
            // still while it slides (revision: adults slid 0.5–0.8 u sideways at Yokohama and Nara).
            if (kind === 'stand') {
              const fr = life.frameOf(i)
              if (fr >= 2 && fr <= 5 && !X.look[i]) stillSteps++
              else stillSlides++
            }
          }
          // A walker covers at most its pace and the ease of its step aside in a frame (it used to land 0.8 u at once).
          maxJump = Math.max(maxJump, Math.hypot(p.x - lastX[i], p.z - lastZ[i]) - life.worldSpeedOf(i) * dt)
        }
        lastG[i] = tag
        lastAside[i] = a
        lastX[i] = p.x
        lastZ[i] = p.z
        // Aside only where the plan validated that side, at the spot (a stander) or both spots it is between.
        if (a !== 0) {
          const spot = kind === 'stand' ? X.spot[i] : -1
          let bits: number
          if (spot >= 0) bits = plan.aside[spot]
          else {
            const run = X.run[i]
            const len = plan.runLength[run]
            const c = Math.min(Math.max(X.pos[i], 0), len - 1)
            const k0 = Math.floor(c)
            bits = plan.aside[plan.runStart[run] + k0] & plan.aside[plan.runStart[run] + Math.min(len - 1, k0 + 1)]
          }
          if (!(bits & (a > 0 ? ASIDE_OUT : ASIDE_IN))) wrongSide++
        }
      }
      // Children of a file against every adult on their walkway.
      for (let i = 0; i < life.cap; i++) {
        if (life.kindOf(i) !== 'walk' || !life.isKid(i)) continue
        const a = life.positionOf(i)
        for (let j = 0; j < life.cap; j++) {
          const kind = life.kindOf(j)
          if (!kind || kind === 'bike' || life.isKid(j) || life.isTeacher(j) || X.run[j] !== X.run[i] || life.frameOf(j) < 0) continue
          const b = life.positionOf(j)
          const d = Math.hypot(a.x - b.x, a.z - b.z)
          if (d < 3) pairs++
          closest = Math.min(closest, d)
        }
      }
    }, 8, 1, 120, bustle)
  }
  return { pairs, asideMoves, pausedAside, closest, maxEase, maxJump, wrongSide, stillSteps, stillSlides }
}

// ——— «sin ningún lado libre la fila no tiembla» ———————————————————————————

export interface NoSideCase {
  station: string
  bustle: number
  seed: number
}
/** Every case the test ran before it was cut (3 places × 2 bustles × 12 seeds). */
export const NO_SIDE_ALL: readonly NoSideCase[] = ['nagoya', 'kamakura', 'takayama'].flatMap((station) =>
  [0, 1].flatMap((bustle) => range(1, 12).map((seed) => ({ station, bustle, seed }))),
)
export interface NoSideResult {
  pairs: number
  turns: number
  closest: number
  rapid: number
}

export function sweepNoSide(cases: readonly NoSideCase[]): NoSideResult {
  // A plan where nobody may step aside anywhere (the revision found 33–70 % of a village's path so, and the file
  // turned every frame over the adult: 0.00 u, thousands of turns ≤ 2 frames apart).
  type Inner = { run: Int32Array; dir: Int8Array }
  const none = { ...spots, aside: new Uint8Array(spots.count) }
  let closest = Infinity
  let pairs = 0
  let rapid = 0
  let turns = 0
  for (const { station, bustle, seed } of cases) {
    const life = new StreetLife(none, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Inner
    const lastDir = new Int8Array(life.cap)
    const lastTurn = new Int32Array(life.cap).fill(-9999)
    drive(life, 2400, 0, station, (_f, _n, w, k) => {
      for (let i = 0; i < life.cap; i++) {
        if (!(life.isKid(i) || life.isTeacher(i)) || w.reseeded) {
          lastDir[i] = 0
          continue
        }
        if (lastDir[i] && lastDir[i] !== X.dir[i]) {
          turns++
          // Two turns of a child within half a second: trembling on the spot.
          if (k - lastTurn[i] < 30) rapid++
          lastTurn[i] = k
        }
        lastDir[i] = X.dir[i]
        if (!life.isKid(i)) continue
        const a = life.positionOf(i)
        for (let j = 0; j < life.cap; j++) {
          const kind = life.kindOf(j)
          if (!kind || kind === 'bike' || life.isKid(j) || life.isTeacher(j) || X.run[j] !== X.run[i] || life.frameOf(j) < 0) continue
          const b = life.positionOf(j)
          const d = Math.hypot(a.x - b.x, a.z - b.z)
          if (d < 3) pairs++
          closest = Math.min(closest, d)
        }
      }
    }, 8, 1, 120, bustle)
  }
  return { pairs, turns, closest, rapid }
}

// ——— «acabada su hora, una fila vuelve a casa por el extremo que nadie ve» ——————————

export interface HomeCase {
  station: string
  from: number
  seed: number
}
/** Every case the test ran before it was cut (6 places × 2 distances × 3 seeds). */
export const HOME_ALL: readonly HomeCase[] = ['nagoya', 'tokyo', 'yokohama', 'kamakura', 'ginza', 'susukino'].flatMap((station) =>
  [40, 120].flatMap((from) => range(1, 3).map((seed) => ({ station, from, seed }))),
)
export interface HomeResult {
  watched: number
  gone: number
}

export function sweepHome(cases: readonly HomeCase[]): HomeResult {
  // A still cab after school (17:15): the files whose walkway has one end out of view turn for it and go there; the
  // revision found files walking the same stretch to and fro until the backstop took them at 20:00 in view.
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
  const seenAt = (f: StreetFrame, x: number, y: number, z: number) => {
    sphere.center.set(x, y + 0.9, z)
    return sphere.center.distanceTo(f.eye) < STREET.lodDistance + STREET.frustumPad && f.frustum!.intersectsSphere(sphere)
  }
  type Inner = { run: Int32Array; kid: Uint8Array; grp: Int32Array }
  let watched = 0
  let gone = 0
  for (const { station, from, seed } of cases) {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Inner
    const watch = new Set<number>()
    let picked = false
    drive(life, Math.round((19.9 - 16.9) * 1200), 0, station, (f) => {
      if (!picked && f.hour! >= 17.3) {
        picked = true
        for (let i = 0; i < life.cap; i++) {
          if (!life.kindOf(i) || !X.kid[i] || watch.has(X.grp[i])) continue
          const run = X.run[i]
          const a = spots.runStart[run]
          const b = a + spots.runLength[run] - 1
          if (seenAt(f, spots.x[a], spots.y[a], spots.z[a]) !== seenAt(f, spots.x[b], spots.y[b], spots.z[b])) watch.add(X.grp[i])
        }
        watched += watch.size
      }
      for (const g of watch) {
        let alive = false
        for (let i = 0; i < life.cap && !alive; i++) if (life.kindOf(i) && X.kid[i] && X.grp[i] === g) alive = true
        if (!alive) {
          gone++
          watch.delete(g)
        }
      }
    }, (k) => 16.9 + k / 1200, undefined, from)
  }
  return { watched, gone }
}

// ——— «una fila a la vista no va y viene haciendo guardia» ————————————————————

export interface ShuttleCase {
  station: string
  hour: number
  seed: number
  /** The test plan, or a station's surroundings (stationPlan, with links). */
  plan: 'spots' | 'station'
}
/** Every case the test ran before it was cut (5 places × 4 seeds × 2 plans). */
export const SHUTTLE_ALL: readonly ShuttleCase[] = (
  [['takayama', 8], ['nara', 16.4], ['ginza', 8], ['tokyo', 15], ['nagoya', 8.5]] as const
).flatMap(([station, hour]) => range(1, 4).flatMap((seed) => (['spots', 'station'] as const).map((plan) => ({ station, hour, seed, plan }))))
export interface ShuttleResult {
  turnsMax: number
  resumed: number
  groupsSeen: number
}

export function sweepShuttle(cases: readonly ShuttleCase[]): ShuttleResult {
  // Revision (jugando como Rubén): Takayama at 8:00 and Nara at 16:30, a file of 6 and two of 3 turning in a block
  // every 7–9 s over 4–6 m of a short walkway, in full view, for as long as the train stood there.
  type Inner = KidInner & { rest: Uint8Array }
  let turnsMax = 0
  let resumed = 0
  let groupsSeen = 0
  let station1: StreetSpots | null = null
  for (const { station, hour, seed, plan: which } of cases) {
    const plan = which === 'spots' ? spots : (station1 ??= stationPlan(true))
    const life = new StreetLife(plan, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Inner
    const way = new Map<number, number>()
    const turns = new Map<number, number[]>()
    const wasRest = new Set<number>()
    let t = 0
    drive(life, 3600, 0, station, (f, _n, w) => {
      t += f.dt
      if (w.reseeded) way.clear()
      const seenG = new Map<number, boolean>()
      for (let i = 0; i < life.cap; i++) {
        if (!life.isKid(i)) continue
        const g = X.grp[i]
        const y = sinkOf(life).offsets[(sinkOf(life).base + i) * 3 + 1]
        seenG.set(g, (seenG.get(g) ?? false) || seenAt(f, life.positionOf(i).x, y, life.positionOf(i).z))
        if (X.rest[i]) wasRest.add(g)
      }
      for (const [g, sn] of seenG) {
        let d = 0
        for (let i = 0; i < life.cap && !d; i++) if (life.isKid(i) && X.grp[i] === g && life.kindOf(i) === 'walk' && X.toRun[i] < 0) d = X.dir[i] * (1 + X.run[i])
        if (!d) continue
        const was = way.get(g)
        way.set(g, d)
        if (sn) groupsSeen++
        if (was === undefined || was === d || Math.abs(was) !== Math.abs(d)) continue
        if (wasRest.has(g)) resumed++
        if (!sn) continue
        const ts = turns.get(g) ?? []
        ts.push(t)
        turns.set(g, ts)
        turnsMax = Math.max(turnsMax, ts.filter((u) => u > t - 30).length)
      }
      for (const g of wasRest) if (!seenG.has(g)) wasRest.delete(g)
    }, (k) => hour + k / 1200, undefined, CAB_OFFSET, undefined, true)
  }
  return { turnsMax, resumed, groupsSeen }
}
