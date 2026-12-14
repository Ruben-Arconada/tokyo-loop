import { markNote, outsideMetres, type MarkNote } from '../src/ui/markNote.ts'
import { APPROACH_BOARD_UNITS } from '../src/game/approachCard.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Train, type RailCondition } from '../src/game/Train.ts'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { DriveGuide } from '../src/game/driveGuide.ts'
import { DriveCoach } from '../src/ui/driveCoach.ts'
import { scoreChange } from '../src/ui/scoreChange.ts'
import { setLocale } from '../src/i18n/index.ts'

const track = new Track()
const dt = 1 / 60

// The second run has the same inputs and no guide. A forecast must never
// change either the real trajectory or the frame the game scores the stop.
function follow(rail: RailCondition, reactionFrames: number, jump?: number) {
  const guide = new DriveGuide(track, dt)
  const real = new Train(track)
  const control = new Train(track)
  for (const train of [real, control]) {
    if (jump !== undefined) train.jumpToApproach(jump)
    train.railCondition = rail
    train.setNotch(5)
  }
  let first = 0
  let response = -1
  for (let frame = 0; frame < 60 * 90 && !real.lastStopResult; ++frame) {
    real.update(dt)
    control.update(dt)
    if (real.lastStopResult) break
    const cue = guide.cue(real, 'idle')
    if (!first && typeof cue === 'number') {
      first = cue
      response = frame + reactionFrames
    }
    if (response === frame) {
      real.setNotch(first)
      control.setNotch(first)
    }
  }
  const route = STATIONS[jump ?? 1].id
  assert.equal(real.state, 'stopped', `${route} on ${rail}, ${reactionFrames} reaction frames`)
  assert.equal(control.progressFraction, real.progressFraction)
  assert.deepEqual(control.lastStopResult, real.lastStopResult)
  return first
}

test('Tokyo → Yokohama: full power and a short delay before acting on the prompt', () => {
  for (const reaction of [0, 30, 45]) {
    assert.equal(follow('dry', reaction), -5)
    assert.equal(follow('wet', reaction), -4)
    assert.equal(follow('snow', reaction), -3)
  }
})

test('replay on the hills: train follows the real grade, including the descent to Shirakawa-go', () => {
  for (const station of ['kiyomizu', 'shirakawa-go', 'otaru']) {
    const idx = STATIONS.findIndex(s => s.id === station)
    for (const rail of ['dry', 'wet', 'snow'] as const) follow(rail, 30, idx)
  }
})

test('a change in grip is noticed even before the next distance sample, without driving the lever', () => {
  const train = new Train(track)
  const guide = new DriveGuide(track, dt)
  train.jumpToApproach(1, 200)
  train.speedKmh = 55
  assert.equal(guide.cue(train, 'idle'), null)
  train.railCondition = 'wet'
  assert.equal(guide.cue(train, 'idle'), -4)
  train.railCondition = 'snow'
  assert.equal(guide.cue(train, 'idle'), -8)
  assert.equal(train.notch, 0)
  assert.equal(train.speedKmh, 55)
  train.setNotch(-8)
  assert.equal(guide.cue(train, 'idle'), null)
})

test('the guide asks to close only when boarding is complete and recovers from stopping short', () => {
  const train = new Train(track)
  const guide = new DriveGuide(track, dt)
  assert.equal(guide.cue(train, 'idle'), 'start')
  train.announcedArriving = true
  assert.equal(guide.cue(train, 'idle'), 'creep')
  assert.equal(guide.cue(train, 'can-open'), 'open')
  assert.equal(guide.cue(train, 'boarding'), 'wait')
  assert.equal(guide.cue(train, 'can-close'), 'close')
  assert.equal(guide.cue(train, 'closing'), null)
})

test('a first run is remembered, can be replayed and changes language in place', (t) => {
  const prefs = new Map<string, string>()
  const lines: HTMLDivElement[] = []
  const mount = { appendChild: (line: HTMLDivElement) => lines.push(line) } as unknown as HTMLElement
  const doc = { documentElement: {}, createElement: () => ({ dataset: {}, setAttribute() {} }) }
  const store = { getItem: (k: string) => prefs.get(k) ?? null, setItem: (k: string, v: string) => prefs.set(k, v) }
  for (const [key, value] of Object.entries({ document: doc, localStorage: store })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => previous ? void Object.defineProperty(globalThis, key, previous) : void Reflect.deleteProperty(globalThis, key))
  }
  const train = new Train(track)
  const cards: (number | null)[] = []
  const init = () => new DriveCoach(mount, track, dt, false, speed => cards.push(speed))
  assert.equal(new DriveCoach(mount, track, dt, true).active, false)
  init().finish(false) // a probe cancels the lesson without consuming it
  const coach = init()
  assert.equal(coach.active, true)
  const line = lines.at(-1)!
  setLocale('es')
  coach.update(train, 'idle')
  assert.equal(line.textContent, 'Sube la palanca')
  train.jumpToApproach(1, 200)
  train.speedKmh = 65
  coach.update(train, 'idle')
  assert.match(line.textContent ?? '', /B5/)
  coach.update(train, 'idle', true)
  assert.equal(line.hidden, true)
  assert.equal(line.textContent, '')
  coach.update(train, 'idle', true)
  assert.deepEqual(cards, [40])
  coach.update(train, 'idle', false)
  assert.deepEqual(cards, [40])
  for (const locale of ['es', 'ja', 'en'] as const) {
    setLocale(locale)
    assert.match(line.textContent ?? '', /B5/)
    assert.doesNotMatch(line.textContent ?? '', /[{}]/)
  }
  coach.finish()
  assert.equal(line.hidden, true)
  assert.deepEqual(cards, [40, null])
  assert.equal(prefs.get('yamanote-mark-lesson-v1'), '1')
  // An upgrade gets the new slip once even with the original tutorial complete.
  prefs.delete('yamanote-mark-lesson-v1')
  const upgraded = init()
  assert.equal(upgraded.active, false)
  cards.length = 0
  upgraded.update(train, 'idle', false)
  assert.deepEqual(cards, [40])
  upgraded.update(train, 'idle', true)
  upgraded.update(train, 'can-open', true)
  assert.deepEqual(cards.slice(), [40, null])
  upgraded.finish()
  assert.equal(prefs.get('yamanote-mark-lesson-v1'), '1')
  const again = init()
  assert.equal(again.active, false)
  again.update(train, 'idle', true)
  assert.equal(cards.length, 2)
  again.replay()
  train.jumpToApproach(10, 300)
  train.railCondition = 'snow'
  again.update(train, 'idle', true)
  assert.equal(cards.at(-1), 22)
  again.update(train, 'boarding', true)
  assert.equal(cards.at(-1), null)
  assert.equal(lines.at(-1)!.textContent, 'Wait for boarding')
})

