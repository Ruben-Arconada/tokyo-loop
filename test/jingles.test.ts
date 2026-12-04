import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { STATIONS } from '../src/data/stations.ts'
import {
  METER_BEATS,
  MODE_STEPS,
  STATION_JINGLE_DEFS,
  compileJingle,
  leadOf,
  midiName,
  pitchClass,
  stationJingle,
  type Jingle,
  type JingleDef,
} from '../src/data/jingles.ts'
import { getStationMelody } from '../src/data/melodies.ts'
import { JINGLE_VOICES } from '../src/audio/jingleVoices.ts'
import { GFX_DEFAULTS, activeGfxFlags, parseGfxFlags } from '../src/game/gfxFlags.ts'
import {
  OPENING_SECONDS,
  allPairs,
  compareOpening,
  compareWhole,
  leadIntervals,
  profileOf,
  profileOfNotes,
  sharedContour,
  sharedFigure,
  type JingleProfile,
  type Pair,
} from './support/jingleDistance.ts'

// ————————————————————————————————————————————————————————————————
// The thirty station jingles: that each one is well formed, that it is the
// station's own, and — the reason this file exists — that no two of them can
// be mistaken for each other.
//
// The owner's brief was «que cada estación tenga un jingle único… claramente
// distinto de los demás», recognisable with your eyes shut inside its first
// two seconds. Nobody who writes or reviews these can hear them, so
// "different" is a number here (test/support/jingleDistance.ts), with a floor,
// and the floor is proved to mean something by the melodies the game used to
// play: they fall through it.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const IDS = STATIONS.map((s) => s.id)
const JINGLES: Jingle[] = IDS.map((id) => stationJingle(id)!).filter(Boolean)
const PROFILES = JINGLES.map(profileOf)
const PAIRS = allPairs(PROFILES)

// ————————————————————————————————————————————————————————————————
// How far apart two jingles have to be.
//
// 0 is "the same tune on the same instrument", 1 is "nothing in common". The
// floors sit a little under the closest pair the composed set has today, so
// a new jingle (or an edit) that drifts into a neighbour fails and names it.
// For scale: among the old drawn melodies one pair in five is under 0.33 on
// the tune, more than half open alike, and the three identical pairs sit at
// 0.01.
// ————————————————————————————————————————————————————————————————

/** The tunes alone — every jingle on the same piano. */
const MIN_TUNE = 0.33
/** The tunes and what they are played on. */
const MIN_SOUND = 0.38
/** The same two, heard for two seconds only. */
const MIN_OPENING_TUNE = 0.32
const MIN_OPENING_SOUND = 0.38
/** The longest figure — same notes, same rhythm — two jingles may have in common, in notes. */
const MAX_SHARED_FIGURE = 5

const describe = (p: Pair) =>
  `${p.a} ~ ${p.b}: tune ${p.whole.tune.toFixed(3)}, sound ${p.whole.sound.toFixed(3)}, opening tune ${p.opening.tune.toFixed(3)}, opening sound ${p.opening.sound.toFixed(3)}, shared figure ${p.shared} notes\n      whole   ${JSON.stringify(round(p.whole.parts))}\n      opening ${JSON.stringify(round(p.opening.parts))}`
const round = (parts: Record<string, number>) => Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 100) / 100]))

function assertNone(offenders: Pair[], what: string) {
  assert.equal(offenders.length, 0, `${offenders.length} pair(s) ${what}:\n    ${offenders.map(describe).join('\n    ')}`)
}

// ————————————————————————————————————————————————————————————————
// One per station, and well formed
// ————————————————————————————————————————————————————————————————

test('every station has a jingle of its own, and there is no jingle without a station', () => {
  assert.equal(IDS.length, 30)
  for (const id of IDS) assert.ok(stationJingle(id), `${id} has no jingle`)
  assert.deepEqual(Object.keys(STATION_JINGLE_DEFS).sort(), [...IDS].sort())
  assert.equal(stationJingle('no-such-station'), null)
  // A station id must not be able to reach a property of Object by accident.
  assert.equal(stationJingle('constructor'), null)
  assert.equal(stationJingle('toString'), null)
})

