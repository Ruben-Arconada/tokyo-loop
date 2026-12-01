/**
 * Per-district atmosphere — the thing that makes Shirakawa-gō FEEL different
 * from Dōtonbori even before you look at the buildings.
 *
 * The structural contrast (building heights, houses, neon — see
 * docs/DIRECCION-ARTE.md) was already in; what was flat is the AIR. Every
 * district now owns a modest fog tint, a fog density, and a light bias, and
 * the blend follows the train around the ring so zones hand over to each
 * other gradually instead of at an invisible property line.
 *
 * Pure data + math on purpose: no three.js import, colours are plain {r,g,b}
 * in 0..1, and the sampler is allocation-free — Game applies the result to
 * scene.fog / lights AFTER DayNightCycle writes its frame values and BEFORE
 * the tunnel override, so day cycle, overcast and tunnel all keep their
 * authority. Everything here is DYNAMIC state: the static world and its
 * fingerprints are untouched.
 */

import { GFX } from './gfxFlags.ts'

export interface RGB {
  r: number
  g: number
  b: number
}

export interface ZoneProfile {
  /** Fog is tinted toward this by day… */
  fogTintDay: RGB
  /** …and toward this at night (urban nights glow, quiet nights go truly dark). */
  fogTintNight: RGB
  /** How hard the tint pulls BY DAY. Kept low: weather stays the boss. */
  fogTintW: number
  /**
   * …and after dark. Split (round 2, Aiko/Yui): the daytime tower districts
   * needed a harder push, but their nights were already right.
   */
  fogTintWNight: number
  /** Fog distance multipliers — smog closes in, sea air opens up. */
  fogNearMul: number
  fogFarMul: number
  /** Hemisphere light tint (the bounce light of the district). */
  hemiTint: RGB
  hemiW: number
  /** Direct sun tint — barely-there warmth or steel. */
  sunTint: RGB
  sunW: number
  /** What the ground looks like here (SUE-3, tonal): see GroundTone. */
  groundTone: GroundTone
}

/**
 * The ground's tone in a district (SUE-3, tonal only — no plots, no joints:
 * those were vetoed). A pull of the terrain's albedo toward `albedo`:
 *
 * - `mineral` 0 = ORGANIC: the pull is a ratio against the corridor grass, so
 *   the district's ground still follows the seasons (a tea field goes deeper
 *   in summer and dulls in autumn like every other green).
 * - `mineral` 1 = MINERAL: the pull goes to the albedo itself, whatever the
 *   season — asphalt dust does not turn gold in autumn.
 *
 * `weight` is how far the pull goes (0 = the as-built grass). Snow covers
 * both: the shader fades the pull out under it, so winter stays neutral.
 * The terrain shader (terrainMaterial.ts) is the consumer; this is data.
 */
export interface GroundTone {
  /** Target albedo, sRGB 0..1. */
  albedo: RGB
  weight: number
  mineral: number
}

/** A station on the ring: where it sits and whose air it breathes. */
export interface AmbienceStop {
  tFraction: number
  district: string
  /** Station id, for the few stations whose ground is not their district's (STATION_GROUND_TONE). */
  id?: string
}

/**
 * CONTRACT (Diego, round 3): this sampler — profiles AND `urbanity` — is THE
 * source of truth for "which zone is the train in" given a progressFraction.
 * The next chat's per-zone audio must consume it rather than growing a third
 * hand-rolled segmentation (the sea already keeps a parallel BAY_T0/T1 pair
 * in Game.ts; that one predates this and should eventually fold in too).
 */
const DISTRICT_URBANITY: Record<string, number> = {
  shitamachi: 0,
  green: 0,
  business: 0.5,
  bay: 0.5,
  downtown: 1,
  youth: 1,
}

export function rgb(hex: number): RGB {
  return { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 }
}

/**
 * One profile per district in src/data/stations.ts. Ranges are deliberately
 * timid (tints ≤0.3, density ±15%): the zone should colour the mood, not
 * fight the hour, the season or the storm.
 */
