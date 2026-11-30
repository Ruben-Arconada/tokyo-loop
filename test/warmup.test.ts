import * as THREE from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ALL_LIGHT_VARIANTS,
  Warmup,
  collectWarmUnits,
  lightVariants,
  planWarmJobs,
  variantName,
  verificationPairs,
  type LightVariant,
  type WarmContext,
  type WarmRenderer,
} from '../src/game/warmup.ts'

// ————————————————————————————————————————————————————————————————
// The program warm-up, tested without a GPU.
//
// What it promises is that the ride never links a shader: not at dusk, not at
// the tunnel mouth, not when a station first comes into view. Whether it
// keeps that promise depends entirely on predicting which program KEYS three
// will ask for — and three's rules for that are where every bug of this
// module lived while it was written. So the driver is run here against a
// model of those rules, small enough to read:
//
//   1. Every program key contains the light census, lit material or not.
//   2. Only LIT materials are re-keyed when the census changes.
//   3. A material is also re-keyed the first time it is really drawn
//      (`compile()` does not stamp it), when its `version` moves, and when
//      the object drawing it is of a different kind than the last one.
//   4. `compile()` keys with the clipping state the LAST DRAWN material left.
//   5. The shadow pass shares one depth material, keys it with the census of
//      the PREVIOUS render, and re-keys it only on a change of caster kind —
//      reading that caster's own `map`.
//   6. A transparent two-sided material is re-keyed twice every frame.
//
// The control test at the bottom runs the same ride with the warm-up switched
// off and demands that the model DOES link mid-ride. Without it, a model too
// forgiving to link anything would turn every assertion here green.
// ————————————————————————————————————————————————————————————————

interface ModelProgram {
  id: number
  type: string
  cacheKey: string
  used: boolean
  isReady(): boolean
  getUniforms(): unknown
}

interface MaterialProps {
  __version?: number
  currentProgram?: ModelProgram
  programs?: Map<string, ModelProgram>
  lights?: string
  kind?: string
  clip?: string
}

type Drawable = THREE.Object3D & {
  geometry?: THREE.BufferGeometry
  material?: THREE.Material | THREE.Material[]
  isMesh?: boolean
  isInstancedMesh?: boolean
  instanceColor?: unknown
  count?: number
}

const LIT = new Set(['MeshStandardMaterial', 'MeshLambertMaterial'])
const materialsOf = (o: Drawable): THREE.Material[] => (o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [])
const kindOf = (o: Drawable) => `${+!!o.isInstancedMesh}${+(!!o.isInstancedMesh && o.instanceColor != null)}`
const isTwoPass = (m: THREE.Material) => m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass

