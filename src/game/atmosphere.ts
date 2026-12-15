/**
 * The air between the eye and the world (LUZ-3): one haze, shared by the
 * fog and the bottom of the sky, thinner with height and warmer toward a low
 * sun, and gone inside a tunnel.
 *
 * What it fixes. Until 0.2.3 the fog was a flat linear wash and the sky dome
 * wrote raw linear numbers as if they were sRGB. The fog shows its authored
 * hex (three mixes it in AFTER the colour-space conversion), the dome showed
 * a darker, more saturated version of the SAME keyframe — so a distant tower,
 * fully fogged, came out paler than the sky right behind it, and every ridge
 * past fogFar was a flat pale cut-out (a luma jump of ≈63-67 at the horizon).
 * The dome now converts like every other material (DayNightCycle), its lowest
 * band IS the fog colour, and the fog itself learnt two things:
 *
 * · Height. A sight line to a high point crosses less low, dense air than a
 *   sight line along the ground. For an exponential atmosphere of scale
 *   height H, a ray that climbs from the eye to a point h above the haze
 *   base sees the optical depth of a level ray of length d·g(h), with
 *   g(h) = (1 − e^(−h/H)) · H/h. So the fog keeps three's own smoothstep and
 *   only rescales the depth it is fed: low things never fog LESS than before
 *   (g = 1 under the base — name boards and level crossings still vanish at
 *   fog.far, which is what drawDistance.ts relies on), the tops of towers
 *   and ridges keep their colour longer, and they still fog completely
 *   further out. A tower reads as solid at the top and dissolving at the
 *   foot, instead of one pale slab. A second, thin layer of denser ground
 *   air (HAZE_GROUND_EXTRA) adds the aerial perspective the flat fog never
 *   had between ~400 u and the horizon, where from the cab the fields ran
 *   unfogged into a hard edge.
 *
 * · The sun. Toward a low sun the haze is lit from behind and glows: the fog
 *   colour leans toward the sun's colour in a lobe around its direction, at
 *   golden hour only. The dome's band takes the SAME lobe, so the horizon
 *   stays one colour on both sides of the silhouette.
 *
 * Both fade to nothing with `tunnelF`: inside the lining there is no sky to
 * thin the air or light it, and the tunnel's own fog must be the same at
 * 13:00, at 17:30 and in a storm.
 *
 * How it is wired. The fog chunks are rewritten once, globally (like the
 * shadow edge fade in shadowRig.ts), so every material that includes them —
 * built-in or ShaderMaterial — gets the new code with no new program. The
 * three uniforms it reads cannot be smuggled in through the chunks, though:
 * each material has to be HANDED them. `installAtmosphere()` walks the scene
 * and does that (chaining any onBeforeCompile already there, keeping each
 * material's program key exactly as it was, so no program is added or
 * split), `withAtmosphere()` does it for one material built later, and
 * `findUnhazed()` is the dev assert that names any fogged material that was
 * missed. A material that misses them is not broken — every uniform reads 0
 * and 0 means "the 0.2.3 fog" — just silently flat, which is why the assert
 * exists.
 *
 * Pure on purpose (no three import, no DOM): the chunk patch, the strengths
 * and the haze formula itself are tested under node (test/atmosphere.test.ts).
 */

import { doubleFields } from './doubleFields.ts'

// ── Calibration ────────────────────────────────────────────────────────────
// Every number the look depends on, in one place, for tuning in a live session.

/** World height under which the air is "ground air": the fog is exactly 0.2.3's there. Above the rail head and the name boards (≈5 u). */
export const HAZE_BASE_Y = 6
/** Scale height H of the haze (world units): how fast it thins upward. A 150-u tower top sees ≈ 0.6 of the fog its foot does. */
export const HAZE_SCALE_HEIGHT = 140
/** 0..1 — how much of the height thinning is applied (1 = the full exponential atmosphere). */
export const HAZE_HEIGHT_STRENGTH = 0.9
/**
 * A second, thin layer of denser air on the ground, on top of the main haze:
 * how much it adds at ground level (0.5 = the ground air is 1.5× 0.2.3's flat
 * fog) and its own scale height. The keyframes' fog only closes at fogFar
 * (1600 at noon), and from the cab everything between ~800 u and the horizon
 * fits in two or three rows of pixels: the fields ran unfogged up to a hard
 * edge. The ground layer spreads that fade over rows the eye can see, while
 * being too thin to touch the tops of towers and ridges, which the main haze
 * is already letting through. Never negative, so nothing low ever fogs LESS
 * than in 0.2.3 (drawDistance.ts hides boards and crossings at fog.far
 * trusting they are pure fog colour there).
 */
