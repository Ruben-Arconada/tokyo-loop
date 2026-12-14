import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { AudioEngine, CAB_MUFFLE_HZ, JINGLE_LEAD_S, OPEN_AIR_HZ, STREET_SOUND, streetGainFor } from '../src/audio/AudioEngine.ts'
import { ATTENTION_CHIME, RETRO_FANFARE, getStationMelody, type PlayableNote } from '../src/data/melodies.ts'
import { stationJingle } from '../src/data/jingles.ts'
import { frameDrivesAmbient } from '../src/game/pauseAudio.ts'
import { Track, trenchPortalOffset } from '../src/game/Track.ts'

// ————————————————————————————————————————————————————————————————
// The audio engine, against a Web Audio graph that only keeps records.
//
// Nothing here can hear anything. What it CAN check is the class of bug the
// 0.2.4 audit kept finding in this file, which is never "the sound is wrong"
// and always "the bookkeeping is": a source started on every frame, a timer
// that outlives the announcement it belonged to, a note scheduled on a clock
// that has stopped. Those are facts about which nodes get built, when they
// are started and what is plugged into what — and a fake graph records
// exactly that.
//
// The two clocks are separate on purpose. `advance()` moves the wall clock
// (timers) always and the audio clock only while the context is running —
// which is the whole mechanism behind half of these: a suspended context
// freezes `currentTime` while timers go on firing, so anything they schedule
// lands on one instant.
//
// Nearly every test below fails against the engine as it was at 5fd2cbf —
// that is what they are for. The few marked GUARD would have passed: they pin
// behaviour the fixes had to leave exactly as it was.
// ————————————————————————————————————————————————————————————————

type Ev = { kind: 'set' | 'target' | 'linear' | 'exp'; value: number; time: number; tc?: number }

class FakeParam {
  value: number
  events: Ev[] = []
  /** Nodes plugged INTO this parameter (an LFO, say) — their output is added to it. */
  inputs: FakeNode[] = []
  constructor(value: number) {
    this.value = value
  }
  setValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'set', value, time })
    return this
  }
  setTargetAtTime(value: number, time: number, tc: number) {
    this.events.push({ kind: 'target', value, time, tc })
    return this
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'linear', value, time })
    return this
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'exp', value, time })
    return this
  }
  cancelScheduledValues(time: number) {
    this.events = this.events.filter((e) => e.time < time)
    return this
  }
  /** Where the parameter is headed once everything scheduled so far has run. */
  get heading(): number {
    if (this.events.length === 0) return this.value
    return [...this.events].sort((a, b) => a.time - b.time)[this.events.length - 1].value
  }
}

class FakeNode {
  kind: string
  ctx: FakeContext
  outputs: (FakeNode | FakeParam)[] = []
  type = ''
  buffer: any = null
  loop = false
  curve: unknown = null
  started: { when: number; offset?: number; duration?: number } | null = null
  stoppedAt: number | null = null
  // Not every node has every one of these; the engine only touches the ones that exist on the real thing.
  gain!: FakeParam
  frequency!: FakeParam
  Q!: FakeParam
  detune!: FakeParam
  pan!: FakeParam
  playbackRate!: FakeParam
  delayTime!: FakeParam
  constructor(ctx: FakeContext, kind: string, params: Record<string, number>) {
    this.ctx = ctx
    this.kind = kind
    for (const [name, value] of Object.entries(params)) (this as any)[name] = new FakeParam(value)
  }
  connect(dst: FakeNode | FakeParam) {
    this.outputs.push(dst)
    if (dst instanceof FakeParam) dst.inputs.push(this)
    return dst
  }
  disconnect() {
    this.outputs.length = 0
  }
  start(when = 0, offset?: number, duration?: number) {
    this.started = { when: Math.max(when, this.ctx.currentTime), offset, duration }
    this.ctx.starts++
  }
  stop(when?: number) {
    this.stoppedAt = when ?? this.ctx.currentTime
  }
}

class FakeContext {
  static last: FakeContext
  currentTime = 0
  state = 'running'
  sampleRate = 8000
  destination: FakeNode
  nodes: FakeNode[] = []
  starts = 0
  resumes = 0
  suspends = 0
  /** Real suspend() is asynchronous: the state only flips later. Set to model the window in between. */
  suspendLands = true
  constructor() {
    FakeContext.last = this
    this.destination = new FakeNode(this, 'destination', {})
  }
  private make(kind: string, params: Record<string, number>) {
    const node = new FakeNode(this, kind, params)
    this.nodes.push(node)
    return node
  }
  createGain() {
    return this.make('gain', { gain: 1 })
  }
  createBiquadFilter() {
    return this.make('biquad', { frequency: 350, Q: 1, gain: 0, detune: 0 })
  }
  createBufferSource() {
    return this.make('source', { playbackRate: 1, detune: 0 })
  }
  createOscillator() {
    return this.make('osc', { frequency: 440, detune: 0 })
  }
  createStereoPanner() {
    return this.make('panner', { pan: 0 })
  }
  createDelay() {
    return this.make('delay', { delayTime: 0 })
  }
  createConvolver() {
    return this.make('convolver', {})
  }
  createWaveShaper() {
    return this.make('shaper', {})
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length))
    return { length, sampleRate, duration: length / sampleRate, getChannelData: (channel: number) => data[channel] }
  }
  resume() {
    this.resumes++
    this.state = 'running'
    return Promise.resolve()
  }
  suspend() {
    this.suspends++
    if (this.suspendLands) this.state = 'suspended'
    return Promise.resolve()
  }
}

// The browser, as far as the engine looks at it. Set after the imports on
// purpose: Rng.ts reads `window.location` at import time if a window exists.
const listeners: Record<string, (() => void)[]> = {}
const listen = (type: string, fn: () => void) => void (listeners[type] ??= []).push(fn)
const g = globalThis as any
g.window = g
g.document = { hidden: false, addEventListener: listen }
g.addEventListener = listen
g.AudioContext = FakeContext

const priv = (engine: AudioEngine) => engine as any

function boot(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const key of Object.keys(listeners)) delete listeners[key]
  g.document.hidden = false
  const engine = new AudioEngine()
  engine.unlock()
  return { engine, ctx: FakeContext.last }
}

/** Wall clock and audio clock together — the audio one only while the context is running. */
function advance(t: TestContext, ctx: FakeContext, seconds: number) {
  const STEP_MS = 10
  for (let ms = 0; ms < Math.round(seconds * 1000); ms += STEP_MS) {
    if (ctx.state === 'running') ctx.currentTime = Math.round((ctx.currentTime + STEP_MS / 1000) * 1000) / 1000
    t.mock.timers.tick(STEP_MS)
  }
}

/** What Game does on visibilitychange. */
function hide(engine: AudioEngine) {
  g.document.hidden = true
  engine.setBackgrounded(true)
}
function show(engine: AudioEngine) {
  g.document.hidden = false
  engine.setBackgrounded(false)
}

const oscillators = (ctx: FakeContext) => ctx.nodes.filter((n) => n.kind === 'osc' && n.started)
const sum = (notes: PlayableNote[]) => notes.reduce((n, note) => n + note.duration, 0)

/** A bell-timbre note is two fundamentals and two partials. */
const OSCS_PER_BELL_NOTE = 4
const MELODY = getStationMelody('tokyo')
const MELODY_OSCS = MELODY.filter((n) => n.freq).length * OSCS_PER_BELL_NOTE
const melodyPasses = (ctx: FakeContext, since: number) => (oscillators(ctx).length - since) / MELODY_OSCS

// ————————————————————————————————————————————————————————————————
// AUD-3 — brake air
// ————————————————————————————————————————————————————————————————

/** The BC needle exactly as CabInterior moves it, as the per-frame steps Game hands to brakeAir (×12). */
function needle(from: number, to: number, fps: number, seconds = 1.2): number[] {
  const steps: number[] = []
  let shown = from
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const before = shown
    shown += (to - shown) * (1 - Math.exp(-4 / fps))
    steps.push((shown - before) * 12)
  }
  return steps
}

/** Drives one gesture and returns the loudest level the hiss was sent toward. */
function hissPeak(engine: AudioEngine, ctx: FakeContext, from: number, to: number, fps: number): number {
  const level = priv(engine).brakeAirGain.gain as FakeParam
  let peak = 0
  for (const step of needle(from, to, fps)) {
    engine.brakeAir(step, 1 / fps)
    for (const e of level.events) if (e.time >= ctx.currentTime - 1e-9) peak = Math.max(peak, e.value)
    ctx.currentTime += 1 / fps
  }
  return peak
}

test('brake air: an emergency application builds no node and starts no source', (t) => {
  const { engine, ctx } = boot(t)
  const nodes = ctx.nodes.length
  const starts = ctx.starts
  const peak = hissPeak(engine, ctx, 0, 0.46, 60)
  // It used to be 44 BufferSources, 44 filters and 44 gains for this one gesture.
  assert.equal(ctx.nodes.length, nodes)
  assert.equal(ctx.starts, starts)
  assert.ok(peak > 0.05, `the hiss never opened (peak ${peak})`)
})

test('brake air: the level does not depend on the frame rate', (t) => {
  const { engine, ctx } = boot(t)
  for (const [from, to] of [[0, 0.0575], [0, 0.46], [0.46, 0], [0.3, 0]]) {
    const at = [30, 60, 120].map((fps) => {
      ctx.currentTime += 5 // let the previous gesture's release run out
      return hissPeak(engine, ctx, from, to, fps)
    })
    for (const peak of at) assert.ok(Math.abs(peak / at[1] - 1) < 0.03, `${from}→${to}: ${at.map((p) => p.toFixed(4)).join(' / ')} at 30/60/120 fps`)
  }
})

test('brake air: it is as loud as the stack of one-shots it replaces was at 60 fps', (t) => {
  // What the old code SOUNDED like is not in the old code: it started a hiss
  // per frame and the ear got their sum. These peaks are that sum, simulated
  // from the old envelopes as power at 60 fps. The fix removes the stack, not
  // the loudness — within 1.5 dB, which is finer than anyone tuned it.
  const { engine, ctx } = boot(t)
  const stacked: [string, number, number, number][] = [
    ['one notch on', 0, 0.0575, 0.0318],
    ['emergency on', 0, 0.46, 0.0796],
    ['emergency off', 0.46, 0, 0.096],
    ['holding brake on', 0, 0.3, 0.0614],
    ['holding brake off', 0.3, 0, 0.0741],
    ['one notch off', 0.0575, 0, 0.0402],
  ]
  for (const [name, from, to, was] of stacked) {
    ctx.currentTime += 5
    const db = 20 * Math.log10(hissPeak(engine, ctx, from, to, 60) / was)
    assert.ok(Math.abs(db) < 1.5, `${name}: ${db.toFixed(2)} dB from the old stack`)
  }
})

test('brake air: every frame leaves exactly one release armed, so the hiss cannot stick open', (t) => {
  const { engine, ctx } = boot(t)
  const level = priv(engine).brakeAirGain.gain as FakeParam
  for (const step of needle(0, 0.46, 60).slice(0, 10)) {
    engine.brakeAir(step, 1 / 60)
    const ahead = level.events.filter((e) => e.time > ctx.currentTime)
    assert.equal(ahead.length, 1, 'stale releases were left on the timeline')
    assert.equal(ahead[0].value, 0)
    assert.ok(ahead[0].time - ctx.currentTime < 0.1)
    ctx.currentTime += 1 / 60
  }
  // The calls stop here — the camera left the cab. Nothing else is needed for silence.
  assert.equal(level.heading, 0)
})

test('brake air: releasing is darker than applying, and the filter is set, never swept', (t) => {
  const { engine, ctx } = boot(t)
  const cutoff = priv(engine).brakeAirFilter.frequency as FakeParam
  hissPeak(engine, ctx, 0, 0.46, 60)
  const applying = cutoff.value
  hissPeak(engine, ctx, 0.46, 0, 60)
  assert.ok(cutoff.value < applying)
  hissPeak(engine, ctx, 0, 0.3, 60)
  assert.equal(cutoff.value, applying)
  // An automated cutoff leaves the biquad on its per-sample path for good.
  assert.equal(cutoff.events.length, 0)
})

test('brake air: a resting needle costs nothing, and neither does a stopped clock', (t) => {
  const { engine, ctx } = boot(t)
  const level = priv(engine).brakeAirGain.gain as FakeParam
  for (let i = 0; i < 60; i++) engine.brakeAir(0, 1 / 60)
  engine.brakeAir(0.0001, 1 / 60) // under the old 0.02-per-frame floor
  assert.equal(level.events.length, 0)
  ctx.state = 'suspended'
  engine.brakeAir(0.3, 1 / 60)
  assert.equal(level.events.length, 0)
  ctx.state = 'running'
  engine.setMuted(true)
  engine.brakeAir(0.3, 1 / 60)
  assert.equal(level.events.length, 0)
})

