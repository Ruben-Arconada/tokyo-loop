import * as THREE from 'three'
import type { MessageKey } from '../i18n/index.ts'
import { TERRAIN_ALBEDO, TERRAIN_SEASON_PULL, relAlbedo } from './terrainArt.ts'
import { GFX } from './gfxFlags.ts'
import { doubleFields } from './doubleFields.ts'

// ————————————————————————————————————————————————————————————————
// The four seasons, selectable from the HUD like the time of day. A season
// is a one-off recolor pass over everything organic (instanceColor buffers
// and terrain vertex colors), not a per-frame cost: pools register their
// as-built base colors once, and applySeason() maps base → seasonal.
// Yui photographed all thirty platforms in all four seasons for exactly
// this reference — spring stays the baseline the game shipped with.
// ————————————————————————————————————————————————————————————————

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

// Names live in the catalogue (`season.<id>`): this table is what a season
// IS, and what it is called depends on who is reading.
export const SEASONS: { id: Season; icon: string }[] = [
  { id: 'spring', icon: '🌸' },
  { id: 'summer', icon: '🌿' },
  { id: 'autumn', icon: '🍁' },
  { id: 'winter', icon: '⛄' },
]

/**
 * What a registered color pool contains, ecologically — the season decides
 * what each kind does (broadleaf turns momiji in autumn, pines just deepen,
 * roofs take snow in winter…).
 */
export type FoliageKind =
  | 'broadleaf' // deciduous canopies: green → deep green → momiji → bare
  | 'pine' // evergreen: subtle shifts only
  | 'scrub' // ground bushes/tufts: green → straw → frosted
  | 'sakura' // cherry canopies: bloom → leaf → amber → bare
  | 'sakuraEver' // the Komagome grove: in bloom all year (Rubén's garden)
  | 'roof' // house roofs: untouched until winter snow-caps them
  | 'terrain' // ground/embankment vertex colors: albedo over the terrain shader's neutral base
  | 'sand' // the beach: frosts in winter like the fields, never greens
  | 'mountain' // distant ranges: the horizon must vote with the season too

// Scratch objects so recolor passes allocate nothing.
const src = new THREE.Color()
const out = new THREE.Color()
const hsl = { h: 0, s: 0, l: 0 }

