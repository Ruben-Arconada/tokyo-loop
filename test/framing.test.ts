import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'
import type { CabView } from '../src/game/cabView.ts'
import {
  FRAMING,
  WIDE_FRAMING,
  instrumentBoxes,
  instrumentFloor,
  instrumentShares,
  readHudRects,
  wideBounds,
  wideCoreShare,
  type SafeInsets,
  coreOf,
  fovFloorFor,
  glassRect,
  horizontalFov,
  measureFraming,
  solveFraming,
  type CabFraming,
  type FramingInput,
  type ScreenRect,
} from '../src/game/framing.ts'
import { ART021_MODEL_LOD_DISTANCE, art021ModelLodDistance, art021ModelMask } from '../src/game/art021Contract.ts'
import { focalPixelsFromFov } from '../src/game/projectedSize.ts'

// ————————————————————————————————————————————————————————————————
// The fitted landscape lens (acta WP-20, CAB-01). What it must keep:
//   · 4:3, 16:10 and portrait at exactly 68°, no shift — the no-regression veto;
//   · the acta's landscape gate: glass visible ≥ 38 % and free world ≥ 36 %
//     at 844×390 and 852×393, with no persistent HUD in the glass's central 70 %;
//   · the CCTV's own lens and `?frame=legacy` untouched.
// ————————————————————————————————————————————————————————————————

/**
 * CabInterior's CAB_FRAMING, as numbers: CabInterior imports three-dependent
 * builders through extensionless paths the node runner cannot load. Derived
 * from TrainConsist: glass ±1.7566 wide (HALF_W × 1.634 / 2), from 3.795 to
 * 2.445 high, 2.21 ahead of an eye at 3.15; side window 0.74–2.0 ahead, sill
 * 2.565, head 3.655, wall face 1.99.
 */
const CAB: CabFraming = {
  glassTop: (3.795 - 3.15) / 2.21,
  glassBottom: (2.445 - 3.15) / 2.21,
  glassHalf: (2.15 * 1.634) / 2 / 2.21,
  side: { x: 2.15 - 0.16, near: 0.74, far: 2.0, bottom: 2.565 - 3.15, top: 3.655 - 3.15 },
}

const R = (a: number[][]): ScreenRect[] => a.map(([x0, y0, x1, y1]) => ({ x0, y0, x1, y1 }))
const NO_SAFE = { top: 0, right: 0, bottom: 0, left: 0 }
const ISLAND = { top: 0, right: 59, bottom: 21, left: 59 }

// The real 0.2.3 driving HUD, read from the page with readHudRects (Chrome,
// Nagoya cab, 13:00): top strip, route diagram track, timetable chip, left
// chip column, speed box, EB, door button and the lever.
const HUD_852 = R([[760,175,844,385],[11,334,59,382],[8,8,48,48],[60,8,182,57],[557,8,703,39],[711,8,844,39],[644,43,844,48],[8,58,844,76],[749,82,844,106],[64,321,375,385],[12,205,100,233],[12,167,46,197],[12,239,130,271],[12,270,88,319]])
const HUD_852_ISLAND = R([[701,154,785,364],[70,313,118,361],[67,8,107,48],[119,8,241,57],[498,8,644,39],[652,8,785,39],[585,43,785,48],[67,58,785,76],[690,82,785,106],[123,300,434,364],[71,184,159,212],[71,146,105,176],[71,218,189,250],[71,249,147,298]])
const HUD_844_ISLAND = R([[693,152,777,361],[70,310,118,358],[67,8,107,48],[119,8,241,57],[490,8,636,39],[644,8,777,39],[577,43,777,48],[67,58,777,76],[682,82,777,106],[123,297,434,361],[71,181,159,209],[71,143,105,173],[71,215,189,247],[71,246,147,295]])

const input = (width: number, height: number, hud: ScreenRect[] = [], extra: Partial<FramingInput> = {}): FramingInput => ({
  width,
  height,
  mode: 'cab',
  legacy: false,
  hud,
  safe: NO_SAFE,
  cab: CAB,
  ...extra,
})

test('4:3, 16:10 y vertical conservan 68° exactos y sin desplazamiento', () => {
  for (const [w, h] of [[640, 480], [1024, 768], [1280, 800], [1440, 900], [390, 844], [800, 800]]) {
    for (const hud of [[], HUD_852]) {
      for (const mode of ['cab', 'exterior'] as const) {
        const f = solveFraming(input(w, h, hud, { mode }))
        assert.equal(f.fovY, 68, `${w}×${h} ${mode}`)
        assert.equal(f.shiftY, 0, `${w}×${h} ${mode}`)
      }
    }
  }
  // The floor is the horizontal angle of 68° at 16:10, to the last digit.
  assert.ok(Math.abs(fovFloorFor(16 / 10) - 68) < 1e-9)
})

