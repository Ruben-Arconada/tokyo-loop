import * as THREE from 'three'
import { WINDOW_DUSK_UNIFORM } from './signage'
import { GFX } from './gfxFlags'
import {
  ARCHETYPES,
  ACCENT_STRIP_H,
  BAND_TRIM,
  ACCENT_STRIP_SHARE,
  FLOOR_H,
  KANBAN_BAND_END_CLEAR,
  KANBAN_BAND_LINE,
  KANBAN_BAND_MAX_LIFT,
  KANBAN_COL_W_MAX,
  KANBAN_COL_W_MIN,
  KANBAN_GLYPH,
  KANBAN_NIGHT_DEEPEN,
  KANBAN_NIGHT_TRIM,
  KANBAN_PANEL_BLANK,
  KANBAN_PANEL_EXTRA_BAYS,
  KANBAN_PANEL_GAP,
  KANBAN_PANEL_MIN_BAYS,
  KANBAN_PANEL_MIN_W,
  LEGACY_EMISSIVE,
  LEGACY_WINDOW_FRACTION,
  glyphCoverage,
  glyphFeature,
  kanbanColumnGlsl,
  windowFraction,
  type FacadePalette,
} from './facadeLayout.ts'

// ————————————————————————————————————————————————————————————————
// Metric facade (EDI-01 / EDI-02, WP-23 of the release plan).
//
// Up to 0.2.3 every building was a unit box wearing a 256² canvas of windows
// stretched over each face: twenty rows whether the box was 14 u or 162 u
// tall, a wall with the reflectance of asphalt, the same lit pattern on all
// four faces of every building of a district — and windows on the roof.
// This shader draws the facade in METRES instead, from nothing but the
// instance's own matrix:
//
//   · storeys of ~3.4 u that can be counted (facadeLayout.ts holds the rule
//     and the test that pins it), bays of a width set by one of three
//     archetypes, a shopfront ground storey with a district strip, a parapet,
//     and a roof that is a roof (grey, plant boxes, snow in winter);
//   · a real wall (linear albedo 0.35-0.55) — the district's old
//     `buildingColor` becomes the colour of its glass;
//   · glass that reflects the horizon (the fog colour, which is what the
//     horizon is in this game) and is glossy enough for the sun's GGX lobe;
//   · at night, the 0.2.3 switch-on rule per window (WINDOW_DUSK_UNIFORM,
//     threshold 0.08 + 0.9·r) at the same mean energy, folding into
//     per-storey bands, then into the facade's mean, as windows shrink below
//     a pixel — so a facade 600 u away does not sparkle at 80 km/h.
//
// Why everything comes from instanceMatrix: `?sectors=N` re-packs the pools
// into pieces that inherit ONLY instanceMatrix, instanceColor, geometry and
// material (sectorize.ts). A per-building attribute would be indexed wrongly
// there; a hash of where the building stands is the same in every piece.
// The landmarks are not instanced, so they carry the same numbers as a
// per-vertex attribute (`bakeFacadeAttributes`) and compile the BAKED variant.
//
// Hashes are integer (GLSL ES 3.00 uint): `fract(sin(x))` loses its low bits
// on mobile GPUs at the magnitudes world positions reach.
//
// No world data is touched: matrices, colours, counts, geometry classes and
// stream draws are what they were, so neither fingerprint moves.
// ————————————————————————————————————————————————————————————————

// ── Calibration (tune with the capture harness, poses in docs/rc) ───────────

/**
 * Width of the analytic box filter, in pixels. 1 = the exact pixel
 * footprint; more blurs sooner. At 1.6 a storey of 3.3 px (one storey at
 * ~300 u in the 800×370 cab view) keeps its band at about half contrast while
 * the 1.4-1.7 u bays have already merged into it. The two ends it sits
 * between, measured: __frameDiff at 80 km/h on facades alone, 300-600 u,
 * Nagoya noon 2.6/255 (gate ≤ 3; 2.0 gives 2.3), and the sunlit-wall
 * deviation at Kawasaki 18.5 (gate ≥ 18; 2.0 gives 17.1).
 */
const FILTER_PX = 1.6
/** Window-cell size (in pixels, as a fraction of the cell: 1/x) at which single windows give way to per-storey bands. */
const BAND_FADE_START = 0.32
const BAND_FADE_END = 0.75
/**
 * Energy of the far bands relative to the arithmetic mean of the windows
 * they replace. Not 1, on purpose: 0.2.3 sampled its window map without
 * mipmaps, so a far facade was a scatter of full-bright pixels and black
 * ones, and the eye (and the luma gate) averages AFTER tone mapping and sRGB
 * encoding — both concave. Averaging the radiance first, as a correct filter
 * does, displays several times brighter at the same energy. This brings the
 * displayed night back to the 0.2.3 luma; calibrated on A-nagoya-cab-night
 * and A-dotonbori-cab-night (glass-centre).
 */
// BAND_TRIM (0.2) lives in facadeLayout.ts: the signs' far trim is held to it.
/** Fukuoka's night illumination: the district accent washed over the skin (0.2.3 lit the whole drum at 0.9). */
const SKIN_NIGHT_WASH = 0.1
/** Shopfront glow after dark, as a share of a lit window's radiance. */
const SHOP_GLOW = 0.22
/** Night: a global knob over every facade's window energy. 1 = the 0.2.3 mean by arithmetic (near windows); the far bands have BAND_TRIM on top. */
const NIGHT_TRIM = 1.0
/** Wall spill at night: what keeps an unlit wall from dropping to pure black next to lit bands. Fraction of the wall albedo × dusk. */
const WALL_NIGHT_SPILL = 0.012
/**
 * Night albedo, as a share of the day albedo (× dusk). 0.2.3's night was
 * tuned on walls of albedo 0.04: under the same moon and ambient a real
 * 0.45 wall reads as a pale grey block at 22:00, and the certified night
 * profile (Nagoya and Dōtonbori within ±10 %) would be gone. At 0.1 the
 * night wall lands near 0.045 — a shade above the old one, so the masses still
 * separate from the sky, and the windows carry the picture again.
 */
