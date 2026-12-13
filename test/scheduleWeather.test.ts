import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { STATIONS } from '../src/data/stations.ts'
import { Track } from '../src/game/Track.ts'
import { MAX_SPEED_KMH, SPEED_SCALE, Train, type RailCondition } from '../src/game/Train.ts'
import { DWELL_ALLOWANCE, ON_TIME_TOLERANCE, Schedule, minimumRunTime } from '../src/game/Schedule.ts'
import { DriveGuide } from '../src/game/driveGuide.ts'

const track = new Track()
const speed = MAX_SPEED_KMH * SPEED_SCALE
const dt = 1 / 60
const n = STATIONS.length
const rails = ['dry', 'wet', 'snow'] as const
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b)
function leg(target: number) {
  const from = track.markerFor((target + n - 1) % n)
  return ((1 + track.markerFor(target).tFraction - from.tFraction) % 1) * track.getLength()
}

// Real physics, a full-power start and half a second to react to the guide.
// Use the entire leg on the hills too, so both uphill starts and downhill
// braking are reflected in the time taken.
function drive(target: number, rail: RailCondition) {
  const train = new Train(track)
  const guide = new DriveGuide(track, dt)
  if (target !== 1) train.jumpToApproach(target, leg(target))
  train.setRailCondition(rail)
  train.setNotch(5)
  let brake = 0
  let response = -1
  let frame = 0
  for (; frame < 60 * 140 && !train.lastStopResult; ++frame) {
    train.update(dt)
    if (brake === 0) {
      const cue = guide.cue(train, 'idle')
      if (typeof cue === 'number') {
        brake = cue
        response = frame + 30
      }
    }
    if (frame === response) train.setNotch(brake)
  }
  assert.equal(train.state, 'stopped', STATIONS[target].id + ' on ' + rail)
  return frame * dt
}

test('Tokyo, Kiyomizu, Shirakawa-go and the whole ring are reachable on Normal in every condition', () => {
  const strictMeans: number[] = []
  for (const rail of rails) {
    const normal = new Schedule(track, speed)
    const strict = new Schedule(track, speed, 'strict')
    normal.setRailCondition(rail)
    strict.setRailCondition(rail)
    let total = 0
    for (let target = 0; target < n; ++target) {
      const elapsed = drive(target, rail)
      for (const schedule of [normal, strict]) {
        schedule.reset(target)
        near(schedule.delay(), 0)
        schedule.update(elapsed, false, 0)
      }
      const delay = normal.arrive(target)
      if (rail === 'dry') near(elapsed - delay, minimumRunTime(leg(target), speed) * 1.04)
      assert.ok(delay <= ON_TIME_TOLERANCE && delay > -10, STATIONS[target].id + ' on ' + rail + ': ' + delay)
      total += strict.arrive(target)
    }
    strictMeans.push(total / n)
  }
  for (const mean of strictMeans) assert.ok(Math.abs(mean - strictMeans[0]) < 0.4, 'Strict mean delay ' + mean)
})

test('rain arriving during a Tokyo B5 stop cannot make the player miss Yokohama', () => {
  const control = new Train(track)
  const train = new Train(track)
  for (const tr of [control, train]) tr.setNotch(5)
  for (let f = 0; f < 60 * 60 && !train.lastStopResult; f++) {
    if (f === 20.5 * 60) for (const tr of [control, train]) tr.setNotch(-5)
    if (f === 23 * 60) {
      assert.equal(train.setRailCondition('wet'), false)
      assert.equal(train.railCondition, 'dry')
    }
    train.update(dt)
    control.update(dt)
  }
  assert.equal(train.state, 'stopped')
  assert.deepEqual(train.lastStopResult, control.lastStopResult)
  assert.equal(train.setRailCondition('wet', true), true)
  assert.equal(train.railCondition, 'wet')
  train.jumpToApproach(2)
  train.speedKmh = 45
  assert.equal(train.setRailCondition('snow'), false)
  assert.equal(train.setRailCondition('snow', true), true, 'a skipped platform still starts a fresh leg')
})

test('changing grip preserves the delay through a jump, a level change and a lap boundary', () => {
  const schedule = new Schedule(track, speed)
  schedule.update(180, false, 0)
  schedule.resync(0, 300)
  near(schedule.delay(), 0)
  schedule.update(26, false, 150)
  const delay = schedule.delay()
  for (const rail of [...rails, ...rails]) {
    schedule.setRailCondition(rail)
    near(schedule.delay(), delay)
  }
  schedule.setLevel('strict', track, speed)
  near(schedule.delay(), delay)
  schedule.update(25, false, 0)
  const arrival = schedule.arrive(0, 17.6)
  schedule.update(19, true, 0)
  schedule.setRailCondition('wet')
  near(schedule.delay(), arrival)
  schedule.depart(1)
  near(schedule.delay(), arrival)
  schedule.setRailCondition('dry')
  schedule.update(minimumRunTime(leg(1), speed) * 0.94, false, 0)
  near(schedule.arrive(1), arrival)
})

test('a changing railhead carries delay across two laps and a missed Tokyo stop', () => {
  const schedule = new Schedule(track, speed)
  const expected = new Schedule(track, speed)
  let delay = 4
  schedule.update(delay, false, leg(1))
  for (let i = 1; i <= 2 * n + 1; i++) {
    const target = i % n
    const rail = rails[i % rails.length]
    schedule.setRailCondition(rail)
    near(schedule.delay(), delay)
    // An isolated trip reveals the booked time by looking at the delay on
    // reaching the marker without advancing the clock.
    expected.setRailCondition(rail)
    expected.reset(target)
    expected.update(0, false, 0)
    schedule.update(-expected.delay(), false, 0)
    near(schedule.delay(), delay)
    if (i === n) {
      delay -= DWELL_ALLOWANCE
    } else {
      near(schedule.arrive(target, 17.6), delay)
      schedule.update(20, true, 0)
    }
    schedule.depart((target + 1) % n)
    near(schedule.delay(), delay)
  }
})

test('busy platforms absorb only the time actually used, including door closing', () => {
  for (const [boarding, dwell, cost] of [
    [5.5, 14, 2], [17.6, 19, 0], [17.6, 20, 0], [17.6, 23, 3], [17.6, 9, 9 - DWELL_ALLOWANCE],
  ]) {
    const schedule = new Schedule(track, speed)
    schedule.update(minimumRunTime(leg(1), speed) * 1.04, false, 0)
    near(schedule.arrive(1, boarding), 0)
    schedule.update(dwell, true, 0)
    near(schedule.delay(), Math.max(0, cost))
    schedule.depart(2)
    near(schedule.delay(), cost)
    schedule.update(minimumRunTime(leg(2), speed) * 1.04, false, 0)
    near(schedule.arrive(2), cost)
  }
  const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  assert.match(game, /this\.schedule\.arrive\(idx, this\.train\.boardingSeconds\)/)
})
