import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { worldStream } from '../src/game/Rng.ts'
import { PARCEL_CROSSINGS } from '../src/game/terrainArt.ts'
import { AmbienceTrack } from '../src/game/zoneAmbience.ts'
import { ASIDE_OUT, STREET, STREET_LIFE, StreetLife, planStreetSpots, streetBustle, streetGroundSampler, type StreetFrame, type StreetSink } from '../src/game/streetLife.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'

// ————————————————————————————————————————————————————————————————
// Nobody drawn on top of anybody (revision at 2413d75: pairs under 0.4 u for
// 5 s and more of a minute from the cab, 6–14 a case at Tokyo, 0–2
// published). The causes, measured in node over 40 cases: two walkers going
// one way on one walkway at nearly one pace (the quicker through the slower,
// 10–25 s); two on a walkway of a few spots with no side free crossing at
// every turn, or pacing past one standing; a stop on top of someone. One
// shared run of the measurer's case (a stop from 45 km/h in 14 s, 46 s
// standing, the clock running), and one test per guard: each fails with its
// guard taken out. (Its own file, beside npcLife's: the battery runs its
// files side by side, and npcLife is the longest.)
// ————————————————————————————————————————————————————————————————

const track = new Track()
const L = track.getLength()
const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)
const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
const ground = streetGroundSampler(track, (t) => ambience.sample(t).groundMineral.w, { parcels: true, groundTone: true, lots5: true })!
// (npcLife's test world: nothing blocked.)
const spots = planStreetSpots(track, { blocked: () => false, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }, worldStream('street-life'))

function makeSink(cap: number): StreetSink {
  const n = 10 + cap
  return { offsets: new Float32Array(n * 3), data: new Float32Array(n * 3), misc: new Float32Array(n * 2), base: 10, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5], kidRows: [9, 10] }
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

const sinkOf = (life: StreetLife) => (life as unknown as { sink: StreetSink }).sink
const seenSphere = new THREE.Sphere(new THREE.Vector3(), 1)
function seenAt(f: StreetFrame, x: number, y: number, z: number): boolean {
  seenSphere.center.set(x, y + 0.9, z)
  return seenSphere.center.distanceTo(f.eye) < STREET.lodDistance + STREET.frustumPad && f.frustum!.intersectsSphere(seenSphere)
}

