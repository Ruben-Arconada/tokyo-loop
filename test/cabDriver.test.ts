import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CabPushButton } from '../src/game/CabPushButton.ts'
import { KEY_BANK } from '../src/game/deskCraft.ts'
import { CabDriver, type Grip } from '../src/game/CabDriver.ts'
import { DRIVER_SHOULDER, SeatedDriver } from '../src/game/SeatedDriver.ts'
import type { DriverInput } from '../src/game/driverGestures.ts'

function driverFixture(crafted = true, articulated = false) {
  const grip = (x: number): Grip => {
    const pivot = new THREE.Object3D()
    pivot.position.set(x, -1.05, -1.36)
    return { pivot, arm: x < 0 ? 0.25 : 0.24, spindle: 0.125 }
  }
  const master = grip(-0.62), brake = grip(0.62)
  const driver = new CabDriver(-2, crafted, articulated)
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
  const cloth = after.driver.right.geometry.getAttribute('clothPos') as THREE.BufferAttribute
  const rest = after.driver.right.geometry.getAttribute('position').array.slice()
  assert.equal(cloth.usage, THREE.StaticDrawUsage)
  assert.equal(before.driver.right.geometry.hasAttribute('clothPos'), false)
  assert.equal(before.driver.right.geometry.index!.count / 3, 1176)
  assert.notDeepEqual(colors, before.driver.right.geometry.getAttribute('color').array)
  before.state.notch = after.state.notch = 4
  for (const dt of [0.2, 0.3, 0.3, 0.3, 0.3]) {
    before.step(dt)
    after.step(dt)
    assert.ok(after.driver.right.position.equals(before.driver.right.position))
    assert.ok(after.driver.right.quaternion.equals(before.driver.right.quaternion))
    assert.deepEqual(cloth.array, rest)
    assert.equal(cloth.version, 0)
    for (const name of ['position', 'color']) {
      const attr = after.driver.right.geometry.getAttribute(name) as THREE.BufferAttribute
      // Include the opposing thumb and knuckles in the old 288-vertex upload cap.
      assert.equal(attr.updateRanges.length, 1)
      assert.ok(attr.updateRanges[0].count <= 288 * 3)
      assert.ok(attr.updateRanges[0].start >= attr.array.length - 288 * 3)
      assert.ok(attr.array.every(Number.isFinite))
      if (name === 'color') assert.ok(attr.array.every(c => c >= 0 && c <= 1))
    }
  }
  assert.deepEqual(after.driver.right.geometry.getAttribute('color').array, colors)
  before.driver.dispose()
  after.driver.dispose()
})

test('both extended index fingers form rounded pads through the last joint', () => {
  const { driver, master, brake, state } = driverFixture()
  driver.gestures.pressDoor('open')
  state.notch = 4
  driver.update(0.42, state, master, brake, new THREE.Color(), false, new CabPushButton('door'))
  for (const hand of [driver.left,driver.right]) {
    const position = hand.geometry.getAttribute('position')
    const points = Array.from({length:position.count}, (_,i) => new THREE.Vector3().fromBufferAttribute(position,i))
    const tip = points.reduce((a,b) => a.z < b.z ? a : b)
    assert.ok(tip.z < -0.22)
    // Measure against a rounded cap along the last phalanx. A flat disc
    // or a single cone reaching the same tip misses the intermediate arc.
    const axis = new THREE.Vector3(hand === driver.left ? -0.18 : 0.18, 0.11, 1).normalize()
    const centre = tip.clone().addScaledVector(axis,0.022)
    const depth = points.map(p => p.dot(axis)-tip.dot(axis))
    for (const [front, back] of [[0.001,0.006],[0.007,0.014],[0.017,0.026]]) {
      const arc = points.filter((_,i) => depth[i] > front && depth[i] < back)
      assert.ok(arc.length >= 6, `missing pad between ${front} and ${back}`)
      assert.ok(arc.every(p => Math.abs(p.distanceTo(centre)-0.022) < 0.003))
    }
  }
  driver.dispose()
})

