import * as THREE from 'three'
// Explicit `.ts` on the runtime imports, like worldHash: test/ runs this module
// under node's own resolver, which will not guess an extension.
import { GFX } from './gfxFlags.ts'
import { perfTime } from './PerfLog.ts'

// ————————————————————————————————————————————————————————————————
// Program warm-up: link every shader variant the ride can ask for BEFORE the
// player is driving, so that no frame of the ride has to.
//
// ── What was happening ──────────────────────────────────────────────────────
// three keys each program by the scene's LIGHT CENSUS, not just by the
// material: `numSpotLights`, `numDirLightShadows` and `shadowMapEnabled` are
// all part of the cache key (WebGLPrograms.getProgramCacheKey). Two flags in
// this game change that census while it runs:
//
//   headlight.visible   on at dusk and inside the tunnel   (Game.updateHeadlight)
//   sunLight.castShadow off below the horizon and under a closed sky (DayNightCycle)
//
// That is four light signatures. The first frame spent in each one bumped
// `lights.state.version`, every lit material asked for a program under a key
// nobody had seen, and three compiled AND linked all of them inside that one
// frame — at dusk, at the tunnel mouth with the whoosh playing, and when the
// first front closed the sky. Measured on an M2: 160-190 ms and +16 to +19
// programs per flip, the first of them on the very first frame after "start"
// (the start screen is drawn with the headlight still in the census). On top
// of that every station linked its own materials the first time it came into
// view: 30-45 ms each with a warm shader cache, 1.1 s at Dōtonbori on a cold
// one.
//
// ── Why the signature is not simply made constant ───────────────────────────
// It was the first thing considered, and it costs per FRAGMENT, forever:
//
//   - A spot light that stays in the list at intensity 0 still runs the whole
//     BRDF: `lights_fragment_begin` calls RE_Direct unconditionally for every
//     spot. That is one extra GGX evaluation on every lit pixel at noon, which
//     is the heaviest frame the game draws and the one the plan caps at 1.00×.
//   - A sun that keeps `castShadow` and fades `shadow.intensity` to 0 still
//     takes its five PCF taps: `getShadow` samples first and mixes by the
//     intensity afterwards. The shadow PASS can be skipped; the sampling in
//     every lit fragment cannot — and night is the path certified on the
//     phone at 59.9 fps.
//
// So both flags keep flipping exactly as they did, the running frame costs
// what it always cost, and the four signatures are linked up front instead.
//
// ── How ─────────────────────────────────────────────────────────────────────
// 1. COMPILE. `renderer.compile()` over the whole scene graph — hidden
//    objects, empty LOD pools and everything outside the frustum included —
//    once per light signature, in slices that hand the thread back. Nothing
//    is drawn and no texture is uploaded: only shaders are submitted, and
//    with KHR_parallel_shader_compile the driver links them on its own
//    threads while the start screen stays responsive.
//    Unlit materials are compiled ONCE: three never re-keys them when the
//    lights change, and four copies of every sprite shader is exactly the
//    bloat this must not add. The exceptions are the unlit materials three
//    does re-key on its own (see `collectWarmUnits`).
// 2. LINK. Wait for the links without blocking, then pay each program's
//    first-use introspection (`getUniforms`) here rather than on the frame
//    that first draws with it. (The textures of step 4 are uploaded between
//    1 and 2, while the driver is busy linking anyway.)
// 3. VERIFY. A few REAL renders, clipped to one pixel, under each signature.
//    They exist because two families of program cannot be reached by
//    `compile()` at all:
//      - The shadow pass. Its depth materials are private to three, they are
//        keyed with the light census of the PREVIOUS frame (the pass runs
//        before `setupLights`), and the one shared depth material is re-keyed
//        whenever consecutive casters differ in kind — so which programs
//        exist depends on draw order. The passes here re-key it on every
//        caster, under every previous-frame signature.
//      - Clipped materials (the ground). `compile()` reads whatever clipping
//        state the last drawn material left behind; step 1 primes that state
//        on purpose, and this pass is what proves the priming right.
//    Each slice ends with an honest render of the real state, so nothing of
//    this ever reaches the screen.
// 4. TEXTURES. The ones that would otherwise upload mid-ride (the rainy-day
//    passenger sheet) go up here.
//
// ── The contract for whoever adds graphics later ────────────────────────────
// - A material that is in the scene graph when the game is constructed needs
//   NOTHING: it is found, patched or not, visible or not.
// - `registerWarmupObject(root)` for drawables kept OUT of the graph until
//   they are needed (LOD meshes held detached).
// - `registerWarmupMaterial(mat, host?)` for a material three will re-key at
//   runtime (anything that sets `needsUpdate`, or swaps `onBeforeCompile`),
//   so every light signature of it stays linked.
// - `registerWarmupTexture(tex)` for a texture first shown mid-ride.
// - `userData.skipWarmup = true` on an object that is kept in the graph but
//   never drawn again (a retired pool that only the world fingerprint still
//   reads). Without it this links four programs for something invisible.
// - `warmupReady` resolves when all of the above is done. It never rejects:
//   a warm-up that fails must cost a hitch later, not the game now.
//
// ── What it costs, and what it buys ─────────────────────────────────────────
// Measured on an M2 (dev build, `?canon`): 46 programs after the start-screen
// frame, 142 when `warmupReady` resolves, for ~0.2 s of main-thread time in
// ~17 slices (0.5 s of wall clock, most of it the driver linking). The same
// world reaches 139 on its own once every signature has been driven past
// every station, so this does not link more shaders than a full session did
// — it links them before the first one is needed. From there the count stays
// at 142 through noon → all thirty stations → tunnel → rain → dusk → night →
// storm → winter → the three cameras → dawn. `window.__programs()` in dev is
// the instrument: `grown` must stay 0, and `?warmup=off` is the A/B.
//
// Nothing here touches world data. Every flag it flips is put back before the
// slice returns, so the fingerprints cannot see it.
// ————————————————————————————————————————————————————————————————

// ── Calibration. Tune these on the device, not on a laptop. ────────────────

/** Main-thread time one slice may take while nothing is animating (start screen, pause menu). One frame's worth, so a tap is never answered late. */
const IDLE_SLICE_MS = 12
/** The same, while the game loop is spinning: a bite small enough to sit beside a 60 Hz frame. */
const BUSY_SLICE_MS = 3
/** Pause between slices on the start screen. Zero still yields: input and paint get their turn between every two tasks. */
const IDLE_GAP_MS = 0
/** Pause between slices while driving — roughly every third frame gets a bite, the other two are left alone. */
const BUSY_GAP_MS = 48
/** How long the start screen gets to paint before the first slice. */
const FIRST_SLICE_DELAY_MS = 40
/**
 * Most objects one `renderer.compile()` call is ever handed. The driver
 * starts at one, doubles while calls stay cheap (programs that already
 * exist) and drops back to one the moment a call is slow (programs that do
 * not) — so a slice overshoots its budget by one call of at most this many
 * new programs, on a phone as on a laptop.
 */
