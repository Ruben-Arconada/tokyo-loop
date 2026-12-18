import * as THREE from 'three'
import { GFX } from './gfxFlags'
import { QUALITY } from './quality'
import { registerWarmupMaterial } from './warmup'
import { addBuildMs } from './buildTimes.ts'
import { Track } from './Track'
import { gardenGlsl, type gardenStrip } from './gardenStrip.ts'
import { CUT } from './junctionLayout'
import { STATIONS } from '../data/stations'
import {
  OCC_TEX_ROWS,
  OCC_TEX_W,
  OCC_WORDS,
  PARCEL,
  URBAN_SLOTS,
  occupancyBytes,
  occTexRow,
  parcelGlslFast,
  urbanSlots,
  urbanUniform,
  cityParcelStops,
  type UrbanStop,
  TERRAIN_ALBEDO,
  TERRAIN_BASE,
  TERRAIN_NOISE_SIZE,
  TERRAIN_TONE_VECTOR,
  paintTerrainNoise,
  parcelGlsl,
  parcelOccupancy,
  parcelSeason,
  relAlbedo,
} from './terrainArt'
import { FLECK_ALBEDO, FRESH_GAIN, groundGrade, type SeasonId } from './seasonLook'
import { srgbToLinear } from './trackBed'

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

/**
 * Where the detail fades because the ground is seen too edge-on to carry it
 * (`?groundfar=legacy` turns this off). Both thresholds are the footprint of
 * one screen pixel along its LONG axis, in texels of the MID read (the grain
 * read's are ×11.6). At a grazing angle the footprint is long in depth and
 * short across, so the filter averages the noise along the view ray and
 * keeps it across: isotropic speckle turns into streaks pointing at the
 * vanishing point. That is what the panel saw on the monochrome platform
 * camera (95° vertical lens, 4 u up) at Kōyasan, Takayama, Kamakura and
 * Tokyo — "smeared, stretched, like water". Raising the anisotropy to 16
 * changed nothing visible in that frame (correctly filtered noise at that
 * angle IS a streak), so the layers fade out instead, each where its
 * features (grain 8–32 texels of its own read, clumps 16–128 of the mid)
 * start being averaged along the ray; the macro patches carry what is left.
 * From the cab (by the same arithmetic, 68° lens 3.5 u up) the grain drops
 * to its floor ~15 u ahead and the clumps thin from ~40 u; measured luma sd
 * of the windscreen's lower third did not fall (Takayama, Nara, Kamakura,
 * Tokyo, Nagoya, 10:30 and 13:00). Four derivative ops, no read.
 */
const GRAIN_FOOT_TEXELS = [0.3, 1.0] as const
/**
 * The grain is not taken to zero: with no fine detail at all the far ground
 * went glassy — smooth bright and dark swells, which in the monochrome
 * platform camera read as water just as much as the streaks did.
 */
const GRAIN_FOOT_FLOOR = 0.4
const MID_FAR_TEXELS = [4, 16] as const

/**
 * Spring flower flecks (seasonLook.ts). No extra texture read: every channel
 * below was already sampled and thrown away.
 *
 *   shape  the grain read's CLUMP channel (tG.b — 0.2–1.6 u at the 3.2 u
 *          tile, mostly 0.4–0.8), plus the mid read's grain channel (tN.a, 1.2–4.6 u) so the
 *          3.2 u tile never lines up into a lattice, plus a pinch of the fine
 *          grain (tG.a) to break each edge. Dots of a few tens of cm: from
 *          the cab, a scatter of short bright dashes, not blotches (shaped
 *          on tN.a alone they merged into 5 u sheets that read as spilled
 *          paint; on tG.r, the coarser channel, they were still dabs big
 *          enough to read as glare from the platform camera).
 *   drift  the mid read's VALUE channel (tN.r, 4.6–18 u): flowers come in
 *          drifts, with plain grass between.
 *   kind   the mid read's HUE channel (tN.g, 7–18 u): a white clover drift,
 *          a run of dandelions — as they grow, instead of confetti.
 *
 * The shape value is ~0.5 ± 0.21; 0.78 keeps its top ~10 %, ~6 % of the grass
 * once the drift mask takes its share.
 */
const FLECK_T = 0.78
const FLECK_SOFT = 0.06
/**
 * A fleck covers at most this much of its pixel: a meadow in bloom is
 * flowers AMONG leaves. At full opacity a white clover dab was the brightest
 * thing in the frame, and in the monochrome platform camera a field of them
 * read as sun glints on water.
 */