/** Deterministic 0..1 hash per instance so a season paints each tree its own note (no Math.random at apply time — reapplying must be stable). */
function noise01(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/**
 * Maps one base color to its seasonal version. `i` is the instance index
 * (feeds the per-instance variation), base is the as-built spring color.
 */
export function seasonalColor(kind: FoliageKind, season: Season, i: number, r: number, g: number, b: number): THREE.Color {
  src.setRGB(r, g, b)
  out.copy(src)
  const n = noise01(i)
  switch (kind) {
    case 'pine':
      if (season === 'summer') out.lerp(DEEP_PINE, 0.3)
      else if (season === 'autumn') out.lerp(DRY_PINE, 0.18)
      else if (season === 'winter') out.lerp(WINTER_PINE, 0.42)
      break
    case 'broadleaf':
      if (season === 'summer') out.lerp(DEEP_GREEN, 0.4)
      else if (season === 'autumn') {
        // Momiji spread: every canopy lands somewhere on the red→orange→gold
        // arc, seeded per instance so the hillside reads as a real koyo mix.
        src.getHSL(hsl)
        out.setHSL(0.02 + n * 0.09, 0.72, 0.3 + hsl.l * 0.35)
      } else if (season === 'winter') {
        src.getHSL(hsl)
        out.setHSL(0.07, 0.16, 0.16 + hsl.l * 0.28)
      }
      break
    case 'scrub':
      if (season === 'summer') out.lerp(DEEP_GREEN, 0.3)
      else if (season === 'autumn') out.lerp(STRAW, 0.55 + n * 0.2)
      else if (season === 'winter') out.lerp(FROST_SCRUB, 0.78).multiplyScalar(1.15)
      break
    case 'sakura':
      if (season === 'summer') {
        src.getHSL(hsl)
        out.setHSL(0.3 + n * 0.05, 0.38, 0.3 + hsl.l * 0.2)
      } else if (season === 'autumn') {
        src.getHSL(hsl)
        out.setHSL(0.055 + n * 0.04, 0.6, 0.42 + hsl.l * 0.15)
      } else if (season === 'winter') {
        out.setHSL(0.06, 0.1, 0.24 + n * 0.08)
      }
      break
    case 'sakuraEver':
      // Full bloom in all four seasons — in autumn especially, per Rubén:
      // the hill station's little miracle garden.
      break
    case 'roof':
      // Overdriven like the terrain: roof tints multiply a ~0.5-luma tile
      // texture, and without the push the "snow" read as slate (three
      // judges flagged it from the winter captures).
      if (season === 'winter') out.lerp(SNOW_WHITE, 0.82).multiplyScalar(1.7)
      break
    case 'terrain':
      // The vertex colours ARE the albedo now (relative to the shader's grey
      // base, terrainArt.ts): the detail texture is neutral, so a season is a
      // plain pull toward its own albedo — no overdrive against a tinted map,
      // and no counter-tint on the material. Spring is the as-built colour.
      // Summer was 8 units from spring on screen and the blind panel swapped
      // them (seasonLook.ts): the deep summer is the fix, the old one the fuse.
      if (season === 'summer') {
        if (SUMMER_LEGACY) out.lerp(TERRAIN_SUMMER, TERRAIN_SEASON_PULL.summer)
        else out.lerp(TERRAIN_SUMMER_DEEP, TERRAIN_SEASON_PULL.summerDeep)
      } else if (season === 'autumn') out.lerp(TERRAIN_AUTUMN, TERRAIN_SEASON_PULL.autumn)
      else if (season === 'winter') out.lerp(TERRAIN_SNOW, TERRAIN_SEASON_PULL.winter)
      break
    case 'sand':
      // The 0.2.3 terrain curve, which the beach was tuned under, minus its
      // spring and summer green: sand does not grow grass.
      if (season === 'autumn') out.lerp(STRAW, 0.55).multiplyScalar(1.4)
      else if (season === 'winter') out.lerp(FROST_GROUND, 0.75).multiplyScalar(1.9)
      break
    case 'mountain':
      if (season === 'summer') out.lerp(DEEP_PINE, 0.3)
      else if (season === 'autumn') out.lerp(OCHRE_RANGE, 0.55)
      else if (season === 'winter') out.lerp(SNOW_RANGE, 0.6).multiplyScalar(1.2)
      break
  }
  return out
}

const DEEP_GREEN = new THREE.Color(0x1f6b2e)
const OCHRE_RANGE = new THREE.Color(0x8a5a35)
const SNOW_RANGE = new THREE.Color(0xe8eef2)
const DEEP_PINE = new THREE.Color(0x17472a)
const DRY_PINE = new THREE.Color(0x3d4a26)
const WINTER_PINE = new THREE.Color(0x2a3d38)
const STRAW = new THREE.Color(0xc9a85c)
const FROST_SCRUB = new THREE.Color(0x9aa5a3)
const FROST_GROUND = new THREE.Color(0xdfe6ea)
const TERRAIN_SUMMER = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.summer))
const TERRAIN_SUMMER_DEEP = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.summerDeep))
const SUMMER_LEGACY = GFX.seasons === 'legacy'
const TERRAIN_AUTUMN = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.autumn))
const TERRAIN_SNOW = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.snow))
const SNOW_WHITE = new THREE.Color(0xf2f5f8)

