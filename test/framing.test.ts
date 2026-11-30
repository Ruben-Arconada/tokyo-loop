import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  FRAMING,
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
    { fovY: 68, fovX: 0, shiftY: 0 },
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