export const DISTRICT_AMBIENCE: Record<string, ZoneProfile> = {
  // Warm wood and paper lanterns — the air leans gold, evenings glow ember.
  shitamachi: {
    fogTintDay: rgb(0xd8bd92),
    fogTintNight: rgb(0x2c2118),
    fogTintW: 0.26,
    fogTintWNight: 0.26,
    fogNearMul: 0.96,
    fogFarMul: 0.98,
    hemiTint: rgb(0xffe2b8),
    hemiW: 0.2,
    sunTint: rgb(0xffd9a8),
    sunW: 0.16,
    // The as-built corridor grass IS the shitamachi ground (tuned live on
    // Takayama and Kanazawa): no pull.
    groundTone: { albedo: rgb(0x4d8034), weight: 0, mineral: 0 },
  },
  // Parks and hills — a fresh green mist that sits a little closer.
  green: {
    fogTintDay: rgb(0xc2dcc9),
    fogTintNight: rgb(0x111a15),
    fogTintW: 0.24,
    fogTintWNight: 0.24,
    fogNearMul: 1.04,
    fogFarMul: 1.0,
    hemiTint: rgb(0xd6ecd2),
    hemiW: 0.18,
    sunTint: rgb(0xfff3d9),
    sunW: 0.1,
    // Forest floor: moss, needles and shade — darker and browner than a lawn.
    groundTone: { albedo: rgb(0x46542c), weight: 0.75, mineral: 0 },
  },
  // Office steel — clean, cool, slightly farther horizon.
  business: {
    fogTintDay: rgb(0xaebccb),
    fogTintNight: rgb(0x131a26),
    fogTintW: 0.18,
    fogTintWNight: 0.18,
    fogNearMul: 1.08,
    fogFarMul: 1.05,
    hemiTint: rgb(0xc8d6ea),
    hemiW: 0.14,
    sunTint: rgb(0xf2f5ff),
    sunW: 0.1,
    // Mid-rise: much of the ground is paved, the rest is verge and lots.
    groundTone: { albedo: rgb(0x76706a), weight: 0.62, mineral: 1 },
  },
  // Open water — marine light, the clearest air on the ring.
  bay: {
    fogTintDay: rgb(0xc4e4ea),
    fogTintNight: rgb(0x0f1822),
    fogTintW: 0.3,
    fogTintWNight: 0.3,
    fogNearMul: 1.14,
    fogFarMul: 1.12,
    hemiTint: rgb(0xc9e9f2),
    hemiW: 0.2,
    sunTint: rgb(0xfff6e6),
    sunW: 0.1,
    // Sandy, salt-bleached verges toward the water.
    groundTone: { albedo: rgb(0x8a8068), weight: 0.55, mineral: 1 },
  },
  // Dense downtown — warm smog by day, magenta-amber neon air after dark.
  // (Round 1: Yui and Aiko found downtown and youth nights near-twins; the
  // night tints now sit ~40 units apart per channel instead of ~6.)
  downtown: {
    fogTintDay: rgb(0xc9aca6),
    fogTintNight: rgb(0x33161f),
    fogTintW: 0.36,
    fogTintWNight: 0.3,
    fogNearMul: 0.87,
    fogFarMul: 0.9,
    hemiTint: rgb(0xe8c8c2),
    hemiW: 0.16,
    sunTint: rgb(0xffe3c8),
    sunW: 0.12,
    // Asphalt and dust: grey-brown, no green left to speak of.
    groundTone: { albedo: rgb(0x736d65), weight: 0.9, mineral: 1 },
  },
  // Youth quarter — violet haze by day (a point more lilac since round 3,
  // Yui: the daytime tower pair needed one more step apart), blue-violet
  // after dark.
  youth: {
    fogTintDay: rgb(0xbfa8dc),
    fogTintNight: rgb(0x1e1038),
    fogTintW: 0.33,
    fogTintWNight: 0.28,
    fogNearMul: 0.92,
    fogFarMul: 0.94,
    hemiTint: rgb(0xdcc8ec),
    hemiW: 0.16,
    sunTint: rgb(0xffe8d8),
    sunW: 0.1,
    groundTone: { albedo: rgb(0x736d65), weight: 0.9, mineral: 1 },
  },
}

