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
