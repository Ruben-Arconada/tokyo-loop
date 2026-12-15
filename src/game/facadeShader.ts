import * as THREE from 'three'
import { WINDOW_DUSK_UNIFORM } from './signage.ts'
import { GLASS_SKY } from './atmosphere.ts'
import { GFX } from './gfxFlags.ts'
import {
  ARCHETYPES,
  DEPARTURE,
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
  FACADE_FAMILIES,
  FAMILY_MIN_STOREYS,
  FAMILY_TALL_STOREYS,
  FAMILY_TALL_VALUE,
  KANBAN_LOUD_BAND_SHARE,
  KANBAN_LOUD_BLANK,
  KANBAN_LOUD_DEEPEN,
  KANBAN_LOUD_FAR,
  KANBAN_LOUD_INK,
  KANBAN_OWN_VALUE,
  FACADE_BOARD_COUNT,
  FAMILY_TRACK_POINTS,
  FAMILY_ALL,
  FACADE_STOP_COUNT,
  AWNING_COLOURS,
  AWNING_NONE_SHARE,
  AWNING_SHADOW_Y,
  AWNING_Y,
  SHOP_GLASS_DARK,
  SHOP_MULLION,
  SHOP_MULLION_SHARE,
  SILL_H,
  SILL_OVERHANG,
  SILL_SHADOW_H,
  SASH_W,
  SASH_COLOUR,
  WINDOW_DEPTH,
  WINDOW_DEPTH_GRAZE,
  WINDOW_DEPTH_PX,
  WINDOW_SUN_SHADE,
  REVEAL_FLOOR,
  BALCONY_MARK,
  BALCONY_PARAPET,
  BALCONY_SLAB,
  BALCONY_SOFFIT,
  boardRuleGlsl,
  facStaticOf,
  familyGlsl,
  glyphCoverage,
  glyphFeature,
  kanbanColumnGlsl,
  windowFraction,
  type FacadePalette,
  type FamilySite,
} from './facadeLayout.ts'
import { addBuildMs } from './buildTimes.ts'
import { KANBAN_ATLAS, KANBAN_BAND_LINE_TEXT, KANBAN_WORD_MAX, kanbanAtlasTexture, kanbanTextGlsl } from './kanbanGlyphs.ts'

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
// material (sectorize.ts). A per-building attribute added AFTER sectorising
// needs a geometry of its own per piece, or the pieces would read each
// other's values (D5-2's aFacStatic takes one: writeFacStatic); a hash of
// where the building stands is the same in every piece.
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
/** D5-2: a loud street's lit display windows, over SHOP_GLOW, where the shopfront is drawn (depthK). */
const LOUD_SHOP_BOOST = 1.6
/** D5-2: after dark, where a word shows, its ground at this share and its letters at this multiple of the sign's light. */
const KANBAN_NIGHT_GROUND = 0.4
const KANBAN_NIGHT_LETTER = 1.7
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

/**
 * Finish families and the signs' own voice (D4-3, `?facadefam=off`), as a
 * uniform shared by every facade: never a define, one program either way.
 * Each material carries its own switch too (uFacFam: does it take families
 * at all, and is one forced), and its own sign multiplier (uFacKanbanNight),
 * which City.ts raises in youth and downtown only while this fuse is on.
 */
export const FACADE_FAMILY_UNIFORM = { value: GFX.facadeFamilies ? 1 : 0 }
/** The ground-storey sign over each shop (看板 over the shutter) in the loud districts: its night radiance against a lit window's. */
const FASCIA_NIGHT = 0.7
/** Share of a loud street's shops whose shutter is down after dark (the band of shop floors stops being one white stripe). */
const SHOP_DARK_SHARE = 0.35
/** Share of a loud street's shops without a sign over the shutter. */
const FASCIA_NONE_SHARE = 0.3
/** The stops the 駅名標 wedge is checked against (one per station; City.ts fills them). Lives in facadeLayout.ts with the rule. */
export { FACADE_STOP_COUNT }
/**
 * Shared by every facade material (City.ts fills them once, before the first
 * frame; nothing per frame): the closed track polyline the families measure
 * «near the line» on, two points per vec4; Tokyo station's centre (no tile
 * around it); and per station the stopped driver's eye and the line's
 * direction there, |direction| = 1 when the doors (and the board) are on the
 * driver's left, 2 on the right.
 */
export const FACADE_TRACK_UNIFORM = { value: Array.from({ length: FAMILY_TRACK_POINTS / 2 }, () => new THREE.Vector4()) }
export const FACADE_TOKYO_UNIFORM = { value: new THREE.Vector2(1e6, 1e6) }
export const FACADE_STOPS_UNIFORM = { value: Array.from({ length: FACADE_STOP_COUNT }, () => new THREE.Vector4(1e6, 1e6, 0, 1)) }
/**
 * The approach boards a loud building must not put a sign behind
 * (KANBAN_APPROACH_BOX): per board the track point abreast of it and the
 * line's direction there. Scenery fills it once, after it has placed the
 * boards; an unused slot sits a thousand kilometres away.
 */
export const FACADE_BOARDS_UNIFORM = { value: Array.from({ length: FACADE_BOARD_COUNT }, () => new THREE.Vector4(1e6, 1e6, 0, 1)) }
/**
 * EVERY approach board placed on the line (D5-2), not only the loud ones the
 * uniform keeps: an awning or a lit display window stands behind none of
 * them, in any district (the acta: «ningún rótulo, toldo ni escaparate
 * encendido … dentro de la caja de aproximación»). Only aFacStatic reads it —
 * the CPU, once per pool — so it has no cap. Who places the boards calls it
 * next to setFacadeBoards; until then the first frame finds them in the
 * scene itself (`approach-boards-*`, harvestBoards).
 */
let allBoards: Float32Array | null = null
export function setFacadeAllBoards(boards: readonly { x: number; z: number; tx: number; tz: number }[]): void {
  allBoards = new Float32Array(boards.length * 4)
  boards.forEach((b, i) => allBoards!.set([b.x, b.z, b.tx, b.tz], i * 4))
  facStaticVersion++
}

/**
 * The approach boards as Scenery placed them, read back from the scene: each
 * instance of an `approach-boards-*` pool is a plane standing BOARD_LEFT to the
 * driver's left of its track point, turned so its +z looks back down the
 * line (Scenery.buildApproachBoards). So the line's direction is −z of the
 * instance, and its track point BOARD_LEFT to the right of the board.
 * test/facadeStatic.test.ts pins both numbers to Scenery's source.
 */
export const BOARD_LEFT = 7.5
export function harvestBoards(scene: THREE.Object3D): Float32Array {
  const out: number[] = []
  const m = new THREE.Matrix4()
  scene.traverse((o) => {
    const im = o as THREE.InstancedMesh
    if (!im.isInstancedMesh || !String(o.userData.semanticGroup ?? '').startsWith('approach-boards-')) return
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m)
      const e = m.elements
      const l = Math.hypot(e[8], e[10]) || 1
      const tx = -e[8] / l
      const tz = -e[10] / l
      // The driver's left is (tz, −tx) (Scenery: normal = (−tz, tx), board at −7.5 along it).
      out.push(e[12] - BOARD_LEFT * tz, e[14] + BOARD_LEFT * tx, tx, tz)
    }
  })
  return new Float32Array(out)
}

/**
 * Called once by whoever places the approach boards. More than the shader
 * keeps is a contract failure: it throws in development and, as every budget
 * of this game (AGENTS rule 8), production says so and goes on with the first
 * FACADE_BOARD_COUNT — a board without its quiet backdrop, never a blank screen.
 */
export function setFacadeBoards(boards: readonly { x: number; z: number; tx: number; tz: number }[]): void {
  if (boards.length > FACADE_BOARD_COUNT) {
    const message = `facadeShader: ${boards.length} carteles de aproximación en distritos ruidosos y el sombreador guarda ${FACADE_BOARD_COUNT}`
    if (import.meta.env?.DEV) throw new Error(message)
    console.error(message)
  }
  FACADE_BOARDS_UNIFORM.value.forEach((v, i) => {
    const b = boards[i]
    if (b) v.set(b.x, b.z, b.tx, b.tz)
    else v.set(1e6, 1e6, 0, 1)
  })
  // aFacStatic carries the answer per building (D5-2): every pool works it out again before its next draw.
  facStaticVersion++
}

// ————————————————————————————————————————————————————————————————
// D5-2 · the per-building answer, computed once (`?facstatic=legacy` keeps
// the loops). The vertex stage used to walk 64 track points, 30 stops and 24
// boards on EVERY vertex of every tower to learn three things that are the
// same for the whole building and never change: its finish family and
// whether it stands in a 駅名標 wedge or behind an approach board. Now each
// instanced pool carries them in `aFacStatic` (vec2: family 0-4 or 5 = none,
// and the quiet-backdrop flag), written by facStaticOf — the TypeScript twin
// of the GLSL, test/facadeStatic.test.ts — and the loops sit behind a uniform
// branch.
//
// WHEN: before the first frame, outside any render (`prepareFacadeStatic`,
// which Game calls after the last builder), so no draw is ever held. Should
// nobody call it, the material's onBeforeRender does the same the first time
// a pool is drawn: the first call sweeps the whole scene, so every pool
// attached by then (the whole canonical world) is answered on the first
// frame — that frame's draws held once. A pool attached later — a sector
// piece, or the whole pool again after `setSectorsEnabled` — is answered on
// its own first draw, and counted as LATE in `data-facstatic` (Sam's
// condition: 0 late in a canonical lap; ≤ 2 ms each), unless it already
// carries its answer (a piece cut after its pool was answered adopts it:
// adoptFacStatic). Every instanced facade pool is swept, whatever its
// material's name (the strip's houses are 'near-row-facade').
//
// WHOSE GEOMETRY: an attribute is written on the GEOMETRY, and geometry can be
// shared — the two fabric pools share one box, and `?sectors=N` hands the
// SAME geometry to every piece of a tower pool (sectorize.ts geometryForPiece,
// which only copies geometry that already carries instanced columns, and
// aFacStatic is written after it ran: «un atributo añadido DESPUÉS de
// sectorizar exige geometría propia por trozo»). So every pool moves to a
// geometry of its OWN (`geometry.userData.facStaticOwner === mesh.id`), a shallow copy — the
// same index and vertex buffers, its own aFacStatic — with the source's type
// and parameters, which is what the hashes key on (writeFacStatic says why it
// is a copy even when nobody else shares the source).
// Declared in `userData.derived`: neither fingerprint digests it.
// ————————————————————————————————————————————————————————————————

/**
 * D5-2, `?kanbantext=off`: the signs' words (kanbanGlyphs.ts). The atlas is
 * made once; with no Japanese face it is null and the switch stays 0 — the
 * plain panels of today, the same program either way.
 */
const KANBAN_ATLAS_TEXTURE = kanbanAtlasTexture(GFX.kanbanText && GFX.kanban)
export const FACADE_KANBAN_TEXT_UNIFORM = { value: KANBAN_ATLAS_TEXTURE ? 1 : 0 }
const FACADE_KANBAN_ATLAS_UNIFORM = { value: KANBAN_ATLAS_TEXTURE }

