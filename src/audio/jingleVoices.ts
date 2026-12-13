// ————————————————————————————————————————————————————————————————
// The instruments the station jingles are played on.
//
// Pure data: no Web Audio here, so node's test runner can read it. The synth
// (jingleSynth.ts) turns one of these into oscillators; the differentiation
// test (test/jingles.test.ts) reads the SAME table to say how far apart two
// instruments are — brightness, attack, how long they ring, whether they are
// struck or blown. A timbre that only existed inside the synth would be a
// timbre no test could compare, and nobody in the pipeline can hear.
//
// One recipe for all of them: a few oscillators ("ops"), each optionally
// frequency-modulated by one more (classic two-operator FM — the way the
// station chimes of the nineties were actually made), an optional filter
// sweep for plucked strings, an optional burst or bed of noise for breath,
// bachi and drum skins, and a pitch bend for the things that scoop.
// ————————————————————————————————————————————————————————————————

/** What the ear files the instrument under. Two voices of one family are the pairs most easily confused. */
export type VoiceFamily = 'bell' | 'mallet' | 'pluck' | 'blown' | 'bowed' | 'reed' | 'keys' | 'synth' | 'perc' | 'pad'

export interface VoiceOp {
  type: OscillatorType
  /** Frequency as a multiple of the note's. */
  ratio: number
  /** Peak level of this partial before the voice's own trim. */
  gain: number
  /** Struck voices only: this partial's ring as a fraction of the voice's. Upper partials die first. */
  decay?: number
  /** Cents of fixed detune (a second string, a second reed). */
  detune?: number
  /**
   * A modulator on this op's frequency. `index` is the peak deviation in
   * multiples of the modulator's own frequency; it falls to a tenth of that
   * in `decay` seconds, which is what makes the attack bright and the tail
   * round.
   */
  fm?: { ratio: number; index: number; decay: number }
}

export interface VoiceSpec {
  family: VoiceFamily
  /**
   * 'struck' rings out by itself however long the note is written; 'held'
   * sounds for the written length and then lets go.
   */
  envelope: 'struck' | 'held'
  /** Seconds to full level. */
  attack: number
  /** Struck: seconds for the ring to fall 60 dB. Held: seconds of release once the written note ends. */
  decay: number
  ops: VoiceOp[]
  /**
   * A low-pass (or band-pass) over the whole note whose cutoff sweeps from
   * `from`×f to `to`×f in `time` seconds.
   *
   * `q` is read the way Web Audio reads it, which is NOT the same unit for the
   * two types: on a low-pass it is in dB (linear Q = 10^(q/20): −3.01 is
   * Butterworth, flat; 0 is a linear Q of 1, a bump of about 1 dB at the
   * corner; 2.5 peaks about 3 dB), on a band-pass it is the plain linear Q
   * (bandwidth = centre/Q). A recipe that swaps the type has to swap the
   * number with it.
   */
  filter?: { type: 'lowpass' | 'bandpass'; from: number; to: number; time: number; q: number }
  /**
   * Noise mixed in: a transient (gone in `decay` seconds) on a struck voice, a
   * bed that follows the note on a held one. `hz` is the band's centre — a
   * multiple of the note's frequency when `tracks` is set, absolute otherwise.
   * Always band-passed, so its `q` is the linear Q.
   */
  noise?: { gain: number; decay: number; hz: number; q: number; tracks?: boolean }
  /** The note starts this many cents off and settles in `time` seconds (koto pull, shakuhachi scoop, a drum skin). */
  bend?: { cents: number; time: number }
  /** Slow pitch wobble shared by a whole part (one LFO per part, not per note). */
  vibrato?: { hz: number; cents: number }
  /** Slow level wobble shared by a whole part (a vibraphone's motor). */
  tremolo?: { hz: number; depth: number }
  /** Final trim, set by measurement so every voice leaves at a comparable loudness (docs/JINGLES.md). */
  level: number
}

const sine = (ratio: number, gain: number, extra: Partial<VoiceOp> = {}): VoiceOp => ({ type: 'sine', ratio, gain, ...extra })
const wave = (type: OscillatorType, ratio: number, gain: number, extra: Partial<VoiceOp> = {}): VoiceOp => ({ type, ratio, gain, ...extra })