class ModelRenderer implements WarmRenderer {
  localClippingEnabled = true
  shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false }
  info = { programs: [] as ModelProgram[] }
  properties = { get: (o: unknown) => this.propsOf(o as object) }

  /** Rule 5 and rule 2: the census the last `setupLights` saw. */
  census = 'boot'
  /** Rule 4: the clipping layout the last drawn material left behind. */
  clipping = ''
  /** `false` models a browser without KHR_parallel_shader_compile: ready at once, and `getUniforms` IS the link. */
  parallel = true
  /** Fake milliseconds; every clock read costs one, a synchronous link costs `linkCost`. */
  time = 0
  linkCost = 0
  /** Programs submitted and not yet linked — the queue a synchronous answer has to wait behind. */
  unlinked = 0
  /** How many clock ticks a submitted program takes to link in the background. */
  linkDelay = 30
  lost = false

  uploads: THREE.Texture[] = []
  /** One entry per render that reached the canvas: was it a clean frame of the real scene? */
  canvas: { scissored: boolean; census: string }[] = []
  compiles = 0
  private readonly props = new WeakMap<object, MaterialProps>()
  private readonly byKey = new Map<string, ModelProgram>()
  private readonly depth = { material: new THREE.MeshDepthMaterial(), props: {} as MaterialProps }
  private target: THREE.WebGLRenderTarget | null = null
  private scissorTest = false
  private readonly scissor = new THREE.Vector4(0, 0, 300, 150)
  private readonly scene: THREE.Scene
  private readonly sun: THREE.DirectionalLight
  private readonly headlight: THREE.Light

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight, headlight: THREE.Light) {
    this.scene = scene
    this.sun = sun
    this.headlight = headlight
  }

  private propsOf(o: object): MaterialProps {
    let p = this.props.get(o)
    if (!p) this.props.set(o, (p = {}))
    return p
  }

  lightsNow() {
    return `${+this.headlight.visible}${+this.sun.castShadow}`
  }

  private acquire(key: string, type: string): ModelProgram {
    let program = this.byKey.get(key)
    if (!program) {
      const readyAt = this.time + this.linkDelay
      const self = this
      program = {
        id: this.info.programs.length,
        type,
        cacheKey: key,
        used: false,
        isReady: () => !self.parallel || self.time >= readyAt,
        getUniforms() {
          // The first call that needs an answer waits for EVERYTHING queued
          // before it, not just for its own program.
          if (!this.used) {
            self.time += self.linkCost * self.unlinked
            self.unlinked = 0
          }
          this.used = true
          return {}
        },
      }
      this.unlinked++
      this.byKey.set(key, program)
      this.info.programs.push(program)
    }
    return program
  }

  /** Rule 1: census and clipping are in every key. Two materials share a program unless `userData.shader` tells them apart. */
  private keyFor(m: THREE.Material, o: Drawable, clip: string, side = '') {
    return `${m.type}|${m.userData.shader ?? m.uuid}|${kindOf(o)}|L${this.census}|C${clip}|${side}`
  }

  private getProgram(m: THREE.Material, o: Drawable, clip: string, side = '') {
    const p = this.propsOf(m)
    p.programs ??= new Map()
    const key = this.keyFor(m, o, clip, side)
    let program = p.programs.get(key)
    if (!program) p.programs.set(key, (program = this.acquire(key, m.type)))
    p.currentProgram = program
    p.lights = this.census
    p.kind = kindOf(o)
    p.clip = clip
    return program
  }

  compile(batch: THREE.Object3D, _camera: THREE.Camera, target?: THREE.Scene | null) {
    assert.equal(target, this.scene, 'compile() must be given the real scene for its lights')
    this.compiles++
    this.census = this.lightsNow()
    batch.traverse((o) => {
      for (const m of materialsOf(o as Drawable)) {
        // Rule 4 — and rule 3: no stamp is left behind.
        if (isTwoPass(m)) {
          this.getProgram(m, o as Drawable, this.clipping, 'back')
          this.getProgram(m, o as Drawable, this.clipping, 'front')
        } else this.getProgram(m, o as Drawable, this.clipping)
      }
    })
    return new Set()
  }

  private clipOf(m: THREE.Material) {
    const planes = m.clippingPlanes
    return this.localClippingEnabled && planes && planes.length ? `${planes.length}:${m.clipIntersection ? planes.length : 0}` : ''
  }

  render(scene: THREE.Object3D, _camera: THREE.Camera) {
    if (this.lost) return
    if (scene !== this.scene) {
      // Anything else that is rendered still moves the clipping state (rule 4).
      scene.traverse((o) => {
        for (const m of materialsOf(o as Drawable)) {
          this.clipping = this.clipOf(m)
          this.acquire(`other|${m.type}|C${this.clipping}`, m.type).getUniforms()
        }
      })
      return
    }

    const drawn: Drawable[] = []
    const gather = (o: THREE.Object3D) => {
      if (!o.visible) return
      if (materialsOf(o as Drawable).length) drawn.push(o as Drawable)
      for (const child of o.children) gather(child)
    }
    gather(scene)

    // Rule 5: the shadow pass runs BEFORE the census is refreshed.
    const shadow = this.sun.shadow
    if (this.shadowMap.enabled && (this.shadowMap.autoUpdate || this.shadowMap.needsUpdate) && this.sun.castShadow) {
      const wide = shadow.camera.right > 1e4
      for (const o of drawn) {
        if (!o.castShadow) continue
        if (o.frustumCulled && !wide && o.userData.nearSun === false) continue
        if (o.frustumCulled && o.isInstancedMesh && o.count === 0) continue
        const source = materialsOf(o)[0] as THREE.Material & { map?: THREE.Texture | null }
        const dm = this.depth.material as THREE.MeshDepthMaterial
        dm.map = source.map ?? null
        o.onBeforeShadow(null!, null!, null!, null!, o.geometry!, dm, null!)
        const p = this.depth.props
        if (p.__version !== dm.version || p.kind !== kindOf(o)) {
          const key = `depth|${kindOf(o)}|map${+!!dm.map}|L${this.census}`
          p.currentProgram = this.acquire(key, 'MeshDepthMaterial')
          p.__version = dm.version
          p.kind = kindOf(o)
        }
        p.currentProgram!.getUniforms()
        if (dm.map && p.currentProgram!.cacheKey.includes('map1')) this.uploads.push(dm.map)
        o.onAfterShadow(null!, null!, null!, null!, o.geometry!, dm, null!)
      }
      this.shadowMap.needsUpdate = false
    }

    this.census = this.lightsNow()

    for (const o of drawn) {
      if (o.frustumCulled && o.userData.inView === false) continue
      // An empty pool is culled by its empty bounds unless it opts out.
      if (o.frustumCulled && o.isInstancedMesh && o.count === 0) continue
      for (const m of materialsOf(o)) {
        const p = this.propsOf(m)
        const clip = this.clipOf(m)
        this.clipping = clip
        if (isTwoPass(m)) {
          // Rule 6: three flips `side` and sets `needsUpdate` for each pass.
          m.needsUpdate = true
          this.getProgram(m, o, clip, 'back').getUniforms()
          m.needsUpdate = true
          this.getProgram(m, o, clip, 'front').getUniforms()
          p.__version = m.version
        } else {
          const stale =
            p.__version !== m.version || // rule 3
            (LIT.has(m.type) && p.lights !== this.census) || // rule 2
            p.kind !== kindOf(o) ||
            p.clip !== clip
          if (stale) {
            this.getProgram(m, o, clip)
            p.__version = m.version
          }
          p.currentProgram!.getUniforms()
        }
        const map = (m as THREE.Material & { map?: THREE.Texture | null }).map
        if (map) this.uploads.push(map)
      }
    }
    if (this.target === null) this.canvas.push({ scissored: this.scissorTest, census: this.census })
  }

  getRenderTarget() {
    return this.target
  }
  setRenderTarget(target: THREE.WebGLRenderTarget | null) {
    this.target = target
  }
  getScissor(target: THREE.Vector4) {
    return target.copy(this.scissor)
  }
  setScissor(x: THREE.Vector4 | number, y = 0, w = 0, h = 0) {
    if (typeof x === 'number') this.scissor.set(x, y, w, h)
    else this.scissor.copy(x)
  }
  getScissorTest() {
    return this.scissorTest
  }
  setScissorTest(on: boolean) {
    this.scissorTest = on
  }
  initTexture(texture: THREE.Texture) {
    this.uploads.push(texture)
  }
  getContext(): WarmContext {
    return { isContextLost: () => this.lost }
  }
}

