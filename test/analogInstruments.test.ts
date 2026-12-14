import test from 'node:test'
import assert from 'node:assert/strict'
import { speedAngle, watchAngles } from '../src/ui/analogInstruments.ts'
import { APPROACH_MARKS } from '../src/game/approachPlate.ts'

test('the watch follows game minutes, including the slow hand across noon', () => {
  assert.deepEqual(watchAngles(0), { hour: 0, minute: 0 })
  assert.deepEqual(watchAngles(12 * 60), watchAngles(0))
  assert.deepEqual(watchAngles(19 * 60 + 30), { hour: 225, minute: 180 })
  assert.deepEqual(watchAngles(23 * 60 + 59), { hour: 359.5, minute: 354 })
})

test('the repeater sweeps the 120 km/h dial clockwise and stops at both ends', () => {
  assert.equal(speedAngle(-1), -135)
  assert.equal(speedAngle(60), 0)
  assert.equal(speedAngle(120), 135)
  assert.equal(speedAngle(200), 135)
})

test('fewer marks identify the nearer board even on a short leg', () => {
  assert.deepEqual(APPROACH_MARKS, { 500: 3, 250: 2, 100: 1 })
})
