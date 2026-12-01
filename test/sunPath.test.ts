import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SUN_CULMINATION_DEG,
  SUN_RELAY_DEG,
  clockElevationDeg,
  legacyLightDirection,
  lightAzimuthDeg,
  lightDirection,
  lightElevationDeg,
  lampFactorAt,
  moonWeight,
  nightFactorAt,
  shadowLength,
  sunWeight,
} from '../src/game/sunPath.ts'
import { GFX_DEFAULTS, activeGfxFlags, parseGfxFlags } from '../src/game/gfxFlags.ts'

// ————————————————————————————————————————————————————————————————
// LUZ-1: the light gets a real sun path, the clock keeps its own. Ten modules
// key their dusk on nightFactor, so the clock half is pinned to the 0.2.3
// numbers; the light half is checked against the gates of lectura 3.
// ————————————————————————————————————————————————————————————————

/** The 0.2.3 formulas, literally as DayNightCycle had them. */
const legacyElevation = (t: number) => Math.sin(((t - 6) / 12) * Math.PI) * 90
const legacyNight = (t: number) => Math.min(1, Math.max(0, 1 - (legacyElevation(t) + 6) / 16))

test('nightFactor es idéntico al de 0.2.3 en las 24 horas (y entre ellas)', () => {
  for (let h = 0; h < 24; h++) {
    assert.equal(nightFactorAt(h), legacyNight(h), `hora ${h}`)
    assert.equal(clockElevationDeg(h), legacyElevation(h), `hora ${h}`)
  }
  for (let t = 0; t < 24; t += 0.05) assert.equal(nightFactorAt(t), legacyNight(t), `t ${t}`)
  // Spot values a dusk-keyed module would notice.
  assert.equal(nightFactorAt(13), 0)
  assert.equal(nightFactorAt(22), 1)
})

test('las luces: apagadas a las 7:30, encendiéndose a las 17:30, todas en la hora azul, sin saltos', () => {
  // The blind hour test read 7:30 for 17:30: both had every lamp off.
  assert.equal(lampFactorAt(7.5), 0)
  assert.ok(lampFactorAt(17.5) > 0.2 && lampFactorAt(17.5) < 0.6, `17:30 → ${lampFactorAt(17.5)}`)
  assert.equal(lampFactorAt(18.75), 1)
  assert.equal(lampFactorAt(21.5), 1)
  // Morning is nightFactor itself: off shortly after sunrise, as before.
  for (let t = 0; t < 12; t += 0.05) assert.equal(lampFactorAt(t), nightFactorAt(t), `t ${t}`)
  // Never later than the clock's dusk, and continuous all the way round.
  for (let t = 12; t < 24; t += 0.05) assert.ok(lampFactorAt(t) >= nightFactorAt(t), `t ${t}`)
  for (let t = 0; t < 24; t += 0.01) assert.ok(Math.abs(lampFactorAt(t + 0.01) - lampFactorAt(t)) < 0.05, `salto en ${t}`)
})

test('la luz culmina a la altura de la estación del año', () => {
  for (const [season, max] of Object.entries(SUN_CULMINATION_DEG)) {
    assert.ok(Math.abs(lightElevationDeg(12, max) - max) < 1e-9, season)
  }
  assert.equal(SUN_CULMINATION_DEG.spring, 55)
  assert.equal(SUN_CULMINATION_DEG.summer, 72)
  assert.equal(SUN_CULMINATION_DEG.autumn, 55)
  assert.equal(SUN_CULMINATION_DEG.winter, 33)
})

test('salida y puesta a la misma hora y con la misma pendiente que el reloj', () => {
  for (const max of Object.values(SUN_CULMINATION_DEG)) {
    assert.ok(Math.abs(lightElevationDeg(6, max)) < 1e-9)
    assert.ok(Math.abs(lightElevationDeg(18, max)) < 1e-9)
    // Slope at the horizon (deg/h), numerically: equal to the clock's.
    const d = 1e-4
    const slopeLight = (lightElevationDeg(18 + d, max) - lightElevationDeg(18 - d, max)) / (2 * d)
    const slopeClock = (clockElevationDeg(18 + d) - clockElevationDeg(18 - d)) / (2 * d)
    assert.ok(Math.abs(slopeLight - slopeClock) < 0.01, `${slopeLight} vs ${slopeClock}`)
  }
  // Same sign as the clock all day: night is night for both.
  for (let t = 0; t < 24; t += 0.25) {
    const c = clockElevationDeg(t)
    if (Math.abs(c) > 1e-6) assert.equal(Math.sign(lightElevationDeg(t, 55)), Math.sign(c), `t ${t}`)
  }
})