export const HAZE_GROUND_EXTRA = 0.5
export const HAZE_GROUND_LAYER = 25
// Separate the second row of buildings from the first without shortening
// the view, or veiling the stop board on the final approach. A fraction of
// the air still transparent, so the far colour remains the dome's exactly.
const STREET_START = 52
const STREET_END = 245
const STREET_WEIGHT = 0.3
const STREET_RANGE_SQ = STREET_END ** 2 - STREET_START ** 2

/** Linear sky colour for the upper panes. The fog uniforms are in output space. */
export const GLASS_SKY = { value: { r: 0, g: 0, b: 0 } }
/** Most the fog colour leans to the sun's colour, dead on the sun's bearing, at the best golden-hour moment. */
export const SUN_HAZE_MAX = 0.5
/** Width of the lobe around the sun: cos(angle)^this. 6 ≈ half strength at 28° off the sun. */
export const SUN_HAZE_POWER = 6
/** Light elevation (deg) over which the glow comes in as the sun clears the horizon… */
export const SUN_HAZE_RISE_DEG: readonly [number, number] = [-5, 1]
/** …and over which it goes as the sun climbs out of golden hour. */
export const SUN_HAZE_FADE_DEG: readonly [number, number] = [9, 26]
/** How much of the haze colour toward the sun is the sun's colour (the rest is the fog's own, so it is the AIR glowing, not a flat orange disc). */
export const SUN_HAZE_TINT = 0.75
/**
 * The sky's lowest band, as the view direction's y: pure haze colour up to
 * the first value, the keyframe gradient from the second. Wide on purpose:
 * fogged towers and ridges stand up to ~8° above the horizon from the cab,
 * and against a bluer sky there they were pale cut-outs however well their
 * feet dissolved.
 */
export const HORIZON_BAND: readonly [number, number] = [0.02, 0.2]

// ── Shared uniforms ────────────────────────────────────────────────────────
// Plain objects on purpose: three uploads a vec4 from {x,y,z,w} and a vec3
// from {x,y,z} or {r,g,b}, so no three import is needed to hold them, and
// every material that receives them shares the SAME objects — one write per
// frame reaches them all, like WINDOW_DUSK_UNIFORM.

export interface Vec4Like { x: number; y: number; z: number; w: number }
export interface Vec3Like { x: number; y: number; z: number }
export interface RgbLike { r: number; g: number; b: number }

export const ATMO_UNIFORMS = Object.freeze({
  /** x = 1/H, y = strength of the whole height term (0 = flat 0.2.3 fog), z = sun haze amount, w = ground layer's extra density. */
  uAtmo: { value: { x: 0, y: 0, z: 0, w: 0 } as Vec4Like },
  /** World direction TO the sun (unit). */
  uAtmoSunDir: { value: { x: 0, y: 1, z: 0 } as Vec3Like },
  /** What the haze leans to toward the sun — in OUTPUT colour space, like three's fogColor: the fog mixes after the colour-space conversion. */
  uAtmoSunTint: { value: { r: 1, g: 1, b: 1 } as RgbLike },
  /**
   * The open-air fog colour (output space): what the sky's lowest band and
   * Fuji's foot dissolve into. Taken BEFORE the tunnel pulls the fog to its
   * lining colour — the sky seen through a portal is still the outside sky.
   * Not read by the fog chunks (they have three's own fogColor).
   */
  uAtmoHorizon: { value: { r: 0.8, g: 0.9, b: 1 } as RgbLike },
})

// ── Strengths per frame ────────────────────────────────────────────────────

export interface AtmosphereInput {
  /** Elevation of the sun's LIGHT in degrees (sunPath.ts), not the clock's. */
  lightElevationDeg: number
  /** Eased overcast, 0 = clear, ≥1 = closed (a storm asks for more than 1). */
  overcast: number
  /** How deep in a tunnel the EYE is, 0..1 (Game.viewTunnelF). */
  tunnel: number
  /** `?air=legacy`. */
  legacy: boolean
}

/** The numbers of an AtmosphereInput (test/doubleFields.test.ts writes a fraction into each). */
export const ATMOSPHERE_INPUT_NUMBERS = ['lightElevationDeg', 'overcast', 'tunnel'] as const

/**
 * Game's one input object, made once and written every frame. Its numbers are doubles from birth (doubleFields.ts):
 * `tunnel` stays 0 for half the ring and its first fraction, at the first tunnel mouth, rewrote the object's map.
 */
