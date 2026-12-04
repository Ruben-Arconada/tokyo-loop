import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { scheduleJingle } from '../src/audio/jingleSynth.ts'
import { VOICE_IDS, describeVoice, voiceDistance, voiceSpec } from '../src/audio/jingleVoices.ts'
import { STATION_JINGLE_DEFS, stationJingle, type Jingle } from '../src/data/jingles.ts'
import { RecordingContext, RecordingNode, RecordingParam, asAudioContext, asAudioNode } from './support/fakeAudioGraph.ts'

// ————————————————————————————————————————————————————————————————
// The jingle synthesiser, against a graph that only keeps records.
//
// What a fake graph can prove is bookkeeping, and bookkeeping is where a
// synth goes wrong without anybody hearing why: a note that never stops, an
// envelope left open (a click, or a drone for the rest of the session), a
// frequency that came out NaN — which is exactly how eleven stations played
// nothing for months — and a pass that builds so many nodes it costs a frame.
// What it SOUNDS like is measured elsewhere, in a muted browser
// (scripts/audio/measure-jingles.mjs).
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const JINGLES: Jingle[] = Object.keys(STATION_JINGLE_DEFS).map((id) => stationJingle(id)!)

const WHEN = 10
const VOLUME = 0.4

function schedule(jingle: Jingle) {
  const ctx = new RecordingContext()
  const dry = ctx.sink()
  const wet = ctx.sink()
  const result = scheduleJingle(asAudioContext(ctx), { dry: asAudioNode(dry), wet: asAudioNode(wet) }, jingle, WHEN, VOLUME)
  return { ctx, dry, wet, result }
}

/**
 * The most nodes one pass of a jingle may build. A pass is created in one go
 * on the main thread while the train stands at the platform — the legacy bell
 * built eight a note, at most 80 a pass — so this is the budget that keeps
 * that one go short. (Short on a desktop; on a phone it is the PerfLog's
 * `a:jingle` that says, see docs/JINGLES.md.)
 */
const NODE_BUDGET = 420
/** …and the most any single note may cost, so one rich voice cannot eat the budget of a busy tune. */
const NODES_PER_NOTE = 10

test('every source that is started is also stopped, after it starts and never before the pass begins', () => {
  for (const jingle of JINGLES) {
    const { ctx, result } = schedule(jingle)
    const sources = [...ctx.of('osc'), ...ctx.of('source')]
    assert.ok(sources.length > 0, jingle.station)
    for (const node of sources) {
      assert.notEqual(node.startedAt, null, `${jingle.station}: a ${node.kind} was built and never started`)
      assert.notEqual(node.stoppedAt, null, `${jingle.station}: a ${node.kind} was started and never stopped`)
      assert.ok(node.startedAt! >= WHEN - 1e-9, `${jingle.station}: a ${node.kind} starts before the pass`)
      assert.ok(node.stoppedAt! > node.startedAt!, `${jingle.station}: a ${node.kind} stops before it starts`)
      assert.ok(node.stoppedAt! <= result.tail + 1e-9, `${jingle.station}: a ${node.kind} outlives the tail the engine was told about`)
    }
  }
})

test('every envelope closes to exactly zero before its source stops — no click, no note left open', () => {
  for (const jingle of JINGLES) {
    const { ctx } = schedule(jingle)
    let envelopes = 0
    for (const source of [...ctx.of('osc'), ...ctx.of('source')]) {
      assert.equal(source.outputs.length, 1, `${jingle.station}: a ${source.kind} feeds ${source.outputs.length} things`)
      // The noise goes through its band first; the envelope is the gain after it.
      let next = source.outputs[0]
      while (!(next instanceof RecordingParam) && next.kind === 'biquad') next = next.outputs[0]
      assert.ok(!(next instanceof RecordingParam) && next.kind === 'gain', `${jingle.station}: a ${source.kind} is not followed by a gain`)
      // An LFO or an FM modulator drives a PARAMETER through its depth; it is never heard, so it has nothing to close.
      if (next.outputs.some((o) => o instanceof RecordingParam)) continue
      envelopes++
      const envelope = next.gain
      assert.deepEqual({ kind: envelope.events[0].kind, value: envelope.events[0].value }, { kind: 'set', value: 0 }, `${jingle.station}: an envelope does not start from silence`)
      assert.ok(Math.abs(envelope.events[0].time - source.startedAt!) < 1e-9, `${jingle.station}: an envelope opens at a different instant from its source`)
      const last = envelope.last!
      assert.equal(last.value, 0, `${jingle.station}: an envelope ends at ${last.value}`)
      assert.ok(last.time <= source.stoppedAt! + 1e-9, `${jingle.station}: a source stops ${(last.time - source.stoppedAt!).toFixed(3)} s before its envelope has closed`)
      // Times only ever move forward: an event scheduled behind the previous one is silently reordered by the browser.
      for (let i = 1; i < envelope.events.length; i++) {
        assert.ok(envelope.events[i].time >= envelope.events[i - 1].time, `${jingle.station}: an envelope goes back in time`)
      }
    }
    assert.ok(envelopes > 0, jingle.station)
  }
})