const NIGHT_ALBEDO = 0.1
/** The horizon mirror at night, as a share of the day one: the night fog is a lit haze, and full strength silvered every tower. */
const NIGHT_REFLECT = 0.45
/** How much the glass mirrors the horizon colour, at normal incidence and at grazing. */
const REFLECT_NORMAL = 0.08
const REFLECT_GRAZING = 0.4
/** The old buildingColor, scaled: it was a wall tint multiplied up ×1.75; as glass it wants to sit well under the wall. */
const GLASS_GAIN = 0.7
/** Window reveal: the share of each window, from its head down, in the lintel's shadow, and how dark that is. */
const REVEAL_SHARE = 0.32
const REVEAL_DARK = 0.22
/** Roughness of wall and of glass (glass low enough for a sun glint off the existing GGX lobe). */
const ROUGH_WALL = 0.88
const ROUGH_GLASS = 0.24
/** Roof concrete (linear) and snow (linear) — snow neutral, as the season rules ask. */
const ROOF_ALBEDO = 0.26
const SNOW_ALBEDO = 0.72
/** Parapet and the dark coping line on top of it. */
const PARAPET_H = 0.6
const COPING_H = 0.14
/** Base occlusion: darkness at the foot of the wall, and how high it reaches. */
const BASE_AO = 0.62
const BASE_AO_H = 4.0

/**
 * Fill of the faces turned from the sun (D2-1, `?facadefill`): a floor of the
 * indirect light that already arrives (ambient + hemisphere at the face's
 * normal), as a share of it, on faces whose N·L ≤ 0. It does not touch the
 * tone mapper or the exposure, and it is gone at night (× (1 − dusk)).
 */
const FILL_GAIN = 0.4
/** N·L range over which the fill fades in: fully on at FILL_NDL_ON and below. */
const FILL_NDL_ON = -0.05
const FILL_NDL_OFF = 0.1
/**
 * The bay/wall contrast of a face in shade. The fill lifts the WALL only
 * (glass takes none of it), and the horizon mirrored in the glass is dimmed
 * by this share: in shade the pale sky in a window was what made it as
 * light as the wall, so the window read as wall. Dimming the glass instead
 * of lifting the wall more is also what keeps the sun/shade ratio of a
 * tower (Yui ≥ 1.3): the shaded face's mean barely moves.
 */
const FILL_GLASS_DIM = 0.35
/** A sign's band within its storey (fractions of the storey), and the gap between two panels (fraction of a panel). */
const KANBAN_BAND_Y0 = 0.14
const KANBAN_BAND_Y1 = 0.86
/** Pixels at which a glyph's smallest feature starts to appear (Yui: ≥ 2 px or fused; one more for the motion). */
const KANBAN_GLYPH_PX0 = 3.0
const KANBAN_GLYPH_PX1 = 4.0
/** A column narrower than FAR_PX on screen keeps the windows' full energy; wider than NEAR_PX, the near trim. */
const KANBAN_COL_FAR_PX = 3.0
const KANBAN_COL_NEAR_PX = 8.0
/**
 * A sign's day albedo luminance against the wall-and-glass albedo it covers.
 * 1 since the sign also mirrors the sky in the glass's share (the glossy
 * term in the emit): albedo AND reflection matched, so the sign's mean
 * radiance is its face's in sun and in shade. (The first version was matte
 * at 0.6: pale in the sun behind the 駅名標 at 1, a dark hole in shade at 0.6.)
 */
const KANBAN_DAY_VALUE = 1.0
/**
 * By day the glyph's ink goes only this far from its panel toward the ink
 * colour: read by hue and shape, not by a value step (Yui's frame-to-frame
 * difference). After dark the ink is full, and the light one.
 */
const KANBAN_DAY_INK = 0.6
/** Floor of the day luminance match (a sign is never pushed darker than this share of its own colour). */
const KANBAN_DAY_MIN = 0.45
/** Linear luminance above which a sign takes the dark ink. */
const KANBAN_INK_SWITCH = 0.3
/** Cap on the night normalisation of a dark background (so a deep blue does not burn). */
const KANBAN_NIGHT_SCALE_MAX = 3.0

/** Shared by every facade: 1 in winter, 0 otherwise. Set by `setFacadeSeason`. */
export const FACADE_SNOW_UNIFORM = { value: 0 }
/** The two D2-1 fuses, as uniforms (never defines: one program either way). Read once from the URL. */
export const FACADE_KANBAN_UNIFORM = { value: GFX.kanban ? 1 : 0 }
/**
 * The shade fill is OFF by default, by the acta's own rule: with it on,
 * __frameDiff at 80 km/h rose over the RC in Nagoya (+2.8 %) and Tokyo
 * (+1.3 %), GPU in Nagoya +6.7 %, and the start frame's sun/shade ratio fell
 * (1.65 → 1.58) — «si lo supera, facadefill vuelve a legacy» (Marco) and «si
 * baja, facadefill se queda en legacy y el rótulo entra solo». It stays as an
 * opt-in A/B, `?facadefill=on` (gfxFlags.ts).
 */
export const FACADE_FILL_UNIFORM = { value: GFX.facadeFill ? 1 : 0 }

/** Winter dusts every facade roof (a uniform, never a pool: nothing seasonal moves the fingerprint). */
export function setFacadeSeason(season: string) {
  FACADE_SNOW_UNIFORM.value = season === 'winter' ? 1 : 0
}

/** What the facade draws on top of the shared rules. */
export type FacadeMode = 'generic' | 'skin' | 'brick'
const MODE_ID: Record<FacadeMode, number> = { generic: 0, skin: 1, brick: 2 }

export interface FacadeMaterialOptions {
  palette: FacadePalette
  /** Glass tint, sRGB hex: the district's old buildingColor. */
  glass: number
  mode?: FacadeMode
  /** Landmarks: per-vertex `aFacade` attributes instead of the instance matrix. */
  baked?: boolean
  /** Force one archetype (index into ARCHETYPES); default: hashed per building. */
  archetype?: number
  /** 1 = full glass/wall contrast; the distant belt uses less so fog does not fight a pattern. */
  contrast?: number
  /** Multiplies the instance colour before it shades the wall (the skyline's tints average ≈ 0.38 linear). */
  tintGain?: number
  /** The 0.2.3 emissive intensity this material replaces — the night energy is matched to it. */
  legacyEmissive?: number
  /** Storey height for this material (Tokyo's brick storeys are taller). */
  floorH?: number
  /** Night energy of this material relative to its 0.2.3 counterpart (landmarks that used to glow as one slab). */
  nightTrim?: number
  /** Extra mirror on the glass (Nagoya's towers). Added to the shared REFLECT_* values. */
  reflectBoost?: number
}

const lin = (hex: number) => new THREE.Color().setHex(hex)
/** A number as a GLSL float literal. */
const f5 = (n: number) => n.toFixed(5)
/** A district's column widths, held inside the acta's 1.2-2 u whatever the palette says. */
const clampWidth = (w?: readonly [number, number]): [number, number] => {
  const c = (x: number) => Math.min(KANBAN_COL_W_MAX, Math.max(KANBAN_COL_W_MIN, x))
  return w ? [c(w[0]), c(w[1])] : [KANBAN_COL_W_MIN, KANBAN_COL_W_MAX]
}

