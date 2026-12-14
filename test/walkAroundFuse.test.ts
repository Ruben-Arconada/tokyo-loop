import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'
import { traceWalkers, TRACE_STOPS, type TraceInside, type TracePassengers } from './support/walkerTrace.ts'
import { WALKERS_47 } from './fixtures/walkers-47.ts'
import { WALKERS_PUBLISHED_SEED } from './fixtures/walkers-ef4ec89.ts'

// The 30-stop reference is archived. With 47 waiting crowds the RNG stream changes
// before the first arrival. Lock all four stop durations at every new platform and
// compare boarding with and without detours independently of visual differences.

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
;(globalThis as { window?: unknown }).window = { location: { search: '?walkaround=off&npclife=off&kids=off' } }

const { GFX } = await import('../src/game/gfxFlags.ts')
const { Passengers } = await import('../src/game/Passengers.ts')
const { Track } = await import('../src/game/Track.ts')
const { STATIONS } = await import('../src/data/stations.ts')
const { PLATFORM_GEOM } = await import('../src/game/platformGeom.ts')
const { planStationKit } = await import('../src/game/stationKitRecipe.ts')
const { STATION_KIT_SUBSTRATES } = await import('../src/game/stationKitSubstrate.ts')
const { recordStationKit } = await import('../src/game/stationShells.ts')
const { artPlatformObstacles } = await import('../src/game/artStations.ts')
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

test('?walkaround=off: el fusible se lee apagado y la clase lo toma', () => {
  assert.equal(GFX.walkAround, false)
  assert.equal(GFX.npcLife, false)
  assert.equal(GFX.schoolKids, false)
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  const p = new Passengers(new THREE.Scene(), track, camera)
  assert.equal((p as unknown as { walkAroundOn: boolean }).walkAroundOn, false)
})

test('?walkaround=off&npclife=off&kids=off: quien baja y quien sube anda la referencia de 47 paradas, búfer a búfer, fotograma a fotograma, con los mismos dados', () => {
  assert.equal(WALKERS_47.length, N * TRACE_STOPS, 'la referencia cubre las 47 estaciones')
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  const trace = traceWalkers(
    WALKERS_PUBLISHED_SEED,
    STATIONS.map((_, s) => s),
    camera,
    () => {
      const p = new Passengers(new THREE.Scene(), track, camera)
      p.setPlatformObstacles(kitObstacles, artPlatformObstacles())
      return { p: p as unknown as TracePassengers, inside: p as unknown as TraceInside }
    },
    (s, over) => ({ targetStation: s, distanceToTarget: 2000, distanceBehind: 600, stopped: false, doorsOpen: 0, doorsClosing: false, speed01: 0.6, hour: 8, ...over }),
    N,
    PLATFORM_GEOM.top,
  )
  for (const [k, ref] of WALKERS_47.entries()) {
    const got = trace[k]
    const where = `${STATIONS[ref.station].id}, parada ${ref.stop}`
    assert.equal(got.station, ref.station, where)
    assert.equal(got.dice, ref.dice, `${where}: los mismos dados`)
    assert.deepEqual(got.boarded, ref.boarded, `${where}: sube la misma gente`)
    assert.equal(got.hash, ref.hash, `${where}: los mismos búferes`)
  }
})

test('con el rodeo encendido (la misma clase, el mismo andén) sube la misma gente que en la referencia y con los mismos dados; solo cambia por dónde andan', () => {
  const camera = new THREE.PerspectiveCamera(60, 800 / 370, 0.1, 2000)
  const trace = traceWalkers(
    WALKERS_PUBLISHED_SEED,
    STATIONS.map((_, s) => s),
    camera,
    () => {
      const p = new Passengers(new THREE.Scene(), track, camera)
      Object.assign(p, { walkAroundOn: true })
      p.setPlatformObstacles(kitObstacles, artPlatformObstacles())
      return { p: p as unknown as TracePassengers, inside: p as unknown as TraceInside }
    },
    (s, over) => ({ targetStation: s, distanceToTarget: 2000, distanceBehind: 600, stopped: false, doorsOpen: 0, doorsClosing: false, speed01: 0.6, hour: 8, ...over }),
    N,
    PLATFORM_GEOM.top,
  )
  let moved = 0
  for (const [k, ref] of WALKERS_47.entries()) {
    const got = trace[k]
    const where = `${STATIONS[ref.station].id}, parada ${ref.stop}`
    assert.equal(got.dice, ref.dice, `${where}: los mismos dados`)
    assert.deepEqual(got.boarded, ref.boarded, `${where}: sube la misma gente`)
    if (got.hash !== ref.hash) moved++
  }
  // …and the trace does see the detours: where a piece stood in the way, the buffers differ.
  assert.ok(moved > 30, `${moved} paradas con algún rodeo`)
})
