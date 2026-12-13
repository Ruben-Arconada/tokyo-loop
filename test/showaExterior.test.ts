import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CAR_COUNT, CAR_LEN, TrainConsist, WINDSCREEN } from '../src/game/TrainConsist.ts'
import { HEAD, TAIL } from '../src/game/showaExterior.ts'
import { showaYaw } from '../src/game/cameraModes.ts'
import { Track } from '../src/game/Track.ts'
import { TRAIN_CAPACITY } from '../src/game/PassengerFlow.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

installRecordingDocument()
const track = new Track()

test('the 301 starts at three quarters in Nagoya and stays on one flank under right-hand canopies', () => {
  assert.ok(Math.abs(showaYaw(Infinity) - 1.81) < 1e-8)
  assert.equal(showaYaw(0), 1.64)
  assert.equal(showaYaw(65), 1.64)
  for (let d = 0; d < 200; d++) {
    const delta = showaYaw(d + 1) - showaYaw(d)
    assert.ok(delta >= 0 && delta < 0.0023)
    assert.ok(Math.cos(showaYaw(d)) < 0)
  }
})
type Batch = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

function fixture(showa: boolean, occupied = true) {
  const scene = new THREE.Scene()
  const train = new TrainConsist(scene, track, true, true, showa, occupied)
  const group = scene.children[0]
  const meshes = group.children as Batch[]
  return { train, group, meshes }
}

test('Shōwa shares its atlas, keeps the two shadow casters and costs no draws in cab', () => {
  const legacy = fixture(false)
  const stock = fixture(true)
  assert.equal(stock.group.visible, false)
  assert.equal(stock.group.userData.dynamic, true)
  assert.equal(stock.meshes.length, 10)
  assert.equal(stock.meshes.length, legacy.meshes.length)
  const triangles = (meshes: Batch[]) => meshes.reduce((sum, m) =>
    sum + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * m.count, 0)
  const casters = (meshes: Batch[]) => meshes.filter(m => m.castShadow)
  assert.equal(casters(stock.meshes).length, 2)
  assert.equal(triangles(casters(stock.meshes)), triangles(casters(legacy.meshes)))
  assert.ok(triangles(stock.meshes) < 8000)
  const pane = stock.meshes.find(m => m.geometry.hasAttribute('driverPane'))!
  const atlas = pane.material.map as THREE.CanvasTexture<HTMLCanvasElement>
  assert.equal(atlas.image.width, 512)
  assert.equal(atlas.image.height, 512)
  assert.equal(legacy.meshes.find(m => m.geometry.hasAttribute('driverPane'))!.material.map, null)
  assert.equal(stock.meshes.filter(m => m.material.map === atlas).length, 5)
  assert.ok(stock.meshes.every(m => !m.material.transparent))
  for (const m of stock.meshes.filter(m => m.material.map === atlas)) {
    assert.ok(Array.from(m.geometry.attributes.uv.array).every(v => v >= 0 && v <= 1))
  }
  const version = atlas.version
  stock.train.setVisible(true)
  for (const night of [0, 0.3, 0.8, 1]) stock.train.update(0.35, 0, 'left', night)
  assert.equal(atlas.version, version)
})

test('the Showa stripe and the windows travel with exactly the same sliding leaves on both platforms', () => {
  const legacy = fixture(false)
  const stock = fixture(true)
  stock.train.setVisible(true)
  legacy.train.setVisible(true)
  const doors = (o: Batch) => o.count >= CAR_COUNT * 8
  const moving = stock.meshes.filter(doors)
  assert.equal(moving.length, 3)
  for (const side of ['left', 'right'] as const) {
    for (const open of [0, 0.5, 1]) {
      for (const { train } of [stock, legacy]) train.update(0.45, open, side, 0)
      for (const [i, mesh] of moving.entries()) {
        assert.deepEqual(mesh.instanceMatrix.array, legacy.meshes.filter(doors)[i].instanceMatrix.array)
      }
    }
  }
})

test('only the seven fixed outboard panes per side have riders, mirrored across each car', () => {
  const { meshes } = fixture(true)
  const tagged = meshes.filter(m => m.geometry.hasAttribute('windowOrder'))
  assert.equal(tagged.length,2)
  const glass = tagged.find(m => m.count === CAR_COUNT)!
  const leaves = tagged.find(m => m.count === 24)!
  assert.equal(glass.material,leaves.material)
  assert.ok(leaves.geometry.attributes.windowOrder.array.every(v => v === 0))
  const { normal, uv, windowOrder: order } = glass.geometry.attributes
  assert.equal(order.itemSize,CAR_COUNT)
  assert.ok(order.array.byteLength <= 1536)
  const ranks = new Map<number,number>()
  for (let i=0; i<order.count; i++) {
    if (!order.getX(i)) continue
    const side = normal.getX(i)
    assert.equal(Math.abs(side),1)
    // Neither the badge, the trim nor the box behind the open doors
    // should ever become a billboard for a passenger.
    const x = uv.getX(i)*512, y = (1-uv.getY(i))*512
    assert.ok(x >= 2 && x <= 190 && y >= 274 && y <= 430)
    for (let car=0; car<CAR_COUNT; car++) {
      const rank = order.getComponent(i,car)
      assert.equal((Math.abs(rank)-1)%CAR_COUNT,car)
      ranks.set(rank,(ranks.get(rank) ?? 0)+1)
    }
  }
  assert.equal(ranks.size,42)
  for (let i=1;i<=21;i++) {
    assert.equal(ranks.get(i),4)
    assert.equal(ranks.get(-i),4)
  }
  for (const [showa, occupied] of [[true,false],[false,true]]) {
    const alt = fixture(showa,occupied)
    assert.ok(alt.meshes.every(m => !m.geometry.hasAttribute('windowOrder')))
    if (showa) {
      assert.equal(alt.meshes.length,meshes.length)
      meshes.forEach((mesh,i) => {
        const before = alt.meshes[i].geometry
        assert.deepEqual(mesh.geometry.attributes.position.array,before.attributes.position.array)
        assert.deepEqual(mesh.geometry.attributes.uv.array,before.attributes.uv.array)
        assert.deepEqual(mesh.geometry.index?.array,before.index?.array)
      })
    }
  }
})

