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
  /**
   * The ground's albedo at full night, as a multiple of the ring's own night
   * ground (Game's NIGHT_GROUND, which every district shares). 1 everywhere
   * but where a district's ground is lighter than the night it lies under —
   * see `NIGHT_GROUND_CITY`. A material colour, like the wet look: no
   * shader line, no read, and the rain's multiplier still lands on top.
   */
  groundNight: number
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
  /**
   * A colour change with NO weight (D2-4): the organic ratio moves from the
   * corridor grass to `grass` — the corridor grass recoloured — while the
   * ground's weight, i.e. what kind of ground it is, stays as declared. The
   * shader's sum is linear in the attributes, so a ratio carried at weight 0
   * lands exactly where the same albedo at weight 1 would (factor
   * 1 + Δ/corridor = grass/corridor), and the cross-fades are unchanged. Kept
   * weightless because the weight is also an answer to "is this grass or
   * paving?" (Scenery's scrub filter): recolouring a verge must not move a
   * bush. Only on a district whose own pull is the plain grass (weight 0).
   */
  grass?: { from: RGB; to: RGB }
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
 * The night ground of the business and downtown districts (D2-4). Their
 * mineral pulls (0x7b756c at 0.8, 0x736d65 at 0.9) are the lightest grounds
 * on the ring, and under the ring's common night multiplier they stayed
 * light grey against the sky — at Nagoya the ground lit like the city around
 * it, and the "night intact" gate failed by +13 % on the windscreen against
 * 0.2.3. The acta asked for business; Nagoya's district is downtown
 * (stations.ts), so both carry it. Youth keeps 1 on purpose: it is
 * Dōtonbori's district, whose night already sat on its 0.2.3 value (+5 %)
 * and must not move (±3 %). Only the night value moves: by day the
 * multiplier is 1 whatever this says. `?nightground=legacy` hands out 1.
 */
export const NIGHT_GROUND_CITY = 0.4

/** How far ahead of the eye (u, along the line) the night ground is sampled from the cab (only): see `groundNightAt`. */
export const GROUND_NIGHT_LOOKAHEAD = 300

/** The darkest a soaked ground may go as a multiple of its dry albedo (see `darkGroundSoak`). */
const SOAK_FLOOR = 0.2

/**
 * The rain's soaked multiplier (trackBed WET.ground / WET.embankment) for a
 * ground the district has darkened to `share` of its ring night value
 * (1 = untouched). Rain must still read on it (SUE-4, Diego): a plain
 * product kept the ratio in albedo, but at night the fog lays a constant over
 * the ground, and on the darker ground the drop the eye sees when the rain
 * starts halved (Nagoya, 21:30: 6.0 → 2.8 of luma). So the soaked multiplier
 * goes deeper by the same factor the dry one did — the ALBEDO the rain takes
 * away stays what it was, and wet asphalt under a city night goes nearly
 * black, as it does. Continuous in both arguments: no jump when the rain
 * stops, the night falls or the train crosses into the next district.
 */
export function darkGroundSoak(soaked: number, share: number): number {
  if (share >= 1) return soaked
  return Math.max(SOAK_FLOOR, 1 - (1 - soaked) / Math.max(share, 1e-3))
}

/** What `nightGroundTint` hands back (one scratch, reused: copy before the next call). */
export interface NightGroundTint {
  r: number
  g: number
  b: number
  /** How far the district took the dry ground below the ring's own night at this hour (1 = not at all): `darkGroundSoak`'s argument. */
  share: number
}
const NIGHT_TINT: NightGroundTint = { r: 1, g: 1, b: 1, share: 1 }

/**
 * The ground's night colour multiplier at `night` (DayNight.nightFactor,
 * 0..1) for a district whose night ground is `zoneNight` × the ring's
 * `ring` (Game's NIGHT_GROUND, per channel): the curve Game.updateTrackView
 * writes into the ground and embankment materials, with the rain on top.
 * `share` is the EXACT ratio between this ground and the ring's at the same
 * hour (taken on green, the channel the eye reads value from), so the soak
 * keeps its albedo drop at dusk too, not only at full night. With
 * zoneNight = 1 (`?nightground=legacy`, or any district but business and
 * downtown) it is the ring's own curve, bit for bit, and share is exactly 1.
 */
export function nightGroundTint(ring: readonly [number, number, number], night: number, zoneNight: number): NightGroundTint {
  const t = NIGHT_TINT
  t.r = 1 + (ring[0] * zoneNight - 1) * night
  t.g = 1 + (ring[1] * zoneNight - 1) * night
  t.b = 1 + (ring[2] * zoneNight - 1) * night
  const ringG = 1 + (ring[1] - 1) * night
  t.share = zoneNight === 1 ? 1 : t.g / ringG
  return t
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
    groundNight: 1,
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
    groundNight: 1,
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
    groundTone: { albedo: rgb(0x7b756c), weight: 0.8, mineral: 1 },
    groundNight: GFX.nightGround ? NIGHT_GROUND_CITY : 1,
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
    groundNight: 1,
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
    groundNight: GFX.nightGround ? NIGHT_GROUND_CITY : 1,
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
    groundNight: 1,
  },
}

