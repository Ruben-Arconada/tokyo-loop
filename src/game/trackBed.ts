// Explicit `.ts` on the one runtime import (same reason as worldHash.ts): this
// module is pure numbers on purpose so the node test runner can load it, and
// node's resolver will not guess an extension.
import { mulberry32 } from './Rng.ts'

// ————————————————————————————————————————————————————————————————
// The ballast bed, as numbers.
//
// For the game's whole life the bed was triangulated facing DOWN: the ribbon
// pushed its +normal edge first and indexed it (a,b,c, b,d,c), FrontSide
// culled every triangle from every camera, and the sleepers floated 0.4 units
// above the embankment's olive crown. Nobody ever saw the gravel — which also
// means nothing that was tuned against it (the winter ×1.65, the contact
// pads sitting 2.8 cm UNDER it) was ever tuned at all.
//
// So this module holds everything about the bed that can be checked without
// a GPU: the cross-section, the triangulation (with a test that fails on the
// old winding), the artwork as raw pixels, and the wet-weather darkening.
// Game.ts and signage.ts only wrap these in three objects.
// ————————————————————————————————————————————————————————————————

// ── Cross-section ───────────────────────────────────────────────────────────
// Heights are relative to the rail-head height the track curve returns,
// widths to the centreline. A real 道床, not the flat ±4.2 carpet it replaced:
// a crown the sleepers bed into and a shoulder running down to the formation.
export const BALLAST_SECTION = {
  /**
   * Half-width of the flat crown. Deliberately the platform clearance
   * (`PLATFORM_GEOM.inner` in City.ts): at a station the crown runs flush into
   * the platform wall and the shoulder is swallowed by the slab, so the bed
   * dies against the wall instead of climbing it. 6.0 across is also 1.4× the
   * 4.3-unit car body — inside the 1.15–1.45 band a real formation keeps.
   */
  crownHalf: 3.0,
  /** Crown surface: the 0.15-thick sleepers (centred at −0.02) stand 8.5 cm proud of it. */
  crownDrop: -0.03,
  /** Half-width at the shoulder's foot. */
  footHalf: 4.7,
  /**
   * Foot height: 8 cm UNDER the embankment crown (EMBANKMENT.crownDrop =
   * −0.48), so the shoulder dives into the earth with no seam to z-fight —
   * what shows is a shoulder ending about 4.4 units out.
   */
  footDrop: -0.56,
} as const

// ── Texture mapping ─────────────────────────────────────────────────────────
/** Nominal sleeper pitch. Game lays `floor(length / pitch)` boards, so the true pitch is a hair over this. */
export const SLEEPER_PITCH = 1.7

/** One decision for both the honey tint and its protection from minification.
 * Use the original wrapped interval, including the boards just before Nagoya. */
export function isStopSleeper(t: number, markerTs: readonly number[], trackLen: number) {
  for (const mt of markerTs) {
    if (Math.abs((((t - mt) % 1) + 1.5) % 1 - 0.5) * trackLen < 26) return true
  }
  return false
}

/** The board itself (BoxGeometry in Game.ts): length across the track, height, width along it. */
export const SLEEPER_BOARD = { length: 3.4, height: 0.15, width: 0.95, centreDrop: -0.02 } as const
/** Lateral offset of each rail's centreline. */
export const RAIL_OFFSET = 0.75
/**
 * One texture tile runs exactly this many sleepers along the track. The bed's
 * v coordinate is `sleeperIndex / SLEEPERS_PER_TILE`, which is what keeps the
 * painted footprints and contact shadows under the real boards all the way
 * round the ring.
 */
export const SLEEPERS_PER_TILE = 5
/** Half the lateral span one atlas tile covers — a little past the foot, so the hidden hem is where the two tiles bleed into each other at coarse mips. */
export const BALLAST_TILE_HALF_SPAN = 4.8

