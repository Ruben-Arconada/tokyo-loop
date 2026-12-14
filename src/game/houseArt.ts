// Explicit `.ts` on the runtime import (same reason as terrainArt.ts): this
// module is pure numbers on purpose so the node test runner can load it.
import { mulberry32 } from './Rng.ts'
import { HOUSE_STYLE_ATTRIBUTE, HOUSE_WALL_FLAT_U0, HOUSE_WALL_FLAT_U1 } from './houseWall.ts'

// ————————————————————————————————————————————————————————————————
// The house wall, as numbers: the artwork of the two wall variants and the
// metric layout the wall shader (houseWallMaterial.ts) lays it out by.
//
// ── Why the layout is metric ────────────────────────────────────────────────
// Until 0.2.3 every house wore ONE 64² tile — two dark squares on beige —
// stretched over whatever face it landed on: a 5 m gable end and an 8.5 m
// front got the same two windows, a two-storey nikai got two windows three
// metres tall, and the slope spread (walls grown underground on the hill
// flanks) slid the windows down with the bottom of the block.
//
// Now the tile is ONE BAY of ONE STOREY. The shader counts how many bays fit
// the face (the instance's own scale, read off `instanceMatrix`) and how many
// storeys fit the eave height, and measures height from the house's own
// ground (the spread rides in a per-instance attribute). So a window is a
// window-sized window on every face of every house, the skirting sits on the
// ground on the hill too, and two-storey houses get two rows.
//
// ── The two variants (picked by the zone tier, `HOUSE_STYLE`) ───────────────
// · quiet (shitamachi / green): a timber frame — exposed posts at every bay
//   line, a dark koshi-ita board skirting, a nageshi beam over the openings,
//   lime plaster between, and wooden koshi lattice over shoji that glow warm
//   at night.
// · mid (business / bay suburbs): a plain rendered wall on a concrete
//   footing, aluminium sliding sashes with a sill, no visible timber.
//
// The world hash cannot see any of this (it digests where instances sit and
// what colour they were given, never what is drawn on them), and none of it
// draws from a world stream: the artwork has its own FIXED seed, like every
// texture in signage.ts. What the houses DO draw — `rngHouses` dice in the
// legacy window painter — is still drawn, in the same order, by the builder.
// ————————————————————————————————————————————————————————————————

// ── Calibration ─────────────────────────────────────────────────────────────

/** Side of every house texture, in texels. One bay × one storey. */
export const HOUSE_ART_SIZE = 128

/**
 * Width of a bay, in metres: one ken (間), the module every Japanese plan is
 * drawn on. A face gets `round(width / BAY)` bays, at least one — 5..8.5 m
 * houses get three to five, an L-plan wing two or three.
 */
export const HOUSE_BAY_M = 1.82

/**
 * Eave height (metres above the house's own ground) from which a wall is laid
 * out as two storeys. Single-storey blocks top out at 4.1 m and the nikai
 * starts at 3.1 × 1.72 = 5.33 m (Scenery.buildHouseRows), so anything in
 * between is a clean split.
 */
export const HOUSE_TWO_STOREY_M = 4.7

/**
 * The upper storey skips the skirting: its tile is read from this height up,
 * stretched over the whole storey. Equal to the top of the quiet skirting
 * batten so no board shows on a first floor.
 */
export const HOUSE_UPPER_V0 = 0.3

/** Fraction of bays (per window slot) left as plain wall instead of a window. */
export const HOUSE_BLANK_BAY = 0.3

/** Fraction of windows that never light at night — the 0.2.3 painter left a quarter dark too. */
export const HOUSE_DARK_WINDOW = 0.25

/** Texture column every blank bay samples: plain plaster / render in both variants, clear of posts and windows. */
export const HOUSE_PLAIN_U = 0.13

/** Half-width (metres) of the front door plane centred on each block's +Z face; bays it touches stay blank. */
export const HOUSE_DOOR_HALF_M = 0.6

