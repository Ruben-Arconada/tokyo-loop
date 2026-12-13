import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  ARCHETYPES,
  BAND_TRIM,
  DEPARTURE,
  FACADE_FAMILIES,
  FAMILY_ON_PALETTES,
  KANBAN_LOUD_DEEPEN,
  KANBAN_LOUD_INK,
  KANBAN_BOARD_WEDGE,
  KANBAN_NIGHT_BOOST,
  districtPalette,
  kanbanNightMultiplier,
  FACADE_PALETTES,
  FLOOR_H,
  KANBAN,
  KANBAN_BAND_END_CLEAR,
  KANBAN_BAND_MAX_LIFT,
  KANBAN_PANEL_BLANK,
  KANBAN_COL_W_MAX,
  KANBAN_COL_W_MIN,
  KANBAN_GLYPH,
  KANBAN_MAX_SAT,
  KANBAN_MIN_ASPECT,
  KANBAN_NIGHT_DEEPEN,
  KANBAN_NIGHT_TRIM,
  KANBAN_SIGNAL_DE,
  LANDMARK_PALETTES,
  SIGNAL_COLOURS,
  SKYLINE_PALETTE,
  glyphCoverage,
  glyphFeature,
  kanbanBandChars,
  kanbanColumn,
  kanbanColumnGlsl,
  kanbanEligible,
  kanbanPanelBays,
  storeysFor,
  type KanbanPalette,
} from '../src/game/facadeLayout.ts'

// ————————————————————————————————————————————————————————————————
// Shop signs (看板) on the metric facade — design meeting 2, package D2-1.
// What the panel's conditions ask of the signs, held where a number can
// hold it: the district shares (acta), the tategaki proportion and one sign
// per edge (Haruto), the two-pixel glyph rule (Yui), a palette that is never
// a signal (Lena), no vermilion+white nor red+gold (Haruto), and the shader
// shape Marco asked for — the same program, fuses by uniform, the glyph
// branch only inside the sign's mask. facadeShader.ts cannot be imported
// here (it pulls three's DOM-bound modules), so its GLSL is read as text.
// ————————————————————————————————————————————————————————————————

const SHADER = readFileSync(new URL('../src/game/facadeShader.ts', import.meta.url), 'utf8')

/** sRGB hex → CIELAB (D65). */
function lab(hex: number): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const r = lin((hex >> 16) & 255)
  const g = lin((hex >> 8) & 255)
  const b = lin(hex & 255)
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

/** CIEDE2000 (Sharma, Wu & Dalal 2005). */
function deltaE2000(h1: number, h2: number): number {
  const [L1, a1, b1] = lab(h1)
  const [L2, a2, b2] = lab(h2)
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

/** The colour a sign glows at night: the shader raises the linear colour to KANBAN_NIGHT_DEEPEN (its hue, before the energy scale). */
function nightOf(hex: number): number {
  const toLin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const toSrgb = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
  const ch = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => toLin(c) ** KANBAN_NIGHT_DEEPEN)
  // Same hue at full brightness: the energy scale only multiplies.
  const k = 1 / Math.max(...ch)
  return ch.map((v) => toSrgb(v * k)).reduce((a, c) => (a << 8) | c, 0)
}

/** HSV (hue in degrees, S and V in 0..1) of an sRGB hex. */
function hsv(hex: number): { h: number; s: number; v: number } {
  const r = ((hex >> 16) & 255) / 255
  const g = ((hex >> 8) & 255) / 255
  const b = (hex & 255) / 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const d = mx - mn
  let h = 0
  if (d > 0) {
    if (mx === r) h = 60 * (((g - b) / d) % 6)
    else if (mx === g) h = 60 * ((b - r) / d + 2)
    else h = 60 * ((r - g) / d + 4)
  }
  return { h: (h + 360) % 360, s: mx === 0 ? 0 : d / mx, v: mx }
}

/** A red that reads as vermilion or shrine red: hue within 330°-30°, saturated, not dark. */
const isRed = (hex: number) => {
  const c = hsv(hex)
  return (c.h >= 330 || c.h <= 30) && c.s >= 0.45 && c.v >= 0.35
}
/** Gold: a saturated yellow-orange, light. */
const isGold = (hex: number) => {
  const c = hsv(hex)
  return c.h >= 35 && c.h <= 60 && c.s >= 0.45 && c.v >= 0.6
}
/** White: unsaturated and light. */
const isWhite = (hex: number) => {
  const c = hsv(hex)
  return c.s <= 0.15 && c.v >= 0.8
}

const SIGNED = Object.entries(FACADE_PALETTES).filter(([, p]) => p.kanban) as [string, { kanban: KanbanPalette }][]

test('reparto del acta: youth pared de rótulos, downtown frío y sin banda, business escasos, shitamachi en bajos, green y bay ninguno', () => {
  // Youth was 0.35 in the acta; Aiko's condition raised it (density, never energy).
  assert.ok(FACADE_PALETTES.youth.kanban!.share >= 0.35)
  assert.equal(FACADE_PALETTES.downtown.kanban!.share, 0.25)
  assert.equal(FACADE_PALETTES.business.kanban!.share, 0.08)
  assert.equal(FACADE_PALETTES.shitamachi.kanban!.share, 0.1)
  assert.equal(FACADE_PALETTES.green.kanban, undefined)
  assert.equal(FACADE_PALETTES.bay.kanban, undefined)
  // The wall of signs (the band) is youth's alone: Nagoya, Susukino and
  // Fukuoka are downtown in stations.ts, and «Nagoya sigue fría».
  for (const [name, p] of SIGNED) {
    assert.equal(p.kanban.bandRows > 0, name === 'youth', `${name}: banda ${p.kanban.bandRows}`)
    assert.equal(p.kanban.bandShare > 0, name === 'youth', `${name}: bandShare ${p.kanban.bandShare}`)
  }
  // Downtown is cold: blues and teal, or a near-white — nothing in the pink-magenta-violet arc of youth.
  for (const c of KANBAN.downtown.colors) {
    const { h, s } = hsv(c)
    assert.ok(s <= 0.15 || (h >= 170 && h <= 235), `downtown #${c.toString(16)}: h ${h.toFixed(0)} s ${s.toFixed(2)}`)
  }
  // Nothing on the belt nor on the landmarks: Nagoya's towers, the Fushimi shops flanking a torii.
  assert.equal(SKYLINE_PALETTE.kanban, undefined)
  for (const [name, p] of Object.entries(LANDMARK_PALETTES)) assert.equal((p as { kanban?: unknown }).kanban, undefined, name)
})