// ————————————————————————————————————————————————————————————————
// A small world with one of everything that ever went wrong.
// ————————————————————————————————————————————————————————————————

function buildWorld() {
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  const headlight = new THREE.SpotLight()
  scene.add(sun, headlight)
  const box = new THREE.BoxGeometry()
  const plane = new THREE.PlaneGeometry()
  const tex = () => new THREE.Texture()

  // The ground: lit, and the only clipped material (the trench).
  const ground = new THREE.Mesh(plane, new THREE.MeshStandardMaterial())
  ground.material.clippingPlanes = [new THREE.Plane(), new THREE.Plane(), new THREE.Plane(), new THREE.Plane()]
  ground.material.clipIntersection = true

  // An instanced pool that casts, with instance colours and a facade map.
  const towers = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ map: tex() }), 4)
  towers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(12), 3)
  towers.castShadow = true

  // A far station: lit caster with its own big board texture, and an unlit
  // sign. Neither is in view, or in the sun's box, when the game loads.
  const station = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ map: tex() }))
  station.castShadow = true
  station.userData.inView = false
  station.userData.nearSun = false
  const sign = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: tex() }))
  sign.userData.inView = false

  // The cab: unlit, in view from the first frame.
  const cab = new THREE.Mesh(box, new THREE.MeshBasicMaterial())

  // Hidden until needed: the rain (unlit, two-sided, blended) and the
  // outside train (lit, casts). A MeshBasicMaterial on purpose: three draws
  // THIS in two passes, while a ShaderMaterial defaults to `forceSinglePass`.
  const rain = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }))
  rain.visible = false
  const consist = new THREE.Group()
  const car = new THREE.Mesh(box, new THREE.MeshStandardMaterial())
  car.castShadow = true
  consist.add(car)
  consist.visible = false

  // An empty LOD pool that fills when a platform gets close.
  const people = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial(), 8)
  people.count = 0
  people.castShadow = true

  // One unlit material on two KINDS of object: three re-keys it every frame.
  const shared = new THREE.MeshBasicMaterial()
  const wire = new THREE.Mesh(box, shared)
  const wires = new THREE.InstancedMesh(box, shared, 2)

  // Retired: kept in the graph only for the world fingerprint.
  const retired = new THREE.Mesh(plane, new THREE.MeshStandardMaterial())
  retired.visible = false
  retired.userData.skipWarmup = true

  scene.add(ground, towers, station, sign, cab, rain, consist, people, wire, wires, retired)
  const renderer = new ModelRenderer(scene, sun, headlight)
  return { scene, sun, headlight, renderer, ground, towers, station, sign, cab, rain, consist, car, people, wire, wires, retired }
}