export const JINGLE_VOICES = {
  // ── Bells ────────────────────────────────────────────────────────────────
  /** Tubular bell: the big station chime. FM 1:3.5, a long ring. */
  tubular: {
    family: 'bell', envelope: 'struck', attack: 0.004, decay: 2.2, level: 0.605,
    ops: [sine(1, 1, { fm: { ratio: 3.5, index: 1.6, decay: 0.9 } }), sine(2, 0.18, { decay: 0.5 })],
  },
  /** Glockenspiel: the bright ekimelo bell. Additive, inharmonic upper partials that die fast. */
  glocken: {
    family: 'bell', envelope: 'struck', attack: 0.002, decay: 1.1, level: 0.79,
    ops: [sine(1, 1), sine(2.76, 0.28, { decay: 0.45 }), sine(5.4, 0.12, { decay: 0.22 })],
  },
  /** Celesta: round and soft, a felt hammer on a steel bar. */
  celesta: {
    family: 'bell', envelope: 'struck', attack: 0.004, decay: 1.3, level: 0.799,
    ops: [sine(1, 1, { fm: { ratio: 4, index: 0.55, decay: 0.25 } }), sine(1, 0.35, { detune: 7 })],
  },
  /** Music box comb: thin, high, a hard little ping. */
  musicBox: {
    family: 'bell', envelope: 'struck', attack: 0.001, decay: 1.4, level: 0.95,
    ops: [sine(1, 1), sine(3, 0.22, { decay: 0.3 }), sine(6.27, 0.1, { decay: 0.12 })],
  },
  /** Glass: pure, cold, two partials beating slowly. Snow under neon. */
  glass: {
    family: 'bell', envelope: 'struck', attack: 0.006, decay: 1.8, level: 0.609,
    ops: [sine(1, 1), sine(1, 0.5, { detune: 9 }), sine(3.01, 0.08, { decay: 0.4 })],
  },
  /** Suikinkutsu: a water drop ringing in a buried jar. The pitch falls as it lands. */
  suikin: {
    family: 'bell', envelope: 'struck', attack: 0.001, decay: 1.5, level: 1.08,
    ops: [sine(1, 1), sine(2.4, 0.16, { decay: 0.25 })],
    bend: { cents: 90, time: 0.05 },
  },
  /** Rin, the temple singing bowl: almost a sine, very long, beating. */
  rin: {
    family: 'bell', envelope: 'struck', attack: 0.006, decay: 4, level: 0.81,
    ops: [sine(1, 1), sine(1, 0.6, { detune: 5 }), sine(2.71, 0.14, { decay: 0.35 })],
  },
  /** Struck steel: clangorous FM at an irrational ratio. A works, not a church. */
  metal: {
    family: 'bell', envelope: 'struck', attack: 0.002, decay: 0.9, level: 0.868,
    ops: [sine(1, 1, { fm: { ratio: 1.41, index: 1.3, decay: 0.3 } })],
  },
  /** Vibraphone: long, mellow, with the motor's slow tremolo. */
  vibes: {
    family: 'mallet', envelope: 'struck', attack: 0.004, decay: 2.4, level: 0.68,
    ops: [sine(1, 1, { fm: { ratio: 4, index: 0.3, decay: 0.2 } }), sine(4, 0.06, { decay: 0.2 })],
    tremolo: { hz: 5.2, depth: 0.28 },
  },
  // ── Wood ─────────────────────────────────────────────────────────────────
  /** Marimba: a woody knock, then a short warm bar. */
  marimba: {
    family: 'mallet', envelope: 'struck', attack: 0.002, decay: 0.5, level: 0.924,
    ops: [sine(1, 1, { fm: { ratio: 4, index: 1.1, decay: 0.06 } }), sine(4, 0.1, { decay: 0.15 })],
  },
  /** Bamboo: hollower and drier than the marimba — an open tube, odd partials. */
  bamboo: {
    family: 'mallet', envelope: 'struck', attack: 0.001, decay: 0.3, level: 2.32,
    ops: [wave('triangle', 1, 1), sine(3, 0.3, { decay: 0.4 })],
    noise: { gain: 0.25, decay: 0.012, hz: 2.5, q: 1.2, tracks: true },
  },
  /** Kalimba: a thumbed tine — soft, slightly buzzy, short. */
  kalimba: {
    family: 'mallet', envelope: 'struck', attack: 0.003, decay: 0.8, level: 1.1,
    ops: [sine(1, 1, { fm: { ratio: 5.4, index: 0.5, decay: 0.1 } }), sine(2, 0.12, { decay: 0.5 })],
  },
  // ── Strings ──────────────────────────────────────────────────────────────
  /** Koto: a plucked string that opens bright and closes, pulled a little sharp by the plectrum. */
  koto: {
    family: 'pluck', envelope: 'struck', attack: 0.002, decay: 1.5, level: 1.23,
    ops: [wave('sawtooth', 1, 1)],
    filter: { type: 'lowpass', from: 7, to: 1.6, time: 0.16, q: 1.2 },
    bend: { cents: 22, time: 0.06 },
  },
  /** Shamisen: the buzz of the sawari and the snap of the bachi on the skin. */
  shamisen: {
    family: 'pluck', envelope: 'struck', attack: 0.001, decay: 0.5, level: 3.11,
    ops: [wave('square', 1, 1)],
    filter: { type: 'bandpass', from: 5, to: 2.2, time: 0.09, q: 1.6 },
    // Small on purpose: the band-pass takes so much of the string that the voice's trim is large, and the bachi does not go through the band-pass.
    noise: { gain: 0.16, decay: 0.014, hz: 2600, q: 0.9 },
  },
  /** Harp: a soft gut string — the koto without its edge. */
  harp: {
    family: 'pluck', envelope: 'struck', attack: 0.003, decay: 1.6, level: 0.954,
    ops: [wave('triangle', 1, 1), sine(2, 0.2, { decay: 0.4 })],
  },
  /** Yangqin, the hammered dulcimer: two strings a hair apart, very bright, very short. */
  yangqin: {
    family: 'pluck', envelope: 'struck', attack: 0.001, decay: 0.6, level: 1.07,
    ops: [wave('sawtooth', 1, 0.7), wave('sawtooth', 1, 0.7, { detune: 11 })],
    filter: { type: 'lowpass', from: 9, to: 3, time: 0.1, q: 0.8 },
  },
  /** Biwa: the court lute. Low, nasal, a hard plectrum, the string pressed sharp between tall frets. */
  biwa: {
    family: 'pluck', envelope: 'struck', attack: 0.001, decay: 1.2, level: 4.58,
    ops: [wave('sawtooth', 1, 0.8), wave('square', 2, 0.2, { decay: 0.4 })],
    filter: { type: 'bandpass', from: 6, to: 1.8, time: 0.2, q: 2 },
    // As on the shamisen: measured against a trim of nearly five, a plectrum at 0.45 was louder than the string.
    noise: { gain: 0.1, decay: 0.02, hz: 1800, q: 0.8 },
    bend: { cents: 35, time: 0.09 },
  },
  /** Pizzicato: a finger on a violin string — a soft thud of a note, gone at once. */
  pizz: {
    family: 'pluck', envelope: 'struck', attack: 0.004, decay: 0.5, level: 1.92,
    ops: [wave('triangle', 1, 1), wave('sawtooth', 1, 0.25, { decay: 0.3 })],
    filter: { type: 'lowpass', from: 4, to: 1.2, time: 0.05, q: 0.7 },
  },
  /** Kokyū: the bowed fiddle. It slides into every note and sings on it. */
  kokyu: {
    family: 'bowed', envelope: 'held', attack: 0.07, decay: 0.14, level: 0.682,
    ops: [wave('sawtooth', 1, 0.7), wave('square', 1, 0.15)],
    filter: { type: 'lowpass', from: 2.6, to: 4, time: 0.12, q: 2.5 },
    noise: { gain: 0.05, decay: 0, hz: 3, q: 0.8, tracks: true },
    bend: { cents: -60, time: 0.1 },
    vibrato: { hz: 5.6, cents: 14 },
  },
  // ── Wind ─────────────────────────────────────────────────────────────────
  /** Shakuhachi: breath first, the note scooped up into from below. */
  shakuhachi: {
    family: 'blown', envelope: 'held', attack: 0.09, decay: 0.3, level: 0.494,
    ops: [sine(1, 1), sine(2, 0.22), sine(3, 0.06)],
    noise: { gain: 0.3, decay: 0, hz: 1.6, q: 1.4, tracks: true },
    bend: { cents: -70, time: 0.16 },
    vibrato: { hz: 4.6, cents: 9 },
  },
  /** Fue, the festival flute: clean, high, quick to speak. */
  fue: {
    family: 'blown', envelope: 'held', attack: 0.025, decay: 0.09, level: 0.456,
    ops: [wave('triangle', 1, 1), sine(2, 0.18)],
    noise: { gain: 0.1, decay: 0, hz: 2.2, q: 1.1, tracks: true },
    vibrato: { hz: 5.4, cents: 6 },
  },
  /** Whistle: a bird, or an ocarina — a hollow pure tone that swells. */
  whistle: {
    family: 'blown', envelope: 'held', attack: 0.06, decay: 0.12, level: 0.432,
    ops: [sine(1, 1), sine(3, 0.05)],
    vibrato: { hz: 5, cents: 5 },
  },
  // ── Reeds ────────────────────────────────────────────────────────────────
  /** Harmonium: the school organ of a mountain village. Dark, steady. */
  harmonium: {
    family: 'reed', envelope: 'held', attack: 0.05, decay: 0.16, level: 1.1,
    ops: [wave('sawtooth', 1, 0.6), wave('square', 2, 0.16)],
    filter: { type: 'lowpass', from: 3.2, to: 3.2, time: 0.01, q: 0.6 },
  },
  /** Musette: an accordion's two reeds tuned apart, so the note shimmers. */
  musette: {
    family: 'reed', envelope: 'held', attack: 0.02, decay: 0.08, level: 0.776,
    ops: [wave('sawtooth', 1, 0.5), wave('sawtooth', 1, 0.5, { detune: 16 })],
    filter: { type: 'lowpass', from: 5, to: 5, time: 0.01, q: 0.7 },
  },
  /** Clarinet: hollow and woody — only the odd harmonics — and it opens a little as the note speaks. A dance band of the thirties. */
  clarinet: {
    family: 'reed', envelope: 'held', attack: 0.04, decay: 0.1, level: 0.425,
    ops: [wave('square', 1, 0.55), sine(1, 0.45)],
    filter: { type: 'lowpass', from: 2.2, to: 4.2, time: 0.08, q: 0.7 },
    noise: { gain: 0.04, decay: 0, hz: 2.5, q: 1, tracks: true },
    vibrato: { hz: 4.8, cents: 4 },
  },
  // ── Keys and synths ──────────────────────────────────────────────────────
  /** Electric piano: the FM tine and its bell-like knock. City pop. */
  epiano: {
    family: 'keys', envelope: 'struck', attack: 0.003, decay: 1.9, level: 0.618,
    ops: [sine(1, 1, { fm: { ratio: 1, index: 0.9, decay: 0.7 } }), sine(1, 0.3, { fm: { ratio: 14, index: 0.35, decay: 0.1 }, decay: 0.3 })],
  },
  /** Brass: a saw that opens as it speaks. A fanfare section. */
  brass: {
    family: 'synth', envelope: 'held', attack: 0.03, decay: 0.1, level: 0.941,
    ops: [wave('sawtooth', 1, 0.55), wave('sawtooth', 1, 0.45, { detune: -9 })],
    filter: { type: 'lowpass', from: 1.4, to: 5, time: 0.06, q: 0.9 },
  },
  /** Neon: two detuned saws snapping shut — a sequencer under giant screens. */
  neon: {
    family: 'synth', envelope: 'struck', attack: 0.002, decay: 0.4, level: 1.37,
    ops: [wave('sawtooth', 1, 0.55), wave('sawtooth', 1, 0.45, { detune: 14 })],
    filter: { type: 'lowpass', from: 8, to: 2, time: 0.09, q: 2.2 },
  },
  /** Chip: a bare square wave. The arcade of another decade. */
  chip: {
    family: 'synth', envelope: 'struck', attack: 0.001, decay: 0.45, level: 1.05,
    ops: [wave('square', 1, 1)],
  },
  // ── What sits underneath ─────────────────────────────────────────────────
  /** Bass: a round plucked low string with enough overtone to survive a phone speaker. */
  bass: {
    family: 'pluck', envelope: 'struck', attack: 0.004, decay: 0.8, level: 1.46,
    ops: [wave('triangle', 1, 1), sine(2, 0.35, { decay: 0.6 }), sine(3, 0.15, { decay: 0.4 })],
  },
  /** Pad: a soft held cluster — the shō of court music, or just air under a tune. */
  pad: {
    family: 'pad', envelope: 'held', attack: 0.35, decay: 0.6, level: 0.485,
    ops: [sine(1, 0.7), wave('triangle', 1, 0.3, { detune: 6 }), sine(2, 0.08)],
  },
  /** Bonshō: the great temple bell. Most of it is above its own fundamental, which a phone cannot play anyway. */
  bonsho: {
    family: 'bell', envelope: 'struck', attack: 0.006, decay: 5, level: 0.974,
    ops: [sine(1, 0.7), sine(2.02, 0.6, { decay: 0.8 }), sine(2.76, 0.4, { decay: 0.6 }), sine(4.1, 0.22, { decay: 0.35 }), sine(5.43, 0.1, { decay: 0.2 })],
  },
  /** Opera gong: a small gong whose pitch climbs after the stroke. */
  gong: {
    family: 'perc', envelope: 'struck', attack: 0.003, decay: 1.4, level: 1.36,
    ops: [sine(1, 1, { fm: { ratio: 1.34, index: 2.2, decay: 0.8 } }), sine(2.3, 0.3, { decay: 0.6 })],
    bend: { cents: -160, time: 0.22 },
  },
  /** Taiko: a skin, a thump, the pitch dropping as the head relaxes. */
  taiko: {
    family: 'perc', envelope: 'struck', attack: 0.002, decay: 0.35, level: 1.98,
    ops: [sine(1, 1), sine(1.6, 0.4, { decay: 0.4 })],
    noise: { gain: 0.6, decay: 0.03, hz: 900, q: 0.7 },
    bend: { cents: 500, time: 0.05 },
  },
  /** Tsuzumi: the shoulder drum whose note climbs as the cords are squeezed — "pon". Tuned here, so it can carry a tune. */
  tsuzumi: {
    family: 'perc', envelope: 'struck', attack: 0.002, decay: 0.38, level: 1.38,
    ops: [sine(1, 1), wave('triangle', 2, 0.2, { decay: 0.4 })],
    noise: { gain: 0.4, decay: 0.02, hz: 1500, q: 0.8 },
    bend: { cents: -180, time: 0.07 },
  },
  /** Clack: hyōshigi, a knife on a board, a bamboo tube on a stone. */
  clack: {
    family: 'perc', envelope: 'struck', attack: 0.001, decay: 0.1, level: 2.35,
    ops: [sine(1, 0.7), sine(2.9, 0.35, { decay: 0.6 })],
    noise: { gain: 0.8, decay: 0.012, hz: 2400, q: 1.4 },
  },
  /** Kane: the little hand gong of a festival band — "chan". */
  kane: {
    family: 'perc', envelope: 'struck', attack: 0.001, decay: 0.25, level: 2.73,
    ops: [sine(1, 0.8, { fm: { ratio: 2.41, index: 1.8, decay: 0.12 } })],
  },
  /** Suzu: a shrine maiden's cluster of small bells, shaken. */
  suzu: {
    family: 'perc', envelope: 'struck', attack: 0.002, decay: 0.5, level: 2.95,
    ops: [sine(1, 0.4, { fm: { ratio: 2.83, index: 2.4, decay: 0.3 } }), sine(1.52, 0.3)],
    noise: { gain: 0.5, decay: 0.12, hz: 7000, q: 2.5 },
  },
  /** Wave: surf drawing back over sand. Noise only; the note it is written on is ignored. */
  wave: {
    family: 'perc', envelope: 'held', attack: 0.9, decay: 1.1, level: 1.75,
    ops: [],
    noise: { gain: 1, decay: 0, hz: 1100, q: 0.5 },
  },
} satisfies Record<string, VoiceSpec>