const MAX_CHUNK = 4
/** How often to ask whether the driver has finished linking. */
const LINK_POLL_MS = 16
/** After this long, stop waiting for the driver and take the remaining links synchronously, one per slice. */
const LINK_PATIENCE_MS = 6000
/**
 * Half-extent the sun's shadow box is stretched to during the verification
 * passes, so that EVERY caster on the ring goes through the shadow pass once
 * and not only the ones near the start. Far beyond the loop on purpose — the
 * depth it renders is thrown away.
 */
const SHADOW_REACH = 1e5

// ————————————————————————————————————————————————————————————————
// Light signatures
// ————————————————————————————————————————————————————————————————

/** The two flags that change three's program key while the game runs. */
export interface LightVariant {
  /** `headlight.visible` — adds a spot light to the census. */
  headlight: boolean
  /** `sunLight.castShadow` — adds a directional shadow, and with it the shadow map sampling. */
  sunShadow: boolean
}

/** The four of them, in the order the rest of the plan names them. */
export const ALL_LIGHT_VARIANTS: readonly LightVariant[] = [
  { headlight: false, sunShadow: true }, // clear day
  { headlight: false, sunShadow: false }, // overcast day
  { headlight: true, sunShadow: false }, // night
  { headlight: true, sunShadow: true }, // dusk, dawn, and the tunnel by day
]

export function variantName(v: LightVariant): string {
  if (v.headlight) return v.sunShadow ? 'tunnel' : 'night'
  return v.sunShadow ? 'day' : 'overcast'
}

const sameVariant = (a: LightVariant, b: LightVariant) => a.headlight === b.headlight && a.sunShadow === b.sunShadow

/**
 * The signatures to warm, with `primary` first.
 *
 * The primary is the one the scene is in right now, and it matters for the
 * unlit materials: they are compiled under exactly one signature, and the
 * start-screen frame has already linked the visible ones under this one.
 * Picking any other would link each of those shaders a second time.
 *
 * `reachable` narrows the rest to what the game can actually get into — a
 * build that never casts sun shadows has two signatures, not four, and
 * linking the other two would be pure cost.
 */
export function lightVariants(primary: LightVariant, reachable: readonly LightVariant[] = ALL_LIGHT_VARIANTS): LightVariant[] {
  return [{ ...primary }, ...reachable.filter((v) => !sameVariant(v, primary)).map((v) => ({ ...v }))]
}

/**
 * The verification renders, as [first, second] pairs that must run back to
 * back with no other render in between.
 *
 * The shadow pass keys its depth programs with the lights of the PREVIOUS
 * render, because three runs it before `setupLights`. So each signature needs
 * a render that LEAVES it behind (the first of the pair, which also verifies
 * the main programs of that signature) followed by one that casts shadows
 * (the second). A pair split across two slices could have a game frame land
 * between its halves and quietly key the shadow pass with something else.
 */
export function verificationPairs(variants: readonly LightVariant[]): [LightVariant, LightVariant | null][] {
  // The second render must itself be a signature the game can reach, or it
  // would link main programs for lights that never happen. A build with no
  // sun shadows at all has no shadow pass to reach, and gets no second render.
  const casting = variants.filter((v) => v.sunShadow)
  return variants.map((v) => {
    const cast = casting.find((c) => c.headlight === v.headlight) ?? casting[0]
    return [{ ...v }, cast ? { ...cast } : null]
  })
}

// ————————————————————————————————————————————————————————————————
// What to compile
// ————————————————————————————————————————————————————————————————

/** Just the fields this module reads; three's own types scatter them over a dozen subclasses. */
interface Drawable extends THREE.Object3D {
  geometry?: THREE.BufferGeometry
  material?: THREE.Material | THREE.Material[]
  isMesh?: boolean
  isPoints?: boolean
  isLine?: boolean
  isSprite?: boolean
  isLight?: boolean
  isInstancedMesh?: boolean
  isBatchedMesh?: boolean
  isSkinnedMesh?: boolean
  instanceColor?: unknown
  morphTexture?: unknown
  count?: number
}

interface AnyMaterial extends THREE.Material {
  map?: THREE.Texture | null
  alphaMap?: THREE.Texture | null
  normalMap?: THREE.Texture | null
  anisotropy?: number
  lights?: boolean
  isMeshLambertMaterial?: boolean
  isMeshToonMaterial?: boolean
  isMeshPhongMaterial?: boolean
  isMeshStandardMaterial?: boolean
  isShadowMaterial?: boolean
  isShaderMaterial?: boolean
}

/** One object that stands for every other object sharing its material, geometry and kind. */
export interface WarmUnit {
  readonly object: THREE.Object3D
  /** Identity of the (materials, geometry, kind) triple — two objects with the same key ask three for the same programs. */
  readonly key: string
  /** Needs a program under every light signature, not just the primary one. */
  readonly everyVariant: boolean
  /** What WebGLClipping must hold while this compiles: '' or `planes:intersection`. */
  readonly clip: string
  /** The material that carries those planes, so the primer can borrow the very same array. */
  readonly clipSource: THREE.Material | null
}

export interface CollectOptions {
  /** `renderer.localClippingEnabled`. Without it three ignores `material.clippingPlanes` altogether. */
  localClipping: boolean
  /** Materials registered by hand: every signature, whatever they are. */
  volatile?: ReadonlySet<THREE.Material>
  /** Told about each material that patches its shader without naming the patch (dev diagnostics). */
  onUnkeyedPatch?: (material: THREE.Material) => void
}

const isDrawable = (o: Drawable) => o.isMesh === true || o.isPoints === true || o.isLine === true || o.isSprite === true

/** three's own `materialNeedsLights`, to the letter: these are the materials it re-keys when the census changes. */
function needsLights(m: AnyMaterial): boolean {
  return (
    m.isMeshLambertMaterial === true ||
    m.isMeshToonMaterial === true ||
    m.isMeshPhongMaterial === true ||
    m.isMeshStandardMaterial === true ||
    m.isShadowMaterial === true ||
    (m.isShaderMaterial === true && m.lights === true)
  )
}

/**
 * three draws a transparent two-sided material in two passes, and flips
 * `side` plus `needsUpdate` for each of them EVERY frame. That re-keys it
 * under whatever lights are current, lit or not.
 */
const isTwoPass = (m: THREE.Material) => m.transparent === true && m.side === THREE.DoubleSide && m.forceSinglePass === false

/** The object half of the program key: what kind of thing is being drawn. */
function kindOf(o: Drawable): string {
  const instanced = o.isInstancedMesh === true
  return [
    o.isBatchedMesh === true,
    instanced,
    instanced && o.instanceColor != null,
    instanced && o.morphTexture != null,
    o.isSkinnedMesh === true,
    o.isPoints === true,
    o.isLine === true,
    o.isSprite === true,
  ]
    .map(Number)
    .join('')
}

/**
 * Everything `setProgram` compares before deciding a material needs another
 * program for THIS object. A material drawn by two objects that differ here
 * is re-keyed each time the renderer goes from one to the other — every
 * frame — and so picks up the current light census even when it is unlit.
 */
