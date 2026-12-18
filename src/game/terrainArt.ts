// Explicit `.ts` on the runtime imports (same reason as trackBed.ts): this
// module is pure numbers on purpose so the node test runner can load it.
import { mulberry32 } from './Rng.ts'
import { srgbToLinear, type Rgb } from './trackBed.ts'

// ————————————————————————————————————————————————————————————————
// The terrain, as numbers: the detail texture's artwork and the palette the
// ground plane, the embankment and the seasons agree on. The material that
// reads them is terrainMaterial.ts; this half has no three and no DOM so the
// properties that matter can be tested under node.
//
// ── Why the albedo moved out of the texture ─────────────────────────────────
// Until 0.2.3 the ground's colour WAS its texture: a 1024² olive canvas
// (#6d7361) that every vertex colour and every season multiplied. Near the
// rails the vertex colour was white, so the cab looked at that olive and
// nothing else — "dead lawn", (83,85,58) on screen, luma deviation 1–6. And
// because the texture carried a green cast, every season had to fight it:
// winter needed a magenta counter-tint on the material to keep a blizzard
// from falling on sage.
//
// Now the texture is NEUTRAL: four channels of noise centred on 0.5 that the
// shader turns into a multiplier whose mean is exactly 1 in luma. Value and
// hue live in ONE place — the vertex colours, expressed as albedo relative to
// a grey base (`TERRAIN_BASE`) — and the seasons repaint those. Winter is a
// neutral albedo, so snow is neutral by construction and the counter-tint is
// gone.
// ————————————————————————————————————————————————————————————————

// ── Calibration ─────────────────────────────────────────────────────────────

/**
 * Linear grey the shader multiplies every terrain fragment by. It is the
 * LUMINANCE of the retired #6d7361 texture (0.1635), so a vertex colour of 1
 * still means what it meant in 0.2.3 — the sand, the trench floor and anything
 * else that was tuned against the old map keep their brightness.
 */
export const TERRAIN_BASE = 0.1635

/**
 * Albedos (8-bit sRGB) the vertex colours are built from. On-screen target
 * agreed with Yui: spring, 10:30, a quiet zone ≈ RGB(96,128,70). The sun,
 * the hemisphere and ACES between albedo and screen were measured in the
 * browser on the old ground ((109,115,97) → (83,85,58)), which is how
 * `corridor` was first derived; the values below are the ones tuned live
 * afterwards (Shizuoka 10:30 cab (89,133,74), Kanazawa (99,134,73); the
 * ground luma runs 100–128 over twelve stretches of line, the band the acta
 * asks for). Tune HERE, then look at Takayama and Shizuoka from the cab.
 */
export const TERRAIN_ALBEDO = {
  /** Grass on the embankment and on the plain within 160 u of the rails — what the cab sees. */
  corridor: [77, 128, 52] as Rgb,
  /** Where the corridor climbs the hill. Kept at the corridor green: the slopes already read darker through their own shading. */
  hill: [78, 128, 52] as Rgb,
  /** Far-field meadow patches (160–480 u out and beyond). */
  meadow: [74, 120, 52] as Rgb,
  /** Far-field dry fields. */
  scorch: [126, 114, 78] as Rgb,
  /** Beaten earth beside the ballast, painted by the embankment shader. */
  worn: [108, 94, 72] as Rgb,
  /** Summer as the 0.2.4 release candidate shipped it (`?seasons=legacy`): at a 0.6 pull it moved the cab's grass 8 units from spring, and seven of seven blind judges swapped the two. */
  summer: [58, 100, 34] as Rgb,
  /**
   * Summer: deep, saturated green — 夏草, the lush grass of July. Bluer-green
   * and far less red than spring's yellow-green, with blue almost gone, so
   * the two differ in hue and saturation and not only in value. Its luma is
   * held at ~80 % of spring's (the high summer sun makes up part of it): a
   * darker summer is right, a dusk-looking one would break the ground gate.
   */
  summerDeep: [38, 112, 14] as Rgb,
  /** Autumn: straw and dry grass. */
  autumn: [146, 116, 64] as Rgb,
  /** Snow, neutral ON SCREEN (the panel's "nieve salvia"): the albedo leans a touch warm because winter light is the blue sky's. Measured (153,155,157) at 13:00 and (95,95,99) in the 22:00 blizzard. */
  snow: [141, 139, 135] as Rgb,
} as const

/** How far toward the season's albedo each season pulls a terrain vertex (spring is the as-built colour). */
export const TERRAIN_SEASON_PULL = {
  summer: 0.6,
  /** With `summerDeep`. High, so the far dry fields green up too (summer paddies), but not 1: the patchwork keeps a ghost of its value. */
  summerDeep: 0.85,
  autumn: 0.75,
  // Not 1: the far patchwork keeps a ghost of its value under the snow, so a
  // field and a meadow still read as two things. Low enough that no hue of
  // the grass survives (see the test: every channel within 3 % of the snow).
  winter: 0.975,
} as const

/**
 * Hue drift of the macro noise, ±. Luma-neutral by construction (the vector
 * below has zero Rec.709 luminance), and collapsed to 0 under snow.
 * +: drier, yellower. −: lusher, bluer-green.
 */
/** Linear-space luminance weights (Rec.709) — the shader's detail is neutral against these. */
export const LUMA_WEIGHTS: Rgb = [0.2126, 0.7152, 0.0722]

export const TERRAIN_TONE_VECTOR: Rgb = [1, -(LUMA_WEIGHTS[0] - LUMA_WEIGHTS[2]) / LUMA_WEIGHTS[1], -1]

/** A colour as the shader sees it: linear albedo divided by `TERRAIN_BASE`, the form vertex colours take. */
export function relAlbedo(c: Rgb): [number, number, number] {
  return [srgbToLinear(c[0]) / TERRAIN_BASE, srgbToLinear(c[1]) / TERRAIN_BASE, srgbToLinear(c[2]) / TERRAIN_BASE]
}

/** Luminance of a linear triple. */
export function luma(c: Rgb): number {
  return c[0] * LUMA_WEIGHTS[0] + c[1] * LUMA_WEIGHTS[1] + c[2] * LUMA_WEIGHTS[2]
}

// ── The detail texture ──────────────────────────────────────────────────────

/** 256²: four noise fields share one texture and three reads; 256 KiB with mips. */
export const TERRAIN_NOISE_SIZE = 256

/**
 * Its own fixed seed (artwork, not world layout — the same ground in every
 * world). A fresh literal, never shared with signage or the track bed.
 */
export const TERRAIN_NOISE_SEED = 0x7e7a_11e5

/** Target standard deviation of each channel after normalisation, on 0..1. */
const CHANNEL_SD = 0.17

/**
 * Lattice periods (cells per tile) of each channel's octaves and their weights.
 * The periods are integers so every octave wraps, and the shader reads them at
 * different world scales (terrainMaterial.ts, `SCALE_*`):
 *   R — macro value: tile = 410 u → patches of ~100–400 u
 *   G — macro hue drift, independent of R so value and hue do not lock
 *   B — clumps and bald spots: tile = 37 u → 5–35 u
 *   A — grain: tile = 3.2 u → 0.1–0.4 u, faded out by 220 u
 */
const OCTAVES: readonly (readonly [number, number])[][] = [
  [[2, 0.5], [4, 0.3], [8, 0.2]],
  [[2, 0.6], [5, 0.4]],
  [[2, 0.25], [4, 0.35], [8, 0.25], [16, 0.15]],
  [[8, 0.5], [16, 0.3], [32, 0.2]],
]

function lattice(rand: () => number, period: number): Float32Array {
  const g = new Float32Array(period * period)
  for (let i = 0; i < g.length; i++) g[i] = rand()
  return g
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Periodic value noise: the lattice wraps, so the tile does too. */
function sampleLattice(g: Float32Array, period: number, u: number, v: number): number {
  const x = u * period
  const y = v * period
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = fade(x - x0)
  const fy = fade(y - y0)
  const ix0 = ((x0 % period) + period) % period
  const iy0 = ((y0 % period) + period) % period
  const ix1 = (ix0 + 1) % period
  const iy1 = (iy0 + 1) % period
  const a = g[iy0 * period + ix0]
  const b = g[iy0 * period + ix1]
  const c = g[iy1 * period + ix0]
  const d = g[iy1 * period + ix1]
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy
}

/**
 * Paints the RGBA noise (row 0 = v 0) and returns it. Each channel is
 * normalised to mean 0.5 and the same deviation, so the shader's amplitudes
 * are the only contrast controls, and a channel's mean is the neutral point
 * the multiplier is built around.
 *
 * The coarsest octaves have only a few lattice cells per tile, so two of them
 * can come out correlated by chance (R and G did, −0.28: every dark patch
 * would have drifted the same way in hue). Each channel is therefore made
 * orthogonal to the ones before it — value, hue, clumps and grain stay four
 * independent things whatever the seed.
 */
export function paintTerrainNoise(size = TERRAIN_NOISE_SIZE, out: Uint8Array = new Uint8Array(size * size * 4)): Uint8Array {
  const rand = mulberry32(TERRAIN_NOISE_SEED)
  const n = size * size
  const fields: Float64Array[] = []
  const standardise = (f: Float64Array) => {
    let sum = 0
    let sum2 = 0
    for (let i = 0; i < n; i++) {
      sum += f[i]
      sum2 += f[i] * f[i]
    }
    const mean = sum / n
    const sd = Math.sqrt(Math.max(1e-12, sum2 / n - mean * mean))
    for (let i = 0; i < n; i++) f[i] = (f[i] - mean) / sd
  }
  for (let ch = 0; ch < 4; ch++) {
    const octaves = OCTAVES[ch].map(([p, w]) => ({ p, w, g: lattice(rand, p) }))
    const field = new Float64Array(n)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let v = 0
        for (const o of octaves) v += o.w * sampleLattice(o.g, o.p, x / size, y / size)
        field[y * size + x] = v
      }
    }
    standardise(field)
    for (const prev of fields) {
      let dot = 0
      for (let i = 0; i < n; i++) dot += field[i] * prev[i]
      dot /= n
      for (let i = 0; i < n; i++) field[i] -= dot * prev[i]
    }
    standardise(field)
    fields.push(field)
    for (let i = 0; i < n; i++) {
      const v = 0.5 + field[i] * CHANNEL_SD
      out[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(v * 255)))
    }
  }
  return out
}

// ── The district's ground (WP-32) ───────────────────────────────────────────

/** A premultiplied pull as zoneAmbience hands it out: linear albedo × weight, and the weight. */
export interface GroundPullIn {
  r: number
  g: number
  b: number
  w: number
}

/** The corridor grass in linear: the organic pull is a ratio against it (spring's as-built colour). */
const CORRIDOR_LINEAR: Rgb = [
  srgbToLinear(TERRAIN_ALBEDO.corridor[0]),
  srgbToLinear(TERRAIN_ALBEDO.corridor[1]),
  srgbToLinear(TERRAIN_ALBEDO.corridor[2]),
]

/**
 * How the plane's tone fades with distance from the line (u): full inside
 * NEAR, gone by FAR. The plain inside the ring is closest to whichever
 * stretch of line happens to be nearest, and a full-strength tone there would
 * tile it into districts nobody drives through. The embankment is always full.
 */
export const GROUND_TONE_FADE_NEAR = 600
export const GROUND_TONE_FADE_FAR = 1500

/**
 * Writes one vertex of the two ground-tone attributes the terrain shader reads
 * (`aTerrOrg`, `aTerrMin`, vec4 each, at `i * 4`). `k` scales the whole pull —
 * the plane fades it out with distance from the line. The colour stays
 * premultiplied and the 4th component is 1 − weight (affine), so
 * interpolating between two vertices (or two districts) gives exactly the
 * average ground, and the default attribute (0,0,0,1) means "no tone":
 *
 *   organic: rgb = albedo / corridor × w — a ratio on the vertex colour, so
 *            a corridor-coloured vertex becomes exactly `albedo` in spring
 *            and the seasons still move it.
 *   mineral: rgb = albedo / TERRAIN_BASE × w, the vertex colours' own form.
 *
 * The shader takes c·(1 − wO − wM) + c·orgRgb + minRgb: additive in both
 * pulls, hence linear in the attributes.
 */
export function writeGroundTone(
  org: Float32Array,
  min: Float32Array,
  i: number,
  organic: GroundPullIn,
  mineral: GroundPullIn,
  k: number,
) {
  const o = i * 4
  org[o] = (organic.r / CORRIDOR_LINEAR[0]) * k
  org[o + 1] = (organic.g / CORRIDOR_LINEAR[1]) * k
  org[o + 2] = (organic.b / CORRIDOR_LINEAR[2]) * k
  org[o + 3] = 1 - organic.w * k
  min[o] = (mineral.r / TERRAIN_BASE) * k
  min[o + 1] = (mineral.g / TERRAIN_BASE) * k
  min[o + 2] = (mineral.b / TERRAIN_BASE) * k
  min[o + 3] = 1 - mineral.w * k
}