/**
 * The atlas: two 512×256 tiles side by side, bare gravel on the left and the
 * same bed under snow on the right. Winter moves the open-air stretch of the
 * bed onto the right tile by rewriting u (one-off, on the season change); the
 * covered tunnel keeps the left one, because snow does not fall inside a box.
 *
 * Wider than tall on purpose. Every camera in the game looks ALONG the track
 * or down at it from a few units up, so the lateral axis is the one seen
 * face-on while the long axis is foreshortened 3–10×: the texels go where the
 * screen can show them. 1024×256 is also exactly the byte budget of the
 * 512² the plan allowed.
 */
export const BALLAST_ATLAS = { width: 1024, height: 256, tileWidth: 512 } as const

/** u of a lateral offset within the left (dry) tile. The snow tile is the same plus 0.5. */
export function ballastU(lateral: number): number {
  return ((lateral + BALLAST_TILE_HALF_SPAN) / (2 * BALLAST_TILE_HALF_SPAN)) * 0.5
}

// ── Geometry ────────────────────────────────────────────────────────────────

/** One station along the bed: the centreline at rail-head height, the unit tangent there, and how far round we are. */
export interface BedSample {
  x: number
  y: number
  z: number
  tx: number
  ty: number
  tz: number
  /** Distance along the track in texture tiles (sleeper index ÷ SLEEPERS_PER_TILE). */
  v: number
}

export interface BallastBedBuffers {
  positions: Float32Array
  normals: Float32Array
  /** Bare-gravel mapping: everything on the left tile. */
  uvDry: Float32Array
  /** Winter mapping: open-air segments on the snow tile, covered ones unchanged. */
  uvSnow: Float32Array
  indices: Uint16Array | Uint32Array
}

/** Lateral position of the six vertices of one ring, from the −normal foot to the +normal foot. */
const RING_LATERAL = [
  -BALLAST_SECTION.footHalf,
  -BALLAST_SECTION.crownHalf,
  -BALLAST_SECTION.crownHalf,
  BALLAST_SECTION.crownHalf,
  BALLAST_SECTION.crownHalf,
  BALLAST_SECTION.footHalf,
]
const RING_DROP = [
  BALLAST_SECTION.footDrop,
  BALLAST_SECTION.crownDrop,
  BALLAST_SECTION.crownDrop,
  BALLAST_SECTION.crownDrop,
  BALLAST_SECTION.crownDrop,
  BALLAST_SECTION.footDrop,
]
/** Which of the three faces each ring vertex shades as: 0 = −shoulder, 1 = crown, 2 = +shoulder. */
const RING_FACE = [0, 0, 1, 1, 2, 2]
export const BED_VERTS_PER_RING = 6
export const BED_VERTS_PER_SEGMENT = BED_VERTS_PER_RING * 2

/**
 * Builds the bed as one strip of trapezoidal segments between consecutive
 * samples.
 *
 * Three decisions here are load-bearing:
 *
 * · WINDING. Ring vertices run from the −normal side to the +normal side
 *   (normal = (−tz, 0, tx), the convention every ribbon in Game.ts uses) and
 *   each quad is indexed (a,b,c, b,d,c). (b−a)×(c−a) is then normal×tangent,
 *   which is +Y. The original bed listed +normal FIRST with the same index
 *   order and so faced the ground; the test rebuilds that mistake and fails.
 *
 * · The crown edges are DOUBLED (six vertices for a four-point profile) and
 *   the normals are analytic per face, so the crown shades flat and the
 *   shoulder catches a low sun as its own plane. Averaged normals turned the
 *   trapezoid into a soft hump with a gradient right across the four-foot.
 *
 * · Segments do NOT share vertices. Winter moves a segment onto the snow
 *   tile by adding 0.5 to u, and a shared ring between a snowy segment and a
 *   covered one would interpolate u across the whole atlas — fourteen units
 *   of smeared texture at each tunnel mouth. Unshared rings also let v restart
 *   near zero on every segment instead of climbing to ~1500 round the loop.
 *
 * `covered(i)` says whether segment i (samples[i] → samples[i+1]) sits under
 * the tunnel lining.
 */