const FLECK_OPACITY = 0.85
/**
 * A flower's luminance as a multiple of the grass it grows in, and the cap
 * on its linear albedo. Relative, not absolute: the district tone makes the
 * floor anything from Kōyasan's dark cedar litter to Takayama's bright
 * meadow, and an absolute white was 10× the grass at Kōyasan — burnt dabs
 * that read as sun glints on water in the monochrome platform camera.
 */
const FLECK_GAIN = 3.0
const FLECK_MAX = 0.5
const FLECK_MIX_MID = 0.7
const FLECK_BREAK = 0.3
const FLECK_DRIFT = [0.4, 0.54] as const
/** Hue channel cut-offs: below → yellow, above → pink, between → white. */
const FLECK_YELLOW_BELOW = 0.41
const FLECK_PINK_ABOVE = 0.75
/**
 * Past this footprint (texels per pixel at the mid scale) a fleck is a pixel
 * or less tall and would only sparkle at speed, so the shape hands over to
 * its own average: the drift, tinted by `FLECK_COVER` of the flower colour —
 * what a meadow in bloom looks like from far off, a paler, warmer patch.
 */
const FLECK_FOOT = [1.5, 4] as const
const FLECK_COVER = 0.2
/** Where the grain speckle inside a fleck gives up (mid-read texels), and the share of a fleck it leaves on average. */
const FLECK_SPECK_FOOT = [0.9, 2.6] as const
const FLECK_SPECK_MEAN = 0.6
/** And all of it is gone by here (u): past it the haze owns the ground. */
const FLECK_FAR = [260, 700] as const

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
  /** x fleck, y fresh, z contrast, w verge (seasonLook.ts GroundGrade). Spring's, so the first frame before applyAtmosphere is not summer's. */
  uTerrSeason: { value: new THREE.Vector4(0, 0, 1, 0) },
  /**
   * The parcels' season (D4-5), linear: [paddy rgb, water] · [field soil rgb,
   * furrow shade] · [crop rgb, crop cover]. Written by setTerrainSeason only.
   * Spring's, like uTerrSeason, until the first season write.
   */
  uTerrParcel: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
}

/** Paddy, field and crop for a season, into the parcels' uniform. */
function writeParcelSeason(season: SeasonId) {
  const p = parcelSeason(season)
  const lin = (c: readonly number[]) => c.map(srgbToLinear) as [number, number, number]
  const [a, b, c] = uniforms.uTerrParcel.value
  a.set(...lin(p.paddy), p.water)
  b.set(...lin(p.field), p.furrowShade)
  c.set(...lin(p.crop), p.cropCover)
}
writeParcelSeason('spring')

/** Whether this load runs the one-read variant: the URL flag for an A/B, or the 'low' level. */
export const TERRAIN_LITE: boolean = GFX.terrainLite || QUALITY.terrainLite

/** 0 = no snow … 1 = a winter ground. Written on season change only. */
export function setTerrainSnow(snow: number) {
  uniforms.uTerrSnow.value = snow
}

/** Season grade on the ground (seasonLook.ts). Written on season change only; `?seasons=legacy` keeps it neutral. */
export function setTerrainSeason(season: SeasonId) {
  const g = groundGrade(season, GFX.seasons === 'legacy')
  seasonFleck = g.fleck
  uniforms.uTerrSeason.value.set(g.fleck * viewFleck, g.fresh, g.contrast, g.verge)
  writeParcelSeason(season)
}

/**
 * How much of the flecks the platform camera keeps. Its picture is
 * monochrome (a CSS filter), and a flower's whole signal is its HUE: in grey
 * all that is left is a light dab on darker ground, and a field of them at
 * that low, wide angle read as sun glints on water — the complaint this
 * package answers for that camera. The season is judged from the cab and
 * the exterior view. Review: the 30 % "trace" first shipped here was still
 * pale broken dabs on Kōyasan's and Takayama's dark grass at 13:00 from the
 * platform camera — floes on dark water, i.e. the same complaint — so the
 * CCTV keeps none. Grey has no hue to carry a flower.
 */
const CCTV_FLECK = 0
let seasonFleck = 0
let viewFleck = 1

