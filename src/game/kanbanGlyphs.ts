import * as THREE from 'three'
import { JA_FONT_STACK } from './signage.ts'

// ————————————————————————————————————————————————————————————————
// D5-2 · Signs with letters (`?kanbantext=off` gives back today's plain
// panels; `?kanban=off` still removes every sign).
//
// The blind judges on today's signs: «rectángulos planos sin letras». Until
// now a 看板 carried pseudo-characters — one block or two bars per cell, by
// rule, so nothing could read as a broken kanji. This puts real words on
// them, on four conditions the panel set:
//
// · a CLOSED list of generic trade words (KANBAN_WORDS, signed by Haruto):
//   no proper names, no brands, nothing that looks like one — and never free
//   text: the shader can only index this list;
// · the Japanese face of the station boards (signage.ts JA_FONT_STACK,
//   imported, never redeclared) shaped with lang="ja", so a phone without a
//   Japanese UI does not fall to the Chinese glyphs of 薬 or 酒; and with no
//   CJK face at all (ラ measures like U+FFFF, a tofu box) there is NO atlas
//   and the panels stay as today;
// · a word only shows where its character cell is ≥ KANBAN_TEXT_PX device
//   pixels; below that the ink folds back into today's pseudo-glyphs and
//   their mean, so no far smudge reads as a broken kanji;
// · columns (taller than wide) are 縦書き, read top to bottom, with ー turned
//   90° as makeNeonSignTexture does; panels (wider) are 横書き, left to
//   right; and a mirrored instance flips its u, so no word is ever in mirror.
//
// The atlas is artwork: drawn once, the same everywhere, no die at all. One
// R8 texture of KANBAN_ATLAS.width × height with mips (≈ 85 KiB).
// ————————————————————————————————————————————————————————————————

/** The closed list: generic trades of a Japanese street (Haruto signs it). Never free text, never a name or a brand. */
export const KANBAN_WORDS = Object.freeze([
  'ラーメン',
  'カラオケ',
  '居酒屋',
  '薬',
  'ホテル',
  '喫茶',
  '寿司',
  '焼肉',
  '本',
  '酒',
  'そば',
  '理容',
  '定食',
  'うどん',
  '珈琲',
  '花',
] as const)

/** Longest word, in characters (the shader's table is this wide per word). */
export const KANBAN_WORD_MAX = 4
/** The atlas: square character cells of `cell` px, `cols` × `rows`. */
export const KANBAN_ATLAS = Object.freeze({ cell: 32, cols: 32, rows: 2, width: 1024, height: 64, fontPx: 26 })
/**
 * A panel's line of words, as a share of its storey (today's pseudo-glyphs
 * use KANBAN_BAND_LINE, 0.4): a 2.1 u character reaches 8 px about 100 u
 * down the street at 800×370, where 1.36 u stopped at 60. Inside the band
 * (0.14-0.86 of the storey).
 */
export const KANBAN_BAND_LINE_TEXT = 0.62
/** A word shows only where one character cell is at least this many device pixels (Lena: ≥ 8); it is fully in by KANBAN_TEXT_PX + 2. */
export const KANBAN_TEXT_PX = 8
/**
 * …and a word of DENSE characters waits longer: at 8-10 px 薬, 酒 or 居酒屋
 * were white blocks with no stroke to read (review, Haruto and Lena's «kanji
 * roto»). A word with any character of more than ~8 strokes shows from
 * KANBAN_TEXT_PX_DENSE; kana and the light kanji (本, 花) from KANBAN_TEXT_PX.
 */
export const KANBAN_TEXT_PX_DENSE = 12
const LIGHT_CHARS = new Set([...'本花'])
/** The cell size a word needs (device px): dense if any of its characters is a kanji not in the light set. */
export function kanbanWordPx(word: string): number {
  return [...word].some((ch) => /[一-鿿]/.test(ch) && !LIGHT_CHARS.has(ch)) ? KANBAN_TEXT_PX_DENSE : KANBAN_TEXT_PX
}

/** Where each character of each word sits in the atlas: horizontal and vertical (ー turned) cell per slot, −1 = none. */
export interface KanbanLayout {
  /** KANBAN_WORDS.length × KANBAN_WORD_MAX cells for 横書き. */
  h: number[]
  /** The same for 縦書き (ー turned 90°, its own cell). */
  v: number[]
  len: number[]
  /** The characters to draw, cell by cell: [char, turned]. */
  cells: [string, boolean][]
  /** Indices of the one-character words (what a panel too short for its word falls back to). */
  short: number[]
}

