import * as THREE from 'three'
import { WINDOW_DUSK_UNIFORM } from './signage'
import {
  ARCHETYPES,
  ACCENT_STRIP_H,
  ACCENT_STRIP_SHARE,
  FLOOR_H,
  LEGACY_EMISSIVE,
  LEGACY_WINDOW_FRACTION,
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
const BAND_TRIM = 0.2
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

/** Shared by every facade: 1 in winter, 0 otherwise. Set by `setFacadeSeason`. */
export const FACADE_SNOW_UNIFORM = { value: 0 }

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

const VERTEX_PARS = /* glsl */ `
varying vec2 vFacadeUv;
flat varying vec3 vFacadeDim;
flat varying uint vFacadeSeed;
flat varying uint vFacadeFace;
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

const f5 = (n: number) => n.toFixed(5)

const FRAGMENT_PARS = /* glsl */ `
varying vec2 vFacadeUv;
flat varying vec3 vFacadeDim;
flat varying uint vFacadeSeed;
flat varying uint vFacadeFace;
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
${archGlsl()}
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

  vec3 wall = mix(uFacWallA, uFacWallB, r0);
#if !defined( FACADE_BAKED ) && defined( USE_COLOR )
  // The per-instance shade the city dealt (0.85-1.15), now a gentle variation of a real wall.
  wall *= clamp(dot(vColor.rgb, vec3(0.3333)) * uFacTintGain, 0.92, 1.08);
#endif
  // A hint of slab-to-slab variation, gone before it could alias.
  wall *= 1.0 + 0.06 * (facadeRand(rowId ^ 0x2545f491u) - 0.5) * nearY;

  vec3 glass = uFacGlass * ${f5(GLASS_GAIN)} * mix(1.0, 0.65 + 0.9 * k3, nearX * nearY);
  glass = mix(wall * 0.5, glass, uFacContrast);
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
  vec3 emit = fSky * (mix(${f5(REFLECT_NORMAL)}, ${f5(REFLECT_GRAZING)}, fres) + uFacReflect) * clamp(glassAll - recM * ${f5(1 - REVEAL_DARK)}, 0.0, 1.0) * mix(1.0, ${f5(NIGHT_REFLECT)}, uWindowDusk);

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
  emit += winE * gain * glassM;
  // Shopfronts: most of a street's ground floor stays lit after dark —
  // dimly, and folded like the windows once it is a sliver of a pixel.
  emit += meanLit * shopM * onShare * ${f5(SHOP_GLOW)} * uFacEmis * mix(${f5(BAND_TRIM)}, 1.0, nearX * nearY);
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
