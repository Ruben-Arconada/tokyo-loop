import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CAB_OFFSET, CAR_COUNT, CAR_LEN, TrainConsist, WINDSCREEN } from '../src/game/TrainConsist.ts'
import { DOOR_LIGHT, SASH } from '../src/game/saloon.ts'
import { HEAD, TAIL } from '../src/game/showaExterior.ts'
import { DRIVER_PITCH, driverWindowFov, exteriorLateral, showaYaw } from '../src/game/cameraModes.ts'
import { CAB_FIT } from '../src/game/cabDimensions.ts'
import { Track } from '../src/game/Track.ts'
import { TRAIN_CAPACITY } from '../src/game/PassengerFlow.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

installRecordingDocument()
const track = new Track()

test('the 301 starts at three quarters in Nagoya and stays on one flank under right-hand canopies', () => {
  // Keep the entire cap within the real aperture on the front-centred
  // approach. A wide three-quarter angle can hide it behind a pillar.
  const eye = CAB_OFFSET
  const frame = WINDSCREEN.z + CAB_FIT.eyeBehindNose
  for (const d of [0, 100, 160, Infinity]) {
    const yaw = showaYaw(d)
    const reach = 36 * Math.cos(DRIVER_PITCH)
    const through = frame / (reach * Math.sin(yaw) - eye)
    const edge = Math.abs(reach * Math.cos(yaw)) * through + .25 * (1 - through)
    assert.ok(edge < WINDSCREEN.outer - .1)
    const top = THREE.MathUtils.lerp(CAB_FIT.eyeHeight + .24, 2.8 + 36 * Math.sin(DRIVER_PITCH), through)
    assert.ok(top < WINDSCREEN.top - .1)
  }
  assert.equal(showaYaw(0), 1.64)
  assert.equal(showaYaw(65), 1.64)
  for (let d = 0; d < 200; d++) {
    const delta = showaYaw(d + 1) - showaYaw(d)
    assert.ok(delta >= 0 && delta < 0.0023)
    assert.ok(Math.cos(showaYaw(d)) < 0)
  }
})

test('a low orbit clears the street fronts without moving the default camera', () => {
  for (const distance of [0, 100, 160, Infinity]) {
    const side = Math.cos(showaYaw(distance)) * 36 * Math.cos(DRIVER_PITCH)
    assert.equal(exteriorLateral(side, DRIVER_PITCH), side)
  }
  for (let i = 1; i <= 360; i++) {
    const side = i / 10
    const low = exteriorLateral(side, .018)
    assert.equal(exteriorLateral(-side, .018), -low)
    assert.ok(low > 0 && low <= 7.6 && low <= side)
    assert.ok(low >= exteriorLateral(side - .1, .018))
    assert.ok(exteriorLateral(side, .42) >= low)
  }
  const high = 36 * Math.cos(.95)
  assert.equal(exteriorLateral(high, .95), high)
  const side = 36 * Math.cos(.55) * Math.cos(.42)
  assert.ok(exteriorLateral(side, .42) > 20 && exteriorLateral(side, .42) <= side)
})

