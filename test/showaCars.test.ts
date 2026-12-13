import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CAR_TYPES, makeCar, carLength } from '../src/game/showaCars.ts'

test('Tráfico · las seis siluetas caben en el carril y las cuatro ruedas apoyan', () => {
  const profiles = new Set<string>()
  for (const kind of CAR_TYPES) {
    const g = makeCar(kind, 0xfffcf4)
    assert.deepEqual(Object.keys(g.attributes).sort(), ['color', 'lamp', 'position'])
    assert.equal(g.groups.length, 0)
    const p = g.getAttribute('position')
    const index = g.index!
    assert.ok(index.count > 0 && index.count / 3 <= 850)
    const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, index.getX(i))
    for (let i = 0; i < index.count; i += 3) {
      assert.ok(new THREE.Triangle(v(i), v(i + 1), v(i + 2)).getArea() > 1e-8, kind)
    }
    const contact = new Set<string>()
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) === 0) contact.add(Math.sign(p.getX(i)) + ',' + Math.sign(p.getZ(i)))
    }
    assert.equal(contact.size, 4)
    g.computeBoundingBox()
    const { min, max } = g.boundingBox!
    assert.equal(min.y, 0)
    assert.ok(max.x <= 0.9 && min.x >= -0.9 && max.z <= 2.22 && min.z >= -2.22)
    assert.ok(Math.abs(min.z + carLength(kind) / 2) < 1e-6 && Math.abs(max.z - carLength(kind) / 2) < 1e-6)
    profiles.add([max.x, max.y, max.z].join('/'))
  }
  assert.equal(profiles.size, 6)
})

test('Tráfico · cambiar el esmalte conserva faros al frente y pilotos de marcha y freno detrás', () => {
  for (const kind of CAR_TYPES) {
    const red = makeCar(kind, 0x842016)
    const ivory = makeCar(kind, 0xfcf1da)
    const p = red.getAttribute('position'),
      lamps = red.getAttribute('lamp')
    assert.deepEqual(p.array, ivory.getAttribute('position').array)
    assert.deepEqual(lamps.array, ivory.getAttribute('lamp').array)
    assert.equal(p.count, lamps.count)
    const redRgb = red.getAttribute('color'),
      ivoryRgb = ivory.getAttribute('color')
    assert.notDeepEqual(redRgb.array, ivoryRgb.array)
    const found = new Set<number>()
    for (let i = 0; i < p.count; i++) {
      const mode = lamps.getX(i)
      found.add(mode)
      if (!mode) continue
      assert.equal(redRgb.getX(i), ivoryRgb.getX(i))
      assert.equal(redRgb.getY(i), ivoryRgb.getY(i))
      assert.equal(redRgb.getZ(i), ivoryRgb.getZ(i))
      if (mode === 4) assert.ok(p.getY(i) > 1.49)
      else assert.ok(p.getZ(i) * (mode === 1 ? 1 : -1) > carLength(kind) / 2 - 0.1)
    }
    assert.deepEqual(found, new Set(kind === 'taxi' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]))
  }
})
