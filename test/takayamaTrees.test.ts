import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { leafTile, takayamaDetail, takayamaTrees } from '../src/game/takayamaTrees.ts'

// JL08, station frame. Bounds of the four rotated near-row barns.
const barns = [
  { back: 17.35, start: -6.62, end: 1.29 },
  { back: 17.20, start: 4.41, end: 12.39 },
  { back: 17.68, start: 30.10, end: 39.10 },
  { back: 15.93, start: 40.80, end: 50.29 },
]
const ground = () => -0.48

test('Takayama · una malla, dos niveles y un mosaico pequeño con mipmaps', () => {
  const { geometry, full, coarse } = takayamaTrees(barns, ground)
  const index = geometry.getIndex()!
  assert.ok(index.array instanceof Uint16Array)
  assert.equal(geometry.groups.length, 0)
  assert.equal(index.count, full + coarse)
  assert.ok(full > coarse && full <= 10_500 * 3 && coarse <= 2_900 * 3)
  const count = geometry.getAttribute('position').count
  for (const a of ['color', 'normal', 'uv']) assert.equal(geometry.getAttribute(a).count, count)
  for (const i of index.array) assert.ok(i < count)
  const map = leafTile()
  assert.equal(map.image.width, 128)
  assert.equal(map.image.height, 128)
  assert.equal(map.generateMipmaps, true)
  assert.equal(map.minFilter, THREE.LinearMipMapLinearFilter)
  assert.deepEqual(map.image.data, leafTile().image.data)
})

test('Takayama · los dos niveles respetan el corredor, los almacenes y la órbita exterior', () => {
  for (const seed of [undefined, 'hida', 'otra', 'JL08']) {
    const { geometry } = takayamaTrees(barns, ground, seed)
    const p = geometry.getAttribute('position')
    const I = geometry.getIndex()!
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2)
      const d = -Math.max(p.getX(a), p.getX(b), p.getX(c))
      const lo = Math.min(p.getZ(a), p.getZ(b), p.getZ(c))
      const hi = Math.max(p.getZ(a), p.getZ(b), p.getZ(c))
      assert.ok(d >= 12.3 && lo > -21 && hi < 65.6)
      // The exterior eye is on a 36 m orbit at a minimum 0.18 rad
      // elevation. Tall branches must clear it on the outside.
      assert.ok(d > 36 || Math.max(p.getY(a), p.getY(b), p.getY(c)) < 7)
      for (const lot of barns) {
        assert.ok(d > lot.back + 0.4 || hi < lot.start - 0.4 || lo > lot.end + 0.4)
      }
    }
  }
})

test('Takayama · las plantas siguen al suelo y las cuatro paletas vuelven a su origen', () => {
  const { geometry, setSeason } = takayamaTrees(barns, ground)
  const raised = takayamaTrees(barns, () => ground() + 3).geometry
  const p = geometry.getAttribute('position'), q = raised.getAttribute('position')
  assert.deepEqual(raised.getIndex()!.array, geometry.getIndex()!.array)
  for (let i = 0; i < p.count; i++) {
    assert.equal(q.getX(i), p.getX(i))
    assert.equal(q.getZ(i), p.getZ(i))
    assert.ok(Math.abs(q.getY(i) - p.getY(i) - 3) < 0.00001)
  }
  const colors = geometry.getAttribute('color')
  const spring = colors.array.slice()
  for (const season of ['summer', 'autumn', 'winter'] as const) {
    setSeason(season)
    assert.notDeepEqual(colors.array, spring)
    assert.ok(colors.array.every(Number.isFinite))
  }
  setSeason('spring')
  assert.deepEqual(colors.array, spring)
})

test('Takayama · margen al pasar de cerca a lejos y al salir de la zona', () => {
  assert.equal(takayamaDetail(0, 100, 200), 2)
  assert.equal(takayamaDetail(2, 145, 200), 2)
  assert.equal(takayamaDetail(1, 145, 200), 1)
  assert.equal(takayamaDetail(1, 145, 600), 2)
  assert.equal(takayamaDetail(2, 300, 900), 1)
  assert.equal(takayamaDetail(1, 915, 600), 1)
  assert.equal(takayamaDetail(0, 915, 600), 0)
  assert.equal(takayamaDetail(2, 940, 900), 0)
})