/** One registered recolor target: an instanced pool, a plain vertex-color attribute, or an instance RANGE within one (two kinds can share a mesh). */
export interface SeasonalPool {
  kind: FoliageKind
  attribute: THREE.InstancedBufferAttribute | THREE.BufferAttribute
  /** As-built (spring) colors for the covered range, captured at registration. */
  base: Float32Array
  /** First color index covered (instance/vertex, not float offset). */
  start: number
  count: number
}

/** Captures the current colors of an attribute (or a sub-range of it) as the spring baseline and returns the pool handle. */
export function registerPool(
  kind: FoliageKind,
  attribute: THREE.InstancedBufferAttribute | THREE.BufferAttribute,
  start = 0,
  count = (attribute.array as Float32Array).length / 3 - start,
): SeasonalPool {
  const base = new Float32Array((attribute.array as Float32Array).subarray(start * 3, (start + count) * 3))
  return { kind, attribute, base, start, count }
}

/** Rewrites one pool's colors for `season`. Cheap (a few thousand HSL ops) and only runs on season change. */
export function applySeasonToPool(pool: SeasonalPool, season: Season) {
  const arr = pool.attribute.array as Float32Array
  for (let i = 0; i < pool.count; i++) {
    const c = seasonalColor(pool.kind, season, pool.start + i, pool.base[i * 3], pool.base[i * 3 + 1], pool.base[i * 3 + 2])
    const o = (pool.start + i) * 3
    arr[o] = c.r
    arr[o + 1] = c.g
    arr[o + 2] = c.b
  }
  pool.attribute.needsUpdate = true
}

// ————————————————————————————————————————————————————————————————
// Weather — a second, independent axis. Precipitation becomes snow when the
// season is winter (one particle system, two costumes), so the same four
// options read as rain/storm in three seasons and nevada/ventisca in winter.
// ————————————————————————————————————————————————————————————————

export type Weather = 'clear' | 'cloudy' | 'rain' | 'storm'

export interface WeatherOption {
  id: Weather
  icon: string
  /** Winter wears the same state under another face — "Rain" in January would be a lie. Its NAME is `weather.<id>.winter` in the catalogue. */
  winterIcon?: string
}

export const WEATHERS: WeatherOption[] = [
  { id: 'clear', icon: '☀️' },
  { id: 'cloudy', icon: '☁️' },
  { id: 'rain', icon: '🌧️', winterIcon: '🌨️' },
  { id: 'storm', icon: '⛈️', winterIcon: '❄️' },
]

/**
 * The name and icon a weather wears in a given season (winter renames rain →
 * snow, storm → blizzard). The name comes back as a catalogue KEY, not as
 * text: this module decides which weather it is, the screen decides the
 * language.
 */
export function weatherFace(weather: Weather, season: Season): { key: MessageKey; icon: string } {
  const w = WEATHERS.find((x) => x.id === weather)!
  const winter = season === 'winter'
  const key: MessageKey = winter && (weather === 'rain' || weather === 'storm') ? `weather.${weather}.winter` : `weather.${weather}`
  return { key, icon: (winter && w.winterIcon) || w.icon }
}

/** How overcast the sky should aim to be for a weather state (DayNightCycle lerps toward it). */
export function overcastTarget(weather: Weather): number {
  return weather === 'clear' ? 0 : weather === 'cloudy' ? 0.7 : weather === 'rain' ? 1 : 1.15
}

// ————————————————————————————————————————————————————————————————
// Rain phases by the clock. Rather than multiplying the menu with
// drizzle/shower/downpour entries, the SAME rain breathes over the day the
// way Tokyo's actually does: soft and steady at dawn, building through the
// afternoon into the convective peak, easing off overnight.
// ————————————————————————————————————————————————————————————————

/** 0.62 (pre-dawn drizzle) … 1 (late-afternoon peak) — the hour's weight on any falling weather. */
export function rainPhase01(hour: number): number {
  return 0.62 + 0.38 * (0.5 - 0.5 * Math.cos((((hour - 4 + 24) % 24) / 24) * Math.PI * 2))
}