type OverlapInner = {
  kind: Int8Array
  run: Int32Array
  pos: Float32Array
  dir: Int8Array
  aside: Float32Array
  swerve: Float32Array
  grp: Int32Array
  hold: Uint8Array
  pauseT: Float32Array
  crossWait: Int8Array
  toRun: Int32Array
  kid: Uint8Array
  teacher: Uint8Array
  wx: Float32Array
  wz: Float32Array
}
type OverlapCase = {
  /** Pairs of grown-ups under 0.4 u for 5 s and more of the minute, one of them seen. */
  pairs: number
  /** Samples of two grown-ups walking one walkway one way, level within 0.4 u along it, both on their way. */
  trailing: number
  /** Samples of two grown-ups walking one walkway opposite ways within 0.4 u of each other. */
  crossing: number
  /** Samples of a grown-up walking a narrow walkway (STREET_LIFE.narrowRun). */
  narrowWalk: number
  /** Stops begun, and of those with somebody within 0.8 u at the end of the frame (the others step after the check). */
  stops: number
  crowdedStops: number
  /** Mean people seen a sample. */
  seen: number
  /** Every frame: the nearest a grown-up (not a teacher) came to a child, and how far off its walkway's line one was drawn. */
  minKid: number
  maxOff: number
  /** Every frame: a grown-up still swerving (an offset of its own beside its step aside) with a child within reach of makeWay. */
  swerveByKid: number
  /** Every frame: a grown-up walker on its way whose feet stood still (a standing frame) while it moved. */
  slides: number
  /** The longest a grown-up walker on its way (no stop, no wait) stayed on one point (s). */
  stuck: number
  /** 5 Hz: two grown-ups both kept (waiting for a file, or stepped aside and still) under 0.4 u of each other. */
  keptPairs: number
  /** Every frame: the longest a grown-up stepped aside and still (a stop, a wait) showed one walk frame (s). */
  keptPose: number
  /** Every frame: a walker going up its walkway (dir > 0) swerving to the inner side (ASIDE_IN). */
  swerveIn: number
  /** Groups of grown-ups born with less than STREET_LIFE.groupWalk of their walkway left to walk (company). */
  bornStrung: number
  /** Every frame: a member of a group of grown-ups so spread along its walkway that less than groupWalk is left
   * turning round with it (a pace on the spot at either end). */
  strungTurns: number
}
const overlapCases = new Map<string, OverlapCase>()
function narrowWalkway(plan: typeof spots, run: number): boolean {
  if (run < 0 || plan.runLength[run] >= STREET_LIFE.narrowRun) return false
  for (let q = 0; q < plan.runLength[run]; q++) if (plan.aside[plan.runStart[run] + q] === 0) return true
  return false
}
/** A plan where nobody may step aside anywhere: every walkway under STREET_LIFE.narrowRun is narrow. */
const noSide = { ...spots, aside: new Uint8Array(spots.count) }
function overlapCase(station: string, hour: number, seed: number, plan = spots, tag = plan === spots ? '' : ' (no side)'): OverlapCase {
  const key = `${station}@${hour}#${seed}${tag}`
  const done = overlapCases.get(key)
  if (done) return done
  const si = STATIONS.findIndex((s) => s.id === station)
  const life = new StreetLife(plan, makeSink(120), mulberry(seed * 7919 + si * 31 + hour), { life: true, kids: true })
  const X = life as unknown as OverlapInner & { easing: Uint8Array; look: Uint8Array }
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.3, 9000)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const right = new THREE.Vector3()
  const fwd = new THREE.Vector3()
  const dt = 1 / 60
  const v0 = (45 / 3.6) * 0.32
  const arrive = 14
  const d0 = (v0 * arrive) / 2
  const T0 = markers[si] + CAB_OFFSET / L
  const near = new Map<number, number>()
  const out: OverlapCase = { pairs: 0, trailing: 0, crossing: 0, narrowWalk: 0, stops: 0, crowdedStops: 0, seen: 0, minKid: Infinity, maxOff: 0, swerveByKid: 0, slides: 0, stuck: 0, keptPairs: 0, keptPose: 0, swerveIn: 0, bornStrung: 0, strungTurns: 0 }
  const poseT = new Float32Array(life.cap)
  const poseFrame = new Int32Array(life.cap).fill(-1)
  const lastDir = new Int8Array(life.cap)
  const lastSwerve = new Float32Array(life.cap)
  const groupsSeen = new Set<number>()
  const sink = sinkOf(life)
  // A group of grown-ups walking one walkway: what of it is left to walk (spots), or Infinity.
  const leftOf = (id: number) => {
    let lo = Infinity
    let hi = -Infinity
    let run = -1
    for (let j = 0; j < life.cap; j++) {
      if (X.kind[j] < 0 || X.grp[j] !== id) continue
      if (X.kind[j] !== 0 || X.kid[j] === 1 || X.teacher[j] === 1 || (run >= 0 && X.run[j] !== run)) return Infinity
      run = X.run[j]
      lo = Math.min(lo, X.pos[j])
      hi = Math.max(hi, X.pos[j])
    }
    return run < 0 ? Infinity : plan.runLength[run] - 1 - (hi - lo)
  }
  const kept = (i: number) => (X.kind[i] === 0 && X.hold[i] === 1) || (X.aside[i] !== 0 && (X.kind[i] === 1 || X.pauseT[i] > 0 || X.hold[i] === 1))
  const paused = new Uint8Array(life.cap)
  const lastX = new Float32Array(life.cap)
  const lastZ = new Float32Array(life.cap)
  const lastPos = new Float32Array(life.cap).fill(NaN)
  const still = new Float32Array(life.cap)
  const kidList = new Int32Array(life.cap)
  let kid2 = Infinity
  // (A hand inside makeWay's reach: a child steps after the grown-up's swerve in the frame.)
  const reach2 = (STREET_LIFE.sideNear - 0.1) ** 2
  const adult = (i: number) => X.kind[i] >= 0 && X.kind[i] !== 2 && X.kid[i] === 0 && X.teacher[i] === 0
  const going = (i: number) => X.kind[i] === 0 && X.pauseT[i] <= 0 && !X.hold[i] && !X.crossWait[i]
  let samples = 0
  for (let k = 0; k <= 3600; k++) {
    const t = k * dt
    const tt = Math.min(t, arrive)
    const eyeT = (((T0 - (d0 - v0 * (tt - (tt * tt) / (2 * arrive))) / L) % 1) + 1) % 1
    track.pointAt(eyeT, p)
    track.tangentAt(eyeT, tg)
    cam.position.set(p.x, p.y + 3.15, p.z)
    cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
    cam.updateMatrixWorld()
    right.setFromMatrixColumn(cam.matrixWorld, 0)
    fwd.setFromMatrixColumn(cam.matrixWorld, 2)
    const f: StreetFrame = {
      dt,
      eye: cam.position.clone(),
      eyeT,
      urbanity: ambience.sample(eyeT).urbanity,
      frustum: new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)),
      rightX: right.x,
      rightZ: right.z,
      fwdX: -fwd.x,
      fwdZ: -fwd.z,
      night: 0,
      hour: hour + t / 20,
      bustle: streetBustle(si),
    }
    const w = life.update(f)
    const cut = w.reseeded
    // Every frame: the stops begun; the children's room and the line; the feet; who stays put.
    let kids = 0
    for (let j = 0; j < life.cap; j++) if (X.kind[j] >= 0 && X.kid[j] === 1 && X.teacher[j] === 0) kidList[kids++] = j
    for (let i = 0; i < life.cap; i++) {
      const isAdult = adult(i)
      const now = X.kind[i] === 0 && X.pauseT[i] > 0 ? 1 : 0
      if (now && !paused[i] && isAdult) {
        out.stops++
        for (let j = 0; j < life.cap; j++)
          if (j !== i && X.kind[j] >= 0 && X.kind[j] !== 2 && Math.hypot(X.wx[j] - X.wx[i], X.wz[j] - X.wz[i]) < 0.8) {
            out.crowdedStops++
            break
          }
      }
      paused[i] = now
      if (!isAdult) {
        lastPos[i] = NaN
        poseT[i] = 0
        continue
      }
      // Stepped aside and waiting for a file, done stepping: standing (the shader's sway), not one walk frame held.
      // (A stop of its own — pauseT — shows a stander's shifts, looks included, aside or not, as published: there only
      // a stride held counts.)
      const mode = sink.data[(sink.base + i) * 3 + 1]
      const fr = life.frameOf(i)
      const waits = X.pauseT[i] > 0 ? X.look[i] === 0 : X.hold[i] === 1
      if (!cut && X.kind[i] === 0 && X.aside[i] !== 0 && waits && !X.easing[i] && mode === 3 && fr === poseFrame[i]) poseT[i] += dt
      else poseT[i] = 0
      poseFrame[i] = mode === 3 ? fr : -1
      out.keptPose = Math.max(out.keptPose, poseT[i])
      // (Swerving in, not easing back from a swerve kept through a turn at the walkway's end.)
      if (X.kind[i] === 0 && X.dir[i] > 0 && X.dir[i] === lastDir[i] && X.swerve[i] < lastSwerve[i]) out.swerveIn++
      lastSwerve[i] = X.swerve[i]
      if (X.kind[i] === 0 && X.grp[i] >= 0) {
        if (!groupsSeen.has(X.grp[i])) {
          groupsSeen.add(X.grp[i])
          if (!cut && leftOf(X.grp[i]) < STREET_LIFE.groupWalk - 1e-6) out.bornStrung++
        } else if (!cut && X.dir[i] !== lastDir[i] && leftOf(X.grp[i]) < STREET_LIFE.groupWalk - 1e-6) out.strungTurns++
      }
      lastDir[i] = X.dir[i]
      out.maxOff = Math.max(out.maxOff, Math.abs(life.asideOf(i)))
      let byKid = false
      for (let q = 0; q < kids; q++) {
        const j = kidList[q]
        const d2 = (X.wx[j] - X.wx[i]) ** 2 + (X.wz[j] - X.wz[i]) ** 2
        if (d2 < kid2) kid2 = d2
        if (d2 < reach2) byKid = true
      }
      if (byKid && X.swerve[i] !== 0) out.swerveByKid++
      const walking = X.kind[i] === 0 && going(i) && X.toRun[i] < 0
      if (walking && !cut && lastPos[i] === lastPos[i]) {
        const moved2 = (X.wx[i] - lastX[i]) ** 2 + (X.wz[i] - lastZ[i]) ** 2
        if (moved2 > 1e-6 && moved2 < 0.04 && life.frameOf(i) >= 0 && life.frameOf(i) <= 1) out.slides++
        still[i] = X.pos[i] === lastPos[i] ? still[i] + dt : 0
        out.stuck = Math.max(out.stuck, still[i])
      } else still[i] = 0
      lastPos[i] = walking ? X.pos[i] : NaN
      lastX[i] = X.wx[i]
      lastZ[i] = X.wz[i]
    }
    if (k % 12 !== 0) continue
    // 5 Hz: who is seen, who is on top of whom.
    samples++
    for (let i = 0; i < life.cap; i++) {
      if (X.kind[i] < 0 || X.kind[i] === 2 || life.frameOf(i) < 0) continue
      const y = sinkOf(life).offsets[(sinkOf(life).base + i) * 3 + 1]
      if (Math.hypot(X.wx[i] - f.eye.x, X.wz[i] - f.eye.z) <= 110 && seenAt(f, X.wx[i], y, X.wz[i])) out.seen++
      if (X.kind[i] === 0 && adult(i) && narrowWalkway(plan, X.run[i])) out.narrowWalk++
    }
    for (let i = 0; i < life.cap; i++) {
      if (!adult(i) || life.frameOf(i) < 0) continue
      for (let j = i + 1; j < life.cap; j++) {
        if (!adult(j) || life.frameOf(j) < 0) continue
        // (Squared: an O(n²) at 5 Hz.)
        if ((X.wx[j] - X.wx[i]) ** 2 + (X.wz[j] - X.wz[i]) ** 2 >= 0.16) continue
        const yi = sinkOf(life).offsets[(sinkOf(life).base + i) * 3 + 1]
        if (seenAt(f, X.wx[i], yi, X.wz[i]) || seenAt(f, X.wx[j], yi, X.wz[j])) near.set(i * 1000 + j, (near.get(i * 1000 + j) ?? 0) + 0.2)
        if (kept(i) && kept(j)) out.keptPairs++
        if (X.kind[i] !== 0 || X.kind[j] !== 0 || X.run[i] !== X.run[j] || (X.grp[i] >= 0 && X.grp[i] === X.grp[j])) continue
        if (X.dir[i] !== X.dir[j]) out.crossing++
        else if (going(i) && going(j) && X.aside[i] === X.aside[j]) out.trailing++
      }
    }
  }
  for (const s of near.values()) if (s >= 5) out.pairs++
  out.minKid = Math.sqrt(kid2)
  out.seen /= samples
  overlapCases.set(key, out)
  return out
}
// Tokyo and Nagoya, morning and lunchtime: at 2413d75 these ten see 7 pairs on top of each other ≥ 5 s (this test
// world's plan, nothing blocked: the game's, measured in the browser, 4–12 a case), 1 693 samples of one walking
// through another going its way and 2 316 of two crossing through each other.
const OVERLAP_CASES: [string, number, number][] = [
  ['tokyo', 13, 1],
  ['tokyo', 13, 2],
  ['tokyo', 13, 3],
  ['tokyo', 13, 4],
  ['tokyo', 8, 2],
  ['nagoya', 13, 3],
  ['nagoya', 8, 1],
  ['nagoya', 8, 2],
  ['nagoya', 8, 3],
  ['nagoya', 8, 4],
]
const overlapAll = () => OVERLAP_CASES.map(([s, h, seed]) => ({ name: `${s}@${h}#${seed}`, ...overlapCase(s, h, seed) }))
const sumOf = (k: keyof OverlapCase) => overlapAll().reduce((a, c) => a + c[k], 0)
const worstOf = (k: keyof OverlapCase, most: boolean) => overlapAll().reduce((a, c) => (most ? Math.max(a, c[k]) : Math.min(a, c[k])), most ? -Infinity : Infinity)

