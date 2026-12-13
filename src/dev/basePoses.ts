import { STATIONS } from '../data/stations.ts'
import type { Season, Weather } from '../game/Seasons'
import type { CameraMode } from '../game/cameraModes'

// ————————————————————————————————————————————————————————————————
// Poses: what a capture is OF, as data.
//
// The thirteen "before" captures of the release candidate were taken by hand:
// teleport, wait, screenshot. One caught the teleport toast across the
// windscreen, one caught a hint card, and three hours of the day turned out to
// be the same frame because nobody had stopped the clock. A comparison is only
// as good as the certainty that both sides are the same place at the same
// instant, so a pose is now a record with nothing left to remember.
//
// This file is the pure half — the record, its defaults, the URL grammar and
// the agreed table — so all of it has tests under node. Applying a pose to the
// running game is captureHarness.ts.
// ————————————————————————————————————————————————————————————————

/**
 * Where the train is relative to the station's stop.
 *  · 'approach' — heading for it, `distance` units short (what a teleport does).
 *  · 'stopped'  — standing at the platform having arrived: the station is still
 *    the TARGET, as it is in the game for the whole dwell.
 *  · 'departed' — at or past it with the next station as target. With distance
 *    0 this is the game's very first frame.
 */
export type PoseState = 'approach' | 'stopped' | 'departed'

export interface PoseInput {
  /** Stable site id ('nagoya'), public name ('place:Tokyo'), line code ('JL17') or 0-based index. */
  station: string | number
  /** World units short of the stop marker, as the train's centre goes. 0 = on the marker; negative = past it. Default 300. */
  distance?: number
  camera?: CameraMode
  /** 0..24, decimal: 18.75 is 18:45. The clock is PAUSED there. */
  hour?: number
  season?: Season
  weather?: Weather
  /** false hides the HUD, toasts, hint cards and every overlay. Default true. */
  hud?: boolean
  state?: PoseState
  /**
   * Radians. In the cab, the driver's head; outside, the orbit around the
   * train; on the platform, the camera's pan and tilt. Omitted = each view's
   * own resting aim.
   */
  yaw?: number
  pitch?: number
  /** What the speedometer reads. The train does not move: a pose is a still. */
  speedKmh?: number
  /** Seconds of wet railhead left after rain has stopped — only meaningful under a dry sky. */
  wetLinger?: number
  /** Simulated seconds run before the frame is drawn, so everything that eases has arrived. Default 15. */
  settle?: number
}

export interface ResolvedPose {
  station: string
  stationIndex: number
  distance: number
  camera: CameraMode
  hour: number
  season: Season
  weather: Weather
  hud: boolean
  state: PoseState
  yaw: number | null
  pitch: number | null
  speedKmh: number
  wetLinger: number
  settle: number
}

/**
 * What a pose is when a field is left out. Deliberately the canonical
 * scenario plus the landing a teleport gives: a pose that inherited "whatever
 * the game was doing" would be reproducible only by whoever took it.
 */
export const POSE_DEFAULTS = {
  distance: 300,
  camera: 'cab',
  hour: 13,
  season: 'spring',
  weather: 'clear',
  hud: true,
  speedKmh: 0,
  wetLinger: 0,
  // The slowest thing a pose waits for is frost creeping over the glass
  // (time constant 2.5 s); fifteen seconds puts it within 0.3 % of rest.
  settle: 15,
} as const satisfies Partial<ResolvedPose>

const CAMERAS: readonly CameraMode[] = ['cab', 'exterior', 'platform']
const SEASON_IDS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter']
const WEATHER_IDS: readonly Weather[] = ['clear', 'cloudy', 'rain', 'storm']
const STATES: readonly PoseState[] = ['approach', 'stopped', 'departed']

