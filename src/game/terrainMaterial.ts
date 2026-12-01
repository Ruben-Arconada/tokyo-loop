import * as THREE from 'three'
import { GFX } from './gfxFlags'
import { QUALITY } from './quality'
import { registerWarmupMaterial } from './warmup'
import { TERRAIN_ALBEDO, TERRAIN_BASE, TERRAIN_NOISE_SIZE, TERRAIN_TONE_VECTOR, paintTerrainNoise, relAlbedo } from './terrainArt'

// ————————————————————————————————————————————————————————————————
// One material for the ground: the 14 000² plane and the embankment ribbon
// the rails ride on. They lie side by side and the cab sees both, so they
// share the shader, the detail texture and the palette — a seam between two
// grains or two greens is exactly what the eye finds first.
//
// The detail is read in WORLD space (x, z), not from UVs: the plane's UVs run
// at 56 tiles over 14 000 u and the ribbon's along its own length, and no
// texture density could agree on both. One 256² RGBA noise (terrainArt.ts) is
// read at three scales:
//
//   macro  1/410 u   R: value patches of 100–400 u · G: hue drift
//   mid    1/37 u    B: clumps and bald spots of 5–35 u
//   grain  1/3.2 u   A: grain under the cab's nose, gone by 220 u
//
// Everything it does is a multiplier with a mean of exactly 1 in luminance,
// and the hue drift has zero luminance. So value and hue are decided by the
// vertex colours and the seasons alone (terrainArt.ts explains why), and the
// wet-ground multiplier on the material colour (trackBed.ts WET) keeps
// working because the shader never writes `diffuse` — it multiplies after it.
//
// Why a texture and not a procedural hash: at ±7 000 u a hash in the fragment
// shader has neither mipmaps nor precision, and at the cab's grazing angle
// that is moiré. Mipmaps plus anisotropy (≤ 4) are what keep the grain still
// from 3.15 u up.
//
// `?terrain=lite` (and the 'low' quality level) takes ONE read at an
// in-between scale: same palette, same mean, less detail.
//
// Not in the world fingerprint: material, texture, UVs and vertex colours of
// these two meshes are all outside both hashes (worldHash.ts). The plane's
// PlaneGeometry(14000,14000,96,96) and every matrix are untouched.
//
// ── The district's ground (WP-32, SUE-3 tonal) ──────────────────────────────
// Two extra vertex attributes carry the pull of zoneAmbience's `groundTone`
// (terrainArt.ts `writeGroundTone` fills them): `aTerrOrg` an ORGANIC pull,
// a ratio against the corridor grass that multiplies the seasonal vertex
// colour, and `aTerrMin` a MINERAL one that replaces it with a fixed albedo
// (asphalt dust does not turn gold in autumn). Both are premultiplied by
// their weight so the cross-fade between districts is a plain interpolation,
// and both stand down under snow. Their .a is 1 − weight, so a vertex
// without the attributes (WebGL's default (0,0,0,1)) is the untoned grass.
// Attributes, not the colour buffer, because the seasons repaint that buffer
// from a stored copy (Seasons.ts) and would pull an urban ground back to
// summer green; and attributes of a plain mesh are outside both hashes, so
// the world fingerprint does not move (only matrixWorld and the geometry
// type are digested for these two meshes). Still no line and no joint
// (vetoed): the tone changes over hundreds of units, along the track.
// ————————————————————————————————————————————————————————————————

// ── Calibration (tune live: Takayama and Shizuoka from the cab, 10:30) ──────

/** World units per texture tile, per read. */
const TILE_MACRO = 410
const TILE_MID = 37
const TILE_GRAIN = 3.2
/** The lite variant's single read: between macro and mid, so both patches and clumps survive in part. */
const TILE_LITE = 120

/**
 * Amplitudes of the value multiplier, per read. Each channel is noise with a
 * deviation of 0.34 around 0 once centred and doubled, so 0.45 means about
 * ±15 % (1 sd) of linear albedo. The screen gate is luma sd ≥ 12 and ≥ 6
 * after an 8× reduction, measured INSIDE one frame — so the in-frame work is
 * done by the mid clumps. The macro term is kept low on purpose: a 400 u
 * patch fills the whole cab view, and a strong one only moves the frame's
 * mean from one stretch of line to the next (at 0.66 the ground's luma ran
 * from 84 to 140 between stations, out of the 100–135 band at both ends).
 */
const AMP_MACRO = 0.3
/**
 * 0.74 until WP-32: in the exterior orbit and at dusk the ground read as
 * military camouflage — dark 20–40 u blotches on bright green, the clump
 * multiplier reaching ×0.15 where the patchiness peaked. Now the clumps are
 * a variation of the same land, not holes in it. Looked at from the cab and
 * the exterior at Takayama, Nagoya and Uji, 13:00 and 17:30; 0.4 was calmer
 * still but left Kōyasan's darker floor nearly flat in frame.
 */