export function buildBallastBed(samples: readonly BedSample[], covered: (segment: number) => boolean): BallastBedBuffers {
  const segments = samples.length - 1
  const vertCount = segments * BED_VERTS_PER_SEGMENT
  const positions = new Float32Array(vertCount * 3)
  const normals = new Float32Array(vertCount * 3)
  const uvDry = new Float32Array(vertCount * 2)
  const uvSnow = new Float32Array(vertCount * 2)
  const indices = vertCount > 65535 ? new Uint32Array(segments * 18) : new Uint16Array(segments * 18)

  const shoulderRun = BALLAST_SECTION.footHalf - BALLAST_SECTION.crownHalf
  const shoulderFall = BALLAST_SECTION.crownDrop - BALLAST_SECTION.footDrop
  const faceNormal = [0, 0, 0, 0, 0, 0, 0, 0, 0]

  let vi = 0
  let ii = 0
  for (let s = 0; s < segments; s++) {
    const vBase = Math.floor(samples[s].v)
    const snowShift = covered(s) ? 0 : 0.5
    for (let r = 0; r < 2; r++) {
      const p = samples[s + r]
      // Horizontal unit normal, driver's right — same construction as the
      // embankment and the rails, so the three can never disagree on a side.
      const nLen = Math.hypot(p.tz, p.tx) || 1
      const nx = -p.tz / nLen
      const nz = p.tx / nLen
      // The three face normals: (lateral slope vector) × tangent, with the
      // slope vector always pointing toward +normal. Crown: n × T.
      // −shoulder climbs toward the crown (+fall), +shoulder falls away (−fall).
      for (let f = 0; f < 3; f++) {
        const sy = f === 0 ? shoulderFall : f === 2 ? -shoulderFall : 0
        const sx = f === 1 ? nx : nx * shoulderRun
        const sz = f === 1 ? nz : nz * shoulderRun
        const cx = sy * p.tz - sz * p.ty
        const cy = sz * p.tx - sx * p.tz
        const cz = sx * p.ty - sy * p.tx
        const len = Math.hypot(cx, cy, cz) || 1
        faceNormal[f * 3] = cx / len
        faceNormal[f * 3 + 1] = cy / len
        faceNormal[f * 3 + 2] = cz / len
      }
      const v = p.v - vBase
      for (let k = 0; k < BED_VERTS_PER_RING; k++) {
        const lateral = RING_LATERAL[k]
        positions[vi * 3] = p.x + nx * lateral
        positions[vi * 3 + 1] = p.y + RING_DROP[k]
        positions[vi * 3 + 2] = p.z + nz * lateral
        const f = RING_FACE[k] * 3
        normals[vi * 3] = faceNormal[f]
        normals[vi * 3 + 1] = faceNormal[f + 1]
        normals[vi * 3 + 2] = faceNormal[f + 2]
        const u = ballastU(lateral)
        uvDry[vi * 2] = u
        uvDry[vi * 2 + 1] = v
        uvSnow[vi * 2] = u + snowShift
        uvSnow[vi * 2 + 1] = v
        vi++
      }
    }
    const base = s * BED_VERTS_PER_SEGMENT
    for (let k = 0; k < BED_VERTS_PER_RING; k += 2) {
      const a = base + k
      const b = base + k + 1
      const c = base + BED_VERTS_PER_RING + k
      const d = base + BED_VERTS_PER_RING + k + 1
      indices[ii++] = a
      indices[ii++] = b
      indices[ii++] = c
      indices[ii++] = b
      indices[ii++] = d
      indices[ii++] = c
    }
  }
  return { positions, normals, uvDry, uvSnow, indices }
}

/**
 * Index list for a two-vertex-per-ring ribbon whose rings list the +normal
 * edge FIRST (the beaten-earth wear band, which is built that way and used to
 * borrow the bed's upside-down indices). Faces the sky.
 */
