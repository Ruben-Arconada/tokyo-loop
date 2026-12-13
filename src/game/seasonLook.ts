// Pure numbers (no three, no DOM) so the node test runner can hold them.
//
// ————————————————————————————————————————————————————————————————
// What makes a season readable when there is no tree in view.
//
// The blind test of the 0.2.4 release candidate (docs/panel-equipo/
// ciego-0.2.4, `estaciones-del-ano`) showed the four seasons at Takayama from
// the cab at 13:00. Autumn and winter were named by 7 of 7; spring and summer
// were SWAPPED by all seven. The two frames were all but identical: the
// ground moved 8 units per channel, the sky not at all, and the only real
// difference was in the trees — and from most of the ring there is no tree in
// the windscreen.
//
// So each of the two green seasons gets a signature that lives where the cab
// always looks — the ground near the line and the strip of sky — and that
// differs in KIND, not just in amount:
//
//   SPRING  fresh yellow-green with drifts of flower flecks (white clover,
//           yellow dandelion, a little pink) near the line, fading with
//           distance; a paler, hazier sky (霞, the spring haze) and fewer,
//           smaller clouds.
//   SUMMER  deep saturated green (the palette's pull, terrainArt.ts), harder
//           value contrast in the mottle, a deeper blue sky and more and
//           bigger cumulus riding lower in the window.
//
// Autumn and winter keep what they had (7 of 7 already): every value below is
// the identity for them, and snow stays neutral by construction.
//
// Everything is a uniform, a per-frame multiplier on the blended keyframe, or
// the (dynamic) cloud ring: the world fingerprint does not move. The terrain
// vertex colours that carry summer's palette are outside both hashes too
// (worldHash.ts digests a plain mesh's matrix, not its vertices).
//
// `?seasons=legacy` (gfxFlags.ts) brings back the release candidate's
// seasons: identity grades and the old summer pull.
// ————————————————————————————————————————————————————————————————

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter'

/**
 * The ground shader's season grade (terrainMaterial.ts `uTerrSeason`). All
 * four act on ORGANIC ground only: a mineral district has no flowers and no
 * summer saturation (the urban gate is saturation ≤ 0.15), and snow takes
 * them away with the rest of the grass.
 */
export interface GroundGrade {
  /** 0..1 strength of the spring flower flecks (the full terrain read only; the lite read has no fine channel to draw them from). */
  readonly fleck: number
  /** 0..1 shift of the grass toward a fresh yellow-green: red up a little, blue down, luma held. */
  readonly fresh: number
  /** Multiplier on the value mottle (macro + mid + grain): summer's harder light reads as harder contrast. 1 = as built. */
  readonly contrast: number
  /** 0..1 of the embankment's beaten-earth band that summer grass grows back over (夏草 on the verge). */
  readonly verge: number
}

const NEUTRAL_GROUND: GroundGrade = Object.freeze({ fleck: 0, fresh: 0, contrast: 1, verge: 0 })

export const GROUND_GRADE: Readonly<Record<SeasonId, GroundGrade>> = Object.freeze({
  spring: Object.freeze({ fleck: 1, fresh: 1, contrast: 1, verge: 0 }),
  summer: Object.freeze({ fleck: 0, fresh: 0, contrast: 1.3, verge: 0.65 }),
  autumn: NEUTRAL_GROUND,
  winter: NEUTRAL_GROUND,
})

export function groundGrade(season: SeasonId, legacy: boolean): GroundGrade {
  return legacy ? NEUTRAL_GROUND : GROUND_GRADE[season]
}

/**
 * The fresh shift as a per-channel multiplier at `fresh` = 1. Chosen so its
 * Rec.709 luminance change is ~0 (0.2126·0.07 − 0.0722·0.2 ≈ 0.0005): spring
 * gets yellower and a touch more saturated, not brighter — the panel approved
 * spring's brightness, and the ground luma gate (100–135) was set on it.
 */
export const FRESH_GAIN: readonly [number, number, number] = [1.07, 1.0, 0.8]

/**
 * Flower fleck colours, 8-bit sRGB. Only their HUE is used: the shader
 * rescales each to a multiple of the luminance of the grass it grows in
 * (terrainMaterial.ts `FLECK_GAIN`), because the district tone makes the
 * floor anything from Kōyasan's dark litter to Takayama's bright meadow and
 * an absolute white burnt out — on the monochrome platform camera a field of
 * burnt dabs read as sun glints on water, the very complaint this package
 * answers. Picked by the mid read's hue channel, which drifts over 7–18 u,
 * so flowers come in patches of one kind — a white clover drift, a run of
 * dandelions — as they grow, instead of confetti.
 */
export const FLECK_ALBEDO = Object.freeze({
  white: [150, 152, 140] as const,
  yellow: [168, 136, 22] as const,
  pink: [160, 104, 124] as const,
})

/**
 * Sky grade, applied by DayNightCycle on top of the blended keyframe (never
 * to the table rows), weighted by daylight so dawn, dusk and night are the
 * keyframes' own. Each band is `lerp(band, toward, mix) × gain`.
 *
 * The horizon band and the fog colour take the SAME grade: the dome's low
 * band is the fog (SISTEMAS-0.2.4 §0.2), and grading one without the other
 * would draw a seam where the far ground meets the sky.
 */
