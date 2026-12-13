import test from 'node:test'
import assert from 'node:assert/strict'
import { LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { STATIONS } from '../src/data/stations.ts'
import { paintAmberName } from '../src/game/amberDisplay.ts'
import { makeDestinationTexture } from '../src/game/signage.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

const canvases = installRecordingDocument()

test('0.3.0 comparison still lights all 30 names with the NEXT line clear', () => {
  let dots = 0
  const ctx = {
    fillRect() {}, beginPath() {}, fill() {},
    rect(x: number, y: number, w: number, h: number) {
      assert.ok(x > 12 && x + w < 500 && y > 45 && y + h < 124)
      dots++
    },
  } as unknown as CanvasRenderingContext2D
  for (const { nameEn } of STATIONS) {
    dots = 0
    assert.ok(paintAmberName(ctx, nameEn.toUpperCase(), 84), nameEn)
    assert.ok(dots >= nameEn.length * 8)
  }
  assert.equal(paintAmberName(ctx, '東京', 84), false)
})

function display(name: string, label = true, matrix = true, diodes = true) {
  const texture = makeDestinationTexture(name, label, true, matrix, diodes)
  assert.equal(canvases.length, 1)
  const canvas = canvases.pop()!
  assert.equal(texture.image, canvas)
  assert.equal(canvas.width, 512)
  assert.equal(canvas.height, 128)
  assert.equal(texture.colorSpace, SRGBColorSpace)
  assert.ok(texture.generateMipmaps)
  assert.equal(texture.minFilter, LinearMipmapLinearFilter)
  texture.dispose()
  return canvas.lines
}

test('JL 301 uses the same 59 × 7 lenses at every stop, even in the condensed face', () => {
  for (const { nameEn } of STATIONS) {
    const lines = display(nameEn.toUpperCase())
    const labels = lines.filter(line => line.startsWith('fillText('))
    assert.equal(labels.length, 2, nameEn)
    assert.match(labels[0], /次は/)
    assert.match(labels[1], /NEXT/)
    const cells = new Set<string>()
    const lit = new Set<number>()
    let paths = 0
    for (const line of lines) {
      if (line === 'beginPath()') paths++
      if (!line.startsWith('arc(')) continue
      const [x, y, radius] = line.slice(4, -1).split(',').map(Number)
      assert.ok(x >= 24 && x <= 488 && x % 8 === 0)
      assert.ok(y >= 54 && y <= 102 && (y - 54) % 8 === 0)
      assert.ok(radius >= 2.5 && radius <= 3, 'at least two texels between adjacent cores')
      assert.ok(!cells.has(`${x},${y}`), 'each lens is either lit or unlit')
      cells.add(`${x},${y}`)
      if (paths === 2) lit.add(x)
    }
    assert.equal(paths, 2, 'one path per state, not per lens')
    assert.equal(cells.size, 59 * 7)
    assert.ok(lit.size >= nameEn.length * 3, nameEn)
    // A terminal I in the full-width face leaves its last column dark.
    const center = (Math.max(...lit) + Math.min(...lit)) / 2
    assert.ok(Math.abs(center - 256) <= 4, nameEn)
    if (nameEn.length > 10) {
      assert.equal(Math.max(...lit), 488, nameEn)
      assert.equal(Math.min(...lit), 24, nameEn)
    }
  }
})

test('the label switch keeps the lens matrix, unknown names fall back to fitted text', () => {
  const plain = display('TOKYO', false)
  assert.ok(!plain.some(line => line.startsWith('fillText(')))
  assert.ok(plain.some(line => line.startsWith('arc(24,64,')))
  for (const unsupported of ['東京', 'W'.repeat(12)]) {
    const lines = display(unsupported)
    assert.ok(lines.some(line => line.startsWith(`fillText("${unsupported}"`)))
    assert.ok(!lines.some(line => line.startsWith('arc(')))
  }
})

test('craft=off restores the old square cells, patina=off still requests ordinary type', () => {
  const old = display('HIMEJI', true, true, false)
  assert.ok(old.some(line => line.startsWith('rect(')))
  assert.ok(!old.some(line => line.startsWith('arc(')))
  const text = display('HIMEJI', true, false)
  assert.ok(text.some(line => line.startsWith('fillText("HIMEJI"')))
  assert.ok(!text.some(line => line.startsWith('arc(')))
})
