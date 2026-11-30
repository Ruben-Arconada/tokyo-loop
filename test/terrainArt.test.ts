import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LUMA_WEIGHTS,
  TERRAIN_ALBEDO,
  TERRAIN_NOISE_SIZE,
  TERRAIN_SEASON_PULL,
  TERRAIN_TONE_VECTOR,
  luma,
  paintTerrainNoise,
  relAlbedo,
} from '../src/game/terrainArt.ts'
import { GFX_DEFAULTS, activeGfxFlags, parseGfxFlags } from '../src/game/gfxFlags.ts'

// ————————————————————————————————————————————————————————————————
// The terrain shader multiplies every ground fragment by detail read from one
// noise texture. Three properties keep it from fighting the seasons, which own
// value and hue: the detail averages out to exactly 1 (each channel centred on
// the middle of its range), its hue drift has no luminance, and the texture
// wraps — otherwise every 410 / 37 / 3.2 u the ground shows a seam.
// ————————————————————————————————————————————————————————————————

const N = TERRAIN_NOISE_SIZE
const noise = paintTerrainNoise()
const px = (x: number, y: number, ch: number) => noise[(y * N + x) * 4 + ch]

test('el ruido es artwork: la misma semilla pinta lo mismo en cada carga', () => {
  assert.deepEqual(paintTerrainNoise(), noise)
})

test('cada canal está centrado en la mitad: el detalle no mueve la luma media del suelo', () => {
  for (let ch = 0; ch < 4; ch++) {
    let s = 0
    for (let i = 0; i < N * N; i++) s += noise[i * 4 + ch]
    const mean = s / (N * N)
    // 127.5 is exactly 0.5 once the shader divides by 255.
    assert.ok(Math.abs(mean - 127.5) < 1, `canal ${ch}: media ${mean.toFixed(2)}`)
  }
})

test('cada canal tiene contraste de verdad (nada de un gris casi plano como el suelo de 0.2.3)', () => {
  for (let ch = 0; ch < 4; ch++) {
    let s = 0
    let s2 = 0
    for (let i = 0; i < N * N; i++) {
      const v = noise[i * 4 + ch] / 255
      s += v
      s2 += v * v
    }
    const m = s / (N * N)
    const sd = Math.sqrt(s2 / (N * N) - m * m)
    assert.ok(sd > 0.15 && sd < 0.19, `canal ${ch}: desviación ${sd.toFixed(3)}`)
  }
})

test('la textura se repite sin costura en los dos ejes', () => {
  for (let ch = 0; ch < 4; ch++) {
    // The step across the wrap must look like any other step between neighbours.
    let inner = 0
    let seamX = 0
    let seamY = 0
    for (let k = 0; k < N; k++) {
      inner += Math.abs(px(N / 2, k, ch) - px(N / 2 - 1, k, ch))
      seamX += Math.abs(px(0, k, ch) - px(N - 1, k, ch))
      seamY += Math.abs(px(k, 0, ch) - px(k, N - 1, ch))
    }
    assert.ok(seamX <= inner * 1.6 + N, `canal ${ch}: costura vertical ${seamX} frente a ${inner}`)
    assert.ok(seamY <= inner * 1.6 + N, `canal ${ch}: costura horizontal ${seamY} frente a ${inner}`)
  }
})

test('valor, tono, matas y grano son campos independientes', () => {
  const mean = [0, 0, 0, 0]
  for (let i = 0; i < N * N; i++) for (let ch = 0; ch < 4; ch++) mean[ch] += noise[i * 4 + ch] / (N * N)
  for (let a = 0; a < 4; a++) {
    for (let b = a + 1; b < 4; b++) {
      let sab = 0
      let saa = 0
      let sbb = 0
      for (let i = 0; i < N * N; i++) {
        const da = noise[i * 4 + a] - mean[a]
        const db = noise[i * 4 + b] - mean[b]
        sab += da * db
        saa += da * da
        sbb += db * db
      }
      const r = sab / Math.sqrt(saa * sbb)
      // Value and hue locked together would paint every dark patch the same colour.
      assert.ok(Math.abs(r) < 0.25, `canales ${a}/${b}: correlación ${r.toFixed(3)}`)
    }
  }
})