/** Shared GLSL: integer hash, box-filtered pulse train and filtered step. */
const COMMON_GLSL = /* glsl */ `
uint facadeHash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
float facadeRand(uint x) { return float(facadeHash(x) >> 8) * (1.0 / 16777216.0); }
// Integral of a pulse train that is 1 on [a, b] of every unit cell.
float facadePulseInt(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x), a, b) - a; }
// The same train box-filtered over a footprint of width w (in cells): exact,
// so it fades to its duty cycle as cells shrink below a pixel — no moire.
float facadePulse(float x, float a, float b, float w) {
  w = max(w, 1e-4);
  return (facadePulseInt(x + 0.5 * w, a, b) - facadePulseInt(x - 0.5 * w, a, b)) / w;
}
// A step at 'edge' filtered over w.
float facadeStep(float edge, float x, float w) { return clamp((x - edge) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
`

/**
 * One pseudo-character of a sign, in its cell q ∈ [0,1]² (dq = the pixel
 * footprint in cells). Each is ONE solid block, two vertical bars, two
 * horizontal bars, or a space — nothing else, by rule (facadeLayout.ts). The
 * pattern is box-filtered like the windows, and folds into its exact mean
 * coverage before its smallest feature is under two pixels (detail = 0).
 */
function glyphGlsl(): string {
  const g = KANBAN_GLYPH
  const m = f5(g.margin)
  const m1 = f5(1 - g.margin)
  const b1 = f5(g.margin + g.bar)
  const b2 = f5(1 - g.margin - g.bar)
  return `
float kanbanGlyph(vec2 q, vec2 dq, uint h, float detail) {
  float t = facadeRand(h);
  float cov;
  float mean;
  if (t < ${f5(g.solid)}) {
    cov = facadePulse(q.x, ${m}, ${m1}, dq.x) * facadePulse(q.y, ${m}, ${m1}, dq.y);
    mean = ${f5(glyphCoverage('solid'))};
  } else if (t < ${f5(g.vpair)}) {
    cov = (facadePulse(q.x, ${m}, ${b1}, dq.x) + facadePulse(q.x, ${b2}, ${m1}, dq.x)) * facadePulse(q.y, ${m}, ${m1}, dq.y);
    mean = ${f5(glyphCoverage('vpair'))};
  } else if (t < ${f5(g.hpair)}) {
    cov = (facadePulse(q.y, ${m}, ${b1}, dq.y) + facadePulse(q.y, ${b2}, ${m1}, dq.y)) * facadePulse(q.x, ${m}, ${m1}, dq.x);
    mean = ${f5(glyphCoverage('hpair'))};
  } else {
    cov = 0.0;
    mean = 0.0;
  }
  return mix(mean, cov, detail);
}
`
}

const VERTEX_PARS = /* glsl */ `
varying vec2 vFacadeUv;
flat varying vec3 vFacadeDim;
flat varying uint vFacadeSeed;
flat varying uint vFacadeFace;
flat varying vec4 vKanA;
flat varying vec4 vKanB;
flat varying uint vKanSeed;
uniform vec4 uFacKanbanCfg;
uniform vec2 uFacKanbanW;
uniform float uFacKanbanOn;
uniform float uFacMode;
uniform float uFacFloorH;
#ifdef FACADE_BAKED
attribute vec4 aFacade;
attribute vec3 aFacadeTint;
flat varying vec3 vFacadeTint;
#endif
`

const VERTEX_MAIN = /* glsl */ `
{
  // Which face: +x -x +z -z, top, bottom (a drum's sides go by their dominant axis).
  vFacadeFace = normal.y > 0.5 ? 4u : normal.y < -0.5 ? 5u : abs(normal.x) >= abs(normal.z) ? (normal.x > 0.0 ? 0u : 1u) : (normal.z > 0.0 ? 2u : 3u);
#ifdef FACADE_BAKED
  vFacadeDim = aFacade.xyz;
  vFacadeSeed = facadeHash(uint(aFacade.w) * 0x9e3779b1u + 0x632be5abu);
  vFacadeTint = aFacadeTint;
  vFacadeUv = uv * aFacade.xy;
#else
  // Size of the unit box after the instance's scale; rotation does not change lengths.
  vec3 fS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  float fRoof = abs(normal.y) > 0.5 ? 1.0 : 0.0;
  vec2 fDim = fRoof > 0.5 ? fS.xz : vec2(abs(normal.x) > 0.5 ? fS.z : fS.x, fS.y);
  vFacadeDim = vec3(fDim, fRoof);
  vFacadeUv = uv * fDim;
  // Where the building stands, to the metre: the same in every sector piece.
  ivec2 fCell = ivec2(floor(instanceMatrix[3].xz));
  vFacadeSeed = facadeHash((uint(fCell.x + 65536) * 0x8da6b343u) ^ (uint(fCell.y + 65536) * 0xd8163841u));
#endif
}
{
  // Signs (D2-1), decided once per building and per face, here rather than
  // per fragment: whether it carries one (share, storeys), its seed, the
  // column's width and characters, which edge of THIS face it wraps, and the
  // top of the sign's height band. vKanA.x = 0: no sign.
  vKanA = vec4(0.0, 0.0, -1.0, 0.0);
  vKanB = vec4(0.0);
  vKanSeed = 0u;
  float kH = vFacadeDim.y;
  uint kSeed = facadeHash(vFacadeSeed ^ 0xa54ff53au);
  float cw = mix(uFacKanbanW.x, uFacKanbanW.y, facadeRand(kSeed ^ 0x1b873593u));
  // The column and eligibility rules, emitted by facadeLayout.ts (kanbanColumnGlsl).
  ${kanbanColumnGlsl()}
  if (uFacKanbanOn > 0.5 && kEligible && uFacMode < 0.5 && vFacadeDim.z < 0.5
      && facadeRand(vFacadeSeed ^ 0x3c6ef372u) < uFacKanbanCfg.x) {
    // Corners in order around the box: face +x runs from corner 0 (u=0) to 1,
    // -z from 1 to 2, -x from 2 to 3, +z from 3 to 0 (BoxGeometry's UVs).
    uint ord = vFacadeFace == 0u ? 0u : vFacadeFace == 3u ? 1u : vFacadeFace == 1u ? 2u : 3u;
    uint edge = kSeed & 3u;
    float side = edge == ord ? 0.0 : edge == ((ord + 1u) & 3u) ? 1.0 : -1.0;
    // The band has its own lottery: rows (1..max), the storey it starts on,
    // and the share of blank panels, per building (Yui: no repeated stripe).
    float bRows = 0.0;
    float bLift = 0.0;
    if (uFacKanbanCfg.z > 0.0 && facadeRand(kSeed ^ 0x68e31da4u) < uFacKanbanCfg.w) {
      bRows = 1.0 + min(floor(facadeRand(kSeed ^ 0xb5297a4du) * uFacKanbanCfg.z), uFacKanbanCfg.z - 1.0);
      bLift = min(floor(facadeRand(kSeed ^ 0x1b56c4e9u) * ${f5(KANBAN_BAND_MAX_LIFT + 1)}), ${f5(KANBAN_BAND_MAX_LIFT)});
    }
    float bBlank = mix(${f5(KANBAN_PANEL_BLANK[0])}, ${f5(KANBAN_PANEL_BLANK[1])}, facadeRand(kSeed ^ 0x7feb352du));
    float kTop = max(kFh + cChars * cw, bRows > 0.0 ? kFh * (bRows + bLift + 1.0) : 0.0);
    vKanA = vec4(cw, cChars, side, kTop);
    vKanB = vec4(bRows, bLift, bBlank, 0.0);
    vKanSeed = kSeed;
  }
}
`

