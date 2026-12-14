import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { CHECK_ROUTE, CHECK_SPEED, frameSummary, RideCheck } from '../src/game/rideCheck.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'
import { PassingLine, PassingService } from '../src/game/passingLine.ts'

test('ride check measures real elapsed time, nearest rank p95 and frames strictly above 50 ms', () => {
  const values = [...Array(18).fill(10), 50, 270]
  assert.deepEqual(frameSummary(values), { frames: 20, ms: 500, fps: 40, p95: 50, over50: 1, worst: 270 })
  assert.equal(frameSummary([]).fps, 0)
})

test('ride check excludes each jump, keeps the full stalls after warmup and never reports a partial trip', () => {
  const check = new RideCheck({ progress() {}, done() {} }, 1864, 860)
  for (let i = 0; i < CHECK_ROUTE.length; i++) {
    assert.equal(check.report(true), null)
    for (const ms of [1250, 250, 250, 250, NaN, 0]) check.sample(ms, 190)
    check.sample(16, 150)
    assert.equal(check.sample(380, 5), i < CHECK_ROUTE.length - 1 ? 'advance' : 'finish')
  }
  const report = check.report(true)!
  assert.equal(report.total.frames, 2 * CHECK_ROUTE.length)
  assert.equal(report.total.worst, 380)
  assert.equal(report.total.over50, CHECK_ROUTE.length)
  assert.deepEqual(report.legs[0], frameSummary([16, 380]))
})

test('title tour on the real track includes the JL 302 and both tunnel mouths without earning or missing a stop', () => {
  const track = new Track()
  const train = new Train(track, {
    onStopped: () => assert.fail('tour cannot award points'),
    onMissed: () => assert.fail('tour cannot skip a station'),
  })
  const other = new PassingService(new PassingLine(track))
  const ids = CHECK_ROUTE.map(leg => STATIONS[leg.station].placeId)
  assert.deepEqual(ids, ['himeji', 'hiroshima', 'shinsekai', 'shinsekai', 'yoshino', 'otaru'])
  assert.deepEqual(CHECK_ROUTE.filter(leg => leg.exterior).map(leg => STATIONS[leg.station].placeId), ['shinsekai'])
  let met = false
  let seconds = 0
  for (const leg of CHECK_ROUTE) {
    train.jumpToApproach(leg.station, leg.from)
    train.prevSpeedKmh = train.speedKmh = CHECK_SPEED
    other.reset()
    const cover = () => track.tunnelAmountAt(train.progressFraction + CAB_OFFSET / track.getLength())
    assert.equal(cover(), 0)
    let inside = false
    while (train.distanceToTarget > leg.until) {
      // Even at the game's maximum physics catch-up of 15 steps, the cab
      // must always cut to the next scene before the platform marker.
      for (let i = 0; i < 15; i++) {
        train.update(1 / 60)
        other.step(train.progressFraction, 1 / 60)
        if (other.sample(train.progressFraction, train.speedKmh, 1) && Math.abs(other.gap) < 1) met = true
      }
      seconds += .25
      assert.ok(seconds < 90)
      if (cover() === 1) inside = true
    }
    assert.equal(cover(), 0)
    assert.equal(inside, STATIONS[leg.station].placeId === 'shinsekai')
    assert.ok(train.distanceToTarget > 0)
  }
  assert.ok(met)
  assert.ok(seconds >= 65 && seconds <= 80)
})
