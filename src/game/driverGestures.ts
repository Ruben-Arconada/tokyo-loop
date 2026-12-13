import { RAIL_ADVISORY_BOARD_UNITS } from './Train.ts'

export interface DriverInput {
  speedKmh: number
  notch: number
  doorsOpenAmount: number
  /** Train.distanceToTarget, in track units. */
  distanceToStation: number
  targetStationIndex: number
  /** Motion preference. Keep updating even when the cab is out of view. */
  enabled: boolean
}

const RAISE = 0.45
const HOLD = 0.35
const LOWER = 0.5
const END = RAISE + HOLD + LOWER
const QUICK_RETURN = 0.12

/** Unsmoothed extension, shared by the pose and an interrupted return. */
function reach(t: number): number {
  return Math.min(t / RAISE, 1, (END - t) / LOWER)
}

/** The driver's right hand points ahead once on departure and once on approach. */
export class DriverGestures {
  private target = -1
  private departurePending = false
  private doorsWereOpen = false
  private approachAt = -Infinity
  private elapsed = END
  private returning = false

  reset(): void {
    this.target = -1
    this.doorsWereOpen = false
    this.elapsed = END
  }

  /** Seconds of game time. Zero freezes the pose and consumes no events. */
  update(dt: number, input: DriverInput): number {
    if (dt > 0) this.advance(dt, input)
    if (!input.enabled) return 0
    const x = reach(this.elapsed)
    return x * x * (3 - 2 * x)
  }

  private advance(dt: number, s: DriverInput): void {
    const open = s.doorsOpenAmount > 0
    const closed = this.doorsWereOpen && !open
    this.doorsWereOpen = open

    // Train advances its target when the doors finish closing, or when
    // passing a missed stop at speed. Only the former is a new departure.
    if (s.targetStationIndex !== this.target) {
      this.target = s.targetStationIndex
      this.departurePending = closed || s.speedKmh <= 1
      // Some entire legs are shorter than the 250-unit approach board.
      this.approachAt = Math.min(RAIL_ADVISORY_BOARD_UNITS, s.distanceToStation * 0.6)
      this.elapsed = END
    }

    const braking = s.notch < 0
    const depart = this.departurePending && !open && !braking && (closed || s.notch > 0)
    if (depart || s.speedKmh > 1) this.departurePending = false

    // Never start a late check on releasing the brake or restoring motion.
    const approach = s.distanceToStation <= this.approachAt
    if (approach || open || (braking && s.speedKmh > 0)) this.approachAt = -Infinity

    if (!s.enabled) {
      this.elapsed = END
    } else if (open || braking) {
      if (!this.returning && this.elapsed < END) {
        this.elapsed = END - LOWER * reach(this.elapsed)
        this.returning = true
      }
    } else if (depart || (approach && s.speedKmh >= 15)) {
      this.elapsed = 0
      this.returning = false
    }
    this.elapsed = Math.min(END, this.elapsed + dt * (this.returning ? LOWER / QUICK_RETURN : 1))
  }
}
