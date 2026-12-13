// Types only: this module is plain data-crunching over whatever scene it is
// handed, so the node runner can test it and nothing here pulls three into a
// bundle on its own.
import type * as THREE from 'three'

// ————————————————————————————————————————————————————————————————
// Fingerprints of the game's baked ARTWORK: every texture whose pixels the
// game painted itself — 2D canvases and raw DataTextures.
//
// The world hash cannot see these. It digests where each instance sits and
// what colour it was given, never what is drawn on it, so a change that
// re-grains the ballast or re-deals which windows are lit passes
// `__checkWorld()` 8/8 with a different picture on screen. This is the other
// half of "did my refactor change anything?".
//
// It is a pixel comparison, and here that is fair where a screenshot is not:
// the canvases are read back as painted, before the GPU, the lights, the fog
// or the antialiasing get anywhere near them. One caveat survives — text is
// rasterised with whatever fonts the machine has — so two reports are only
// comparable when taken ON THE SAME MACHINE AND BROWSER. Before and after a
// change, that is; never a number to paste into a document.
//
// Deliberately free of any registry inside the texture makers: it finds the
// textures by walking the scene, so the same file dropped onto an older
// commit reports on that commit too. That is what makes "before" capturable.
//
//   const before = __artworkHash()        // on the old build; copy the JSON out
//   __artworkDiff(before, __artworkHash()) // on the new one
//
// `?artworkHash` writes the report to `data-artwork-hash` on <html> at load,
// for automation that cannot reach the console handles.
// ————————————————————————————————————————————————————————————————

/** Texture name → hash of its pixels. Keys are sorted, so two reports can be compared as JSON. */
export type ArtworkReport = Record<string, string>

export interface ArtworkDiff {
  /** Nothing below has an entry: every texture is where it was, pixel for pixel. */
  identical: boolean
  unchanged: number
  /** Same name, different pixels, and the old pixels are nowhere else — the artwork itself changed. */
  changed: { name: string; before: string; after: string }[]
  /** Same pixels under another name: a texture that moved meshes or was renumbered, not repainted. */
  moved: { from: string; to: string; hash: string }[]
  /** Its name and its pixels are both gone from `after`. */
  missing: string[]
  /** A name `before` did not have, with pixels it did not have either. */
  added: string[]
}

const hex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, '0')

/**
 * 64 bits out of two multiplicative 32-bit lanes with a cross-mixed finish
 * (the cyrb53 construction). Not cryptography — a change detector that will
 * not confuse two four-megabyte canvases, which a lone 32-bit FNV might once
 * in a few billion and nobody would ever work out why.
 */
export function hashBytes(bytes: ArrayLike<number>, salt = 0): string {
  let h1 = 0xdeadbeef ^ salt
  let h2 = 0x41c6ce57 ^ salt
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    h1 = Math.imul(h1 ^ b, 0x9e3779b1)
    h2 = Math.imul(h2 ^ b, 0x5f356495)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b) ^ Math.imul(h2 ^ (h2 >>> 13), 0xc2b2ae35)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 0x85ebca6b) ^ Math.imul(h1 ^ (h1 >>> 13), 0xc2b2ae35)
  return hex8(h2) + hex8(h1)
}

interface Pixels {
  width: number
  height: number
  bytes: ArrayLike<number>
}

/**
 * The pixels behind a texture's image, or null when the game did not paint
 * them (render targets, the PMREM environment, a WebGL canvas).
 */
function readPixels(image: unknown): Pixels | null {
  if (!image || typeof image !== 'object') return null
  const img = image as { width?: unknown; height?: unknown; data?: unknown; getContext?: unknown }
  const width = Number(img.width)
  const height = Number(img.height)
  if (!(width > 0 && height > 0)) return null
  // DataTexture: the typed array IS the picture. Viewed as bytes whatever its
  // element type, so a float texture hashes its exact bits.
  if (ArrayBuffer.isView(img.data)) {
    const view = img.data
    return { width, height, bytes: new Uint8Array(view.buffer, view.byteOffset, view.byteLength) }
  }
  // CanvasTexture: read the 2D backing store back. `getContext('2d')` on a
  // canvas that already belongs to WebGL answers null rather than throwing.
  if (typeof img.getContext === 'function') {
    try {
      const ctx = (image as HTMLCanvasElement).getContext('2d')
      return ctx ? { width, height, bytes: ctx.getImageData(0, 0, width, height).data } : null
    } catch {
      return null
    }
  }
  return null
}

const isTexture = (value: unknown): value is THREE.Texture =>
  !!value && typeof value === 'object' && (value as { isTexture?: unknown }).isTexture === true

/**
 * Every texture a material holds, as [slot, texture], in a fixed order.
 * Sorted because the `#n` suffix on a repeated name is handed out in the
 * order textures are met, and a material's own property order is three's
 * business, not a contract.
 */
function textureSlots(material: object): [string, THREE.Texture][] {
  const out: [string, THREE.Texture][] = []
  for (const [key, value] of Object.entries(material)) {
    if (isTexture(value)) out.push([key, value])
  }
  // ShaderMaterials keep theirs one level down (the passenger sheet, the halo card).
  const uniforms = (material as { uniforms?: unknown }).uniforms
  if (uniforms && typeof uniforms === 'object') {
    for (const [key, uniform] of Object.entries(uniforms)) {
      const value = (uniform as { value?: unknown } | null)?.value
      if (isTexture(value)) out.push([`uniforms.${key}`, value])
    }
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
}

/**
 * What to call the thing a texture is painted on: the nearest `tagGroup`
 * label up the tree (worldHash's `userData.semanticGroup` — the one name a
 * builder declares on purpose), else the nearest object name, else the bare
 * object type. The cab and the station boards carry neither tag nor name, so
 * they come out as `(Mesh)/map@…#n`; it is the hash that identifies them.
 */
function ownerLabel(object: THREE.Object3D): string {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    const tag: unknown = o.userData?.semanticGroup
    if (typeof tag === 'string' && tag) return tag
  }
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    if (o.name) return o.name
  }
  return `(${object.type})`
}

