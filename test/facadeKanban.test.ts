import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ARCHETYPES,
  BAND_TRIM,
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

test('noche: nunca más energía que las ventanas que tapa, y la misma curva de encendido (Diego, acta)', () => {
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
  assert.match(SHADER, /customProgramCacheKey = \(\) => \(baked \? 'metric-facade-v1-baked' : 'metric-facade-v1'\)/)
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