test('calle con vida: nadie encima de nadie — de 7 parejas a menos de 0,4 u ≥ 5 s del minuto a ≤ 2 en diez casos, con la misma gente a la vista', () => {
  const pairs = sumOf('pairs')
  assert.ok(pairs <= 2, `${pairs} parejas una encima de otra ≥ 5 s`)
  // (At 2413d75 these ten see 58.7 a sample by this proxy, frustum and 110 u: −5 % at most.)
  const seen = sumOf('seen') / OVERLAP_CASES.length
  assert.ok(seen >= 55.7, `${seen.toFixed(1)} a la vista`)
})

test('calle con vida: quien alcanza a otro que va por su camino en su sentido va detrás de él, no lo atraviesa (followGap) — y nadie se queda clavado detrás', () => {
  // (22 with it — one just turned, one stepping off a hold —, 2 013 without it.)
  const trailing = sumOf('trailing')
  assert.ok(trailing <= 40, `${trailing} muestras de dos andando juntos uno dentro de otro`)
  // Following is walking at the pace of the one ahead, not standing behind it: no grown-up on its way stays on one
  // point (two level on one point would each wait for the other for ever without the lower slot leading).
  const stuck = worstOf('stuck', true)
  assert.ok(stuck <= 4, `un adulto en camino ${stuck.toFixed(1)} s en el mismo punto`)
})

test('calle con vida: dos que se cruzan en un camino se apartan cada uno a su lado (swerve), no se atraviesan', () => {
  // (146 with it — where neither side is free they cross as published, a moment —, 2 322 without it.)
  const crossing = sumOf('crossing')
  assert.ok(crossing <= 300, `${crossing} muestras de dos cruzándose a menos de 0,4 u`)
})

