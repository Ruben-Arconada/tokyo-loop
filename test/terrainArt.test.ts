import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  LUMA_WEIGHTS,
  NEAR_ROW_LEFT,
  NEAR_ROW_RIGHT,
  OCC_WORDS,
  PARCEL,
  PARCEL_ALBEDO,
  PARCEL_BIAS,
  PARCEL_LOTS5,
  PARCEL_CROSSINGS,
  PARCEL_SEQ,
  PARCEL_TONES,
  PARCEL_WATER,
  RIBBON_EDGE,
  RIBBON_PITCH,
  TERRAIN_ALBEDO,
  TERRAIN_NOISE_SIZE,
  TERRAIN_SEASON_PULL,
  TERRAIN_TONE_VECTOR,
  isOccupied,
  lineCoverage,
  luma,
  paintTerrainNoise,
  parcelAt,
  parcelFrame,
  parcelGlsl,
  parcelHash,
  parcelKey,
  parcelOccupancy,
  parcelSeason,
  relAlbedo,
  ribbonCell,
  ribbonRowId,
  rowCell,
  worldRowParams,
} from '../src/game/terrainArt.ts'
import { GFX_DEFAULTS, activeGfxFlags, parseGfxFlags } from '../src/game/gfxFlags.ts'
import { EMBANKMENT, Track } from '../src/game/Track.ts'
import { fabricCrossingT } from '../src/game/cityFabricLayout.ts'
import { SIGNAL_COLOURS } from '../src/game/facadeLayout.ts'
import { srgbToLinear } from '../src/game/trackBed.ts'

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

// ————————————————————————————————————————————————————————————————
// Parcels (D4-5). The acta's conditions that numbers can hold, run on the
// REAL Track: nothing inside the fence, nothing that reads as a path over the
// rails, nothing at the level crossing, no pattern, no signal colour — and
// the shader's text kept on the same arithmetic as `parcelAt`.
// ————————————————————————————————————————————————————————————————

const track = new Track()
const L = track.getLength()
const SHADER = readFileSync(new URL('../src/game/terrainMaterial.ts', import.meta.url), 'utf8')

test('parcelas: el giro de la retícula es la orientación media del anillo real', () => {
  let sx = 0
  let sy = 0
  const N = 4000
  for (let i = 0; i < N; i++) {
    const t = track.tangentAt(i / N)
    const a = Math.atan2(t.x, t.z)
    sx += Math.cos(2 * a)
    sy += Math.sin(2 * a)
  }
  const mean = Math.atan2(sy, sx) / 2
  assert.ok(Math.abs(mean - PARCEL.angle) < 0.002, `media ${mean.toFixed(4)} frente a ${PARCEL.angle}`)
  // The frame's along axis IS that direction.
  const [a, c] = parcelFrame(Math.sin(PARCEL.angle), Math.cos(PARCEL.angle))
  assert.ok(Math.abs(a - 1) < 1e-9 && Math.abs(c) < 1e-9)
})

test('parcelas: el paso a nivel de la tabla es el del anillo real (Scenery.levelCrossingT)', () => {
  assert.equal(PARCEL_CROSSINGS.length, 1)
  const p = track.pointAt(fabricCrossingT(track))
  const [x, z] = PARCEL_CROSSINGS[0]
  assert.ok(Math.hypot(p.x - x, p.z - z) < 0.05, `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`)
})

test('parcelas: la cinta mide lo que el anillo real y su retícula cierra sobre sí misma', () => {
  assert.ok(Math.abs(PARCEL.trackLength - L) < 0.01, `${L}`)
  assert.equal(RIBBON_EDGE, EMBANKMENT.crown + EMBANKMENT.skirt)
  // Cell 0 and cell N follow each other across Tokyo: the same jitter, and both sides keep their offset.
  for (const lat of [12, -12, 40, -40, 75, -75]) {
    const a = parcelAt(0, 0, 0, lat, L - 0.01)
    const b = parcelAt(0, 0, 0, lat, 0.01)
    assert.ok(a.cell === PARCEL.ribbonCells - 1 || a.cell === b.cell, `${lat}: ${a.cell} → ${b.cell}`)
  }
})