test('banda sin franja repetida: su propio sorteo, 1-2 filas, arranque en la 2.ª o 3.ª planta y huecos por edificio (Yui)', () => {
  const y = KANBAN.youth
  assert.ok(y.bandShare > 0 && y.bandShare < 1, `bandShare ${y.bandShare}`)
  assert.ok(y.bandRows >= 1 && y.bandRows <= 2)
  assert.ok(KANBAN_BAND_MAX_LIFT >= 1)
  assert.ok(KANBAN_PANEL_BLANK[0] < KANBAN_PANEL_BLANK[1] && KANBAN_PANEL_BLANK[1] < 0.5)
  // The shader deals the three per building, in the vertex stage.
  for (const k of ['uFacKanbanCfg.w', 'bLift', 'bBlank']) assert.ok(SHADER.includes(k), k)
})

test('renglón del panel: 2 o más caracteres pequeños, centrados y con fondo libre a los dos lados (Haruto: ni 口 ni ヨ ni 二)', () => {
  for (const a of ARCHETYPES) {
    const [b0, b1] = kanbanPanelBays(a.bay)
    for (const bays of [b0, b1]) {
      const { chars, endClear } = kanbanBandChars(bays * a.bay, FLOOR_H)
      assert.ok(chars >= 2, `${a.name} ${bays} crujías: ${chars} caracteres`)
      assert.ok(endClear >= KANBAN_BAND_END_CLEAR - 1e-9, `${a.name}: ${endClear.toFixed(2)} celdas libres`)
    }
  }
  // The line is centred: the shader offsets it by half the slack.
  assert.match(SHADER, /0\.5 \* \(pW - nChars \* lineH\)/)
})

test('shitamachi: rótulos solo en los bajos (Haruto e)', () => {
  const k = KANBAN.shitamachi
  assert.ok(k.maxStoreys > 0 && k.maxStoreys <= 4)
  for (let h = 8; h <= 22; h += 0.25) {
    assert.equal(kanbanEligible(k, h), storeysFor(h) <= k.maxStoreys, `h ${h}`)
  }
  assert.equal(kanbanEligible(k, 22), false)
  assert.equal(kanbanEligible(KANBAN.youth, 130), true)
  assert.equal(kanbanEligible(undefined, 30), false)
})

test('tategaki real: una columna por rótulo, alto/ancho ≥ 4:1, en caracteres enteros, y si no cabe no hay columna', () => {
  let drawn = 0
  for (let h = 8; h <= 130; h += 0.5) {
    for (let w = KANBAN_COL_W_MIN; w <= KANBAN_COL_W_MAX + 1e-9; w += 0.1) {
      const c = kanbanColumn(h, w)
      if (!c) continue
      drawn++
      const tall = c.y1 - c.y0
      assert.ok(tall / w >= KANBAN_MIN_ASPECT - 1e-9, `h ${h} w ${w}: ${tall / w}`)
      assert.ok(Math.abs(tall - c.chars * w) < 1e-9)
      assert.ok(c.y1 <= h - 1.9, `h ${h}: la columna llega al antepecho`)
      // From the second storey: never on the shop floor.
      assert.ok(c.y0 >= h / storeysFor(h) - 1e-9)
    }
  }
  assert.ok(drawn > 0)
  // A two-storey house has no room for a 4:1 column of the widest sign.
  assert.equal(kanbanColumn(8, KANBAN_COL_W_MAX), null)
  // Each district's width range stays inside the acta's 1.2-2 u.
  for (const [name, p] of SIGNED) {
    const [a, b] = p.kanban.colWidth
    assert.ok(a >= KANBAN_COL_W_MIN && b <= KANBAN_COL_W_MAX && a <= b, name)
  }
  // One edge per building, picked once from the hash (the shader draws at most one column).
  assert.equal((SHADER.match(/uint edge = /g) ?? []).length, 1)
})