/**
 * D5-2, `?facreveal=on`: window reveals, sills, shopfronts and awnings, as the vertex stage reads it (the
 * fragment's side is the FACADE_REVEAL define below).
 * It needs the per-building answer too: under `?facstatic=legacy` the vertex
 * stage only knows the LOUD boards (the uniform's), so a quiet district would
 * put its awnings, sills and reveals back behind a quiet approach board or
 * inside a 駅名標 wedge (the acta's «ningún rótulo, toldo ni escaparate … dentro
 * de la caja de aproximación»). No answer per building, no depth.
 */
export const FACADE_DEPTH_UNIFORM = { value: GFX.facadeReveal ? 1 : 0 }

/**
 * The painted depth is IN the program or it is not (`?facreveal=on`, a define;
 * gfxFlags already asks it for `facadeDepth` and `facadeStatic`). It was a
 * uniform, like every other fuse of the facade, and the integrated GPU
 * measurement showed why this one cannot be: the three blocks that hang off
 * depthK sit inside `if (depthK > 0.0 …)`, the GPU flattens those branches,
 * and every facade pixel paid for the reveal with the fuse off — +9.8 % of
 * the frame at six city stops at night with every fuse of the train off (8
 * of 8 pairs against the published build; docs/rc/rc-0.2.4/gpu-tanda5.json).
 * Asked for, it costs +6.2 % (6 of 6). With
 * depthK a compile-time zero the compiler removes the blocks. One program
 * per variant either way: the flags are frozen at load, so the count is the
 * same and only the key says which one this page compiled.
 */
export const FACADE_REVEAL = GFX.facadeReveal

/** The D5-2 switch, shared by every facade: 1 = read aFacStatic, 0 = walk the loops (`?facstatic=legacy`). Never a define. */
export const FACADE_STATIC_UNIFORM = { value: GFX.facadeStatic ? 1 : 0 }

/** Bumped when an input of aFacStatic changes (the approach boards): every pool recomputes before its next draw. */
let facStaticVersion = 0
/** What `data-facstatic` reports (dev): pools answered, how many after the first frame, the worst and total ms. */
const facStatic = { pools: 0, late: 0, geometries: 0, worstMs: 0, totalMs: 0, firstFrame: -1, held: 0, loudMismatch: 0, adopted: 0 }
let facStaticSwept = false

type FacadeUniforms = Record<string, { value: unknown }>

function flat4(list: readonly THREE.Vector4[]): Float32Array {
  const out = new Float32Array(list.length * 4)
  list.forEach((v, i) => out.set([v.x, v.y, v.z, v.w], i * 4))
  return out
}

/** The family site a material's uniforms describe (null: the material deals no family). */
function facStaticSite(u: FacadeUniforms): FamilySite | null {
  const fam = u.uFacFam.value as THREE.Vector2
  if (!(fam.x > 0.5)) return null
  const mask = u.uFacFamMask.value as THREE.Vector2
  const track = new Float32Array((FACADE_TRACK_UNIFORM.value.length * 4))
  FACADE_TRACK_UNIFORM.value.forEach((v, i) => track.set([v.x, v.y, v.z, v.w], i * 4))
  return { far: mask.x, near: mask.y, track, tokyo: { x: Math.fround(FACADE_TOKYO_UNIFORM.value.x), z: Math.fround(FACADE_TOKYO_UNIFORM.value.y) } }
}

/** A geometry of this pool's own: the same index and vertex buffers, the same type and parameters (the hashes key on them). */
function ownGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry()
  // `type` is typed read-only; it is still just the string the hashes read (sectorize.ts does the same).
  const identity = out as unknown as { type: string; parameters?: unknown }
  identity.type = src.type
  const params = (src as THREE.BufferGeometry & { parameters?: unknown }).parameters
  if (params) identity.parameters = params
  out.setIndex(src.index)
  for (const name of Object.keys(src.attributes)) if (name !== 'aFacStatic') out.setAttribute(name, src.attributes[name])
  for (const g of src.groups) out.addGroup(g.start, g.count, g.materialIndex)
  out.setDrawRange(src.drawRange.start, src.drawRange.count)
  out.boundingBox = src.boundingBox ? src.boundingBox.clone() : null
  out.boundingSphere = src.boundingSphere ? src.boundingSphere.clone() : null
  out.userData = { ...src.userData }
  return out
}

/**
 * A sector piece made AFTER its pool was answered (the A/B probe's lazy
 * `sectorizeWorld`, Game's 'sectors' segment) already carries aFacStatic:
 * sectorize.ts geometryForPiece re-packs every instanced column in the
 * piece's order onto a geometry of the piece's own, and the piece's userData
 * is a copy of its pool's (the version and the count answered). Recomputing it
 * would cost the whole rule and hold the piece's first draw INSIDE the
 * measured segment, for the very same numbers — so the piece adopts it: it
 * becomes the geometry's owner, declared derived. Only a geometry nobody owns
 * (a fresh copy: a shared one is never adopted), with room for every instance,
 * answered under the version in force.
 */
function adoptFacStatic(mesh: THREE.InstancedMesh, cap: number) {
  const geo = mesh.geometry
  if (geo.userData.facStaticOwner !== undefined) return
  const attr = geo.getAttribute('aFacStatic') as THREE.InstancedBufferAttribute | undefined
  if (!attr || !attr.isInstancedBufferAttribute || attr.count < cap) return
  if (mesh.userData.facStaticVersion !== facStaticVersion || !((mesh.userData.facStaticCount ?? -1) >= mesh.count)) return
  geo.userData.facStaticOwner = mesh.id
  const derived = new Set<string>(Array.isArray(geo.userData.derived) ? geo.userData.derived : [])
  derived.add('aFacStatic')
  geo.userData.derived = [...derived]
  facStatic.adopted++
}

/** An instanced facade pool, by what its material IS (the facade's uniforms, not the baked landmark variant), whatever its name. */
function facadeUniformsOf(o: THREE.Object3D): FacadeUniforms | undefined {
  const im = o as THREE.InstancedMesh
  if (!im.isInstancedMesh || Array.isArray(im.material)) return undefined
  const m = im.material as THREE.Material & { defines?: Record<string, unknown> }
  const fu = m.userData?.facadeUniforms as FacadeUniforms | undefined
  if (!fu || (m.defines && 'FACADE_BAKED' in m.defines)) return undefined
  return fu
}

/**
 * Writes (or refreshes) one pool's aFacStatic. Returns false when there was nothing to do.
 *
 * The attribute is NEVER added to a geometry three may already have bound:
 * three's binding cache (WebGLBindingStates) records the attributes of a
 * geometry the first time it draws it with a program, and an attribute added
 * after the frame's projection — this runs in onBeforeRender — is recorded
 * as present but never uploaded, so the vertex array would read the default
 * (0, 0) for ever (found on the first capture: a whole tower pool fell to
 * family 0). So the pool always moves to a geometry of its own, a shallow
 * copy that already carries the attribute; three uploads and binds it from
 * the next frame on, and the draw of THIS frame keeps the old geometry —
 * the attribute's default, for one frame, the very first the pool is drawn
 * (behind the start screen in a normal session). Values are refreshed in
 * place afterwards (needsUpdate), which three handles.
 */
function writeFacStatic(mesh: THREE.InstancedMesh, u: FacadeUniforms, frame: number, scene: THREE.Object3D | null = null, inRender = true): boolean {
  const cap = mesh.instanceMatrix.count
  adoptFacStatic(mesh, cap)
  const own = mesh.geometry.userData.facStaticOwner === mesh.id
  let attr = own ? (mesh.geometry.getAttribute('aFacStatic') as THREE.InstancedBufferAttribute | undefined) : undefined
  if (attr && attr.count >= cap && mesh.userData.facStaticVersion === facStaticVersion && (mesh.userData.facStaticCount ?? -1) >= mesh.count) return false
  const t0 = performance.now()
  if (!attr || attr.count < cap) {
    const geo = ownGeometry(mesh.geometry)
    attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2)
    geo.setAttribute('aFacStatic', attr)
    const derived = new Set<string>(Array.isArray(geo.userData.derived) ? geo.userData.derived : [])
    derived.add('aFacStatic')
    geo.userData.derived = [...derived]
    // (The old geometry is NOT disposed: its vertex buffers are the copy's too.)
    mesh.geometry = geo
    geo.userData.facStaticOwner = mesh.id
    // This frame's draw (if any) still holds the OLD geometry: it is skipped
    // (holdDraw). Outside a render (prepareFacadeStatic) nothing has been
    // projected yet, so the first draw already takes the new geometry.
    if (inRender) mesh.userData.facStaticSkipFrame = frame
    facStatic.geometries++
  }
  const site = facStaticSite(u)
  // The flag for every district (D5-2's awnings ask it too), not only the
  // loud ones the signs ask — and against EVERY approach board placed, not
  // only the loud ones the uniform keeps (a quiet district's awning stands
  // behind a quiet board as much as a loud sign behind a loud one).
  const loudMaterial = (u.uFacKanbanNight.value as number) > 1
  const stops = flat4(FACADE_STOPS_UNIFORM.value)
  const uniformBoards = flat4(FACADE_BOARDS_UNIFORM.value)
  const every = allBoards ?? (allBoards = scene ? harvestBoards(scene) : new Float32Array(0))
  const boards = new Float32Array(uniformBoards.length + every.length)
  boards.set(uniformBoards)
  boards.set(every, uniformBoards.length)
  const m = mesh.instanceMatrix.array as Float32Array
  const out = attr.array as Float32Array
  for (let i = 0; i < mesh.count; i++) {
    const o = i * 16
    const r = 0.5 * Math.hypot(Math.hypot(m[o], m[o + 1], m[o + 2]), Math.hypot(m[o + 8], m[o + 9], m[o + 10]))
    const [family, board] = facStaticOf(m[o + 12], m[o + 14], r, site, true, stops, boards)
    out[2 * i] = family
    out[2 * i + 1] = board
    // Marco's equivalence, live: a loud building's answer must be the one the
    // GLSL of today gives with the uniform's boards (loudBehindBoard keeps
    // every loud footprint off the boards the uniform leaves out).
    // A development diagnostic (only data-facstatic shows it): production never pays the rule twice.
    if (import.meta.env?.DEV && loudMaterial && board !== facStaticOf(m[o + 12], m[o + 14], r, null, true, stops, uniformBoards)[1]) facStatic.loudMismatch++
  }
  attr.needsUpdate = true
  mesh.userData.facStaticVersion = facStaticVersion
  mesh.userData.facStaticCount = mesh.count
  const ms = performance.now() - t0
  // Every millisecond counts in the production header (PerfLog buildMs), the late ones too.
  addBuildMs('facStatic', ms)
  if (facStatic.firstFrame < 0) facStatic.firstFrame = frame
  facStatic.pools++
  if (frame > facStatic.firstFrame) facStatic.late++
  facStatic.worstMs = Math.max(facStatic.worstMs, Math.round(ms * 100) / 100)
  facStatic.totalMs = Math.round((facStatic.totalMs + ms) * 100) / 100
  return true
}