/**
 * What that phase is called right now — shown under the weather picker so the
 * hour's effect is legible, not a secret. Returns the catalogue key (null when
 * nothing is falling): it is read every frame, and a key is a constant the
 * caller can compare without allocating or translating anything.
 */
export function rainPhaseKey(weather: Weather, season: Season, hour: number): MessageKey | null {
  if (weather !== 'rain' && weather !== 'storm') return null
  const p = rainPhase01(hour)
  if (season === 'winter') {
    if (weather === 'storm') return 'rain.blizzard'
    return p < 0.75 ? 'rain.snowLight' : p < 0.9 ? 'rain.snow' : 'rain.snowHeavy'
  }
  if (weather === 'storm') return p < 0.8 ? 'rain.stormFar' : 'rain.stormNear'
  return p < 0.75 ? 'rain.drizzle' : p < 0.9 ? 'rain.steady' : 'rain.downpour'
}

/**
 * Everything the precipitation curtain needs for one frame. Written into a
 * scratch object — this is read every frame (the hour moves continuously),
 * so it must not allocate.
 */
export interface PrecipProfile {
  /** Is anything falling at all. */
  falling: boolean
  /** Dressed as snow (winter) rather than rain. */
  snow: boolean
  /** 0..1 fraction of the curtain's instances kept alive — the "how hard it's coming down" dial. */
  density: number
  /** Lateral gust in world units/s: 0 = it falls straight down even at a standstill. */
  wind: number
  /** Multiplier over the base fall speed. */
  fallScale: number
  /** Rain bed level for the audio engine. */
  audioLevel: number
  /** Wind bed level — the voice a storm has beyond its rain, and the ONLY voice a blizzard has. */
  windAudio: number
}

/** The profile's numbers (test/doubleFields.test.ts writes a fraction into each). */
export const PRECIP_PROFILE_NUMBERS = ['density', 'wind', 'fallScale', 'audioLevel', 'windAudio'] as const

// Doubles from birth (doubleFields.ts): with a clear sky they stay whole for whole drives, and the tunnel's scaling
// (Game.applyPrecipitation) gave them their first fraction mid-drive, rewriting this object's map there.
const PROFILE: PrecipProfile = doubleFields<PrecipProfile>(
  { falling: false, snow: false, density: 0, wind: 0, fallScale: 1, audioLevel: 0, windAudio: 0 },
  PRECIP_PROFILE_NUMBERS,
)

export function precipProfile(weather: Weather, season: Season, hour: number): PrecipProfile {
  const snow = season === 'winter'
  const falling = weather === 'rain' || weather === 'storm'
  const phase = rainPhase01(hour)
  PROFILE.falling = falling
  PROFILE.snow = snow
  if (!falling) {
    PROFILE.density = 0
    PROFILE.wind = 0
    PROFILE.fallScale = 1
    PROFILE.audioLevel = 0
    PROFILE.windAudio = 0
    return PROFILE
  }
  const storm = weather === 'storm'
  // Storm always comes down hard; plain rain lets the hour decide.
  PROFILE.density = storm ? 0.85 + 0.15 * phase : 0.4 + 0.42 * phase
  // A storm blows sideways on its own; ordinary rain only slants because the
  // train is moving through it.
  PROFILE.wind = storm ? (snow ? 11 : 8.5) * (0.75 + 0.25 * phase) : 0
  PROFILE.fallScale = storm ? 1.35 : 0.85 + 0.25 * phase
  // Snowfall is nearly SILENT — a low breath of wind, no patter bed.
  PROFILE.audioLevel = snow ? (storm ? 0.4 : 0.12) : storm ? 1 : 0.55 + 0.35 * phase
  // A ventisca is almost pure wind (its snow makes no sound of its own); a
  // rain storm gets wind UNDER the rain, not instead of it.
  PROFILE.windAudio = storm ? (snow ? 0.95 : 0.5) * (0.8 + 0.2 * phase) : 0
  return PROFILE
}
