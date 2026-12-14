// Explicit `.ts` imports: test/ridgeLayout.test.ts runs this under node's own
// runner (Scenery cannot load there).
import * as THREE from 'three'
import { stationFraction, spanKm, COAST_SPAN } from '../data/stations.ts'
import { BASE_GROUND_Y, terrainRelief, trenchPortalOffset, type Track } from './Track.ts'

// ————————————————————————————————————————————————————————————————
// The far range (D2-3, second commit).
//
// The candidate's horizon was up to 24 separate cones in eight clusters:
// party hats on the plain, with bare sky between them. This keeps the SAME
// pool (`horizon-peaks`: one draw, no new program, the 'mountain' seasonal
// repaint, no shadow) and changes what is in it: a continuous ridge in three
// layers of aerial perspective, each layer a little further, a little higher
// and a little paler, painted from the sky itself (ridgeShade) so no layer
// is ever lighter than the sky right above it, and with its foot melting
// into the haze band (ridgeTexel).
//
// Four things it must not do, each one a rule below with a test:
//   · stand in front of the skyline belt (SKYLINE_REACH);
//   · move the terrain dice — `legacyRangePeaks` rolls the 'terrain' stream
//     exactly as buildDistantRanges always did, ridge or no ridge; what the
//     ridge adds comes from its own 'ridge' stream;
//   · steal Fuji's show — no ridge stands taller, from anywhere on the line,
//     than 70 % of Fuji's apparent height from that same point, and none
//     stands between the line and Fuji;
//   · hide a tunnel portal from the cab.
// ————————————————————————————————————————————————————————————————

/** Mount Fuji as Scenery builds it (buildHorizonLandmarks): fog-free lathe, base sunk under the plain. */
export const FUJI = Object.freeze({ x: -3650, z: 2600, baseY: -60, h: 780, r: 1750 })
// Keep the exact footprint used by ridge placement. Above the plain the
// flank gradually steepens, ending in the broad lip of a summit crater.
const plainHeight = -FUJI.baseY / FUJI.h
const plainRadius = FUJI.r * (1 - plainHeight) ** 1.45
export function fujiRadiusAt(h01: number) {
  if (h01 <= plainHeight) return FUJI.r * (1 - h01) ** 1.45
  const down = (1 - h01) / (1 - plainHeight)
  return plainRadius * (.087 + down * (.598 + .315 * down * down))
}

/** Arcs of the ring the far range leaves open (loop fractions). */
export const RANGE_GAPS = Object.freeze({
  /** The bay: the horizon stays open for the sea. */
  bay: [COAST_SPAN.from - spanKm(2.9), COAST_SPAN.to] as const,
  /** The hill: the mountain road's own range lives here. */
  hill: [stationFraction('kiyomizu') - spanKm(3), stationFraction('kiyomizu') + spanKm(1.63)] as const,
})

const inGap = (tt: number) => (tt > RANGE_GAPS.bay[0] && tt < RANGE_GAPS.bay[1]) || (tt > RANGE_GAPS.hill[0] && tt < RANGE_GAPS.hill[1])

export interface RangeInstance {
  matrix: THREE.Matrix4
  color: THREE.Color
}

/** What the range pool needs to be built. */
export interface RangeTrack {
  pointAt(t: number): THREE.Vector3
  tangentAt(t: number): THREE.Vector3
  getLength(): number
}

// ——— The candidate's peaks (and the terrain dice) ————————————————————————

const CLUSTERS = 8
export const LEGACY_PEAKS_MAX = CLUSTERS * 3

/**
 * The release candidate's cones, rolled from the 'terrain' stream exactly as
 * buildDistantRanges always rolled them. Called in BOTH modes: with the
 * ridge on, the cones are discarded but their dice are still spent, so every
 * later terrain draw (the mountain road's grit, the hill dressing, the
 * vegetation sampler) is the draw it was.
 */
export function legacyRangePeaks(track: RangeTrack, rngTerrain: () => number): RangeInstance[] {
  const out: RangeInstance[] = []
  const dummy = new THREE.Object3D()
  const dir = new THREE.Vector3()
  for (let c = 0; c < CLUSTERS; c++) {
    const t = c / CLUSTERS + (rngTerrain() - 0.5) * 0.04
    const tt = ((t % 1) + 1) % 1
    if (inGap(tt)) continue
    const p = track.pointAt(tt)
    dir.set(p.x, 0, p.z).normalize()
    const peaksHere = 2 + Math.floor(rngTerrain() * 2)
    for (let k = 0; k < peaksHere && out.length < LEGACY_PEAKS_MAX; k++) {
      const dist = 1600 + rngTerrain() * 900
      const alongJitter = (rngTerrain() - 0.5) * 700
      const side = new THREE.Vector3(-dir.z, 0, dir.x)
      const base = new THREE.Vector3(p.x, 0, p.z).addScaledVector(dir, dist).addScaledVector(side, alongJitter)
      const h = 200 + rngTerrain() * 230
      const r = 420 + rngTerrain() * 380
      // Buried 15 deep: the plain rolls ±14 (terrain 2.0), and a floating
      // mountain skirt is worse than losing a few meters of cone.
      dummy.position.set(base.x, h * 0.5 - 15, base.z)
      dummy.scale.set(r, h, r)
      dummy.rotation.set(0, rngTerrain() * Math.PI, 0)
      dummy.updateMatrix()
      const color = new THREE.Color().setHSL(0.4 + rngTerrain() * 0.04, 0.2, 0.16 + rngTerrain() * 0.06)
      out.push({ matrix: dummy.matrix.clone(), color })
    }
  }
  return out
}

// ——— The ridge ———————————————————————————————————————————————————————