/** Eave shadow: the band (m) under the roof that darkens, and how dark its top edge gets (multiplier). */
export const HOUSE_EAVE_AO_M = 0.55
export const HOUSE_EAVE_AO = 0.62
/** Ground contact: the band (m) above the house's ground that darkens, and its bottom multiplier. */
export const HOUSE_BASE_AO_M = 0.35
export const HOUSE_BASE_AO = 0.72

/**
 * Night glow of the two variants, LINEAR rgb (the glow mask is data, not
 * colour). Shoji paper lit from inside is a deep warm amber; the mid tier's
 * glass behind net curtains a lighter, less orange white. The 0.2.3 window
 * was rgb(255,223,158) sRGB = (1, 0.74, 0.34) linear: the shoji sits a touch
 * warmer than it, the sash a touch cooler.
 */
export const HOUSE_GLOW_QUIET: readonly [number, number, number] = [1.0, 0.66, 0.3]
export const HOUSE_GLOW_MID: readonly [number, number, number] = [1.0, 0.82, 0.52]

/**
 * Per-instance attribute on the wall geometry: how far (m) the block was grown
 * underground by the slope spread. The shader subtracts it to measure height
 * from the house's own ground, so the skirting and the windows stay where a
 * builder would put them on the hill flanks too. Like `aHouseStyle`, it rides
 * on the geometry, where the sectoriser re-packs it with the matrices, and the
 * fingerprint does not read it (the walls' seed table is what it digests).
 */
export const HOUSE_SPREAD_ATTRIBUTE = 'aHouseSpread'

// ── Layout (shared by the shader text and the tests) ────────────────────────

/** Bays on a face this wide. The shader runs the same formula on the instance scale. */
export function houseBays(widthM: number): number {
  return Math.max(1, Math.floor(widthM / HOUSE_BAY_M + 0.5))
}

/** Storeys a wall with this eave height (above its own ground) is laid out as. */
export function houseStoreys(eaveM: number): number {
  return eaveM > HOUSE_TWO_STOREY_M ? 2 : 1
}

/**
 * Tile rectangles, as fractions of the tile (u across the bay, v up the
 * storey). Both painters and the tests read these; the shader only needs
 * `HOUSE_PLAIN_U`, which the test proves lands on plain wall.
 */
export const QUIET_TILE = {
  /** Half a post on each side of the tile: two tiles side by side make one 0.25 m post on the bay line. */
  post: 0.07,
  skirtTop: 0.27,
  battenTop: HOUSE_UPPER_V0,
  window: { u0: 0.2, u1: 0.8, v0: 0.4, v1: 0.76 },
  beam: { v0: 0.79, v1: 0.84 },
} as const

export const MID_TILE = {
  footingTop: 0.1,
  window: { u0: 0.18, u1: 0.82, v0: 0.42, v1: 0.74 },
  sill: { u0: 0.15, u1: 0.85, v0: 0.395, v1: 0.42 },
  /** Fascia under the eave / between storeys. */
  trim: { v0: 0.95, v1: 1.0 },
} as const

// ── Painting ────────────────────────────────────────────────────────────────

export interface HouseArt {
  size: number
  /** sRGB albedo, RGBA, row 0 = bottom of the storey (v = 0). */
  quiet: Uint8ClampedArray
  mid: Uint8ClampedArray
  /** Linear glow masks: R = quiet (shoji), G = mid (sash). B and A unused (A opaque). */
  glow: Uint8ClampedArray
}

type Rgb = readonly [number, number, number]

const PLASTER: Rgb = [236, 230, 216]
const TIMBER: Rgb = [78, 56, 40]
const TIMBER_DARK: Rgb = [52, 37, 27]
const BOARD: Rgb = [92, 66, 47]
const LATTICE: Rgb = [138, 104, 74]
const INTERIOR: Rgb = [48, 43, 38]