test('calle con vida: un desvío nunca se suma a apartarse por los niños — con un niño cerca solo hay un paso a un lado, ningún adulto más cerca de él que passRoom ni más lejos de su línea que sideStep', () => {
  // (At 866e646 a swerve frozen through a wait for a file was added to the step aside: 1.45 u off a 1 u side, and
  // 0.90 u from a child — in the game's plan at Nagoya and Dōtonbori at 8:00. Here, in this test world, it shows as
  // a swerve kept with a child in makeWay's reach: 866 frames in these ten cases, 502 at Nagoya 13:00 seed 1. The
  // side it swerves to is the plan's: npcLife's «nadie atraviesa una fila» asks asideOf, both offsets together.)
  const byKid = sumOf('swerveByKid')
  assert.equal(byKid, 0, `${byKid} fotogramas de un adulto desviado con un niño a su alcance`)
  // (kidRoom, but passRoom for one waiting stepped aside that a child passes: adultCloser.)
  const minKid = worstOf('minKid', false)
  const maxOff = worstOf('maxOff', true)
  assert.ok(minKid >= STREET_LIFE.passRoom - 1e-3, `un adulto a ${minKid.toFixed(3)} u de un niño`)
  assert.ok(maxOff <= STREET_LIFE.sideStep + 1e-4, `un adulto a ${maxOff.toFixed(3)} u de su línea`)
})

test('calle con vida: quien se desvía andando da pasos — sus pies no se quedan quietos mientras se mueve', () => {
  // (Kept behind someone it follows, a walker swerving sideways showed its standing frame: 20 → 38 slides in the
  // browser at 866e646.)
  const slides = sumOf('slides')
  assert.equal(slides, 0, `${slides} fotogramas de un adulto deslizándose`)
})

test('calle con vida: nadie se para encima de otro (stopRoom), y las paradas siguen ahí', () => {
  // (Without the guard 66 of 1 018.)
  const stops = sumOf('stops')
  const crowded = sumOf('crowdedStops')
  assert.ok(stops > 800, `${stops} paradas`)
  assert.equal(crowded, 0, `${crowded} de ${stops} paradas con alguien a menos de 0,8 u`)
})

test('calle con vida: en un camino corto sin ningún lado libre nadie va y viene — quien andaría se queda de pie allí (narrowRun)', () => {
  // In a plan with no side free anywhere, where every walkway under narrowRun is narrow.
  let walking = 0
  let seen = 0
  for (const [station, hour, seed] of [['tokyo', 13, 1], ['nagoya', 8, 3]] as const) {
    const c = overlapCase(station, hour, seed, noSide)
    walking += c.narrowWalk
    seen += c.seen
  }
  assert.equal(walking, 0, `${walking} muestras de un adulto andando un camino estrecho`)
  // (61.0 a sample at 2413d75.)
  assert.ok(seen / 2 >= 58, `${(seen / 2).toFixed(1)} a la vista: quien andaría se queda, no se va`)
})

// A walker can take a shortcut through a car park, but cannot stop there.
// Pick a pavement in view with clear ground for the full retry window.
function testPavement(run: number, min: number, eye: THREE.Vector3): boolean {
  const size = spots.runLength[run]
  if (size < min) return false
  const mid = spots.runStart[run] + (size >> 1)
  if (Math.hypot(spots.x[mid] - eye.x, spots.z[mid] - eye.z) >= STREET.lodDistance) return false
  for (let k = mid - 4; k <= mid + 4; k++) if (spots.walkOnly[k]) return false
  return true
}

/** Two lone walkers made twins (one walkway, one point, one sense, one pace) half way along a long walkway, a hair
 * aside of each other (`aside`, −aside), then 1 s: how far either walked, and how far apart they ended (u). */
function twins(aside: number, slowLead = false): { moved: number; apart: number; followerMode: number } {
  const si = STATIONS.findIndex((s) => s.id === 'tokyo')
  const life = new StreetLife(spots, makeSink(120), mulberry(5), { life: true, kids: false })
  const X = life as unknown as Record<string, unknown> & { kind: Int8Array; run: Int32Array; pos: Float32Array; grp: Int32Array; pauseT: Float32Array; nextPause: Float32Array; speed: Float32Array }
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.3, 9000)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const eyeT = markers[si] + CAB_OFFSET / L
  track.pointAt(eyeT, p)
  track.tangentAt(eyeT, tg)
  cam.position.set(p.x, p.y + 3.15, p.z)
  cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
  cam.updateMatrixWorld()
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
  const frame = (k: number): StreetFrame => ({ dt: 1 / 60, eye: cam.position, eyeT, urbanity: ambience.sample(eyeT).urbanity, frustum, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night: 0, hour: 12 + k / 72000, bustle: streetBustle(si) })
  for (let k = 0; k < 60; k++) life.update(frame(k))
  // Two lone walkers on their way, the second on a walkway long enough to walk 2 s from its middle.
  const walkers: number[] = []
  for (let i = 0; i < life.cap; i++) if (X.kind[i] === 0 && X.grp[i] < 0 && X.speed[i] > 0) walkers.push(i)
  const lead = walkers.find((i) => testPavement(X.run[i], 12, cam.position))
  assert.ok(lead !== undefined && walkers.length >= 2, 'dos que andan solos')
  const other = walkers.find((i) => i !== lead)!
  const [a, b] = lead < other ? [lead, other] : [other, lead]
  // b becomes a's twin, slot for slot (its walkway, its point, its sense, its pace), half way along the walkway.
  X.pos[lead] = (spots.runLength[X.run[lead]] - 1) / 2
  const twin = lead === a ? b : a
  for (const k of ['kind', 'spot', 'run', 'pos', 'dir', 'speed', 'phase', 'flip', 'wx', 'wz', 'gait', 'fpu', 'cyc', 'aside', 'swerve', 'look', 'swayPh'])
    (X[k] as Float32Array)[twin] = (X[k] as Float32Array)[lead]
  for (const i of [a, b]) {
    X.pauseT[i] = 0
    X.nextPause[i] = 99
  }
  ;(X.aside as unknown as Float32Array)[a] = aside
  ;(X.aside as unknown as Float32Array)[b] = -aside
  // Slow lead: a ahead a body (followGap) at a twentieth of b's pace — b can only creep after it.
  const dirA = (X.dir as unknown as Int8Array)[a]
  if (slowLead) {
    X.speed[a] *= 0.05
    X.pos[b] = X.pos[a] - (dirA * STREET_LIFE.followGap) / STREET.pitch
  }
  const from = X.pos[a]
  for (let k = 60; k < 120; k++) life.update(frame(k))
  const wx = X.wx as unknown as Float32Array
  const wz = X.wz as unknown as Float32Array
  const sink = sinkOf(life)
  return { moved: Math.max(Math.abs(X.pos[a] - from), Math.abs(X.pos[b] - from)), apart: Math.hypot(wx[a] - wx[b], wz[a] - wz[b]), followerMode: sink.data[(sink.base + b) * 3 + 1] }
}

