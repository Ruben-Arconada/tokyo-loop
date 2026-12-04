import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { JINGLE_VOICES, VOICE_IDS, voiceSpec } from '../src/audio/jingleVoices.ts'
import { STATION_JINGLE_DEFS, leadOf, stationJingle } from '../src/data/jingles.ts'
import { STATIONS } from '../src/data/stations.ts'

// ————————————————————————————————————————————————————————————————
// How loud the jingles are.
//
// Loudness is the one property of a jingle that nothing in this repository
// can check by reading notes: it comes out of oscillators, filters and thirty
// nine trims, and nobody in the pipeline can listen. So it is MEASURED —
// scripts/audio/measure-jingles.mjs renders every jingle in a muted headless
// browser with the game's own synth and writes what it finds to
// docs/rc/rc-0.2.4/jingles-render.json — and this test reads that file.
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
const REPORT = 'docs/rc/rc-0.2.4/jingles-render.json'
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

test('the measurements are of this code: every recipe, level and score is the one that was rendered', () => {
  assert.equal(report.measured, fnv(JSON.stringify(JINGLE_VOICES) + JSON.stringify(STATION_JINGLE_DEFS)), `the voices or the scores changed since the jingles were last measured — ${HOW}`)
  for (const v of report.voices) assert.equal(voiceSpec(v.voice as (typeof VOICE_IDS)[number]).level, v.level, v.voice)
})

test('every station was measured, at the level the game plays it', () => {
  assert.deepEqual(
    report.jingles.map((r) => r.station),
    STATIONS.map((s) => s.id),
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

test('no station is louder than its neighbour: all thirty within the window around the published melody', () => {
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
