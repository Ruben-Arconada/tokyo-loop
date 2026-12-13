import test from 'node:test'
import assert from 'node:assert/strict'
import { DriverGestures, type DriverInput } from '../src/game/driverGestures.ts'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'

function frame(overrides: Partial<DriverInput> = {}): DriverInput {
  return {
    speedKmh: 0, notch: 0, doorsOpenAmount: 0,
    distanceToStation: 428, targetStationIndex: 1, enabled: true,
    ...overrides,
  }
}

test('one smooth departure at every frame rate, no replay after a mid-leg stop', () => {
  for (const hz of [24, 30, 60, 120]) {
    const hands = new DriverGestures()
    assert.equal(hands.update(1 / hz, frame()), 0)
    const power = frame({ notch: 3 })
    let last = 0
    for (let n = 1; n <= 2 * hz; n++) {
      const pose = hands.update(1 / hz, power)
      assert.ok(pose >= 0 && pose <= 1)
      if (n / hz < 0.45) assert.ok(pose > last)
      if (n / hz >= 0.5 && n / hz <= 0.75) assert.equal(pose, 1)
      if (n / hz > 0.85 && n / hz < 1.3) assert.ok(pose < last)
      if (n / hz > 1.31) assert.equal(pose, 0)
      last = pose
    }
    hands.update(0.1, frame({ speedKmh: 40, distanceToStation: 350 }))
    hands.update(0.1, frame({ distanceToStation: 340 }))
    assert.equal(hands.update(0.2, frame({ notch: 2, distanceToStation: 340 })), 0)
    hands.reset()
    assert.ok(hands.update(0.2, power) > 0)
  }
})

test('a real Train changes destination on door closure, and later power does not repeat the signal', () => {
  const train = new Train(new Track())
  const hands = new DriverGestures()
  const tick = () => {
    train.update(1 / 60)
    return hands.update(1 / 60, {
      speedKmh: train.speedKmh, notch: train.notch, doorsOpenAmount: train.doorsOpenAmount,
      distanceToStation: train.distanceToTarget, targetStationIndex: train.targetStationIndex, enabled: true,
    })
  }
  train.jumpToApproach(1, 1)
  assert.equal(tick(), 0)
  assert.equal(train.requestDoorAction(), true)
  for (let i = 0; i < 100; i++) assert.equal(tick(), 0)
  assert.equal(train.requestDoorAction(), true)
  for (let i = 0; i < 100; i++) {
    const pose = tick()
    if (train.doorsOpenAmount > 0) assert.equal(pose, 0)
    else assert.ok(pose > 0)
  }
  assert.equal(train.targetStationIndex, 2)
  for (let i = 0; i < 90; i++) tick()
  train.setNotch(5)
  for (let i = 0; i < 90; i++) assert.equal(tick(), 0)
})

test('approach once at the board, later on a short leg, with no departure for a missed stop', () => {
  const hands = new DriverGestures()
  const cruise = frame({ speedKmh: 55 })
  assert.equal(hands.update(0.1, cruise), 0)
  cruise.distanceToStation = 251
  assert.equal(hands.update(0.1, cruise), 0)
  cruise.distanceToStation = 249
  assert.ok(hands.update(0.1, cruise) > 0)
  for (let i = 0; i < 15; i++) hands.update(0.1, cruise)
  cruise.distanceToStation = 175
  assert.equal(hands.update(0.1, cruise), 0)
  cruise.targetStationIndex++
  cruise.distanceToStation = 198
  cruise.notch = 1
  assert.equal(hands.update(0.1, cruise), 0)
  cruise.distanceToStation = 150
  assert.equal(hands.update(0.1, cruise), 0)
  cruise.distanceToStation = 115
  assert.ok(hands.update(0.1, cruise) > 0)
})

test('braking before or on the board rules out a late signal even after coasting again', () => {
  for (const distanceToStation of [300, 250]) {
    const hands = new DriverGestures()
    hands.update(0.1, frame({ speedKmh: 55 }))
    assert.equal(hands.update(0.1, frame({ speedKmh: 55, notch: -3, distanceToStation })), 0)
    assert.equal(hands.update(0.1, frame({ speedKmh: 40, distanceToStation: 220 })), 0)
  }
})

test('brake or doors interrupt the lift and return the hand smoothly within 120 ms', () => {
  for (const priority of [frame({ notch: -1 }), frame({ notch: -8 }), frame({ doorsOpenAmount: 0.01 })]) {
    const hands = new DriverGestures()
    const pose = hands.update(0.3, frame({ notch: 1 }))
    const lower = hands.update(0.02, priority)
    assert.ok(lower > 0 && lower < pose)
    assert.equal(hands.update(0.1, priority), 0)
  }
})

test('paused previews freeze time, disabled motion consumes events without replay', () => {
  const hands = new DriverGestures()
  const power = frame({ notch: 2 })
  assert.equal(hands.update(0, power), 0)
  const pose = hands.update(0.225, power)
  assert.equal(pose, 0.5)
  assert.equal(hands.update(0, frame({ notch: -8 })), pose)
  assert.equal(hands.update(0.01, frame({ enabled: false })), 0)
  assert.equal(hands.update(0.1, power), 0)
  const approach = frame({ speedKmh: 45, distanceToStation: 240, enabled: false })
  assert.equal(hands.update(0.1, approach), 0)
  approach.enabled = true
  assert.equal(hands.update(0.1, approach), 0)
})
