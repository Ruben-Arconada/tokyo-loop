// The ring, the test plan and the drive npcLife.test.ts runs its street on, shared with the measures that sweep it
// (scripts/measure/npcSweeps.ts: AGENTS.md, «Personajes», regla 12 — a long sweep is a measure, not a test).
import * as THREE from 'three'
import { Track } from '../../src/game/Track.ts'
import { STATIONS } from '../../src/data/stations.ts'
import { worldStream } from '../../src/game/Rng.ts'
import { PARCEL_CROSSINGS } from '../../src/game/terrainArt.ts'
import { AmbienceTrack } from '../../src/game/zoneAmbience.ts'
import { SCHOOL, STREET, StreetLife, fileRunMin, planStreetSpots, streetGroundSampler, type StreetFrame, type StreetSink } from '../../src/game/streetLife.ts'

export const track = new Track()
export const L = track.getLength()
export const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)
export const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
export const ground = streetGroundSampler(track, (t) => ambience.sample(t).groundMineral.w, { parcels: true, groundTone: true, lots5: true })!
export const spots = planStreetSpots(track, { blocked: () => false, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }, worldStream('street-life'))

export const KID_ROWS = [9, 10]
export function makeSink(cap: number): StreetSink {
  const n = 10 + cap
  return { offsets: new Float32Array(n * 3), data: new Float32Array(n * 3), misc: new Float32Array(n * 2), base: 10, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5], kidRows: KID_ROWS }
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A cab running from just after `station` at `kmh` (as streetLife.test's drive), the street's urbanity the ambience's at the eye. */
export function drive(
  life: StreetLife,
  frames: number,
  kmh: number,
  station: string,
  check: (f: StreetFrame, next: StreetFrame, w: ReturnType<StreetLife['update']>, k: number) => void,
  hour: number | ((k: number) => number) = 13,
  urbanity?: number,
  from = 60,
  bustle?: number,
  aim = false,
) {
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.1, 9000)
  const speed = (kmh / 3.6) * 0.32
  const dt = 1 / 60
  let t = markers[STATIONS.findIndex((s) => s.id === station)] + from / L
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const hourAt = typeof hour === 'number' ? () => hour : hour
  const frameAt = (tt: number, k: number): StreetFrame => {
    track.pointAt(tt, p)
    track.tangentAt(tt, tg)
    cam.position.set(p.x, p.y + 3.15, p.z)
    cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
    cam.updateMatrixWorld()
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const u = urbanity ?? ambience.sample(((tt % 1) + 1) % 1).urbanity
    // `aim`: the camera's forward, as Passengers.updateStreet hands it (the life's arrivals ahead, departures behind).
    const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
    const aimAt = aim ? { fwdX: -fwd.x, fwdZ: -fwd.z } : {}
    return { dt, eye: cam.position.clone(), eyeT: tt, urbanity: u, frustum: fr, rightX: right.x, rightZ: right.z, night: 0, hour: hourAt(k), bustle, ...aimAt }
  }
  let cur = frameAt(t, 0)
  for (let k = 0; k < frames; k++) {
    const next = frameAt(t + (speed * dt) / L, k + 1)
    const w = life.update(cur)
    check(cur, next, w, k)
    cur = next
    t += (speed * dt) / L
  }
}

export const sinkOf = (life: StreetLife) => (life as unknown as { sink: StreetSink }).sink

/** A wall `lat` out on side +1 over [from, to] u past `station`'s marker (nothing else solid): the test world's obstacle. */
/** A wall along the line at `lat` past `station`: as tall as houses (every height), or only `top` over the ground. */
export function wallWorld(station: string, from: number, to: number, lat: number, top = Infinity, every = 0.25) {
  const a = markers[STATIONS.findIndex((st) => st.id === station)] + from / L
  const b = markers[STATIONS.findIndex((st) => st.id === station)] + to / L
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const cells = new Map<string, { x: number; y: number; z: number }[]>()
  for (let t = a; t < b; t += every / L) {
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    const w = { x: p.x - tg.z * lat, y: p.y, z: p.z + tg.x * lat }
    const key = `${Math.floor(w.x / 4)},${Math.floor(w.z / 4)}`
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push(w)
  }
  // (Its box: the plan asks the whole ring, and a call far from the wall answers at once.)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const list of cells.values()) for (const w of list) {
    x0 = Math.min(x0, w.x)
    x1 = Math.max(x1, w.x)
    z0 = Math.min(z0, w.z)
    z1 = Math.max(z1, w.z)
  }
  // (The column a body stands in over ground y starts STREET.bodyFrom over it: a low wall stops it below its top.)
  const blocked = (x: number, z: number, y: number, r: number) => {
    if (x < x0 - r - 1 || x > x1 + r + 1 || z < z0 - r - 1 || z > z1 + r + 1) return false
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const w of cells.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`) ?? []) if (Math.hypot(x - w.x, z - w.z) < r + 0.1 && y + STREET.bodyFrom <= w.y + top) return true
    return false
  }
  return { from: a, to: b, world: { blocked, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true } }
}

/**
 * The test plan as a station's surroundings are in the real world (Tokyo's start): the long walkways unseen by the
 * approach's eyes (they stand inside the station's shell), the short stretches near the line seen. `links`: with the
 * plan's links (SCHOOL.link*), else none.
 */
export function stationPlan(links: boolean) {
  const shortest = fileRunMin(SCHOOL.fileMin)
  const sight = new Uint8Array(spots.count)
  for (let r = 0; r < spots.runCount; r++) {
    const a = spots.runStart[r]
    const len = spots.runLength[r]
    if (len >= shortest || len < SCHOOL.gatherRun || Math.abs(spots.lateral[a]) > SCHOOL.gatherLat) continue
    for (let q = 0; q < len; q++) sight[a + q] = SCHOOL.sightEyes.length
  }
  return links ? { ...spots, sight } : { ...spots, sight, linkRun: new Int32Array(spots.runCount).fill(-1) }
}

export const seenSphere = new THREE.Sphere(new THREE.Vector3(), 1)
export function seenAt(f: StreetFrame, x: number, y: number, z: number): boolean {
  seenSphere.center.set(x, y + 0.9, z)
  return seenSphere.center.distanceTo(f.eye) < STREET.lodDistance + STREET.frustumPad && f.frustum!.intersectsSphere(seenSphere)
}

export type KidInner = {
  run: Int32Array
  pos: Float32Array
  dir: Int8Array
  grp: Int32Array
  kid: Uint8Array
  aside: Float32Array
  flip: Int8Array
  cyc: Float32Array
  fpu: Float32Array
  millHome: Float32Array
  millState: Uint8Array
  toRun: Int32Array
  toSpot: Int32Array
  crossing: Uint8Array
  home: Uint8Array
  waitT: Float32Array
  wx: Float32Array
  wz: Float32Array
  rest: Uint8Array
  hold: Uint8Array
  kind: Int8Array
  turnedT: Float32Array
}
