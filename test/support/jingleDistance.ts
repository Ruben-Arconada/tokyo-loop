// ————————————————————————————————————————————————————————————————
// How alike two station jingles are, in numbers.
//
// Nobody in this pipeline can hear, and "they all sound different to me" is
// exactly the claim that let eleven stations play nothing for months. So the
// claim is measured instead, the way a listener would tell two tunes apart:
//
//   · the TUNE     — the shape of the melody, whatever key it is in
//   · the RHYTHM   — when the notes fall, in seconds and as a pattern
//   · the MODE     — which degrees of the scale it uses
//   · the PACE     — notes per second
//   · the REGISTER — how high it sits
//   · the METRE    — in three, in four, in five, swung, or free
//   · the TIMBRE   — what it is played on, and what plays under it
//
// …twice: once over the whole jingle and once over its first two seconds,
// because a platform has to be recognised before the tune is over.
//
// Two numbers come out of each comparison. `tune` is BLIND to timbre: what is
// left if every jingle were played on the same piano. `sound` adds the
// instruments back. A set of jingles is only as good as its closest pair on
// the first — thirty tunes that differ only in their instrument are one tune.
//
// test/jingles.test.ts holds the thresholds, and proves the measure has teeth
// by running it on the melodies the game used to draw, which fail it.
// ————————————————————————————————————————————————————————————————

import { JINGLE_VOICES, voiceDistance, type VoiceId } from '../../src/audio/jingleVoices.ts'
import { METER_BEATS, leadOf, pitchClass, type Jingle } from '../../src/data/jingles.ts'
import { getStationMelody } from '../../src/data/melodies.ts'

/** The window a station has to be recognised in. */
export const OPENING_SECONDS = 2

/** One note of a tune, reduced to what the comparison reads. */
export interface TuneNote {
  /** Seconds from the start of the jingle. */
  start: number
  /** Semitones (69 = A4); fractional for a pitch that is not on the keyboard. */
  midi: number
}

/** Everything the comparison knows about one jingle. */
export interface JingleProfile {
  id: string
  /** The melody. */
  lead: TuneNote[]
  /** The instrument the melody is on. A name outside the voice table (the old 'bell') only ever equals itself. */
  leadVoice: string
  /** Every other part: what it is played on, when its notes begin, and its line (the top note where it strikes a chord). */
  others: { voice: string; starts: number[]; line: TuneNote[] }[]
  /** Pitch class of the tonic, 0–11. */
  tonic: number
  /** Crotchets in a bar; 0 for unmetred. */
  barBeats: number
  /** '6/8' is three crotchets like '3/4' but does not feel like it. */
  meter: string
  swung: boolean
}

/** A part as a line a listener could follow: one note per onset, the top one of a chord. */
function lineOf(notes: readonly { start: number; midi: number }[]): TuneNote[] {
  const top = new Map<number, number>()
  for (const n of notes) top.set(n.start, Math.max(top.get(n.start) ?? -Infinity, n.midi))
  return [...top].sort((a, b) => a[0] - b[0]).map(([start, midi]) => ({ start, midi }))
}

export function profileOf(jingle: Jingle): JingleProfile {
  const lead = leadOf(jingle)
  return {
    id: jingle.station,
    lead: lead.notes.map((n) => ({ start: n.start, midi: n.midi })),
    leadVoice: lead.voice,
    others: jingle.parts.filter((p) => p !== lead).map((p) => ({ voice: p.voice, starts: p.notes.map((n) => n.start), line: lineOf(p.notes) })),
    tonic: pitchClass(jingle.def.tonic),
    barBeats: METER_BEATS[jingle.def.meter] ?? 0,
    meter: jingle.def.meter,
    swung: (jingle.def.swing ?? 0) > 0,
  }
}

/** A profile for a bare list of notes on one instrument — how the old melodies are brought in to be measured. */
export function profileOfNotes(id: string, notes: readonly { freq: number | null; duration: number }[], voice: string, tonicHz: number): JingleProfile {
  const lead: TuneNote[] = []
  let t = 0
  for (const note of notes) {
    if (note.freq) lead.push({ start: t, midi: 69 + 12 * Math.log2(note.freq / 440) })
    t += note.duration
  }
  const tonic = ((Math.round(69 + 12 * Math.log2(tonicHz / 440)) % 12) + 12) % 12
  return { id, lead, leadVoice: voice, others: [], tonic, barBeats: 4, meter: '4/4', swung: false }
}