export function newAtmosphereInput(legacy: boolean): AtmosphereInput {
  return doubleFields<AtmosphereInput>({ lightElevationDeg: 0, overcast: 0, tunnel: 0, legacy }, ATMOSPHERE_INPUT_NUMBERS)
}

export interface AtmosphereStrengths {
  /** 0..1 — goes to uAtmo.y. */
  height: number
  /** 0..SUN_HAZE_MAX — goes to uAtmo.z. */
  sun: number
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

/** How strong the two effects are right now. Writes into `out` (no allocation per frame). */
export function atmosphereStrengths(i: AtmosphereInput, out: AtmosphereStrengths = { height: 0, sun: 0 }): AtmosphereStrengths {
  if (i.legacy) {
    out.height = 0
    out.sun = 0
    return out
  }
  // Under the lining there is no sky: neither thinning nor glow. Same factor
  // that pulls the fog to TUNNEL_FOG, so the two arrive together.
  const open = 1 - clamp01(i.tunnel)
  out.height = HAZE_HEIGHT_STRENGTH * open
  const el = i.lightElevationDeg
  const golden = smoothstep(SUN_HAZE_RISE_DEG[0], SUN_HAZE_RISE_DEG[1], el) * (1 - smoothstep(SUN_HAZE_FADE_DEG[0], SUN_HAZE_FADE_DEG[1], el))
  // A closed sky hides the sun the glow comes from.
  out.sun = SUN_HAZE_MAX * golden * clamp01(1 - i.overcast) * open
  return out
}

// ── Morning ground mist ────────────────────────────────────────────────────

/**
 * Clock hours of the dawn mist: it rises with the first light, holds through
 * sunrise and is gone by 7:12 — BEFORE the game's first frame (7:30). It was
 * tried through to 9:00 so that the morning would never read as an evening;
 * what it did was turn the opening frame into an overcast day in which no
 * judge could say where the sun was. Low, cool air on the fields still tells
 * a dawn from a dusk; it just does not get to sit on the first impression.
 */
export const MORNING_MIST_HOURS: readonly [number, number, number, number] = [5.3, 5.9, 6.5, 7.2]
/**
 * How much the mist multiplies the ground layer's density at its peak
 * (uAtmo.w × (1 + this)). Only the THIN ground layer: tower tops and
 * ridges stay clear above it, which is what reads as mist and not as a
 * dirtier noon. It rides inside the height term, so the tunnel (height 0)
 * cancels it with the rest of the haze.
 */
export const MORNING_MIST_GROUND = 1.6

/** 0..1 — how much morning mist lies on the ground at this clock hour. */
export function morningMist(hour: number): number {
  const h = hour >= 0 && hour < 24 ? hour : ((hour % 24) + 24) % 24
  const [a, b, c, d] = MORNING_MIST_HOURS
  return smoothstep(a, b, h) * (1 - smoothstep(c, d, h))
}

// ── The formula, mirrored ──────────────────────────────────────────────────
// The GLSL below and these two functions are the same maths; the tests pin
// the look (the tower gate of the acta) on these.

/** g(h): the fraction of its true depth a sight line to a point `worldY` high is fogged as, relative to ground air. 1 at and under the base. */
export function hazeDepthScale(worldY: number, baseY = HAZE_BASE_Y, scaleHeight = HAZE_SCALE_HEIGHT): number {
  const x = Math.max(0, worldY - baseY) / scaleHeight
  // Series near 0: (1 − e^−x)/x → 1 − x/2. Also what keeps 0/0 out of the shader.
  return x < 1e-3 ? 1 - 0.5 * x : (1 - Math.exp(-x)) / x
}

/**
 * The depth multiplier for a sight line to `worldY`: main haze plus the thin
 * ground layer, each as the mean density the ray crosses. HAZE_GROUND_EXTRA + 1
 * at the ground, falling toward 0 high up.
 */
export function hazeDepthScaleTotal(worldY: number, extra = HAZE_GROUND_EXTRA): number {
  return hazeDepthScale(worldY) + extra * hazeDepthScale(worldY, HAZE_BASE_Y, HAZE_GROUND_LAYER)
}

/** The fog factor the patched chunk mixes by, with the height term at `strength` (0 = three's own). */
export function hazeFogFactor(depth: number, worldY: number, near: number, far: number, strength = HAZE_HEIGHT_STRENGTH, extra = HAZE_GROUND_EXTRA): number {
  const scale = hazeDepthScaleTotal(worldY, extra)
  return smoothstep(near, far, depth * (1 + (scale - 1) * strength))
}

/** Reference for the additional optical depth. Range is radial, independent of camera yaw. */
export function streetFogFactor(fog: number, range: number, worldY: number, strength = HAZE_HEIGHT_STRENGTH): number {
  const u = clamp01((range * range - STREET_START ** 2) / STREET_RANGE_SQ)
  return fog + (1 - fog) * STREET_WEIGHT * strength * hazeDepthScale(worldY) * u * (2 - u)
}

// ── The chunk patch ────────────────────────────────────────────────────────

/** Marker so a second install is a no-op, and so a test can see the patch took. */
const MARK = 'vAtmo'

const PARS_VERTEX_ANCHOR = 'varying float vFogDepth;'
const VERTEX_ANCHOR = 'vFogDepth = - mvPosition.z;'
const PARS_FRAGMENT_ANCHOR = 'varying float vFogDepth;'
const FOG_ANCHOR = '#ifdef USE_FOG'
const FACTOR_ANCHOR = 'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );'
const MIX_ANCHOR = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );'