test('acimut 136 + (t − 18)·15, continuo en la medianoche', () => {
  assert.equal(lightAzimuthDeg(18), 136)
  assert.equal(lightAzimuthDeg(13), (136 - 75 + 360) % 360)
  assert.ok(Math.abs(lightAzimuthDeg(0) - lightAzimuthDeg(24 - 1e-9)) < 1e-6)
})

test('un poste de 7 u da 4–6 u de sombra a las 13:00 de primavera y ≥ 10 u en invierno', () => {
  const spring = shadowLength(7, lightElevationDeg(13, SUN_CULMINATION_DEG.spring))
  const winter = shadowLength(7, lightElevationDeg(13, SUN_CULMINATION_DEG.winter))
  assert.ok(spring >= 4 && spring <= 6, `primavera ${spring}`)
  assert.ok(winter >= 10, `invierno ${winter}`)
  // 0.2.3: under the object.
  assert.ok(shadowLength(7, clockElevationDeg(13)) < 0.5)
})

test('la sombra gira ≥ 40° entre las 10:30 y las 16:00 (en 0.2.3, 11°)', () => {
  const dir = { x: 0, y: 0, z: 0 }
  const groundAngle = (v: { x: number; z: number }) => (Math.atan2(v.z, v.x) * 180) / Math.PI
  const turn = (a: number, b: number) => {
    const d = Math.abs(a - b) % 360
    return d > 180 ? 360 - d : d
  }
  for (const max of Object.values(SUN_CULMINATION_DEG)) {
    const a = groundAngle(lightDirection(10.5, max, dir))
    const b = groundAngle(lightDirection(16, max, dir))
    assert.ok(turn(a, b) >= 40, `${max}: ${turn(a, b)}`)
  }
  const a = groundAngle(legacyLightDirection(10.5, dir))
  const b = groundAngle(legacyLightDirection(16, dir))
  assert.ok(turn(a, b) < 40)
})

test('la dirección es un vector unitario hacia el sol', () => {
  const v = { x: 0, y: 0, z: 0 }
  for (let t = 0; t < 24; t += 0.5) {
    lightDirection(t, 33, v)
    assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - 1) < 1e-9)
    assert.ok(Math.abs(Math.asin(v.y) * (180 / Math.PI) - lightElevationDeg(t, 33)) < 1e-6)
  }
})

test('el relevo sol → luna pasa por intensidad 0 y nunca superpone las dos', () => {
  for (let el = -90; el <= 90; el += 0.25) {
    const s = sunWeight(el)
    const m = moonWeight(el)
    assert.ok(s === 0 || m === 0, `el ${el}: sol ${s}, luna ${m}`)
    assert.ok(s >= 0 && s <= 1 && m >= 0 && m <= 1)
  }
  // A band where the one light is fully off: the direction flips inside it.
  assert.equal(sunWeight(SUN_RELAY_DEG.sunOff), 0)
  assert.equal(moonWeight(SUN_RELAY_DEG.moonOff), 0)
  assert.ok(SUN_RELAY_DEG.moonOff < SUN_RELAY_DEG.sunOff)
  assert.equal(sunWeight(30), 1)
  assert.equal(moonWeight(-40), 1)
  // Monotone through the relay.
  let prev = -1
  for (let el = -30; el <= 10; el += 0.5) {
    const v = sunWeight(el) - moonWeight(el)
    assert.ok(v >= prev - 1e-12, `el ${el}`)
    prev = v
  }
})

test('?light=legacy es la única forma de volver a la luz de 0.2.3', () => {
  assert.equal(GFX_DEFAULTS.lightLegacy, false)
  assert.equal(parseGfxFlags('?light=legacy', false).lightLegacy, true)
  assert.equal(parseGfxFlags('?light=1', true).lightLegacy, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?light=legacy', false)), ['lightLegacy=true'])
})
