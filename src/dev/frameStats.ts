// ————————————————————————————————————————————————————————————————
// Pixel statistics for the capture harness — the arithmetic only.
//
// The release candidate is judged against numeric gates ("windscreen pixels
// with luma ≥ 110: ≥ 55 %", "ground deviation ≥ 12, and ≥ 6 after an 8×
// reduction"). Until now those numbers came from four people's private
// scripts run over 40 KB JPEGs, and JPEG block noise moves a standard
// deviation by more than some of the gates are wide. This is the one shared
// definition, fed with the drawing buffer itself.
//
// Everything here is plain arithmetic over an RGBA byte array, with no DOM
// and no GL, so the definitions have tests (test/frameStats.test.ts). Reading
// the pixels and deciding where the rectangles are is captureHarness.ts.
//
// Conventions, all taken from the scripts this replaces:
//  · luma is Rec.709 over the 8-bit sRGB values AS DISPLAYED (not linearised)
//  · saturation and hue are HSV
//  · a pixel only has a hue worth counting above s 0.18 and v 0.15
// ————————————————————————————————————————————————————————————————

/** Luma at or above this reads as lit. */
export const BRIGHT_LUMA = 110
/** Luma below this reads as dark. */
export const DARK_LUMA = 60
/** All three channels at or above this: the pixel has burnt out to white. */
export const BURNT_LEVEL = 245
/** Any one channel at or above this: clipped (a saturated blue sky does this without being burnt). */
export const CLIP_LEVEL = 250
/** Side of the reduction and of the information blocks. */
export const BLOCK = 8
/** A block whose own luma deviation reaches this carries something to look at. */
export const BLOCK_INFO_SD = 6
/** Below these a pixel is a grey, and its hue is noise. */
const HUE_MIN_SAT = 0.18
const HUE_MIN_VAL = 0.15

export interface RectStats {
  /** Samples measured, after the reduction to CSS pixels. */
  n: number
  /** Their grid. */
  width: number
  height: number
  /** Mean Rec.709 luma, 0..255. */
  luma: number
  /** Standard deviation of luma. */
  sd: number
  /** Standard deviation after reducing the rectangle 8× — what survives at a glance, with the texture grain averaged out. */
  sd8: number
  /** Mean colour, 0..255 per channel. */
  rgb: [number, number, number]
  /** Mean HSV saturation, 0..1. */
  sat: number
  /** % of samples with luma ≥ 110. */
  pctBright: number
  /** % of samples with luma < 60. */
  pctDark: number
  /** % of samples with all three channels ≥ 245. */
  pctBurnt: number
  /** % of samples with any channel ≥ 250. */
  pctClip: number
  /** % of samples that are a warm hue (reds through yellows) with real saturation. */
  pctWarm: number
  /** % of samples that are a cool hue (cyans through blues) with real saturation. */
  pctCool: number
  /** % of samples per 30° hue bucket (0 = red, 4 = green, 8 = blue), greys excluded — for any other definition of warm and cool. */
  hue12: number[]
  /** % of 8×8 blocks whose own luma deviation is ≥ 6: how much of the rectangle shows something. */
  pctInfoBlocks: number
}

/** Rec.709 luma of 8-bit sRGB values. */
export function luma709(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Box-reduces an RGBA rectangle by `cell` on each axis and returns the three
 * channels as floats. `cell` is the renderer's pixel ratio rounded: the gates
 * were written against screenshots in CSS pixels, and a deviation measured on
 * a 2× buffer is a different number from the same picture measured at 1×.
 * Partial cells at the right and top edges are dropped.
 */
export function reduceRgb(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  cell: number,
): { width: number; height: number; r: Float32Array; g: Float32Array; b: Float32Array } {
  const c = Math.max(1, Math.floor(cell))
  const w = Math.floor(width / c)
  const h = Math.floor(height / c)
  const r = new Float32Array(w * h)
  const g = new Float32Array(w * h)
  const b = new Float32Array(w * h)
  const inv = 1 / (c * c)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      for (let j = 0; j < c; j++) {
        let i = ((y * c + j) * width + x * c) * 4
        for (let k = 0; k < c; k++, i += 4) {
          sr += pixels[i]
          sg += pixels[i + 1]
          sb += pixels[i + 2]
        }
      }
      const o = y * w + x
      r[o] = sr * inv
      g[o] = sg * inv
      b[o] = sb * inv
    }
  }
  return { width: w, height: h, r, g, b }
}