const FALLBACK: ZoneProfile = DISTRICT_AMBIENCE.business

/**
 * `hex` with its chroma scaled by `keep` around its own luminance, in linear
 * light — so the value (Rec. 709 Y) is exactly the colour's own and only the
 * colourfulness moves. Returns sRGB 0..1 like `rgb()`.
 */
export function chromaScaled(hex: number, keep: number): RGB {
  const c = rgb(hex)
  const lin = [toLinear(c.r), toLinear(c.g), toLinear(c.b)]
  const y = lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722
  const out = lin.map((v) => toSrgb(Math.min(1, Math.max(0, y + (v - y) * keep))))
  return { r: out[0], g: out[1], b: out[2] }
}

function toSrgb(v: number) {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
}

/**
 * The lime of nara-cab-day (D2-4, par-11-x). That pose stands 300 u before
 * Nara — behind Nishiki, whose ground is the shitamachi corridor grass
 * (0x4d8034, the colour the acta names) — and looks across Nishiki's verges
 * at Nara's park. Spring's fresh grade (seasonLook FRESH_GAIN) yellows that
 * grass, and on the bright park beyond it read as lime. Both grounds keep
 * their value and lose part of their chroma: the pull is a RATIO on the
 * seasonal colour, so summer's deeper green and spring's fresh one move
 * together and stay apart. Only these two stations: the rest of the
 * shitamachi ring (Takayama, Kanazawa…) is the as-built grass the seasons
 * were tuned on. `?greentone=legacy` restores the release candidate.
 */
export const GREEN_CHROMA_KEEP = 0.75
/**
 * Nara's own meadow goes further: its pull is only 0.55 of the ground, so the
 * same keep there moved the park half as much as Nishiki's verges, and from
 * the orbit at Nara the foreground still read as lime.
 */
export const NARA_CHROMA_KEEP = 0.5
/** terrainArt TERRAIN_ALBEDO.corridor, the grass every organic ratio is taken against (a test holds them equal). */
export const CORRIDOR_GRASS = 0x4d8034
const NARA_MEADOW_RC = 0x66903a

/**
 * The stations whose ground is NOT their district's (WP-32). Kept to the few
 * the acta names: Uji's tea terraces and Kōyasan's cedar forest (both
 * shitamachi, whose ground is plain grass) and Nara's deer park (green, whose
 * ground is forest floor). Karuizawa and Yoshino are the green district's
 * forest floor as they stand.
 *
 * Warm stone at the terminal, cooler granite toward the harbour. The
 * mineral weight is also used to place scrub: only the albedo may change.
 * The same pair is used in the dry seasons; snow masks the entire pull.
 */
export const STATION_GROUND_TONE_RC: Record<string, GroundTone> = {
  ...(GFX.departure ? {
    tokyo: { ...DISTRICT_AMBIENCE.business.groundTone, albedo: rgb(0x89817f) },
    yokohama: { ...DISTRICT_AMBIENCE.business.groundTone, albedo: rgb(0x727d86) },
  } : {}),
  uji: { albedo: rgb(0x24501f), weight: 0.85, mineral: 0 },
  koyasan: { albedo: rgb(0x4e4a2e), weight: 0.82, mineral: 0 },
  nara: { albedo: rgb(NARA_MEADOW_RC), weight: 0.55, mineral: 0 },
}

/**
 * The same table with D2-4's green: what the ground wears in spring and
 * summer (see `groundToneSet`). Autumn and winter keep the release
 * candidate's (`STATION_GROUND_TONE_RC`): the pull is a per-channel RATIO
 * on the season's colour, and the ratio that takes the lime out of a green
 * (R and B up, G down) turns autumn's straw salmon — measured on Nara's
 * meadow and Nishiki's verges, revision of D2-4. So the attribute is swapped
 * with the season (`GroundToneSwap`), never the shader.
 */
export const STATION_GROUND_TONE: Record<string, GroundTone> = GFX.greenTone
  ? {
      ...STATION_GROUND_TONE_RC,
      nara: { albedo: chromaScaled(NARA_MEADOW_RC, NARA_CHROMA_KEEP), weight: 0.55, mineral: 0 },
      // Nishiki is the shitamachi grass (weight 0), recoloured without weight: see GroundTone.grass.
      nishiki: { albedo: rgb(CORRIDOR_GRASS), weight: 0, mineral: 0, grass: { from: rgb(CORRIDOR_GRASS), to: chromaScaled(CORRIDOR_GRASS, GREEN_CHROMA_KEEP) } },
    }
  : STATION_GROUND_TONE_RC