test('every bar adds up to its metre, and every part is as long as the tune', () => {
  for (const jingle of JINGLES) {
    const bar = METER_BEATS[jingle.def.meter]
    for (const part of jingle.parts) {
      const length = part.bars.reduce((a, b) => a + b, 0)
      assert.ok(Math.abs(length - jingle.beats) < 1e-9, `${jingle.station}: the ${part.voice} part is ${length} beats long, the tune is ${jingle.beats}`)
      if (bar === null) {
        assert.equal(part.bars.length, 1, `${jingle.station}: an unmetred jingle has no bar lines`)
        continue
      }
      for (const [i, beats] of part.bars.entries()) {
        assert.ok(Math.abs(beats - bar) < 1e-9, `${jingle.station}: bar ${i + 1} of the ${part.voice} part has ${beats} beats, not ${bar}`)
      }
    }
  }
})

test('a jingle lasts between five and ten seconds', () => {
  for (const jingle of JINGLES) {
    assert.ok(jingle.duration >= 5 && jingle.duration <= 10, `${jingle.station} lasts ${jingle.duration.toFixed(2)} s`)
  }
})

test('exactly one part carries the tune, one note at a time', () => {
  for (const jingle of JINGLES) {
    assert.equal(jingle.parts.filter((p) => p.role === 'lead').length, 1, jingle.station)
    const lead = leadOf(jingle)
    assert.ok(lead.notes.length >= 5, `${jingle.station}: a tune of ${lead.notes.length} notes`)
    for (let i = 1; i < lead.notes.length; i++) {
      assert.ok(lead.notes[i].start > lead.notes[i - 1].start, `${jingle.station}: the lead plays two notes at once at ${lead.notes[i].start.toFixed(2)} s`)
    }
    assert.equal(lead.gain, 1, `${jingle.station}: the lead is the reference level`)
  }
})

test('the tune stays inside the scale on its card (plus the chromatic notes it declares)', () => {
  for (const jingle of JINGLES) {
    const tonic = pitchClass(jingle.def.tonic)
    const allowed = new Set<number>([...MODE_STEPS[jingle.def.mode], ...(jingle.def.chromatic ?? [])])
    const used = new Set<number>()
    for (const note of leadOf(jingle).notes) {
      const degree = (((note.midi - tonic) % 12) + 12) % 12
      used.add(degree)
      assert.ok(allowed.has(degree), `${jingle.station}: ${midiName(note.midi)} is not in ${jingle.def.tonic} ${jingle.def.mode}`)
    }
    // …and a declared chromatic note is one the tune really uses: the card does not promise colour it does not have.
    for (const extra of jingle.def.chromatic ?? []) assert.ok(used.has(extra), `${jingle.station}: declares chromatic degree ${extra} and never plays it`)
    // A five-note scale with three of its notes missing is not that scale.
    const scale = MODE_STEPS[jingle.def.mode]
    const missing = scale.filter((d) => !used.has(d)).length
    assert.ok(missing <= (scale.length > 5 ? 2 : 0), `${jingle.station}: the tune leaves out ${missing} of the ${scale.length} notes of ${jingle.def.mode}`)
  }
})

test('every jingle ends at home: the tune closes on the tonic, on a long note, over the tonic in the bass', () => {
  for (const jingle of JINGLES) {
    const tonic = pitchClass(jingle.def.tonic)
    const lead = leadOf(jingle).notes
    const last = lead[lead.length - 1]
    assert.equal(((last.midi % 12) + 12) % 12, tonic, `${jingle.station}: ends on ${midiName(last.midi)}, the tonic is ${jingle.def.tonic}`)
    assert.ok(last.duration >= 0.75, `${jingle.station}: the last note lasts ${last.duration.toFixed(2)} s`)
    const longest = Math.max(...lead.map((n) => n.duration))
    assert.ok(last.duration >= longest * 0.6, `${jingle.station}: the last note (${last.duration.toFixed(2)} s) is not one of the long ones (${longest.toFixed(2)} s)`)
    // Whatever is lowest when the tune lands has to be the tonic too, or "home" is a first inversion.
    const under = jingle.parts.filter((p) => p.role === 'bass' || p.role === 'second')
    const sounding = under.flatMap((p) => p.notes.filter((n) => n.start <= last.start + 1e-9 && n.start + n.duration >= last.start + last.duration * 0.5))
    if (sounding.length === 0) continue
    const lowest = sounding.reduce((a, b) => (a.midi <= b.midi ? a : b))
    assert.equal(((lowest.midi % 12) + 12) % 12, tonic, `${jingle.station}: the lowest note under the ending is ${midiName(lowest.midi)}`)
  }
})