// ————————————————————————————————————————————————————————————————
// The pieces
// ————————————————————————————————————————————————————————————————

const intervalsOf = (notes: readonly TuneNote[]): number[] => notes.slice(1).map((n, i) => Math.round(n.midi - notes[i].midi))
const gapsOf = (notes: readonly TuneNote[]): number[] => notes.slice(1).map((n, i) => n.start - notes[i].start)

const median = (xs: readonly number[]): number => {
  if (xs.length === 0) return 1
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/**
 * Edit distance between two sequences where swapping one element for another
 * costs `cost(a, b)` (0–1) and adding or dropping one costs 1, as a fraction
 * of the longer sequence. 0 is "the same sequence", 1 is "nothing in common".
 */
export function sequenceDistance(a: readonly number[], b: readonly number[], cost: (x: number, y: number) => number): number {
  if (a.length === 0 && b.length === 0) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost(a[i - 1], b[j - 1])))
    }
    prev = row
  }
  return prev[b.length] / Math.max(a.length, b.length)
}

/** A step and a slightly bigger step in the same direction are nearly the same gesture; a third against a fall is not. */
const intervalCost = (x: number, y: number) => Math.min(1, Math.abs(x - y) / 4)
/** Twice as long is a different rhythm; a tenth longer is the same one played by someone else. */
const durationCost = (x: number, y: number) => Math.min(1, Math.abs(Math.log2(x / y)))

const jaccard = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number => {
  if (a.size === 0 && b.size === 0) return 0
  let both = 0
  for (const x of a) if (b.has(x)) both++
  return 1 - both / (a.size + b.size - both)
}

const isVoice = (name: string): name is VoiceId => Object.hasOwn(JINGLE_VOICES, name)

/** How unlike two instruments are; an instrument that is not in the table is only like itself. */
export function timbreDistance(a: string, b: string): number {
  if (a === b) return 0
  return isVoice(a) && isVoice(b) ? voiceDistance(a, b) : 1
}

const meanMidi = (notes: readonly TuneNote[]) => (notes.length ? notes.reduce((s, n) => s + n.midi, 0) / notes.length : 0)
const noteRate = (notes: readonly TuneNote[]) => (notes.length > 1 ? (notes.length - 1) / (notes[notes.length - 1].start - notes[0].start) : 0.5)

function degreesOf(p: JingleProfile, notes: readonly TuneNote[]): Set<number> {
  return new Set(notes.map((n) => (((Math.round(n.midi) - p.tonic) % 12) + 12) % 12))
}

function metreDistance(a: JingleProfile, b: JingleProfile): number {
  if (a.meter !== b.meter) return 1
  return a.swung === b.swung ? 0 : 0.5
}

/** Around the circle of fifths: C to G is a neighbour, C to F♯ is the far side. */
function keyDistance(a: number, b: number): number {
  const steps = (((a - b) * 7) % 12 + 12) % 12
  return Math.min(steps, 12 - steps) / 6
}

// ————————————————————————————————————————————————————————————————
// The comparison
// ————————————————————————————————————————————————————————————————

export interface Likeness {
  /** 0–1, timbre left out: how far apart the two TUNES are. */
  tune: number
  /** 0–1, timbre included: how far apart the two jingles SOUND. */
  sound: number
  parts: Record<string, number>
}

interface Weighted {
  [name: string]: [value: number, weight: number]
}

function combine(blind: Weighted, timbre: Weighted, timbreShare: number): Likeness {
  const parts: Record<string, number> = {}
  const mean = (w: Weighted) => {
    let sum = 0
    let total = 0
    for (const [name, [value, weight]] of Object.entries(w)) {
      parts[name] = value
      sum += value * weight
      total += weight
    }
    return sum / total
  }
  const tune = mean(blind)
  const colour = mean(timbre)
  return { tune, sound: tune * (1 - timbreShare) + colour * timbreShare, parts }
}

