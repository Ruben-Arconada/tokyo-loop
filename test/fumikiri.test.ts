import test from 'node:test'
import assert from 'node:assert/strict'
import { Fumikiri, CLEAR_TAIL, STOP, RUN, GATE_X } from '../src/game/fumikiri.ts'
import { CONSIST_LEN, NOSE_LEN } from '../src/game/TrainConsist.ts'
import { MAX_SPEED_KMH, SPEED_SCALE } from '../src/game/Train.ts'
import { Track } from '../src/game/Track.ts'

test('Uji platform is quiet, the last carriage holds the crossing, a camera cut cannot advance it', () => {
  const track = new Track()
  const gate = new Fumikiri()
  const d = (track.markerFor(9).tFraction - track.markerFor(8).tFraction) * 0.55 * track.getLength()
  gate.update(0.05, d, 0)
  assert.equal(gate.alarm, false)
  gate.update(0, 0, 0)
  assert.equal(gate.closed, 1)
  const snap = JSON.stringify(gate)
  gate.update(0, 0, 0)
  assert.equal(JSON.stringify(gate), snap)
  for (let d = 0; d < CLEAR_TAIL; ++d) {
    gate.update(0.05, -d, 0)
    assert.equal(gate.closed, 1)
    assert.equal(gate.alarm, true)
    assert.ok(gate.cars.every((a) => a.v === 0 && a.s <= STOP && a.braking))
  }
  assert.ok(CLEAR_TAIL > CONSIST_LEN / 2 + NOSE_LEN + 4)
  for (let i = 0; i < 40; i++) {
    gate.update(0.05, -CLEAR_TAIL, 0)
    assert.equal(gate.alarm, false)
    assert.ok(gate.cars.every((a) => a.v === 0))
  }
  for (let i = 0; i < 75; i++) gate.update(0.05, -CLEAR_TAIL, 0)
  assert.equal(gate.closed, 0)
  assert.ok(gate.cars.some((a) => a.s > 0))
})

test('in rain, creeping and at maximum speed, every phase clears both the booms and train', () => {
  const dt = 0.05
  for (const speed of [8, 24, 44, 60, MAX_SPEED_KMH]) {
    for (let offset = 0; offset < 64; offset++) {
      const gate = new Fumikiri()
      for (let i = 0; i < offset; i++) gate.update(dt, 250, 0)
      let queued = false,
        swung = false,
        opened = false
      for (let d = 250; d > -190; d -= speed * SPEED_SCALE * dt) {
        gate.update(dt, d, speed)
        if (d < 130 && d > CLEAR_TAIL && gate.closed > 0 && gate.closed < 1) swung = true
        if (Math.abs(d) <= CLEAR_TAIL) {
          assert.equal(gate.closed, 1)
          assert.ok(gate.cars.every((c) => Math.abs(c.s) > 5))
          if (gate.cars.every((c) => c.v === 0)) queued = true
        }
        if (gate.closed > 0) assert.ok(gate.cars.every((c) => Math.abs(c.s + GATE_X) > 2.3))
        if (d < -CLEAR_TAIL && !gate.closed) opened = true
        for (const k of [0, 2]) {
          const gap = Math.abs(gate.cars[k].s - gate.cars[k + 1].s)
          assert.ok(Math.min(gap, 2 * RUN - gap) > 5.2)
        }
      }
      assert.ok(queued && swung && opened, JSON.stringify({ speed, offset, queued, swung, opened }))
    }
  }
})