test('every note is one a phone can play, and every voice exists', () => {
  for (const jingle of JINGLES) {
    for (const part of jingle.parts) {
      assert.ok(Object.hasOwn(JINGLE_VOICES, part.voice), `${jingle.station}: no voice «${part.voice}»`)
      assert.ok(part.gain > 0 && part.gain <= 1, `${jingle.station}: the ${part.voice} part at level ${part.gain}`)
      assert.ok(part.pan >= -1 && part.pan <= 1, `${jingle.station}: the ${part.voice} part panned ${part.pan}`)
      for (const note of part.notes) {
        // C3 is 131 Hz: under it a phone speaker gives back nothing but the overtones.
        assert.ok(note.midi >= 48 && note.midi <= 100, `${jingle.station}: ${midiName(note.midi)} on the ${part.voice}`)
        assert.ok(note.duration > 0.04, `${jingle.station}: a ${(note.duration * 1000).toFixed(0)} ms note on the ${part.voice}`)
      }
    }
    for (const note of leadOf(jingle).notes) {
      assert.ok(note.midi >= 60, `${jingle.station}: the tune goes down to ${midiName(note.midi)}`)
    }
  }
})

test('a typo in a score fails loudly instead of playing a wrong note', () => {
  const base: JingleDef = { tonic: 'C', mode: 'major', bpm: 120, meter: '4/4', parts: [] }
  const score = (notes: string) => () => compileJingle('x', { ...base, parts: [{ voice: 'celesta', role: 'lead', notes }] })
  assert.throws(score('H4:1'), /not a pitch/)
  assert.throws(score('C4'), /not Pitch:beats/)
  assert.throws(score('C4:0'), /not a length/)
  assert.throws(score('C4:x'), /not a length/)
  assert.throws(score('C4:1:9'), /bad velocity/)
  assert.doesNotThrow(score('C4+E4:1/3:.5 r:2/3 | G4:4'))
})

test('swing moves the off-beat quaver late and nothing else: the bar is as long as it was', () => {
  const def = (swing: number): JingleDef => ({ tonic: 'C', mode: 'major', bpm: 120, meter: '4/4', swing, parts: [{ voice: 'celesta', role: 'lead', notes: 'C5:.5 D5:.5 E5:1 F5:.5 G5:.5 C5:1' }] })
  const straight = compileJingle('x', def(0))
  const swung = compileJingle('x', def(1 / 6))
  assert.equal(swung.duration, straight.duration)
  const at = (j: Jingle) => leadOf(j).notes.map((n) => Math.round(n.start * 1000))
  assert.deepEqual(at(straight), [0, 250, 500, 1000, 1250, 1500])
  // Two thirds of the way through the beat instead of half: a triplet shuffle.
  assert.deepEqual(at(swung), [0, 333, 500, 1000, 1333, 1500])
})

// ————————————————————————————————————————————————————————————————
// Different from each other
// ————————————————————————————————————————————————————————————————

test('no two stations share their lead instrument', () => {
  const byVoice = new Map<string, string[]>()
  for (const jingle of JINGLES) {
    const voice = leadOf(jingle).voice
    byVoice.set(voice, [...(byVoice.get(voice) ?? []), jingle.station])
  }
  const shared = [...byVoice].filter(([, stations]) => stations.length > 1)
  assert.deepEqual(shared, [], 'the first thing the ear files a jingle under is what it is played on')
})

test('the tunes differ even on one instrument: no pair is close in contour, rhythm, mode, pace, register and metre at once', () => {
  assert.equal(PAIRS.length, (30 * 29) / 2)
  assertNone(PAIRS.filter((p) => p.whole.tune < MIN_TUNE), `closer than ${MIN_TUNE} as tunes`)
})

test('…and with their instruments, no pair sounds alike', () => {
  assertNone(PAIRS.filter((p) => p.whole.sound < MIN_SOUND), `closer than ${MIN_SOUND} as sound`)
})

