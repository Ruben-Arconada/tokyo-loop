import test from 'node:test'
import assert from 'node:assert/strict'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'
import { STATIONS } from '../src/data/stations.ts'
import { approachCardKmh } from '../src/game/approachCard.ts'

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