test('la deriva de tono no tiene luminancia', () => {
  assert.ok(Math.abs(luma(TERRAIN_TONE_VECTOR)) < 1e-12)
  assert.ok(Math.abs(LUMA_WEIGHTS[0] + LUMA_WEIGHTS[1] + LUMA_WEIGHTS[2] - 1) < 1e-9)
})

const hue = (c: readonly number[]) => {
  const [r, g, b] = c
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return 0
  const d = max - min
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

test('la primavera del corredor es verde de verdad, no oliva', () => {
  // 0.2.3 showed (83,85,58) on screen: hue ≈ 64°. "Real green" in the
  // capture stats is the 90°–150° band; the albedo sits well inside it so the
  // macro hue drift cannot push it out.
  for (const key of ['corridor', 'hill', 'meadow'] as const) {
    const h = hue(TERRAIN_ALBEDO[key])
    assert.ok(h > 95 && h < 140, `${key}: ${h.toFixed(1)}°`)
  }
})

test('la nieve es neutra sobre cualquier suelo: ni salvia ni beige', () => {
  const snow = relAlbedo(TERRAIN_ALBEDO.snow)
  const pull = TERRAIN_SEASON_PULL.winter
  // The snow albedo leans a touch warm ON PURPOSE: winter light is the blue
  // sky's, and measured on screen this albedo comes out (145,148,150) at
  // 13:00 and (89,90,93) in the 22:00 blizzard. What must never happen is the
  // grass showing through it — the panel's sage blizzard was green over white.
  const snowChroma = (Math.max(...snow) - Math.min(...snow)) / Math.max(...snow)
  assert.ok(snowChroma < 0.1, `nieve: croma ${(snowChroma * 100).toFixed(2)} %`)
  assert.ok(snow[0] >= snow[2], 'la nieve no puede ser más azul que la luz que la ilumina')
  for (const key of ['corridor', 'hill', 'meadow', 'scorch'] as const) {
    const base = relAlbedo(TERRAIN_ALBEDO[key])
    const w = base.map((v, i) => v + (snow[i] - v) * pull)
    for (let i = 0; i < 3; i++) {
      // 3 % per channel is below what reads as a tint on a white field.
      assert.ok(Math.abs(w[i] / snow[i] - 1) < 0.03, `${key}: canal ${i} ${(100 * (w[i] / snow[i] - 1)).toFixed(2)} %`)
    }
    // And green must not be the channel the grass pushes up the most.
    const lift = w.map((v, i) => v / snow[i])
    assert.ok(lift[1] - Math.min(lift[0], lift[2]) < 0.025, `${key}: ${lift.map((v) => v.toFixed(3))}`)
  }
})

test('el otoño es paja: el rojo alcanza al verde en el corredor', () => {
  const autumn = relAlbedo(TERRAIN_ALBEDO.autumn)
  const base = relAlbedo(TERRAIN_ALBEDO.corridor)
  const pull = TERRAIN_SEASON_PULL.autumn
  const a = base.map((v, i) => v + (autumn[i] - v) * pull)
  assert.ok(a[0] >= a[1] * 0.95, `otoño ${a.map((v) => v.toFixed(3))}`)
})

test('?terrain=lite pide la variante de una lectura y la cabecera del log lo dice', () => {
  assert.equal(GFX_DEFAULTS.terrainLite, false)
  assert.equal(parseGfxFlags('?terrain=lite', false).terrainLite, true)
  assert.equal(parseGfxFlags('?terrain=full', false).terrainLite, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?terrain=lite', false), { ...GFX_DEFAULTS, dpr: null }), ['terrainLite=true'])
})