const PARS_VERTEX = `${PARS_VERTEX_ANCHOR}
	// LUZ-3 (atmosphere.ts): xyz = this vertex relative to the eye, in WORLD
	// axes; w = its world height. Linear in the position, so interpolating it
	// is exact — the non-linear part runs per fragment.
	varying vec4 vAtmo;`

// viewMatrix rather than cameraPosition: the latter is not refreshed for
// every ShaderMaterial (Passengers.ts learnt that the hard way). The view
// matrix is R|t; R^T·v is the eye-relative offset in world axes, and the
// eye's own height is −(R^T·t).y.
const VERTEX = `${VERTEX_ANCHOR}
	vAtmo.xyz = vec3( dot( viewMatrix[ 0 ].xyz, mvPosition.xyz ), dot( viewMatrix[ 1 ].xyz, mvPosition.xyz ), dot( viewMatrix[ 2 ].xyz, mvPosition.xyz ) );
	vAtmo.w = vAtmo.y - dot( viewMatrix[ 1 ].xyz, viewMatrix[ 3 ].xyz );`

const PARS_FRAGMENT = `${PARS_FRAGMENT_ANCHOR}
	varying vec4 vAtmo;
	// x = 1/H, y = height strength, z = sun haze, w = ground layer. All zero
	// on a material nobody handed them to: that is exactly the 0.2.3 fog.
	uniform vec4 uAtmo;
	uniform vec3 uAtmoSunDir;
	uniform vec3 uAtmoSunTint;`

const FACTOR = `float atmoH = max( vAtmo.w - ${HAZE_BASE_Y.toFixed(1)}, 0.0 );
		float atmoX = atmoH * uAtmo.x;
		float atmoX2 = atmoH * ${(1 / HAZE_GROUND_LAYER).toFixed(5)};
		float atmoG = atmoX < 1e-3 ? 1.0 - 0.5 * atmoX : ( 1.0 - exp( - atmoX ) ) / atmoX;
		float atmoG2 = atmoX2 < 1e-3 ? 1.0 - 0.5 * atmoX2 : ( 1.0 - exp( - atmoX2 ) ) / atmoX2;
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth * mix( 1.0, atmoG + uAtmo.w * atmoG2, uAtmo.y ) );`

// Quadratic falloff in squared range. Share the dot product with the
// sixth-power sun lobe, avoiding both length and normalize per pixel.
const STREET = `
		float streetU = clamp( ( atmoRangeSq - ${(STREET_START ** 2).toFixed(1)} ) / ${STREET_RANGE_SQ.toFixed(1)}, 0.0, 1.0 );
		float streetAir = streetU * ( 2.0 - streetU );
		fogFactor += ( 1.0 - fogFactor ) * ${STREET_WEIGHT} * uAtmo.y * atmoG * streetAir;`

const SUN_LOBE = `float forwardSun = max( dot( vAtmo.xyz, uAtmoSunDir ), 0.0 );
	float cosSq = forwardSun * forwardSun / max( atmoRangeSq, 1e-6 );
	float atmoSun = cosSq * cosSq * cosSq * uAtmo.z;`
const SUN_LEGACY = `float atmoSun = uAtmo.z > 0.0 ? pow( max( dot( normalize( vAtmo.xyz ), uAtmoSunDir ), 0.0 ), ${SUN_HAZE_POWER.toFixed(1)} ) * uAtmo.z : 0.0;`
const MIX = `
	gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogColor, uAtmoSunTint, atmoSun ), fogFactor );`