test('brake air: without a dt it measures the frame itself, and agrees with being told', (t) => {
  const { engine, ctx } = boot(t)
  let now = 1000
  t.mock.method(performance, 'now', () => now)
  const level = priv(engine).brakeAirGain.gain as FakeParam
  const steps = needle(0, 0.0575, 60)
  engine.brakeAir(steps[0]) // first call: nothing to measure from
  now += 1000 / 60
  ctx.currentTime += 1 / 60
  engine.brakeAir(steps[1])
  const measured = level.events.find((e) => e.time === ctx.currentTime && e.value > 0)!.value
  ctx.currentTime += 5
  engine.brakeAir(steps[1], 1 / 60)
  const told = level.events.find((e) => e.time === ctx.currentTime && e.value > 0)!.value
  assert.ok(Math.abs(measured / told - 1) < 1e-6, `${measured} vs ${told}`)
})

// ————————————————————————————————————————————————————————————————
// PA — nonverbal fallback and cancellation
// ————————————————————————————————————————————————————————————————

test('PA: without a station the four cues keep their local chimes', (t) => {
  const requests = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network request') })
  const { engine, ctx } = boot(t)
  const sources = () => ctx.nodes.filter((node) => node.kind === 'source').length
  const bed = sources()
  for (const opts of [{ kind: 'depart', fanfare: true }, { kind: 'arriving' }, { kind: 'closing' }, { kind: 'depart' }]) {
    const before = oscillators(ctx).length
    engine.announce(opts)
    advance(t, ctx, 4)
    assert.ok(oscillators(ctx).length >= before + ATTENTION_CHIME.length)
    assert.equal(sources(), bed, 'a cue started a sample')
    assert.equal(engine.isAnnouncing, false)
  }
  assert.equal(requests.mock.callCount(), 0)
  assert.equal('preloadAnnouncements' in engine, false)
})

test('PA: never restore retired recordings or platform speech synthesis', () => {
  for (const file of ['AudioEngine', 'stationVoices']) {
    const source = readFileSync(new URL('../src/audio/' + file + '.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(source, /speechSynthesis|SpeechSynthesisUtterance|paClips|audio\/pa\//)
  }
})

test('PA: stale and superseded chimes are skipped, the following valid cue plays', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.starts
  engine.announce({ kind: 'depart' })
  const one = ctx.starts - before
  engine.announce({ kind: 'arriving', valid: () => false })
  engine.announce({ kind: 'closing', valid: () => false })
  engine.announce({ kind: 'closing' })
  advance(t, ctx, 6)
  assert.ok(one > 0)
  assert.equal(ctx.starts - before, 2 * one)
  assert.equal(engine.isAnnouncing, false)
})

// ————————————————————————————————————————————————————————————————
// AUD-2 / LIFE-4 — the background
// ————————————————————————————————————————————————————————————————

for (const timersRun of [false, true]) {
  test(`background: pending cues stay cancelled when hidden timers ${timersRun ? 'run' : 'freeze'}`, (t) => {
    const { engine, ctx } = boot(t)
    engine.announce({ kind: 'arriving' })
    engine.announce({ kind: 'closing' })
    advance(t, ctx, 0.1)
    const starts = ctx.starts
    hide(engine)
    assert.equal(engine.isAnnouncing, false)
    assert.equal(priv(engine).paBedGain.gain.heading, 0)
    if (timersRun) advance(t, ctx, 30)
    show(engine)
    advance(t, ctx, 10)
    assert.equal(ctx.starts, starts, 'a queued chime played after hiding')
    assert.equal(engine.isAnnouncing, false)
  })
}

test('background: a timer that announces behind a hidden page is dropped', (t) => {
  const { engine, ctx } = boot(t)
  hide(engine)
  const nodes = ctx.nodes.length
  engine.announce({ fanfare: true }) // the welcome cue, 500 ms after Start
  advance(t, ctx, 20)
  assert.equal(ctx.nodes.length, nodes)
  assert.equal(engine.isAnnouncing, false)
})

test('background: coming back asks for a resume even if the suspension has not landed yet', (t) => {
  const { engine, ctx } = boot(t)
  ctx.suspendLands = false // hidden and shown again before suspend() resolved
  hide(engine)
  const resumes = ctx.resumes
  show(engine)
  assert.equal(ctx.resumes, resumes + 1)
})

test('announcements: a gap left behind by an aborted one cannot end the next', (t) => {
  const { engine, ctx } = boot(t)
  engine.announce({ kind: 'first' }) // chime only
  advance(t, ctx, 0.8) // it has finished and its 1.4 s gap is running
  hide(engine)
  show(engine)
  engine.announce({ kind: 'second' })
  advance(t, ctx, 1.5) // only the first gap is due
  const starts = ctx.starts
  assert.equal(engine.isAnnouncing, true, 'the stale gap cleared the flag under a live announcement')
  // …so that a third cannot start on top of it.
  engine.announce({ kind: 'third' })
  assert.equal(ctx.starts, starts)
})

test('melody loop: started behind a hidden page it waits, and plays once on return', (t) => {
  const { engine, ctx } = boot(t)
  hide(engine)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4) // Game's timer, 640 ms after the doors opened
  advance(t, ctx, 30)
  // It used to lay one more copy on the same frozen instant every six seconds.
  assert.equal(melodyPasses(ctx, before), 0)
  assert.equal(priv(engine).melodyLoopHandle, null, 'the loop is polling in the background')
  show(engine)
  advance(t, ctx, 1)
  assert.equal(melodyPasses(ctx, before), 1)
})

test('melody loop: a loop that was playing survives the background without doubling up', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 1)
  hide(engine)
  assert.equal(priv(engine).melodyLoopHandle, null, 'the loop kept a timer running behind the hidden page')
  advance(t, ctx, 60)
  assert.equal(melodyPasses(ctx, before), 1)
  show(engine)
  const firstPassEnds = 0.02 + sum(MELODY)
  // Back on the platform the first pass still has most of itself to play.
  advance(t, ctx, firstPassEnds - 1 - 0.5)
  assert.equal(melodyPasses(ctx, before), 1, 'a second pass started on top of the first')
  advance(t, ctx, 2)
  assert.equal(melodyPasses(ctx, before), 2, 'the doors are still open: the loop should have picked up')
  const secondPass = oscillators(ctx).slice(before + MELODY_OSCS)
  assert.ok(Math.min(...secondPass.map((o) => o.started!.when)) >= firstPassEnds + 0.4)
})

test('melody loop: its ordinary cadence is unchanged, and stop still means stop', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  const pass = 0.02 + sum(MELODY)
  advance(t, ctx, pass + 0.6)
  assert.equal(melodyPasses(ctx, before), 1)
  advance(t, ctx, 0.2)
  assert.equal(melodyPasses(ctx, before), 2)
  engine.stopMelodyLoop()
  advance(t, ctx, 60)
  assert.equal(melodyPasses(ctx, before), 2)
  // …and nothing that wakes a parked loop can bring a stopped one back.
  hide(engine)
  show(engine)
  engine.setGamePaused(true)
  engine.setGamePaused(false)
  for (const fn of listeners.pointerdown ?? []) fn()
  advance(t, ctx, 60)
  assert.equal(melodyPasses(ctx, before), 2)
})

test('background: the engine\'s own visibility listener does not undo the suspension on the way out', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 1)
  hide(engine) // Game's listener runs first…
  const resumes = ctx.resumes
  for (const fn of listeners.visibilitychange ?? []) fn() // …then the engine's, for the same event
  assert.equal(ctx.resumes, resumes, 'the context was resumed behind a hidden page')
  assert.equal(ctx.state, 'suspended')
  advance(t, ctx, 30)
  assert.equal(melodyPasses(ctx, before), 1)
  // On the way back the same listener is the safety net if Game's never fires.
  g.document.hidden = false
  for (const fn of listeners.visibilitychange ?? []) fn()
  assert.equal(ctx.state, 'running')
  advance(t, ctx, sum(MELODY) + 2)
  assert.equal(melodyPasses(ctx, before), 2)
})

test('melody loop: muting parks it and unmuting brings it back while the doors are open', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 2)
  engine.setMuted(true)
  advance(t, ctx, 40)
  assert.equal(melodyPasses(ctx, before), 1)
  engine.setMuted(false)
  advance(t, ctx, 1)
  assert.equal(melodyPasses(ctx, before), 2)
})

// ————————————————————————————————————————————————————————————————
// The composed jingles ride the same loop
//
// A station jingle (data/jingles.ts) is scheduled by jingleSynth, not by
// playMelody, but everything that makes the loop safe — it parks behind a
// hidden page, under the mute and under the pause menu, and stop means stop —
// belongs to the loop, not to what it plays. These pin that the second kind
// of pass inherits all of it.
// ————————————————————————————————————————————————————————————————

const JINGLE = stationJingle('tokyo')!
/** jingleSynth builds one panner per part per pass (playMelody builds panners too: these counts hold while no drawn melody plays). */
const jinglePasses = (ctx: FakeContext, since: number) => (ctx.nodes.filter((n) => n.kind === 'panner').length - since) / JINGLE.parts.length
const panners = (ctx: FakeContext) => ctx.nodes.filter((n) => n.kind === 'panner').length

/**
 * Identity, not deepEqual: two different nodes each drag the whole graph
 * behind them (node → context → every node), and a deep comparison of those
 * does not fail — it never comes back.
 */
const feeds = (node: FakeNode, ...targets: FakeNode[]) => node.outputs.length === targets.length && targets.every((target, i) => node.outputs[i] === target)
/** The gains feeding the platform's speaker and only that speaker. */
const platformBuses = (engine: AudioEngine, nodes: FakeNode[]) => nodes.filter((n) => n.kind === 'gain' && feeds(n, priv(engine).station.music))

test('jingle loop: a composed jingle repeats on its written length plus the gap, and stop means stop', (t) => {
  const { engine, ctx } = boot(t)
  const before = panners(ctx)
  engine.startJingleLoop(JINGLE)
  const pass = JINGLE_LEAD_S + JINGLE.duration
  advance(t, ctx, pass + 0.6)
  assert.equal(jinglePasses(ctx, before), 1)
  advance(t, ctx, 0.2)
  assert.equal(jinglePasses(ctx, before), 2)
  engine.stopMelodyLoop()
  advance(t, ctx, 60)
  assert.equal(jinglePasses(ctx, before), 2)
  hide(engine)
  show(engine)
  engine.setGamePaused(true)
  engine.setGamePaused(false)
  advance(t, ctx, 60)
  assert.equal(jinglePasses(ctx, before), 2)
})

test('jingle loop: behind a hidden page, under the mute and under the pause menu it waits, and comes back once', (t) => {
  const { engine, ctx } = boot(t)
  const before = panners(ctx)
  hide(engine)
  engine.startJingleLoop(JINGLE)
  advance(t, ctx, 30)
  assert.equal(jinglePasses(ctx, before), 0, 'a jingle was scheduled into a suspended context')
  show(engine)
  advance(t, ctx, 1)
  assert.equal(jinglePasses(ctx, before), 1)
  engine.setMuted(true)
  advance(t, ctx, 40)
  assert.equal(jinglePasses(ctx, before), 1)
  engine.setMuted(false)
  advance(t, ctx, 1)
  assert.equal(jinglePasses(ctx, before), 2)
  engine.setGamePaused(true)
  advance(t, ctx, 40)
  assert.equal(jinglePasses(ctx, before), 2)
  engine.setGamePaused(false)
  advance(t, ctx, 1)
  assert.equal(jinglePasses(ctx, before), 3)
})

test('jingle loop: starting one replaces the other kind — a platform never plays two melodies', (t) => {
  // Both kinds share ONE loop slot, so what this pins is that it stays one: a jingle given a
  // slot or a timer of its own, with the legacy loop left running beside it, is two melodies.
  const { engine, ctx } = boot(t)
  // The bell's inharmonic partial (×2.76) is a frequency no jingle voice plays: every one built is a legacy note.
  const partials = new Set(MELODY.filter((n) => n.freq).map((n) => n.freq! * 2.76))
  const legacyNotes = (nodes: FakeNode[]) => nodes.filter((n) => n.kind === 'osc' && partials.has(n.frequency.value)).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 1)
  assert.equal(legacyNotes(ctx.nodes), MELODY.filter((n) => n.freq).length, 'the probe cannot see a legacy pass')
  const before = panners(ctx)
  const switched = ctx.nodes.length
  engine.startJingleLoop(JINGLE)
  advance(t, ctx, 60)
  assert.ok(jinglePasses(ctx, before) >= 5)
  // The legacy melody got its one pass and never another.
  assert.equal(legacyNotes(ctx.nodes.slice(switched)), 0, 'the legacy melody went on looping under the jingle that replaced it')
  const bell = oscillators(ctx).filter((o) => o.type === 'sine' || o.type === 'triangle').length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  const after = ctx.nodes.length
  advance(t, ctx, 60)
  // The jingle's bass sits under 200 Hz; the drawn melody never goes there.
  const low = ctx.nodes.slice(after).filter((n) => n.kind === 'osc' && n.frequency.value < 200)
  assert.equal(low.length, 0, 'the jingle went on looping under the melody that replaced it')
  assert.ok(oscillators(ctx).length > bell)
})