test(`a station is told from every other inside its first ${OPENING_SECONDS} seconds`, () => {
  assertNone(PAIRS.filter((p) => p.opening.tune < MIN_OPENING_TUNE), `whose openings are closer than ${MIN_OPENING_TUNE} as tunes`)
  assertNone(PAIRS.filter((p) => p.opening.sound < MIN_OPENING_SOUND), `whose openings are closer than ${MIN_OPENING_SOUND} as sound`)
  // The window is not empty for anyone: something of the jingle's own has to be IN it.
  for (const p of PROFILES) {
    const heard = p.lead.filter((n) => n.start < OPENING_SECONDS).length + p.others.reduce((n, o) => n + o.starts.filter((s) => s < OPENING_SECONDS).length, 0)
    assert.ok(heard >= 2, `${p.id}: ${heard} note(s) in the first ${OPENING_SECONDS} s`)
  }
})

test('no two jingles share a figure: at most five notes in a row with the same steps and the same rhythm', () => {
  assertNone(PAIRS.filter((p) => p.shared > MAX_SHARED_FIGURE), `sharing a figure longer than ${MAX_SHARED_FIGURE} notes`)
})

test('no two jingles begin with the same gesture', () => {
  // The first four notes, as steps and as a rhythm (tempo set aside).
  const gesture = (p: JingleProfile) => {
    const head = p.lead.slice(0, 4)
    const steps = head.slice(1).map((n, i) => Math.round(n.midi - head[i].midi))
    const gaps = head.slice(1).map((n, i) => n.start - head[i].start)
    return `${steps.join(',')} | ${gaps.map((g) => (g / gaps[0]).toFixed(2)).join(',')}`
  }
  const seen = new Map<string, string>()
  for (const p of PROFILES) {
    const key = gesture(p)
    assert.ok(!seen.has(key), `${p.id} and ${seen.get(key)} both begin ${key}`)
    seen.set(key, p.id)
  }
})

test('the set is varied as a whole: metres, modes, tempi and families, not thirty of one thing', () => {
  const count = <T>(xs: T[]) => new Set(xs).size
  const defs = JINGLES.map((j) => j.def)
  assert.ok(count(defs.map((d) => d.meter)) >= 5, 'metres')
  assert.ok(count(defs.map((d) => d.mode)) >= 9, 'modes')
  assert.ok(count(defs.map((d) => d.tonic)) >= 10, 'keys')
  const bpm = defs.map((d) => d.bpm)
  assert.ok(Math.min(...bpm) <= 70 && Math.max(...bpm) >= 150, `tempi run from ${Math.min(...bpm)} to ${Math.max(...bpm)}`)
  assert.ok(count(JINGLES.map((j) => JINGLE_VOICES[leadOf(j).voice].family)) >= 8, 'instrument families')
  // No mode takes a third of the ring (plain major is the cities'), and no key more than four stations.
  const most = <T>(xs: T[]) => Math.max(...[...new Set(xs)].map((x) => xs.filter((y) => y === x).length))
  assert.ok(most(defs.map((d) => d.mode)) <= 9, `one mode is used by ${most(defs.map((d) => d.mode))} stations`)
  assert.ok(most(defs.map((d) => d.tonic)) <= 4, `one key is used by ${most(defs.map((d) => d.tonic))} stations`)
})

// ————————————————————————————————————————————————————————————————
// The measure has teeth
// ————————————————————————————————————————————————————————————————

/** The melodies the game drew until now, for the stations where they made a sound. */
function legacyProfiles(): JingleProfile[] {
  return IDS.map((id) => ({ id, notes: getStationMelody(id) }))
    .filter((m) => m.notes.some((n) => n.freq))
    .map((m) => profileOfNotes(m.id, m.notes, 'bell', m.notes.find((n) => n.freq)!.freq!))
}

