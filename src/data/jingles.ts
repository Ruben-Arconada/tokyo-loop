// ————————————————————————————————————————————————————————————————
// The departure jingles (発車メロディ), one per station, written by hand.
//
// Until now a station's melody was DRAWN: a hash of its id picked one of six
// two-phrase templates and one of six keys (melodies.ts). Thirty stations out
// of thirty-six combinations, all on one bell, one scale and one tempo — and a
// signed shift in that hash left eleven of them with no key at all, so they
// played nothing. docs/JINGLES.md has the inventory.
//
// These are composed instead, each for its place: its own mode, tempo, metre,
// instrument and opening gesture, so a stop can be told with your eyes shut
// inside its first two seconds, the way a real platform can.
//
// THREE RULES for whoever edits this file:
//
// 1. ORIGINAL ONLY. No transcription of a real departure melody (JR's or
//    anyone's), no existing song, no brand. The scales and the instruments are
//    idiom; the tunes are ours. test/jingles.test.ts keeps a short list of
//    famous openings and fails if a jingle walks into one — a draft of Otaru's
//    waltz had six notes of a lullaby everybody knows before that test existed.
// 2. NO DICE. Nothing here is seeded, by the world or by anything else:
//    `?seed=` cannot change a note because no note is drawn (AGENTS.md, «El
//    mundo estático es DETERMINISTA», rule 5).
// 3. DIFFERENT ON PURPOSE. The same test measures every pair — contour,
//    rhythm, mode, tempo, timbre — over the whole tune AND over its first two
//    seconds. Change a jingle and it tells you which neighbour you drifted into.
//
// Notation: `Pitch:beats`, space separated; `r` is a rest; `+` stacks a chord
// (`D4+A4:2`); a third field is a velocity (`A5:.5:.6`); beats may be a
// fraction (`1/3`); `|` is a bar line, checked against the metre. A beat is a
// crotchet whatever the metre, so a 6/8 bar is three of them.
// ————————————————————————————————————————————————————————————————

import type { VoiceId } from '../audio/jingleVoices.ts'