test('parcelas: nada dentro de la valla (a menos de 9 u del eje) ni en el suelo de la trinchera ni en su boca', () => {
  for (let s = 0; s < L; s += 7.3) {
    for (const lat of [-9, -8.99, -6, -3, 0, 3, 6, 8.99, 9]) {
      const p = parcelAt(0, 0, 0, lat, s)
      assert.equal(p.strength, 0, `s ${s.toFixed(1)} lateral ${lat}`)
    }
    // The trench rings' 1e4 marker, and everything the triangle at the mouth interpolates through on its way there.
    for (const lat of [1e4, -1e4, 5000, 400, 120, 100.5, -101]) assert.equal(parcelAt(0, 0, 0, lat, s).strength, 0, `${lat}`)
    // And it is there from 10 u out to the skirt's foot.
    for (const lat of [10.5, -10.5, 40, -60, 81.5, -81.5]) assert.ok(parcelAt(0, 0, 0, lat, s).strength > 0.99)
  }
  // The shader also refuses a fragment whose lateral runs far faster than the ground (the mouth's triangle).
  const glsl = parcelGlsl(true, false, null).color
  assert.ok(glsl.includes(`step(pLat, ${PARCEL.lateralMax.toFixed(6)})`))
  assert.ok(glsl.includes('step(pFwN.y, 4.0 * (pFw.x + pFw.y) + 0.05)'))
  assert.ok(PARCEL.lateralMax <= 100 && PARCEL.lateralMax > RIBBON_EDGE)
})

test('parcelas: ninguna línea perpendicular a la vía se alinea con otra al otro lado (≥ 6 u), sobre el anillo entero', () => {
  // Every line parcelAt draws across the ribbon, 9 to 82 u out, on each side: where the cell
  // changes walking along the track at a fixed lateral (all four rows, both sides, the whole ring).
  const cuts = (sign: number) => {
    const out: number[] = []
    for (let lat = 10; lat <= 81; lat += 3.5) {
      let prev = parcelAt(0, 0, 0, sign * lat, 0)
      for (let s = 0.2; s <= L + 0.2; s += 0.2) {
        const here = parcelAt(0, 0, 0, sign * lat, s % L)
        if (here.key !== prev.key) out.push(s % L)
        prev = here
      }
    }
    return out.sort((a, b) => a - b)
  }
  const left = cuts(1)
  const right = cuts(-1)
  let worst = Infinity
  let worstAt = 0
  let j = 0
  for (const r of right) {
    while (j + 1 < left.length && left[j + 1] <= r) j++
    for (const c of [left[j], left[j + 1] ?? left[0] + L, left[0] + L, left[left.length - 1] - L]) {
      const d = Math.abs(r - c)
      if (d < worst) {
        worst = d
        worstAt = r
      }
    }
  }
  // The sampling step (0.2 u) is the measurement's own uncertainty.
  assert.ok(worst >= 6 - 0.2, `desfase mínimo ${worst.toFixed(2)} u en s ${worstAt.toFixed(1)}`)
  assert.ok(left.length > 4000 && right.length > 4000)
  // Constructively: (½ − J) of the pitch.
  assert.ok((0.5 - PARCEL.ribbonJitter) * RIBBON_PITCH >= 6)
  // The world grid starts where the ribbon ends: on the ribbon no fragment is a world cell.
  for (let s = 0; s < L; s += 50) for (const lat of [9.5, -30, 50, -81.9]) assert.ok(parcelAt(0, 0, 0, lat, s).near)
  assert.equal(parcelAt(0, 0, 0, 12, 100).row, NEAR_ROW_LEFT)
  assert.equal(parcelAt(0, 0, 0, -12, 100).row, NEAR_ROW_RIGHT)
})

