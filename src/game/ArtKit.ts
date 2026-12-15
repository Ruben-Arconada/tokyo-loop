import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Track } from './Track'
import { groundHeightAt } from './Track'
import { artSideOf, type ArtSink } from './artStations'

/**
 * Shared hard-surface kit for the authored station families.
 *
 * A family supplies composition and palette; this module supplies only the
 * neutral manufacturing rules: unit primitives, deterministic transforms,
 * geometry batches and the common material language. Keeping those here lets
 * 0.2.3 prove a third family without copying ArtPass021 wholesale.
 */

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const UNIT_CYLINDER_6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6)
const UNIT_CYLINDER_8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8)

export type ArtBatchKind = 'opaque' | 'glass' | 'light' | 'snow'
export type ArtBatches = Record<ArtBatchKind, GeometryBatch>

// ————————————————————————————————————————————————————————————————
// The BAKED finish (EST-3 a and c), opt-in per batch.
//
// The authored passes of 0.2.1 and 0.2.3 paint every piece one flat colour,
// and they stay exactly that way: a batch is 'flat' unless its builder asks.
// The station kit asks. A baked batch writes, per vertex:
//   · a gradient from foot to crown of each primitive (a contact band at the
//     bottom of every column and wall, a lit crown on top),
//   · a darker underside on faces that look down (the soffit of a canopy),
//   · an `aFx` pair: x = this piece glows at night in its own colour,
//     y = this face takes snow in winter.
// One material then reads `aFx` (makeArtKitSolidMaterial): what used to be
// an opaque, a light and a snow batch is one draw, and winter costs nothing.
//
// Kept under 20 % of value, because the sun's real shading is on top of it
// (EST-3, risk): crown/foot is 1.03/0.84, the soffit another ×0.88.
// Tune here, on the device; nothing else reads these numbers.
// ————————————————————————————————————————————————————————————————

/** Multiplier at the foot of a primitive (its local y = −0.5). */
const SHADE_FOOT = 0.84
/** Multiplier at its crown (local y = +0.5). Slightly over 1 so the top edge catches the eye. */
const SHADE_CROWN = 1.03
/** Extra multiplier on faces whose world normal points down (y below SOFFIT_NORMAL_Y). */
const SHADE_SOFFIT = 0.88
const SOFFIT_NORMAL_Y = -0.5
/** A face takes snow when its world normal is at least this upward (≈ 60° from vertical). */
const SNOW_NORMAL_Y = 0.5

/** What a baked piece does besides being coloured. Ignored by a flat batch. */
export interface ArtPieceFx {
  /** Emissive at night in its own vertex colour; never shaded (a lamp face has no foot). */
  glow?: boolean
  /** Its upward faces whiten in winter. */
  snow?: boolean
}

export interface GeometryBatchOptions {
  /** 'flat' (default): the 0.2.1/0.2.3 pipeline, untouched. 'baked': see above. */
  finish?: 'flat' | 'baked'
}

type TypedArrayCtor<T> = { new (length: number): T }

/** A typed array that grows by doubling, so a baked batch never clones a geometry per piece. */
class Grow<T extends Float32Array | Uint32Array | Uint8Array> {
  data: T
  length = 0
  private readonly ctor: TypedArrayCtor<T>
  constructor(ctor: TypedArrayCtor<T>, capacity: number) {
    this.ctor = ctor
    this.data = new ctor(capacity)
  }
  reserve(extra: number) {
    if (this.length + extra <= this.data.length) return
    let cap = this.data.length * 2
    while (cap < this.length + extra) cap *= 2
    const next = new this.ctor(cap)
    next.set(this.data.subarray(0, this.length))
    this.data = next
  }
}

