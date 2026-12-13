import test from 'node:test'
import assert from 'node:assert/strict'
import { PassengerFlow, TRAIN_CAPACITY } from '../src/game/PassengerFlow.ts'

// ————————————————————————————————————————————————————————————————
// The plan and the transfer have to count people the same way. planStop()
// used to ROUND the platform's (fractional) crowd while board() will only
// ever move its FLOOR, so with 2.6 people waiting the stop planned three,
// boarded two, and — with the doors held open to the very end — told the
// player "1 se quedaron con las puertas cerradas". Nobody had been left. In
// the small hours, when no arrivals during the dwell paper over the gap,
// that was more than a third of all stops.
// ————————————————————————————————————————————————————————————————

const STATION = 5

/** An empty line with exactly `waiting` people on one platform. */
function lineWith(waiting: number, onboard = 0) {
  const flow = new PassengerFlow()
  flow.waiting.fill(0)
  flow.waiting[STATION] = waiting
  flow.onboard = onboard
  return flow
}

/** Boards the way Game.updateTransfer does: a few per frame until the plan is met or the platform stops giving. */
function boardToTheEnd(flow: PassengerFlow, toBoard: number, perFrame: number) {
  let left = toBoard
  while (left > 0) {
    const moved = flow.board(STATION, Math.min(perFrame, left))
    if (moved === 0) break
    left -= moved
  }
  return left
}

test('holding the doors to the end never leaves a phantom passenger behind', () => {
  // Every fractional tail, including the ones that round UP (the bug) and
  // the exact half.
  for (const waiting of [0.4, 0.5, 0.6, 0.99, 1, 2.49, 2.5, 2.6, 7.51, 40.75, 199.999]) {
    for (const perFrame of [1, 2, 3, 100]) {
      const flow = lineWith(waiting)
      const plan = flow.planStop(STATION)
      const left = boardToTheEnd(flow, plan.toBoard, perFrame)
      assert.equal(left, 0, `${waiting} waiting, ${perFrame} per frame: planned ${plan.toBoard}, ${left} never boarded`)
      assert.equal(flow.onboard, plan.toBoard, `${waiting} waiting: everyone planned is aboard`)
    }
  }
})

test('the plan is whole people, and never more than are standing there', () => {
  assert.equal(lineWith(2.6).planStop(STATION).toBoard, 2)
  assert.equal(lineWith(0.9).planStop(STATION).toBoard, 0)
  assert.equal(lineWith(3).planStop(STATION).toBoard, 3)
})

test('a nearly full train plans only for the room it has, and fills it', () => {
  const flow = lineWith(10.7, TRAIN_CAPACITY - 2)
  const plan = flow.planStop(STATION)
  assert.equal(plan.toBoard, 2)
  assert.equal(boardToTheEnd(flow, plan.toBoard, 3), 0)
  assert.equal(flow.onboard, TRAIN_CAPACITY)
})

test('planning a stop moves nobody', () => {
  const flow = lineWith(12.3, 40)
  flow.planStop(STATION)
  assert.equal(flow.waiting[STATION], 12.3)
  assert.equal(flow.onboard, 40)
})

test('arrivals during the dwell cannot turn a met plan into a shortfall', () => {
  // The platform keeps filling while the doors are open; the plan was made
  // at the stop. Those later arrivals are the NEXT train's problem.
  const flow = lineWith(5.9)
  const plan = flow.planStop(STATION)
  flow.update(4, 8.3)
  assert.equal(boardToTheEnd(flow, plan.toBoard, 2), 0)
  assert.ok(flow.waiting[STATION] > 0, 'whoever arrived late is still on the platform')
})

test('one trip around the line leaves distinct queues rather than a saturated platform at every stop', () => {
  const flow = new PassengerFlow()
  flow.waiting.fill(0)
  for (let second = 0; second < 1627; second++) {
    flow.update(1, (7.5 + second / 20) % 24)
  }
  const quiet = Math.min(...flow.waiting)
  const hub = Math.max(...flow.waiting)
  assert.ok(quiet > 0 && quiet < 50)
  assert.ok(hub > 100 && hub < 420)
})