test('parcelas: ninguna a menos de 30 u del centro de cada 踏切', () => {
  for (const [cx, cz] of PARCEL_CROSSINGS) {
    for (const r of [0, 3, 7.5, 12, 18, 24, 27, 29, 29.99]) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        const x = cx + Math.cos(a) * r
        const z = cz + Math.sin(a) * r
        assert.equal(parcelAt(x, z, 0).strength, 0)
        assert.equal(parcelAt(x, z, 0, 15, 300).strength, 0)
      }
    }
    assert.ok(parcelAt(cx + 40, cz, 0).strength > 0.99)
  }
})

test('parcelas: ninguna más allá de 250 u del ojo', () => {
  for (const d of [250, 300, 1000]) assert.equal(parcelAt(400, 400, 0, undefined, undefined, d).strength, 0)
  assert.equal(parcelAt(400, 400, 0, undefined, undefined, 179).strength, 1)
})

test('parcelas: celdas de 15–40 u y nunca seis seguidas del mismo tamaño en una fila', () => {
  const runs = (sizes: number[]) => {
    let run = 1
    for (let i = 0; i < sizes.length; i++) {
      assert.ok(sizes[i] >= 15 && sizes[i] <= 40, `celda de ${sizes[i].toFixed(2)} u`)
      if (i > 0) {
        run = Math.abs(sizes[i] - sizes[i - 1]) < 0.5 ? run + 1 : 1
        assert.ok(run < 6, `seis celdas de ${sizes[i].toFixed(2)} u seguidas`)
      }
    }
  }
  for (let row = -300; row <= 300; row++) {
    const r = worldRowParams(row)
    const sizes: number[] = []
    let a = -4000
    while (a < 4000) {
      const rc = rowCell(a + 1e-6, r.pitch, r.offset, PARCEL.jitter, r.phase)
      sizes.push(rc.to - rc.from)
      a = rc.to
    }
    runs(sizes)
  }
  // The ribbon: along, every row on both sides round the whole ring; across, each row's depth.
  for (const lat of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const sizes: number[] = []
      let s = 0
      while (s < L) {
        const rc = ribbonCell(s + 1e-6, lat, k)
        sizes.push(rc.to - rc.from)
        s = rc.to
      }
      runs(sizes)
    }
  }
  const E = PARCEL.ribbonEdges
  const d0 = [PARCEL.nearDepthMin, PARCEL.nearDepthMin + PARCEL.nearDepthSpan]
  for (const d of [d0[0], d0[1], E[0] - PARCEL.lateralMin - d0[1], E[0] - PARCEL.lateralMin - d0[0], E[1] - E[0], E[2] - E[1]]) assert.ok(d >= 15 && d <= 40, `${d}`)
  assert.ok(PARCEL.rowW >= 15 && PARCEL.rowW <= 40)
})

test('parcelas: ninguna celda vecina repite familia y tono (a lo largo, a lo ancho y junto a la vía)', () => {
  const R = PARCEL.rowW
  const c = Math.cos(PARCEL.angle)
  const s = Math.sin(PARCEL.angle)
  // Back from the grid's (along, across) to world x, z.
  const world = (a: number, cr: number): [number, number] => [a * s + cr * c, a * c - cr * s]
  let checked = 0
  for (let row = -40; row < 40; row++) {
    for (let a = -1500; a < 1500; a += 3.1) {
      const [x, z] = world(a, (row + 0.5) * R)
      const here = parcelAt(x, z, 0.2)
      const next = parcelAt(...world(a + 3.1, (row + 0.5) * R), 0.2)
      const up = parcelAt(...world(a, (row + 1.5) * R), 0.2)
      if (next.cell !== here.cell) assert.notEqual(`${next.family}/${next.tone}`, `${here.family}/${here.tone}`)
      assert.notEqual(`${up.family}/${up.tone}`, `${here.family}/${here.tone}`)
      checked++
    }
  }
  // The ribbon: along each row, and each row against the next one out.
  for (const lat of [1, -1]) {
    for (let sAlong = 0; sAlong < L; sAlong += 2.9) {
      for (const at of [12, 30, 55, 72]) {
        const here = parcelAt(0, 0, 0.2, lat * at, sAlong)
        const next = parcelAt(0, 0, 0.2, lat * at, (sAlong + 2.9) % L)
        if (next.key !== here.key) assert.notEqual(`${next.family}/${next.tone}`, `${here.family}/${here.tone}`, `s ${sAlong}`)
      }
      // One sample in each row, inward to outward: row 0 at 10 u, row 1 just inside 47, rows 2 and 3 past their inner edges.
      const at = [10, PARCEL.ribbonEdges[0] - 0.5, PARCEL.ribbonEdges[0] + 0.5, PARCEL.ribbonEdges[1] + 0.5].map((a) => parcelAt(0, 0, 0.2, lat * a, sAlong))
      at.forEach((p, k) => assert.equal(p.ribbonRow, k))
      for (let k = 0; k < 3; k++) assert.notEqual(`${at[k + 1].family}/${at[k + 1].tone}`, `${at[k].family}/${at[k].tone}`)
    }
  }
  // Ribbon and world use disjoint tone sets (the seam at the skirt's foot).
  for (let sAlong = 0; sAlong < L; sAlong += 5) assert.ok([0, 1, 2, 9, 10, 11].includes(parcelAt(0, 0, 0, 10, sAlong).tone))
  const worldTones = new Set<number>()
  for (let row = -5; row < 5; row++) worldTones.add(parcelAt(...world(10, (row + 0.5) * R), 0).tone)
  for (const t of worldTones) assert.ok(t >= 3 && t <= 8)
  assert.ok(checked > 30000)
  // Every tone is its own value, so a different index is a different tone.
  assert.equal(new Set(PARCEL_TONES).size, PARCEL_TONES.length)
})

