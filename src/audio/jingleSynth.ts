// ————————————————————————————————————————————————————————————————
// Plays a station jingle: turns its timeline (data/jingles.ts) and the
// instrument table (jingleVoices.ts) into Web Audio nodes.
//
// It takes a BaseAudioContext and two nodes to play into, and nothing else —
// no AudioEngine, no game. That is what lets three very different callers use
// the SAME code: the engine on a platform, a fake graph under node's test
// runner (test/jingleSynth.test.ts counts what gets built), and an
// OfflineAudioContext in a muted headless browser that renders every jingle
// to a buffer and measures it (scripts/audio/measure-jingles.mjs). Nobody who
// works on this can hear it; the buffer is the next best witness.
//
// Everything is scheduled once, up front, on the audio clock: a pass of a
// jingle is a few hundred nodes created in one go while the train stands at
// the platform, and after that the main thread does nothing at all. There is
// no per-frame work here and there must never be.
// ————————————————————————————————————————————————————————————————

import type { Jingle, JingleNote } from '../data/jingles.ts'
import { JINGLE_VOICES, type VoiceSpec } from './jingleVoices.ts'

export interface JingleSinks {
  /** Where the sound goes. */
  dry: AudioNode
  /** The room's reverb send, if there is one. */
  wet?: AudioNode | null
}

export interface ScheduledJingle {
  /** Seconds from `when` to the end of the last WRITTEN note — when the next pass may begin. */
  duration: number
  /** Context time at which the last node falls silent (a struck note rings past its written length). */
  tail: number
  /**
   * Cuts the pass: every source still due to run at context time `at` stops
   * AT `at`, notes not yet begun included. It never lengthens anything — a
   * source already due to stop earlier keeps its own time. The caller fades
   * what this pass plays into down to zero by `at` first, because stopping
   * an oscillator mid-swing is a click.
   *
   * Without it a pass cut by a fade alone goes on running in silence to its
   * last written note: up to some 350 nodes for ten seconds, for nobody.
   */
  stop(at: number): void
}

/** A started source and when it is due to stop: what ScheduledJingle.stop() may bring forward. */
interface Running {
  node: AudioScheduledSourceNode
  until: number
}

/** How much of a written note a held voice actually sounds before letting go: the tonguing between two notes. */
const HELD_LEGATO = 0.94
/** A ring is followed down 60 dB and then closed to true zero over this long, so no oscillator is ever cut mid-swing. */
const CLOSE_S = 0.012
/** Filters are kept inside what every sample rate in use can represent. */
const MIN_HZ = 40
const MAX_HZ = 16000
const clampHz = (hz: number) => Math.min(MAX_HZ, Math.max(MIN_HZ, hz))
/**
 * A part whose voice has a 1:1 frequency-modulation pair (the electric piano)
 * goes through a high-pass this low: at 1:1 one sideband lands on 0 Hz, a DC
 * step under every stroke that nobody hears and that only eats headroom. Q is
 * in dB for a high-pass — −3.01 is Butterworth, no bump at the corner.
 */
const DC_BLOCK_HZ = 20
const BUTTERWORTH_Q_DB = -3.01

/**
 * Noise is a fixed sequence, not a draw: it is part of the instruments, so it
 * is the same on every device and in every world. Two lengths, one buffer of
 * each per context. A stroke (a bachi, a knock) is over in a fraction of a
 * second, and one second serves them all. A held breath or the surf can sound
 * for nearly five: looped from one second, the surf came round again once a
 * second, the same second every time, so a held note gets a buffer longer
 * than any of them sounds (a test holds every noise source to its buffer).
 */
const STROKE_NOISE = { seconds: 1, seed: 0x6a696e67, cache: new WeakMap<BaseAudioContext, AudioBuffer>() }
const HELD_NOISE = { seconds: 5, seed: 0x77617665, cache: new WeakMap<BaseAudioContext, AudioBuffer>() }

function noiseBuffer(ctx: BaseAudioContext, kind: typeof STROKE_NOISE): AudioBuffer {
  let buffer = kind.cache.get(ctx)
  if (buffer) return buffer
  const length = Math.floor(ctx.sampleRate * kind.seconds)
  buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let state = kind.seed
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    data[i] = state / 0x80000000 - 1
  }
  kind.cache.set(ctx, buffer)
  return buffer
}