function archGlsl(): string {
  // Archetype table as GLSL constants, straight from facadeLayout.ts.
  const f = (n: number) => n.toFixed(5)
  const rows = ARCHETYPES.map((a) => `vec4(${f(a.x0)}, ${f(a.x1)}, ${f(a.y0)}, ${f(a.y1)})`)
  const bays = ARCHETYPES.map((a) => f(a.bay))
  const gains = ARCHETYPES.map((a) => f(LEGACY_WINDOW_FRACTION / windowFraction(a)))
  return `
const vec4 FACADE_WIN[3] = vec4[3](${rows.join(', ')});
const float FACADE_BAY[3] = float[3](${bays.join(', ')});
const float FACADE_EGAIN[3] = float[3](${gains.join(', ')});
`
}


const FRAGMENT_PARS = /* glsl */ `
varying vec2 vFacadeUv;
flat varying vec3 vFacadeDim;
flat varying uint vFacadeSeed;
flat varying uint vFacadeFace;
flat varying vec4 vKanA;
flat varying vec4 vKanB;
flat varying uint vKanSeed;
#ifdef FACADE_BAKED
flat varying vec3 vFacadeTint;
#endif
uniform vec3 uFacWallA;
uniform vec3 uFacWallB;
uniform vec3 uFacGlass;
uniform vec3 uFacPlinth;
uniform vec3 uFacAccent;
uniform vec3 uFacLit[4];
uniform float uFacLitChance;
uniform float uFacEmis;
uniform float uFacArch;
uniform float uFacContrast;
uniform float uFacTintGain;
uniform float uFacMode;
uniform float uFacFloorH;
uniform float uFacReflect;
uniform float uFacSnow;
uniform float uWindowDusk;
uniform vec3 uFacKanban[4];
uniform vec3 uFacKanbanInk[2];
uniform vec4 uFacKanbanCfg;
uniform vec2 uFacKanbanW;
uniform float uFacKanbanOn;
uniform float uFacFillOn;
${archGlsl()}
${glyphGlsl()}
`

