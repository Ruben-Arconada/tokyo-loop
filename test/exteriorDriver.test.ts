import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { TrainConsist, WINDSCREEN } from '../src/game/TrainConsist.ts'
import type { Track } from '../src/game/Track.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

test('only the two outward triangles of the leading windscreen carry the driver', () => {
  installRecordingDocument()
  const scene = new THREE.Scene()
  const train = new TrainConsist(scene, {} as Track, true, false)
  const group = scene.children[0]
  const legacy = new THREE.Scene()
  new TrainConsist(legacy, {} as Track, true, false, false)
  assert.equal(legacy.children[0].children.length, 9)
  assert.equal(group.children.length, 10)
  assert.equal(group.children.filter(o => (o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.transparent).length, 1)
  assert.equal(train.visible, false)
  const panes = group.children.filter(o => (o as THREE.Mesh).geometry.hasAttribute('driverPane'))
  assert.equal(panes.length, 1)
  const pane = panes[0] as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  assert.equal(pane.count, 2)
  assert.equal(pane.material.transparent, false)
  assert.equal(pane.material.depthTest, true)
  assert.equal(pane.castShadow, false)
  const pos = pane.geometry.getAttribute('position')
  const mask = pane.geometry.getAttribute('driverPane')
  let marked = 0
  for (const i of pane.geometry.index!.array) {
    if (!mask.getX(i)) continue
    marked++
    assert.ok(pos.getZ(i) > WINDSCREEN.z)
    assert.ok(Math.abs(Math.abs(pos.getX(i)) - WINDSCREEN.outer) < 1e-5)
    assert.ok(Math.abs(Math.abs(pos.getY(i) - WINDSCREEN.centreY) - WINDSCREEN.paneH / 2) < 1e-5)
  }
  assert.equal(marked, 6)
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof pane.material.onBeforeCompile>[0]
  pane.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  assert.match(shader.vertexShader, /gl_InstanceID == 0 && driverPane > 0.5/)
  assert.match(shader.fragmentShader, /texture2D\(driverPortrait, vDriver.xy\)/)
  const texture = shader.uniforms.driverPortrait.value as THREE.CanvasTexture
  assert.equal(texture.image.width, 128)
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace)
  const { x: eye, y: height, z: depth, w: eyeUV } = shader.uniforms.driverLayout.value as THREE.Vector4
  assert.equal(eye, 3.15)
  // From the lowest frontal orbit, the visor and both gloves remain in view.
  const cameraY = 2.8 + 36 * Math.sin(0.18)
  const cameraZ = 36 * Math.cos(0.18) - 29.76
  const project = (v: number) => {
    const y = eye + (v - eyeUV) * height
    return y + (cameraY - y) * depth / (cameraZ + depth)
  }
  assert.ok(project(1) < WINDSCREEN.top)
  assert.ok(project(0.2) > WINDSCREEN.bottom)
})
