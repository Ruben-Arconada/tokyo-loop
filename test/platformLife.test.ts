import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

// ————————————————————————————————————————————————————————————————
// The waiting crowd, alive (GFX.npcLife), driven through the REAL Passengers
// class (the review: «the platform life has only regex tests: none can fail
// if the behaviour breaks»). Node has no canvas, so the sprite sheet paints
// into the recording stand-in; everything else is the game's code, with the
// StationKit pieces recorded exactly as Game records them.
//
// What has to hold, on every platform of the ring:
//   · nobody walks into a canopy column, a bench or a post (the review found
//     strolls through four families' column rows), nor toward the edge, nor
//     off the platform's ends or into the attendant's corner;
//   · calm (the train within PLATFORM_LIFE.calmUnits) brings everyone home
//     but for a half step inside the place, a stand brings everyone home, and
//     the doors opening (beginAlighting) leaves the published idle — and the
//     ones who walk to the train (releaseQueue) are exactly the ones shown;
//   · a queue is never stiller than 0.2.4's: standing is the shader's sway,
//     and the life's gestures come on top of it (Rubén: «están estáticos»);
//   · two people of one platform never walk through each other: a walk is
//     a reservation the next one goes round (PLATFORM_LIFE.room), and a
//     newcomer on a place a neighbour stepped across sends it home;
//   · a platform the eye cannot see is not alive, and what the platforms
//     write goes up to the GPU as their own blocks, never the whole buffer;
//   · by default there is no 3D figure: two meshes, aModel all zeros;
//   · nobody is a child on a platform at night, in sight or not, and out of
//     the windows a child in sight is not changed in front of the player.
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
const { STATIONS, prevStationIndex } = await import('../src/data/stations.ts')
const { PLATFORM_GEOM } = await import('../src/game/platformGeom.ts')
const { planStationKit } = await import('../src/game/stationKitRecipe.ts')
const { STATION_KIT_SUBSTRATES } = await import('../src/game/stationKitSubstrate.ts')
const { pieceAabb } = await import('../src/game/stationKitContract.ts')
const { recordStationKit } = await import('../src/game/stationShells.ts')
const { artPlatformObstacles } = await import('../src/game/artStations.ts')
const { planStreetSpots, streetGroundSampler, streetCapacity } = await import('../src/game/streetLife.ts')
const { worldStream } = await import('../src/game/Rng.ts')
const { PARCEL_CROSSINGS } = await import('../src/game/terrainArt.ts')
const { AmbienceTrack } = await import('../src/game/zoneAmbience.ts')
const { HybridPassengers021 } = await import('../src/game/HybridPassengers021.ts')
const { ART021_STATIONS } = await import('../src/game/art021Contract.ts')
const { GFX } = await import('../src/game/gfxFlags.ts')
type StationKitFamilyModule = import('../src/game/stationKitRecipe.ts').StationKitFamilyModule
type PassengerContext = import('../src/game/Passengers.ts').PassengerContext
type PassengersT = InstanceType<typeof Passengers>

const here = dirname(fileURLToPath(import.meta.url))
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  modules.push(mod.family!)
}
const track = new Track()
const L = track.getLength()
const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)
const records = recordStationKit(track, planStationKit(modules, STATION_KIT_SUBSTRATES))
const N = STATIONS.length
const PER = 18
const ALIGHT = 10
const SLOTS = N * PER
const TOTAL = SLOTS + ALIGHT + N
const MODE_IDLE = 0
const MODE_WALK = 1
const MODE_HIDDEN = 2
const MODE_POSE = 3
const URBAN = new Set(['downtown', 'youth', 'business'])
const URBAN_STATIONS = STATIONS.map((st, s) => (URBAN.has(st.theme.district) ? s : -1)).filter((s) => s >= 0)
const QUIET_STATIONS = STATIONS.map((st, s) => (URBAN.has(st.theme.district) ? -1 : s)).filter((s) => s >= 0)
/** The shader's idle: two front frames swapped 1.7 times a second — every shown figure of 0.2.4, per minute. */
const PUBLISHED_SWAPS_PER_MINUTE = 1.7 * 60

/** The private state a test reads (the class keeps it in typed arrays). */
interface Inside {
  slots: { station: number; home: THREE.Vector2; state: string }[]
  lifeX: Float32Array
  lifeZ: Float32Array
  lifeState: Int8Array
  lifeT: Float32Array
  lifeSpeed: Float32Array
  route: Float32Array
  routeN: Int8Array
  routeI: Int8Array
  idlePhase: Float32Array
  kidSlot: Uint8Array
  small: Uint8Array
  settled: Uint8Array
  frames: { side: number; matrix: THREE.Matrix4; origin: THREE.Vector3 }[]
  walkers: { index: number; slot?: unknown }[]
  uniforms: { uTime: { value: number } }
  aOffset: THREE.InstancedBufferAttribute
  aData: THREE.InstancedBufferAttribute
  aMisc: THREE.InstancedBufferAttribute
  aModel: THREE.InstancedBufferAttribute
}

function make(opts: { street?: boolean; scene?: THREE.Scene } = {}) {
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  // Far above the ring, looking up: nothing in sight unless a test aims it.
  camera.position.set(0, 5000, 0)
  camera.lookAt(0, 6000, 1)
  camera.updateMatrixWorld()
  const scene = opts.scene ?? new THREE.Scene()
  const p = new Passengers(scene, track, camera, opts.street ?? false)
  // As Game hands them: the kit's pieces and what ArtPass021/023 plant at Susukino, Nishiki and Nara.
  p.setPlatformObstacles(records.map((r) => ({ index: r.entry.index, pieces: r.rec.lod0 })), artPlatformObstacles())
  // Full queues everywhere (≥ 8 × 18 real people per platform).
  p.setWaitingCounts(new Float64Array(N).fill(200))
  return { p, camera, scene, inside: p as unknown as Inside }
}

/** The cab coming into station s: on the track, `back` units short of the platform's centre, looking down the line at it. */
function aim(camera: THREE.PerspectiveCamera, inside: Inside, s: number, back = 45) {
  const fr = inside.frames[s]
  const eye = new THREE.Vector3(0, PLATFORM_GEOM.top + 2.4, -back).applyMatrix4(fr.matrix)
  const at = new THREE.Vector3(fr.side * 4, PLATFORM_GEOM.top + 1, 0).applyMatrix4(fr.matrix)
  camera.position.copy(eye)
  camera.lookAt(at)
  camera.updateMatrixWorld()
}