const FRAGMENT_MAIN = /* glsl */ `
{
  vec2 fp = vFacadeUv;
  float fW = vFacadeDim.x;
  float fH = vFacadeDim.y;
  float isRoof = vFacadeDim.z;
  // Pixel footprint in metres — taken before any branch.
  vec2 fd = fwidth(fp) * ${f5(FILTER_PX)};
  float py = max(fd.y, 1e-3);
  float px = max(fd.x, 1e-3);

  uint bSeed = vFacadeSeed;
  float r0 = facadeRand(bSeed);
  float r1 = facadeRand(bSeed ^ 0x68e31da4u);
  float r2 = facadeRand(bSeed ^ 0xb5297a4du);
  int arch = uFacArch >= 0.0 ? int(uFacArch) : int(min(2.0, floor(r1 * 3.0)));
  vec4 win = FACADE_WIN[arch];
  bool brick = uFacMode > 1.5;
  bool skin = uFacMode > 0.5 && !brick;

  // Storeys and bays, in whole numbers so the roof line and corners land on a joint.
  float nF = max(1.0, floor(fH / uFacFloorH + 0.5));
  float fh = fH / nF;
  float nB = max(1.0, floor(fW / FACADE_BAY[arch] + 0.5));
  float bw = fW / nB;
  vec2 cell = vec2(fp.x / bw, fp.y / fh);
  vec2 cd = vec2(px / bw, py / fh);

  // Zones up the face.
  float upper = brick ? 1.0 : facadeStep(fh, fp.y, py);
  float belowPar = 1.0 - facadeStep(fH - ${f5(PARAPET_H)}, fp.y, py);
  float winX = facadePulse(cell.x, win.x, win.y, cd.x);
  float glassM = winX * facadePulse(cell.y, win.z, win.w, cd.y) * upper * belowPar;
  // The reveal: windows sit back in the wall, so the top of each one is in
  // the lintel's shadow. It is what makes a sunlit window read as a hole
  // even when its glass mirrors a sky as bright as the wall.
  float recM = winX * facadePulse(cell.y, win.w - ${f5(REVEAL_SHARE)} * (win.w - win.z), win.w, cd.y) * upper * belowPar;
  float shopM = facadePulse(cell.x, 0.06, 0.94, cd.x) * facadeStep(0.3, fp.y, py) * (1.0 - facadeStep(fh - fh * 0.3, fp.y, py)) * (1.0 - upper);
  float stripH = min(${f5(ACCENT_STRIP_H)}, ${f5(ACCENT_STRIP_SHARE)} * fH);
  float stripM = facadeStep(fh - stripH - 0.12, fp.y, py) * (1.0 - facadeStep(fh - 0.12, fp.y, py)) * (brick ? 0.0 : 1.0);

  // Per-window and per-storey dice, per face: four faces, four evenings.
  uint faceSeed = bSeed ^ (vFacadeFace * 0x27d4eb2du);
  uint rowId = facadeHash(faceSeed ^ (uint(max(0.0, floor(cell.y))) * 0x9e3779b1u));
  uint cellId = facadeHash(rowId ^ (uint(max(0.0, floor(cell.x))) * 0x165667b1u));
  float k0 = facadeRand(cellId);
  float k1 = facadeRand(cellId ^ 0x1b873593u);
  float k2 = facadeRand(cellId ^ 0xcc9e2d51u);
  float k3 = facadeRand(cellId ^ 0x85ebca6bu);
  // 1 while single windows are resolved, 0 once they are below a pixel.
  float nearX = 1.0 - smoothstep(${f5(BAND_FADE_START)}, ${f5(BAND_FADE_END)}, cd.x);
  float nearY = 1.0 - smoothstep(${f5(BAND_FADE_START)}, ${f5(BAND_FADE_END)}, cd.y);

  // Signs (看板, D2-1). Per building, from the position hash: whether it
  // carries one, on which vertical EDGE its tategaki column wraps, its width
  // and colour; in the loud districts, a band of panels over the shop floor.
  // Every test before the glyphs is per instance (flat), and the glyphs are
  // only evaluated where the sign's mask is non-zero (Marco's condition).
  float kanM = 0.0;
  // What the sign takes from the windows: its whole footprint, gaps between
  // panels included, so no sliver of a lit window (five times the sign's
  // radiance) leaks along a panel's filtered edge.
  float kanKill = 0.0;
  vec3 kanAlb = vec3(0.0);
  // The day value match below (albedo only; the night glow is normalised on the sign's own colours).
  float kanDay = 1.0;
  vec3 kanMean = vec3(0.0);
  float kanTrim = 0.0;
  // The per-building decisions were taken once per vertex (vKanA, flat).
  if (vKanA.x > 0.0) {
    uint kSeed = vKanSeed;
    float cw = vKanA.x;
    float cChars = vKanA.y;
    float s = vKanA.z < -0.5 ? -1.0 : vKanA.z < 0.5 ? fp.x : fW - fp.x;
    float cy0 = fh;
    // Everything below happens only in the sign's height band (the second
    // storey up to the column's top): most of a tower's face never pays for it.
    if (fp.y > cy0 - 2.0 * py && fp.y < vKanA.w + 2.0 * py) {
      float colM = 0.0;
      if (s >= 0.0 && cChars > 0.0) {
        colM = (1.0 - facadeStep(cw, s, px)) * facadeStep(cy0, fp.y, py) * (1.0 - facadeStep(cy0 + cChars * cw, fp.y, py));
        kanKill = (1.0 - facadeStep(cw + px, s, px)) * facadeStep(cy0 - py, fp.y, py) * (1.0 - facadeStep(cy0 + cChars * cw + py, fp.y, py));
      }
      // The band: whole storeys over the shop floor (or one higher), cut
      // into panels of whole bays; rows, lift and blanks are per building (vKanB).
      float rows = vKanB.x;
      float lift = vKanB.y;
      float bandM = 0.0;
      float row = floor(cell.y) - 1.0 - lift;
      float pb = 1.0;
      uint pSeed = 0u;
      if (rows > 0.0 && row >= -1.0 && row <= rows && nF > rows + lift + 1.0) {
        // Filtered at the band's top and bottom, so a far band does not flicker storey by storey.
        float b0 = fh * (1.0 + lift);
        float rowMask = facadeStep(b0, fp.y, py) * (1.0 - facadeStep(b0 + fh * rows, fp.y, py));
        row = clamp(row, 0.0, rows - 1.0);
        pb = max(${f5(KANBAN_PANEL_MIN_BAYS)}, ceil(${f5(KANBAN_PANEL_MIN_W)} / bw - 1e-4)) + floor(facadeRand(kSeed ^ (uint(row) * 0x85ebca6bu) ^ (vFacadeFace * 0x27d4eb2du)) * ${f5(KANBAN_PANEL_EXTRA_BAYS + 1)});
        float pX = cell.x / pb;
        pSeed = facadeHash(kSeed ^ (uint(row) * 0x9e3779b1u) ^ (vFacadeFace * 0xc2b2ae35u) ^ (uint(max(0.0, floor(pX))) * 0x165667b1u));
        float blank = step(facadeRand(pSeed ^ 0x2545f491u), vKanB.z);
        // A panel the column passes through is not painted: no glyph cut in half at the corner.
        if (s >= 0.0 && cChars > 0.0) {
          float p0 = floor(pX) * pb * bw;
          float p1 = p0 + pb * bw;
          float c0 = vKanA.z < 0.5 ? 0.0 : fW - cw;
          if (p0 < c0 + cw && p1 > c0) blank = 1.0;
        }
        bandM = facadePulse(pX, ${f5(KANBAN_PANEL_GAP)}, ${f5(1 - KANBAN_PANEL_GAP)}, cd.x / pb)
          * facadePulse(cell.y, ${f5(KANBAN_BAND_Y0)}, ${f5(KANBAN_BAND_Y1)}, cd.y) * (1.0 - blank) * rowMask;
        kanKill = max(kanKill, (1.0 - blank) * rowMask);
      }
      kanM = max(colM, bandM);
      if (kanM > 0.0) {
        bool onCol = colM >= bandM;
        // The column folds by its OWN width on screen (a 2 u column is a
        // sliver long before the bays behind it fold); the band by the windows'.
        float colNear = smoothstep(${f5(KANBAN_COL_FAR_PX)}, ${f5(KANBAN_COL_NEAR_PX)}, cw * ${f5(FILTER_PX)} / max(px, 1e-3));
        kanTrim = mix(${f5(KANBAN_NIGHT_TRIM.far)}, onCol ? ${f5(KANBAN_NIGHT_TRIM.columnNear)} : ${f5(KANBAN_NIGHT_TRIM.bandNear)}, onCol ? colNear : nearX * nearY);
        vec2 q;
        vec2 dq;
        uint cId;
        vec3 bg;
        float cellU;
        // Share of the sign's area the ink can reach (1 on a column; on a panel, its line).
        float lineCov = 1.0;
        float lineM = 1.0;
        if (onCol) {
          float yy = (fp.y - cy0) / cw;
          q = vec2(s / cw, fract(yy));
          dq = vec2(px, py) / cw;
          cId = facadeHash(kSeed ^ (uint(max(0.0, floor(yy))) * 0x632be5abu));
          bg = uFacKanban[int((kSeed >> 4u) & 3u)];
          cellU = cw;
        } else {
          // Yokogaki on the panel: a line of small square characters, centred
          // in the panel with clear background at both ends — a line of text,
          // never one character framed by the panel's edge.
          float lineH = fh * ${f5(KANBAN_BAND_LINE)};
          float pW = pb * bw * ${f5(1 - 2 * KANBAN_PANEL_GAP)};
          float nChars = max(0.0, floor(pW / lineH - ${f5(2 * KANBAN_BAND_END_CLEAR)}));
          float x0 = floor(cell.x / pb) * pb * bw + ${f5(KANBAN_PANEL_GAP)} * pb * bw + 0.5 * (pW - nChars * lineH);
          float xx = (fp.x - x0) / lineH;
          float yy = (fp.y - (floor(cell.y) + ${f5(0.5 - 0.5 * KANBAN_BAND_LINE)}) * fh) / lineH;
          q = vec2(fract(xx), fract(yy));
          dq = vec2(px, py) / lineH;
          cId = xx >= 0.0 && floor(xx) < nChars ? facadeHash(pSeed ^ (uint(floor(xx)) * 0x632be5abu)) : 0xffffffffu;
          lineM = facadeStep(0.0, yy, dq.y) * (1.0 - facadeStep(1.0, yy, dq.y));
          lineCov = nChars * lineH * lineH / max(pW * fh * ${f5(KANBAN_BAND_Y1 - KANBAN_BAND_Y0)}, 1e-3);
          bg = uFacKanban[int((pSeed >> 4u) & 3u)];
          cellU = lineH;
        }
        // Detail only while the smallest feature is ≥ 2 px; below, the exact mean.
        float pxU = max(px, py) / ${f5(FILTER_PX)};
        float detail = smoothstep(${f5(KANBAN_GLYPH_PX0)}, ${f5(KANBAN_GLYPH_PX1)}, ${f5(glyphFeature())} * cellU / pxU);
        float ink = cId == 0xffffffffu ? 0.0 : kanbanGlyph(q, dq, cId, detail) * lineM;
        // By day the ink differs from its panel little in value (it is read by
        // hue and shape, and a dark ink was most of what the signs added to the
        // frame-to-frame difference in motion); after dark it is the LIGHT ink
        // on the saturated ground, never a dark hole that reads as a window.
        vec3 inkDay = dot(bg, vec3(0.2126, 0.7152, 0.0722)) > ${f5(KANBAN_INK_SWITCH)} ? uFacKanbanInk[1] : uFacKanbanInk[0];
        vec3 inkCol = mix(inkDay, uFacKanbanInk[0], uWindowDusk);
        float inkK = mix(${f5(KANBAN_DAY_INK)}, 1.0, uWindowDusk);
        kanAlb = mix(bg, inkCol, ink * inkK);
        kanMean = mix(bg, inkCol, inkK * lineCov * ${f5(0.5 * (glyphCoverage('solid') + glyphCoverage('vpair')) * KANBAN_GLYPH.hpair)});
      }
    }
  }
  glassM *= 1.0 - max(kanM, kanKill);
  recM *= 1.0 - max(kanM, kanKill);

  vec3 wall = mix(uFacWallA, uFacWallB, r0);
  float fNight = 1.0;
#if !defined( FACADE_BAKED ) && defined( USE_COLOR )
  // The per-instance shade the city dealt (0.85-1.15), now a gentle variation of a real wall.
  wall *= clamp(dot(vColor.rgb, vec3(0.3333)) * uFacTintGain, 0.92, 1.08);
  // Night energy of this instance (D2-2, cityFabric.ts): red minus blue, 0 for every grey tower tint.
  fNight = clamp(1.0 - (vColor.r - vColor.b), 0.0, 1.0);
  // The fabric row's value plane (D2-2, Yui b): green over the red–blue mean,
  // past the ±8 % the clamp above allows. Fabric only — red above blue; the
  // towers are grey and the skyline's tint is blue.
  if (vColor.r > vColor.b) wall *= clamp(1.0 + 2.0 * (vColor.g - 0.5 * (vColor.r + vColor.b)), 0.6, 1.4);
#endif
  // A hint of slab-to-slab variation, gone before it could alias.
  wall *= 1.0 + 0.06 * (facadeRand(rowId ^ 0x2545f491u) - 0.5) * nearY;

  vec3 glass = uFacGlass * ${f5(GLASS_GAIN)} * mix(1.0, 0.65 + 0.9 * k3, nearX * nearY);
  glass = mix(wall * 0.5, glass, uFacContrast);
  // The share of the facade the sign covers that was glass: the fill below
  // lifts a sign as much as it lifted the wall-and-glass mix it replaced.
  float kanGlassShare = ${f5(LEGACY_WINDOW_FRACTION)} / FACADE_EGAIN[arch];
  if (kanM > 0.0) {
    // A sign differs from its facade by HUE, not by value (Yui: never louder
    // than the station's own graphics): its albedo takes the luminance of
    // the wall-and-glass it covers, so it neither punches a dark hole nor
    // lights a pale one — and the 駅名標 in front keeps its contrast (Lena).
    vec3 kanFace = mix(wall, uFacGlass * ${f5(GLASS_GAIN)}, kanGlassShare);
    float kanLum = max(dot(kanMean, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
    kanDay = clamp(${f5(KANBAN_DAY_VALUE)} * dot(kanFace, vec3(0.2126, 0.7152, 0.0722)) / kanLum, ${f5(KANBAN_DAY_MIN)}, 1.0);
  }
  vec3 accent = uFacAccent;
#ifdef FACADE_BAKED
  if (dot(vFacadeTint, vec3(1.0)) > 0.0) accent = vFacadeTint;
#endif

  vec3 alb = wall;
  float glassAll = 0.0;
  if (brick) {
    // Red brick in courses (mortar every 0.3 u, filtered away with distance),
    // a stone band at every floor line and a stone base.
    float mortar = 1.0 - facadePulse(fp.y / 0.3, 0.0, 0.82, py / 0.3);
    alb = mix(wall, wall * 1.45 + 0.04, mortar * 0.6);
    float band = facadePulse(cell.y, 0.0, 0.11, cd.y) + 1.0 - facadeStep(1.2, fp.y, py);
    alb = mix(alb, uFacPlinth, clamp(band, 0.0, 1.0));
    glassM = facadePulse(cell.x, 0.3, 0.7, cd.x) * facadePulse(cell.y, 0.24, 0.78, cd.y) * facadeStep(1.2, fp.y, py) * belowPar;
    alb = mix(alb, glass, glassM);
    glassAll = glassM;
    recM = 0.0;
  } else if (skin) {
    // Fukuoka: a smooth mirrored skin and ONE observation band — no storeys.
    float bandM = facadeStep(fH * 0.74, fp.y, py) * (1.0 - facadeStep(fH * 0.74 + 4.0, fp.y, py));
    alb = mix(wall, glass, bandM);
    glassM = bandM;
    glassAll = 0.55 + 0.45 * bandM;
    recM = 0.0;
  } else {
    alb = mix(alb, uFacPlinth, 1.0 - upper);
    alb = mix(alb, glass, shopM);
    alb = mix(alb, accent, stripM * (1.0 - upper));
    alb = mix(alb, glass, glassM);
    alb = mix(alb, glass * ${f5(REVEAL_DARK)}, recM);
    glassAll = glassM + shopM;
  }
  // The sign sits on the wall (and over the windows it replaces).
  alb = mix(alb, kanAlb * kanDay, kanM);
  // Parapet coping, foot of the wall, corners.
  alb *= 1.0 - 0.4 * facadeStep(fH - ${f5(COPING_H)}, fp.y, py);
  alb *= mix(${f5(BASE_AO)}, 1.0, smoothstep(0.0, ${f5(BASE_AO_H)}, fp.y));
  float edge = min(fp.x, fW - fp.x);
  alb *= mix(0.86, 1.0, smoothstep(0.0, 0.7, edge));

  if (isRoof > 0.5) {
    // A roof, not a fifth facade: concrete, a parapet rim, plant boxes, snow.
    vec2 rp = fp;
    float rim = min(min(rp.x, fW - rp.x), min(rp.y, fH - rp.y));
    uint plant = facadeHash(bSeed ^ (uint(floor(rp.x / 5.0)) * 0x165667b1u) ^ (uint(floor(rp.y / 5.0)) * 0x27d4eb2du));
    float box = step(0.78, facadeRand(plant)) * step(1.2, rim);
    vec3 roof = vec3(${f5(ROOF_ALBEDO)}) * (0.88 + 0.24 * r2) * (1.0 - 0.35 * box);
    roof = mix(roof, vec3(${f5(SNOW_ALBEDO)}), uFacSnow * (1.0 - 0.3 * box));
    alb = mix(wall, roof, facadeStep(0.45, rim, max(px, py)));
    glassM = 0.0;
    shopM = 0.0;
    recM = 0.0;
    glassAll = 0.0;
  }

  diffuseColor.rgb = alb * mix(1.0, ${f5(NIGHT_ALBEDO)}, uWindowDusk);
  roughnessFactor = mix(${f5(ROUGH_WALL)}, ${f5(ROUGH_GLASS)}, clamp(glassAll, 0.0, 1.0));
  metalnessFactor = 0.0;

  // The horizon in the glass: in this game the horizon IS the fog colour.
#ifdef USE_FOG
  vec3 fSky = fogColor;
#else
  vec3 fSky = vec3(0.55, 0.62, 0.7);
#endif
  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  vec3 reflE = fSky * (mix(${f5(REFLECT_NORMAL)}, ${f5(REFLECT_GRAZING)}, fres) + uFacReflect) * clamp(glassAll - recM * ${f5(1 - REVEAL_DARK)}, 0.0, 1.0) * mix(1.0, ${f5(NIGHT_REFLECT)}, uWindowDusk);
  vec3 emit = reflE;
  // A sign face is glossy (acrylic over a light box): it mirrors the sky as
  // the glass it covers did, in the share that glass had of the facade — so
  // its mean radiance is the face's in sun AND in shade, and it differs from
  // its facade by hue. Matched on albedo alone, a sign in shade lost the sky
  // the windows mirrored and punched a dark hole (Nagoya, the near corner).
  if (kanM > 0.0) {
    emit += fSky * (mix(${f5(REFLECT_NORMAL)}, ${f5(REFLECT_GRAZING)}, fres) + uFacReflect) * (kanM * kanGlassShare) * mix(1.0, ${f5(NIGHT_REFLECT)}, uWindowDusk);
  }

  // Night: the 0.2.3 rule per window, folding into storey bands and then into the mean.
  float dusk = uWindowDusk;
  float onShare = clamp((dusk - 0.02) / 0.9, 0.0, 1.0);
  vec3 meanLit = (uFacLit[0] + uFacLit[1] + uFacLit[2] + uFacLit[3]) * 0.25;
  float litOne = step(k0, uFacLitChance) * step(1.0 - dusk, 0.08 + 0.9 * k1);
  vec3 litCol = uFacLit[int(min(3.0, floor(k2 * 4.0)))];
  float rowVar = mix(1.0, 0.3 + 1.4 * facadeRand(rowId ^ 0x5bd1e995u), nearY);
  vec3 band = meanLit * (uFacLitChance * onShare * rowVar * ${f5(BAND_TRIM)});
  vec3 winE = mix(band, litCol * litOne, nearX * nearY);
  float gain = uFacEmis * (brick ? ${f5(LEGACY_WINDOW_FRACTION / 0.216)} : skin ? 1.0 : FACADE_EGAIN[arch]);
  emit += winE * gain * glassM * fNight;
  // Shopfronts: most of a street's ground floor stays lit after dark —
  // dimly, and folded like the windows once it is a sliver of a pixel.
  emit += meanLit * shopM * onShare * ${f5(SHOP_GLOW)} * uFacEmis * mix(${f5(BAND_TRIM)}, 1.0, nearX * nearY) * fNight;
  // Signs after dark: the windows' switch-on curve (onShare, no threshold of
  // their own) and the windows' mean energy per unit of facade, so the face
  // keeps its night energy; the colour is normalised to the lit windows'
  // radiant sum and the ink stays brighter than the ground. Static: no blink.
  if (kanM > 0.0) {
    // Normalised by radiant sum, not luminance: same energy as the windows,
    // and a blue sign stays blue instead of being pushed to a pale white.
    vec3 kanNight = pow(kanAlb, vec3(${f5(KANBAN_NIGHT_DEEPEN)}));
    float kanL = max(dot(pow(kanMean, vec3(${f5(KANBAN_NIGHT_DEEPEN)})), vec3(1.0)), 1e-3);
    float kanScale = min(dot(meanLit, vec3(1.0)) / kanL, ${f5(KANBAN_NIGHT_SCALE_MAX)});
    emit += kanNight * kanScale * kanM * onShare * uFacEmis * uFacLitChance * kanTrim * ${f5(LEGACY_WINDOW_FRACTION)} * fNight;
  }
  // Fill of the face turned from the sun (D2-1): a floor of the indirect
  // light already arriving, on faces with N·L ≤ 0; nothing at night.
  if (uFacFillOn > 0.5 && isRoof < 0.5) {
#if NUM_DIR_LIGHTS > 0
    float fNdl = dot(normal, directionalLights[0].direction);
#else
    float fNdl = 1.0;
#endif
    vec3 fIrr = ambientLightColor;
#if NUM_HEMI_LIGHTS > 0
    fIrr += getHemisphereLightIrradiance(hemisphereLights[0], normal);
#endif
    float fShade = (1.0 - smoothstep(${f5(FILL_NDL_ON)}, ${f5(FILL_NDL_OFF)}, fNdl)) * (1.0 - dusk);
    // The bay/wall contrast is only added where single windows are resolved:
    // once they fold below a pixel the fill is uniform, so it adds no
    // contrast for the motion to shimmer (Yui's __frameDiff gate).
    float fBay = nearX * nearY;
    emit += diffuseColor.rgb * fIrr * (${f5(FILL_GAIN)} * RECIPROCAL_PI) * fShade * (1.0 - clamp(glassAll + kanM * kanGlassShare, 0.0, 1.0) * fBay);
    emit -= reflE * (${f5(FILL_GLASS_DIM)} * fShade * fBay);
  }
  // Spill and sky glow on the wall itself.
  emit += alb * ${f5(WALL_NIGHT_SPILL)} * dusk * (1.0 - isRoof);
#ifdef FACADE_BAKED
  // Fukuoka: the tower's night illumination stays, as a wash over the skin.
  if (skin) emit += vFacadeTint * ${f5(SKIN_NIGHT_WASH)} * dusk * (1.0 - isRoof) * (1.0 - glassM);
#endif
  totalEmissiveRadiance = emit;
}
`