/**
 * The three layers, nearest first. Each is further out, a little taller (so
 * it shows over the one in front) and a little paler — aerial perspective
 * the colour starts and the fog finishes. Height is what carries a crest out
 * of the haze (the fog thins with altitude, atmosphere.ts): at these
 * distances a ridge lower than ~150 u is pure fog colour.
 *
 * All three stand behind the skyline belt (SKYLINE_REACH): the first cut
 * put the near layer at 820-960 u, in front of the outer towers, and from
 * Marunouchi the towers rose out from behind a mountain (review, D2-3).
 *
 * `light` is NOT a lit albedo. The range is drawn unlit and tinted by the
 * darkest sky that can stand above a crest (skyFloor, ridgeShade, below): a
 * layer is a fraction of the sky's own colour, so it can never come out
 * lighter than the sky right above it — at noon, at dusk, at night or
 * snowed in — and the three layers step up toward it in value whatever the
 * hour. Lit, the first cut had a near layer of black facets at noon and
 * grey ridges over a navy sky at night.
 *
 * `air` is how much of the way from that colour to the sky itself a layer
 * has gone (ridgeAir): [by day, at the golden and the blue hour, at night].
 * Night keeps the candidate's dark silhouettes, which nobody faulted: air 0
 * and, as the night deepens, the floor taken up to RIDGE_SKY_TOP again
 * whatever the eye (ridgeNightTop), which is the candidate's crest exactly. The layer colour
 * alone left the near ridge at 0.56 of the sky above it at noon, as dark in
 * value as the fabric 100 u from the cab, and olive at dusk under an orange
 * haze, darker than the veiled towers in front of it (acceptance panel,
 * second batch). With the air the near layer stays ≥ 0.75 of its sky by day
 * and sits inside the haze at the golden and the blue hour; the three still
 * step up toward the sky (test).
 */
export const RIDGE_LAYERS = Object.freeze([
  { out: [1720, 1880], height: [150, 210], hue: 0.38, sat: 0.25, light: 0.3, air: [0.5, 0.9, 0], count: 40 },
  { out: [1960, 2140], height: [190, 260], hue: 0.46, sat: 0.18, light: 0.45, air: [0.64, 0.95, 0], count: 40 },
  { out: [2200, 2420], height: [230, 320], hue: 0.56, sat: 0.12, light: 0.62, air: [0.78, 1, 0], count: 40 },
] as const)

/** Sun height (direction y, the dome's own `sunDir`) over which the air goes from its golden-hour amount to its daytime one… */
export const RIDGE_LOW_SUN: readonly [number, number] = [0.1, 0.45]
/** …and, below the horizon, from its night amount to its blue-hour one (18:45 is −0.28, 19:30 is −0.5). */
export const RIDGE_NIGHT_SUN: readonly [number, number] = [-0.5, -0.25]

/** 1 with the sun low, 0 with it high: how far toward the haze the golden and the blue hour push the range. */
export function ridgeLowSun(sunY: number): number {
  return 1 - sstep(RIDGE_LOW_SUN[0], RIDGE_LOW_SUN[1], sunY)
}

/** 1 in full night, 0 from the blue hour up. */
export function ridgeNight(sunY: number): number {
  return 1 - sstep(RIDGE_NIGHT_SUN[0], RIDGE_NIGHT_SUN[1], sunY)
}

/** A layer's air at this sun height (RIDGE_LAYERS.air). */
export function ridgeAir(layer: number, sunY: number): number {
  const a = RIDGE_LAYERS[layer].air
  const lit = a[0] + (a[1] - a[0]) * ridgeLowSun(sunY)
  return lit + (a[2] - lit) * ridgeNight(sunY)
}

/**
 * The lowest sky top (grid index of skyFloor's elevations) a crest is painted
 * against at this sun height: 0 by day, RIDGE_SKY_TOP's in full night.
 */
export function ridgeNightTop(sunY: number): number {
  return Math.round(ridgeNight(sunY) * (Math.round(RIDGE_SKY_TOP / RIDGE_SKY_STEP)))
}

/**
 * The furthest a skyline tower stands from the line (Scenery.buildSkylineRing:
 * outer band 260 + 950, ±100 jitter in x and z, half-diagonal ≤ 53): every
 * ridge's front foot stays behind it, so no tower ever rises from behind a mountain.
 */
export const SKYLINE_REACH = 1210 + 100 * Math.SQRT2 + 53

/**
 * Below 1 so that every crest stays under the sky floor (skyFloor) it is
 * tinted by: the instance colour taken toward white by its air is clamped to
 * 1 first (the winter repaint's pull toward SNOW_RANGE is ×1.2, up to ≈1.07
 * per channel). It was 0.92 with no clamp; at 0.92 the far layer at dusk
 * could not reach the value of the near one painted against a paler floor.
 */
export const RIDGE_SKY_GAIN = 0.97

/** The sky's band and gradient, as the dome draws them (DayNightCycle's sky shader, atmosphere.ts). */
export interface DomeColours {
  /** The keyframe stops, LINEAR (the dome converts them at the output). */
  bottom: readonly number[]
  mid: readonly number[]
  top: readonly number[]
  /** The haze band and the sun's lean on it, OUTPUT space (as the fog). */
  horizon: readonly number[]
  sunTint: readonly number[]
  /** uHorizonBand: 1, or 0 under `?air=legacy`. */
  band: number
}

/** Highest view elevation (direction y) any crest reaches from the line; the floor is taken up to here at most (test: crestsUnder). */
export const RIDGE_SKY_TOP = 0.18
/** The band's own edges (atmosphere.ts HORIZON_BAND), copied so this file stays loadable without the sky. */
const BAND: readonly [number, number] = [0.02, 0.2]

const enc = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055)
const dec = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The dome's colour (output space, without the sun's additive halo) at view elevation h, as its shader computes it. */
export function domeAt(d: DomeColours, h: number, towardSun = false): number[] {
  const out = [0, 0, 0]
  domeInto(d.bottom, d.mid, d.top, towardSun ? d.sunTint : d.horizon, d.band, h, out)
  return out
}