const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
test('the sky card is a later boarding hint, never a timer while driving', () => {
  assert.doesNotMatch(game, /atmoTipTimer/)
  const open = game.slice(game.indexOf('private handleDoorsOpen('), game.indexOf('private startStationMelody('))
  assert.match(open, /!this\.coach\.active.*!this\.probe.*!this\.ui\.hasHint/)
  assert.match(open, /!this\.driverWindow/)
  assert.match(open, /this\.ui\.showHint\(t\('hint.atmo.title'\)/)
  assert.match(game, /onBoardingComplete: \(\) => \{\s*this\.closeAtmoTip/)
  assert.match(game, /onInstructor: enabled => \{\s*this\.closeAtmoTip/)
})

test('score lines show what the player really gained or lost, including the floor at zero', () => {
  assert.equal(scoreChange(40), '  +40')
  assert.equal(scoreChange(0), '')
  assert.equal(scoreChange(Math.max(0, 10 - 60) - 10), '  −10')
  assert.match(game, /showPunctualityToast\(delay, this\.score - beforeTime\)/)
  assert.match(game, /showTransferToast\(.*this\.score - beforeTransfer\)/)
  assert.match(game, /showSkipToast\(.*this\.score - beforeSkip\)/)
})

test('pencilled distances narrow at 30 m and 10 m, with a sign beyond the mark', () => {
  assert.equal(markNote(105), 'find')
  assert.equal(outsideMetres(251), null)
  assert.equal(outsideMetres(250), 250)
  assert.equal(outsideMetres(126), 125)
  assert.equal(outsideMetres(19), markNote(19))
  assert.equal(outsideMetres(-4.3), -4)
  assert.equal(markNote(100), 100)
  assert.equal(markNote(62), 60)
  assert.equal(markNote(30), 30)
  assert.equal(markNote(18.6), 18)
  assert.equal(markNote(9.2), 9)
  assert.equal(markNote(.1), 0)
  assert.equal(markNote(-.2), 0)
  assert.equal(markNote(-2.2), -2)
  let last = 100
  for (let i = 1000; i >= -260; --i) {
    const n = markNote(i / 10)
    assert.ok(typeof n === 'number' && n <= last && Math.abs(i / 10 - n) <= 2.5)
    last = n
  }
})

test('both panels keep pencilled metres across panel changes and clear them after a skip', t => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const fake = { createElement: () => ({ dataset: {}, setAttribute() {} }) }
  Object.defineProperty(globalThis, 'document', { value: fake, configurable: true })
  t.after(() => prev ? void Object.defineProperty(globalThis, 'document', prev) : void Reflect.deleteProperty(globalThis, 'document'))
  const mount = { appendChild() {} } as unknown as HTMLElement
  const train = new Train(track)
  train.measureApproach(APPROACH_BOARD_UNITS)
  train.jumpToApproach(1, APPROACH_BOARD_UNITS + 0.1)
  train.speedKmh = 45
  const notes: (MarkNote | null)[] = []
  const coach = new DriveCoach(mount, track, dt, true, (_, note) => notes.push(note ?? null))
  coach.update(train, 'idle', false)
  assert.equal(notes.length, 0)
  coach.replay()
  coach.update(train, 'idle', false)
  train.update(dt)
  coach.update(train, 'idle', false)
  coach.update(train, 'idle', true)
  assert.deepEqual(notes.slice(), [null, 'find'])
  for (let i = 0; i < 1800 && train.targetStationIndex === 1 && train.signedDistanceToMark > -3; ++i) {
    train.update(dt)
    coach.update(train, 'idle', i % 2 === 0)
  }
  assert.ok(notes.includes(100) && notes.includes(30) && notes.includes(1))
  assert.equal(notes.at(-1), -3)
  assert.equal(train.distanceToTarget, 0)
  assert.ok(notes.length < 60)
  for (let i = 0; i < 500 && train.targetStationIndex === 1; i++) train.update(dt)
  coach.update(train, 'idle', false)
  assert.equal(train.targetStationIndex, 2)
  assert.equal(notes.at(-1), null)
  coach.finish(false)
})