test('?frame=legacy y la cámara de andén no se tocan', () => {
  assert.deepEqual(
    { ...solveFraming(input(852, 393, HUD_852, { legacy: true })), fovX: 0 },
    { fovY: 68, fovX: 0, shiftY: 0, view: 'classic' },
  )
  const cctv = solveFraming(input(852, 393, HUD_852, { mode: 'platform' }))
  assert.equal(cctv.fovY, FRAMING.cctvFov)
  assert.equal(cctv.shiftY, 0)
})

test('puerta de encuadre apaisado: luna ≥ 38 %, mundo libre ≥ 36 %, centro de la luna sin HUD', () => {
  const cases: Array<[string, FramingInput]> = [
    ['852×393', input(852, 393, HUD_852)],
    ['852×393 isla', input(852, 393, HUD_852_ISLAND, { safe: ISLAND })],
    ['844×390 isla', input(844, 390, HUD_844_ISLAND, { safe: ISLAND })],
  ]
  for (const [name, inp] of cases) {
    const legacy = measureFraming(inp, solveFraming({ ...inp, legacy: true }))
    const f = solveFraming(inp)
    const m = measureFraming(inp, f)
    assert.ok(m.moonPct >= 38, `${name}: luna ${m.moonPct} %`)
    assert.ok(m.freeWorldPct >= 36, `${name}: mundo libre ${m.freeWorldPct} %`)
    assert.equal(m.hudInCorePx, 0, `${name}: HUD en el 70 % central`)
    // And it is the lens that did it: the 0.2.3 lens fails the same gate.
    assert.ok(legacy.moonPct < 26, `${name}: legacy ${legacy.moonPct} %`)
    // Narrower than 68°, never past the cap.
    assert.ok(f.fovY < 68 && f.fovY >= fovFloorFor(852 / 393) - 0.5, `${name}: fov ${f.fovY}`)
    assert.ok(f.fovX <= horizontalFov(68, 16 / 10) + 1e-6)
  }
})

test('exterior comparte el ángulo de la cabina, nunca el desplazamiento', () => {
  // A top band tall enough to need a shift.
  const hud = R([[0, 0, 852, 140], [0, 360, 852, 393]])
  const cab = solveFraming(input(852, 393, hud))
  const ext = solveFraming(input(852, 393, hud, { mode: 'exterior' }))
  assert.ok(cab.shiftY !== 0, 'el caso debe exigir desplazamiento')
  assert.equal(ext.fovY, cab.fovY)
  assert.equal(ext.shiftY, 0)
})

test('el desplazamiento aparta el centro de la luna del HUD, y su signo es el de three', () => {
  const hud = R([[0, 0, 852, 140], [0, 360, 852, 393]])
  const inp = input(852, 393, hud)
  const f = solveFraming(inp)
  assert.ok(f.shiftY < 0, 'una franja superior alta baja la imagen')
  const e5 = 1 / Math.tan((f.fovY * Math.PI) / 360)
  const core = coreOf(glassRect(CAB, 852, 393, e5, f.shiftY), FRAMING.clearCore)
  assert.ok(core.y0 >= 140 + FRAMING.marginPx - 1e-6 && core.y1 <= 360 - FRAMING.marginPx + 1e-6, JSON.stringify(core))

  // The same lens built the way Game builds it: fov + setViewOffset. A corner
  // of the glass must land exactly where glassRect says.
  const cam = new THREE.PerspectiveCamera(f.fovY, 852 / 393, 0.3, 9000)
  cam.setViewOffset(852, 393, 0, (f.shiftY * 393) / 2, 852, 393)
  cam.updateProjectionMatrix()
  const g = glassRect(CAB, 852, 393, e5, f.shiftY)
  const p = new THREE.Vector3(CAB.glassHalf * 2.21, CAB.glassTop * 2.21, -2.21).applyMatrix4(cam.projectionMatrix)
  assert.ok(Math.abs(((p.x + 1) / 2) * 852 - g.x1) < 1e-6)
  assert.ok(Math.abs(((1 - p.y) / 2) * 393 - g.y0) < 1e-6)
  // And the far plane (the tunnel's 900) does not move it.
  cam.far = 900
  cam.updateProjectionMatrix()
  const q = new THREE.Vector3(CAB.glassHalf * 2.21, CAB.glassTop * 2.21, -2.21).applyMatrix4(cam.projectionMatrix)
  assert.ok(Math.abs(q.y - p.y) < 1e-9)
})

test('sin saltos al cambiar de aspecto: el ángulo es continuo y nunca abre por encima de 68°', () => {
  let prev = 68
  for (let a = 1.3; a <= 2.4; a += 0.005) {
    const h = 400
    const f = solveFraming(input(Math.round(a * h), h))
    assert.ok(f.fovY <= 68)
    assert.ok(Math.abs(f.fovY - prev) < 0.6, `salto en ${a.toFixed(3)}: ${prev} → ${f.fovY}`)
    prev = f.fovY
  }
})