/** The scales, as semitones above the tonic. */
export const MODE_STEPS = {
  /** Ryūkyū (1 3 4 5 7), with the two characteristic semitone steps. */
  ryukyu: [0, 4, 5, 7, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  /** ヨナ抜き長音階 — the major scale without its 4th and 7th. The sound of a platform. */
  majorPentatonic: [0, 2, 4, 7, 9],
  /** ヨナ抜き短音階 — its minor twin: enka, lullabies, old towns. */
  yonanukiMinor: [0, 2, 3, 7, 8],
  /** 陽 / 律 — 1 2 4 5 6: court music and bright folk song. No third at all. */
  yo: [0, 2, 5, 7, 9],
  /** 民謡 — 1 ♭3 4 5 ♭7: work songs and festival bands. */
  minyo: [0, 3, 5, 7, 10],
  /** 都節 — 1 ♭2 4 5 ♭6: the koto and the teahouse. */
  miyakoBushi: [0, 1, 5, 7, 8],
  /** 陰旋 — 1 ♭2 4 5 ♭7: the city's koto and shamisen (miyako-bushi going up), and the shakuhachi's honkyoku. Not ritual music: that is ryo and ritsu. */
  inSen: [0, 1, 5, 7, 10],
} as const satisfies Record<string, readonly number[]>

export type JingleMode = keyof typeof MODE_STEPS

/** Crotchets in a bar; `free` is unmetred (one breath, no bar lines). */
export const METER_BEATS = { '4/4': 4, '3/4': 3, '6/8': 3, '5/4': 5, free: null } as const
export type JingleMeter = keyof typeof METER_BEATS

/** What a part is FOR. The lead is the tune the tests compare; the rest dress it. */
export type PartRole = 'lead' | 'second' | 'bass' | 'colour' | 'perc'

export interface JinglePartDef {
  voice: VoiceId
  role: PartRole
  notes: string
  /** Level against the lead (which is 1). Defaults by role. */
  gain?: number
  /** −1 left … 1 right. Defaults by role. */
  pan?: number
}

export interface JingleDef {
  /** 'D', 'Bb', 'F#'… */
  tonic: string
  mode: JingleMode
  /** Semitones above the tonic that the lead may ALSO touch (a leading tone, a blue note). Declared, so the scale on the card stays true. */
  chromatic?: readonly number[]
  bpm: number
  meter: JingleMeter
  /** Fraction of a beat the off-beat quaver is pushed late. 1/6 is a triplet shuffle. */
  swing?: number
  parts: readonly JinglePartDef[]
}

const ROLE_GAIN: Record<PartRole, number> = { lead: 1, second: 0.5, bass: 0.55, colour: 0.42, perc: 0.5 }
const ROLE_PAN: Record<PartRole, number> = { lead: 0, second: -0.22, bass: 0.05, colour: 0.28, perc: 0.16 }

const SWING = 1 / 6

// ————————————————————————————————————————————————————————————————
// The scores. First the surviving originals, then the 0.5.0 additions. Each comment is the idea in one line; the long
// version — what the place is, why this instrument — is docs/JINGLES.md.
// ————————————————————————————————————————————————————————————————

export const STATION_JINGLE_DEFS: Record<string, JingleDef> = {
  // The great terminal: a station chime on tubular bells, a dotted fanfare that climbs the tonic chord and walks back down.
  tokyo: {
    tonic: 'D', mode: 'major', bpm: 116, meter: '4/4',
    parts: [
      { voice: 'tubular', role: 'lead', notes: 'D5:1.5 A4:.5 D5:.5 F#5:.5 A5:1 | B5:1 A5:.5 G5:.5 F#5:1 E5:1 | G5:1.5 F#5:.5 E5:.5 D5:.5 E5:.5 C#5:.5 | D5:4' },
      { voice: 'tubular', role: 'second', notes: 'r:4 | r:4 | r:4 | F#4+A4:4' },
      { voice: 'bass', role: 'bass', notes: 'D3:4 | G3:2 A3:2 | E3:2 A3:2 | D3:4' },
    ],
  },
  // Neon under northern snow: glass, very high — three flakes falling past a sign and settling, again a step lower, a gust back up, and the first flake again. Lydian, so it glitters instead of resolving.
  susukino: {
    tonic: 'A', mode: 'lydian', bpm: 150, meter: '6/8',
    parts: [
      { voice: 'glass', role: 'lead', notes: 'E6:.5 D#6:.5 B5:.5 C#6:1.5 | D#6:.5 C#6:.5 A5:.5 B5:1.5 | E5:.5 A5:.5 C#6:.5 E6:1.5 | E6:.5 D#6:.5 B5:.5 G#5:1.5 | A5:3' },
      { voice: 'pad', role: 'second', notes: 'A3+E4:3 | B3+F#4:3 | A3+E4:3 | B3+E4:3 | A3+E4+A4:3' },
    ],
  },
  // Kyoto's kitchen: a knife on a board, and a marimba skipping in the dotted bounce of a market song.
  nishiki: {
    tonic: 'G', mode: 'yo', bpm: 138, meter: '4/4',
    parts: [
      // Bar 2 turns D6 C6 round on purpose: in the other order, A5 C6 A5 G5 A5 C6 D6 is seven notes of the national anthem on its own degrees.
      { voice: 'marimba', role: 'lead', notes: 'G5:.75 D6:.25 D6:.75 E6:.25 D6:.75 C6:.25 A5:1 | C6:.75 A5:.25 G5:.75 A5:.25 D6:.75 C6:.25 E6:1 | G6:.75 E6:.25 D6:.75 C6:.25 D6:.75 E6:.25 D6:.5 C6:.5 | A5:.5 C6:.5 G5:3' },
      { voice: 'clack', role: 'perc', notes: 'E5:.25 E5:.25 E5:.5 r:1 E5:.5 E5:.5 r:1 | r:1 E5:.5 E5:.5 r:1 E5:.5 E5:.5 | E5:.25 E5:.25 E5:.5 r:1 E5:.5 E5:.5 r:1 | E5:.5 E5:.5 E5:1 r:2' },
      // A marimba note is gone in a quarter of a second: the bass strikes the tonic again WITH the landing, or "home" is a blip.
      { voice: 'bass', role: 'bass', notes: 'G3:1 D4:1 G3:1 D4:1 | C4:1 G3:1 C4:1 D4:1 | G3:1 D4:1 G3:1 D4:1 | G3:1 G3:3' },
    ],
  },
  // The old capital: the court lute of the Shōsōin under the held cluster of a shō. Slow, low, no third, nothing in a hurry — the deer bow first.
  nara: {
    tonic: 'E', mode: 'yo', bpm: 80, meter: '4/4',
    parts: [
      { voice: 'biwa', role: 'lead', notes: 'E4:.125 B4:1.875 C#5:.5 B4:.5 A4:1 | F#4:1 A4:1 B4:.5 C#5:.5 E5:1 | C#5:.5 B4:.5 A4:.5 F#4:.5 E4:2' },
      { voice: 'pad', role: 'second', notes: 'A4+B4+E5+F#5:4 | A4+B4+E5+F#5:4 | E4+B4+E5:4', gain: 0.4 },
    ],
  },
  // Monasteries among cedars: one stroke of the great bell, then a shakuhachi finding its note from below. Unmetred — a breath, not a bar.
  koyasan: {
    tonic: 'A', mode: 'inSen', bpm: 58, meter: 'free',
    parts: [
      { voice: 'shakuhachi', role: 'lead', notes: 'r:.5 E5:1.75 G5:.5 E5:.5 D5:1.5 Bb4:.5 A4:2.75' },
      { voice: 'bonsho', role: 'colour', notes: 'A3:5.25 A3:2.75:.6', gain: 0.7, pan: 0 },
    ],
  },
  // Teahouse lanes and gold leaf: a shamisen behind a lattice, with room between its phrases, and gold dust falling in the gaps.
  kanazawa: {
    tonic: 'D', mode: 'miyakoBushi', bpm: 88, meter: '4/4',
    parts: [
      { voice: 'shamisen', role: 'lead', notes: 'A5:.25 Bb5:.25 A5:1 r:.5 G5:.5 A5:.5 D6:1 | Bb5:.5 A5:.5 G5:.5 Eb5:.5 G5:1 r:.5 A5:.5 | G5:.5 Eb5:.5 D5:3' },
      { voice: 'glocken', role: 'colour', notes: 'r:1.5 D7:.25 A6:.25 r:2 | r:3 A6:.25 D7:.25 r:.5 | r:1.5 A6:.5 D7:2', gain: 0.3 },
      { voice: 'shamisen', role: 'bass', notes: 'D4:2 A4:2 | G4:2 A4:2 | D4:1 D4:3', gain: 0.45 },
    ],
  },
  // A mountain town on festival day: the float's flute over drum and hand gong, in the scale of the work songs.
  takayama: {
    tonic: 'E', mode: 'minyo', bpm: 124, meter: '4/4',
    parts: [
      { voice: 'fue', role: 'lead', notes: 'B5:.25 D6:.25 E6:1.5 D6:.5 B5:.5 A5:.5 B5:.5 | D6:.5 B5:.5 A5:.5 G5:.5 A5:1 B5:1 | E6:.5 E6:.5 D6:.5 B5:.5 A5:.5 G5:.5 E5:.5 G5:.5 | A5:.5 G5:.5 E5:3' },
      { voice: 'taiko', role: 'perc', notes: 'G3:1 G3:.5 G3:.5 G3:1 G3:1 | G3:1 G3:.5 G3:.5 G3:1 G3:1 | G3:1 G3:.5 G3:.5 G3:1 G3:1 | G3:.5 G3:.5 G3:3', gain: 0.6, pan: -0.1 },
      { voice: 'kane', role: 'perc', notes: 'r:.5 B6:.5 r:.5 B6:.5 r:.5 B6:.5 r:.5 B6:.5 | r:.5 B6:.5 r:.5 B6:.5 r:.5 B6:.5 r:.5 B6:.5 | r:4 | r:4', gain: 0.22, pan: 0.3 },
    ],
  },
  // Ramen stalls by the beach at midnight: city pop on an electric piano, the tune leaning on a 3-3-2 over major sevenths —
  // and landing on a sixth chord, not on its own major seventh (the root over the 7th is the one voicing city pop avoids).
  fukuoka: {
    tonic: 'E', mode: 'major', bpm: 112, meter: '4/4',
    parts: [
      { voice: 'epiano', role: 'lead', notes: 'G#5:.75 B5:.75 C#6:.5 B5:.75 G#5:.75 F#5:.5 | A5:.75 F#5:.75 E5:.5 D#5:.75 F#5:.75 A5:.5 | G#5:.75 B5:.75 C#6:.5 E6:2' },
      { voice: 'epiano', role: 'second', notes: 'r:4 | r:4 | r:2 G#4+B4+C#5:2' },
      { voice: 'bass', role: 'bass', notes: 'A3:.75 A3:.75 E4:.5 G#3:.75 G#3:.75 D#4:.5 | F#3:.75 F#3:.75 C#4:.5 B3:.75 B3:.75 F#4:.5 | E3:.75 B3:.75 E4:.5 E3:2' },
    ],
  },
  // The forest where the city goes to breathe, and to hear its summer concerts: a bush warbler first — one long note and a flick — then plucked strings answering in Lydian.
  karuizawa: {
    tonic: 'C', mode: 'lydian', bpm: 84, meter: '4/4',
    parts: [
      { voice: 'pizz', role: 'lead', notes: 'r:2 E5:.5 F#5:.5 G5:1 | B5:1 A5:.5 G5:.5 F#5:1 D5:1 | E5:.5 G5:.5 C6:3' },
      { voice: 'whistle', role: 'colour', notes: 'G6:1.5 D7:.125 B6:.125 D7:.25 r:2 | r:3 G6:.75:.6 D7:.125:.6 B6:.125:.6 | D7:.25:.6 r:3.75', gain: 0.55 },
      { voice: 'pad', role: 'second', notes: 'C4+G4:4 | D4+F#4+A4:4 | C4+G4+E5:4', gain: 0.4 },
    ],
  },
  // Streetcars across a delta: the tram's two-stroke bell IS the motif — "chin-chin", then off down the scale. Bright glockenspiel.
  hiroshima: {
    tonic: 'G', mode: 'major', bpm: 144, meter: '4/4',
    parts: [
      { voice: 'glocken', role: 'lead', notes: 'D6:.5 D6:.5 r:.5 B5:.5 G5:.5 A5:.5 B5:1 | C6:.5 C6:.5 r:.5 A5:.5 F#5:.5 G5:.5 A5:1 | B5:.5 D6:.5 G6:1 E6:.5 D6:.5 B5:.5 A5:.5 | B5:.5 A5:.5 G5:3' },
      { voice: 'marimba', role: 'bass', notes: 'G3:1 B3:1 D4:1 B3:1 | A3:1 C4:1 D4:1 F#3:1 | G3:1 B3:1 C4:1 D4:1 | G3:4' },
    ],
  },
  // Golden dolphins facing each other on a castle roof: two brass choirs, one calling, one answering lower, and gold on top.
  nagoya: {
    tonic: 'C', mode: 'major', bpm: 120, meter: '4/4',
    parts: [
      { voice: 'brass', role: 'lead', notes: 'G4:.5 C5:.5 E5:1 E4:.5 G4:.5 C5:1 | D5:.75 C5:.25 B4:.5 A4:.5 G4:2 | A4:.5 C5:.5 F5:1 F4:.5 A4:.5 C5:1 | B4:.5 D5:.5 C5:3' },
      { voice: 'glocken', role: 'colour', notes: 'r:3 G6:.5 C7:.5 | r:3 D6:.5 G6:.5 | r:3 A6:.5 C7:.5 | r:1 E6:.25 G6:.25 C7:2.5', gain: 0.3 },
      { voice: 'bass', role: 'bass', notes: 'C3:2 E3:2 | G3:4 | F3:4 | G3:1 C3:3' },
    ],
  },
  // Light through zelkova leaves: a kalimba in five — long, long, short, short — the limp of someone strolling and looking up.
  // The tune limps WITH the bass (3+3+2+2 quavers): a five that only the bass keeps sounds like a four with a beat too many.
  sendai: {
    tonic: 'Ab', mode: 'major', bpm: 144, meter: '5/4',
    parts: [
      { voice: 'kalimba', role: 'lead', notes: 'C5:1.5 Eb5:1 F5:.5 Ab5:1 G5:1 | Db5:1.5 F5:1 G5:.5 Bb5:1 Ab5:1 | Eb5:1.5 G5:1 Ab5:.5 C6:1 Bb5:.5 G5:.5 | Ab5:5' },
      { voice: 'kalimba', role: 'bass', notes: 'Ab3:1.5 Eb4:1.5 Ab3:1 Eb4:1 | Db4:1.5 Ab4:1.5 Db4:1 Ab4:1 | Eb4:1.5 Bb4:1.5 Eb4:1 Bb3:1 | Ab3+Eb4+C5:5' },
    ],
  },
  // Giant screens over the canal: a sequencer running semiquavers, and at the end the line drops an octave — the corridor diving under the city.
  dotonbori: {
    tonic: 'F', mode: 'aeolian', chromatic: [11], bpm: 140, meter: '4/4',
    parts: [
      { voice: 'neon', role: 'lead', notes: 'F5:.25 C6:.25 Ab5:.25 C6:.25 F5:.25 C6:.25 Ab5:.25 C6:.25 F5:.25 Db6:.25 Ab5:.25 Db6:.25 F5:.25 Db6:.25 Ab5:.25 Db6:.25 | G5:.25 Eb6:.25 Bb5:.25 Eb6:.25 G5:.25 Eb6:.25 Bb5:.25 Eb6:.25 G5:.25 E6:.25 C6:.25 E6:.25 G5:.25 E6:.25 C6:.25 E6:.25 | F6:1 Eb6:.5 C6:.5 Ab5:.5 G5:.5 F5:1 | C6:.5 Ab5:.5 F5:1 F4:2' },
      { voice: 'bass', role: 'bass', notes: 'F3:1 F3:1 Db3:1 Db3:1 | Eb3:1 Eb3:1 C3:1 C3:1 | F3:1 F3:1 F3:1 F3:1 | F3:1 F3:1 F3:2', gain: 0.7 },
    ],
  },
  // Fuji over the rooftops: an ocarina that draws the cone — a slope that steepens, a leap to the summit with the same note on
  // either side of it, a shoulder on the way down — over a harp.
  shizuoka: {
    tonic: 'F', mode: 'majorPentatonic', bpm: 108, meter: '4/4',
    parts: [
      { voice: 'whistle', role: 'lead', notes: 'F5:1 G5:.5 A5:.5 C6:1 D6:1 | G6:2 D6:1 C6:1 | A5:1 C6:.5 A5:.5 G5:2 | F5:4' },
      { voice: 'harp', role: 'bass', notes: 'F3:.5 C4:.5 F4:.5 A4:.5 C4:.5 F4:.5 A4:.5 C5:.5 | Bb3:.5 F4:.5 Bb4:.5 D5:.5 F3:.5 C4:.5 F4:.5 A4:.5 | C4:.5 E4:.5 G4:.5 Bb4:.5 C4:.5 E4:.5 G4:.5 Bb4:.5 | F3+C4+A4:4', gain: 0.5 },
    ],
  },
  // The Great Buddha and the sea behind the platform: surf, six notes on a singing bowl, and the temple bell to close. Unmetred.
  kamakura: {
    tonic: 'C', mode: 'yo', bpm: 66, meter: 'free',
    parts: [
      { voice: 'rin', role: 'lead', notes: 'C5:2 G5:1.5 A5:.5 F5:1 D5:1 C5:3' },
      { voice: 'wave', role: 'colour', notes: 'C4:4.5 C4:4.5', gain: 0.16, pan: 0 },
      { voice: 'bonsho', role: 'colour', notes: 'r:6 C3:3', gain: 0.6, pan: 0 },
    ],
  },
  // The white heron: a bowed fiddle already aloft on one long note, swooping down in triplets and soaring back, over a koto.
  himeji: {
    tonic: 'Bb', mode: 'yo', bpm: 108, meter: '4/4',
    parts: [
      { voice: 'kokyu', role: 'lead', notes: 'F5:2 Eb5:1/3 C5:1/3 Bb4:1/3 G4:1 | Bb4:1 C5:1/3 Eb5:1/3 F5:1/3 G5:2 | F5:1 Eb5:1/3 C5:1/3 Bb4:1/3 G4:1 C5:1 | Bb4:4' },
      { voice: 'koto', role: 'bass', notes: 'Bb3:1 F4:1 Bb3:1 F4:1 | Eb4:1 Bb3:1 Eb4:1 Bb3:1 | F4:1 C4:1 F4:1 C4:1 | Bb3+F4:4', gain: 0.45 },
    ],
  },
  // A través del té.
  ureshino: {
    tonic: 'C', mode: 'majorPentatonic', bpm: 114, meter: '4/4',
    parts: [
      { voice: 'celesta', role: 'lead', notes: 'A5:.5 G5:.5 A5:1 G5:.5 A5:.5 D5:1 | E5:1 D5:.5 C5:.5 G5:2 | E5:.5 D5:.5 C5:1 G5:.5 A5:.5 G5:1 | D5:1 C6:3' },
      { voice: 'harp', role: 'second', notes: 'C4:2 G3:2 | A3:2 G3:2 | F3:2 G3:2 | G3:1 C4+G4:3', gain: 0.48 },
    ],
  },
  // Las piedras del templo.
  yasugi: {
    tonic: 'Eb', mode: 'yo', bpm: 84, meter: '3/4',
    parts: [
      { voice: 'suikin', role: 'lead', notes: 'C6:1.5 Bb5:.5 Ab5:1 | F6:1 Bb5:1 F5:1 | Ab5:.5 Bb5:.5 C6:1 F5:1 | Eb5:3' },
      { voice: 'pad', role: 'second', notes: 'Eb4+Bb4:3 | F4+C5:3 | Ab4+Eb5:3 | Eb4+Bb4:3', gain: 0.24 },
    ],
  },
  // Nieve sobre la escuela.
  gokayama: {
    tonic: 'F#', mode: 'yonanukiMinor', bpm: 86, meter: '6/8',
    parts: [
      { voice: 'harmonium', role: 'lead', notes: 'C#6:1 A5:.5 G#5:1 F#5:.5 | D6:1.5 C#6:.5 A5:1 | G#5:.5 F#5:.5 C#5:.5 G#5:1.5 | F#5:3' },
      { voice: 'harmonium', role: 'second', notes: 'F#4+C#5:3 | D4+A4:3 | C#4+G#4:3 | F#4+A4:3', gain: 0.36 },
    ],
  },
  // El último tranvía del río.
  kochi: {
    tonic: 'Eb', mode: 'mixolydian', bpm: 136, meter: '3/4',
    parts: [
      { voice: 'musette', role: 'lead', notes: 'G5:.5 Eb5:.5 F5:.5 G5:.5 Db5:1 | C5:2 G5:1 | Bb5:.5 Ab5:.5 Db6:.5 C6:.5 Bb5:1 | G5:1.5 Ab5:.5 F5:1 | Eb5:3' },
      { voice: 'bass', role: 'bass', notes: 'Eb3:2 Bb3:1 | C4:2 Eb4:1 | Ab3:2 Eb4:1 | Bb3:2 F4:1 | Eb3+Bb3:3', gain: 0.45 },
      { voice: 'kane', role: 'perc', notes: 'r:2 C6:1 | r:3 | r:2 C6:1 | r:3 | r:3', gain: 0.15 },
    ],
  },
  // Un farol todavía encendido.
  nagasaki: {
    tonic: 'F#', mode: 'majorPentatonic', bpm: 152, meter: '4/4',
    parts: [
      { voice: 'yangqin', role: 'lead', notes: 'C#6:.25 D#6:.25 F#6:.25 G#6:.25 A#6:1 C#6:1 G#6:1 | F#6:.5 D#6:.25 C#6:.25 A#5:1 D#6:.5 G#5:.5 C#6:1 | F#6:.25 G#6:.25 F#6:.5 D#6:1 A#5:.5 C#6:.5 G#5:1 | D#6:.5 A#5:.5 F#5:3' },
      { voice: 'bass', role: 'bass', notes: 'F#3:2 C#4:2 | D#4:2 G#3:2 | F#3:2 C#4:2 | F#3+C#4:4', gain: 0.41 },
      { voice: 'gong', role: 'colour', notes: 'F#4:4 | r:4 | r:4 | r:1 F#4:3', gain: 0.35 },
    ],
  },
  // Un pórtico más.
  motonosumi: {
    tonic: 'B', mode: 'inSen', bpm: 128, meter: '4/4',
    parts: [
      { voice: 'tsuzumi', role: 'lead', notes: 'B4:.5 B4:.5 C5:.25 E5:.75 F#5:1 E5:1 | C5:.5 C5:.5 E5:.25 F#5:.75 A5:1 C5:1 | E5:.5 E5:.5 F#5:.25 A5:.75 B5:.5 A5:.5 F#5:1 | C5:.5 F#5:.5 B4:3' },
      { voice: 'shamisen', role: 'second', notes: 'B3:2 F#4:2 | E4:2 F#4:2 | C4:2 F#4:2 | B3:1 B3:3', gain: 0.36 },
      { voice: 'suzu', role: 'perc', notes: 'C7:2 r:2 | C7:2 r:2 | C7:2 r:2 | r:1 C7:3', gain: 0.24 },
    ],
  },
  // Un baño de luz.
  beppu: {
    tonic: 'A', mode: 'yonanukiMinor', bpm: 122, meter: '4/4',
    parts: [
      { voice: 'chip', role: 'lead', notes: 'A4:.25 C5:.25 A5:.5 B4:1 F5:1 E5:.5 C5:.5 | B4:.25 E5:.25 B5:.5 C5:1 A5:1 F5:.5 E5:.5 | A4:.5 B4:.5 E5:.5 F5:.5 B5:1 A5:.5 C5:.5 | E5:.25 B4:.25 A4:.5 A5:3' },
      { voice: 'bass', role: 'bass', notes: 'A3:2 E4:2 | F3:2 E3:2 | F3:2 E3:2 | E3:1 A3+E4:3', gain: 0.48 },
    ],
  },
  // Flores en el foso.
  hirosaki: {
    tonic: 'G', mode: 'majorPentatonic', bpm: 104, meter: '4/4',
    parts: [
      { voice: 'koto', role: 'lead', notes: 'G4:1 E4:.5 D4:.5 A4:1 G4:.5 E4:.5 | B4:1 A4:.5 G4:.5 D5:1 B4:.5 A4:.5 | E5:.5 B4:.5 A4:1 D5:.5 E5:.5 B4:1 | G4:4' },
      { voice: 'bass', role: 'bass', notes: 'G3:2 D4:2 | G3:2 D4:2 | C4:2 D4:2 | G3+D4:4', gain: 0.42 },
      { voice: 'harp', role: 'colour', notes: 'D5:1 r:3 | D5:1 r:3 | C5:1 D5:1 r:2 | B4:4', gain: 0.26 },
    ],
  },
  // Luces del turno de noche.
  yokkaichi: {
    tonic: 'E', mode: 'dorian', bpm: 132, meter: '4/4',
    parts: [
      { voice: 'metal', role: 'lead', notes: 'E5:.5 B5:.5 E5:.5 B5:.5 E5:.5 C#6:.5 B5:1 | E5:.5 B5:.5 E5:.5 B5:.5 E5:.5 D6:.5 C#6:1 | A5:1 G5:.5 B5:.5 C#6:1 F#5:1 | G5:.5 F#5:.5 E5:3' },
      { voice: 'bass', role: 'bass', notes: 'E3:2 B3:2 | A3:2 D4:2 | G3:2 D4:2 | E3+B3:4', gain: 0.43 },
    ],
  },
  // El puerto visto desde arriba.
  chiba: {
    tonic: 'Bb', mode: 'major', bpm: 132, meter: '4/4', swing: SWING,
    parts: [
      { voice: 'vibes', role: 'lead', notes: 'r:.5 D5:.5 F5:.5 G5:.5 C6:2 | Bb5:.5 A5:.5 G5:.5 F5:.5 Eb5:1 G5:1 | Eb5:.5 Bb5:.5 G5:.5 D6:.5 C6:1 A5:.5 F5:.5 | G5:.5 A5:.5 Bb5:3' },
      { voice: 'bass', role: 'bass', notes: 'Bb3:1 D4:1 F4:1 G4:1 | G3:1 Bb3:1 C4:1 Eb4:1 | Eb4:1 Bb3:1 F4:1 A3:1 | Bb3:4', gain: 0.45 },
      { voice: 'vibes', role: 'colour', notes: 'r:4 | r:4 | r:4 | r:1 D5+F5:3', gain: 0.34 },
    ],
  },
  // Sal en la ventanilla.
  naha: {
    tonic: 'A', mode: 'ryukyu', bpm: 124, meter: '4/4',
    parts: [
      { voice: 'sanshin', role: 'lead', notes: 'C#5:.75 D5:.25 E5:.5 C#5:1 A4:.5 G#4:1 | A4:.5 D5:1 G#5:.5 E5:.75 C#5:.25 D5:1 | E5:.75 A5:.25 G#5:.5 E5:1 D5:.5 C#5:1 | G#4:.5 E5:.5 A4:3' },
      { voice: 'harp', role: 'second', notes: 'A3:2 E4:2 | D4:2 E4:2 | A3:2 E4:2 | E4:1 A3+E4:3', gain: 0.38 },
      { voice: 'wave', role: 'colour', notes: 'C4:4 | C4:4 | C4:4 | C4:4', gain: 0.12 },
    ],
  },
  // Un barquito de papel.
  kurashiki: {
    tonic: 'Db', mode: 'major', bpm: 126, meter: '3/4',
    parts: [
      { voice: 'musicBox', role: 'lead', notes: 'F5:1 Db6:2 | C6:.5 Bb5:.5 Ab5:2 | Gb5:1 Eb6:2 | Db6:.5 Gb5:.5 Bb5:.5 Ab5:.5 Bb5:1 | Ab5:.5 Bb5:.5 C6:1 Eb6:1 | Db6:3' },
      { voice: 'musicBox', role: 'second', notes: 'Db4:1 Ab4:1 F4:1 | Db4:1 Ab4:1 F4:1 | Gb4:1 Bb4:1 Eb4:1 | Ab4:1 C5:1 Gb4:1 | Eb4:1 Gb4:1 Ab4:1 | Db4:1 Ab4:1 Db5:1', gain: 0.42 },
    ],
  },
  // Día de mercado junto al puente.
  niigata: {
    tonic: 'G', mode: 'major', chromatic: [3, 6], bpm: 96, meter: '4/4',
    parts: [
      { voice: 'clarinet', role: 'lead', notes: 'B4:.75 A#4:.25 B4:.5 D5:.5 G5:1 E5:1 | D5:.75 C#5:.25 D5:.5 B4:.5 C5:.75 B4:.25 A4:.5 F#4:.5 | A4:.5 F#4:.5 D5:1 G4:2' },
      { voice: 'bass', role: 'bass', notes: 'G3:1 D4:1 B3:1 D4:1 | F#3:1 D4:1 A3:1 D4:1 | D4:1 C4:1 G3+D4:2', gain: 0.42 },
    ],
  },
  // La hora del tren.
  omiya: {
    tonic: 'Db', mode: 'lydian', bpm: 145, meter: '6/8',
    parts: [
      { voice: 'toyPiano', role: 'lead', notes: 'Ab5:.25 Ab5:.25 Ab5:.5 F5:.5 G5:1.5 | Eb5:1 C6:.25 Db6:.25 G5:1.5 | Ab5:.25 Ab5:.25 Ab5:.5 Eb5:.5 Bb5:1.5 | C6:.25 Db6:.25 C6:.25 Db6:.25 F5:.5 Eb5:1.5 | Db5:3' },
      { voice: 'pizz', role: 'second', notes: 'Db4:1.5 F4:1.5 | Db4:1.5 G4:1.5 | Gb4:1.5 Ab3:1.5 | Eb4:1.5 Ab3:1.5 | Db4+Ab4:3', gain: 0.33 },
    ],
  },
  // El primer ciruelo.
  mito: {
    tonic: 'F', mode: 'lydian', bpm: 74, meter: '3/4',
    parts: [
      { voice: 'hum', role: 'lead', notes: 'F4:.75 B4:1.75 G4:.5 | C5:1.5 A4:1 E5:.5 | D5:1 G4:1 A4:.5 C5:.5 | F4:3' },
      { voice: 'harp', role: 'second', notes: 'F3:2 C4:1 | A3:2 C4:1 | G3:2 C4:1 | F3+C4:3', gain: 0.31 },
    ],
  },
  // Dos tallos al viento.
  utsunomiya: {
    tonic: 'B', mode: 'minyo', bpm: 116, meter: '4/4',
    parts: [
      { voice: 'bamboo', role: 'lead', notes: 'r:2 F#5:.5 D5:1 B4:.5 | A4:.5 B4:1 D5:.5 E5:1 F#5:1 | D5:.5 E5:1 A5:.5 F#5:1 A5:.5 E5:.5 | D5:.5 E5:1 B4:2.5', pan: 0.38 },
      { voice: 'bass', role: 'bass', notes: 'r:2 B3:2 | A3:2 E4:2 | D4:2 F#4:2 | B3+F#4:1.5 B3+F#4:2.5:.7', gain: 0.46 },
      { voice: 'clack', role: 'perc', notes: 'A4:.75 A4:.5 A4:.25 A4:.25 A4:.125 A4:.125 r:2 | r:4 | r:4 | r:1.5 A4:2.5', gain: 0.58, pan: -0.55 },
    ],
  },
  // Vapor de madrugada.
  kusatsu: {
    tonic: 'Eb', mode: 'dorian', bpm: 92, meter: '5/4',
    parts: [
      { voice: 'tongue', role: 'lead', notes: 'Ab4:.5 Eb5:.75 F5:.25 Gb5:1.5 C5:.5 Eb5:1.5 | Bb4:.5 Eb5:.75 F5:.25 Db5:1.5 C5:.5 Ab4:1.5 | Gb4:1 Bb4:1 F4:.5 Eb4:2.5' },
      { voice: 'harp', role: 'second', notes: 'Eb4:3 C4:2 | Ab3:3 C4:2 | Bb3:2.5 Eb3+Bb3:2.5', gain: 0.37 },
      { voice: 'clack', role: 'perc', notes: 'G4:.5 r:2.5 F4:2 | G4:.5 r:2.5 F4:2 | r:5', gain: 0.2 },
    ],
  },
  // El último juguete de la tienda.
  aizu: {
    tonic: 'D', mode: 'aeolian', bpm: 124, meter: '4/4',
    parts: [
      { voice: 'harmonica', role: 'lead', notes: 'F4:1 D5:.25 C5:.25 A4:1.5 D5:.5 A4:.5 | F4:1 D5:.25 C5:.25 A4:1.5 G4:.5 A4:.5 | Bb4:.5 A4:1 C5:.5 E5:1 G4:1 | F4:.5 A4:1 D4:2.5' },
      { voice: 'pizz', role: 'bass', notes: 'D3:1 A3:2 F3:1 | D3:1 A3:2 D3:1 | G3:1 C4:2 A3:1 | D3:1.5 D3+A3:2.5', gain: 0.45 },
    ],
  },
  // Te guardé una luz.
  'ginzan-onsen': {
    tonic: 'Ab', mode: 'majorPentatonic', bpm: 70, meter: 'free',
    parts: [
      { voice: 'felt', role: 'lead', notes: 'Eb5:.5 C5:.75 F5:1.75 r:.5 Eb5:.5 C5:.75 Bb4:1.25 Eb5:.75 Ab4:3' },
      { voice: 'felt', role: 'second', notes: 'Ab3+Eb4:3.5 F3+C4:2.5 Eb3+Bb3:.75 Ab3+Eb4+C5:3', gain: 0.37 },
    ],
  },
  // Hierro de la mañana.
  morioka: {
    tonic: 'Bb', mode: 'miyakoBushi', bpm: 85, meter: 'free',
    parts: [
      { voice: 'furin', role: 'lead', notes: 'Bb5:.25 F6:1.75 B5:.25 Eb6:1.75 Gb6:.25 F6:1.75 Eb6:.5 B5:.5 Bb5:3' },
      { voice: 'pad', role: 'second', notes: 'Bb3+F4:4 Eb4+Bb4:3 Bb3+F4:3', gain: 0.2 },
    ],
  },
  // Un bosque de faroles.
  akita: {
    tonic: 'B', mode: 'mixolydian', bpm: 146, meter: '5/4',
    parts: [
      { voice: 'enamel', role: 'lead', notes: 'D#5:.75 F#5:.25 G#5:.5 A5:.5 B5:1 F#5:.75 A5:.25 B5:1 | C#6:.75 B5:.25 A5:.5 C#6:.5 B5:1 E5:.75 F#5:.25 G#5:1 | A5:.75 F#5:.25 C#5:1 B4:3' },
      { voice: 'bass', role: 'bass', notes: 'B3:3 F#4:2 | A3:3 E4:2 | F#3:2 B3:3', gain: 0.36 },
      { voice: 'taiko', role: 'perc', notes: 'B3:1 B3:2 F#3:2 | B3:1 B3:2 F#3:2 | B3:1 B3:1 B3:3', gain: 0.29 },
    ],
  },
  // Huellas junto al tren.
  fukui: {
    tonic: 'Db', mode: 'minyo', bpm: 105, meter: '4/4',
    parts: [
      { voice: 'slitDrum', role: 'lead', notes: 'Db4:1.5 Fb5:.25 Db5:.25 Gb4:1.5 Ab4:.5 | Cb5:1.5 Ab5:.25 Gb5:.25 Fb5:1.5 Gb4:.5 | Ab4:1 Fb4:.5 Gb4:.5 Db4:2' },
      { voice: 'pizz', role: 'second', notes: 'Db3:2 Gb3:2 | Cb4:2 Ab3:2 | Ab3:2 Db3+Ab3:2', gain: 0.34 },
    ],
  },
  // Sombra de la parra.
  kofu: {
    tonic: 'F#', mode: 'dorian', bpm: 89, meter: '3/4',
    parts: [
      { voice: 'viola', role: 'lead', notes: 'A4:1.5 C#5:1 G#4:.5 | D#5:2 C#5:.5 A4:.5 | B4:.5 G#4:.5 E4:1 C#4:1 | F#4:3' },
      { voice: 'mandolin', role: 'second', notes: 'F#3:2 C#4:1 | B3:2 C#4:1 | E4:1 B3:2 | F#3+C#4:3', gain: 0.28 },
    ],
  },
  // Vela sobre el lago.
  otsu: {
    tonic: 'F', mode: 'mixolydian', bpm: 106, meter: '6/8',
    parts: [
      { voice: 'harp', role: 'lead', notes: 'C5:.5 F5:.5 A5:.5 C6:1 A5:.5 | Bb5:.5 G5:.5 Eb5:.5 G5:1 C5:.5 | C5:.5 F5:.5 A5:.5 D6:1 C6:.5 | Bb5:.5 A5:.5 G5:.5 A5:1 G5:.5 | F5:3' },
      { voice: 'bass', role: 'bass', notes: 'F3:3 | C4:3 | Bb3:3 | C4:3 | F3+C4:3', gain: 0.34 },
      { voice: 'glocken', role: 'colour', notes: 'r:1.5 C6:1.5 | r:1.5 C6:1.5 | r:1.5 C6:1.5 | r:1.5 C6:1.5 | F6:3', gain: 0.16 },
    ],
  },
  // La arena que canta.
  tottori: {
    tonic: 'Ab', mode: 'inSen', bpm: 71, meter: 'free',
    parts: [
      { voice: 'pipes', role: 'lead', notes: 'Eb5:1.5 A4:.75 Ab4:.25 Db5:2 Gb5:.25 Eb5:.75 A4:.5 Ab4:2.5' },
      { voice: 'pad', role: 'second', notes: 'Ab3+Eb4:2.5 Db4+Ab4:2 Eb4+Gb4:1.5 Ab3+Eb4:2.5', gain: 0.2 },
      { voice: 'wave', role: 'colour', notes: 'C4:4 C4:4.5', gain: 0.1 },
    ],
  },
  // Otra ración.
  takamatsu: {
    tonic: 'Bb', mode: 'yo', bpm: 128, meter: '4/4',
    parts: [
      { voice: 'melodica', role: 'lead', notes: 'Bb4:.25 C5:.25 Eb5:.25 C5:.25 r:.5 Bb4:.5 F5:2 | Eb5:.25 F5:.25 G5:.25 F5:.25 r:.5 C5:.5 G4:2 | F4:.25 G4:.25 C5:.5 Bb4:3' },
      { voice: 'bass', role: 'bass', notes: 'Bb3:2 F4:2 | Eb4:2 C4:2 | F3:1 Bb3:3', gain: 0.42 },
      { voice: 'clack', role: 'perc', notes: 'F4:1 F4:1 F4:1 F4:1 | F4:1 F4:1 F4:1 F4:1 | F4:1 r:3', gain: 0.12 },
    ],
  },
  // El remolino que se deshace.
  naruto: {
    tonic: 'D', mode: 'yonanukiMinor', bpm: 97, meter: '3/4',
    parts: [
      { voice: 'strings', role: 'lead', notes: 'D5:1 A4:1 F5:1 | D5:.5 Bb4:.5 E5:.5 A4:.5 D5:1 | F5:1/3 D5:1/3 A4:1/3 D5:1/3 E5:1/3 A5:1/3 Bb4:1 | D5:3' },
      { voice: 'bass', role: 'bass', notes: 'D3:3 | Bb3:3 | A3:3 | D3+A3:3', gain: 0.37 },
    ],
  },
  // La última toalla.
  matsuyama: {
    tonic: 'Eb', mode: 'major', bpm: 104, meter: '4/4',
    parts: [
      { voice: 'positive', role: 'lead', notes: 'Bb4:.5 G4:1.5 Eb5:.5 G4:1 D5:.5 | Bb4:.5 Ab4:1.5 C5:.5 F4:1 Eb4:.5 | D4:1 Bb4:.5 Eb4:2.5' },
      { voice: 'positive', role: 'second', notes: 'Eb3+Bb3:4 | F3+Ab3:4 | Bb3:1.5 Eb3+G3:2.5', gain: 0.29 },
    ],
  },
  // Una llamada desde la muralla.
  kumamoto: {
    tonic: 'B', mode: 'lydian', bpm: 125, meter: '5/4',
    parts: [
      { voice: 'horn', role: 'lead', notes: 'B4:.5 F#5:1.5 E#5:1 G#5:.5 D#5:.5 C#5:1 | F#4:.5 D#5:1.5 C#5:1 E#5:.5 B4:.5 A#4:1 | D#5:1 C#5:1 F#5:1 B4:2' },
      { voice: 'pizz', role: 'second', notes: 'B3:3 F#3:2 | C#4:3 F#3:2 | B3:1 F#4:2 B3:2', gain: 0.36 },
    ],
  },
  // Una postal sin sello.
  miyazaki: {
    tonic: 'Ab', mode: 'minyo', bpm: 138, meter: '6/8',
    parts: [
      { voice: 'mandolin', role: 'lead', notes: 'Cb5:1.5 Gb5:.25 Eb5:.25 Db5:.5 Ab4:.5 | Eb5:1.5 Gb5:.25 Ab5:.25 Cb6:.5 Gb5:.5 | Db5:1 Eb5:.5 Ab5:.5 Gb5:.5 Cb5:.5 | Ab4:.5 Db5:1 Eb5:1 Gb5:.5 | Ab5:3' },
      { voice: 'harp', role: 'second', notes: 'Ab3:1.5 Eb4:1.5 | Cb4:1.5 Eb4:1.5 | Db4:1.5 Ab3:1.5 | Db4:1.5 Eb4:1.5 | Ab3+Eb4:3', gain: 0.42 },
      { voice: 'wave', role: 'colour', notes: 'C4:3 | C4:3 | C4:3 | C4:3 | C4:3', gain: 0.1 },
    ],
  },
  // Un billete de vuelta.
  kagoshima: {
    tonic: 'F#', mode: 'mixolydian', bpm: 119, meter: '4/4', swing: SWING,
    parts: [
      { voice: 'sax', role: 'lead', notes: 'C#5:.5 F#5:.5 A#5:1 E5:.75 B4:.25 C#5:1 | D#5:1 B4:.5 G#4:.5 E5:1.5 F#4:.5 | A#4:.5 G#4:.5 B4:1 C#5:.5 E5:.5 D#5:1 | G#4:1 F#4:3' },
      { voice: 'epiano', role: 'second', notes: 'F#3+C#4:2 A#3+E4:2 | B3+F#4:2 E4+B4:2 | B3+F#4:2 C#4+E4:2 | C#4:1 F#3+C#4:3', gain: 0.3 },
    ],
  },
}

// ————————————————————————————————————————————————————————————————
// From notation to a timeline.
// ————————————————————————————————————————————————————————————————

export interface JingleNote {
  /** Semitones, 69 = A4. */
  midi: number
  freq: number
  /** Seconds from the start of the jingle, swing applied. */
  start: number
  /** Written length in seconds (what a held voice sounds for; a struck one rings by itself). */
  duration: number
  velocity: number
  /** The same two in beats, before swing — what the tests read rhythm from. */
  beat: number
  beats: number
}

export interface JinglePart {
  voice: VoiceId
  role: PartRole
  gain: number
  pan: number
  notes: JingleNote[]
  /** Length of each written bar in beats, for the metre check. */
  bars: number[]
}

export interface Jingle {
  station: string
  def: JingleDef
  parts: JinglePart[]
  /** Seconds, start to the end of the last written note. */
  duration: number
  beats: number
}

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** 'F#5' → 78. Throws on anything else: a typo in a score must fail a test, not play a wrong note. */
export function pitchToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name)
  if (!m) throw new Error(`jingles: «${name}» is not a pitch`)
  return 12 * (Number(m[3]) + 1) + PITCH_CLASS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)
}

