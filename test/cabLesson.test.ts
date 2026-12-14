import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { APPROACH_BOARD_UNITS as board } from '../src/game/approachCard.ts'
import { lessonCue } from '../src/ui/cabLesson.ts'
import { DriveCoach } from '../src/ui/driveCoach.ts'

const sign = (at: number) => ({ at, centre: new Vector3() })
const signs = { far: sign(board + 400), prepare: sign(board + 150), hundred: sign(board) }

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

test('returning drivers choose once, keep the guide through doors and can opt out across restarts', t => {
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
  const mount = { appendChild() {} } as unknown as HTMLElement
  const init = (canonical = false) => new DriveCoach(mount, track, 1 / 60, canonical, () => {})
  const coach = init()
  assert.equal(coach.shouldAsk, true)
  assert.equal(coach.active, false)
  coach.chooseInstructor(true)
  coach.update(train, 'idle', true)
  assert.ok(coach.referenceKmh)
  coach.update(train, 'boarding', true)
  assert.equal(coach.referenceKmh, null)
  coach.finish()
  assert.equal(coach.active, true)
  train.jumpToApproach(2, 310)
  coach.update(train, 'idle', true)
  assert.ok(coach.referenceKmh)
  const next = init()
  assert.equal(next.shouldAsk, false)
  assert.equal(next.instructor, true)
  assert.equal(next.active, true)
  assert.equal(init(true).instructor, false)
  next.update(train, 'idle', false)
  assert.equal(next.active, false)
  next.replay()
  next.update(train, 'idle', false)
  assert.equal(next.active, true)
  next.finish()
  assert.equal(next.active, false)
  next.update(train, 'idle', true)
  assert.equal(next.active, true)
  next.chooseInstructor(false)
  assert.equal(next.active, false)
  assert.equal(init().active, false)
  assert.equal(init().shouldAsk, false)
  next.update(train, 'idle', false)
  next.replay()
  next.update(train, 'idle', true)
  assert.equal(next.active, false)
  assert.equal(prefs.get('yamanote-mark-lesson-v1'), '1')
})