/**
 * What the shader makes of a vertex colour `c` (relative albedo, the colour
 * buffer's form) under the tone written at `i` — the same two lines, in
 * numbers, so the tests can hold the shader's arithmetic to the palette.
 */
export function applyGroundTone(c: Rgb, org: Float32Array, min: Float32Array, i: number, snow = 0): Rgb {
  const o = i * 4
  const pull = 1 - snow
  const out: number[] = []
  for (let ch = 0; ch < 3; ch++) {
    // c·(1 − wO − wM + orgRatio·wO) + mineral·wM, each pull faded by the snow.
    const factor = org[o + ch] + org[o + 3] + min[o + 3] - 1
    out.push(c[ch] * (1 + (factor - 1) * pull) + min[o + ch] * pull)
  }
  return out as unknown as Rgb
}

// ── Parcels (D4-5, fourth design meeting) ───────────────────────────────────
// The lower half of the windscreen stops being one colour. The terrain
// shader (terrainMaterial.ts) lays a parcel pattern over the ground it
// already paints: 田んぼ that mirror the sky in spring and turn green, gold
// and to stubble with the seasons, 畑 with furrows and plain meadow on the
// organic ground; gravel, earth and asphalt lots with joints on the mineral.
// Separated by 畦 (bunds) and joints, box-filtered against the pixel's
// footprint so a line thinner than a pixel fades to its average instead of
// crawling. No texture, no attribute, no draw: arithmetic on world x, z.
//
// This half is the arithmetic, in numbers, so the node tests hold the
// shader to it (`parcelAt` is the shader's twin, step for step). The GLSL in
// terrainMaterial.ts is generated from the same constants.
//
// THE LAYOUT
//
//   The ribbon. The embankment ribbon carries the exact lateral distance to
//   the track and the length along it, so EVERYTHING on it — the whole crown
//   and skirt, 9 to 82 u out — is laid along the TRACK (curves included), in
//   four rows per side: the first 15–20 u deep per cell, then to 47, 64 and
//   the skirt's foot at 82 u. All four share one lattice along
//   the track whose pitch divides the ring's length exactly (no seam at
//   Tokyo), each row with its own jitter; the right side's lattice is the
//   left's shifted HALF a pitch, so no cut on one side lines up with any cut
//   on the other (a line continued across the rails reads as a path over the
//   track, Haruto): with the jitter J the nearest pair is > (½ − J) pitch
//   (6.0 u) apart by construction, whichever rows they belong to.
//
//   The world grid. Only on the plane, so only from the skirt's foot out.
//   Rows of fixed width `rowW` across the stadium's long axis (the grid is
//   turned by `angle`, so on the long sides the rows run along the line).
//   Each row has its own pitch along (22–30 u) and offset from a
//   golden-ratio sequence on the row index (no period), and its cuts are
//   pushed by a Weyl jitter: two cell sizes per row in a Fibonacci order, so
//   never more than two equal in a row. Cells 15–40 u.
//
//   Out of bounds: inside 9 u of the track (the fence, the ballast, the
//   verge), inside 30 u of the level crossing, the trench floor, and past
//   180–250 u from the eye, where the ground fades back to its own tone.
//
//   What stands on the ground (AGENTS 0.2.4 rule 7). A paddy never holds a
//   house, a tree or a prop: the material reads what the builders planted,
//   once, when its program is first built, and a paddy cell under any of it
//   is a 畑 instead (`parcelOccupancy`): houses among vegetable plots. Nor
//   does water lie on a slope (there the paddy is a terraced 畑, its furrows
//   along the contour) or on ground too mineral to hold it (a town's 畑).
//
// THE PALETTE (8-bit sRGB here, linear albedo in the shader)
//
//   Tones: four sets of three multipliers (even ribbon rows; world rows
//   even; world rows odd; odd ribbon rows). Along a row the index steps every
//   cell, and neighbouring rows use disjoint sets, so no two neighbouring
//   cells share family+tone.
// ————————————————————————————————————————————————————————————————

// Surveyed on Track. Close whole cycles of the three cell tones at the seam.
const SURVEY_LENGTH = 19523.2278

export const PARCEL = Object.freeze({
  /** Artwork seed of the per-cell hash (family and near-row depth). Fixed: the same fields in every world. */
  seed: 0x0d45_7a11,
  /**
   * Rotation of the grid (rad): the along axis is world +z turned toward +x
   * by this. The length-weighted mean orientation of the ring's tangent
   * (doubled-angle average over the real Track; the test recomputes it).
   */
  angle: 0.03097722,
  /** World rows: width across (u). */
  rowW: 24,
  /** World rows: pitch along = pitchMin + pitchSpan × golden(row). */
  pitchMin: 22,
  pitchSpan: 8,
  /** Cut jitter as a share of the pitch, ≥ 0 and < 0.5 (Weyl sequence on the cut index). */
  jitter: 0.35,
  /** The ring's length (u) as the ribbon's uv.y spells it (the test reads the real Track). */
  trackLength: SURVEY_LENGTH,
  /**
   * Cells along the ribbon: its pitch is trackLength / this (~20 u), so the
   * lattice closes on itself. Small on purpose: the houses stand in this band,
   * and every cell one touches loses its water (see parcelOccupancy).
   */
  ribbonCells: 3 * Math.floor(SURVEY_LENGTH / (20 * 3)),
  /** The ribbon's cut jitter: cells ≥ (1 − J)·pitch = 16 u, the two sides ≥ (½ − J)·pitch = 6.0 u apart. */
  ribbonJitter: 0.2,
  /** The first ribbon row's depth beyond `lateralMin`, per cell. */
  nearDepthMin: 15,
  nearDepthSpan: 5,
  /** Where the second, third and fourth ribbon rows end (u from the track): the last at the skirt's foot. */
  ribbonEdges: [47, 64, 82] as readonly number[],
  /** Nothing inside this lateral distance from the track centre (u), fading in over `lateralFade`. */
  lateralMin: 9,
  lateralFade: 1,
  /**
   * Laterals beyond this on the ribbon are not ground: the trench rings carry
   * a 1e4 marker, and the triangle between the last open ring and the first
   * trench ring interpolates through every value from 82 to 1e4. The ribbon
   * ends at 82; 100 leaves that triangle ~0.1 u of parcel, and the shader
   * also refuses a fragment whose lateral runs far faster than the world.
   */
  lateralMax: 100,
  /** Far fade to the ground's own tone (view distance, u). */
  fadeNear: 180,
  fadeFar: 250,
  /** Where a cell gets only a few pixels long the pattern hands over to the ground (footprint ÷ cell). */
  footFade: [0.5, 1.0] as readonly [number, number],
  /** No parcel line within this of a level crossing's centre (u), fading back over `crossingFade`. */
  crossingClear: 30,
  crossingFade: 4,
  /** Half-width of a 畦 / joint inside each cell (u): two cells make a 1.4 u bund. */
  bundHalf: 0.7,
  /** How dark a 畦 is against the grass it grows from, and a joint against its lot. */
  bundShade: 0.58,
  jointShade: 0.5,
  /** A meadow cell's border is a trodden line, not a built ridge: this share of a bund's strength. */
  meadowBund: 0.8,
  /** Furrows in a 畑: period across (u) and the share of it that is furrow; none past `furrowFar` (u). */
  furrow: 1.4,
  furrowShare: 0.45,
  furrowFar: 70,
  /** Families, cumulative on one hash byte. Organic: paddy < 0.68, field < 0.86, else meadow. */
  paddy: 0.68,
  field: 0.86,
  /**
   * Mineral, on one hash byte: asphalt < 0.3 (marked out in stalls, never in
   * the first ribbon row: a plain dark plate there read as a pit), gravel
   * < 0.6, earth < 0.85, and the rest a kitchen 畑 (家庭菜園) between the lots.
   */
  asphalt: 0.3,
  gravel: 0.6,
  earth: 0.85,
  /** Parking stalls on asphalt: spacing along (u), depth from the cell's edge (u), line half-width (u). */
  stall: 2.6,
  stallDepth: 5.5,
  stallHalf: 0.12,
  /** No water where the ground is more than this mineral (it fades in over 0.1 below). */
  waterMineralMax: 0.3,
  /** Water lies only where the ground is level: world normal y, fading in between these. */
  waterFlat: [0.98, 0.995] as readonly [number, number],
})

/** The ribbon's pitch along the track (u). */
export const RIBBON_PITCH = PARCEL.trackLength / PARCEL.ribbonCells
/** The ribbon's last row ends here: the skirt's foot (EMBANKMENT.crown + skirt). */
export const RIBBON_EDGE = PARCEL.ribbonEdges[PARCEL.ribbonEdges.length - 1]

/** The level crossings (world x, z). One today: Scenery.levelCrossingT on the real Track (pinned by the test). */
export const PARCEL_CROSSINGS: readonly (readonly [number, number])[] = Object.freeze([[1592.2175, 67.9113]])

/** Tone multipliers, four sets of three: [even ribbon rows, even world rows, odd world rows, odd ribbon rows]. */
export const PARCEL_TONES: readonly number[] = Object.freeze([0.82, 1.0, 1.18, 0.9, 1.1, 0.74, 0.94, 1.22, 0.78, 0.86, 1.06, 1.14])

/** Fixed albedos (8-bit sRGB). Seasonal ones per season; lots are not seasonal (snow covers them in winter). */
export const PARCEL_ALBEDO = {
  /** Spring paddy: the mud under the water (the water is the sky, added in the shader's light). */
  mud: [56, 54, 42] as Rgb,
  /** Summer paddy: young rice, yellower and more saturated than the deep summer grass beside it. */
  rice: [118, 162, 36] as Rgb,
  /** Autumn paddy: ripe rice, gold. */
  gold: [160, 134, 74] as Rgb,
  /** Winter paddy: stubble and dark frozen mud through the snow, a value step below it. */
  stubbleSnow: [100, 95, 86] as Rgb,
  /** 畑 soil, spring to autumn. */
  soil: [104, 78, 56] as Rgb,
  /** 畑 in winter: snow, the furrows darker. */
  soilSnow: [132, 129, 124] as Rgb,
  /** Crop rows in a 畑. */
  crop: [58, 112, 34] as Rgb,
  /** Lots: asphalt a weathered mid grey, not a pit. */
  asphalt: [92, 93, 95] as Rgb,
  /** Gravel a cool grey and earth a warm brown: neither the beige of the sand nor of the bay's ground. */
  gravel: [134, 134, 130] as Rgb,
  earth: [124, 100, 74] as Rgb,
  /** Stall paint on asphalt (worn white). */
  stall: [196, 196, 190] as Rgb,
} as const

export type ParcelFamily = 'paddy' | 'field' | 'meadow' | 'asphalt' | 'gravel' | 'earth'

/** Season ids as seasonLook.ts spells them (restated: that module is not loaded by the node tests). */
export type ParcelSeasonId = 'spring' | 'summer' | 'autumn' | 'winter'

/** What the season does to a paddy and a field: albedos and how much water / crop. */
export interface ParcelSeason {
  paddy: Rgb
  /** 1 = the paddy is flooded (spring): the shader mirrors the sky on it. */
  water: number
  field: Rgb
  /** Multiplier on the soil in a furrow. */
  furrowShade: number
  crop: Rgb
  /** Share of a 畑's ridges covered by crop. */
  cropCover: number
}

export function parcelSeason(season: ParcelSeasonId): ParcelSeason {
  const A = PARCEL_ALBEDO
  switch (season) {
    case 'spring':
      return { paddy: A.mud, water: 1, field: A.soil, furrowShade: 0.62, crop: A.crop, cropCover: 0.25 }
    case 'summer':
      return { paddy: A.rice, water: 0, field: A.soil, furrowShade: 0.7, crop: A.crop, cropCover: 0.85 }
    case 'autumn':
      return { paddy: A.gold, water: 0, field: A.soil, furrowShade: 0.62, crop: A.gold, cropCover: 0.2 }
    case 'winter':
      return { paddy: A.stubbleSnow, water: 0, field: A.soilSnow, furrowShade: 0.72, crop: A.soilSnow, cropCover: 0 }
  }
}

// The hash: 32-bit integer arithmetic, identical in GLSL ES 3.00 (uint wraps)
// and here (Math.imul + >>> 0), seeded with a fixed artwork constant.