test('calle con vida: dos que van a la par por el mismo punto no se esperan el uno al otro — uno sigue, el otro va detrás', () => {
  // Two grown-ups walking one walkway in one sense, level to the hundredth: without the tie-break (the lower slot
  // leads) each takes the other for the one ahead and both stand there for good.
  const { moved } = twins(0)
  assert.ok(moved > 0.2, `los dos siguen en el mismo punto (${moved.toFixed(3)} sitios en 1 s)`)
  // …and a hair aside of each other (makeWay's first step, 0.03 u each way) they are still on one line: one follows.
  // (Taken as two lines, neither followed: 0.00 u apart 19 s at Nagoya 13:00, in the game's plan.)
  const { apart } = twins(0.03)
  assert.ok(apart > 0.4, `dos a la par a ${apart.toFixed(2)} u tras 1 s`)
})

test('calle con vida: quien va detrás de uno casi parado se queda de pie, no avanza a rastras en un fotograma de su zancada', () => {
  // (Creeping a tenth of its pace or less, its stride's frame held: 0.8 s on frame 4, 0.002 u on, at Tokyo 8:00 in the
  // game's plan. Standing is the shader's sway, MODE_IDLE.)
  const { followerMode } = twins(0, true)
  assert.equal(followerMode, 0, `el de detrás en modo ${followerMode}`)
})

test('calle con vida: dos que esperan a la misma fila no se apartan al mismo punto — ni al apartarse, ni andando apartados hasta el que ya espera', () => {
  // (Revision of 852f05e: a stander and a walker 0.03 u apart for 8 s at Takayama 8:00, both stepped aside for one
  // file; a second walker walking on aside up to the point where the first stood. 87 samples in the ten cases at
  // 852f05e; one with the guards — a moment as one steps off and the other on. Without sideTaken, 64 of them.)
  const kept = sumOf('keptPairs')
  assert.ok(kept <= 2, `${kept} muestras de dos adultos que esperan a menos de 0,4 u`)
  // Walking on aside up to one waiting there (keptAhead): Nara 13:00, seed 4 — 2 samples without it, none with it.
  const nara = overlapCase('nara', 13, 4).keptPairs
  assert.equal(nara, 0, `${nara} muestras en Nara de un adulto andando apartado hasta el que espera`)
})

test('calle con vida: quien se ha apartado y espera está de pie (el vaivén del sombreador), no en una zancada ni en un perfil 3/5', () => {
  // (At 852f05e a walker stepped aside and waiting showed its look — frames 3 and 5, the body still — up to 8.2 s
  // here, and a walker stopped as the file came kept the last frame of its steps: 2.4 s in view at Takayama 13:00.)
  // (Stopped a moment as the file came, it stepped aside and kept its last walk frame: 0.77 s at Nagoya 13:00 seed 6
  // without the stand at the end of the step aside.)
  const pose = Math.max(worstOf('keptPose', true), overlapCase('nagoya', 13, 6).keptPose)
  assert.ok(pose <= 0.6, `un adulto apartado y quieto ${pose.toFixed(2)} s en un fotograma de paso`)
})

test('calle con vida: un grupo nace con su largo y dos sitios más de camino (groupWalk), y uno estirado no se da la vuelta entero — se separa', () => {
  // Born: never with less than groupWalk of its walkway left (company). (Without the rule, one here at Tokyo 13:00.)
  const born = sumOf('bornStrung')
  assert.equal(born, 0, `${born} grupos nacidos sin sitio para andar`)
  // Stretched since (one followed a slower stranger): turned as one, each of it turned on its spot at either end of
  // the walkway — 20 s in view at Tokyo 8:00 (M3 of the review). A pair put head at one end and tail at the other:
  // the tail walks on, it does not pace its end.
  const si = STATIONS.findIndex((s) => s.id === 'tokyo')
  const life = new StreetLife(spots, makeSink(120), mulberry(11), { life: true, kids: false })
  const X = life as unknown as { kind: Int8Array; run: Int32Array; pos: Float32Array; dir: Int8Array; grp: Int32Array; pauseT: Float32Array; nextPause: Float32Array; speed: Float32Array }
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.3, 9000)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const eyeT = markers[si] + CAB_OFFSET / L
  track.pointAt(eyeT, p)
  track.tangentAt(eyeT, tg)
  cam.position.set(p.x, p.y + 3.15, p.z)
  cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
  cam.updateMatrixWorld()
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
  const frame = (k: number): StreetFrame => ({ dt: 1 / 60, eye: cam.position, eyeT, urbanity: ambience.sample(eyeT).urbanity, frustum, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night: 0, hour: 12 + k / 72000, bustle: streetBustle(si) })
  let k = 0
  let pair: [number, number] | undefined
  for (; k < 600 && !pair; k++) {
    life.update(frame(k))
    for (let i = 0; i < life.cap && !pair; i++) {
      if (X.kind[i] !== 0 || X.grp[i] < 0) continue
      const mates: number[] = []
      for (let j = 0; j < life.cap; j++) if (X.kind[j] >= 0 && X.grp[j] === X.grp[i]) mates.push(j)
      if (mates.length === 2 && mates.every((j) => X.kind[j] === 0 && X.run[j] === X.run[i])) pair = [mates[0], mates[1]]
    }
  }
  assert.ok(pair, 'dos que andan juntos')
  const [head, tail] = pair
  const top = spots.runLength[X.run[head]] - 1
  // Both walking up the walkway: the head a step short of its end, the tail at the bottom (a stretch of 1 left).
  X.pos[head] = top - 0.05
  X.pos[tail] = 0.05
  for (const i of pair) {
    X.dir[i] = 1
    X.pauseT[i] = 0
    X.nextPause[i] = 99
  }
  for (let n = 0; n < 180; n++) life.update(frame(k + n))
  assert.ok(X.pos[tail] > 0.05 + 1, `la cola se quedó en su extremo (${X.pos[tail].toFixed(2)} de ${top})`)
})