type World = ReturnType<typeof buildWorld>

/** What the game does around the warm-up: one frame under its own lights. */
function gameFrame(w: World) {
  w.renderer.render(w.scene, new THREE.Camera())
}

/** Drives the warm-up to the end, slice by slice, checking between slices that the scene is exactly as the game left it. */
async function runWarmup(w: World, warm = new Warmup(), options: { between?: () => void; enabled?: boolean; signatures?: LightVariant[] } = {}) {
  const queue: (() => void)[] = []
  /** Every wait the driver asked for, in ms. */
  const delays: number[] = []
  const camera = new THREE.Camera()
  const wetSheet = new THREE.Texture()
  // Lights are left out: their flags belong to the game, which changes them
  // between slices in one of the tests. They are checked by value below.
  const hidden = () => {
    const out: THREE.Object3D[] = []
    w.scene.traverse((o) => void (!o.visible && !(o as THREE.Light).isLight && out.push(o)))
    return out
  }
  const culled = () => {
    const out: THREE.Object3D[] = []
    w.scene.traverse((o) => void (o.frustumCulled && out.push(o)))
    return out
  }
  const hiddenAtStart = hidden()
  const culledAtStart = culled()
  const shadowBox = () => {
    const c = w.sun.shadow.camera
    return [c.left, c.right, c.top, c.bottom, c.near, c.far, ...c.projectionMatrix.elements]
  }
  const box = shadowBox()
  // The start-screen frame, as Game's constructor draws it.
  gameFrame(w)
  let game = { headlight: w.headlight.visible, sunShadow: w.sun.castShadow }
  let slices = 0
  let worstSlice = 0
  let sliceStart = w.renderer.time

  const ready = warm.start({
    renderer: w.renderer,
    scene: w.scene,
    camera,
    sun: w.sun,
    headlight: w.headlight,
    textures: () => [wetSheet],
    enabled: options.enabled,
    signatures: options.signatures,
    now: () => w.renderer.time++,
    schedule: (fn, delayMs) => {
      delays.push(delayMs)
      queue.push(fn)
    },
  })
  let done = false
  void ready.then(() => (done = true))

  /** Runs queued slices until `stop()` says so; a few idle turns of the loop are allowed for promises to settle. */
  const pump = async (stop: () => boolean) => {
    for (let idle = 0; !stop() && idle < 50; ) {
      await new Promise((resolve) => setImmediate(resolve))
      const next = queue.shift()
      if (!next) {
        idle++
        continue
      }
      idle = 0
      betweenSlices()
      next()
    }
  }

  const betweenSlices = () => {
    // ── Between two slices: the invariants. ──
    worstSlice = Math.max(worstSlice, w.renderer.time - sliceStart)
    assert.deepEqual({ headlight: w.headlight.visible, sunShadow: w.sun.castShadow }, game, 'light flags must be put back')
    assert.deepEqual(hidden(), hiddenAtStart, 'hidden objects must be hidden again')
    assert.deepEqual(culled(), culledAtStart, 'frustum culling must be restored')
    assert.equal(w.renderer.getScissorTest(), false, 'scissor test must be off again')
    assert.equal(w.renderer.getRenderTarget(), null, 'the canvas must be the render target again')
    assert.deepEqual(shadowBox(), box, 'the shadow box must be put back')
    w.scene.traverse((o) => assert.ok(!Object.hasOwn(o, 'onBeforeShadow') && !Object.hasOwn(o, 'onAfterShadow'), 'no shadow hook may outlive its slice'))
    const last = w.renderer.canvas.at(-1)
    if (last) assert.deepEqual(last, { scissored: false, census: w.renderer.lightsNow() }, 'the canvas must end every slice on a clean frame of the real scene')
    // The game carries on meanwhile: sometimes a frame, sometimes dusk.
    options.between?.()
    game = { headlight: w.headlight.visible, sunShadow: w.sun.castShadow }
    slices++
    sliceStart = w.renderer.time
  }

  await pump(() => done)
  return { report: await ready, wetSheet, slices, worstSlice: () => worstSlice, warm, pump, delays }
}

