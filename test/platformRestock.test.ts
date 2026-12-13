import test from 'node:test'
import assert from 'node:assert/strict'
import { RestockLedger } from '../src/game/platformRestock.ts'

// ————————————————————————————————————————————————————————————————
// A served platform's queue stays visibly emptied while it is in sight and
// refills once the train has left the NEXT station. The game remembered
// which platform owed a refill in a single variable, and in ordinary play —
// stop at every station — the next stop overwrote it before the previous
// platform had gone out of sight. So nothing ever refilled: one lap later
// every platform on the ring was empty while the toast reported forty
// boarding.
//
// These walk the ledger through exactly that drive. The first, the seam and
// the teleport cases fail against a ledger that can only hold one station.
// ————————————————————————————————————————————————————————————————

const N = 30

/** The train serves `station` (someone boards), shuts its doors and aims at the next one. */
function serve(ledger: RestockLedger, station: number): number[] {
  ledger.mark(station)
  return settle(ledger, (station + 1) % N)
}

/** One periodic pass with the train heading for `target`; returns what got refilled. */
function settle(ledger: RestockLedger, target: number): number[] {
  const refilled: number[] = []
  ledger.settle(target, (s) => refilled.push(s))
  return refilled
}

test('stopping at every station refills every platform, one stop behind the train', () => {
  const ledger = new RestockLedger(N)
  const log: number[][] = []
  for (const station of [3, 4, 5, 6, 7]) log.push(serve(ledger, station))
  // Leaving 3 (heading for 4): 3 is the platform just left, nothing moves.
  // Leaving 4 puts 3 out of sight; leaving 5 does the same for 4; and so on.
  // The single-variable version logged five empty rows here.
  assert.deepEqual(log, [[], [3], [4], [5], [6]])
  // Only 7 — the one just left — still owes its refill.
  assert.equal(ledger.pending, 1)
})

test('a platform is never refilled while the train is approaching or has just left it', () => {
  const ledger = new RestockLedger(N)
  ledger.mark(9)
  assert.deepEqual(settle(ledger, 9), [], 'standing at it')
  assert.deepEqual(settle(ledger, 10), [], 'it is the one just left')
  assert.deepEqual(settle(ledger, 10), [], '…however many passes that takes')
  assert.deepEqual(settle(ledger, 11), [9])
})

test('a refill happens once', () => {
  const ledger = new RestockLedger(N)
  ledger.mark(2)
  ledger.mark(2)
  assert.equal(ledger.pending, 1)
  assert.deepEqual(settle(ledger, 15), [2])
  assert.deepEqual(settle(ledger, 15), [])
  assert.equal(ledger.pending, 0)
})

test('the rule holds across the seam of the ring', () => {
  const ledger = new RestockLedger(N)
  ledger.mark(N - 1)
  assert.deepEqual(settle(ledger, 0), [], 'station 29 is the one just left when heading for 0')
  ledger.mark(0)
  assert.deepEqual(settle(ledger, 1), [N - 1], '29 goes out of sight; 0 was just left')
  assert.deepEqual(settle(ledger, 2), [0])
})

test('a teleport across the ring puts everything served out of sight at once', () => {
  const ledger = new RestockLedger(N)
  serve(ledger, 3)
  // Doors still open at 4 when the jump happens: both platforms owe a refill.
  ledger.mark(4)
  assert.deepEqual(settle(ledger, 4), [])
  assert.deepEqual(settle(ledger, 20).sort((a, b) => a - b), [3, 4])
})

test('rolling through a station without boarding does not strand the one before it', () => {
  const ledger = new RestockLedger(N)
  serve(ledger, 3)
  // 4 is skipped: nobody boards, nothing is marked, the target moves to 5.
  assert.deepEqual(settle(ledger, 5), [3])
})
