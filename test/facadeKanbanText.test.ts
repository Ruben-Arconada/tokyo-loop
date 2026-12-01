import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  KANBAN_ATLAS,
  KANBAN_BAND_LINE_TEXT,
  KANBAN_TEXT_PX,
  KANBAN_TEXT_PX_DENSE,
  kanbanWordPx,
  kanbanFits,
  KANBAN_SLOT_STEP,
  looksLikeBox,
  KANBAN_WORDS,
  KANBAN_WORD_MAX,
  hasCjkFace,
  kanbanLayout,
  kanbanTextGlsl,
  paintKanbanAtlas,
  type GlyphContext,
} from '../src/game/kanbanGlyphs.ts'

// ————————————————————————————————————————————————————————————————
// D5-2 · the signs' words: a closed list, the station boards' Japanese face
// with lang="ja", no tofu (no face = today's plain panels), 縦書き in columns
// and 横書き on panels, never in mirror, never below 8 device pixels.
// ————————————————————————————————————————————————————————————————

const SRC = readFileSync(new URL('../src/game/kanbanGlyphs.ts', import.meta.url), 'utf8')
const SHADER = readFileSync(new URL('../src/game/facadeShader.ts', import.meta.url), 'utf8')

test('lista cerrada: 12-24 palabras genéricas de oficio, solo kana y kanji, ≤ 4 caracteres, sin repetir; el sombreador solo puede indexarla', () => {
  assert.ok(KANBAN_WORDS.length >= 12 && KANBAN_WORDS.length <= 24, `${KANBAN_WORDS.length}`)
  assert.equal(new Set(KANBAN_WORDS).size, KANBAN_WORDS.length)
  for (const w of KANBAN_WORDS) {
    const chars = [...w]
    assert.ok(chars.length >= 1 && chars.length <= KANBAN_WORD_MAX, w)
    // Hiragana, katakana (ー included) and CJK ideographs only: no Latin, digits or symbols a brand would use.
    for (const ch of chars) assert.match(ch, /[ぁ-ゖァ-ヺー一-鿿]/, `${w}: ${ch}`)
  }
  // Haruto's examples are all in.
  for (const w of ['ラーメン', 'カラオケ', '居酒屋', '薬', 'ホテル', '喫茶', '寿司', '焼肉', '本', '酒', 'そば', '理容']) assert.ok((KANBAN_WORDS as readonly string[]).includes(w), w)
  // The tables the shader gets are this list and nothing else: one slot row per word.
  const glsl = kanbanTextGlsl()
  assert.match(glsl, new RegExp(`const int KAN_H\\[${KANBAN_WORDS.length * KANBAN_WORD_MAX}\\]`))
  assert.match(glsl, /return KAN_FIT\[m \* 16 \+ int\(\(h \+ slot \* 5u\) % KAN_FITN\[m\]\)\];/)
  // A word is chosen by kanWord only (never a cell index from a hash).
  assert.match(SHADER, /int tw = kanWord\(kSeed >> 9u, cChars, 0u\);/)
  assert.match(SHADER, /int tw = kanWord\(facadeHash\(kSeed \^ \(uint\(row\) \* 0x9e3779b1u\) \^ \(vFacadeFace \* 0xc2b2ae35u\)\), nChars, uint\(max\(0\.0, floor\(cell\.x \/ pb\)\)\)\);/)
  assert.ok(!/fillText\([^)]*(Math|rng|random|hash)/i.test(SRC), 'sin texto libre ni trazos sorteados')
  assert.ok(!/Math\.random|worldStream|mulberry32/.test(SRC), 'el atlas es artwork: nada se sortea')
})