test('the old drawn melodies FAIL this measure — it is not a bar anything would clear', () => {
  const pairs = allPairs(legacyProfiles())
  const tooClose = pairs.filter((p) => p.whole.tune < MIN_TUNE)
  const sameOpening = pairs.filter((p) => p.opening.sound < MIN_OPENING_SOUND)
  // One pair in five as tunes and more than half as openings — not one unlucky couple.
  assert.equal(pairs.length, 171)
  assert.ok(tooClose.length >= 30, `${tooClose.length} of ${pairs.length} legacy pairs are too close as tunes`)
  assert.ok(sameOpening.length > pairs.length * 0.5, `${sameOpening.length} of ${pairs.length} legacy pairs open alike`)
  // Three pairs were the same melody note for note: Nara and Shirakawa-gō, Uji and Sendai, Kobe and Shinsekai.
  // (0.015: the generator jitters each note's timing by a few percent, so "identical" is not quite zero.)
  const identical = pairs.filter((p) => p.whole.sound < 0.015).map((p) => `${p.a}~${p.b}`)
  assert.deepEqual(identical.sort(), ['kobe~shinsekai', 'nara~shirakawa-go', 'uji~sendai'])
  // …and every pair dealt the same template — 24 of them among the audible ones — shares a whole phrase.
  const samePhrase = pairs.filter((p) => p.shared > MAX_SHARED_FIGURE).length
  assert.ok(samePhrase >= 24, `${samePhrase} legacy pairs share a phrase`)
})

test('the measure is not fooled by a disguise: a jingle in another key, a little faster, on another instrument is still that jingle', () => {
  for (const jingle of [stationJingle('tokyo')!, stationJingle('kobe')!, stationJingle('fushimi-inari')!]) {
    const original = profileOf(jingle)
    const disguised: JingleProfile = {
      ...original,
      id: 'copy',
      lead: original.lead.map((n) => ({ start: n.start / 1.1, midi: n.midi + 3 })),
      leadVoice: original.leadVoice === 'harp' ? 'koto' : 'harp',
      tonic: (original.tonic + 3) % 12,
      others: [],
    }
    const whole = compareWhole(original, disguised)
    const opening = compareOpening(original, disguised)
    assert.ok(whole.tune < 0.08, `${jingle.station}: a transposed copy scores ${whole.tune.toFixed(3)} as a tune`)
    // (The quicker copy fits one more note into the window and has lost its accompaniment — it is still under the floor.)
    assert.ok(opening.tune < MIN_OPENING_TUNE * 0.8, `${jingle.station}: a transposed copy opens ${opening.tune.toFixed(3)} away`)
    assert.ok(sharedFigure(original, disguised) >= original.lead.length - 1, `${jingle.station}: the copy shares only ${sharedFigure(original, disguised)} notes`)
  }
})

// ————————————————————————————————————————————————————————————————
// Original
// ————————————————————————————————————————————————————————————————

/**
 * The openings everybody knows, as semitone steps. A tripwire, not a proof of
 * originality: it catches a composer (human or otherwise) walking into a tune
 * that is already in everyone's ear, which happened three times while these
 * were being written. No real station melody is listed because none was used
 * as a model, and they are not ours to transcribe here either.
 */
const FAMOUS_OPENINGS: Record<string, number[]> = {
  'Sakura Sakura': [0, 2, -2, 0, 2, -2, 2, 1, -1, -2, 2, -2, -4],
  'Twinkle Twinkle': [0, 7, 0, 2, 0, -2, -2, 0, -1, 0, -2, 0, -2],
  "Brahms' Lullaby": [0, 3, -3, 0, 3, -3, 3, 5, -1, -2, 0, -2],
  'Ode to Joy': [0, 1, 2, 0, -2, -1, -2, -2, 0, 2, 2, 0, -2, 0],
  'Für Elise': [-1, 1, -1, 1, -5, 3, -2, -3],
  'Happy Birthday': [0, 2, -2, 5, -1, -4, 0, 2, -2, 7, -2],
  'Jingle Bells': [0, 0, 0, 0, 0, 0, 3, -7, 2, 2],
  'Auld Lang Syne / Hotaru no Hikari': [5, 0, 0, 4, -2, -2, 2, 2, -4, 0, 4, 3, 2],
  Furusato: [0, 0, 2, 2, -2, 2, 0, 1, 2],
  'Yūyake Koyake': [0, 0, 2, -2, 0, 0, -3, -4, 0, 2, 2, -2],
  'Kōjō no Tsuki': [0, 5, 2, 1, -1, -2, -4, 0, -1, -2, 2],
  'the ramen cart (charumera)': [2, 2, -2, -2, 0, 2, 2, -2, -2, 2],
  'Star Wars': [0, 0, 5, 7, -2, -1, -2, 10, -5],
  'Super Mario Bros.': [0, 0, -4, 4, 3, -12],
  'Korobeiniki (Tetris)': [-5, 1, 2, -2, -1, -2, 0, 3, 4, -2, -2, -1, 1, 2, 2, -4, -3, 0],
  'My Bonnie': [9, -2, -2, 2, -2, -3, -2, -3],
  'When the Saints': [4, 1, 2, -7, 4, 1, 2],
  'Frère Jacques': [2, 2, -4, 0, 2, 2, -4, 4, 1, 2],
  'Mary Had a Little Lamb': [-2, -2, 2, 2, 0, 0, -2, 0, 0, 2, 3, 0],
  'Westminster quarters': [-2, 2, -7, 0, 5, 2, 2, -4, 2, -2, -7],
}
/** Six notes in a row from one of them is a quotation. */
const QUOTATION_NOTES = 6