test('parcelas: el reparto de familias sigue al peso mineral y la semilla es fija', () => {
  const count = (mineral: number) => {
    const n: Record<string, number> = {}
    for (let i = 0; i < 4000; i++) {
      const p = parcelAt((i % 80) * 23.7 - 900, Math.floor(i / 80) * 26.3 - 600, mineral)
      n[p.family] = (n[p.family] ?? 0) + 1
    }
    return n
  }
  const green = count(0)
  assert.ok(!green.asphalt && !green.gravel && !green.earth)
  assert.ok(green.paddy > 1500 && green.field > 600 && green.meadow > 400, JSON.stringify(green))
  // A town: lots, and a kitchen 畑 among them; never a paddy (no water on mineral ground) nor a pit by the fence.
  const city = count(1)
  assert.ok(!city.paddy && !city.meadow && city.field > 300 && city.asphalt > 800, JSON.stringify(city))
  const coast = count(0.55)
  assert.ok(!coast.paddy && coast.field > 800, JSON.stringify(coast))
  for (let s = 0; s < 3000; s += 3) assert.notEqual(parcelAt(0, 0, 1, 12, s).family, 'asphalt')
  // The hash is artwork: fixed, the same in every world and every load.
  assert.equal(parcelHash(parcelKey(0, 0)), parcelHash(parcelKey(0, 0)))
  assert.notEqual(parcelHash(parcelKey(0, 0)), parcelHash(parcelKey(0, 1)))
  assert.notEqual(parcelHash(parcelKey(0, 0)), parcelHash(parcelKey(1, 0)))
})