function ctxFor(s: number, over: Partial<PassengerContext> = {}): PassengerContext {
  return { targetStation: s, distanceToTarget: 2000, distanceBehind: 600, stopped: false, doorsOpen: 0, doorsClosing: false, speed01: 0.6, hour: 12, ...over }
}

/** The kit's columns of station s as unsigned-x boxes (role 'column': what the review measured against). */
function columnsOf(s: number): number[][] {
  const r = records.find((x) => x.entry.index === s)
  if (!r) return []
  return r.rec.lod0
    .filter((p) => p.role === 'column')
    .map(pieceAabb)
    .filter((b) => b.max[1] > PLATFORM_GEOM.top + 0.3 && b.min[1] < PLATFORM_GEOM.top + 1.9)
    .map((b) => [b.min[0], b.max[0], b.min[2], b.max[2]])
}

function boxDistance(u: number, z: number, b: number[]): number {
  const du = Math.max(b[0] - u, 0, u - b[1])
  const dz = Math.max(b[2] - z, 0, z - b[3])
  return Math.hypot(du, dz)
}

/** The frame a sprite shows (the vertex shader's choice, Passengers.ts), and which way: what the eye sees change. */
function shownFrame(d: Float32Array, m: Float32Array, i: number, uTime: number): number {
  const mode = d[i * 3 + 1]
  const z = d[i * 3 + 2]
  const frame = mode > 2.5 ? z : mode < 0.5 ? Math.floor(uTime * 1.7 + z) % 2 : 2 + (Math.floor(uTime * 7.5 + z * 7) % 4)
  return frame * 2 + (mode >= 0.5 && m[i * 2 + 1] < 0 ? 1 : 0)
}

test('lluvia · se resguardan sin acercarse al borde, esperan a cubierto y vuelven para la llegada', () => seeded(5612, () => {
  const { p, camera, inside } = make()
  p.setWet(true)
  for (const s of [0, inside.frames.findIndex(fr => fr.side !== inside.frames[0].side)]) {
    assert.ok(s >= 0)
    const i = s * PER, home = inside.slots[i].home
    const eave = Math.abs(home.x) + .75
    const counts = new Float64Array(N)
    counts[s] = 8
    p.setWaitingCounts(counts)
    // One waiting place outside a broad slab, then the same place with a pillar in the way.
    const roof = { min: [eave, 7, -34], max: [eave + 4, 7.3, 34] } as const
    const post = { min: [eave - .12, PLATFORM_GEOM.top, home.y - .1], max: [eave + .12, 7, home.y + .1] } as const
    aim(camera, inside, s)
    p.setPlatformObstacles([], [{ index: s, boxes: [roof] }])
    for (let f = 0; f < 350; f++) {
      p.update(.1, 0, ctxFor(s))
      assert.ok(Math.abs(inside.lifeX[i]) >= Math.abs(home.x) - 1e-5)
      if (f > 180) assert.ok(Math.abs(inside.lifeX[i]) > eave)
    }
    for (let f = 0; f < 32; f++) p.update(.1, 0, ctxFor(s, { distanceToTarget: 90 }))
    assert.equal(inside.lifeX[i], Math.fround(home.x))
    p.setPlatformObstacles([], [{ index: s, boxes: [roof, post] }])
    for (let f = 0; f < 350; f++) {
      p.update(.1, 0, ctxFor(s))
      assert.equal(inside.lifeX[i], Math.fround(home.x))
    }
  }
}))

test('andenes con vida (clase real): nadie atraviesa una columna, ni pisa hacia el borde, ni sale de los extremos', () => {
  const { p, camera, inside } = make()
  let moving = 0
  let worst = Infinity
  let strolls = 0
  for (let s = 0; s < N; s++) {
    const columns = columnsOf(s)
    const side = inside.frames[s].side
    aim(camera, inside, s)
    // Two minutes of life far from the train: steps and strolls happen everywhere.
    for (let f = 0; f < 1200; f++) {
      p.update(0.1, 0, ctxFor(s))
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        const slot = inside.slots[i]
        const x = inside.lifeX[i]
        const z = inside.lifeZ[i]
        const dHome = Math.hypot(x - slot.home.x, z - slot.home.y)
        if (dHome < 1e-5) continue
        moving++
        if (Math.abs(x - slot.home.x) > 1.5) strolls++
        // Never toward the edge: the unsigned distance from the track never drops below the place's own.
        assert.ok(side * x >= side * slot.home.x - 1e-4, `${STATIONS[s].id} plaza ${q}: hacia el borde (${(side * x).toFixed(2)} < ${(side * slot.home.x).toFixed(2)})`)
        assert.ok(z >= PLATFORM_LIFE.zMin - 1e-4 && z <= PLATFORM_LIFE.zMax + 1e-4, `${STATIONS[s].id} plaza ${q}: fuera del andén (z ${z.toFixed(2)})`)
        // Off its place by more than the first sample of a route: clear of every column by a body.
        if (dHome > PLATFORM_LIFE.routeSample + 0.05) {
          for (const b of columns) {
            const d = boxDistance(side * x, z, b)
            worst = Math.min(worst, d)
            assert.ok(d >= PLATFORM_LIFE.clearance - 1e-3, `${STATIONS[s].id} plaza ${q}: a ${d.toFixed(2)} u de una columna en (${(side * x).toFixed(2)}, ${z.toFixed(2)})`)
          }
        }
      }
    }
  }
  assert.ok(moving > 5000, `la gente se mueve (${moving} muestras fuera de su sitio)`)
  assert.ok(strolls > 200, `hay paseos por el carril de atrás (${strolls} muestras)`)
  assert.ok(worst >= PLATFORM_LIFE.clearance - 1e-3)
})