/** Any three channels: an array or a THREE.Color-like {r, g, b} read through `ch`. */
type Rgb = ArrayLike<number> | { readonly r: number; readonly g: number; readonly b: number }
const ch = (c: Rgb, i: number): number => {
  if (typeof (c as { r?: unknown }).r !== 'number') return (c as ArrayLike<number>)[i]
  const o = c as { r: number; g: number; b: number }
  return i === 0 ? o.r : i === 1 ? o.g : o.b
}

/** domeAt without allocating: writes the three channels into `out` from index `o`. */
function domeInto(bottom: Rgb, mid: Rgb, top: Rgb, haze: Rgb, band01: number, h: number, out: { [i: number]: number }, o = 0) {
  const m = sstep(0, 0.22, h)
  const t = sstep(0.18, 0.62, h)
  const band = (1 - sstep(BAND[0], BAND[1], h)) * band01
  for (let i = 0; i < 3; i++) {
    const b = ch(bottom, i)
    const grad = enc((b + (ch(mid, i) - b) * m) * (1 - t) + ch(top, i) * t)
    out[o + i] = grad + (ch(haze, i) - grad) * band
  }
}

/** The elevation grid the floor is sampled on: 0, 0.005 … RIDGE_SKY_TOP. */
export const RIDGE_SKY_STEP = 0.005
const SKY_SAMPLES = Math.round(RIDGE_SKY_TOP / RIDGE_SKY_STEP) + 1
/** The first grid sample at or above elevation `top`: the floor up to `top` is the running minimum up to there. */
const skyIndex = (top: number) => Math.min(SKY_SAMPLES - 1, Math.max(0, Math.ceil(top / RIDGE_SKY_STEP - 1e-9)))

/**
 * The running floor, in place: for every grid elevation j, the darkest sky
 * per channel over 0…j, with or without the sun's lean (output space). Sky
 * samples j*3..j*3+2 of `out`. One pass, no allocation.
 */
function skyProfileInto(bottom: Rgb, mid: Rgb, top: Rgb, horizon: Rgb, sunTint: Rgb, band: number, out: Float64Array, scratch: Float64Array) {
  for (let j = 0; j < SKY_SAMPLES; j++) {
    const h = j * RIDGE_SKY_STEP
    domeInto(bottom, mid, top, horizon, band, h, scratch, 0)
    domeInto(bottom, mid, top, sunTint, band, h, scratch, 3)
    for (let i = 0; i < 3; i++) {
      const v = Math.min(scratch[i], scratch[3 + i])
      out[j * 3 + i] = j === 0 ? v : Math.min(out[(j - 1) * 3 + i], v)
    }
  }
}

/**
 * The darkest the sky gets, per channel, anywhere a crest standing at most
 * `top` high (view elevation, direction y) can have sky right above it: over
 * every elevation from the horizon to there, with or without the sun's lean
 * on the band. Output space.
 *
 * Each ridge is painted against the floor up to its own highest crest as
 * the eye sees it now (RidgePainter), not up to RIDGE_SKY_TOP for all: at
 * dusk the sky darkens fast with height and the purple at 0.18 dragged the
 * floor of every ridge down to an olive no sky had (kiyomizu-exterior-dusk:
 * 133/97/51 under a 230/124/68 band).
 */
export function skyFloor(d: DomeColours, top = RIDGE_SKY_TOP): number[] {
  const profile = new Float64Array(SKY_SAMPLES * 3)
  skyProfileInto(d.bottom, d.mid, d.top, d.horizon, d.sunTint, d.band, profile, new Float64Array(6))
  const j = skyIndex(top)
  return [profile[j * 3], profile[j * 3 + 1], profile[j * 3 + 2]]
}

/** A crest's linear value in one channel: the instance colour taken `air` of the way to white, × gain × the floor. */
const crestLinear = (c: number, floor: number, air: number) => Math.min(1, c + (1 - c) * air) * RIDGE_SKY_GAIN * dec(floor)

/**
 * What a ridge's CREST comes out as, per channel, output space. The range is
 * drawn UNLIT and UNFOGGED (MeshBasicMaterial, fog and tone mapping off):
 * its crest is a fraction of the darkest sky that can stand above it — the
 * instance colour (after the seasonal repaint) taken `air` of the way to
 * white (ridgeAir), × RIDGE_SKY_GAIN — so it is never lighter than that sky.
 * Fogged, the far layer tended to the fog colour — which IS the band, paler
 * than the sky a few degrees up at noon and at dusk (kiyomizu-exterior-dusk:
 * crest 142 against 138 above it); lit, the near layer was black facets by
 * day and paler than the navy sky at night.
 */
export function ridgeShade(instance: readonly number[], floor: readonly number[], air: number): number[] {
  return instance.map((v, i) => enc(crestLinear(v, floor[i], air)))
}

/**
 * Up to this fraction of its height a ridge melts into the haze band:
 * unfogged, its foot stood sharp against the fogged plain in front of it
 * and the range floated (shirakawa-go-cab).
 */
export const RIDGE_FOOT_FADE = 0.6
/** Rows of the colour texture: height steps of the foot fade (linear filtering between them). */
export const RIDGE_TEX_ROWS = 8

/** How much of the haze a ridge takes at height fraction v (0 = foot, 1 = crest). */
export function ridgeFade(v: number): number {
  return 1 - sstep(0, RIDGE_FOOT_FADE, v)
}

/**
 * A ridge pixel at height fraction v, output space: its crest colour
 * (ridgeShade) at the top, the haze band's own colour at the foot — what
 * the fogged plain in front of it shows — mixed in linear light. This IS
 * the texel: the material is white, unlit, untoned and unfogged, so the
 * screen shows the texture's own sRGB bytes.
 */
export function ridgeTexel(instance: readonly number[], floor: readonly number[], horizon: readonly number[], v: number, air: number): number[] {
  const f = ridgeFade(v)
  return instance.map((c, i) => {
    const crest = crestLinear(c, floor[i], air)
    return enc(crest + (dec(horizon[i]) - crest) * f)
  })
}