test('no jingle walks into a tune everybody already knows', () => {
  for (const profile of PROFILES) {
    const steps = leadIntervals(profile)
    for (const [title, opening] of Object.entries(FAMOUS_OPENINGS)) {
      const shared = sharedContour(steps, opening)
      assert.ok(shared < QUOTATION_NOTES, `${profile.id} has ${shared} notes in a row of ${title}`)
    }
  }
})

test('the tripwire trips: a tune that quotes one of them is caught', () => {
  const quoting = [2, ...FAMOUS_OPENINGS['Sakura Sakura'].slice(0, 6), -5]
  assert.ok(sharedContour(quoting, FAMOUS_OPENINGS['Sakura Sakura']) >= QUOTATION_NOTES)
})

test('the scores name no railway, no company and no real melody', () => {
  for (const file of ['../src/data/jingles.ts', '../src/audio/jingleVoices.ts']) {
    const source = readFileSync(join(here, file), 'utf8')
    // The header says what is NOT here, once; nothing else may.
    const body = source.slice(source.indexOf('import type'))
    for (const brand of [/\bJR\b/, /Yamanote/i, /山手/, /Keikyu|京急/i, /Tokyu|東急/i, /Odakyu|小田急/i, /Seibu|西武/i, /Hankyu|阪急/i, /Shinkansen|新幹線/i, /Suica|PASMO/i, /Yamaha|Roland|Korg/i]) {
      assert.ok(!brand.test(body), `${file} mentions ${brand}`)
    }
  }
})

// ————————————————————————————————————————————————————————————————
// `?seed=` deals another Japan. It must not deal another tune.
// ————————————————————————————————————————————————————————————————

const fingerprint = (jingles: Jingle[]) =>
  JSON.stringify(jingles.map((j) => [j.station, j.duration, j.parts.map((p) => [p.voice, p.role, p.gain, p.pan, p.notes.map((n) => [n.midi, n.start, n.duration, n.velocity])])]))

test('the jingles are composed, not drawn: nothing in them asks for a random number', (t) => {
  t.mock.method(Math, 'random', () => {
    throw new Error('a jingle asked for a random number')
  })
  const again = IDS.map((id) => compileJingle(id, STATION_JINGLE_DEFS[id]))
  assert.equal(fingerprint(again), fingerprint(JINGLES))
})

