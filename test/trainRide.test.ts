import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import { Track } from '../src/game/Track.ts'
import { MAX_SPEED_KMH, SPEED_SCALE, Train } from '../src/game/Train.ts'
import { AXLE_Z, BOGIE_Z, CAR_OFFSETS, placeCar } from '../src/game/TrainConsist.ts'
import { TrainRide } from '../src/game/trainRide.ts'

const track = new Track()
const length = track.getLength()
const dt = 1 / 60

function drive(ride: TrainRide, from: number, kmh: number, prev = kmh) {
  const end = from + kmh * SPEED_SCALE * dt
  ride.step({
    prevProgressFraction: (from / length + 1) % 1, progressFraction: (end / length + 1) % 1,
    prevSpeedKmh: prev, speedKmh: kmh,
  }, dt)
  ride.sample(1, 1)
  return end
}

test('joint beats follow both wheelsets across the seam, halving the time at double speed', () => {
  for (const speed of [20, 40, MAX_SPEED_KMH]) {
    const ride = new TrainRide(track)
    const start = length + ride.jointOffset - CAR_OFFSETS[0] - BOGIE_Z - AXLE_Z - 1
    let x = start
    const hits: number[] = []
    const forces: number[] = []
    const joints: number[] = []
    while (x < start + ride.jointSpacing + 5) {
      x = drive(ride, x, speed)
      const strike = ride.takeStrike()
      if (strike) {
        assert.equal(ride.strikeTrailing, hits.length % 2 === 1)
        hits.push(x - start)
        forces.push(strike)
        joints.push(ride.strikeJoint)
      }
      assert.equal(ride.takeStrike(), 0, 'a repeated frame must be silent')
    }
    assert.equal(hits.length, 4)
    const period = Math.round(length / ride.jointSpacing)
    assert.deepEqual(joints.map(i => i % period), [0, 0, 1, 1])
    for (let i = 0; i < 4; i++) {
      const expected = 1 + (i % 2) * 2 * AXLE_Z + (i > 1 ? ride.jointSpacing : 0)
      assert.ok(Math.abs(hits[i] - expected) <= speed * SPEED_SCALE * dt + 1e-8)
    }
    assert.ok(forces[0] > forces[1])
  }
})

test('fixed steps pitch up on power, down under braking and settle without an idle vibration', () => {
  const ride = new TrainRide(track)
  const train = new Train(track, {})
  const reference = new Train(track, {})
  for (const notch of [5, -8]) {
    train.setNotch(notch)
    reference.setNotch(notch)
    for (let i = 0; i < 300; i++) {
      train.update(dt)
      reference.update(dt)
      ride.step(train, dt)
      ride.sample(1, 1)
      if (i === 40) {
        assert.ok(ride.headPitch * notch < 0)
        assert.ok(ride.cars[0].pitch * notch < 0)
      }
      assert.equal(train.progressFraction, reference.progressFraction)
      assert.equal(train.speedKmh, reference.speedKmh)
      if (train.speedKmh === 0) assert.equal(ride.takeStrike(), 0)
    }
  }
  for (let i = 0; i < 300; i++) drive(ride, 0, 0)
  for (const pose of ride.cars) assert.deepEqual(pose, {roll: 0, pitch: 0, heave: 0, sway: 0})
  assert.equal(ride.headPitch, 0)
  assert.equal(ride.headRoll, 0)
  assert.equal(ride.headSway, 0)
  assert.equal(ride.headHeave, 0)
})