// ——— Painting the range, frame by frame, without working every frame ————————

/**
 * How far each raw input may drift (since it was last checked) before the
 * painter looks at the sky again. Chosen so that, added up, the texels move
 * by less than RIDGE_REPAINT_STEP: the stops are LINEAR and the output
 * conversion multiplies a change by at most 12.92 (its linear toe); the band
 * colours and the band strength are output space, mixed with weights ≤ 1;
 * the sun's height reaches a texel through the air (ridgeAir: slope ≤ 6 ×
 * a span ≤ 1, and a crest's output moves less than its air) and through
 * the night's sky top, which is a grid index and repaints when it steps.
 */
export const RIDGE_RAW_EPS = Object.freeze({ stop: 2e-5, band: 2e-4, sunY: 3e-5 })
/** A repaint is due when a floor, the band or an air has moved by a quarter of an 8-bit step since the last one. */
export const RIDGE_REPAINT_STEP = 0.25 / 255
/**
 * How far the eye may move before the crests' elevations are measured again:
 * 2 u at the nearest crest (≥ 1,500 u) is under 0.0014 of view elevation,
 * well inside RIDGE_ELEVATION_MARGIN.
 */
export const RIDGE_EYE_MOVE = 2
/** Added to a crest's measured elevation: the eye's drift between two measures, and the crest line between two of its vertices. */
export const RIDGE_ELEVATION_MARGIN = 0.004

/** Bearing sectors (from the eye) inside which a nearer layer is never painted against a paler floor than a further one. */
export const RIDGE_SECTORS = 24

/** Raw inputs, in this order, in the painter's cache. */
const RAW_N = 3 * 5 + 2

/** The world positions of a ridge's crest vertices under its instance matrix (makeRidgeGeometry's middle vertex of each section). */
export function crestVertices(matrix: THREE.Matrix4): number[] {
  const v = new THREE.Vector3()
  const out: number[] = []
  for (let i = 0; i < RIDGE_CREST.length; i++) {
    v.set(-0.5 + i / (RIDGE_CREST.length - 1), RIDGE_CREST[i], Math.sin(i * 1.7) * 0.12).applyMatrix4(matrix)
    out.push(v.x, v.y, v.z)
  }
  return out
}

/**
 * The far range's texture, kept in step with the sky and the eye
 * (Scenery.paintRidge calls `update` every frame with the dome's own
 * uniforms and the camera's position).
 *
 * Each ridge is painted against the darkest sky up to the highest its crest
 * stands from where the eye IS (skyFloor(d, top)), not from anywhere on the
 * line: at dusk the sky darkens fast with height, and taking every ridge's
 * floor up to the steepest view anyone can have of it left the whole range
 * olive under an orange haze, and the far layer darker than the near one.
 *
 * Gates before any work, none of which allocates: (1) the eye within
 * RIDGE_EYE_MOVE of where the elevations were last measured, and (2) the raw
 * uniform floats within RIDGE_RAW_EPS of the ones last checked — then it
 * returns before evaluating a single dome sample. Otherwise (3) the running
 * floor is recomputed (one pass of the grid × 2 dome evaluations) and
 * compared, in output space, with the one last painted: under
 * RIDGE_REPAINT_STEP, and no ridge's sky top changed, and no seasonal
 * repaint (the colour attribute's version), no rewrite. The rewrite goes
 * into the caller's texture bytes.
 */
export class RidgePainter {
  /** Counters for the test and the curious: dome passes (skyFloor's work), elevation measures and texture rewrites. */
  readonly stats = { floorPasses: 0, elevationPasses: 0, repaints: 0 }
  private readonly raw = new Float64Array(RAW_N)
  private readonly cur = new Float64Array(RAW_N)
  private checked = false
  private colourVersion = -1
  private readonly eye = new Float64Array(3)
  private eyeMeasured = false
  private readonly profile = new Float64Array(SKY_SAMPLES * 3)
  private readonly painted = new Float64Array(SKY_SAMPLES * 3 + 3 + RIDGE_LAYERS.length)
  private readonly airNow = new Float64Array(RIDGE_LAYERS.length)
  private readonly scratch = new Float64Array(6)
  private readonly crests: Float64Array
  private readonly elevIndex: Uint16Array
  private readonly sectorFrom: Int16Array
  private readonly sectorSpan: Uint8Array
  private readonly sectorTop = new Uint16Array(RIDGE_SECTORS * RIDGE_LAYERS.length)
  private readonly topIndex: Uint16Array
  private nightTop = 0
  private readonly paintedIndex: Uint16Array
  private readonly layers: Uint8Array
  private readonly perRidge: number

  /** One entry per ridge, in texture-column order: its layer and its instance matrix. */
  constructor(ridges: readonly { layer: number; matrix: THREE.Matrix4 }[]) {
    const n = ridges.length
    this.perRidge = RIDGE_CREST.length * 3
    this.layers = new Uint8Array(n)
    this.elevIndex = new Uint16Array(n)
    this.sectorFrom = new Int16Array(n)
    this.sectorSpan = new Uint8Array(n)
    this.topIndex = new Uint16Array(n)
    this.paintedIndex = new Uint16Array(n)
    this.crests = new Float64Array(n * this.perRidge)
    ridges.forEach((r, i) => {
      this.layers[i] = r.layer
      this.crests.set(crestVertices(r.matrix), i * this.perRidge)
    })
  }

  get count(): number {
    return this.layers.length
  }

  /** The sky top (view direction y, on the floor's grid) ridge `i` was last painted against. */
  skyTopOf(i: number): number {
    return this.paintedIndex[i] * RIDGE_SKY_STEP
  }

