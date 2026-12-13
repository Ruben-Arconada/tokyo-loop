// ————————————————————————————————————————————————————————————————
// Texture inventory: what the scene holds, in bytes.
//
// `renderer.info.memory.textures` is a COUNT, and a count cannot carry a
// budget: thirty 1024×384 station boards and thirty 16×16 gradients are both
// "30 textures". The release candidate's texture gates are written in MiB, so
// this walks the scene and estimates them.
//
// An estimate, and it says so. The browser will not report what a texture
// costs on the GPU; the figure here is width × height × bytes per pixel, plus
// a third for the mip chain where one is generated. That is exact for the
// RGBA8 canvases this game is made of and close enough for the rest, and —
// the property that matters — it is the SAME rule before and after a change,
// so a difference between two inventories is real even if neither total is.
//
// No three import and no DOM: it reads the scene by shape, which is what lets
// test/textureInventory.test.ts feed it plain objects under node.
// ————————————————————————————————————————————————————————————————

// three's numeric constants, restated so this module imports nothing. They
// are part of three's public, serialised format (they appear in every saved
// scene), so they do not move between releases; the test pins them against
// the installed three anyway.
export const THREE_CONSTANTS = {
  NearestFilter: 1003,
  LinearFilter: 1006,
  UnsignedByteType: 1009,
  ShortType: 1011,
  UnsignedShortType: 1012,
  IntType: 1013,
  UnsignedIntType: 1014,
  FloatType: 1015,
  HalfFloatType: 1016,
  UnsignedInt248Type: 1020,
  DepthFormat: 1026,
  DepthStencilFormat: 1027,
  RedFormat: 1028,
  RedIntegerFormat: 1029,
  RGFormat: 1030,
  RGIntegerFormat: 1031,
} as const

const MIB = 1024 * 1024

/** The shape of a three texture, as far as this module looks at one. */
export interface TextureLike {
  isTexture?: boolean
  uuid: string
  name?: string
  source?: { uuid?: string } | null
  image?: unknown
  generateMipmaps?: boolean
  minFilter?: number
  mipmaps?: ArrayLike<unknown> | null
  type?: number
  format?: number
  isCubeTexture?: boolean
}

interface ObjectLike {
  name?: string
  type?: string
  parent?: ObjectLike | null
  userData?: Record<string, unknown>
  material?: unknown
  shadow?: { map?: { texture?: unknown; depthTexture?: unknown } | null } | null
  traverse?(visit: (o: ObjectLike) => void): void
}

interface SceneLike extends ObjectLike {
  environment?: unknown
  background?: unknown
}

export interface TextureEntry {
  /** What the bytes belong to: the image source, which several Texture objects may share. */
  key: string
  /** The texture's own name if it has one, else `<owner>/<slot>`. */
  name: string
  /** Who uses it: the builder's semantic group (or the object's name or type) and the material slot. */
  group: string
  width: number
  height: number
  /** 6 for a cube map, otherwise 1. */
  layers: number
  bytesPerPixel: number
  mipmaps: boolean
  bytes: number
  /** Whether it has reached the GPU; null when the caller could not say. */
  uploaded: boolean | null
  /** Material slots across the scene that point at it. */
  users: number
}

export interface TextureGroup {
  name: string
  count: number
  bytes: number
  mib: number
}

export interface TextureInventory {
  /** Everything the scene references, uploaded or not. */
  count: number
  bytes: number
  mib: number
  /** The part that is on the GPU right now — the number a memory budget is about. Null when upload state is unknown. */
  uploadedCount: number | null
  uploadedBytes: number | null
  uploadedMib: number | null
  /** Largest side found, to hold the "nothing above 1024²" rule against. */
  maxSide: number
  groups: TextureGroup[]
  /** Every texture, largest first. */
  entries: TextureEntry[]
}

/** width × height × layers × bytes per pixel, × 4/3 when a full mip chain rides along. */
export function estimateTextureBytes(width: number, height: number, opts: { layers?: number; bytesPerPixel?: number; mipmaps?: boolean } = {}): number {
  const base = Math.max(0, width) * Math.max(0, height) * (opts.layers ?? 1) * (opts.bytesPerPixel ?? 4)
  return Math.round(opts.mipmaps ? (base * 4) / 3 : base)
}

/**
 * Bytes per pixel from the texture's own format and type. 4 for the RGBA8
 * that nearly everything here is; the exceptions that matter are the PMREM
 * environment (half float, 8 bytes — counting it as 4 would hide half of the
 * one texture a proposal exists to shrink) and depth targets.
 */
export function bytesPerPixel(tex: TextureLike): number {
  const C = THREE_CONSTANTS
  const f = tex.format
  const channels =
    f === C.RedFormat || f === C.RedIntegerFormat || f === C.DepthFormat || f === C.DepthStencilFormat ? 1
    : f === C.RGFormat || f === C.RGIntegerFormat ? 2
    : 4
  const t = tex.type
  const size =
    t === C.FloatType || t === C.IntType || t === C.UnsignedIntType || t === C.UnsignedInt248Type ? 4
    : t === C.HalfFloatType || t === C.ShortType || t === C.UnsignedShortType ? 2
    : 1
  return channels * size
}

/** Whether three will build (or was handed) a mip chain for it. */
export function hasMipmaps(tex: TextureLike): boolean {
  if (tex.mipmaps && tex.mipmaps.length > 1) return true
  if (!tex.generateMipmaps) return false
  // A texture sampled without a mipmap filter never gets its chain generated.
  return tex.minFilter !== THREE_CONSTANTS.NearestFilter && tex.minFilter !== THREE_CONSTANTS.LinearFilter
}