const SIGNATURES: LightVariant[] = [...ALL_LIGHT_VARIANTS]

/** noon → tunnel → rain → dusk → night → winter reveal, with stations coming and going. Returns how many programs it linked. */
function ride(w: World): number {
  const before = w.renderer.info.programs.length
  const set = (v: LightVariant) => {
    w.headlight.visible = v.headlight
    w.sun.castShadow = v.sunShadow
  }
  // Every order of signatures, so every "previous frame" precedes every other.
  for (const from of SIGNATURES) {
    for (const to of SIGNATURES) {
      set(from)
      gameFrame(w)
      set(to)
      gameFrame(w)
      gameFrame(w)
    }
  }
  // The far station arrives, alone and then with its neighbours gone — the
  // shadow pass sees a caster order nobody has drawn before.
  for (const v of SIGNATURES) {
    set(v)
    w.station.userData.inView = w.sign.userData.inView = true
    w.station.userData.nearSun = true
    gameFrame(w)
    w.towers.visible = false
    gameFrame(w)
    w.towers.visible = true
    // Rain starts, the camera goes outside, a platform fills.
    w.rain.visible = w.consist.visible = true
    w.people.count = 3
    gameFrame(w)
    gameFrame(w)
    w.rain.visible = w.consist.visible = false
    w.people.count = 0
    w.station.userData.inView = w.sign.userData.inView = false
    w.station.userData.nearSun = false
    gameFrame(w)
    // The camera goes outside again with the station gone: now the train's
    // shadow follows the towers', a caster order the station used to break.
    w.consist.visible = true
    gameFrame(w)
    w.consist.visible = false
    gameFrame(w)
  }
  return w.renderer.info.programs.length - before
}

// ————————————————————————————————————————————————————————————————
// The plan
// ————————————————————————————————————————————————————————————————

test('the signature the scene is in comes first, and each of the four appears once', () => {
  for (const primary of SIGNATURES) {
    const variants = lightVariants(primary)
    assert.deepEqual(variants[0], primary)
    assert.deepEqual(variants.map(variantName).sort(), ['day', 'night', 'overcast', 'tunnel'])
  }
})

test('a build that cannot reach a signature does not pay for it — but never loses the one it is in', () => {
  const noSunShadows = SIGNATURES.filter((v) => !v.sunShadow)
  assert.deepEqual(lightVariants({ headlight: false, sunShadow: false }, noSunShadows).map(variantName), ['overcast', 'night'])
  // The start-screen frame was drawn under the primary whatever the list says.
  assert.deepEqual(lightVariants({ headlight: true, sunShadow: true }, noSunShadows).map(variantName), ['tunnel', 'overcast', 'night'])
})