test('andenes con vida (clase real): llegando, como mucho medio paso; parado, todos en su sitio; al abrir puertas la espera es la publicada', () => seeded(7, () => {
  // Seeded: «someone takes half a step» is a matter of dice, and unseeded it failed once in 200 runs (Nishiki, nobody did)
  // — in a battery the deploy runs before it builds. The guard is the same: without the half step in decide() it fails.
  const { p, camera, inside } = make()
  for (const s of [URBAN_STATIONS[0], QUIET_STATIONS[0]]) {
    aim(camera, inside, s)
    for (let f = 0; f < 900; f++) p.update(0.1, 0, ctxFor(s))
    // The train comes within calmUnits (40 s, 140 → 20 u): after 10 s everyone shown is on their place, or half a step from it.
    let halfSteps = 0
    const d = inside.aData.array as Float32Array
    for (let f = 0; f < 800; f++) {
      p.update(0.05, 0, ctxFor(s, { distanceToTarget: 140 - f * 0.15 }))
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        if (d[i * 3 + 1] === MODE_HIDDEN) continue
        const slot = inside.slots[i]
        const off = Math.hypot(inside.lifeX[i] - slot.home.x, inside.lifeZ[i] - slot.home.y)
        // The first 10 s, those away are still walking home: only the half steps count.
        if (f < 200) {
          if (off > 1e-4 && inside.small[i] === 1) halfSteps++
          continue
        }
        assert.ok(off <= PLATFORM_LIFE.halfStep + 1e-4, `${STATIONS[s].id} plaza ${q}: a ${off.toFixed(2)} u de su sitio llegando el tren`)
        if (off > 1e-4) {
          assert.equal(inside.small[i], 1, `${STATIONS[s].id} plaza ${q}: fuera de su sitio sin ser medio paso`)
          halfSteps++
        }
      }
    }
    assert.ok(halfSteps > 0, `${STATIONS[s].id}: llegando el tren alguien da medio paso`)
    // At a stand, doors shut: within a second everyone is on their place, and stays (the doors may open any moment).
    for (let f = 0; f < 20; f++) p.update(0.05, 0, ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0 }))
    const before = Float32Array.from(d)
    let changes = 0
    for (let f = 0; f < 300; f++) {
      p.update(0.1, 0, ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0 }))
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        assert.equal(inside.lifeX[i], Math.fround(inside.slots[i].home.x))
        assert.equal(inside.lifeZ[i], Math.fround(inside.slots[i].home.y))
        if (d[i * 3 + 1] !== before[i * 3 + 1]) changes++
      }
    }
    assert.ok(changes > 0, `${STATIONS[s].id}: a pie parado, la cola se gira a mirar`)
    // The doors open: the published idle, every shown place.
    p.beginAlighting(s, 3)
    const m = inside.aMisc.array as Float32Array
    for (let q = 0; q < PER; q++) {
      const i = s * PER + q
      if (d[i * 3 + 1] === MODE_HIDDEN) continue
      assert.equal(d[i * 3 + 1], MODE_IDLE, `${STATIONS[s].id} plaza ${q}: MODE_IDLE`)
      assert.equal(d[i * 3 + 2], inside.idlePhase[i], `${STATIONS[s].id} plaza ${q}: su fase`)
      assert.equal(m[i * 2 + 1], 1, `${STATIONS[s].id} plaza ${q}: de frente`)
    }
    p.endBoarding()
  }
}))

test('andenes con vida (clase real): suben al tren exactamente los que se veían esperando, en las estaciones de todo el anillo', () => {
  const { p, camera, inside } = make()
  let boarded = 0
  for (let s = 0; s < N; s++) {
    aim(camera, inside, s)
    // A minute of life, then — half the stations — straight to the doors with people away (a teleport), the other half through the calm.
    for (let f = 0; f < 600; f++) p.update(0.1, 0, ctxFor(s))
    if (s % 2 === 0) for (let f = 0; f < 200; f++) p.update(0.1, 0, ctxFor(s, { distanceToTarget: 100, stopped: f > 150 }))
    const d = inside.aData.array as Float32Array
    const shown: number[] = []
    for (let q = 0; q < PER; q++) if (d[(s * PER + q) * 3 + 1] !== MODE_HIDDEN && inside.slots[s * PER + q].state === 'ambient') shown.push(s * PER + q)
    p.beginAlighting(s, 3)
    p.releaseQueue(s, 20)
    const walking = inside.walkers.filter((w) => w.slot).map((w) => w.index).sort((a, b) => a - b)
    assert.deepEqual(walking, shown, `${STATIONS[s].id}: los que van a la puerta son los que esperaban a la vista`)
    // …each from its place in the queue, not from wherever the life had left it.
    for (const i of shown) {
      const o = new THREE.Vector3().fromBufferAttribute(inside.aOffset, i)
      const home = new THREE.Vector3(inside.slots[i].home.x, PLATFORM_GEOM.top + 0.02, inside.slots[i].home.y).applyMatrix4(inside.frames[s].matrix)
      assert.ok(o.distanceTo(home) < 1e-3, `${STATIONS[s].id} plaza ${i - s * PER}: sale de su sitio`)
    }
    boarded += walking.length
    p.endBoarding()
  }
  assert.ok(boarded > N * 10)
})

/** Frame changes the eye sees per shown figure and minute, and the share doing more than sway in 10 s windows (report). */
function cadence(stations: readonly number[], phase: 'far' | 'coming' | 'stopped') {
  const { p, camera, inside } = make()
  let changes = 0
  let figureSeconds = 0
  let life = 0
  let seen = 0
  const dt = 1 / 30
  for (const s of stations) {
    aim(camera, inside, s, phase === 'far' ? 45 : 30)
    const ctxAt = (k: number) =>
      phase === 'far' ? ctxFor(s) : phase === 'coming' ? ctxFor(s, { distanceToTarget: Math.max(2, 145 - k * dt * 4), speed01: 0.2 }) : ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0 })
    const d = inside.aData.array as Float32Array
    const m = inside.aMisc.array as Float32Array
    // Settle into the phase, then 30 s measured.
    for (let k = 0; k < 150; k++) p.update(dt, 0, ctxAt(0))
    p.report(ctxAt(0))
    const last = new Int32Array(PER).fill(-1)
    for (let k = 0; k < 900; k++) {
      p.update(dt, 0, ctxAt(k))
      const u = inside.uniforms.uTime.value
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        if (d[i * 3 + 1] === MODE_HIDDEN) continue
        const f = shownFrame(d, m, i, u)
        if (last[q] >= 0 && f !== last[q]) changes++
        last[q] = f
        figureSeconds += dt
      }
      if (k % 300 === 299) {
        const r = p.report(ctxAt(k))
        life += r.enAnden.vida
        seen += r.enAnden.visibles
      }
    }
  }
  return { perMinute: (changes / figureSeconds) * 60, lifeShare: life / seen, seen }
}