function imageSize(tex: TextureLike): { width: number; height: number; layers: number } {
  let image = tex.image as unknown
  let layers = 1
  if (tex.isCubeTexture && Array.isArray(image)) {
    layers = image.length || 6
    image = image[0]
  }
  const img = (image ?? {}) as { width?: number; height?: number; videoWidth?: number; videoHeight?: number }
  return {
    width: Number(img.width ?? img.videoWidth ?? 0) || 0,
    height: Number(img.height ?? img.videoHeight ?? 0) || 0,
    layers,
  }
}

const isTexture = (v: unknown): v is TextureLike => !!v && typeof v === 'object' && (v as TextureLike).isTexture === true

/** The builder's semantic group if any ancestor declares one (worldHash.tagGroup), else the nearest name, else the type. */
function ownerLabel(obj: ObjectLike): string {
  for (let o: ObjectLike | null | undefined = obj; o; o = o.parent) {
    const tag = o.userData?.semanticGroup
    if (typeof tag === 'string' && tag) return tag
  }
  for (let o: ObjectLike | null | undefined = obj; o; o = o.parent) {
    if (o.name) return o.name
  }
  return obj.type ?? 'object'
}

/**
 * Walks a scene and returns one entry per distinct image.
 *
 * Deduplicated by SOURCE, not by Texture: two Texture objects over one canvas
 * are one upload, and counting them twice would invent memory. Where they
 * disagree, the larger reading wins (mips if either wants them).
 *
 * `isUploaded` is how the caller says what is resident — three keeps that in
 * renderer.properties, which this module does not know about.
 */
export function collectTextures(root: SceneLike, isUploaded?: (tex: TextureLike) => boolean): TextureEntry[] {
  const byKey = new Map<string, TextureEntry>()

  const add = (tex: TextureLike, owner: string, slot: string) => {
    const key = tex.source?.uuid ?? tex.uuid
    const size = imageSize(tex)
    const bpp = bytesPerPixel(tex)
    const mips = hasMipmaps(tex)
    const uploaded = isUploaded ? isUploaded(tex) : null
    const seen = byKey.get(key)
    if (seen) {
      seen.users++
      seen.mipmaps = seen.mipmaps || mips
      seen.bytesPerPixel = Math.max(seen.bytesPerPixel, bpp)
      if (uploaded !== null) seen.uploaded = seen.uploaded === true || uploaded
      seen.bytes = estimateTextureBytes(seen.width, seen.height, seen)
      return
    }
    const group = `${owner}/${slot}`
    byKey.set(key, {
      key,
      name: tex.name || group,
      group,
      width: size.width,
      height: size.height,
      layers: size.layers,
      bytesPerPixel: bpp,
      mipmaps: mips,
      bytes: estimateTextureBytes(size.width, size.height, { layers: size.layers, bytesPerPixel: bpp, mipmaps: mips }),
      uploaded,
      users: 1,
    })
  }

  const visitMaterial = (material: unknown, owner: string) => {
    if (!material || typeof material !== 'object') return
    const mat = material as Record<string, unknown>
    for (const slot of Object.keys(mat)) {
      const value = mat[slot]
      if (isTexture(value)) add(value, owner, slot)
    }
    // ShaderMaterial keeps its textures one level down, sometimes in arrays.
    const uniforms = mat.uniforms as Record<string, { value?: unknown }> | undefined
    if (uniforms && typeof uniforms === 'object') {
      for (const name of Object.keys(uniforms)) {
        const value = uniforms[name]?.value
        if (isTexture(value)) add(value, owner, `u:${name}`)
        else if (Array.isArray(value)) for (const v of value) if (isTexture(v)) add(v, owner, `u:${name}`)
      }
    }
  }

  const visit = (obj: ObjectLike) => {
    const owner = ownerLabel(obj)
    if (Array.isArray(obj.material)) for (const m of obj.material) visitMaterial(m, owner)
    else visitMaterial(obj.material, owner)
    // A light's shadow map is a texture nobody's material points at.
    const map = obj.shadow?.map
    if (map) {
      if (isTexture(map.texture)) add(map.texture, owner, 'shadowMap')
      if (isTexture(map.depthTexture)) add(map.depthTexture, owner, 'shadowDepth')
    }
  }

  if (isTexture(root.environment)) add(root.environment, 'scene', 'environment')
  if (isTexture(root.background)) add(root.background, 'scene', 'background')
  if (root.traverse) root.traverse(visit)
  else visit(root)

  return [...byKey.values()].sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name))
}

/** Totals, the uploaded subset, and the same bytes grouped by who uses them. */
export function summariseInventory(entries: readonly TextureEntry[]): TextureInventory {
  const mib = (bytes: number) => Math.round((bytes / MIB) * 100) / 100
  let bytes = 0
  let uploadedBytes = 0
  let uploadedCount = 0
  let known = entries.length > 0
  let maxSide = 0
  const groups = new Map<string, TextureGroup>()
  for (const e of entries) {
    bytes += e.bytes
    if (e.uploaded === null) known = false
    else if (e.uploaded) {
      uploadedBytes += e.bytes
      uploadedCount++
    }
    maxSide = Math.max(maxSide, e.width, e.height)
    const g = groups.get(e.group) ?? { name: e.group, count: 0, bytes: 0, mib: 0 }
    g.count++
    g.bytes += e.bytes
    groups.set(e.group, g)
  }
  for (const g of groups.values()) g.mib = mib(g.bytes)
  return {
    count: entries.length,
    bytes,
    mib: mib(bytes),
    uploadedCount: known ? uploadedCount : null,
    uploadedBytes: known ? uploadedBytes : null,
    uploadedMib: known ? mib(uploadedBytes) : null,
    maxSide,
    groups: [...groups.values()].sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name)),
    entries: entries.slice(),
  }
}