export function kanbanLayout(): KanbanLayout {
  const cells: [string, boolean][] = []
  const at = new Map<string, number>()
  const cellOf = (ch: string, turned: boolean) => {
    const key = (turned ? '|' : '') + ch
    let i = at.get(key)
    if (i === undefined) {
      i = cells.length
      cells.push([ch, turned])
      at.set(key, i)
    }
    return i
  }
  const h: number[] = []
  const v: number[] = []
  const len: number[] = []
  for (const word of KANBAN_WORDS) {
    const chars = [...word]
    len.push(chars.length)
    for (let k = 0; k < KANBAN_WORD_MAX; k++) {
      const ch = chars[k]
      h.push(ch === undefined ? -1 : cellOf(ch, false))
      v.push(ch === undefined ? -1 : cellOf(ch, ch === 'ー'))
    }
  }
  const short = len.map((n, i) => (n === 1 ? i : -1)).filter((i) => i >= 0)
  return { h, v, len, cells, short }
}

/** The bits of a 2D context the atlas needs (a fake one in the tests). */
export interface GlyphContext {
  font: string
  fillStyle: string | CanvasGradient | CanvasPattern
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  measureText(text: string): { width: number }
  fillRect(x: number, y: number, w: number, h: number): void
  fillText(text: string, x: number, y: number): void
  save(): void
  restore(): void
  translate(x: number, y: number): void
  rotate(a: number): void
  getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> }
}

/** The face every glyph is drawn in: the station boards' Japanese stack. */
export const KANBAN_FONT = `700 ${KANBAN_ATLAS.fontPx}px ${JA_FONT_STACK}`

/**
 * Does this glyph bitmap look like a missing-glyph BOX? Its ink's bounding
 * box (at least 6 px a side) has all four edges inked along most of their
 * length — a tofu, a LastResort cell, a hex box. ラ has no such frame.
 */
export function looksLikeBox(data: ArrayLike<number>, size: number): boolean {
  let x0 = size, y0 = size, x1 = -1, y1 = -1
  const ink = (x: number, y: number) => data[(y * size + x) * 4] > 127
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (ink(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  if (x1 - x0 < 5 || y1 - y0 < 5) return false
  const share = (n: number, f: (k: number) => boolean) => { let c = 0; for (let k = 0; k < n; k++) if (f(k)) c++; return c / n }
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  // An edge counts if the line or its neighbour inside is inked (antialiasing splits a 1 px line in two).
  const col = (x: number, xi: number) => share(h, (k) => ink(x, y0 + k) || ink(xi, y0 + k))
  const row = (y: number, yi: number) => share(w, (k) => ink(x0 + k, y) || ink(x0 + k, yi))
  return col(x0, x0 + 1) > 0.7 && col(x1, x1 - 1) > 0.7 && row(y0, y0 + 1) > 0.7 && row(y1, y1 - 1) > 0.7
}

/**
 * No Japanese face: ラ is drawn as a missing glyph. The acta's test is the
 * width, and it is kept: a different width from U+FFFF proves a face. The
 * SAME width does not prove its absence, though: a Japanese glyph is one em
 * wide, and so is the box of some fonts (macOS: ラ and U+FFFF both 26 px at
 * 26 px, with Hiragino present). So equal widths are settled by the pixels —
 * ラ must draw differently from U+FFFF AND must not itself be a box: a
 * browser that draws each missing glyph as a box with its code in hex
 * (Firefox) draws ラ and U+FFFF as two DIFFERENT boxes of the same width,
 * and the bitmaps alone would have taken that for a face (review).
 */
export function hasCjkFace(ctx: Pick<GlyphContext, 'font' | 'measureText' | 'fillStyle' | 'fillRect' | 'fillText' | 'textAlign' | 'textBaseline' | 'getImageData'>): boolean {
  ctx.font = KANBAN_FONT
  if (Math.abs(ctx.measureText('ラ').width - ctx.measureText('\uffff').width) > 0.01) return true
  const C = KANBAN_ATLAS.cell
  const draw = (ch: string) => {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, C, C)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(ch, C / 2, C / 2)
    return Array.from(ctx.getImageData(0, 0, C, C).data)
  }
  const a = draw('ラ')
  if (looksLikeBox(a, C)) return false
  const b = draw('\uffff')
  return a.some((v, i) => v !== b[i])
}

/**
 * Paints the atlas into `ctx` (KANBAN_ATLAS.width × height, white on black)
 * and returns the R8 coverage, rows bottom-up as GL samples them; null when
 * there is no Japanese face (the panels then stay as today).
 */
export function paintKanbanAtlas(ctx: GlyphContext, layout = kanbanLayout()): Uint8Array | null {
  if (!hasCjkFace(ctx)) return null
  const A = KANBAN_ATLAS
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, A.width, A.height)
  ctx.fillStyle = '#fff'
  ctx.font = KANBAN_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  layout.cells.forEach(([ch, turned], i) => {
    const x = (i % A.cols) * A.cell + A.cell / 2
    const y = Math.floor(i / A.cols) * A.cell + A.cell / 2
    if (turned) {
      // 縦書き: the long-vowel mark turns 90° — stacked upright it reads as the kanji 一.
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.PI / 2)
      ctx.fillText(ch, 0, 0)
      ctx.restore()
    } else {
      ctx.fillText(ch, x, y)
    }
  })
  const img = ctx.getImageData(0, 0, A.width, A.height).data
  const out = new Uint8Array(A.width * A.height)
  for (let y = 0; y < A.height; y++) {
    const gy = A.height - 1 - y
    for (let x = 0; x < A.width; x++) out[gy * A.width + x] = img[(y * A.width + x) * 4]
  }
  return out
}

