import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CabDriver, type Grip } from '../src/game/CabDriver.ts'
import type { DriverInput } from '../src/game/driverGestures.ts'

function driverFixture(crafted = true) {
  const grip = (x: number): Grip => {
    const pivot = new THREE.Object3D()
    pivot.position.set(x, -1.05, -1.36)
    return { pivot, arm: x < 0 ? 0.25 : 0.24, spindle: 0.125 }
  }
  const master = grip(-0.62), brake = grip(0.62)
  const driver = new CabDriver(-2, crafted)
  const state: DriverInput = { enabled: true, speedKmh: 0, notch: 0, distanceToStation: 380, targetStationIndex: 1, doorsOpenAmount: 0 }
  const step = (dt: number, portrait = false) => driver.update(dt, state, master, brake, new THREE.Color(0.6,0.5,0.4), portrait)
  step(0.1)
  return { driver, state, master, brake, step }
}

test('two unlit gloved hands stay within their own mobile geometry budget', () => {
  const { driver } = driverFixture()
  assert.equal(driver.group.children.length, 2)
  assert.equal(driver.group.userData.dynamic, true)
  assert.equal(driver.material.map, null)
  assert.equal(driver.material.isMeshBasicMaterial, true)
  let triangles = 0
  for (const mesh of [driver.left,driver.right]) {
    const geometry = mesh.geometry
    assert.equal(mesh.material, driver.material)
    assert.equal(geometry.groups.length, 0)
    assert.ok(geometry.getAttribute('position').array.every(Number.isFinite))
    assert.equal(geometry.getAttribute('position').count,geometry.getAttribute('color').count)
    triangles += geometry.index!.count / 3
  }
  assert.ok(triangles <= 2400, String(triangles))
  driver.dispose()
})

test('the gloves meet the actual handles at each detent, and the index returns fully after pointing', () => {
  const { driver, master, brake, state, step } = driverFixture()
  const checkGrip = (mesh: THREE.Mesh, grip: Grip) => {
    const target = new THREE.Vector3(0, grip.spindle, -grip.arm).applyEuler(grip.pivot.rotation).add(grip.pivot.position)
    assert.ok(target.distanceTo(mesh.position) < 1e-6)
  }
  const points = driver.right.geometry.getAttribute('position').array
  const rest = points.slice()
  master.pivot.rotation.y = 1.05
  state.notch = 5
  step(0.5)
  checkGrip(driver.left,master)
  assert.ok(driver.right.position.y > -0.5)
  assert.ok(points.some((v,i)=>Math.abs(v-rest[i]) > 0.1))
  const x = driver.right.position.x
  step(0,true)
  assert.ok(driver.right.position.x < x)
  state.notch = -8
  brake.pivot.rotation.y = -1.13
  step(0.15)
  checkGrip(driver.right,brake)
  assert.deepEqual(rest,points)
  driver.dispose()
})

test('crafted cuffs stay static during a check and both finishes follow the same gesture', () => {
  const before = driverFixture(false)
  const after = driverFixture()
  const colors = after.driver.right.geometry.getAttribute('color').array.slice()
  assert.equal(before.driver.right.geometry.index!.count / 3, 1176)
  assert.notDeepEqual(colors, before.driver.right.geometry.getAttribute('color').array)
  before.state.notch = after.state.notch = 4
  for (const dt of [0.2, 0.3, 0.3, 0.3, 0.3]) {
    before.step(dt)
    after.step(dt)
    assert.ok(after.driver.right.position.equals(before.driver.right.position))
    assert.ok(after.driver.right.quaternion.equals(before.driver.right.quaternion))
    for (const name of ['position', 'color']) {
      const attr = after.driver.right.geometry.getAttribute(name) as THREE.BufferAttribute
      // Only the four fingers may be rewritten, each with nine 8-vertex rings.
      assert.equal(attr.updateRanges.length, 1)
      assert.ok(attr.updateRanges[0].count <= 4 * 9 * 8 * 3)
      assert.ok(attr.updateRanges[0].start >= attr.array.length - (4 * 9 + 8) * 8 * 3)
      assert.ok(attr.array.every(Number.isFinite))
      if (name === 'color') assert.ok(attr.array.every(c => c >= 0 && c <= 1))
    }
  }
  assert.deepEqual(after.driver.right.geometry.getAttribute('color').array, colors)
  before.driver.dispose()
  after.driver.dispose()
})