test('calle con vida: al pasar a uno quieto se desvía al otro lado si el suyo no está libre (swerve, meet 2)', () => {
  // A plan where only the inner side (ASIDE_IN) is free: a walker going up its walkway (its own side, the outer,
  // taken) passes one still on the inner one. Without that branch, never.
  const inner = { ...spots, aside: spots.aside.map((b) => b & ~ASIDE_OUT) }
  const c = overlapCase('tokyo', 13, 1, inner, ' (inner)')
  assert.ok(c.swerveIn > 0, `${c.swerveIn} fotogramas de un desvío hacia dentro`)
})

/**
 * A lone walker (a) whose stop falls due half way along a long walkway, and a second (b) on it walking its way
 * `behind` spots back (negative: ahead of it, walking away — or, `face`, coming at it; Infinity: nobody), in `plan`,
 * for `secs` s: did a stop, for how long, how near did the two come (u) and for how long under 0.4 u (s)? `bustle`
 * is the street's (Tokyo's by default; 0 is a village's: a rural pace and a rural stop); `roll`, if given, is every
 * die of the frame the stop falls due on (0.999: the longest stop of its street). `pace` is b's pace over a's (1 by
 * default), and `behind` may ask for it (spots/s). `releaseAt`, if given, takes b off the street that many seconds in;
 * `first` is when a's first stop began (s; Infinity: none). (Seeded: the same people and the same steps every run.)
 */
function stopAhead(plan: typeof spots, behind: number | ((speed: number) => number), secs: number, o: { bustle?: number; roll?: number; face?: boolean; pace?: number; releaseAt?: number } = {}): { stopped: boolean; nearest: number; stop: number; under: number; first: number } {
  const si = STATIONS.findIndex((s) => s.id === 'tokyo')
  const dice = mulberry(5)
  let roll = -1
  const life = new StreetLife(plan, makeSink(120), () => (roll >= 0 ? roll : dice()), { life: true, kids: false })
  const X = life as unknown as Record<string, unknown> & { kind: Int8Array; run: Int32Array; pos: Float32Array; dir: Int8Array; grp: Int32Array; pauseT: Float32Array; nextPause: Float32Array; speed: Float32Array; wx: Float32Array; wz: Float32Array }
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.3, 9000)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const eyeT = markers[si] + CAB_OFFSET / L
  track.pointAt(eyeT, p)
  track.tangentAt(eyeT, tg)
  cam.position.set(p.x, p.y + 3.15, p.z)
  cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
  cam.updateMatrixWorld()
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
  const bustle = o.bustle ?? streetBustle(si)
  const frame = (k: number): StreetFrame => ({ dt: 1 / 60, eye: cam.position, eyeT, urbanity: ambience.sample(eyeT).urbanity, frustum, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night: 0, hour: 12 + k / 72000, bustle })
  for (let k = 0; k < 60; k++) life.update(frame(k))
  const walkers: number[] = []
  for (let i = 0; i < life.cap; i++) if (X.kind[i] === 0 && X.grp[i] < 0 && X.speed[i] > 0) walkers.push(i)
  const a = walkers.find((i) => testPavement(X.run[i], 16, cam.position))
  assert.ok(a !== undefined && walkers.length >= 2, 'dos que andan solos')
  const b = walkers.find((i) => i !== a)!
  // Nobody else on a's walkway: the two are alone on it.
  for (let j = 0; j < life.cap; j++) if (j !== a && j !== b && X.kind[j] >= 0 && X.run[j] === X.run[a]) (life as unknown as { release(j: number): void }).release(j)
  X.pos[a] = (plan.runLength[X.run[a]] - 1) / 2
  for (const k of ['kind', 'spot', 'run', 'pos', 'dir', 'speed', 'phase', 'flip', 'wx', 'wz', 'gait', 'fpu', 'cyc', 'aside', 'swerve', 'look', 'swayPh'])
    (X[k] as Float32Array)[b] = (X[k] as Float32Array)[a]
  if (o.face) X.dir[b] = -X.dir[a]
  X.speed[b] = X.speed[a] * (o.pace ?? 1)
  const back = typeof behind === 'number' ? behind : behind(X.speed[b])
  if (back === Infinity) (life as unknown as { release(j: number): void }).release(b)
  else X.pos[b] = X.pos[a] - X.dir[a] * back
  X.pauseT[a] = 0
  X.pauseT[b] = 0
  X.nextPause[a] = 0.001
  X.nextPause[b] = 99
  let stopped = false
  let stop = 0
  let nearest = Infinity
  let under = 0
  let first = Infinity
  let gone = back === Infinity
  for (let k = 60; k < 60 + secs * 60; k++) {
    roll = k === 60 && o.roll !== undefined ? o.roll : -1
    if (!gone && o.releaseAt !== undefined && k === 60 + Math.round(o.releaseAt * 60)) {
      (life as unknown as { release(j: number): void }).release(b)
      gone = true
    }
    life.update(frame(k))
    if (X.pauseT[a] > 0 && !stopped) first = (k - 60) / 60
    if (X.pauseT[a] > 0) stopped = true
    stop = Math.max(stop, X.pauseT[a])
    if (gone) continue
    const d = Math.hypot(X.wx[a] - X.wx[b], X.wz[a] - X.wz[b])
    nearest = Math.min(nearest, d)
    if (d < 0.4) under += 1 / 60
  }
  return { stopped, nearest, stop, under, first }
}