test('andenes con vida (clase real): ninguna cola más quieta que la publicada, y más gestos en ciudad que en lo tranquilo', () => {
  const farCity = cadence(URBAN_STATIONS, 'far')
  const farQuiet = cadence(QUIET_STATIONS, 'far')
  const comingCity = cadence(URBAN_STATIONS, 'coming')
  const comingQuiet = cadence(QUIET_STATIONS, 'coming')
  const stopCity = cadence(URBAN_STATIONS, 'stopped')
  const stopQuiet = cadence(QUIET_STATIONS, 'stopped')
  const all = { farCity, farQuiet, comingCity, comingQuiet, stopCity, stopQuiet }
  const say = Object.entries(all)
    .map(([k, v]) => `${k} ${v.perMinute.toFixed(0)}/min ${(v.lifeShare * 100).toFixed(0)} %`)
    .join(' · ')
  // Every figure changes the frame the eye sees at least as often as 0.2.4's swaying queue, in every tier and phase.
  for (const [k, v] of Object.entries(all)) {
    assert.ok(v.seen > 100, `${k}: se ven figuras (${v.seen})`)
    assert.ok(v.perMinute >= PUBLISHED_SWAPS_PER_MINUTE, `${k}: ${v.perMinute.toFixed(1)} cambios/min < ${PUBLISHED_SWAPS_PER_MINUTE} publicados · ${say}`)
  }
  // More than swaying, in a 10 s window: the floors Rubén's brief sets.
  assert.ok(farCity.lifeShare >= 0.5, `lejos, ciudad: ${say}`)
  assert.ok(comingCity.lifeShare >= 0.35 && stopCity.lifeShare >= 0.35, `llegando/parado, ciudad: ${say}`)
  assert.ok(comingQuiet.lifeShare >= 0.15 && stopQuiet.lifeShare >= 0.15, `llegando/parado, tranquilo: ${say}`)
  assert.ok(farQuiet.lifeShare > 0.15, `lejos, tranquilo: ${say}`)
  // Busier in the city, never still in the quiet.
  assert.ok(farCity.lifeShare > farQuiet.lifeShare && comingCity.lifeShare > comingQuiet.lifeShare, say)
})

test('andenes con vida (clase real): ninguna figura de frente se voltea', () => {
  const { p, camera, inside } = make()
  let frontMirrored = 0
  for (const s of [...URBAN_STATIONS.slice(0, 4), ...QUIET_STATIONS.slice(0, 4)]) {
    aim(camera, inside, s)
    const d = inside.aData.array as Float32Array
    const m = inside.aMisc.array as Float32Array
    for (let f = 0; f < 600; f++) {
      p.update(0.1, 0, ctxFor(s))
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        // A front frame is never mirrored: the idle (the shader ignores the flip there, and it is 1) or a posed 0/1.
        if (d[i * 3 + 1] === MODE_IDLE && m[i * 2 + 1] !== 1) frontMirrored++
        if (d[i * 3 + 1] === MODE_POSE && d[i * 3 + 2] < 2 && m[i * 2 + 1] !== 1) frontMirrored++
      }
    }
  }
  assert.equal(frontMirrored, 0)
})

test('andenes con vida (clase real): dos personas no se atraviesan — ni dos paseantes en el carril, ni un paso sobre la plaza de otro', () => {
  // The review's case (Tokyo, full queue, platform camera): q17 came back along the lane through q11, who stood at the end
  // of its own stroll — 0.24 u, two sprites in one. Five minutes of life on every platform, the queues growing and
  // shrinking under it: anyone off their place keeps at least half a metre — about a body — from anyone (the closest two
  // places of a queue are 0.63 apart). The one exception is the second a newcomer is shown on a place a neighbour had
  // stepped across (the queue grew): the neighbour then heads back to its own (makeWay), and that is checked too.
  const { p, camera, inside } = make()
  const rnd = mulberry(11)
  let worst = Infinity
  let away = 0
  for (let s = 0; s < N; s++) {
    aim(camera, inside, s)
    const d = inside.aData.array as Float32Array
    const shownAt = new Int32Array(PER).fill(-1000)
    for (let f = 0; f < 3000; f++) {
      // Read BEFORE the queue changes: setWaitingCounts shows the newcomers in the same call, and read after
      // it a newcomer already counted as «was shown» — no grace for makeWay's own exception (the neighbour
      // walking home from a step across that place), and the test failed 3 runs in 181 (verification).
      const was = Array.from({ length: PER }, (_, q) => d[(s * PER + q) * 3 + 1] !== MODE_HIDDEN)
      if (f % 300 === 0) p.setWaitingCounts(new Float64Array(N).fill(f === 0 ? 200 : 60 + rnd() * 140))
      p.update(0.1, 0, ctxFor(s))
      for (let q = 0; q < PER; q++) {
        const i = s * PER + q
        if (was[q] || d[i * 3 + 1] === MODE_HIDDEN) continue
        shownAt[q] = f
        // Just shown: nobody else is left out or away within the room of its place.
        for (let b = 0; b < PER; b++) {
          const j = s * PER + b
          if (b === q || d[j * 3 + 1] === MODE_HIDDEN) continue
          const near = Math.hypot(inside.lifeX[j] - inside.slots[i].home.x, inside.lifeZ[j] - inside.slots[i].home.y) < PLATFORM_LIFE.room
          if (!near || inside.lifeState[j] === 0) continue
          assert.ok(inside.lifeState[j] !== 2 && inside.lifeState[j] !== 3, `${STATIONS[s].id}: plaza ${b} sigue fuera junto al recién llegado ${q}`)
        }
      }
      for (let a = 0; a < PER; a++) {
        const i = s * PER + a
        if (d[i * 3 + 1] === MODE_HIDDEN) continue
        if (Math.hypot(inside.lifeX[i] - inside.slots[i].home.x, inside.lifeZ[i] - inside.slots[i].home.y) < PLATFORM_LIFE.routeSample) continue
        away++
        for (let b = 0; b < PER; b++) {
          const j = s * PER + b
          if (b === a || d[j * 3 + 1] === MODE_HIDDEN) continue
          if (f - shownAt[a] < 20 || f - shownAt[b] < 20) continue
          const dd = Math.hypot(inside.lifeX[i] - inside.lifeX[j], inside.lifeZ[i] - inside.lifeZ[j])
          worst = Math.min(worst, dd)
          assert.ok(dd >= 0.5, `${STATIONS[s].id}: plazas ${a} y ${b} a ${dd.toFixed(2)} u (una fuera de su sitio)`)
        }
      }
    }
  }
  assert.ok(away > 20000, `hay gente fuera de su sitio (${away} muestras)`)
  assert.ok(worst >= 0.5)
})

