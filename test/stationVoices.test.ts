import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { STATIONS } from '../src/data/stations.ts'
import { DOOR_ANIM_SECONDS } from '../src/game/Train.ts'
import { StationVoices, linesFor, voiceLanguage, setJapaneseLevel, getJapaneseLevel } from '../src/audio/stationVoices.ts'
import { takes } from '../src/audio/announcements/takes.ts'

const [nagoya, himeji, susukino, nishiki] = STATIONS
const ready = () => new Promise(resolve => setImmediate(resolve))

test('PA catalog uses the sign, the real side of the platform and bounded audio slices', () => {
  assert.equal(voiceLanguage('auto', 'ja'), 'ja')
  assert.equal(voiceLanguage('auto', 'es'), 'es')
  assert.equal(voiceLanguage('off', 'en'), 'off')
  assert.equal(voiceLanguage('en', 'ja'), 'en')
  assert.deepEqual(Object.keys(takes).sort(), ['common', ...STATIONS.map(s => s.placeId)].sort())
  for (const [pack, slots] of Object.entries(takes)) {
    const file = readFileSync(new URL('../src/audio/announcements/' + pack + '.mp3', import.meta.url))
    assert.equal(file.toString('ascii', 0, 3), 'ID3')
    let end = 0
    for (const [offset, length] of Object.values(slots)) {
      assert.ok(offset - end >= 3600 && length > 0.6 * 24000)
      end = offset + length
    }
    // CBR mono MP3 at 64 kb/s including a final 150 ms pad.
    assert.ok(Math.abs(file.length / 8000 - (end + 3600) / 24000) < 0.16)
  }
  for (const stop of STATIONS) {
    for (const lang of ['ja', 'es', 'en'] as const) {
      const depart = linesFor('depart', stop, lang)
      assert.equal(depart[0].pack, stop.placeId)
      assert.equal(depart[0].take, takes[stop.placeId].jaNext)
      if (lang !== 'ja') assert.equal(depart[1].take, takes[stop.placeId][`${lang}Next`])
      const arrival = linesFor('arriving', stop, lang)
      assert.equal(arrival[0].take, takes[stop.placeId].jaArrive)
      const side = stop.doorSide === 'left' ? 'Left' : 'Right'
      assert.equal(arrival[1].take, takes.common[`ja${side}`])
      if (lang !== 'ja') assert.equal(arrival[2].take, takes.common[`${lang}${side}`])
      assert.equal(linesFor('closing', stop, lang).length, lang === 'ja' ? 1 : 2)
      const manual = linesFor('manualClose', stop, lang)
      assert.equal(manual.length, 1)
      assert.ok(0.02 + manual[0].take[1] / 24000 < DOOR_ANIM_SECONDS)
    }
    for (const kind of ['manualClose', 'closing', 'depart', 'arriving']) {
      assert.deepEqual(linesFor(kind, stop, 'off'), [])
    }
  }
})

function fixture() {
  const starts: number[][] = [], loads: string[] = []
  const levels: { value: number }[] = []
  let stopped = 0
  const destination = {} as AudioNode
  const ctx = {
    createGain: () => {
      const gain = { value: 0, setTargetAtTime(v: number) { this.value = v } }
      levels.push(gain)
      return { gain, connect() {}, disconnect() {} }
    },
    createBufferSource: () => ({
      connect() {}, disconnect() {}, stop() { stopped++ },
      start(...args: number[]) { starts.push(args) },
    }),
  } as unknown as AudioContext
  const voices = new StationVoices(async (_, pack) => {
    loads.push(pack)
    return {} as AudioBuffer
  })
  return { ctx, destination, starts, loads, levels, voices, stopped: () => stopped }
}

test('Japanese volume follows a paused announcement independently of the translation and protects the door warning', async t => {
  const { ctx, destination, levels, voices } = fixture()
  t.after(() => setJapaneseLevel('normal'))
  for (const language of ['es', 'en'] as const) {
    voices.prepare(ctx, language, himeji, susukino)
    await ready()
    levels.length = 0
    setJapaneseLevel('soft')
    voices.play(ctx, destination, 'arriving', himeji, 0)
    voices.play(ctx, destination, 'manualClose', himeji, 10)
    voices.play(ctx, destination, 'closing', himeji, 20)
    const soft = 10 ** (-3 / 20)
    assert.deepEqual(levels.map(v => v.value), [0.6 * soft, 0.6 * soft, 0.6, 0.89 * 10 ** (-1.5 / 20), 0.89 * soft, 0.89])
    setJapaneseLevel('loud')
    setJapaneseLevel('unknown' as never)
    assert.equal(getJapaneseLevel(), 'loud')
    voices.prepare(ctx, language, himeji, susukino)
    const loud = 10 ** (3 / 20)
    assert.deepEqual(levels.map(v => v.value), [0.6 * loud, 0.6 * loud, 0.6, 0.89 * loud, 0.89 * loud, 0.89])
    voices.stop()
  }
})

test('PA decodes ahead, schedules on the audio clock, drops old stops and cancels future lines', async () => {
  const { ctx, destination, starts, loads, voices, stopped } = fixture()
  voices.prepare(ctx, 'es', nagoya, himeji)
  assert.equal(voices.play(ctx, destination, 'depart', himeji, 1), 0)
  voices.prepare(ctx, 'es', himeji, susukino)
  await ready()
  assert.deepEqual(loads, ['nagoya', 'common', 'himeji', 'susukino'])
  assert.equal(voices.play(ctx, destination, 'arriving', nagoya, 2), 0)
  assert.deepEqual(starts, [])
  const length = voices.play(ctx, destination, 'depart', himeji, 7)
  const [offset, duration] = takes.himeji.jaNext
  assert.deepEqual(starts[0], [7, offset / 24000, duration / 24000])
  assert.equal(starts[1][0], 7 + duration / 24000 + 0.32)
  assert.ok(Math.abs(7 + length - starts[1][0] - starts[1][2]) < 1e-8)
  voices.prepare(ctx, 'ja', susukino, nishiki)
  assert.equal(stopped(), 2)
  assert.equal(voices.play(ctx, destination, 'depart', himeji, 12), 0)
  voices.prepare(ctx, 'off', susukino, nishiki)
  await ready()
  assert.equal(voices.play(ctx, destination, 'manualClose', nishiki, 15), 0)
})

test('a failed station decode leaves the chime alone and can be retried', async () => {
  const { ctx, destination, starts } = fixture()
  let retry = false
  const voices = new StationVoices(async (_, name) => {
    if (name === 'himeji' && !retry) throw new Error('decode failed')
    return {} as AudioBuffer
  })
  voices.prepare(ctx, 'es', himeji, susukino)
  await ready()
  assert.equal(voices.play(ctx, destination, 'arriving', himeji, 2), 0)
  assert.equal(starts.length, 0)
  retry = true
  voices.prepare(ctx, 'es', himeji, susukino)
  await ready()
  assert.ok(voices.play(ctx, destination, 'arriving', himeji, 10) > 0)
  assert.equal(starts.length, 3)
})