/** Called on camera change: `cctv` is the monochrome platform camera. Writes one uniform, nothing per frame. */
export function setTerrainCctv(cctv: boolean) {
  viewFleck = cctv ? CCTV_FLECK : 1
  uniforms.uTerrSeason.value.x = seasonFleck * viewFleck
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

// ── Parcels (D4-5) ──────────────────────────────────────────────────────────
// The GLSL and every number are terrainArt.ts's (`parcelGlsl`, with
// `parcelAt` its twin, tested under node); this file splices it in and gives
// it the one thing node cannot: what the builders planted. A paddy never
// holds a house, a tree or a prop (AGENTS 0.2.4 rule 7), so the first time a
// terrain program is built the material reads the finished scene once —
// every static footprint near the line — into a 32 768-bit table baked into
// the shader text as a constant (no uniform, no texture, no CPU per frame).
// The first compile is after every builder (Game: renderOnce, then the
// warm-up); a context restore recompiles from the same memoised text.
//
// Out of `?parcels=off` entirely: that build's shader text is today's, byte
// for byte. The program key does not change (one variant per load).

/** The mesh each terrain material draws, recorded by warmTerrain: the way back to the scene. */
const terrainHosts = new WeakMap<THREE.Material, THREE.Object3D>()
/** One occupancy table per material, built at its first compile and kept (same text on every recompile). */
const terrainOcc = new WeakMap<THREE.Material, Uint32Array>()

/**
 * Not "something standing in a field" (by semantic group): the ground, the
 * track and its furniture, the far backdrops — and the thin things a paddy
 * really does hold (utility and catenary poles, signposts) or that only
 * bound it (the line's fence strip, D4-4).
 */
const NOT_A_FOOTPRINT =
  /^(ground-plane|embankment|trackside-wear|ballast-bed|rails|sleepers|sleeper-shadows|catenary-|utility-|approach-poles|neon-sign-poles|veg-corridor|platform-|tunnel-|trench-|skyline-towers|horizon-peaks|road-mountains|fuji-|mountain-road|enoshima-island|beach-sand|petal-)/
/** Past this from the line nothing is ever within the parcels' 250 u of an eye. */
const OCC_REACH = 330
/** A footprint wider than this is a merged pool: its vertices are sampled instead of its box. */
const OCC_BOX_MAX = 60

/** The ribbon's rings, from its own geometry: where a world point sits in (lateral, s). */
interface RibbonLocator {
  /** (lateral, s) of a point within ~130 u of the line, else null. */
  locate(x: number, z: number): readonly [number, number] | null
  /** Whether a point is within about `OCC_REACH` of the line (64 u buckets). */
  near(x: number, z: number): boolean
}

function ribbonLocator(host: THREE.Object3D): RibbonLocator | null {
  const geo = (host as THREE.Mesh).geometry as THREE.BufferGeometry | undefined
  const pos = geo?.getAttribute('position')
  const uv = geo?.getAttribute('uv')
  if (!pos || !uv || pos.count % 4 !== 0) return null
  host.updateWorldMatrix(true, false)
  const m = host.matrixWorld
  const rings = pos.count / 4
  const cx = new Float32Array(rings)
  const cz = new Float32Array(rings)
  const nx = new Float32Array(rings)
  const nz = new Float32Array(rings)
  const ss = new Float32Array(rings)
  const ok = new Uint8Array(rings)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  for (let i = 0; i < rings; i++) {
    a.fromBufferAttribute(pos, i * 4 + 1).applyMatrix4(m)
    b.fromBufferAttribute(pos, i * 4 + 2).applyMatrix4(m)
    cx[i] = (a.x + b.x) / 2
    cz[i] = (a.z + b.z) / 2
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    nx[i] = (b.x - a.x) / l
    nz[i] = (b.z - a.z) / l
    ss[i] = uv.getY(i * 4 + 1) * EMBANKMENT_UV_TILE
    ok[i] = Math.abs(uv.getX(i * 4 + 1) * EMBANKMENT_UV_TILE) < PARCEL.lateralMax ? 1 : 0
  }
  const CELL = 64
  const grid = new Map<number, number[]>()
  const keyOf = (gx: number, gz: number) => (gx + 4096) * 8192 + (gz + 4096)
  for (let i = 0; i < rings; i++) {
    if (!ok[i]) continue
    const k = keyOf(Math.floor(cx[i] / CELL), Math.floor(cz[i] / CELL))
    const list = grid.get(k)
    if (list) list.push(i)
    else grid.set(k, [i])
  }
  const reach = new Set<number>()
  const R = Math.ceil(OCC_REACH / CELL)
  for (const k of grid.keys()) {
    const gx0 = Math.floor(k / 8192) - 4096
    const gz0 = (k % 8192) - 4096
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) if (dx * dx + dz * dz <= R * R) reach.add(keyOf(gx0 + dx, gz0 + dz))
  }
  const near = (x: number, z: number) => reach.has(keyOf(Math.floor(x / CELL), Math.floor(z / CELL)))
  // Every footprint in a cell sees the same 5 × 5 neighbourhood. Collect
  // its ring indices just once, preserving the old dx, dz, i order so ties
  // at cell boundaries and the closing seam keep the same winner.
  const neighbours = new Map<number, number[]>()
  const locate = (x: number, z: number) => {
    const gx = Math.floor(x / CELL)
    const gz = Math.floor(z / CELL)
    const key = keyOf(gx, gz)
    let candidates = neighbours.get(key)
    if (!candidates) {
      candidates = []
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const bucket = grid.get(keyOf(gx + dx, gz + dz))
          if (bucket) candidates.push(...bucket)
        }
      }
      neighbours.set(key, candidates)
    }
    let best = -1
    let bd = Infinity
    for (const i of candidates) {
      const d = (cx[i] - x) ** 2 + (cz[i] - z) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    }
    if (best < 0) return null
    const ox = x - cx[best]
    const oz = z - cz[best]
    // Along: the tangent (s grows with the ring index) is the normal turned back a quarter.
    const along = ox * nz[best] - oz * nx[best]
    return [ox * nx[best] + oz * nz[best], ss[best] + along] as const
  }
  return { locate, near }
}

