import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { APPROACH_BOARD_UNITS as board } from '../src/game/approachCard.ts'
import { CabLesson, lessonCue } from '../src/ui/cabLesson.ts'
import { DriveCoach, passengerCue, type LessonTransfer } from '../src/ui/driveCoach.ts'
import { pauseHold } from '../src/ui/pauseHold.ts'

const sign = (at: number) => ({ at, centre: new Vector3() })
const signs = { far: sign(board + 400), prepare: sign(board + 150), hundred: sign(board) }

test('exterior teaching follows the signs without projecting a mark on the outside lens', () => {
  const cab = Object.create(CabLesson.prototype)
  const captions: unknown[] = []
  Object.assign(cab, {
    station: 1, rail: 'dry', departing: true, finalSpeed: 21, cue: 'speed', speed: 40,
    signs: { ...signs, thirty: { lateral: 3 }, mark: { side: -1 } },
    cab: { setSpeedReference(value: number | null) { assert.equal(value, null) } },
    paint() { captions.push(this.cue) },
  })
  const cueAt = (signedDistanceToMark: number, speedKmh = 34, notch = 0) =>
    cab.update({ signedDistanceToMark, speedKmh, notch, targetStationIndex: 1, railCondition: 'dry' },
      null, null, 40, false)
  assert.equal(cueAt(700, 8), null)
  assert.equal(cueAt(700, 10), 'speed')
  assert.equal(cab.outsideReference, null)
  assert.equal(cueAt(90), 'right')
  assert.equal(cab.outsideReference, 21)
  assert.equal(cueAt(16), 'left')
  assert.equal(cab.outsideReference, null)
  assert.equal(cueAt(-2), null)
  assert.equal(cueAt(20, 24, -8), null)
  assert.equal(cueAt(20, 0), null)
  assert.ok(captions.length > 0 && captions.every(c => c === null))
})

test('switching panels at the 30 m cue retains the speed without contradicting a live notch', () => {
  const cab = Object.create(CabLesson.prototype)
  const caption = { textContent: '' }
  Object.assign(cab, {
    station: 1, rail: 'dry', departing: false, finalSpeed: 21, cue: null, speed: 40,
    signs: { ...signs, thirty: { lateral: 3 } }, root: { dataset: {} }, caption,
    cab: { setSpeedReference() {} }, circle: () => true, ring: { style: {} },
  })
  const train = { signedDistanceToMark: 57, speedKmh: 38, notch: 0, targetStationIndex: 1, railCondition: 'dry' }
  for (const desk of [true, false, true]) {
    assert.equal(cab.update(train, null, null, 40, true, desk), 'right')
    assert.match(caption.textContent, /30\u00a0m.*21\u00a0km\/h/)
    assert.equal(caption.textContent.includes('B3'), desk)
  }
  train.notch = -8
  assert.equal(cab.update(train, null, null, 40, true, false), null)
  assert.equal(caption.textContent, '')
})

test('the speed index follows each board and points to zero for the final alignment, in both panels', () => {
  for (const desk of [true, false]) {
    const lesson = Object.create(CabLesson.prototype)
    let target: number | null = null
    Object.assign(lesson, {
      station: 1, rail: 'dry', departing: false, finalSpeed: 21, cue: null, speed: 40,
      signs: { ...signs, thirty: { lateral: 3 }, mark: { side: -1 } },
      root: { dataset: {} }, caption: {}, circle: () => true, ring: { style: {} },
      cab: { setSpeedReference(value: number | null) { target = value } },
    })
    const step = (d: number, ref: number | null = 40, inside = true, notch = 0, speedKmh = 34) => {
      lesson.update({ signedDistanceToMark: d, speedKmh, notch, targetStationIndex: 1, railCondition: 'dry' },
        null, null, ref, inside, desk)
      return target
    }
    assert.equal(step(board + 410), null)
    assert.equal(step(board + 165), 40)
    assert.equal(step(board + 43), 40)
    assert.equal(step(board + 40, 35), 35)
    assert.equal(step(board + 36, null), null)
    assert.equal(step(100), 21)
    assert.equal(step(80, 40, false), null)
    assert.equal(step(70), 21)
    assert.equal(step(55, 40, true, -8), null)
    assert.equal(step(30.1), 21)
    assert.equal(step(30), 0)
    assert.equal(step(-1.5), 0)
    assert.equal(step(-1.5, 40, true, -4, 0), null)
  }
})