/** The luma plane of a rectangle, reduced to CSS pixels — what two frames are compared on. */
export function lumaGrid(pixels: ArrayLike<number>, width: number, height: number, cell = 1): Float32Array {
  const red = reduceRgb(pixels, width, height, cell)
  const out = new Float32Array(red.width * red.height)
  for (let i = 0; i < out.length; i++) out[i] = luma709(red.r[i], red.g[i], red.b[i])
  return out
}

/** Mean absolute luma difference between two planes of the same size; null if they are not. */
export function meanAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number | null {
  if (a.length !== b.length || a.length === 0) return null
  let s = 0
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i])
  return s / a.length
}

const round = (v: number, digits: number) => {
  const k = 10 ** digits
  return Math.round(v * k) / k
}

/**
 * Every statistic the gates quote, for one rectangle of RGBA bytes.
 * Row order does not matter to any of them, so the bottom-up rows
 * `gl.readPixels` hands back are used as they come.
 */
export function rectStats(pixels: ArrayLike<number>, width: number, height: number, cell = 1): RectStats | null {
  const red = reduceRgb(pixels, width, height, cell)
  const w = red.width
  const h = red.height
  const n = w * h
  if (n === 0) return null

  const lum = new Float32Array(n)
  let sr = 0
  let sg = 0
  let sb = 0
  let sl = 0
  let sl2 = 0
  let ssat = 0
  let bright = 0
  let dark = 0
  let burnt = 0
  let clip = 0
  const hue = new Array<number>(12).fill(0)
  for (let i = 0; i < n; i++) {
    const r = red.r[i]
    const g = red.g[i]
    const b = red.b[i]
    const l = luma709(r, g, b)
    lum[i] = l
    sr += r
    sg += g
    sb += b
    sl += l
    sl2 += l * l
    if (l >= BRIGHT_LUMA) bright++
    if (l < DARK_LUMA) dark++
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    if (min >= BURNT_LEVEL) burnt++
    if (max >= CLIP_LEVEL) clip++
    const sat = max > 0 ? (max - min) / max : 0
    ssat += sat
    if (sat > HUE_MIN_SAT && max / 255 > HUE_MIN_VAL) {
      const d = max - min
      let hh = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
      if (hh < 0) hh += 6
      // hh is 0..6 across the wheel; two buckets per sextant.
      hue[Math.min(11, Math.floor(hh * 2))]++
    }
  }
  const mean = sl / n
  const sd = Math.sqrt(Math.max(0, sl2 / n - mean * mean))

  // The 8× reduction and the block census share one pass over whole blocks.
  const bw = Math.floor(w / BLOCK)
  const bh = Math.floor(h / BLOCK)
  let sd8 = 0
  let info = 0
  if (bw > 0 && bh > 0) {
    let bs = 0
    let bs2 = 0
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        let s = 0
        let s2 = 0
        for (let j = 0; j < BLOCK; j++) {
          let i = (by * BLOCK + j) * w + bx * BLOCK
          for (let k = 0; k < BLOCK; k++, i++) {
            s += lum[i]
            s2 += lum[i] * lum[i]
          }
        }
        const m = s / (BLOCK * BLOCK)
        if (Math.sqrt(Math.max(0, s2 / (BLOCK * BLOCK) - m * m)) >= BLOCK_INFO_SD) info++
        bs += m
        bs2 += m * m
      }
    }
    const blocks = bw * bh
    const bm = bs / blocks
    sd8 = Math.sqrt(Math.max(0, bs2 / blocks - bm * bm))
    info = (100 * info) / blocks
  }

  const pct = (c: number) => round((100 * c) / n, 2)
  // Warm: magenta-reds round to yellow (330°..75°). Cool: cyan to blue-violet
  // (165°..285°). Greens and purples are neither — a spring lawn must not
  // count as a "cool" for the dusk gate.
  const warm = hue[11] + hue[0] + hue[1] + hue[2] * 0.5
  const cool = hue[5] * 0.5 + hue[6] + hue[7] + hue[8] + hue[9] * 0.5
  return {
    n,
    width: w,
    height: h,
    luma: round(mean, 2),
    sd: round(sd, 2),
    sd8: round(sd8, 2),
    rgb: [round(sr / n, 1), round(sg / n, 1), round(sb / n, 1)],
    sat: round(ssat / n, 3),
    pctBright: pct(bright),
    pctDark: pct(dark),
    pctBurnt: pct(burnt),
    pctClip: pct(clip),
    pctWarm: pct(warm),
    pctCool: pct(cool),
    hue12: hue.map(pct),
    pctInfoBlocks: round(info, 1),
  }
}