test('the side of the index pad touches the door button without piercing the inclined cap', () => {
  const { driver, master, brake, state } = driverFixture(true, true)
  const door = new CabPushButton('door')
  const parts: THREE.BufferGeometry[] = []
  const mount = new THREE.Vector3(-0.05,-0.83,-1.80)
  door.append(parts,mount,0.38)
  const normal = door.contact.clone().sub(mount).normalize()
  const button = mergeGeometries(parts)
  button.setAttribute('color',button.getAttribute('position').clone())
  door.bind(button,true)
  const hand = driver.left
  const pos = hand.geometry.getAttribute('position')
  const v = new THREE.Vector3()
  const light = new THREE.Color()
  for (const action of ['open','close'] as const) {
    driver.gestures.pressDoor(action)
    for (const dt of [0.29,0.035,0.055,0.09,0.06]) {
      driver.update(dt, state, master, brake, light, false, door)
      hand.updateMatrix()
      let closest = Infinity
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos,i).applyMatrix4(hand.matrix).sub(door.contact)
        closest = Math.min(closest,v.length())
        assert.ok(v.dot(normal) >= -1e-6, `${action} crosses the button at vertex ${i}`)
      }
      assert.ok(closest < 1e-6, 'the contact must stay centred throughout the spring stroke')
    }
    driver.update(0.4, state, master, brake, light, false, door)
  }
  for (const part of parts) part.dispose()
  button.dispose()
  driver.dispose()
})

test('both gloves are sewn continuously, with only the upper sleeve left open', () => {
  const { driver } = driverFixture()
  for (const { geometry } of [driver.left,driver.right]) {
    const index = geometry.index!.array
    const positions = geometry.getAttribute('position')
    const edges = new Map<number, number[]>()
    // Both faces sharing an edge must walk it in opposite directions.
    for (let i = 0; i < index.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = index[i+j], b = index[i+(j+1)%3]
        const key = Math.min(a,b)*positions.count + Math.max(a,b)
        const uses = edges.get(key) ?? []
        uses.push(a < b ? 1 : -1)
        edges.set(key, uses)
      }
    }
    let open = 0
    for (const [key, uses] of edges) {
      if (uses.length === 1) {
        const a = Math.floor(key / positions.count), b = key % positions.count
        assert.ok(positions.getZ(a) > 1 && positions.getZ(b) > 1, `open seam ${a}–${b}`)
        open++
      } else {
        assert.equal(uses.length, 2)
        assert.equal(uses[0], -uses[1])
      }
    }
    assert.equal(open, 10)
    assert.equal(positions.count - edges.size + index.length/3, 1)
  }
  driver.dispose()
})

test('thumb and fingertips wrap the cylindrical band of each handle at every detent', () => {
  const { driver, master, brake, step } = driverFixture()
  const v = new THREE.Vector3()
  const up = new THREE.Vector3(0,1,0)
  for (let notch = -8; notch <= 5; notch++) {
    master.pivot.rotation.y = 0.20 + Math.max(0,notch)/5*0.85
    brake.pivot.rotation.y = -0.18 - Math.max(0,-notch)/8*0.95
    step(0)
    for (const mesh of [driver.left,driver.right]) {
      const positions = mesh.geometry.getAttribute('position')
      let thumb = false, fingers = false
      for (let i = 0; i < positions.count; i++) {
        // Remove the yaw about the knob but retain wrist roll and pitch.
        v.fromBufferAttribute(positions,i).multiply(mesh.scale).applyQuaternion(mesh.quaternion)
        v.applyAxisAngle(up,-mesh.rotation.y)
        if (v.y < -0.024 || v.y > 0.027) continue
        const r = Math.hypot(v.x,v.z)
        assert.ok(r >= 0.051, `inside handle at vertex ${i}`)
        if (r > 0.053) continue
        if (Math.abs(v.z) < 0.01 && (mesh === driver.left ? v.x > 0 : v.x < 0)) thumb = true
        if (v.z < -0.05) fingers = true
      }
      assert.ok(thumb && fingers, 'missing grip on side or front of knob')
    }
  }
  driver.dispose()
})

