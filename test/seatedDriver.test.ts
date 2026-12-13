import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DRIVER_SHOULDER, SeatedDriver } from '../src/game/SeatedDriver.ts'

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
function parts(driver: SeatedDriver) {
  const result: Part[] = []
  driver.group.traverseVisible(node => {
    if (node instanceof THREE.Mesh) result.push(node)
  })
  return result
}

test('the seated body and chair use two unlit opaque draws and hide the head in cab', () => {
  const driver = new SeatedDriver(7)
  const meshes = parts(driver)
  assert.equal(meshes.length, 2)
  assert.equal(driver.group.userData.dynamic, true)
  assert.equal(meshes[0].material, meshes[1].material)
  let triangles = 0
  for (const mesh of meshes) {
    assert.ok(mesh.material.isMeshBasicMaterial)
    assert.equal(mesh.material.map, null)
    assert.equal(mesh.material.transparent, false)
    assert.equal(mesh.material.fog, false)
    assert.equal(mesh.renderOrder, 7)
    assert.ok(mesh.frustumCulled && !mesh.castShadow)
    const { position, color } = mesh.geometry.attributes
    assert.equal(position.count, color.count)
    assert.ok(position.array.every(Number.isFinite) && color.array.every(Number.isFinite))
    const index = mesh.geometry.index!
    assert.ok(index.array.every(i => i < position.count))
    triangles += index.count / 3
  }
  assert.ok(triangles <= 1500)
  assert.equal(driver.head.visible, false)
  driver.head.visible = true
  assert.equal(parts(driver).length, 3)
  driver.group.updateMatrixWorld(true)
  const portrait = new THREE.Box3().setFromObject(driver.head)
  assert.ok(portrait.min.y < 0 && portrait.max.y > 0)
  driver.update(new THREE.Color(), 0, 0, 0)
  assert.equal(driver.head.visible, false)
})

test('shoes and pedestal rest on the lining and clear the desk while both shoulders follow the waist', () => {
  const driver = new SeatedDriver(0)
  const seat = parts(driver).find(m => m.parent === driver.group)!
  const pos = seat.geometry.attributes.position
  const onFloor = new Set<number>()
  const surface = -1.95 + 0.11 / 2
  for (let i = 0; i < pos.count; i++) {
    assert.ok(pos.getY(i) >= surface - 1e-6)
    assert.ok(pos.getZ(i) > -1.02 + 0.08 / 2)
    if (pos.getY(i) < surface + 1e-6) onFloor.add(pos.getZ(i) < -0.5 ? Math.sign(pos.getX(i)) : 0)
  }
  assert.deepEqual(onFloor, new Set([-1, 0, 1]))
  const initial = seat.matrixWorld.clone()
  const tint = new THREE.Color(0.7, 0.58, 0.39)
  for (const sign of [-1, 1]) {
    const shoulder = new THREE.Vector3(sign * DRIVER_SHOULDER.x, DRIVER_SHOULDER.y, DRIVER_SHOULDER.z)
    const atRest = shoulder.clone().add(new THREE.Vector3(0, -1.1, 0.04))
    for (const motion of [-1, 0, 1]) {
      driver.update(tint, motion * 0.011, motion * 0.006, motion * 0.017)
      driver.group.updateMatrixWorld(true)
      assert.ok(seat.matrixWorld.equals(initial))
      assert.ok(seat.material.color.equals(tint))
      const shift = driver.torso.localToWorld(shoulder.clone()).distanceTo(atRest)
      assert.ok(motion === 0 ? shift < 1e-6 : shift > 0 && shift < 0.02)
    }
  }
})

test('the body releases its three geometries and one shared material, including the hidden portrait', () => {
  const driver = new SeatedDriver(0)
  new THREE.Group().add(driver.group)
  driver.head.visible = true
  const meshes = parts(driver)
  let geometries = 0, materials = 0
  for (const mesh of meshes) mesh.geometry.addEventListener('dispose', () => geometries++)
  meshes[0].material.addEventListener('dispose', () => materials++)
  driver.head.visible = false
  driver.dispose()
  assert.equal(driver.group.parent, null)
  assert.equal(geometries, 3)
  assert.equal(materials, 1)
})