test('parcelas: el sombreador lleva la misma aritmética que parcelAt (el texto que se compila)', () => {
  // The GLSL is generated next to parcelAt from the same constants: these are the literals it must carry.
  const occ = new Uint32Array(OCC_WORDS)
  occ[3] = 0x80000001
  const emb = parcelGlsl(true, false, occ)
  const plane = parcelGlsl(false, true, null)
  const g = (v: number) => v.toFixed(6)
  const embAll = emb.common + emb.color
  const planeAll = plane.common + plane.color
  for (const k of ['0x9e3779b1u', '0x85ebca77u', '0x632be5abu', 'h ^= h >> 16u;', 'h ^ (h >> 13u)', `${PARCEL.seed >>> 0}u`, `uint(row + ${PARCEL_BIAS})`]) {
    assert.ok(embAll.includes(k) && planeAll.includes(k), k)
  }
  // The ribbon: pitch, its closing modulo, the right side's half pitch, the jitter sequence, row ids and the depth byte.
  for (const k of [
    `s * ${g(1 / RIBBON_PITCH)}`,
    `mod(n, ${g(PARCEL.ribbonCells)})`,
    `vTerrLat < 0.0 ? ${g(0.5 * RIBBON_PITCH)} : 0.0`,
    `${g(PARCEL.ribbonJitter)} * fract(mod(n, ${g(PARCEL.ribbonCells)}) * ${g(PARCEL_SEQ.gold)} + k * ${g(PARCEL_SEQ.offset)})`,
    `vTerrLat < 0.0 ? ${NEAR_ROW_RIGHT} : ${NEAR_ROW_LEFT}`,
    'pRow = r0 - 2 * pRib;',
    `${g(PARCEL.lateralMin + PARCEL.nearDepthMin)} + ${g(PARCEL.nearDepthSpan)} * float((h0 >> 16u) & 255u)`,
    ...PARCEL.ribbonEdges.map((e) => g(e)),
  ]) assert.ok(emb.color.includes(k) || emb.common.includes(k), k)
  assert.equal(ribbonRowId(-5, 2), NEAR_ROW_RIGHT - 4)
  // The world grid: row width, pitch sequence, jitter (only on the plane: the ribbon never draws it).
  for (const k of [g(1 / PARCEL.rowW), `${g(PARCEL.pitchMin)} + ${g(PARCEL.pitchSpan)} * fract(row * ${g(PARCEL_SEQ.gold)})`, `fract(row * ${g(PARCEL_SEQ.offset)})`, `fract(row * ${g(PARCEL_SEQ.cutRow)})`, `${g(PARCEL.jitter)} * fract(k * `]) {
    assert.ok(plane.color.includes(k), k)
  }
  assert.ok(!emb.color.includes('pAC.y * '), 'la cinta no dibuja la retícula del mundo')
  // Family, tone and lot bytes, and the thresholds.
  for (const k of [
    'float fo = float(pH & 255u)',
    'float fm = float((pH >> 8u) & 255u)',
    'float((pH >> 24u) & 255u)',
    `% 3u`,
    `fo < ${g(PARCEL.paddy)} && pMin < ${g(PARCEL.waterMineralMax)}`,
    `fo >= ${g(PARCEL.field)}`,
    `fm < ${g(PARCEL.asphalt)} && pRib != 0`,
    `fm < ${g(PARCEL.gravel)}`,
    `fm >= ${g(PARCEL.earth)}`,
    `smoothstep(${g(PARCEL.waterFlat[0])}, ${g(PARCEL.waterFlat[1])}`,
    `float[${PARCEL_TONES.length}](${PARCEL_TONES.map(g).join(', ')})`,
  ]) assert.ok(planeAll.includes(k) && embAll.includes(k), k)
  // The occupancy table goes in as written, and only when there is one.
  assert.ok(emb.common.includes(`const uint TERR_P_OCC[${OCC_WORDS}]`) && emb.common.includes(',2147483649u,'))
  assert.ok(!plane.common.includes('TERR_P_OCC') && !plane.color.includes('terrPOcc'))
  // And the off build never sees a line of it: the material asks for it only behind GFX.parcels
  // (the fast route behind parcelFast too, the legacy text otherwise: `?parcelfast=legacy`).
  assert.ok(SHADER.includes('const fast = GFX.parcels && GFX.parcelFast'))
  assert.ok(SHADER.includes('} else if (GFX.parcels) parcels = parcelGlsl(emb, lite, occupancyFor(mat, emb), garden)'))
  assert.ok(SHADER.includes('parcels = parcelGlslFast(emb, lite, lots5, garden)'))
  assert.ok(SHADER.includes('const strip = GFX.parcels && emb ? gardens : undefined'))
  for (const piece of ['parcels.common', 'parcels.color', 'parcels.light']) assert.ok(SHADER.includes(piece), piece)
})

