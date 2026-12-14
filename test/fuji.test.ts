import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial, Raycaster, Vector3, type LatheGeometry } from 'three'
import { makeFuji } from '../src/game/fuji.ts'
import { FUJI, fujiRadiusAt } from '../src/game/ridgeLayout.ts'

function profile(geometry: LatheGeometry, meridian: number) {
  const count = geometry.parameters.points.length
  const p = geometry.getAttribute('position')
  return Array.from({ length: count }, (_, i) => {
    const k = meridian * count + i
    return [p.getX(k), p.getY(k), p.getZ(k)]
  })
}

test('Fuji: cráter ancho, ladera cóncava y la misma huella al nivel de la llanura', () => {
  const foot = fujiRadiusAt(-FUJI.baseY / FUJI.h)
  assert.ok(Math.abs(foot - 1558.2351423) < 1e-5)
  const rim = fujiRadiusAt(1)
  assert.ok(rim / foot > .08 && rim / foot < .12, 'la cima se distingue a distancia')
  const nearTop = fujiRadiusAt(.8) - rim
  const nearFoot = fujiRadiusAt(.1) - fujiRadiusAt(.3)
  assert.ok(nearTop > 145 && nearTop < 235, 'sin aguja ni cúpula')
  assert.ok(nearFoot > 1.8 * nearTop, 'la falda se abre hacia la llanura')
})

test('Fuji: la roca y la nieve se tocan sin solaparse en todos los meridianos, también en invierno', () => {
  const { body, cap, winterCap, setWinter } = makeFuji(new MeshBasicMaterial(), new MeshBasicMaterial())
  const sides = body.geometry.parameters.segments
  const reference: number[][][] = []
  for (const winter of [false, true, false]) {
    setWinter(winter)
    const snow = winter ? winterCap : cap
    assert.deepEqual([body.visible, cap.visible, winterCap.visible], [true, !winter, winter])
    assert.deepEqual(body.position.toArray(), [FUJI.x, FUJI.baseY, FUJI.z])
    assert.ok(body.position.equals(snow.position))
    assert.equal(snow.geometry.parameters.segments, sides)
    const joins: number[] = [], rim: number[] = []
    for (let i = 0; i <= sides; i++) {
      const lower = profile(body.geometry, i)
      const upper = profile(snow.geometry, i)
      assert.deepEqual(lower.at(-1), upper[0])
      joins.push(upper[0][1] / FUJI.h)
      const slope = lower.concat(upper.slice(1))
      assert.equal(slope[0][1], 0)
      rim.push(slope.at(-1)![1])
      // Both halves sample the same horizontal line of the print.
      const a = body.geometry, b = snow.geometry
      const k = (i + 1) * lower.length - 1, l = i * upper.length
      assert.equal(a.attributes.uv.getX(k), b.attributes.uv.getX(l))
      assert.equal(a.attributes.uv.getY(k), b.attributes.uv.getY(l))
      for (let j = 0; j < slope.length; j++) {
        const [x, y, z] = slope[j]
        if (j) assert.ok(y > slope[j - 1][1], 'una única superficie por altura')
        assert.ok(Math.abs(Math.hypot(x, z) - fujiRadiusAt(y / FUJI.h)) < 0.0003)
      }
      if (!reference[i]) reference.push(slope)
      else assert.deepEqual(slope, reference[i], 'la silueta se conserva al cambiar la cota')
    }
    assert.deepEqual(reference[0], reference[sides])
    assert.equal(Math.max(...rim), FUJI.h)
    assert.ok(Math.min(...rim) >= .977 * FUJI.h && Math.min(...rim) < .99 * FUJI.h)
    const line = winter ? 0.28 : 0.55
    assert.ok(joins.every(h => h > line - 0.08 && h < line + 0.025))
    assert.ok(Math.max(...joins) - Math.min(...joins) > 0.05, 'borde irregular de la nieve')
    assert.equal((body.geometry.index!.count + snow.geometry.index!.count) / 3, 2496)
  }
})

test('Fuji: al acercarse a la cumbre un rayo solo toca la cara de nieve visible', () => {
  const { body, cap, winterCap, setWinter } = makeFuji(new MeshBasicMaterial(), new MeshBasicMaterial())
  const origin = new Vector3()
  const ray = new Raycaster()
  for (const winter of [false, true]) {
    setWinter(winter)
    const snow = winter ? winterCap : cap
    body.updateMatrixWorld()
    snow.updateMatrixWorld()
    for (let angle = 0.037; angle < 2 * Math.PI; angle += 0.43) {
      origin.set(FUJI.x + Math.cos(angle) * 5050, 3, FUJI.z + Math.sin(angle) * 5050)
      for (const height of [0.24, 0.78, 0.91, 0.98]) {
        const target = body.position.clone().add(new Vector3(0, height * FUJI.h, 0))
        ray.set(origin, target.sub(origin).normalize())
        const hits = ray.intersectObjects([body, snow], false)
        assert.equal(hits.length, 1)
        assert.ok(hits[0].object === (height > 0.5 ? snow : body))
      }
    }
  }
})