test('nothing is ever scheduled to NaN, and nothing ramps exponentially to zero or below', () => {
  // The legacy generator handed `undefined * ratio` to eleven stations and the
  // engine skipped the note without a word. Here a bad number is a failure.
  for (const jingle of JINGLES) {
    const { ctx } = schedule(jingle)
    for (const node of ctx.nodes) {
      for (const param of node.params) {
        assert.ok(Number.isFinite(param.value), `${jingle.station}: a ${node.kind} parameter is ${param.value}`)
        for (const e of param.events) {
          assert.ok(Number.isFinite(e.value) && Number.isFinite(e.time), `${jingle.station}: a ${node.kind} parameter is sent to ${e.value} at ${e.time}`)
          if (e.kind === 'exp') assert.ok(e.value > 0, `${jingle.station}: an exponential ramp to ${e.value}`)
        }
      }
    }
    for (const osc of ctx.of('osc')) {
      assert.ok(osc.frequency.value > 0 && osc.frequency.value < ctx.sampleRate / 2, `${jingle.station}: an oscillator at ${osc.frequency.value} Hz`)
    }
  }
})

test('a pass stays inside its node budget, and so does every note', () => {
  let heaviest = { station: '', nodes: 0 }
  for (const jingle of JINGLES) {
    const { ctx } = schedule(jingle)
    if (ctx.nodes.length > heaviest.nodes) heaviest = { station: jingle.station, nodes: ctx.nodes.length }
    assert.ok(ctx.nodes.length <= NODE_BUDGET, `${jingle.station} builds ${ctx.nodes.length} nodes a pass (budget ${NODE_BUDGET})`)
    // One buffer of stroke noise and one of held noise per context, however many notes use them.
    assert.ok(ctx.buffers <= 2, `${jingle.station} built ${ctx.buffers} noise buffers`)
  }
  for (const id of VOICE_IDS) {
    const spec = voiceSpec(id)
    const perNote = spec.ops.reduce((n, op) => n + 2 + (op.fm ? 2 : 0), 0) + (spec.filter ? 1 : 0) + (spec.noise ? 3 : 0)
    assert.ok(perNote <= NODES_PER_NOTE, `${id} costs ${perNote} nodes a note (limit ${NODES_PER_NOTE})`)
    assert.ok(perNote > 0, `${id} makes no sound`)
  }
  // The budget is a ceiling with room, not a number nobody is near.
  assert.ok(heaviest.nodes > NODE_BUDGET * 0.5, `the heaviest pass (${heaviest.station}, ${heaviest.nodes}) is far under the budget: tighten it`)
})

/** The panner a part's bus plays into, through its DC blocker if it has one; null for any other gain. */
function busPanner(gain: RecordingNode, panners: RecordingNode[]): RecordingNode | null {
  if (gain.outputs.length !== 1) return null
  let next = gain.outputs[0]
  if (!(next instanceof RecordingParam) && next.kind === 'biquad' && next.type === 'highpass' && next.outputs.length === 1) next = next.outputs[0]
  return !(next instanceof RecordingParam) && panners.includes(next) ? next : null
}

