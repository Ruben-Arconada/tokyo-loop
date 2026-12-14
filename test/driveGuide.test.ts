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
  assert.deepEqual(cards, [40, null])
  for (const locale of ['es', 'ja', 'en'] as const) {
    setLocale(locale)
    assert.match(line.textContent ?? '', /B5/)
    assert.doesNotMatch(line.textContent ?? '', /[{}]/)
  }
  coach.finish()
  assert.equal(line.hidden, true)
  const again = init()
  assert.equal(again.active, false)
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
  assert.match(open, /this\.ui\.showHint\(t\('hint.atmo.title'\)/)
  assert.match(game, /onBoardingComplete: \(\) => \{\s*this\.closeAtmoTip/)
  assert.match(game, /onReplayCoach: \(\) => \{\s*this\.closeAtmoTip/)
})

test('score lines show what the player really gained or lost, including the floor at zero', () => {
  assert.equal(scoreChange(40), '  +40')
  assert.equal(scoreChange(0), '')
  assert.equal(scoreChange(Math.max(0, 10 - 60) - 10), '  −10')
  assert.match(game, /showPunctualityToast\(delay, this\.score - beforeTime\)/)
  assert.match(game, /showTransferToast\(.*this\.score - beforeTransfer\)/)
  assert.match(game, /showSkipToast\(.*this\.score - beforeSkip\)/)
})
