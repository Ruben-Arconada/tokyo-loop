import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { paintAmberName } from '../src/game/amberDisplay.ts'

test('all 30 names light up the 301 dot matrix with the NEXT line clear', () => {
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
