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
installRecordingDocument()
;(globalThis as { window?: unknown }).window = { location: { search: '' } }
const { Track } = await import('../src/game/Track.ts')
const { junctionFrame, junctionT } = await import('../src/game/junctionLayout.ts')
const { JunctionCrowd } = await import('../src/game/JunctionCrowd.ts')
const { Passengers } = await import('../src/game/Passengers.ts')
const track = new Track()
const frame = junctionFrame(track)
const inverse = frame.clone().invert()
const at = (z: number) => new THREE.Vector3(0, 7, z).applyMatrix4(frame)
type CrowdMesh = InstanceType<typeof JunctionCrowd>['mesh']

test('peatones de Tokio comparten el atlas del andén y se apagan al salir del viaducto', () => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, .1, 500)
  const p = new Passengers(scene, track, camera, true)
  const mesh = scene.getObjectByName('tokyo-junction-pedestrians') as CrowdMesh
  const offsets = mesh.geometry.attributes.aOffset as THREE.InstancedBufferAttribute
  assert.ok(mesh.userData.dynamic)
  assert.equal(mesh.visible, false)
  const source = scene.children.find(c => c !== mesh && (c as THREE.Mesh).material === mesh.material) as CrowdMesh
  assert.equal(mesh.geometry.attributes.position, source.geometry.attributes.position)
  assert.equal(mesh.material.uniforms.uMap.value, p.drySheet)
  p.setWet(true)
  assert.equal(mesh.material.uniforms.uMap.value, p.prebakeWet())

  const view = (z: number, hour: number, direction = 1) => {
    camera.position.copy(at(z))
    camera.lookAt(at(z + direction))
    p.update(.1, hour < 6 ? 1 : 0, {
      targetStation: 17, distanceToTarget: 230 - z, distanceBehind: 230 + z, stopped: false, doorsOpen: 0, doorsClosing: false,
      speed01: .7, eyeT: junctionT(track) + z / track.getLength(), hour,
    })
  }
  view(-220, 8)
  assert.equal(offsets.version, 0)
  view(-90, 8)
  assert.ok(mesh.visible)
  assert.equal(mesh.geometry.instanceCount, 48)
  view(-70, 2)
  assert.equal(mesh.geometry.instanceCount, 48, 'sin relevos en el encuadre')
  const version = offsets.version
  view(110, 2)
  assert.equal(mesh.visible, false)
  view(230, 2)
  assert.equal(mesh.geometry.instanceCount, 0)
  assert.equal(offsets.version, version)
  view(90, 2, -1)
  assert.ok(mesh.visible)
  assert.equal(mesh.geometry.instanceCount, 28)
  assert.equal(mesh.material.uniforms.uNight.value, 1)
  const off = new THREE.Scene()
  new Passengers(off, track, camera, false)
  assert.equal(off.getObjectByName(mesh.name), undefined)
})

test('cuatro aceras de Tokio, paseos continuos sin cruces ni solapes al girar', () => {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('aDrawing', new THREE.InstancedBufferAttribute(new Int8Array(2), 2))
  const sprites = new THREE.Mesh(geo, new THREE.ShaderMaterial())
  const crowd = new JunctionCrowd(track, sprites, 1)
  const cam = new THREE.PerspectiveCamera(70, 1, .1, 400)
  cam.position.copy(at(-90))
  cam.lookAt(at(0))
  cam.updateMatrixWorld()
  const view = new THREE.Frustum().setFromProjectionMatrix(cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse))
  const g = crowd.mesh.geometry
  const prev = Array.from({length: 48}, () => new THREE.Vector3())
  const p = new THREE.Vector3()
  for (let t = 0; t <= 82; t += .5) {
    crowd.update(t, 8, cam.position, view)
    assert.equal(g.instanceCount, 48)
    const counts = [0, 0, 0, 0]
    for (let i = 0; i < g.instanceCount; i++) {
      p.fromBufferAttribute(g.attributes.aOffset, i).applyMatrix4(inverse)
      counts[Number(p.x > 0) + 2 * Number(p.z > 0)]++
      assert.ok(Math.abs(p.x) >= 10.3 && Math.abs(p.x) <= 13.8)
      assert.ok(Math.abs(p.z) >= 16 && Math.abs(p.z) <= 61)
      assert.ok(Math.abs(p.y + .32) < 1e-5)
      const stride = Math.abs(g.attributes.aDrawing.getX(i))
      assert.ok(stride >= 3 && stride <= 14)
      if (t) assert.ok(p.distanceTo(prev[i]) > .52 && p.distanceTo(prev[i]) < .75)
      for (let j = 0; j < i; j++) assert.ok(p.distanceToSquared(prev[j]) > 1)
      prev[i].copy(p)
    }
    assert.deepEqual(counts, [12, 12, 12, 12])
  }
})