function flipSignature(o: Drawable, geometry: THREE.BufferGeometry, m: AnyMaterial): string {
  const instanced = o.isInstancedMesh === true
  const color = geometry.attributes.color as { itemSize: number } | undefined
  const morph = geometry.morphAttributes
  const anyMorph = morph.position || morph.normal || morph.color
  return [
    o.isBatchedMesh === true,
    instanced,
    instanced && o.instanceColor != null,
    instanced && o.morphTexture != null,
    o.isSkinnedMesh === true,
    m.vertexColors === true && !!color && color.itemSize === 4,
    !!geometry.attributes.tangent && (!!m.normalMap || (m.anisotropy ?? 0) > 0),
    !!morph.position,
    !!morph.normal,
    !!morph.color,
    anyMorph ? anyMorph.length : 0,
  ]
    .map(Number)
    .join('.')
}

function clipOf(m: THREE.Material, localClipping: boolean): string {
  const planes = m.clippingPlanes
  if (!localClipping || !planes || planes.length === 0) return ''
  return `${planes.length}:${m.clipIntersection ? planes.length : 0}`
}

/** Depth-first over a subtree, skipping anything marked `userData.skipWarmup` together with all it holds. */
function walk(root: THREE.Object3D, visit: (o: THREE.Object3D) => void) {
  if (root.userData.skipWarmup === true) return
  visit(root)
  const children = root.children
  for (let i = 0; i < children.length; i++) walk(children[i], visit)
}

/**
 * Reads the graph(s) and answers: which objects have to be handed to
 * `renderer.compile()`, and under how many light signatures each.
 *
 * Visibility is deliberately ignored. Rain, the night halos, the snow caps,
 * the outside view of the train and every 3D passenger pool start hidden or
 * empty, and their first appearance is exactly the frame that must not link.
 *
 * `everyVariant` is the whole economy of this module. Lit materials need all
 * four signatures. Unlit ones need one — unless three re-keys them by itself,
 * which it does in three cases, each of which would otherwise link a fresh
 * copy of the same shader at the next dusk:
 *   - the material is drawn by objects of different kinds (see flipSignature),
 *   - it is transparent and two-sided (see isTwoPass),
 *   - somebody registered it, because they know it sets `needsUpdate`.
 */
export function collectWarmUnits(roots: Iterable<THREE.Object3D>, options: CollectOptions): WarmUnit[] {
  interface Seen {
    object: Drawable
    geometry: THREE.BufferGeometry
    materials: AnyMaterial[]
  }
  const seen: Seen[] = []
  const flips = new Map<THREE.Material, Set<string>>()
  const visited = new Set<THREE.Object3D>()
  const warned = new Set<THREE.Material>()

  for (const root of roots) {
    walk(root, (o) => {
      // A registered root may also hang in the scene; once is enough.
      if (visited.has(o)) return
      visited.add(o)
      const d = o as Drawable
      if (!isDrawable(d) || !d.geometry || !d.material) return
      const materials = (Array.isArray(d.material) ? d.material : [d.material]) as AnyMaterial[]
      for (const m of materials) {
        let set = flips.get(m)
        if (!set) flips.set(m, (set = new Set()))
        set.add(flipSignature(d, d.geometry, m))
        // A patch without a name still works — three falls back to the patch's
        // own source text as the key — but it is the rule of this codebase
        // that every patch names itself, and here is where it is cheap to check.
        if (
          options.onUnkeyedPatch &&
          !warned.has(m) &&
          Object.hasOwn(m, 'onBeforeCompile') &&
          !Object.hasOwn(m, 'customProgramCacheKey')
        ) {
          warned.add(m)
          options.onUnkeyedPatch(m)
        }
      }
      seen.push({ object: d, geometry: d.geometry, materials })
    })
  }

  const units: WarmUnit[] = []
  const keys = new Set<string>()
  for (const { object, geometry, materials } of seen) {
    const key = `${materials.map((m) => m.uuid).join('+')}|${geometry.id}|${kindOf(object)}`
    if (keys.has(key)) continue
    keys.add(key)
    const clipSource = materials.find((m) => clipOf(m, options.localClipping) !== '') ?? null
    units.push({
      object,
      key,
      everyVariant: materials.some(
        (m) => needsLights(m) || isTwoPass(m) || options.volatile?.has(m) === true || flips.get(m)!.size > 1,
      ),
      clip: clipSource ? clipOf(clipSource, options.localClipping) : '',
      clipSource,
    })
  }
  // Unclipped first, then one run per clipping layout: the primer (see
  // `prime`) costs a draw each time the layout changes, and the sort is stable.
  return units.sort((a, b) => (a.clip < b.clip ? -1 : a.clip > b.clip ? 1 : 0))
}

/** One `compile()` of one unit under one light signature. */
export interface WarmJob {
  /** Index into the variant list; 0 is the primary. */
  readonly variant: number
  readonly unit: WarmUnit
}

/**
 * The compile queue: everything under the primary signature, then the
 * `everyVariant` units under each of the others. The two sets say what an
 * earlier run already did, so a late registration only pays for what is new.
 */
export function planWarmJobs(
  units: readonly WarmUnit[],
  variantCount: number,
  donePrimary: ReadonlySet<string> = new Set(),
  doneEvery: ReadonlySet<string> = new Set(),
): WarmJob[] {
  const jobs: WarmJob[] = []
  for (const unit of units) if (!donePrimary.has(unit.key)) jobs.push({ variant: 0, unit })
  for (let variant = 1; variant < variantCount; variant++) {
    for (const unit of units) if (unit.everyVariant && !doneEvery.has(unit.key)) jobs.push({ variant, unit })
  }
  return jobs
}

// ————————————————————————————————————————————————————————————————
// The driver
// ————————————————————————————————————————————————————————————————

/** The slice of `THREE.WebGLRenderer` this needs — narrow enough that a test can stand in for it. */
export interface WarmRenderer {
  localClippingEnabled: boolean
  shadowMap: { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean }
  info: { programs: readonly unknown[] | null }
  properties: { get(object: unknown): unknown }
  compile(scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene | null): unknown
  render(scene: THREE.Object3D, camera: THREE.Camera): void
  getRenderTarget(): THREE.WebGLRenderTarget | null
  setRenderTarget(target: THREE.WebGLRenderTarget | null): void
  getScissor(target: THREE.Vector4): THREE.Vector4
  setScissor(x: THREE.Vector4 | number, y?: number, width?: number, height?: number): void
  getScissorTest(): boolean
  setScissorTest(enable: boolean): void
  initTexture(texture: THREE.Texture): void
  getContext(): WarmContext
}

/** The WebGL2 calls used directly. All optional except the first, so a test double (or a context without sync objects) simply skips the fence. */
export interface WarmContext {
  isContextLost(): boolean
  fenceSync?(condition: number, flags: number): WebGLSync | null
  clientWaitSync?(sync: WebGLSync, flags: number, timeout: number): number
  deleteSync?(sync: WebGLSync | null): void
  flush?(): void
}

// WebGL2 constants, spelled out so nothing here needs a context to read them.
const SYNC_GPU_COMMANDS_COMPLETE = 0x9117
const TIMEOUT_EXPIRED = 0x911b

/** three's WebGLProgram wrapper, as far as this module looks into it. `isReady` is real but absent from the typings. */
interface LinkedProgram {
  id?: number
  type?: string
  name?: string
  isReady?: () => boolean
  getUniforms(): unknown
}