  /**
   * Bring `texels` (RGBA bytes, a column per ridge, RIDGE_TEX_ROWS rows) in
   * step with this sky seen from (ex, ey, ez). `colours` is the per-ridge
   * colour array the seasonal pool repaints and `colourVersion` its
   * attribute version. Returns whether the bytes were rewritten (the caller
   * flags the texture for upload).
   */
  update(
    bottom: Rgb,
    mid: Rgb,
    top: Rgb,
    horizon: Rgb,
    sunTint: Rgb,
    band: number,
    sunY: number,
    ex: number,
    ey: number,
    ez: number,
    colours: ArrayLike<number>,
    colourVersion: number,
    texels: Uint8Array,
  ): boolean {
    const newColours = colourVersion !== this.colourVersion
    const e = this.eye
    const eyeMoved = !this.eyeMeasured || Math.hypot(ex - e[0], ey - e[1], ez - e[2]) > RIDGE_EYE_MOVE
    const cur = this.cur
    for (let i = 0; i < 3; i++) {
      cur[i] = ch(bottom, i)
      cur[3 + i] = ch(mid, i)
      cur[6 + i] = ch(top, i)
      cur[9 + i] = ch(horizon, i)
      cur[12 + i] = ch(sunTint, i)
    }
    cur[15] = band
    cur[16] = sunY
    const skyMoved = !this.checked || this.rawMoved()
    if (!newColours && !eyeMoved && !skyMoved) return false

    if (eyeMoved) {
      this.stats.elevationPasses++
      e[0] = ex
      e[1] = ey
      e[2] = ez
      this.eyeMeasured = true
      this.measureTops(ex, ey, ez)
    }
    if (skyMoved) {
      this.raw.set(cur)
      this.checked = true
      this.stats.floorPasses++
      skyProfileInto(bottom, mid, top, horizon, sunTint, band, this.profile, this.scratch)
      for (let l = 0; l < this.airNow.length; l++) this.airNow[l] = ridgeAir(l, sunY)
      this.nightTop = ridgeNightTop(sunY)
    }
    // Each ridge's sky top: its crest from the eye, or the night's, whichever is higher.
    let topsChanged = false
    for (let r = 0; r < this.topIndex.length; r++) {
      const idx = Math.max(this.elevIndex[r], this.nightTop)
      this.topIndex[r] = idx
      if (idx !== this.paintedIndex[r]) topsChanged = true
    }
    if (!newColours && !topsChanged && !(skyMoved && this.paintedMoved())) return false

    this.colourVersion = colourVersion
    const P = this.painted
    const k = SKY_SAMPLES * 3
    P.set(this.profile)
    for (let i = 0; i < 3; i++) P[k + i] = this.raw[9 + i]
    for (let l = 0; l < this.airNow.length; l++) P[k + 3 + l] = this.airNow[l]
    this.paintedIndex.set(this.topIndex)
    this.stats.repaints++
    const n = this.layers.length
    for (let r = 0; r < n; r++) {
      const j = this.topIndex[r] * 3
      const air = this.airNow[this.layers[r]]
      for (let row = 0; row < RIDGE_TEX_ROWS; row++) {
        const f = ridgeFade(row / (RIDGE_TEX_ROWS - 1))
        const o = (row * n + r) * 4
        for (let i = 0; i < 3; i++) {
          const crest = crestLinear(colours[r * 3 + i], this.profile[j + i], air)
          const v = enc(crest + (dec(this.raw[9 + i]) - crest) * f)
          texels[o + i] = Math.round(Math.min(1, Math.max(0, v)) * 255)
        }
        texels[o + 3] = 255
      }
    }
    return true
  }

  /**
   * Each ridge's sky top from the eye, onto the floor's grid: its highest
   * crest vertex + margin, then raised to the highest of any FURTHER layer's
   * ridge sharing a bearing sector with it. A further layer stands taller on
   * screen, so its floor is darker; without this the far ridge came out
   * darker than the near one in front of it at dusk (kiyomizu-exterior-dusk:
   * 125.6 against 130.8), and the layers stepped away from the sky.
   */
  private measureTops(ex: number, ey: number, ez: number) {
    const c = this.crests
    const m = this.perRidge
    const S = RIDGE_SECTORS
    const w = (2 * Math.PI) / S
    const best = this.sectorTop
    best.fill(0)
    for (let r = 0; r < this.layers.length; r++) {
      let top = -1
      let a0 = 0
      let lo = 0
      let hi = 0
      for (let k = r * m; k < (r + 1) * m; k += 3) {
        const dx = c[k] - ex
        const dz = c[k + 2] - ez
        const dy = c[k + 1] - ey
        const s = dy / Math.hypot(dx, dz, dy)
        if (s > top) top = s
        // Bearing span, relative to the first vertex so it never wraps.
        const a = Math.atan2(dz, dx)
        if (k === r * m) a0 = a
        else {
          const d = Math.atan2(Math.sin(a - a0), Math.cos(a - a0))
          if (d < lo) lo = d
          if (d > hi) hi = d
        }
      }
      const idx = skyIndex(top + RIDGE_ELEVATION_MARGIN)
      this.elevIndex[r] = idx
      // Padded by a sector each side: two ridges a hair apart in bearing never fall in disjoint sets.
      const s0 = Math.floor((a0 + lo) / w) - 1
      const s1 = Math.floor((a0 + hi) / w) + 1
      this.sectorFrom[r] = s0
      this.sectorSpan[r] = Math.min(S, s1 - s0 + 1)
    }
    // Furthest layer first. A ridge's top is raised to the highest top of any
    // further ridge sharing a sector with it, AFTER that one was raised by the
    // layers behind it, so a nearer ridge is never painted against a paler
    // floor than any further one in its sectors.
    for (let L = RIDGE_LAYERS.length - 1; L >= 0; L--) {
      for (let r = 0; r < this.layers.length; r++) {
        if (this.layers[r] !== L || L === RIDGE_LAYERS.length - 1) continue
        let idx = this.elevIndex[r]
        for (let s = this.sectorFrom[r]; s < this.sectorFrom[r] + this.sectorSpan[r]; s++) idx = Math.max(idx, best[(L + 1) * S + (((s % S) + S) % S)])
        this.elevIndex[r] = idx
      }
      // This layer's sectors: its own (raised) tops and everything behind.
      for (let r = 0; r < this.layers.length; r++) {
        if (this.layers[r] !== L) continue
        for (let s = this.sectorFrom[r]; s < this.sectorFrom[r] + this.sectorSpan[r]; s++) {
          const o = L * S + (((s % S) + S) % S)
          if (this.elevIndex[r] > best[o]) best[o] = this.elevIndex[r]
        }
      }
      if (L < RIDGE_LAYERS.length - 1) for (let s = 0; s < S; s++) best[L * S + s] = Math.max(best[L * S + s], best[(L + 1) * S + s])
    }
  }

