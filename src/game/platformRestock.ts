/**
 * Which platforms still owe their queue a restock.
 *
 * A sprite that steps aboard leaves its queue slot empty on purpose: the
 * platform stays visibly served for as long as it is in sight, and refills
 * quietly once the train is past the NEXT station.
 *
 * This used to be one variable — "the last station boarded at" — and that is
 * all it could remember. In ordinary play the next stop is served before the
 * previous one has gone out of sight, so the variable was overwritten before
 * its own condition could come true: every platform served in a row was left
 * with an empty queue for the rest of the session. A lap later (or back by
 * teleport) the toast said forty people boarded from a platform showing
 * nobody. It is its own module, with no three.js in it, so that sequence can
 * be pinned by a test.
 */
export class RestockLedger {
  private readonly owed: Uint8Array
  /** How many platforms are marked — lets settle() cost nothing on the frames with nothing owed. */
  private count = 0

  constructor(stationCount: number) {
    this.owed = new Uint8Array(stationCount)
  }

  /** Somebody boarded at `station`: its queue has a gap to refill later. */
  mark(station: number) {
    if (this.owed[station]) return
    this.owed[station] = 1
    this.count++
  }

  get pending(): number {
    return this.count
  }

  /**
   * Hands `restock` every marked platform that is out of sight: neither the
   * one being approached nor the one just left. Those two stay as they are —
   * refilling a queue the player is looking at is a pop.
   */
  settle(targetStation: number, restock: (station: number) => void) {
    if (this.count === 0) return
    const n = this.owed.length
    const justLeft = (targetStation - 1 + n) % n
    for (let s = 0; s < n; s++) {
      if (!this.owed[s] || s === targetStation || s === justLeft) continue
      this.owed[s] = 0
      this.count--
      restock(s)
    }
  }
}
