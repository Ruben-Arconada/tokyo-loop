import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { doubleFields } from '../src/game/doubleFields.ts'

// ————————————————————————————————————————————————————————————————
// The deopt storms of a drive (doubleFields.ts): a number field that had only
// held whole numbers got its first fraction mid-drive — the eye entering a
// district of bustle 0.9 at Nagoya, the first dusk, the first tunnel mouth —
// and the object's map was rewritten: every optimized function that read the
// object was thrown away in one frame (whole ring under --trace-deopt: 25–36
// functions at once). The check needs V8's own eyes (%HaveSameMap), so it runs
// in ONE child node with --allow-natives-syntax that builds the objects the
// game really builds, two of each (or the object and a twin of its shape),
// writes a fraction into one of them, field by field, and asks whether both
// are still on one map. Without the guard, they are not.
// ————————————————————————————————————————————————————————————————

const src = (p: string) => fileURLToPath(new URL(`../src/${p}`, import.meta.url))
const CHILD = `
  import { register } from 'node:module'
  // Node's resolver does not guess an extension; some of these modules import without one (Vite does).
  register('data:text/javascript,' + encodeURIComponent(\`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\\\.\\\\.?\\\\//.test(specifier) && !/\\\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}\`))
  const { installRecordingDocument } = await import(${JSON.stringify(fileURLToPath(new URL('./support/recordingCanvas.ts', import.meta.url)))})
  installRecordingDocument()
  globalThis.window = { location: { search: '' }, devicePixelRatio: 1 }
  const THREE = await import('three')
  const { doubleFields } = await import(${JSON.stringify(src('game/doubleFields.ts'))})
  const { StreetLife } = await import(${JSON.stringify(src('game/streetLife.ts'))})
  const { newStreetFrame } = await import(${JSON.stringify(src('game/streetFrame.ts'))})
  const { newAtmosphereInput } = await import(${JSON.stringify(src('game/atmosphere.ts'))})
  const { precipProfile } = await import(${JSON.stringify(src('game/Seasons.ts'))})
  const { Precipitation } = await import(${JSON.stringify(src('game/Precipitation.ts'))})
  const { AudioEngine } = await import(${JSON.stringify(src('audio/AudioEngine.ts'))})
  const { newAcousticState } = await import(${JSON.stringify(src('audio/StationAcoustics.ts'))})
  const { DayNightCycle } = await import(${JSON.stringify(src('game/DayNightCycle.ts'))})
  const { Track } = await import(${JSON.stringify(src('game/Track.ts'))})
  const { Train } = await import(${JSON.stringify(src('game/Train.ts'))})
  const { Schedule } = await import(${JSON.stringify(src('game/Schedule.ts'))})
  const out = {}
  const numbers = (o) => Object.keys(o).filter((k) => typeof o[k] === 'number')
  // A fraction into a's field k (each on a fresh pair): are a and b still on one map?
  const keeps = (name, make, keys, twin = make) => {
    for (const k of keys) {
      const a = make(), b = twin()
      const same = %HaveSameMap(a, b)
      a[k] = 0.9
      out[name + '.' + k] = same && %HaveSameMap(a, b)
    }
  }

  // The helper itself, and its control: a Smi field given a fraction DOES move the object to another map.
  {
    const witness = (o) => { o.urbanity = 1; o.bustle = 1; o.night = 0; return o }
    const a = witness({ urbanity: 0, bustle: 1, night: 0 }), b = witness({ urbanity: 0, bustle: 1, night: 0 })
    const sameBefore = %HaveSameMap(a, b)
    a.bustle = 0.9
    out['control: plain object moves'] = sameBefore && !%HaveSameMap(a, b)
    const make = () => witness(doubleFields({ urbanity: 0, bustle: 1, night: 0 }, ['urbanity', 'bustle', 'night']))
    keeps('helper', make, ['urbanity', 'bustle', 'night'])
  }

  // StreetLife (an empty plan; support/npcWorld.ts's sink), life off and on.
  const i32 = () => new Int32Array(0), f32 = () => new Float32Array(0), u8 = () => new Uint8Array(0)
  const spots = { count: 0, x: f32(), y: f32(), z: f32(), t: f32(), side: new Int8Array(0), lateral: f32(), run: i32(), bikes: i32(),
    runStart: i32(), runLength: i32(), runCount: 0, bucketStart: new Int32Array(1), bucketSpots: i32(), buckets: 0, refused: {},
    walkOnly: u8(), front: u8(), quiet: u8() }
  const sink = () => ({ offsets: new Float32Array(130 * 3), data: new Float32Array(130 * 3), misc: new Float32Array(130 * 2),
    base: 10, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5], kidRows: [9, 10] })
  for (const life of [false, true]) keeps('StreetLife(life ' + life + ')', () => new StreetLife(spots, sink(), () => 0.5, { life, kids: true }), ['urbanity'])
  // The doubling writes put the value back: a street is born at urbanity 0, as before the guard.
  for (const life of [false, true]) out['StreetLife(life ' + life + ') starts at urbanity 0'] = Object.is(new StreetLife(spots, sink(), () => 0.5, { life, kids: true }).urbanity, 0)

  // Every number of these objects, not only the ones their lists name: a key left out of a list fails here.
  const frame = () => newStreetFrame(new THREE.Vector3(), new THREE.Frustum())
  keeps('streetFrame', frame, numbers(frame()))
  keeps('AtmosphereInput', () => newAtmosphereInput(false), numbers(newAtmosphereInput(false)))

  // The precipitation profile is ONE object: its twin is a fresh literal of the same shape, made after the module's.
  const profile = precipProfile('clear', 'spring', 12)
  const profileTwin = () => ({ falling: false, snow: false, density: 0, wind: 0, fallScale: 1, audioLevel: 0, windAudio: 0 })
  out['PrecipProfile: the twin has its shape'] = JSON.stringify(Object.keys(profile)) === JSON.stringify(Object.keys(profileTwin()))
  for (const k of numbers(profile)) {
    const b = profileTwin()
    const same = %HaveSameMap(profile, b)
    const v = profile[k]
    profile[k] = 0.9
    out['PrecipProfile.' + k] = same && %HaveSameMap(profile, b)
    profile[k] = v
  }

  const precip = () => new Precipitation(new THREE.Scene())
  keeps('Precipitation', precip, ['targetIntensity', 'intensity', 'snowTarget', 'densityTarget', 'density', 'windTarget', 'wind', 'fallScale'])
  keeps('AudioEngine', () => new AudioEngine({ streetLayer: false }), ['tunnelFactor'])
  keeps('AcousticState', newAcousticState, ['doors', 'side', 'fade', 'train'])

  // The sun's shadow: its twin is a fresh DirectionalLight's shadow, made after the cycle's.
  const cycle = new DayNightCycle(new THREE.Scene())
  {
    const a = cycle.sunLight.shadow, b = new THREE.DirectionalLight(0xffffff, 1).shadow
    const same = %HaveSameMap(a, b)
    const v = a.intensity
    a.intensity = 0.37
    out['sun shadow.intensity'] = same && %HaveSameMap(a, b)
    a.intensity = v
  }

  // The first stop: the train's boarding time and the timetable's delay turn fractional there.
  const track = new Track()
  keeps('Train', () => new Train(track), ['boardingSeconds'])
  keeps('Schedule', () => new Schedule(track, 10), ['lastArrivalDelay', 'dwellAllowance'])
  console.log(JSON.stringify(out))
`