export type VoiceId = keyof typeof JINGLE_VOICES

export const VOICE_IDS = Object.keys(JINGLE_VOICES) as VoiceId[]

export const voiceSpec = (id: VoiceId): VoiceSpec => JINGLE_VOICES[id]

// ————————————————————————————————————————————————————————————————
// What a voice is LIKE, worked out from the recipe above.
//
// These are estimates, not measurements — but they are estimates of the very
// numbers the synth is driven by, so a voice cannot drift from its descriptor.
// scripts/audio/measure-jingles.mjs renders every voice in a real browser and
// reports the measured centroid and ring next to them.
// ————————————————————————————————————————————————————————————————

export interface VoiceDescriptor {
  family: VoiceFamily
  /** Where the energy sits, as a multiple of the fundamental (≥ 1). */
  brightness: number
  /** Seconds to full level. */
  attack: number
  /** Seconds the note keeps sounding after its attack — a struck voice's ring; `Infinity` for a held one. */
  ring: number
  held: boolean
  /** Has partials that are not whole multiples of the fundamental (a bell, a gong). */
  inharmonic: boolean
  /** Share of the sound that is noise (breath, bachi, skin), 0–1. */
  noisy: number
}

/** Rough spectral weight of a bare oscillator shape, as a multiple of its own frequency. */
const SHAPE_BRIGHTNESS: Record<string, number> = { sine: 1, triangle: 1.25, square: 2.6, sawtooth: 3.4, custom: 1 }