/** The two jingles, start to finish. */
export function compareWhole(a: JingleProfile, b: JingleProfile): Likeness {
  const gapsA = gapsOf(a.lead)
  const gapsB = gapsOf(b.lead)
  const medA = median(gapsA)
  const medB = median(gapsB)
  return combine(
    {
      // The shape of the melody, in whatever key.
      contour: [sequenceDistance(intervalsOf(a.lead), intervalsOf(b.lead), intervalCost), 0.34],
      // When the notes fall, in real time — so the same figure half as fast is not the same.
      rhythm: [sequenceDistance(gapsA, gapsB, durationCost), 0.16],
      // …and as a pattern, whatever the tempo: long-short-short is long-short-short.
      figure: [sequenceDistance(gapsA.map((g) => g / medA), gapsB.map((g) => g / medB), durationCost), 0.14],
      mode: [jaccard(degreesOf(a, a.lead), degreesOf(b, b.lead)), 0.12],
      pace: [Math.min(1, Math.abs(Math.log2(noteRate(a.lead) / noteRate(b.lead)))), 0.08],
      register: [Math.min(1, Math.abs(meanMidi(a.lead) - meanMidi(b.lead)) / 12), 0.07],
      metre: [metreDistance(a, b), 0.07],
      // Almost nobody has absolute pitch; the key is a tiebreak, not an identity.
      key: [keyDistance(a.tonic, b.tonic), 0.02],
    },
    {
      timbre: [timbreDistance(a.leadVoice, b.leadVoice), 0.75],
      ensemble: [jaccard(new Set(a.others.map((o) => o.voice)), new Set(b.others.map((o) => o.voice))), 0.25],
    },
    0.3,
  )
}

/**
 * A tune that has not begun by now has been beaten to the ear by whatever played first. Set between the
 * latest tune that still speaks first (Yokohama's, 0.30 s in, over a bass already sounding) and the
 * earliest that does not (Koyasan's, 0.52 s in, after the temple bell). test/jingles.test.ts pins which
 * three fall past it.
 */
export const LATE_LEAD_S = 0.5

/**
 * What a listener follows at the start: the tune — unless it comes in late and
 * another part has already spoken, and then that part until the tune arrives.
 * Its voice is the one heard first. (A bird held over a pad for a second and a
 * half is what the platform hears of Karuizawa first, whatever plays the tune.)
 */
export function heardFirst(p: JingleProfile): { line: TuneNote[]; voice: string } {
  const entry = p.lead.length ? p.lead[0].start : Infinity
  if (entry <= LATE_LEAD_S) return { line: p.lead, voice: p.leadVoice }
  // The earliest part; of two that start together, the higher — the ear follows the top of the sound.
  const before = p.others.filter((o) => o.line.length && o.line[0].start < entry).sort((x, y) => x.line[0].start - y.line[0].start || y.line[0].midi - x.line[0].midi)[0]
  if (!before) return { line: p.lead, voice: p.leadVoice }
  return { line: [...before.line.filter((n) => n.start < entry), ...p.lead], voice: before.voice }
}

/** The two jingles, as far as a listener has got after `OPENING_SECONDS`. */
export function compareOpening(a: JingleProfile, b: JingleProfile): Likeness {
  const heardA = heardFirst(a)
  const heardB = heardFirst(b)
  const head = (line: readonly TuneNote[]) => line.filter((n) => n.start < OPENING_SECONDS)
  const headA = head(heardA.line)
  const headB = head(heardB.line)
  const sounding = (p: JingleProfile) => {
    const voices = new Set<string>()
    if (head(p.lead).length) voices.add(p.leadVoice)
    for (const o of p.others) if (o.starts.some((s) => s < OPENING_SECONDS)) voices.add(o.voice)
    return voices
  }
  const onsets = (p: JingleProfile) => head(p.lead).length + p.others.reduce((n, o) => n + new Set(o.starts.filter((s) => s < OPENING_SECONDS)).size, 0)
  const entry = (notes: readonly TuneNote[]) => (notes.length ? notes[0].start : OPENING_SECONDS)
  return combine(
    {
      contour: [sequenceDistance(intervalsOf(headA), intervalsOf(headB), intervalCost), 0.34],
      rhythm: [sequenceDistance(gapsOf(headA), gapsOf(headB), durationCost), 0.28],
      // Does the music start on the beat, after a breath, or behind a bird?
      entry: [Math.min(1, Math.abs(entry(headA) - entry(headB))), 0.12],
      // How busy the first two seconds are, all parts together.
      density: [Math.min(1, Math.abs(Math.log2((onsets(a) + 1) / (onsets(b) + 1)))), 0.12],
      register: [Math.min(1, Math.abs(meanMidi(headA) - meanMidi(headB)) / 12), 0.08],
      metre: [metreDistance(a, b), 0.06],
    },
    {
      timbre: [timbreDistance(heardA.voice, heardB.voice), 0.65],
      // What is actually sounding in the window — a gong, a knife, surf.
      ensemble: [jaccard(sounding(a), sounding(b)), 0.35],
    },
    0.4,
  )
}

