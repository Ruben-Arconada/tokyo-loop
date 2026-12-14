import test from 'node:test'
import assert from 'node:assert/strict'
import { Track } from '../src/game/Track.ts'
import { SPEED_SCALE, Train } from '../src/game/Train.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'
import { STATIONS } from '../src/data/stations.ts'
import { APPROACH_BOARD_UNITS, approachCardKmh, passageSpeeds } from '../src/game/approachCard.ts'

const track = new Track()

for (const rail of ['dry', 'wet', 'snow'] as const) {
  test(`the 100 m card leaves room for a service stop at all stations on ${rail} rail`, () => {
    for (const [station, { id }] of STATIONS.entries()) {
      const kmh = approachCardKmh(track, station, rail)
      for (const hz of [30, 60]) {
        for (const coast of [0, .7, 1.3]) {
          const train = new Train(track)
          train.jumpToApproach(station, 100 + CAB_OFFSET)
          train.railCondition = rail
          train.speedKmh = kmh
          for (let frame = 0; frame < 90 * hz && !train.lastStopResult && train.speedKmh; ++frame) {
            if (frame === Math.round(coast * hz)) train.setNotch(-3)
            train.update(1 / hz)
          }
          assert.equal(train.state, 'stopped', `${id} at ${kmh}, ${hz} Hz, ${coast}s: ${train.lastStopResult?.errorUnits ?? -train.distanceToTarget}`)
        }
      }
    }
  })
}

test('the 100 m observation follows the cab, interpolated inside one physics step, around the entire loop', () => {
  const train = new Train(track)
  train.measureApproach(APPROACH_BOARD_UNITS)
  for (const [station, { id }] of STATIONS.entries()) {
    for (const dt of [1 / 60, 1 / 30]) {
      train.jumpToApproach(station, 100 + CAB_OFFSET + .12)
      train.speedKmh = 41.5
      train.setNotch(-4)
      train.update(dt)
      const pass = train.boardPass
      assert.ok(pass, id)
      const at = .12 / (train.speedKmh * dt * SPEED_SCALE)
      const expected = 41.5 + at * (train.speedKmh - 41.5)
      assert.ok(Math.abs(pass.speedKmh - expected) < 1e-8, id)
      for (let k = 0; k < 60; k++) train.update(dt)
      assert.equal(train.boardPass, pass, id)
    }
  }
})

test('crossing conditions, not later weather, determine the receipt for the descent to Shirakawa-go', () => {
  const train = new Train(track)
  train.measureApproach(APPROACH_BOARD_UNITS)
  train.jumpToApproach(10, APPROACH_BOARD_UNITS + .02)
  train.railCondition = 'snow'
  train.speedKmh = 23.8
  train.update(1 / 60)
  train.speedKmh = 0
  assert.ok(train.setRailCondition('dry'))
  assert.deepEqual(passageSpeeds(track, 10, train.boardPass), { actual: 24, suggested: 22 })
  assert.notEqual(approachCardKmh(track, 10, 'dry'), 22)
})

test('a passage lasts through dwell but never survives departure, a skip, a jump or restarting a service', () => {
  const train = new Train(track)
  train.measureApproach(APPROACH_BOARD_UNITS)
  const approach = () => {
    train.jumpToApproach(1, APPROACH_BOARD_UNITS + .1)
    train.speedKmh = 40
    train.update(1 / 60)
    assert.ok(train.boardPass)
  }
  approach()
  const atBoard = train.boardPass
  for (let i = 0; i < 42; ++i) train.update(1 / 60)
  train.setNotch(-3)
  for (let i = 0; i < 1800 && !train.lastStopResult; ++i) train.update(1 / 60)
  assert.equal(train.state, 'stopped')
  assert.equal(train.boardPass, atBoard)
  for (let i = 0; i < 2400 && train.targetStationIndex === 1; ++i) train.update(1 / 60)
  assert.equal(train.targetStationIndex, 2)
  assert.equal(train.boardPass, null)
  approach()
  train.setNotch(5)
  for (let i = 0; i < 900 && !train.lastStopResult; ++i) train.update(1 / 60)
  assert.equal(train.lastStopResult?.grade, 'overshot')
  assert.equal(train.boardPass, null)
  approach()
  train.departFrom(0)
  assert.equal(train.boardPass, null)
  approach()
  train.jumpToApproach(1, 100)
  train.speedKmh = 25
  train.update(1 / 60)
  assert.equal(passageSpeeds(track, 1, train.boardPass), null)
})

test('unmeasured physics trials and diagnostic runs leave no board reading and drive identically', () => {
  const driver = new Train(track)
  const trial = new Train(track)
  driver.measureApproach(APPROACH_BOARD_UNITS)
  for (const train of [driver, trial]) {
    train.departFrom(0)
    train.setNotch(4)
    for (let i = 0; i < 4200 && train.distanceToTarget > 124; ++i) train.update(1 / 60)
  }
  assert.ok(driver.boardPass)
  assert.equal(trial.boardPass, null)
  assert.equal(driver.speedKmh, trial.speedKmh)
  assert.equal(driver.progressFraction, trial.progressFraction)
  driver.measureApproach(null)
  assert.equal(driver.boardPass, null)
})
