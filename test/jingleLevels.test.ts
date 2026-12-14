import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { AudioEngine } from '../src/audio/AudioEngine.ts'
import { VOICE_IDS, voiceSpec } from '../src/audio/jingleVoices.ts'
import { leadOf, stationJingle } from '../src/data/jingles.ts'
import { STATIONS } from '../src/data/stations.ts'

// ————————————————————————————————————————————————————————————————
// How loud the jingles are.
//
// Loudness is the one property of a jingle that nothing in this repository
// can check by reading notes: it comes out of oscillators, filters and thirty
// nine trims, and nobody in the pipeline can listen. So it is MEASURED —
// scripts/audio/measure-jingles.mjs renders every jingle in a muted headless
// browser with the game's own synth and writes what it finds to
// docs/rc/rc-0.5.0/jingles-render.json — and this test reads that file.
//
// Two things are pinned. The numbers: every station inside the loudness
// window around the published bell melody, nothing over the peak ceiling, the
// tune never buried under its own accompaniment. And that they are numbers
// about THIS code: the report carries a fingerprint of every recipe, level
// and score it measured, and the same fingerprint is worked out here from the
// source. Retune a voice or rewrite a bar without measuring again and this
// fails, with the command to run.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const REPORT = 'docs/rc/rc-0.5.0/jingles-render.json'
const HOW = `measure again: node scripts/audio/measure-jingles.mjs <a free port> --strict --out ${REPORT}  (add --calibrate --write first if a voice changed)`

interface Row {
  station: string
  voice: string
  seconds: number
  lufs: number
  offLu: number
  peak: number
  openingLu: number
  leadLu: number
  buildMs: number
}
interface Report {
  measured: string
  volume: number
  reference: { lufs: number; peakMax: number; stations: number; silent: string[] }
  window: { lu: number; peakCeiling: number }
  summary: { outside: string[]; overCeiling: string[] }
  jingles: Row[]
  voices: { voice: string; level: number }[]
}
const report = JSON.parse(readFileSync(join(here, '..', REPORT), 'utf8')) as Report