test('playJingle: one pass through a unity bus into the platform loudspeaker, and nothing at all when it cannot be heard', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  const length = engine.playJingle(JINGLE)
  assert.ok(Math.abs(length - (JINGLE_LEAD_S + JINGLE.duration)) < 1e-9)
  const built = ctx.nodes.slice(before)
  const parts = built.filter((n) => n.kind === 'panner')
  assert.equal(parts.length, JINGLE.parts.length)
  // The routing the parts used to have, with one gain of 1 in it: the bus is what lets the listening screen cut a pass.
  const buses = platformBuses(engine, built)
  assert.equal(buses.length, 1, 'one pass, one bus')
  const [bus] = buses
  assert.equal(bus.gain.value, 1)
  assert.equal(bus.gain.events.length, 0, 'the game turned a platform pass down')
  for (const panner of parts) assert.ok(feeds(panner, bus), 'a part is not routed through the pass bus')
  // The scheduled start is the lead ahead of now: a slow build does not eat the accompaniment's first attack.
  const firstStart = Math.min(...built.filter((n) => n.started).map((n) => n.started!.when))
  assert.ok(Math.abs(firstStart - (ctx.currentTime + JINGLE_LEAD_S)) < 1e-9)
  assert.ok(JINGLE_LEAD_S >= 0.08, 'the lead is shorter than a slow phone takes to build a pass')
  // Muted, hidden, or before the first tap: the listening screen is told 0 and no node is built.
  engine.setMuted(true)
  const muted = ctx.nodes.length
  assert.equal(engine.playJingle(JINGLE), 0)
  assert.equal(ctx.nodes.length, muted)
  engine.setMuted(false)
  hide(engine)
  assert.equal(engine.playJingle(JINGLE), 0)
  assert.equal(ctx.nodes.length, muted)
  assert.equal(new AudioEngine().playJingle(JINGLE), 0)
})

test('a jump to another station takes the platform jingle with it: the pass in the air fades out, and the un-pause after the jump brings nothing back', (t) => {
  // «Go to a station» holds the game while its sheet is open: the loop is parked and the pass in the air
  // rings on. The click jumps first (Game.teleportToStation: stopMelodyLoop, then silenceStationMelody)
  // and un-pauses after (UI.buildTeleportOverlay). Koyasan: the longest ring of the thirty.
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  engine.startJingleLoop(stationJingle('koyasan')!)
  advance(t, ctx, 1)
  engine.setGamePaused(true)
  const platform = ctx.nodes.slice(before)
  const [bus] = platformBuses(engine, platform)
  assert.ok(bus !== undefined, 'the platform pass has no bus of its own')
  const sources = platform.filter((n) => n.kind === 'osc' || n.kind === 'source')
  advance(t, ctx, 2)
  const jumpAt = ctx.currentTime
  assert.ok(sources.some((s) => s.stoppedAt! > jumpAt + 5), 'nothing of the platform pass was still due: the test proves nothing')
  engine.stopMelodyLoop()
  engine.silenceStationMelody()
  assert.deepEqual(
    bus.gain.events.map((e) => [e.kind, e.value]),
    [
      ['set', 1],
      ['linear', 0],
    ],
  )
  assert.equal(bus.gain.events[0].time, jumpAt)
  const end = bus.gain.events[1].time
  assert.ok(end - jumpAt >= 0.2 && end - jumpAt <= 0.5, `the jingle is taken away over ${end - jumpAt} s: a click, or it lingers at the landing point`)
  for (const s of sources) assert.ok(s.stoppedAt! <= end + 1e-9, `a ${s.kind} of the station left behind plays on to ${s.stoppedAt}`)
  // Nothing is left to fade twice, and closing the sheet builds no pass of the station left behind.
  engine.silenceStationMelody()
  assert.equal(bus.gain.events.length, 2)
  const passes = panners(ctx)
  engine.setGamePaused(false)
  advance(t, ctx, 30)
  assert.equal(panners(ctx), passes, 'the un-pause after the jump played the station left behind')
})

test('a jump after a long read of the station sheet: the pass has rung out, and no fresh one of the station left behind is built', (t) => {
  // The old click un-paused BEFORE it jumped. With the sheet open longer than the rest of the pass, that
  // un-pause found the loop due and built a whole new pass of the station being left, which played at
  // the landing point. Jumping first, the un-pause finds no loop.
  const { engine, ctx } = boot(t)
  engine.startJingleLoop(stationJingle('koyasan')!)
  advance(t, ctx, 1)
  engine.setGamePaused(true)
  advance(t, ctx, 12)
  const passes = panners(ctx)
  engine.stopMelodyLoop()
  engine.silenceStationMelody()
  engine.setGamePaused(false)
  advance(t, ctx, 30)
  assert.equal(panners(ctx), passes, 'the un-pause after the jump played the station left behind')
})

test('the station sheet jumps before it un-pauses: the order the test above holds the engine to (UI.buildTeleportOverlay)', () => {
  const ui = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'UI.ts'), 'utf8')
  const handler = ui.slice(ui.indexOf("querySelectorAll<HTMLButtonElement>('[data-tp]')"))
  const jump = handler.indexOf('this.cb.onTeleport(')
  const unpause = handler.indexOf('this.toggleTeleport(false)')
  assert.ok(ui.includes("querySelectorAll<HTMLButtonElement>('[data-tp]')") && jump > 0 && unpause > 0, "the station buttons' click handler moved: find it, and keep the jump first")
  assert.ok(jump < unpause, 'the station sheet un-pauses before it jumps: the platform loop restarts and plays the station being left at the landing point')
})

test('a jump with ?jingles=legacy leaves the published bell as it was: no bus to fade, its notes run out by themselves', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 0.5)
  const built = ctx.nodes.slice(before)
  const stops = built.map((n) => n.stoppedAt)
  const events = built.map((n) => n.gain?.events.length ?? 0)
  engine.stopMelodyLoop()
  engine.silenceStationMelody()
  assert.deepEqual(
    built.map((n) => n.stoppedAt),
    stops,
  )
  assert.deepEqual(
    built.map((n) => n.gain?.events.length ?? 0),
    events,
  )
})

// ————————————————————————————————————————————————————————————————
// The listening screen (ui/jukebox.ts)
//
// One pass at a time, on a bus of its own, so that a tap on the next station
// cuts the one that is ringing. It opens from the pause menu, so it has to
// sound with the game held — the one thing the doors-open loop must NOT do.
// ————————————————————————————————————————————————————————————————

/** The audition buses among `nodes`: a gain into exactly the dry path and the reverb send, with something of `nodes` playing into it. (No platform pass plays in the tests that use it.) */
const auditionBuses = (engine: AudioEngine, nodes: FakeNode[]) => nodes.filter(
  (n) => n.kind === 'gain' && feeds(n, priv(engine).dryGain, priv(engine).wetSend) && nodes.some((m) => m.outputs.includes(n)),
)

test('audition: one pass through its own bus — under the pause menu too — and the next one cuts it', (t) => {
  const { engine, ctx } = boot(t)
  engine.setGamePaused(true)
  const before = ctx.nodes.length
  const length = engine.auditionJingle(JINGLE)
  assert.ok(Math.abs(length - (JINGLE_LEAD_S + JINGLE.duration)) < 1e-9)
  const built = ctx.nodes.slice(before)
  const first = auditionBuses(engine, built)
  assert.equal(first.length, 1, 'one audition, one bus')
  const [bus] = first
  // Every part goes through the bus, none around it: a part wired straight to the mix could not be cut.
  const parts = built.filter((n) => n.kind === 'panner')
  assert.equal(parts.length, JINGLE.parts.length)
  for (const panner of parts) assert.ok(feeds(panner, bus), 'a part of the audition bypasses its bus')
  assert.equal(bus.gain.events.length, 0, 'the bus fades before anybody asked')

  // The next tap: the first bus closes on the audio clock, in a few hundredths, and a second one opens.
  advance(t, ctx, 1)
  const cutAt = ctx.currentTime
  engine.auditionJingle(stationJingle('nara')!)
  assert.deepEqual(
    bus.gain.events.map((e) => [e.kind, e.value]),
    [
      ['set', 1],
      ['linear', 0],
    ],
  )
  assert.equal(bus.gain.events[0].time, cutAt)
  const faded = bus.gain.events[1].time
  assert.ok(faded - cutAt > 0.01 && faded - cutAt < 0.1, 'the cut is a click or a fade-out')
  // …and what was still due of the first pass stops where the fade lands, instead of running silent to its last note.
  const firstSources = built.filter((n) => n.kind === 'osc' || n.kind === 'source')
  assert.ok(firstSources.length > 0)
  for (const node of firstSources) assert.ok(node.stoppedAt! <= faded + 1e-9, `a ${node.kind} of the cut audition runs on to ${node.stoppedAt}`)
  const buses = auditionBuses(engine, ctx.nodes.slice(before))
  assert.equal(buses.length, 2)
  assert.ok(buses[0] === bus)
  assert.equal(buses[1].gain.events.length, 0)

  // Stop: the same cut, once — a second stop has nothing left to close.
  const second = ctx.nodes.slice(before + built.length).filter((n) => n.kind === 'osc' || n.kind === 'source')
  advance(t, ctx, 0.5)
  engine.stopAudition()
  assert.equal(buses[1].gain.heading, 0)
  for (const node of second) assert.ok(node.stoppedAt! <= ctx.currentTime + 0.1, `a ${node.kind} of the stopped audition runs on to ${node.stoppedAt}`)
  const events = buses[1].gain.events.length
  engine.stopAudition()
  assert.equal(buses[1].gain.events.length, events)
  // No timer was needed for any of it: everything stops on the audio clock.
  for (const node of built) if (node.kind === 'osc' || node.kind === 'source') assert.notEqual(node.stoppedAt, null)
})

test('audition: the platform jingle left ringing behind the pause menu is cut by the first one played, and the doors-open loop survives it', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  engine.startJingleLoop(JINGLE)
  advance(t, ctx, 1)
  // The pause parks the loop and lets the pass in the air ring out — up to nine seconds of it.
  engine.setGamePaused(true)
  const platform = ctx.nodes.slice(before)
  const [platformBus] = platformBuses(engine, platform)
  assert.ok(platformBus !== undefined, 'the platform pass has no bus of its own')
  const sources = platform.filter((n) => n.kind === 'osc' || n.kind === 'source')
  assert.ok(sources.some((s) => s.stoppedAt! > ctx.currentTime + 2), 'nothing of the platform pass was still due: the test proves nothing')
  advance(t, ctx, 0.5)
  const cutAt = ctx.currentTime
  engine.auditionJingle(stationJingle('nara')!)
  // Cut the way an audition is cut: the same short fade, and everything still due stopped where it lands.
  assert.deepEqual(
    platformBus.gain.events.map((e) => [e.kind, e.value]),
    [
      ['set', 1],
      ['linear', 0],
    ],
  )
  const end = platformBus.gain.events[1].time
  assert.ok(end - cutAt > 0.01 && end - cutAt < 0.1, 'the platform pass is cut with a click, or not at all')
  for (const s of sources) assert.ok(s.stoppedAt! <= end + 1e-9, `a ${s.kind} of the platform pass plays on under the audition`)
  // A second audition finds nothing more of the platform to cut.
  engine.auditionJingle(JINGLE)
  assert.equal(platformBus.gain.events.length, 2)
  // Parked, not forgotten: the doors are still open, and closing the menu brings the platform back —
  // after the usual rest, measured from the cut, not after the rest of a pass nobody hears.
  engine.stopAudition()
  const heard = panners(ctx)
  engine.setGamePaused(false)
  advance(t, ctx, 1)
  assert.equal(jinglePasses(ctx, heard), 1, 'the platform came back silent, or twice')
})

test('the legacy path plays its bell through the same loudspeaker, with no pass bus', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 0.1)
  const built = ctx.nodes.slice(before)
  // Each bell note's two envelopes feed the station music path directly.
  const direct = platformBuses(engine, built)
  assert.equal(direct.length, MELODY.filter((n) => n.freq).length * 2)
  for (const gain of direct) assert.ok(gain.gain.events.length > 0, 'a gain with no envelope sits between the bell and the mix')
})

