import test from 'node:test'
import assert from 'node:assert/strict'
import { PassingMix, buildPassingMotor } from '../src/audio/passingTrain.ts'
import { BOGIE_Z, CAB_OFFSET, CAR_OFFSETS, CONSIST_LEN, NOSE_LEN } from '../src/game/TrainConsist.ts'
import { SPEED_SCALE } from '../src/game/Train.ts'
import { RecordingContext, asAudioContext } from './support/fakeAudioGraph.ts'

const half = CONSIST_LEN / 2 + NOSE_LEN
const windowGap = CAB_OFFSET - half
const speed = (75 + 54) * SPEED_SCALE

test('opposing train: air at the window, six distinct bogies, softer wake', () => {
  const mix = new PassingMix()
  const at = (gap: number) => {
    mix.update(gap, speed, true, 0)
    return mix.air
  }
  const front = at(windowGap + 1.35)
  const wake = at(windowGap - 2 * half - 3)
  assert.ok(front > 2 * wake && wake > at(-100) * 2)
  const bogies = CAR_OFFSETS.flatMap((z) => [z + BOGIE_Z, z - BOGIE_Z])
  for (const z of bogies) {
    const gap = windowGap - half + z
    const peak = at(gap)
    assert.ok(peak > 1.5 * at(gap + 2.5) && peak > 1.5 * at(gap - 2.5))
  }
})

test('opposing train: Doppler follows physical closing speed, width follows camera and distance', () => {
  const mix = new PassingMix()
  mix.update(54, speed, true, 0)
  const { pan, pitch } = mix
  assert.ok(pitch > 1.1 && pitch < 1.13)
  assert.ok(pan > 0)
  mix.update(54, speed / 2, true, 0)
  assert.ok(mix.pitch > 1 && mix.pitch < pitch)
  mix.update(windowGap - half, speed, true, 0)
  assert.ok(Math.abs(mix.pitch - 1) < 1e-8)
  assert.ok(mix.pan > pan && mix.pan <= 0.6)
  mix.update(-125, speed, true, 0)
  assert.ok(mix.pitch > 0.89 && mix.pitch < 0.92)
  mix.update(42, speed, false, 0)
  assert.ok(mix.pan < 0)
  mix.update(-125, speed, false, 0)
  assert.ok(mix.pan > 0)
  mix.update(-200, speed, true, 0)
  assert.equal(mix.body + mix.air + mix.motor, 0)
})

test('opposing train: compact gear loop meets at the seam within a normal sample step', () => {
  const motor = buildPassingMotor(asAudioContext(new RecordingContext()))
  const data = motor.getChannelData(0)
  assert.ok(data.byteLength <= 64 * 1024)
  const peak = Math.max(...data.map(Math.abs))
  assert.ok(peak > 0.3 && peak < 0.8)
  let step = 0
  for (let i = 1; i < data.length; i++) step = Math.max(step, Math.abs(data[i] - data[i - 1]))
  assert.ok(Math.abs(data[0] - data[data.length - 1]) <= step)
})

test('opposing train: a strong, compact pressure front and audible tail stay local to the meeting', () => {
  const mix = new PassingMix()
  const at = (gap: number, cab = true) => {
    mix.update(windowGap + gap, 38.6, cab, Math.PI / 2)
    return { body: mix.body, air: mix.air }
  }
  const front = at(1.35)
  const middle = at(-half)
  const wake = at(-2 * half - 3)
  const approach = at(50)
  assert.ok(front.body > 1.4 && front.air > 0.6)
  assert.ok(front.body > 4 * middle.body && front.air > 4 * middle.air)
  assert.ok(wake.body > 2 * middle.body && wake.air > 1.5 * middle.air)
  assert.ok(approach.body < 0.08 && approach.air < 0.03)
  const exterior = at(1.35 - 2 * CAB_OFFSET, false)
  assert.ok(exterior.air < front.air * 0.9)
})