test('andenes con vida (clase real): si aparece alguien en una plaza que un vecino había pisado, el vecino vuelve a la suya', () => {
  const { p, camera, inside } = make()
  const s = URBAN_STATIONS[0]
  aim(camera, inside, s)
  const d = inside.aData.array as Float32Array
  p.setWaitingCounts(new Float64Array(N).fill(20))
  for (let f = 0; f < 30; f++) p.update(0.1, 0, ctxFor(s))
  // A hidden place with a shown neighbour within reach of a step.
  let i = -1
  let j = -1
  for (let a = 0; a < PER && i < 0; a++) {
    if (d[(s * PER + a) * 3 + 1] !== MODE_HIDDEN) continue
    for (let b = 0; b < PER; b++) {
      const ha = inside.slots[s * PER + a].home
      const hb = inside.slots[s * PER + b].home
      if (d[(s * PER + b) * 3 + 1] !== MODE_HIDDEN && Math.hypot(ha.x - hb.x, ha.y - hb.y) < 1.3) {
        i = s * PER + a
        j = s * PER + b
        break
      }
    }
  }
  assert.ok(i >= 0, 'hay una plaza oculta con un vecino a la vista')
  // The neighbour has stepped across it and lingers there (a long while away).
  const hi = inside.slots[i].home
  const x = hi.x + 0.2
  const z = hi.y + 0.1
  inside.lifeState[j] = 3
  inside.routeN[j] = 1
  inside.routeI[j] = 1
  inside.route[j * 6] = x
  inside.route[j * 6 + 1] = z
  inside.lifeX[j] = x
  inside.lifeZ[j] = z
  inside.lifeT[j] = 100
  inside.lifeSpeed[j] = 0.8
  // The queue grows: the place is shown, and the neighbour heads home.
  p.setWaitingCounts(new Float64Array(N).fill(200))
  for (let f = 0; f < 3 && d[i * 3 + 1] === MODE_HIDDEN; f++) p.update(0.1, 0, ctxFor(s))
  p.update(0.1, 0, ctxFor(s))
  assert.notEqual(d[i * 3 + 1], MODE_HIDDEN, 'la plaza se muestra')
  assert.equal(inside.lifeState[j], 4, 'el vecino vuelve a su sitio')
  for (let f = 0; f < 40; f++) p.update(0.1, 0, ctxFor(s))
  assert.ok(Math.hypot(inside.lifeX[j] - hi.x, inside.lifeZ[j] - hi.y) >= 0.5, 'y deja sitio al recién llegado')
})

test('informe data-npc: el balanceo del sombreador va aparte de la vida (sin vida, vida 0 %)', () => {
  const { p, camera, inside } = make()
  const s = URBAN_STATIONS[0]
  aim(camera, inside, s)
  // The first frames: everyone shown is on their place, swaying (the published idle) — and that is not «life».
  p.update(0.01, 0, ctxFor(s))
  let r = p.report(ctxFor(s))
  assert.ok(r.enAnden.visibles > 8)
  assert.equal(r.enAnden.vida, 0, 'recién mostrados: nadie hace nada más que balancearse')
  assert.equal(r.enAnden.balanceo, r.enAnden.visibles)
  assert.equal(r.enAnden.moviendose, 0, 'el balanceo del sombreador no cuenta como movimiento')
  assert.equal(r.andenesTodos.cambiosSombreadorPorMinuto, PUBLISHED_SWAPS_PER_MINUTE)
  // Half a minute of life: gestures, counted as life, and the CPU's frame changes.
  for (let f = 0; f < 300; f++) p.update(0.1, 0, ctxFor(s))
  r = p.report(ctxFor(s))
  assert.ok(r.enAnden.vida > r.enAnden.visibles / 2, JSON.stringify(r.enAnden))
  assert.ok(r.enAnden.vida + r.enAnden.balanceo <= r.enAnden.visibles)
  assert.ok(r.enAnden.moviendose > 0 && r.andenesTodos.cambiosPorMinuto > 0)
  // The published queue (`?npclife=off`: the class with its life switched off, as GFX.npcLife=false builds it on
  // the platforms): the same half minute is all sway — no life, no CPU change. The old report said 100 % «moving».
  {
    const off = make()
    ;(off.p as unknown as { lifeOn: boolean }).lifeOn = false
    aim(off.camera, off.inside, s)
    for (let f = 0; f < 300; f++) off.p.update(0.1, 0, ctxFor(s))
    const q = off.p.report(ctxFor(s))
    assert.ok(q.enAnden.visibles > 8)
    assert.equal(q.enAnden.vida, 0, JSON.stringify(q.enAnden))
    assert.equal(q.enAnden.moviendose, 0, JSON.stringify(q.enAnden))
    assert.equal(q.enAnden.balanceo, q.enAnden.visibles)
    assert.equal(q.andenesTodos.cambiosSombreadorPorMinuto, PUBLISHED_SWAPS_PER_MINUTE)
  }
  // A platform out of the eye's reach does not live: its people are counted swaying, never «life» from long ago.
  camera.position.set(0, 5000, 0)
  camera.lookAt(0, 6000, 1)
  camera.updateMatrixWorld()
  for (let f = 0; f < 150; f++) p.update(0.1, 0, ctxFor(s))
  r = p.report(ctxFor(s))
  assert.equal(r.andenesTodos.vida, 0, JSON.stringify(r.andenesTodos))
  assert.equal(r.andenesTodos.balanceo, r.andenesTodos.mostrados)
})

/**
 * Three's upload of an attribute (WebGLAttributes.updateBuffer, r185): on the
 * first frame the buffer is made whole; then only when its version moved —
 * the ranges, sorted and merged in place, or the whole of it if there are
 * none — and the ranges are emptied and onUpload called. The mirror is what
 * the GPU holds: it must equal the CPU's array after every frame.
 */
