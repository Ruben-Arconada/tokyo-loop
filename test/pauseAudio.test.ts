import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { melodyStartsAfterChime, type DoorMelodyMoment } from '../src/game/pauseAudio.ts'

// ————————————————————————————————————————————————————————————————
// The two calls Game makes to the audio around a pause. The engine side —
// a loop asked for under the menu or behind a hidden page waits and plays on
// return; updateAmbient lifts a pause — is pinned in audioEngine.test.ts.
// These pin Game's half: what it asks for, and when.
// ————————————————————————————————————————————————————————————————

const STATION = 7
const open: DoorMelodyMoment = { fatal: false, running: true, hidden: false, doors: 'doors_open', target: STATION }

test('the melody still starts when the menu opened during the door chime', () => {
  // Paused (or the station sheet opened) inside the ~0.64 s of the chime:
  // the timer used to drop the request, and that whole stop went without
  // its 発車メロディ. The engine parks it until the menu closes.
  assert.equal(melodyStartsAfterChime(STATION, { ...open, running: false }), true)
})

test('the melody still starts when the page went to the background during the chime', () => {
  // Same, for a locked phone or a switched app: the engine parks a loop
  // behind a hidden page and plays it once on return.
  assert.equal(melodyStartsAfterChime(STATION, { ...open, running: false, hidden: true }), true)
})

test('GUARD: only these doors, still open, start it', () => {
  assert.equal(melodyStartsAfterChime(STATION, open), true)
  assert.equal(melodyStartsAfterChime(STATION, { ...open, doors: 'doors_closing' }), false)
  assert.equal(melodyStartsAfterChime(STATION, { ...open, doors: 'running' }), false)
  assert.equal(melodyStartsAfterChime(STATION, { ...open, target: STATION + 1 }), false)
})

test('GUARD: nothing starts after the loop failed', () => {
  // failLoop stops the loop (running false, which the old guard read) and
  // mutes the context, and nobody will ever close these doors: a loop asked
  // for now would re-arm its retry timer for the rest of the page.
  assert.equal(melodyStartsAfterChime(STATION, { ...open, fatal: true, running: false }), false)
})

// frameDrivesAmbient() has no test of its own here on purpose: alone it is an
// identity, and pinning `f(false) === false` would pass with the guard gone
// from Game. What it protects — a pause taken inside a frame, and the rest of
// that frame — is played against the real engine in audioEngine.test.ts
// ('pause: the frame that paused from inside itself…').

// Game cannot be built under node (WebGL), so that it USES the two decisions
// is read off its source: without this, putting `!this.running ||` back into
// the timer, or dropping the guard from step(), leaves every test green.
test('Game.ts: the melody timer and the ambient update go through these decisions', () => {
  const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  const start = game.indexOf('this.melodyStartTimer = window.setTimeout(')
  const play = game.indexOf('this.startStationMelody(STATIONS[idx].placeId)', start)
  assert.ok(start >= 0 && play > start, 'the timer must play the melody of the named place')
  const timer = game.slice(start, play)
  assert.match(timer, /if \(!melodyStartsAfterChime\(idx, moment\)\) return/)
  // No second opinion in the timer: the old guard asked these two itself.
  assert.ok(!/if \([^)]*(this\.running|document\.hidden)/.test(timer), 'the timer decides on its own again')
  // One ambient update in the whole file, and it is behind the frame's own check.
  assert.equal(game.split('audio.updateAmbient(').length - 1, 1)
  assert.match(game, /if \(frameDrivesAmbient\(this\.running\)\) \{\s*perfPhase\('f:audio', \(\) => audio\.updateAmbient\(/)
})
