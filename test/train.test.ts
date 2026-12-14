import test from 'node:test'
import assert from 'node:assert/strict'
import { CLOSE_WINDOW_SECONDS, Train, isSharpDeparture, type DoorActionInfo } from '../src/game/Train.ts'
import { STATIONS } from '../src/data/stations.ts'
import type { Track } from '../src/game/Track.ts'

// ————————————————————————————————————————————————————————————————
// Two things the train tells the rest of the game, both of which it used to
// get wrong at the platform:
//
//  · how far the stopping mark is. Measured forward-only round a ring, a
//    train a hand's width PAST the mark is a whole lap short of it — and a
//    stop is valid up to 26 u long, so about half of them were.
//  · whether a door close was a clean one. `delaySeconds` only starts
//    counting when boarding ends, so a close that cut the boarding short read
//    0 s — the sharpest departure possible — and was paid for it.
// ————————————————————————————————————————————————————————————————

const N = STATIONS.length
const RING = 12000
const DT = 1 / 60

/** A flat, evenly spaced ring: only what Train actually asks a Track for. */
const track = {
  getLength: () => RING,
  markerFor: (i: number) => ({ index: i % N, id: STATIONS[i % N].id, tFraction: (i % N) / N }),
  gradeYAt: () => 0,
} as unknown as Track

const markOf = (station: number) => (station % N) / N
const wrap = (t: number) => ((t % 1) + 1) % 1

test('short of the mark, the distance is the distance', () => {
  const train = new Train(track)
  train.progressFraction = markOf(1) - 5 / RING
  assert.ok(Math.abs(train.distanceToTarget - 5) < 1e-6)
  // A whole segment out, as at the start of a run.
  train.progressFraction = markOf(0)
  assert.ok(Math.abs(train.distanceToTarget - RING / N) < 1e-6)
})

test('past the mark there is nothing left to run — not a lap', () => {
  const train = new Train(track)
  // Every overshoot that still counts as a stop, from a hand's width to the
  // edge of the platform zone.
  for (const past of [0.09, 1, 3, 8, 26]) {
    train.progressFraction = markOf(1) + past / RING
    assert.equal(train.distanceToTarget, 0, `${past} u past the mark`)
  }
})

test('the mark at the seam of the ring behaves like any other', () => {
  const train = new Train(track)
  train.currentStationIndex = N - 1
  train.targetStationIndex = 0
  train.progressFraction = wrap(markOf(0) - 12 / RING)
  assert.ok(Math.abs(train.distanceToTarget - 12) < 1e-6, 'short of station 0, across t = 1 → 0')
  train.progressFraction = wrap(markOf(0) + 4 / RING)
  assert.equal(train.distanceToTarget, 0, 'past station 0')
})

/** Brings a train to a stand on station 1's mark and hands back what its doors report. */
function stoppedTrain(transferPending?: () => boolean) {
  const closes: DoorActionInfo[] = []
  const opens: DoorActionInfo[] = []
  const train = new Train(track, {
    transferPending,
    onDoorsOpen: (_station, info) => opens.push(info),
    onDoorsClose: (_station, info) => closes.push(info),
  })
  train.progressFraction = markOf(1)
  train.update(DT)
  assert.equal(train.state, 'stopped')
  return { train, opens, closes }
}

function wait(train: Train, seconds: number) {
  for (let t = 0; t < seconds; t += DT) train.update(DT)
}

test('closing on a boarding in progress is reported as an interruption and earns no bonus', () => {
  const { train, opens, closes } = stoppedTrain()
  train.requestDoorAction()
  assert.equal(opens.length, 1)
  assert.equal(opens[0].interrupted, false, 'an open is never an interruption')
  // Open, and shut again at once — the exploit. Half a second in, nobody has
  // crossed the doorway.
  wait(train, 0.5)
  train.requestDoorAction()
  assert.equal(closes.length, 1)
  assert.equal(closes[0].interrupted, true)
  // This is the trap: by the timer alone it is the fastest close there is.
  assert.equal(closes[0].delaySeconds, 0)
  assert.equal(closes[0].auto, false)
  assert.equal(isSharpDeparture(closes[0]), false)
})

test('closing promptly once boarding is over is a clean close and earns it', () => {
  const { train, closes } = stoppedTrain()
  train.requestDoorAction()
  wait(train, train.boardingSeconds + 1)
  assert.equal(train.boardingComplete, true)
  train.requestDoorAction()
  assert.equal(closes[0].interrupted, false)
  assert.ok(closes[0].delaySeconds > 0 && closes[0].delaySeconds <= CLOSE_WINDOW_SECONDS)
  assert.equal(isSharpDeparture(closes[0]), true)
})

test('el aviso y la bonificación de cierre esperan al último grupo desplazado', () => {
  let pending = true
  const { train, closes } = stoppedTrain(() => pending)
  train.requestDoorAction()
  wait(train, train.boardingSeconds + 5)
  assert.equal(train.boardingComplete, false)
  pending = false
  train.update(DT)
  assert.equal(train.boardingComplete, true)
  train.requestDoorAction()
  assert.equal(isSharpDeparture(closes[0]), true)
  assert.equal(closes[0].delaySeconds, 0)
})

test('el último grupo no bloquea la salida y el cierre anticipado sigue siendo posible', () => {
  for (const auto of [false, true]) {
    const { train, closes } = stoppedTrain(() => true)
    train.requestDoorAction()
    wait(train, train.boardingSeconds + (auto ? 10 : 2))
    if (!auto) assert.ok(train.requestDoorAction())
    assert.equal(closes.length, 1)
    assert.equal(closes[0].auto, auto)
    assert.equal(closes[0].interrupted, true)
    assert.equal(isSharpDeparture(closes[0]), false)
  }
})

test('a clean close outside the window, or one the conductor had to make, earns nothing', () => {
  const late = stoppedTrain()
  late.train.requestDoorAction()
  wait(late.train, late.train.boardingSeconds + CLOSE_WINDOW_SECONDS + 1)
  late.train.requestDoorAction()
  assert.equal(late.closes[0].interrupted, false)
  assert.equal(isSharpDeparture(late.closes[0]), false)

  const idle = stoppedTrain()
  idle.train.requestDoorAction()
  // Long enough for the auto-close fallback to take over.
  wait(idle.train, idle.train.boardingSeconds + 12)
  assert.equal(idle.closes.length, 1)
  assert.equal(idle.closes[0].auto, true)
  assert.equal(idle.closes[0].interrupted, false)
  assert.equal(isSharpDeparture(idle.closes[0]), false)
})
