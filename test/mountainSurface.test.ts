import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track, mountainRoadPath, groundHeightAt, terrainRelief, EMBANKMENT, embankmentSurface, BASE_GROUND_Y } from '../src/game/Track.ts'
import { COAST_SPAN, spanKm, stationFraction } from '../src/data/stations.ts'
import { reliefWeight } from '../src/game/gardenStrip.ts'
import { PARCEL } from '../src/game/terrainArt.ts'
import { fitMountainRoad, mountainAsphalt, mountainLanes, applyMountainSeat } from '../src/game/mountainSurface.ts'

import { makeCar } from '../src/game/showaCars.ts'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const rail = new Track()
const street = new Track(rail)
const samples = mountainRoadPath(street)
const pts = samples.map(s => new THREE.Vector3(s.x, groundHeightAt(s.trackY, s.off) + terrainRelief(s.x, s.z, s.off) + .1, s.z))
const road = mountainAsphalt(pts)

// Independent copy of the ground cross-section in Game.buildTrackVisual.
// Read the resulting Float32 triangles with Three raycasts in world space.
function terrain(level: boolean) {
  const size = 14000, count = 96
  const plain = new THREE.PlaneGeometry(size, size, count, count)
  const pos = plain.getAttribute('position')
  const near = Array.from({ length: 256 }, (_, k) => rail.pointAt(k / 256))
  const reach = EMBANKMENT.crown + EMBANKMENT.skirt
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = -pos.getY(i)
    let best = Infinity, at = 0
    near.forEach((p, k) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2
      if (d < best) { best = d; at = k }
    })
    const d = Math.sqrt(best), p = near[at], t = at / near.length
    const sea = x * x + z * z > p.x * p.x + p.z * p.z && t > COAST_SPAN.from - spanKm(.58) && t < COAST_SPAN.to + spanKm(.2)
    const w = level ? reliefWeight(d, size / count, rail.getLength() / near.length, reach) : 1
    pos.setZ(i, sea ? 0 : terrainRelief(x, z, d) * w)
  }
  const bank = new THREE.BufferGeometry()
  const positions: number[] = [], indices: number[] = []
  const segments = Math.ceil(rail.getLength() / 12)
  for (let i = 0; i <= segments; i++) {
    const p = street.pointAt(i / segments), f = street.tangentAt(i / segments)
    const n = new THREE.Vector3(-f.z, 0, f.x).normalize()
    for (const lat of [-reach, -EMBANKMENT.crown, EMBANKMENT.crown, reach]) {
      const lip = level && p.y === 0 && Math.abs(lat) === reach
      const d = lip ? Math.sign(lat) * PARCEL.ribbonEdges[0] : lat
      const q = p.clone().addScaledVector(n, d)
      positions.push(q.x, lip ? BASE_GROUND_Y + .01 : embankmentSurface(p.y, d), q.z)
    }
    if (i < segments) for (let k = 0; k < 3; k++) {
      const a = i * 4 + k
      indices.push(a, a+1, a+4, a+1, a+5, a+4)
    }
  }
  bank.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  bank.setIndex(indices)
  const floor = new THREE.Mesh(plain)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = BASE_GROUND_Y
  floor.updateMatrixWorld()
  return { plain, bank, land: [floor, new THREE.Mesh(bank)] }
}

const level = terrain(true)
const fitted = fitMountainRoad(road, level.plain, level.bank)
const mesh = new THREE.Mesh(fitted)
const probe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
function height(objects: THREE.Mesh[], x: number, z: number) {
  probe.ray.origin.set(x, 500, z)
  return probe.intersectObjects(objects)[0]?.point.y ?? NaN
}
const original = terrain(false)
test('carretera · la muestra 153 reproduce el defecto y la malla ajustada se apoya en las 221 secciones', () => {
  const at = pts[153]
  assert.equal(pts.length, 221)
  assert.ok(Math.abs(at.y - height(original.land, at.x, at.z) - .07569) < .001)
  assert.ok(Math.abs(at.y - height(level.land, at.x, at.z) - 2.71821) < .001)
  assert.ok(Math.abs(height([mesh], at.x, at.z) - height(level.land, at.x, at.z) - .1) < .001)
  // Endpoints are on the mesh boundary. Use the actual Float32 cross-section
  // (rather than the Float64 survey position outside the first/last face).
  const pos = road.getAttribute('position')
  for (let i = 0; i < pts.length; i++) {
    const x = (pos.getX(2*i) + pos.getX(2*i + 1)) / 2
    const z = (pos.getZ(2*i) + pos.getZ(2*i + 1)) / 2
    const gap = height([mesh], x, z) - height(level.land, x, z)
    assert.ok(Math.abs(gap - .1) < .001, 'sección ' + i + ', separación ' + gap)
  }
})