/**
 * Schedules one pass of `jingle` to begin at context time `when`.
 *
 * `volume` is the level of the lead part; every other part is set against it
 * by the score. Nothing here asks whether the context is running — that is
 * the caller's job (AudioEngine.playJingle asks `live`).
 */
export function scheduleJingle(ctx: BaseAudioContext, sinks: JingleSinks, jingle: Jingle, when: number, volume: number): ScheduledJingle {
  let tail = when
  let noteIndex = 0
  const running: Running[] = []
  for (const part of jingle.parts) {
    if (part.notes.length === 0) continue
    const spec: VoiceSpec = JINGLE_VOICES[part.voice]
    const level = volume * part.gain * spec.level

    // One bus and one panner per PART, not per note: a part is a player
    // sitting in one place.
    const bus = ctx.createGain()
    const panner = ctx.createStereoPanner()
    panner.pan.value = part.pan
    if (spec.ops.some((op) => op.fm?.ratio === 1)) {
      const dcBlock = ctx.createBiquadFilter()
      dcBlock.type = 'highpass'
      dcBlock.frequency.value = DC_BLOCK_HZ
      dcBlock.Q.value = BUTTERWORTH_Q_DB
      bus.connect(dcBlock)
      dcBlock.connect(panner)
    } else {
      bus.connect(panner)
    }
    panner.connect(sinks.dry)
    if (sinks.wet) panner.connect(sinks.wet)

    const lfos: OscillatorNode[] = []
    // A vibraphone's motor: the level of the whole part breathes.
    if (spec.tremolo) {
      const depth = (level * spec.tremolo.depth) / 2
      bus.gain.value = level - depth
      const lfo = ctx.createOscillator()
      lfo.frequency.value = spec.tremolo.hz
      const amount = ctx.createGain()
      amount.gain.value = depth
      lfo.connect(amount)
      amount.connect(bus.gain)
      lfos.push(lfo)
    } else {
      bus.gain.value = level
    }
    // A player's vibrato: one slow wobble, in cents, on every oscillator of the part.
    let vibrato: GainNode | null = null
    if (spec.vibrato) {
      const lfo = ctx.createOscillator()
      lfo.frequency.value = spec.vibrato.hz
      vibrato = ctx.createGain()
      vibrato.gain.value = spec.vibrato.cents
      lfo.connect(vibrato)
      lfos.push(lfo)
    }

    let partTail = when
    for (const note of part.notes) {
      partTail = Math.max(partTail, playNote(ctx, spec, bus, vibrato, when + note.start, note, noteIndex++, running))
    }
    for (const lfo of lfos) {
      lfo.start(when)
      lfo.stop(partTail)
      running.push({ node: lfo, until: partTail })
    }
    tail = Math.max(tail, partTail)
  }
  return {
    duration: jingle.duration,
    tail,
    stop(at: number) {
      for (const source of running) {
        // A second stop() replaces the first, so one that is already due earlier is left alone.
        if (source.until <= at) continue
        source.node.stop(at)
        source.until = at
      }
    },
  }
}