/** Which organic ground a season wears: the green one in spring and summer, the release candidate's in autumn and winter (whose snow takes every pull away anyway). */
export function groundToneSet(season: 'spring' | 'summer' | 'autumn' | 'winter'): 'green' | 'dry' {
  return season === 'spring' || season === 'summer' ? 'green' : 'dry'
}

/**
 * The organic ground attribute (aTerrOrg) in its two seasonal sets, stored
 * as the few vertices where they differ (Nara and Nishiki: a few hundred of
 * the plane's 9 409 and the ribbon's ring). Built once; `apply` copies one
 * set into the live array on a season change and says whether anything moved
 * (the caller then flags the attribute for upload). Empty, and free, under
 * `?greentone=legacy`: the two sets are the same numbers.
 */
export class GroundToneSwap {
  private readonly idx: number[] = []
  private readonly green: number[] = []
  private readonly dry: number[] = []
  private shown: 'green' | 'dry' = 'green'
  private readonly live: Float32Array

  /** `live` holds the green set (as written at build), `dry` the release candidate's, same layout. */
  constructor(live: Float32Array, dry: Float32Array) {
    this.live = live
    for (let k = 0; k < live.length; k++) {
      if (live[k] !== dry[k]) {
        this.idx.push(k)
        this.green.push(live[k])
        this.dry.push(dry[k])
      }
    }
  }

  get size() {
    return this.idx.length
  }

  apply(set: 'green' | 'dry'): boolean {
    if (set === this.shown || this.idx.length === 0) return false
    const src = set === 'green' ? this.green : this.dry
    for (let n = 0; n < this.idx.length; n++) this.live[this.idx[n]] = src[n]
    this.shown = set
    return true
  }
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
  // The weightless recolour (GroundTone.grass), added to the organic ratio's
  // premultiplied colour: writeGroundTone divides it by the corridor grass.
  const g = tone.grass
  const d = g
    ? [toLinear(g.to.r) - toLinear(g.from.r), toLinear(g.to.g) - toLinear(g.from.g), toLinear(g.to.b) - toLinear(g.from.b)]
    : [0, 0, 0]
  return {
    organic: { r: lin[0] * wO + d[0], g: lin[1] * wO + d[1], b: lin[2] * wO + d[2], w: wO },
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
  /** The ground's night multiplier on top of the ring's (ZoneProfile.groundNight). */
  groundNight: number
  /** The organic pull of autumn and winter (STATION_GROUND_TONE_RC): see `groundToneSet`. */
  groundOrganicDry: GroundPull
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
    groundNight: 1,
    groundOrganicDry: { r: 0, g: 0, b: 0, w: 0 },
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
  private readonly seg = { i: 0, j: 0, u: 0 }

  private readonly urbanities: number[]
  private readonly grounds: { organic: GroundPull; mineral: GroundPull }[]
  private readonly groundsDry: GroundPull[]

  constructor(stops: AmbienceStop[]) {
    this.stops = stops
    this.profiles = stops.map((s) => DISTRICT_AMBIENCE[s.district] ?? FALLBACK)
    this.urbanities = stops.map((s) => DISTRICT_URBANITY[s.district] ?? 0.5)
    this.grounds = stops.map((s, i) => groundPulls((s.id && STATION_GROUND_TONE[s.id]) || this.profiles[i].groundTone))
    this.groundsDry = stops.map((s, i) => groundPulls((s.id && STATION_GROUND_TONE_RC[s.id]) || this.profiles[i].groundTone).organic)
  }

  /** Segment [i, j) of the ring that holds t, and the cross-fade weight within it. Reuses one scratch. */
  private locate(t: number): { i: number; j: number; u: number } {
    const n = this.stops.length
    const seg = this.seg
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
    seg.i = i
    seg.j = j
    seg.u = span > 1e-9 ? crossfade((x - ti) / span) : 0
    return seg
  }

  /**
   * The district's night ground (ZoneProfile.groundNight) at t, alone. Game
   * samples it AHEAD of the eye (GROUND_NIGHT_LOOKAHEAD): the ground that
   * fills a windscreen is the stretch in front of the train, and 300 u out of
   * Nagoya the eye is still in Chukagai's air while all it sees is Nagoya's.
   * From the CAB only: the orbit and the platform camera look at the ground
   * around the train, and a lookahead there darkened the next district's
   * night under Enoshima, Chukagai or Dōtonbori's orbit (revision of D2-4).
   */
  groundNightAt(t: number): number {
    if (this.stops.length === 0) return 1
    const { i, j, u } = this.locate(t)
    return lerp(this.profiles[i].groundNight, this.profiles[j].groundNight, u)
  }

  sample(t: number): BlendedAmbience {
    const n = this.stops.length
    const out = this.out
    if (n === 0) return out
    const { i, j, u } = this.locate(t)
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
    lerpPull(out.groundOrganicDry, this.groundsDry[i], this.groundsDry[j], u)
    out.groundNight = lerp(a.groundNight, b.groundNight, u)
    return out
  }
}