/**
 * Added to row and cell indices before they become unsigned, so no negative
 * int is ever converted to uint in GLSL (and the tone's `% 3` is on a
 * non-negative number in both languages).
 */
export const PARCEL_BIAS = 1 << 21

/** Key of a cell: its row and its index along. */
export function parcelKey(row: number, cell: number): number {
  return (Math.imul((row + PARCEL_BIAS) >>> 0, 0x632be5ab) + ((cell + PARCEL_BIAS) >>> 0)) >>> 0
}

export function parcelHash(n: number): number {
  let h = Math.imul((n ^ PARCEL.seed) >>> 0, 0x9e3779b1) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  h = Math.imul(h, 0x85ebca77) >>> 0
  return (h ^ (h >>> 13)) >>> 0
}

/** The first ribbon row's keys, one per side of the track; row k is these minus 2k. */
export const NEAR_ROW_LEFT = -1_000_001
export const NEAR_ROW_RIGHT = -1_000_002
export function ribbonRowId(lateral: number, k: number): number {
  return (lateral < 0 ? NEAR_ROW_RIGHT : NEAR_ROW_LEFT) - 2 * k
}

/** Golden ratio and plastic-number fractions: the per-row sequences have no period. */
export const PARCEL_SEQ = Object.freeze({ gold: 0.6180339887, offset: 0.7548776662, cutRow: 0.4142135624 })
const fract = (v: number) => v - Math.floor(v)
const wrap = (n: number, m: number) => ((n % m) + m) % m

/** The grid's (along, across) of a world point. */
export function parcelFrame(x: number, z: number): [number, number] {
  const c = Math.cos(PARCEL.angle)
  const s = Math.sin(PARCEL.angle)
  return [z * c + x * s, x * c - z * s]
}

/** One cell along a row: which cell holds the point, its distance to the nearest cut, and the cell's cuts. */
export interface RowCell {
  cell: number
  edge: number
  from: number
  to: number
}

/**
 * Cuts of a row at `(k + J·fract(k·φ + phase)) · pitch + offset`, J < 0.5.
 * For a point in lattice cell k with fraction f: if f < j_k it belongs to
 * cell k − 1 and its nearest cut is k's (the other is ≥ 1 − J away);
 * otherwise to cell k, between cut k and cut k + 1.
 */
export function rowCell(a: number, pitch: number, offset: number, jitter: number, phase: number): RowCell {
  const g = PARCEL_SEQ.gold
  const u = (a - offset) / pitch
  const k = Math.floor(u)
  const f = u - k
  const jk = jitter * fract(k * g + phase)
  const jk1 = jitter * fract(k * g + phase + g)
  if (f < jk) {
    const jkm = jitter * fract(k * g + phase - g)
    return { cell: k - 1, edge: (jk - f) * pitch, from: (k - 1 + jkm) * pitch + offset, to: (k + jk) * pitch + offset }
  }
  return { cell: k, edge: Math.min(f - jk, 1 + jk1 - f) * pitch, from: (k + jk) * pitch + offset, to: (k + 1 + jk1) * pitch + offset }
}

export function worldRowParams(row: number): { pitch: number; offset: number; phase: number } {
  const pitch = PARCEL.pitchMin + PARCEL.pitchSpan * fract(row * PARCEL_SEQ.gold)
  return { pitch, offset: pitch * fract(row * PARCEL_SEQ.offset), phase: fract(row * PARCEL_SEQ.cutRow) }
}

/** The ribbon's along coordinate: the right side (lateral < 0) is shifted half a pitch. */
export function nearAlong(s: number, lateral: number): number {
  return s + (lateral < 0 ? 0.5 * RIBBON_PITCH : 0)
}

/** The ribbon's jitter of lattice cut `n` in row `k` (the lattice closes: n is taken modulo the cell count). */
export function ribbonJitterAt(n: number, k: number): number {
  return PARCEL.ribbonJitter * fract(wrap(n, PARCEL.ribbonCells) * PARCEL_SEQ.gold + k * PARCEL_SEQ.offset)
}

/**
 * A ribbon row's cell at length `s` along the track (row `k`, side by the
 * lateral's sign): the cell index (0 … ribbonCells − 1, closing the ring)
 * and the distance to its nearest cut along. `from`/`to` are its cuts in s.
 */
export function ribbonCell(s: number, lateral: number, k: number): RowCell {
  const p = RIBBON_PITCH
  const N = PARCEL.ribbonCells
  const shift = nearAlong(0, lateral)
  const u = (s + shift) / p
  const n = Math.floor(u)
  const f = u - n
  const jk = ribbonJitterAt(n, k)
  const jk1 = ribbonJitterAt(n + 1, k)
  if (f < jk) {
    const jkm = ribbonJitterAt(n - 1, k)
    return { cell: wrap(n - 1, N), edge: (jk - f) * p, from: (n - 1 + jkm) * p - shift, to: (n + jk) * p - shift }
  }
  return { cell: wrap(n, N), edge: Math.min(f - jk, 1 + jk1 - f) * p, from: (n + jk) * p - shift, to: (n + 1 + jk1) * p - shift }
}

export interface ParcelSample {
  /** 0 = no parcel here (fence, crossing, trench, too far), 1 = full. */
  strength: number
  /** On the ribbon (laid along the track). */
  near: boolean
  /** Which ribbon row (0 … 3, outward), or −1 on the world grid. */
  ribbonRow: number
  row: number
  cell: number
  /** The cell's hash key (parcelKey(row, cell)): what the occupancy table is keyed by. */
  key: number
  family: ParcelFamily
  /** The family the hash drew before what stands on the ground or the slope had a say. */
  drawn: ParcelFamily
  /** Index into PARCEL_TONES. */
  tone: number
  /** Distance to the nearest 畦 / joint (u). */
  edge: number
}

const byte = (h: number, shift: number) => ((h >>> shift) & 255) / 256

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Words of the occupancy table: a one-hash bit set (Bloom filter) over paddy cells, 32 768 bits. */
export const OCC_WORDS = 1024
export const OCC_SALT = 0x5bd1e995

/** The occupancy table's bit for a cell key. */
export function occupancyBit(key: number): number {
  return parcelHash((key ^ OCC_SALT) >>> 0) & (OCC_WORDS * 32 - 1)
}

export function isOccupied(occ: Uint32Array | null | undefined, key: number): boolean {
  if (!occ) return false
  const b = occupancyBit(key)
  return ((occ[b >>> 5] >>> (b & 31)) & 1) === 1
}

export interface ParcelOptions {
  /** What the builders planted (parcelOccupancy): a paddy under it is a 畑. */
  occ?: Uint32Array | null
  /** World normal's y: water needs level ground. */
  normalY?: number
  /**
   * The city's stops (D5-3, `?lots`): within `PARCEL_LOTS5.urbanRadius` of one
   * of them a 畑 that is only there because the ground is too mineral for
   * water becomes a lot (urbanParcelStops). Absent: today's families.
   */
  urban?: readonly UrbanStop[] | null
}

/**
 * A stop of the city districts as the parcels see it: world (x, z), its length
 * along the track and its reach `r` (u; `urbanRadius` when absent — the
 * stops the game uses come from cityParcelStops, which caps it).
 */
export interface UrbanStop {
  x: number
  z: number
  s: number
  r?: number
}

/** A station as cityParcelStops reads it: where it stands, how far along the ring, and its district. */
export interface ParcelStation {
  x: number
  z: number
  s: number
  district: string
}

/**
 * The city stops of the `?lots` rule from every station of the ring: those of
 * the URBAN_DISTRICTS, each reaching `urbanRadius` but never more than
 * `urbanShare` of the way (in the plane, which is never longer than along the
 * track) to the nearest station of any other district — so a green or a bay
 * neighbour keeps its fields, and on the ribbon a cell a stop takes is always
 * nearer that stop than the other district's.
 */
export function cityParcelStops(stations: readonly ParcelStation[]): UrbanStop[] {
  const L5 = PARCEL_LOTS5
  const out: UrbanStop[] = []
  for (const st of stations) {
    if (!URBAN_DISTRICTS.includes(st.district)) continue
    let r: number = L5.urbanRadius
    for (const o of stations) if (!URBAN_DISTRICTS.includes(o.district)) r = Math.min(r, L5.urbanShare * Math.hypot(o.x - st.x, o.z - st.z))
    out.push({ x: st.x, z: st.z, s: st.s, r })
  }
  return out
}

/**
 * The shader's parcel at a world point, in numbers. `mineral` is the raw
 * mineral weight (1 − aTerrMin.a, before the snow takes it away); `lateral`
 * and `s` only on the embankment ribbon (signed distance to the track, and
 * length along it); `viewDist` the eye's distance for the far fade.
 */
export function parcelAt(
  x: number,
  z: number,
  mineral: number,
  lateral?: number,
  s?: number,
  viewDist = 0,
  opts: ParcelOptions = {},
): ParcelSample {
  const P = PARCEL
  let strength = 1 - smooth(P.fadeNear, P.fadeFar, viewDist)
  // Outside the crossing's square the radial fade is exactly one. Most
  // pavement probes are hundreds of units away and need no square root.
  const radius = P.crossingClear + P.crossingFade
  for (const [cx, cz] of PARCEL_CROSSINGS) {
    if (Math.abs(x - cx) >= radius || Math.abs(z - cz) >= radius) continue
    strength *= smooth(P.crossingClear, radius, Math.hypot(x - cx, z - cz))
  }
  let ribbonRow = -1
  let row: number
  let rc: RowCell
  let edgeAcross: number
  let h: number
  if (lateral !== undefined && s !== undefined) {
    const al = Math.abs(lateral)
    strength *= smooth(P.lateralMin, P.lateralMin + P.lateralFade, al) * (al <= P.lateralMax ? 1 : 0)
    const r0 = ribbonCell(s, lateral, 0)
    const h0 = parcelHash(parcelKey(ribbonRowId(lateral, 0), r0.cell))
    const d0 = P.lateralMin + P.nearDepthMin + P.nearDepthSpan * byte(h0, 16)
    if (al < d0) {
      ribbonRow = 0
      rc = r0
      h = h0
      edgeAcross = Math.min(al - P.lateralMin, d0 - al)
    } else {
      const E = P.ribbonEdges
      ribbonRow = al < E[0] ? 1 : al < E[1] ? 2 : 3
      rc = ribbonCell(s, lateral, ribbonRow)
      h = parcelHash(parcelKey(ribbonRowId(lateral, ribbonRow), rc.cell))
      const inner = ribbonRow === 1 ? d0 : E[ribbonRow - 2]
      edgeAcross = Math.min(al - inner, E[ribbonRow - 1] - al)
    }
    row = ribbonRowId(lateral, ribbonRow)
  } else {
    const [a, c] = parcelFrame(x, z)
    const rf = c / P.rowW
    row = Math.floor(rf)
    const fc = rf - row
    edgeAcross = Math.min(fc, 1 - fc) * P.rowW
    const wp = worldRowParams(row)
    rc = rowCell(a, wp.pitch, wp.offset, P.jitter, wp.phase)
    h = parcelHash(parcelKey(row, rc.cell))
  }
  const near = ribbonRow >= 0
  const cell = rc.cell
  const set = near ? (ribbonRow & 1 ? 3 : 0) : 1 + (row & 1)
  const tone = set * 3 + ((cell + PARCEL_BIAS) % 3)
  const fo = byte(h, 0)
  const fm = byte(h, 8)
  const key = parcelKey(row, cell)
  const lot = byte(h, 24) < mineral
  const drawn: ParcelFamily = lot
    ? fm < P.asphalt ? (ribbonRow === 0 ? 'gravel' : 'asphalt') : fm < P.gravel ? 'gravel' : fm < P.earth ? 'earth' : 'field'
    : fo < P.paddy ? 'paddy' : fo < P.field ? 'field' : 'meadow'
  let family = drawn
  // Too mineral to hold water, under a house, a tree or a prop, or on a slope: a 畑.
  const sloped = (opts.normalY ?? 1) < (P.waterFlat[0] + P.waterFlat[1]) / 2
  if (family === 'meadow' && sloped && mineral < P.waterMineralMax) family = 'field'
  // D5-3: by a city stop the ground that cannot hold water is a gravel lot (a 砂利駐車場), never
  // a 畑 (the furrows at the foot of Tokyo's platform). Only 畑 move; asphalt never does.
  // A station lookup can change only a mineral paddy or a field on a lot
  // or mineral ground. Skip walking the list for every other parcel.
  const mineralGround = mineral >= P.waterMineralMax
  const canBeGravel = (drawn === 'paddy' && mineralGround) || (drawn === 'field' && (lot || mineralGround))
  const urbanLot = canBeGravel && !!opts.urban && urbanCell(opts.urban, near, row, rc, lateral)
  if (family === 'paddy' && mineral >= P.waterMineralMax) family = urbanLot ? 'gravel' : 'field'
  else if (family === 'paddy' && isOccupied(opts.occ, key)) family = 'field'
  else if (family === 'paddy' && (opts.normalY ?? 1) < P.waterFlat[0]) family = 'field'
  // A 畑 the dice drew on mineral ground there too, and the kitchen 畑 among the lots.
  if (drawn === 'field' && urbanLot) family = 'gravel'
  return { strength, near, ribbonRow, row, cell, key, family, drawn, tone, edge: Math.min(rc.edge, edgeAcross) }
}

