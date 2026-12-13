import assert from 'node:assert/strict'
import test from 'node:test'
import { ReadingLamp, LAMP_ATTACK } from '../src/game/readingLamp.ts'
import { getLampContact, setLampContact } from '../src/game/rideSettings.ts'

test('only a firm leading strike after time spent driving can dim the lamp', () => {
  const lamp = new ReadingLamp()
  for (let i = 0; i < 600; i++) {
    assert.equal(lamp.step(.1, false, 95, 1, i), 0)
    assert.equal(lamp.step(.1, true, 0, 1, i), 0)
  }
  assert.equal(lamp.step(11, true, 65, 1, 0), 0)
  assert.equal(lamp.step(2, true, 65, 0, 1), 0)
  assert.equal(lamp.step(.1, true, 65, .78, 2), 0)
  assert.equal(lamp.step(0, true, 65, .97, 3), 0)
  assert.equal(lamp.step(.01, true, 65, .97, 4), .97)
  assert.equal(lamp.dip, 0)
  assert.equal(lamp.step(LAMP_ATTACK, true, 65, 1, 5), 0)
  assert.equal(lamp.dip, .97)
  for (let i = 0; i < 40; i++) {
    const previous = lamp.dip
    assert.equal(lamp.step(.01, true, 65, 1, i), 0)
    assert.ok(lamp.dip >= 0 && lamp.dip <= previous)
  }
  assert.equal(lamp.dip, 0)
})

test('irregular gaps stay long at all render rates and cancelling never retriggers a contact', () => {
  for (const rate of [20, 60, 120]) {
    const lamp = new ReadingLamp()
    const gaps = new Set<number>()
    let last = 0
    for (let n = 1; n <= 300 * rate; n++) {
      const onJoint = n % rate === 0
      if (!lamp.step(1 / rate, true, 80, onJoint ? 1 : 0, Math.floor(n / rate))) continue
      assert.ok(onJoint)
      const seconds = n / rate
      if (last > 0) {
        assert.ok(seconds - last >= 28 && seconds - last <= 51)
        gaps.add(seconds - last)
      } else assert.ok(seconds >= 12 && seconds <= 13)
      last = seconds
      lamp.step(.03, true, 80, 0, 0)
      assert.ok(lamp.dip > 0)
      lamp.step(.03, false, 80, 1, 0)
      assert.equal(lamp.dip, 0)
    }
    assert.ok(gaps.size >= 3)
  }
})

test('the reading light preference works even without storage', () => {
  const initial = getLampContact()
  setLampContact(!initial)
  assert.equal(getLampContact(), !initial)
  setLampContact(initial)
})