const AMP_MID = 0.5
const AMP_GRAIN = 0.22
/**
 * The mid tile repeats every 37 u, and from the exterior camera a field of
 * identical clumps lines up into rows. Two things break it, both from the
 * macro read the shader has already paid for: the mid coordinates are warped
 * by up to ± this many tiles, and the clumps' strength is modulated by the
 * macro B channel (×MID_W_MIN…×MID_W_MAX around 1; it scales zero-mean noise,
 * so the mean stays neutral whatever it does) — clumpy here, smooth there.
 * Was 3.2 over 0.45…1.75: the "clumpy here" end doubled the blotches.
 */
const MID_WARP = 0.3
const MID_PATCHINESS = 1.6
/** How much of the value mottle a fully mineral ground loses (0 = as grass, 1 = flat). */
const MINERAL_CALM = 0.6
const MID_W_MIN = 0.6
const MID_W_MAX = 1.4
/** The lite read stands in for macro + mid. */
const AMP_LITE = 0.62
/** Snow is smoother than grass: the value detail is scaled by this under full snow. */
const SNOW_DETAIL = 0.55

/** Hue drift amplitude: ± this (1 sd ≈ a third of it) along TERRAIN_TONE_VECTOR, i.e. roughly ±10 % R/B at the extremes. */
const TONE_AMP = 0.3

/** Grain fades out between these view distances (u): it would only alias past them. */
const GRAIN_FADE_NEAR = 40
const GRAIN_FADE_FAR = 220

/**
 * Beaten earth beside the ballast, embankment only (it used to be the
 * `trackside-wear` band, which stays hidden). Lateral distance from the track
 * centre in u: full earth inside `WEAR_FULL`, grass from `WEAR_EDGE`, the
 * edge broken by the clump noise. The ballast bed itself is ±4.2.
 */
const WEAR_FULL = 5.2
const WEAR_EDGE = 10.5
const WEAR_JITTER = 2.4
/** How much of the earth band snow covers. */
const WEAR_SNOW_COVER = 0.85

/** The embankment's UV.x is lateral / this (Game.ts builds it). Shared so the shader can undo it. */
export const EMBANKMENT_UV_TILE = 250
/**
 * Lateral value (u) written into the UVs of rings that must not get the
 * earth band — the trench floor, which is slab and ballast, not a path.
 */
export const NO_WEAR_LATERAL = 1.0e4

// ————————————————————————————————————————————————————————————————

/** Shared by both materials: one texture upload, one snow value. */
const uniforms = {
  uTerrNoise: { value: null as THREE.DataTexture | null },
  uTerrSnow: { value: 0 },
}

/** Whether this load runs the one-read variant: the URL flag for an A/B, or the 'low' level. */
export const TERRAIN_LITE: boolean = GFX.terrainLite || QUALITY.terrainLite

/** 0 = no snow … 1 = a winter ground. Written on season change only. */
export function setTerrainSnow(snow: number) {
  uniforms.uTerrSnow.value = snow
}