test('fuente: importa JA_FONT_STACK de signage (no la redeclara) y da forma en lang="ja"', () => {
  assert.match(SRC, /import \{ JA_FONT_STACK \} from '\.\/signage\.ts'/)
  assert.ok(!/Hiragino|Noto Sans|Yu Gothic/.test(SRC.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')), 'ninguna pila de fuentes propia')
  assert.match(SRC, /canvas\.lang = 'ja'/)
  assert.match(SRC, /\(ctx as \{ lang: string \}\)\.lang = 'ja'/)
})

/** A fake 2D context: `widths` per character, and what each character paints (a fill value at one pixel). */
function fakeCtx(widths: (ch: string) => number, ink: (ch: string) => number) {
  const W = KANBAN_ATLAS.width
  const H = KANBAN_ATLAS.height
  const px = new Uint8ClampedArray(W * H * 4)
  let fill = 0
  const ctx: GlyphContext = {
    font: '',
    fillStyle: '#000',
    textAlign: 'center',
    textBaseline: 'middle',
    measureText: (t: string) => ({ width: widths(t) }),
    fillRect(x: number, y: number, w: number, h: number) {
      fill = ctx.fillStyle === '#fff' ? 255 : 0
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.fill(fill, (j * W + i) * 4, (j * W + i) * 4 + 4)
    },
    fillText(t: string, x: number, y: number) {
      const i = (Math.round(y) * W + Math.round(x)) * 4
      px.fill(ink(t), i, i + 4)
    },
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    getImageData: (x: number, y: number, w: number, h: number) => {
      const out = new Uint8ClampedArray(w * h * 4)
      for (let j = 0; j < h; j++) out.set(px.subarray(((y + j) * W + x) * 4, ((y + j) * W + x + w) * 4), j * w * 4)
      return { data: out }
    },
  }
  return ctx
}

test('anti-tofu: sin cara japonesa (ラ mide y pinta como U+FFFF) no hay atlas y los paneles quedan lisos; con ella, sí', () => {
  // The acta's own case: a context whose measureText gives the same width — and the same box — for both.
  const tofu = fakeCtx(() => 26, () => 200)
  assert.equal(hasCjkFace(tofu), false)
  assert.equal(paintKanbanAtlas(tofu), null)
  // A face that draws ラ narrower than the box.
  assert.equal(hasCjkFace(fakeCtx((t) => (t === 'ラ' ? 24 : 26), () => 200)), true)
  // Same width (a Japanese glyph and some fonts' box are both one em) but a different drawing: a face.
  const face = fakeCtx(() => 26, (t) => (t === '￿' ? 90 : 255))
  assert.equal(hasCjkFace(face), true)
  const atlas = paintKanbanAtlas(face)
  assert.ok(atlas && atlas.length === KANBAN_ATLAS.width * KANBAN_ATLAS.height)
  // And the shader's switch is the atlas: none, and the uniform is 0 (the route of ?kanbantext=off).
  assert.match(SHADER, /FACADE_KANBAN_TEXT_UNIFORM = \{ value: KANBAN_ATLAS_TEXTURE \? 1 : 0 \}/)
})

test('縦書き en columnas (ー girado), 横書き en paneles; las celdas caben en el atlas', () => {
  const L = kanbanLayout()
  assert.ok(L.cells.length <= KANBAN_ATLAS.cols * KANBAN_ATLAS.rows, `${L.cells.length} celdas`)
  const ramen = KANBAN_WORDS.indexOf('ラーメン')
  const bar = (w: number, k: number, table: number[]) => L.cells[table[w * KANBAN_WORD_MAX + k]]
  assert.deepEqual(bar(ramen, 1, L.h), ['ー', false], '横書き: ー tal cual')
  assert.deepEqual(bar(ramen, 1, L.v), ['ー', true], '縦書き: ー girado 90°')
  // Every other character is the same cell in both directions.
  for (let w = 0; w < KANBAN_WORDS.length; w++) {
    for (let k = 0; k < KANBAN_WORD_MAX; k++) {
      const h = L.h[w * KANBAN_WORD_MAX + k]
      const v = L.v[w * KANBAN_WORD_MAX + k]
      if (h < 0) assert.equal(v, -1)
      else if (L.cells[h][0] !== 'ー') assert.equal(h, v)
    }
  }
  // Columns (taller than wide) read KAN_V top to bottom; band panels (wider) read KAN_H left to right.
  assert.match(SHADER, /tCell = yy >= 0\.0 && tj >= 0\.0 && tj < KAN_LEN\[tw\] \? KAN_V\[/)
  assert.match(SHADER, /float tj = cChars - 1\.0 - floor\(yy\)/)
  assert.match(SHADER, /\? KAN_H\[tw \* \$\{KANBAN_WORD_MAX\} \+ int\(tj\)\] : -1;/)
  // The panel line of words fits its band (0.14-0.86 of the storey).
  const y0 = Number(/const KANBAN_BAND_Y0 = ([\d.]+)/.exec(SHADER)![1])
  assert.ok(y0 > 0 && KANBAN_BAND_LINE_TEXT <= 1 - 2 * y0, `${KANBAN_BAND_LINE_TEXT} en una banda desde ${y0}`)
})

test('sin espejo: el vértice sabe si la instancia refleja su cara y el texto invierte su u', () => {
  // vFacMirror is −1 exactly when the instance's transform turns the face's u against cross(up, N).
  assert.match(SHADER, /vFacMirror = dot\(cross\(fvI\[0\], fvI\[1\]\), fvI\[2\]\) \* determinant\(mat3\(modelMatrix\)\) < 0\.0 \? -1\.0 : 1\.0;/)
  // The rule is the sign of the determinant: run it on matrices against the face-frame reading it replaced.
  const det = (m: number[]) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6])
  // Rotations keep +1, a mirror flips to −1, for all four side faces.
  const faces = [
    { T: [0, 0, -1], N: [1, 0, 0] },
    { T: [0, 0, 1], N: [-1, 0, 0] },
    { T: [1, 0, 0], N: [0, 0, 1] },
    { T: [-1, 0, 0], N: [0, 0, -1] },
  ]
  const mul = (m: number[], v: number[]) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
  const sign = (m: number[], f: (typeof faces)[number]) => {
    const t = mul(m, f.T)
    const n = mul(m, f.N)
    const c = [n[2], 0, -n[0]] // cross((0,1,0), n)
    return c[0] * t[0] + c[2] * t[2] < 0 ? -1 : 1
  }
  for (let a = 0; a < 6.3; a += 0.7) {
    const c = Math.cos(a), s = Math.sin(a)
    const rot = [c, 0, s, 0, 1, 0, -s, 0, c]
    const mirror = [-c, 0, s, 0, 1, 0, s, 0, c]
    for (const f of faces) {
      assert.equal(sign(rot, f), 1)
      assert.equal(sign(mirror, f), -1)
      assert.equal(Math.sign(det(rot)), sign(rot, f))
      assert.equal(Math.sign(det(mirror)), sign(mirror, f))
    }
  }
  // …and both writings use it.
  assert.match(SHADER, /if \(vFacMirror < 0\.0\) tq\.x = 1\.0 - tq\.x;/)
  assert.match(SHADER, /float tj = \(vFacMirror < 0\.0 \? nChars - 1\.0 - xi : xi\)/)
})

test('8 px de dispositivo: por debajo, ninguna palabra (la tinta vuelve a la de hoy y se pliega)', () => {
  assert.equal(KANBAN_TEXT_PX, 8)
  // tMix is 0 at and under 8 px of character cell (cellU over the device-pixel footprint), full by 10.
  assert.match(SHADER, /smoothstep\(tPx, tPx \+ 2\.0, cellU \/ pxU\)/)
  // tPx is the word's own (KAN_PX): never under 8, and 12 for a word with a dense kanji (review: 薬, 酒, 居酒屋 were blocks at 8-10 px).
  assert.equal(KANBAN_TEXT_PX_DENSE, 12)
  for (const w of KANBAN_WORDS) assert.ok(kanbanWordPx(w) >= KANBAN_TEXT_PX, w)
  for (const w of ['薬', '酒', '居酒屋', '焼肉', '寿司', '珈琲']) assert.equal(kanbanWordPx(w), KANBAN_TEXT_PX_DENSE, w)
  for (const w of ['本', '花', 'そば', 'ラーメン', 'カラオケ', 'ホテル', 'うどん']) assert.equal(kanbanWordPx(w), KANBAN_TEXT_PX, w)
  assert.match(kanbanTextGlsl(), new RegExp(`const float KAN_PX\\[${KANBAN_WORDS.length}\\] = float\\[${KANBAN_WORDS.length}\\]\\(${KANBAN_WORDS.map((w) => kanbanWordPx(w).toFixed(1)).join(', ').replace(/\./g, '\\.')}\\);`))
  // Both writings take their word's.
  assert.equal((SHADER.match(/tPx = KAN_PX\[tw\];/g) ?? []).length, 2)
  assert.match(SHADER, /float pxU = max\(px, py\) \/ \$\{f5\(FILTER_PX\)\};/)
  // Below, the pseudo-glyph of today with its own 2 px fold is what is left.
  assert.match(SHADER, /ink = mix\(ink, tInk \* lineM, tMix\);/)
})

test('anti-tofu con cajas hexadecimales (Firefox): ラ y U+FFFF, dos cajas DISTINTAS de la misma anchura, no son una cara', () => {
  // Each missing glyph is a framed box with its code inside: the frame is the same, the digits differ.
  const C = KANBAN_ATLAS.cell
  const W = KANBAN_ATLAS.width
  const px = new Uint8ClampedArray(W * KANBAN_ATLAS.height * 4)
  const set = (x: number, y: number, v: number) => px.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 4)
  const ctx: GlyphContext = {
    font: '', fillStyle: '#000', textAlign: 'center', textBaseline: 'middle',
    measureText: () => ({ width: 26 }),
    fillRect(x, y, w, h) { const v = ctx.fillStyle === '#fff' ? 255 : 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, v) },
    fillText(t) {
      for (let k = 4; k < C - 4; k++) { set(k, 4, 255); set(k, C - 5, 255); set(4, k, 255); set(C - 5, k, 255) }
      // The "digits": a different dot pattern per code point.
      const code = t.codePointAt(0)!
      for (let b = 0; b < 16; b++) if ((code >> b) & 1) set(8 + (b % 4) * 4, 8 + Math.floor(b / 4) * 4, 255)
    },
    save() {}, restore() {}, translate() {}, rotate() {},
    getImageData: (x, y, w, h) => { const out = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) out.set(px.subarray(((y + j) * W + x) * 4, ((y + j) * W + x + w) * 4), j * w * 4); return { data: out } },
  }
  assert.equal(hasCjkFace(ctx), false)
  assert.equal(paintKanbanAtlas(ctx), null)
  // The box test itself: a frame is a box; one dot, or ラ's open strokes, are not.
  const img = (draw: (s: (x: number, y: number) => void) => void) => { const d = new Uint8ClampedArray(C * C * 4); draw((x, y) => d.fill(255, (y * C + x) * 4, (y * C + x) * 4 + 4)); return d }
  assert.equal(looksLikeBox(img((s) => { for (let k = 4; k < 28; k++) { s(k, 4); s(k, 27); s(4, k); s(27, k) } }), C), true)
  assert.equal(looksLikeBox(img((s) => s(16, 16)), C), false)
  assert.equal(looksLikeBox(img((s) => { for (let k = 8; k < 24; k++) { s(k, 6); s(k, 12); s(22, 12 + (k - 8)) } }), C), false)
})

test('un mismo edificio no repite la palabra de un panel en el de al lado (paso de cinco sobre dieciséis)', () => {
  // kanWord in JS, exactly as emitted (the fit lists the GLSL tables carry).
  const fits = kanbanFits()
  const L = kanbanLayout()
  const kanWord = (h: number, maxLen: number, slot: number) => {
    const m = Math.min(Math.max(Math.trunc(maxLen), 1), KANBAN_WORD_MAX) - 1
    return fits[m][(h + slot * KANBAN_SLOT_STEP) % fits[m].length]
  }
  let pairs = 0
  for (let h = 0; h < 4000; h += 7) for (const maxLen of [0, 1, 2, 3, 4, 6]) for (let slot = 0; slot < 6; slot++) {
    const w = kanWord(h, maxLen, slot)
    assert.ok(L.len[w] <= Math.max(1, maxLen), 'cabe')
    assert.notEqual(w, kanWord(h, maxLen, slot + 1), `h ${h}, ${maxLen} caracteres, panel ${slot}`)
    pairs++
  }
  assert.ok(pairs > 1000)
})