const FALLBACK: ZoneProfile = DISTRICT_AMBIENCE.business

/**
 * The stations whose ground is NOT their district's (WP-32). Kept to the few
 * the acta names: Uji's tea terraces and Kōyasan's cedar forest (both
 * shitamachi, whose ground is plain grass) and Nara's deer park (green, whose
 * ground is forest floor). Karuizawa and Yoshino are the green district's
 * forest floor as they stand.
 */
export const STATION_GROUND_TONE: Record<string, GroundTone> = {
  uji: { albedo: rgb(0x24501f), weight: 0.85, mineral: 0 },
  koyasan: { albedo: rgb(0x4e4a2e), weight: 0.82, mineral: 0 },
  nara: { albedo: rgb(0x66903a), weight: 0.55, mineral: 0 },
}

/** sRGB 0..1 → linear, the shader's space (the ground is mixed in linear). */
function toLinear(c: number) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

/**
 * The ground pull as the sampler hands it out: weight and PREMULTIPLIED
 * linear albedo (rgb = albedo × weight). Premultiplied so a cross-fade is a
 * plain lerp of four numbers and mid-gap is exactly the average of the two
 * districts' grounds — lerping albedo and weight separately would not be.
 */
export interface GroundPull {
  r: number
  g: number
  b: number
  w: number
}

export function groundPulls(tone: GroundTone): { organic: GroundPull; mineral: GroundPull } {
  const wM = tone.weight * tone.mineral
  const wO = tone.weight - wM
  const lin = [toLinear(tone.albedo.r), toLinear(tone.albedo.g), toLinear(tone.albedo.b)]
  return {
    organic: { r: lin[0] * wO, g: lin[1] * wO, b: lin[2] * wO, w: wO },
    mineral: { r: lin[0] * wM, g: lin[1] * wM, b: lin[2] * wM, w: wM },
  }
}

/**
 * How much of each district's `hemiW` the sampler hands out (LUZ-1).
 *
 * The per-district weights above were tuned in 0.2.3 against a hemisphere
 * whose sky colour WAS the zenith — a navy that the pale district tints had to
 * pull hard toward something warm and legible. Since LUZ-1 the hemisphere is
 * a pale dome colour of its own (`hemiSky`, DayNightCycle), so the same pull
 * now lands on an already-light fill and drags every shadow toward the
 * district's cream: the "cara en sombra fría" of the acta turned beige.
 * 0.6 keeps each district's identity in its shade — the ordering and the
 * ratios between districts are untouched — while the sky keeps its blue.
 * The sun weights stay: a lerp toward a tint is a relative shift, the same
 * at 1.85 or 2.75.
 *
 * `?light=legacy` restores 1, so the A/B compares 0.2.3 with 0.2.3.
 */
export const HEMI_W_SCALE = GFX.lightLegacy ? 1 : 0.6

/** The sampler's output — one resolved profile, reused every frame. */
export interface BlendedAmbience {
  fogTintDay: RGB
  fogTintNight: RGB
  fogTintW: number
  fogTintWNight: number
  fogNearMul: number
  fogFarMul: number
  hemiTint: RGB
  hemiW: number
  sunTint: RGB
  sunW: number
  /** 0 = countryside, 0.5 = mid-rise, 1 = tower canyon — crossfaded like the rest. */
  urbanity: number
  /** The ground's organic pull (season-following), premultiplied linear. */
  groundOrganic: GroundPull
  /** The ground's mineral pull (season-blind), premultiplied linear. */
  groundMineral: GroundPull
}

function makeBlended(): BlendedAmbience {
  return {
    fogTintDay: { r: 0, g: 0, b: 0 },
    fogTintNight: { r: 0, g: 0, b: 0 },
    fogTintW: 0,
    fogTintWNight: 0,
    fogNearMul: 1,
    fogFarMul: 1,
    hemiTint: { r: 0, g: 0, b: 0 },
    hemiW: 0,
    sunTint: { r: 0, g: 0, b: 0 },
    sunW: 0,
    urbanity: 0,
    groundOrganic: { r: 0, g: 0, b: 0, w: 0 },
    groundMineral: { r: 0, g: 0, b: 0, w: 0 },
  }
}