test('calle con vida: nadie se para donde no hay lado libre si alguien viene por su camino — tendría que atravesarlo (comingThrough)', () => {
  // (In the game's plan a stop on a no-side stretch was all the pairs on top of each other for 5 s and more at
  // Takayama 13:00 with the cab standing: 13 pairs P= in 300 cases of 68 s, seeds 1401–1700, before the guard; 0 with it.)
  // No side free anywhere, one walking up a spot behind, 6 s: the stop is put off and the two keep a body apart.
  // (Without the guard it stops, and the other walks through it: 0.208 u, this seed.)
  const coming = stopAhead(noSide, 1, 6)
  assert.ok(coming.nearest >= 0.4, `el de detrás lo atravesó: a ${coming.nearest.toFixed(3)} u`)
  assert.equal(coming.stopped, false, `se paró con otro viniendo detrás (a ${coming.nearest.toFixed(2)} u)`)
  // The stop put off is retried a second later, not lost: the other gone at 2 s, it stops within a second and a half
  // (a stop lost would come back pauseEvery later: 8 s at the soonest).
  const retried = stopAhead(noSide, 1, 4, { releaseAt: 2 })
  assert.ok(retried.first >= 2 && retried.first < 3.5, `con el otro ya ido a los 2 s, la parada llegó a los ${retried.first.toFixed(2)} s`)
  // …but alone on its walkway it stops where it would, and with its sides free it stops though one is coming: the
  // other swerves past it.
  assert.equal(stopAhead(noSide, Infinity, 1).stopped, true, 'solo en su camino, sin lado libre, no se paró')
  assert.equal(stopAhead(spots, 1, 1).stopped, true, 'con lado libre no se paró')
})

test('calle con vida: comingThrough cuenta a quien llegaría antes de que acabe la parada, y a nadie más — ventana, cuerpo y sentido', () => {
  // A village's longest stop (bustle 0, the die at 0.999: 5 s) on a stretch with no side free.
  const body = STREET_LIFE.followGap / STREET.pitch
  const longest = { bustle: 0, roll: 0.999 }
  const T = STREET_LIFE.pauseRural[1]
  // Beyond the window (it would come a body and a third of a spot past the stop's end): it stops, and neither while
  // stopped nor in the 4 s after do the two come under 0.4 u. (A window too wide would put this stop off too.)
  const beyond = stopAhead(noSide, (v) => v * T + body + 0.3, T + 4, longest)
  assert.equal(beyond.stopped, true, `con el otro más allá de la ventana no se paró`)
  assert.ok(beyond.nearest >= 0.4, `más allá de la ventana, a ${beyond.nearest.toFixed(3)} u`)
  // The window is the pace of the one coming, not the stopped one's: the same, the other at two thirds of a's pace —
  // a window at a's (or the quicker's) pace would reach it and put the stop off, and the stop would come later.
  const slower = stopAhead(noSide, (v) => v * T + body + 0.3, T + 4, { ...longest, pace: 2 / 3 })
  assert.ok(slower.first < 0.5, `con el otro más lento y más allá de su ventana, la parada llegó a los ${slower.first.toFixed(2)} s`)
  assert.ok(slower.nearest >= 0.4, `con el otro más lento, a ${slower.nearest.toFixed(3)} u`)
  // Inside the window but far (4 s off at its own pace, half again a's; the stop 5 s): counted, or the other walks
  // through the one stopped. (Half the window, or a window at a's pace, lets it stop: 0.008 u, this seed.)
  const far = stopAhead(noSide, (v) => v * 4, T + 4, { ...longest, pace: 1.5 })
  assert.ok(far.nearest >= 0.4, `de lejos, dentro de la ventana: a ${far.nearest.toFixed(3)} u`)
  // Coming the other way, 3 s off: counted too. The two still cross where no side is free — a moment, at a walk —
  // but nobody stands still for the other to walk through. (This seed: 0.38 s; counting only those coming its own
  // way it stops, and 0.78 s.)
  const facing = stopAhead(noSide, (v) => -v * 3, T + 4, { ...longest, face: true })
  assert.ok(facing.under < 0.5, `de frente: ${facing.under.toFixed(2)} s a menos de 0.4 u`)
  // In the body's band (a tenth of a spot past where the stop's end would find it): counted, or the stop ends with
  // the other at its back, and the other follows from there. (Without the body: 0.249 u, this seed.)
  const band = stopAhead(noSide, (v) => v * T + 0.1, T + 4, longest)
  assert.ok(band.nearest >= 0.4, `en la franja del cuerpo: a ${band.nearest.toFixed(3)} u`)
  // One ahead of it walking away (0.8 of a spot: past stopRoom) is not coming at it: it stops.
  const away = stopAhead(noSide, -0.8, 2)
  assert.equal(away.stopped, true, 'con el otro delante alejándose no se paró')
  assert.ok(away.nearest >= 0.4, `con el otro alejándose, a ${away.nearest.toFixed(3)} u`)
})