class Gpu {
  private readonly held = new Map<THREE.BufferAttribute, { version: number; data: Float32Array }>()
  upload(attr: THREE.BufferAttribute): { bytes: number; whole: boolean; low: number } {
    const array = attr.array as Float32Array
    let g = this.held.get(attr)
    if (!g) {
      g = { version: attr.version, data: Float32Array.from(array) }
      this.held.set(attr, g)
      attr.onUploadCallback()
      return { bytes: array.byteLength, whole: true, low: 0 }
    }
    if (g.version >= attr.version) return { bytes: 0, whole: false, low: Infinity }
    g.version = attr.version
    const ranges = attr.updateRanges
    let bytes = 0
    let whole = false
    let low = Infinity
    if (ranges.length === 0) {
      g.data.set(array)
      bytes = array.byteLength
      whole = true
      low = 0
    } else {
      ranges.sort((a, b) => a.start - b.start)
      let mergeIndex = 0
      for (let i = 1; i < ranges.length; i++) {
        const prev = ranges[mergeIndex]
        const r = ranges[i]
        if (r.start <= prev.start + prev.count + 1) prev.count = Math.max(prev.count, r.start + r.count - prev.start)
        else ranges[++mergeIndex] = r
      }
      ranges.length = mergeIndex + 1
      for (const r of ranges) {
        g.data.set(array.subarray(r.start, r.start + r.count), r.start)
        bytes += r.count * 4
        low = Math.min(low, r.start / attr.itemSize)
      }
      attr.clearUpdateRanges()
    }
    attr.onUploadCallback()
    return { bytes, whole, low }
  }
  /** A lost WebGL context restored: three makes every buffer again, whole (createBuffer), and leaves updateRanges as they were. */
  lose() {
    this.held.clear()
  }
  same(attr: THREE.BufferAttribute): boolean {
    const g = this.held.get(attr)!
    const a = attr.array as Float32Array
    for (let k = 0; k < a.length; k++) if (g.data[k] !== a[k] && !(Number.isNaN(g.data[k]) && Number.isNaN(a[k]))) return false
    return true
  }
}

const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
const ground = streetGroundSampler(track, (t) => ambience.sample(t).groundMineral.w, { parcels: true, groundTone: true, lots5: true })!
const spots = planStreetSpots(track, { blocked: () => false, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }, worldStream('street-life'))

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

/** Runs `body` with Math.random seeded (the life's dice), so a test that waits for a chance event cannot fail by chance. */
function seeded<T>(seed: number, body: () => T): T {
  const random = Math.random
  Math.random = mulberry(seed)
  try {
    return body()
  } finally {
    Math.random = random
  }
}

/** A cab on the line at track fraction t (moving forward), with the street on and the GPU emulated: what goes up per frame. */
function runCab(over: { from: number; speed: number; frames: number; ctx: (k: number, t: number) => PassengerContext }) {
  const { p, camera, inside } = make({ street: true })
  p.enableStreet(spots, mulberry(3))
  const gpu = new Gpu()
  const attrs = [inside.aOffset, inside.aData, inside.aMisc]
  const stats = attrs.map(() => ({ bytes: 0, max: 0, whole: 0, platform: 0, frames: 0 }))
  const pt = new THREE.Vector3()
  const tg = new THREE.Vector3()
  let t = over.from
  for (let k = 0; k < over.frames; k++) {
    const tt = ((t % 1) + 1) % 1
    track.pointAt(tt, pt)
    track.tangentAt(tt, tg)
    camera.position.set(pt.x, pt.y + 3.15, pt.z)
    camera.lookAt(pt.x + tg.x, pt.y + 3.1, pt.z + tg.z)
    camera.updateMatrixWorld()
    const ctx = over.ctx(k, tt)
    p.update(1 / 60, 0, { eyeT: tt, urbanity: ambience.sample(tt).urbanity, ...ctx })
    attrs.forEach((a, n) => {
      const u = gpu.upload(a)
      assert.ok(gpu.same(a), `fotograma ${k}: lo que tiene la GPU de ${['aOffset', 'aData', 'aMisc'][n]} no es lo escrito`)
      if (k === 0) return
      const st = stats[n]
      st.frames++
      st.bytes += u.bytes
      st.max = Math.max(st.max, u.bytes)
      if (u.whole) st.whole++
      // The queues and the alighters (the attendants, one instance each, keep their published ritual).
      if (u.low < SLOTS + ALIGHT) st.platform++
    })
    t += (over.speed / 60) / L
  }
  return { stats, inside }
}

test('subidas a la GPU: lejos de todo andén solo sube el bloque de la calle, y nada del bloque de andenes', () => {
  // Between Kobe and Shinsekai, ~200 u from both, the train heading for Tokyo (prev Ginza) 2 km off: the review's case.
  const kobe = markers[STATIONS.findIndex((st) => st.id === 'kobe')]
  const shinsekai = markers[STATIONS.findIndex((st) => st.id === 'shinsekai')]
  const tokyo = STATIONS.findIndex((st) => st.id === 'tokyo')
  const from = (kobe + shinsekai) / 2 - 20 / L
  const { stats, inside } = runCab({ from, speed: 6, frames: 900, ctx: () => ctxFor(tokyo, { hour: 8 }) })
  for (const [n, st] of stats.entries()) {
    assert.equal(st.whole, 0, `${['aOffset', 'aData', 'aMisc'][n]}: nunca entero`)
    assert.equal(st.platform, 0, `${['aOffset', 'aData', 'aMisc'][n]}: nada del bloque de andenes`)
  }
  assert.ok(stats[0].bytes > 0, 'la calle sí sube lo suyo')
  // The two platforms that would live are at rest and untouched.
  assert.equal(inside.settled[tokyo], 1)
  assert.equal(inside.settled[STATIONS.findIndex((st) => st.id === 'ginza')], 1)
})

test('subidas a la GPU: el andén que se acaba de dejar, cerca pero detrás de la cabina, no vive ni sube nada', () => {
  // The other half of the gate (review): pulling out of Nagoya, the eye 60–110 u past its centre — in reach — but
  // looking down the line away from it. Out of the frustum it settles at once and none of its block goes up.
  const nagoya = STATIONS.findIndex((st) => st.id === 'nagoya')
  const next = STATIONS.findIndex((_, k) => prevStationIndex(k) === nagoya)
  const { stats, inside } = runCab({
    from: markers[nagoya] + 60 / L,
    speed: 5,
    frames: 600,
    ctx: (_k, t) => ctxFor(next, { distanceToTarget: (markers[next] - t) * L, distanceBehind: (t - markers[nagoya]) * L, speed01: 0.2 }),
  })
  assert.ok((markers[next] - markers[nagoya]) * L > 400, 'la siguiente estación queda lejos (no entra en el encuadre)')
  for (const [n, st] of stats.entries()) assert.equal(st.platform, 0, `${['aOffset', 'aData', 'aMisc'][n]}: nada del bloque de andenes`)
  assert.equal(inside.settled[nagoya], 1, 'Nagoya, a la espalda, asentado')
})