test('audition: the published melody goes through the bus too, and leaves the ordinary path as it was', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  const length = engine.auditionMelody(MELODY, 'bell', 0.4)
  assert.ok(Math.abs(length - (0.02 + sum(MELODY))) < 1e-9)
  const built = ctx.nodes.slice(before)
  // The bus is the one gain here that nothing has shaped: every note's envelope is scheduled the instant it is made.
  const buses = built.filter((n) => n.kind === 'gain' && feeds(n, priv(engine).dryGain, priv(engine).wetSend))
  assert.equal(buses.length, 1, 'one audition, one bus')
  const [bus] = buses
  assert.equal(bus.gain.events.length, 0)
  assert.equal(built.filter((n) => n.kind === 'osc' && n.started).length, MELODY_OSCS)
  // Nothing of the audition reaches the mix except through its bus.
  const direct = built.filter((n) => n !== bus && (n.outputs.includes(priv(engine).dryGain) || n.outputs.includes(priv(engine).wetSend)))
  assert.equal(direct.length, 0, 'a note of the audition bypasses the bus and cannot be cut')
  // …and the next ordinary melody is wired exactly as it always was.
  const after = ctx.nodes.length
  engine.playMelody(MELODY, 'bell', 0.4)
  const envelopes = ctx.nodes.slice(after).filter((n) => n.kind === 'gain')
  assert.ok(envelopes.length > 0)
  for (const envelope of envelopes) assert.ok(feeds(envelope, priv(engine).dryGain, priv(engine).wetSend), 'an ordinary note is still wired to the audition')
})

test('audition: muted, hidden or before the first tap it reports 0 and builds nothing — and still cuts what was playing', (t) => {
  const { engine, ctx } = boot(t)
  const before = ctx.nodes.length
  engine.auditionJingle(JINGLE)
  const [bus] = auditionBuses(engine, ctx.nodes.slice(before))
  assert.ok(bus !== undefined, 'no audition bus')
  engine.setMuted(true)
  const nodes = ctx.nodes.length
  assert.equal(engine.auditionJingle(JINGLE), 0)
  assert.equal(engine.auditionMelody(MELODY), 0)
  assert.equal(ctx.nodes.length, nodes)
  assert.equal(bus.gain.heading, 0, 'the audition that was playing went on under the one that could not start')
  engine.setMuted(false)
  hide(engine)
  assert.equal(engine.auditionJingle(JINGLE), 0)
  assert.equal(ctx.nodes.length, nodes)
  const cold = new AudioEngine()
  assert.equal(cold.auditionJingle(JINGLE), 0)
  assert.equal(cold.auditionMelody(MELODY), 0)
  cold.stopAudition()
})

// ————————————————————————————————————————————————————————————————
// The clock that is not running
// ————————————————————————————————————————————————————————————————

test('a stopped context is not scheduled into, frame after frame', (t) => {
  const { engine, ctx } = boot(t)
  engine.updateAmbient(0.8, 0, 12) // builds the lazily created beds
  ctx.state = 'interrupted' // iOS, a phone call, page still visible
  const nodes = ctx.nodes.length
  const events = () => ctx.nodes.reduce((n, node) => n + (node.gain?.events.length ?? 0) + (node.frequency?.events.length ?? 0), 0)
  const scheduled = events()
  for (let i = 0; i < 600; i++) {
    engine.updateAmbient(0.8, 0.7, 12, 1, 1, 0)
    engine.crossingTick(0.7)
    engine.thunder(1, 0.5)
    engine.notchDetent(-3, -2)
    engine.playDoorCycle(true)
    engine.tunnelWhoosh(true, 0.8)
    engine.playMelody(MELODY)
    t.mock.timers.tick(16)
  }
  // Ten seconds of that used to be ~10 000 automation events and every one-shot, all on one instant.
  assert.equal(ctx.nodes.length, nodes)
  assert.equal(events(), scheduled)
})

// GUARD: the old engine scheduled into a starting context too. The gate that
// stops everything else from doing so must not take this with it.
test('a context that is only slow to start does not cost the welcome its fanfare', (t) => {
  const { engine, ctx } = boot(t)
  ctx.state = 'suspended' // the first resume() has not resolved yet
  const before = oscillators(ctx).length
  engine.announce({ fanfare: true })
  assert.ok(oscillators(ctx).length - before >= RETRO_FANFARE.length + ATTENTION_CHIME.length)
})

// The welcome's exception is for a clock that is STARTING. An interrupted one
// is stopped: each stop's chime and PA click landed on the frozen instant and
// the whole pile went off at once when the call ended.
test('announcements made while iOS has the clock interrupted leave nothing to pile up', (t) => {
  const { engine, ctx } = boot(t)
  advance(t, ctx, 1)
  ctx.state = 'interrupted' // a phone call, the page still visible, the train still running
  const starts = ctx.starts
  for (const kind of ['arriving', 'closing', 'depart']) {
    engine.announce({ kind })
    advance(t, ctx, 30)
  }
  assert.equal(ctx.starts - starts, 0, 'chimes and clicks were started on the frozen clock')
  assert.equal(engine.isAnnouncing, false)
  ctx.state = 'running' // the call is over
  engine.announce({ kind: 'arriving' })
  assert.ok(ctx.starts - starts > 0, 'the PA stayed shut after the interruption')
})

// The other door in: no new announce() arrives during the call, but one was
// already WAITING behind the one on air — and the queue hands it over on a
// timer, straight to playAnnouncement.
test('an announcement already queued when the clock is interrupted does not start on it either', (t) => {
  const { engine, ctx } = boot(t)
  advance(t, ctx, 1)
  engine.announce({ kind: 'arriving' })
  engine.announce({ kind: 'closing' })
  ctx.state = 'interrupted'
  const starts = ctx.starts
  advance(t, ctx, 30)
  assert.equal(ctx.starts - starts, 0, 'the queued one started its chime on the frozen clock')
  assert.equal(engine.isAnnouncing, false)
})

test('an interruption during the chime releases the PA carrier and ducking', (t) => {
  const { engine, ctx } = boot(t)
  engine.announce()
  advance(t, ctx, 0.1)
  ctx.state = 'interrupted'
  const starts = ctx.starts
  advance(t, ctx, 30)
  assert.equal(ctx.starts, starts)
  assert.equal(priv(engine).paBedGain.gain.heading, 0)
  assert.equal(priv(engine).station.music.gain.heading, 1)
  assert.equal(engine.isAnnouncing, false)
})

// ————————————————————————————————————————————————————————————————
// AUD-6 — mute
// ————————————————————————————————————————————————————————————————

test('mute: the context is not suspended while a melody is still on its timeline', (t) => {
  const { engine, ctx } = boot(t)
  engine.playMelody(MELODY, 'bell', 0.4)
  advance(t, ctx, 1)
  engine.setMuted(true)
  advance(t, ctx, 0.5)
  // It used to suspend at 350 ms and freeze the other four seconds for later.
  assert.equal(ctx.state, 'running')
  advance(t, ctx, sum(MELODY) + 6)
  assert.equal(ctx.state, 'suspended')
  const pending = ctx.nodes.filter((n) => n.kind === 'osc' && n.stoppedAt !== null && n.stoppedAt > ctx.currentTime)
  assert.equal(pending.length, 0, 'notes are still waiting behind the suspended clock')
})

test('mute: a thunderclap that has not arrived yet is waited out too', (t) => {
  const { engine, ctx } = boot(t)
  engine.thunder(0.2, 4) // far: four seconds away, rolling for five more
  engine.setMuted(true)
  advance(t, ctx, 8)
  assert.equal(ctx.state, 'running')
  advance(t, ctx, 8)
  assert.equal(ctx.state, 'suspended')
})

// The rule, for everything that is scheduled ahead of itself: the clock runs
// until the sound has ended AND the longest room has finished handing it back.
const ROOM_TAIL = 2.8
const ONE_SHOTS: Record<string, (engine: AudioEngine) => void> = {
  'a station melody': (e) => void e.playMelody(MELODY, 'bell', 0.4),
  'distant thunder': (e) => e.thunder(0.2, 3),
  'a close strike': (e) => e.thunder(1, 0.4),
  'the doors closing': (e) => e.playDoorCycle(false),
  'a tunnel portal': (e) => e.tunnelWhoosh(true, 1),
  'the crossing bell': (e) => e.crossingTick(0.7),
  'an emergency notch': (e) => e.notchDetent(-8, -7),
  'dawn birdsong': (e) => e.updateAmbient(0, 0, 6),
  'a summer cicada': (e) => (e.setSeason('summer'), e.updateAmbient(0, 0, 12)),
  'an evening higurashi': (e) => (e.setSeason('summer'), e.updateAmbient(0, 0, 18)),
  'an autumn bell cricket': (e) => (e.setSeason('autumn'), e.updateAmbient(0, 0, 22)),
  'night crickets': (e) => e.updateAmbient(0, 0, 22),
}
for (const [name, play] of Object.entries(ONE_SHOTS)) {
  test(`mute: ${name} has played out, room and all, before the clock is stopped`, (t) => {
    const { engine, ctx } = boot(t)
    ctx.currentTime = 50
    const before = ctx.nodes.length
    play(engine)
    const ends = Math.max(...ctx.nodes.slice(before).map((n) => n.stoppedAt ?? 0))
    assert.ok(ends > 50, 'nothing was scheduled')
    // Whatever outlasts the 350 ms mute fade has to have said so itself. The
    // room's tail is a margin for the room, not for a sound nobody reported.
    if (ends > 50.35) assert.ok(priv(engine).tailUntil >= ends, `ends at ${ends}, reported ${priv(engine).tailUntil}`)
    engine.setMuted(true)
    advance(t, ctx, 30)
    assert.equal(ctx.state, 'suspended')
    assert.ok(ctx.currentTime >= ends + ROOM_TAIL - 0.06, `stopped at ${ctx.currentTime}, sound ends ${ends}`)
  })
}

test('mute: the brake air still letting go is waited out as well', (t) => {
  const { engine, ctx } = boot(t)
  ctx.currentTime = 50
  engine.brakeAir(-0.5, 1 / 60) // releasing: the long tail
  engine.setMuted(true)
  advance(t, ctx, 0.35 + ROOM_TAIL + 0.1) // where a mute with nothing pending has already stopped
  assert.equal(ctx.state, 'running')
  advance(t, ctx, 1)
  assert.equal(ctx.state, 'suspended')
})

// GUARD: waiting for the timeline must not turn into never suspending.
test('mute: with nothing pending it still suspends, and stays suspended', (t) => {
  const { engine, ctx } = boot(t)
  ctx.currentTime = 100
  engine.setMuted(true)
  advance(t, ctx, 4)
  assert.equal(ctx.state, 'suspended')
  const resumes = ctx.resumes
  for (const fn of listeners.pointerdown ?? []) fn()
  assert.equal(ctx.resumes, resumes, 'a tap woke a muted, drained context')
})

test('mute: a drain cut short by the background is finished on return', (t) => {
  const { engine, ctx } = boot(t)
  engine.playMelody(MELODY, 'bell', 0.4)
  engine.setMuted(true)
  advance(t, ctx, 1)
  hide(engine) // suspends with four seconds of melody still scheduled
  advance(t, ctx, 30)
  show(engine)
  assert.equal(ctx.state, 'running', 'left suspended with notes pending: they would play on unmute')
  advance(t, ctx, sum(MELODY) + 6)
  assert.equal(ctx.state, 'suspended')
})

test('mute: an audio clock that falls behind the wall clock is waited for, not cut off', (t) => {
  const { engine, ctx } = boot(t)
  engine.playMelody(MELODY, 'bell', 0.4)
  const ends = Math.max(...ctx.nodes.map((n) => n.stoppedAt ?? 0))
  engine.setMuted(true)
  ctx.state = 'interrupted' // two seconds in which timers run and the audio clock does not
  advance(t, ctx, 2)
  ctx.state = 'running'
  // The timer armed at the mute has come due by now — on the wall clock.
  advance(t, ctx, ends + ROOM_TAIL - 0.5)
  assert.equal(ctx.state, 'running', 'suspended on the wall clock with two seconds of sound still pending')
  advance(t, ctx, 3)
  assert.equal(ctx.state, 'suspended')
  assert.ok(ctx.currentTime >= ends + ROOM_TAIL - 0.06, `stopped at ${ctx.currentTime}, sound ends ${ends}`)
})

test('mute: a context suspended a hair before the drain is complete is not woken by every tap', (t) => {
  const { engine, ctx } = boot(t)
  ctx.currentTime = 100
  engine.setMuted(true) // nothing pending: fully drained at 103.15
  // The clock the page reads trails the wall clock by up to an output buffer,
  // so the timer comes due with the audio clock 30 ms short. That is within
  // the slack, and the context is suspended there.
  ctx.currentTime = 103.12
  t.mock.timers.tick(3200)
  assert.equal(ctx.state, 'suspended')
  // The tap handler has to agree that this is drained. It used to compare
  // without the slack, so each tap resumed the context and suspended it again.
  const resumes = ctx.resumes
  for (let i = 0; i < 5; i++) for (const fn of listeners.pointerdown ?? []) fn()
  assert.equal(ctx.resumes, resumes, 'a tap woke a muted context that had nothing left to play')
  assert.equal(priv(engine).muteSuspendHandle, null)
})