/** One note of one voice. Returns the context time at which its last node stops; every source it starts goes into `running`. */
function playNote(
  ctx: BaseAudioContext,
  spec: VoiceSpec,
  out: AudioNode,
  vibrato: AudioNode | null,
  t: number,
  note: JingleNote,
  index: number,
  running: Running[],
): number {
  const f = note.freq
  const held = spec.envelope === 'held'
  // A held note shorter than its own attack still has to arrive somewhere.
  const attack = held ? Math.min(spec.attack, note.duration * 0.5) : spec.attack
  const peakAt = t + attack
  // Held: sounds for the written length, then releases. Struck: rings by itself.
  const gateEnd = held ? t + Math.max(attack, note.duration * HELD_LEGATO) : peakAt
  const silentAt = held ? gateEnd + spec.decay : peakAt + spec.decay + CLOSE_S
  const stopAt = silentAt + 0.02

  /** The level of one source over the note: up, then either held and released or left to ring `ring` seconds. */
  const shape = (param: AudioParam, peak: number, ring: number) => {
    param.setValueAtTime(0, t)
    param.linearRampToValueAtTime(peak, peakAt)
    if (held) {
      param.setValueAtTime(peak, gateEnd)
      param.linearRampToValueAtTime(0, gateEnd + spec.decay)
    } else {
      param.exponentialRampToValueAtTime(peak * 0.001, peakAt + ring)
      param.linearRampToValueAtTime(0, peakAt + ring + CLOSE_S)
    }
  }
  /** Fixed detune plus the bend into the note; the part's vibrato rides on top. */
  const tune = (param: AudioParam, cents: number) => {
    if (spec.bend) {
      param.setValueAtTime(cents + spec.bend.cents, t)
      param.linearRampToValueAtTime(cents, t + spec.bend.time)
    } else if (cents !== 0) {
      param.value = cents
    }
    if (vibrato) vibrato.connect(param)
  }

  let dest = out
  if (spec.filter) {
    const filter = ctx.createBiquadFilter()
    filter.type = spec.filter.type
    filter.Q.value = spec.filter.q
    const from = clampHz(f * spec.filter.from)
    const to = clampHz(f * spec.filter.to)
    filter.frequency.setValueAtTime(from, t)
    if (from !== to) filter.frequency.exponentialRampToValueAtTime(to, t + spec.filter.time)
    filter.connect(out)
    dest = filter
  }

  for (const op of spec.ops) {
    const osc = ctx.createOscillator()
    osc.type = op.type
    osc.frequency.value = f * op.ratio
    tune(osc.detune, op.detune ?? 0)
    const level = ctx.createGain()
    shape(level.gain, op.gain * note.velocity, spec.decay * (op.decay ?? 1))
    osc.connect(level)
    level.connect(dest)
    if (op.fm) {
      const modHz = f * op.ratio * op.fm.ratio
      const mod = ctx.createOscillator()
      mod.frequency.value = modHz
      tune(mod.detune, op.detune ?? 0)
      const depth = ctx.createGain()
      const peak = op.fm.index * modHz
      // Bright at the stroke, round a moment later: the index falls to a
      // tenth in `decay` seconds and to a hundredth in three times that.
      depth.gain.setValueAtTime(peak, t)
      depth.gain.exponentialRampToValueAtTime(peak * 0.1, t + op.fm.decay)
      depth.gain.exponentialRampToValueAtTime(peak * 0.01, t + op.fm.decay * 3)
      mod.connect(depth)
      depth.connect(osc.frequency)
      mod.start(t)
      mod.stop(stopAt)
      running.push({ node: mod, until: stopAt })
    }
    osc.start(t)
    osc.stop(stopAt)
    running.push({ node: osc, until: stopAt })
  }

  if (spec.noise) {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, held ? HELD_NOISE : STROKE_NOISE)
    src.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = clampHz(spec.noise.tracks ? f * spec.noise.hz : spec.noise.hz)
    band.Q.value = spec.noise.q
    const level = ctx.createGain()
    const peak = spec.noise.gain * note.velocity
    if (held) {
      shape(level.gain, peak, 0)
    } else {
      // The bachi, the skin, the knock: over almost before the note has begun.
      level.gain.setValueAtTime(0, t)
      level.gain.linearRampToValueAtTime(peak, t + 0.001)
      level.gain.exponentialRampToValueAtTime(peak * 0.001, t + 0.001 + spec.noise.decay)
      level.gain.linearRampToValueAtTime(0, t + 0.001 + spec.noise.decay + CLOSE_S)
    }
    src.connect(band)
    band.connect(level)
    // Straight to the part, not through the note's own filter: a plectrum is not the string.
    level.connect(out)
    // Each note starts somewhere else in its buffer, so two strokes are not one sample played twice
    // and two breaths are not one breath. (Looped, a note shorter than its buffer never meets itself.)
    src.start(t, held ? (index * 0.731) % HELD_NOISE.seconds : (index * 0.137) % 0.9)
    const srcStop = held ? stopAt : t + spec.noise.decay + CLOSE_S + 0.02
    src.stop(srcStop)
    running.push({ node: src, until: srcStop })
  }

  return stopAt
}