  /** Gate 2: has any raw float drifted past its RIDGE_RAW_EPS since it was last checked? */
  private rawMoved(): boolean {
    const a = this.raw
    const b = this.cur
    for (let i = 0; i < 9; i++) if (Math.abs(a[i] - b[i]) > RIDGE_RAW_EPS.stop) return true
    for (let i = 9; i < 16; i++) if (Math.abs(a[i] - b[i]) > RIDGE_RAW_EPS.band) return true
    return Math.abs(a[16] - b[16]) > RIDGE_RAW_EPS.sunY
  }

  /** Gate 3: has the floor, the band or an air moved by RIDGE_REPAINT_STEP since the last repaint? */
  private paintedMoved(): boolean {
    const P = this.painted
    const k = SKY_SAMPLES * 3
    for (let i = 0; i < k; i++) if (Math.abs(P[i] - this.profile[i]) >= RIDGE_REPAINT_STEP) return true
    for (let i = 0; i < 3; i++) if (Math.abs(P[k + i] - this.raw[9 + i]) >= RIDGE_REPAINT_STEP) return true
    for (let l = 0; l < this.airNow.length; l++) if (Math.abs(P[k + 3 + l] - this.airNow[l]) >= RIDGE_REPAINT_STEP) return true
    return false
  }
}

/** A ridge's length, per 1000 u of distance from the line (further out, the anchors are further apart). */
export const RIDGE_LENGTH = [430, 700] as const
/** Its depth across, as a multiple of its height: slopes of roughly 38-46°. */
export const RIDGE_DEPTH = [1.9, 2.6] as const
/** How deep the skirt goes under the lowest ground below it. */
export const RIDGE_BURY = 8
/** The cab eye above the rail head (Train/CabInterior: ~3.4); the ridge rule is measured from here. */
export const RIDGE_EYE = 3.4
/** Haruto's ceiling: no ridge taller, seen from the line, than this fraction of Fuji seen from the same point… */
export const FUJI_SHARE = 0.7
/**
 * …whenever the two can share a frame: the ridge within this bearing of Fuji.
 * The widest lens in the game is the platform camera's 95° vertical, about
 * 120° across on a phone held sideways — half of it, 60°, plus margin.
 */
export const FUJI_FRAME_HALF = (65 * Math.PI) / 180

/**
 * The unit ridge: a long crest with an irregular skyline, x ∈ [-0.5, 0.5]
 * along its length, z ∈ [-0.5, 0.5] across, y ∈ [0, 1]. No floor (it is
 * buried); ends taper so neighbours melt into one range. 30 triangles.
 */
export const RIDGE_CREST = Object.freeze([0.12, 0.5, 0.78, 0.6, 1, 0.72, 0.44, 0.1])
export function makeRidgeGeometry(): THREE.BufferGeometry {
  const n = RIDGE_CREST.length
  const pos: number[] = []
  // Three vertices per section: front foot, crest, back foot. The crest
  // wanders across the ridge a little so the two slopes are not mirror images.
  for (let i = 0; i < n; i++) {
    const x = -0.5 + i / (n - 1)
    const zc = Math.sin(i * 1.7) * 0.12
    pos.push(x, 0, -0.5, x, RIDGE_CREST[i], zc, x, 0, 0.5)
  }
  const idx: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const a = i * 3
    const b = (i + 1) * 3
    // Front slope (faces −z), back slope (faces +z); counter-clockwise from outside.
    idx.push(a, a + 1, b, b, a + 1, b + 1)
    idx.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1)
  }
  // End caps.
  idx.push(0, 2, 1)
  const e = (n - 1) * 3
  idx.push(e, e + 1, e + 2)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}
export const RIDGE_TRIANGLES = (RIDGE_CREST.length - 1) * 4 + 2

/** A ridge as the rules see it: its oriented footprint and its crest. */
export interface RidgeFootprint {
  cx: number
  cz: number
  /** Unit vector along the ridge. */
  ax: number
  az: number
  length: number
  depth: number
  baseY: number
  topY: number
  layer: number
}

/** The four plan corners of a footprint. */
export function ridgeCorners(f: RidgeFootprint): [number, number][] {
  const hl = f.length / 2
  const hd = f.depth / 2
  const bx = -f.az
  const bz = f.ax
  return [
    [f.cx + f.ax * hl + bx * hd, f.cz + f.az * hl + bz * hd],
    [f.cx + f.ax * hl - bx * hd, f.cz + f.az * hl - bz * hd],
    [f.cx - f.ax * hl - bx * hd, f.cz - f.az * hl - bz * hd],
    [f.cx - f.ax * hl + bx * hd, f.cz - f.az * hl + bz * hd],
  ]
}

/** Viewpoints along the line the rules are checked from: every ~25 u, at the cab eye. */
export function lineViewpoints(track: RangeTrack, step = 25 / track.getLength()): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  const count = Math.ceil(1 / step)
  for (let i = 0; i < count; i++) {
    const p = track.pointAt(i / count)
    out.push(new THREE.Vector3(p.x, p.y + RIDGE_EYE, p.z))
  }
  return out
}

