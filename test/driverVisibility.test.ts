import test from 'node:test'
import assert from 'node:assert/strict'
import { Color, PerspectiveCamera, Vector4 } from 'three'
import { SeatedDriver } from '../src/game/SeatedDriver.ts'
import { DriverVisibility } from '../src/game/driverVisibility.ts'

const rad = Math.PI / 180

test('front views omit the seat and coat, looking down restores them on the same render', () => {
  const driver = new SeatedDriver(-1)
  const visibility = new DriverVisibility(driver)
  driver.group.updateMatrixWorld()
  for (const [fov, aspect, pitch] of [[51.4, 932 / 430, 0], [78, 430 / 932, -11], [68, 430 / 932, 0]]) {
    const camera = new PerspectiveCamera(fov, aspect, 0.3, 9000)
    camera.rotation.x = pitch * rad
    camera.updateMatrixWorld()
    visibility.beforeRender(camera)
    assert.equal(driver.jacket.visible, false)
    assert.equal(driver.lowerBody.visible, false)
    camera.rotation.x = -66 * rad
    camera.position.z = -0.15
    camera.updateMatrixWorld()
    visibility.beforeRender(camera)
    assert.equal(driver.jacket.visible, true)
    assert.equal(driver.lowerBody.visible, true)
    assert.equal(driver.head.visible, false)
  }
  driver.dispose()
})

test('every culled vertex is below the lens, including shifted, yawed and moving views', () => {
  const driver = new SeatedDriver(-1)
  const visibility = new DriverVisibility(driver)
  const camera = new PerspectiveCamera(78, 430 / 932, 0.3, 9000)
  const light = new Color()
  const point = new Vector4()
  driver.group.position.set(1230, 3.2, -2764)
  driver.group.rotation.y = 1.24
  for (const shift of [-0.15, 0, 0.15]) {
    camera.projectionMatrix.elements[9] = shift
    for (let i = 0; i < 80; i++) {
      driver.update(light, 0.025 * Math.sin(i), 0.035 * Math.cos(i), 0.006 * Math.sin(i))
      driver.group.updateMatrixWorld()
      camera.position.copy(driver.group.position)
      camera.quaternion.copy(driver.group.quaternion)
      camera.translateZ(-0.15 * i / 80)
      camera.rotateY(0.55 * Math.cos(i))
      camera.rotateX((12 - i) * rad)
      camera.updateMatrixWorld()
      visibility.beforeRender(camera)
      for (const mesh of [driver.lowerBody, driver.jacket]) {
        if (mesh.visible) continue
        const pos = mesh.geometry.getAttribute('position')
        for (let j = 0; j < pos.count; j++) {
          point.set(pos.getX(j), pos.getY(j), pos.getZ(j), 1)
            .applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
          assert.ok(point.y < -point.w)
        }
      }
    }
  }
  driver.jacket.visible = driver.lowerBody.visible = false
  visibility.beforeRender(null)
  assert.ok(driver.jacket.visible && driver.lowerBody.visible)
  assert.equal(driver.head.visible, false)
  driver.dispose()
})