/**
 * One facade material. `baked` picks the landmark variant (per-vertex
 * attributes); otherwise it reads the instance matrix. Two programs in all —
 * the cache key says which, the rest is uniforms, so every district, the
 * belt and every landmark share them.
 */
export function makeFacadeMaterial(opts: FacadeMaterialOptions): THREE.MeshStandardMaterial {
  const p = opts.palette
  // Strip colour: the district accent pulled toward the plinth by how sober the district is.
  const accent = lin(p.plinth).lerp(lin(p.accent), p.accentAmount)
  const legacy = opts.legacyEmissive ?? LEGACY_EMISSIVE
  const k = p.kanban
  const uniforms = {
    uFacWallA: { value: lin(p.wallA) },
    uFacWallB: { value: lin(p.wallB) },
    uFacGlass: { value: lin(opts.glass) },
    uFacPlinth: { value: lin(p.plinth) },
    uFacAccent: { value: accent },
    uFacLit: { value: p.lit.map(lin) },
    uFacLitChance: { value: p.litChance },
    uFacEmis: { value: legacy * NIGHT_TRIM * (opts.nightTrim ?? 1) },
    uFacArch: { value: opts.archetype ?? -1 },
    uFacContrast: { value: opts.contrast ?? 1 },
    uFacTintGain: { value: opts.tintGain ?? 1 },
    uFacMode: { value: MODE_ID[opts.mode ?? 'generic'] },
    uFacFloorH: { value: opts.floorH ?? FLOOR_H },
    uFacReflect: { value: opts.reflectBoost ?? 0 },
    uFacSnow: FACADE_SNOW_UNIFORM,
    uWindowDusk: WINDOW_DUSK_UNIFORM,
    // Signs (D2-1): colours, ink, and (share, max storeys, band rows, band share). A
    // palette without signs is share 0, and the program is the same.
    uFacKanban: { value: (k?.colors ?? [0, 0, 0, 0]).map(lin) },
    uFacKanbanInk: { value: [lin(k?.inkLight ?? 0xffffff), lin(k?.inkDark ?? 0)] },
    uFacKanbanCfg: { value: new THREE.Vector4(k?.share ?? 0, k?.maxStoreys ?? 0, k?.bandRows ?? 0, k?.bandShare ?? 0) },
    uFacKanbanW: { value: new THREE.Vector2(...clampWidth(k?.colWidth)) },
    uFacKanbanOn: FACADE_KANBAN_UNIFORM,
    uFacFillOn: FACADE_FILL_UNIFORM,
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: ROUGH_WALL, metalness: 0, emissive: 0xffffff })
  const baked = !!opts.baked
  mat.name = baked ? 'facade-baked' : 'facade'
  mat.userData.facadeUniforms = uniforms
  if (baked) mat.defines = { FACADE_BAKED: '' }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${VERTEX_PARS}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${VERTEX_MAIN}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${FRAGMENT_PARS}`)
      .replace('#include <emissivemap_fragment>', FRAGMENT_MAIN)
  }
  // One key per variant: the program differs only by the define.
  mat.customProgramCacheKey = () => (baked ? 'metric-facade-v1-baked' : 'metric-facade-v1')
  return mat
}

/**
 * Writes the landmark attributes into a box or cylinder geometry in place:
 * `aFacade` = (face width, face height, roof?, seed) and `aFacadeTint`
 * (accent override; black = the material's own). UVs stay 0..1 — the shader
 * scales them by the face size, so nothing else that might read `uv` changes.
 * The geometry must be this mesh's own (all landmark geometries are).
 */
export function bakeFacadeAttributes(geo: THREE.BufferGeometry, seed: number, tint?: number) {
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  geo.computeBoundingBox()
  const bb = geo.boundingBox!
  const sx = bb.max.x - bb.min.x
  const sy = bb.max.y - bb.min.y
  const sz = bb.max.z - bb.min.z
  const cyl = geo instanceof THREE.CylinderGeometry
  const facade = new Float32Array(pos.count * 4)
  const tintArr = new Float32Array(pos.count * 3)
  const t = tint === undefined ? null : lin(tint)
  for (let i = 0; i < pos.count; i++) {
    const nx = nor.getX(i)
    const ny = nor.getY(i)
    const roof = Math.abs(ny) > 0.5
    let w: number
    let h: number
    if (cyl) {
      const p = (geo as THREE.CylinderGeometry).parameters
      // Around the drum at its mean radius; caps as a square of the top diameter.
      w = roof ? 2 * p.radiusTop : 2 * Math.PI * (p.radiusTop + p.radiusBottom) * 0.5
      h = roof ? 2 * p.radiusTop : p.height
    } else if (roof) {
      w = sx
      h = sz
    } else {
      w = Math.abs(nx) > 0.5 ? sz : sx
      h = sy
    }
    facade.set([w, h, roof ? 1 : 0, seed], i * 4)
    if (t) tintArr.set([t.r, t.g, t.b], i * 3)
  }
  geo.setAttribute('aFacade', new THREE.BufferAttribute(facade, 4))
  geo.setAttribute('aFacadeTint', new THREE.BufferAttribute(tintArr, 3))
}