/** Test the moving triangles themselves, including the blends between poses.
 * A detached fingertip can still pass a bounding-box or socket test. */
function triangles(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute('position'), index = geometry.index!.array
  const vertices = Array.from({length: positions.count}, (_,i) => new THREE.Vector3().fromBufferAttribute(positions,i))
  return Array.from({length: index.length/3}, (_,i) => {
    const points = [vertices[index[i*3]],vertices[index[i*3+1]],vertices[index[i*3+2]]]
    return { points, box: new THREE.Box3().setFromPoints(points) }
  })
}

function checkFolds(geometry: THREE.BufferGeometry, obstacles: ReturnType<typeof triangles> = []) {
  const faces = triangles(geometry)
  const ray = new THREE.Ray(), hit = new THREE.Vector3()
  function crosses(from: THREE.Vector3[], to: THREE.Vector3[]) {
    for (let i = 0; i < 3; i++) {
      ray.origin.copy(from[i])
      const length = ray.direction.subVectors(from[(i+1)%3], from[i]).length()
      ray.direction.normalize()
      if (!ray.intersectTriangle(to[0],to[1],to[2],false,hit)) continue
      const distance = hit.distanceTo(ray.origin)
      if (distance > 1e-8 && distance < length-1e-8) return true
    }
    return false
  }
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i]
    assert.ok(new THREE.Triangle(...a.points).getArea() > 1e-9, `collapsed face ${i}`)
    for (let j = -obstacles.length; j < i; j++) {
      const b = j < 0 ? obstacles[-j-1] : faces[j]
      if (!a.box.intersectsBox(b.box) || a.points.some(v => b.points.includes(v))) continue
      assert.ok(!crosses(a.points,b.points) && !crosses(b.points,a.points), `faces ${i} and ${j} intersect`)
    }
  }
}

test('fingers clear the palm and one another through pressing, pointing and returning', () => {
  const { driver, master, brake, state } = driverFixture()
  const door = new CabPushButton('door')
  const light = new THREE.Color()
  const hands = [driver.left,driver.right]
  const versions = [-1,-1]
  state.notch = 4
  driver.gestures.pressDoor('open')
  for (let frame = 0; frame <= 40; frame++) {
    driver.update(1/30, state, master, brake, light, false, door)
    hands.forEach(({ geometry }, i) => {
      const { version } = geometry.getAttribute('position') as THREE.BufferAttribute
      if (version === versions[i]) return
      checkFolds(geometry)
      versions[i] = version
    })
  }
  assert.ok(versions.every(n => n >= 9), 'both hands must reach intermediate poses')
  driver.dispose()
})

test('one unlit draw joins both arms and uploads only the moving pose', () => {
  const { driver, state, master, brake } = driverFixture(true,true)
  const seat = new SeatedDriver(-2)
  const light = new THREE.Color()
  const update = () => driver.update(1/60,state,master,brake,light,false,undefined,seat.torso)
  const { geometry, material } = driver.arms!.mesh
  assert.equal(driver.group.children.length,3)
  assert.equal(geometry.groups.length,0)
  assert.equal(material.isMeshBasicMaterial,true)
  assert.equal(material.map,null)
  assert.ok(geometry.index!.count/3 <= 550)
  assert.ok([driver.left,driver.right,driver.arms!.mesh].reduce((n,m) => n + m.geometry.index!.count/3,0) <= 2950)
  const p = geometry.getAttribute('position') as THREE.BufferAttribute
  const colours = geometry.getAttribute('color') as THREE.BufferAttribute
  assert.equal(p.usage,THREE.DynamicDrawUsage)
  update()
  const version = p.version
  light.setRGB(0.35,0.42,0.53)
  update()
  assert.ok(material.color.equals(light))
  assert.equal(p.version,version)
  const right = p.array.slice(p.array.length/2)
  master.pivot.rotation.y = 0.6
  update()
  assert.equal(p.version,version+1)
  assert.deepEqual(p.array.slice(p.array.length/2),right)
  seat.update(light,0.02,-0.01,0.03)
  update()
  assert.equal(p.version,version+2)
  assert.notDeepEqual(p.array.slice(p.array.length/2),right)
  assert.equal(colours.version,0)
  seat.dispose()
  driver.dispose()
})

