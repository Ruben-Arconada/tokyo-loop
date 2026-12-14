import test from 'node:test'
import assert from 'node:assert/strict'
import { DriverGestures, type DoorCommand, type DriverInput } from '../src/game/driverGestures.ts'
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

test('desk check starts ahead of the cab passing the 250 board, never against a brake application', () => {
  for (const notch of [-2, 0, 3]) {
    const hands = new DriverGestures()
    const cruise = frame({ speedKmh: 55, distanceToStation: 520, desk: true })
    hands.update(.1, cruise)
    cruise.distanceToStation = 316
    assert.equal(hands.update(.1, cruise), 0)
    cruise.distanceToStation = 314
    cruise.notch = notch
    assert.equal(hands.update(.1, cruise) > 0, notch >= 0)
  }
})

test('one instructor indication per cue, even across the normal board check and service braking', () => {
  for (const hz of [24, 60, 120]) {
    const hands = new DriverGestures()
    const cruise = frame({ desk: true, speedKmh: 52, distanceToStation: 520, notch: 3 })
    hands.update(.1, cruise)
    cruise.distanceToStation = 314
    for (const lesson of ['left', 'speed', 'right'] as const) {
      cruise.lesson = lesson
      let held = 0
      for (let i = 0; i < hz * 2; i++) {
        if (i === Math.floor(hz / 3)) cruise.notch = -4
        assert.equal(hands.update(1 / hz, cruise), 0, 'right hand stays on brake')
        if (hands.lessonReach === 1) held++
        if (hands.lessonReach > 0) assert.equal(hands.lessonTarget, lesson)
      }
      assert.ok(Math.abs(held - hz * .35) <= 1)
      assert.equal(hands.lessonTarget, null)
    }
    hands.update(.1, frame())
    hands.update(.5, cruise)
    assert.equal(hands.lessonReach, 1, 'a new lesson may point to the same side')
  }
})

test('successive lesson targets change only after withdrawal, with no replay on restoring motion', () => {
  const hands = new DriverGestures()
  const s = frame({ desk: true, speedKmh: 40, lesson: 'speed' })
  hands.update(.5, s)
  s.lesson = 'left'
  hands.update(0, s)
  assert.equal(hands.lessonTarget, 'speed')
  assert.equal(hands.lessonReach, 1)
  hands.update(.08, s)
  assert.ok(hands.lessonReach > 0 && hands.lessonReach < 1)
  assert.equal(hands.lessonTarget, 'speed')
  hands.update(.2, s)
  assert.equal(hands.lessonReach, 0)
  hands.update(.5, s)
  assert.equal(hands.lessonTarget, 'left')
  hands.update(.01, { ...s, enabled: false })
  hands.update(.5, s)
  assert.equal(hands.lessonReach, 0)
  hands.reset()
  hands.update(.5, s)
  assert.equal(hands.lessonReach, 1)
})