/** Fuji's summit elevation above the horizontal, in radians, seen from `v`. */
export function fujiElevation(v: THREE.Vector3): number {
  const d = Math.hypot(FUJI.x - v.x, FUJI.z - v.z)
  return Math.atan2(FUJI.baseY + FUJI.h - v.y, d)
}

/** Nearest plan distance from `v` to a footprint (0 inside). */
function footprintDistance(f: RidgeFootprint, v: { x: number; z: number }): number {
  const dx = v.x - f.cx
  const dz = v.z - f.cz
  const along = dx * f.ax + dz * f.az
  const across = -dx * f.az + dz * f.ax
  const ea = Math.max(0, Math.abs(along) - f.length / 2)
  const ec = Math.max(0, Math.abs(across) - f.depth / 2)
  return Math.sqrt(ea * ea + ec * ec)
}

/** The ridge's crest elevation from `v` (radians) — the crest taken at its nearest point, which over-states it. */
export function ridgeElevation(f: RidgeFootprint, v: THREE.Vector3): number {
  return Math.atan2(f.topY - v.y, Math.max(1, footprintDistance(f, v)))
}

const frameCos = Math.cos(FUJI_FRAME_HALF)
const footR = fujiRadiusAt((0 - FUJI.baseY) / FUJI.h)

function fujiView(v: { x: number; z: number }) {
  const fx = FUJI.x - v.x
  const fz = FUJI.z - v.z
  const distance = Math.hypot(fx, fz)
  return { v, fx, fz, distance, half: Math.asin(Math.min(1, footR / distance)), frame: distance * frameCos }
}

type FujiView = ReturnType<typeof fujiView>

// Equivalent to a bearing within ±FUJI_FRAME_HALF. Avoid trigonometry and
// temporary arrays in the inner loop (every viewpoint × every footprint).
function inFrame(x: number, z: number, eye: FujiView): boolean {
  const dx = x - eye.v.x
  const dz = z - eye.v.z
  return dx * eye.fx + dz * eye.fz > eye.frame * Math.sqrt(dx * dx + dz * dz)
}

function sharesFrame(f: RidgeFootprint, corners: [number, number][], eye: FujiView): boolean {
  if (inFrame(f.cx, f.cz, eye)) return true
  for (const [x, z] of corners) if (inFrame(x, z, eye)) return true
  return false
}

/** Whether any part of the ridge lies within FUJI_FRAME_HALF of Fuji's bearing from `v`: the two can be in one frame. */
export function sharesFrameWithFuji(f: RidgeFootprint, v: { x: number; z: number }): boolean {
  return sharesFrame(f, ridgeCorners(f), fujiView(v))
}

function crossesFujiBearing(corners: [number, number][], eye: FujiView): boolean {
  let lo = Infinity
  let hi = -Infinity
  for (const [x, z] of corners) {
    const dx = x - eye.v.x
    const dz = z - eye.v.z
    // Signed bearing of the corner relative to Fuji in [−π, π].
    const b = Math.atan2(eye.fx * dz - eye.fz * dx, eye.fx * dx + eye.fz * dz)
    lo = Math.min(lo, b)
    hi = Math.max(hi, b)
  }
  // A span wider than π straddles the bearing straight AWAY from Fuji (the
  // corners wrapped from +π to −π): the ridge is behind the viewer.
  if (hi - lo > Math.PI) return false
  return hi > -eye.half && lo < eye.half
}

/** Any overlap nearer than Fuji's axis hides part of the mountain. */
export function ridgeHidesFuji(f: RidgeFootprint, v: THREE.Vector3): boolean {
  const eye = fujiView(v)
  return footprintDistance(f, v) < eye.distance && crossesFujiBearing(ridgeCorners(f), eye)
}

/** No ridge within this of Fuji's foot (plan distance from its axis): the lathe's skirt is 1,559 u wide at the plain. */
export const FUJI_CLEAR = fujiRadiusAt((0 - FUJI.baseY) / FUJI.h) + 250

/** Whether any of the ridge stands on Fuji's skirt. */
export function ridgeOnFuji(f: RidgeFootprint): boolean {
  return footprintDistance(f, { x: FUJI.x, z: FUJI.z }) < FUJI_CLEAR
}

/** Whether a sight line (plan view) from a to b crosses the footprint. */
export function segmentCrossesFootprint(f: RidgeFootprint, a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  // Into the ridge's own frame, then a slab test against the rectangle.
  const toLocal = (p: { x: number; z: number }) => {
    const dx = p.x - f.cx
    const dz = p.z - f.cz
    return [dx * f.ax + dz * f.az, -dx * f.az + dz * f.ax]
  }
  const [ax, az] = toLocal(a)
  const [bx, bz] = toLocal(b)
  let t0 = 0
  let t1 = 1
  for (const [p, d, h] of [
    [ax, bx - ax, f.length / 2],
    [az, bz - az, f.depth / 2],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return false
      continue
    }
    let ta = (-h - p) / d
    let tb = (h - p) / d
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return false
  }
  return true
}

export interface RidgeLayout {
  instances: RangeInstance[]
  footprints: RidgeFootprint[]
  /** Ridges rolled and then not planted, by reason. */
  dropped: { gap: number; fuji: number; skyline: number }
}

/**
 * The continuous range. Anchors are fixed (layer × slot around the ring); each
 * one rolls the same eight 'ridge' dice whether it is planted or not, so
 * dropping one never moves another. Heights are clamped by Fuji's rule from
 * every viewpoint on the line where the ridge and Fuji can share a frame,
 * rather than rejected: a ridge that would outgrow Fuji simply grows lower.
 */