test('the side window fits the reach of both hands when the phone turns', () => {
  for (const aspect of [320 / 720, 390 / 844, 1, 1200 / 720, 932 / 430]) {
    const half = Math.tan(driverWindowFov(aspect) * Math.PI / 360)
    assert.ok(half >= .42999 && half * aspect >= .63999)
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
  assert.equal(legacy.meshes.length, 10)
  assert.equal(stock.meshes.length, legacy.meshes.length + 1)
  const triangles = (meshes: Batch[]) => meshes.reduce((sum, m) =>
    sum + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * m.count, 0)
  const casters = (meshes: Batch[]) => meshes.filter(m => m.castShadow)
  assert.equal(casters(stock.meshes).length, 2)
  // The pierced sides add 192 triangles per car plus 12 for the lintel.
  // Fewer bevel segments on the two hollow cabs save 400 in the shadow pass.
  assert.equal(triangles(casters(stock.meshes)), triangles(casters(legacy.meshes)) + CAR_COUNT * 204 - 400)
  assert.ok(triangles(stock.meshes) <= 10800)
  const pane = stock.meshes.find(m => m.count === 2 && !m.castShadow)!
  const atlas = pane.material.map as THREE.CanvasTexture<HTMLCanvasElement>
  assert.equal(atlas.image.width, 512)
  assert.equal(atlas.image.height, 512)
  assert.equal(legacy.meshes.find(m => m.count === 2 && !m.castShadow)!.material.map, null)
  assert.equal(stock.meshes.filter(m => m.material.map === atlas).length, 5)
  assert.ok(legacy.meshes.every(m => !m.material.transparent))
  assert.equal(stock.meshes.filter(m => !m.material.transparent).length, 10)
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
  const doors = (o: Batch) => !o.material.transparent && o.count >= CAR_COUNT * 8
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

test('one depth-tested reflection batch follows 42 side lights, 24 moving leaves and six cab panes', () => {
  const { train, meshes } = fixture(true)
  const transparent = meshes.filter(m => m.material.transparent)
  assert.equal(transparent.length, 1)
  const [film] = transparent
  assert.equal(film.material.depthTest, true)
  assert.equal(film.material.depthWrite, false)
  assert.equal(film.material.side, THREE.FrontSide)
  assert.equal(film.castShadow, false)
  assert.equal(film.receiveShadow, false)
  assert.equal(film.geometry.index!.count, 6)
  const fixed = CAR_COUNT * 14
  const doors = meshes.find(m => m.count === 24 && m.geometry.hasAttribute('windowOrder'))!
  assert.equal(film.count, fixed + doors.count + 6)
  train.setVisible(true)
  const pose = new THREE.Matrix4(), frame = new THREE.Matrix4()
  for (const platform of ['left', 'right'] as const) {
    const shut: THREE.Vector3[] = []
    for (const open of [0, .5, 1]) {
      train.update(.38, open, platform, .7)
      for (let i = 0; i < fixed + doors.count; i++) {
        film.getMatrixAt(i, pose)
        const moving = i >= fixed
        const pane = moving ? DOOR_LIGHT : SASH
        const car = moving ? Math.floor((i - fixed) / 8) : Math.floor(i / 14)
        const side = moving ? ((i - fixed) % 8 < 4 ? -1 : 1) : (i % 14 < 7 ? -1 : 1) * (car === CAR_COUNT - 1 ? -1 : 1)
        pose.premultiply(frame.copy(train.carMatrix(car)).invert())
        const centre = new THREE.Vector3().setFromMatrixPosition(pose)
        assert.ok(Math.abs(centre.y - pane.y) < .001)
        assert.equal(Math.sign(centre.x), side)
        assert.ok(Math.abs(pose.elements[8] - side) < .001, 'film normal must face the platform')
        assert.ok(Math.abs(pose.elements[5] - (pane.height - 2 * pane.lip)) < .001)
        if (!open) shut.push(centre)
        const travel = centre.distanceTo(shut[i])
        if (moving && side === (platform === 'left' ? 1 : -1) && open) assert.ok(travel > .35)
        else assert.ok(travel < .001)
        if (!moving) continue
        // The small seat behind the trim must follow the actual leaf,
        // including its inward motion as it slides into the pocket.
        film.getMatrixAt(i, pose)
        doors.getMatrixAt(i - fixed, frame)
        pose.premultiply(frame.invert())
        const local = new THREE.Vector3().setFromMatrixPosition(pose)
        assert.ok(local.distanceTo(new THREE.Vector3(-.012 * side, DOOR_LIGHT.y, 0)) < .001)
      }
    }
  }
})

test('the 63 rider cutouts occupy the benches and aisle, clear of the sash and door glass', () => {
  const { meshes } = fixture(true)
  const tagged = meshes.filter(m => m.geometry.hasAttribute('windowOrder'))
  assert.equal(tagged.length,2)
  const glass = tagged.find(m => m.count === CAR_COUNT)!
  const leaves = tagged.find(m => m.count === 24)!
  assert.equal(glass.material,leaves.material)
  assert.ok(leaves.geometry.attributes.windowOrder.array.every(v => v === 0))
  const { normal, uv, windowOrder: order } = glass.geometry.attributes
  assert.equal(order.itemSize,CAR_COUNT)
  assert.ok(order.array.byteLength <= 4096)
  const ranks = new Map<number,number>()
  for (let i=0; i<order.count; i++) {
    if (!order.getX(i)) continue
    assert.equal(Math.abs(normal.getX(i)),1)
    const depth = Math.abs(glass.geometry.attributes.position.getX(i))
    assert.ok(Math.abs(depth - (Math.abs(order.getX(i)) > 42 ? .12 : 1.61)) < .001)
    const x = uv.getX(i)*512, y = (1-uv.getY(i))*512
    assert.ok(x >= 202 && x <= 278 && y >= 274 && y <= 430)
    for (let car=0; car<CAR_COUNT; car++) {
      const rank = order.getComponent(i,car)
      assert.equal((Math.abs(rank)-1)%CAR_COUNT,car)
      ranks.set(Math.abs(rank),(ranks.get(Math.abs(rank)) ?? 0)+1)
    }
  }
  assert.equal(ranks.size,63)
  for (let i=1;i<=63;i++) assert.equal(ranks.get(i),4)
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
  assert.equal(riders.image.height,288)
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
    const { uv } = mesh.geometry.attributes
    const old = legacy.meshes[meshes.indexOf(mesh)].geometry
    old.computeBoundingBox()
    mesh.geometry.computeBoundingBox()
    for (const bound of ['min','max'] as const) {
      assert.ok(mesh.geometry.boundingBox![bound].distanceTo(old.boundingBox![bound]) < .000001)
    }
    const door = mesh.count === CAR_COUNT * 8
    for (let i = 0; i < uv.count; i++) {
      const x = 256 * uv.getX(i)
      assert.ok(door ? x >= 174 && x <= 252 : x >= 5 && x <= 165)
      assert.ok(uv.getY(i) >= 0 && uv.getY(i) <= 1)
    }
  }
})

test('the train has sightlines through both walls and the two sliding door lights', () => {
  const { meshes } = fixture(true)
  const [shell, , glass, , , , leaf, trim] = meshes
  const sideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  const hits = (group: Batch[], z: number, y: number) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(-3, y, z), new THREE.Vector3(1, 0, 0))
    return ray.intersectObjects(group.map(m => new THREE.Mesh(m.geometry, sideMaterial)))
  }
  // The perforated metal must leave all seven lines open in both walls.
  // At the sill and in the piers the same ray must meet solid enamel.
  for (const z of [-8, -6.5, -2.6, -.87, .87, 2.6, 6.3]) {
    assert.equal(hits([shell], z, SASH.y).length, 0)
    assert.ok(hits([shell], z, SASH.y - .8).length >= 4)
    const interior = hits([glass], z, SASH.y)
    assert.ok(interior.every(hit => Math.abs(hit.point.x) < 1.9))
  }
  assert.ok(hits([shell], 0, SASH.y).length >= 4)
  assert.equal(hits([leaf, trim], 0, DOOR_LIGHT.y).length, 0)
  assert.ok(hits([leaf], 0, DOOR_LIGHT.y - .6).length >= 2)
  assert.ok(hits([leaf], .3, DOOR_LIGHT.y).length >= 2)
  // Door centre is entirely open once the two leaves have slid away.
  assert.equal(hits([shell, glass], 4.6, 2.45).length, 0)
  sideMaterial.dispose()
})