/**
 * Whether a cell is a city stop's (D5-3): its reference point — the middle of
 * its lattice slot, not of its jittered cuts, so one number per cell in both
 * languages — within `urbanRadius` of a stop. On the ribbon by length along
 * the track (the ring closes), on the world grid by distance in the plane.
 */
function urbanCell(stops: readonly UrbanStop[], near: boolean, row: number, rc: RowCell, lateral: number | undefined): boolean {
  const R = PARCEL_LOTS5.urbanRadius
  if (near) {
    // Both in [0, trackLength): their difference needs no modulo, only the ring's other way round.
    const sRef = (rc.cell + 0.5) * RIBBON_PITCH - nearAlong(0, lateral ?? 0)
    for (const st of stops) {
      const d = Math.abs(sRef - st.s)
      if (Math.min(d, PARCEL.trackLength - d) < (st.r ?? R)) return true
    }
    return false
  }
  const [x, z] = urbanCellXZ(row, rc.cell)
  for (const st of stops) if ((x - st.x) ** 2 + (z - st.z) ** 2 < (st.r ?? R) ** 2) return true
  return false
}

/** A world-grid cell's reference point in world (x, z): the middle of its lattice slot and of its row. */
export function urbanCellXZ(row: number, cell: number): [number, number] {
  const wp = worldRowParams(row)
  const a = (cell + 0.5) * wp.pitch + wp.offset
  const c = (row + 0.5) * PARCEL.rowW
  const S = Math.sin(PARCEL.angle)
  const C = Math.cos(PARCEL.angle)
  return [a * S + c * C, a * C - c * S]
}

/** The districts whose stops turn a mineral 畑 into a lot: the city's (zoneAmbience mineral grounds, not the bay's). */
export const URBAN_DISTRICTS: readonly string[] = Object.freeze(['business', 'downtown', 'youth'])

/**
 * The slots the shader holds: the stops nearest the eye. A cell is drawn
 * only within `fadeFar` of the eye and a stop counts within `urbanRadius`
 * of the cell, so every stop that can decide a drawn cell is within
 * `urbanReach` of the eye; the test proves no point of the ring has more
 * than `URBAN_SLOTS` of them (the same answer as parcelAt, which asks all).
 */
export const URBAN_SLOTS = 4

/**
 * Rank by distance to the urban boundary. Where the inland return passes
 * the coast, a small nearby district can matter less than a larger district
 * slightly farther away. The shader still needs just four stops, each as
 * vec4(x, z, s, r) each, and a slot that never matches (r = 0) when there are
 * fewer. A selection into fixed slots: no allocation (it runs as the eye moves).
 */
const slotD = new Float64Array(URBAN_SLOTS)
const slotI = new Int32Array(URBAN_SLOTS)
export function urbanSlots(stops: readonly UrbanStop[], x: number, z: number, out: Float32Array = new Float32Array(URBAN_SLOTS * 4)): Float32Array {
  slotD.fill(Infinity)
  slotI.fill(-1)
  for (let i = 0; i < stops.length; i++) {
    const dx = stops[i].x - x
    const dz = stops[i].z - z
    const d = Math.sqrt(dx * dx + dz * dz) - (stops[i].r ?? PARCEL_LOTS5.urbanRadius)
    if (d >= slotD[URBAN_SLOTS - 1]) continue
    let k = URBAN_SLOTS - 1
    for (; k > 0 && slotD[k - 1] > d; k--) {
      slotD[k] = slotD[k - 1]
      slotI[k] = slotI[k - 1]
    }
    slotD[k] = d
    slotI[k] = i
  }
  for (let k = 0; k < URBAN_SLOTS; k++) {
    const st = slotI[k] >= 0 ? stops[slotI[k]] : null
    out[k * 4] = st ? st.x : 1e7
    out[k * 4 + 1] = st ? st.z : 1e7
    out[k * 4 + 2] = st ? st.s : 1e7
    out[k * 4 + 3] = st ? (st.r ?? PARCEL_LOTS5.urbanRadius) : 0
  }
  return out
}

/**
 * The slots as one surface's shader reads them (terrPUrban): on the ribbon
 * vec4(s, r, ring − r, 0) — a cell's distance along either way round is
 * below r exactly when it is below r or above ring − r — and on the plane
 * vec4(x, z, r², 0). An empty slot (r = 0) never matches.
 */
export function urbanUniform(slots: Float32Array, emb: boolean, out: Float32Array = new Float32Array(URBAN_SLOTS * 4)): Float32Array {
  for (let k = 0; k < URBAN_SLOTS; k++) {
    const r = slots[k * 4 + 3]
    out[k * 4] = emb ? slots[k * 4 + 2] : slots[k * 4]
    out[k * 4 + 1] = emb ? r : slots[k * 4 + 1]
    out[k * 4 + 2] = emb ? (r > 0 ? PARCEL.trackLength - r : 1e7) : r * r
    out[k * 4 + 3] = 0
  }
  return out
}

/**
 * Box-filtered coverage of a line of half-width `w` centred on a cut, for a
 * pixel whose footprint across the line is `fw` and whose centre is `e`
 * from the cut: the exact share of the pixel the line covers. A line thinner
 * than a pixel fades to its area instead of flickering (the moiré guard).
 */
export function lineCoverage(e: number, w: number, fw: number): number {
  const f = Math.max(fw, 1e-3)
  return Math.max(0, Math.min(e + 0.5 * f, w) - Math.max(e - 0.5 * f, -w)) / f
}

/**
 * The occupancy table from what stands on the ground: every sample point of
 * every footprint marks the cell it falls in — only cells the hash would make
 * paddies, since a house in a 畑 or on a lot is where it belongs. `locate`
 * gives a point's (lateral, s) on the ribbon, or null off it; without it the
 * cells are the world grid's (the plane). A Bloom filter: a cell that merely
 * shares a bit with an occupied one becomes meadow too, which is harmless.
 */
export function parcelOccupancy(
  points: Iterable<readonly [number, number]>,
  locate?: (x: number, z: number) => readonly [number, number] | null,
): { occ: Uint32Array; marked: number } {
  const occ = new Uint32Array(OCC_WORDS)
  const seen = new Set<number>()
  for (const [x, z] of points) {
    let p: ParcelSample
    if (locate) {
      const ls = locate(x, z)
      if (!ls || Math.abs(ls[0]) < PARCEL.lateralMin || Math.abs(ls[0]) > RIBBON_EDGE) continue
      p = parcelAt(x, z, 0, ls[0], ls[1])
    } else {
      p = parcelAt(x, z, 0)
    }
    if (p.drawn !== 'paddy' || seen.has(p.key)) continue
    seen.add(p.key)
    const b = occupancyBit(p.key)
    occ[b >>> 5] |= 1 << (b & 31)
  }
  return { occ, marked: seen.size }
}

// ── The parcels' GLSL ────────────────────────────────────────────────────────
// Generated here, next to `parcelAt`, from the same constants, so the node
// tests read the very text the material compiles (terrainMaterial.ts only
// splices it in). Two pieces: the cell and its colour in the albedo (after
// the flowers, so a paddy drowns them and a meadow keeps them), and the
// spring water's sky in the light (before tone mapping, lit space like
// everything else). Far off, the water goes into the haze by three's own
// fog, exactly as the ground beside it does: a pull of its own toward the
// pale 霞 colour (the first version had one, to 0.97) is what made the far
// paddies read as snow and the exterior's back fields as white plates.

/**
 * The spring water. What a flooded paddy shows is the sky — the hemisphere
 * light's sky side, toward grazing the horizon (the fog colour brought back
 * to linear) — over its mud by a Fresnel term. Its LUMINANCE is then held to
 * a band around the grass beside it: a mirror of a noon sky is many times
 * brighter than grass, and at that brightness the paddies read as snow
 * (revision of D4-5); at night the sky is black, and black plates read as
 * holes. The hue is the sky's; the value is the land's, a little lighter
 * toward the horizon of each field and darker under its 畦.
 */
export const PARCEL_WATER = Object.freeze({
  /** Fresnel at normal incidence; the rest rises as (1 − cos)^5 toward grazing. Normal = world up, never the faceted relief. */
  f0: 0.45,
  /**
   * Share of the horizon colour in the reflection, as (1 − cos)³: a paddy
   * seen 5–15° down mirrors the sky 5–15° up, which is the horizon's colour
   * far more than the zenith's (at dusk, orange and lilac — not navy).
   */
  horizon: 0.8,
  /** The reflection's luminance against the grass beside it, before the gradient: never below lo, never above hi. */
  lo: 0.88,
  hi: 0.94,
  /** Gradient with the reflected elevation (1 − cos between these): darker near, lighter toward the field's horizon. */
  grad: [0.8, 0.99] as readonly [number, number],
  gradNear: 0.84,
  gradFar: 1.16,
  /** Ceiling of the result against the grass: water never glows (the 22:00 gate is 1.2). */
  cap: 1.1,
  /**
   * At dusk the sky IS brighter than the land and a paddy shows it: with the
   * key light (sun by day, moon by night: DayNightCycle) this low, the band
   * opens to these. The moon stands high all night, so the 22:00 gate keeps
   * the day's ceiling.
   */
  duskElev: [0.1, 0.32] as readonly [number, number],
  duskHi: 1.9,
  duskCap: 2.1,
  /** The sky's hue, deepened: a mirror at the land's value would otherwise read as grey slate. */
  chroma: 1.3,
  /** And cooled (luminance 1): a pale 霞 sky at the land's value reads lavender, not water. */
  tint: [0.86, 1.0, 1.36] as readonly number[],
  /** Per-cell spread (hash) and the mid noise's patches (a breeze on the water). */
  cellSpread: 0.16,
  cloud: 0.35,
  /** A darker rim under each 畦 (u from the cut), the bund's own reflection and the shallow edge. */
  rim: [0.7, 2.4] as readonly [number, number],
  rimDepth: 0.22,
})

const gf = (v: number) => v.toFixed(6)
const gv3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(5)).join(', ')})`
const gu = (v: number) => `${v >>> 0}u`

export interface ParcelGlsl {
  common: string
  color: string
  light: string
}

/**
 * The parcel GLSL for one surface. `emb` = the embankment ribbon (it has the
 * lateral and the length along the track, and only ribbon rows); `lite` = the
 * one-read terrain variant (which noise channel the breeze reads); `occ` =
 * the occupancy table (null or empty: no lookup at all).
 */
export function parcelGlsl(emb: boolean, lite: boolean, occ: Uint32Array | null, garden = ''): ParcelGlsl {
  const P = PARCEL
  const W = PARCEL_WATER
  const S = Math.sin(P.angle)
  const C = Math.cos(P.angle)
  const lin = (c: readonly number[]) => gv3(c.map(srgbToLinear))
  const A = PARCEL_ALBEDO
  const g = gf(PARCEL_SEQ.gold)
  const p = RIBBON_PITCH
  const N = P.ribbonCells
  const hasOcc = !!occ && occ.some((w) => w !== 0)
  const common = `uniform vec4 uTerrParcel[3];