test('mute: a context that claims to run while its clock stands still is suspended anyway', (t) => {
  const { engine, ctx } = boot(t)
  engine.playMelody(MELODY, 'bell', 0.4)
  engine.setMuted(true)
  // 'running', and currentTime never moves. Waiting for a drain that cannot
  // happen used to re-arm the timer for as long as the game stayed muted.
  t.mock.timers.tick(60_000)
  assert.equal(ctx.suspends, 1)
  assert.equal(priv(engine).muteSuspendHandle, null, 'the drain is still being polled')
  // A tap gives it one more honest try, and this time the clock runs.
  for (const fn of listeners.pointerdown ?? []) fn()
  assert.equal(ctx.state, 'running')
  advance(t, ctx, sum(MELODY) + 6)
  assert.equal(ctx.state, 'suspended')
  assert.equal(ctx.suspends, 2)
})

test('mute: an interruption during the drain does not hand a muted context back running', (t) => {
  const { engine, ctx } = boot(t)
  engine.playMelody(MELODY, 'bell', 0.4)
  engine.setMuted(true)
  advance(t, ctx, 1)
  ctx.state = 'interrupted' // a phone call: the page stays visible and is told nothing
  advance(t, ctx, 60)
  // The platform may resume an interrupted context by itself when the call
  // ends. Left alone, the muted game would then come back with its context
  // running and nothing armed to stop it — so it is asked to stay down.
  assert.equal(ctx.suspends, 1)
  assert.equal(priv(engine).muteSuspendHandle, null, 'the drain is still being polled')
  // The notes it went under with are let out, silently, at the next touch.
  for (const fn of listeners.pointerdown ?? []) fn()
  assert.equal(ctx.state, 'running')
  advance(t, ctx, sum(MELODY) + 6)
  assert.equal(ctx.state, 'suspended')
})

// GUARD: the longer wait is a longer window for this to go wrong in.
test('mute: unmuting during the drain cancels the suspension', (t) => {
  const { engine, ctx } = boot(t)
  engine.playMelody(MELODY, 'bell', 0.4)
  engine.setMuted(true)
  advance(t, ctx, 1)
  engine.setMuted(false)
  advance(t, ctx, 30)
  assert.equal(ctx.state, 'running')
  assert.equal(priv(engine).master.gain.heading, 0.85)
})

// ————————————————————————————————————————————————————————————————
// AUD-8 — the cicada
// ————————————————————————————————————————————————————————————————

test('cicada: the tremolo multiplies the envelope instead of being added to it', (t) => {
  const { engine, ctx } = boot(t)
  engine.setSeason('summer')
  engine.updateAmbient(0, 0, 12) // noon, standing at a platform
  const band = ctx.nodes.find((n) => n.kind === 'biquad' && n.frequency.value === 5200)
  assert.ok(band, 'no cicada played')
  const trem = band.outputs[0] as FakeNode
  const envelope = trem.outputs[0] as FakeNode
  assert.equal(trem.gain.value, 1)
  assert.equal(trem.gain.inputs.length, 1)
  assert.equal(trem.gain.inputs[0].gain.value, 0.5)
  assert.ok(envelope.gain.events.some((e) => e.kind === 'target' && e.value === 0), 'this is not the envelope')
  // Anything plugged into the envelope's gain keeps swinging it after it has faded to zero.
  assert.equal(envelope.gain.inputs.length, 0)
})

// ————————————————————————————————————————————————————————————————
// AUD-9 — the welcome
// ————————————————————————————————————————————————————————————————

test('welcome: the chime follows the fanfare, the carrier then fades', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.announce({ fanfare: true })
  const fanfareEnds = 0.02 + sum(RETRO_FANFARE)
  const chimeFreqs = new Set(ATTENTION_CHIME.map((n) => n.freq))
  const chime = oscillators(ctx).slice(before).filter((o) => o.type === 'sine' && chimeFreqs.has(o.frequency.value))
  assert.equal(chime.length, ATTENTION_CHIME.length)
  // Both used to start at 0.02: the chime sat on the fanfare's first four notes.
  assert.ok(Math.min(...chime.map((o) => o.started!.when)) >= fanfareEnds, 'the chime overlaps the fanfare')
  advance(t, ctx, 1.25)
  assert.ok(priv(engine).paBedGain.gain.heading > 0)
  advance(t, ctx, 0.15) // fanfare + chime + the 150 ms beat
  assert.equal(priv(engine).paBedGain.gain.heading, 0)
})

// ————————————————————————————————————————————————————————————————
// AUD-11 / LIFE-10 — the pause menu
// ————————————————————————————————————————————————————————————————

test('pause: the train goes quiet, the weather drops back, and nothing is suspended', (t) => {
  const { engine, ctx } = boot(t)
  engine.setRain(1)
  engine.updateAmbient(0.8, 0.9, 12) // hard braking in the rain
  const { motorGain, noiseGain, rainWashGain } = priv(engine)
  assert.ok(motorGain.gain.heading > 0 && noiseGain.gain.heading > 0)
  const wash = rainWashGain.gain.heading
  const starts = ctx.starts
  engine.setGamePaused(true)
  assert.equal(motorGain.gain.heading, 0)
  assert.equal(noiseGain.gain.heading, 0) // the squeal lives here
  assert.ok(rainWashGain.gain.heading > 0 && rainWashGain.gain.heading < wash)
  advance(t, ctx, 30)
  // No suspend to win back from iOS, and no source stopped or restarted.
  assert.equal(ctx.suspends, 0)
  assert.equal(ctx.starts, starts)
  assert.equal(ctx.nodes.filter((n) => n.kind === 'source' && n.loop && n.stoppedAt !== null).length, 0)
  // Resuming: the first frame puts the bed back through its own time constants.
  engine.setGamePaused(false)
  engine.updateAmbient(0.8, 0, 12)
  assert.ok(motorGain.gain.heading > 0)
  assert.ok(rainWashGain.gain.heading >= wash * 0.75)
})

test('pause: the platform recedes with the game — crowd, murmur and room tone do not sit there hissing', (t) => {
  const { engine } = boot(t)
  // Stopped at a platform at rush hour, doors wide open.
  engine.updateAmbient(0, 0, 8, 1, 1, 0)
  const { crowdGain, stationMurmurGain, roomToneGain } = priv(engine)
  const before = [crowdGain.gain.heading, stationMurmurGain.gain.heading, roomToneGain.gain.heading]
  assert.ok(before.every((v) => v > 0), `the three beds are up: ${before}`)
  engine.setGamePaused(true)
  const paused = [crowdGain.gain.heading, stationMurmurGain.gain.heading, roomToneGain.gain.heading]
  // Halved like the weather: further away, not gone (silence is what going to the background does).
  paused.forEach((v, i) => assert.ok(v > 0 && v < before[i], `bed ${i}: ${before[i]} → ${v}`))
  engine.setGamePaused(false)
  engine.updateAmbient(0, 0, 8, 1, 1, 0)
  assert.deepEqual([crowdGain.gain.heading, stationMurmurGain.gain.heading, roomToneGain.gain.heading], before)
})

test('pause: the street (D5-4) recedes with the other backgrounds, from the level it was asked for, and comes back on the first frame', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const key of Object.keys(listeners)) delete listeners[key]
  g.document.hidden = false
  const engine = new AudioEngine({ streetLayer: true })
  engine.unlock()
  // Stopped downtown: the street's bed at its full level.
  engine.setStreet(1)
  engine.updateAmbient(0, 0, 12)
  const { streetGain, crowdGain } = priv(engine)
  const before = streetGain.gain.heading
  assert.ok(before > 0 && before === engine.streetLevel)
  engine.setGamePaused(true)
  // The same constant and the same ramp as the rain, the wind and the platform's beds.
  const last = streetGain.gain.events[streetGain.gain.events.length - 1]
  const crowdLast = crowdGain.gain.events[crowdGain.gain.events.length - 1]
  assert.ok(Math.abs(streetGain.gain.heading - before * 0.5) < 1e-12, `${before} → ${streetGain.gain.heading}`)
  assert.equal(last.tc, crowdLast.tc)
  engine.setGamePaused(false)
  engine.updateAmbient(0, 0, 12)
  assert.equal(streetGain.gain.heading, before)
  // `?street=off`: nothing to pause, nothing thrown.
  const off = new AudioEngine({ streetLayer: false })
  off.unlock()
  off.updateAmbient(0, 0, 12)
  off.setGamePaused(true)
  assert.equal(priv(off).streetGain, null)
})

test('pause: the station melody stops repeating and picks up when the menu closes', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 1)
  engine.setGamePaused(true)
  advance(t, ctx, 120) // with the physics stopped the doors never close
  assert.equal(melodyPasses(ctx, before), 1)
  engine.setGamePaused(false)
  advance(t, ctx, 0.1)
  assert.equal(melodyPasses(ctx, before), 2)
})

test('pause: closing the menu while the last pass is still ringing does not double it', (t) => {
  const { engine, ctx } = boot(t)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 1)
  engine.setGamePaused(true)
  advance(t, ctx, 0.5)
  engine.setGamePaused(false)
  advance(t, ctx, 1)
  assert.equal(melodyPasses(ctx, before), 1)
  advance(t, ctx, sum(MELODY))
  assert.equal(melodyPasses(ctx, before), 2)
})

test('pause: a loop asked for while paused waits for the menu', (t) => {
  const { engine, ctx } = boot(t)
  engine.setGamePaused(true)
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  advance(t, ctx, 30)
  assert.equal(melodyPasses(ctx, before), 0)
  engine.setGamePaused(false)
  assert.equal(melodyPasses(ctx, before), 1)
})

test('pause: a frame is proof the game is running, so a pause nobody lifted lifts itself', (t) => {
  const { engine, ctx } = boot(t)
  engine.setSeason('winter') // no birdsong: the only oscillators here are the melody's
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  engine.setGamePaused(true)
  advance(t, ctx, 60)
  assert.equal(melodyPasses(ctx, before), 1)
  engine.updateAmbient(0.5, 0, 12)
  assert.equal(melodyPasses(ctx, before), 2)
})

// The one frame that is NOT proof: the frame that opened the menu itself. A
// probe ends inside Game.step() — the pause is taken there — and the rest of
// that step() used to reach updateAmbient(), which (see above) lifts it: the
// melody, the motor and the weather went back to running behind the menu,
// with no later frame to bring them down. Game asks frameDrivesAmbient()
// before that call; this is the pair, played against the real engine.
test('pause: the frame that paused from inside itself does not lift its own pause', (t) => {
  const { engine, ctx } = boot(t)
  engine.setSeason('winter') // no birdsong: the only oscillators here are the melody's
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  engine.setGamePaused(true) // finishProbe → the pause menu: the loop is stopped from here on
  if (frameDrivesAmbient(false)) engine.updateAmbient(0.5, 0, 12) // what is left of that step()
  advance(t, ctx, 60)
  assert.equal(melodyPasses(ctx, before), 1, 'the melody went on looping behind the menu')
  // Resuming is a frame of a running loop again, and that one does drive it.
  engine.setGamePaused(false)
  if (frameDrivesAmbient(true)) engine.updateAmbient(0.5, 0, 12)
  assert.equal(melodyPasses(ctx, before), 2)
})

test('pause: before unlock there is nothing to pause, and nothing gets stuck', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  g.document.hidden = false
  const engine = new AudioEngine()
  engine.setGamePaused(true) // a menu opened on the start screen
  engine.unlock()
  const ctx = FakeContext.last
  const before = oscillators(ctx).length
  engine.startMelodyLoop(MELODY, 'bell', 0.4)
  assert.equal(melodyPasses(ctx, before), 1)
})

/**
 * What Game does on its first frames: its constructor sets the camera (the
 * saved view, the cab by default) long before the first tap makes a context.
 */
function bootSeated(t: TestContext, seat: (engine: AudioEngine) => void) {
  t.mock.timers.reset()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const key of Object.keys(listeners)) delete listeners[key]
  g.document.hidden = false
  const engine = new AudioEngine()
  seat(engine)
  engine.unlock()
  return { engine, ctx: FakeContext.last, muffle: priv(engine).cabMuffle as FakeNode }
}