export class GeometryBatch {
  private geometries: THREE.BufferGeometry[] = []
  private readonly dummy = new THREE.Object3D()
  private readonly world = new THREE.Matrix4()
  private readonly baked: boolean
  // Baked path only: preallocated for a ~2.8k-triangle station and grown by
  // doubling, so a station costs a handful of allocations, not one per box.
  private readonly positions: Grow<Float32Array>
  private readonly normals: Grow<Float32Array>
  private readonly colors: Grow<Float32Array>
  private readonly fx: Grow<Uint8Array>
  private readonly indices: Grow<Uint32Array>
  private readonly normalMatrix = new THREE.Matrix3()
  private readonly v = new THREE.Vector3()
  private readonly n = new THREE.Vector3()
  private readonly c = new THREE.Color()

  constructor(options: GeometryBatchOptions = {}) {
    this.baked = options.finish === 'baked'
    // A flat batch never touches these; a 1-slot stub keeps the fields non-null.
    const vertices = this.baked ? 4096 : 1
    this.positions = new Grow(Float32Array, vertices * 3)
    this.normals = new Grow(Float32Array, vertices * 3)
    this.colors = new Grow(Float32Array, vertices * 3)
    this.fx = new Grow(Uint8Array, vertices * 2)
    this.indices = new Grow(Uint32Array, vertices * 6)
  }

  get empty() {
    return this.baked ? this.positions.length === 0 : this.geometries.length === 0
  }

  /** Offset into a parallel UV stream, in vertices, before adding a piece. */
  get bakedVertexCount() {
    return this.positions.length / 3
  }

  /** End of the coarse prefix when a baked recipe appends close details. */
  get bakedIndexCount() {
    return this.indices.length
  }

  add(
    base: THREE.BufferGeometry,
    parent: THREE.Matrix4,
    position: THREE.Vector3,
    scale: THREE.Vector3,
    color: number,
    rotation = new THREE.Euler(),
    fx?: ArtPieceFx,
  ) {
    this.dummy.position.copy(position)
    this.dummy.scale.copy(scale)
    this.dummy.rotation.copy(rotation)
    this.dummy.updateMatrix()
    this.world.multiplyMatrices(parent, this.dummy.matrix)
    if (this.baked) {
      this.addBaked(base, color, fx)
      return
    }

    const geometry = base.clone()
    geometry.applyMatrix4(this.world)
    const count = geometry.getAttribute('position').count
    const c = new THREE.Color(color)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.geometries.push(geometry)
  }

  box(
    parent: THREE.Matrix4,
    xyz: readonly [number, number, number],
    scale: readonly [number, number, number],
    color: number,
    rotation?: readonly [number, number, number],
    fx?: ArtPieceFx,
  ) {
    this.add(
      UNIT_BOX,
      parent,
      new THREE.Vector3(xyz[0], xyz[1], xyz[2]),
      new THREE.Vector3(scale[0], scale[1], scale[2]),
      color,
      rotation ? new THREE.Euler(rotation[0], rotation[1], rotation[2]) : undefined,
      fx,
    )
  }

  cylinder(
    parent: THREE.Matrix4,
    xyz: readonly [number, number, number],
    scale: readonly [number, number, number],
    color: number,
    sides: 6 | 8 = 8,
    rotation?: readonly [number, number, number],
    fx?: ArtPieceFx,
  ) {
    this.add(
      sides === 6 ? UNIT_CYLINDER_6 : UNIT_CYLINDER_8,
      parent,
      new THREE.Vector3(xyz[0], xyz[1], xyz[2]),
      new THREE.Vector3(scale[0], scale[1], scale[2]),
      color,
      rotation ? new THREE.Euler(rotation[0], rotation[1], rotation[2]) : undefined,
      fx,
    )
  }