test('sleeves stay sewn to the cuffs and shoulders without folding or cutting through either desk', () => {
  const seat = new SeatedDriver(-2)
  const legs = seat.group.getObjectByName('Seat and legs')
  assert.ok(legs instanceof THREE.Mesh)
  const knees = triangles(legs.geometry)
  const door = new CabPushButton('door'), eb = new CabPushButton('emergency')
  const up = new THREE.Vector3(0, Math.cos(.38), -Math.sin(.38))
  for (const [button, row] of [[door, KEY_BANK.door], [eb, KEY_BANK.emergency]] as const) {
    button.contact.set(KEY_BANK.x, -.88929, -1.85132).addScaledVector(up, (.5 - row / KEY_BANK.height) * .46)
  }
  const light = new THREE.Color()
  const top = -0.705 - 0.46*Math.cos(0.38)
  const v = new THREE.Vector3(), point = new THREE.Vector3(), shoulder = new THREE.Vector3()
  for (const compact of [false,true]) {
    const { driver, master, brake, state } = driverFixture(true,true)
    const sleeves = driver.arms!.mesh
    const p = sleeves.geometry.getAttribute('position')
    const stride = p.count/2
    for (const grip of [master,brake]) {
      const side = grip === master ? -1 : 1
      grip.pivot.position.set(side*(compact ? 0.215 : 0.62),top+0.075,compact ? -1.29 : -1.36)
      if (compact) {
        grip.arm = side < 0 ? 0.166 : 0.16
        grip.spindle = 0.078
      }
    }
    state.notch = 5
    driver.gestures.pressDoor('open')
    for (let frame=0; frame<=54; frame++) {
      if (frame === 22) {
        state.notch = -8
        driver.gestures.pressEmergency()
      }
      const power = THREE.MathUtils.smoothstep(frame,0,9) - THREE.MathUtils.smoothstep(frame,22,32)
      const braking = THREE.MathUtils.smoothstep(frame,22,32)
      master.pivot.rotation.y = compact ? -0.035 + power*0.63 : 0.20 + power*0.85
      brake.pivot.rotation.y = compact ? 0.60 - braking*0.52 : -0.18 - braking*0.95
      seat.update(light,0.02*Math.sin(frame),0.012,0.02*Math.cos(frame))
      driver.update(1/30,state,master,brake,light,compact,door,seat.torso,eb)
      for (const mesh of [driver.left,driver.right,sleeves]) {
        mesh.updateMatrix()
        const pos = mesh.geometry.getAttribute('position')
        for (let i=0; i<pos.count; i++) {
          v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix)
          assert.ok(v.z > -0.98 || v.y > top+0.045, 'inside the worktop')
        }
        if (mesh === sleeves) continue
        const side = mesh === driver.left ? -1 : 1
        const first = side < 0 ? 0 : stride
        shoulder.set(0,0,0)
        for (let i=0; i<10; i++) {
          point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix)
          assert.ok(point.distanceTo(v.fromBufferAttribute(p,first+i)) < 1e-6, 'open cuff seam')
          shoulder.add(v.fromBufferAttribute(p,first+120+i))
        }
        point.set(side*DRIVER_SHOULDER.x,DRIVER_SHOULDER.y,DRIVER_SHOULDER.z)
        point.applyQuaternion(seat.torso.quaternion).add(seat.torso.position)
        assert.ok(shoulder.multiplyScalar(0.1).distanceTo(point) < 1e-6, 'detached shoulder')
      }
      if (frame%4 === 0) checkFolds(sleeves.geometry,knees)
    }
    driver.dispose()
  }
  seat.dispose()
})