export interface FogChunks {
  fog_pars_vertex: string
  fog_vertex: string
  fog_pars_fragment: string
  fog_fragment: string
}

/**
 * Rewrites three's four fog chunks in place. Returns false — and leaves
 * every chunk untouched — if any anchor is missing (a three upgrade changed
 * them): better the 0.2.3 fog than half a patch that does not compile.
 * Idempotent.
 */
export function patchFogChunks(chunks: FogChunks, street = true): boolean {
  if (chunks.fog_fragment.includes(MARK)) return true
  if (
    !chunks.fog_pars_vertex.includes(PARS_VERTEX_ANCHOR) ||
    !chunks.fog_vertex.includes(VERTEX_ANCHOR) ||
    !chunks.fog_pars_fragment.includes(PARS_FRAGMENT_ANCHOR) ||
    !chunks.fog_fragment.includes(FOG_ANCHOR) ||
    !chunks.fog_fragment.includes(FACTOR_ANCHOR) ||
    !chunks.fog_fragment.includes(MIX_ANCHOR)
  ) {
    return false
  }
  chunks.fog_pars_vertex = chunks.fog_pars_vertex.replace(PARS_VERTEX_ANCHOR, PARS_VERTEX)
  chunks.fog_vertex = chunks.fog_vertex.replace(VERTEX_ANCHOR, VERTEX)
  chunks.fog_pars_fragment = chunks.fog_pars_fragment.replace(PARS_FRAGMENT_ANCHOR, PARS_FRAGMENT)
  const sun = street && SUN_HAZE_POWER === 6 ? SUN_LOBE : SUN_LEGACY
  // Range belongs to both fog kinds. The height term remains linear only.
  const range = street ? 'float atmoRangeSq = dot( vAtmo.xyz, vAtmo.xyz );' : ''
  chunks.fog_fragment = chunks.fog_fragment
    .replace(FOG_ANCHOR, FOG_ANCHOR + '\n' + range)
    .replace(FACTOR_ANCHOR, street ? FACTOR + STREET : FACTOR)
    .replace(MIX_ANCHOR, sun + MIX)
  return true
}

// ── Handing the uniforms to the materials ──────────────────────────────────

/** The slice of a three Material this needs — structural, so the module stays three-free. */
export interface AtmoMaterial {
  fog?: boolean
  name?: string
  type?: string
  isShaderMaterial?: boolean
  uniforms?: Record<string, unknown>
  userData: Record<string, unknown>
  onBeforeCompile: (shader: { uniforms: Record<string, unknown> }, renderer: unknown) => void
  customProgramCacheKey: () => string
}

interface AtmoObject {
  name?: string
  material?: AtmoMaterial | AtmoMaterial[]
  traverse(cb: (o: AtmoObject) => void): void
}

/** The hook each patched built-in material carries — so the assert can tell when someone replaced it afterwards. */
const HOOKS = new WeakMap<object, unknown>()
/** The program key each wrapper pinned — so a re-wrap after a clobbered hook keys by the NEW hook, not by the stale one. */
const KEYS = new WeakMap<object, unknown>()

/**
 * Whether `m` really draws with the haze right now. Read from the material's
 * live state, never from a flag in userData: Material.copy() carries
 * userData over to a clone but not the hook nor the shared uniforms (a
 * ShaderMaterial's are deep-cloned), so a flag would call a clone patched,
 * and withAtmosphere(clone) — the very fix the assert asks for — would skip it.
 */
function hazed(m: AtmoMaterial): boolean {
  if (m.isShaderMaterial) return (m.uniforms ?? {}).uAtmo === ATMO_UNIFORMS.uAtmo
  return HOOKS.has(m) && m.onBeforeCompile === HOOKS.get(m)
}

function inject(uniforms: Record<string, unknown>) {
  uniforms.uAtmo = ATMO_UNIFORMS.uAtmo
  uniforms.uAtmoSunDir = ATMO_UNIFORMS.uAtmoSunDir
  uniforms.uAtmoSunTint = ATMO_UNIFORMS.uAtmoSunTint
}