test('un HUD absurdo no cierra la lente por debajo del suelo', () => {
  const f = solveFraming(input(852, 393, R([[0, 150, 852, 250]])))
  assert.ok(f.fovY >= FRAMING.minFov && f.fovY <= 68)
})

test('el corte de las figuras 3D va por tamaño proyectado', () => {
  // Tuned on the certified phone at 68°: 108 u exactly.
  const ref = focalPixelsFromFov(68, 786)
  assert.ok(Math.abs(art021ModelLodDistance(ref) - ART021_MODEL_LOD_DISTANCE) < 1e-9)
  // The fitted lens magnifies; the cut moves out with it.
  const fitted = art021ModelLodDistance(focalPixelsFromFov(52.93, 786))
  assert.ok(fitted > 135 && fitted < 150, String(fitted))
  // Clamped both ways, and garbage falls back to the tuned cut.
  assert.equal(art021ModelLodDistance(focalPixelsFromFov(68, 370)), ART021_MODEL_LOD_DISTANCE)
  assert.equal(art021ModelLodDistance(focalPixelsFromFov(40, 2400)), ART021_MODEL_LOD_DISTANCE * 2)
  assert.equal(art021ModelLodDistance(NaN), ART021_MODEL_LOD_DISTANCE)
  // The mask takes the live cut.
  assert.equal(art021ModelMask(140 * 140, 200 * 200), 0)
  assert.equal(art021ModelMask(140 * 140, 200 * 200, fitted), 1)
})

test('?frame=legacy es la única forma de pedir el encuadre de 0.2.3, y lo dice la cabecera del log', async () => {
  const { parseGfxFlags, activeGfxFlags, GFX_DEFAULTS } = await import('../src/game/gfxFlags.ts')
  assert.equal(GFX_DEFAULTS.frame, 'fit')
  assert.equal(parseGfxFlags('?frame=legacy', false).frame, 'legacy')
  assert.equal(parseGfxFlags('?frame=otra', true).frame, 'fit')
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?frame=legacy', false)), ['frame=legacy'])
})