/** 'Dōtonbori', 'dotonbori' and 'DOTONBORI ' are the same station to whoever is typing. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** -1 when nothing matches. */
export function stationIndexOf(station: string | number): number {
  if (typeof station === 'number') return Number.isInteger(station) && station >= 0 && station < STATIONS.length ? station : -1
  // A number that arrived as text (the URL has no other kind). Read BEFORE
  // folding, which strips the sign: '-1' must not become station 1.
  const text = station.trim()
  if (/^[+-]?\d+(\.\d+)?$/.test(text)) return stationIndexOf(Number(text))
  const key = fold(text)
  if (!key) return -1
  const code = /^jl(\d{1,2})$/.exec(key)
  if (code) {
    const n = Number(code[1])
    return n >= 1 && n <= STATIONS.length ? n - 1 : -1
  }
  // Existing poses use physical site ids. A moved name must never steal a
  // match from a later site. Use JL codes or place:Tokyo for the public route.
  if (/^place:/i.test(text)) {
    const place = fold(text.slice(6))
    return STATIONS.findIndex(s => fold(s.placeId) === place)
  }
  return STATIONS.findIndex(s => fold(s.id) === key)
}

/** Fills the defaults and refuses anything that is not a pose — loudly, because a typo that falls back to Tokyo at noon looks like a capture. */
export function resolvePose(input: PoseInput): ResolvedPose {
  if (!input || typeof input !== 'object') throw new Error('pose: se esperaba un objeto { station, … }')
  const stationIndex = stationIndexOf(input.station)
  if (stationIndex < 0) throw new Error(`pose: estación desconocida «${String(input.station)}»`)
  const pick = <T extends string>(name: string, value: T | undefined, allowed: readonly T[], fallback: T): T => {
    if (value === undefined) return fallback
    if (!allowed.includes(value)) throw new Error(`pose: ${name} «${String(value)}» no es uno de ${allowed.join(' | ')}`)
    return value
  }
  const num = (name: string, value: number | undefined, fallback: number): number => {
    if (value === undefined) return fallback
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`pose: ${name} no es un número`)
    return value
  }
  const distance = num('distance', input.distance, POSE_DEFAULTS.distance)
  const hour = num('hour', input.hour, POSE_DEFAULTS.hour)
  if (hour < 0 || hour > 24) throw new Error(`pose: hour ${hour} fuera de 0..24`)
  const settle = num('settle', input.settle, POSE_DEFAULTS.settle)
  if (settle < 0 || settle > 120) throw new Error(`pose: settle ${settle} fuera de 0..120 s`)
  const speedKmh = num('speedKmh', input.speedKmh, POSE_DEFAULTS.speedKmh)
  if (speedKmh < 0) throw new Error('pose: speedKmh negativo')
  // The state follows from the distance unless it is spelled out: on the
  // marker means standing at the platform, past it means already leaving.
  const impliedState: PoseState = distance === 0 ? 'stopped' : distance < 0 ? 'departed' : 'approach'
  const state = pick('state', input.state, STATES, impliedState)
  // A train that has "departed" a station it has not reached, or is
  // "approaching" one it is already past, would be posed with the wrong
  // station as its target — every system that asks "how far to the stop?"
  // would get most of a lap for an answer.
  if (state === 'departed' && distance > 0) throw new Error("pose: state 'departed' pide distance ≤ 0 (en el marcador o pasado)")
  if (state !== 'departed' && distance < 0) throw new Error(`pose: state '${state}' pide distance ≥ 0; pasado el marcador es 'departed'`)
  return {
    station: STATIONS[stationIndex].id,
    stationIndex,
    distance,
    camera: pick('camera', input.camera, CAMERAS, POSE_DEFAULTS.camera),
    hour: hour === 24 ? 0 : hour,
    season: pick('season', input.season, SEASON_IDS, POSE_DEFAULTS.season),
    weather: pick('weather', input.weather, WEATHER_IDS, POSE_DEFAULTS.weather),
    hud: input.hud === undefined ? POSE_DEFAULTS.hud : !!input.hud,
    state,
    yaw: input.yaw === undefined ? null : num('yaw', input.yaw, 0),
    pitch: input.pitch === undefined ? null : num('pitch', input.pitch, 0),
    speedKmh,
    wetLinger: Math.max(0, num('wetLinger', input.wetLinger, POSE_DEFAULTS.wetLinger)),
    settle,
  }
}