test('cab: a session that opens in the cab hears the platform through the cab from the first tap, not from the first change of view', (t) => {
  const { engine, ctx, muffle } = bootSeated(t, (e) => e.setListenerView('cab'))
  assert.equal(muffle.type, 'lowpass')
  assert.equal(muffle.frequency.value, CAB_MUFFLE_HZ, 'built closed: the camera was already in the cab')
  assert.equal(muffle.frequency.heading, CAB_MUFFLE_HZ, 'and nothing scheduled that opens it again')
  assert.ok((priv(engine).dryGain as FakeNode).outputs.includes(muffle), 'the original dry bus still goes through it')
  assert.ok(muffle.outputs.includes(priv(engine).master))
  // Out of the cab, the way it always did: a glide, not a step.
  ctx.currentTime = 5
  engine.setListenerView('exterior')
  assert.deepEqual(muffle.frequency.events.at(-1), { kind: 'target', value: OPEN_AIR_HZ, time: 5, tc: 0.25 })
  ctx.currentTime = 9
  engine.setListenerView('cab')
  assert.deepEqual(muffle.frequency.events.at(-1), { kind: 'target', value: CAB_MUFFLE_HZ, time: 9, tc: 0.25 })
})

test('cab: GUARD — a session that opens outside, or that never said where it sat, is wide open', (t) => {
  for (const [label, seat] of [
    ['outside', (e: AudioEngine) => e.setListenerView('exterior')],
    ['never said', () => {}],
    ['cab, then out before the tap', (e: AudioEngine) => (e.setListenerView('cab'), e.setListenerView('exterior'))],
  ] as const) {
    const { muffle } = bootSeated(t, seat)
    assert.equal(muffle.frequency.value, OPEN_AIR_HZ, label)
    assert.equal(muffle.frequency.events.length, 0, `${label}: built there, with nothing to glide`)
  }
})

test('cab: the last word before the tap wins, also when it ends in the cab', (t) => {
  const { muffle } = bootSeated(t, (e) => (e.setListenerView('exterior'), e.setListenerView('cab')))
  assert.equal(muffle.frequency.value, CAB_MUFFLE_HZ)
  assert.equal(muffle.frequency.events.length, 0, 'built there, with nothing to glide')
})

test('cab: GUARD — a second unlock (the tap after a suspension) leaves the muffle where the view put it', (t) => {
  const { engine, ctx, muffle } = bootSeated(t, (e) => e.setListenerView('cab'))
  ctx.currentTime = 3
  engine.setListenerView('exterior')
  const before = muffle.frequency.events.length
  engine.unlock()
  assert.equal(priv(engine).cabMuffle, muffle, 'the same filter, not a new one')
  assert.equal(muffle.frequency.events.length, before, 'and nothing sent to it')
  assert.equal(muffle.frequency.heading, OPEN_AIR_HZ)
})

// GUARD (AUD-10): only the per-frame closure went; the curve it computed must not have moved.
test('rush hours: the crowd curve is what it was before it stopped allocating', (t) => {
  const { engine } = boot(t)
  const rushAt: [number, number][] = [[8, 1], [18, 1], [17, 0.6], [7, 0.6], [20, 0.2], [13, 0], [3, 0], [23.5, 0]]
  for (const [hour, rush] of rushAt) {
    engine.updateAmbient(0, 0, hour, 1) // doors fully open
    const want = (0.35 + 0.65 * rush) * 0.045
    const got = priv(engine).crowdGain.gain.heading
    assert.ok(Math.abs(got - want) < 1e-9, `${hour}h: ${got} vs ${want}`)
  }
})

// ————————————————————————————————————————————————————————————————
// D5-4 — the street's layer. One number drives it (Game.zoneUrbanity, the
// ambience at the EYE's t — the same that decides how many people walk the
// pavements), and `?street=off` never builds it. Nobody here can hear it:
// Diego and Rubén record its sync on the phone.
// ————————————————————————————————————————————————————————————————

test('D5-4 la curva de la calle: muda en el campo, plena en el centro, a la mitad en marcha, nada en el túnel', () => {
  assert.equal(streetGainFor(0, 0, 0), 0)
  assert.equal(streetGainFor(STREET_SOUND.from, 0, 0), 0)
  assert.equal(streetGainFor(1, 0, 0), STREET_SOUND.peak)
  assert.ok(Math.abs(streetGainFor(1, 1, 0) - STREET_SOUND.peak * STREET_SOUND.runningMul) < 1e-12)
  assert.equal(streetGainFor(1, 0, 1), 0)
  assert.ok(Math.abs(streetGainFor(1, 0, 0, 0.5) - STREET_SOUND.peak * 0.5) < 1e-12, 'el anuncio la agacha como al resto')
  let prev = -1
  for (let u = 0; u <= 1.0001; u += 0.05) {
    const g = streetGainFor(u, 0, 0)
    assert.ok(g >= prev - 1e-12, 'crece con la urbanidad')
    prev = g
  }
  // Out-of-range inputs are clamped, never amplified.
  assert.equal(streetGainFor(3, -1, -1), STREET_SOUND.peak)
})

test('D5-4 con ?street=off el nodo de calle no existe (grafo); con la calle, uno, arrancado una vez y al seco', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const off = new AudioEngine({ streetLayer: false })
  off.unlock()
  const ctxOff = FakeContext.last
  const on = new AudioEngine({ streetLayer: true })
  on.unlock()
  const ctxOn = FakeContext.last
  for (const engine of [off, on]) {
    engine.setStreet(1)
    for (let k = 0; k < 20; k++) engine.updateAmbient(0, 0, 12)
  }
  assert.equal(priv(off).streetGain, null)
  assert.equal(off.streetLevel, 0)
  const peaking = (ctx: FakeContext) => ctx.nodes.filter((n) => n.type === 'peaking' && n.frequency.value === STREET_SOUND.voicesHz).length
  assert.equal(peaking(ctxOff), 0, 'sin la calle, ni su filtro')
  assert.equal(peaking(ctxOn), 1, 'con ella, uno')
  const gain = priv(on).streetGain as FakeNode
  assert.ok(gain)
  assert.ok(gain.outputs.includes(priv(on).dryGain), 'al seco, como el murmullo del andén')
  const loops = (ctx: FakeContext) => ctx.nodes.filter((n) => n.kind === 'source' && n.loop && n.started).length
  assert.equal(loops(ctxOn) - loops(ctxOff), 1, 'una sola fuente en bucle, arrancada una vez')
  assert.equal(on.streetLevel, streetGainFor(1, 0, 0))
  // The countryside: the level goes to 0 and nothing new is built.
  const before = ctxOn.nodes.length
  const beforeOff = ctxOff.nodes.length
  on.setStreet(0)
  off.setStreet(0)
  for (let k = 0; k < 5; k++) {
    on.updateAmbient(0, 0, 12)
    off.updateAmbient(0, 0, 12)
  }
  assert.equal(on.streetLevel, 0)
  assert.equal(peaking(ctxOn), 1, 'y no se construye otra vez')
  void before
  void beforeOff
})

test('D5-4 la calle y su sonido no leen la mirada adelantada del suelo (GROUND_NIGHT_LOOKAHEAD, groundNightAt)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const AUDIO = readFileSync(join(here, '..', 'src', 'audio', 'AudioEngine.ts'), 'utf8')
  const STREET_SRC = readFileSync(join(here, '..', 'src', 'game', 'streetLife.ts'), 'utf8')
  for (const src of [AUDIO, STREET_SRC]) assert.ok(!/GROUND_NIGHT_LOOKAHEAD|groundNightAt/.test(src))
})

const railHits = (engine: AudioEngine, ctx: FakeContext) =>
  ctx.nodes.filter(n => n.kind === 'source' && priv(engine).railImpacts.includes(n.buffer) && n.started)

test('rail joints: one sound per axle, no timer or queued echo during silence', (t) => {
  const { engine, ctx } = boot(t)
  const hits = t.mock.method(priv(engine), 'railClack')
  for (let frame = 0; frame < 60; frame++) {
    advance(t, ctx, 0.05)
    engine.updateAmbient(0.9, 0, 12, 0, 0, 0, frame === 1 || frame === 3 ? 0.8 : 0)
  }
  assert.equal(hits.mock.callCount(), 2)
  ctx.state = 'interrupted'
  engine.updateAmbient(0.9, 0, 12, 0, 0, 0, 1)
  ctx.state = 'running'
  engine.updateAmbient(0.9, 0)
  assert.equal(hits.mock.callCount(), 2)
})

test('ballast hum starts with its rail strike, in the cab only, and never queues across a mute', t => {
  const { engine, ctx } = boot(t)
  const { lampHum, master } = priv(engine)
  const hums = () => ctx.nodes.filter(n => n.buffer === lampHum && n.started)
  const contact = (strike = 1) => engine.updateAmbient(.7, 0, 12, 0, 0, 0, strike, 0, 0, undefined, 1)
  contact()
  engine.setListenerView('platform')
  contact()
  engine.setListenerView('cab')
  contact(0)
  ctx.state = 'interrupted'
  contact()
  ctx.state = 'running'
  assert.equal(hums().length, 0)
  advance(t, ctx, 1)
  contact()
  const source = hums()[0]
  assert.equal(source.started!.when, railHits(engine, ctx).at(-1)!.started!.when)
  assert.equal(source.loop, false)
  const gain = source.outputs[0] as FakeNode
  assert.ok(feeds(gain, master))
  const data = lampHum.getChannelData(0) as Float32Array
  const peak = Math.max(...data.map(Math.abs)) * gain.gain.value
  assert.ok(peak >= .005 && peak < .02)
  assert.ok(Math.abs(data[0]) < .00001 && Math.abs(data.at(-1)!) < .00001)
  assert.ok(lampHum.duration < .8 && priv(engine).tailUntil >= ctx.currentTime + lampHum.duration)
  engine.setGamePaused(true)
  assert.equal(gain.gain.heading, 0)
  engine.setGamePaused(false)
  engine.setMuted(true)
  contact()
  engine.setMuted(false)
  engine.updateAmbient(.7, 0)
  assert.equal(hums().length, 1)
  advance(t, ctx, 1)
  contact()
  engine.setListenerView('exterior')
  assert.equal((hums()[1].outputs[0] as FakeNode).gain.heading, 0)
  engine.setListenerView('cab')
  hide(engine)
  contact()
  show(engine)
  engine.updateAmbient(.7, 0)
  assert.equal(hums().length, 2)
})

test('opposing train: one graph per pass, with existing cab filtering, PA dip and a finite tail', t => {
  const { engine, ctx } = boot(t)
  engine.setListenerView('cab')
  const first = ctx.nodes.length
  for (const gap of [Infinity, NaN, 500, -500]) engine.updatePassingTrain(gap, 42)
  engine.updatePassingTrain(0, 0)
  assert.equal(ctx.nodes.length, first)
  engine.updatePassingTrain(110, 42)
  const pass = priv(engine).passingTrain
  const sources = ctx.nodes.slice(first).filter(n => n.kind === 'source')
  assert.equal(sources.length, 3)
  assert.ok(sources.every(src => src.started && src.loop))
  assert.ok(feeds(pass.output, priv(engine).station.rolling))
  assert.equal(pass.roar.buffer, priv(engine).noiseSource.buffer)
  assert.equal(pass.wind.buffer, priv(engine).noiseBuffer)
  const built = ctx.nodes.length
  for (let gap = 110; gap > -40; gap -= 0.5) engine.updatePassingTrain(gap, 42)
  assert.equal(ctx.nodes.length, built)
  assert.ok(pass.direction.pan.heading > 0)
  engine.updatePassingTrain(-42, 42)
  const gain = pass.output.gain.heading
  const air = pass.air.gain.heading * gain
  priv(engine).duckFor(0.5)
  engine.updatePassingTrain(-42, 42)
  assert.ok(pass.output.gain.heading > 0.5 * gain && pass.output.gain.heading < 0.6 * gain)
  assert.ok(pass.air.gain.heading * pass.output.gain.heading < 0.4 * air)
  advance(t, ctx, 0.6)
  engine.updatePassingTrain(-68, 42)
  assert.equal(pass.output.gain.heading, gain)
  engine.setListenerView('exterior')
  engine.updatePassingTrain(-69, 42, Math.PI / 2)
  assert.ok(pass.direction.pan.heading < 0)
  engine.updatePassingTrain(Infinity, 0)
  assert.equal(pass.output.gain.heading, 0)
  assert.ok(sources.every(s => s.stoppedAt! > ctx.currentTime && s.stoppedAt! < ctx.currentTime + 0.3))
  assert.equal(priv(engine).passingTrain, null)
})

