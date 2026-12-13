import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { TAKAYAMA } from '../src/game/matsuriLayout.ts'
import { DECK_HEIGHT, festivalStreet } from '../src/game/matsuriStreet.ts'
import { buildMatsuri } from '../src/game/matsuriGeometry.ts'
import type { NearRowPiece } from '../src/game/nearRowLayout.ts'

// In the frame of a straight track. IDs intentionally unrelated to the
// canonical plan. The barn's eave projects 0.4 u towards the railway.
function barn(z: number, front: number): NearRowPiece {
  return {
    index: 200 + z,
    kind: 'barn',
    tier: 'quiet',
    side: 1,
    zone: TAKAYAMA,
    t: z / 1000,
    s: 1000 + z,
    front,
    depth: 5,
    length: 7.8,
    height: 4.2,
    x: -front - 2.5,
    z,
    yaw: 0,
    baseY: -0.58,
    groundMin: -0.48,
    groundMax: -0.48,
    sizeKey: 'barn:7',
    parts: [
      { shape: 'box', out0: 0.4, out1: 4.6, along0: -3.5, along1: 3.5, y0: 1.3, y1: 3.4, colour: 0 },
      { shape: 'face', out0: 0.34, out1: 0.34, along0: -2, along1: 0.2, y0: 0.05, y1: 2.6, colour: 0 },
      { shape: 'face', out0: 0.39, out1: 0.39, along0: 1.3, along1: 2.5, y0: 2, y1: 2.8, colour: 0 },
    ],
  }
}

const houses = [barn(-3, 12.34), barn(8, 10.99), barn(35, 11.05), barn(45, 10.05)]
const layout = (pieces: NearRowPiece[]) => festivalStreet(pieces, new THREE.Matrix4(), 1000, () => -0.48)

test('JL08 · la fiesta usa las fachadas construidas, con una pareja entre los puestos y clientes frente a ellos', () => {
  const { fronts, neighbours } = layout(houses.slice().reverse())
  assert.deepEqual(
    fronts.map((h) => h.shop),
    ['potatoes', null, 'amazake', null],
  )
  assert.equal(neighbours.length, 8)
  const pair = neighbours.filter((n) => n.pose === 'talk')
  assert.deepEqual(
    pair.map((n) => [n.row, n.flip]),
    [
      [4, false],
      [13, true],
    ],
  )
  assert.equal(neighbours.filter((n) => n.pose === 'back').length, 2)
  for (const [i, p] of neighbours.entries()) {
    assert.equal(p.y, -0.48 + DECK_HEIGHT)
    assert.ok(p.x < -8.5 && Math.abs(p.z) < 47)
    for (const q of neighbours.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 1.35)
  }
  for (const [i, f] of fronts.entries()) {
    const origin = f.point(0, 0, 0)
    assert.equal(origin[2], houses[i].z)
    assert.ok(Math.abs(origin[0] + houses[i].front + 0.4) < 0.00001)
    assert.ok(f.point(0, f.porch, 0)[0] < -8.5)
  }
})

test('JL08 · la decoración sigue el ángulo de la pared, la cota y el marco de la estación', () => {
  const h = { ...houses[0], yaw: 0.127 }
  const matrix = new THREE.Matrix4().makeRotationY(0.5).setPosition(15, 4, 50)
  const { fronts, neighbours } = festivalStreet([h], matrix, 1000, () => -0.48)
  const p = fronts[0].point(fronts[0].window.u + 0.19, 0.68, DECK_HEIGHT)
  const anchor = new THREE.Vector3(...p).applyMatrix4(matrix)
  const n = neighbours[0]
  assert.ok(anchor.distanceTo(new THREE.Vector3(n.x, n.y, n.z)) < 1e-6)
  assert.deepEqual(
    layout([{ ...h, side: -1 }, { ...h, zone: TAKAYAMA + 1 }, { ...h, groundMax: 1 }, barn(61, 11), barn(5, 8)]),
    { fronts: [], neighbours: [] },
  )
})

test('JL08 · las fachadas comparten malla y atlas y dejan solo luces interiores y toldos a distancia', () => {
  const { fronts } = layout(houses)
  const base = buildMatsuri()
  const dressed = buildMatsuri(fronts)
  assert.equal(dressed.geometry.groups.length, 0)
  assert.ok(dressed.full > base.full && (dressed.full - base.full) / 3 <= 550)
  assert.equal(dressed.coarse - base.coarse, 24 * 3)
  assert.equal(dressed.full + dressed.coarse, dressed.geometry.index!.count)
  assert.ok(dressed.geometry.getAttribute('uv').array.every((n) => n >= 0 && n <= 1))
  assert.ok(dressed.glows.length - base.glows.length <= 16)
  const positions = dressed.geometry.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    if (x < 0) assert.ok(x < -8.5 && positions.getY(i) >= -0.481)
  }
})