  /**
   * Appends one transformed primitive straight into the batch's arrays: the
   * gradient, soffit and masks are decided here, per vertex, from the unit
   * primitive's own y and the face's world normal. No uv — nothing in the kit
   * samples a texture (EST-3: −8 B per vertex).
   */
  private addBaked(base: THREE.BufferGeometry, color: number, fx: ArtPieceFx | undefined) {
    const pos = base.getAttribute('position')
    const nor = base.getAttribute('normal')
    const index = base.index
    const count = pos.count
    const first = this.positions.length / 3
    this.positions.reserve(count * 3)
    this.normals.reserve(count * 3)
    this.colors.reserve(count * 3)
    this.fx.reserve(count * 2)
    this.normalMatrix.getNormalMatrix(this.world)
    this.c.setHex(color)
    const glow = fx?.glow === true
    const snow = fx?.snow === true
    const P = this.positions.data
    const N = this.normals.data
    const C = this.colors.data
    const F = this.fx.data
    for (let i = 0; i < count; i++) {
      this.v.fromBufferAttribute(pos, i)
      const yLocal = this.v.y
      this.v.applyMatrix4(this.world)
      this.n.fromBufferAttribute(nor, i).applyMatrix3(this.normalMatrix).normalize()
      let shade = 1
      if (!glow) {
        shade = SHADE_FOOT + (SHADE_CROWN - SHADE_FOOT) * (yLocal + 0.5)
        if (this.n.y < SOFFIT_NORMAL_Y) shade *= SHADE_SOFFIT
      }
      const o = this.positions.length + i * 3
      P[o] = this.v.x
      P[o + 1] = this.v.y
      P[o + 2] = this.v.z
      N[o] = this.n.x
      N[o + 1] = this.n.y
      N[o + 2] = this.n.z
      C[o] = this.c.r * shade
      C[o + 1] = this.c.g * shade
      C[o + 2] = this.c.b * shade
      const f = this.fx.length + i * 2
      F[f] = glow ? 255 : 0
      F[f + 1] = snow && this.n.y >= SNOW_NORMAL_Y ? 255 : 0
    }
    this.positions.length += count * 3
    this.normals.length += count * 3
    this.colors.length += count * 3
    this.fx.length += count * 2
    const n = index ? index.count : count
    this.indices.reserve(n)
    const I = this.indices.data
    for (let i = 0; i < n; i++) I[this.indices.length + i] = first + (index ? index.getX(i) : i)
    this.indices.length += n
  }

  private finishBaked() {
    if (this.positions.length === 0) return null
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions.data.slice(0, this.positions.length), 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals.data.slice(0, this.normals.length), 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors.data.slice(0, this.colors.length), 3))
    geometry.setAttribute('aFx', new THREE.BufferAttribute(this.fx.data.slice(0, this.fx.length), 2, true))
    const vertexCount = this.positions.length / 3
    const idx = this.indices.data.subarray(0, this.indices.length)
    geometry.setIndex(new THREE.BufferAttribute(vertexCount > 65535 ? idx.slice() : Uint16Array.from(idx), 1))
    this.positions.length = 0
    this.normals.length = 0
    this.colors.length = 0
    this.fx.length = 0
    this.indices.length = 0
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }

  finish() {
    if (this.baked) return this.finishBaked()
    if (this.geometries.length === 0) return null
    const merged = mergeGeometries(this.geometries, false)
    if (!merged) throw new Error('ArtKit: incompatible geometry batch')
    for (const g of this.geometries) g.dispose()
    this.geometries.length = 0
    merged.computeBoundingBox()
    merged.computeBoundingSphere()
    return merged
  }
}

export function createArtBatches(): ArtBatches {
  return {
    opaque: new GeometryBatch(),
    glass: new GeometryBatch(),
    light: new GeometryBatch(),
    snow: new GeometryBatch(),
  }
}

export function artFrameAt(track: Track, t: number, sideOffset = 0, yaw = 0) {
  const p = track.pointAt(t)
  const tangent = track.tangentAt(t)
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
  const pos = p.clone().addScaledVector(normal, sideOffset)
  const obj = new THREE.Object3D()
  obj.position.set(pos.x, sideOffset === 0 ? p.y : groundHeightAt(p.y, sideOffset), pos.z)
  obj.lookAt(obj.position.clone().add(tangent))
  obj.rotateY(yaw)
  obj.updateMatrixWorld(true)
  return obj.matrixWorld.clone()
}

export function artStationFrame(track: Track, stationIndex: number) {
  return artFrameAt(track, track.markerFor(stationIndex).tFraction)
}

export function artStationSide(stationIndex: number) {
  return artSideOf(stationIndex)
}