const float TERR_P_TONES[${PARCEL_TONES.length}] = float[${PARCEL_TONES.length}](${PARCEL_TONES.map(gf).join(', ')});
${hasOcc ? `const uint TERR_P_OCC[${OCC_WORDS}] = uint[${OCC_WORDS}](${Array.from(occ!, gu).join(',')});` : ''}
float terrWater = 0.0;
// The grass before the flowers: the water's value is held to it, and a flower must not light a speck on it.
vec3 terrPGrass = vec3(0.0);
float terrWaterK = 1.0;
float terrGrassK = 1.0;
float terrPCloud = 0.0;
float terrPRim = 1.0;
uint terrPHash(uint n) {
  uint h = (n ^ ${gu(P.seed)}) * 0x9e3779b1u;
  h ^= h >> 16u;
  h *= 0x85ebca77u;
  return h ^ (h >> 13u);
}
uint terrPKey(int row, int cell) {
  return uint(row + ${PARCEL_BIAS}) * 0x632be5abu + uint(cell + ${PARCEL_BIAS});
}
float terrPLine(float e, float hw, float fw) {
  float w = max(fw, 1e-3);
  return max(0.0, min(e + 0.5 * w, hw) - max(e - 0.5 * w, -hw)) / w;
}
${hasOcc ? `bool terrPOcc(uint key) {
  uint b = terrPHash(key ^ ${gu(OCC_SALT)}) & ${gu(OCC_WORDS * 32 - 1)};
  return ((TERR_P_OCC[b >> 5u] >> (b & 31u)) & 1u) != 0u;
}` : ''}
${emb ? `varying float vTerrS;
float terrPJit(float n, float k) {
  return ${gf(P.ribbonJitter)} * fract(mod(n, ${gf(N)}) * ${g} + k * ${gf(PARCEL_SEQ.offset)});
}
// A ribbon row's cell along the track (terrainArt.ribbonCell): index and distance to the nearest cut.
void terrPRib(float s, float k, out float cell, out float edge) {
  float u = s * ${gf(1 / p)};
  float n = floor(u);
  float fr = u - n;
  float jk = terrPJit(n, k);
  if (fr < jk) {
    cell = mod(n - 1.0, ${gf(N)});
    edge = (jk - fr) * ${gf(p)};
  } else {
    cell = mod(n, ${gf(N)});
    edge = min(fr - jk, 1.0 + terrPJit(n + 1.0, k) - fr) * ${gf(p)};
  }
}` : ''}`
  const crossings = PARCEL_CROSSINGS.map(
    ([x, z]) => `pK *= smoothstep(${gf(P.crossingClear)}, ${gf(P.crossingClear + P.crossingFade)}, distance(vTerrXZ, vec2(${gf(x)}, ${gf(z)})));`,
  ).join('\n')
  const E = P.ribbonEdges
  const lm = gf(P.lateralMin)
  const ribbon = `  {
    // The ribbon: four rows per side laid along the track; the right side's lattice half a pitch on.
    float sR = vTerrS + (vTerrLat < 0.0 ? ${gf(0.5 * p)} : 0.0);
    float c0; float a0;
    terrPRib(sR, 0.0, c0, a0);
    int r0 = vTerrLat < 0.0 ? ${NEAR_ROW_RIGHT} : ${NEAR_ROW_LEFT};
    uint h0 = terrPHash(terrPKey(r0, int(c0)));
    float d0 = ${gf(P.lateralMin + P.nearDepthMin)} + ${gf(P.nearDepthSpan)} * float((h0 >> 16u) & 255u) * ${gf(1 / 256)};
    if (pLat < d0) {
      pRib = 0; pCell = c0; pEA = a0; pEC = min(pLat - ${lm}, d0 - pLat); pRow = r0; pH = h0;
      pPitch = min(${gf(p)}, d0 - ${lm});
    } else {
      pRib = pLat < ${gf(E[0])} ? 1 : (pLat < ${gf(E[1])} ? 2 : 3);
      terrPRib(sR, float(pRib), pCell, pEA);
      pRow = r0 - 2 * pRib;
      pH = terrPHash(terrPKey(pRow, int(pCell)));
      float inner = pRib == 1 ? d0 : (pRib == 2 ? ${gf(E[0])} : ${gf(E[1])});
      float outer = pRib == 1 ? ${gf(E[0])} : (pRib == 2 ? ${gf(E[1])} : ${gf(E[2])});
      pEC = min(pLat - inner, outer - pLat);
      pPitch = min(${gf(p)}, outer - inner);
    }
    pSet = (pRib & 1) == 1 ? 3 : 0;
    pAlong = vTerrS; pFurrowC = pLat; pF = pFwN;
  }`
  const world = `  {
    // The world grid (plane only, so from the skirt's foot out).
    float rf = pAC.y * ${gf(1 / P.rowW)};
    float row = floor(rf);
    float fc = rf - row;
    float pitch = ${gf(P.pitchMin)} + ${gf(P.pitchSpan)} * fract(row * ${g});
    float off = pitch * fract(row * ${gf(PARCEL_SEQ.offset)});
    float ph = fract(row * ${gf(PARCEL_SEQ.cutRow)});
    float u = (pAC.x - off) / pitch;
    float k = floor(u);
    float fr = u - k;
    float jk = ${gf(P.jitter)} * fract(k * ${g} + ph);
    float jk1 = ${gf(P.jitter)} * fract(k * ${g} + ph + ${g});
    bool lf = fr < jk;
    pCell = lf ? k - 1.0 : k;
    pEA = (lf ? jk - fr : min(fr - jk, 1.0 + jk1 - fr)) * pitch;
    pEC = min(fc, 1.0 - fc) * ${gf(P.rowW)};
    pPitch = min(pitch, ${gf(P.rowW)}); pFurrowC = pAC.y; pAlong = pAC.x; pF = pFw; pRow = int(row);
    pH = terrPHash(terrPKey(pRow, int(pCell)));
    pSet = 1 + (pRow & 1);
  }`
  const fs = gf(1 - P.furrowShare)
  const color = `// Parcels (D4-5): 田んぼ, 畑, meadow; lots with joints on mineral ground.
{
// Derivatives first: none may be taken inside the branches below.
vec2 pAC = vec2(dot(vTerrXZ, vec2(${gf(S)}, ${gf(C)})), dot(vTerrXZ, vec2(${gf(C)}, ${gf(-S)})));
vec2 pFw = fwidth(pAC);
${emb ? 'vec2 pFwN = vec2(fwidth(vTerrS), fwidth(vTerrLat));' : ''}
float pDist = length(vViewPosition);
float pK = 1.0 - smoothstep(${gf(P.fadeNear)}, ${gf(P.fadeFar)}, pDist);
${crossings}${emb && garden ? garden : ''}
${emb ? `float pLat = abs(vTerrLat);
// Not inside the fence; and not the trench mouth, whose lateral runs to the 1e4 marker
// (far faster than the ground under it: hundreds of times the world's own gradient).
pK *= smoothstep(${lm}, ${gf(P.lateralMin + P.lateralFade)}, pLat) * step(pLat, ${gf(P.lateralMax)}) * step(pFwN.y, 4.0 * (pFw.x + pFw.y) + 0.05);` : ''}
// Level ground only holds water: the world normal (the talud and the hills keep grass).
float pFlat = smoothstep(${gf(P.waterFlat[0])}, ${gf(P.waterFlat[1])}, inverseTransformDirection(normalize(vNormal), viewMatrix).y);
if (pK > 0.0) {
  float pCell; float pEA; float pEC; float pPitch; float pFurrowC; float pAlong; vec2 pF; int pRow; uint pH; int pSet;
  int pRib = -1;
${emb ? ribbon : world}
  // A cell only a few pixels long hands over to the ground (moiré guard).
  pK *= 1.0 - smoothstep(${gf(P.footFade[0])}, ${gf(P.footFade[1])}, max(pF.x, pF.y) / pPitch);
  float pTone = TERR_P_TONES[pSet * 3 + int(uint(int(pCell) + ${PARCEL_BIAS}) % 3u)];
  float fo = float(pH & 255u) * ${gf(1 / 256)};
  float fm = float((pH >> 8u) & 255u) * ${gf(1 / 256)};
  float pMin = 1.0 - vTerrMin.a;
  // Each cell is a lot or a field by its own draw against the mineral weight:
  // a mixed district is a patchwork of both, and a change of district moves
  // the share cell by cell instead of blending two grounds into a third.
  float pMinW = float((pH >> 24u) & 255u) * ${gf(1 / 256)} < pMin ? 1.0 : 0.0;
  // A kitchen 畑 between the lots is a field like any other (and never water: the mineral weight keeps it dry).
  if (pMinW > 0.5 && fm >= ${gf(P.earth)}) { pMinW = 0.0; fo = ${gf((P.paddy + P.field) / 2)}; }
  vec3 pBase = diffuseColor.rgb;
  // A paddy needs water: where the ground is too mineral to hold it, the cell is a 畑
  // (the vegetable plots of a coastal or suburban town, between its lots).
  bool isPaddy = fo < ${gf(P.paddy)} && pMin < ${gf(P.waterMineralMax)};
  if (fo < ${gf(P.paddy)} && !isPaddy) fo = ${gf((P.paddy + P.field) / 2)};
  // On a slope the organic ground is terraced: no meadow there, and a paddy is a 畑 below.
  bool isMeadow = fo >= ${gf(P.field)} && (pFlat > 0.5 || pMin >= ${gf(P.waterMineralMax)});
${hasOcc ? `  // A paddy never holds what the builders planted: under a house, a tree or a prop it is a 畑.
  if (isPaddy && terrPOcc(terrPKey(pRow, int(pCell)))) isPaddy = false;` : ''}
  vec3 meadowCol = pBase * pTone;
  vec3 org = meadowCol;
  if (!isMeadow) {
    // 畑: furrows along the cell, crop on the ridges; their average beyond reach. On a slope a
    // paddy is one too (段々畑: on the ribbon's skirt the furrows run along the contour).
    float ridge = ${fs};
    if (pDist < ${gf(P.furrowFar)}) {
      float fz = abs(fract(pFurrowC * ${gf(1 / P.furrow)}) - 0.5) * 2.0;
      float fwz = pF.y * ${gf(1 / P.furrow)};
      ridge = mix(${fs}, 1.0 - smoothstep(${fs} - fwz, ${fs} + fwz, fz), 1.0 - smoothstep(0.25, 0.5, fwz));
    }
    org = mix(uTerrParcel[1].rgb * uTerrParcel[1].w, mix(uTerrParcel[1].rgb, uTerrParcel[2].rgb, uTerrParcel[2].w), ridge);
    if (isPaddy) org = mix(org, uTerrParcel[0].rgb, pFlat);
    org *= diffuse * terrDetail * pTone;
  }
  // Mineral: gravel, earth, asphalt (never in the first row by the fence); snow covers them like the rest.
  bool isAsph = fm < ${gf(P.asphalt)} && pRib != 0;
  vec3 lot = isAsph ? ${lin(A.asphalt)} : (fm < ${gf(P.gravel)} ? ${lin(A.gravel)} : ${lin(A.earth)});
  if (isAsph && pMinW > 0.5 && pEC < ${gf(P.stallDepth)}) {
    // Parking stalls off the joint: worn paint, box-filtered like the 畦.
    float st = abs(fract(pAlong * ${gf(1 / P.stall)}) - 0.5) * ${gf(P.stall)};
    lot = mix(lot, ${lin(A.stall)}, 0.8 * terrPLine(st, ${gf(P.stallHalf)}, pF.x) * smoothstep(${gf(P.bundHalf)}, ${gf(P.bundHalf + 0.4)}, pEC));
  }
  lot = mix(lot * diffuse * terrDetail, pBase, uTerrSnow) * pTone;
  vec3 pCol = mix(org, lot, pMinW);
  float cov = max(terrPLine(pEA, ${gf(P.bundHalf)}, pF.x), terrPLine(pEC, ${gf(P.bundHalf)}, pF.y)) * mix(isMeadow ? ${gf(P.meadowBund)} : 1.0, 1.0, pMinW);
  vec3 lineCol = mix(pBase * ${gf(P.bundShade)}, lot * ${gf(P.jointShade)}, pMinW);
  diffuseColor.rgb = mix(pBase, pCol, pK);
  diffuseColor.rgb = mix(diffuseColor.rgb, lineCol, cov * pK);
  terrWater = (isPaddy ? pK * pFlat * (1.0 - pMinW) : 0.0) * uTerrParcel[0].w * (1.0 - smoothstep(${gf(P.waterMineralMax - 0.1)}, ${gf(P.waterMineralMax)}, pMin)) * (1.0 - cov);
  if (terrWater > 0.0) {
    // What the light stage needs: the grass's value here (as a ratio to this albedo), the
    // cell's own spread, the breeze, and the darker rim under the 畦.
    terrGrassK = dot(terrPGrass, vec3(0.2126, 0.7152, 0.0722)) / max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    terrWaterK = ${gf(1 - W.cellSpread / 2)} + ${gf(W.cellSpread)} * float((pH >> 16u) & 255u) * ${gf(1 / 256)};
    terrPCloud = ${lite ? 'tL.b' : 'tN.r'} - 0.5;
    terrPRim = 1.0 - ${gf(W.rimDepth)} * (1.0 - smoothstep(${gf(W.rim[0])}, ${gf(W.rim[1])}, min(pEA, pEC))) * (1.0 - smoothstep(0.3, 1.0, max(pF.x, pF.y)));
  }
}
}`
  const light = `// The spring paddy's mirror (D4-5): the sky's hue at the land's value.