const RENDER: Rgb = [228, 222, 210]
const FOOTING: Rgb = [150, 147, 140]
const TRIM: Rgb = [186, 179, 166]
const ALU: Rgb = [170, 176, 182]
const ALU_DARK: Rgb = [128, 134, 140]
const GLASS: Rgb = [70, 86, 102]
const GLASS_SHEEN: Rgb = [112, 130, 146]

/**
 * Paints both variants and the glow mask. Deterministic: a FIXED seed of its
 * own, so the houses look the same in every world (the world seed deals where
 * they stand, not what their plaster looks like).
 */
export function paintHouseArt(shade = true): HouseArt {
  const S = HOUSE_ART_SIZE
  const quiet = new Uint8ClampedArray(S * S * 4)
  const mid = new Uint8ClampedArray(S * S * 4)
  const glow = new Uint8ClampedArray(S * S * 4)
  const rnd = mulberry32(0x40a5e3)
  // Per-column grain for the timber and boards: wood reads by its vertical
  // streaks, so the noise runs down the column instead of per texel.
  const grain = new Float32Array(S)
  for (let i = 0; i < S; i++) grain[i] = rnd() - 0.5

  const put = (buf: Uint8ClampedArray, x: number, y: number, c: Rgb, jitter: number) => {
    const o = (y * S + x) * 4
    buf[o] = c[0] + jitter
    buf[o + 1] = c[1] + jitter
    buf[o + 2] = c[2] + jitter
    buf[o + 3] = 255
  }
  const inside = (u: number, v: number, r: { u0: number; u1: number; v0: number; v1: number }) => u >= r.u0 && u < r.u1 && v >= r.v0 && v < r.v1
  // Baked contact shadows, in the two existing albedo tiles only. The
  // timber lattice and glass sit back from the lintel and both jambs.
  const recess = (u: number, v: number, w: { u0: number; u1: number; v1: number }) =>
    Math.max(0, 1 - 8 * Math.min(w.v1 - v, u - w.u0, w.u1 - u))

  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const fine = (rnd() - 0.5) * 6 // trowel texture on plaster and render
      const o = (y * S + x) * 4
      glow[o + 3] = 255

      // ——— quiet: timber frame ———
      const q = QUIET_TILE
      const w = q.window
      // Frame of the opening, one texel and a half of dark timber round it.
      const fu = 2 / S
      if (u < q.post || u > 1 - q.post) {
        put(quiet, x, y, TIMBER, grain[x] * 14)
      } else if (v >= q.beam.v0 && v < q.beam.v1) {
        put(quiet, x, y, TIMBER, grain[y] * 10)
      } else if (v < q.skirtTop) {
        // Koshi-ita: vertical boards 8 texels wide with a dark seam.
        put(quiet, x, y, x % 8 === 0 ? TIMBER_DARK : BOARD, grain[x] * 12)
      } else if (v < q.battenTop) {
        put(quiet, x, y, TIMBER_DARK, grain[x] * 6)
      } else if (inside(u, v, w)) {
        const edge = u < w.u0 + fu || u >= w.u1 - fu || v < w.v0 + fu || v >= w.v1 - fu
        // Koshi lattice: a 2-texel slat every 6, over the dim room by day.
        const slat = (x - Math.round(w.u0 * S)) % 6 < 2
        const rail = Math.abs(v - (w.v0 + w.v1) / 2) < 1 / S
        const depth = shade ? 18 - 48 * recess(u, v, w) : 0
        put(quiet, x, y, edge ? TIMBER_DARK : slat || rail ? LATTICE : INTERIOR, grain[x] * 8 + depth)
        if (!edge) {
          // Shoji behind the lattice: the paper glows through the gaps, the
          // slats are backlit only faintly, and the kumiko grid of the shoji
          // itself (every 9 texels up) breaks the light into panes.
          const kumiko = (y - Math.round(w.v0 * S)) % 9 === 0
          glow[o] = slat || rail ? 60 : kumiko ? 130 : 255
        }
      } else {
        const post = Math.min(u, 1 - u) - q.post
        const underBeam = v < q.beam.v0 ? q.beam.v0 - v : 1
        const shadow = shade ? 32 * Math.max(0, 1 - 12 * Math.min(post, underBeam)) : 0
        put(quiet, x, y, PLASTER, fine - shadow)
      }

      // ——— mid: rendered wall, aluminium sash ———
      const m = MID_TILE
      const mw = m.window
      if (v >= m.trim.v0) {
        put(mid, x, y, TRIM, fine * 0.5)
      } else if (v < m.footingTop) {
        put(mid, x, y, FOOTING, fine * 1.5)
      } else if (inside(u, v, m.sill)) {
        put(mid, x, y, ALU, shade ? 42 : 0)
      } else if (inside(u, v, mw)) {
        const edge = u < mw.u0 + fu || u >= mw.u1 - fu || v < mw.v0 + fu || v >= mw.v1 - fu
        const mullion = Math.abs(u - 0.5) < 1.5 / S
        if (edge || mullion) {
          put(mid, x, y, mullion ? ALU_DARK : ALU, shade ? -72 * recess(u, v, mw) : 0)
        } else {
          // A diagonal sky reflection across the glass, so it reads as glass
          // and not as a hole in the wall: ONE soft band per pane, the way a
          // sash catches the sky. A repeating stripe (the first cut) read as
          // pen hatching — a drawing of a window, not a window.
          const paneU = u < 0.5 ? (u - mw.u0) / (0.5 - mw.u0) : (u - 0.5) / (mw.u1 - 0.5)
          const paneV = (v - mw.v0) / (mw.v1 - mw.v0)
          const d = paneU * 0.65 + paneV * 0.35
          const band = Math.max(0, 1 - Math.abs(d - 0.42) / 0.12)
          const k = band * band * (3 - 2 * band)
          put(mid, x, y, [
            GLASS[0] + (GLASS_SHEEN[0] - GLASS[0]) * k,
            GLASS[1] + (GLASS_SHEEN[1] - GLASS[1]) * k,
            GLASS[2] + (GLASS_SHEEN[2] - GLASS[2]) * k,
          ], shade ? (u > 0.5 ? 24 : 0) - 48 * recess(u, v, mw) : 0)
          // Net curtain drawn on the right-hand pane: dimmer behind it.
          glow[o + 1] = u > 0.5 ? 170 : 240
        }
      } else {
        const underSill = u >= m.sill.u0 && u < m.sill.u1 && v < m.sill.v0
        const shadow = shade && underSill ? 92 * Math.max(0, 1 - 12 * (m.sill.v0 - v)) : 0
        put(mid, x, y, RENDER, fine - shadow)
      }
    }
  }
  return { size: S, quiet, mid, glow }
}