export function ribbonIndicesPlusFirst(segments: number): number[] {
  const out: number[] = []
  for (let i = 0; i < segments; i++) {
    const a = i * 2
    const b = i * 2 + 1
    const c = (i + 1) * 2
    const d = (i + 1) * 2 + 1
    out.push(a, c, b, b, c, d)
  }
  return out
}

// ── Colour ──────────────────────────────────────────────────────────────────

export type Rgb = readonly [number, number, number]

export function srgbToLinear(c8: number): number {
  const c = c8 / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export function linearToSrgb8(v: number): number {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
  return Math.max(0, Math.min(255, Math.round(c * 255)))
}

/** Rec.709 luma of a linear triplet. */
export function lumaOf(rgb: Rgb): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}

/**
 * The sleepers' wood, as the HSL ranges Game.ts rolls each board from (hue,
 * saturation, lightness: base + roll × span, in the linear working space).
 * Kept here because the bed's artwork needs the same colour: see
 * `sleeperMeanLinear`.
 */
export const SLEEPER_WOOD = {
  hue: 0.075,
  hueSpan: 0.015,
  sat: 0.26,
  satSpan: 0.1,
  light: 0.085,
  lightSpan: 0.035,
} as const

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * 6 * (2 / 3 - t)
  return p
}

/** The average board, linear RGB: the HSL ranges above evaluated at their midpoints. */
export function sleeperMeanLinear(): [number, number, number] {
  const h = SLEEPER_WOOD.hue + SLEEPER_WOOD.hueSpan / 2
  const s = SLEEPER_WOOD.sat + SLEEPER_WOOD.satSpan / 2
  const l = SLEEPER_WOOD.light + SLEEPER_WOOD.lightSpan / 2
  const q = l <= 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)]
}

// ── Artwork calibration ─────────────────────────────────────────────────────
// Everything an art pass would want to nudge, in one place. Colours are sRGB
// 0–255 as you would pick them, and each is the MEAN the zone reaches once the
// gravel grain averages out (the grain is normalised to 1 in linear light, so
// what is written here is what a distant mip shows).
//
// The one hard constraint is Haruto's: the boards render LIGHT (≈109,100,96 in
// the cab at 10:30), so the gravel has to be the DARK one — rust-brown, luma
// 55–80 between the rails and 70–95 on the shoulder on screen, at least 20
// under the board — or the sleeper ladder and the honey braking guide dissolve
// into the bed. A bed at the old texture's tone (≈ the board's own luma) is
// exactly the failure the test guards against.
export const BALLAST_PALETTE = {
  /** Between the rails: brake dust and oil, the darkest gravel on the bed. */
  fourFoot: [66, 51, 40] as Rgb,
  /** From each rail out to the sleeper ends. */
  cess: [72, 57, 45] as Rgb,
  /** The crown beyond the sleeper ends — where the cab reads "beside the heads". */
  outer: [80, 65, 52] as Rgb,
  /** The shoulder: cleaner stone, a step lighter so the section reads from outside. */
  shoulder: [92, 77, 62] as Rgb,
  /** The stain under each rail. */
  rust: [58, 37, 27] as Rgb,
  /** How far the rust band blends in at the rail's centreline (0–1) and its half-width in units. */
  rustStrength: 0.6,
  rustHalfWidth: 0.2,
  /** Oil streak down the centreline: peak darkening and half-width. */
  oilStrength: 0.22,
  oilHalfWidth: 0.2,
  /** Baked contact shadow round each board: peak darkening and how far it reaches past the board's edge. */
  contactStrength: 0.5,
  contactReach: 0.17,
  /** Low-frequency mottling, ± fraction of the zone tone. Kept small: the tile repeats every five sleepers. */
  mottle: 0.07,
  // Winter. The boards stay bare and dark (the ladder must keep reading on
  // white), so snow only has to lie BETWEEN them — and stay a step dirtier
  // than the open field, or the formation vanishes into it. For scale: the
  // plain's own snow (frost vertex colour × ground texture × the winter
  // counter-tint in Game.ts) works out near sRGB 140 as an albedo.
  // A touch WARM on purpose: the sky's fill light is blue, and a neutral
  // albedo came out lilac beside the field, whose counter-tint already
  // cancels it. These render neutral; do not "fix" them to grey.
  snowShoulder: [130, 128, 123] as Rgb,
  snowOuter: [126, 124, 119] as Rgb,
  snowFourFoot: [119, 117, 112] as Rgb,
  /** Slush along each rail: how strongly the gravel wins there. */
  slushStrength: 0.75,
  /** Fraction of gravel showing through the snow, between the rails and out on the shoulder. */
  snowGapFourFoot: 0.26,
  snowGapShoulder: 0.03,
  /** Drift shadow where the snow banks against each board. */
  snowContactStrength: 0.3,
} as const