function noiseTexture(maxAnisotropy: number): THREE.DataTexture {
  if (uniforms.uTerrNoise.value) return uniforms.uTerrNoise.value
  const size = TERRAIN_NOISE_SIZE
  const tex = new THREE.DataTexture(paintTerrainNoise(size), size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'terrain-noise'
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = Math.max(1, Math.min(4, maxAnisotropy))
  // Data, not colour: the 0.5 the shader centres on must arrive as 0.5.
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  uniforms.uTerrNoise.value = tex
  return tex
}

const glslVec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(5)).join(', ')})`
const f = (v: number) => v.toFixed(6)

export type TerrainSurface = 'plane' | 'embankment'

/**
 * Builds a terrain material. `maxAnisotropy` is the renderer's
 * (`capabilities.getMaxAnisotropy()`); the texture takes at most 4 of it.
 * The caller adds clipping planes, as with any material.
 */
export function createTerrainMaterial(surface: TerrainSurface, maxAnisotropy: number): THREE.MeshStandardMaterial {
  noiseTexture(maxAnisotropy)
  const lite = TERRAIN_LITE
  const emb = surface === 'embankment'
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true })
  mat.name = `terrain-${surface}`
  const worn = relAlbedo(TERRAIN_ALBEDO.worn)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTerrNoise = uniforms.uTerrNoise
    shader.uniforms.uTerrSnow = uniforms.uTerrSnow
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aTerrOrg;
attribute vec4 aTerrMin;
varying vec2 vTerrXZ;
varying vec4 vTerrOrg;
varying vec4 vTerrMin;
${emb ? 'varying float vTerrLat;' : ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vTerrXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
vTerrOrg = aTerrOrg;
vTerrMin = aTerrMin;
${emb ? `vTerrLat = uv.x * ${f(EMBANKMENT_UV_TILE)};` : ''}`,
      )
    const read = lite
      ? `vec4 tL = texture2D(uTerrNoise, vTerrXZ * ${f(1 / TILE_LITE)});
float terrV = (tL.r - 0.5) * ${f(2 * AMP_LITE)};
float terrTone = tL.g - 0.5;
float terrClump = tL.b - 0.5;`
      : `vec4 tM = texture2D(uTerrNoise, vTerrXZ * ${f(1 / TILE_MACRO)});
vec4 tN = texture2D(uTerrNoise, vTerrXZ * ${f(1 / TILE_MID)} + (tM.ba - 0.5) * ${f(2 * MID_WARP)});
vec4 tG = texture2D(uTerrNoise, vTerrXZ * ${f(1 / TILE_GRAIN)});
float terrGrainW = 1.0 - smoothstep(${f(GRAIN_FADE_NEAR)}, ${f(GRAIN_FADE_FAR)}, length(vViewPosition));
float terrMidW = clamp(1.0 + (tM.b - 0.5) * ${f(MID_PATCHINESS)}, ${f(MID_W_MIN)}, ${f(MID_W_MAX)});
float terrV = (tM.r - 0.5) * ${f(2 * AMP_MACRO)} + (tN.b - 0.5) * ${f(2 * AMP_MID)} * terrMidW + (tG.a - 0.5) * ${f(2 * AMP_GRAIN)} * terrGrainW;
float terrTone = tM.g - 0.5;
float terrClump = tN.b - 0.5;`
    const wear = emb
      ? `// abs() here, not per vertex: the two crown vertices are ±24, and their
// absolute values would interpolate to a constant 24 across the crown.
float terrWear = 1.0 - smoothstep(${f(WEAR_FULL)}, ${f(WEAR_EDGE)}, abs(vTerrLat) + terrClump * ${f(2 * WEAR_JITTER)});
terrWear *= 1.0 - ${f(WEAR_SNOW_COVER)} * uTerrSnow;
// A mineral district's verge is the same dust as its lots: a brown path
// there would put back the saturation the urban gate takes out (≤ 0.15).
terrWear *= 1.0 - terrMinW;
// From the material colour, not from the vertex: it keeps the wet multiplier.
diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * ${glslVec3(worn)}, terrWear);`
      : ''
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uTerrNoise;
uniform float uTerrSnow;
varying vec2 vTerrXZ;
varying vec4 vTerrOrg;
varying vec4 vTerrMin;
${emb ? 'varying float vTerrLat;' : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
// The district's ground. Snow takes the pull away: winter is the neutral
// snow albedo on every district. (.a is 1 − weight: a mesh without the
// attributes reads (0,0,0,1), the untoned grass, instead of black.)
// Both pulls are ADDITIVE on the seasonal colour c — c·(1 − wO − wM) +
// c·orgRatio·wO + mineral·wM — so the result is linear in the attributes and
// the middle of a tea-to-city stretch is exactly the average of the two
// grounds (applying one pull on top of the other left a cross term: +12 on
// screen between Uji and Nagoya). terrainArt.applyGroundTone is this, in
// numbers, for the tests.
float terrPull = 1.0 - uTerrSnow;
float terrMinW = (1.0 - vTerrMin.a) * terrPull;
diffuseColor.rgb = diffuseColor.rgb * mix(vec3(1.0), vTerrOrg.rgb + vTerrOrg.a + vTerrMin.a - 1.0, terrPull) + diffuse * vTerrMin.rgb * terrPull;
${read}
${wear}
terrV *= mix(1.0, ${f(SNOW_DETAIL)}, uTerrSnow);
// Value blotches are what grass looks like and what dust does not: on a
// mineral ground the same mottle reads as stains — a mouldy lot from the
// exterior camera at dusk. Mineral districts keep a share of it (a lot is
// not a billiard table) and none of the hue drift, which would tint grey
// towards green.
terrV *= 1.0 - ${f(MINERAL_CALM)} * terrMinW;
vec3 terrDetail = vec3(max(0.15, 1.0 + terrV));
terrDetail *= vec3(1.0) + ${glslVec3(TERRAIN_TONE_VECTOR)} * (terrTone * ${f(2 * TONE_AMP)} * (1.0 - uTerrSnow) * (1.0 - terrMinW));
diffuseColor.rgb *= terrDetail * ${f(TERRAIN_BASE)};
}`,
      )
  }
  mat.customProgramCacheKey = () => `terrain-${surface}-${lite ? 'lite' : 'full'}`
  return mat
}

/** Registers a terrain material with the program warm-up (see warmup.ts), with the mesh that draws it. */
export function warmTerrain(mat: THREE.Material, host: THREE.Object3D) {
  registerWarmupMaterial(mat, host)
}