test('parcelas: un arrozal nunca guarda lo construido, ni el agua se queda en una ladera', () => {
  // A house at a point: its cell, a paddy by the hash, becomes a 畑; its neighbours keep their water.
  const pts: [number, number][] = []
  let paddyKey = -1
  let probe: [number, number] = [0, 0]
  for (let x = 500; paddyKey < 0; x += 7) {
    const p = parcelAt(x, 333, 0)
    if (p.drawn === 'paddy') {
      paddyKey = p.key
      probe = [x, 333]
    }
  }
  pts.push(probe)
  const { occ, marked } = parcelOccupancy(pts)
  assert.equal(marked, 1)
  assert.ok(isOccupied(occ, paddyKey))
  assert.equal(parcelAt(...probe, 0, undefined, undefined, 0, { occ }).family, 'field')
  // On the ribbon, located by (lateral, s).
  const r = parcelOccupancy([[1, 1]], () => [30, 500])
  const at = parcelAt(0, 0, 0, 30, 500, 0, { occ: r.occ })
  if (at.drawn === 'paddy') assert.equal(at.family, 'field')
  // Off the ribbon's band nothing is marked by the ribbon's table.
  assert.equal(parcelOccupancy([[1, 1]], () => [95, 500]).marked, 0)
  // The Bloom filter: 2 000 houses' cells leave most paddies free.
  const many: [number, number][] = []
  for (let i = 0; i < 2000; i++) many.push([(i % 50) * 40 - 1000, Math.floor(i / 50) * 31 - 600])
  const big = parcelOccupancy(many)
  let free = 0
  let paddies = 0
  for (let i = 0; i < 4000; i++) {
    const p = parcelAt(5000 + (i % 80) * 23.7, 4000 + Math.floor(i / 80) * 26.3, 0)
    if (p.drawn !== 'paddy') continue
    paddies++
    if (!isOccupied(big.occ, p.key)) free++
  }
  assert.ok(free / paddies > 0.85, `${big.marked} marcadas: ${(100 * free / paddies).toFixed(1)} % libres`)
  // Slopes: no water, and the organic ground is terraced (no meadow).
  for (let i = 0; i < 400; i++) {
    const p = parcelAt(i * 23.7, 91, 0, undefined, undefined, 0, { normalY: 0.95 })
    assert.ok(p.family !== 'paddy' && p.family !== 'meadow', p.family)
  }
})

test('parcelas: el agua toma el tono del cielo y el valor de la tierra (no nieve, no agujero)', () => {
  const W = PARCEL_WATER
  // The 22:00 gate is ≤ 1.2× the ground beside it: the night keeps the day's ceiling (the moon stands high).
  assert.ok(W.cap * 1 <= 1.2 && W.hi * W.gradFar * (1 + W.cloud / 2) * (1 + W.cellSpread / 2) >= W.cap)
  // Never a hole: at night the band's floor holds the water at 0.8–1.0 of the ground (before the
  // breeze, the cell's spread and the rim under the 畦, which only move it around that), seen from the
  // exterior (steep) or the cab (grazing); and no pixel of it below a third.
  assert.ok(W.lo * W.gradNear >= 0.72 && W.lo * W.gradFar <= 1.05, `${W.lo * W.gradNear} … ${W.lo * W.gradFar}`)
  assert.ok(W.lo * W.gradNear * (1 - W.cellSpread / 2) * (1 - W.cloud / 2) * (1 - W.rimDepth) > 0.33)
  // No pull of its own toward the fog colour: the far water goes into the haze by three's fog, like the ground.
  assert.ok(!('hazeMax' in W))
  const light = parcelGlsl(false, false, null).light
  assert.ok(light.includes('mix(vec3(0.0, 1.0, 0.0)') === false && light.includes('viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)'), 'Fresnel con la vertical del mundo, no con la normal facetada')
  assert.ok(light.includes(`min(pT, mix(${W.cap.toFixed(6)}`))
})