function lerpPull(out: GroundPull, a: GroundPull, b: GroundPull, u: number) {
  out.r = a.r + (b.r - a.r) * u
  out.g = a.g + (b.g - a.g) * u
  out.b = a.b + (b.b - a.b) * u
  out.w = a.w + (b.w - a.w) * u
}

function lerp(a: number, b: number, u: number) {
  return a + (b - a) * u
}

function lerpRgb(out: RGB, a: RGB, b: RGB, u: number) {
  out.r = lerp(a.r, b.r, u)
  out.g = lerp(a.g, b.g, u)
  out.b = lerp(a.b, b.b, u)
}

/**
 * Hold each station's identity around its platform and cross-fade through the
 * middle of the gap: flat for the first fifth, flat for the last fifth,
 * smoothstep between. A ride reads as "leaving Nara's air… entering Kōyasan's".
 */
function crossfade(u: number) {
  const x = Math.min(1, Math.max(0, (u - 0.2) / 0.6))
  return x * x * (3 - 2 * x)
}

/**
 * Samples the ring's air at track fraction t. Stops must be sorted by
 * tFraction ascending (they are: station markers). Allocation-free after
 * construction.
 */
export class AmbienceTrack {
  private readonly stops: AmbienceStop[]
  private readonly profiles: ZoneProfile[]
  private readonly out = makeBlended()

  private readonly urbanities: number[]
  private readonly grounds: { organic: GroundPull; mineral: GroundPull }[]

  constructor(stops: AmbienceStop[]) {
    this.stops = stops
    this.profiles = stops.map((s) => DISTRICT_AMBIENCE[s.district] ?? FALLBACK)
    this.urbanities = stops.map((s) => DISTRICT_URBANITY[s.district] ?? 0.5)
    this.grounds = stops.map((s, i) => groundPulls((s.id && STATION_GROUND_TONE[s.id]) || this.profiles[i].groundTone))
  }

  sample(t: number): BlendedAmbience {
    const n = this.stops.length
    const out = this.out
    if (n === 0) return out
    const tt = ((t % 1) + 1) % 1
    // Find the segment [i, i+1) that contains tt, wrapping at the seam.
    let i = n - 1
    for (let k = 0; k < n; k++) {
      if (this.stops[k].tFraction > tt) {
        i = k - 1
        break
      }
    }
    if (i < 0) i = n - 1
    const j = (i + 1) % n
    const ti = this.stops[i].tFraction
    let tj = this.stops[j].tFraction
    let x = tt
    if (tj <= ti) {
      // Seam segment: unwrap.
      tj += 1
      if (x < ti) x += 1
    }
    const span = tj - ti
    const u = span > 1e-9 ? crossfade((x - ti) / span) : 0
    const a = this.profiles[i]
    const b = this.profiles[j]
    lerpRgb(out.fogTintDay, a.fogTintDay, b.fogTintDay, u)
    lerpRgb(out.fogTintNight, a.fogTintNight, b.fogTintNight, u)
    out.fogTintW = lerp(a.fogTintW, b.fogTintW, u)
    out.fogTintWNight = lerp(a.fogTintWNight, b.fogTintWNight, u)
    out.fogNearMul = lerp(a.fogNearMul, b.fogNearMul, u)
    out.fogFarMul = lerp(a.fogFarMul, b.fogFarMul, u)
    lerpRgb(out.hemiTint, a.hemiTint, b.hemiTint, u)
    out.hemiW = lerp(a.hemiW, b.hemiW, u) * HEMI_W_SCALE
    lerpRgb(out.sunTint, a.sunTint, b.sunTint, u)
    out.sunW = lerp(a.sunW, b.sunW, u)
    out.urbanity = lerp(this.urbanities[i], this.urbanities[j], u)
    lerpPull(out.groundOrganic, this.grounds[i].organic, this.grounds[j].organic, u)
    lerpPull(out.groundMineral, this.grounds[i].mineral, this.grounds[j].mineral, u)
    return out
  }
}