// ——— Where a rectangle is ———

/** A box in normalised device coordinates: x and y in -1..1, y UP. */
export interface NdcBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

/**
 * How a rectangle's four numbers are read.
 *  · 'windscreen' — 0..1 across the glass as `CabInterior.windscreenNdc()`
 *    reports it, (0,0) at its bottom-left. The default in the cab, because
 *    the gates must hold under both framings and a rectangle in pixels would
 *    be measuring a different piece of world after the lens changes. Values
 *    outside 0..1 are allowed: y from -10 to 0 is "the desk below the glass".
 *  · 'ndc' — absolute, -1..1, y up. The default in the outside cameras.
 *  · 'screen' — 0..1 with (0,0) at the TOP-left, the way a screenshot is
 *    measured; for carrying over the pixel boxes of the old captures.
 */
export type RectSpace = 'windscreen' | 'ndc' | 'screen'

export interface RectSpec {
  name?: string
  x0: number
  y0: number
  x1: number
  y1: number
  space?: RectSpace
}

/** Resolves a rectangle to NDC, clamped to the screen. Null when 'windscreen' is asked for and there is no glass in view. */
export function rectToNdc(rect: RectSpec, fallbackSpace: RectSpace, windscreen: NdcBox | null): NdcBox | null {
  const space = rect.space ?? fallbackSpace
  let x0 = rect.x0
  let y0 = rect.y0
  let x1 = rect.x1
  let y1 = rect.y1
  if (space === 'windscreen') {
    if (!windscreen) return null
    const w = windscreen.x1 - windscreen.x0
    const h = windscreen.y1 - windscreen.y0
    x0 = windscreen.x0 + x0 * w
    x1 = windscreen.x0 + x1 * w
    y0 = windscreen.y0 + y0 * h
    y1 = windscreen.y0 + y1 * h
  } else if (space === 'screen') {
    x0 = x0 * 2 - 1
    x1 = x1 * 2 - 1
    y0 = 1 - y0 * 2
    y1 = 1 - y1 * 2
  }
  const clamp = (v: number) => Math.min(1, Math.max(-1, v))
  return {
    x0: clamp(Math.min(x0, x1)),
    y0: clamp(Math.min(y0, y1)),
    x1: clamp(Math.max(x0, x1)),
    y1: clamp(Math.max(y0, y1)),
  }
}

/** NDC box → whole pixels of a drawing buffer, origin bottom-left as `readPixels` wants it. Zero-sized when the box is off-screen. */
export function ndcToBuffer(box: NdcBox, bufferWidth: number, bufferHeight: number): { x: number; y: number; w: number; h: number } {
  const x = Math.round(((box.x0 + 1) / 2) * bufferWidth)
  const y = Math.round(((box.y0 + 1) / 2) * bufferHeight)
  const x1 = Math.round(((box.x1 + 1) / 2) * bufferWidth)
  const y1 = Math.round(((box.y1 + 1) / 2) * bufferHeight)
  return { x, y, w: Math.max(0, x1 - x), h: Math.max(0, y1 - y) }
}