test('the instructor points once at a time from the first pull to the diamond', () => {
  const approach = (d: number) => lessonCue(d, 40, signs, false)
  assert.equal(lessonCue(700, 10, signs, true), 'speed')
  assert.equal(lessonCue(700, 10, signs, false), null)
  assert.equal(approach(board + 440), 'far')
  assert.equal(approach(board + 165), 'prepare')
  assert.equal(approach(board + 128), 'target')
  assert.equal(approach(board + 80), 'hundred')
  assert.equal(approach(board), null)
  assert.equal(approach(101), null)
  assert.equal(approach(100), 'thirty')
  assert.equal(approach(30.1), 'thirty')
  assert.equal(approach(30), 'align')
  assert.equal(approach(0), 'align')
  assert.equal(approach(-2), 'beyond')
  assert.equal(lessonCue(-2, 0, signs, false), null)
})

test('short lines omit distant plates and crossings move the pointing window', () => {
  assert.equal(lessonCue(395, .1, signs, true), null)
  assert.equal(lessonCue(380, 14, signs, true), 'speed')
  assert.equal(lessonCue(370, 20, signs, true), 'prepare')
  assert.equal(lessonCue(board + 20, 12, signs, true), 'hundred')
  assert.equal(lessonCue(board + 430, 50, {}, false), null)
  assert.equal(lessonCue(board + 176, 50, {}, false), null)
  assert.equal(lessonCue(board + 40, 35, {}, false), 'target')
  const shifted = { hundred: sign(board + 18) }
  assert.equal(lessonCue(board + 118, 45, shifted, false), 'hundred')
  assert.equal(lessonCue(board + 10, 45, shifted, false), 'target')
})

test('only actual alighting or boarding at open doors is announced, then the guide waits for clearance', () => {
  const transfer: LessonTransfer = { phase: 'waiting', alighted: 0, boarded: 0, alightLeft: 2, boardLeft: 3 }
  assert.equal(passengerCue(transfer, 0), 'opening')
  transfer.phase = 'alighting'
  assert.equal(passengerCue(transfer, .59), 'opening')
  assert.equal(passengerCue(transfer, .6), 'alighting')
  transfer.alightLeft = 0
  transfer.phase = 'boarding'
  assert.equal(passengerCue(transfer, 1), 'boarding')
  transfer.boardLeft = 0
  assert.equal(passengerCue(transfer, 1), 'clear')
  transfer.phase = 'done'
  assert.equal(passengerCue(transfer, 1), 'clear')
})

test('the three-stop question holds the simulation until answered, even through a second pause', () => {
  assert.equal(pauseHold(false, false, false, false, true), true)
  assert.equal(pauseHold(true, true, false, false, true), null)
  assert.equal(pauseHold(true, true, false, false, false), null)
  assert.equal(pauseHold(true, false, false, false, false), false)
})

function setupLesson(t: TestContext) {
  const prefs = new Map([['yamanote-drive-coach', '1'], ['yamanote-mark-lesson-v1', '1']])
  const store = { getItem: (k: string) => prefs.get(k) ?? null, setItem: (k: string, v: string) => prefs.set(k, v) }
  const doc = { documentElement: {}, createElement: () => ({ dataset: {}, setAttribute() {} }) }
  for (const [key, value] of Object.entries({ document: doc, localStorage: store })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => old ? void Object.defineProperty(globalThis, key, old) : void Reflect.deleteProperty(globalThis, key))
  }
  const track = new Track()
  const train = new Train(track)
  const lines: HTMLDivElement[] = []
  const mount = { appendChild: (line: HTMLDivElement) => lines.push(line) } as unknown as HTMLElement
  const init = (canonical = false) => new DriveCoach(mount, track, 1 / 60, canonical, () => {})
  return { prefs, train, init, lines }
}