// ——— The URL grammar ———

const NUMERIC_KEYS: Record<string, keyof PoseInput> = {
  distance: 'distance',
  hour: 'hour',
  yaw: 'yaw',
  pitch: 'pitch',
  speed: 'speedKmh',
  speedkmh: 'speedKmh',
  wetlinger: 'wetLinger',
  settle: 'settle',
}

/**
 * Reads `?pose=…`. Three spellings, all the same record:
 *
 *   ?pose=B-nagoya-1300                      a row of BASE_POSES, by id
 *   ?pose=B-nagoya-1300,hud:on               the same row with a field changed
 *   ?pose=station:nara,distance:120,hour:16.5,camera:exterior,hud:off
 *
 * Pairs are `key:value` (or `key=value`) separated by commas or semicolons;
 * a bare token is a base-pose id. `hud` takes on/off. JSON works too, for
 * whoever has it to hand. Returns null for an empty value and throws on
 * anything it cannot read.
 */
export function parsePoseParam(raw: string | null | undefined): PoseInput | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  if (text.startsWith('{')) return JSON.parse(text) as PoseInput
  let pose: Partial<PoseInput> = {}
  for (const token of text.split(/[,;]/)) {
    const part = token.trim()
    if (!part) continue
    const cut = part.search(/[:=]/)
    if (cut < 0) {
      const base = findBasePose(part)
      if (!base) throw new Error(`pose: «${part}» no es una pose base ni un par clave:valor`)
      pose = { ...poseOf(base), ...pose }
      continue
    }
    const key = part.slice(0, cut).trim().toLowerCase()
    const value = part.slice(cut + 1).trim()
    if (key === 'station') pose.station = value
    else if (key === 'camera') pose.camera = value as CameraMode
    else if (key === 'season') pose.season = value as Season
    else if (key === 'weather') pose.weather = value as Weather
    else if (key === 'state') pose.state = value as PoseState
    else if (key === 'hud') {
      const v = value.toLowerCase()
      if (!['on', 'off', 'true', 'false', '1', '0'].includes(v)) throw new Error(`pose: hud «${value}» no es on | off`)
      pose.hud = v === 'on' || v === 'true' || v === '1'
    } else if (key in NUMERIC_KEYS) {
      const n = Number(value)
      if (value === '' || !Number.isFinite(n)) throw new Error(`pose: ${key} «${value}» no es un número`)
      ;(pose as Record<string, unknown>)[NUMERIC_KEYS[key]] = n
    } else {
      throw new Error(`pose: clave desconocida «${key}»`)
    }
  }
  if (pose.station === undefined) throw new Error('pose: falta la estación')
  return pose as PoseInput
}

// ——— The agreed table ———

/** A row of the base table: a pose plus what the capture session needs to know about it. */
export interface BasePose extends PoseInput {
  id: string
  /** Block of the acta's protocol (§2.1). 'P' is the extra CCTV frame for the poles-on-platforms check. */
  block: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'P'
  /** CSS pixels the window must be at. The harness cannot resize a browser; whoever drives it does. */
  viewport: readonly [number, number]
  note?: string
}

/** The landscape phone frame every new pose is taken in, and the 4:3 kept for continuity with four of the old ones. */
const WIDE = [800, 370] as const
const FOUR_THREE = [640, 480] as const

/** The seven hours of block B. 18:45 is the one the old keyframes cannot tell from its neighbours. */
const HOUR_SERIES = [7.5, 10.5, 13, 16, 17.5, 18.75, 21.5] as const
/** Stations of block E — one per station family the kit will be judged on. */
const DWELL_STATIONS = ['tokyo', 'takayama', 'fukuoka', 'kamakura', 'kiyomizu', 'dotonbori'] as const

const hhmm = (hour: number) => {
  const h = Math.floor(hour)
  return `${String(h).padStart(2, '0')}${String(Math.round((hour - h) * 60)).padStart(2, '0')}`
}