test('subidas a la GPU: un andén vivo sube su bloque (18 plazas), nunca el búfer entero, y la GPU tiene lo escrito', () => {
  // Stopped at Nagoya (cab at its centre, queues full), then at Nara: life on, the street on.
  for (const id of ['nagoya', 'nara']) {
    const s = STATIONS.findIndex((st) => st.id === id)
    const { stats } = runCab({ from: markers[s] - 30 / L, speed: 0, frames: 1800, ctx: () => ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0 }) })
    for (const [n, st] of stats.entries()) assert.equal(st.whole, 0, `${id} ${['aOffset', 'aData', 'aMisc'][n]}: nunca entero`)
    assert.ok(stats[1].platform > 0, `${id}: la cola cambia de fotograma (sube su bloque)`)
    // The most a frame sends: one station's block and the street's — far below the attribute's 700 instances.
    assert.ok(stats[0].max <= (PER + streetCapacity(true, true)) * 12, `${id}: aOffset ${stats[0].max} B como mucho`)
    assert.ok(stats[1].max <= (2 * PER + streetCapacity(true, true)) * 12, `${id}: aData ${stats[1].max} B como mucho`)
  }
  // Approaching Nagoya from 600 u to the mark: the platform comes into reach and lives, its block goes up, never the whole.
  const s = STATIONS.findIndex((st) => st.id === 'nagoya')
  const { stats } = runCab({ from: markers[s] - 600 / L, speed: 12, frames: 50 * 60, ctx: (_k, t) => ctxFor(s, { distanceToTarget: Math.max(0, (markers[s] - t) * L), speed01: 0.3 }) })
  for (const [n, st] of stats.entries()) assert.equal(st.whole, 0, `aproximación ${['aOffset', 'aData', 'aMisc'][n]}: nunca entero`)
  assert.ok(stats[0].platform > 0 || stats[1].platform > 0)
})

test('subidas a la GPU: frames sin dibujo y un contexto WebGL restaurado no dejan rangos viejos ni pierden escrituras', () => {
  const nagoya = STATIONS.findIndex((st) => st.id === 'nagoya')
  const { p, camera, inside } = make({ street: true })
  p.enableStreet(spots, mulberry(5))
  aim(camera, inside, nagoya, 30)
  const gpu = new Gpu()
  const attrs = [inside.aOffset, inside.aData, inside.aMisc]
  const ctx = ctxFor(nagoya, { distanceToTarget: 0, stopped: true, speed01: 0, hour: 8 })
  const frame = (upload: boolean) => {
    p.update(1 / 30, 0, ctx)
    if (upload) for (const a of attrs) gpu.upload(a)
  }
  for (let k = 0; k < 120; k++) frame(true)
  // Five steps with no draw (a capture settling a pose), then the context comes back: every buffer remade whole.
  for (let k = 0; k < 5; k++) frame(false)
  gpu.lose()
  for (const a of attrs) {
    gpu.upload(a)
    assert.equal(a.updateRanges.length, 0, 'tras rehacer el búfer no queda ningún rango pendiente')
  }
  // And life goes on ranged, with the GPU holding what was written.
  let whole = 0
  for (let k = 0; k < 600; k++) {
    p.update(1 / 30, 0, ctx)
    for (const a of attrs) {
      if (gpu.upload(a).whole) whole++
      assert.ok(gpu.same(a), `fotograma ${k}: la GPU no tiene lo escrito`)
      assert.equal(a.updateRanges.length, 0)
    }
  }
  assert.equal(whole, 0)
})

test('todo en 2D (clase real, valores por defecto): dos mallas de sprites, ningún híbrido, aModel a cero', () => {
  assert.equal(GFX.npc3d, false, 'por defecto las figuras 3D de prueba están apagadas')
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  const p: PassengersT = new Passengers(scene, track, camera)
  p.enableStreet(spots, mulberry(2))
  const inside = p as unknown as Inside
  p.setWaitingCounts(new Float64Array(N).fill(200))
  // The two 0.2.1 stations, where the 3D figures used to stand, and two more: queues alive, the street on.
  for (const s of [...(ART021_STATIONS as readonly number[]), 0, 16]) {
    aim(camera, inside, s, 20)
    for (let f = 0; f < 120; f++) p.update(1 / 30, 0, ctxFor(s, { hour: 8 }))
  }
  assert.equal(scene.children.length, 2, 'solo los sprites y sus sombras')
  for (const o of scene.children) {
    assert.ok((o as THREE.Mesh).isMesh && o.userData.dynamic === true)
    assert.ok(!(o as THREE.InstancedMesh).isInstancedMesh, 'ninguna malla instanciada de figura 3D')
  }
  assert.equal(p.hybridReport, null)
  assert.equal(inside.aModel.version, 0, 'aModel no se vuelve a subir nunca')
  assert.ok((inside.aModel.array as Float32Array).every((v) => v === 0))
  assert.equal(p.report(ctxFor(16)).modelos3d, 0)
})

test('con ?npc3d=on y vida o niños (120 plazas de calle), ninguna plaza de la calle pasa al kit 3D, ni las filas de los niños', () => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  const cap = streetCapacity(true, true)
  const total = TOTAL + cap
  const frames = STATIONS.map((_, s) => {
    const o = track.pointAt(markers[s])
    const tg = track.tangentAt(markers[s])
    return { origin: o, xAxis: new THREE.Vector3(tg.z, 0, -tg.x), zAxis: tg, side: STATIONS[s].doorSide === 'left' ? 1 : -1 }
  })
  const off = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
  const data = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
  const misc = new THREE.InstancedBufferAttribute(new Float32Array(total * 2).fill(1), 2)
  const hybrid = new HybridPassengers021(scene, camera, total, PER, SLOTS + ALIGHT, off, data, misc, frames)
  // Every slot of the street next to Susukino's queue, walking, half of them the children's rows (9, 10), under the eye.
  const s = ART021_STATIONS[0]
  const o = data.array as Float32Array
  for (let i = TOTAL; i < total; i++) {
    const p = frames[s].origin
    off.setXYZ(i, p.x + ((i % 7) - 3) * 0.8, p.y + 1.2, p.z + ((i % 11) - 5) * 0.8)
    o[i * 3] = i % 2 ? 9 : 10
    o[i * 3 + 1] = MODE_WALK
  }
  camera.position.set(frames[s].origin.x + 4, frames[s].origin.y + 3, frames[s].origin.z - 6)
  camera.lookAt(frames[s].origin)
  camera.updateMatrixWorld()
  for (let f = 0; f < 30; f++) hybrid.update(1 / 60)
  for (let i = TOTAL; i < total; i++) assert.equal(hybrid.representation[i], 0, `plaza de calle ${i - TOTAL}`)
})