test('every signature is left behind by a render that a shadow-casting one follows at once', () => {
  // The shadow pass is keyed by the PREVIOUS render's lights, so this is the
  // only shape that reaches all four depth-program keys.
  const pairs = verificationPairs(lightVariants(SIGNATURES[0]))
  assert.deepEqual(pairs.map(([leave]) => variantName(leave)).sort(), ['day', 'night', 'overcast', 'tunnel'])
  for (const [leave, cast] of pairs) {
    assert.ok(cast, `a render must follow ${variantName(leave)}`)
    assert.equal(cast.sunShadow, true, `the render after ${variantName(leave)} must cast`)
    assert.equal(cast.headlight, leave.headlight)
  }
})

test('the shadow-casting render is itself a signature the build can reach, or there is none', () => {
  // Forcing shadows on in a build that never casts them would link main
  // programs for lights that cannot happen.
  const noSunShadows = SIGNATURES.filter((v) => !v.sunShadow)
  for (const [, cast] of verificationPairs(noSunShadows)) assert.equal(cast, null)
  // Shadows only ever with the headlight off: after a night frame the pass
  // that follows is still a reachable one.
  const pairs = verificationPairs(SIGNATURES.filter((v) => !(v.headlight && v.sunShadow)))
  for (const [, cast] of pairs) assert.deepEqual(cast, { headlight: false, sunShadow: true })
})

test('one unit per (material, geometry, kind) — hidden, empty and out of view included', () => {
  const w = buildWorld()
  // Fifty more towers' worth of meshes on the same material and geometry.
  for (let i = 0; i < 50; i++) w.scene.add(new THREE.Mesh(w.cab.geometry, w.cab.material))
  const units = collectWarmUnits([w.scene], { localClipping: true })
  const objects = new Set(units.map((u) => u.object))
  assert.equal(units.length, 10, 'eleven drawables, one of them retired')
  for (const o of [w.rain, w.car, w.people, w.station, w.sign]) assert.ok(objects.has(o), 'hidden / empty / far objects must be warmed')
  assert.ok(!objects.has(w.retired), 'userData.skipWarmup keeps a retired pool out')
})

test('lit materials get every signature; unlit ones only when three would re-key them by itself', () => {
  const w = buildWorld()
  const by = (volatile?: Set<THREE.Material>) =>
    new Map(collectWarmUnits([w.scene], { localClipping: true, volatile }).map((u) => [u.object, u.everyVariant]))
  const plain = by()
  for (const o of [w.ground, w.towers, w.station, w.car, w.people]) assert.equal(plain.get(o), true, 'lit')
  // The economy: a sprite shader compiled four times is three programs of bloat.
  assert.equal(plain.get(w.cab), false, 'unlit, one kind of object')
  assert.equal(plain.get(w.sign), false, 'unlit, one kind of object')
  // …and the three exceptions.
  assert.equal(plain.get(w.rain), true, 'transparent + two-sided is re-keyed every frame')
  assert.equal(plain.get(w.wire), true, 'shared between a Mesh and an InstancedMesh')
  assert.equal(plain.get(w.wires), true, 'shared between a Mesh and an InstancedMesh')
  assert.equal(by(new Set([w.cab.material])).get(w.cab), true, 'registered by hand')
})

test('clipped materials are told apart only while local clipping is on, and are compiled last', () => {
  const w = buildWorld()
  const on = collectWarmUnits([w.scene], { localClipping: true })
  assert.equal(on.at(-1)!.object, w.ground)
  assert.equal(on.at(-1)!.clip, '4:4')
  assert.equal(on.filter((u) => u.clip !== '').length, 1)
  // With it off three ignores the planes, and so must the key.
  assert.ok(collectWarmUnits([w.scene], { localClipping: false }).every((u) => u.clip === ''))
})

test('the queue is every unit once, plus the every-signature units three more times', () => {
  const w = buildWorld()
  const units = collectWarmUnits([w.scene], { localClipping: true })
  const every = units.filter((u) => u.everyVariant).length
  const jobs = planWarmJobs(units, 4)
  assert.equal(jobs.length, units.length + 3 * every)
  assert.ok(jobs.slice(0, units.length).every((j) => j.variant === 0))
  // A top-up plans only what an earlier run did not do.
  const done = new Set(units.map((u) => u.key))
  assert.equal(planWarmJobs(units, 4, done, done).length, 0)
  assert.equal(planWarmJobs(units, 4, done, new Set()).length, 3 * every)
})

