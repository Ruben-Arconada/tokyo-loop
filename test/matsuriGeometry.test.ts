import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMatsuri, matsuriDetail } from '../src/game/matsuriGeometry.ts'
import { STALLS } from '../src/game/matsuriLayout.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'

test('Takayama · una malla indexada, dos rangos y un presupuesto aparte del kit', () => {
  const { geometry, glows, full, coarse } = buildMatsuri()
  const index = geometry.getIndex()!
  const n = geometry.getAttribute('position').count
  assert.ok(index.array instanceof Uint16Array)
  assert.equal(geometry.groups.length, 0)
  assert.equal(index.count, full + coarse)
  assert.ok(full / 3 <= 2800 && full > coarse && coarse / 3 <= 300 && coarse > 0)
  assert.ok(glows.length <= 80)
  assert.equal(glows.filter((g) => g.flat).length, STALLS.length)
  for (const g of glows) {
    assert.ok(g.ceiling > g.y && g.size > 0 && g.x > PLATFORM_GEOM.inner)
    if (g.flat) assert.ok(Math.abs(g.y - PLATFORM_GEOM.top) < 0.05)
  }
  for (const attr of Object.values(geometry.attributes)) {
    assert.equal(attr.count, n)
    assert.ok(attr.array.every(Number.isFinite))
  }
  assert.ok(geometry.getAttribute('uv').array.every((v) => v >= 0 && v <= 1))
  assert.ok(index.array.every((x) => x < n))
  assert.ok(
    index.array.byteLength + Object.values(geometry.attributes).reduce((sum, a) => sum + a.array.byteLength, 0) <=
      300 * 1024,
  )
  assert.deepEqual(buildMatsuri().geometry.getIndex()!.array, index.array)
})

test('Takayama · el arte respeta las huellas, la altura libre y la placa de estación en ambos niveles', () => {
  const { geometry } = buildMatsuri()
  const p = geometry.getAttribute('position')
  const epsilon = 1e-5
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    assert.ok(x >= PLATFORM_GEOM.inner && x <= PLATFORM_GEOM.outer)
    assert.ok(y >= PLATFORM_GEOM.top - epsilon && Math.abs(z) <= PLATFORM_GEOM.len / 2)
    if (x < 4.5) assert.ok(z < 6.3 || z > 13.7)
    if (y >= PLATFORM_GEOM.top + 2.2 || x >= PLATFORM_GEOM.outer - 0.21) continue
    assert.ok(
      STALLS.some(
        ({ bounds: { min, max } }) =>
          x >= min[0] - epsilon && x <= max[0] + epsilon && z >= min[2] - epsilon && z <= max[2] + epsilon,
      ),
      'Elemento bajo fuera de los mostradores en ' + [x, y, z],
    )
  }
})

test('Takayama · resolución, distancia y margen entre cambios de detalle', () => {
  assert.equal(matsuriDetail(0, 62, 200), 2)
  assert.equal(matsuriDetail(2, 80, 200), 2)
  assert.equal(matsuriDetail(0, 80, 200), 1)
  assert.equal(matsuriDetail(0, 120, 640), 1)
  assert.equal(matsuriDetail(2, 120, 640), 2)
  assert.equal(matsuriDetail(1, 120, 800), 2)
  assert.equal(matsuriDetail(0, 260, 390), 0)
  assert.equal(matsuriDetail(0, 260, 680), 1)
  assert.equal(matsuriDetail(1, 289, 680), 1)
  assert.equal(matsuriDetail(2, 301, 3000), 0)
})
