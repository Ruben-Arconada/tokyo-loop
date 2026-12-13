import test from 'node:test'
import assert from 'node:assert/strict'
import { platformFixtures } from '../src/game/platformFixtures.ts'
import { VENDING } from '../src/game/stationKitRecipe.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

test('the vending cabinet stays inside its reservation and shares the original boarding sign page', () => {
  // The recorder's polynomial trig is for pixel hashes. Keep Three's
  // native trig for the sphere vertices at both poles.
  const { sin, cos } = Math
  const canvases = installRecordingDocument()
  Math.sin = sin
  Math.cos = cos
  const stock = platformFixtures(VENDING.size, 0x8fc31f, true)
  assert.equal(canvases.length, 1)
  const legacy = platformFixtures(VENDING.size, 0x8fc31f, false)
  assert.deepEqual(stock.box.attributes.position.array, legacy.box.attributes.position.array)
  assert.deepEqual(stock.sign.attributes.position.array, legacy.sign.attributes.position.array)
  assert.deepEqual(stock.lantern.attributes.position.array, legacy.lantern.attributes.position.array)
  assert.ok(stock.lantern.attributes.position.array.every(Number.isFinite))
  const ribs = stock.lantern.attributes.uv
  for (let i = 0; i < ribs.count; i++) {
    assert.equal((1 - ribs.getY(i)) * 256, 64)
    assert.ok(ribs.getX(i) < 0.5)
  }
  const sign = stock.sign.attributes.uv
  const old = legacy.sign.attributes.uv
  for (let i = 0; i < sign.count; i++) {
    assert.equal(sign.getX(i) * 256, old.getX(i) * 128)
    assert.equal((1 - sign.getY(i)) * 256, (1 - old.getY(i)) * 48)
  }
  const { uv, normal } = stock.box.attributes
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i) * 256
    const y = (1 - uv.getY(i)) * 256
    assert.ok(x >= 0 && x <= 256 && y >= 0 && y <= 256)
    if (normal.getX(i)) {
      assert.ok(y > 72)
      assert.equal(x < 128, normal.getX(i) > 0)
    } else if (normal.getZ(i)) {
      assert.ok(y < 68 && x >= 140)
    }
  }
})