// ── Shader text ─────────────────────────────────────────────────────────────

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))
const v3 = (c: readonly [number, number, number]) => `vec3(${c.map(f).join(', ')})`

/**
 * Vertex half: per-vertex bay/storey coordinates, the instance's seed and the
 * metric heights the fragment darkens by. Inserted after `begin_vertex`.
 *
 * The wall block (houseWall.ts) is a unit box, so each face's width is the
 * instance's X or Z scale. A bevel quad runs from one wall's edge (that wall's
 * normal) to the next wall's (ITS normal), so the vertex at u = 1 is told to
 * count with the face it closes, not the one whose normal it carries —
 * otherwise a narrow bevel would interpolate across a different bay count and
 * smear a whole tile into five centimetres.
 */
export const HOUSE_WALL_VERTEX_DECL = /* glsl */ `
attribute float ${HOUSE_STYLE_ATTRIBUTE};
attribute float ${HOUSE_SPREAD_ATTRIBUTE};
varying vec2 vHouseTile;
varying vec4 vHouseInfo; // x: style, y: face id 0..3, z: metres above the house's ground, w: metres below the eave
varying vec3 vHouseSeed; // instance x, z, and the face's bay count
`

export const HOUSE_WALL_VERTEX = /* glsl */ `
{
  float sx = 1.0; float sy = 1.0; float sz = 1.0; vec2 seed = vec2(0.0);
#ifdef USE_INSTANCING
  sx = length(instanceMatrix[0].xyz);
  sy = length(instanceMatrix[1].xyz);
  sz = length(instanceMatrix[2].xyz);
  seed = instanceMatrix[3].xz;
#endif
  // The face this vertex belongs to: its own, except the far end of a bevel.
  vec2 n = normal.xz;
  if (uv.x > 0.99) n = vec2(-n.y, n.x);
  bool xFacing = abs(n.x) > 0.5;
  float width = xFacing ? sz : sx;
  float bays = max(1.0, floor(width / ${f(HOUSE_BAY_M)} + 0.5));
  // Face id walked the way houseWall.ts walks them: +Z, +X, -Z, -X.
  float face = xFacing ? (n.x > 0.0 ? 1.0 : 3.0) : (n.y > 0.0 ? 0.0 : 2.0);
  float eave = sy - ${HOUSE_SPREAD_ATTRIBUTE};
  float storeyH = eave / (eave > ${f(HOUSE_TWO_STOREY_M)} ? 2.0 : 1.0);
  float above = (position.y + 0.5) * sy - ${HOUSE_SPREAD_ATTRIBUTE};
  // The bays tile the FLAT of the wall exactly (uv ${f(HOUSE_WALL_FLAT_U0)}..${f(HOUSE_WALL_FLAT_U1)}), so a face
  // starts and ends on a bay line: with uv.x * bays the face started part-way
  // into its first tile — no corner post on that side, and on a five-bay face
  // the first window butted straight into the corner. The bevel past the flat
  // reads the half-post at the start of a tile, so every corner gets a post
  // made of the two faces' half-posts and the chamfer between them.
  float flatU = min(uv.x - ${f(HOUSE_WALL_FLAT_U0)}, ${f(+(HOUSE_WALL_FLAT_U1 - HOUSE_WALL_FLAT_U0).toFixed(4))}) / ${f(+(HOUSE_WALL_FLAT_U1 - HOUSE_WALL_FLAT_U0).toFixed(4))};
  float bevelU = max(uv.x - ${f(HOUSE_WALL_FLAT_U1)}, 0.0) / ${f(+(1 - HOUSE_WALL_FLAT_U1).toFixed(4))};
  vHouseTile = vec2(flatU * bays + bevelU * ${f(QUIET_TILE.post)}, above / storeyH);
  // The lid (under the roof) gets a plain sample: face id -1.
  if (abs(normal.y) > 0.5) { vHouseTile = vec2(${f(HOUSE_PLAIN_U)}, 0.95); face = -1.0; }
  vHouseInfo = vec4(${HOUSE_STYLE_ATTRIBUTE}, face, above, eave - above);
  vHouseSeed = vec3(seed, bays);
}
`