function fnv(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** A jingle may sit this far from the published melody. One LU is about the smallest step heard between two programmes. */
const WINDOW_LU = 1.5
/** Before the master (0.85). The published bell melody itself peaks at 0.79. */
const PEAK_CEILING = 0.9
/** The tune alone against the whole, in LU: at −3 the accompaniment carries as much as the tune does. */
const LEAD_FLOOR_LU = -3
/** The first two seconds against the whole: a jingle that opens far under itself has not said who it is by the time it must. */
const OPENING_FLOOR_LU = -3

/** The text between `// <tag>` and `// </tag>` in a file of the repo; the markers must be there exactly once. */
function region(file: string, tag: string): string {
  const text = readFileSync(join(here, '..', file), 'utf8')
  const parts = text.split(`// <${tag}>`)
  assert.equal(parts.length, 2, `${file}: the <${tag}> marker must appear exactly once`)
  const inner = parts[1].split(`// </${tag}>`)
  assert.equal(inner.length, 2, `${file}: the </${tag}> marker must appear exactly once`)
  return inner[0]
}

test('the measurements are of this code: every score, recipe and level, the synth and the reference bell are the ones that were rendered', () => {
  // The same recipe as fingerprintText in scripts/audio/measure-jingles.mjs: the files themselves. The whole
  // of jingles.ts, so how a score compiles (role defaults, swing, tuning) counts as much as its notes; the
  // synth and both copies of the reference bell, so a change to how notes become sound counts too.
  // Texts and not compiled timelines on purpose: the Chrome that renders and the node that tests round a
  // frequency one unit in the last place apart on 158 notes, and a hash of floats only ever matches on the
  // engine that made it.
  const texts = [
    readFileSync(join(here, '../src/data/jingles.ts'), 'utf8'),
    readFileSync(join(here, '../src/audio/jingleVoices.ts'), 'utf8'),
    readFileSync(join(here, '../src/audio/jingleSynth.ts'), 'utf8'),
    region('src/audio/AudioEngine.ts', 'reference-bell'),
    region('scripts/audio/measure-jingles.mjs', 'reference-bell'),
  ].join('\n')
  assert.equal(report.measured, fnv(texts), `the scores, the voices, the synth or the reference bell changed since the jingles were last measured — ${HOW}`)
  for (const v of report.voices) assert.equal(voiceSpec(v.voice as (typeof VOICE_IDS)[number]).level, v.level, v.voice)
})

// ——— The reference bell, as built ———
//
// The levels are set against a TRANSCRIPTION of the engine's bell, because the
// script renders it without the rest of the engine. The fingerprint above
// says when either text changed; it cannot say the two still agree — retune
// the engine's bell, re-measure, and the script renders its unchanged copy,
// gets the same numbers and the report goes green against a bell the game no
// longer plays. So both are BUILT here, on a context that only keeps records,
// and what they build has to be the same: every node, waveform, frequency,
// pan, envelope event, start, stop and connection.

class BellParam {
  value: number
  events: [string, number, number][] = []
  constructor(value: number) {
    this.value = value
  }
  setValueAtTime(value: number, time: number) {
    this.events.push(['set', value, time])
    return this
  }
  setTargetAtTime(value: number, time: number) {
    this.events.push(['target', value, time])
    return this
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push(['linear', value, time])
    return this
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.events.push(['exp', value, time])
    return this
  }
  cancelScheduledValues() {
    return this
  }
}
class BellNode {
  kind: string
  type = ''
  outputs: unknown[] = []
  started: number | null = null
  stopped: number | null = null
  curve: unknown = null
  buffer: unknown = null
  loop = false
  constructor(kind: string, params: Record<string, number>) {
    this.kind = kind
    for (const [name, value] of Object.entries(params)) (this as unknown as Record<string, BellParam>)[name] = new BellParam(value)
  }
  connect(to: unknown) {
    this.outputs.push(to)
    return to
  }
  disconnect() {}
  start(when = 0) {
    this.started = when
  }
  stop(when = 0) {
    this.stopped = when
  }
}
/** Just enough of an AudioContext for an engine to unlock on, and for the transcription to play into. */
class BellContext {
  static last: BellContext
  currentTime = 0
  state = 'running'
  sampleRate = 8000
  destination = new BellNode('destination', {})
  nodes: BellNode[] = []
  constructor() {
    BellContext.last = this
  }
  private make(kind: string, params: Record<string, number>) {
    const node = new BellNode(kind, params)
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
  createBuffer(_channels: number, length: number) {
    return { length, getChannelData: () => new Float32Array(length) }
  }
  resume() {
    return Promise.resolve()
  }
  suspend() {
    return Promise.resolve()
  }
}

/** What a set of nodes is, in the order they were made. Connections inside the set by index; anything leaving it (the engine's dry path and reverb send, the script's destination) is one mark. */
function built(nodes: BellNode[]) {
  return nodes.map((node) => ({
    kind: node.kind,
    type: node.type,
    started: node.started,
    stopped: node.stopped,
    params: Object.entries(node)
      .filter(([, v]) => v instanceof BellParam)
      .map(([name, v]) => [name, (v as BellParam).value, (v as BellParam).events]),
    to: [...new Set(node.outputs.map((o) => (nodes.includes(o as BellNode) ? nodes.indexOf(o as BellNode) : 'out')))],
  }))
}

test('the bell the levels are set against is the one the game plays: the engine and the transcription build the same instrument', () => {
  const g = globalThis as Record<string, unknown>
  g.window = g
  g.document = { hidden: false, addEventListener() {} }
  g.addEventListener = () => {}
  g.AudioContext = BellContext
  const engine = new AudioEngine()
  engine.unlock()
  const ctx = BellContext.last
  // The transcription, run exactly as written. Its region opens on the tail of a comment line whose `//` the marker took.
  const pluckBell = new Function(`//${region('scripts/audio/measure-jingles.mjs', 'reference-bell')}\nreturn pluckBell`)()
  // A short note (its release held at the 0.15 floor), a middling one and a long one; on different starts.
  for (const [freq, start, duration] of [
    [261.63, 1, 0.12],
    [440, 2.5, 0.5],
    [880, 4, 1.3],
  ]) {
    const before = ctx.nodes.length
    ;(engine as unknown as { pluck: (f: number, s: number, d: number, timbre: string, v: number) => void }).pluck(freq, start, duration, 'bell', 0.4)
    const game = built(ctx.nodes.slice(before))
    assert.ok(game.length > 0, 'the engine built no bell')
    const script = new BellContext()
    pluckBell(script, freq, start, duration, 0.4)
    assert.deepEqual(built(script.nodes), game, `the reference bell and its transcription differ on ${freq} Hz for ${duration} s — change the transcription with the bell, then ${HOW}`)
  }
})

test('every station was measured, at the level the game plays it', () => {
  assert.deepEqual(
    report.jingles.map((r) => r.station).sort(),
    STATIONS.map((s) => s.placeId).sort(),
  )
  for (const row of report.jingles) {
    const jingle = stationJingle(row.station)!
    assert.equal(row.voice, leadOf(jingle).voice, row.station)
    assert.ok(Math.abs(row.seconds - jingle.duration) < 0.01, row.station)
  }
  // JINGLE_VOLUME, and the level Game hands the legacy melody: the reference only means something at the same one.
  assert.equal(report.volume, 0.4)
  assert.ok(readFileSync(join(here, '../src/audio/AudioEngine.ts'), 'utf8').includes('export const JINGLE_VOLUME = 0.4'))
})

test('no station is louder than its neighbour: all within the window around the published melody', () => {
  assert.deepEqual(report.window, { lu: WINDOW_LU, peakCeiling: PEAK_CEILING })
  for (const row of report.jingles) {
    assert.ok(Math.abs(row.offLu) <= WINDOW_LU, `${row.station} is ${row.offLu} LU from the reference (${report.reference.lufs} LUFS)`)
    assert.ok(Math.abs(row.lufs - report.reference.lufs - row.offLu) < 0.02, row.station)
  }
  // The window is a ceiling with room, not a number everything scrapes: the set as a whole is far tighter.
  const offs = report.jingles.map((r) => r.offLu)
  assert.ok(Math.max(...offs) - Math.min(...offs) <= 1.5, `the set spans ${(Math.max(...offs) - Math.min(...offs)).toFixed(2)} LU`)
  assert.deepEqual(report.summary.outside, [])
})

test('nothing clips: no jingle peaks over the ceiling, and the reference they are set against is the nineteen stations that had a melody', () => {
  for (const row of report.jingles) assert.ok(row.peak <= PEAK_CEILING, `${row.station} peaks at ${row.peak}`)
  assert.deepEqual(report.summary.overCeiling, [])
  assert.equal(report.reference.stations, 19)
  assert.equal(report.reference.silent.length, 11)
  assert.ok(report.reference.peakMax < PEAK_CEILING)
})

test('the tune is on top of its own accompaniment, and has spoken inside two seconds', () => {
  for (const row of report.jingles) {
    assert.ok(row.leadLu >= LEAD_FLOOR_LU, `${row.station}: the tune alone is ${row.leadLu} LU under the whole — the accompaniment is covering it`)
    assert.ok(row.openingLu >= OPENING_FLOOR_LU, `${row.station}: its first two seconds are ${row.openingLu} LU under the rest`)
  }
})

test('no instrument is silent, deafening or left at a level nobody measured', () => {
  const measured = new Set(report.voices.map((v) => v.voice))
  for (const id of VOICE_IDS) {
    assert.ok(measured.has(id), `${id} is in the table and was never measured`)
    const level = voiceSpec(id).level
    // The widest trims belong to the band-passed lutes; past this a recipe is wrong, not quiet.
    assert.ok(level >= 0.25 && level <= 6, `${id}: level ${level}`)
  }
})