/** 'Bb' → 10. */
export function pitchClass(name: string): number {
  return ((pitchToMidi(`${name}4`) % 12) + 12) % 12
}

export const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12)
export const midiName = (midi: number): string => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`

function parseBeats(text: string): number {
  const frac = /^(\d+)\/(\d+)$/.exec(text)
  const n = frac ? Number(frac[1]) / Number(frac[2]) : Number(text)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`jingles: «${text}» is not a length`)
  return n
}

/**
 * Where a beat lands once the off-beat quavers are pushed late. Linear inside
 * each half of the beat, so a note's end moves with the next note's start and
 * nothing overlaps or gaps.
 */
function swung(beat: number, swing: number): number {
  if (swing <= 0) return beat
  const whole = Math.floor(beat + 1e-9)
  const frac = beat - whole
  const half = 0.5 + swing
  return whole + (frac <= 0.5 ? (frac / 0.5) * half : half + ((frac - 0.5) / 0.5) * (1 - half))
}

export function compileJingle(station: string, def: JingleDef): Jingle {
  const beatSeconds = 60 / def.bpm
  const swing = def.swing ?? 0
  let totalBeats = 0
  const parts = def.parts.map((part): JinglePart => {
    const notes: JingleNote[] = []
    const bars: number[] = []
    let beat = 0
    let barStart = 0
    for (const token of part.notes.trim().split(/\s+/)) {
      if (token === '|') {
        bars.push(beat - barStart)
        barStart = beat
        continue
      }
      const fields = token.split(':')
      if (fields.length < 2 || fields.length > 3) throw new Error(`jingles: ${station}: «${token}» is not Pitch:beats`)
      const beats = parseBeats(fields[1])
      const velocity = fields[2] === undefined ? 1 : Number(fields[2])
      if (!Number.isFinite(velocity) || velocity <= 0 || velocity > 1.5) throw new Error(`jingles: ${station}: «${token}» has a bad velocity`)
      if (fields[0] !== 'r') {
        const start = swung(beat, swing) * beatSeconds
        const duration = swung(beat + beats, swing) * beatSeconds - start
        for (const name of fields[0].split('+')) {
          const midi = pitchToMidi(name)
          notes.push({ midi, freq: midiToFreq(midi), start, duration, velocity, beat, beats })
        }
      }
      beat += beats
    }
    bars.push(beat - barStart)
    totalBeats = Math.max(totalBeats, beat)
    return { voice: part.voice, role: part.role, gain: part.gain ?? ROLE_GAIN[part.role], pan: part.pan ?? ROLE_PAN[part.role], notes, bars }
  })
  return { station, def, parts, duration: totalBeats * beatSeconds, beats: totalBeats }
}

const compiled = new Map<string, Jingle>()

/** The jingle of a station, compiled on first use. `null` for an id nobody has written one for. */
export function stationJingle(stationId: string): Jingle | null {
  const cached = compiled.get(stationId)
  if (cached) return cached
  const def = Object.hasOwn(STATION_JINGLE_DEFS, stationId) ? STATION_JINGLE_DEFS[stationId] : undefined
  if (!def) return null
  const jingle = compileJingle(stationId, def)
  compiled.set(stationId, jingle)
  return jingle
}

/** The part the tune is in. Every jingle has exactly one. */
export function leadOf(jingle: Jingle): JinglePart {
  return jingle.parts.find((p) => p.role === 'lead')!
}
