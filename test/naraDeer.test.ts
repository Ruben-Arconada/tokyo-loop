import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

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
const canvases = installRecordingDocument()
;(globalThis as { window?: unknown }).window = { location: { search: '' } }
const { Track, groundHeightAt } = await import('../src/game/Track.ts')
const { NaraDeer, requestSenbei } = await import('../src/game/NaraDeer.ts')
const { ELBOW, SOD } = await import('../src/game/deerSenbei.ts')
const { ART_KIT_UNIFORMS } = await import('../src/game/ArtKit.ts')
const { ART_STATION } = await import('../src/game/artStations.ts')
const { STREET } = await import('../src/game/streetLife.ts')
const { CORRIDOR } = await import('../src/game/corridorLayout.ts')
const { onArtGround } = await import('../src/game/cityFabricLayout.ts')
const { CAB_OFFSET } = await import('../src/game/TrainConsist.ts')
const track = new Track()
const nara = track.markerFor(ART_STATION.nara).tFraction

function scene() {
  const root = new THREE.Group()
  const cast = new NaraDeer(root, track)
  const mesh = root.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
  const camera = new THREE.PerspectiveCamera(54, 932 / 430, 0.1, 1000)
  const t = nara + CAB_OFFSET / track.getLength()
  camera.position.copy(track.pointAt(t))
  camera.position.y += 3.15
  camera.lookAt(camera.position.clone().add(track.tangentAt(t)))
  camera.updateMatrixWorld()
  const shader = {
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    uniforms: {},
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  mesh.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const joints = shader.uniforms.uDeer.value as THREE.Matrix4[]
  return { root, cast, mesh, camera, joints, shader }
}

test('Nara · una sola malla, hoja de 256 y dos distancias sin reescrituras', () => {
  const { root, cast, mesh, camera, joints } = scene()
  const positions = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  assert.equal(root.children.length, 1)
  assert.equal(mesh.userData.semanticGroup, 'nara-sika')
  assert.equal(mesh.castShadow, false)
  assert.equal(mesh.material.isMeshLambertMaterial, true)
  assert.equal(canvases.at(-1)?.width, 256)
  assert.equal(canvases.at(-1)?.height, 256)
  assert.equal(mesh.material.map!.image, canvases.at(-1))
  assert.ok(canvases.at(-1)?.lines.some((line) => line.includes('鹿せんべい')))
  assert.ok(cast.report.triangles <= 6000 && cast.report.coarse <= 4500)
  assert.deepEqual(mesh.userData.seedTable, scene().mesh.userData.seedTable)
  const snapshot = positions.array.slice()
  cast.beforeRender(camera, 860, 0.66)
  assert.ok(mesh.visible)
  assert.equal(mesh.geometry.drawRange.count, mesh.geometry.index!.count)
  const head = joints[2].clone()
  camera.position.y += 155
  cast.beforeRender(camera, 430, 0.66)
  assert.equal(mesh.geometry.drawRange.count, 3 * cast.report.coarse)
  assert.ok(cast.report.coarse < cast.report.triangles)
  cast.beforeRender(camera, 430, 0.71)
  assert.ok(joints[2].equals(head))
  cast.beforeRender(camera, 430, 1.3)
  assert.ok(!joints[2].equals(head))
  camera.position.y += 200
  cast.beforeRender(camera, 430, 4)
  assert.equal(mesh.visible, false)
  assert.equal(positions.version, 0)
  assert.deepEqual(positions.array, snapshot)
})

test('Nara · las normales acompañan la reverencia y la nieve comparte el estado del entorno', () => {
  const { mesh, shader } = scene()
  const normals = mesh.geometry.getAttribute('normal')
  const joint = mesh.geometry.getAttribute('joint')
  const snow = mesh.geometry.getAttribute('powder')
  assert.ok(normals.array instanceof Int8Array && normals.normalized)
  assert.equal(shader.uniforms.uSnow, ART_KIT_UNIFORMS.uKitSnow)
  assert.equal(shader.uniforms.uSnowColor, ART_KIT_UNIFORMS.uKitSnowColor)
  assert.equal(shader.uniforms.uDusk, ART_KIT_UNIFORMS.uKitGlow)
  assert.match(shader.vertexShader, /mat3\(pose\) \* normal/)
  assert.match(shader.fragmentShader, /#include <lights_fragment_begin>/)
  const n = new THREE.Vector3()
  for (let i = 0; i < normals.count; i++) {
    assert.ok(Math.abs(n.fromBufferAttribute(normals, i).length() - 1) < 0.01)
    if (joint.getX(i) < 8 && mesh.geometry.getAttribute('position').getY(i) > 0.03)
      assert.equal(snow.getX(i), 0, 'la nieve cubre el suelo sin blanquear el pelaje')
  }
})

test('Nara · proporciones de la vendedora, el adulto y la cría, con los cascos apoyados', () => {
  const { mesh, joints } = scene()
  const pos = mesh.geometry.getAttribute('position')
  const joint = mesh.geometry.getAttribute('joint')
  const uv = mesh.geometry.getAttribute('uv')
  const p = new THREE.Vector3()
  const bodies = [new THREE.Box3(), new THREE.Box3()]
  const portrait = new THREE.Box3()
  for (let i = 0; i < pos.count; i++) {
    const j = joint.getX(i)
    p.fromBufferAttribute(pos, i).applyMatrix4(joints[j])
    if (j === 0 || j === 4) bodies[j / 4].expandByPoint(p)
    if (j === 9 && uv.getX(i) <= 110 / 256 && uv.getY(i) < 1 - 62 / 256) portrait.expandByPoint(p)
  }
  // 101 design pixels taken from the same 192-pixel upright as Passengers.
  assert.ok(Math.abs(portrait.max.y - portrait.min.y - (101 * 1.72) / 192) < 1e-5)
  for (const body of bodies) assert.ok(Math.abs(body.min.y - SOD) < 1e-5)
  const adult = bodies[0].max.y - SOD,
    fawn = bodies[1].max.y - SOD
  assert.ok(adult > 0.8 && adult < 0.9)
  assert.ok(fawn > 0.5 && fawn < 0.65 && fawn < 0.7 * adult)
})

test('Nara · el parque sigue el suelo, detrás de la valla y antes de las calles, en terreno sin casas', () => {
  const { cast, mesh, camera, joints } = scene()
  cast.beforeRender(camera, 860, 0)
  const pos = mesh.geometry.getAttribute('position'),
    joint = mesh.geometry.getAttribute('joint')
  const p = new THREE.Vector3()
  let near = Infinity,
    far = -Infinity,
    along = -Infinity,
    sink = Infinity
  const at = track.pointAt(nara),
    tangent = track.tangentAt(nara)
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(joints[joint.getX(i)]).applyMatrix4(mesh.matrix)
    let s = tangent.dot(p.clone().sub(at))
    let off = 0,
      y = 0
    // Correct for the slight bend; test against the running line at each foot.
    for (let k = 0; k < 3; k++) {
      const t = nara + s / track.getLength(),
        here = track.pointAt(t),
        dir = track.tangentAt(t),
        delta = p.clone().sub(here)
      s += dir.dot(delta)
      off = -dir.z * delta.x + dir.x * delta.z
      y = groundHeightAt(here.y, off)
    }
    near = Math.min(near, off)
    far = Math.max(far, off)
    along = Math.max(along, s)
    sink = Math.min(sink, p.y - y)
    assert.ok(Math.abs(y - mesh.position.y) < 1e-5)
    assert.ok(onArtGround(track, nara + s / track.getLength()))
  }

  assert.ok(near > CORRIDOR.fence.right + 0.1 && far < 18, JSON.stringify({ near, far }))
  assert.ok(along < STREET.stationHalf - STREET.bodyR, JSON.stringify({ along }))
  assert.ok(sink < -0.1)
})

test('Nara · la galleta precede a dos reverencias distintas, patas fijas y hocicos visibles al parar', () => {
  const { cast, mesh, camera, joints } = scene()
  const nose = (i: number) => new THREE.Vector3(1.345, 2.126, 0).applyMatrix4(joints[i + 2])
  const roots = [joints[0].clone(), joints[4].clone()]
  const pos = mesh.geometry.getAttribute('position')
  const joint = mesh.geometry.getAttribute('joint')
  const headVertices = Array.from({ length: pos.count }, (_, i) => i).filter(
    (i) => joint.getX(i) === 2 || joint.getX(i) === 6,
  )
  const p = new THREE.Vector3()
  const counter = new THREE.Box3(
    new THREE.Vector3(-0.629, SOD + 0.622, -0.752),
    new THREE.Vector3(0.629, SOD + 0.708, -0.082),
  )
  const y: number[][] = [[], []]
  const elbow = new THREE.Vector3(ELBOW[0], ELBOW[1], -0.411)
  for (let frame = 0; frame <= 378; frame++) {
    const t = frame / 60
    cast.beforeRender(camera, 860, t)
    assert.ok(elbow.clone().applyMatrix4(joints[8]).distanceTo(elbow) < 1e-6)
    for (const i of headVertices) {
      p.fromBufferAttribute(pos, i).applyMatrix4(joints[joint.getX(i)])
      assert.ok(!counter.containsPoint(p), 'la cabeza no atraviesa el tablero')
    }
    for (const [i, j] of [0, 4].entries()) {
      assert.ok(joints[j].equals(roots[i]))
      const n = nose(j)
      // Measure the nod in model space so a smaller fawn still has to bow fully.
      y[i].push((n.y - SOD) / roots[i].getMaxScaleOnAxis())
      assert.ok(n.y > SOD + 0.39)
      assert.ok(n.z > -0.084, 'hocico delante del mostrador')
      const screen = n.applyMatrix4(mesh.matrix).project(camera)
      assert.ok(screen.x > 0.3 && screen.x < 0.73 && Math.abs(screen.y) < 0.45)
    }
  }

  assert.equal(requestSenbei(0.57), 1)
  assert.equal(requestSenbei(5.5), 0)
  assert.ok(y[0][34] - y[0][82] > 0.94 && y[1][34] - y[1][82] < 0.1)
  assert.ok(y[1][34] - y[1][111] > 0.85)
  assert.ok(y[1][164] - y[1][180] > 0.79)
  assert.ok(y[1][206] - y[1][238] > 0.63)
})