// ————————————————————————————————————————————————————————————————
// The driver, against the model
// ————————————————————————————————————————————————————————————————

test('after the warm-up the whole ride links nothing', async () => {
  const w = buildWorld()
  const { report } = await runWarmup(w)
  assert.equal(report.skipped, false)
  assert.equal(report.error, undefined)
  assert.equal(ride(w), 0)
})

test('CONTROL: without the warm-up the same ride does link — the model is not just being kind', async () => {
  const w = buildWorld()
  const { report } = await runWarmup(w, new Warmup(), { enabled: false })
  assert.equal(report.skipped, 'flag')
  assert.equal(w.renderer.compiles, 0, '?warmup=off must not touch the renderer')
  assert.ok(ride(w) > 20, 'the ride must link plenty when nothing was warmed')
})

test('the game can change the lights between slices and the ride still links nothing', async () => {
  const w = buildWorld()
  let n = 0
  await runWarmup(w, new Warmup(), {
    between: () => {
      // The player pressed start, and the clock runs fast: a frame under a
      // different signature lands between every two slices.
      const v = SIGNATURES[n++ % SIGNATURES.length]
      w.headlight.visible = v.headlight
      w.sun.castShadow = v.sunShadow
      gameFrame(w)
    },
  })
  assert.equal(ride(w), 0)
})

test('compile() predicted every key: the verification passes linked depth programs and nothing else', async () => {
  const w = buildWorld()
  const { report } = await runWarmup(w)
  // A clipped ground compiled with stale clipping state would show up here.
  assert.deepEqual(report.missedByCompile, [])
  assert.ok(report.depthPrograms > 0)
})

test('a clipped material is verified by a real draw even when it is out of view', async () => {
  // The primer that lets compile() key the ground leans on three's internals;
  // the real draw is what would catch it going stale, so it must happen
  // wherever the camera happens to be parked when the game loads.
  const w = buildWorld()
  w.ground.userData.inView = false
  await runWarmup(w)
  const props = w.renderer.properties.get(w.ground.material) as MaterialProps
  assert.notEqual(props.__version, undefined, 'the ground must have gone through the main pass')
  assert.equal(ride(w), 0)
})

test('unlit shaders are linked once, not once per light signature', async () => {
  const w = buildWorld()
  await runWarmup(w)
  const count = (m: THREE.Material) => w.renderer.info.programs.filter((p) => p.cacheKey.includes(m.uuid)).length
  assert.equal(count(w.cab.material), 1)
  assert.equal(count(w.sign.material), 1, 'a material first DRAWN mid-ride must reuse the program it was compiled with')
  assert.equal(count(w.station.material), 4)
  assert.equal(count(w.ground.material), 4, 'four signatures and exactly one clipping layout')
  assert.equal(count(w.retired.material), 0)
})

test('nothing the warm-up draws reaches the GPU as a texture, except what it was handed', async () => {
  const w = buildWorld()
  const { wetSheet, report } = await runWarmup(w)
  const boards = [w.station.material.map, w.sign.material.map]
  for (const board of boards) assert.ok(!w.renderer.uploads.includes(board!), 'a station board must stay on demand')
  assert.equal(w.renderer.uploads.filter((t) => t === wetSheet).length, 1)
  assert.equal(report.textures, 1)
})

test('only the signatures the build can reach are linked', async () => {
  const w = buildWorld()
  w.sun.castShadow = false
  const { report } = await runWarmup(w, new Warmup(), { signatures: SIGNATURES.filter((v) => !v.sunShadow) })
  assert.deepEqual(report.variants.sort(), ['night', 'overcast'])
  const count = (m: THREE.Material) => w.renderer.info.programs.filter((p) => p.cacheKey.includes(m.uuid)).length
  assert.equal(count(w.station.material), 2)
})