/** Every static footprint's sample points (x, z) within reach of the line. */
function footprintPoints(root: THREE.Object3D, near: (x: number, z: number) => boolean): [number, number][] {
  const out: [number, number][] = []
  const box = new THREE.Box3()
  const m = new THREE.Matrix4()
  const im = new THREE.Matrix4()
  const v = new THREE.Vector3()
  const addBox = (b: THREE.Box3) => {
    if (b.max.y - b.min.y < 0.8) return // flat: a decal, a carpet, a shadow
    const w = b.max.x - b.min.x
    const d = b.max.z - b.min.z
    if (w > OCC_BOX_MAX || d > OCC_BOX_MAX) return
    const step = 3.5
    const nx = Math.max(1, Math.ceil((w + 2) / step))
    const nz = Math.max(1, Math.ceil((d + 2) / step))
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        const x = b.min.x - 1 + ((w + 2) * i) / nx
        const z = b.min.z - 1 + ((d + 2) * j) / nz
        if (near(x, z)) out.push([x, z])
      }
    }
  }
  const walk = (o: THREE.Object3D) => {
    if (o.userData.dynamic) return
    const group = o.userData.semanticGroup as string | undefined
    if (group && NOT_A_FOOTPRINT.test(group)) return
    const mesh = o as THREE.Mesh
    // Visibility is NOT asked: the draw distance toggles it from wherever the first camera
    // stands, and the table must be the world's, the same on every load.
    if (mesh.isMesh) {
      const geo = mesh.geometry as THREE.BufferGeometry
      const mat = mesh.material as THREE.Material
      if (geo?.getAttribute('position') && !(mat && (mat as THREE.Material).colorWrite === false)) {
        if (!geo.boundingBox) geo.computeBoundingBox()
        o.updateWorldMatrix(true, false)
        const inst = o as THREE.InstancedMesh
        if (inst.isInstancedMesh) {
          for (let i = 0; i < inst.count; i++) {
            inst.getMatrixAt(i, im)
            m.multiplyMatrices(o.matrixWorld, im)
            addBox(box.copy(geo.boundingBox!).applyMatrix4(m))
          }
        } else {
          box.copy(geo.boundingBox!).applyMatrix4(o.matrixWorld)
          if (box.max.x - box.min.x <= OCC_BOX_MAX && box.max.z - box.min.z <= OCC_BOX_MAX) addBox(box)
          else if (box.max.y - box.min.y >= 0.8) {
            // A merged pool (a district's fabric, a station shell): its vertices are its footprints.
            const pos = geo.getAttribute('position')
            for (let i = 0; i < pos.count; i++) {
              v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
              if (near(v.x, v.z)) out.push([v.x, v.z])
            }
          }
        }
      }
    }
    for (const c of o.children) walk(c)
  }
  walk(root)
  return out
}