test('parcelas: el 畦 tiene ≥ 0,6 u y su cobertura es la de una caja (se funde a su media bajo un píxel)', () => {
  assert.ok(2 * PARCEL.bundHalf >= 0.6)
  // Wider than the pixel: full inside, none outside.
  assert.equal(lineCoverage(0, PARCEL.bundHalf, 0.1), 1)
  assert.equal(lineCoverage(PARCEL.bundHalf + 0.2, PARCEL.bundHalf, 0.1), 0)
  // Thinner than the pixel: the share of the pixel it covers, never more.
  const fw = 8
  const centre = lineCoverage(0, PARCEL.bundHalf, fw)
  assert.ok(Math.abs(centre - (2 * PARCEL.bundHalf) / fw) < 1e-9)
  // Integrated across the cut (both cells), the line keeps its area.
  let area = 0
  for (let e = -20; e <= 20; e += 0.01) area += lineCoverage(Math.abs(e), PARCEL.bundHalf, fw) * 0.01
  assert.ok(Math.abs(area - 2 * PARCEL.bundHalf) < 0.02, `área ${area.toFixed(3)}`)
})

/** sRGB 8-bit triple → CIELAB (D65). */
function lab(c: readonly number[]): [number, number, number] {
  const [r, g, b] = c.map((v) => srgbToLinear(v))
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

/** CIEDE2000 (Sharma, Wu & Dalal 2005), as test/facadeKanban.test.ts has it. */
function deltaE2000(c1: readonly number[], c2: readonly number[]): number {
  const [L1, a1, b1] = lab(c1)
  const [L2, a2, b2] = lab(c2)
  const rad = Math.PI / 180
  const C1 = Math.hypot(a1, b1)
  const C2 = Math.hypot(a2, b2)
  const Cm = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
  const a1p = (1 + G) * a1
  const a2p = (1 + G) * a2
  const C1p = Math.hypot(a1p, b1)
  const C2p = Math.hypot(a2p, b2)
  const hp = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360)
  const h1p = hp(a1p, b1)
  const h2p = hp(a2p, b2)
  const dLp = L2 - L1
  const dCp = C2p - C1p
  let dhp = 0
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p
    if (dhp > 180) dhp -= 360
    else if (dhp < -180) dhp += 360
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad)
  const Lm = (L1 + L2) / 2
  const Cmp = (C1p + C2p) / 2
  let hm = h1p + h2p
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2
    else hm = (h1p + h2p) / 2
  }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7))
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const Sc = 1 + 0.045 * Cmp
  const Sh = 1 + 0.015 * Cmp * T
  const Rt = -Math.sin(2 * dTheta * rad) * Rc
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))
}

test('parcelas: ningún tono a menos de ΔE2000 15 del verde ni del amarillo de señal', () => {
  const hex = (h: number) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
  // The greens and yellows of SIGNAL_COLOURS (facadeLayout.ts): the door tell-tale, the ATS amber, the aspect yellow and green.
  const signals = [0x36ff7a, 0xffa93a, 0xffc21a, 0x19c38a].map(hex)
  for (const s of [0x36ff7a, 0xffa93a, 0xffc21a, 0x19c38a]) assert.ok(SIGNAL_COLOURS.includes(s))
  const toSrgb = (lin: number) => 255 * (lin <= 0.0031308 ? lin * 12.92 : 1.055 * lin ** (1 / 2.4) - 0.055)
  const seasonal = (['spring', 'summer', 'autumn', 'winter'] as const).flatMap((s) => {
    const p = parcelSeason(s)
    return [p.paddy, p.field, p.crop]
  })
  // With D5-3's lots (`?lots`): asphalt, curb, stall paint, gravel, earth, rope markers and young rice.
  const L5 = PARCEL_LOTS5
  const all = [...Object.values(PARCEL_ALBEDO), ...seasonal, L5.asphalt, L5.curb, L5.stall, L5.gravel, L5.earth, L5.rope, L5.seedling]
  let worst = Infinity
  let worstAt = ''
  for (const c of all) {
    for (const t of PARCEL_TONES) {
      const toned = c.map((v) => Math.min(255, toSrgb(srgbToLinear(v) * t)))
      for (const s of signals) { const d = deltaE2000(toned, s); if (d < worst) { worst = d; worstAt = `${c} ×${t} vs ${s}` } }
    }
  }
  assert.ok(worst >= 15, `ΔE2000 mínimo ${worst.toFixed(1)}: ${worstAt}`)
})