test('la columna que se dibuja ES kanbanColumn: el GLSL se emite desde las mismas constantes y aquí se evalúa', () => {
  // The vertex shader pastes kanbanColumnGlsl(); nothing else computes the column.
  assert.match(SHADER, /\$\{kanbanColumnGlsl\(\)\}/)
  assert.ok(!/float cTop = /.test(SHADER), 'el shader no reescribe la regla a mano')
  // Run the emitted GLSL as JS: float/bool declarations, min/max/floor, the ternary.
  const js = kanbanColumnGlsl()
    .replace(/\b(float|bool) /g, 'let ')
    .replace(/\b(min|max|floor)\(/g, 'Math.$1(')
  const run = new Function('kH', 'cw', 'uFacFloorH', 'uFacKanbanCfg', `${js}; return { kNF, kFh, kEligible, cTop, cChars }`) as (
    kH: number, cw: number, f: number, cfg: { x: number; y: number },
  ) => { kNF: number; kFh: number; kEligible: boolean; cChars: number }
  for (const floorH of [FLOOR_H, 5.2]) {
    for (let h = 8; h <= 130; h += 0.25) {
      for (let w = KANBAN_COL_W_MIN; w <= KANBAN_COL_W_MAX + 1e-9; w += 0.05) {
        const g = run(h, w, floorH, { x: 1, y: 0 })
        const t = kanbanColumn(h, w, floorH)
        assert.equal(g.kNF, storeysFor(h, floorH))
        assert.equal(g.cChars, t ? t.chars : 0, `h ${h} w ${w.toFixed(2)} floor ${floorH}`)
      }
      for (const k of Object.values(KANBAN)) {
        assert.equal(run(h, 1.5, floorH, { x: k.share, y: k.maxStoreys }).kEligible, kanbanEligible(k, h, floorH), `h ${h}`)
      }
    }
  }
})

test('paleta de día: S ≤ 0,75 (Yui b) y ningún color a menos de ΔE2000 15 de una señal o testigo (Lena a)', () => {
  // The formula itself, against Sharma's published pairs.
  assert.ok(Math.abs(deltaE2000(0xff0000, 0xff0000)) < 1e-9)
  assert.ok(deltaE2000(0xff4436, 0x36ff7a) > 50)
  for (const [name, p] of SIGNED) {
    // By day and as they glow at night.
    const all = [...p.kanban.colors, p.kanban.inkLight, p.kanban.inkDark]
    for (const c of [...all, ...all.map(nightOf)]) {
      const tag = `${name} #${c.toString(16).padStart(6, '0')}`
      for (const sig of SIGNAL_COLOURS) {
        const de = deltaE2000(c, sig)
        assert.ok(de >= KANBAN_SIGNAL_DE, `${tag} a ΔE ${de.toFixed(1)} de la señal #${sig.toString(16)}`)
      }
    }
    for (const c of p.kanban.colors) assert.ok(hsv(c).s <= KANBAN_MAX_SAT + 1e-9, `${name} #${c.toString(16)} S ${hsv(c).s.toFixed(2)}`)
  }
  assert.ok(KANBAN_MAX_SAT <= 0.75)
  assert.ok(KANBAN_SIGNAL_DE >= 15)
})

test('ni bermellón + blanco ni rojo + dorado en un mismo rótulo (Haruto c)', () => {
  for (const [name, p] of SIGNED) {
    for (const bg of [...p.kanban.colors, ...p.kanban.colors.map(nightOf)]) {
      for (const ink of [p.kanban.inkLight, p.kanban.inkDark]) {
        const pair = [bg, ink]
        const red = pair.some(isRed)
        assert.ok(!(red && pair.some(isWhite)), `${name}: rojo + blanco (#${bg.toString(16)} / #${ink.toString(16)})`)
        assert.ok(!(red && pair.some(isGold)), `${name}: rojo + dorado (#${bg.toString(16)} / #${ink.toString(16)})`)
      }
    }
  }
  // The detectors do see the pairs they exist for.
  assert.ok(isRed(0xe8402a) && isWhite(0xf6f4ee) && isGold(0xe0b030))
})

test('pseudo-glifos: un bloque macizo o dos barras paralelas, y se funden antes de bajar de 2 px (Haruto a, Yui c)', () => {
  const g = KANBAN_GLYPH
  assert.ok(g.solid < g.vpair && g.vpair < g.hpair && g.hpair <= 1)
  // The two bars of a pair do not touch, and neither touches the next character.
  assert.ok(1 - 2 * g.margin - 2 * g.bar > 0)
  assert.ok(glyphFeature() > 0 && glyphFeature() <= g.bar)
  assert.ok(glyphCoverage('solid') > glyphCoverage('vpair'))
  assert.equal(glyphCoverage('vpair'), glyphCoverage('hpair'))
  assert.equal(glyphCoverage('space'), 0)
  // The GLSL has exactly those four kinds: two pulses at most per axis, no third shape.
  const fn = SHADER.slice(SHADER.indexOf('float kanbanGlyph('), SHADER.indexOf('return mix(mean, cov, detail);'))
  assert.equal((fn.match(/cov = /g) ?? []).length, 4)
  assert.ok(!/atan|sin\(|cos\(|abs\(q/.test(fn), 'ninguna diagonal, gancho ni curva')
  // The fold starts at two pixels of the smallest feature, never below.
  const px0 = Number(/const KANBAN_GLYPH_PX0 = ([\d.]+)/.exec(SHADER)?.[1])
  const px1 = Number(/const KANBAN_GLYPH_PX1 = ([\d.]+)/.exec(SHADER)?.[1])
  assert.ok(px0 >= 2 && px1 > px0, `${px0}..${px1}`)
})

test('noche, fuera de los distritos ruidosos (y con ?facadefam=off en todos): nunca más energía que las ventanas que tapa, y la misma curva de encendido (Diego, acta)', () => {
  // D4-3 lifts this rule ONLY where a material carries uFacKanbanNight > 1
  // (youth and downtown with the fuse on); everywhere else the formula is the
  // 0.2.4 one, character for character.
  assert.match(SHADER, /float kanE = loud \? vKanLoud \* mix\(\$\{f5\(KANBAN_LOUD_FAR\)\}, 1\.0, kanNear\) : uFacLitChance \* kanTrim \* \$\{f5\(LEGACY_WINDOW_FRACTION\)\};/)
  assert.match(SHADER, /bool loud = vKanLoud > 1\.0;/)
  // The per-building multiplier is the material's, or 1 behind a 駅名標: never raised in the vertex stage.
  assert.match(SHADER, /float kLoud = uFacKanbanNight;/)
  assert.deepEqual([...SHADER.matchAll(/\bkLoud = ([^;]+);/g)].map((m) => m[1]).sort(), ['1.0', 'uFacKanbanNight'])
  assert.match(SHADER, /vKanLoud = kLoud;/)
  for (const [k, v] of Object.entries(KANBAN_NIGHT_TRIM)) assert.ok(v > 0 && v <= 1, `${k} ${v}`)
  // Far, the windows have folded into storey bands at BAND_TRIM of their mean:
  // a sign there may take that much and no more (Aiko: density, never energy).
  // Both sides carry the same mean·litChance·onShare·uFacEmis·LEGACY_WINDOW_FRACTION,
  // so the inequality is between the two trims.
  assert.ok(KANBAN_NIGHT_TRIM.far * 1 <= BAND_TRIM * 1, `lejos ${KANBAN_NIGHT_TRIM.far} > ventanas ${BAND_TRIM}`)
  // The shader uses that one BAND_TRIM for the windows (imported, not redeclared).
  assert.ok(!/const BAND_TRIM = /.test(SHADER))
  assert.match(SHADER, /meanLit \* \(uFacLitChance \* onShare \* rowVar \* \$\{f5\(BAND_TRIM\)\}\)/)
  const main = SHADER.slice(SHADER.indexOf('// Signs after dark'))
  const signEmit = main.slice(0, main.indexOf('// Fill of the face'))
  assert.match(signEmit, /onShare/, 'el encendido sigue a onShare (uWindowDusk), sin umbral propio')
})

test('estático y en el MISMO programa: fusibles por uniform, sin #define, glifo solo dentro de la máscara (Marco, Lena b)', () => {
  // Fuses are uniforms read from GFX; nothing about them reaches a define or the cache key.
  assert.match(SHADER, /uniform float uFacKanbanOn;/)
  assert.match(SHADER, /uniform float uFacFillOn;/)
  assert.match(SHADER, /FACADE_KANBAN_UNIFORM = \{ value: GFX\.kanban \? 1 : 0 \}/)
  // The shade fill failed its own gates (__frameDiff, GPU, the sun side of the start
  // frame): the fuse is opt-in (?facadefill=on, gfxFlags.ts) and the shader reads nothing else.
  assert.match(SHADER, /FACADE_FILL_UNIFORM = \{ value: GFX\.facadeFill \? 1 : 0 \}/)
  assert.ok(!/location/.test(SHADER), 'el shader no lee la URL por su cuenta: los fusibles viven en gfxFlags')
  assert.ok(!/defines[^\n]*(KANBAN|FILL)/i.test(SHADER))
  assert.ok(!/#if(n?def)?[^\n]*(KANBAN|FILL)/i.test(SHADER))
  assert.match(SHADER, /customProgramCacheKey = \(\) => \(baked \? 'metric-facade-v2-baked' : 'metric-facade-v2'\)/)
  // No clock anywhere in the facade: nothing blinks, sweeps or cycles.
  assert.ok(!/uTime|time\b/i.test(SHADER.slice(SHADER.indexOf('const FRAGMENT_PARS'), SHADER.indexOf('export function makeFacadeMaterial'))))
  // The glyph is evaluated once, inside `if (kanM > 0.0)`.
  const calls = [...SHADER.matchAll(/kanbanGlyph\(q/g)]
  assert.equal(calls.length, 1)
  const guard = SHADER.lastIndexOf('if (kanM > 0.0) {', calls[0].index)
  assert.ok(guard > 0)
  const between = SHADER.slice(guard, calls[0].index)
  const depth = (between.match(/\{/g) ?? []).length - (between.match(/\}/g) ?? []).length
  assert.ok(depth >= 1, 'la llamada al glifo está dentro del bloque de la máscara')
})

// ————————————————————————————————————————————————————————————————
// D4-3 (design meeting 4): the signs get their own voice — their own value
// by day and, in youth and downtown, a night above the windows — and the
// finish families colour the walls. What the acta's accessibility and
// attribution conditions ask, on the real palettes and the families' array,
// emission apart from albedo.
// ————————————————————————————————————————————————————————————————

/** The white of a lamp or a tell-tale: the fourth signal colour of the D4-3 conditions (none is lit in the world). */
const SIGNAL_WHITE = 0xffffff
const toLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const toSrgb8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))
const linOf = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(toLinear)
const hexOf = (l: number[]) => l.map(toSrgb8).reduce((a, c) => (a << 8) | c, 0)
/** A colour raised to `p` in linear light and shown at full brightness: what a deepened sign glows as (the energy scale only multiplies). */
const deepen = (hex: number, p: number) => {
  const l = linOf(hex).map((v) => v ** p)
  const k = 1 / Math.max(...l, 1e-6)
  return hexOf(l.map((v) => v * k))
}
/** A loud sign's night glyph: a pale tint of its ground (KANBAN_LOUD_INK, normalised), then deepened like the ground. */
const loudInk = (hex: number) => {
  const l = linOf(hex).map((v) => v ** KANBAN_LOUD_INK)
  const k = 1 / Math.max(...l, 1e-6)
  return deepen(hexOf(l.map((v) => v * k)), KANBAN_LOUD_DEEPEN)
}
/** Machado, Oliveira & Fernandes 2009, severity 1, in linear RGB. */
const CVD: Record<'protan' | 'deutan', number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
}
const simulate = (hex: number, m: number[][]) => {
  const l = linOf(hex)
  return hexOf(m.map((r) => Math.max(0, Math.min(1, r[0] * l[0] + r[1] * l[1] + r[2] * l[2]))))
}
const DISTRICTS = Object.keys(FACADE_PALETTES) as (keyof typeof FACADE_PALETTES)[]
const LOUD = (d: string) => kanbanNightMultiplier(d, true) > 1

/** With the fuse on every district's night glyph is a pale tint of its ground (facadeShader kanbanNightInk), deepened like it. */
const tintInk = (hex: number) => {
  const l = linOf(hex).map((v) => v ** KANBAN_LOUD_INK)
  const k = 1 / Math.max(...l, 1e-6)
  return hexOf(l.map((v) => v * k))
}
/** Every colour a sign or a loud shop floor EMITS after dark with the fuse on, per district. */
function nightEmitters(d: keyof typeof FACADE_PALETTES): [string, number][] {
  const p = districtPalette(d, true)
  const out: [string, number][] = []
  for (const c of p.kanban?.colors ?? []) {
    if (LOUD(d)) {
      // The column/panel sign and the shop sign over the shutter (the same colour, deepened), and the glyph.
      out.push([`${d} rótulo #${c.toString(16)}`, deepen(c, KANBAN_LOUD_DEEPEN)])
      out.push([`${d} glifo #${c.toString(16)}`, loudInk(c)])
    } else {
      out.push([`${d} rótulo #${c.toString(16)}`, nightOf(c)])
      out.push([`${d} glifo #${c.toString(16)}`, nightOf(tintInk(c))])
    }
  }
  // The loud shop floor: the sign over each shop (the kanban colours, deepened) and each shop's own lit colour.
  if (LOUD(d)) for (const c of p.lit) out.push([`${d} tienda/ventana #${c.toString(16)}`, c])
  return out
}

test('D4-3 colores de señal: todo color de rótulo y toda emisión de los distritos ruidosos a ΔE2000 ≥ 15 del rojo, verde, amarillo y blanco', () => {
  for (const d of DISTRICTS) {
    const p = districtPalette(d, true)
    const k = p.kanban
    // Every colour of a sign by day: its ground at its own value (and a loud shop sign down to 0.55 of it), and both inks.
    const day: [string, number][] = (k?.colors ?? []).flatMap((c): [string, number][] => [
      [`${d} rótulo de día #${c.toString(16)}`, c],
      [`${d} rótulo de día ×0,55 #${c.toString(16)}`, hexOf(linOf(c).map((v) => v * 0.55))],
    ])
    if (k) day.push([`${d} tinta clara #${k.inkLight.toString(16)}`, k.inkLight], [`${d} tinta oscura #${k.inkDark.toString(16)}`, k.inkDark])
    for (const [tag, c] of [...day, ...nightEmitters(d)]) {
      for (const sig of [...SIGNAL_COLOURS, SIGNAL_WHITE]) {
        const de = deltaE2000(c, sig)
        assert.ok(de >= KANBAN_SIGNAL_DE, `${tag} → #${c.toString(16)} a ΔE ${de.toFixed(1)} de #${sig.toString(16)}`)
      }
    }
  }
  // The fuse-on palettes only move colours; with the fuse off they are today's (facadeLayout.test.ts).
  for (const [d, o] of Object.entries(FAMILY_ON_PALETTES)) assert.ok(o.kanbanColors || o.lit, d)
})

test('D4-3 bajo 6 m y a menos de 40 u: los emisores conservan ΔE ≥ 15 de las señales también en deutan y protan (Lena)', () => {
  for (const d of DISTRICTS) {
    // Signs from the second storey (3.4 u) and, in the loud districts, the shop floor: all under 6 m somewhere.
    for (const [tag, c] of nightEmitters(d)) {
      for (const [kind, m] of Object.entries(CVD)) {
        for (const sig of SIGNAL_COLOURS) {
          const de = deltaE2000(simulate(c, m), simulate(sig, m))
          assert.ok(de >= KANBAN_SIGNAL_DE, `${tag} (${kind}) a ΔE ${de.toFixed(1)} de #${sig.toString(16)}`)
        }
      }
    }
  }
})

test('D4-3 ningún emisor rojo o verde saturado (de ellos depende un aspecto de señal) y nada parpadea', () => {
  const sat = (hex: number) => {
    const c = hsv(hex)
    return { red: (c.h >= 330 || c.h <= 30) && c.s >= 0.6, green: c.h >= 90 && c.h <= 165 && c.s >= 0.6 }
  }
  for (const d of DISTRICTS) {
    for (const [tag, c] of nightEmitters(d)) {
      const s = sat(c)
      assert.ok(!s.red && !s.green, `${tag} → #${c.toString(16)}`)
    }
  }
  // Static: the loud signs and the shop floor read no clock either.
  const frag = SHADER.slice(SHADER.indexOf('const FRAGMENT_MAIN'), SHADER.indexOf('export function makeFacadeMaterial'))
  assert.ok(!/uTime|time\b|sin\(/.test(frag))
})

test('D4-3 albedo de día de las familias frente a rojo, verde y amarillo: ΔE ≥ 15 en todo su rango de sombra (bajo 6 m y a < 20 u)', () => {
  for (const f of FACADE_FAMILIES) {
    for (const wall of [f.wallA, f.wallB]) {
      for (const k of [f.shade[0], 1, f.shade[1]]) {
        const c = hexOf(linOf(wall).map((v) => v * k))
        for (const sig of SIGNAL_COLOURS) {
          const de = deltaE2000(c, sig)
          assert.ok(de >= KANBAN_SIGNAL_DE, `${f.name} #${wall.toString(16)} ×${k} a ΔE ${de.toFixed(1)} de #${sig.toString(16)}`)
        }
      }
    }
  }
})

test('D4-3 multiplicador nocturno: 1 fuera de youth y downtown con las dos tablas de energía, nunca leído de fNight, y la energía por instancia idéntica con el fusible', () => {
  // Today's table, read from the fabric's own source (D4-2's file is not imported: it pulls three),
  // and the one D4-2 integrates (other 0.22 → 0.6, youth 0.9 → 0.96).
  // (After the merge D4-2 keeps it in fabricContract.ts, as FABRIC_NIGHT_ENERGY_D2: read whichever holds it.)
  const contract = new URL('../src/game/fabricContract.ts', import.meta.url)
  const src = readFileSync(new URL('../src/game/cityFabric.ts', import.meta.url), 'utf8') + (existsSync(contract) ? readFileSync(contract, 'utf8') : '')
  const m = /FABRIC_NIGHT_ENERGY\w* = Object\.freeze\(\{[\s\S]*?youth: ([\d.]+)[\s\S]*?other: ([\d.]+)/.exec(src)!
  const today = { youth: Number(m[1]), other: Number(m[2]) }
  const d42 = { youth: 0.96, other: 0.6 }
  // What cityFabric.ts writes per lot (mean = row shade, red − blue = 1 − energy, green = the row plane) and City.ts per tower (grey shade).
  const fabricColour = (energy: number, shade: number, plane: number) => {
    const split = (1 - energy) / 2
    return [shade + split, shade + (plane - 1) / 2, shade - split]
  }
  // The shader's decode (facadeShader.ts), which D4-3 does not touch.
  const decode = (c: number[]) => ({ fNight: Math.min(1, Math.max(0, 1 - (c[0] - c[2]))), fabric: c[0] > c[2] })
  for (const t of [today, d42]) {
    for (const e of [t.youth, t.other]) {
      for (const [shade, plane] of [[1.08, 1], [0.92, 0.66]]) {
        const c = decode(fabricColour(e, shade, plane))
        assert.ok(Math.abs(c.fNight - e) < 1e-9, `energía ${e}`)
        assert.ok(c.fabric, `con energía ${e} el lote sigue siendo tejido (r > b)`)
      }
    }
    for (let shade = 0.85; shade <= 1.1501; shade += 0.05) assert.equal(decode([shade, shade, shade]).fNight, 1)
    // The multiplier is the material's, per district: never a function of the instance (nor of the table).
    for (const d of DISTRICTS) {
      const k = kanbanNightMultiplier(d, true)
      assert.equal(k > 1, d === 'youth' || d === 'downtown', d)
      assert.equal(kanbanNightMultiplier(d, false), 1)
    }
  }
  // In the shader the loud switch is the uniform alone, and fNight still multiplies the signs exactly as before.
  const loudLine = /bool loud = ([^;]*);/.exec(SHADER)![1]
  assert.equal(loudLine, 'vKanLoud > 1.0')
  assert.match(SHADER, /emit \+= kanNight \* kanScale \* kanM \* onShare \* uFacEmis \* kanE \* fNight;/)
  assert.match(SHADER, /fNight = clamp\(1\.0 - \(iCol\.r - iCol\.b\), 0\.0, 1\.0\);/)
  // City sets the multiplier per district material, with the fuse.
  const city = readFileSync(new URL('../src/game/City.ts', import.meta.url), 'utf8')
  assert.match(city, /kanbanNight: kanbanNightMultiplier\(theme, GFX\.facadeFamilies\)/)
  assert.deepEqual(Object.keys(KANBAN_NIGHT_BOOST).sort(), ['downtown', 'youth'])
})

test('D4-3 lectura ferroviaria: detrás del 駅名標 del maquinista parado ningún edificio ruidoso lleva rótulo (la cuña del tablero ampliado)', () => {
  // The stopped driver's board spans 23°-32° to its side; grown by its own size, 14°-41°.
  // The wedge reaches from the line out to KANBAN_BOARD_WEDGE.tan on the board's side.
  assert.ok(Math.atan(KANBAN_BOARD_WEDGE.tan) >= (41 * Math.PI) / 180, `${KANBAN_BOARD_WEDGE.tan}`)
  assert.ok(KANBAN_BOARD_WEDGE.len > 0 && KANBAN_BOARD_WEDGE.len < 200, 'no alcanza la parada siguiente (Dōtonbori queda a 161 u de la de Fushimi)')
  const vert = SHADER.slice(SHADER.indexOf('// The loud sign rule (D4-3) is per building'), SHADER.indexOf('const FRAGMENT_PARS'))
  // The loops live in facadeLayout.boardRuleGlsl (D5-2: one text for the shader and its twin), pasted here.
  assert.match(vert, /\$\{boardRuleGlsl\(\)\}/)
  const rule = boardRuleGlsl()
  assert.match(rule, new RegExp(`for \\(int i = 0; i < ${FACADE_STOP_COUNT}; i\\+\\+\\)`))
  assert.ok(rule.includes(`wA - wR < ${KANBAN_BOARD_WEDGE.len.toFixed(5)}`))
  assert.ok(rule.includes(`wL - wR < ${KANBAN_BOARD_WEDGE.tan.toFixed(5)} * (wA + wR)`))
  // Behind the board: no sign at all, no loud rule (so no shop signs either).
  assert.match(vert, /kEligible && !kBoard &&/)
  assert.match(vert, /if \(kBoard\) kLoud = 1\.0;/)
  // City fills the stops from the stopped eye and the door side, once.
  const city = readFileSync(new URL('../src/game/City.ts', import.meta.url), 'utf8')
  assert.match(city, /FACADE_STOPS_UNIFORM\.value\[s\]\.set\(p\.x \+ tg\.x \* STOPPED_EYE\.z, p\.z \+ tg\.z \* STOPPED_EYE\.z, tg\.x \* k, tg\.z \* k\)/)
})

// ————— The approach boards (integration finding, 2026-12-01) —————
// The first measurement on the integrated build found 675 sign pixels behind
// Dōtonbori's 250 board from the cab, where there had been none: the wedge
// that protects the 駅名標 did not know about the boards beside the track.

import { KANBAN_APPROACH_BOX, inApproachBoardBox, boardRuleGlsl, FACADE_STOP_COUNT } from '../src/game/facadeLayout.ts'

test('carteles de aproximación: un edificio ruidoso detrás del cartel, en su lado, no lleva rótulos', () => {
  const B = KANBAN_APPROACH_BOX
  // The board stands 7.5 u to the driver's left. As the cab closes on it from 100 u to 15 u,
  // the line through the board's grown rectangle (its width again on each side: 7.5 ± 2.55 u)
  // lands, X units past the board, at lateral (7.5 ± 2.55)·(D + X)/D.
  for (const D of [100, 60, 30, 24, 15]) {
    for (const X of [5, 20, 40, 60]) {
      for (const edge of [-2.55, 0, 2.55]) {
        const lateral = ((7.5 + edge) * (D + X)) / D
        if (lateral > B.outer + 6) continue // past the first rows: fog and distance take it
        assert.ok(inApproachBoardBox(X, lateral, 6), `ojo a ${D} u, ${X} u tras el cartel, lateral ${lateral.toFixed(1)}: fuera de la caja`)
      }
    }
  }
  // The other side of the line, the far side of the fence line and what is well short of the board stay loud.
  assert.equal(inApproachBoardBox(30, -15, 6), false, 'el flanco derecho no está detrás del cartel')
  assert.equal(inApproachBoardBox(-20, 15, 6), false, 'lo que queda antes del cartel no está detrás')
  assert.equal(inApproachBoardBox(B.ahead + 20, 15, 6), false)
  assert.equal(inApproachBoardBox(30, B.outer + 20, 6), false)
})

test('carteles de aproximación: el sombreador usa la misma caja y Scenery le pasa los carteles que colocó', () => {
  // Same constants, not a copy: the GLSL is built from KANBAN_APPROACH_BOX.
  assert.match(SHADER, /uniform vec4 uFacBoards\[\$\{FACADE_BOARD_COUNT\}\];/)
  const LAYOUT = readFileSync(new URL('../src/game/facadeLayout.ts', import.meta.url), 'utf8')
  const ruleSrc = LAYOUT.slice(LAYOUT.indexOf('export function boardRuleGlsl'), LAYOUT.indexOf('export function boardRuleAt'))
  assert.match(ruleSrc, /const B = KANBAN_APPROACH_BOX/)
  for (const k of ['back', 'ahead', 'inner', 'outer']) assert.match(ruleSrc, new RegExp(`B\\.${k}`))
  // A flagged building carries no sign at all (the same switch as the 駅名標 wedge).
  assert.match(SHADER, /kEligible && !kBoard/)
  // More boards than the shader keeps is a contract failure: it throws in development and, as every budget of this game,
  // production reports it and goes on (never a blank screen for a board's backdrop). The module cannot be imported under
  // node (extensionless imports), so this reads the source: both halves have to be there, in that order.
  assert.match(SHADER, /boards\.length > FACADE_BOARD_COUNT\) \{[\s\S]{0,260}import\.meta\.env\?\.DEV\) throw new Error\(message\)[\s\S]{0,40}console\.error\(message\)/)
  const scenery = readFileSync(new URL('../src/game/Scenery.ts', import.meta.url), 'utf8')
  assert.match(scenery, /setFacadeBoards\(\s*this\.lineBoards/)
  // The box is on the board's own side: Scenery stands a board at p + 7.5·(tz, −tx), and the shader's `left` axis is
  // that same vector. Mirroring it would move the box to the far flank and no geometry test would notice (they run on
  // the TS twin), so the text of the axis and of the four comparisons is pinned here.
  const rule = boardRuleGlsl()
  assert.match(rule, /float bL = dot\(bD, vec2\(bd\.w, -bd\.z\)\);/)
  const B5 = (n: number) => n.toFixed(5).replace('.', '\\.')
  assert.match(rule, new RegExp(`bA \\+ wR > ${B5(-KANBAN_APPROACH_BOX.back)} && bA - wR < ${B5(KANBAN_APPROACH_BOX.ahead)} && bL \\+ wR > ${B5(KANBAN_APPROACH_BOX.inner)} && bL - wR < ${B5(KANBAN_APPROACH_BOX.outer)}`))
  assert.match(scenery, /const normal = new THREE\.Vector3\(-tangent\.z, 0, tangent\.x\)\.normalize\(\)\n\s+const pos = p\.clone\(\)\.addScaledVector\(normal, -7\.5\) \/\/ driver's left/)
  // How many boards the shader has to know is counted on the real track and the real plan in test/cityFabric.test.ts
  // (loudBehindBoard): it has to fit in FACADE_BOARD_COUNT.
  assert.match(scenery, /\.filter\(\(b\) => loudBehindBoard\(this\.track, b\.t\)\)/)
})

// ————— D5-2: the facade with depth and the signs' words —————

import { AWNING_COLOURS, SASH_COLOUR } from '../src/game/facadeLayout.ts'
// ArtPass021 cannot load under node (extensionless imports): its glass is read from the source.
const SUSUKINO_PANE_GLASS = Number(/export const SUSUKINO_PANE_GLASS = (0x[0-9a-f]+)/.exec(readFileSync(new URL('../src/game/ArtPass021.ts', import.meta.url), 'utf8'))![1])

test('D5-2 accesibilidad: toldos, marco del rótulo, carpintería, escaparate y vidrio de Susukino a ΔE2000 ≥ 15 de toda señal, también en deután y protán', () => {

  const colours: [string, number][] = []
  for (const c of AWNING_COLOURS) {
    colours.push([`toldo #${c.toString(16)}`, c], [`toldo, faldón #${c.toString(16)}`, hexOf(linOf(c).map((v) => v * 0.72))], [`toldo a la sombra #${c.toString(16)}`, hexOf(linOf(c).map((v) => v * 0.55))])
  }
  const EDGE_FRAME = Number(/const EDGE_FRAME = (0x[0-9a-f]+)/.exec(readFileSync(new URL('../src/game/ArtPass021.ts', import.meta.url), 'utf8'))![1])
  const SKY_GLASS = Number(/export const SUSUKINO_SKY_GLASS = (0x[0-9a-f]+)/.exec(readFileSync(new URL('../src/game/ArtPass021.ts', import.meta.url), 'utf8'))![1])
  colours.push(['carpintería', SASH_COLOUR], ['carpintería a la sombra', hexOf(linOf(SASH_COLOUR).map((v) => v * 0.6))], ['vidrio de Susukino', SUSUKINO_PANE_GLASS], ['cielo en el vidrio de Susukino', SKY_GLASS], ['marco de Susukino', EDGE_FRAME])
  // The balconies' slate rail (facadeShader: vec3(0.30, 0.33, 0.37) at its lightest wall).
  colours.push(['antepecho de pizarra', hexOf([0.3, 0.33, 0.37].map((v) => v * 1.2))])
  // The word's dark tube frame: each district's ground at 0.22 (with the fuse and without).
  for (const d of DISTRICTS) for (const on of [false, true]) for (const c of districtPalette(d, on).kanban?.colors ?? []) colours.push([`${d} marco #${c.toString(16)}`, hexOf(linOf(c).map((v) => v * 0.22))])
  for (const [tag, c] of colours) {
    for (const sig of [...SIGNAL_COLOURS, SIGNAL_WHITE]) assert.ok(deltaE2000(c, sig) >= KANBAN_SIGNAL_DE, `${tag} a ΔE ${deltaE2000(c, sig).toFixed(1)} de #${sig.toString(16)}`)
    for (const [kind, m] of Object.entries(CVD)) {
      for (const sig of SIGNAL_COLOURS) {
        const de = deltaE2000(simulate(c, m), simulate(sig, m))
        assert.ok(de >= KANBAN_SIGNAL_DE, `${tag} (${kind}) a ΔE ${de.toFixed(1)} de #${sig.toString(16)}`)
      }
    }
  }
  // No red awning (the shrine rule of the signs: never vermilion), and the lit display windows are the palettes' lit colours (tested above).
  for (const c of AWNING_COLOURS) assert.ok(((c >> 16) & 255) - Math.max((c >> 8) & 255, c & 255) < 40, `#${c.toString(16)} tira a rojo`)
  // Nothing of it blinks: the depth, the awnings and the words read no clock.
  const frag = SHADER.slice(SHADER.indexOf('const FRAGMENT_MAIN'), SHADER.indexOf('export function makeFacadeMaterial'))
  assert.ok(!/uTime|time\b|sin\(/.test(frag))
})

test('D5-2 fusibles: las letras por uniform compartido; el hueco pintado por define (FACADE_REVEAL), fuera del programa salvo que se pida — un uniform a 0 seguía ejecutando sus tres bloques', () => {
  // A5-F4: no depth without the per-building answer (?facstatic=legacy knows only the loud boards).
  assert.match(SHADER, /FACADE_DEPTH_UNIFORM = \{ value: GFX\.facadeReveal \? 1 : 0 \}/)
  assert.match(SHADER, /const KANBAN_ATLAS_TEXTURE = kanbanAtlasTexture\(GFX\.kanbanText && GFX\.kanban\)/)
  assert.match(SHADER, /FACADE_KANBAN_TEXT_UNIFORM = \{ value: KANBAN_ATLAS_TEXTURE \? 1 : 0 \}/)
  // The words stay a uniform (no define of theirs); the painted depth has exactly ONE define and one #ifdef, around depthK.
  assert.ok(!/defines[^\n]*TEXT/i.test(SHADER) && !/#if(n?def)?[^\n]*KANTEXT/i.test(SHADER))
  assert.equal((SHADER.match(/#ifdef FACADE_REVEAL/g) ?? []).length, 1)
  assert.match(SHADER, /export const FACADE_REVEAL = GFX\.facadeReveal/)
  assert.match(SHADER, /\+ \(FACADE_REVEAL \? '-reveal' : ''\)/)
  // The instanced variant's hook hangs off `if (baked) … else`, and the define is set AFTER it for both variants: a line
  // slipped between the two once took the `else` with it (every baked landmark swept as a pool, none hooked with the reveal on).
  assert.match(SHADER, /  if \(baked\) mat\.defines = \{ FACADE_BAKED: '' \}\n(  \/\/[^\n]*\n)*  else mat\.onBeforeRender = /)
  // Everything the depth adds is weighted by depthK, which is 0 with the fuse off (uFacDepthOn) and below 4 px of cell.
  assert.match(SHADER, /#ifdef FACADE_REVEAL\n  float depthK = uFacDepthOn \* \(1\.0 - isRoof\) \* \(1\.0 - vFacBoard\) \* smoothstep\(/)
  // Without the define the reveal is not in the program at all: a uniform at 0 still ran its three blocks on every facade pixel.
  assert.match(SHADER, /#else\n  const float depthK = 0\.0;\n#endif/)
  assert.match(SHADER, /if \(FACADE_REVEAL\) mat\.defines = \{ \.\.\.\(mat\.defines \?\? \{\}\), FACADE_REVEAL: '' \}/)
  // The words: weighted by tMix = uFacKanTextOn × the 8 px rule; the line and its centre are mix()es that are today's exactly at 0.
  assert.match(SHADER, /float tMix = uFacKanTextOn \* smoothstep\(tPx, tPx \+ 2\.0, cellU \/ pxU\);/)
  assert.match(SHADER, /float lineH = fh \* mix\(\$\{f5\(KANBAN_BAND_LINE\)\}, \$\{f5\(KANBAN_BAND_LINE_TEXT\)\}, uFacKanTextOn\);/)
  assert.match(SHADER, /customProgramCacheKey = \(\) => \(baked \? 'metric-facade-v2-baked' : 'metric-facade-v2'\)/)
})

test('Tokio–Yokohama: los toldos y escaparates se distinguen de las señales, también en protán y deután', () => {
  for (const colour of [...DEPARTURE.fascia, DEPARTURE.display]) {
    const gains = colour === DEPARTURE.display ? [0.42, 0.7, 1] : [0.55, 1, DEPARTURE.trimGain]
    for (const gain of gains) {
      const c = hexOf(linOf(colour).map((v) => v * gain))
      for (const signal of [...SIGNAL_COLOURS, SIGNAL_WHITE]) {
        assert.ok(deltaE2000(c, signal) >= KANBAN_SIGNAL_DE)
        for (const m of Object.values(CVD)) {
          assert.ok(deltaE2000(simulate(c, m), simulate(signal, m)) >= KANBAN_SIGNAL_DE, `#${colour.toString(16)} ×${gain} vs #${signal.toString(16)}`)
        }
      }
    }
  }
})
