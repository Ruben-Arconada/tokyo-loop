import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RAIL_OFFSET, SLEEPER_BOARD } from '../src/game/trackBed.ts'
import { makeSleeperGeometry, makeSleeperTexture } from '../src/game/sleeperTexture.ts'

test('only the upper face gets plates, with no change to the original board mesh or bounds', () => {
  const plain = makeSleeperGeometry(false)
  const board = makeSleeperGeometry(true)
  const { uv, normal } = board.attributes
  assert.deepEqual(board.index?.array, plain.index?.array)
  assert.deepEqual(board.attributes.position.array, plain.attributes.position.array)
  assert.equal(uv.count, 24)
  for (let i = 0; i < uv.count; i++) {
    const top = normal.getY(i) === 1
    assert.equal(uv.getX(i), top ? plain.attributes.uv.getX(i) : 0)
    assert.equal(uv.getY(i), top ? plain.attributes.uv.getY(i) : 0)
  }
})

test('two symmetric seats stay under the rails and leave the rest of the timber untinted', () => {
  const { data, width, height } = makeSleeperTexture().image
  assert.ok(data instanceof Uint8Array)
  const red = (x: number) => data[4 * (width * (height / 2) + Math.floor((0.5 + x / SLEEPER_BOARD.length) * width))]
  for (const sign of [-1, 1]) {
    const rail = sign * RAIL_OFFSET
    // Board scale ±3%, offset up to 0.025 on each axis, rail radius 0.09.
    for (const d of [-0.15, 0, 0.15]) assert.ok(red(rail + d) < 255)
    assert.ok(red(rail + 0.22) > red(rail))
    assert.equal(red(rail + sign * 0.45), 255)
  }
  assert.equal(red(0), 255)
  for (let i = 0; i < data.length; i += 4) {
    assert.equal(data[i], data[data.length - 4 - i])
    assert.equal(data[i + 3], 255)
  }
})

test('linear, complete mip chain fades to plain wood before the sleeper arc cut', () => {
  const tex = makeSleeperTexture()
  assert.equal(tex.minFilter, THREE.LinearMipmapLinearFilter)
  assert.equal(tex.magFilter, THREE.LinearFilter)
  assert.equal(tex.generateMipmaps, false)
  const levels = tex.mipmaps as { width: number, height: number, data: Uint8Array }[]
  assert.equal(levels[0].data, tex.image.data)
  assert.equal(levels.length, 1 + Math.log2(tex.image.width))
  let bytes = 0
  for (const [level, { width, height, data }] of levels.entries()) {
    assert.equal(width, Math.max(1, tex.image.width >> level))
    assert.equal(height, Math.max(1, tex.image.height >> level))
    assert.equal(data.length, width * height * 4)
    assert.equal(data[0], 255)
    assert.equal(data.every(n => n === 255), height <= 2)
    bytes += data.length
  }
  assert.ok(bytes < 22 * 1024)
})