// ————————————————————————————————————————————————————————————————
// D4-1 — the WIDE cab view (design meeting 4). What has to hold:
//   · CAB_INSTRUMENT_EXTENT wraps the instruments the cab really builds — the
//     boxes are checked against the meshes, so they cannot drift;
//   · the wide lens is DERIVED from it (glass top + lip, the lowest
//     instrument, the outermost one): move an instrument and the lens moves,
//     and no field of view is written anywhere;
//   · in every format of the acta, in the wide view, each mandatory
//     instrument is ≥ 95 % inside the frame (2 % in from the edges) and as
//     clear of the HUD as the classic view keeps it; the glass's central 70 %
//     carries no HUD in either view on the phones;
//   · the aspect sweep has no jumps; `?frame=legacy`, the exterior, the CCTV
//     and portrait do not move between views.
// Building the real cab needs node's resolver taught extensionless imports
// and a document with canvases (see cabBake.test.ts).
// ————————————————————————————————————————————————————————————————

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\.\\.?\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}`),
)
installRecordingDocument()
const { CabInterior, CAB_FRAMING, CAB_INSTRUMENT_EXTENT } = await import('../src/game/CabInterior.ts')

/**
 * Today's HUD, read with readHudRects on the dev build (headless Chrome,
 * Nagoya cab, 13:00, rc-0.2.4 at 59b2024). The island cases were read with
 * the page's --safe-* set to 59/0/59/21. 's' marks the subtitle slot; 'u' the
 * load and score chips, which outside the landscape `hud-rc` column live in a
 * `display: contents` wrapper and were missing from the first reading (D4-1
 * review: read again at 640×480 and 1280×800, tokyo cab 13:00).
 */
type RawRect = [number, number, number, number, string?]
const HUDS: Array<[number, number, SafeInsets, RawRect[]]> = [
  [640, 480, NO_SAFE, [[548,225,632,472],[11,421,59,469],[8,8,48,48],[60,8,182,59],[348,8,469,39],[477,8,632,39],[432,43,632,48],[8,58,632,76],[507,82,632,106],[64,408,378,472],[12,292,81,320],[12,254,46,284],[12,324,130,358,'u'],[12,355,82,406,'u']]],
  [1280, 800, NO_SAFE, [[1188,453,1272,792],[11,741,59,789],[8,8,48,48],[60,8,182,59],[984,8,1109,56],[1117,8,1272,56],[1072,60,1272,65],[8,68,1272,86],[1147,92,1272,116],[64,728,378,792],[12,612,81,640],[12,574,46,604],[12,644,130,678,'u'],[12,675,82,726,'u']]],
  [800, 370, NO_SAFE, [[710,162,792,362],[11,311,59,359],[8,8,52,52],[60,8,174,52],[547,12,694,49],[182,21,539,39],[702,8,792,52],[64,318,320,362],[12,178,56,222],[64,178,108,222],[148,262,704,306,'s'],[12,230,132,304]]],
  [667, 375, NO_SAFE, [[577,165,659,367],[11,316,59,364],[8,8,52,52],[60,8,174,52],[414,12,561,49],[182,21,406,39],[569,8,659,52],[64,323,320,367],[12,183,56,227],[64,183,108,227],[148,267,571,311,'s'],[12,235,132,309]]],
  [844, 390, NO_SAFE, [[754,173,836,382],[11,331,59,379],[8,8,52,52],[60,8,174,52],[591,12,738,49],[182,21,583,39],[746,8,836,52],[64,338,320,382],[12,198,56,242],[64,198,108,242],[148,282,748,326,'s'],[12,250,132,324]]],
  [852, 393, NO_SAFE, [[762,175,844,385],[11,334,59,382],[8,8,52,52],[60,8,174,52],[599,12,746,49],[182,21,591,39],[754,8,844,52],[64,341,320,385],[12,201,56,245],[64,201,108,245],[148,285,756,329,'s'],[12,253,132,327]]],
  [844, 390, ISLAND, [[695,152,777,361],[70,310,118,358],[67,8,111,52],[119,8,233,52],[554,12,679,49],[241,21,546,39],[687,8,777,52],[123,317,379,361],[71,177,115,221],[123,177,167,221],[207,261,689,305,'s'],[71,229,191,303]]],
  [852, 393, ISLAND, [[703,154,785,364],[70,313,118,361],[67,8,111,52],[119,8,233,52],[562,12,687,49],[241,21,554,39],[695,8,785,52],[123,320,379,364],[71,180,115,224],[123,180,167,224],[207,264,697,308,'s'],[71,232,191,306]]],
]
const hudOf = (a: RawRect[]): ScreenRect[] =>
  a.map(([x0, y0, x1, y1, s]) => (s === 's' ? { x0, y0, x1, y1, speaking: true } : s === 'u' ? { x0, y0, x1, y1, unboxed: true } : { x0, y0, x1, y1 }))
const PHONES = new Set(['667×375', '844×390', '852×393'])

const real = (width: number, height: number, hud: ScreenRect[], safe: SafeInsets, view: CabView): FramingInput => ({
  width,
  height,
  mode: 'cab',
  legacy: false,
  hud,
  safe,
  cab: CAB_FRAMING,
  view,
  instruments: CAB_INSTRUMENT_EXTENT,
})

test('D4-1: las cotas a mano de este test son CAB_FRAMING', () => {
  for (const k of ['glassTop', 'glassBottom', 'glassHalf'] as const) assert.ok(Math.abs(CAB[k] - CAB_FRAMING[k]) < 1e-12, k)
})

test('D4-1: CAB_INSTRUMENT_EXTENT envuelve las mallas que la cabina construye de verdad', () => {
  const cab = new CabInterior(new THREE.Scene())
  cab.group.updateMatrixWorld(true)
  type Box = { x0: number; x1: number; y0: number; y1: number }
  const tangentsOf = (mesh: THREE.Mesh): Box => {
    const pos = mesh.geometry.getAttribute('position')
    const v = new THREE.Vector3()
    const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      const tx = v.x / -v.z
      const ty = v.y / -v.z
      out.x0 = Math.min(out.x0, tx)
      out.x1 = Math.max(out.x1, tx)
      out.y0 = Math.min(out.y0, ty)
      out.y1 = Math.max(out.y1, ty)
    }
    return out
  }
  const found: Record<string, Box> = {}
  cab.group.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const p = (m.geometry as THREE.BufferGeometry & { parameters?: Record<string, number> }).parameters ?? {}
    if (m.geometry.type === 'CircleGeometry' && p.radius === 0.195) found.speedometer = tangentsOf(m)
    if (m.geometry.type === 'CircleGeometry' && p.radius === 0.125) found.pressure = tangentsOf(m)
    if (m.geometry.type === 'PlaneGeometry' && p.width === 0.54 && p.height === 0.18) found.annunciators = tangentsOf(m)
    if (m.geometry.type === 'PlaneGeometry' && p.width === 0.56 && p.height === 0.14) found.next = tangentsOf(m)
  })
  assert.deepEqual(Object.keys(found).sort(), ['annunciators', 'next', 'pressure', 'speedometer'])
  for (const [name, box] of instrumentBoxes(CAB_INSTRUMENT_EXTENT)) {
    const mesh = found[name]
    // The box holds the mesh…
    assert.ok(box.x0 <= mesh.x0 + 1e-6 && box.x1 >= mesh.x1 - 1e-6 && box.y0 <= mesh.y0 + 1e-6 && box.y1 >= mesh.y1 - 1e-6, `${name}: ${JSON.stringify({ box, mesh })}`)
    // …and is no bigger than the bezel around it (0.023 m on a dial, nothing on a screen).
    const slack = name === 'speedometer' || name === 'pressure' ? 0.016 : 1e-6
    for (const k of ['x0', 'x1', 'y0', 'y1'] as const) assert.ok(Math.abs(box[k] - mesh[k]) <= slack, `${name}.${k}: ${box[k]} vs ${mesh[k]}`)
  }
  cab.dispose()
})

test('velocímetro: la punta llega a las marcas de 5 km/h y deja los números libres desde el asiento', () => {
  const cab = new CabInterior(new THREE.Scene())
  const dial = cab.group.children.find(o => o instanceof THREE.Mesh &&
    o.geometry instanceof THREE.CircleGeometry && o.geometry.parameters.radius === 0.195) as THREE.Mesh<THREE.CircleGeometry>
  const holder = (cab as unknown as { speedNeedle: THREE.Object3D }).speedNeedle.children[0]
  const points = (holder.children[0] as THREE.Mesh).geometry.getAttribute('position')
  // Proyectar desde el ojo a través de la aguja hasta el esmalte. La separación
  // entre la aguja y su esfera desplaza la lectura hacia el borde más cercano.
  const p = new THREE.Vector3()
  for (let speedKmh = 0; speedKmh <= 120; speedKmh += 5) {
    cab.update(4, { speedKmh, notch: 0, doorsOpenAmount: 0, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 })
    cab.group.updateMatrixWorld(true)
    const eye = dial.worldToLocal(new THREE.Vector3())
    let tip = 0
    for (let i = 0; i < points.count; i++) {
      p.fromBufferAttribute(points, i).applyMatrix4(holder.children[0].matrixWorld)
      dial.worldToLocal(p)
      p.lerp(eye, -p.z / (eye.z - p.z))
      tip = Math.max(tip, p.length() * 128 / dial.geometry.parameters.radius)
    }
    // Radio en téxeles. La marca más corta llega a 52 y las cifras empiezan en 61.
    assert.ok(tip >= 52 && tip < 60, `${speedKmh} km/h · ${tip}`)
  }
  cab.dispose()
})

test('D4-1: la lente amplia de 4:3 y 16:10 sale de CAB_INSTRUMENT_EXTENT, no de un ángulo escrito', () => {
  const b = wideBounds(CAB_FRAMING, CAB_INSTRUMENT_EXTENT)
  for (const [w, h, lo, hi] of [[640, 480, 56, 58], [1024, 768, 56, 58], [1280, 800, 50, 53], [1440, 900, 50, 53]] as const) {
    const inp = real(w, h, [], NO_SAFE, 'wide')
    const f = solveFraming(inp)
    // Closed form: the tightest lens that holds the lip, the lowest instrument and the outermost one.
    const t = Math.max((b.top - b.bottom) / 2, b.side / (w / h))
    assert.ok(Math.abs(Math.tan((f.fovY * Math.PI) / 360) - t) < 1e-9, `${w}×${h}: ${f.fovY}`)
    assert.ok(Math.abs(f.shiftY - Math.min(WIDE_FRAMING.maxShift, -(b.top + b.bottom) / (2 * t))) < 1e-9)
    assert.ok(f.fovY > lo && f.fovY < hi, `${w}×${h}: ${f.fovY}°`)
    const m = measureFraming(inp, f)
    // The header shrinks to the visor's lip — kept, never gone (Yui) — and the glass grows.
    assert.ok(m.headerPct <= 15 && m.headerPct >= 3, `${w}×${h}: cabecera ${m.headerPct} %`)
    if (w / h < 1.5) assert.ok(m.moonOnScreenPct >= 52, `${w}×${h}: luna ${m.moonOnScreenPct} %`)
    assert.equal(m.view, 'wide')
  }
  // Move the 戸締 strip out by 0.05 and the 4:3 lens opens with it; lower the
  // speedometer and the 16:10 lens follows. Nothing else holds it.
  const inp43 = real(640, 480, [], NO_SAFE, 'wide')
  const a = CAB_INSTRUMENT_EXTENT.annunciators
  const wider = { ...CAB_INSTRUMENT_EXTENT, annunciators: { ...a, x0: a.x0 - 0.05 } }
  assert.ok(solveFraming({ ...inp43, instruments: wider }).fovY > solveFraming(inp43).fovY + 1)
  const sp = CAB_INSTRUMENT_EXTENT.speedometer
  const lower = { ...CAB_INSTRUMENT_EXTENT, speedometer: { ...sp, y0: sp.y0 - 0.05 } }
  const inp1610 = real(1280, 800, [], NO_SAFE, 'wide')
  assert.ok(solveFraming({ ...inp1610, instruments: lower }).fovY > solveFraming(inp1610).fovY + 1)
  // And the classic view is still the 68° of today, whatever the extent says.
  assert.deepEqual(solveFraming({ ...inp43, view: 'classic', instruments: wider }), solveFraming({ ...inp43, view: 'classic' }))
  assert.equal(solveFraming({ ...inp43, view: 'classic' }).fovY, 68)
})

test('D4-1: instrumentos dentro y centro de la luna sin HUD, en los seis formatos y las dos vistas', () => {
  for (const [w, h, safe, rects] of HUDS) {
    const name = `${w}×${h}${safe.left ? ' isla' : ''}`
    const hud = hudOf(rects)
    const classicIn = real(w, h, hud, safe, 'classic')
    const wideIn = real(w, h, hud, safe, 'wide')
    const classic = measureFraming(classicIn, solveFraming(classicIn))
    const wideF = solveFraming(wideIn)
    const wide = measureFraming(wideIn, wideF)
    // Every mandatory instrument at least 95 % inside the frame, 2 % in from its edges.
    assert.ok(wide.instrumentsInFrame! >= 95, `${name}: ${JSON.stringify(wide.instruments)}`)
    // Out of every HUD rect where the classic view keeps it out (≥ 95 %), and
    // where it does not, never below half of what the classic shows of it.
    const floor = instrumentFloor(classic.instruments as Parameters<typeof instrumentFloor>[0])
    for (const [inst, share] of Object.entries(classic.instruments!)) {
      const got = wide.instruments![inst].clear
      if (share.clear >= 95) assert.ok(got >= 95, `${name} ${inst}: ${got} %`)
      else assert.ok(got >= share.clear / 2 && got >= floor[inst as keyof typeof floor], `${name} ${inst}: ${got} % (clásica ${share.clear} %)`)
    }
    // The view it reports is the one it framed.
    assert.equal(wideF.view, 'wide', name)
    assert.equal(wide.view, 'wide', name)
    // The track is never under the HUD on the phones, in either view.
    if (PHONES.has(`${w}×${h}`)) {
      assert.equal(classic.hudInCorePx, 0, `${name} clásica`)
      assert.equal(wide.hudInCorePx, 0, `${name} amplia`)
    }
    // The wide view is a crop: it never opens past the game's 68°.
    assert.ok(wideF.fovY <= 68 + 1e-9)
    assert.ok(Math.abs(wideF.shiftY) <= WIDE_FRAMING.maxShift + 1e-9)
  }
})

/**
 * A real HUD at another width: what is anchored right (x0 past the middle)
 * moves with the right edge, the full-width bars stretch, the rest stays.
 * Their heights do not depend on the width, so this is the HUD the page lays
 * out at that size (its layout only switches at the `hud-rc` query).
 */
const hudAt = (base: RawRect[], baseW: number, w: number): ScreenRect[] =>
  hudOf(base).map((r) => {
    const right = r.x0 > baseW / 2
    const bar = r.x1 - r.x0 > baseW * 0.6
    return { ...r, x0: right ? r.x0 + w - baseW : r.x0, x1: right || bar ? r.x1 + w - baseW : r.x1 }
  })
const hudTable = (w: number, h: number, safe: SafeInsets) => HUDS.find(([a, b, c]) => a === w && b === h && c === safe)![3]

test('D4-1: barrido de aspectos 1,33 → 2,3 sin saltos de lente > 2° en ninguna vista, con el HUD real', () => {
  // The HUD each size really lays out: the desktop one at 800 high (its
  // layout from 4:3 to 2.3), the landscape-phone `hud-rc` one at 393 high
  // (it only exists past 3:2) — and none, for the lens alone.
  const sweeps: Array<[string, number, number, (w: number) => ScreenRect[]]> = [
    ['sin HUD', 400, 133, () => []],
    ['escritorio 800', 800, 133, (w) => hudAt(hudTable(1280, 800, NO_SAFE), 1280, w)],
    ['teléfono 393', 393, 151, (w) => hudAt(hudTable(852, 393, NO_SAFE), 852, w)],
  ]
  for (const [name, h, from, hudFor] of sweeps) {
    for (const view of ['classic', 'wide'] as const) {
      let prev: number | null = null
      for (let i = from; i <= 230; i++) {
        const w = Math.round((i / 100) * h)
        const f = solveFraming(real(w, h, hudFor(w), NO_SAFE, view))
        if (prev !== null) assert.ok(Math.abs(f.fovY - prev) <= 2, `${name} ${view} ${i / 100}: ${prev} → ${f.fovY}`)
        prev = f.fovY
      }
    }
  }
})

test('D4-1: el único salto que queda es la condición del acta cambiando de lado (480 de alto)', () => {
  // A 480-high desktop window is where the lever column meets the 次は
  // screen. At 640 the classic lens already leaves 8 % of 次は under it, so
  // the wide one may slide it further (down to half); from 646 px the
  // classic clears it, and the acta's own words — out of every HUD rect where
  // today it is — then hold the wide lens near 68°. No lens can be
  // continuous across that and keep both; this pins that it is the ONLY jump.
  const base = hudTable(640, 480, NO_SAFE)
  let prev: { fov: number; shares: Record<string, number> } | null = null
  let jumps = 0
  for (let i = 133; i <= 230; i++) {
    const w = Math.round((i / 100) * 480)
    const hud = hudAt(base, 640, w)
    const wideIn = real(w, 480, hud, NO_SAFE, 'wide')
    const f = solveFraming(wideIn)
    const classic = instrumentShares(wideIn, solveFraming({ ...wideIn, view: 'classic' }), CAB_INSTRUMENT_EXTENT)
    const shares = Object.fromEntries(Object.entries(classic).map(([k, v]) => [k, v.clear]))
    if (prev && Math.abs(f.fovY - prev.fov) > 2) {
      jumps++
      const flipped = Object.keys(shares).some((k) => (prev!.shares[k] >= 95) !== (shares[k] >= 95))
      assert.ok(flipped, `salto sin cambio de condición en ${i / 100}: ${prev.fov} → ${f.fovY}`)
    }
    prev = { fov: f.fovY, shares }
  }
  assert.ok(jumps <= 1, `${jumps} saltos`)
})

test('D4-1: la amplia no relaja la condición donde la clásica deja el instrumento entero', () => {
  // instrumentFloor: wholly clear stays ≥ 95; partly covered keeps ≥ half.
  const floor = instrumentFloor({
    speedometer: { inFrame: 100, clear: 100 },
    pressure: { inFrame: 100, clear: 95 },
    annunciators: { inFrame: 100, clear: 50 },
    next: { inFrame: 100, clear: 91.7 },
  })
  assert.equal(floor.speedometer, 95)
  assert.equal(floor.pressure, 95)
  assert.equal(floor.annunciators, 25)
  assert.ok(Math.abs(floor.next - 45.85) < 1e-9)
  // The clear core grows past 16:10 instead of switching on there.
  assert.equal(wideCoreShare(4 / 3), 0)
  assert.equal(wideCoreShare(1.6), 0)
  assert.ok(wideCoreShare(1.65) > 0 && wideCoreShare(1.65) < WIDE_FRAMING.clearCore)
  assert.equal(wideCoreShare(2), WIDE_FRAMING.clearCore)
})

test('D4-1: los chips de dentro de un display:contents cuentan para la amplia y la medida, no para la clásica', () => {
  // A minimal DOM: a layer with a contents wrapper holding two chips.
  type Fake = { classList: { contains: (c: string) => boolean }; children: Fake[]; rect: [number, number, number, number]; style: Record<string, string> }
  const el = (cls: string, rect: [number, number, number, number], style: Record<string, string> = {}, children: Fake[] = []): Fake => ({
    classList: { contains: (c: string) => cls.split(' ').includes(c) },
    children,
    rect,
    style: { display: 'block', visibility: 'visible', opacity: '1', backgroundColor: 'rgba(0, 0, 0, 0.5)', backdropFilter: 'none', ...style },
  })
  const chips = el('hud-left-stack', [0, 0, 0, 0], { display: 'contents', backgroundColor: 'rgba(0, 0, 0, 0)' }, [
    el('occupancy-chip', [12, 324, 130, 358]),
    el('score-chip', [12, 355, 82, 406]),
  ])
  const layer = el('hud', [0, 0, 640, 480], {}, [el('speed', [64, 408, 378, 472]), chips])
  const g = globalThis as unknown as { getComputedStyle?: (e: Fake) => Record<string, string> }
  const before = g.getComputedStyle
  g.getComputedStyle = (e: Fake) => e.style
  for (const f of [layer, chips, ...chips.children, ...layer.children]) {
    ;(f as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () =>
      ({ left: f.rect[0], top: f.rect[1], right: f.rect[2], bottom: f.rect[3], width: f.rect[2] - f.rect[0], height: f.rect[3] - f.rect[1] }) as DOMRect
  }
  try {
    const rects = readHudRects([layer as unknown as Element], 640)
    assert.deepEqual(
      rects.map((r) => [r.x0, r.y0, r.x1, r.y1, !!r.unboxed]),
      [[64, 408, 378, 472, false], [12, 324, 130, 358, true], [12, 355, 82, 406, true]],
    )
  } finally {
    g.getComputedStyle = before
  }
  // The classic lens never saw them and still does not: at 16:9 with the
  // desktop HUD, with or without them, the same lens to the last digit.
  const hud = hudAt(hudTable(1280, 800, NO_SAFE), 1280, 1422)
  const without = hud.filter((r) => !r.unboxed)
  assert.deepEqual(solveFraming(real(1422, 800, hud, NO_SAFE, 'classic')), solveFraming(real(1422, 800, without, NO_SAFE, 'classic')))
  // The measurement does count them: at 640×480 they sit on the 戸締 strip.
  const inp = real(640, 480, hudOf(hudTable(640, 480, NO_SAFE)), NO_SAFE, 'classic')
  const f = solveFraming(inp)
  const withChips = measureFraming(inp, f).instruments!.annunciators.clear
  const noChips = measureFraming({ ...inp, hud: inp.hud.filter((r) => !r.unboxed) }, f).instruments!.annunciators.clear
  assert.ok(withChips < noChips, `${withChips} vs ${noChips}`)
})

test('D4-1: la vista que se informa es la EFECTIVA, no la pedida', () => {
  const inp = real(640, 480, [], NO_SAFE, 'wide')
  assert.equal(solveFraming(inp).view, 'wide')
  // Asked for wide, framed classic: legacy wins, and with no instruments known there is no wide lens.
  assert.equal(solveFraming({ ...inp, legacy: true }).view, 'classic')
  assert.equal(measureFraming({ ...inp, legacy: true }, solveFraming({ ...inp, legacy: true })).view, 'classic')
  // Outside the cab the lens is the classic one, and the report says what the cab gets.
  const ext = solveFraming({ ...inp, mode: 'exterior' })
  assert.equal(ext.view, 'wide')
  assert.equal(ext.fovY, 68)
  assert.equal(solveFraming({ ...inp, view: 'classic' }).view, 'classic')
})

test('D4-1: legacy, exterior, CCTV y vertical sin pupitre compacto conservan el encuadre', () => {
  for (const [w, h, safe, rects] of HUDS) {
    const hud = hudOf(rects)
    for (const mode of ['exterior', 'platform'] as const) {
      const { view: _c, ...c } = solveFraming({ ...real(w, h, hud, safe, 'classic'), mode })
      const { view: _x, ...x } = solveFraming({ ...real(w, h, hud, safe, 'wide'), mode })
      assert.deepEqual(x, c, `${w}×${h} ${mode}`)
    }
    const legacy = solveFraming({ ...real(w, h, hud, safe, 'wide'), legacy: true })
    assert.equal(legacy.fovY, 68)
    assert.equal(legacy.shiftY, 0)
  }
  for (const [w, h] of [[390, 844], [375, 667], [800, 800]]) {
    const { view: _w, ...wide } = solveFraming(real(w, h, [], NO_SAFE, 'wide'))
    const { view: _c, ...classic } = solveFraming(real(w, h, [], NO_SAFE, 'classic'))
    assert.deepEqual(wide, classic, `${w}×${h}`)
  }
})

test('en vertical Amplia abre la vista hacia los mandos y mide la luna con la inclinación real', () => {
  const phone = { ...real(430, 932, [], NO_SAFE, 'wide'), portraitDesk: true }
  const lens = solveFraming(phone)
  assert.equal(lens.fovY, 78)
  assert.equal(lens.view, 'wide')
  assert.equal(lens.shiftY, 0)
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(lens.pitchDown!) - 11) < 1e-8)
  const cam = new THREE.PerspectiveCamera(lens.fovY, phone.width / phone.height, .01, 100)
  cam.rotation.x = -lens.pitchDown!
  cam.updateMatrixWorld()
  const y = (ty: number) => (1 - new THREE.Vector3(0, ty, -1).project(cam).y) * 50
  const top = y(phone.cab.glassTop)
  const bottom = y(phone.cab.glassBottom)
  const r = measureFraming(phone, lens, 1)
  assert.ok(Math.abs(r.headerPct - top) < .1)
  assert.ok(Math.abs(r.moonOnScreenPct - (bottom - top)) < .2)
  assert.ok(top < y(0) && y(0) < bottom)
  const tablet = solveFraming({ ...phone, width: 768, height: 1024 })
  assert.equal(tablet.fovY, 72)
  assert.ok(tablet.pitchDown! > 0 && tablet.pitchDown! < lens.pitchDown!)
})

test('el pupitre compacto no cambia la óptica de las otras cámaras, Clásica ni apaisado', () => {
  const phone = real(430, 932, [], NO_SAFE, 'wide')
  for (const input of [
    { ...phone, legacy: true }, { ...phone, view: 'classic' as const },
    real(932, 430, [], NO_SAFE, 'wide'), real(760, 760, [], NO_SAFE, 'wide'),
  ]) assert.deepEqual(solveFraming({ ...input, portraitDesk: true }), solveFraming(input))
  for (const mode of ['exterior', 'platform'] as const) {
    const lens = solveFraming({ ...phone, portraitDesk: true, mode })
    const classic = solveFraming({ ...phone, view: 'classic', mode })
    assert.deepEqual(lens, { ...classic, view: 'wide' })
  }
})