export interface WarmupOptions {
  renderer: WarmRenderer
  scene: THREE.Scene
  camera: THREE.Camera
  /** The sun: its `castShadow` is one of the two flags. */
  sun: THREE.DirectionalLight
  /** The headlight: its `visible` is the other. */
  headlight: THREE.Light
  /**
   * Textures to put on the GPU during the warm-up. A function, called from
   * inside a slice, because producing them can be the expensive part (the
   * rainy-day sheet is a canvas bake).
   */
  textures?: () => Iterable<THREE.Texture | null | undefined>
  /** True while the game loop is spinning; the driver then takes smaller bites, further apart. */
  busy?: () => boolean
  /** The light signatures this build can reach. Defaults to all four; see `lightVariants`. */
  signatures?: readonly LightVariant[]
  /** `false` skips everything and resolves at once. Defaults to the `?warmup` flag. */
  enabled?: boolean
  /** Test seams. */
  schedule?: (fn: () => void, delayMs: number) => void
  now?: () => number
}

export interface WarmupReport {
  /** Why nothing ran, or `false` when it did. */
  skipped: false | 'flag' | 'context-lost'
  /** Wall-clock time from the call to `ready`. */
  ms: number
  /** Main-thread time actually spent inside slices — what the start screen paid. */
  busyMs: number
  /** The longest single slice: the worst the UI was ever kept waiting. */
  longestSliceMs: number
  /** Which phase that slice belonged to — the constant to tune is the one that owns it. */
  longestSlicePhase: WarmupProgress['phase']
  /** Main-thread time per phase. */
  phaseMs: Partial<Record<WarmupProgress['phase'], number>>
  slices: number
  /** Distinct (material, geometry, kind) triples found. */
  units: number
  /** How many of those needed every light signature. */
  unitsEveryVariant: number
  programsBefore: number
  programsAfter: number
  /** Shadow-pass depth programs linked by the verification passes. Expected, and small. */
  depthPrograms: number
  /**
   * Programs of any OTHER kind that only appeared in the verification passes.
   * Zero when step 1 predicted every key three would really use; anything
   * else names a gap in that prediction (it was still linked here, in time).
   */
  missedByCompile: string[]
  textures: number
  /** The light signatures, primary first. */
  variants: string[]
  error?: string
}

export interface WarmupProgress {
  phase: 'idle' | 'compile' | 'link' | 'verify' | 'textures' | 'done'
  /** Steps finished and steps known, for a loading bar. `total` can still grow a little while `phase` is 'compile'. */
  done: number
  total: number
}

// A zero-delay yield goes through a MessageChannel, not `setTimeout(0)`.
// Timers are clamped to 4 ms once they nest, which is a third of a slice
// thrown away between every two slices — and in a hidden tab they are held to
// one per second, which would stretch twenty slices into twenty seconds for
// exactly the automation that loads the game in the background. A posted
// message is a plain macrotask: input and paint still get their turn before
// it.
let yieldPort: MessagePort | null = null
const yieldQueue: (() => void)[] = []

function yieldThread(fn: () => void, delayMs: number) {
  if (delayMs > 0 || typeof MessageChannel === 'undefined') {
    setTimeout(fn, delayMs)
    return
  }
  if (!yieldPort) {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => yieldQueue.shift()?.()
    yieldPort = channel.port2
  }
  yieldQueue.push(fn)
  yieldPort.postMessage(0)
}

/** An Object3D whose "subtree" is whatever list it is handed: lets `compile()` take one slice of the scene without re-parenting anything. */
class WarmBatch extends THREE.Object3D {
  items: THREE.Object3D[] = []
  override traverse(callback: (object: THREE.Object3D) => void) {
    for (let i = 0; i < this.items.length; i++) callback(this.items[i])
  }
  // `compile()` looks for extra lights in here. There are none.
  override traverseVisible() {}
}

const emptyReport = (): WarmupReport => ({
  skipped: false,
  ms: 0,
  busyMs: 0,
  longestSliceMs: 0,
  longestSlicePhase: 'idle',
  phaseMs: {},
  slices: 0,
  units: 0,
  unitsEveryVariant: 0,
  programsBefore: 0,
  programsAfter: 0,
  depthPrograms: 0,
  missedByCompile: [],
  textures: 0,
  variants: [],
})

export class Warmup {
  /** Resolves once, when the first full run has finished. Never rejects. */
  readonly ready: Promise<WarmupReport>
  private resolveReady!: (report: WarmupReport) => void

  private readonly volatile = new Set<THREE.Material>()
  /** Registered since the last run: whatever was compiled for these may be out of date. */
  private readonly stale = new Set<THREE.Material>()
  private readonly extraRoots = new Set<THREE.Object3D>()
  private readonly lateTextures = new Set<THREE.Texture>()

  private o: WarmupOptions | null = null
  /** False under `?warmup=off`: then nothing runs, late registrations included. */
  private enabled = true
  private variants: LightVariant[] = []
  private running = false
  /** A registration arrived while a run was in flight (or after the last one): go round again. */
  private dirty = false
  private readonly donePrimary = new Set<string>()
  private readonly doneEvery = new Set<string>()
  private readonly uploaded = new WeakSet<THREE.Texture>()
  private readonly finalized = new WeakSet<object>()
  private readonly report = emptyReport()
  private readonly state: WarmupProgress = { phase: 'idle', done: 0, total: 0 }
  /** Program ids alive when `ready` resolved — the baseline `__programs()` measures growth against. */
  private baseline: Set<number> | null = null

  private readonly batch = new WarmBatch()
  /** Objects per `compile()` call right now — see MAX_CHUNK. */
  private chunk = 1
  // The clipping primer (see `prime`). Built on first use, dropped after each run.
  private primerScene: THREE.Scene | null = null
  private primerMesh: THREE.Mesh | null = null
  private primerCamera: THREE.Camera | null = null
  private primerTarget: THREE.WebGLRenderTarget | null = null
  private readonly primerMaterials = new Map<string, THREE.Material>()
  /** Stand-ins for a caster's `map` / `alphaMap` during the verification shadow passes. */
  private placeholders: [THREE.DataTexture, THREE.DataTexture] | null = null

  constructor() {
    this.ready = new Promise((resolve) => (this.resolveReady = resolve))
  }

  // ── Registration ──────────────────────────────────────────────────────────

  /**
   * Keeps every light signature of `material` linked, lit or not.
   *
   * For a material three will re-key at runtime: anything whose code sets
   * `needsUpdate`, or replaces `onBeforeCompile` after the first draw. `host`
   * is the object it is drawn with, when that object is not in the scene
   * graph; without it the material is looked up on the objects that are.
   *
   * Registering one that was already warmed compiles it AGAIN: that is the
   * call to make right after patching a shader on a live material, so the
   * patched programs exist before the next frame needs them.
   */
  registerMaterial(material: THREE.Material, host?: THREE.Object3D) {
    this.volatile.add(material)
    this.stale.add(material)
    if (host) this.extraRoots.add(host)
    this.touch()
  }

  /** Warms everything drawable under `root`, whether or not it is attached to the scene — for meshes kept detached until a LOD switch wants them. */
  registerObject(root: THREE.Object3D) {
    this.extraRoots.add(root)
    this.touch()
  }

