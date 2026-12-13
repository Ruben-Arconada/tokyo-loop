import test from 'node:test'
import assert from 'node:assert/strict'
import { BACK, CHAT, PROFILE, REST, TRAVELLER_SHEET, facingColumn, queuePose, stridePose, travellerRow } from '../src/game/travellerPoses.ts'

test('viajeros · frente, perfil y espalda se leen desde ambos lados del tren', () => {
  for (const side of [-1, 1]) {
    assert.equal(facingColumn(side, 0, side, 0, 0), 7)
    assert.equal(facingColumn(side, 0, -side, 0, 0), 11)
    assert.equal(facingColumn(0, 2, side, 0, 0), -side * 3)
    assert.equal(queuePose(side, 0, side, 0), REST)
    assert.equal(queuePose(side, 0, -side, 0), BACK)
    assert.equal(queuePose(side, 0, 0, 1), side * PROFILE)
  }
})

test('viajeros · no hay parpadeos en la diagonal ni columnas imposibles al parar', () => {
  assert.equal(facingColumn(1, 1, 0, 1, 4), 3)
  assert.equal(facingColumn(1, 1, 0, 1, 9), 7)
  for (const last of [0, -6, 8, 14, REST, -CHAT, BACK, PROFILE]) {
    const axis = facingColumn(0, 0, 1, -1, last)
    assert.ok([-3, 3, 7, 11].includes(axis))
    const poses = [0, 1, 2, 3].map(p => Math.abs(stridePose(axis, p)))
    assert.ok(poses.every(c => c >= 3 && c <= 14))
    assert.equal(new Set(poses).size, 4)
    assert.equal(stridePose(axis, 3.99), stridePose(axis, 7.99))
  }
})

test('viajeros · 16 diseños, dos interlocutores distintos, mayores a paso tranquilo y plazas reservadas intactas', () => {
  const rows = new Set<number>()
  for (let i = 0; i < 64; i++) {
    for (let r = 0; r < 8; r++) {
      rows.add(travellerRow(r, i))
      assert.ok(![4, 13].includes(travellerRow(r, i, 1.4)))
    }
    for (let r = 8; r <= 10; r++) assert.equal(travellerRow(r, i, 1.4, 1), r)
    assert.equal(travellerRow(1, i, 0, 1), 2)
    assert.equal(travellerRow(1, i, 0, -1), 16)
  }
  assert.equal(rows.size, 16)
  assert.ok([...rows].every(row => row < 8 || (row > 10 && row < TRAVELLER_SHEET.rows)))
})

test('viajeros · las 342 celdas caben en menos píxeles que las 66 de 0.3.2', () => {
  const { rows, cols, width, height } = TRAVELLER_SHEET
  assert.equal(rows * cols, 342)
  assert.ok(rows * height < 2048 && cols * width < 2048)
  assert.ok(rows * cols * width * height <= 768 * 2112)
  assert.ok(BACK <= cols && REST > cols && CHAT > cols)
})