let atlas: THREE.DataTexture | null | undefined
/**
 * The shared atlas texture (browser only), or null: no DOM, no Japanese
 * face, or `enabled` false (the fuse). Made once.
 */
export function kanbanAtlasTexture(enabled: boolean): THREE.DataTexture | null {
  if (!enabled || typeof document === 'undefined') return null
  if (atlas !== undefined) return atlas
  const canvas = document.createElement('canvas')
  canvas.width = KANBAN_ATLAS.width
  canvas.height = KANBAN_ATLAS.height
  // The language the glyphs are shaped in (Han unification): the canvas's, and the context's where the browser has it.
  canvas.lang = 'ja'
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return (atlas = null)
  if ('lang' in ctx) (ctx as { lang: string }).lang = 'ja'
  const data = paintKanbanAtlas(ctx as unknown as GlyphContext)
  if (!data) {
    console.info('[kanban] sin fuente japonesa: los rótulos quedan lisos (ruta de ?kanbantext=off)')
    return (atlas = null)
  }
  const tex = new THREE.DataTexture(data, KANBAN_ATLAS.width, KANBAN_ATLAS.height, THREE.RedFormat, THREE.UnsignedByteType)
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.name = 'kanban-glyphs'
  tex.needsUpdate = true
  return (atlas = tex)
}

/** The words that fit a slot of 1…KANBAN_WORD_MAX characters, in list order (KAN_FIT rows). */
export function kanbanFits(layout = kanbanLayout()): number[][] {
  return Array.from({ length: KANBAN_WORD_MAX }, (_, m) => layout.len.map((n, w) => (n <= m + 1 ? w : -1)).filter((w) => w >= 0))
}

/** Steps between neighbouring panels in a row's list of fitting words (it shares no factor with any list's length: neighbours never repeat). */
export const KANBAN_SLOT_STEP = 5

/**
 * The word tables AS GLSL constants, from kanbanLayout(): KAN_H / KAN_V
 * (cell per word slot, −1 none), KAN_LEN, KAN_PX (the cell a word needs),
 * KAN_FIT / KAN_FITN (the words that fit 1-4 characters); and
 * `kanWord(h, maxLen, slot)`: the `slot`-th panel of a row whose hash is
 * `h` takes word (h + slot·5) of the list that fits it. 5 shares no factor
 * with any list's length, so two panels side by side never carry the same
 * word (review: «本 本 本» on one building) — and no loop.
 */
export function kanbanTextGlsl(layout = kanbanLayout()): string {
  const n = KANBAN_WORDS.length
  const ints = (a: number[]) => a.map((x) => String(x)).join(', ')
  const fits = kanbanFits(layout)
  for (const f of fits) if (f.length % KANBAN_SLOT_STEP === 0 || f.length < 2) throw new Error(`kanban: ${f.length} palabras caben y el paso es ${KANBAN_SLOT_STEP}`)
  const fitTable = fits.flatMap((f) => [...f, ...Array(n - f.length).fill(0)])
  return `
const int KAN_H[${n * KANBAN_WORD_MAX}] = int[${n * KANBAN_WORD_MAX}](${ints(layout.h)});
const int KAN_V[${n * KANBAN_WORD_MAX}] = int[${n * KANBAN_WORD_MAX}](${ints(layout.v)});
const float KAN_LEN[${n}] = float[${n}](${layout.len.map((x) => x.toFixed(1)).join(', ')});
const float KAN_PX[${n}] = float[${n}](${KANBAN_WORDS.map((w) => kanbanWordPx(w).toFixed(1)).join(', ')});
const int KAN_FIT[${KANBAN_WORD_MAX * n}] = int[${KANBAN_WORD_MAX * n}](${ints(fitTable)});
const uint KAN_FITN[${KANBAN_WORD_MAX}] = uint[${KANBAN_WORD_MAX}](${fits.map((f) => `${f.length}u`).join(', ')});
int kanWord(uint h, float maxLen, uint slot) {
  int m = int(clamp(maxLen, 1.0, ${KANBAN_WORD_MAX}.0)) - 1;
  return KAN_FIT[m * ${n} + int((h + slot * ${KANBAN_SLOT_STEP}u) % KAN_FITN[m])];
}
`
}