export function describeVoice(id: VoiceId): VoiceDescriptor {
  const v: VoiceSpec = JINGLE_VOICES[id]
  let weight = 0
  let centre = 0
  let inharmonic = false
  const whole = (x: number) => Math.abs(x - Math.round(x)) < 0.02
  for (const op of v.ops) {
    // An FM pair throws energy out to about (1 + index) sidebands either side.
    const spread = op.fm ? 1 + op.fm.index * op.fm.ratio * 0.5 : 1
    const b = op.ratio * SHAPE_BRIGHTNESS[op.type] * spread
    // A partial that dies fast counts for less than one that rings.
    const w = op.gain * (op.decay ?? 1)
    weight += w
    centre += w * b
    if (!whole(op.ratio) || (op.fm && !whole(op.fm.ratio))) inharmonic = true
  }
  let brightness = weight > 0 ? centre / weight : 1
  // A filter that closes pulls the body of the note down to where it settles.
  if (v.filter) brightness = Math.min(brightness, Math.max(1, (v.filter.from + 2 * v.filter.to) / 3))
  // A transient counts for as much of the note as it lasts; a bed counts whole.
  const noiseShare = v.noise ? v.noise.gain * (v.envelope === 'held' ? 1 : Math.min(1, (v.noise.decay * 4) / Math.max(0.01, v.decay))) : 0
  return {
    family: v.family,
    brightness: Math.max(1, brightness),
    attack: v.attack,
    ring: v.envelope === 'held' ? Infinity : v.decay,
    held: v.envelope === 'held',
    inharmonic,
    noisy: weight + noiseShare > 0 ? noiseShare / (weight + noiseShare) : 0,
  }
}

/**
 * How unlike two instruments sound, 0 (the same voice) to 1.
 *
 * Deliberately coarse. Its job is not to rank a celesta against a glockenspiel
 * to two decimals; it is to stop the differentiation test from counting "a
 * bell and a slightly different bell" as two different timbres.
 */
export function voiceDistance(a: VoiceId, b: VoiceId): number {
  if (a === b) return 0
  const x = describeVoice(a)
  const y = describeVoice(b)
  const log = (n: number) => Math.log2(Math.max(n, 1e-3))
  let d = 0.2
  if (x.family !== y.family) d += 0.3
  if (x.held !== y.held) d += 0.2
  d += Math.min(0.15, Math.abs(log(x.brightness) - log(y.brightness)) * 0.075)
  if (!x.held && !y.held) d += Math.min(0.15, Math.abs(log(x.ring) - log(y.ring)) * 0.075)
  if (x.inharmonic !== y.inharmonic) d += 0.05
  d += Math.min(0.1, Math.abs(x.noisy - y.noisy) * 0.4)
  return Math.min(1, d)
}