test('one part is one bus and one panner, into the dry path and the reverb send', () => {
  for (const jingle of JINGLES) {
    const { ctx, dry, wet } = schedule(jingle)
    const panners = ctx.of('panner')
    const sounding = jingle.parts.filter((p) => p.notes.length > 0)
    assert.equal(panners.length, sounding.length, jingle.station)
    for (const [i, panner] of panners.entries()) {
      // By identity: the two sinks are indistinguishable to deepEqual, which passed [wet, dry] and [dry, dry] alike.
      assert.equal(panner.outputs.length, 2, `${jingle.station}: part ${i} feeds ${panner.outputs.length} things`)
      assert.ok(panner.outputs[0] === dry && panner.outputs[1] === wet, `${jingle.station}: part ${i} is not routed dry + wet`)
      assert.equal(panner.pan.value, sounding[i].pan)
    }
    // Every bus sits at volume × the part's level × the voice's trim (a tremolo breathes around it).
    const buses = ctx.of('gain').filter((g) => busPanner(g, panners) !== null)
    assert.equal(buses.length, sounding.length, jingle.station)
    for (const [i, bus] of buses.entries()) {
      const spec = voiceSpec(sounding[i].voice)
      const level = VOLUME * sounding[i].gain * spec.level
      const expected = spec.tremolo ? level * (1 - spec.tremolo.depth / 2) : level
      assert.ok(Math.abs(bus.gain.value - expected) < 1e-9, `${jingle.station}: part ${i} bus at ${bus.gain.value}, expected ${expected}`)
      // A 1:1 FM pair puts a sideband on 0 Hz; that part, and only that part, passes a DC blocker on its way out.
      const oneToOne = spec.ops.some((op) => op.fm?.ratio === 1)
      const blocker = bus.outputs[0] as RecordingNode
      assert.equal(blocker.kind === 'biquad', oneToOne, `${jingle.station}: part ${i} (${sounding[i].voice}) ${oneToOne ? 'has no' : 'has a'} DC blocker`)
      if (oneToOne) {
        assert.equal(blocker.type, 'highpass')
        assert.equal(blocker.frequency.value, 20)
        // Q is in dB for a high-pass: −3.01 is Butterworth, flat to the corner with no bump.
        assert.equal(blocker.Q.value, -3.01)
      }
    }
  }
  // It exists at all: the electric piano is the one voice with a 1:1 pair today, and it leads Fukuoka.
  assert.ok(VOICE_IDS.some((id) => voiceSpec(id).ops.some((op) => op.fm?.ratio === 1)))
})

test('a held noise never meets itself: no noise source plays for longer than its buffer', () => {
  // The surf and the breath used to loop one second, so a four-second wave came round four times identically.
  for (const jingle of JINGLES) {
    const { ctx } = schedule(jingle)
    for (const src of ctx.of('source')) {
      const buffer = src.buffer as { duration: number }
      assert.ok(src.loop, `${jingle.station}: a noise source that does not loop`)
      assert.ok(src.stoppedAt! - src.startedAt! <= buffer.duration, `${jingle.station}: a noise plays ${(src.stoppedAt! - src.startedAt!).toFixed(2)} s from a ${buffer.duration} s buffer`)
    }
  }
})

test('a pass can be cut: stop(at) brings every source still due forward to `at`, and lengthens nothing', () => {
  for (const jingle of JINGLES) {
    const { ctx, result } = schedule(jingle)
    const sources = [...ctx.of('osc'), ...ctx.of('source')]
    const due = new Map(sources.map((s) => [s, s.stoppedAt!]))
    const at = WHEN + jingle.duration / 3
    result.stop(at)
    for (const s of sources) {
      const was = due.get(s)!
      if (was <= at) {
        // Already due earlier: a second stop() would REPLACE that time, so it is not called at all.
        assert.equal(s.stops, 1, `${jingle.station}: a ${s.kind} due at ${was.toFixed(2)} was stopped again`)
        assert.equal(s.stoppedAt, was)
      } else {
        assert.equal(s.stoppedAt, at, `${jingle.station}: a ${s.kind} due at ${was.toFixed(2)} runs past the cut`)
      }
    }
    // A note not yet begun is stopped too — the browser then never plays it.
    assert.ok(sources.some((s) => s.startedAt! > at && s.stoppedAt === at), `${jingle.station}: no later note was cut`)
    // Cutting again later changes nothing; cutting earlier still takes.
    const cutAt = (limit: number) => sources.every((s) => s.stoppedAt === Math.min(due.get(s)!, limit))
    result.stop(at + 1)
    assert.ok(cutAt(at), `${jingle.station}: a later cut moved a source`)
    result.stop(WHEN)
    assert.ok(cutAt(WHEN), `${jingle.station}: an earlier cut did not take`)
  }
})

