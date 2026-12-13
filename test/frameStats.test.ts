import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BLOCK,
  lumaGrid,
  luma709,
  meanAbsDiff,
  ndcToBuffer,
  rectStats,
  rectToNdc,
  reduceRgb,
  type NdcBox,
} from '../src/dev/frameStats.ts'

// ————————————————————————————————————————————————————————————————
// The release candidate is passed or failed on these numbers, so each one is
// pinned against an image small enough to work out by hand. A statistic that
// drifts is worse than none: it would move a gate without anyone touching the
// picture.
// ————————————————————————————————————————————————————————————————

/** An RGBA buffer from a per-pixel colour function. */
function image(width: number, height: number, at: (x: number, y: number) => [number, number, number]): Uint8Array {
  const out = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = at(x, y)
      out.set([r, g, b, 255], (y * width + x) * 4)
    }
  }
  return out
}

const flat = (w: number, h: number, c: [number, number, number]) => image(w, h, () => c)

test('la luma es Rec.709 sobre los valores de 8 bits tal como se ven', () => {
  assert.ok(Math.abs(luma709(255, 255, 255) - 255) < 1e-9, 'los tres pesos suman 1')
  assert.ok(Math.abs(luma709(255, 0, 0) - 54.213) < 1e-9)
  assert.ok(Math.abs(luma709(0, 255, 0) - 182.376) < 1e-9)
  assert.ok(Math.abs(luma709(0, 0, 255) - 18.411) < 1e-9)
})

test('un rectángulo plano: media exacta, desviación cero, ningún bloque con información', () => {
  // The olive the diagnosis found between the sleepers.
  const s = rectStats(flat(32, 16, [85, 87, 61]), 32, 16)!
  assert.equal(s.n, 32 * 16)
  assert.deepEqual(s.rgb, [85, 87, 61])
  assert.ok(Math.abs(s.luma - luma709(85, 87, 61)) < 0.01)
  assert.equal(s.sd, 0)
  assert.equal(s.sd8, 0)
  assert.equal(s.pctInfoBlocks, 0)
  assert.equal(s.pctBright, 0)
  assert.equal(s.pctDark, 0)
})

test('los umbrales de claro, oscuro, quemado y recortado caen donde dicen', () => {
  // Four vertical bands, 25 % each.
  const colours: [number, number, number][] = [
    [30, 30, 30], // dark
    [110, 110, 110], // exactly bright (≥ 110), not dark
    [245, 245, 245], // burnt (all ≥ 245), not clipped (none ≥ 250)
    [20, 40, 250], // clipped in one channel, NOT burnt, and dark in luma
  ]
  const s = rectStats(image(16, 8, (x) => colours[Math.floor(x / 4)]), 16, 8)!
  assert.equal(s.pctDark, 50)
  assert.equal(s.pctBright, 50)
  assert.equal(s.pctBurnt, 25)
  assert.equal(s.pctClip, 25)
  // 59.99 is dark and 60 is not: the gate is "< 60".
  assert.equal(rectStats(flat(8, 8, [60, 60, 60]), 8, 8)!.pctDark, 0)
  assert.equal(rectStats(flat(8, 8, [59, 59, 59]), 8, 8)!.pctDark, 100)
  assert.equal(rectStats(flat(8, 8, [109, 109, 109]), 8, 8)!.pctBright, 0)
  // A saturated blue sky clips without burning — the reason the two differ.
  const sky = rectStats(flat(8, 8, [120, 180, 252]), 8, 8)!
  assert.equal(sky.pctClip, 100)
  assert.equal(sky.pctBurnt, 0)
})

test('la desviación a 8× borra el grano y conserva la forma', () => {
  // A one-pixel checkerboard: all grain, no shape.
  const grain = rectStats(image(32, 32, (x, y) => ((x + y) % 2 ? [200, 200, 200] : [100, 100, 100])), 32, 32)!
  assert.equal(grain.sd, 50)
  assert.equal(grain.sd8, 0, 'cada bloque de 8×8 promedia lo mismo')
  assert.equal(grain.pctInfoBlocks, 100, 'pero dentro de cada bloque sí hay algo que mirar')
  // Two flat halves: all shape, no grain.
  const shape = rectStats(image(32, 32, (x) => (x < 16 ? [100, 100, 100] : [200, 200, 200])), 32, 32)!
  assert.equal(shape.sd, 50)
  assert.equal(shape.sd8, 50, 'la forma sobrevive a la reducción')
  assert.equal(shape.pctInfoBlocks, 0, 'y ningún bloque tiene detalle propio')
})

test('un rectángulo menor que un bloque no inventa una desviación a 8×', () => {
  const s = rectStats(image(BLOCK - 1, BLOCK - 1, (x) => [x * 30, 0, 0]), BLOCK - 1, BLOCK - 1)!
  assert.ok(s.sd > 0)
  assert.equal(s.sd8, 0)
  assert.equal(s.pctInfoBlocks, 0)
})

test('cálidos y fríos: el naranja es cálido, el azul es frío, el verde y el gris no son ninguno', () => {
  const one = (c: [number, number, number]) => rectStats(flat(8, 8, c), 8, 8)!
  assert.equal(one([240, 149, 92]).pctWarm, 100) // the sunset keyframe's horizon
  assert.equal(one([240, 149, 92]).pctCool, 0)
  assert.equal(one([58, 90, 168]).pctCool, 100) // its zenith
  assert.equal(one([58, 90, 168]).pctWarm, 0)
  const lawn = one([96, 128, 70])
  assert.equal(lawn.pctWarm + lawn.pctCool, 0)
  const grey = one([128, 128, 128])
  assert.equal(grey.pctWarm + grey.pctCool, 0)
  assert.equal(grey.sat, 0)
  // Each saturated pixel lands in exactly one 30° bucket.
  assert.equal(one([255, 0, 0]).hue12[0], 100)
  assert.equal(one([0, 255, 0]).hue12[4], 100)
  assert.equal(one([0, 0, 255]).hue12[8], 100)
  assert.equal(grey.hue12.reduce((a, b) => a + b, 0), 0)
})

