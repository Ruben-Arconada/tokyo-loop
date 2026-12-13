import test from 'node:test'
import assert from 'node:assert/strict'
import { AudioEngine } from '../src/audio/AudioEngine.ts'
import { CrossingMix, buildCrossingBell } from '../src/audio/crossingSound.ts'
import { SPEED_SCALE } from '../src/game/Train.ts'
import { AXLE_Z, BOGIE_Z, CAR_OFFSETS } from '../src/game/TrainConsist.ts'
import { RecordingContext, asAudioContext } from './support/fakeAudioGraph.ts'

test('roadside microphone tracks the train right to left, then releases all controls', () => {
  const mix = new CrossingMix()
  mix.update(true, 130, 95)
  const { motor, wheels } = mix
  assert.ok(mix.pan > 0 && mix.pan <= 0.34)
  assert.ok(mix.pitch > 1 && mix.pitch < 1.09)
  mix.update(true, CAR_OFFSETS[0] + BOGIE_Z, 95)
  assert.ok(mix.wheels > wheels * 6)
  mix.update(true, 0, 95)
  assert.equal(mix.pan, 0)
  assert.equal(mix.pitch, 1)
  assert.ok(mix.motor > motor * 8)
  mix.update(true, -60, 95)
  assert.ok(mix.pan < 0 && mix.pan >= -0.34)
  assert.ok(mix.pitch < 1 && mix.pitch > 0.91)
  assert.ok(mix.wheels < 0.3)
  mix.update(false, 0, 0)
  assert.equal(mix.active, false)
  assert.deepEqual([mix.pan, mix.pitch, mix.motor, mix.wheels, mix.contact], [0, 1, 1, 1, -1])
})

test('one contact at each physical axle regardless of frame rate or speed', () => {
  const axles = CAR_OFFSETS.flatMap((z) => [z + BOGIE_Z, z - BOGIE_Z]).flatMap((z) => [z + AXLE_Z, z - AXLE_Z])
  for (const speed of [15, 75, 95]) {
    for (const fps of [20, 30, 60, 120]) {
      const mix = new CrossingMix()
      const step = (speed * SPEED_SCALE) / fps
      let hits = 0
      for (let d = 130; d > -60; d -= step) {
        mix.update(true, d, speed)
        if (mix.contact >= 0) {
          assert.equal(mix.contact, hits)
          assert.ok(d <= axles[hits] && d + step >= axles[hits])
          hits++
          mix.update(true, d, speed)
          assert.equal(mix.contact, -1)
        }
      }
      assert.equal(hits, 12)
    }
  }
})

test('cuts, stalls, standstill and reversing cannot queue old impacts', () => {
  const mix = new CrossingMix()
  const z = CAR_OFFSETS[0] + BOGIE_Z + AXLE_Z
  mix.update(true, z + 0.5, 65)
  mix.update(false, z, 0)
  mix.update(true, z - 0.5, 65)
  assert.equal(mix.contact, -1)
  mix.update(true, z + 0.5, 65)
  assert.equal(mix.contact, -1)
  mix.update(true, z - 0.5, 0)
  assert.equal(mix.contact, -1)
  assert.equal(mix.pitch, 1)
  mix.update(true, -45, 65)
  assert.equal(mix.contact, -1)
})

test('bell has a brief attack, decaying tail, zero endpoints and headroom', () => {
  const bell = buildCrossingBell(asAudioContext(new RecordingContext()))
  const data = bell.getChannelData(0)
  assert.ok(bell.duration < 0.35 && data.byteLength <= 32 * 1024)
  assert.ok(data[0] === 0 && data.at(-1) === 0)
  const peak = Math.max(...data.map(Math.abs))
  assert.ok(peak > 0.15 && peak < 0.3)
  const energy = (block: Float32Array) => block.reduce((sum, v) => sum + v * v, 0)
  const n = Math.round(0.03 * bell.sampleRate)
  assert.ok(energy(data.subarray(0, n)) > 100 * energy(data.subarray(-n)))
})

test('camera motion builds no nodes, bell reuses PCM and honours pauses and mute', () => {
  const engine = new AudioEngine()
  engine.setCrossingView(true, 130, 75)
  engine.crossingTick(0.7)
  const ctx = Object.assign(new RecordingContext(), { state: 'running' })
  const crossingBell = buildCrossingBell(asAudioContext(ctx))
  Object.assign(engine, { ctx, crossingBell, dryGain: ctx.sink(), wetSend: ctx.sink() })
  const doc = { hidden: false }
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true })
  try {
    for (let d = 130; d > -60; d -= 0.25) engine.setCrossingView(true, d, 75)
    assert.equal(ctx.nodes.length, 0)
    engine.crossingTick(0.7)
    engine.setCrossingView(false, 0, 0)
    engine.crossingTick(0.7)
    assert.ok(ctx.of('gain')[0].gain.value > ctx.of('gain')[1].gain.value)
    for (const source of ctx.of('source')) {
      assert.equal(source.buffer, crossingBell)
      assert.equal(source.stoppedAt, crossingBell.duration)
    }
    Object.assign(engine, { gamePaused: true })
    engine.crossingTick(0.7)
    Object.assign(engine, { gamePaused: false, muted: true })
    engine.crossingTick(0.7)
    Object.assign(engine, { muted: false })
    doc.hidden = true
    engine.crossingTick(0.7)
    doc.hidden = false
    ctx.state = 'suspended'
    engine.crossingTick(0.7)
    assert.equal(ctx.of('source').length, 2)
    assert.equal(ctx.buffers, 1)
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
})