test('?seed= changes the world and not one note of any jingle — nor of the legacy melodies', async () => {
  const g = globalThis as { window?: unknown }
  const had = Object.hasOwn(g, 'window')
  const before = g.window
  const fresh = <T>(path: string, tag: string): Promise<T> => import(`${new URL(path, import.meta.url).href}?world=${tag}`) as Promise<T>
  type Scores = typeof import('../src/data/jingles.ts')
  type Rng = typeof import('../src/game/Rng.ts')
  type Melodies = typeof import('../src/data/melodies.ts')
  const legacyPrint = (m: Melodies) => JSON.stringify(IDS.map((id) => m.getStationMelody(id).map((n) => [n.freq, n.duration])))
  try {
    const worlds: { seed: string; jingles: string; legacy: string }[] = []
    for (const [tag, search] of [['a', ''], ['b', '?seed=otro-japon'], ['c', '?canon&seed=tercero&jingles=legacy']] as const) {
      g.window = { location: { search } }
      // A fresh copy of each module, loaded with that URL in the address bar.
      const rng = await fresh<Rng>('../src/game/Rng.ts', tag)
      const scores = await fresh<Scores>('../src/data/jingles.ts', tag)
      const melodies = await fresh<Melodies>('../src/data/melodies.ts', tag)
      worlds.push({ seed: rng.WORLD_SEED, jingles: fingerprint(IDS.map((id) => scores.stationJingle(id)!)), legacy: legacyPrint(melodies) })
    }
    // The control: the seed really did change, so the comparison below means something.
    assert.deepEqual(worlds.map((w) => w.seed), ['japan-loop-0.5-world-1', 'otro-japon', 'tercero'])
    for (const world of worlds) {
      assert.equal(world.jingles, fingerprint(JINGLES), `the jingles changed in world «${world.seed}»`)
      assert.equal(world.legacy, worlds[0].legacy, `the legacy melodies changed in world «${world.seed}»`)
    }
  } finally {
    if (had) g.window = before
    else delete g.window
  }
})

// ————————————————————————————————————————————————————————————————
// `?jingles=legacy` is the published game, bug for bug
// ————————————————————————————————————————————————————————————————

test('?jingles=legacy is a fuse like the others: off by default, for anyone, and it travels in the PerfLog header', () => {
  assert.equal(GFX_DEFAULTS.jingles, 'on')
  for (const tools of [false, true]) {
    assert.equal(parseGfxFlags('', tools).jingles, 'on')
    assert.equal(parseGfxFlags('?jingles=legacy', tools).jingles, 'legacy')
    assert.equal(parseGfxFlags('?canon&capture&jingles=legacy&seed=otra', tools).jingles, 'legacy')
    assert.equal(parseGfxFlags('?jingles=on', tools).jingles, 'on')
    // A typo is the shipped side, never a third configuration.
    for (const typo of ['?jingles=', '?jingles=off', '?jingles=LEGACY', '?jingles=1', '?jingle=legacy']) {
      assert.equal(parseGfxFlags(typo, tools).jingles, 'on', typo)
    }
  }
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?jingles=legacy', false)), ['jingles=legacy'])
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?jingles=on', false)), [])
})

test('the game asks the fuse, and falls back to the legacy melody rather than to silence', () => {
  // Game cannot be built under node; this pins the one line that chooses.
  const game = readFileSync(join(here, '../src/game/Game.ts'), 'utf8')
  assert.match(game, /GFX\.jingles === 'legacy' \? null : stationJingle\(stationId\)/)
  assert.match(game, /if \(jingle\) audio\.startJingleLoop\(jingle\)\s+else audio\.startMelodyLoop\(getStationMelody\(stationId\), 'bell', 0\.4\)/)
})

/** FNV-1a over the legacy melodies as they are handed to the engine. */
function legacyDigest(): string {
  let h = 0x811c9dc5
  for (const id of IDS) {
    for (const note of getStationMelody(id)) {
      const text = `${id}:${note.freq === null ? 'r' : Number.isNaN(note.freq) ? 'NaN' : note.freq.toFixed(3)}:${note.duration.toFixed(5)};`
      for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i)
        h = Math.imul(h, 0x01000193) >>> 0
      }
    }
  }
  return h.toString(16).padStart(8, '0')
}

/** The stations whose drawn melody has no key: a signed shift picks a root that is not there, and every note is NaN. */
const LEGACY_SILENT = ['koyasan', 'takayama', 'kiyomizu', 'fukuoka', 'karuizawa', 'nagoya', 'fushimi-inari', 'dotonbori', 'yoshino', 'shizuoka', 'himeji']

test('the legacy melodies are untouched — including the eleven stations they leave silent', () => {
  const silent = IDS.filter((id) => getStationMelody(id).every((n) => !n.freq))
  assert.deepEqual(silent, LEGACY_SILENT)
  // The A/B has to compare against what shipped, not against a repaired version of it.
  assert.equal(legacyDigest(), LEGACY_DIGEST)
})

/** Taken from `rc-0.2.4` at 9330ae8, before anything here was written. */
const LEGACY_DIGEST = 'd7918f74'