/**
 * A pool whose geometry was swapped THIS frame is drawn with the old one —
 * three captured it when it projected the scene — and the old one has no
 * aFacStatic: family 0 and no quiet-backdrop flag for one frame (a flash of
 * tower colour; in a loud district a sign behind a 駅名標). So that one draw
 * is skipped: count 0 until three has drawn it, the count back right after
 * (the object's own onAfterRender, put back as it was). A pool not drawn this
 * frame is never touched. Its next frame draws the new geometry, complete.
 */
function holdDraw(mesh: THREE.InstancedMesh, frame: number) {
  if (mesh.userData.facStaticSkipFrame !== frame || mesh.userData.facStaticHeld !== undefined) return
  const count = mesh.count
  const after = mesh.onAfterRender
  mesh.userData.facStaticHeld = count
  mesh.count = 0
  mesh.onAfterRender = function (this: THREE.InstancedMesh, ...args: Parameters<THREE.Object3D['onAfterRender']>) {
    mesh.count = mesh.userData.facStaticHeld as number
    delete mesh.userData.facStaticHeld
    mesh.onAfterRender = after
    after.apply(this, args)
  }
  facStatic.held++
}

/** The material hook: answer this pool (and, the first time, every instanced facade pool in the scene) before it is drawn. */
function facStaticBeforeRender(renderer: THREE.WebGLRenderer, scene: THREE.Scene, object: THREE.Object3D, u: FacadeUniforms) {
  if (FACADE_STATIC_UNIFORM.value < 0.5) return
  const mesh = object as THREE.InstancedMesh
  if (!mesh.isInstancedMesh) return
  const frame = renderer.info.render.frame
  let wrote = false
  if (!facStaticSwept) {
    facStaticSwept = true
    scene.traverse((o) => {
      // By what the material is, not by its name: the strip's houses are 'near-row-facade' (nearRow.ts).
      const fu = facadeUniformsOf(o)
      if (fu) wrote = writeFacStatic(o as THREE.InstancedMesh, fu, frame, scene) || wrote
    })
  }
  wrote = writeFacStatic(mesh, u, frame, scene) || wrote
  holdDraw(mesh, frame)
  if (wrote) publishFacStatic()
}

function publishFacStatic() {
  if (import.meta.env?.DEV && typeof document !== 'undefined') document.documentElement.dataset.facstatic = JSON.stringify(facStatic)
}

/**
 * Answers every instanced facade pool of `scene` NOW, outside any render —
 * what Game calls once, after the last builder and before the first frame.
 *
 * Why: answered inside the first render (the material hook), a pool moves to
 * its own geometry after three projected the scene, so that one draw is held
 * (count 0). That frame may be the only one there is: the start screen is a
 * single static render behind the overlay, and it came out without towers,
 * fabric or the strip's houses. Here no draw is pending, so nothing is held
 * and the first frame is complete. Idempotent: a pool already answered under
 * the version in force costs one comparison. With `?facstatic=legacy` it does
 * nothing. A pool attached later is still answered on its own first draw.
 */
export function prepareFacadeStatic(scene: THREE.Object3D, renderer?: Pick<THREE.WebGLRenderer, 'info'>): void {
  if (FACADE_STATIC_UNIFORM.value < 0.5) return
  // The frame about to be drawn is the "first" one: what is answered here is not late.
  const frame = (renderer?.info.render.frame ?? 0) + 1
  let wrote = false
  scene.traverse((o) => {
    const fu = facadeUniformsOf(o)
    if (fu) wrote = writeFacStatic(o as THREE.InstancedMesh, fu, frame, scene, false) || wrote
  })
  facStaticSwept = true
  if (wrote) publishFacStatic()
}

/** Every facade material made (dev only): setFacadeDebug recompiles them with FACADE_DEBUG. */
const debugMaterials: THREE.MeshStandardMaterial[] = []
/**
 * Dev: 0 = the game; 1 = mask of visible glass; 2 = mask of wall pixels
 * 300-600 u away; 3 / 4 = every facade white / black. A define, so a shipped
 * program never carries it; the harness measures with it (luma of the glass,
 * __frameDiff on far facades) and puts it back to 0.
 */
export function setFacadeDebug(mode: 0 | 1 | 2 | 3 | 4) {
  for (const m of debugMaterials) {
    const d = { ...(m.defines ?? {}) }
    if (mode) d.FACADE_DEBUG = String(mode)
    else delete d.FACADE_DEBUG
    m.defines = d
    m.fog = !mode
    m.needsUpdate = true
  }
}

// The harness reaches it from the page (a module import from the console can be another instance under Vite's ?t=).
if (import.meta.env?.DEV && typeof window !== 'undefined') (window as unknown as { __facadeDebug: typeof setFacadeDebug }).__facadeDebug = setFacadeDebug

/** What `data-facstatic` says, as a copy (dev, and the tests). */
export function facStaticReport() {
  return { ...facStatic }
}

/** Tests only: forget every sweep and every count (the pools keep what they were given). */
export function resetFacStaticForTests() {
  facStaticSwept = false
  Object.assign(facStatic, { pools: 0, late: 0, geometries: 0, worstMs: 0, totalMs: 0, firstFrame: -1, held: 0, loudMismatch: 0, adopted: 0 })
  allBoards = null
}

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
  /** D4-3: this material's volumes of more than two storeys take a finish family (only while `?facadefam` is on). */
  families?: boolean
  /** D4-3: force one family (index into FACADE_FAMILIES) instead of the per-building pick. */
  family?: number
  /** D4-3: night multiplier of the signs (KANBAN_NIGHT_BOOST; 1 = the 0.2.4 rule). City passes 1 under `?facadefam=off`. */
  kanbanNight?: number
  /** D4-3: the finishes this material may deal, far from the line and near it (FAMILY_MASKS bits). */
  familyMask?: readonly [number, number]
}

const lin = (hex: number) => new THREE.Color().setHex(hex)
/** A colour raised to `p` in linear light, its largest channel brought to 1. */
const deepenLin = (hex: number, p: number) => {
  const c = lin(hex)
  c.setRGB(c.r ** p, c.g ** p, c.b ** p)
  return c.multiplyScalar(1 / Math.max(c.r, c.g, c.b, 1e-6))
}
/** D4-3: a sign's night ink with the fuse on — a pale tint of its own ground (KANBAN_LOUD_INK), never white. */
export const kanbanNightInk = (ground: number) => deepenLin(ground, KANBAN_LOUD_INK)
/** D4-3: a loud shop sign's night colour — deepened, scaled to the lit windows' radiant sum (capped like the column signs). */
export function fasciaNight(ground: number, lit: readonly number[]): THREE.Color {
  const n = lin(ground)
  n.setRGB(n.r ** KANBAN_LOUD_DEEPEN, n.g ** KANBAN_LOUD_DEEPEN, n.b ** KANBAN_LOUD_DEEPEN)
  const mean = lit.map(lin).reduce((a, c) => a.add(c), new THREE.Color(0, 0, 0)).multiplyScalar(1 / lit.length)
  return n.multiplyScalar(Math.min((mean.r + mean.g + mean.b) / Math.max(n.r + n.g + n.b, 1e-3), KANBAN_NIGHT_SCALE_MAX))
}
/** A number as a GLSL float literal. */
const f5 = (n: number) => n.toFixed(5)
/** An sRGB hex as a GLSL vec3 literal in linear light. */
const v3lin = (hex: number) => {
  const c = lin(hex)
  return `vec3(${f5(c.r)}, ${f5(c.g)}, ${f5(c.b)})`
}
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
varying vec3 vFacView;
flat varying float vFacMirror;
flat varying float vFacBoard;
flat varying float vFacBalc;
flat varying vec3 vFacadeDim;
flat varying uint vFacadeSeed;
flat varying uint vFacadeFace;
flat varying vec4 vKanA;
flat varying vec4 vKanB;
flat varying uint vKanSeed;
flat varying float vKanLoud;
flat varying vec4 vFamCfg;
flat varying vec3 vFamWall;
flat varying vec4 vFamGlass; // rgb = glass, w = daylight shopfront weight
uniform vec3 uFacGlass;
uniform vec3 uFacWallA;
uniform vec3 uFacWallB;
uniform float uFacArch;
uniform float uFacReflect;
uniform vec4 uFacTrack[${FAMILY_TRACK_POINTS / 2}];
uniform vec2 uFacTokyo;
#ifdef FACADE_DEPARTURE
uniform float uWindowDusk;
#endif
uniform vec4 uFacStops[${FACADE_STOP_COUNT}];
uniform vec4 uFacBoards[${FACADE_BOARD_COUNT}];
uniform vec2 uFacFamMask;
${familyTableGlsl()}
uniform vec4 uFacKanbanCfg;
uniform vec2 uFacKanbanW;
uniform float uFacKanbanOn;
uniform float uFacMode;
uniform float uFacFloorH;
uniform vec2 uFacFam;
uniform float uFacKanbanNight;
uniform float uFacStaticOn;
uniform float uFacDepthOn;
uniform float uFacKanTextOn;
#ifndef FACADE_BAKED
attribute vec2 aFacStatic;
#endif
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
  // D5-2: a balcony box of the fabric (BALCONY_MARK on its instance colour's green).
  vFacBalc = 0.0;
#if defined( USE_INSTANCING_COLOR ) && !defined( FACADE_BAKED )
  if (instanceColor.g < ${f5(-0.5 * BALCONY_MARK)}) vFacBalc = 1.0;