// ── The painted footprints ──────────────────────────────────────────────────
// Each board's footprint is painted on the bed in the board's own mean colour,
// at the board's own mean size (Game.ts scales boards 0.97–1.03 × 0.95–1.05
// around SLEEPER_BOARD, so the mean IS the nominal box).
//
// This is what lets the sleepers be culled by distance with no visible cut:
// near the camera a real board sits on its footprint (a narrow board leaves a
// 2 cm rim of its own colour, which reads as board), and where boards are no
// longer drawn the footprints carry the same ladder at the same tone. It only
// works while the paint stays the exact mean of SLEEPER_WOOD — the test pins
// that — and while nothing tints the bed without tinting the boards (which is
// why winter is a second tile and not a colour multiplier, and why WET below
// darkens both by the same factor).

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/**
 * Paints the atlas into `out` (RGBA, width × height from BALLAST_ATLAS, row 0
 * = v 0) and returns it. Pure and seeded with its OWN generator: artwork has
 * to look the same in every world and on every load, and must never draw from
 * signage's shared sequence, where one extra call re-grains every texture
 * made after it.
 *
 * Per pixel rather than canvas blobs: there is no antialiasing for two
 * engines to disagree about, and the zone means come out exact — which is
 * what makes the contrast gate a number and not a hope.
 */
