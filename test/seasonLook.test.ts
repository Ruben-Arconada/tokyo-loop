import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CLOUD_COUNT_BASE,
  CLOUD_COUNT_MAX,
  CLOUD_LOOK,
  FRESH_GAIN,
  GROUND_GRADE,
  SKY_GRADE,
  cloudLook,
  gradeBand,
  groundGrade,
  skyGrade,
  skyGradeWeight,
  type SeasonId,
} from '../src/game/seasonLook.ts'
import { LUMA_WEIGHTS, TERRAIN_ALBEDO, TERRAIN_BASE, TERRAIN_SEASON_PULL, relAlbedo } from '../src/game/terrainArt.ts'
import { linearToSrgb8 } from '../src/game/trackBed.ts'

const SEASONS: SeasonId[] = ['spring', 'summer', 'autumn', 'winter']

test('otoño e invierno no cambian: ya los nombraban 7 de 7', () => {
  for (const s of ['autumn', 'winter'] as const) {
    assert.deepEqual(GROUND_GRADE[s], { fleck: 0, fresh: 0, contrast: 1, verge: 0 })
    for (const band of [SKY_GRADE[s].top, SKY_GRADE[s].mid, SKY_GRADE[s].low]) {
      assert.equal(band.mix, 0)
      assert.deepEqual([...band.gain], [1, 1, 1])
    }
    assert.equal(CLOUD_LOOK[s].count, CLOUD_COUNT_BASE)
    assert.equal(CLOUD_LOOK[s].size, 1)
    assert.equal(CLOUD_LOOK[s].lift, 1)
  }
})

test('?seasons=legacy es la RC 0.2.4 en las cuatro estaciones', () => {
  for (const s of SEASONS) {
    assert.deepEqual(groundGrade(s, true), GROUND_GRADE.autumn)
    assert.deepEqual(skyGrade(s, true), SKY_GRADE.autumn)
    assert.deepEqual(cloudLook(s, true), CLOUD_LOOK.autumn)
  }
})

test('primavera y verano difieren en CLASE, no solo en cantidad', () => {
  // Flecks only in spring; harder contrast and the verge's grass only in summer.
  assert.ok(GROUND_GRADE.spring.fleck > 0 && GROUND_GRADE.summer.fleck === 0)
  assert.ok(GROUND_GRADE.summer.contrast > 1 && GROUND_GRADE.spring.contrast === 1)
  assert.ok(GROUND_GRADE.summer.verge > 0 && GROUND_GRADE.spring.verge === 0)
  // Spring's sky pales toward the haze; summer's deepens (blue kept, red cut).
  assert.ok(SKY_GRADE.spring.mid.mix > 0)
  assert.ok(SKY_GRADE.summer.mid.gain[0] < SKY_GRADE.summer.mid.gain[2])
  assert.ok(CLOUD_LOOK.summer.count > CLOUD_LOOK.spring.count && CLOUD_LOOK.summer.size > CLOUD_LOOK.spring.size)
  assert.equal(CLOUD_COUNT_MAX, CLOUD_LOOK.summer.count)
})

test('el verde fresco de primavera no aclara el suelo (puerta de luma aprobada)', () => {
  const dLuma = (FRESH_GAIN[0] - 1) * LUMA_WEIGHTS[0] + (FRESH_GAIN[1] - 1) * LUMA_WEIGHTS[1] + (FRESH_GAIN[2] - 1) * LUMA_WEIGHTS[2]
  assert.ok(Math.abs(dLuma) < 0.002, `Δluma ${dLuma}`)
})

test('el verano del suelo se separa de la primavera en tono, no solo en valor', () => {
  // As 8-bit sRGB albedo (what the eye compares): the old pull moved the
  // corridor grass (77,128,52) to (66,112,42) — a darker spring, which the
  // noon light squeezed to 8 units on screen. The deep summer moves it about
  // twice as far, and mostly out of red and blue: a different green.
  const spring = relAlbedo(TERRAIN_ALBEDO.corridor)
  const pulled = (target: readonly number[], k: number) => spring.map((v, i) => v + (target[i] - v) * k)
  const s8 = (c: readonly number[]) => c.map((v) => linearToSrgb8(v * TERRAIN_BASE))
  const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const sp8 = s8(spring)
  const old8 = s8(pulled(relAlbedo(TERRAIN_ALBEDO.summer), TERRAIN_SEASON_PULL.summer))
  const deep8 = s8(pulled(relAlbedo(TERRAIN_ALBEDO.summerDeep), TERRAIN_SEASON_PULL.summerDeep))
  assert.ok(dist(sp8, deep8) > 1.8 * dist(sp8, old8), `antes ${dist(sp8, old8).toFixed(1)}, ahora ${dist(sp8, deep8).toFixed(1)}`)
  // Hue: far less red per unit of green, and blue nearly gone.
  assert.ok(deep8[0] / deep8[1] < 0.7 * (sp8[0] / sp8[1]), `${deep8}`)
  assert.ok(deep8[2] / deep8[1] < 0.6 * (sp8[2] / sp8[1]), `${deep8}`)
  // And it is not a dusk: the green channel holds within 15 % of spring's.
  assert.ok(deep8[1] > 0.85 * sp8[1], `${deep8}`)
})

test('el tinte del cielo no toca el alba, el ocaso ni la noche', () => {
  // Clock elevations: 17:30 ≈ 12°, night < 0, 10:30 and 13:00 ≈ 81–83°.
  assert.equal(skyGradeWeight(-20), 0)
  assert.equal(skyGradeWeight(12), 0)
  assert.equal(skyGradeWeight(81), 1)
  const c = { r: 0.1, g: 0.2, b: 0.3 }
  gradeBand(c, SKY_GRADE.summer.mid, 0)
  assert.deepEqual(c, { r: 0.1, g: 0.2, b: 0.3 })
  gradeBand(c, SKY_GRADE.summer.mid, 1)
  assert.ok(c.r < 0.1 && c.b === 0.3)
})