let cached: Record<string, boolean> | null = null
function child(): Record<string, boolean> {
  if (cached) return cached
  const out = execFileSync(process.execPath, ['--allow-natives-syntax', '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', CHILD], { encoding: 'utf8' })
  cached = JSON.parse(out.trim().split('\n').pop()!) as Record<string, boolean>
  return cached
}

test('doubleFields keeps the values it was given', () => {
  const o = { a: 0, b: 1, c: -3, d: 0.25, e: 12 }
  doubleFields(o, ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(o, { a: 0, b: 1, c: -3, d: 0.25, e: 12 })
  assert.ok(Object.is(o.a, 0), '+0 stays +0')
})

test('a whole-number field given its first fraction keeps its map after doubleFields, and loses it without', () => {
  const r = child()
  assert.equal(r['control: plain object moves'], true, 'control: a Smi field given a fraction moves the object to another map (else this test proves nothing)')
  for (const k of ['urbanity', 'bustle', 'night']) assert.equal(r['helper.' + k], true, `after doubleFields a fraction in ${k} keeps the map`)
})

test('the objects the game builds keep their map when their numbers turn fractional', () => {
  const r = child()
  for (const [k, kept] of Object.entries(r)) assert.equal(kept, true, `${k}: a fraction moved the object to another map`)
  const tried = (prefix: string) => Object.keys(r).filter((k) => k.startsWith(prefix)).length
  // StreetLife ×2 (map, and its value at birth ×2), the street frame's 10 numbers, the atmosphere's 3, the profile's 5, Precipitation's 8, the audio's 1 + 4, the sun's shadow,
  // the train's boarding time and the timetable's delay and dwell allowance.
  assert.deepEqual(
    [tried('StreetLife('), tried('streetFrame.'), tried('AtmosphereInput.'), tried('PrecipProfile.'), tried('Precipitation.'), tried('AudioEngine.'), tried('AcousticState.'), tried('sun shadow.'), tried('Train.'), tried('Schedule.')],
    [4, 10, 3, 5, 8, 1, 4, 1, 1, 2],
    'every field was tried',
  )
})

// Game cannot be built under node (WebGL): what holds it is its source. The constructor runs doubleFields over the
// list before anything else, each name on the list is a number field of Game, and the headlight is doubled where it
// is made. The ring drive under --trace-deopt is what measured them (dusk: nightShown; the first tunnel: the rest).
test('Game doubles its numbers that turn fractional mid-drive, and the headlight', () => {
  const GAME = readFileSync(src('game/Game.ts'), 'utf8')
  const list = /export const GAME_DOUBLE_FIELDS = \[([^\]]*)\] as const/.exec(GAME)
  assert.ok(list, 'GAME_DOUBLE_FIELDS')
  const keys = [...list[1].matchAll(/'(\w+)'/g)].map((m) => m[1])
  for (const k of ['nightShown', 'wetShown', 'tunnelF', 'viewTunnelF', 'lastTunnelAudioF']) assert.ok(keys.includes(k), `${k} is doubled from birth`)
  for (const k of keys) assert.match(GAME, new RegExp(`\\n  private ${k} = -?\\d+\\n`), `${k}: a number field of Game`)
  assert.match(GAME, /constructor\(mount: HTMLElement\) \{\n(\s*\/\/.*\n)*\s*doubleFields\(this as unknown as Record<\(typeof GAME_DOUBLE_FIELDS\)\[number\], number>, GAME_DOUBLE_FIELDS\)\n/)
  assert.match(GAME, /this\.headlight = new THREE\.SpotLight\([^\n]*\)\n(\s*\/\/.*\n)*\s*doubleFields\(this\.headlight, \['intensity'\]\)\n/)
  assert.match(GAME, /const ATMO_INPUT: AtmosphereInput = newAtmosphereInput\(/)
  assert.match(GAME, /platformMix = doubleFields\(\{[^}]*\}, \['level', 'pan', 'stationDistance', 'trainDistance'\]\)/)
  // The transfer of each stop: rate and carry are fractions from the first one on.
  assert.match(GAME, /this\.transfer = doubleFields\(\{\n[^}]*\n        \}, \['rate', 'carry'\]\)\n/)
})

// Passengers cannot be built in the child cheaply (its sprite sheet wants a canvas): what holds that its street frame
// is the doubled one — the guard of the Nagoya 8:00 storm — is its source. A plain literal there passes every other test.
test('Passengers builds its street frame with newStreetFrame', () => {
  const PASSENGERS = readFileSync(src('game/Passengers.ts'), 'utf8')
  assert.match(PASSENGERS, /\n  private readonly streetFrame: StreetFrame = newStreetFrame\(this\.eye, this\.frustum\)\n/)
  assert.equal(PASSENGERS.match(/streetFrame: StreetFrame/g)?.length, 1, 'one street frame, the doubled one')
})
