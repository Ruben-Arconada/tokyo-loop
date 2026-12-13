// What StreetLife.update() allocates per frame, and how often that makes the young generation collect — a MEASURE,
// not a test (AGENTS.md, «Personajes», regla 12): the number depends on what V8 decides to inline, so it is not a
// threshold a test can hold.
//
//   node --experimental-strip-types scripts/measure/frameAlloc.ts [passes=2] [life,kids | kids | none]
//
// One long-lived StreetLife (as in the game) on the plan with nothing blocked, driven by a synthetic cab camera
// through 12 stations × 2 hours, 1200 frames each, at 30 km/h, PASSES times in a row (a cut between stretches, as a
// teleport). The frames are built BEFORE the measured window, so the harness allocates nothing inside it. Per pass:
// bytes per frame from V8's sampling heap profiler (64 B interval, objects collected by the minor and the major GC
// included), by allocating function; scavenges counted by PerformanceObserver('gc').
//
// What it found (2026-12-11, node 22, 029219f): ~1–6 KB per frame in the city, ~0.5–1 KB in a village, the
// same in every pass once warm. No object, array or closure is created per frame in the street's code: the
// bytes are HeapNumbers — doubles boxed where they cross a call V8 does not inline (step → passBy / place →
// stepAside …, Math.hypot's result), which is why they move between functions when the inlining budget changes
// (--max-inlined-bytecode-size). They die young and a scavenge costs ~0.3–0.7 ms in node.
//
// NOISE: the same streetLife.ts gave 4.6 and 5.1 KB per warm frame in two runs (review of 740767b, 28 800 frames a
// pass; StreetLife.step alone 1.2 vs 1.8 KB): ~10 % between runs of identical code, as V8's inlining and the sampling
// land. Do not compare two trees with one run each: alternate them and repeat (n ≥ 3 a side).
import { Session } from 'node:inspector/promises'
import { PerformanceObserver } from 'node:perf_hooks'
import * as THREE from 'three'
import { Track } from '../../src/game/Track.ts'
import { STATIONS } from '../../src/data/stations.ts'
import { worldStream } from '../../src/game/Rng.ts'
import { PARCEL_CROSSINGS } from '../../src/game/terrainArt.ts'
import { AmbienceTrack } from '../../src/game/zoneAmbience.ts'
import { StreetLife, planStreetSpots, streetGroundSampler, type StreetFrame } from '../../src/game/streetLife.ts'
import { CAB_OFFSET } from '../../src/game/TrainConsist.ts'

const passes = Number(process.argv[2] ?? 2)
const opts = process.argv[3] ?? 'life,kids'
const track = new Track()
const L = track.getLength()
const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
const ground = streetGroundSampler(track, (t: number) => ambience.sample(t).groundMineral.w, { parcels: true, groundTone: true, lots5: true })!
const spots = planStreetSpots(track, { blocked: () => false, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }, worldStream('street-life'))

// The frames, built up front: a cab camera from 150 u before each station, at 30 km/h, the clock running.
const STATIONS_RUN = ['tokyo', 'nagoya', 'kamakura', 'yokohama', 'nara', 'takayama', 'ginza', 'shinsekai', 'kawasaki', 'susukino', 'fukuoka', 'kiyomizu']
const HOURS = [8.2, 13]
const PER = 1200
const frames: StreetFrame[] = []
const labels: string[] = []
const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.1, 9000)
const p = new THREE.Vector3()
const tg = new THREE.Vector3()
const speed = (30 / 3.6) * 0.32
const dt = 1 / 60
for (const id of STATIONS_RUN) {
  const si = STATIONS.findIndex((s) => s.id === id)
  if (si < 0) continue
  for (const hour of HOURS) {
    let t = track.markerFor(si).tFraction + (CAB_OFFSET - 150) / L
    for (let k = 0; k < PER; k++) {
      const tt = ((t % 1) + 1) % 1
      track.pointAt(tt, p)
      track.tangentAt(tt, tg)
      cam.position.set(p.x, p.y + 3.15, p.z)
      cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
      cam.updateMatrixWorld()
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
      const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
      const h = hour + k / 1200
      frames.push({ dt, eye: cam.position.clone(), eyeT: tt, urbanity: ambience.sample(tt).urbanity, frustum: fr, rightX: right.x, rightZ: right.z, night: h > 19 ? 1 : 0, hour: h, fwdX: -fwd.x, fwdZ: -fwd.z, bustle: undefined })
      labels.push(`${id}-${hour}`)
      t += (speed * dt) / L
    }
  }
}

// A seeded stand-in for Math.random (the street's people are dynamic, not world: any stream will do).
let a = 0x2545f491
const rng = () => {
  a = (a + 0x6d2b79f5) >>> 0
  let x = a
  x = Math.imul(x ^ (x >>> 15), x | 1)
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}
const cap = 120
const sink = { offsets: new Float32Array((10 + cap) * 3), data: new Float32Array((10 + cap) * 3), misc: new Float32Array((10 + cap) * 2), base: 10, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5], kidRows: opts.includes('kids') ? [9, 10] : [] }
const life = new StreetLife(spots, sink, rng, { life: opts.includes('life'), kids: opts.includes('kids') })

let scavenges = 0
let gcMs = 0
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    scavenges++
    gcMs += e.duration
  }
}).observe({ entryTypes: ['gc'] })

const session = new Session()
session.connect()
interface ProfileNode { callFrame: { functionName: string; url: string; lineNumber: number }; selfSize: number; children: ProfileNode[] }
for (let pass = 0; pass < passes; pass++) {
  const byFn = new Map<string, number>()
  const byStretch = new Map<string, number>()
  scavenges = 0
  gcMs = 0
  for (let k0 = 0; k0 < frames.length; k0 += PER) {
    await session.post('HeapProfiler.startSampling', { samplingInterval: 64, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as never)
    for (let k = k0; k < k0 + PER; k++) life.update(frames[k])
    const { profile } = (await session.post('HeapProfiler.stopSampling')) as unknown as { profile: { head: ProfileNode } }
    let bytes = 0
    const walk = (n: ProfileNode, inside: boolean) => {
      const here = inside || (n.callFrame.functionName === 'update' && n.callFrame.url.includes('streetLife'))
      if (here && n.selfSize) {
        bytes += n.selfSize
        const key = `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}`
        byFn.set(key, (byFn.get(key) ?? 0) + n.selfSize)
      }
      for (const c of n.children) walk(c, here)
    }
    walk(profile.head, false)
    byStretch.set(labels[k0], bytes / PER)
  }
  await new Promise((r) => setTimeout(r, 50))
  let total = 0
  for (const v of byFn.values()) total += v
  console.log(JSON.stringify({
    pass,
    frames: frames.length,
    bytesPerFrame: +(total / frames.length).toFixed(1),
    scavenges,
    gcMs: +gcMs.toFixed(2),
    byStretch: Object.fromEntries([...byStretch].map(([k, v]) => [k, Math.round(v)])),
    top: [...byFn].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, v]) => `${k} ${(v / frames.length).toFixed(0)} B`),
  }))
}