export function paintBallastAtlas(out: Uint8Array | Uint8ClampedArray = new Uint8Array(BALLAST_ATLAS.width * BALLAST_ATLAS.height * 4)) {
  const W = BALLAST_ATLAS.tileWidth
  const H = BALLAST_ATLAS.height
  const rand = mulberry32(0x0ba1_1a57)
  const P = BALLAST_PALETTE
  const lin = (c: Rgb): [number, number, number] => [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])]
  const fourFoot = lin(P.fourFoot)
  const cess = lin(P.cess)
  const outer = lin(P.outer)
  const shoulder = lin(P.shoulder)
  const rust = lin(P.rust)
  const snowShoulder = lin(P.snowShoulder)
  const snowOuter = lin(P.snowOuter)
  const snowFourFoot = lin(P.snowFourFoot)
  const board = sleeperMeanLinear()

  const pxPerUnitX = W / (2 * BALLAST_TILE_HALF_SPAN)
  const tileLength = SLEEPER_PITCH * SLEEPERS_PER_TILE
  const pxPerUnitY = H / tileLength

  // ── Gravel: a jittered-grid Voronoi, one stone per cell ──
  // Cells of 4 × 2.56 px are stones of about 7.5 cm in both axes once the
  // atlas's two texel densities are undone. Rows wrap, so the tile repeats
  // along the track with no seam; columns need not (u is clamped).
  const COLS = 128
  const ROWS = 100
  const cellW = W / COLS
  const cellH = H / ROWS
  const stoneX = new Float32Array(COLS * ROWS)
  const stoneY = new Float32Array(COLS * ROWS)
  const stoneTone = new Float32Array(COLS * ROWS)
  const stoneWarm = new Float32Array(COLS * ROWS)
  for (let i = 0; i < COLS * ROWS; i++) {
    stoneX[i] = 0.15 + rand() * 0.7
    stoneY[i] = 0.15 + rand() * 0.7
    // Mostly mid stones, a tail of pale chips and dark ones.
    const roll = rand()
    stoneTone[i] = 0.62 + roll * roll * 0.5 + rand() * 0.42
    // Warm/cool drift per stone: >0 rustier, <0 greyer.
    stoneWarm[i] = (rand() - 0.5) * 0.24
  }
  const grain = new Float32Array(W * H)
  const warm = new Float32Array(W * H)
  let grainSum = 0
  for (let y = 0; y < H; y++) {
    const cy = Math.floor(y / cellH)
    for (let x = 0; x < W; x++) {
      const cx = Math.floor(x / cellW)
      let f1 = Infinity
      let f2 = Infinity
      let nearest = 0
      for (let oy = -1; oy <= 1; oy++) {
        const ry = (cy + oy + ROWS) % ROWS
        for (let ox = -1; ox <= 1; ox++) {
          const rx = cx + ox
          if (rx < 0 || rx >= COLS) continue
          const i = ry * COLS + rx
          // Distances in WORLD units, so stones come out round on the ground
          // even though the atlas is denser across the track than along it.
          const dx = ((rx + stoneX[i]) * cellW - (x + 0.5)) / pxPerUnitX
          const dy = ((cy + oy + stoneY[i]) * cellH - (y + 0.5)) / pxPerUnitY
          const d = dx * dx + dy * dy
          if (d < f1) {
            f2 = f1
            f1 = d
            nearest = i
          } else if (d < f2) {
            f2 = d
          }
        }
      }
      // Dark crevice where two stones meet.
      const edge = Math.sqrt(f2) - Math.sqrt(f1)
      const g = stoneTone[nearest] * mix(0.5, 1, smooth(0, 0.028, edge))
      grain[y * W + x] = g
      warm[y * W + x] = stoneWarm[nearest]
      grainSum += g
    }
  }
  const grainNorm = (W * H) / grainSum

  // ── Mottling and snow cover: two tileable value-noise lattices ──
  const lattice = (cols: number, rows: number) => {
    const v = new Float32Array(cols * rows)
    for (let i = 0; i < v.length; i++) v[i] = rand()
    return (x: number, y: number): number => {
      const fx = (x / W) * cols
      const fy = (y / H) * rows
      const x0 = Math.min(cols - 1, Math.floor(fx))
      const y0 = Math.floor(fy) % rows
      const x1 = Math.min(cols - 1, x0 + 1)
      const y1 = (y0 + 1) % rows
      const ux = smooth(0, 1, fx - x0)
      const uy = smooth(0, 1, fy - Math.floor(fy))
      return mix(mix(v[y0 * cols + x0], v[y0 * cols + x1], ux), mix(v[y1 * cols + x0], v[y1 * cols + x1], ux), uy)
    }
  }
  const mottleA = lattice(14, 6)
  const mottleB = lattice(40, 16)
  const coverA = lattice(22, 9)
  const coverB = lattice(64, 24)
  // Snow cover as a RANK, not a raw noise value: summed value noise bunches
  // around 0.5, so "gravel where noise < 0.26" would bare 5 % of the bed, not
  // 26 %. Ranking through the tile's own histogram makes the palette's gap
  // numbers mean what they say.
  const coverRank = new Float32Array(W * H)
  {
    const BINS = 512
    const hist = new Float32Array(BINS)
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = 0.6 * coverA(x, y) + 0.4 * coverB(x, y)
        coverRank[y * W + x] = n
        hist[Math.min(BINS - 1, Math.floor(n * BINS))]++
      }
    }
    let acc = 0
    for (let i = 0; i < BINS; i++) {
      const h = hist[i]
      hist[i] = (acc + h / 2) / (W * H)
      acc += h
    }
    for (let i = 0; i < coverRank.length; i++) coverRank[i] = hist[Math.min(BINS - 1, Math.floor(coverRank[i] * BINS))]
  }

  const boardHalfLength = SLEEPER_BOARD.length / 2
  const boardHalfWidth = SLEEPER_BOARD.width / 2

  // Everything that depends only on the lateral position is worked out once
  // per column: the bed's profile is the same on every row, and doing it per
  // pixel tripled the time this takes at load.
  const zone = new Float32Array(W * 3)
  const snowZone = new Float32Array(W * 3)
  const oilAt = new Float32Array(W)
  const snowGapAt = new Float32Array(W)
  const slushAt = new Float32Array(W)
  const outXAt = new Float32Array(W)
  for (let x = 0; x < W; x++) {
    const a = Math.abs((x + 0.5 - W / 2) / pxPerUnitX)
    const s1 = smooth(RAIL_OFFSET - 0.2, RAIL_OFFSET + 0.2, a)
    const s2 = smooth(boardHalfLength - 0.15, boardHalfLength + 0.25, a)
    const s3 = smooth(BALLAST_SECTION.crownHalf - 0.2, BALLAST_SECTION.crownHalf + 0.2, a)
    const rustAmt = P.rustStrength * Math.exp(-(((a - RAIL_OFFSET) / P.rustHalfWidth) ** 2))
    for (let c = 0; c < 3; c++) {
      const tone = mix(mix(mix(fourFoot[c], cess[c], s1), outer[c], s2), shoulder[c], s3)
      zone[x * 3 + c] = mix(tone, rust[c], rustAmt)
      snowZone[x * 3 + c] = mix(mix(snowFourFoot[c], snowOuter[c], s2), snowShoulder[c], s3)
    }
    oilAt[x] = P.oilStrength * Math.exp(-((a / P.oilHalfWidth) ** 2))
    // Snow lies deepest on the shoulder, thins between the rails and gives
    // way to slush along each rail, where the wheels keep it off.
    snowGapAt[x] = mix(P.snowGapFourFoot, P.snowGapShoulder, smooth(RAIL_OFFSET, BALLAST_SECTION.crownHalf, a))
    slushAt[x] = P.slushStrength * Math.exp(-(((a - RAIL_OFFSET) / (P.rustHalfWidth * 1.3)) ** 2))
    outXAt[x] = Math.max(0, a - boardHalfLength)
  }

  // sRGB encode through a table: three `pow` per texel was the other third.
  // 4096 steps keep the error under half an 8-bit level; the footprints skip
  // the table altogether so they stay the exact board colour.
  const ENCODE_STEPS = 4096
  const encode = new Uint8Array(ENCODE_STEPS + 1)
  for (let i = 0; i <= ENCODE_STEPS; i++) encode[i] = linearToSrgb8(i / ENCODE_STEPS)
  const enc = (v: number): number => encode[v >= 1 ? ENCODE_STEPS : v <= 0 ? 0 : (v * ENCODE_STEPS + 0.5) | 0]
  const boardR = linearToSrgb8(board[0])
  const boardG = linearToSrgb8(board[1])
  const boardB = linearToSrgb8(board[2])

  for (let y = 0; y < H; y++) {
    // Position along the track in sleeper pitches; boards sit on the integers.
    const along = ((y + 0.5) / H) * SLEEPERS_PER_TILE
    const outY = Math.max(0, Math.abs(along - Math.round(along)) * SLEEPER_PITCH - boardHalfWidth)
    for (let x = 0; x < W; x++) {
      const dry = (y * BALLAST_ATLAS.width + x) * 4
      const snow = dry + W * 4
      out[dry + 3] = 255
      out[snow + 3] = 255
      // Under the board: flat paint in the board's mean colour, on both tiles.
      const outX = outXAt[x]
      if (outX === 0 && outY === 0) {
        out[dry] = out[snow] = boardR
        out[dry + 1] = out[snow + 1] = boardG
        out[dry + 2] = out[snow + 2] = boardB
        continue
      }
      const i = y * W + x
      const g = grain[i] * grainNorm
      const fine = mottleB(x, y)
      // Baked contact shadow: darkest against the board, gone `contactReach` out.
      const contact = 1 - smooth(0, P.contactReach, Math.hypot(outX, outY))
      const shade = (1 - oilAt[x] * (0.45 + 0.55 * fine)) * (1 + P.mottle * (2 * (0.65 * mottleA(x, y) + 0.35 * fine) - 1)) * g * (1 - P.contactStrength * contact)
      // Per-stone warm/cool drift: red up as blue goes down, so the mean stays put.
      const r = zone[x * 3] * shade * (1 + warm[i])
      const gr = zone[x * 3 + 1] * shade
      const b = zone[x * 3 + 2] * shade * (1 - warm[i])
      out[dry] = enc(r)
      out[dry + 1] = enc(gr)
      out[dry + 2] = enc(b)

      // The snow tile: the same stones wherever the cover breaks — along the
      // rails, against the boards, and in the ranked gaps — and snow elsewhere,
      // a shade darker where it banks against a board.
      const gap = snowGapAt[x]
      const cover = smooth(gap - 0.06, gap + 0.06, coverRank[i]) * (1 - slushAt[x]) * (1 - 0.55 * contact)
      const snowTone = (1 + 0.05 * (g - 1)) * (1 - P.snowContactStrength * contact)
      // Wet stone under snow reads darker than dry stone.
      out[snow] = enc(mix(r * 0.8, snowZone[x * 3] * snowTone, cover))
      out[snow + 1] = enc(mix(gr * 0.8, snowZone[x * 3 + 1] * snowTone, cover))
      out[snow + 2] = enc(mix(b * 0.8, snowZone[x * 3 + 2] * snowTone, cover))
    }
  }
  return out
}