test('one three-stop lesson survives changing panels, restarting and opting in for another three', t => {
  const { prefs, train, init } = setupLesson(t)
  prefs.set('yamanote-instruments-v1', 'full')
  const coach = init()
  assert.equal(coach.shouldAsk, true)
  assert.equal(coach.active, false)
  coach.chooseInstructor(true)
  coach.update(train, 'idle', false)
  assert.ok(coach.referenceKmh)
  coach.update(train, 'boarding', false)
  assert.equal(coach.referenceKmh, null)
  coach.finish()
  assert.equal(coach.active, true)
  assert.equal(coach.completedStop(), false)
  train.jumpToApproach(2, 310)
  coach.update(train, 'idle', true)
  assert.ok(coach.referenceKmh)
  coach.finish()
  assert.equal(coach.completedStop(), false)
  const next = init()
  assert.equal(next.shouldAsk, false)
  assert.equal(next.instructor, true)
  assert.equal(next.active, true)
  assert.equal(init(true).instructor, false)
  next.update(train, 'idle', false)
  assert.ok(next.referenceKmh)
  next.finish()
  assert.equal(next.active, true)
  assert.equal(next.completedStop(), true)
  next.chooseInstructor(true)
  for (const review of [false, false, true]) {
    next.update(train, 'idle', false)
    next.finish()
    assert.equal(next.completedStop(), review)
  }
  next.chooseInstructor(false)
  assert.equal(next.active, false)
  assert.equal(next.completedStop(), false)
  assert.equal(init().active, false)
  assert.equal(init().shouldAsk, false)
  next.update(train, 'idle', false)
  next.update(train, 'idle', true)
  assert.equal(next.active, false)
  assert.equal(next.referenceKmh, null)
  assert.equal(prefs.get('yamanote-instruments-v1'), 'full')
  assert.equal(prefs.get('yamanote-mark-lesson-v1'), '1')
})

test('full instruments add the live notch to the board reference and yield to an emergency', t => {
  const { train, init, lines } = setupLesson(t)
  const coach = init()
  const line = lines[0]
  coach.chooseInstructor(true)
  train.jumpToApproach(1, 200)
  train.speedKmh = 65
  for (const analog of [false, true, false]) {
    coach.update(train, 'idle', analog)
    assert.equal(coach.referenceKmh, 40)
    assert.equal(line.hidden, analog)
    if (!analog) assert.match(line.textContent!, /B5/)
    assert.equal(train.notch, 0)
    assert.equal(train.speedKmh, 65)
  }
  train.setNotch(-8)
  coach.update(train, 'idle', false)
  assert.equal(line.hidden, true)
  assert.equal(line.dataset.cue, undefined)
  train.setNotch(0)
  coach.update(train, 'idle', false)
  assert.match(line.textContent!, /B5/)
  coach.chooseInstructor(false)
  coach.update(train, 'idle', false)
  assert.equal(line.hidden, true)
  assert.equal(coach.referenceKmh, null)
})

test('changing instruments during a transfer keeps the same counts, closing advice and opt-out', t => {
  const { train, init, lines } = setupLesson(t)
  const coach = init()
  const line = lines[0]
  coach.chooseInstructor(true)
  const flow: LessonTransfer = { phase: 'alighting', alighted: 1, boarded: 0, alightLeft: 1, boardLeft: 3 }
  coach.update(train, 'boarding', false, flow)
  assert.equal(line.dataset.cue, 'opening')
  train.doorsOpenAmount = 1
  for (const analog of [false, true, false]) {
    coach.update(train, 'boarding', analog, flow)
    assert.equal(line.dataset.cue, 'alighting')
    assert.equal(line.dataset.flow, '↓ 1   ↑ 0')
  }
  Object.assign(flow, { phase: 'boarding', alighted: 2, alightLeft: 0, boarded: 2, boardLeft: 1 })
  coach.update(train, 'boarding', false, flow)
  assert.equal(line.dataset.cue, 'boarding')
  assert.equal(line.dataset.flow, '↓ 2   ↑ 2')
  Object.assign(flow, { phase: 'done', boarded: 3, boardLeft: 0 })
  coach.update(train, 'boarding', false, flow)
  assert.equal(line.dataset.cue, 'clear')
  coach.update(train, 'can-close', false, flow)
  assert.equal(line.dataset.cue, 'close')
  assert.equal(line.dataset.flow, '↓ 2   ↑ 3')
  coach.chooseInstructor(false)
  coach.update(train, 'can-close', true, flow)
  assert.equal(line.hidden, true)
  assert.equal(line.dataset.flow, undefined)
  coach.chooseInstructor(true)
  coach.update(train, 'can-close', false, flow)
  assert.equal(line.dataset.flow, '↓ 2   ↑ 3')
  coach.finish()
  coach.update(train, 'closing', false)
  assert.equal(line.hidden, true)
  assert.equal(line.dataset.flow, undefined)
})