test('a slice stops at its budget even when every program is a slow synchronous link', async () => {
  const w = buildWorld()
  // No parallel-compile extension: `getUniforms()` blocks for the link.
  w.renderer.parallel = false
  w.renderer.linkCost = 9
  const { report, worstSlice } = await runWarmup(w)
  assert.equal(ride(w), 0)
  // Budget is 12 fake ms. One compile call can hold at most MAX_CHUNK units,
  // but the chunk halves as soon as a call is slow, so the overshoot is a
  // couple of links — not the forty-odd this world would cost in one go.
  const allAtOnce = w.renderer.info.programs.length * w.renderer.linkCost
  assert.ok(worstSlice() < allAtOnce / 3, `worst slice ${worstSlice()} of ${allAtOnce}`)
  assert.ok(report.slices > 10)
})

test('something registered late is warmed in a top-up, without verifying the whole scene again', async () => {
  const w = buildWorld()
  const { warm, pump } = await runWarmup(w)
  // A LOD mesh built after load and kept out of the graph until needed.
  const lod = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  const canvasBefore = w.renderer.canvas.length
  const compilesBefore = w.renderer.compiles
  warm.registerObject(lod)
  assert.notEqual(warm.progress().phase, 'done', 'the registration must start a run')
  await pump(() => warm.progress().phase === 'done')
  assert.equal(warm.progress().phase, 'done')
  assert.equal(w.renderer.canvas.length, canvasBefore, 'a top-up must not render to the canvas')
  // One unit, four signatures — not the whole scene over again.
  assert.equal(w.renderer.compiles - compilesBefore, 4)
  w.scene.add(lod)
  assert.equal(ride(w), 0)
})

test('a shader patched on a live material is linked again, in every signature, once it is registered', async () => {
  const w = buildWorld()
  const { warm, pump } = await runWarmup(w)
  // A later package swaps the facade shader: a new program key and a new
  // material version, exactly what `onBeforeCompile` + `needsUpdate` does.
  for (const m of [w.towers.material, w.cab.material]) {
    m.userData.shader = `${m.uuid}-patched`
    m.needsUpdate = true
    warm.registerMaterial(m)
  }
  await pump(() => warm.progress().phase === 'done')
  // Lit and unlit alike: the unlit one is now re-keyed by its new version
  // under whatever lights are current, so it needs all four as well.
  assert.equal(ride(w), 0)
})

test('in a hidden tab the driver never asks for a timed wait', async (t) => {
  // Browsers hold a hidden tab's timers to one a second. A driver that polls
  // every 16 ms then takes seconds to do half a second of work — which is
  // what an automation harness loading the game in the background would pay
  // on every load. Hidden, nobody is watching: yield without a delay and take
  // the links synchronously instead of waiting for them.
  const g = globalThis as { document?: unknown }
  g.document = { hidden: true }
  t.after(() => delete g.document)
  const w = buildWorld()
  // Links that never report ready: only a forced finalize gets past them.
  w.renderer.linkDelay = Infinity
  const { delays, report } = await runWarmup(w)
  assert.ok(delays.length > 5)
  assert.deepEqual(delays.filter((d) => d !== 0), [])
  assert.equal(report.error, undefined)
  assert.equal(ride(w), 0)
})

test('visible, it waits for the links in timers instead of blocking on them', async () => {
  const w = buildWorld()
  const { delays } = await runWarmup(w)
  assert.ok(delays.some((d) => d > 0), 'the link wait must be a timed poll')
})

test('a lost context ends the run instead of leaving the loading screen waiting', async () => {
  const w = buildWorld()
  w.renderer.lost = true
  const { report } = await runWarmup(w)
  assert.equal(report.skipped, 'context-lost')
})

test('visible, a driver that never reports a link done is waited for only so long', async () => {
  // A GPU process that hangs, or a driver whose isReady() never flips, must
  // not leave `warmupReady` pending forever: past the patience limit the
  // remaining links are taken synchronously, a budget's worth per slice.
  const w = buildWorld()
  w.renderer.linkDelay = Infinity
  const { report } = await runWarmup(w)
  assert.equal(report.error, undefined)
  assert.equal(report.skipped, false)
  assert.equal(ride(w), 0)
})