test('opposing train: never holds a gust behind pause, mute, a stationary lens or a frozen clock', t => {
  new AudioEngine().updatePassingTrain(0, 38)
  const { engine, ctx } = boot(t)
  const frame = () => engine.updatePassingTrain(-1, 38)
  const quiet = () => {
    const n = ctx.nodes.length
    for (let i = 0; i < 10; i++) frame()
    assert.equal(ctx.nodes.length, n)
    assert.equal(priv(engine).passingTrain, null)
  }
  frame()
  const pass = priv(engine).passingTrain
  engine.setGamePaused(true)
  assert.equal(pass.output.gain.heading, 0)
  quiet()
  engine.setGamePaused(false)
  frame()
  assert.notEqual(priv(engine).passingTrain, pass)
  engine.setMuted(true)
  quiet()
  engine.setMuted(false)
  frame()
  const active = priv(engine).passingTrain
  hide(engine)
  assert.equal(active.drive.stoppedAt, ctx.currentTime)
  quiet()
  show(engine)
  ctx.state = 'interrupted'
  quiet()
  ctx.state = 'running'
  engine.setListenerView('platform')
  quiet()
  engine.setListenerView('exterior')
  engine.setCrossingView(true, 60, 55)
  quiet()
  engine.setCrossingView(false, 0, 0)
  frame()
  assert.ok(priv(engine).passingTrain)
})

test('rear bogie reuses the same rail through a quieter filtered path', t => {
  const { engine, ctx } = boot(t)
  const { rearFloor, station } = priv(engine)
  engine.setRailContact(3, false)
  engine.updateAmbient(0.52, 0, 12, 0, 0, 0, 1)
  advance(t, ctx, 0.8)
  engine.updateAmbient(0.52, 0, 12, 0, 0, 0, 0, 0, 0, { joint: 3, trailing: false, strength: 1 })
  const [front, rear] = railHits(engine, ctx)
  assert.equal(front.buffer, rear.buffer)
  assert.ok(feeds(rear.outputs[0] as FakeNode, rearFloor) && feeds(rearFloor, station.rolling))
  const gains = [front, rear].map(source => (source.outputs[0] as FakeNode).gain.value)
  assert.ok(gains[1] > 0 && gains[1] < gains[0] / 2)
})

test('rail joints: distinct contacts follow the two physical axles through every camera', t => {
  const { engine, ctx } = boot(t)
  const { railImpacts, station } = priv(engine)
  assert.ok(!railImpacts.includes(priv(engine).noiseBuffer))
  for (const view of ['cab', 'exterior', 'platform'] as const) {
    engine.setListenerView(view)
    const first = ctx.currentTime
    engine.setRailContact(13, false)
    engine.updateAmbient(1, 0, 12, 0, 0, 0, 1)
    ctx.currentTime += 0.0625
    engine.setRailContact(13, true)
    engine.updateAmbient(1, 0, 12, 0, 0, 0, 0.81)
    const pair = railHits(engine, ctx).slice(-2)
    assert.deepEqual(pair.map(n => n.started!.when), [first, first + 0.0625])
    assert.notEqual(pair[0].buffer, pair[1].buffer)
    assert.equal(pair[0].playbackRate.value, pair[1].playbackRate.value)
    const [front, back] = pair.map(n => n.outputs[0] as FakeNode)
    assert.ok(feeds(front, station.rolling) && feeds(back, station.rolling))
    assert.ok(front.gain.value <= 0.42 && back.gain.value === front.gain.value * 0.81)
    assert.ok(pair.every(n => !n.loop && n.playbackRate.value >= 0.96 && n.playbackRate.value <= 1.04))
    ctx.currentTime += 1
  }
  assert.equal(railHits(engine, ctx).length, 6)
})

test('rail joints: the same joint has a repeatable profile, reused with no synthesis during the ride', t => {
  const { engine, ctx } = boot(t)
  const { railImpacts, noiseSource } = priv(engine)
  const bytes = [...railImpacts, noiseSource.buffer].reduce((sum, b) => sum + b.getChannelData(0).byteLength, 0)
  assert.ok(bytes <= 512 * 1024)
  engine.updateAmbient(0.7, 0) // Allow first-frame ambient layers to initialise.
  const create = t.mock.method(ctx, 'createBuffer')
  const filters = t.mock.method(ctx, 'createBiquadFilter')
  const play = (joint: number) => {
    engine.setRailContact(joint, false)
    engine.updateAmbient(0.7, 0, 12, 0, 0, 0, 1)
    return railHits(engine, ctx).at(-1)!
  }
  const bank = Array.from({ length: 16 }, (_, joint) => play(joint))
  assert.equal(new Set(bank.map(n => n.buffer)).size, 4)
  const replay = play(7)
  assert.equal(replay.buffer, bank[7].buffer)
  assert.equal(replay.playbackRate.value, bank[7].playbackRate.value)
  assert.equal(create.mock.callCount(), 0)
  assert.equal(filters.mock.callCount(), 0)
})

test('Dotonbori: the moving train and covered joints share two damped returns without extra sources', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const { station, tunnelWalls, rearFloor, noiseGain, bogieGain, motorGain } = priv(engine)
  const wall = tunnelWalls as FakeNode
  const lining = wall.outputs[0] as FakeNode
  assert.equal(wall.gain.heading, 0)
  assert.equal(lining.type, 'bandpass')
  assert.ok(lining.frequency.value > 500 && lining.frequency.value < 1100 && lining.Q.value < 1)
  const paths = lining.outputs as FakeNode[]
  assert.equal(paths.length, 2)
  for (const delay of paths) {
    assert.equal(delay.kind, 'delay')
    assert.ok(delay.delayTime.value >= .03 && delay.delayTime.value < .04)
    const pan = delay.outputs[0] as FakeNode
    assert.ok(feeds(delay, pan) && feeds(pan, station.rolling), 'one pass, still behind the cab glass')
    assert.equal(Math.sign(pan.pan.value), Math.sign(delay.delayTime.value - .035))
  }
  assert.ok(paths[0].delayTime.value < .035 && paths[1].delayTime.value > .035)
  const hit = () => {
    engine.updateAmbient(.68, 0, 12, 0, 0, 0, 1)
    return railHits(engine, ctx).at(-1)!.outputs[0] as FakeNode
  }
  assert.ok(feeds(hit(), station.rolling))
  const built = ctx.nodes.length
  engine.setTunnel(.4)
  const mouth = wall.gain.heading
  assert.ok(feeds(hit(), station.rolling, wall))
  engine.setTunnel(1)
  assert.ok(mouth > 0 && mouth < wall.gain.heading && wall.gain.heading <= .33)
  const full = hit()
  assert.ok(feeds(full, station.rolling, wall))
  priv(engine).duckFor(1)
  const quiet = hit()
  assert.ok(feeds(quiet, station.rolling, wall))
  assert.equal(quiet.gain.value, full.gain.value * .5)
  engine.updateAmbient(.68, 0, 12, 0, 0, 0, 0, 0, 0, { joint: 8, trailing: true, strength: .8 })
  assert.ok(feeds(railHits(engine, ctx).at(-1)!.outputs[0] as FakeNode, rearFloor, wall))
  assert.equal(ctx.nodes.length - built, 4 * 2, 'just the usual source and gain per impact')
  const wheels = noiseGain.outputs[1]
  assert.ok(feeds(noiseGain, station.rolling, wheels) && feeds(wheels, wall))
  assert.ok(feeds(motorGain, station.rolling, wall) && feeds(bogieGain, station.rolling, wall))
  assert.equal(ctx.nodes.filter(n => n.outputs.includes(wall)).length, 4 + 3, 'four contacts and three train beds, no PA or room')
  assert.ok(!station.rolling.outputs.includes(wall), 'no feedback from early reflections')
  engine.setListenerView('platform')
  assert.ok(feeds(hit(), station.rolling))
  engine.setListenerView('cab')
  engine.setTunnel(0)
  assert.equal(wall.gain.heading, 0)
  assert.ok(feeds(hit(), station.rolling))
})

test('Dotonbori: the first covered centimetres enclose the wheels, without power, speech or a joint', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const track = new Track()
  const mouth = track.trenchCenterFraction - trenchPortalOffset()
  const exit = track.trenchCenterFraction + trenchPortalOffset()
  const step = .05 / track.getLength()
  const { tunnelWalls, tunnelWet, noiseFilter, noiseGain, motorGain, bogieGain } = priv(engine)
  const frame = (position: number) => {
    engine.setTunnel(track.tunnelAmountAt(position))
    engine.updateAmbient(.68, 0, 12)
    return { wall: tunnelWalls.gain.heading, reverb: tunnelWet.gain.heading, tone: noiseFilter.frequency.heading, level: noiseGain.gain.heading }
  }
  const outdoors = frame(mouth - step)
  assert.equal(outdoors.wall, 0)
  assert.equal(outdoors.reverb, 0)
  const starts = ctx.starts
  const inside = frame(mouth + step)
  assert.ok(tunnelWalls.gain.events.at(-1).tc <= .06 && tunnelWet.gain.events.at(-1).tc <= .1)
  const deep = frame(track.trenchCenterFraction)
  assert.ok(inside.wall > .75 * deep.wall && inside.wall < deep.wall)
  assert.ok(inside.reverb > .75 * deep.reverb && inside.reverb < deep.reverb)
  assert.ok(inside.tone < outdoors.tone * .85 && inside.level > outdoors.level * 1.35)
  assert.equal(engine.isAnnouncing, false)
  assert.equal(ctx.starts, starts)
  engine.setGamePaused(true)
  engine.tunnelWhoosh(true, .68)
  for (const layer of [motorGain, bogieGain, noiseGain]) assert.equal(layer.gain.heading, 0)
  assert.deepEqual(frame(track.trenchCenterFraction), deep, 'unpausing restores the same room and train')
  assert.equal(ctx.starts, starts)
  assert.ok(frame(exit - step).wall > .75 * deep.wall)
  assert.deepEqual(frame(exit + step), outdoors)
  priv(engine).duckFor(1)
  assert.equal(frame(track.trenchCenterFraction).level, deep.level * .5, 'the PA lowers the wheels before their reflections')
})

test('Dotonbori: late audio unlock starts under the same roof, only motion triggers the pressure event', t => {
  const { engine, ctx } = bootSeated(t, e => {
    e.setListenerView('cab')
    e.setTunnel(.001)
  })
  const { tunnelWalls, tunnelWet } = priv(engine)
  assert.ok(tunnelWalls.gain.heading > .2 && tunnelWet.gain.heading > .4)
  const starts = ctx.starts
  engine.tunnelWhoosh(true, 0)
  assert.equal(ctx.starts, starts)
  const pressure = (entering: boolean) => {
    const first = ctx.nodes.length
    engine.tunnelWhoosh(entering, .8)
    return ctx.nodes.slice(first).filter(n => n.kind === 'gain').map(n => Math.max(...n.gain.events.map(e => e.value)))
  }
  const entrance = pressure(true)
  assert.equal(entrance.length, 2)
  assert.equal(ctx.starts, starts + 2)
  const exit = pressure(false)
  assert.ok(exit.every((peak, i) => peak > 0 && peak < entrance[i]))
  assert.equal(ctx.starts, starts + 4)
  priv(engine).duckFor(1)
  assert.deepEqual(pressure(true), entrance.map(peak => peak * .5), 'the PA also ducks the pressure rush and body thump')
})

test('Dotonbori: a frozen audio clock retains just the latest room, never a queue of impacts', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const { roomWet, tunnelWet, tunnelWalls } = priv(engine)
  ctx.state = 'interrupted'
  for (let i = 0; i <= 40; i++) {
    engine.setTunnel(1 - Math.abs(1 - i / 20))
    engine.updateAmbient(.7, 0, 12, 0, 0, 0, 1)
  }
  for (const bus of [roomWet, tunnelWet, tunnelWalls]) assert.equal(bus.gain.events.length, 1)
  assert.equal(tunnelWet.gain.heading, 0)
  assert.equal(tunnelWalls.gain.heading, 0)
  ctx.state = 'running'
  engine.updateAmbient(.7, 0)
  assert.equal(railHits(engine, ctx).length, 0)
})

test('traction notches open the motor smoothly without moving its octave, wheel bed or neutral floor', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const { motorGain, motorOsc, motorSubOsc, motorFilter, bogieGain, noiseGain } = priv(engine)
  engine.updateAmbient(0.25, 0)
  const nodes = ctx.nodes.length
  const wheels = [bogieGain.gain.heading, noiseGain.gain.heading]
  const pitch = motorOsc.frequency.heading
  const neutral = motorGain.gain.heading
  const release = motorGain.gain.events.at(-1).tc
  let level = neutral, cutoff = motorFilter.frequency.heading
  for (let notch = 1; notch <= 5; notch++) {
    engine.setTraction(notch)
    engine.updateAmbient(0.25, 0)
    assert.ok(motorGain.gain.heading > level && motorFilter.frequency.heading > cutoff)
    assert.equal(motorOsc.frequency.heading, pitch)
    assert.equal(motorSubOsc.frequency.heading, pitch / 2)
    assert.deepEqual([bogieGain.gain.heading, noiseGain.gain.heading], wheels)
    const attack = motorGain.gain.events.at(-1).tc
    assert.ok(attack >= 0.06 && attack < release)
    level = motorGain.gain.heading
    cutoff = motorFilter.frequency.heading
  }
  engine.setTraction(0)
  engine.updateAmbient(0.25, 0)
  assert.equal(motorGain.gain.heading, neutral)
  assert.equal(ctx.nodes.length, nodes)
})