/** A recipe's sink (artStations.ts) drawing into `batch` under the station's `frame`: the same call, argument for argument. */
export function artSink(batch: GeometryBatch, frame: THREE.Matrix4): ArtSink {
  return {
    box: (xyz, scale, color, rotation) => batch.box(frame, xyz, scale, color, rotation),
    cylinder: (xyz, scale, color, sides, rotation) => batch.cylinder(frame, xyz, scale, color, sides, rotation),
  }
}

export interface ArtMaterialOptions {
  /**
   * EST-3 b: the emissive takes the vertex colour, so an amber lantern glows
   * amber instead of white (three's `totalEmissiveRadiance = emissive` ignores
   * vertex colour). Off by default: 0.2.1 and 0.2.3 keep their white light.
   */
  tintEmissive?: boolean
}

export function makeArtMaterial(kind: ArtBatchKind, options: ArtMaterialOptions = {}) {
  const material = makeArtMaterialBase(kind)
  if (options.tintEmissive) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;',
      )
    }
    material.customProgramCacheKey = () => 'artkit-tinted-emissive-v1'
  }
  return material
}

function makeArtMaterialBase(kind: ArtBatchKind) {
  if (kind === 'glass') {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      roughness: 0.28,
      metalness: 0.08,
      depthWrite: false,
    })
  }
  if (kind === 'light') {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xffffff,
      emissiveIntensity: 0.22,
      roughness: 0.55,
    })
  }
  if (kind === 'snow') {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1,
    })
  }
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    // Deep canopies need a tiny baked-looking floor, not extra real lights.
    emissive: 0x705a48,
    emissiveIntensity: 0.085,
    roughness: 0.76,
    metalness: 0.08,
  })
}

export function artTrianglesOf(geometry: THREE.BufferGeometry) {
  return geometry.index
    ? geometry.index.count / 3
    : geometry.getAttribute('position').count / 3
}

// ————————————————————————————————————————————————————————————————
// The kit's one solid material (EST-3 b + c).
//
// Reads the `aFx` pair a baked batch writes: glowing pieces emit their own
// vertex colour at night and show a darker, unlit face by day; snow faces
// blend to snow while the shared uniform says winter. Opaque, light and snow
// are therefore ONE draw per station, and the season and the night are two
// uniform writes for the whole ring — no per-station material, no `visible`
// toggling, no `needsUpdate` (which would re-key the program at runtime).
// ————————————————————————————————————————————————————————————————

/** By day a glowing piece is an unlit lamp or a dark window: this much of its colour. */
const KIT_GLOW_DAY_ALBEDO = 0.38
/** Snow on the kit's roofs — the near-white the authored overlays already use. */
const KIT_SNOW_COLOR = 0xe9eef0

/** Shared by every kit material. Written by StationKit.update / setSeason, read by the shader. */
export const ART_KIT_UNIFORMS = {
  uKitGlow: { value: 0.12 },
  uKitSnow: { value: 0 },
  uKitSnowColor: { value: new THREE.Color(KIT_SNOW_COLOR) },
  /**
   * The light a platform throws UP into its own canopy (0.2.4 blind test):
   * irradiance added to the kit's down-facing faces, and a share of it to
   * the vertical ones (KIT_BOUNCE_SIDE). The world's hemisphere already
   * sends the open ground's bounce to every downward face, but it is tuned
   * for a field, and under the four dark families — timber and near-black
   * steel at 0.01–0.04 linear albedo — it left rafters, purlins and trusses
   * as one black sheet in the platform camera. Written per frame by
   * StationKit.update (sun on the slab by day, the platform lamps by night).
   * Multiplied by the face's own albedo, so timber stays timber: what
   * changes is that the structure has light to be read in.
   */
  uKitBounce: { value: new THREE.Color(0, 0, 0) },
}