test('boarding fills the benches then the aisle, with one scalar and no texture or vertex uploads', () => {
  const { train, meshes } = fixture(true)
  const glass = meshes.find(m => m.count === CAR_COUNT && m.geometry.hasAttribute('windowOrder'))!
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof glass.material.onBeforeCompile>[0]
  glass.material.onBeforeCompile(shader,{} as THREE.WebGLRenderer)
  const riders = shader.uniforms.saloonRiders.value as THREE.CanvasTexture
  const load = shader.uniforms.saloonLoad
  assert.equal(riders.image.width,256)
  assert.equal(riders.image.height,128)
  assert.equal(riders.colorSpace,THREE.SRGBColorSpace)
  const mask = glass.geometry.getAttribute('windowOrder') as THREE.BufferAttribute
  const versions = [riders.version,glass.material.map!.version,mask.version]
  assert.ok(shader.fragmentShader.indexOf('texture2D(saloonRiders') < shader.fragmentShader.indexOf('totalEmissiveRadiance *= diffuseColor'))
  const fill = (n: number) => train.update(0.35,n%2,'left',n/TRAIN_CAPACITY,undefined,n)
  fill(TRAIN_CAPACITY)
  assert.equal(load.value,0, 'hidden in cab')
  train.setVisible(true)
  let visible = 0
  for (let n=0;n<=TRAIN_CAPACITY;n++) {
    fill(n)
    assert.ok(load.value <= n)
    assert.ok(load.value === visible || load.value === visible+1)
    visible = load.value
  }
  assert.equal(visible,63)
  fill(0)
  assert.equal(load.value,0)
  fill(1)
  assert.equal(load.value,1)
  assert.deepEqual([riders.version,glass.material.map!.version,mask.version],versions)
})

test('the headlights lead and only the red markers shine at the rear, even round a curve', () => {
  const { train, meshes } = fixture(true)
  const lamps = meshes.find(m => m.count === 4 && m.instanceColor)!
  const color = new THREE.Color()
  train.setVisible(true)
  train.update(0.38, 0, 'left', 1)
  for (let i = 0; i < 4; i++) {
    lamps.getColorAt(i, color)
    const front = i < 2
    const light = front ? HEAD : TAIL
    assert.equal(color.getHex(), front ? 0xffe6ae : 0xff2616)
    const pose = new THREE.Matrix4()
    lamps.getMatrixAt(i, pose)
    pose.premultiply(train.carMatrix(front ? 0 : CAR_COUNT - 1).clone().invert())
    const p = new THREE.Vector3().setFromMatrixPosition(pose)
    assert.ok(Math.abs(Math.abs(p.x) - light.x) < 0.001)
    assert.ok(Math.abs(p.y - light.y) < 0.001)
    assert.ok((front ? p.z : -p.z) > CAR_LEN / 2 + WINDSCREEN.z)
    assert.ok(front ? pose.elements[10] > 0.99 : pose.elements[10] < -0.99)
  }
})

test('door thresholds use the body paint sheet without changing the train outline', () => {
  const { meshes } = fixture(true)
  const paint = meshes.find(m => m.castShadow)!.material.map as THREE.CanvasTexture<HTMLCanvasElement>
  const painted = meshes.filter(m => m.material.map === paint)
  assert.equal(paint.image.width, 256)
  assert.equal(paint.image.height, 256)
  assert.equal(painted.length, 3)
  const legacy = fixture(false)
  for (const mesh of painted) {
    const { uv, position } = mesh.geometry.attributes
    assert.deepEqual(position.array, legacy.meshes[meshes.indexOf(mesh)].geometry.attributes.position.array)
    const door = mesh.count === CAR_COUNT * 8
    for (let i = 0; i < uv.count; i++) {
      const x = 256 * uv.getX(i)
      assert.ok(door ? x >= 174 && x <= 252 : x >= 5 && x <= 165)
      assert.ok(uv.getY(i) >= 0 && uv.getY(i) <= 1)
    }
  }
})
