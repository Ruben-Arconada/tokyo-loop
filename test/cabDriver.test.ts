import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CabDriver, type Grip } from '../src/game/CabDriver.ts'
import type { DriverInput } from '../src/game/driverGestures.ts'

function driverFixture() {
  const grip = (x: number): Grip => {
    const pivot = new THREE.Object3D()
    pivot.position.set(x, -1.05, -1.36)
    return { pivot, arm: x < 0 ? 0.25 : 0.24, spindle: 0.125 }
  }
  const master = grip(-0.62), brake = grip(0.62)
  const driver = new CabDriver(-2)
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
