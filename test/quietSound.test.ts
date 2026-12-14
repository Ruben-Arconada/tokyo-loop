import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QuietSound } from '../src/audio/quietSound.ts'
import { QUIET_JOURNEY } from '../src/game/quietJourneyLayout.ts'

const marker = { id: 'forest-inn', index: 0, tFraction: 0 }
const length = 20000
const eye = (s: number) => 1 + s / length

// Observe scheduling only. The actual engine's cab, PA and pause paths have
// their own tests. The clock here deliberately starts well past time zero.
function recording() {
  const oscillators: { start: number, stop: number }[] = []
  const sources: { start: number, stop: number }[] = []
  const pans: { value: number }[] = []
  const gains: number[][] = []
  function param(history: number[] = []) {
    const write = (value: number) => history.push(value)
    return { setValueAtTime: write, linearRampToValueAtTime: write, exponentialRampToValueAtTime: write }
  }
  const connect = () => {}
  function voice(list: typeof oscillators) {
    const v = { start: 0, stop: 0 }
    list.push(v)
    return { connect, frequency: param(), start: (t: number) => v.start = t, stop: (t: number) => v.stop = t }
  }
  const ctx = {
    createGain() {
      const record: number[] = []
      gains.push(record)
      return { connect, gain: param(record) }
    },
    createStereoPanner() {
      const pan = { value: 0 }
      pans.push(pan)
      return { connect, pan }
    },
    createBiquadFilter: () => ({ connect, Q: { value: 0 }, frequency: param() }),
    createOscillator: () => voice(oscillators),
    createBufferSource: () => voice(sources),
  } as unknown as BaseAudioContext
  const sound = new QuietSound()
  const play = (t: number, gain = 1, night = true) => sound.play(ctx, {} as AudioNode, {} as AudioBuffer, t, gain, night)
  return { sound, play, oscillators, sources, pans, gains }
}

test('quiet journey follows the listener across the lap seam and releases at the platform', () => {
  const sound = new QuietSound()
  const { start, end, inn } = QUIET_JOURNEY
  const at = (s: number, id = 'forest-inn') => {
    sound.position({ ...marker, id }, eye(s), length)
    return sound.depth
  }
  for (const id of ['forest-inn', 'bamboo']) {
    assert.equal(at(start - 1, id), 0)
    assert.equal(at(end + 1, id), 0)
    assert.equal(at(inn, id), 1)
    assert.equal(at(0, id), 0)
    assert.ok(at(start + 10, id) > 0 && at(start + 10, id) < at(start + 20, id))
    assert.ok(at(end - 10, id) > 0 && at(end - 10, id) < at(end - 20, id))
  }
  assert.equal(at(inn, 'tokyo'), 0)
})

test('one cricket answers on the other side after a rest, without a second source queued', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const { sound, play, oscillators, gains, pans, sources } = recording()
  sound.position(marker, eye(QUIET_JOURNEY.inn), length)
  const rest = play(100)
  assert.ok(rest > 0.4 && rest < 1)
  assert.equal(oscillators.length, 1)
  assert.ok(oscillators[0].start >= 100 && oscillators[0].stop < 100.35)
  assert.ok(play(100 + rest) > 1.5)
  assert.equal(oscillators.length, 2)
  assert.ok(pans[0].value < 0 && pans[1].value > 0)
  assert.ok(Math.max(...gains[1]) < Math.max(...gains[0]))
  assert.ok(Math.max(...gains[0]) <= 0.023)
  assert.ok(gains.every(g => g[0] === 0 && g.at(-1) === 0))
  assert.equal(sources.length, 0)
})

test('daylight, leaving the woods and zero gain schedule nothing. A jump forgets pending answers', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const { sound, play, oscillators, pans, gains } = recording()
  sound.position(marker, eye(QUIET_JOURNEY.inn), length)
  assert.equal(play(12, 1, false), 0)
  assert.equal(play(13, 0), 0)
  assert.equal(oscillators.length, 0)
  play(14)
  sound.position(marker, 0, length)
  assert.equal(play(15), 0)
  sound.position(marker, eye(QUIET_JOURNEY.inn), length)
  play(16, 0.5)
  assert.equal(oscillators.length, 2)
  assert.equal(pans[0].value, pans[1].value)
  assert.equal(Math.max(...gains[0]), 2 * Math.max(...gains[1]))
})

test('bamboo borrows one short slice of noise and returns the next slot to nature', () => {
  const { sound, play, oscillators, sources, gains } = recording()
  sound.position({ ...marker, id: 'bamboo' }, eye(-200), length)
  const rest = play(4, 1, false)
  assert.ok(rest > 1)
  assert.equal(play(4 + rest, 1, false), 0)
  assert.equal(oscillators.length, 0)
  assert.equal(sources.length, 1)
  assert.ok(sources[0].stop < 5)
  assert.equal(gains[0].at(-1), 0)
})