test('carretera · el talud no atraviesa los arcenes y el asfalto conserva huella y presupuesto', () => {
  const area = (geo: THREE.BufferGeometry) => {
    const pos = geo.getAttribute('position'), ids = geo.index!
    let total = 0
    for (let i = 0; i < ids.count; i += 3) {
      const a = ids.getX(i), b = ids.getX(i + 1), c = ids.getX(i + 2)
      const twice = (pos.getZ(b) - pos.getZ(a)) * (pos.getX(c) - pos.getX(a))
        - (pos.getX(b) - pos.getX(a)) * (pos.getZ(c) - pos.getZ(a))
      assert.ok(twice >= 0)
      total += twice / 2
    }
    return total
  }
  assert.ok(Math.abs(area(fitted) / area(road) - 1) < .00001)
  assert.ok(fitted.index!.count / 3 <= 1100)
  assert.ok(fitted.getAttribute('position').count <= 3200)
  for (const i of [25, 45, 99, 100, 103, 105, 107, 111, 114, 115, 119, 121, 122, 123, 153, 170, 214]) {
    const pos = road.getAttribute('position')
    const a = new THREE.Vector3().fromBufferAttribute(pos, 2 * i)
    const b = new THREE.Vector3().fromBufferAttribute(pos, 2 * i + 1)
    for (const frac of [.01, .25, .75, .99]) {
      const p = a.clone().lerp(b, frac)
      const gap = height([mesh], p.x, p.z) - height(level.land, p.x, p.z)
      assert.ok(Math.abs(gap - .1) < .001, 'arcén ' + i + ', separación ' + gap)
    }
  }
})

test('referencia B · comprobar el centro de los dos carriles deja sin medir las ruedas', () => {
  const path = new THREE.CatmullRomCurve3(pts.slice(11, 134)).getSpacedPoints(330)
  const { directions, slope } = oldLanes(mesh, path, 1.31)
  assert.ok(slope.some(v => Math.abs(v) > .15))
  let worst = 0
  for (let i = 1; i < path.length - 1; i++) {
    const prev = path[i - 1], next = path[i + 1]
    const left = new THREE.Vector3(next.z - prev.z, 0, prev.x - next.x).normalize()
    for (const k of [0, 1]) {
      const p = path[i].clone().addScaledVector(left, k ? -1.31 : 1.31)
      const delta = directions[k][i] - height([mesh], p.x, p.z)
      worst = Math.max(worst, Math.abs(delta))
    }
  }
  assert.ok(worst < .001, 'desfase de carril ' + worst)
})

test('Takayama · ambos lados conservan la franja nivelada por encima de la llanura', () => {
  const marker = stationFraction('takayama')
  for (const m of [-95, -45, 0, 45, 95]) {
    const t = marker + m / street.getLength(), p = street.pointAt(t), dir = street.tangentAt(t)
    const n = new THREE.Vector3(-dir.z, 0, dir.x).normalize()
    for (const side of [-1, 1]) for (const off of [17, 26, 33.67, 39, 45]) {
      const q = p.clone().addScaledVector(n, side * off)
      const bottom = height([level.land[0]], q.x, q.z), top = height([level.land[1]], q.x, q.z)
      assert.ok(Math.abs(bottom - BASE_GROUND_Y) < .00001)
      assert.ok(top - bottom >= .0099, 'separación ' + (top - bottom) + ' a ' + m + ' / ' + side * off)
    }
  }
})

// Baseline B. Its probes were at the lane centre, halfway between axles.
function oldLanes(road: THREE.Mesh, path: THREE.Vector3[], lane: number) {
  const probe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  const directions = [new Float32Array(path.length), new Float32Array(path.length)]
  const slope = new Float32Array(path.length)
  const left = new THREE.Vector3()
  for (let i = 0; i < path.length; i++) {
    const p = path[i], prev = path[Math.max(0, i - 1)], next = path[Math.min(i + 1, path.length - 1)]
    left.set(next.z - prev.z, 0, prev.x - next.x).normalize()
    for (let k = 0; k < 2; k++) {
      probe.ray.origin.set(p.x, 500, p.z).addScaledVector(left, k ? -lane : lane)
      const hit = probe.intersectObject(road, false)[0]
      directions[k][i] = hit ? hit.point.y : p.y
    }
    slope[i] = (directions[0][i] - directions[1][i]) / (lane * 2)
  }
  return { directions, slope }
}