export function layoutRidge(track: RangeTrack, rngRidge: () => number, viewpoints = lineViewpoints(track)): RidgeLayout {
  const instances: RangeInstance[] = []
  const footprints: RidgeFootprint[] = []
  const dropped = { gap: 0, fuji: 0, skyline: 0 }
  const dummy = new THREE.Object3D()
  const eyes = viewpoints.map((v) => ({ ...fujiView(v), v, slope: Math.tan(FUJI_SHARE * fujiElevation(v)) }))
  // The return line bends back behind the original loop: the closest point
  // of the track can be on a different leg than the ridge's own anchor.
  // Reserve half a sample interval for points between survey positions.
  const pad = track.getLength() / (2 * viewpoints.length) + 1
  const skySlope = Math.tan(Math.asin(RIDGE_SKY_TOP))
  RIDGE_LAYERS.forEach((layer, li) => {
    // Anchors over the whole ring, enough that `count` fall outside the two
    // gaps; the gaps throw theirs away after the dice.
    const open = 1 - (RANGE_GAPS.bay[1] - RANGE_GAPS.bay[0]) - (RANGE_GAPS.hill[1] - RANGE_GAPS.hill[0])
    const slots = Math.ceil(layer.count / open)
    for (let k = 0; k < slots; k++) {
      const t = (k + 0.5 + li * 0.33) / slots + (rngRidge() - 0.5) * (0.6 / slots)
      const outF = rngRidge()
      const lenF = rngRidge()
      const depF = rngRidge()
      const hF = rngRidge()
      const yawJ = (rngRidge() - 0.5) * 0.35
      const hue = layer.hue + rngRidge() * 0.04
      const lightJ = rngRidge() * 0.03
      const tt = ((t % 1) + 1) % 1
      if (inGap(tt)) {
        dropped.gap++
        continue
      }
      const p = track.pointAt(tt)
      const tan = track.tangentAt(tt)
      // Outward from the ring: the side of the tangent away from the centre.
      let nx = -tan.z
      let nz = tan.x
      if (nx * p.x + nz * p.z < 0) {
        nx = -nx
        nz = -nz
      }
      const nl = Math.hypot(nx, nz)
      nx /= nl
      nz /= nl
      const wanted = layer.height[0] + hF * (layer.height[1] - layer.height[0])
      const depth = wanted * (RIDGE_DEPTH[0] + depF * (RIDGE_DEPTH[1] - RIDGE_DEPTH[0]))
      // Never in front of the skyline belt: the front foot behind its furthest tower.
      const out = Math.max(layer.out[0] + outF * (layer.out[1] - layer.out[0]), SKYLINE_REACH + depth / 2 + 10)
      const cx = p.x + nx * out
      const cz = p.z + nz * out
      const length = (RIDGE_LENGTH[0] + lenF * (RIDGE_LENGTH[1] - RIDGE_LENGTH[0])) * (out / 1000)
      // Along the ring (perpendicular to the outward normal), with a little play.
      const yaw = Math.atan2(nz, nx) + Math.PI / 2 + yawJ
      const ax = Math.cos(yaw)
      const az = Math.sin(yaw)
      const fp: RidgeFootprint = { cx, cz, ax, az, length, depth, baseY: 0, topY: 0, layer: li }
      if (ridgeOnFuji(fp)) {
        dropped.fuji++
        continue
      }
      const corners = ridgeCorners(fp)
      let ceiling = Infinity
      let nearest = Infinity
      let nearestT = tt
      let rejection: 'skyline' | 'fuji' | 'gap' | null = null
      for (let i = 0; i < eyes.length; i++) {
        const eye = eyes[i]
        const d = footprintDistance(fp, eye.v)
        if (d < SKYLINE_REACH + pad) {
          rejection = 'skyline'
          break
        }
        if (d < eye.distance && crossesFujiBearing(corners, eye)) {
          rejection = 'fuji'
          break
        }
        const sq = (cx - eye.v.x) ** 2 + (cz - eye.v.z) ** 2
        if (sq < nearest) {
          nearest = sq
          nearestT = i / eyes.length
        }
        const slope = sharesFrame(fp, corners, eye) ? Math.min(skySlope, eye.slope) : skySlope
        ceiling = Math.min(ceiling, eye.v.y + (d - pad) * slope - 0.5)
      }
      if (!rejection && inGap(nearestT)) rejection = 'gap'
      if (rejection) {
        dropped[rejection]++
        continue
      }
      // Seated on the lowest ground under it (terrain relief, far from the line), skirt buried.
      let ground = terrainRelief(cx, cz, out)
      for (const [x, z] of corners) ground = Math.min(ground, terrainRelief(x, z, out))
      const groundY = BASE_GROUND_Y + ground
      fp.baseY = groundY - RIDGE_BURY
      const top = Math.min(groundY + wanted, ceiling)
      fp.topY = top
      // The geometry's crest is at y = 1 in one section only: scale so that section is the top.
      dummy.position.set(cx, fp.baseY, cz)
      dummy.rotation.set(0, -yaw, 0)
      dummy.scale.set(length, top - fp.baseY, depth)
      dummy.updateMatrix()
      const color = new THREE.Color().setHSL(hue, layer.sat, layer.light + lightJ)
      instances.push({ matrix: dummy.matrix.clone(), color })
      footprints.push(fp)
    }
  })
  return { instances, footprints, dropped }
}

/**
 * What the horizon-peaks pool holds, the one call Scenery makes: the
 * candidate's cones are ALWAYS rolled (the terrain dice), and replaced by the
 * ridge when `rngRidge` is given (`?ridge=legacy` passes null).
 */
export function rangeInstances(track: RangeTrack, rngTerrain: () => number, rngRidge: (() => number) | null): { placed: RangeInstance[]; ridge: RidgeLayout | null } {
  const legacy = legacyRangePeaks(track, rngTerrain)
  const ridge = rngRidge ? layoutRidge(track, rngRidge) : null
  return { placed: ridge ? ridge.instances : legacy, ridge }
}

/** The tunnel's two portals as loop fractions (Track's trench). */
export function tunnelPortals(track: Track): number[] {
  const c = track.trenchCenterFraction
  const o = trenchPortalOffset()
  return [c - o, c + o]
}
