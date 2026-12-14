import test from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, MeshBasicMaterial, Object3D, Raycaster, Scene, Vector3 } from 'three'
import { STATIONS } from '../src/data/stations.ts'
import { groundHeightAt, Track, trenchPortalOffset } from '../src/game/Track.ts'
import { CAB_EYE_Y } from '../src/game/stopDiamond.ts'
import { CAB_OFFSET, CONSIST_LEN, HALF_W, PANTOGRAPH } from '../src/game/TrainConsist.ts'
import { boreBlend, orbitProgress, TunnelCamera, TunnelCull } from '../src/game/tunnelCamera.ts'
import { trenchPanels, tunnelKit } from '../src/game/tunnelKit.ts'

const track = new Track()
const middle = track.trenchCenterFraction
const length = track.getLength()
const half = length * trenchPortalOffset()

test('Shinsekai: the exit wall clears the full 100 m plate throughout the guided approach', () => {
  const station = STATIONS.findIndex(s => s.placeId === 'shinsekai')
  const t = track.markerFor(station).tFraction - 100 / length
  const tangent = track.tangentAt(t)
  const left = new Vector3(tangent.z, 0, -tangent.x).normalize()
  const centre = track.pointAt(t).addScaledVector(left, 7.5)
  centre.y = groundHeightAt(centre.y, -7.5) + 2.15
  const material = new MeshBasicMaterial({ side: DoubleSide })
  const entry = middle - trenchPortalOffset(), exit = middle + trenchPortalOffset()
  const wall = trenchPanels(track, entry, exit, [{ t }], material)
  const original = trenchPanels(track, entry, exit, [], material)
  assert.equal(wall.count, original.count - 1)
  const ray = new Raycaster()
  let blockedBefore = 0
  for (let d = 10; d <= 106; d += 2) {
    const eye = track.pointAt(t - d / length)
    eye.y += CAB_EYE_Y
    for (const x of [-.85, 0, .85]) for (const y of [-.625, 0, .625]) {
      const target = centre.clone().addScaledVector(left, x)
      target.y += y
      ray.far = eye.distanceTo(target)
      ray.set(eye, target.sub(eye).normalize())
      if (ray.intersectObject(original).length) blockedBefore++
      assert.equal(ray.intersectObject(wall).length, 0, `plate (${x}, ${y}) obscured from ${d} m`)
    }
  }
  assert.ok(blockedBefore > 0, 'the unbroken wall must reproduce the obstruction')
  for (const mesh of [wall, original]) { mesh.geometry.dispose(); mesh.dispose() }
  material.dispose()
})

test('service walks and haunches clear a train and both pantograph horns in one indexed batch', () => {
  // Unroll the same cross sections to test every vertex in track coordinates.
  const straight = {
    getLength: () => length,
    pointAt: (t: number) => new Vector3(0, 0, t * length),
    tangentAt: () => new Vector3(0, 0, 1),
  }
  const geo = tunnelKit(straight, {
    start: 0, length: half * 2, bays: Math.floor(half * 2 / 13), width: 6, height: 6.9, lampOffset: 2.4,
  })
  const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv')
  const index = geo.getIndex()!
  assert.ok(index.count > 0 && index.count / 3 <= 6800)
  assert.equal(pos.count, uv.count)
  assert.equal(pos.count, geo.getAttribute('color').count)
  const horn = PANTOGRAPH.stripHalfW + PANTOGRAPH.hornReach
  for (let k = 0; k < pos.count; k++) {
    const x = Math.abs(pos.getX(k))
    assert.ok(x > horn + .25)
    assert.ok(x > HALF_W + .8 || pos.getY(k) >= 6.3)
    assert.ok(uv.getX(k) >= 0 && uv.getX(k) <= 1 && uv.getY(k) >= 0 && uv.getY(k) <= 1)
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  for (let k = 0; k < index.count; k += 3) {
    a.fromBufferAttribute(pos, index.getX(k))
    b.fromBufferAttribute(pos, index.getX(k+1))
    c.fromBufferAttribute(pos, index.getX(k+2))
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0)
  }
  geo.dispose()
})

test('orbit fits both mouths at every yaw and follows the actual floor over the dip', () => {
  const shot = new TunnelCamera(), eye = new Vector3(), aim = new Vector3()
  for (const distance of [-half - 41, -half, -120, 0, 120, half, half + 41]) {
    const t = middle + distance / length
    assert.equal(boreBlend(track, t), 1)
    for (let j = 0; j < 72; j++) for (const pitch of [.18, .95]) {
      const yaw = j * Math.PI / 36
      shot.blend(track, t, yaw, pitch, eye, aim)
      const at = orbitProgress(track, t, yaw)
      const base = track.pointAt(at)
      const offset = eye.clone().sub(base)
      assert.ok(offset.y > 3 && offset.y < 4.7)
      const side = Math.hypot(offset.x, offset.z)
      assert.ok(side < 4.2)
      if (Math.abs(at - t) * length < CONSIST_LEN / 2 + 3) assert.ok(side > HALF_W + 1)
      assert.ok(eye.distanceTo(aim) > 3)
    }
  }
  const open = middle + (half + 120) / length
  const original = [eye.clone(), aim.clone()]
  shot.blend(track, open, 1.81, .18, eye, aim)
  assert.deepEqual([eye, aim], original)
})

test('covered cab skips outdoor batches only behind the walls and restores them on a camera cut', () => {
  const scene = new Scene()
  const [grove, platform, road, rail, kit, special] = ['woodland-yoshino', 'platform-slab', 'city-fabric-business',
    'rails', 'tunnel-gallery', 'house-fences'].map(semanticGroup => {
    const o = new Object3D()
    o.userData.semanticGroup = semanticGroup
    scene.add(o)
    return o
  })
  special.layers.set(3)
  platform.visible = false
  const pass = new TunnelCull(scene)
  for (const [mode, shift, hidden] of [[true, -half + 55, false], [true, 0, true], [false, 0, false],
    [true, 0, true], [true, half - 145, false], [true, half, false]] as const) {
    pass.beforeRender(track, mode, middle + (shift - CAB_OFFSET) / length)
    for (const obj of [grove, platform]) assert.equal(obj.layers.mask, hidden ? 0 : 1)
    for (const obj of [road, rail, kit]) assert.equal(obj.layers.mask, 1)
    assert.equal(special.layers.mask, 8)
    assert.equal(platform.visible, false)
  }
})