function buildBasePoses(): BasePose[] {
  const out: BasePose[] = []
  const add = (pose: BasePose) => out.push({ hud: false, ...pose })

  // A — the thirteen captures the diagnosis was made on, repeated. Same
  // station, camera and hour as the originals (read off their HUD clocks) and
  // the same 300-unit landing; what changes is that the clock is stopped and
  // nothing is drawn over the glass.
  const before: [string, PoseInput, readonly [number, number]][] = [
    ['dotonbori-cab-night', { station: 'dotonbori', hour: 21.5 }, WIDE],
    ['enoshima-exterior-day', { station: 'enoshima', camera: 'exterior', hour: 13 }, WIDE],
    ['fukuoka-cab-day-4x3', { station: 'fukuoka', hour: 10.5 }, FOUR_THREE],
    ['kamakura-cab-day-4x3', { station: 'kamakura', hour: 10.5 }, FOUR_THREE],
    ['kiyomizu-exterior-dusk', { station: 'kiyomizu', camera: 'exterior', hour: 17.6 }, WIDE],
    ['nagoya-cab-day', { station: 'nagoya', hour: 10.5 }, WIDE],
    ['nagoya-cab-night', { station: 'nagoya', hour: 21.5 }, WIDE],
    ['nara-cab-day', { station: 'nara', hour: 10.5 }, WIDE],
    ['nishiki-cab-day', { station: 'nishiki', hour: 10.5 }, WIDE],
    ['susukino-cab-day', { station: 'susukino', hour: 10.5 }, WIDE],
    ['takayama-cab-day-4x3', { station: 'takayama', hour: 10.5 }, FOUR_THREE],
    ['tokyo-cab-day-4x3', { station: 'tokyo', hour: 10.5 }, FOUR_THREE],
    ['tokyo-platform-cctv', { station: 'tokyo', camera: 'platform', hour: 13 }, WIDE],
  ]
  for (const [name, pose, viewport] of before) add({ id: `A-${name}`, block: 'A', viewport, ...pose })

  // B — the hour series from the cab, at a dense station and a quiet one.
  for (const station of ['nagoya', 'takayama']) {
    for (const hour of HOUR_SERIES) add({ id: `B-${station}-${hhmm(hour)}`, block: 'B', viewport: WIDE, station, hour })
  }

  // C — the other three seasons at Takayama noon, and the worst case the
  // phone probe runs: winter, blizzard, 22:00.
  for (const season of ['summer', 'autumn', 'winter'] as const) {
    add({ id: `C-takayama-${season}`, block: 'C', viewport: WIDE, station: 'takayama', hour: 13, season })
  }
  add({ id: 'C-takayama-blizzard-2200', block: 'C', viewport: WIDE, station: 'takayama', hour: 22, season: 'winter', weather: 'storm' })

  // D — the first frame a new player sees: on Tokyo's marker with Yokohama
  // ahead, at the hour the game starts.
  add({ id: 'D-tokyo-start', block: 'D', viewport: WIDE, station: 'tokyo', distance: 0, state: 'departed', hour: 7.5, note: 'fotograma de arranque' })

  // E — standing at the platform (the driver's eye half a train past the
  // marker) and the station's own camera on the same stop.
  for (const station of DWELL_STATIONS) {
    add({ id: `E-${station}-stopped`, block: 'E', viewport: WIDE, station, distance: 0, hour: 13 })
    add({ id: `E-${station}-cctv`, block: 'E', viewport: WIDE, station, distance: 0, camera: 'platform', hour: 13 })
  }

  // F — three frames the others do not cover.
  add({ id: 'F-kiyomizu-exterior-1845', block: 'F', viewport: WIDE, station: 'kiyomizu', camera: 'exterior', hour: 18.75 })
  add({ id: 'F-nagoya-exterior-1300', block: 'F', viewport: WIDE, station: 'nagoya', camera: 'exterior', hour: 13 })
  add({ id: 'F-tokyo-cab-1600', block: 'F', viewport: WIDE, station: 'tokyo', hour: 16 })

  // The poles check: a right-door platform, where the catenary masts stand.
  add({ id: 'P-ginza-cctv', block: 'P', viewport: WIDE, station: 'ginza', camera: 'platform', hour: 13, note: 'postes de catenaria sobre el andén (puerta derecha)' })

  return out
}