test('the quieter bogie follows the same joint by the physical wheelbase, including under braking', () => {
  const ride = new TrainRide(track)
  let x = ride.jointOffset + 5 * ride.jointSpacing - CAR_OFFSETS[0] - BOGIE_Z - AXLE_Z - 1
  const start = x
  const hits: number[] = []
  while (x < start + 18) {
    x = drive(ride, x, x < start + 5 ? 50 : 25)
    const front = ride.takeStrike()
    const rear = ride.takeRearStrike()
    if (!rear) continue
    assert.equal(rear.joint, 5)
    assert.equal(rear.trailing, hits.length === 1)
    // The test round-trips metres through wrapped fractions of the entire loop.
    const wrapPrecision = 2 * Number.EPSILON * length
    assert.ok(Math.abs(x - start - (1 + 2 * BOGIE_Z + hits.length * 2 * AXLE_Z)) <= 25 * SPEED_SCALE * dt + wrapPrecision)
    assert.equal(ride.takeRearStrike(), undefined)
    assert.equal(front, 0, 'rear must not add haptics')
    hits.push(x)
  }
  assert.equal(hits.length, 2)
})

test('steady coasting moves the seat relative to the dials, interpolated and scaled by comfort mode', () => {
  const ride = new TrainRide(track)
  let x = 0, sway = 0, heave = 0
  for (let i = 0; i < 1200; i++) {
    const a = ride.headSway, b = ride.headHeave
    x = drive(ride, x, 50)
    const c = ride.headSway, d = ride.headHeave
    sway += c * c
    heave += d * d
    ride.sample(0.5, 0.5)
    assert.ok(Math.abs(ride.headSway - (a + c) / 4) < 1e-8)
    assert.ok(Math.abs(ride.headHeave - (b + d) / 4) < 1e-8)
    ride.sample(1, 1)
  }
  assert.ok(Math.sqrt(sway / 1200) > 0.004)
  assert.ok(Math.sqrt(heave / 1200) > 0.003)
  ride.sample(1, 0)
  assert.equal(Math.abs(ride.headSway) + Math.abs(ride.headHeave), 0)
})

test('real loop at maximum speed stays bounded, cars move independently and disabled motion is the exact original frame', () => {
  const ride = new TrainRide(track)
  let x = 0, maxRoll = 0, maxDifference = 0, beats = 0
  while (x < length) {
    x = drive(ride, x, MAX_SPEED_KMH)
    if (ride.takeStrike()) beats++
    for (const pose of ride.cars) {
      maxRoll = Math.max(maxRoll, Math.abs(pose.roll))
      maxDifference = Math.max(maxDifference, Math.abs(pose.roll - ride.cars[0].roll))
      assert.ok(Math.abs(pose.pitch) <= 0.0032 && Math.abs(pose.heave) <= 0.009 && Math.abs(pose.sway) <= 0.014)
    }
    assert.ok(Math.abs(ride.headRoll) <= 0.006 && Math.abs(ride.headPitch) <= 0.011)
    assert.ok(Math.abs(ride.headSway) <= 0.017 && Math.abs(ride.headHeave) <= 0.013)
  }
  assert.ok(maxDifference > 0.004 && maxRoll > 0.01 && maxRoll <= 0.021)
  assert.equal(beats, Math.round(length / ride.jointSpacing) * 2)
  const roll = ride.cars[0].roll
  ride.sample(1, 0.5)
  assert.equal(ride.cars[0].roll, roll / 2)
  const a = new Matrix4(), b = new Matrix4()
  placeCar(track, x / length, 0, a)
  placeCar(track, x / length, 0, b, ride.cars[0])
  assert.ok(!a.equals(b))
  ride.sample(1, 0)
  placeCar(track, x / length, 0, b, ride.cars[0])
  assert.ok(a.equals(b))
  assert.equal(Math.abs(ride.headPitch) + Math.abs(ride.headRoll), 0)
})

test('interpolation stays between ticks and a station jump clears pending strikes and inertia', () => {
  const ride = new TrainRide(track)
  let x = 0
  for (let i = 0; i < 180; i++) x = drive(ride, x, 80)
  const from = ride.cars[0].heave
  drive(ride, x, 80)
  const to = ride.cars[0].heave
  ride.sample(0.5, 1)
  assert.ok(Math.abs(ride.cars[0].heave - (from + to) / 2) < 1e-8)
  ride.reset()
  ride.sample(0.5, 1)
  assert.equal(ride.takeStrike(), 0)
  assert.equal(ride.headPitch, 0)
  assert.equal(ride.cars[0].heave, 0)
})
