import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { PerspectiveCamera, Scene, Vector3, type Mesh, type ShaderMaterial } from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'
import { WindscreenClip } from '../src/game/windscreenClip.ts'
import { WindshieldFX } from '../src/game/WindshieldFX.ts'

// Use the real opening and rig, with the same extension resolution as cabBake.test.
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\.\\.?\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}`))
const canvases = installRecordingDocument()
const { CabInterior, CAB_ROOM } = await import('../src/game/CabInterior.ts')
const { Precipitation } = await import('../src/game/Precipitation.ts')
const cab = new CabInterior(new Scene(), { cabBake: 'legacy', cabCeil: true, cabSky: false })
const camera = new PerspectiveCamera(51.5, 932 / 430, 0.1, 2000)
camera.projectionMatrix.elements[9] = -0.285
const pane = new WindscreenClip()

function look(yaw: number, pitch: number) {
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  cab.windscreenNdc(camera, pane)
}

/** The actual canvas path, in the coordinates of the 1864 × 860 capture. */
function contains(x: number, y: number) {
  let inside = false
  for (let i = 0; i < pane.count; i++) {
    const a = pane.points[i]
    const b = pane.points[(i + 1) % pane.count]
    const u = x / 932 - 1
    const v = 1 - y / 430
    if ((a.y > v) !== (b.y > v) && u < a.x + (b.x - a.x) * (v - a.y) / (b.y - a.y)) inside = !inside
  }
  return inside
}

test('looking down across the cab keeps snow off the sloping sill and gauges', () => {
  look(0.435138412, -0.345811398)
  // This speck is inside the bounding box, but below the glass at this x.
  assert.ok(735 / 932 - 1 > pane.x0 && 1 - 280 / 430 > pane.y0)
  assert.equal(contains(735, 280), false)
  assert.equal(contains(1235, 392), false)
  assert.equal(contains(1140, 155), true)
  look(0, 0)
  assert.equal(contains(932, 70), false, 'the stowed blind')
  assert.equal(contains(932, 250), true)
})

test('corners behind the eye never wrap the front glass over a side instrument', () => {
  for (const sign of [-1, 1]) {
    look(sign * 1.31, 0.1)
    assert.ok(pane.count >= 3)
    assert.equal(contains(sign > 0 ? 887 : 977, 315), false)
    assert.equal(contains(sign > 0 ? 1770 : 94, 315), true)
    for (let i = 0; i < pane.count; i++) {
      const { x, y } = pane.points[i]
      assert.ok(Math.abs(x) <= 1 + 1e-10 && Math.abs(y) <= 1 + 1e-10)
    }
  }
  look(Math.PI, 0)
  assert.equal(pane.count, 0)
})

test('the 3D weather mask follows the room, including a displaced and tilted eye', () => {
  const saved = camera.position.clone()
  camera.position.set(0.02, -0.01, 0.015)
  look(1.2, -0.33)
  for (const [x, z, outside] of [
    [-1.726, -0.368, false], // in front of the side meter
    [-1.392, -1.779, false], // in front of the desk
    [-CAB_ROOM.halfW - 0.01, -1, true],
    [CAB_ROOM.halfW + 0.01, -1, true],
    [0, CAB_ROOM.screenZ - 0.01, true],
  ] as const) {
    const p = new Vector3(x, 0, z).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(pane.cabFromView)
    assert.equal(Math.max(Math.abs(p.x), p.z) >= 1, outside)
  }
  camera.position.copy(saved)
})

test('the weather curtain masks only the cab view and keeps rain edges defined on mobile GPUs', () => {
  const scene = new Scene()
  const curtain = new Precipitation(scene)
  const mat = (scene.children[0] as Mesh).material as ShaderMaterial
  curtain.setCabView(pane.cabFromView)
  assert.equal(mat.uniforms.uNearFade.value, 1)
  assert.equal(mat.uniforms.uCabFromView.value, pane.cabFromView)
  curtain.setCabView(null)
  assert.equal(mat.uniforms.uNearFade.value, 0)
  for (const shader of [mat.vertexShader, mat.fragmentShader]) {
    for (const [, lo, hi] of shader.matchAll(/smoothstep\(([\d.]+),\s*([\d.]+),/g)) {
      assert.ok(Number(lo) < Number(hi), `undefined smoothstep edges: ${lo}, ${hi}`)
    }
  }
})

test('snow, rain and flare use the clipped outline, with no stale paint after a head sweep', () => {
  Object.assign(globalThis, { window: { innerWidth: 932, innerHeight: 430, devicePixelRatio: 2 } })
  const mount = { querySelector: () => null, insertBefore: (c: HTMLCanvasElement) => Object.assign(c, { style: {} }) }
  const first = canvases.length
  const fx = new WindshieldFX(mount as unknown as HTMLElement)
  const { lines } = canvases[first]
  let lastRight = 0
  for (const [yaw, snow] of [[0.435, true], [-1.2, false]] as const) {
    look(yaw, -0.346)
    const from = lines.length
    fx.update(0.2, 1, snow, 0.9, true, pane, { flare: 0.5, flareX: 0, flareY: 0, coreMul: 1 })
    const ops = lines.slice(from)
    assert.equal(ops.filter(l => l.startsWith('lineTo(')).length, pane.count - 1)
    assert.ok(ops[0].startsWith('clearRect('))
    const [x, , width] = ops[0].slice('clearRect('.length, -1).split(',').map(Number)
    assert.ok(x + width >= lastRight, 'also erase the old right edge after looking left')
    lastRight = (pane.x1 + 1) * canvases[first].width / 2
    assert.ok(ops.indexOf('clip()') > 0 && ops.findIndex(l => l.startsWith('drawImage(')) > ops.indexOf('clip()'))
    assert.equal(ops.at(-1), 'restore()')
  }
})