export interface SkyBandGrade {
  /** Linear-RGB gain after the mix. */
  readonly gain: readonly [number, number, number]
  /** Colour (linear RGB) the band moves toward, and by how much. */
  readonly toward: readonly [number, number, number]
  readonly mix: number
}

export interface SkyGrade {
  readonly top: SkyBandGrade
  readonly mid: SkyBandGrade
  /** The horizon band AND the fog. */
  readonly low: SkyBandGrade
}

const NO_BAND: SkyBandGrade = Object.freeze({ gain: [1, 1, 1] as const, toward: [1, 1, 1] as const, mix: 0 })
const NEUTRAL_SKY: SkyGrade = Object.freeze({ top: NO_BAND, mid: NO_BAND, low: NO_BAND })

/** Spring haze: a warm milky white (linear), not grey — 霞 is lit air. */
const HAZE: readonly [number, number, number] = [0.86, 0.86, 0.8]

type V3 = readonly [number, number, number]
const band = (gain: V3, toward: V3, mix: number): SkyBandGrade => Object.freeze({ gain, toward, mix })

export const SKY_GRADE: Readonly<Record<SeasonId, SkyGrade>> = Object.freeze({
  spring: Object.freeze({
    top: band([1, 1, 1], HAZE, 0.24),
    mid: band([1, 1, 1], HAZE, 0.34),
    low: band([1, 1, 1], HAZE, 0.3),
  }),
  summer: Object.freeze({
    top: band([0.72, 0.86, 1.0], [0, 0, 0], 0),
    mid: band([0.62, 0.8, 1.0], [0, 0, 0], 0),
    low: band([0.84, 0.92, 1.0], [0, 0, 0], 0),
  }),
  autumn: NEUTRAL_SKY,
  winter: NEUTRAL_SKY,
})

export function skyGrade(season: SeasonId, legacy: boolean): SkyGrade {
  return legacy ? NEUTRAL_SKY : SKY_GRADE[season]
}

/**
 * How much of the sky grade applies at a given CLOCK elevation of the sun
 * (sunPath.ts `clockElevationDeg`, 90° at 12:00): none below 25° — the golden
 * hours, dusk and night keep their keyframes' own colours (17:30 is ~12°,
 * 7:30 ~34°, so dawn gets a trace) — all of it from 50° (about 9:00–15:00).
 * Not the keyframe's sun strength: that is still 80 % of noon at 17:30, and
 * summer's cooler gain would have quenched the sunset.
 */
export function skyGradeWeight(elevationDeg: number): number {
  const t = Math.min(1, Math.max(0, (elevationDeg - 25) / 25))
  return t * t * (3 - 2 * t)
}

/** Applies one band grade in place to a linear RGB triple, weighted by `w`. */
export function gradeBand(rgb: { r: number; g: number; b: number }, band: SkyBandGrade, w: number) {
  if (w <= 0) return
  const m = band.mix * w
  const r = rgb.r + (band.toward[0] - rgb.r) * m
  const g = rgb.g + (band.toward[1] - rgb.g) * m
  const b = rgb.b + (band.toward[2] - rgb.b) * m
  rgb.r = r * (1 + (band.gain[0] - 1) * w)
  rgb.g = g * (1 + (band.gain[1] - 1) * w)
  rgb.b = b * (1 + (band.gain[2] - 1) * w)
}

/**
 * The fair-weather cloud ring by season (volume clouds only: `?sky=lite` is
 * 0.2.3 to the byte). `count` is how many billboards of the ring are live,
 * `size` scales their width, `lift` their height above the ground — summer's
 * cumulus ride lower, so more of them stand in the cab's strip of sky.
 * Autumn and winter are the 0.2.4 ring exactly: same count, same draws from
 * the 'clouds' stream, same sky.
 */
export interface CloudLook {
  readonly count: number
  readonly size: number
  readonly lift: number
}

/** The release candidate's ring: what autumn, winter and every legacy load get. */
export const CLOUD_COUNT_BASE = 36

export const CLOUD_LOOK: Readonly<Record<SeasonId, CloudLook>> = Object.freeze({
  spring: Object.freeze({ count: 26, size: 0.8, lift: 1.08 }),
  summer: Object.freeze({ count: 48, size: 1.3, lift: 0.86 }),
  autumn: Object.freeze({ count: CLOUD_COUNT_BASE, size: 1, lift: 1 }),
  winter: Object.freeze({ count: CLOUD_COUNT_BASE, size: 1, lift: 1 }),
})

/** The most billboards any season asks for: the instanced mesh is allocated to this. */
export const CLOUD_COUNT_MAX = Math.max(...Object.values(CLOUD_LOOK).map((c) => c.count))

export function cloudLook(season: SeasonId, legacy: boolean): CloudLook {
  return legacy ? CLOUD_LOOK.autumn : CLOUD_LOOK[season]
}