#endif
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
  // Finish family (D4-3), once per building in this stage: 5 = none. Only
  // volumes of more than two storeys; a roof face of a landmark (whose
  // aFacade.y is its depth) counts as tall — they all are.
  // Without one, the fragment's own numbers, passed through exactly: the
  // 0.92-1.08 shade clamp, the material's mirror and glass, its archetype.
  // w: the window archetype, resolved here for every building (the
  // material's, or a die per building); a family adds 8 to it.
  vFamCfg = vec4(0.92, 1.08, uFacReflect, uFacArch >= 0.0 ? uFacArch : min(2.0, floor(facadeRand(vFacadeSeed ^ 0x68e31da4u) * 3.0)));
  if (vFacBalc > 0.5) vFamCfg.w = 0.0;
  // The district wall, per building (moved here from the fragment: one hash fewer per pixel).
  vFamWall = mix(uFacWallA, uFacWallB, facadeRand(vFacadeSeed));
  vFamGlass = vec4(uFacGlass, 0.0);
  if (uFacFam.x > 0.5) {
#ifdef FACADE_BAKED
    float famH = aFacade.z > 0.5 ? 1e4 : aFacade.y;
    ${familyGlsl(true)}
    uint famPickS = famPick;
#else
    float famH = length(instanceMatrix[1].xyz);
    uint famPickS = 0u;
    // D5-2: the pick is per building and never changes, so with the fuse on
    // it rides aFacStatic (written once per pool, facStaticOf) and the
    // polyline walk below is behind a UNIFORM branch: no vertex runs it.
    if (uFacStaticOn > 0.5) {
      famPickS = uint(min(aFacStatic.x, 4.0) + 0.5);
    } else {
      vec2 famP = instanceMatrix[3].xz;
      ${familyGlsl(false)}
      famPickS = famPick;
    }
#endif
    float famStoreys = floor(famH / uFacFloorH + 0.5);
    if (famStoreys >= ${f5(FAMILY_MIN_STOREYS)}) {
      // Everything a family decides is per building: worked out here, so the
      // fragment pays a select and nothing else (≤ 8 ALU, acta D4-3).
      int fi = uFacFam.y >= 0.0 ? int(uFacFam.y) : int(famPickS);
      float famR = facadeRand(vFacadeSeed);
      // The towers stand darker than the street (the three value planes:
      // street wall, dark towers against a light sky, veiled distance).
      vFamWall = mix(FAM_WALL_A[fi], FAM_WALL_B[fi], FAM_STEP[fi] > 0.5 ? step(0.5, famR) : famR)
        * (famStoreys >= ${f5(FAMILY_TALL_STOREYS)} ? ${f5(FAMILY_TALL_VALUE)} : 1.0);
      vFamGlass.rgb = FAM_GLASS[fi];
      // (A family's mirror REPLACES the material's: Nagoya's 0.45 silvered every tower whatever its finish.)
      vFamCfg = FAM_CFG[fi] + vec4(0.0, 0.0, 0.0, 8.0);
      // A balcony's doors are a ribbon whatever the finish (its family mark kept).
      if (vFacBalc > 0.5) vFamCfg.w = 8.0;
    }
  }
}
{
  // The loud sign rule (D4-3) is per building: a loud-district building
  // standing behind a stopped driver's 駅名標 (KANBAN_BOARD_WEDGE) carries no
  // sign at all and no shop signs — nothing of the signs lights inside the
  // board's grown rectangle.
  float kLoud = uFacKanbanNight;
  bool kBoard = false;
#ifndef FACADE_BAKED
  if (kLoud > 1.0) {
    if (uFacStaticOn > 0.5) {
      // D5-2: the same answer, worked out once per instance (boardRuleAt).
      kBoard = aFacStatic.y > 0.5;
    } else {
      vec2 wP = instanceMatrix[3].xz;
      float wR = 0.5 * length(vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)));
      ${boardRuleGlsl()}
    }
    if (kBoard) kLoud = 1.0;
  }
#endif
  vKanLoud = kLoud;
  // D5-2: behind a 駅名標 or an approach board no awning and no lit display
  // window either, in EVERY district: aFacStatic carries the flag for all of
  // them (the loops above only ever ran for the loud ones).
#ifndef FACADE_BAKED
  vFacBoard = uFacStaticOn > 0.5 ? aFacStatic.y : (kBoard ? 1.0 : 0.0);
#else
  vFacBoard = 0.0;
#endif
#ifdef FACADE_DEPARTURE
  // Marunouchi limestone gives way to blue-grey port warehouses. Locality,
  // dye and height are constant over a building, including after sectorising.
  // Leave the brick landmark (baked), approach boards, balconies and roofs
  // alone. The extra channel fits inside the existing glass varying.
  vec2 fromTerminal = instanceMatrix[3].xz - uFacTokyo;
  vec2 fromPort = instanceMatrix[3].xz - uFacStops[${DEPARTURE.portStop}].xy;
  float term2 = dot(fromTerminal, fromTerminal);
  float port2 = dot(fromPort, fromPort);
  float streetDay = (1.0 - uWindowDusk) * (1.0 - smoothstep(${f5(DEPARTURE.fullRadius ** 2)}, ${f5(DEPARTURE.outerRadius ** 2)}, min(term2, port2)));
  if (streetDay > 0.0 && vFacBoard < 0.5 && vFacBalc < 0.5 && vFacadeDim.z < 0.5) {
    float port = smoothstep(-80000.0, 80000.0, term2 - port2);
    float finish = facadeRand(vFacadeSeed);
    // Each facade keeps its window family. Cool towers and warm low walls
    // separate even when viewed across the tracks in flat morning light.
    float tower = smoothstep(13.0, 38.0, vFacadeDim.y);
    vec3 stone = mix(vec3(0.80, 0.61, 0.41), vec3(0.43, 0.64, 0.67), port);
    vec3 render = mix(stone, vec3(0.86, 0.84, 0.74), step(0.48, finish));
    vec3 steel = mix(vec3(0.106, 0.187, 0.252), vec3(0.32, 0.41, 0.48), finish);
    vFamWall = mix(vFamWall, mix(render, steel, tower), streetDay * 0.65);
    vec3 pane = mix(vec3(0.025, 0.067, 0.104), vec3(0.088, 0.228, 0.290), finish);
    vFamGlass.rgb = mix(vFamGlass.rgb, pane, 0.76 * streetDay);
    // No shop paint on the one- and two-storey residential strip.
    if (uFacFam.x > 0.5) vFamGlass.w = streetDay;
  }
#endif
  bool kLoudB = kLoud > 1.0;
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
  if (uFacKanbanOn > 0.5 && kEligible && !kBoard && uFacMode < 0.5 && vFacadeDim.z < 0.5 && vFacBalc < 0.5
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
    // A loud street (D4-3) bands more of its signed buildings.
    float bShare = kLoudB ? max(uFacKanbanCfg.w, ${f5(KANBAN_LOUD_BAND_SHARE)}) : uFacKanbanCfg.w;
    if (uFacKanbanCfg.z > 0.0 && facadeRand(kSeed ^ 0x68e31da4u) < bShare) {
      bRows = 1.0 + min(floor(facadeRand(kSeed ^ 0xb5297a4du) * uFacKanbanCfg.z), uFacKanbanCfg.z - 1.0);
      float bLiftR = facadeRand(kSeed ^ 0x1b56c4e9u);
      bLift = min(floor(bLiftR * ${f5(KANBAN_BAND_MAX_LIFT + 1)}), ${f5(KANBAN_BAND_MAX_LIFT)});
      // A loud district (D4-3) fits its band to the low street blocks instead
      // of dropping it (one row on the second storey of a three-storey
      // block), and on a tall one climbs the wall: up to the fifth storey,
      // with a third row — the wall of signs over the street, not a stripe.
      if (kLoudB) {
        bLift = min(floor(bLiftR * 4.0), max(0.0, kNF - 3.0));
        bRows = min(bRows + step(5.0, kNF - bLift), max(1.0, kNF - 2.0 - bLift));
      }
    }
    float bBlank = mix(${f5(KANBAN_PANEL_BLANK[0])}, ${f5(KANBAN_PANEL_BLANK[1])}, facadeRand(kSeed ^ 0x7feb352du));
    // A loud street leaves fewer of its panels blank (D4-3).
    if (kLoudB) bBlank *= ${f5(KANBAN_LOUD_BLANK)};
    float kTop = max(kFh + cChars * cw, bRows > 0.0 ? kFh * (bRows + bLift + 1.0) : 0.0);
    vKanA = vec4(cw, cChars, side, kTop);
    // w: the sign's own day value (D4-3), dealt here so the fragment adds no hash.
    vKanB = vec4(bRows, bLift, bBlank, mix(${f5(KANBAN_OWN_VALUE[0])}, ${f5(KANBAN_OWN_VALUE[1])}, facadeRand(kSeed ^ 0x9b05688cu)));
    vKanSeed = kSeed;
  }
}
`

/**
 * D5-2, after three's project_vertex (mvPosition is the vertex in VIEW space):
 * the eye in the face's own frame — T along the face's u (BoxGeometry: +x
 * runs toward -z, -x toward +z, +z toward +x, -z toward -x), B up, N out.
 * Dot products do not care which frame they are taken in, so the view frame
 * costs no transform of the position: two columns of the instance matrix
 * turned by modelView, and three dots. Camera-to-vertex is linear over a
 * flat face, so the interpolated vector is exact; the fragment turns it into
 * the parallax of the reveal. Behind a uniform branch: `?facdepth=off` pays
 * nothing here. vFacMirror (−1 where the instance mirrors its face, the sign
 * of its determinant) is the words' too, so `?kanbantext` asks for it.
 */
const VERTEX_VIEW = /* glsl */ `
vFacView = vec3(0.0, 0.0, -1.0);
vFacMirror = 1.0;
if (uFacDepthOn > 0.5 || uFacKanTextOn > 0.5) {
#ifdef USE_INSTANCING
  mat3 fvI = mat3(instanceMatrix);
#else
  mat3 fvI = mat3(1.0);
#endif
  vFacMirror = dot(cross(fvI[0], fvI[1]), fvI[2]) * determinant(mat3(modelMatrix)) < 0.0 ? -1.0 : 1.0;
  if (uFacDepthOn > 0.5 && vFacadeFace < 4u) {
    // N and T as signed columns of the instance's rotation-and-scale.
    bool fvX = vFacadeFace < 2u;
    float fvS = (vFacadeFace == 0u || vFacadeFace == 2u) ? 1.0 : -1.0;
    vec3 fvN = mat3(modelViewMatrix) * (fvS * (fvX ? fvI[0] : fvI[2]));
    vec3 fvT = mat3(modelViewMatrix) * ((fvX ? -fvS : fvS) * (fvX ? fvI[2] : fvI[0]));
    vec3 fvE = mvPosition.xyz;
    vFacView = vec3(dot(fvE, normalize(fvT)), dot(fvE, viewMatrix[1].xyz), dot(fvE, normalize(fvN)));
  }
}
`

/** The finish families as GLSL constants (linear colours), straight from facadeLayout.ts. */
function familyTableGlsl(): string {
  const v3 = (hex: number, k = 1) => {
    const c = lin(hex).multiplyScalar(k)
    return `vec3(${f5(c.r)}, ${f5(c.g)}, ${f5(c.b)})`
  }
  const F = FACADE_FAMILIES
  return `
const vec3 FAM_WALL_A[5] = vec3[5](${F.map((f) => v3(f.wallA)).join(', ')});
const vec3 FAM_WALL_B[5] = vec3[5](${F.map((f) => v3(f.wallB)).join(', ')});
const vec3 FAM_GLASS[5] = vec3[5](${F.map((f) => v3(f.glass, f.glassGain)).join(', ')});
const vec4 FAM_CFG[5] = vec4[5](${F.map((f) => `vec4(${f5(f.shade[0])}, ${f5(f.shade[1])}, ${f5(f.reflect)}, ${f5(f.archetype)})`).join(', ')});
const float FAM_STEP[5] = float[5](${F.map((f) => (f.step ? '1.0' : '0.0')).join(', ')});
`
}

function archGlsl(): string {
  // Archetype table as GLSL constants, straight from facadeLayout.ts.
  const f = (n: number) => n.toFixed(5)
  const rows = ARCHETYPES.map((a) => `vec4(${f(a.x0)}, ${f(a.x1)}, ${f(a.y0)}, ${f(a.y1)})`)
  // Width normalisation and head gradient in cell coordinates. Bake the
  // reciprocals here so the shader needs no division per window pixel.
  const recess = ARCHETYPES.map(({ x0, x1, y0, y1 }) => {
    const slope = 4 / (y1 - y0)
    return `vec3(${f(1 / (x1 - x0))}, ${f(slope)}, ${f(-2.45 - slope * y0)})`
  })
  const bays = ARCHETYPES.map((a) => f(a.bay))
  const gains = ARCHETYPES.map((a) => f(LEGACY_WINDOW_FRACTION / windowFraction(a)))
  const fascia = DEPARTURE.fascia.map(v3lin)
  return `