export const HOUSE_WALL_FRAGMENT_DECL = /* glsl */ `
uniform sampler2D houseMidMap;
uniform float uWindowDusk;
varying vec2 vHouseTile;
varying vec4 vHouseInfo;
varying vec3 vHouseSeed;
// Hash without sine (Dave Hoskins): stable at world-scale inputs in highp,
// where fract(sin()) bands on some mobile GPUs.
float houseHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
`

/**
 * Replaces `map_fragment`. Everything the emissive half needs (`houseUv`,
 * `houseGx/Gy`, `houseMid`, `houseWin`) is declared here at main() scope.
 * The texture is read with the gradients of the CONTINUOUS tile coordinate:
 * the bay fract() and the blank-bay remap jump, and plain derivatives would
 * drop to the smallest mip along every bay line.
 */
export const HOUSE_WALL_MAP_FRAGMENT = /* glsl */ `
float houseMid = step(0.5, vHouseInfo.x);
float houseFace = vHouseInfo.y;
float houseBay = floor(vHouseTile.x);
float houseStorey = clamp(floor(vHouseTile.y), 0.0, 1.0);
vec2 houseUv = vec2(fract(vHouseTile.x), clamp(vHouseTile.y - houseStorey, 0.0, 0.999));
if (houseStorey > 0.5) houseUv.y = mix(${f(HOUSE_UPPER_V0)}, 0.999, houseUv.y);
vec2 houseGx = dFdx(vHouseTile);
vec2 houseGy = dFdy(vHouseTile);
// One die per window slot: same house, same face, same bay, same storey.
float houseSlot = houseHash(vec3(vHouseSeed.xy, houseFace * 7.0 + houseBay * 0.37 + houseStorey * 3.1));
bool houseBlank = houseSlot < ${f(HOUSE_BLANK_BAY)} || houseFace < -0.5;
// The front door stands on the +Z face of every block, centred: the bays it
// overlaps stay blank instead of showing a window cut by the door (on the
// ground storey: a first-floor window over the entrance is just a window).
if (houseFace > -0.5 && houseFace < 0.5 && houseStorey < 0.5) {
  // In bays, at the nominal ken: a real bay is width / bays, within ±20 % of it.
  float doorHalf = ${f(HOUSE_DOOR_HALF_M / HOUSE_BAY_M)};
  float c = vHouseSeed.z * 0.5;
  if (houseBay + 1.0 > c - doorHalf && houseBay < c + doorHalf) houseBlank = true;
}
if (houseBlank && houseUv.x > 0.12 && houseUv.x < 0.88) houseUv.x = ${f(HOUSE_PLAIN_U)};
float houseWin = houseBlank ? 0.0 : 1.0;
#ifdef USE_MAP
  vec4 houseQuiet = textureGrad(map, houseUv, houseGx, houseGy);
  vec4 houseMidTex = textureGrad(houseMidMap, houseUv, houseGx, houseGy);
  diffuseColor *= mix(houseQuiet, houseMidTex, houseMid);
#endif
if (houseFace > -0.5) {
  // Eave shadow and ground contact, in metres so they read the same on a
  // 2.3 m wing and a 7 m nikai.
  diffuseColor.rgb *= mix(${f(HOUSE_EAVE_AO)}, 1.0, smoothstep(0.0, ${f(HOUSE_EAVE_AO_M)}, vHouseInfo.w));
  diffuseColor.rgb *= mix(${f(HOUSE_BASE_AO)}, 1.0, smoothstep(-0.1, ${f(HOUSE_BASE_AO_M)}, vHouseInfo.z));
}
`

/**
 * Replaces `emissivemap_fragment`. Each window has its own dusk switch-on
 * threshold and a quarter never light — what the 0.2.3 alpha channel did,
 * except that it held only two thresholds for the whole town, so every house
 * switched on at the same two instants.
 */
export const HOUSE_WALL_EMISSIVE_FRAGMENT = /* glsl */ `
#ifdef USE_EMISSIVEMAP
{
  vec4 houseGlow = textureGrad(emissiveMap, houseUv, houseGx, houseGy);
  float mask = mix(houseGlow.r, houseGlow.g, houseMid);
  float lit = step(${f(HOUSE_DARK_WINDOW)}, fract(houseSlot * 7.31));
  float threshold = 0.08 + 0.9 * fract(houseSlot * 13.7);
  vec3 tint = mix(${v3(HOUSE_GLOW_QUIET)}, ${v3(HOUSE_GLOW_MID)}, houseMid);
  totalEmissiveRadiance *= tint * mask * houseWin * lit * step(1.0 - uWindowDusk, threshold);
}
#endif
`