#if NUM_HEMI_LIGHTS > 0
if (terrWater > 0.0) {
  vec3 pUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float pC = clamp(dot(normalize(vViewPosition), pUp), 0.0, 1.0);
  float pG = 1.0 - pC;
  float pG2 = pG * pG;
  float pG4 = pG2 * pG2;
  float pFr = ${gf(W.f0)} + ${gf(1 - W.f0)} * pG4 * pG;
  float pDusk = 1.0;
#if NUM_DIR_LIGHTS > 0
  pDusk = 1.0 - smoothstep(${gf(W.duskElev[0])}, ${gf(W.duskElev[1])}, dot(directionalLights[0].direction, pUp));
#endif
  vec3 pSky = hemisphereLights[0].skyColor;
#ifdef USE_FOG
  // Toward grazing the mirror shows the horizon: the fog colour, brought back to linear.
  pSky = mix(pSky, sRGBTransferEOTF(vec4(fogColor, 1.0)).rgb, ${gf(W.horizon)} * pG2 * pG);
#endif
  // The cool tint is for the pale noon 霞; a dusk sky keeps its own orange and lilac.
  vec3 pW = mix(outgoingLight, pSky * mix(${gv3(W.tint)}, vec3(1.0), pDusk), pFr);
  pW = max(mix(vec3(dot(pW, vec3(0.2126, 0.7152, 0.0722))), pW, ${gf(W.chroma)}), vec3(0.0));
  // The grass here, lit: only the diffuse part scales with the albedo (the rest — specular, the
  // night's emissive lift — would be multiplied with it and the water would glow at 22:00).
  float pGy = dot(totalDiffuse * terrGrassK + (outgoingLight - totalDiffuse), vec3(0.2126, 0.7152, 0.0722));
  float pWy = max(dot(pW, vec3(0.2126, 0.7152, 0.0722)), 1e-6);
  float pT = clamp(pWy / max(pGy, 1e-6), ${gf(W.lo)}, mix(${gf(W.hi)}, ${gf(W.duskHi)}, pDusk));
  pT *= mix(${gf(W.gradNear)}, ${gf(W.gradFar)}, smoothstep(${gf(W.grad[0])}, ${gf(W.grad[1])}, pG));
  pT *= terrWaterK * (1.0 + ${gf(W.cloud)} * terrPCloud) * terrPRim;
  pW *= min(pT, mix(${gf(W.cap)}, ${gf(W.duskCap)}, pDusk)) * pGy / pWy;
  outgoingLight = mix(outgoingLight, pW, terrWater);
}
#endif`
  return { common, color, light }
}

// ── D5-3: the parcels that pay (fifth design meeting) ───────────────────────
// Two things, each behind its own fuse.
//
// `?parcelfast=legacy` — THE OPTIMISATION. The legacy text above carries the
// occupancy table as a `const uint[1024]` written into the shader (so the
// program text was a function of the world: another seed, another program),
// resolves the ribbon's row by calling terrPRib twice and hashing twice, and
// computes every family's colour on every ground pixel before picking one.
// The fast text reads the table from a 32×64 RGBA8 texture (both surfaces'
// 1 024 words, one `texelFetch` per paddy candidate), resolves the ribbon row
// from the lateral with ONE terrPRib (row 0's depth only where it decides
// something), and branches: nothing past the fade, the fence, the crossing or
// a footprint as long as the longest cell (where footFade is already zero);
// the lot or the field, never both; occupancy and water only on a paddy
// candidate; furrows only where they are wider than half a pixel (their
// average below that, as before). With `?lots=legacy` it draws the same
// picture as the legacy text — every branch it skips is one whose result the
// legacy text multiplied by an exact 0 or replaced by an exact mix(…, 1).
//
// `?lots=legacy|on` — THE DECLARED CHANGE (lots5): asphalt below the ballast
// with a value per lot and a light curb; no 畑 by a city stop where the ground
// is only too mineral for water (gravel and dirt lots instead); furrows that
// turn and change pitch per cell; paddies with a grass 畦 and calmer water.
// `parcelAt(…, { urban })` is its twin for the families.

export const PARCEL_LOTS5 = Object.freeze({
  /** Asphalt (8-bit sRGB): below the ballast on screen, above a pit (acta: ≥ 70 and < ballast in capture). */
  asphalt: [66, 67, 69] as Rgb,
  /** ± this share of value per lot (hash byte 16: free on a lot). */
  lotSpread: 0.08,
  /** The curb at an asphalt lot's edge: light concrete, this half-width (u) each side of the cut. */
  curb: [168, 166, 160] as Rgb,
  /**
   * Gravel and earth lots, darker: at Fukuoka and Nishiki the "empty grey plates" the judges named
   * are gravel lots of the ribbon (its asphalt/gravel decision is frozen for D5-1's cars, so the
   * gravel changes its look, not its family). A gravel lot is a 砂利駐車場: rope markers off its edges.
   */
  gravel: [90, 89, 84] as Rgb,
  earth: [108, 88, 66] as Rgb,
  /**
   * A gravel lot's grain: ± this share of value from the noise's grain channel (1.2–4.6 u), so
   * it reads as stones and not as a smooth grey plate (the review: "un plano gris liso"). It
   * folds away with the grain's own distance fade.
   */
  gravelGrain: 0.4,
  /**
   * Rope markers (トラロープ) of a gravel lot: thin, a dirty white, in only some lots, at their
   * own pitch. Thin on purpose: beyond a few dozen u they are a faint ruling, not yellow bars.
   */
  rope: [196, 190, 170] as Rgb,
  ropeHalf: 0.05,
  /** Share of the gravel lots with ropes (the lot's free family byte), and their two pitches (u). */
  ropeShare: 0.6,
  ropePitch: [2.5, 3.0] as readonly number[],
  curbHalf: 0.25,
  /** Stall paint, whiter: it is the lot's use, and it must read against the darker asphalt. */
  stall: [214, 212, 204] as Rgb,
  /**
   * What makes an empty asphalt lot read as a car park and not a dark plate: the darker wear where
   * the cars stand, a soft car-sized patch in each stall (its centre's depth from the cut, its
   * half-sizes across the cut and along, u), this much darker at its middle.
   */
  stallWear: 0.3,
  stallWearAt: 3.0,
  stallWearHalf: [1.9, 0.75] as readonly number[],
  /** Stalls and ropes fade out over this many u before the furrows' reach (PARCEL.furrowFar). */
  markFade: 15,
  /** And their opacity (paint and rope), under the curb or the joint, which are drawn over them. */
  markOpacity: 0.85,
  /** A mineral 畑 within this of a city stop (UrbanStop) is a lot (u)… */
  urbanRadius: 300,
  /**
   * …and never past this share of the way to the nearest stop of any other district: a green or
   * bay neighbour keeps its own fields (Karuizawa is 296 u from Fukuoka, Kamakura from Kawasaki).
   */
  urbanShare: 0.4,
  /** Furrow periods (u), one per cell by hash; and the orientation turns 90° by another bit, on level ground. */
  furrowPeriods: [1.1, 1.6, 2.1] as readonly number[],
  /** A paddy's 畦: half-width (u) each side of the cut, and its grass against the meadow grass (a raised ridge catches light). */
  paddyBundHalf: 1.05,
  ridgeGain: [1.12, 1.24, 1.0] as readonly number[],
  /** The water's darker rim under the 畦, deeper: the bund's own shadow and reflection. */
  rimDepth: 0.4,
  /** The water: no extra chroma, and a milder cool tint (less saturated: Nara read as lakes). */
  chroma: 1.15,
  tint: [0.92, 1.0, 1.2] as readonly number[],
  /** Dusk: the band's ceiling against the land, and the chroma left (no lilac plates). */
  duskHi: 1.5,
  duskCap: 1.6,
  duskChroma: 0.8,
  /** At dusk the mirror shows the horizon (the fog colour: orange at Kiyomizu) this much at least, not the hemisphere's lilac zenith. */
  duskHorizon: 1.0,
  /** 早苗: seedling rows across a flooded paddy, their pitch (u), the share of it they cover, and how much of the water they hide. */
  seedPitch: 0.6,
  seedShare: 0.35,
  seedOpacity: 0.8,
  /** Their rows hand over to their average between these footprints (share of a period: 6 px → 3 px). */
  seedFade: [0.17, 0.34] as readonly number[],
  /** The noon mirror's ceiling against the grass (PARCEL_WATER.hi is 0.94): a lighter sky in the paddy. */
  hi: 1.1,
  /** Young rice: a fresh yellow-green, lighter than the crop rows of a 畑. */
  seedling: [104, 156, 52] as Rgb,
})

/** The ribbon's longest cell along (u) and the world grid's (rowW caps it): footFade is exactly zero past these. */
const PITCH_MAX_RIBBON = RIBBON_PITCH
const PITCH_MAX_WORLD = PARCEL.rowW

/** Texel rows of the shared occupancy texture: the plane's table, then the embankment's. */
export const OCC_TEX_W = 32
export const OCC_TEX_ROWS = OCC_WORDS / OCC_TEX_W
export function occTexRow(emb: boolean): number {
  return emb ? OCC_TEX_ROWS : 0
}

/**
 * The bytes the occupancy texture holds for one table: word w at texel
 * (w mod 32, w / 32), byte k of the word in channel k (bit b of the table is
 * bit b & 7 of byte (b >> 3) & 3 of word b >> 5). Written explicitly, not as
 * a view of the Uint32Array, so the GPU gets the same bytes on any host.
 */
export function occupancyBytes(occ: Uint32Array, out: Uint8Array = new Uint8Array(occ.length * 4)): Uint8Array {
  for (let w = 0; w < occ.length; w++) {
    const v = occ[w]
    out[w * 4] = v & 255
    out[w * 4 + 1] = (v >>> 8) & 255
    out[w * 4 + 2] = (v >>> 16) & 255
    out[w * 4 + 3] = (v >>> 24) & 255
  }
  return out
}

/** The same lookup as isOccupied, on the bytes: what the shader's terrPOcc reads. */
export function isOccupiedBytes(bytes: Uint8Array, key: number): boolean {
  const b = occupancyBit(key)
  return ((bytes[(b >>> 5) * 4 + ((b >>> 3) & 3)] >>> (b & 7)) & 1) === 1
}

function waterLight(W: typeof PARCEL_WATER, lots5: boolean): string {
  const L5 = PARCEL_LOTS5
  const chroma = lots5 ? `mix(${gf(L5.chroma)}, ${gf(L5.duskChroma)}, pDusk)` : gf(W.chroma)
  const hi = lots5 ? L5.duskHi : W.duskHi
  const hiNoon = lots5 ? L5.hi : W.hi
  const cap = lots5 ? L5.duskCap : W.duskCap
  return `// The spring paddy's mirror (D4-5): the sky's hue at the land's value.
#if NUM_HEMI_LIGHTS > 0
if (terrWater > 0.0) {
  vec3 pUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float pC = clamp(dot(normalize(vViewPosition), pUp), 0.0, 1.0);
  float pG = 1.0 - pC;
  float pG2 = pG * pG;
  float pG4 = pG2 * pG2;
  float pFr = ${gf(W.f0)} + ${gf(1 - W.f0)} * pG4 * pG;
  float pDusk = 1.0;
#if NUM_DIR_LIGHTS > 0
  pDusk = 1.0 - smoothstep(${gf(W.duskElev[0])}, ${gf(W.duskElev[1])}, dot(directionalLights[0].direction, pUp));
#endif
  vec3 pSky = hemisphereLights[0].skyColor;
#ifdef USE_FOG
  // Toward grazing the mirror shows the horizon: the fog colour, brought back to linear.
  pSky = mix(pSky, sRGBTransferEOTF(vec4(fogColor, 1.0)).rgb, ${lots5 ? `max(${gf(W.horizon)} * pG2 * pG, ${PARCEL_LOTS5.duskHorizon === 1 ? '' : `${gf(PARCEL_LOTS5.duskHorizon)} * `}pDusk)` : `${gf(W.horizon)} * pG2 * pG`});
#endif
  // The cool tint is for the pale noon 霞; a dusk sky keeps its own orange and lilac.
  vec3 pW = mix(outgoingLight, pSky * mix(${gv3(lots5 ? L5.tint : W.tint)}, vec3(1.0), pDusk), pFr);
  pW = max(mix(vec3(dot(pW, vec3(0.2126, 0.7152, 0.0722))), pW, ${chroma}), vec3(0.0));
  // The grass here, lit: only the diffuse part scales with the albedo (the rest — specular, the
  // night's emissive lift — would be multiplied with it and the water would glow at 22:00).
  float pGy = dot(totalDiffuse * terrGrassK + (outgoingLight - totalDiffuse), vec3(0.2126, 0.7152, 0.0722));
  float pWy = max(dot(pW, vec3(0.2126, 0.7152, 0.0722)), 1e-6);
  float pT = clamp(pWy / max(pGy, 1e-6), ${gf(W.lo)}, mix(${gf(hiNoon)}, ${gf(hi)}, pDusk));
  pT *= mix(${gf(W.gradNear)}, ${gf(W.gradFar)}, smoothstep(${gf(W.grad[0])}, ${gf(W.grad[1])}, pG));
  pT *= terrWaterK * (1.0 + ${gf(W.cloud)} * terrPCloud) * terrPRim;
  pW *= min(pT, mix(${gf(W.cap)}, ${gf(cap)}, pDusk)) * pGy / pWy;
  outgoingLight = mix(outgoingLight, pW, terrWater);
}
#endif`
}

