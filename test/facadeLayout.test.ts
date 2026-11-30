import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCENT_MAX_SHARE,
  ARCHETYPES,
  FACADE_PALETTES,
  FLOOR_H,
  LANDMARK_PALETTES,
  LEGACY_EMISSIVE,
  LEGACY_WINDOW_FRACTION,
  MIN_BUILDING_H,
  SKYLINE_PALETTE,
  TOKYO_FLOOR_H,
  accentShare,
  baysFor,
  storeysFor,
  windowFraction,
  windowRadiance,
  windowsOn,
} from '../src/game/facadeLayout.ts'

/** Every height the city, the belt and the Nagoya towers deal: 8 u (quiet) to 175 u (skyline), in quarter steps. */
const DEALT_HEIGHTS = Array.from({ length: (175 - 8) * 4 + 1 }, (_, i) => 8 + i / 4)

// ————————————————————————————————————————————————————————————————
// The metric facade (WP-23) promises numbers the release plan can check
// (acta §2.2, lectura 1): storeys you can count and that are the right
// size, an accent that stays an accent, and the 0.2.3 night energy. The
// shader writes every constant here into its GLSL as a literal, so these
// tests hold the picture, not a copy of it.
// ————————————————————————————————————————————————————————————————

test('una torre de 130 u enseña 36-40 plantas y un bloque de 14 u, 4', () => {
  const tower = storeysFor(130)
  assert.ok(tower >= 36 && tower <= 40, `130 u → ${tower} plantas`)
  assert.equal(storeysFor(14), 4)
  // 0.2.3 drew twenty rows on any box: the rule must not be height-blind.
  assert.notEqual(storeysFor(130), storeysFor(14))
})

test('el techo del tren mide 1,2-1,35 plantas', () => {
  // ROOF_Y in TrainConsist.ts is 4.35 above the railhead datum.
  const ratio = 4.35 / FLOOR_H
  assert.ok(ratio >= 1.2 && ratio <= 1.35, `ratio ${ratio}`)
})

test('las plantas son iguales y la última acaba en la cornisa, a cualquier altura que reparta la ciudad', () => {
  for (const h of DEALT_HEIGHTS) {
    const n = storeysFor(h)
    const storey = h / n
    // Within a quarter of the target either way: never a 6.5 u "storey"
    // (0.2.3's 130 u tower) nor a 0.7 u one (its 14 u block).
    assert.ok(storey > FLOOR_H * 0.75 && storey < FLOOR_H * 1.34, `${h} u → ${n} × ${storey.toFixed(2)}`)
  }
  assert.equal(storeysFor(1), 1, 'a stub still has one storey')
})

test('Tokio: tres plantas de ladrillo en 16 u', () => {
  assert.equal(storeysFor(16, TOKYO_FLOOR_H), 3)
})

test('los vanos redondean igual que las plantas y nunca dan cero', () => {
  assert.equal(baysFor(10, 3), 3)
  assert.equal(baysFor(1, 3), 1)
  for (const a of ARCHETYPES) {
    for (let w = 10; w <= 75; w += 0.5) {
      const bay = w / baysFor(w, a.bay)
      assert.ok(Math.abs(bay - a.bay) / a.bay < 0.5, `${a.name} ${w} u → ${bay}`)
    }
  }
})

test('el acento de zócalo no pasa del 4 % de ninguna fachada que reparta la ciudad', () => {
  for (let h = MIN_BUILDING_H; h <= 175; h += 0.25) {
    assert.ok(accentShare(h) <= ACCENT_MAX_SHARE, `${h} u → ${(accentShare(h) * 100).toFixed(2)} %`)
  }
})

test('acento saturado solo en downtown y youth; shitamachi y green, piedra y madera', () => {
  const sat = (hex: number) => {
    const r = (hex >> 16) & 255
    const g = (hex >> 8) & 255
    const b = hex & 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    // Chroma, not HSV saturation: a dark timber brown has a high HSV
    // saturation and is still the sober colour the rule asks for.
    return (max - min) / 255
  }
  // The strip shows plinth → accent by accentAmount: its effective saturation is what the eye gets.
  const shown = (p: { accent: number; plinth: number; accentAmount: number }) => {
    const mix = (s: number) => {
      const a = (p.accent >> s) & 255
      const b = (p.plinth >> s) & 255
      return Math.round(b + (a - b) * p.accentAmount)
    }
    return (mix(16) << 16) | (mix(8) << 8) | mix(0)
  }
  for (const loud of ['downtown', 'youth'] as const) assert.ok(sat(shown(FACADE_PALETTES[loud])) > 0.45, loud)
  for (const sober of ['business', 'bay', 'shitamachi', 'green'] as const) {
    assert.ok(sat(shown(FACADE_PALETTES[sober])) < 0.3, `${sober} ${sat(shown(FACADE_PALETTES[sober]))}`)
  }
})

test('el muro es un muro: albedo lineal 0,35-0,55 en todos los distritos', () => {
  const lum = (hex: number) => {
    const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => {
      const s = v / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  for (const [name, p] of Object.entries({ ...FACADE_PALETTES, skyline: SKYLINE_PALETTE, nagoya: LANDMARK_PALETTES.nagoya })) {
    for (const wall of [p.wallA, p.wallB]) {
      const a = lum(wall)
      assert.ok(a >= 0.35 && a <= 0.55, `${name} ${wall.toString(16)} → ${a.toFixed(3)}`)
    }
  }
})

test('de noche, la misma energía media que las rejillas de 0.2.3', () => {
  for (const a of ARCHETYPES) {
    // Lit glass per unit of facade × radiance of one lit window = the old grid's.
    const energy = windowFraction(a) * windowRadiance(a)
    assert.ok(Math.abs(energy - LEGACY_WINDOW_FRACTION * LEGACY_EMISSIVE) < 1e-9, a.name)
  }
})

test('el encendido progresivo conserva la regla de 0.2.3', () => {
  // A window with threshold key lights once dusk > 1 − key, key = 0.08 + 0.9 r.
  assert.equal(windowsOn(0), 0)
  assert.equal(windowsOn(0.02), 0, 'the earliest window waits for dusk 0.02')
  assert.equal(windowsOn(1), 1)
  assert.ok(Math.abs(windowsOn(0.47) - 0.5) < 1e-9, 'half are on at dusk 0.47')
  // Monotone: a window never switches off as night deepens.
  let last = -1
  for (let d = 0; d <= 1.0001; d += 0.01) {
    const on = windowsOn(d)
    assert.ok(on >= last)
    last = on
  }
})