test('the engine is told the truth: the written length, and a tail that covers the last ring', () => {
  for (const jingle of JINGLES) {
    const { result } = schedule(jingle)
    assert.equal(result.duration, jingle.duration)
    // A short struck voice (a marimba) is silent before its last WRITTEN note is over; the tail is when the sound ends, not the bar.
    const lastOnset = Math.max(...jingle.parts.flatMap((p) => p.notes.map((n) => n.start)))
    assert.ok(result.tail > WHEN + lastOnset, `${jingle.station}: the tail ends before the last note begins`)
    // The longest voice (the temple bell) rings five seconds; a tail far beyond the tune means a note was mis-timed.
    assert.ok(result.tail <= WHEN + jingle.duration + 6, `${jingle.station}: something rings ${(result.tail - WHEN - jingle.duration).toFixed(1)} s past the tune`)
  }
})

test('scheduling draws nothing: the same jingle builds the same graph, and Math.random is never asked', (t) => {
  t.mock.method(Math, 'random', () => {
    throw new Error('a jingle asked for a random number')
  })
  const print = (jingle: Jingle) => {
    const { ctx } = schedule(jingle)
    return JSON.stringify(
      ctx.nodes.map((n) => [n.kind, n.type, n.startedAt, n.stoppedAt, n.params.map((p) => [p.value, p.events.map((e) => [e.kind, e.value, e.time])])]),
    )
  }
  for (const jingle of JINGLES) assert.equal(print(jingle), print(jingle), jingle.station)
})

test('no per-frame work and no world: the synth and the scores own no timer, no clock, and reach nothing but each other', () => {
  const FILES = { 'jingleSynth.ts': '../src/audio/jingleSynth.ts', 'jingleVoices.ts': '../src/audio/jingleVoices.ts', 'jingles.ts': '../src/data/jingles.ts' }
  for (const [name, file] of Object.entries(FILES)) {
    const source = readFileSync(join(here, file), 'utf8')
    // No clock of their own, and nothing of the world's: the seed reaches a module only through
    // game/Rng (WORLD_SEED, the streams, the hash) or by reading the URL itself — through the
    // location, the document or the global object. (A list cannot be complete: the per-world
    // processes of `?seed=` in test/jingles.test.ts are the real guard; this one names the obvious.)
    for (const banned of ['requestAnimationFrame', 'setInterval', 'setTimeout', 'performance.now', 'Date.now', 'Math.random', 'worldStream', 'localStorage', 'WORLD_SEED', 'hashString', 'mulberry32', 'game/Rng', 'new Rng(', 'location', 'document.', 'documentURI', 'baseURI', 'URLSearchParams', 'globalThis']) {
      assert.ok(!source.includes(banned), `${name} uses ${banned}`)
    }
    // Every import names one of the three — that is what makes the test above complete: whatever
    // the seed could arrive through would have to be imported first. (Type-only imports included.)
    const specifiers = [...source.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm), ...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1])
    for (const spec of specifiers) {
      const target = spec.split('/').pop()!
      assert.ok(target in FILES && spec.startsWith('.'), `${name} imports ${spec}`)
    }
  }
  // The published melodies are the other half of `?jingles=`: they may draw from their own seeded
  // artwork stream (mulberry32 over a fixed per-station hash), never from the world's.
  const legacy = readFileSync(join(here, '../src/data/melodies.ts'), 'utf8')
  for (const banned of ['worldStream', 'WORLD_SEED', 'new Rng(', 'Math.random', 'location', 'document.', 'documentURI', 'baseURI', 'URLSearchParams', 'globalThis']) {
    assert.ok(!legacy.includes(banned), `melodies.ts uses ${banned}`)
  }
})

test('the voice table: every voice can be described, is like itself and unlike the others', () => {
  for (const a of VOICE_IDS) {
    const d = describeVoice(a)
    assert.ok(d.brightness >= 1 && Number.isFinite(d.brightness), `${a}: brightness ${d.brightness}`)
    assert.ok(d.attack > 0 && d.attack < 1, `${a}: attack ${d.attack}`)
    assert.ok(d.noisy >= 0 && d.noisy <= 1, `${a}: noise share ${d.noisy}`)
    assert.equal(voiceDistance(a, a), 0)
    for (const b of VOICE_IDS) {
      if (a === b) continue
      const dist = voiceDistance(a, b)
      assert.ok(dist >= 0.2 && dist <= 1, `${a} ~ ${b}: ${dist}`)
      assert.equal(dist, voiceDistance(b, a), `${a} ~ ${b} is not symmetric`)
    }
  }
})

test('every voice in the table is played by some jingle — an instrument nobody plays is dead weight in the bundle', () => {
  const played = new Set(JINGLES.flatMap((j) => j.parts.map((p) => p.voice)))
  for (const id of VOICE_IDS) assert.ok(played.has(id), `${id} is in the voice table and in no score`)
})