  /** Uploads `texture` during the warm-up instead of on the frame that first shows it. */
  registerTexture(texture: THREE.Texture) {
    this.lateTextures.add(texture)
    this.touch()
  }

  /** A registration after `start()` schedules a top-up; before it, the first run simply finds it. */
  private touch() {
    if (!this.o || !this.enabled) return
    this.dirty = true
    if (!this.running) void this.run(false)
  }

  // ── Entry point ───────────────────────────────────────────────────────────

  /**
   * Call ONCE, as the last thing the game's constructor does: after every
   * builder has added its objects and after the start-screen frame exists.
   * Returns at once; the work happens in slices from the next timer on.
   */
  start(options: WarmupOptions): Promise<WarmupReport> {
    if (this.o) return this.ready
    this.o = options
    // Read NOW, synchronously: this is the signature the start-screen frame
    // was just drawn under, and by the first slice the game may have moved on.
    this.variants = lightVariants(this.readFlags(), options.signatures)
    this.report.variants = this.variants.map(variantName)
    this.report.programsBefore = this.programs().length
    // Whatever exists already was linked AND used by the start-screen frame.
    for (const program of this.programs()) this.finalized.add(program)
    this.installDevCounter()
    this.enabled = options.enabled ?? GFX.warmup
    if (!this.enabled) {
      this.finish('flag', this.clock())
      return this.ready
    }
    void this.run(true)
    return this.ready
  }

  progress(): Readonly<WarmupProgress> {
    return this.state
  }

  // ── Plumbing ──────────────────────────────────────────────────────────────

  private clock(): number {
    return this.o?.now ? this.o.now() : performance.now()
  }

  /**
   * True in a hidden tab. Nobody is watching one, and the browser holds its
   * timers to one a second — so every timed wait below would cost a second
   * of wall clock to protect a screen that is not being shown. There the
   * driver stops waiting: zero-delay yields, and links taken synchronously.
   * It is what keeps a background automation load at half a second instead
   * of five.
   */
  private unwatched(): boolean {
    return typeof document !== 'undefined' && document.hidden === true
  }

  private pause(ms: number): Promise<void> {
    const schedule = this.o?.schedule ?? yieldThread
    return new Promise((resolve) => schedule(resolve, this.unwatched() ? 0 : ms))
  }

  private isBusy(): boolean {
    return this.o?.busy?.() === true
  }

  private gap(): number {
    return this.isBusy() ? BUSY_GAP_MS : IDLE_GAP_MS
  }

  private budget(): number {
    return this.isBusy() ? BUSY_SLICE_MS : IDLE_SLICE_MS
  }

  private programs(): LinkedProgram[] {
    return (this.o?.renderer.info.programs ?? []) as LinkedProgram[]
  }

  private lost(): boolean {
    return this.o!.renderer.getContext().isContextLost()
  }

  /**
   * Runs one bite of work and books it. Under a recording PerfLog the bite is
   * also tagged, so a hitch that lands on a slice says `warmup` instead of
   * joining the stalls the log has nothing to pin on.
   */
  private slice<T>(fn: () => T): T {
    const t0 = this.clock()
    try {
      return perfTime('warmup', fn)
    } finally {
      const ms = this.clock() - t0
      const phase = this.state.phase
      this.report.busyMs += ms
      this.report.phaseMs[phase] = (this.report.phaseMs[phase] ?? 0) + ms
      if (ms > this.report.longestSliceMs) {
        this.report.longestSliceMs = ms
        this.report.longestSlicePhase = phase
      }
      this.report.slices++
    }
  }

  private readFlags(): LightVariant {
    return { headlight: this.o!.headlight.visible, sunShadow: this.o!.sun.castShadow }
  }

  private applyFlags(v: LightVariant) {
    this.o!.headlight.visible = v.headlight
    this.o!.sun.castShadow = v.sunShadow
  }

  // ── The run ───────────────────────────────────────────────────────────────

  private async run(initial: boolean) {
    const o = this.o!
    const startedAt = this.clock()
    let outcome: WarmupReport['skipped'] = false
    // True for the first lap of the first run only; a registration that lands
    // mid-run sends the loop round again as a top-up.
    let first = initial
    this.running = true
    // Set before the first pause: whoever just registered something must be
    // able to see, synchronously, that the work is no longer done.
    this.state.phase = 'compile'
    try {
      do {
        this.dirty = false
        await this.pause(first ? FIRST_SLICE_DELAY_MS : this.gap())
        if (this.lost()) {
          outcome = 'context-lost'
          break
        }

        // 1. COMPILE ─────────────────────────────────────────────────────────
        this.state.phase = 'compile'
        const units = this.slice(() =>
          collectWarmUnits([o.scene, ...this.extraRoots], {
            localClipping: o.renderer.localClippingEnabled,
            volatile: this.volatile,
            onUnkeyedPatch: import.meta.env?.DEV
              ? (m) => console.warn(`[warmup] ${m.type} "${m.name}" patches its shader in onBeforeCompile without a customProgramCacheKey.`)
              : undefined,
          }),
        )
        this.forget(units)
        const jobs = planWarmJobs(units, this.variants.length, this.donePrimary, this.doneEvery)
        if (first) {
          this.report.units = units.length
          this.report.unitsEveryVariant = units.filter((u) => u.everyVariant).length
        }
        this.state.total += jobs.length + (first ? this.variants.length : 0)
        let cursor = 0
        while (cursor < jobs.length && !this.lost()) {
          const from = cursor
          cursor = this.slice(() => this.compileSome(jobs, from))
          this.state.done += cursor - from
          await this.pause(this.gap())
        }
        for (const unit of units) {
          this.donePrimary.add(unit.key)
          if (unit.everyVariant) this.doneEvery.add(unit.key)
        }

        // 4. TEXTURES — moved up: the driver is linking on its own threads
        // right now, and this is main-thread work that would only wait.
        this.state.phase = 'textures'
        await this.uploadTextures()

        // 2. LINK ────────────────────────────────────────────────────────────
        this.state.phase = 'link'
        await this.settleLinks()

        // 3. VERIFY — once. A top-up adds materials, not light signatures, and
        // a real render per late registration would be a hitch of its own.
        if (first && !this.lost()) {
          this.state.phase = 'verify'
          await this.verify()
          await this.settleLinks()
        }
        first = false
      } while (this.dirty)
    } catch (e) {
      // Whatever went wrong, the game runs without a warm-up: it links on
      // first draw, as it did before this module existed.
      this.report.error = e instanceof Error ? e.message : String(e)
      if (import.meta.env?.DEV) console.error('[warmup]', e)
    } finally {
      this.dropPrimer()
      this.running = false
    }
    // Lost half-way is still lost: say so, rather than report a clean run
    // that linked a third of the shaders.
    if (outcome === false && this.lost()) outcome = 'context-lost'
    if (initial) this.finish(outcome, startedAt)
    else this.state.phase = 'done'
  }