/**
 * The 48 base poses of the acta (§2.1): A 13, B 14, C 4, D 1, E 12, F 3 and
 * the poles frame. All with the HUD off. Taken on the baseline commit and
 * again on every candidate — same ids, so two capture folders line up by name.
 */
export const BASE_POSES: readonly BasePose[] = Object.freeze(buildBasePoses())

export function findBasePose(id: string): BasePose | undefined {
  const key = id.trim().toLowerCase()
  return BASE_POSES.find((p) => p.id.toLowerCase() === key)
}

/** A base row with the bookkeeping fields dropped — what `__pose()` takes. */
export function poseOf(base: BasePose): PoseInput {
  const { id: _id, block: _block, viewport: _viewport, note: _note, ...pose } = base
  return pose
}

// ——— The cost table ———

/**
 * The grid the cost table is measured on: the eleven stations of the "before"
 * captures, through each of the three cameras, at noon and at night. Per pose
 * and never averaged — a budget that holds on average hides the one station
 * where it does not.
 */
export const COST_TABLE_GRID: { readonly stations: readonly string[]; readonly hours: readonly number[]; readonly cameras: readonly CameraMode[] } = {
  stations: ['tokyo', 'susukino', 'nishiki', 'nara', 'takayama', 'kiyomizu', 'fukuoka', 'nagoya', 'dotonbori', 'kamakura', 'enoshima'],
  hours: [13, 22],
  cameras: ['cab', 'exterior', 'platform'],
}

export interface CostRow {
  id: string
  station: string
  camera: CameraMode
  hour: number
  draws: number
  triangles: number
  /** Whether the shadow pass runs in this pose as shipped. */
  shadowActive: boolean
  /** The pass by difference (forced on − forced off): what it costs here WHEN it runs. */
  shadowDraws: number
  shadowTriangles: number
  /** Cumulative over the run, in row order — a program linked for an earlier row is still there. */
  programs: number
  /** Textures on the GPU, in MiB by inventory. Cumulative too: a station board uploads the first time it is seen. */
  textureMib: number | null
  gpuMs: number | null
  cpuRenderMs: number
}

/** The grid as poses, in the order the table is run: station, then hour, then camera. */
export function costTablePoses(grid: typeof COST_TABLE_GRID = COST_TABLE_GRID): (PoseInput & { id: string })[] {
  const out: (PoseInput & { id: string })[] = []
  for (const station of grid.stations) {
    for (const hour of grid.hours) {
      for (const camera of grid.cameras) out.push({ id: `${station}-${camera}-${hhmm(hour)}`, station, hour, camera, hud: false })
    }
  }
  return out
}

/** The rows as a Markdown table, for docs/rc/. Thousands are grouped: 652988 and 65298 are too easy to misread side by side. */
export function costTableMarkdown(rows: readonly CostRow[]): string {
  const n = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const ms = (v: number | null) => (v === null ? 'n/d' : v.toFixed(2).replace('.', ','))
  const head = '| Pose | Draws | Triángulos | Sombra activa | Sombra (draws) | Sombra (tri) | Programas | Texturas GPU (MiB) | GPU (ms) | CPU render (ms) |'
  const rule = '|---|---:|---:|:---:|---:|---:|---:|---:|---:|---:|'
  const lines = rows.map(
    (r) =>
      `| ${r.id} | ${n(r.draws)} | ${n(r.triangles)} | ${r.shadowActive ? 'sí' : 'no'} | ${n(r.shadowDraws)} | ${n(r.shadowTriangles)} | ${n(r.programs)} | ` +
      `${r.textureMib === null ? 'n/d' : r.textureMib.toFixed(1).replace('.', ',')} | ${ms(r.gpuMs)} | ${ms(r.cpuRenderMs)} |`,
  )
  return [head, rule, ...lines].join('\n')
}