#ifdef FACADE_DEPARTURE
const vec3 DEPARTURE_FASCIA[4] = vec3[4](${fascia.join(', ')});
#endif
const vec4 FACADE_WIN[3] = vec4[3](${rows.join(', ')});
#ifdef FACADE_SHADE
const vec3 FACADE_RECESS[3] = vec3[3](${recess.join(', ')});
#endif
const float FACADE_BAY[3] = float[3](${bays.join(', ')});
const float FACADE_EGAIN[3] = float[3](${gains.join(', ')});
`
}


const FRAGMENT_PARS = /* glsl */ `
${GFX.polish ? 'uniform vec3 uGlassSky;' : ''}
varying vec2 vFacadeUv;
varying vec3 vFacView;
flat varying float vFacMirror;
flat varying float vFacBoard;
flat varying float vFacBalc;
flat varying vec3 vFacadeDim;
flat varying uint vFacadeSeed;
flat varying uint vFacadeFace;
flat varying vec4 vKanA;
flat varying vec4 vKanB;
flat varying uint vKanSeed;
flat varying float vKanLoud;
flat varying vec4 vFamCfg;
flat varying vec3 vFamWall;
flat varying vec4 vFamGlass; // rgb = glass, w = daylight shopfront weight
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
uniform float uFacFamOn;
uniform vec3 uFacKanbanInkN[4];
uniform vec3 uFacFasN[4];
uniform float uFacDepthOn;
uniform vec3 uFacAwning[4];
uniform float uFacKanTextOn;
uniform sampler2D uFacKanAtlas;
${kanbanTextGlsl()}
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
  float r2 = facadeRand(bSeed ^ 0xb5297a4du);
  // The archetype is resolved per building in the vertex stage (a finish
  // family, D4-3, brings its own and marks itself with +8).
  bool fam = vFamCfg.w >= 8.0;
  int arch = int(vFamCfg.w) & 7;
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
  // D5-2: depth only where a window cell is several device pixels wide (cd is
  // in cells per FILTER_PX pixels); below that, today's flat facade exactly.
  // Behind a 駅名標 or an approach board (vFacBoard) the facade is today's:
  // the board's silhouette keeps the backdrop it was measured against.
#ifdef FACADE_REVEAL
  float depthK = uFacDepthOn * (1.0 - isRoof) * (1.0 - vFacBoard) * smoothstep(${f5(WINDOW_DEPTH_PX[0])}, ${f5(WINDOW_DEPTH_PX[1])}, ${f5(FILTER_PX)} / max(max(cd.x, cd.y), 1e-4));
#else
  const float depthK = 0.0;
#endif

  // Zones up the face.
  bool balc = vFacBalc > 0.5;
  float upper = brick || balc ? 1.0 : facadeStep(fh, fp.y, py);
  float belowPar = 1.0 - facadeStep(fH - ${f5(PARAPET_H)}, fp.y, py);
  float winX = facadePulse(cell.x, win.x, win.y, cd.x);
  // A balcony's ends are its open sides: no window there.
  float glassM = winX * facadePulse(cell.y, win.z, win.w, cd.y) * upper * belowPar * (balc && fW < 1.6 ? 0.0 : 1.0);
  float shopX = facadePulse(cell.x, 0.06, 0.94, cd.x);
  float shopM = shopX * facadeStep(0.3, fp.y, py) * (1.0 - facadeStep(fh - fh * 0.3, fp.y, py)) * (1.0 - upper);
  // 1 while single windows are resolved, 0 once they are below a pixel.
  float nearX = 1.0 - smoothstep(${f5(BAND_FADE_START)}, ${f5(BAND_FADE_END)}, cd.x);
  float nearY = 1.0 - smoothstep(${f5(BAND_FADE_START)}, ${f5(BAND_FADE_END)}, cd.y);
#ifdef FACADE_SHADE
  // Reuse the filtered glass coverage. A shallow recess, two sliding
  // panes and a shaded head replace the second box filter. Let the sash
  // fade first, then the storey, leaving the old mean head shadow.
  vec2 bay = fract(cell);
  vec3 profile = FACADE_RECESS[arch];
  float xPane = abs(bay.x - 0.5) * profile.x;
  float sash = max(12.0 * xPane - 5.0, 1.0 - 20.0 * xPane);
  float sashNear = clamp(1.0 - 3.2 * cd.x, 0.0, 1.0);
  float recess = clamp(max(sash * sashNear, profile.y * bay.y + profile.z), 0.0, 1.0);
  float recM = glassM * mix(${f5(REVEAL_SHARE)}, recess, nearY);
  // The shop fascia casts a short shadow on the display case.
  recM += shopM * nearY * clamp(4.0 * bay.y - 1.9, 0.0, 1.0);
#else
  // The reveal: windows sit back in the wall, so the top of each one is in
  // the lintel's shadow. It is what makes a sunlit window read as a hole
  // even when its glass mirrors a sky as bright as the wall.
  float recM = winX * facadePulse(cell.y, win.w - ${f5(REVEAL_SHARE)} * (win.w - win.z), win.w, cd.y) * upper * belowPar;
#endif
  float stripH = min(${f5(ACCENT_STRIP_H)}, ${f5(ACCENT_STRIP_SHARE)} * fH);
  float topM = 1.0 - facadeStep(fh - 0.12, fp.y, py);
  float stripM = facadeStep(fh - stripH - 0.12, fp.y, py) * topM * (brick ? 0.0 : 1.0);

  // Per-window and per-storey dice, per face: four faces, four evenings.
  uint faceSeed = bSeed ^ (vFacadeFace * 0x27d4eb2du);
  uint rowId = facadeHash(faceSeed ^ (uint(max(0.0, floor(cell.y))) * 0x9e3779b1u));
  uint cellId = facadeHash(rowId ^ (uint(max(0.0, floor(cell.x))) * 0x165667b1u));
  float k0 = facadeRand(cellId);
  float k1 = facadeRand(cellId ^ 0x1b873593u);
  float k2 = facadeRand(cellId ^ 0xcc9e2d51u);
  float k3 = facadeRand(cellId ^ 0x85ebca6bu);
  vec3 meanLitAll = (uFacLit[0] + uFacLit[1] + uFacLit[2] + uFacLit[3]) * 0.25;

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
  // A loud district's sign (D4-3: youth and downtown, fuse on): its fold, near → far.
  bool loud = vKanLoud > 1.0;
  float kanNear = 0.0;
  // D5-2: how much this pixel shows a word (0 = today's pseudo-glyphs), and its ink.
  float kanTextK = 0.0;
  float kanInk = 0.0;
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
        kanNear = onCol ? colNear : nearX * nearY;
        kanTrim = mix(${f5(KANBAN_NIGHT_TRIM.far)}, onCol ? ${f5(KANBAN_NIGHT_TRIM.columnNear)} : ${f5(KANBAN_NIGHT_TRIM.bandNear)}, kanNear);
        vec2 q;
        vec2 dq;
        uint cId;
        vec3 bg;
        int bgI;
        float cellU;
        // Share of the sign's area the ink can reach (1 on a column; on a panel, its line).
        float lineCov = 1.0;
        float lineM = 1.0;
        // D5-2: the word — its atlas cell for this character slot (−1: none),
        // where in the cell this pixel is, and how much of the panel is inside its dark tube frame.
        int tCell = -1;
        // The cell size this word needs to show (KAN_PX: dense kanji wait for more).
        float tPx = 1e4;
        vec2 tq = vec2(0.0);
        float tIn = 1.0;
        if (onCol) {
          float yy = (fp.y - cy0) / cw;
          q = vec2(s / cw, fract(yy));
          dq = vec2(px, py) / cw;
          cId = facadeHash(kSeed ^ (uint(max(0.0, floor(yy))) * 0x632be5abu));
          bgI = int((kSeed >> 4u) & 3u);
          cellU = cw;
          // 縦書き, top to bottom, centred in the column; u in the face's own direction (mirror-proof).
          float tc0 = vKanA.z < 0.5 ? 0.0 : fW - cw;
          int tw = kanWord(kSeed >> 9u, cChars, 0u);
          tPx = KAN_PX[tw];
          float tj = cChars - 1.0 - floor(yy) - floor(0.5 * (cChars - KAN_LEN[tw]));
          tCell = yy >= 0.0 && tj >= 0.0 && tj < KAN_LEN[tw] ? KAN_V[tw * ${KANBAN_WORD_MAX} + int(tj)] : -1;
          tq = vec2((fp.x - tc0) / cw, fract(yy));
          if (vFacMirror < 0.0) tq.x = 1.0 - tq.x;
          tIn = facadePulse(tq.x, 0.07, 0.93, dq.x) * facadePulse(yy / cChars, 0.07 / cChars, 1.0 - 0.07 / cChars, dq.y / cChars);
        } else {
          // Yokogaki on the panel: a line of small square characters, centred
          // in the panel with clear background at both ends — a line of text,
          // never one character framed by the panel's edge.
          // D5-2: a line of WORDS is set larger than the pseudo-glyphs (KANBAN_BAND_LINE_TEXT): a word reaches its 8 px further down the street.
          float lineH = fh * mix(${f5(KANBAN_BAND_LINE)}, ${f5(KANBAN_BAND_LINE_TEXT)}, uFacKanTextOn);
          float pW = pb * bw * ${f5(1 - 2 * KANBAN_PANEL_GAP)};
          float nChars = max(0.0, floor(pW / lineH - ${f5(2 * KANBAN_BAND_END_CLEAR)}));
          float x0 = floor(cell.x / pb) * pb * bw + ${f5(KANBAN_PANEL_GAP)} * pb * bw + 0.5 * (pW - nChars * lineH);
          float xx = (fp.x - x0) / lineH;
          float yy = (fp.y - (floor(cell.y) + mix(${f5(0.5 - 0.5 * KANBAN_BAND_LINE)}, ${f5(0.5 - 0.5 * KANBAN_BAND_LINE_TEXT)}, uFacKanTextOn)) * fh) / lineH;
          q = vec2(fract(xx), fract(yy));
          dq = vec2(px, py) / lineH;
          cId = xx >= 0.0 && floor(xx) < nChars ? facadeHash(pSeed ^ (uint(floor(xx)) * 0x632be5abu)) : 0xffffffffu;
          lineM = facadeStep(0.0, yy, dq.y) * (1.0 - facadeStep(1.0, yy, dq.y));
          lineCov = nChars * lineH * lineH / max(pW * fh * ${f5(KANBAN_BAND_Y1 - KANBAN_BAND_Y0)}, 1e-3);
          bgI = int((pSeed >> 4u) & 3u);
          cellU = lineH;
          // 横書き, left to right as seen from outside (a mirrored instance counts its slots from the other end).
          // Per panel, stepped along the row (never the same word twice side by side).
          int tw = kanWord(facadeHash(kSeed ^ (uint(row) * 0x9e3779b1u) ^ (vFacadeFace * 0xc2b2ae35u)), nChars, uint(max(0.0, floor(cell.x / pb))));
          tPx = KAN_PX[tw];
          float xi = floor(xx);
          float tj = (vFacMirror < 0.0 ? nChars - 1.0 - xi : xi) - floor(0.5 * (nChars - KAN_LEN[tw]));
          tCell = xx >= 0.0 && xi < nChars && tj >= 0.0 && tj < KAN_LEN[tw] ? KAN_H[tw * ${KANBAN_WORD_MAX} + int(tj)] : -1;
          tq = vec2(vFacMirror < 0.0 ? 1.0 - fract(xx) : fract(xx), fract(yy));
          float pXt = cell.x / pb;
          tIn = facadePulse(pXt, ${f5(KANBAN_PANEL_GAP + 0.03)}, ${f5(1 - KANBAN_PANEL_GAP - 0.03)}, cd.x / pb) * facadePulse(cell.y, ${f5(KANBAN_BAND_Y0 + 0.06)}, ${f5(KANBAN_BAND_Y1 - 0.06)}, cd.y);
        }
        bg = uFacKanban[bgI];
        // Detail only while the smallest feature is ≥ 2 px; below, the exact mean.
        float pxU = max(px, py) / ${f5(FILTER_PX)};
        float detail = smoothstep(${f5(KANBAN_GLYPH_PX0)}, ${f5(KANBAN_GLYPH_PX1)}, ${f5(glyphFeature())} * cellU / pxU);
        float ink = cId == 0xffffffffu ? 0.0 : kanbanGlyph(q, dq, cId, detail) * lineM;
        // D5-2: where a character cell is ≥ KAN_PX of its word (KANBAN_TEXT_PX, 12 for dense kanji) device pixels the
        // word replaces the pseudo-glyphs; smaller, today's ink and its fold.
        float tMix = uFacKanTextOn * smoothstep(tPx, tPx + 2.0, cellU / pxU);
        if (tMix > 0.0) {
          float tInk = 0.0;
          if (tCell >= 0) {
            vec2 tuv = (vec2(float(tCell % ${KANBAN_ATLAS.cols}), float(${KANBAN_ATLAS.rows - 1} - tCell / ${KANBAN_ATLAS.cols})) + clamp(tq, 0.0, 1.0)) / vec2(${KANBAN_ATLAS.cols}.0, ${KANBAN_ATLAS.rows}.0);
            vec2 tg = 1.0 / (cellU * vec2(${KANBAN_ATLAS.cols}.0, ${KANBAN_ATLAS.rows}.0));
            // The footprint along the face's own axes (fwidth, taken before any branch): no derivative of its own.
            tInk = textureGrad(uFacKanAtlas, tuv, vec2(fd.x * ${f5(1 / FILTER_PX)}, 0.0) * tg, vec2(0.0, fd.y * ${f5(1 / FILTER_PX)}) * tg).r;
          }
          ink = mix(ink, tInk * lineM, tMix);
          kanTextK = tMix;
          kanInk = ink;
        }
        // By day the ink differs from its panel little in value (it is read by
        // hue and shape, and a dark ink was most of what the signs added to the
        // frame-to-frame difference in motion); after dark it is the LIGHT ink
        // on the saturated ground, never a dark hole that reads as a window.
        vec3 inkDay = dot(bg, vec3(0.2126, 0.7152, 0.0722)) > ${f5(KANBAN_INK_SWITCH)} ? uFacKanbanInk[1] : uFacKanbanInk[0];
        // With the fuse on the night ink is a pale tint of its own ground,
        // never a white that burns nor a signal's white: the glyph reads by
        // value inside the colour (a table per ground, made in JS; the fuse
        // off fills it with today's light ink).
        vec3 inkCol = mix(inkDay, uFacKanbanInkN[bgI], uWindowDusk);
        // With the fuse on the day ink is full: the sign has its own voice (D4-3).
        float inkK = mix(uFacFamOn > 0.5 ? 1.0 : ${f5(KANBAN_DAY_INK)}, 1.0, uWindowDusk);
        kanAlb = mix(bg, inkCol, ink * inkK);
        // The lit box's dark tube frame, only where the word shows.
        kanAlb = mix(kanAlb, bg * 0.22, (1.0 - tIn) * tMix);
        kanMean = mix(bg, inkCol, inkK * lineCov * ${f5(0.5 * (glyphCoverage('solid') + glyphCoverage('vpair')) * KANBAN_GLYPH.hpair)});
      }
    }
  }
  glassM *= 1.0 - max(kanM, kanKill);
  recM *= 1.0 - max(kanM, kanKill);

  // The wall, per building, from the vertex stage: the family's or the district's.
  vec3 wall = vFamWall;
  // The family's glass and mirror replace the district's (D4-3; without a family these are the material's own).
  vec3 glassBase = vFamGlass.rgb;
  float reflBoost = vFamCfg.z;
  float fNight = 1.0;