test('both pushbuttons supersede a lesson immediately and consume its cue', () => {
  for (const emergency of [true, false]) {
    const hands = new DriverGestures()
    const s = frame({ desk: true, speedKmh: 18, lesson: 'right', notch: -2 })
    hands.update(.5, s)
    assert.equal(hands.lessonReach, 1)
    if (emergency) hands.pressEmergency()
    else hands.pressDoor('open')
    hands.update(.06, s)
    assert.ok(hands.lessonReach > 0 && hands.lessonReach < 1)
    assert.ok((emergency ? hands.emergencyReach : hands.doorReach) > 0)
    hands.update(.06, s)
    assert.equal(hands.lessonReach, 0)
    hands.update(.28, s)
    assert.equal(emergency ? hands.emergencyDepth : hands.doorDepth, 1)
    hands.update(.6, s)
    hands.update(.5, s)
    assert.equal(hands.lessonReach, 0)
  }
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

test('only accepted door commands drive the left hand, with both manual and automatic cycles', () => {
  for (const manual of [true, false]) {
    const hands = new DriverGestures()
    const train = new Train(new Track(), {
      onDoorsOpen: () => hands.pressDoor('open'),
      onDoorsClose: () => hands.pressDoor('close'),
    })
    const presses: DoorCommand[] = []
    let held = false
    const tick = () => {
      train.update(1 / 60)
      const lift = hands.update(1 / 60, {
        speedKmh: train.speedKmh, notch: train.notch, doorsOpenAmount: train.doorsOpenAmount,
        distanceToStation: train.distanceToTarget, targetStationIndex: train.targetStationIndex, enabled: true,
      })
      if (hands.doorDepth > 0) {
        assert.equal(hands.doorReach, 1)
        if (!held) presses.push(hands.doorCommand)
      }
      held = hands.doorDepth > 0
      return lift
    }
    assert.equal(train.requestDoorAction(), false)
    train.jumpToApproach(1, 1)
    assert.equal(tick(), 0)
    assert.equal(hands.doorReach, 0)
    if (manual) assert.equal(train.requestDoorAction(), true)
    for (let i = 0; i < 60 * 45 && train.targetStationIndex === 1; i++) {
      if (manual && train.state === 'doors_open' && train.boardingComplete) assert.equal(train.requestDoorAction(), true)
      const lift = tick()
      if (train.targetStationIndex === 1) assert.equal(lift, 0)
      else assert.ok(lift > 0, 'right hand still signals on departure')
    }
    assert.equal(train.targetStationIndex, 2)
    assert.deepEqual(presses, ['open', 'close'])
    assert.equal(hands.doorReach, 0)
  }
})

test('quick close taps twice, freezes on pause and yields to power without replaying', () => {
  for (const hz of [24, 30, 60, 120]) {
    const hands = new DriverGestures()
    const waiting = frame({ doorsOpenAmount: 0.1 })
    hands.pressDoor('open')
    hands.update(0.1, waiting)
    const reach = hands.doorReach
    assert.ok(reach > 0 && reach < 1)
    hands.pressDoor('close')
    hands.update(0, waiting)
    assert.equal(hands.doorReach, reach)
    assert.equal(hands.doorCommand, 'open')
    const held = new Set<DoorCommand>()
    for (let i = 0; i < 2 * hz; i++) {
      hands.update(1 / hz, waiting)
      if (hands.doorDepth === 1) held.add(hands.doorCommand)
    }
    assert.deepEqual([...held], ['open', 'close'])
    assert.equal(hands.doorReach, 0)
    hands.pressDoor('open')
    hands.update(0.39, waiting)
    assert.equal(hands.doorDepth, 1)
    hands.pressDoor('close')
    hands.update(0.12, frame({ notch: 1, speedKmh: 0.01 }))
    assert.equal(hands.doorReach, 0)
    assert.equal(hands.doorDepth, 0)
  }
})

test('jump and reduced motion discard outstanding door gestures', () => {
  const hands = new DriverGestures()
  for (const jump of [true, false]) {
    hands.pressDoor('open')
    hands.update(0.1, frame())
    hands.pressDoor('close')
    if (jump) hands.reset()
    else hands.update(1 / 60, frame({ enabled: false }))
    for (let i = 0; i < 80; i++) {
      hands.update(1 / 60, frame())
      assert.equal(hands.doorReach, 0)
      assert.equal(hands.doorDepth, 0)
    }
  }
})

test('one EB stroke per activation, with a firm hold and no lingering signal check', () => {
  for (const hz of [24, 30, 60, 120]) {
    const hands = new DriverGestures()
    const braking = frame({ notch: -8, speedKmh: 48 })
    assert.ok(hands.update(.3, frame({ notch: 1 })) > 0)
    hands.pressEmergency()
    let down = 0, taps = 0, pressing = false
    for (let i = 1; i <= 2 * hz; i++) {
      const check = hands.update(1 / hz, braking)
      if (i / hz > .12) assert.equal(check, 0)
      assert.equal(hands.doorReach, 0)
      assert.equal(hands.doorDepth, 0)
      const depth = hands.emergencyDepth
      if (depth > 0) {
        assert.equal(hands.emergencyReach, 1)
        if (!pressing) taps++
        if (depth === 1) down++
      }
      pressing = depth > 0
      if (i / hz >= .9) assert.equal(hands.emergencyReach, 0)
    }
    assert.equal(taps, 1)
    assert.ok(Math.abs(down / hz - .17) <= 1 / hz)
    // A quick dip into EB can end between two renders.
    hands.pressEmergency()
    hands.update(.4, frame({ notch: -7 }))
    assert.equal(hands.emergencyDepth, 1)
  }
})

test('EB preempts the door key smoothly, then hands it back through the controller', () => {
  for (const elapsed of [.13, .32, .44, .7]) {
    const hands = new DriverGestures()
    const state = frame({ doorsOpenAmount: .1, notch: -8 })
    hands.pressDoor('open')
    hands.update(elapsed, state)
    const reach = hands.doorReach, depth = hands.doorDepth
    hands.pressEmergency()
    hands.update(0, state)
    assert.equal(hands.doorReach, reach)
    assert.equal(hands.doorDepth, depth)
    hands.update(.001, state)
    assert.ok(Math.abs(hands.doorReach - reach) < .02)
    assert.ok(Math.abs(hands.doorDepth - depth) < .06)
    hands.update(.12, state)
    assert.equal(hands.doorReach, 0)
    assert.equal(hands.emergencyReach, 0)
    hands.update(.4, state)
    assert.equal(hands.emergencyDepth, 1)
    hands.pressDoor('close')
    hands.update(0, state)
    assert.equal(hands.emergencyDepth, 1)
    let home = false, closed = false
    for (let i = 0; i < 90; i++) {
      hands.update(1 / 60, state)
      assert.ok(hands.doorReach === 0 || hands.emergencyReach === 0)
      if (hands.emergencyReach === 0 && hands.doorReach === 0) home = true
      if (hands.doorDepth === 1) {
        assert.ok(home)
        assert.equal(hands.doorCommand, 'close')
        closed = true
      }
    }
    assert.ok(closed)
  }
})

test('reset and disabled motion discard both active and queued EB presses', () => {
  for (const queued of [true, false]) for (const jump of [true, false]) {
    const hands = new DriverGestures()
    const braking = frame({ notch: -8 })
    if (queued) {
      hands.pressDoor('open')
      hands.update(.4, braking)
    }
    hands.pressEmergency()
    if (!queued) hands.update(.4, braking)
    if (jump) hands.reset()
    else hands.update(.01, frame({ enabled: false }))
    for (let i = 0; i < 90; i++) {
      hands.update(1 / 60, braking)
      assert.equal(hands.emergencyReach, 0)
      assert.equal(hands.emergencyDepth, 0)
      assert.equal(hands.doorReach, 0)
    }
  }
})