/**
 * Hashes every painted texture reachable from `root`'s materials, as it is in
 * the scene graph right now. A texture that has not been made yet (the wet
 * passenger sheet) or whose mesh is detached (the idle half of a sector A/B)
 * is simply not there; one that is repainted as the game runs (the cab glass
 * dressing: frost, night) reports whatever it shows at this instant — take
 * both sides of a comparison from a fresh `?canon` load.
 */
export function artworkHash(root: THREE.Object3D): ArtworkReport {
  // Keyed by the image, not the Texture: a clone shares its picture, and one
  // picture is one entry however many materials show it.
  const seen = new Set<unknown>()
  const taken = new Map<string, number>()
  const entries: [string, string][] = []

  root.traverse((object) => {
    const held = (object as { material?: unknown }).material
    if (!held) return
    for (const material of Array.isArray(held) ? held : [held]) {
      if (!material || typeof material !== 'object') continue
      for (const [slot, texture] of textureSlots(material)) {
        const image: unknown = texture.image
        if (!image || seen.has(image)) continue
        const pixels = readPixels(image)
        if (!pixels) continue
        seen.add(image)
        // A texture somebody named on purpose keeps that name wherever it is
        // used; the rest are named after where they were found.
        const base = `${texture.name || `${ownerLabel(object)}/${slot}`}@${pixels.width}x${pixels.height}`
        const nth = (taken.get(base) ?? 0) + 1
        taken.set(base, nth)
        // The size salts the hash so two blank canvases of different shapes
        // cannot pass for the same picture when the diff matches by value.
        entries.push([nth === 1 ? base : `${base}#${nth}`, hashBytes(pixels.bytes, (pixels.width << 16) ^ pixels.height)])
      }
    }
  })

  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  return Object.fromEntries(entries)
}

/** One number for a whole report — for a log line, not a substitute for the diff. */
export function artworkTotal(report: ArtworkReport): string {
  const lines = Object.keys(report)
    .sort()
    .map((name) => `${name}=${report[name]}\n`)
    .join('')
  return hashBytes(new TextEncoder().encode(lines))
}

/**
 * What changed between two reports. Whatever is not the same picture under
 * the same name is matched by HASH before it is matched by name, because a
 * name only records where a texture hangs, and that moves for honest reasons:
 * a mesh retagged, a pool retired, one station board fewer shifting every
 * `#n` behind it. Matching names first would report that last case as every
 * later board "changed". "Did this artwork survive?" is a question about
 * pixels, so pixels are asked first.
 */
export function artworkDiff(before: ArtworkReport, after: ArtworkReport): ArtworkDiff {
  const same = (name: string) => Object.hasOwn(before, name) && Object.hasOwn(after, name) && before[name] === after[name]

  // What `after` has that is not accounted for yet, bucketed by hash.
  const unclaimed = new Map<string, string[]>()
  for (const name of Object.keys(after).sort()) {
    if (same(name)) continue
    const bucket = unclaimed.get(after[name])
    if (bucket) bucket.push(name)
    else unclaimed.set(after[name], [name])
  }

  let unchanged = 0
  const moved: ArtworkDiff['moved'] = []
  const unmatched: string[] = []
  for (const name of Object.keys(before).sort()) {
    if (same(name)) {
      unchanged++
      continue
    }
    // One for one: two identical pictures cannot both claim the same survivor.
    const to = unclaimed.get(before[name])?.shift()
    if (to !== undefined) moved.push({ from: name, to, hash: before[name] })
    else unmatched.push(name)
  }

  // Only now do names decide: pixels that are gone, under a name that is
  // still there, is a texture that was repainted.
  const leftover = new Set([...unclaimed.values()].flat())
  const changed: ArtworkDiff['changed'] = []
  const missing: string[] = []
  for (const name of unmatched) {
    if (leftover.delete(name)) changed.push({ name, before: before[name], after: after[name] })
    else missing.push(name)
  }

  const added = [...leftover].sort()
  return {
    identical: changed.length + moved.length + missing.length + added.length === 0,
    unchanged,
    changed,
    moved,
    missing,
    added,
  }
}

/**
 * Hangs `__artworkHash()` and `__artworkDiff(a, b)` on the window. Dev only:
 * main.ts reaches this through a dynamic import inside its DEV block, so the
 * production bundle never contains the module at all.
 */
export function installArtworkHash(root: THREE.Object3D): void {
  const handles = window as unknown as Record<string, unknown>
  handles.__artworkHash = () => {
    const report = artworkHash(root)
    console.log(
      `[artworkHash] ${Object.keys(report).length} texturas · total ${artworkTotal(report)} — ` +
        `solo comparable en esta misma máquina y navegador (las fuentes cambian los píxeles).`,
    )
    return report
  }
  handles.__artworkDiff = artworkDiff

  // The automation-friendly twin, like `?canon&checkWorld`: some engines run
  // injected scripts in an isolated world that cannot see the handles above,
  // but everything can read an attribute. Opt-in, because hashing every canvas
  // is tens of megabytes of readback nobody wants on an ordinary dev load.
  if (new URLSearchParams(window.location.search).has('artworkHash')) {
    const textures = artworkHash(root)
    document.documentElement.dataset.artworkHash = JSON.stringify({
      total: artworkTotal(textures),
      count: Object.keys(textures).length,
      textures,
    })
  }
}