  /**
   * Takes the units of freshly registered materials off the done lists, so
   * the plan compiles them again — and says so when a registered material is
   * on no object at all, which means it was registered without its host.
   */
  private forget(units: readonly WarmUnit[]) {
    if (this.stale.size === 0) return
    const found = new Set<THREE.Material>()
    for (const unit of units) {
      const material = (unit.object as Drawable).material
      for (const m of Array.isArray(material) ? material : material ? [material] : []) {
        if (!this.stale.has(m)) continue
        found.add(m)
        this.donePrimary.delete(unit.key)
        this.doneEvery.delete(unit.key)
      }
    }
    if (import.meta.env?.DEV) {
      for (const m of this.stale) {
        if (!found.has(m)) console.warn(`[warmup] ${m.type} "${m.name}" was registered but no object uses it — pass the object it is drawn with as \`host\`.`)
      }
    }
    this.stale.clear()
  }

  private finish(outcome: WarmupReport['skipped'], startedAt: number) {
    const report = this.report
    report.skipped = outcome
    report.ms = this.clock() - startedAt
    report.programsAfter = this.programs().length
    this.state.phase = 'done'
    this.state.done = this.state.total
    this.baseline = new Set(this.programs().map((p) => p.id ?? -1))
    if (import.meta.env?.DEV && typeof document !== 'undefined') {
      // Same reason as `data-art021`: automation often runs in an isolated JS
      // world where the console handles are out of reach, but the DOM is not.
      document.documentElement.dataset.warmup = JSON.stringify(report)
      console.info(`[warmup] ${JSON.stringify(report)}`)
    }
    this.resolveReady(report)
  }

  // ── 1. Compile ────────────────────────────────────────────────────────────

  /**
   * Hands jobs to `renderer.compile()` until the slice's budget is spent, and
   * returns the new cursor. At least one call always happens, so a slice
   * cannot fail to make progress however slow a single program is.
   */
  private compileSome(jobs: readonly WarmJob[], from: number): number {
    const o = this.o!
    const real = this.readFlags()
    const budget = this.budget()
    // With no clipped material in the queue three's clipping state is 0 by
    // construction, and the primer (plus its two throwaway programs) is skipped.
    const needsPrimer = jobs.some((j) => j.unit.clip !== '')
    // Unknown at the start of every slice: a game frame may have run since.
    let primed: string | null = null
    let cursor = from
    const t0 = this.clock()
    try {
      while (cursor < jobs.length) {
        const head = jobs[cursor]
        const first = cursor
        this.batch.items.length = 0
        while (
          cursor < jobs.length &&
          this.batch.items.length < this.chunk &&
          jobs[cursor].variant === head.variant &&
          jobs[cursor].unit.clip === head.unit.clip
        ) {
          this.batch.items.push(jobs[cursor].unit.object)
          cursor++
        }
        this.applyFlags(this.variants[head.variant])
        if (needsPrimer && primed !== head.unit.clip) {
          this.prime(head.unit)
          primed = head.unit.clip
        }
        // `compile(batch, camera, scene)`: the programs of `batch`, under the
        // lights, fog and environment of `scene`.
        const callStart = this.clock()
        const programsBefore = this.programs().length
        o.renderer.compile(this.batch, o.camera, o.scene)
        this.drain(programsBefore)
        for (let i = first; i < cursor; i++) if (!jobs[i].unit.everyVariant) this.adopt(jobs[i].unit)
        const now = this.clock()
        const took = now - callStart
        if (took > budget / 2) this.chunk = 1
        else if (took < budget / 8) this.chunk = Math.min(MAX_CHUNK, this.chunk * 2)
        if (now - t0 >= budget) break
      }
    } finally {
      this.batch.items.length = 0
      this.applyFlags(real)
    }
    return cursor
  }

  /**
   * Finalizes whichever of the programs just created is ALREADY linked.
   *
   * With KHR_parallel_shader_compile that is normally none of them: the
   * driver links on its own threads, `isReady()` answers "not yet" without
   * blocking, and they are picked up later by `settleLinks`. Without the
   * extension three reports every program ready at once and `getUniforms()`
   * IS the synchronous link — so taking it here, inside the loop that checks
   * the budget, is what keeps that path to one call's worth of links per
   * check instead of ninety-six of them behind the first question asked.
   */
  private drain(from: number) {
    const programs = this.programs()
    for (let i = from; i < programs.length; i++) {
      const program = programs[i]
      if (this.finalized.has(program)) continue
      if (program.isReady && !program.isReady()) continue
      program.getUniforms()
      this.finalized.add(program)
    }
  }

  /**
   * Makes the first REAL draw of a single-signature material reuse the
   * program that was just compiled for it.
   *
   * three stamps a material as "seen at this version" when it draws with it,
   * not when it compiles it. So the first draw after `compile()` asks for the
   * program again, under whatever lights are current by then. A lit material
   * finds one of its four. An unlit one was compiled once, under the primary
   * signature, and would link a second copy of the very same shader under
   * the new key — measured as +5 programs over the first noon lap, one per
   * unlit station material. Writing the stamp `setProgram` would have written
   * closes that.
   *
   * `__version` is three's own field. If a release renames it this turns
   * into a no-op and those duplicates come back; nothing else depends on it.
   */
  private adopt(unit: WarmUnit) {
    const material = (unit.object as Drawable).material
    if (!material) return
    const properties = this.o!.renderer.properties
    for (const m of Array.isArray(material) ? material : [material]) {
      const p = properties.get(m) as { __version?: number; currentProgram?: unknown }
      if (p.__version === undefined && p.currentProgram !== undefined) p.__version = m.version
    }
  }