test('niños en el andén: a las 21:30 ninguno, ni a la vista; fuera de horario, el que se ve no cambia delante del jugador', () => {
  const { p, camera, inside } = make()
  const s = 0
  // 8:00: the children's places are dressed (the first frame is a cut).
  p.update(0.1, 0, ctxFor(s, { hour: 8 }))
  const kids = () => Array.from({ length: N * PER }, (_, i) => inside.kidSlot[i]).reduce((a, b) => a + b, 0)
  assert.ok(kids() > 0, 'a las 8:00 hay niños esperando')
  // Aim the camera at station 0's queue, from 20 u, and let 17:00 come: in sight, they stay children (no pop)…
  const o = inside.slots[s * PER].home
  const frame = inside.frames[s]
  const target = new THREE.Vector3(o.x, PLATFORM_GEOM.top + 1, o.y).applyMatrix4(frame.matrix)
  const eye = new THREE.Vector3(o.x * 0.2, PLATFORM_GEOM.top + 3, o.y - 20).applyMatrix4(frame.matrix)
  camera.position.copy(eye)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  p.update(0.1, 0, ctxFor(s, { hour: 8 }))
  const inSight = [0, 6].map((q) => s * PER + q).filter((i) => inside.kidSlot[i] === 1)
  assert.ok(inSight.length > 0)
  for (let f = 0; f < 40; f++) p.update(0.1, 0, ctxFor(s, { hour: 17 }))
  for (const i of inSight) assert.equal(inside.kidSlot[i], 1, 'a la vista, a las 17:00 sigue siendo el mismo niño')
  // …and at 21:30 nobody is a child, in sight or not.
  for (let f = 0; f < 40; f++) p.update(0.1, 0, ctxFor(s, { hour: 21.5 }))
  assert.equal(kids(), 0, 'a las 21:30 ningún niño en ningún andén')
})

test('niños en el andén: llegando en cabina, quien se ve a 115 u no cambia de ropa al pasar las 9:15; a 260 u sí (ya no se distingue)', () => {
  // The independent measure of 12-10: with the guard at the sprite cut (110.5 u) a child turned into a commuter
  // 112–118 u ahead of the cab, seen by ray and ~6 px tall, in 18 of 36 arrivals that crossed the end of the window.
  const from = (back: number) => {
    const { p, camera, inside } = make()
    const s = 0
    p.update(0.1, 0, ctxFor(s, { hour: 8 }))
    const o = inside.slots[s * PER].home
    const frame = inside.frames[s]
    const target = new THREE.Vector3(o.x, PLATFORM_GEOM.top + 1, o.y).applyMatrix4(frame.matrix)
    const eye = new THREE.Vector3(o.x * 0.2, PLATFORM_GEOM.top + 3, o.y - back).applyMatrix4(frame.matrix)
    camera.position.copy(eye)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    p.update(0.1, 0, ctxFor(s, { hour: 8 }))
    const places = [0, 6].map((q) => s * PER + q).filter((i) => inside.kidSlot[i] === 1)
    assert.ok(places.length > 0, 'a las 8:00 hay niños en la cola')
    for (let f = 0; f < 40; f++) p.update(0.1, 0, ctxFor(s, { hour: 10 }))
    return places.map((i) => inside.kidSlot[i])
  }
  for (const k of from(115)) assert.equal(k, 1, 'a 115 u y a la vista sigue siendo el mismo niño')
  for (const k of from(200)) assert.equal(k, 1, 'a 200 u y a la vista también')
  for (const k of from(260)) assert.equal(k, 0, 'a 260 u ya es un viajero: fuera del horario no quedan niños lejos')
})

test('niños en el andén: el que se ve sigue siendo niño llegando y parado a las 19:10 (como en la calle); parado a las 20:10 cambia, llegando nunca', () => {
  // The platform's backstop is the street's (schoolLate, SCHOOL.leaveBy, with the eye still): at schoolNight (19:00)
  // it changed a child in sight an hour before the street did (revision of 852f05e). Moving, never in sight.
  const run = (hour: number, moving: boolean) => {
    const { p, camera, inside } = make()
    const s = 0
    p.update(0.1, 0, ctxFor(s, { hour: 8 }))
    const o = inside.slots[s * PER].home
    const frame = inside.frames[s]
    const target = new THREE.Vector3(o.x, PLATFORM_GEOM.top + 1, o.y).applyMatrix4(frame.matrix)
    const aim = (back: number) => {
      camera.position.copy(new THREE.Vector3(o.x * 0.2, PLATFORM_GEOM.top + 3, o.y - back).applyMatrix4(frame.matrix))
      camera.lookAt(target)
      camera.updateMatrixWorld()
    }
    aim(70)
    p.update(0.1, 0, ctxFor(s, { hour: 8 }))
    const places = [0, 6].map((q) => s * PER + q).filter((i) => inside.kidSlot[i] === 1)
    assert.ok(places.length > 0, 'a las 8:00 hay niños en la cola')
    // Arriving: 0.8 u a step of 0.1 s across `hour`, 40 steps (two repaints past it); parked: 40 steps there.
    for (let f = 0; f < 40; f++) {
      if (moving) aim(70 - f * 0.8)
      p.update(0.1, 0, ctxFor(s, { hour: hour - 0.2 + f * 0.01 }))
    }
    return places.map((i) => inside.kidSlot[i])
  }
  for (const k of run(19.17, true)) assert.equal(k, 1, 'llegando a las 19:10, a la vista sigue siendo el mismo niño')
  for (const k of run(20.17, true)) assert.equal(k, 1, 'llegando a las 20:10, a la vista sigue siendo el mismo niño')
  for (const k of run(19.17, false)) assert.equal(k, 1, 'parado a las 19:10, a la vista sigue siendo el mismo niño (la calle no cambia hasta las 20:00)')
  for (const k of run(20.37, false)) assert.equal(k, 0, 'parado a las 20:10 ya es un viajero')
})