/**
 * Hands the haze uniforms to one material. Call it on a fogged material
 * built after `installAtmosphere()` ran, BEFORE its first draw. Returns
 * true if it patched something.
 *
 * A ShaderMaterial owns its uniforms object, so they simply go in there. A
 * built-in material gets fresh uniforms at compile time, so the only door is
 * onBeforeCompile: the one already there (progressive windows, terrain,
 * ArtKit…) runs first, then ours. The program key is pinned to what it was
 * before — the chunks did the shader change for everybody, the hook only
 * adds uniforms — so no material changes program and none is split off.
 */
export function withAtmosphere(m: AtmoMaterial): boolean {
  if (m.fog !== true || hazed(m)) return false
  if (m.isShaderMaterial) {
    inject((m.uniforms ??= {}))
    return true
  }
  const prev = m.onBeforeCompile
  // What three would have keyed this material by: its own key if it set one,
  // otherwise the source of the hook it had — which is the default key, and
  // which our wrapper would otherwise replace.
  // A key we pinned ourselves belongs to the hook that was clobbered since:
  // the new hook's source is what keys it now.
  const ownKey = Object.hasOwn(m, 'customProgramCacheKey') && m.customProgramCacheKey !== KEYS.get(m)
  const key = ownKey ? m.customProgramCacheKey.bind(m) : ((src: string) => () => src)(prev.toString())
  const hook = function (this: unknown, shader: { uniforms: Record<string, unknown> }, renderer: unknown) {
    prev.call(this, shader, renderer)
    inject(shader.uniforms)
  }
  m.onBeforeCompile = hook
  m.customProgramCacheKey = key
  HOOKS.set(m, hook)
  KEYS.set(m, key)
  return true
}

function eachMaterial(root: AtmoObject, cb: (m: AtmoMaterial, owner: AtmoObject) => void) {
  root.traverse((o) => {
    const mats = o.material
    if (!mats) return
    if (Array.isArray(mats)) for (const m of mats) cb(m, o)
    else cb(mats, o)
  })
}

/** Patches every fogged material under `root`. Call once the world is built and before the first render. Returns how many it patched. */
export function installAtmosphere(root: AtmoObject): number {
  let n = 0
  eachMaterial(root, (m) => {
    if (withAtmosphere(m)) n++
  })
  return n
}

/**
 * The dev assert: every fogged material under `root` that would draw the
 * flat 0.2.3 fog — never handed the uniforms, or whose hook was replaced
 * after it was. Named as `type "material" on "object"` so the fix is findable.
 */
export function findUnhazed(root: AtmoObject): string[] {
  const out: string[] = []
  const seen = new Set<object>()
  eachMaterial(root, (m, o) => {
    if (m.fog !== true || seen.has(m)) return
    seen.add(m)
    if (!hazed(m)) out.push(`${m.type ?? 'Material'} "${m.name ?? ''}" on "${o.name ?? ''}"`)
  })
  return out
}

// ── A fog-free backdrop's foot ─────────────────────────────────────────────

/** Fraction of a backdrop's height (from its base) over which its foot dissolves into the horizon haze. */
export const FOOT_HAZE: readonly [number, number] = [0.02, 0.42]

interface CompileShader {
  uniforms: Record<string, unknown>
  vertexShader: string
  fragmentShader: string
}

/**
 * For the few things drawn fog-free on purpose because they stand beyond any
 * fog range (Fuji): there is no fog factor to thin, so the foot is mixed
 * toward the horizon haze by height alone, after the colour-space conversion
 * — the space the sky's band and the fog live in. `height` is the mesh's own
 * height in local units, base at y = 0. Fades with the height strength, so
 * `?air=legacy` gives the 0.2.3 flat colour back.
 */
export function applyFootHaze(m: { onBeforeCompile: unknown; customProgramCacheKey: () => string }, height: number, key: string) {
  m.onBeforeCompile = (shader: CompileShader) => {
    shader.uniforms.uAtmo = ATMO_UNIFORMS.uAtmo
    shader.uniforms.uAtmoHorizon = ATMO_UNIFORMS.uAtmoHorizon
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFootH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvFootH = position.y / ${height.toFixed(1)};`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFootH;\nuniform vec4 uAtmo;\nuniform vec3 uAtmoHorizon;')
      .replace(
        '#include <colorspace_fragment>',
        `#include <colorspace_fragment>
	gl_FragColor.rgb = mix( gl_FragColor.rgb, uAtmoHorizon, ( 1.0 - smoothstep( ${FOOT_HAZE[0].toFixed(3)}, ${FOOT_HAZE[1].toFixed(3)}, vFootH ) ) * clamp( uAtmo.y * 4.0, 0.0, 1.0 ) );`,
      )
  }
  m.customProgramCacheKey = () => key
}