test('ruedas · los cuatro turismos apoyan ambos ejes en su carril, en los dos sentidos', () => {
  const fleet = ['hatch', 'sedan', 'kei', 'pickup'] as const
  const cars = mergeGeometries(fleet.map((kind, k) => {
    const g = makeCar(kind, 0)
    g.setAttribute('joint', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k + 1), 1))
    return g
  }))
  const path = new THREE.CatmullRomCurve3(pts.slice(11, 134)).getSpacedPoints(330)
  const headings = path.map((_, i) => new THREE.Vector3().subVectors(path[Math.min(i + 1, 330)], path[Math.max(0, i - 1)]).normalize())
  const bank = oldLanes(mesh, path, 1.31)
  const table = mountainLanes(mesh, path, headings, 1.31, cars)
  const forward = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3()
  const model = new THREE.Matrix4()
  const tire = new THREE.Vector3()
  const x = cars.getAttribute('position'), joint = cars.getAttribute('joint')
  const diagonal = cars.getAttribute('wheelDiagonal')
  const ids = cars.index!
  const roadMeshes = [mesh]
  assert.ok(table.reduce((bytes, entries) => bytes + entries.byteLength, 0) <= 90 * 1024)
  // No separated triangles on the tyre sidewall. Every triangle belongs
  // either to a single wheel or to the rigid body.
  for (let i = 0; i < ids.count; i += 3) {
    const sign = diagonal.getX(ids.getX(i))
    assert.equal(diagonal.getX(ids.getX(i + 1)), sign)
    assert.equal(diagonal.getX(ids.getX(i + 2)), sign)
  }
  for (let k = 0; k < 4; k++) {
    const side = k < 2 ? 1 : -1
    const contacts = new Map<string, { q: THREE.Vector3; spin: number }>()
    const tagged = [0, 0, 0, 0]
    for (let i = 0; i < x.count; i++) {
      if (joint.getX(i) !== k + 1) continue
      const spin = diagonal.getX(i)
      if (spin) tagged[Number(x.getX(i) < 0) + 2 * Number(x.getZ(i) < 0)]++
      if (x.getY(i) !== 0) continue
      const contact = new THREE.Vector3().fromBufferAttribute(x, i)
      assert.equal(spin, Math.sign(contact.x * contact.z))
      contacts.set(contact.toArray().join(','), {q: contact, spin})
    }
    assert.equal(contacts.size, 8)
    // 12 tread quads, inner disk, three concentric rings and a hexagon.
    assert.deepEqual(tagged, [102, 102, 102, 102])
    const errors: [number[], number[]] = [[], []]
    for (let u = 2.025; u < 328; u += .499) {
      const j = Math.floor(u), t = u - j
      for (const variant of [0, 1] as const) {
        point.lerpVectors(path[j], path[j + 1], t)
        forward.lerpVectors(headings[j], headings[j + 1], t).normalize().multiplyScalar(side)
        left.set(forward.z, 0, -forward.x).normalize()
        point.addScaledVector(left, 1.31)
        let travel = 0
        if (variant) travel = applyMountainSeat(table[k], u, point, forward, left, up)
        else {
          const heights = bank.directions[side === 1 ? 0 : 1]
          point.y = THREE.MathUtils.lerp(heights[j], heights[j + 1], t)
          left.y = side * THREE.MathUtils.lerp(bank.slope[j], bank.slope[j + 1], t)
          up.crossVectors(forward, left).normalize()
          left.crossVectors(up, forward)
        }
        model.makeBasis(left, up, forward).setPosition(point)
        assert.ok(Math.abs(model.determinant() - 1) < 1e-8)
        assert.ok(forward.dot(headings[j]) * side > .9)
        for (const {q, spin} of contacts.values()) {
          tire.copy(q).applyMatrix4(model)
          tire.y += spin * travel
          const gap = tire.y - height(roadMeshes, tire.x, tire.z)
          assert.ok(Number.isFinite(gap))
          errors[variant].push(gap)
        }
      }
    }
    const stats = (a: number[]) => {
      const sorted = a.map(Math.abs).sort((a, b) => a - b)
      return [Math.min(...a),Math.max(...a),sorted[Math.floor(sorted.length * .95)],sorted[Math.floor(sorted.length * .99)],a.filter(q => Math.abs(q) > .05).length]
    }
    const before = stats(errors[0]), after = stats(errors[1])
    assert.equal(errors[1].length, 5232)
    assert.equal(after[4], 0)
    assert.ok(before[0] < -.2 && before[1] > .19, 'el caso de control reproduce el defecto')
    assert.ok(after[0] > -.025 && after[1] < .025, fleet[k] + ' · apoyo máximo')
    assert.ok(after[2] < .005 && after[3] < .012, fleet[k] + ' · percentiles de apoyo')
  }
})