#if !defined( FACADE_BAKED ) && defined( USE_COLOR )
  // The per-instance shade the city dealt (0.85-1.15), now a gentle variation
  // of a real wall — in a family's own range (D4-3: it never reads vColor to
  // pick the family, only this shade, as before).
  // (A balcony carries its lot's colour with the green moved by BALCONY_MARK: taken back here.)
  vec3 iCol = vColor.rgb + vec3(0.0, balc ? ${f5(BALCONY_MARK)} : 0.0, 0.0);
  wall *= clamp(dot(iCol, vec3(0.3333)) * uFacTintGain, vFamCfg.x, vFamCfg.y);
  // Night energy of this instance (D2-2, cityFabric.ts): red minus blue, 0 for every grey tower tint.
  fNight = clamp(1.0 - (iCol.r - iCol.b), 0.0, 1.0);
  // The fabric row's value plane (D2-2, Yui b): green over the red–blue mean,
  // past the ±8 % the clamp above allows. Fabric only — red above blue; the
  // towers are grey and the skyline's tint is blue.
  if (iCol.r > iCol.b) wall *= clamp(1.0 + 2.0 * (iCol.g - 0.5 * (iCol.r + iCol.b)), 0.6, 1.4);
#endif
  float slab = facadeRand(rowId ^ 0x5bd1e995u);
#ifdef FACADE_SHADE
  // Reuse the storey's existing light seed instead of hashing a second
  // one. The face of each concrete slab catches light at the lower lip.
  wall *= 1.0 + (0.13 * (slab - 0.5) + 0.36 * (0.5 - bay.y)) * nearY;
#else
  // A hint of slab-to-slab variation, gone before it could alias.
  wall *= 1.0 + 0.06 * (facadeRand(rowId ^ 0x2545f491u) - 0.5) * nearY;