test('la reducción a píxeles CSS hace que un búfer a 2× mida lo mismo que a 1×', () => {
  // The same picture rendered at twice the density: every CSS pixel is a 2×2
  // block of identical buffer pixels.
  const at = (x: number, y: number): [number, number, number] => [(x * 37) % 256, (y * 53) % 256, ((x + y) * 11) % 256]
  const one = rectStats(image(24, 16, at), 24, 16, 1)!
  const two = rectStats(image(48, 32, (x, y) => at(x >> 1, y >> 1)), 48, 32, 2)!
  assert.deepEqual(two, one)
  // And without the reduction it does NOT: that is the bug the reduction is for.
  const raw = rectStats(image(48, 32, (x, y) => at(x >> 1, y >> 1)), 48, 32, 1)!
  assert.notEqual(raw.n, one.n)
  // Partial cells at the edge are dropped, not padded.
  assert.equal(reduceRgb(new Uint8Array(5 * 5 * 4), 5, 5, 2).width, 2)
})

test('la diferencia entre fotogramas es la media del |Δluma|, y exige el mismo tamaño', () => {
  const a = lumaGrid(flat(8, 8, [100, 100, 100]), 8, 8)
  const b = lumaGrid(flat(8, 8, [103, 103, 103]), 8, 8)
  assert.ok(Math.abs(meanAbsDiff(a, b)! - 3) < 1e-4)
  assert.equal(meanAbsDiff(a, a), 0)
  assert.equal(meanAbsDiff(a, lumaGrid(flat(4, 4, [0, 0, 0]), 4, 4)), null)
})

// ——— Where a rectangle is ———

const GLASS: NdcBox = { x0: -0.5, y0: -0.2, x1: 0.5, y1: 0.6 }

/** Same box, to within float rounding — the mapping is two multiplications, not an identity. */
function assertBox(actual: NdcBox, expected: NdcBox) {
  for (const k of ['x0', 'y0', 'x1', 'y1'] as const) assert.ok(Math.abs(actual[k] - expected[k]) < 1e-12, `${k}: ${actual[k]} ≠ ${expected[k]}`)
}

test('un rectángulo relativo al parabrisas sigue al cristal, no a la pantalla', () => {
  const whole = rectToNdc({ x0: 0, y0: 0, x1: 1, y1: 1, space: 'windscreen' }, 'ndc', GLASS)!
  assertBox(whole, GLASS)
  const lowerThird = rectToNdc({ x0: 0, y0: 0, x1: 1, y1: 1 / 3 }, 'windscreen', GLASS)!
  assert.ok(Math.abs(lowerThird.y0 - -0.2) < 1e-12 && Math.abs(lowerThird.y1 - (-0.2 + 0.8 / 3)) < 1e-12)
  // The same spec against a glass twice as wide (the new framing) covers the
  // same FRACTION of it — which is the whole point of the space.
  const wide = rectToNdc({ x0: 0.25, y0: 0, x1: 0.75, y1: 1, space: 'windscreen' }, 'ndc', { x0: -1, y0: -0.2, x1: 1, y1: 0.6 })!
  assert.deepEqual([wide.x0, wide.x1], [-0.5, 0.5])
})

test('fuera de 0..1 se permite y se recorta al borde: así se define el pupitre', () => {
  const desk = rectToNdc({ x0: 0, y0: -10, x1: 1, y1: 0, space: 'windscreen' }, 'ndc', GLASS)!
  assert.equal(desk.y0, -1, 'recortado al borde inferior de la pantalla')
  assert.ok(Math.abs(desk.y1 - -0.2) < 1e-12, 'hasta el borde inferior del cristal')
})

test('sin cristal a la vista, un rectángulo de parabrisas no se convierte en otra cosa', () => {
  assert.equal(rectToNdc({ x0: 0, y0: 0, x1: 1, y1: 1, space: 'windscreen' }, 'ndc', null), null)
  // …but an absolute one still works, and so does the default outside the cab.
  assert.deepEqual(rectToNdc({ x0: -1, y0: -1, x1: 1, y1: 1 }, 'ndc', null), { x0: -1, y0: -1, x1: 1, y1: 1 })
})

test("el espacio 'screen' se mide como una captura: origen arriba a la izquierda", () => {
  // The windscreen box of the old 800×370 captures: x 190..628, y 124..268.
  const box = rectToNdc({ x0: 190 / 800, y0: 124 / 370, x1: 628 / 800, y1: 268 / 370, space: 'screen' }, 'ndc', null)!
  const px = ndcToBuffer(box, 800, 370)
  assert.deepEqual([px.x, px.w, px.h], [190, 438, 144])
  // readPixels counts rows from the BOTTOM: the box's lower edge (y = 268 from
  // the top) is 102 rows up.
  assert.equal(px.y, 370 - 268)
})

test('un rectángulo fuera de pantalla da cero píxeles, no un índice negativo', () => {
  const off = rectToNdc({ x0: 2, y0: 2, x1: 3, y1: 3, space: 'ndc' }, 'ndc', null)!
  const px = ndcToBuffer(off, 800, 370)
  assert.equal(px.w * px.h, 0)
  // The full frame is the full buffer.
  assert.deepEqual(ndcToBuffer({ x0: -1, y0: -1, x1: 1, y1: 1 }, 1600, 740), { x: 0, y: 0, w: 1600, h: 740 })
})