  /**
   * Leaves three's clipping state as the REAL render will have it when it
   * reaches this unit's material.
   *
   * `numClippingPlanes` is part of the program key, but `compile()` never
   * sets it: it reads whatever `WebGLClipping` was left holding by the last
   * material drawn. Compiled as-is, the ground (four planes, the hole over
   * the trench) would get a program for zero planes that nothing ever uses,
   * and link its real one on the first frame anyway.
   *
   * The only thing that moves that state is drawing a material. So: draw one
   * throwaway triangle, into a 1×1 target that is not the canvas, with a
   * material carrying the same planes. This leans on three's internals — the
   * verification passes are there to catch the day it stops being true, and
   * `missedByCompile` is where it would show.
   */
  private prime(unit: WarmUnit) {
    const o = this.o!
    if (!this.primerScene) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
      this.primerMesh = new THREE.Mesh(geometry)
      this.primerMesh.frustumCulled = false
      this.primerScene = new THREE.Scene()
      this.primerScene.add(this.primerMesh)
      this.primerCamera = new THREE.Camera()
      this.primerTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
    }
    let material = this.primerMaterials.get(unit.clip)
    if (!material) {
      material = new THREE.MeshBasicMaterial()
      if (unit.clipSource) {
        material.clippingPlanes = unit.clipSource.clippingPlanes
        material.clipIntersection = unit.clipSource.clipIntersection
      }
      this.primerMaterials.set(unit.clip, material)
    }
    this.primerMesh!.material = material
    const previous = o.renderer.getRenderTarget()
    o.renderer.setRenderTarget(this.primerTarget)
    o.renderer.render(this.primerScene, this.primerCamera!)
    o.renderer.setRenderTarget(previous)
  }

  /** Disposing the primer's materials releases their programs, so they never count against the budget. */
  private dropPrimer() {
    for (const m of this.primerMaterials.values()) m.dispose()
    this.primerMaterials.clear()
    this.primerMesh?.geometry.dispose()
    this.primerTarget?.dispose()
    this.primerScene = this.primerMesh = this.primerCamera = this.primerTarget = null
    if (this.placeholders) for (const t of this.placeholders) t.dispose()
    this.placeholders = null
  }

  // ── 2. Link ───────────────────────────────────────────────────────────────

  /**
   * Waits for the driver to finish linking, then takes each program's
   * first-use cost here.
   *
   * `compile()` only SUBMITS shaders. The first draw with a program still has
   * to read back its link status and enumerate every uniform and attribute
   * (`WebGLProgram.getUniforms`), and that blocks until the link is done. With
   * KHR_parallel_shader_compile `isReady()` answers without blocking, so the
   * wait costs nothing; without it `isReady()` is always true and each
   * `getUniforms()` is a synchronous link — which the budget check then
   * spreads at one per slice.
   */
  private async settleLinks() {
    await this.gpuIdle()
    const deadline = this.clock() + LINK_PATIENCE_MS
    while (!this.lost()) {
      // Past the patience limit — or in a hidden tab, where every poll costs a
      // second — stop asking the driver and take what is left synchronously;
      // the budget check in finalizeSome still spreads it over slices.
      const force = this.unwatched() || this.clock() >= deadline
      const settled = this.slice(() => this.finalizeSome(force))
      if (settled) break
      await this.pause(Math.max(LINK_POLL_MS, this.gap()))
    }
  }

  /**
   * Resolves once the GPU process has worked through everything submitted so
   * far — without ever blocking on it.
   *
   * Uploads and compiles are queued, and the queue is worked off in another
   * process. The first call that needs an ANSWER back (a link status, a
   * uniform location) then waits for whatever is ahead of it. Measured on an
   * M2: the rainy-day sheet — a 768×1728 canvas that is only really
   * rasterized when it is uploaded — kept the next such call waiting 185 ms,
   * in a phase that looked free. On a phone that is the frozen start screen
   * this module exists to avoid.
   *
   * A fence is the one question that can be asked without waiting for the
   * answer: `clientWaitSync` with a zero timeout only reports. So the wait
   * happens here, in timers, with the thread free.
   */
  private async gpuIdle() {
    const gl = this.o!.renderer.getContext()
    if (!gl.fenceSync || !gl.clientWaitSync || !gl.deleteSync || !gl.flush) return
    const sync = gl.fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!sync) return
    // Without the flush the fence itself can sit unsent in the command buffer.
    gl.flush()
    const deadline = this.clock() + LINK_PATIENCE_MS
    try {
      do {
        if (this.unwatched()) return
        await this.pause(LINK_POLL_MS)
        if (this.lost()) return
      } while (gl.clientWaitSync(sync, 0, 0) === TIMEOUT_EXPIRED && this.clock() < deadline)
    } finally {
      gl.deleteSync(sync)
    }
  }

  /** Returns true when every program alive has been finalized. */
  private finalizeSome(force: boolean): boolean {
    const budget = this.budget()
    const t0 = this.clock()
    let waiting = 0
    for (const program of this.programs()) {
      if (this.finalized.has(program)) continue
      if (!force && program.isReady && !program.isReady()) {
        waiting++
        continue
      }
      program.getUniforms()
      this.finalized.add(program)
      if (this.clock() - t0 >= budget) return false
    }
    return waiting === 0
  }

  // ── 3. Verify ─────────────────────────────────────────────────────────────

  private async verify() {
    const pairs = verificationPairs(this.variants)
    const before = new Set(this.programs())
    let next = 0
    while (next < pairs.length && !this.lost()) {
      const from = next
      next = this.slice(() => this.verifySome(pairs, from))
      this.state.done += next - from
      await this.pause(this.gap())
    }
    for (const program of this.programs()) {
      if (before.has(program)) continue
      // Used by a real render, so three has already finalized it.
      this.finalized.add(program)
      if (program.type === 'MeshDepthMaterial' || program.type === 'MeshDistanceMaterial') this.report.depthPrograms++
      else this.report.missedByCompile.push(`${program.type ?? '?'}${program.name ? ` "${program.name}"` : ''}`)
    }
    if (import.meta.env?.DEV && this.report.missedByCompile.length) {
      console.warn(
        `[warmup] ${this.report.missedByCompile.length} program(s) were only linked by the verification passes — ` +
          `compile() did not predict their key: ${this.report.missedByCompile.join(', ')}`,
      )
    }
  }

  /**
   * Renders verification pairs for real until the budget is spent (always at
   * least one whole pair), then repairs the canvas.
   *
   * For the length of this call the scene is not the game's scene:
   *   - the scissor is one pixel, so the main pass shades nothing;
   *   - everything hidden is shown, so the rain, the halos, the snow and the
   *     outside train put their buffers and textures on the GPU now, and
   *     their casters go through the shadow pass;
   *   - the sun's shadow box covers the whole ring, for the same reason;
   *   - every caster re-keys the depth material as it is drawn (see `hook`).
   * All of it is undone before the last line, which is a plain render of the
   * real state: with `preserveDrawingBuffer` off, a canvas that was drawn to
   * and not finished would be presented as that one pixel on black.
   */
  private verifySome(pairs: readonly [LightVariant, LightVariant | null][], from: number): number {
    const o = this.o!
    const real = this.readFlags()
    const budget = this.budget()
    const shadows = o.renderer.shadowMap.enabled
    const undo = this.disguise(shadows)
    let next = from
    const t0 = this.clock()
    try {
      do {
        const [leave, cast] = pairs[next++]
        this.applyFlags(leave)
        o.renderer.render(o.scene, o.camera)
        // Without a shadow pass there are no depth programs to reach, and
        // the second render would only repeat a signature already verified.
        if (shadows && cast) {
          this.applyFlags(cast)
          o.renderer.render(o.scene, o.camera)
        }
      } while (next < pairs.length && this.clock() - t0 < budget)
    } finally {
      for (let i = undo.length - 1; i >= 0; i--) undo[i]()
      this.applyFlags(real)
      o.renderer.render(o.scene, o.camera)
    }
    return next
  }

  /** Dresses the scene for the verification passes. Returns the steps that undo it, to be run in reverse. */
  private disguise(shadows: boolean): (() => void)[] {
    const o = this.o!
    const r = o.renderer
    const undo: (() => void)[] = []

    const scissor = r.getScissor(new THREE.Vector4())
    const scissorTest = r.getScissorTest()
    r.setScissor(0, 0, 1, 1)
    r.setScissorTest(true)
    undo.push(() => {
      r.setScissor(scissor)
      r.setScissorTest(scissorTest)
    })

    if (shadows) {
      const shadow = o.sun.shadow
      const cam = shadow.camera
      const box = { left: cam.left, right: cam.right, top: cam.top, bottom: cam.bottom, near: cam.near, far: cam.far }
      cam.left = cam.bottom = cam.near = -SHADOW_REACH
      cam.right = cam.top = cam.far = SHADOW_REACH
      cam.updateProjectionMatrix()
      // A shadow cadence (`autoUpdate` off, refreshed every N frames) would
      // skip the very pass this is here to run — and afterwards would keep
      // showing the garbage it rendered until its next scheduled refresh.
      const mapAuto = r.shadowMap.autoUpdate
      const lightAuto = shadow.autoUpdate
      r.shadowMap.autoUpdate = true
      shadow.autoUpdate = true
      undo.push(() => {
        Object.assign(cam, box)
        cam.updateProjectionMatrix()
        r.shadowMap.autoUpdate = mapAuto
        shadow.autoUpdate = lightAuto
        if (!mapAuto) r.shadowMap.needsUpdate = true
        if (!lightAuto) shadow.needsUpdate = true
      })
    }

    const localClipping = r.localClippingEnabled
    walk(o.scene, (object) => {
      const d = object as Drawable
      // Lights are the experiment itself; their flags are set per render.
      if (d.isLight === true) return
      if (!d.visible) {
        d.visible = true
        undo.push(() => (d.visible = false))
      }
      if (!isDrawable(d) || !d.material) return
      const caster = shadows && d.castShadow && d.isSprite !== true
      if (caster) this.hook(d, undo)
      if (!d.frustumCulled) return
      // An empty pool is culled by its empty bounds and would never reach the
      // shadow pass; a clipped material must reach the MAIN pass, which is the
      // only place its real key is computed.
      const materials = Array.isArray(d.material) ? d.material : [d.material]
      if ((caster && d.isInstancedMesh === true && d.count === 0) || materials.some((m) => clipOf(m, localClipping) !== '')) {
        d.frustumCulled = false
        undo.push(() => (d.frustumCulled = true))
      }
    })
    return undo
  }

  /**
   * Makes one caster re-key the shadow pass's depth material as it is drawn.
   *
   * three shares ONE depth material between all casters and only asks for a
   * new program when two consecutive casters differ in kind (instanced or
   * not, instance colours or not). The key it then computes reads the fields
   * it has just copied from that caster's own material — `map`, `alphaTest`,
   * `side`. So the set of depth programs that exists depends on which casters
   * happen to follow which, and a station coming into the shadow box mid-ride
   * can produce an order nobody has seen. Bumping the depth material's
   * version before every caster makes each one ask under its own key, which
   * is the superset of anything any order can produce.
   *
   * The caster's textures are swapped for 1×1 stand-ins while it is drawn:
   * the key only cares THAT there is a map, and without this the shadow pass
   * would upload, at load, the map of every caster on the ring — textures
   * that today arrive one station at a time, and that the plan wants on
   * demand.
   */
  private hook(object: Drawable, undo: (() => void)[]) {
    if (!this.placeholders) {
      const make = () => {
        const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
        t.needsUpdate = true
        return t
      }
      this.placeholders = [make(), make()]
    }
    const [mapStandIn, alphaStandIn] = this.placeholders
    const hadBefore = Object.hasOwn(object, 'onBeforeShadow')
    const hadAfter = Object.hasOwn(object, 'onAfterShadow')
    const before = object.onBeforeShadow
    const after = object.onAfterShadow
    let map: THREE.Texture | null = null
    let alphaMap: THREE.Texture | null = null
    object.onBeforeShadow = function (renderer, scene, camera, shadowCamera, geometry, depthMaterial, group) {
      before.call(this, renderer, scene, camera, shadowCamera, geometry, depthMaterial, group)
      const dm = depthMaterial as AnyMaterial
      dm.needsUpdate = true
      map = dm.map ?? null
      alphaMap = dm.alphaMap ?? null
      if (map) {
        mapStandIn.channel = map.channel
        dm.map = mapStandIn
      }
      if (alphaMap) {
        alphaStandIn.channel = alphaMap.channel
        dm.alphaMap = alphaStandIn
      }
    }
    object.onAfterShadow = function (renderer, scene, camera, shadowCamera, geometry, depthMaterial, group) {
      const dm = depthMaterial as AnyMaterial
      if (map) dm.map = map
      if (alphaMap) dm.alphaMap = alphaMap
      after.call(this, renderer, scene, camera, shadowCamera, geometry, depthMaterial, group)
    }
    undo.push(() => {
      const own = object as { onBeforeShadow?: unknown; onAfterShadow?: unknown }
      if (hadBefore) object.onBeforeShadow = before
      else delete own.onBeforeShadow
      if (hadAfter) object.onAfterShadow = after
      else delete own.onAfterShadow
    })
  }

  // ── 4. Textures ───────────────────────────────────────────────────────────

  /** One texture per slice: an upload cannot be split, so the slice is as small as it can be made. */
  private async uploadTextures() {
    const o = this.o!
    const pending: THREE.Texture[] = []
    // Producing them is a slice of its own — it may be a canvas bake.
    this.slice(() => {
      for (const t of o.textures?.() ?? []) if (t && !this.uploaded.has(t)) pending.push(t)
      for (const t of this.lateTextures) if (!this.uploaded.has(t)) pending.push(t)
    })
    this.state.total += pending.length
    for (const texture of pending) {
      await this.pause(this.gap())
      if (this.lost()) return
      this.slice(() => o.renderer.initTexture(texture))
      this.uploaded.add(texture)
      this.report.textures++
      this.state.done++
    }
  }

  // ── Dev instrument ────────────────────────────────────────────────────────

  /**
   * `window.__programs()` — how many programs are linked, by material type,
   * and how many appeared AFTER the warm-up declared itself done. That last
   * number is the acceptance test of this module: it has to stay 0 through
   * noon → tunnel → rain → dusk → winter. When it does not, `grownSinceReady`
   * names what was linked late.
   */
  private installDevCounter() {
    if (!import.meta.env?.DEV || typeof window === 'undefined') return
    ;(window as unknown as Record<string, unknown>).__programs = () => {
      const programs = this.programs()
      const byType: Record<string, number> = {}
      for (const p of programs) byType[p.type ?? '?'] = (byType[p.type ?? '?'] ?? 0) + 1
      const late = this.baseline ? programs.filter((p) => !this.baseline!.has(p.id ?? -1)) : []
      const out = {
        total: programs.length,
        atReady: this.baseline ? this.report.programsAfter : null,
        grown: this.baseline ? late.length : null,
        grownSinceReady: late.map((p) => `${p.type ?? '?'}${p.name ? ` "${p.name}"` : ''}`),
        byType,
        phase: this.state.phase,
        warmup: this.report,
      }
      document.documentElement.dataset.programs = JSON.stringify(out)
      return out
    }
  }
}

// ————————————————————————————————————————————————————————————————
// The one the game uses. A module-level instance because registration has to
// work from any builder's constructor, long before Game has a renderer to
// hand around — and `warmupReady` has to be importable by a loading screen
// that knows nothing about Game either.
// ————————————————————————————————————————————————————————————————

const shared = new Warmup()

/** Resolves when every program and texture is in place. Never rejects; resolves at once under `?warmup=off`. */
export const warmupReady: Promise<WarmupReport> = shared.ready

export function startWarmup(options: WarmupOptions): Promise<WarmupReport> {
  return shared.start(options)
}

export function registerWarmupMaterial(material: THREE.Material, host?: THREE.Object3D) {
  shared.registerMaterial(material, host)
}

export function registerWarmupObject(root: THREE.Object3D) {
  shared.registerObject(root)
}

export function registerWarmupTexture(texture: THREE.Texture) {
  shared.registerTexture(texture)
}

export function warmupProgress(): Readonly<WarmupProgress> {
  return shared.progress()
}