// ── D5-3: the table as a texture, the city stops as a uniform ───────────────
// `?parcelfast` (the default): the occupancy tables of both surfaces live in
// ONE 32×64 RGBA8 texture (the plane's 1 024 words in rows 0–31, the
// embankment's in 32–63; NearestFilter, no mips, read with texelFetch), so
// the program text no longer depends on the world. Each material fills its
// half at its first compile, as before (after every builder), and marks the
// texture for upload: three sends it before the first draw that binds it,
// and again from `image.data` after a context restore (the memoised table
// is never rebuilt). The bytes of each half are the material's
// `userData.worldBytes`, which both world fingerprints digest (worldHash.ts).

const occTexData = new Uint8Array(OCC_TEX_W * OCC_TEX_ROWS * 2 * 4)
let occTexture: THREE.DataTexture | null = null

function occupancyTexture(): THREE.DataTexture {
  if (occTexture) return occTexture
  const tex = new THREE.DataTexture(occTexData, OCC_TEX_W, OCC_TEX_ROWS * 2, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'terrain-occupancy'
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  // Bits, not colour.
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  occTexture = tex
  return tex
}

/** This material's half of the texture: the exact bytes it uploads (and the fingerprints digest). */
function occupancyHalf(emb: boolean): Uint8Array {
  const words = OCC_TEX_W * OCC_TEX_ROWS
  return occTexData.subarray(occTexRow(emb) * OCC_TEX_W * 4, occTexRow(emb) * OCC_TEX_W * 4 + words * 4)
}

/** Writes a material's table into its half of the texture, once. */
const occFilled = new WeakSet<THREE.Material>()
function fillOccupancy(mat: THREE.Material, emb: boolean): void {
  if (occFilled.has(mat)) return
  occupancyBytes(occupancyFor(mat, emb), occupancyHalf(emb))
  occFilled.add(mat)
  occupancyTexture().needsUpdate = true
}

/**
 * The city stops (`?lots`): the stations of the city districts, where they
 * stand, how far along the ring and how far they reach (terrainArt.cityParcelStops,
 * the same stops `parcelAt` is given in the tests). Computed once at build
 * time, from createTerrainMaterial and under the parcels' own key — never in
 * a frame. The Track is a temporary: only the stops are kept.
 */
let urbanStops: UrbanStop[] | null = null
function cityStops(): UrbanStop[] {
  if (urbanStops) return urbanStops
  const t0 = performance.now()
  const track = new Track()
  const L = track.getLength()
  const p = new THREE.Vector3()
  urbanStops = cityParcelStops(
    track.stationMarkers.map((m) => {
      track.pointAt(m.tFraction, p)
      return { x: p.x, z: p.z, s: m.tFraction * L, district: STATIONS[m.index].theme.district }
    }),
  )
  addBuildMs('parcels', performance.now() - t0)
  return urbanStops
}

/**
 * The stop slots the shaders read: the stops nearest the eye (terrainArt.urbanSlots),
 * packed per surface (terrainArt.urbanUniform: the ribbon asks along the ring, the
 * plane in the plane). Preallocated; re-chosen only when the eye has moved STOPS_STEP.
 */
const stopSlots = new Float32Array(URBAN_SLOTS * 4)
const stopSlotsRibbon = new Float32Array(URBAN_SLOTS * 4)
const stopSlotsPlane = new Float32Array(URBAN_SLOTS * 4)
const stopsAt = { x: NaN, z: NaN }
/** Re-choosing only when the eye has moved this far (u): the slots' reach has this much to spare (terrainLots5 test). */
const STOPS_STEP = 20

function updateStopSlots(camera: THREE.Camera, stops: readonly UrbanStop[]): void {
  const x = camera.matrixWorld.elements[12]
  const z = camera.matrixWorld.elements[14]
  if (Math.abs(x - stopsAt.x) < STOPS_STEP && Math.abs(z - stopsAt.z) < STOPS_STEP) return
  stopsAt.x = x
  stopsAt.z = z
  urbanSlots(stops, x, z, stopSlots)
  urbanUniform(stopSlots, true, stopSlotsRibbon)
  urbanUniform(stopSlots, false, stopSlotsPlane)
}

/** The occupancy table of one terrain material (built once; empty without a host or a scene). */
function occupancyFor(mat: THREE.Material, emb: boolean): Uint32Array {
  const known = terrainOcc.get(mat)
  if (known) return known
  const host = terrainHosts.get(mat)
  let occ: Uint32Array = new Uint32Array(OCC_WORDS)
  if (host) {
    let root: THREE.Object3D = host
    while (root.parent) root = root.parent
    const t0 = performance.now()
    // The ribbon locates every point in (lateral, s); the plane needs the ribbon's locator
    // only to know what is within reach of the line.
    let ribbon: THREE.Object3D | undefined
    root.traverse((o) => {
      if (o.userData.semanticGroup === 'embankment') ribbon = o
    })
    const rl = ribbon ? ribbonLocator(ribbon) : null
    // The reach mask covers every cell in the 5 × 5 search. On the ribbon
    // parcelOccupancy already checks the exact lateral limits, so project
    // each point there only once instead of also projecting it in the walk.
    const points = rl ? footprintPoints(root, rl.near) : []
    const res = parcelOccupancy(points, emb && rl ? rl.locate : undefined)
    occ = res.occ
    // In every build: the probe's log has to say what this walk costs a phone at start-up.
    addBuildMs('parcels', performance.now() - t0)
    if (import.meta.env.DEV) {
      const bits = occ.reduce((n, w) => n + popcount(w), 0)
      // For audits (the capture harness reads it): cells marked, bits set, build time.
      const report = JSON.parse(document.documentElement.dataset.parcels ?? '{}')
      report[emb ? 'embankment' : 'plane'] = { marked: res.marked, bits, of: OCC_WORDS * 32, ms: Math.round(performance.now() - t0) }
      document.documentElement.dataset.parcels = JSON.stringify(report)
    }
  }
  terrainOcc.set(mat, occ)
  return occ
}

function popcount(w: number): number {
  w = w - ((w >>> 1) & 0x55555555)
  w = (w & 0x33333333) + ((w >>> 2) & 0x33333333)
  return (((w + (w >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

export type TerrainSurface = 'plane' | 'embankment'

/**
 * Builds a terrain material. `maxAnisotropy` is the renderer's
 * (`capabilities.getMaxAnisotropy()`); the texture takes at most 4 of it.
 * The caller adds clipping planes, as with any material.
 */
export function createTerrainMaterial(surface: TerrainSurface, maxAnisotropy: number, cut?: THREE.Matrix4,
  gardens?: ReturnType<typeof gardenStrip>): THREE.MeshStandardMaterial {
  noiseTexture(maxAnisotropy)
  const lite = TERRAIN_LITE
  const emb = surface === 'embankment'
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true })
  mat.name = `terrain-${surface}`
  const worn = relAlbedo(TERRAIN_ALBEDO.worn)
  const far = GFX.groundFar
  /** A fleck colour as a hue of luminance 1 (the shader scales it by the grass). */
  const hueOf = (c: readonly number[]) => {
    const l = c.map(srgbToLinear)
    const y = l[0] * 0.2126 + l[1] * 0.7152 + l[2] * 0.0722
    return l.map((v) => v / y)
  }
  const fast = GFX.parcels && GFX.parcelFast
  const lots5 = fast && GFX.lots5
  const strip = GFX.parcels && emb ? gardens : undefined
  const lawn = strip ? new THREE.DataTexture(strip.data, strip.width, strip.rows * 2) : null
  const garden = strip ? gardenGlsl(strip) : ''
  if (lawn) {
    lawn.name = 'terrain-gardens'
    lawn.needsUpdate = true
    mat.addEventListener('dispose', () => lawn.dispose())
  }
  if (GFX.parcels) {
    // The table is world data: published for both fingerprints, built on first ask (the
    // first compile, or a fingerprint taken before any frame — the same walk either way).
    // On BOTH paths: the legacy one carries the same table inside its shader text, and
    // where the table travels (text or texture) is an optimisation, not another world —
    // `?parcelfast=legacy` must give the hash of the fast path, or an A/B of the fuse
    // reads as «the world changed» and a change to the table goes unseen on one side.
    Object.defineProperty(mat.userData, 'worldBytes', {
      enumerable: false,
      configurable: true,
      get: () => {
        fillOccupancy(mat, emb)
        return occupancyHalf(emb)
      },
    })
  }
  if (lots5) {
    const stops = cityStops()
    mat.onBeforeRender = (_renderer, _scene, camera) => updateStopSlots(camera, stops)
  }
  mat.onBeforeCompile = (shader) => {
    let parcels: ReturnType<typeof parcelGlsl> | null = null
    if (fast) {
      fillOccupancy(mat, emb)
      parcels = parcelGlslFast(emb, lite, lots5, garden)
      shader.uniforms.uTerrPOcc = { value: occupancyTexture() }
      if (lots5) shader.uniforms.uTerrStn = { value: emb ? stopSlotsRibbon : stopSlotsPlane }
    } else if (GFX.parcels) parcels = parcelGlsl(emb, lite, occupancyFor(mat, emb), garden)
    if (parcels) shader.uniforms.uTerrParcel = uniforms.uTerrParcel
    if (lawn) shader.uniforms.uTerrGarden = { value: lawn }
    if (cut) {
      // Both terrain layers must leave exactly the same opening, including
      // on low quality. Keep the four existing tunnel clip planes independent.
      const e = cut.elements
      shader.uniforms.uUnderpass = { value: new THREE.Vector4(e[12], e[14], e[0], e[2]) }
    }
    shader.uniforms.uTerrNoise = uniforms.uTerrNoise
    shader.uniforms.uTerrSnow = uniforms.uTerrSnow
    shader.uniforms.uTerrSeason = uniforms.uTerrSeason
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aTerrOrg;
attribute vec4 aTerrMin;
varying vec2 vTerrXZ;
varying vec4 vTerrOrg;
varying vec4 vTerrMin;
${emb ? 'varying float vTerrLat;' : ''}${parcels && emb ? '\nvarying float vTerrS;' : ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vTerrXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
vTerrOrg = aTerrOrg;
vTerrMin = aTerrMin;
${emb ? `vTerrLat = uv.x * ${f(EMBANKMENT_UV_TILE)};` : ''}${parcels && emb ? `\nvTerrS = uv.y * ${f(EMBANKMENT_UV_TILE)};` : ''}`,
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
// Footprint of one pixel in noise texels at the mid scale, long axis. The
// unwarped coordinate: the warp is ~100 u wide and moves nothing per pixel.
vec2 terrMidUv = vTerrXZ * ${f(TERRAIN_NOISE_SIZE / TILE_MID)};
float terrFoot = sqrt(max(dot(dFdx(terrMidUv), dFdx(terrMidUv)), dot(dFdy(terrMidUv), dFdy(terrMidUv))));
${far ? `terrMidW *= 1.0 - smoothstep(${f(MID_FAR_TEXELS[0])}, ${f(MID_FAR_TEXELS[1])}, terrFoot);
terrGrainW *= 1.0 - ${f(1 - GRAIN_FOOT_FLOOR)} * smoothstep(${f(GRAIN_FOOT_TEXELS[0])}, ${f(GRAIN_FOOT_TEXELS[1])}, terrFoot);` : ''}
float terrV = (tM.r - 0.5) * ${f(2 * AMP_MACRO)} + (tN.b - 0.5) * ${f(2 * AMP_MID)} * terrMidW + (tG.a - 0.5) * ${f(2 * AMP_GRAIN)} * terrGrainW;
float terrTone = tM.g - 0.5;
float terrClump = tN.b - 0.5;`
    const wear = emb
      ? `// abs() here, not per vertex: the two crown vertices are ±24, and their
// absolute values would interpolate to a constant 24 across the crown.
float terrWear = 1.0 - smoothstep(${f(WEAR_FULL)}, ${f(WEAR_EDGE)}, abs(vTerrLat) + terrClump * ${f(2 * WEAR_JITTER)});
terrWear *= 1.0 - ${f(WEAR_SNOW_COVER)} * uTerrSnow;
// Summer grass grows back over the verge (seasonLook.ts): the season shows
// in the bottom of the windscreen too, not only past the fence.
terrWear *= 1.0 - uTerrSeason.w;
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
${cut ? 'uniform vec4 uUnderpass;' : ''}
uniform float uTerrSnow;
uniform vec4 uTerrSeason;
varying vec2 vTerrXZ;
varying vec4 vTerrOrg;
varying vec4 vTerrMin;
${emb ? 'varying float vTerrLat;' : ''}${lawn ? '\nuniform highp sampler2D uTerrGarden;' : ''}${parcels ? '\n' + parcels.common : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
${cut ? `
vec2 roadDelta = vTerrXZ - uUnderpass.xy;
if (abs(dot(roadDelta, uUnderpass.zw)) < ${f(CUT.halfWidth)} &&
    abs(dot(roadDelta, vec2(-uUnderpass.w,uUnderpass.z)) - (${f(CUT.centre)})) < ${f(CUT.halfLength)}) discard;
` : ''}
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
// Season grade, organic ground only (a mineral lot neither blooms nor
// greens up, and snow — uTerrSnow is 1 only in winter, whose grade is
// neutral anyway — has no grass under it to grade).
float terrOrgW = 1.0 - terrMinW;
terrV *= mix(1.0, uTerrSeason.z, terrOrgW);
diffuseColor.rgb *= mix(vec3(1.0), ${glslVec3(FRESH_GAIN)}, uTerrSeason.y * terrOrgW);
// Value blotches are what grass looks like and what dust does not: on a
// mineral ground the same mottle reads as stains — a mouldy lot from the
// exterior camera at dusk. Mineral districts keep a share of it (a lot is
// not a billiard table) and none of the hue drift, which would tint grey
// towards green.
terrV *= 1.0 - ${f(MINERAL_CALM)} * terrMinW;
vec3 terrDetail = vec3(max(0.15, 1.0 + terrV));
terrDetail *= vec3(1.0) + ${glslVec3(TERRAIN_TONE_VECTOR)} * (terrTone * ${f(2 * TONE_AMP)} * (1.0 - uTerrSnow) * (1.0 - terrMinW));
diffuseColor.rgb *= terrDetail * ${f(TERRAIN_BASE)};
${parcels ? 'terrPGrass = diffuseColor.rgb;\n' : ''}${lite ? '' : `// Spring flowers (the lite read has no fine channel to draw them from).
// Mixed over the FINISHED grass albedo so the value mottle does not darken
// a flower, at a luminance relative to that grass (see FLECK_GAIN).
{
float terrFlNear = 1.0 - smoothstep(${f(FLECK_FOOT[0])}, ${f(FLECK_FOOT[1])}, terrFoot);
float terrFl = smoothstep(${f(FLECK_T)}, ${f(FLECK_T + FLECK_SOFT)}, tG.b + (tN.a - 0.5) * ${f(FLECK_MIX_MID)} + (tG.a - 0.5) * ${f(FLECK_BREAK)});
// Up close a drift is a cluster of small flowers, not a solid dab (from the
// low platform camera solid dabs read as glare on water): the grain cuts it
// into dots while the grain is resolved, then hands over to its average.
terrFl *= mix(${f(FLECK_SPECK_MEAN)}, smoothstep(0.5, 0.58, tG.a), 1.0 - smoothstep(${f(FLECK_SPECK_FOOT[0])}, ${f(FLECK_SPECK_FOOT[1])}, terrFoot));
terrFl = mix(${f(FLECK_COVER)}, terrFl, terrFlNear);
terrFl *= smoothstep(${f(FLECK_DRIFT[0])}, ${f(FLECK_DRIFT[1])}, tN.r);
terrFl *= 1.0 - smoothstep(${f(FLECK_FAR[0])}, ${f(FLECK_FAR[1])}, length(vViewPosition));
terrFl *= ${f(FLECK_OPACITY)} * uTerrSeason.x * terrOrgW${emb ? ' * (1.0 - terrWear)' : ''};
vec3 terrFlCol = tN.g < ${f(FLECK_YELLOW_BELOW)} ? ${glslVec3(hueOf(FLECK_ALBEDO.yellow))} : (tN.g > ${f(FLECK_PINK_ABOVE)} ? ${glslVec3(hueOf(FLECK_ALBEDO.pink))} : ${glslVec3(hueOf(FLECK_ALBEDO.white))});
// diffuseColor already carries the wet multiplier, so the flower does too.
float terrFlY = min(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${f(FLECK_GAIN)}, ${f(FLECK_MAX)});
diffuseColor.rgb = mix(diffuseColor.rgb, terrFlCol * terrFlY, terrFl);
}`}${parcels ? '\n' + parcels.color : ''}
}`,
      )
    if (parcels) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <opaque_fragment>', `${parcels.light}\n#include <opaque_fragment>`)
    }
  }
  mat.customProgramCacheKey = () => `terrain-${surface}${cut ? '-cut' : ''}-${lite ? 'lite' : 'full'}${far ? '' : '-nearmid'}${strip ? '-yards-' + strip.step : ''}`
  return mat
}

/** Registers a terrain material with the program warm-up (see warmup.ts), with the mesh that draws it. */
export function warmTerrain(mat: THREE.Material, host: THREE.Object3D) {
  terrainHosts.set(mat, host)
  registerWarmupMaterial(mat, host)
}