/** Share of the bounce a vertical face takes (a rafter's flank, a column): it sees the lit slab at a slant. */
const KIT_BOUNCE_SIDE = 0.4
/**
 * How much the bounce adapts to the albedo it lands on: it is scaled by
 * luma^−ADAPT, so a 0.03 timber gets ~14× what a 0.7 soffit panel gets per
 * unit of albedo. Plain physics (ADAPT 0) cannot do the job: what lifts a
 * dark rafter into the readable range washes a pale soffit out first, and
 * the first try at a flat gain did exactly that. This is the one stylised
 * step, and it is the eye's (and the camera's) own: under a roof they open
 * up. Hue is untouched — the term is the face's own colour, scaled — and
 * the sun and sky terms keep every real ratio, so timber stays timber.
 */
const KIT_BOUNCE_ADAPT = 0.75
/** Floor of the luma that adaptation divides by (≈ 0x101010): a black piece stays black. */
const KIT_BOUNCE_MIN_LUMA = 0.006

export function makeArtKitSolidMaterial() {
  const material = makeArtMaterialBase('opaque')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uKitGlow = ART_KIT_UNIFORMS.uKitGlow
    shader.uniforms.uKitSnow = ART_KIT_UNIFORMS.uKitSnow
    shader.uniforms.uKitSnowColor = ART_KIT_UNIFORMS.uKitSnowColor
    shader.uniforms.uKitBounce = ART_KIT_UNIFORMS.uKitBounce
    // The kit's meshes are fused in WORLD space under identity matrices, so
    // objectNormal is the world normal: y < 0 looks down at the slab.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFx;\nvarying vec2 vFx;\nvarying float vKitBounce;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n\tvFx = aFx;\n' +
          `\tvKitBounce = clamp(-objectNormal.y, 0.0, 1.0) + ${KIT_BOUNCE_SIDE.toFixed(3)} * (1.0 - abs(objectNormal.y));`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFx;\nvarying float vKitBounce;\nuniform float uKitGlow;\nuniform float uKitSnow;\nuniform vec3 uKitSnowColor;\nuniform vec3 uKitBounce;',
      )
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n' +
          `\tfloat kitL = max( dot( material.diffuseColor, vec3( 0.2126, 0.7152, 0.0722 ) ), ${KIT_BOUNCE_MIN_LUMA.toFixed(4)} );\n` +
          `\treflectedLight.indirectDiffuse += vKitBounce * uKitBounce * BRDF_Lambert( material.diffuseColor ) * pow( kitL, ${(-KIT_BOUNCE_ADAPT).toFixed(3)} );`,
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' +
          `\tdiffuseColor.rgb *= mix(1.0, ${KIT_GLOW_DAY_ALBEDO.toFixed(3)}, vFx.x);\n` +
          '\tdiffuseColor.rgb = mix(diffuseColor.rgb, uKitSnowColor, uKitSnow * vFx.y);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance = mix(totalEmissiveRadiance, vColor.rgb * uKitGlow, vFx.x);',
      )
  }
  material.customProgramCacheKey = () => 'artkit-solid-fx-v2'
  return material
}

/**
 * A quantized summary of a fused mesh's contents, for `userData.seedTable`.
 *
 * Both world fingerprints read a plain mesh by its matrixWorld only, and a
 * fused batch is built in world space under an identity matrix — so without
 * this a die rolled inside a recipe, or a station moved by a metre, would be
 * invisible to `__checkWorld()`. Counts, bounds and the MEAN of every vertex
 * channel: means, not sums, so the hash's ×1000 quantisation keeps
 * millimetres without overflowing 32 bits.
 */
export function artSeedTable(geometry: THREE.BufferGeometry): Float32Array {
  const out: number[] = []
  const pos = geometry.getAttribute('position')
  out.push(pos.count, geometry.index ? geometry.index.count : 0)
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  out.push(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z)
  for (const name of ['position', 'normal', 'color', 'aFx']) {
    const attr = geometry.getAttribute(name)
    if (!attr) continue
    const sums = new Array<number>(attr.itemSize).fill(0)
    for (let i = 0; i < attr.count; i++) {
      for (let k = 0; k < attr.itemSize; k++) sums[k] += attr.getComponent(i, k)
    }
    for (let k = 0; k < attr.itemSize; k++) out.push(sums[k] / Math.max(1, attr.count))
  }
  return new Float32Array(out)
}