// ── Wet weather (SUE-4, the minimal version) ────────────────────────────────
// No shader, no specular, no puddles: when it rains the bed, the boards, the
// plain and the embankment simply get darker, and they take as long to dry as
// the railhead takes to grip again. Three colour multipliers on materials
// that already exist — the same mechanism winter's counter-tint uses.
export const WET = {
  /** Seconds the railhead (and so the ground) stays wet after the rain stops. Train adhesion reads the same number. */
  lingerSeconds: 75,
  /**
   * Seconds from the first drops to a fully dark bed. Diego's sync row wants
   * the drop to be THERE within five seconds of the rain being audible.
   */
  riseSeconds: 3.5,
  /** Albedo multipliers when soaked. Screen luma moves by roughly the 0.45 power of these: 0.68 ≈ −16 %. */
  ballast: 0.68,
  /** The boards darken with the bed — wet wood does, and the baked footprints (same material as the bed) must keep matching them. */
  sleepers: 0.68,
  ground: 0.74,
  embankment: 0.72,
} as const

/**
 * One frame of the wetness clock (0 dry … 1 soaked).
 *
 * Rising is a timed ramp. Drying follows `lingerSeconds` exactly — the same
 * countdown that restores adhesion — so the ground finishes drying on the
 * frame the "carril mojado" advisory clears, with no step at either end. It
 * can only go DOWN once the rain has stopped: a two-second shower must not
 * keep darkening the ground after the sky has closed.
 */
export function nextWetness(current: number, falling: boolean, lingerSeconds: number, dt: number): number {
  if (falling) return Math.min(1, current + dt / WET.riseSeconds)
  return Math.min(current, Math.max(0, lingerSeconds / WET.lingerSeconds))
}

/** Colour multiplier for a surface whose soaked albedo is `soaked` × dry. */
export function wetMultiplier(wetness: number, soaked: number): number {
  return 1 + (soaked - 1) * wetness
}