/**
 * The fast parcel GLSL (D5-3). Its text depends on the surface, the lite
 * read and the `lots` fuse — never on the world: the occupancy table is the
 * texture `uTerrPOcc` and the city stops are the uniform `uTerrStn`.
 */
export function parcelGlslFast(emb: boolean, lite: boolean, lots5: boolean, garden = ''): ParcelGlsl {
  const P = PARCEL
  const W = PARCEL_WATER
  const L5 = PARCEL_LOTS5
  const S = Math.sin(P.angle)
  const C = Math.cos(P.angle)
  const lin = (c: readonly number[]) => gv3(c.map(srgbToLinear))
  const A = PARCEL_ALBEDO
  const g = gf(PARCEL_SEQ.gold)
  const p = RIBBON_PITCH
  const N = P.ribbonCells
  const i256 = gf(1 / 256)
  const common = `uniform vec4 uTerrParcel[3];
uniform sampler2D uTerrPOcc;
${lots5 ? `uniform vec4 uTerrStn[${URBAN_SLOTS}];` : ''}
const float TERR_P_TONES[${PARCEL_TONES.length}] = float[${PARCEL_TONES.length}](${PARCEL_TONES.map(gf).join(', ')});
float terrWater = 0.0;
// The grass before the flowers: the water's value is held to it, and a flower must not light a speck on it.
vec3 terrPGrass = vec3(0.0);
float terrWaterK = 1.0;
float terrGrassK = 1.0;
float terrPCloud = 0.0;
float terrPRim = 1.0;
uint terrPHash(uint n) {
  uint h = (n ^ ${gu(P.seed)}) * 0x9e3779b1u;
  h ^= h >> 16u;
  h *= 0x85ebca77u;
  return h ^ (h >> 13u);
}
uint terrPKey(int row, int cell) {
  return uint(row + ${PARCEL_BIAS}) * 0x632be5abu + uint(cell + ${PARCEL_BIAS});
}
float terrPLine(float e, float hw, float fw) {
  float w = max(fw, 1e-3);
  return max(0.0, min(e + 0.5 * w, hw) - max(e - 0.5 * w, -hw)) / w;
}
// The 畦 / joint of a cell: both cuts' lines, and an exact 0 without evaluating them inside the cell,
// where neither pixel footprint reaches a line (most of the ground).
float terrPCov(float ea, float ec, vec2 f, float hw) {
  vec2 w = max(f, vec2(1e-3));
  if (min(ea - 0.5 * w.x, ec - 0.5 * w.y) >= hw) return 0.0;
  else return max(terrPLine(ea, hw, f.x), terrPLine(ec, hw, f.y));
}
// What the builders planted (parcelOccupancy), as a texture: this surface's 1 024 words from texel row ${occTexRow(emb)}.
bool terrPOcc(uint key) {
  uint b = terrPHash(key ^ ${gu(OCC_SALT)}) & ${gu(OCC_WORDS * 32 - 1)};
  vec4 t = texelFetch(uTerrPOcc, ivec2(int((b >> 5u) & ${gu(OCC_TEX_W - 1)}), ${occTexRow(emb)} + int(b >> 10u)), 0);
  uint v = uint(t[int((b >> 3u) & 3u)] * 255.0 + 0.5);
  return ((v >> (b & 7u)) & 1u) != 0u;
}
${
  lots5
    ? emb
      ? `// A city stop within reach of this cell (terrainArt.urbanCell): by length along the ring, either
// way round (uTerrStn: s, reach, ring − reach; urbanUniform). Unrolled: four slots, no loop.
bool terrPUrban(float s) {
${Array.from({ length: URBAN_SLOTS }, (_, i) => `  float d${i} = abs(s - uTerrStn[${i}].x);`).join('\n')}
  return ${Array.from({ length: URBAN_SLOTS }, (_, i) => `d${i} < uTerrStn[${i}].y || d${i} > uTerrStn[${i}].z`).join(' || ')};
}`
      : `// A city stop within reach of this cell (terrainArt.urbanCell): by distance in the plane
// (uTerrStn: x, z, reach²; urbanUniform). Unrolled: four slots, no loop.
bool terrPUrban(vec2 q) {
${Array.from({ length: URBAN_SLOTS }, (_, i) => `  vec2 d${i} = q - uTerrStn[${i}].xy;`).join('\n')}
  return ${Array.from({ length: URBAN_SLOTS }, (_, i) => `dot(d${i}, d${i}) < uTerrStn[${i}].z`).join(' || ')};
}`
    : ''
}
${emb ? `varying float vTerrS;
// The ribbon's joints across (u): the fence, then the rows' outer edges (row 0's is its own depth).
const float TERR_P_EDGE[5] = float[5](${gf(P.lateralMin)}, 0.0, ${P.ribbonEdges.map(gf).join(', ')});
float terrPJit(float n, float k) {
  return ${gf(P.ribbonJitter)} * fract(mod(n, ${gf(N)}) * ${g} + k * ${gf(PARCEL_SEQ.offset)});
}
// A ribbon row's cell along the track (terrainArt.ribbonCell): index and distance to the nearest cut.
void terrPRib(float s, float k, out float cell, out float edge) {
  float u = s * ${gf(1 / p)};
  float n = floor(u);
  float fr = u - n;
  float jk = terrPJit(n, k);
  if (fr < jk) {
    cell = mod(n - 1.0, ${gf(N)});
    edge = (jk - fr) * ${gf(p)};
  } else {
    cell = mod(n, ${gf(N)});
    edge = min(fr - jk, 1.0 + terrPJit(n + 1.0, k) - fr) * ${gf(p)};
  }
}` : ''}`
  const crossings = PARCEL_CROSSINGS.map(
    ([x, z]) => `pK *= smoothstep(${gf(P.crossingClear)}, ${gf(P.crossingClear + P.crossingFade)}, distance(vTerrXZ, vec2(${gf(x)}, ${gf(z)})));`,
  ).join('\n')
  const E = P.ribbonEdges
  const lm = gf(P.lateralMin)
  const d0Min = P.lateralMin + P.nearDepthMin
  const d0Max = d0Min + P.nearDepthSpan
  // Row 1's inner joint is row 0's depth; 7 u past its deepest, every use of pEC (joint, curb,
  // stall, rim) gives the same answer for any depth in 24–29 u, so it need not be known.
  const d0Needed = d0Max + 7
  // And row 1's pitch (≥ 47 − 29 = 18 u) only reaches footFade past half of it.
  const d0Foot = P.footFade[0] * (E[0] - d0Max)
  const ribbon = `  {
    // The ribbon: the row from the lateral, row 0's depth only where it decides something.
    float sR = vTerrS + (vTerrLat < 0.0 ? ${gf(0.5 * p)} : 0.0);
    int r0 = vTerrLat < 0.0 ? ${NEAR_ROW_RIGHT} : ${NEAR_ROW_LEFT};
    float rk = pLat < ${gf(E[0])} ? 1.0 : (pLat < ${gf(E[1])} ? 2.0 : 3.0);
    float d0 = ${gf(d0Max)};
    uint h0 = 0u;
    if (pLat < ${gf(d0Needed)} || (pLat < ${gf(E[0])} && pFm > ${gf(d0Foot)})) {
      float u0 = sR * ${gf(1 / p)};
      float n0 = floor(u0);
      float c0 = mod(u0 - n0 < terrPJit(n0, 0.0) ? n0 - 1.0 : n0, ${gf(N)});
      h0 = terrPHash(terrPKey(r0, int(c0)));
      d0 = ${gf(d0Min)} + ${gf(P.nearDepthSpan)} * float((h0 >> 16u) & 255u) * ${i256};
      if (pLat < d0) rk = 0.0;
    }
    terrPRib(sR, rk, pCell, pEA);
    pRib = int(rk);
    pRow = r0 - 2 * pRib;
    if (pRib == 0) pH = h0;
    else pH = terrPHash(terrPKey(pRow, int(pCell)));
    float inner = pRib == 1 ? d0 : TERR_P_EDGE[pRib];
    float outer = pRib == 0 ? d0 : TERR_P_EDGE[pRib + 1];
    pEC = min(pLat - inner, outer - pLat);
    pPitch = min(${gf(p)}, outer - inner);
    pSet = (pRib & 1) == 1 ? 3 : 0;
    pAlong = vTerrS; pFurrowC = pLat;
  }`
  const world = `  {
    // The world grid (plane only, so from the skirt's foot out).
    float rf = pAC.y * ${gf(1 / P.rowW)};
    float row = floor(rf);
    float fc = rf - row;
    pWP = ${gf(P.pitchMin)} + ${gf(P.pitchSpan)} * fract(row * ${g});
    pWO = pWP * fract(row * ${gf(PARCEL_SEQ.offset)});
    float ph = fract(row * ${gf(PARCEL_SEQ.cutRow)});
    float u = (pAC.x - pWO) / pWP;
    float k = floor(u);
    float fr = u - k;
    float jk = ${gf(P.jitter)} * fract(k * ${g} + ph);
    float jk1 = ${gf(P.jitter)} * fract(k * ${g} + ph + ${g});
    bool lf = fr < jk;
    pCell = lf ? k - 1.0 : k;
    pEA = (lf ? jk - fr : min(fr - jk, 1.0 + jk1 - fr)) * pWP;
    pEC = min(fc, 1.0 - fc) * ${gf(P.rowW)};
    pPitch = min(pWP, ${gf(P.rowW)}); pFurrowC = pAC.y; pAlong = pAC.x; pRow = int(row);
    pH = terrPHash(terrPKey(pRow, int(pCell)));
    pSet = 1 + (pRow & 1);
  }`
  // The cell's reference point for the city-stop rule (terrainArt.urbanCell / urbanCellXZ).
  const urbanAsk = emb
    ? `terrPUrban((pCell + 0.5) * ${gf(p)} - (vTerrLat < 0.0 ? ${gf(0.5 * p)} : 0.0))`
    : `terrPUrban(vec2(((pCell + 0.5) * pWP + pWO) * ${gf(S)} + (float(pRow) + 0.5) * ${gf(P.rowW * C)}, ((pCell + 0.5) * pWP + pWO) * ${gf(C)} - (float(pRow) + 0.5) * ${gf(P.rowW * S)}))`
  const fs = gf(1 - P.furrowShare)
  const fp = L5.furrowPeriods
  const furrow = lots5
    ? `        // Furrows per cell (D5-3): three pitches, and on level ground half the fields turn 90°.
        // The byte masked before the modulo ON PURPOSE: an unmasked (pH >> 16u) % 3u compiled to pitches
        // far outside 1.1–2.1 on ANGLE/Metal (seen in capture: every 畑 drew its trough colour).
        if (pDist < ${gf(P.furrowFar)}) {
        float pFP = ${gf(fp[0])} + ${gf(fp[1] - fp[0])} * float(((pH >> 16u) & 255u) % 3u);
        // Across the cell (pFurrowC) or, turned, along it (pAlong): the coordinate and its footprint,
        // in periods (divided once).
        vec2 pFv = ((pH & 1u) != 0u && pLevel ? vec2(pAlong, pF.x) : vec2(pFurrowC, pF.y)) / pFP;
        float fwz = pFv.y;
        if (fwz < 0.5) {
          float fz = abs(fract(pFv.x) - 0.5) * 2.0;`
    : `        float fwz = pF.y * ${gf(1 / P.furrow)};
        if (pDist < ${gf(P.furrowFar)} && fwz < 0.5) {
          float fz = abs(fract(pFurrowC * ${gf(1 / P.furrow)}) - 0.5) * 2.0;`
  // A gravel lot's stones: the noise's grain channel (1.2–4.6 u, with its own distance fade). The
  // lite read has no fine channel (no flowers either): there a gravel lot keeps its value per lot.
  const grain = lite ? '' : `      if (pKind == 1) lot *= 1.0 + ${2 * L5.gravelGrain === 1 ? '' : `${gf(2 * L5.gravelGrain)} * `}(tG.a - 0.5) * terrGrainW;`
  const lotJoint = `cov = terrPCov(pEA, pEC, pF, ${gf(P.bundHalf)});
        lineCol = pCol * ${gf(P.jointShade)};`
  const color = `// Parcels (D4-5, the D5-3 fast route): 田んぼ, 畑, meadow; lots with joints on mineral ground.
{
// Derivatives first: none may be taken inside the branches below.
vec2 pAC = vec2(dot(vTerrXZ, vec2(${gf(S)}, ${gf(C)})), dot(vTerrXZ, vec2(${gf(C)}, ${gf(-S)})));
vec2 pFw = fwidth(pAC);
${emb ? 'vec2 pFwN = vec2(fwidth(vTerrS), fwidth(vTerrLat));' : ''}
float pDist = length(vViewPosition);
float pK = 1.0 - smoothstep(${gf(P.fadeNear)}, ${gf(P.fadeFar)}, pDist);
${crossings}${emb && garden ? garden : ''}
${emb ? `float pLat = abs(vTerrLat);
// Not inside the fence; and not the trench mouth, whose lateral runs to the 1e4 marker
// (far faster than the ground under it: hundreds of times the world's own gradient).
pK *= smoothstep(${lm}, ${gf(P.lateralMin + P.lateralFade)}, pLat) * step(pLat, ${gf(P.lateralMax)}) * step(pFwN.y, 4.0 * (pFw.x + pFw.y) + 0.05);` : ''}
vec2 pF = ${emb ? 'pFwN' : 'pFw'};
float pFm = max(pF.x, pF.y);
// Nothing to draw past the fade, inside the fence, at the crossing — nor where a pixel is as long as
// the longest cell: there footFade below is exactly zero whatever the cell.
if (pK > 0.0 && pFm < ${gf(emb ? PITCH_MAX_RIBBON : PITCH_MAX_WORLD)}) {
  float pCell; float pEA; float pEC; float pPitch; float pFurrowC; float pAlong; int pRow; uint pH; int pSet;
  int pRib = -1;
  ${emb ? '' : 'float pWP; float pWO;'}
${emb ? ribbon : world}
  // A cell only a few pixels long hands over to the ground (moiré guard).
  pK *= 1.0 - smoothstep(${gf(P.footFade[0])}, ${gf(P.footFade[1])}, pFm / pPitch);
  if (pK > 0.0) {
    float pTone = TERR_P_TONES[pSet * 3 + int(uint(int(pCell) + ${PARCEL_BIAS}) % 3u)];
    float fo = float(pH & 255u) * ${i256};
    float fm = float((pH >> 8u) & 255u) * ${i256};
    float pMin = 1.0 - vTerrMin.a;
    // Each cell is a lot or a field by its own draw against the mineral weight.
    bool pLot = float((pH >> 24u) & 255u) * ${i256} < pMin;
    vec3 pBase = diffuseColor.rgb;
    vec3 pCol; vec3 lineCol; float cov;
    // Lot kind: 0 asphalt (never in the first row by the fence), 1 gravel, 2 earth; -1 = a field.
    int pKind = -1;
    bool isPaddy = false;
    if (pLot && fm < ${gf(P.earth)}) pKind = fm < ${gf(P.asphalt)} && pRib != 0 ? 0 : (fm < ${gf(P.gravel)} ? 1 : 2);
    // A paddy needs water (never on ground too mineral to hold it: a 畑 there), and never holds what the
    // builders planted (under a house, a tree or a prop it is a 畑 too): the table only for a candidate.
    else if (!pLot && fo < ${gf(P.paddy)} && pMin < ${gf(P.waterMineralMax)}) isPaddy = !terrPOcc(terrPKey(pRow, int(pCell)));
${lots5 ? `    // By a city stop a 畑 on ground too mineral for water is a gravel lot, a 砂利駐車場 (terrainArt.urbanCell).
    else if (pLot || (fo < ${gf(P.field)} && pMin >= ${gf(P.waterMineralMax)})) { if (${urbanAsk}) pKind = 1; }` : ''}
    if (pKind >= 0) {
      vec3 lot = pKind == 0 ? ${lin(lots5 ? L5.asphalt : A.asphalt)} : (pKind == 1 ? ${lin(lots5 ? L5.gravel : A.gravel)} : ${lin(lots5 ? L5.earth : A.earth)});
${lots5 ? `      lot *= ${gf(1 - L5.lotSpread)} + float((pH >> 16u) & 255u) * ${gf((2 * L5.lotSpread) / 256)};` : ''}
${lots5 ? `${grain}
      if (pKind <= 1 && pEC < ${gf(P.stallDepth)} && pDist < ${gf(P.furrowFar)}) {
        // Within the furrows' reach: past it a lot is its plain value.
        if (pKind == 0) {
          // The paint fades out before that reach (a rope, far thinner, is already its faint average there).
          float sf = ${gf(L5.markOpacity)} - ${gf(L5.markOpacity)} * smoothstep(${gf(P.furrowFar - L5.markFade)}, ${gf(P.furrowFar)}, pDist);
          // Parking stalls off the curb: whiter paint, and the darker wear where the cars stand (soft,
          // as wide as a car: no edge to alias) — an empty car park, not a dark plate.
          float st = abs(fract(pAlong * ${gf(1 / P.stall)}) - 0.5) * ${gf(P.stall)};
          lot *= mix(${gf(1 - L5.stallWear)}, 1.0, smoothstep(0.55, 1.0, max(abs(pEC - ${gf(L5.stallWearAt)}) * ${gf(1 / L5.stallWearHalf[0])}, (${gf(P.stall / 2)} - st) * ${gf(1 / L5.stallWearHalf[1])})));
          lot = mix(lot, ${lin(L5.stall)}, sf * terrPLine(st, ${gf(P.stallHalf)}, pF.x));
        } else if (fo < ${gf(L5.ropeShare)}) {
          // A 砂利駐車場: thin rope markers (トラロープ) in some lots, at one of two pitches.
          float rp = fo < ${gf(L5.ropeShare / 2)} ? ${gf(L5.ropePitch[0])} : ${gf(L5.ropePitch[1])};
          float st = abs(fract(pAlong / rp) - 0.5) * rp;
          lot = mix(lot, ${lin(L5.rope)}, ${gf(L5.markOpacity)} * terrPLine(st, ${gf(L5.ropeHalf)}, pF.x));
        }
      }` : `      if (pKind == 0 && pEC < ${gf(P.stallDepth)}) {
        // Parking stalls off the joint: worn paint, box-filtered like the 畦.
        float st = abs(fract(pAlong * ${gf(1 / P.stall)}) - 0.5) * ${gf(P.stall)};
        lot = mix(lot, ${lin(A.stall)}, 0.8 * terrPLine(st, ${gf(P.stallHalf)}, pF.x) * smoothstep(${gf(P.bundHalf)}, ${gf(P.bundHalf + 0.4)}, pEC));
      }`}
${lots5 ? `      vec3 pDT = diffuse * terrDetail;
      pCol = mix(lot * pDT, pBase, uTerrSnow) * pTone;
      if (pKind == 0) {
        // A light curb round the asphalt instead of a dark joint: the lot is built, not a hole.
        cov = terrPCov(pEA, pEC, pF, ${gf(L5.curbHalf)});
        lineCol = mix(${lin(L5.curb)} * pDT, pBase, uTerrSnow) * pTone;
      } else {
        ${lotJoint}
      }` : `      pCol = mix(lot * diffuse * terrDetail, pBase, uTerrSnow) * pTone;
      ${lotJoint}`}
    } else {
      // Level ground only holds water: the world normal (the talud and the hills keep grass).
      float pFlat = smoothstep(${gf(P.waterFlat[0])}, ${gf(P.waterFlat[1])}, inverseTransformDirection(normalize(vNormal), viewMatrix).y);
      // On a slope the organic ground is terraced: no meadow there, and a paddy is a 畑 below. A kitchen
      // 畑 between the lots is a field like any other.
${lots5 ? '      bool pLevel = pFlat > 0.5;\n' : ''}      bool isMeadow = !pLot && fo >= ${gf(P.field)} && (${lots5 ? 'pLevel' : 'pFlat > 0.5'} || pMin >= ${gf(P.waterMineralMax)});
      pCol = pBase * pTone;
${lots5 ? '      float pSeed = 0.0;\n' : ''}      if (!isMeadow) {
        if (isPaddy && pFlat >= 1.0) {
          pCol = uTerrParcel[0].rgb;${lots5 ? `
          // 早苗 (D5-3): rows of young rice standing in the flooded paddy — what makes it a field and
          // not a lake (the judges: "falta algún brote que dé escala"). Only on the level water (spring),
          // box-filtered, and handed to their average while a row is still 3 px or more.
          float sfw = pF.y * ${gf(1 / L5.seedPitch)};
          float seed = ${gf(L5.seedShare)};
          if (pDist < ${gf(P.furrowFar)} && sfw < ${gf(L5.seedFade[1])}) {
            float sz = abs(fract(pFurrowC * ${gf(1 / L5.seedPitch)}) - 0.5) * 2.0;
            seed = mix(seed, smoothstep(${gf(1 - L5.seedShare)} - sfw, ${gf(1 - L5.seedShare)} + sfw, sz), 1.0 - smoothstep(${gf(L5.seedFade[0])}, ${gf(L5.seedFade[1])}, sfw));
          }
          pSeed = seed * uTerrParcel[0].w * ${gf(L5.seedOpacity)};
          pCol = mix(pCol, ${lin(L5.seedling)}, pSeed);` : ''}
        } else {
        // 畑: furrows along the cell, crop on the ridges; their average beyond reach. On a slope a
        // paddy is one too (段々畑: on the ribbon's skirt the furrows run along the contour).
        float ridge = ${fs};
${furrow}
          ridge = mix(${fs}, 1.0 - smoothstep(${fs} - fwz, ${fs} + fwz, fz), 1.0 - smoothstep(0.25, 0.5, fwz));
        }
${lots5 ? '        }\n' : ''}        pCol = mix(uTerrParcel[1].rgb * uTerrParcel[1].w, mix(uTerrParcel[1].rgb, uTerrParcel[2].rgb, uTerrParcel[2].w), ridge);
        if (isPaddy) pCol = mix(pCol, uTerrParcel[0].rgb, pFlat);
        }
        pCol *= diffuse * terrDetail * pTone;
      }
${lots5 ? `      // A paddy's 畦 is a raised strip of grass between two waters, wider and lighter than a field's line.
      float pBH = isPaddy ? ${gf(L5.paddyBundHalf)} : ${gf(P.bundHalf)};
      cov = terrPCov(pEA, pEC, pF, pBH) * (isMeadow ? ${gf(P.meadowBund)} : 1.0);
      lineCol = pBase * (isPaddy ? ${gv3(L5.ridgeGain)} : vec3(${gf(P.bundShade)}));` : `      cov = terrPCov(pEA, pEC, pF, ${gf(P.bundHalf)}) * (isMeadow ? ${gf(P.meadowBund)} : 1.0);
      lineCol = pBase * ${gf(P.bundShade)};`}
      terrWater = (isPaddy ? pK * pFlat : 0.0) * uTerrParcel[0].w * (1.0 - smoothstep(${gf(P.waterMineralMax - 0.1)}, ${gf(P.waterMineralMax)}, pMin)) * (1.0 - cov)${lots5 ? ' * (1.0 - pSeed)' : ''};
    }
    diffuseColor.rgb = mix(pBase, pCol, pK);
    diffuseColor.rgb = mix(diffuseColor.rgb, lineCol, cov * pK);
    if (terrWater > 0.0) {
      // What the light stage needs: the grass's value here (as a ratio to this albedo), the
      // cell's own spread, the breeze, and the darker rim under the 畦.
      terrGrassK = dot(terrPGrass, vec3(0.2126, 0.7152, 0.0722)) / max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      terrWaterK = ${gf(1 - W.cellSpread / 2)} + ${gf(W.cellSpread)} * float((pH >> 16u) & 255u) * ${i256};
      terrPCloud = ${lite ? 'tL.b' : 'tN.r'} - 0.5;
      terrPRim = 1.0 - ${gf(lots5 ? L5.rimDepth : W.rimDepth)} * (1.0 - smoothstep(${gf(lots5 ? L5.paddyBundHalf : W.rim[0])}, ${gf(lots5 ? L5.paddyBundHalf + W.rim[1] - W.rim[0] : W.rim[1])}, min(pEA, pEC))) * (1.0 - smoothstep(0.3, 1.0, pFm));
    }
  }
}
}`
  return { common, color, light: waterLight(W, lots5) }
}