/**
 * The longest run of notes two tunes have in common — same intervals AND the
 * same rhythm (each gap within a sixth of the other's, tempo set aside). In
 * notes, not intervals: 5 means a five-note figure is in both.
 */
export function sharedFigure(a: JingleProfile, b: JingleProfile): number {
  const ia = intervalsOf(a.lead)
  const ib = intervalsOf(b.lead)
  const ga = gapsOf(a.lead)
  const gb = gapsOf(b.lead)
  const ma = median(ga)
  const mb = median(gb)
  let best = 0
  const run: number[][] = Array.from({ length: ia.length + 1 }, () => new Array<number>(ib.length + 1).fill(0))
  for (let i = 1; i <= ia.length; i++) {
    for (let j = 1; j <= ib.length; j++) {
      const sameStep = ia[i - 1] === ib[j - 1]
      const sameTime = Math.abs(Math.log2(ga[i - 1] / ma / (gb[j - 1] / mb))) < 0.22
      run[i][j] = sameStep && sameTime ? run[i - 1][j - 1] + 1 : 0
      best = Math.max(best, run[i][j])
    }
  }
  return best === 0 ? 0 : best + 1
}

/** The longest run of consecutive intervals of `tune` that also occurs, in order, in `reference` — in notes. */
export function sharedContour(tune: readonly number[], reference: readonly number[]): number {
  let best = 0
  const run: number[][] = Array.from({ length: tune.length + 1 }, () => new Array<number>(reference.length + 1).fill(0))
  for (let i = 1; i <= tune.length; i++) {
    for (let j = 1; j <= reference.length; j++) {
      run[i][j] = tune[i - 1] === reference[j - 1] ? run[i - 1][j - 1] + 1 : 0
      best = Math.max(best, run[i][j])
    }
  }
  return best === 0 ? 0 : best + 1
}

export const leadIntervals = (p: JingleProfile): number[] => intervalsOf(p.lead)

export interface Pair {
  a: string
  b: string
  whole: Likeness
  opening: Likeness
  shared: number
}

/**
 * The root data/melodies.ts gave a station's melody: its own local hash (not
 * the shared one) and a SIGNED shift into six roots — copied here because the
 * published file must not change by a byte. Undefined for the eleven stations
 * the signed shift sends off the end of the table: they have no key at all,
 * which is why they are silent.
 */
const LEGACY_ROOTS_HZ = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0]
export function legacyRootHz(id: string): number | undefined {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return LEGACY_ROOTS_HZ[(h >> 3) % LEGACY_ROOTS_HZ.length]
}

/**
 * The melodies the published game draws (data/melodies.ts), for the stations
 * where they make a sound — eleven of the thirty have no key and play nothing.
 * Each is measured in its own key: half of them do not begin on their root,
 * and reading the first note as the tonic made them look more varied than
 * they were.
 */
export function legacyProfiles(ids: readonly string[]): JingleProfile[] {
  return ids
    .map((id) => ({ id, notes: getStationMelody(id) }))
    .filter((m) => m.notes.some((n) => n.freq))
    .map((m) => profileOfNotes(m.id, m.notes, 'bell', legacyRootHz(m.id)!))
}

/** Every pair of a set, measured. */
export function allPairs(profiles: readonly JingleProfile[]): Pair[] {
  const pairs: Pair[] = []
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      pairs.push({
        a: profiles[i].id,
        b: profiles[j].id,
        whole: compareWhole(profiles[i], profiles[j]),
        opening: compareOpening(profiles[i], profiles[j]),
        shared: sharedFigure(profiles[i], profiles[j]),
      })
    }
  }
  return pairs
}
