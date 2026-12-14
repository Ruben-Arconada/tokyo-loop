import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CAB_SIDE_WINDOW, CAR_COUNT, CAR_LEN, HALF_W, TrainConsist, WINDSCREEN } from '../src/game/TrainConsist.ts'
import { CAB_FIT } from '../src/game/cabDimensions.ts'
import { Track } from '../src/game/Track.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

installRecordingDocument()
const track = new Track()
type Batch = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

function fixture() {
  const scene = new THREE.Scene()
  const train = new TrainConsist(scene, track, true, false)
  const meshes = scene.children[0].children as Batch[]
  assert.equal(train.visible, false)
  train.setVisible(true)
  train.update(.38, 0, 'left', 0)
  return { train, meshes }
}

test('the game leaves the conductor portrait to the poster, with no glass image on either cab', () => {
  const { meshes } = fixture()
  assert.equal(meshes.length, 10)
  assert.ok(meshes.every(m => !m.geometry.hasAttribute('driverPane')))
  const face = meshes.find(m => m.count === 2 && !m.castShadow)!
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof face.material.onBeforeCompile>[0]
  face.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  assert.doesNotMatch(shader.fragmentShader, /driverPortrait/)
  assert.match(shader.fragmentShader, /rollBounds/)
  assert.equal(face.material.transparent, false)
  assert.equal(face.material.depthTest, true)
  assert.equal(meshes.filter(m => m.material.transparent).length, 1)
})

test('both cabs have a recessed seat, a real bulkhead, controls and clear sightlines through both side windows', () => {
  const { train, meshes } = fixture()
  const glass = meshes.find(m => m.material.transparent)!
  const opaque = meshes.filter(m => !m.material.transparent)
  const side = CAB_SIDE_WINDOW
  for (const [end, car] of [0, CAR_COUNT - 1].entries()) {
    // Look in the frame of the real nose on a curve, including the reversed rear car.
    const pose = train.carMatrix(car).clone().multiply(new THREE.Matrix4().makeRotationY(end * Math.PI))
      .multiply(new THREE.Matrix4().makeTranslation(0, 0, CAR_LEN / 2))
    const local = pose.clone().invert()
    const toWorld = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(pose)
    const cast = (from: THREE.Vector3, to: THREE.Vector3) =>
      new THREE.Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to)).intersectObjects(opaque, false)
    const depth = (x: number, y: number) => {
      const first = cast(toWorld(x, y, 2), toWorld(x, y, -2))[0]
      assert.ok(first)
      return first.point.applyMatrix4(local).z
    }
    const back = depth(-.65, 3.21)
    assert.ok(back < -CAB_FIT.eyeBehindNose - .85 && back > -1.8)
    const seat = depth(0, CAB_FIT.eyeHeight - .54)
    assert.ok(seat < -CAB_FIT.eyeBehindNose && seat > back + .5)
    // Nothing baked into the glass can double the moving grips.
    assert.ok(depth(CAB_FIT.handlesX, 2.54) < -CAB_FIT.eyeBehindNose)
    for (const z of [side.z0 + .22, side.z1 - .22]) {
      for (const sign of [-1, 1]) {
        assert.equal(cast(toWorld(sign * 3, 3.15, z), toWorld(-sign * 3, 3.15, z)).length, 0)
      }
    }
    const film = new THREE.Matrix4()
    for (const [index, sign] of [0, -1, 1].entries()) {
      glass.getMatrixAt(glass.count - 6 + end * 3 + index, film)
      film.premultiply(local)
      const point = new THREE.Vector3().setFromMatrixPosition(film)
      const expected = sign ? new THREE.Vector3(sign * (HALF_W + .012), (side.y0 + side.y1) / 2, (side.z0 + side.z1) / 2)
        : new THREE.Vector3(0, WINDSCREEN.centreY, WINDSCREEN.z)
      assert.ok(point.distanceTo(expected) < .001)
      assert.ok(Math.abs(film.elements[8] - sign) < .001)
      assert.ok(Math.abs(film.elements[10] - (sign ? 0 : 1)) < .001)
    }
  }
})