test('calle con vida: comingThrough no cuenta a los niños — una fila que llega a uno parado sin lado libre es de makeWay, y nadie se le acerca', () => {
  // Tokyo 8:00 with children, no side free anywhere: a grown-up put a spot ahead of a file's head, walking its way,
  // its stop due. As published it stops, and makeWay (noRoom) ends the stop the next frame: it walks on ahead of the
  // file, quicker than the children. (Counting the children it does not stop at all; in 2160 runs of esck4, seeds
  // 1–12, counting them changed no distance to a child — under 0.9 u 25 times either way — and lost stops seen:
  // Takayama 0.849 of the published against 0.879.)
  const si = STATIONS.findIndex((s) => s.id === 'tokyo')
  const life = new StreetLife(noSide, makeSink(120), mulberry(4), { life: true, kids: true })
  const X = life as unknown as Record<string, Float32Array> & { release(j: number): void }
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.3, 9000)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const eyeT = markers[si] + CAB_OFFSET / L
  track.pointAt(eyeT, p)
  track.tangentAt(eyeT, tg)
  cam.position.set(p.x, p.y + 3.15, p.z)
  cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
  cam.updateMatrixWorld()
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
  const frame = (k: number): StreetFrame => ({ dt: 1 / 60, eye: cam.position, eyeT, urbanity: ambience.sample(eyeT).urbanity, frustum, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night: 0, hour: 8 + k / 72000, bustle: streetBustle(si) })
  const { kind, speed, grp, crossWait, rest, kid, teacher, run, pos, dir, wx, wz, aside, swerve, pauseT, nextPause } = X
  // The head of a file walking the middle of a long walkway.
  let head = -1
  let k = 0
  for (; k < 600 && head < 0; k++) {
    life.update(frame(k))
    if (k < 120) continue
    for (let i = 0; i < life.cap && head < 0; i++) {
      if (kind[i] !== 0 || speed[i] <= 0 || grp[i] < 0 || crossWait[i] || rest[i] || kid[i] !== 1) continue
      const len = noSide.runLength[run[i]]
      if (len < 16 || pos[i] < 4 || pos[i] > len - 5) continue
      // The stop is due one spot ahead. Parking lanes forbid it altogether.
      const stopAt = noSide.runStart[run[i]] + Math.floor(pos[i] + dir[i])
      if (noSide.walkOnly[stopAt] || noSide.walkOnly[stopAt + 1]) continue
      let first = true
      for (let j = 0; j < life.cap; j++) if (j !== i && kind[j] >= 0 && grp[j] === grp[i] && (pos[j] - pos[i]) * dir[i] > 0) first = false
      if (first) head = i
    }
  }
  assert.ok(head >= 0, 'una fila andando')
  let a = -1
  for (let i = 0; i < life.cap && a < 0; i++) if (kind[i] === 0 && grp[i] < 0 && kid[i] === 0 && teacher[i] === 0 && speed[i] > 0) a = i
  assert.ok(a >= 0, 'un adulto que anda solo')
  for (let j = 0; j < life.cap; j++) if (j !== a && kind[j] >= 0 && run[j] === run[head] && grp[j] !== grp[head]) X.release(j)
  for (const f of [run, dir, wx, wz]) f[a] = f[head]
  pos[a] = pos[head] + dir[head]
  aside[a] = 0
  swerve[a] = 0
  pauseT[a] = 0
  nextPause[a] = 0.001
  let stopped = false
  let kidNear = Infinity
  for (let n = 0; n < 360; n++) {
    life.update(frame(k + n))
    if (pauseT[a] > 0) stopped = true
    for (let j = 0; j < life.cap; j++) if (kind[j] >= 0 && kid[j] === 1) kidNear = Math.min(kidNear, Math.hypot(wx[a] - wx[j], wz[a] - wz[j]))
  }
  assert.equal(stopped, true, 'con una fila de niños detrás no se paró, como en lo publicado')
  assert.ok(kidNear >= STREET_LIFE.kidRoom, `un niño a ${kidNear.toFixed(3)} u del adulto`)
})

test('calle con vida: comingThrough cuenta a una pareja o un grupo que viene — también lo atravesaría', () => {
  // Tokyo at noon, no side free anywhere: a lone grown-up put a spot ahead of a walking pair's (or group's) head,
  // walking its way, its stop due. Counted, it walks on and nobody of the group comes under 0.4 u of it. (Not
  // counting a pair, it stops and the pair walks through it: 0.016 u, this seed.)
  const si = STATIONS.findIndex((s) => s.id === 'tokyo')
  const life = new StreetLife(noSide, makeSink(120), mulberry(3), { life: true, kids: false })
  const X = life as unknown as Record<string, Float32Array> & { release(j: number): void }
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.3, 9000)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const eyeT = markers[si] + CAB_OFFSET / L
  track.pointAt(eyeT, p)
  track.tangentAt(eyeT, tg)
  cam.position.set(p.x, p.y + 3.15, p.z)
  cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
  cam.updateMatrixWorld()
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
  const frame = (k: number): StreetFrame => ({ dt: 1 / 60, eye: cam.position, eyeT, urbanity: ambience.sample(eyeT).urbanity, frustum, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night: 0, hour: 12 + k / 72000, bustle: streetBustle(si) })
  const { kind, speed, grp, crossWait, rest, run, pos, dir, wx, wz, aside, swerve, pauseT, nextPause } = X
  // The head of a pair or group walking the middle of a long walkway, its company behind it.
  let head = -1
  let k = 0
  for (; k < 600 && head < 0; k++) {
    life.update(frame(k))
    if (k < 60) continue
    for (let i = 0; i < life.cap && head < 0; i++) {
      if (kind[i] !== 0 || speed[i] <= 0 || grp[i] < 0 || crossWait[i] || rest[i]) continue
      const len = noSide.runLength[run[i]]
      if (len < 16 || pos[i] < 4 || pos[i] > len - 5) continue
      // The stop is due one spot ahead. Parking lanes forbid it altogether.
      const stopAt = noSide.runStart[run[i]] + Math.floor(pos[i] + dir[i])
      if (noSide.walkOnly[stopAt] || noSide.walkOnly[stopAt + 1]) continue
      let first = true
      let mates = 0
      for (let j = 0; j < life.cap; j++) {
        if (j === i || kind[j] < 0 || grp[j] !== grp[i]) continue
        mates++
        if ((pos[j] - pos[i]) * dir[i] > 0) first = false
      }
      if (first && mates > 0) head = i
    }
  }
  assert.ok(head >= 0, 'una pareja andando')
  let a = -1
  for (let i = 0; i < life.cap && a < 0; i++) if (kind[i] === 0 && grp[i] < 0 && speed[i] > 0) a = i
  assert.ok(a >= 0, 'uno que anda solo')
  for (let j = 0; j < life.cap; j++) if (j !== a && kind[j] >= 0 && run[j] === run[head] && grp[j] !== grp[head]) X.release(j)
  for (const f of [run, dir, wx, wz]) f[a] = f[head]
  pos[a] = pos[head] + dir[head]
  aside[a] = 0
  swerve[a] = 0
  pauseT[a] = 0
  nextPause[a] = 0.001
  let near = Infinity
  for (let n = 0; n < 360; n++) {
    life.update(frame(k + n))
    for (let j = 0; j < life.cap; j++) if (kind[j] >= 0 && grp[j] === grp[head]) near = Math.min(near, Math.hypot(wx[a] - wx[j], wz[a] - wz[j]))
  }
  assert.ok(near >= 0.4, `la pareja lo atravesó: a ${near.toFixed(3)} u`)
})