test('traction lift favours departure and leaves room for forest, crossing bell and station music', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const { motorGain } = priv(engine)
  engine.setTraction(5)
  const level = (speed = 0.25) => {
    engine.updateAmbient(speed, 0)
    return motorGain.gain.heading
  }
  const marker = { id: 'forest-inn', index: 0, tFraction: 0 }
  engine.setQuietJourney(marker, 0.99, 20000)
  const forest = level(), forestFast = level(1)
  engine.setQuietJourney(marker, 0, 20000)
  const powered = level()
  const lift = powered / forest, fast = level(1) / forestFast
  assert.ok(lift > 1.15 && lift < 1.30 && fast > 1 && fast < lift)
  engine.crossingTick(0.7)
  ctx.currentTime += 0.38
  assert.equal(level(), forest)
  ctx.currentTime += 1
  assert.equal(level(), powered)
  engine.playMelody(MELODY)
  assert.equal(level(), forest / 2)
  assert.equal(level(0), 0)
})

test('coasting releases traction while the wheels keep turning, glass and tunnel shape the whole train', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const { station, motorGain, noiseSource, noiseGain, bogieGain, wetSend, master } = priv(engine)
  const tone = station.rollingTone
  assert.ok(feeds(station.rolling, tone) && feeds(tone, master, tone.outputs[1]))
  assert.ok(feeds(tone.outputs[1], wetSend))
  const cab = tone.frequency.heading
  engine.setTraction(5)
  engine.updateAmbient(0.55, 0)
  const powered = motorGain.gain.heading
  const body = bogieGain.gain.heading
  const hiss = noiseGain.gain.heading
  const pace = noiseSource.playbackRate.heading
  assert.ok(body > 0 && hiss > 0)
  engine.setTraction(0)
  engine.updateAmbient(0.55, 0)
  assert.ok(motorGain.gain.heading < 0.25 * powered)
  assert.equal(bogieGain.gain.heading, body)
  assert.equal(noiseGain.gain.heading, hiss)
  assert.equal(noiseSource.playbackRate.heading, pace)
  const nodes = ctx.nodes.length
  engine.setListenerView('exterior')
  engine.updateAmbient(0.85, 0)
  assert.ok(tone.frequency.heading > 2 * cab)
  assert.ok(noiseSource.playbackRate.heading > pace && bogieGain.gain.heading > body)
  engine.updateAmbient(0.25, 0)
  const coast = noiseGain.gain.heading
  engine.updateAmbient(0.25, 1)
  assert.ok(noiseGain.gain.heading > coast)
  engine.setGamePaused(true)
  assert.equal(bogieGain.gain.heading, 0)
  engine.updateAmbient(0.55, 0)
  assert.equal(bogieGain.gain.heading, body)
  engine.setTunnel(1)
  engine.updateAmbient(0.55, 0)
  assert.ok(bogieGain.gain.heading > body)
  engine.updateAmbient(0, 0)
  for (const layer of [motorGain, noiseGain, bogieGain]) assert.equal(layer.gain.heading, 0)
  assert.equal(ctx.nodes.length, nodes)
})

// Linear resampling at the actual playback rate for an offline comparison of
// the mono wheel signals before room, cab and platform distance processing.
function sampleRail(source: FakeNode, rate: number) {
  const raw: Float32Array = source.buffer.getChannelData(0)
  const step = source.buffer.sampleRate * source.playbackRate.heading / rate
  const size = Math.min(rate, Math.floor((raw.length - 1) / step))
  const data = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    const j = Math.floor(i * step)
    data[i] = raw[j] + (i * step - j) * (raw[j + 1] - raw[j])
  }
  return data
}

function bandpass(x: Float32Array, rate: number, hz: number, q: number) {
  const w = 2 * Math.PI * hz / rate
  const alpha = Math.sin(w) / (2 * q)
  const feedback = 2 * Math.cos(w)
  const y = new Float32Array(x.length)
  for (let i = 0; i < x.length; i++) {
    y[i] = (alpha * (x[i] - (x[i - 2] ?? 0)) + feedback * (y[i - 1] ?? 0) - (1 - alpha) * (y[i - 2] ?? 0)) / (1 + alpha)
  }
  return y
}

for (const rate of [44100, 48000]) {
  test(`rail joints at ${rate} Hz: even the softer axle clears the rolling bed and decays before the next hit`, t => {
    const { engine, ctx } = boot(t)
    const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
    const mid = (x: Float32Array) => bandpass(x, rate, 1016, 1016 / (2400 - 430))
    const { noiseSource, noiseGain, noiseFilter, bogieGain, bogieFilter } = priv(engine)
    for (const speed of [15, 50, 95]) {
      engine.updateAmbient(speed / 95, 0)
      const texture = sampleRail(noiseSource, rate)
      const roll = bandpass(texture, rate, bogieFilter.frequency.heading, bogieFilter.Q.value)
      const hiss = bandpass(texture, rate, noiseFilter.frequency.heading, noiseFilter.Q.value)
      const bed = rms(mid(roll.map((s, i) => s * bogieGain.gain.heading + hiss[i] * noiseGain.gain.heading)))
      // One joint per profile and both axle timbres. The gain comes from
      // the game, including its softest lip and the rear wheelset factor.
      for (const joint of [0, 1, 3, 4]) {
        let front = 0
        for (const trailing of [false, true]) {
          engine.setRailContact(joint, trailing)
          engine.updateAmbient(speed / 95, 0, 12, 0, 0, 0, 0.76 * (trailing ? 0.81 : 1))
          const source = railHits(engine, ctx).at(-1)!
          const samples = sampleRail(source, rate)
          const hit = source.outputs[0] as FakeNode
          const start = rms(mid(samples).slice(0, 0.020 * rate))
          assert.ok(Math.max(...samples.map(Math.abs)) <= 1)
          assert.ok(rms(samples.slice(0.045 * rate, 0.060 * rate)) < 0.1 * start, 'the first hit masks the next')
          assert.ok(rms(bandpass(samples, rate, 4500, 1.2)) < rms(mid(samples)) * 0.4, 'excessive high-frequency click')
          const body = rms(bandpass(samples, rate, 175, 1).slice(0, 0.020 * rate))
          assert.ok(body > 0.1, 'floor resonance missing')
          if (trailing) assert.ok(start / body < front, 'the rear wheelset should sound darker')
          else front = start / body
          const margin = 20 * Math.log10(start * hit.gain.heading / bed)
          assert.ok(margin > 5 && margin < 16, `${speed} km/h at joint ${joint}: ${margin.toFixed(1)} dB over rolling noise`)
        }
      }
    }
  })
}

test('platform speaker: doors, glass and distance shape both direct sound and canopy reflection', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('cab'))
  const s = priv(engine).station
  assert.ok(feeds(s.music, s.speaker))
  assert.equal(s.speaker.type, 'highpass')
  const colour = s.speaker.outputs[0] as FakeNode
  assert.equal(colour.type, 'peaking')
  assert.ok(colour.gain.value < 0 && colour.frequency.value >= 2000 && colour.frequency.value <= 3500)
  assert.ok(feeds(colour, s.direction) && feeds(s.direction, s.room) && feeds(s.room, s.direct))
  const canopy = ctx.nodes.find(node => node.kind === 'delay')!
  assert.ok(canopy && canopy.delayTime.value >= 0.02 && canopy.delayTime.value < 0.05)
  assert.ok(feeds(s.direct, priv(engine).master, priv(engine).wetSend, canopy))
  const bounce = canopy.outputs[0] as FakeNode
  assert.ok(bounce.type === 'lowpass' && bounce.frequency.value < 2500)
  assert.ok(feeds(bounce, s.reflectedDirection) && feeds(s.reflectedDirection, s.reflection))
  assert.ok(feeds(s.reflection, priv(engine).master), 'a single bounce, no feedback loop')
  engine.updateAmbient(0, 0, 12, 0, 1, -0.55)
  const shut = s.direct.gain.heading
  const glass = s.room.frequency.heading
  assert.ok(s.direction.pan.heading < 0 && s.reflectedDirection.pan.heading > 0)
  engine.updateAmbient(0, 0, 12, 1, 1, -0.55)
  assert.ok(s.direct.gain.heading > shut && s.room.frequency.heading > glass)
  const open = s.direct.gain.heading
  engine.setListenerView('exterior')
  engine.updateAmbient(0, 0, 12, 1, 1, 0.55)
  const near = s.direct.gain.heading
  assert.ok(near > open && s.direction.pan.heading > 0 && s.reflectedDirection.pan.heading < 0)
  engine.updateAmbient(0.7, 0, 12, 0, 1, 0.55, 0, 100)
  assert.ok(s.direct.gain.heading > 0 && s.direct.gain.heading < near * 0.5)
  engine.updateAmbient(0.7, 0, 12, 0, 0, 0, 0, 250)
  assert.equal(s.direct.gain.heading, 0, 'a ringing platform melody cannot follow the departed train')
  assert.equal(s.rolling.gain.heading, 1, 'the train still runs under the exterior camera')
})

test('fixed microphone: the train recedes, platform stays local and directions remain understandable', t => {
  const { engine, ctx } = bootSeated(t, e => e.setListenerView('platform'))
  const s = priv(engine).station
  engine.updateAmbient(0.6, 0, 12, 0, 1, -0.55, 0.8, 0, 0)
  const pa = s.trainLevel.gain.heading
  const local = s.direct.gain.heading
  const { motorGain, noiseGain, tunnelWalls } = priv(engine)
  assert.ok(feeds(motorGain, s.rolling, tunnelWalls))
  assert.ok(feeds(noiseGain, s.rolling, noiseGain.outputs[1]) && feeds(noiseGain.outputs[1], tunnelWalls))
  assert.equal(tunnelWalls.gain.heading, 0, 'no close reflections at the fixed platform microphone')
  assert.ok(feeds(priv(engine).stationMurmurPanner, s.room))
  assert.ok(feeds(priv(engine).crowdGain, s.room))
  assert.ok(feeds(railHits(engine, ctx)[0].outputs[0] as FakeNode, s.rolling), 'rail strike follows the motor')
  engine.updateAmbient(0.6, 0, 12, 0, 1, -0.55, 0, 0, 110)
  assert.ok(s.rolling.gain.heading > 0 && s.rolling.gain.heading < 0.5)
  engine.updateAmbient(0.6, 0, 12, 0, 1, -0.55, 0, 0, 350)
  assert.equal(s.rolling.gain.heading, 0)
  assert.equal(s.direct.gain.heading, local)
  assert.ok(s.trainLevel.gain.heading < pa && s.trainLevel.gain.heading > 0.5)
  engine.setRain(1)
  engine.updateAmbient(0, 0, 12, 0, 1, -0.55, 0, 0, 350)
  const rain = priv(engine).rainPatterFilter.frequency.heading
  const nodes = ctx.nodes.length
  const moves = s.rolling.gain.events.length
  for (let frame = 0; frame < 300; frame++) engine.updateAmbient(0.6, 0, 12, 0, 1, -0.55, 1, 0, 350)
  engine.tunnelWhoosh(true, 0.6)
  assert.equal(priv(engine).rainPatterFilter.frequency.heading, rain, 'no slipstream at the fixed microphone')
  assert.equal(ctx.nodes.length, nodes, 'distant axles and tunnels make no new sources')
  assert.equal(s.rolling.gain.events.length, moves, 'no repeated automation at steady distance')
  for (const view of ['exterior', 'cab', 'platform'] as const) {
    engine.setListenerView(view)
    engine.updateAmbient(0.6, 0, 12, 0, 1, 0.55)
    assert.equal(s.rolling.gain.heading, 1)
  }
  assert.equal(ctx.nodes.length, nodes, 'the same graph follows the camera')
})

test('closing warning and carrier use the platform, next stop travels with the driver, music ducks then recovers', t => {
  const { engine, ctx } = boot(t)
  const s = priv(engine).station
  assert.ok(feeds(priv(engine).paBedGain, s.announcement))
  assert.ok(feeds(s.announcement, s.atPlatform, s.onTrain) && feeds(s.atPlatform, s.speaker))
  assert.ok(s.announcement.type === 'highshelf' && s.announcement.gain.value < 0)
  engine.announce({ kind: 'closing' })
  assert.equal(s.atPlatform.gain.heading, 1)
  assert.equal(s.onTrain.gain.heading, 0)
  assert.ok(s.music.gain.heading > 0 && s.music.gain.heading <= 0.5)
  advance(t, ctx, 10)
  assert.equal(s.music.gain.heading, 1)
  engine.announce({ kind: 'depart' })
  assert.equal(s.atPlatform.gain.heading, 0)
  assert.equal(s.onTrain.gain.heading, 1)
  advance(t, ctx, 6)
  assert.equal(s.music.gain.heading, 1)
})