#endif

  vec3 glass = glassBase * ${f5(GLASS_GAIN)} * mix(1.0, 0.65 + 0.9 * k3, nearX * nearY);
  glass = mix(wall * 0.5, glass, uFacContrast);
  // The share of the facade the sign covers that was glass: the fill below
  // lifts a sign as much as it lifted the wall-and-glass mix it replaced.
  float kanGlassShare = ${f5(LEGACY_WINDOW_FRACTION)} / FACADE_EGAIN[arch];
  if (kanM > 0.0) {
    // A sign differs from its facade by HUE, not by value (Yui: never louder
    // than the station's own graphics): its albedo takes the luminance of
    // the wall-and-glass it covers, so it neither punches a dark hole nor
    // lights a pale one — and the 駅名標 in front keeps its contrast (Lena).
    vec3 kanFace = mix(wall, glassBase * ${f5(GLASS_GAIN)}, kanGlassShare);
    float kanLum = max(dot(kanMean, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
    kanDay = clamp(${f5(KANBAN_DAY_VALUE)} * dot(kanFace, vec3(0.2126, 0.7152, 0.0722)) / kanLum, ${f5(KANBAN_DAY_MIN)}, 1.0);
    // D4-3: by day the sign keeps a value of its own, not its wall's (the
    // veto «el rótulo iguala el valor de su fachada» is lifted by the acta).
    if (uFacFamOn > 0.5) kanDay = mix(vKanB.w, kanDay, uWindowDusk);
  }
  vec3 accent = uFacAccent;
#ifdef FACADE_BAKED
  if (dot(vFacadeTint, vec3(1.0)) > 0.0) accent = vFacadeTint;
#endif

  vec3 alb = wall;
  float glassAll = 0.0;
  // The loud districts' shop floor (D4-3): per bay, its sign's colour, whether
  // it has one, whether its shutter is down after dark, and its lit colour.
  float fasM = 0.0;
  int fasI = 0;
  float shopVar = 1.0;
  vec3 shopCol = meanLitAll;
  if (loud) {
    fasI = int(min(3.0, floor(k2 * 4.0)));
    // No hash of its own: on the shop floor the per-window dice (k0..k3,
    // per bay and face) are free — no window is drawn there. A shop is dark
    // (shutter down), dim or bright; its sign takes one of the palette's
    // colours at its own value, or there is none.
    shopVar = k3 < ${f5(SHOP_DARK_SHARE)} ? 0.12 : 0.5 + 0.9 * k0;
    shopCol = uFacLit[int(min(3.0, floor(k0 * 4.0)))];
  }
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
    if (fam) {
      // D4-3: the drum becomes a curtain wall — its storeys and bays drawn
      // as glass on the family's mullions, box-filtered like any facade (no
      // moire), the observation band kept. Night stays the band's.
      float gridM = max(winX * facadePulse(cell.y, win.z, win.w, cd.y) * belowPar, bandM);
      alb = mix(wall, glass, gridM);
      glassAll = gridM;
    } else {
      alb = mix(wall, glass, bandM);
      glassAll = 0.55 + 0.45 * bandM;
    }
    glassM = bandM;
    recM = 0.0;
  } else {
    alb = mix(alb, uFacPlinth, 1.0 - upper);
    vec3 shopGlass = glass;
    float awnM = 0.0;
    vec3 awnCol = vec3(0.0);
    if (depthK > 0.0 && nF >= 3.0 && upper < 1.0) {
      // D5-2: a shopfront that reads as one — a dark display window between
      // mullions and, over most shops, a muted awning with its shadow below.
      // No hash of its own: the bay's dice (k0..k3) are free on this floor.
      float mull = facadePulse(fp.x / ${f5(SHOP_MULLION)}, 0.0, ${f5(SHOP_MULLION_SHARE)}, px / ${f5(SHOP_MULLION)});
      shopGlass = mix(glass * ${f5(SHOP_GLASS_DARK)}, uFacPlinth, mull);
      // A loud street keeps its sign over the shutter; the awning goes on the shops without one.
      if ((loud ? k1 < ${f5(FASCIA_NONE_SHARE)} : k1 >= ${f5(AWNING_NONE_SHARE)}) && vFacBoard < 0.5) {
        awnM = shopX * facadeStep(fh * ${f5(AWNING_Y[0])}, fp.y, py) * (1.0 - facadeStep(fh * ${f5(AWNING_Y[1])}, fp.y, py));
        // The valance (its lower edge) a shade darker, the top in the light.
        awnCol = uFacAwning[int(min(3.0, floor(k3 * 4.0)))] * mix(1.0, 0.72, 1.0 - facadeStep(fh * ${f5(AWNING_Y[0] + 0.025)}, fp.y, py));
        float awnSh = shopX * facadeStep(fh * ${f5(AWNING_SHADOW_Y)}, fp.y, py) * (1.0 - facadeStep(fh * ${f5(AWNING_Y[0])}, fp.y, py));
        shopGlass *= mix(1.0, 0.55, awnSh * (1.0 - uWindowDusk));
      }
      shopGlass = mix(glass, shopGlass, depthK);
      awnM *= depthK * (1.0 - upper);
    }
#ifdef FACADE_DEPARTURE
    // The valance sits on the shop's existing fascia. Reuse its filtered
    // opening and its cell dice. Where the shop is subpixel the old band
    // takes over. No extra light, texture, hash or geometry.
    if (vFamGlass.w > 0.0 && upper < 1.0 && !loud) {
      float detail = vFamGlass.w * nearX * nearY * (1.0 - depthK);
      vec3 dye = DEPARTURE_FASCIA[int(min(3.0, floor(k2 * 4.0)))];
      float canopy = detail * shopX * step(0.18, k1);
      float cloth = facadeStep(0.69 * fh, fp.y, py) * topM;
      float shade = facadeStep(0.49 * fh, fp.y, py);
      // The glass darkens below the cloth. Lit displays alternate with
      // closed fronts. The pale sill stops above the contact shadow.
      vec3 display = mix(glass * 0.42, ${v3lin(DEPARTURE.display)}, step(0.72, k0));
      shopGlass = mix(shopGlass, display, detail) * (1.0 - 0.58 * shade * canopy);
      alb = mix(alb, dye, canopy * cloth);
      accent = mix(accent, dye * ${f5(DEPARTURE.trimGain)}, canopy);
      alb *= 1.0 - 0.46 * detail * (1.0 - facadeStep(0.75, fp.y, py));
    }
#endif
    alb = mix(alb, shopGlass, shopM);
    alb = mix(alb, accent, stripM * (1.0 - upper));
    if (loud) {
      // D4-3, loud districts: a sign over most shops (看板 over the shutter),
      // one colour per bay from the district's sign palette at its own value
      // (0.55-1), some bays without; it covers the accent strip there. The
      // bay's edges are the shopfront's (shopX): one new step, no new hash.
      fasM = shopX * facadeStep(fh * 0.7, fp.y, py) * topM * (1.0 - upper) * step(${f5(FASCIA_NONE_SHARE)}, k1);
      alb = mix(alb, uFacKanban[fasI] * (0.55 + 0.45 * k3), fasM);
    }
    // D5-2: the window is a hole. The glass sits WINDOW_DEPTH behind the
    // wall: the eye ray through this pixel meets the glass plane o further
    // on (in the face's own metres); if that lands outside the opening, the
    // pixel sees a reveal — a jamb, the head's soffit or the sill — lit by
    // the sun by its own normal; and where the ray from the glass toward the
    // sun leaves through the head or a jamb, the glass is in their shadow.
    // EVERYTHING of it is inside depthK > 0 (depthK itself is taken outside
    // any branch): a wall whose window cells are under 4 px pays one
    // smoothstep and today's two mixes.
    if (depthK > 0.0 && glassM > 0.0) {
      vec3 vv = normalize(vFacView);
      vec2 half2 = 0.5 * vec2((win.y - win.x) * bw, (win.w - win.z) * fh);
      vec2 o = clamp(vv.xy / max(-vv.z, ${f5(WINDOW_DEPTH_GRAZE)}) * ${f5(WINDOW_DEPTH)}, -half2, half2);
      vec2 gc = cell + o / vec2(bw, fh);
      float hx = facadePulse(gc.x, win.x, win.y, cd.x);
      float hy = facadePulse(gc.y, win.z, win.w, cd.y);
      float gHit = mix(1.0, hx * hy, depthK);
      // The sash in the glass plane (it moves with the glass): a thin frame
      // round the opening and the meeting stile of two sliding panes — or,
      // on the tall fins, a transom a third of the way up.
      vec2 sw = vec2(${f5(SASH_W)} / bw, ${f5(SASH_W)} / fh);
      float inner = facadePulse(gc.x, win.x + sw.x, win.y - sw.x, cd.x) * facadePulse(gc.y, win.z + sw.y, win.w - sw.y, cd.y);
      float midX = 0.5 * (win.x + win.y);
      float stile = arch == 2 ? facadePulse(gc.y, mix(win.z, win.w, 0.33) - 0.5 * sw.y, mix(win.z, win.w, 0.33) + 0.5 * sw.y, cd.y)
                              : facadePulse(gc.x, midX - 0.5 * sw.x, midX + 0.5 * sw.x, cd.x);
      float sashM = gHit * clamp(1.0 - inner + stile, 0.0, 1.0) * depthK;
#if NUM_DIR_LIGHTS > 0
      vec3 sL = directionalLights[0].direction;
#else
      vec3 sL = vec3(0.0, 1.0, 0.0);
#endif
      vec3 sB = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
      vec3 sT = cross(sB, normal) * vFacMirror;
      vec3 sF = vec3(dot(sL, sT), dot(sL, sB), dot(sL, normal));
      // The reveal's light against the face's (three lights this pixel with
      // the face's normal). Never under REVEAL_FLOOR of the wall: the sky
      // reaches into a reveal 0.4 u deep (Aiko: a hole, never a black one).
      float faceLit = 0.45 + max(sF.z, 0.0);
      float jamb = 0.45 + max(-sign(o.x) * sF.x, 0.0);
      float head = 0.45 + max(-sF.y, 0.0);
      float sill = 0.45 + max(sF.y, 0.0);
      float hor = (1.0 - hx) / max((1.0 - hx) + (1.0 - hy) * hx, 1e-3);
      float revLit = mix(o.y > 0.0 ? head : sill * 1.25, jamb, hor) / faceLit;
      vec3 revCol = wall * clamp(mix(1.0, revLit, 1.0 - uWindowDusk), ${f5(REVEAL_FLOOR)}, 1.6);
      // The sun's shadow on the glass, from where the eye meets it toward the
      // sun, held to half the opening: it shades the glass, it does not black it out.
      float sunSh = 0.0;
      if (sF.z > 0.02) {
        vec2 sc = gc + clamp((sF.xy / sF.z) * ${f5(WINDOW_DEPTH)}, -half2, half2) / vec2(bw, fh);
        sunSh = (1.0 - facadePulse(sc.x, win.x, win.y, cd.x) * facadePulse(sc.y, win.z, win.w, cd.y)) * (1.0 - uWindowDusk) * depthK;
      }
      alb = mix(alb, glass, glassM * gHit);
      alb = mix(alb, revCol, glassM * (1.0 - gHit));
      // Today's band of shade under the lintel, on the glass the eye still sees…
      recM = mix(recM, recM * gHit, depthK);
      alb = mix(alb, glass * ${f5(REVEAL_DARK)}, recM);
      // …and the sun's own shadow of head and jambs, lighter (the sky still
      // lights a shaded pane, and it still mirrors the sky: reflE ignores it).
      alb = mix(alb, glass * ${f5(WINDOW_SUN_SHADE)}, max(glassM * gHit * sunSh - recM, 0.0));
      alb = mix(alb, ${v3lin(SASH_COLOUR)} * mix(1.0, 0.6, recM / max(glassM, 1e-3)), glassM * sashM);
      glassM *= gHit * (1.0 - sashM);
    } else {
      alb = mix(alb, glass, glassM);
      alb = mix(alb, glass * ${f5(REVEAL_DARK)}, recM);
    }
    if (depthK > 0.0) {
      // The sill: a light ledge under each window, and its thin shadow on the wall.
      float sx = facadePulse(cell.x, win.x - ${f5(SILL_OVERHANG)} / bw, win.y + ${f5(SILL_OVERHANG)} / bw, cd.x) * upper * belowPar * (balc ? 0.0 : 1.0);
      float sillM = sx * facadePulse(cell.y, win.z - ${f5(SILL_H)} / fh, win.z, cd.y);
      float sillSh = sx * facadePulse(cell.y, win.z - ${f5(SILL_H + SILL_SHADOW_H)} / fh, win.z - ${f5(SILL_H)} / fh, cd.y) * (1.0 - uWindowDusk);
      alb = mix(alb, wall * 1.28 + 0.02, sillM * depthK * (1.0 - kanKill));
      alb *= 1.0 - 0.3 * sillSh * depthK * (1.0 - kanKill);
      alb = mix(alb, awnCol, awnM);
    }
    if (balc) {
      // D5-2, the fabric's balconies: per storey the slab's edge, a pale
      // parapet in front of the doors and the shade of the next slab over
      // them. Painted at every distance (filtered pulses, folding into their
      // mean as a storey shrinks): it is a volume, the eye sees it far away.
      float parM = facadePulse(cell.y, 0.0, ${f5(BALCONY_PARAPET)}, cd.y);
      float slabM = facadePulse(cell.y, 0.0, ${f5(BALCONY_SLAB)}, cd.y);
      float softM = facadePulse(cell.y, ${f5(1 - BALCONY_SOFFIT)}, 1.0, cd.y);
      // Two kinds of parapet per building: pale concrete, or a slate rail with a frosted panel.
      vec3 parCol = facadeRand(bSeed ^ 0x2c1b3c6du) < 0.55 ? wall * 1.32 + 0.03 : vec3(0.30, 0.33, 0.37) * (0.8 + 0.4 * wall);
      // The ends are open: behind the parapet, the dark of the balcony.
      if (fW < 1.6) alb = mix(alb, wall * 0.3, 1.0 - parM);
      alb = mix(alb, alb * 0.55, softM * (1.0 - uWindowDusk));
      alb = mix(alb, parCol, parM);
      alb = mix(alb, wall * 0.62, slabM);
      glassM *= 1.0 - max(parM, softM * 0.5);
      recM *= 1.0 - parM;
    }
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
  vec3 eyeRay = normalize(vViewPosition);
  float grazing = 1.0 - clamp(dot(normal, eyeRay), 0.0, 1.0);
  float fres = grazing * grazing * grazing;
  ${GFX.polish ? `
  // A vertical window keeps the ray's elevation on reflection. At street
  // level it sees the building opposite, then the horizon and the open sky.
  // View rotation cancels: no screen-space gradient stuck to the cab.
  float elevation = -dot(eyeRay, viewMatrix[1].xyz);
  float openSky = smoothstep(-0.15, 0.36, elevation);
  vec3 street = fSky * vec3(0.23, 0.38, 0.53);
  vec3 highSky = uGlassSky * vec3(0.93, 1.23, 1.48);
  fSky = mix(street, highSky, openSky) + fSky * (0.52 - abs(openSky - 0.5));
  fSky += vec3(0.045, 0.087, 0.18) * uWindowDusk;
  ` : ''}
  vec3 reflE = fSky * (mix(${f5(REFLECT_NORMAL)}, ${f5(REFLECT_GRAZING)}, fres) + reflBoost) * clamp(glassAll - recM * ${f5(1 - REVEAL_DARK)}, 0.0, 1.0) * mix(1.0, ${f5(NIGHT_REFLECT)}, uWindowDusk);
  vec3 emit = reflE;
  // A sign face is glossy (acrylic over a light box): it mirrors the sky as
  // the glass it covers did, in the share that glass had of the facade — so
  // its mean radiance is the face's in sun AND in shade, and it differs from
  // its facade by hue. Matched on albedo alone, a sign in shade lost the sky
  // the windows mirrored and punched a dark hole (Nagoya, the near corner).
  if (kanM > 0.0) {
    emit += fSky * (mix(${f5(REFLECT_NORMAL)}, ${f5(REFLECT_GRAZING)}, fres) + reflBoost) * (kanM * kanGlassShare) * mix(1.0, ${f5(NIGHT_REFLECT)}, uWindowDusk);
  }

  // Night: the 0.2.3 rule per window, folding into storey bands and then into the mean.
  float dusk = uWindowDusk;
  float onShare = clamp((dusk - 0.02) / 0.9, 0.0, 1.0);
  vec3 meanLit = meanLitAll;
  float litOne = step(k0, uFacLitChance) * step(1.0 - dusk, 0.08 + 0.9 * k1);
  vec3 litCol = uFacLit[int(min(3.0, floor(k2 * 4.0)))];
  ${GFX.polish ? `
  // Vary the blind height and lamp temperature using the existing bay
  // seed. The edge widens with the footprint and folds into the same
  // storey mean before individual panes can flicker.
  float blind = facadeStep(0.34 + 0.65 * k3, fract(cell.y), cd.y);
  vec3 lamp = mix(vec3(1.0, 0.53, 0.23), vec3(0.48, 0.83, 1.0), smoothstep(0.31, 0.68, slab));
  litCol *= lamp * (0.42 + 0.64 * k2) * mix(0.84, 1.0 - 0.65 * blind, nearX * nearY);
  meanLit *= vec3(0.50, 0.45, 0.40);
  ` : ''}
  float rowVar = mix(1.0, 0.3 + 1.4 * slab, nearY);
  vec3 band = meanLit * (uFacLitChance * onShare * rowVar * ${f5(BAND_TRIM)});
  vec3 winE = mix(band, litCol * litOne, nearX * nearY);
  float gain = uFacEmis * (brick ? ${f5(LEGACY_WINDOW_FRACTION / 0.216)} : skin ? 1.0 : FACADE_EGAIN[arch]);
  emit += winE * gain * glassM * fNight;
  // Shopfronts: most of a street's ground floor stays lit after dark —
  // dimly, and folded like the windows once it is a sliver of a pixel.
  emit += shopCol * shopM * onShare * ${f5(SHOP_GLOW)} * uFacEmis * mix(${f5(BAND_TRIM)}, 1.0, nearX * nearY) * fNight * shopVar
    // D5-2: in the loud districts the display windows are lit after dark, where the shopfront is drawn.
    * (1.0 + ${f5(LOUD_SHOP_BOOST)} * depthK * (loud ? 1.0 : 0.0) * (1.0 - vFacBoard));
  if (fasM > 0.0) {
    // The shop signs after dark: their own colour, deepened like the column
    // signs and scaled to the lit windows' radiant sum (uFacFasN, made in JS),
    // at FASCIA_NIGHT of a lit window × the building's multiplier.
    emit += uFacFasN[fasI] * (fasM * onShare * uFacEmis * vKanLoud * ${f5(FASCIA_NIGHT)} * mix(${f5(KANBAN_LOUD_FAR)}, 1.0, nearX * nearY) * fNight);
  }
  // Signs after dark: the windows' switch-on curve (onShare, no threshold of
  // their own) and the windows' mean energy per unit of facade, so the face
  // keeps its night energy; the colour is normalised to the lit windows'
  // radiant sum and the ink stays brighter than the ground. Static: no blink.
  if (kanM > 0.0) {
    // Normalised by radiant sum, not luminance: same energy as the windows,
    // and a blue sign stays blue instead of being pushed to a pale white.
    // A loud sign deepens further (D4-3): neon reads as colour, not as one more window.
    float kanDeep = loud ? ${f5(KANBAN_LOUD_DEEPEN)} : ${f5(KANBAN_NIGHT_DEEPEN)};
    vec3 kanNight = pow(kanAlb, vec3(kanDeep));
    // D5-2: a word must read after dark too — a lit box with its letters
    // brighter than its ground, not one blown pane: the ground gives, the ink
    // takes (about the same light over a cell), only where a word shows.
    kanNight *= mix(1.0, mix(${f5(KANBAN_NIGHT_GROUND)}, ${f5(KANBAN_NIGHT_LETTER)}, kanInk), kanTextK);
    float kanL = max(dot(pow(kanMean, vec3(kanDeep)), vec3(1.0)), 1e-3);
    float kanScale = min(dot(meanLit, vec3(1.0)) / kanL, ${f5(KANBAN_NIGHT_SCALE_MAX)});
    // D4-3: in a loud district the sign outshines the windows — a multiple of
    // a LIT window's radiance (uFacKanbanNight), folding to KANBAN_LOUD_FAR of
    // it far away; elsewhere the 0.2.4 energy rule, untouched.
    float kanE = loud ? vKanLoud * mix(${f5(KANBAN_LOUD_FAR)}, 1.0, kanNear) : uFacLitChance * kanTrim * ${f5(LEGACY_WINDOW_FRACTION)};
    emit += kanNight * kanScale * kanM * onShare * uFacEmis * kanE * fNight;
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
#ifdef FACADE_DEBUG
  // Dev masks for the acta's measures (setFacadeDebug; never defined in a
  // shipped program), black or white — the tone mapper keeps those two apart
  // whatever it does to a hue (fog is off while a mask is drawn): 1 = the
  // glass the eye sees, 2 = a wall fragment 300-600 u from the eye, 3 = every
  // facade pixel, 4 = none (a pixel that flips between 3 and 4 is a facade's).
  float dbgD = length(vViewPosition);
  float dbgV = FACADE_DEBUG == 1 ? step(0.5, glassM) : FACADE_DEBUG == 2 ? step(300.0, dbgD) * step(dbgD, 600.0) * (1.0 - isRoof) : FACADE_DEBUG == 3 ? 1.0 : 0.0;
  diffuseColor.rgb = vec3(0.0);
  roughnessFactor = 1.0;
  totalEmissiveRadiance = vec3(40.0 * dbgV);
#endif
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
    // A loud district (D4-3, fuse on) bands more of its signed buildings.
    uFacKanbanCfg: { value: new THREE.Vector4(k?.share ?? 0, k?.maxStoreys ?? 0, k?.bandRows ?? 0, k?.bandShare ?? 0) },
    // D4-3, per ground colour: the night ink (fuse off: today's light ink) and the shop sign's night colour.
    uFacKanbanInkN: { value: (k?.colors ?? [0, 0, 0, 0]).map((c) => (GFX.facadeFamilies ? kanbanNightInk(c) : lin(k?.inkLight ?? 0xffffff))) },
    uFacFasN: { value: (k?.colors ?? [0, 0, 0, 0]).map((c) => fasciaNight(c, p.lit)) },
    uFacKanbanW: { value: new THREE.Vector2(...clampWidth(k?.colWidth)) },
    uFacKanbanOn: FACADE_KANBAN_UNIFORM,
    uFacFillOn: FACADE_FILL_UNIFORM,
    // D4-3: families (on, forced index or -1), the shared fuse, the sign multiplier.
    uFacFam: { value: new THREE.Vector2(GFX.facadeFamilies && opts.families ? 1 : 0, opts.family ?? -1) },
    uFacFamMask: { value: new THREE.Vector2(...(opts.familyMask ?? [FAMILY_ALL, FAMILY_ALL])) },
    uFacFamOn: FACADE_FAMILY_UNIFORM,
    uFacKanbanNight: { value: opts.kanbanNight ?? 1 },
    uFacTrack: FACADE_TRACK_UNIFORM,
    uFacTokyo: FACADE_TOKYO_UNIFORM,
    uFacStops: FACADE_STOPS_UNIFORM,
    uFacBoards: FACADE_BOARDS_UNIFORM,
    uFacStaticOn: FACADE_STATIC_UNIFORM,
    uFacDepthOn: FACADE_DEPTH_UNIFORM,
    uFacKanTextOn: FACADE_KANBAN_TEXT_UNIFORM,
    uFacKanAtlas: FACADE_KANBAN_ATLAS_UNIFORM,
    uFacAwning: { value: AWNING_COLOURS.map(lin) },
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: ROUGH_WALL, metalness: 0, emissive: 0xffffff })
  const baked = !!opts.baked
  mat.name = baked ? 'facade-baked' : 'facade'
  mat.userData.facadeUniforms = uniforms
  if (baked) mat.defines = { FACADE_BAKED: '' }
  // D5-2: the instanced variant answers each pool's per-building questions once, before its first draw.
  else mat.onBeforeRender = (renderer, scene, _camera, _geometry, object) => facStaticBeforeRender(renderer, scene as THREE.Scene, object, uniforms)
  // Without aFacStatic not every approach board is known. Omit the shop pass.
  const departure = GFX.departure && GFX.facadeStatic && !baked
  if (departure) mat.defines = { ...mat.defines, FACADE_DEPARTURE: '' }
  // The painted depth, in the program or not (both variants): see FACADE_REVEAL.
  if (FACADE_REVEAL) mat.defines = { ...(mat.defines ?? {}), FACADE_REVEAL: '' }
  const shade = GFX.facadeShade && !baked && !FACADE_REVEAL
  if (shade) mat.defines = { ...mat.defines, FACADE_SHADE: '' }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    if (GFX.polish) shader.uniforms.uGlassSky = GLASS_SKY
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${VERTEX_PARS}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${VERTEX_MAIN}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_VIEW}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${FRAGMENT_PARS}`)
      .replace('#include <emissivemap_fragment>', FRAGMENT_MAIN)
  }
  // One key per variant: the program differs only by the define. v2 since D5-2
  // (the same two programs as v1, renamed: the count stays 155).
  if (import.meta.env?.DEV) debugMaterials.push(mat)
  mat.customProgramCacheKey = () => (baked ? 'metric-facade-v2-baked' : 'metric-facade-v2') + (FACADE_REVEAL ? '-reveal' : '') + (departure ? '-departure' : '') + (shade ? '-shade' : '') + (GFX.polish ? '-sky' : '')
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
