// Explicit `.ts` imports: test/ridgeLayout.test.ts runs this under node's own
// runner (Scenery cannot load there).
import * as THREE from 'three'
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
/** Fuji's lathe profile: radius at height fraction h01 (Scenery's fujiProfile). */
export const fujiRadiusAt = (h01: number) => Math.max(0.001, Math.pow(1 - h01, 1.45)) * FUJI.r

/** Arcs of the ring the far range leaves open (loop fractions). */
export const RANGE_GAPS = Object.freeze({
  /** The bay: the horizon stays open for the sea. */
  bay: [0.7, 0.95] as const,
  /** The hill: the mountain road's own range lives here. */
  hill: [0.19, 0.31] as const,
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
    if (tt > 0.7 && tt < 0.95) continue // bay arc: keep the horizon open for the sea
    if (tt > 0.19 && tt < 0.31) continue // hill arc: the road's own range lives here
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
 */
export const RIDGE_LAYERS = Object.freeze([
  { out: [1720, 1880], height: [150, 210], hue: 0.38, sat: 0.25, light: 0.3, count: 40 },
  { out: [1960, 2140], height: [190, 260], hue: 0.46, sat: 0.18, light: 0.45, count: 40 },
  { out: [2200, 2420], height: [230, 320], hue: 0.56, sat: 0.12, light: 0.62, count: 40 },
] as const)

/**
 * The furthest a skyline tower stands from the line (Scenery.buildSkylineRing:
 * outer band 260 + 950, ±100 jitter in x and z, half-diagonal ≤ 53): every
 * ridge's front foot stays behind it, so no tower ever rises from behind a mountain.
 */
export const SKYLINE_REACH = 1210 + 100 * Math.SQRT2 + 53

/**
 * Below 1 so that even the palest instance after the winter repaint (the
 * 'mountain' pull toward SNOW_RANGE is ×1.2, so up to ≈1.07 per channel)
 * stays at or under the sky floor (skyFloor) it is tinted by.
 */
export const RIDGE_SKY_GAIN = 0.92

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

/** Highest view elevation (direction y) any crest reaches from the line; the floor is taken up to here (test: crestsUnder). */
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
  const m = sstep(0, 0.22, h)
  const t = sstep(0.18, 0.62, h)
  const band = (1 - sstep(BAND[0], BAND[1], h)) * d.band
  return [0, 1, 2].map((i) => {
    const grad = enc((d.bottom[i] + (d.mid[i] - d.bottom[i]) * m) * (1 - t) + d.top[i] * t)
    const haze = towardSun ? d.sunTint[i] : d.horizon[i]
    return grad + (haze - grad) * band
  })
}

/**
 * The darkest the sky gets, per channel, anywhere a ridge can have sky
 * right above it: over every elevation from the horizon to RIDGE_SKY_TOP,
 * with or without the sun's lean on the band. Output space.
 */
export function skyFloor(d: DomeColours): number[] {
  const out = [Infinity, Infinity, Infinity]
  for (let h = 0; h <= RIDGE_SKY_TOP + 1e-9; h += 0.005) {
    for (const sun of [false, true]) domeAt(d, h, sun).forEach((v, i) => (out[i] = Math.min(out[i], v)))
  }
  return out
}

/**
 * What a ridge's CREST comes out as, per channel, output space. The range is
 * drawn UNLIT and UNFOGGED (MeshBasicMaterial, fog and tone mapping off):
 * its crest is its layer's fraction (the instance colour, after the
 * seasonal repaint) of the darkest sky that can stand above it, so it is
 * never lighter than that sky. Fogged, the far layer tended to the fog
 * colour — which IS the band, paler than the sky a few degrees up at noon
 * and at dusk (kiyomizu-exterior-dusk: crest 142 against 138 above it);
 * lit, the near layer was black facets by day and paler than the navy sky
 * at night.
 */
export function ridgeShade(instance: readonly number[], floor: readonly number[]): number[] {
  return instance.map((v, i) => enc(Math.min(1, v * RIDGE_SKY_GAIN * dec(floor[i]))))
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
export function ridgeTexel(instance: readonly number[], floor: readonly number[], horizon: readonly number[], v: number): number[] {
  const f = ridgeFade(v)
  return instance.map((c, i) => {
    const crest = Math.min(1, c * RIDGE_SKY_GAIN * dec(floor[i]))
    return enc(crest + (dec(horizon[i]) - crest) * f)
  })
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
export function lineViewpoints(track: RangeTrack, step = 0.002): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  for (let t = 0; t < 1; t += step) {
    const p = track.pointAt(t)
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
  return Math.hypot(ea, ec)
}

/** The ridge's crest elevation from `v` (radians) — the crest taken at its nearest point, which over-states it. */
export function ridgeElevation(f: RidgeFootprint, v: THREE.Vector3): number {
  return Math.atan2(f.topY - v.y, Math.max(1, footprintDistance(f, v)))
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Whether any part of the ridge lies within FUJI_FRAME_HALF of Fuji's bearing from `v`: the two can be in one frame. */
export function sharesFrameWithFuji(f: RidgeFootprint, v: { x: number; z: number }): boolean {
  const bF = Math.atan2(FUJI.z - v.z, FUJI.x - v.x)
  for (const [x, z] of [...ridgeCorners(f), [f.cx, f.cz] as [number, number]]) {
    if (Math.abs(wrap(Math.atan2(z - v.z, x - v.x) - bF)) < FUJI_FRAME_HALF) return true
  }
  return false
}

/**
 * Whether the ridge stands between `v` and Fuji: nearer than Fuji's foot and
 * overlapping the bearing span Fuji's foot covers from there. The ridge's
 * crest is always above the plain, so ANY overlap hides some of the mountain.
 */
export function ridgeHidesFuji(f: RidgeFootprint, v: THREE.Vector3): boolean {
  const dF = Math.hypot(FUJI.x - v.x, FUJI.z - v.z)
  const footR = fujiRadiusAt((0 - FUJI.baseY) / FUJI.h)
  // Anything nearer than Fuji's axis on a shared bearing is either in front
  // of its flank or standing inside its skirt (FUJI_CLEAR keeps it out of there).
  if (footprintDistance(f, v) >= dF) return false
  const bF = Math.atan2(FUJI.z - v.z, FUJI.x - v.x)
  const halfF = Math.asin(Math.min(1, footR / dF))
  let lo = Infinity
  let hi = -Infinity
  for (const [x, z] of ridgeCorners(f)) {
    const b = wrap(Math.atan2(z - v.z, x - v.x) - bF)
    lo = Math.min(lo, b)
    hi = Math.max(hi, b)
  }
  // A span wider than π straddles the bearing straight AWAY from Fuji (the
  // corners wrapped from +π to −π): the ridge is behind the viewer.
  if (hi - lo > Math.PI) return false
  return hi > -halfF && lo < halfF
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
  dropped: { gap: number; fuji: number }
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
  const dropped = { gap: 0, fuji: 0 }
  const dummy = new THREE.Object3D()
  const fujiTan = viewpoints.map((v) => ({ v, e: fujiElevation(v) }))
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
      // Seated on the lowest ground under it (terrain relief, far from the line), skirt buried.
      let ground = Infinity
      for (const [x, z] of [...ridgeCorners(fp), [cx, cz] as [number, number]]) ground = Math.min(ground, terrainRelief(x, z, out))
      const groundY = BASE_GROUND_Y + ground
      fp.baseY = groundY - RIDGE_BURY
      // Wanted height, then Fuji's ceiling from every point of the line.
      let top = groundY + wanted
      for (const { v, e } of fujiTan) {
        if (!sharesFrameWithFuji(fp, v)) continue
        const d = Math.max(1, footprintDistance(fp, v))
        top = Math.min(top, v.y + d * Math.tan(FUJI_SHARE * e) - 0.5)
      }
      fp.topY = top
      if (ridgeOnFuji(fp) || viewpoints.some((v) => ridgeHidesFuji(fp, v))) {
        dropped.fuji++
        continue
      }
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
