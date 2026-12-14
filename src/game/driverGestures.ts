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
  /** Begin the check while the approach board is still in the windscreen. */
  desk?: boolean
}

const RAISE = 0.45
const HOLD = 0.35
const LOWER = 0.5
const END = RAISE + HOLD + LOWER
const QUICK_RETURN = 0.12

export type DoorCommand = 'open' | 'close'
// Button travel is separate from the reach: the fingertip arrives first,
// follows the spring through its stroke and releases before pulling away.
const ARRIVE = 0.29
const DOWN = ARRIVE + 0.065
const RELEASE = DOWN + 0.10
const UP = RELEASE + 0.085
const BACK = UP + 0.28

function ease(x: number): number {
  const u = Math.max(0, Math.min(1, x))
  return u * u * (3 - 2 * u)
}

/** Unsmoothed extension, shared by the pose and an interrupted return. */
function reach(t: number): number {
  return Math.min(t / RAISE, 1, (END - t) / LOWER)
}

/** Independent hands: left on the master controller and door switch,
 * right on the brake and the departure/approach checks. */
export class DriverGestures {
  private target = -1
  private departurePending = false
  private doorsWereOpen = false
  private approachAt = -Infinity
  private elapsed = END
  private returning = false
  private doorTime = BACK
  private repeat: DoorCommand | null = null
  private command: DoorCommand = 'open'

  /** Called on a successful train transition, including automatic operation.
   * Never delay the train, sound, scoring or haptics for the animation. */
  pressDoor(command: DoorCommand): void {
    // A close can interrupt boarding even before the first finger tap has
    // finished. Tap again in place instead of teleporting the glove home.
    if (this.doorTime < UP) {
      this.repeat = command
      return
    }
    this.command = command
    this.doorTime = ARRIVE * Math.max(0, (BACK - this.doorTime) / (BACK - UP))
  }

  get doorCommand(): DoorCommand { return this.command }

  get doorReach(): number {
    return ease(Math.min(this.doorTime / ARRIVE, (BACK - this.doorTime) / (BACK - UP)))
  }

  get doorDepth(): number {
    return ease(Math.min((this.doorTime - ARRIVE) / (DOWN - ARRIVE), (UP - this.doorTime) / (UP - RELEASE)))
  }

  reset(): void {
    this.target = -1
    this.doorsWereOpen = false
    this.elapsed = END
    this.doorTime = BACK
    this.repeat = null
  }

  /** Seconds of game time. Zero freezes the pose and consumes no events. */
  update(dt: number, input: DriverInput): number {
    if (dt > 0) this.advance(dt, input)
    if (!input.enabled) return 0
    return ease(reach(this.elapsed))
  }

  private advance(dt: number, s: DriverInput): void {
    const open = s.doorsOpenAmount > 0
    if (this.doorTime < BACK) {
      // Only a very early close can release the train before the arm is
      // back. Give a moving controller priority, just as on the brake.
      const powering = !open && s.notch > 0 && s.speedKmh > 0
      if (powering || !s.enabled) {
        this.repeat = null
        if (!s.enabled) this.doorTime = BACK
        else if (this.doorTime < ARRIVE) this.doorTime = BACK - (BACK - UP) * this.doorTime / ARRIVE
        else if (this.doorTime < RELEASE) this.doorTime = UP - (UP - RELEASE) * Math.min(1, (this.doorTime - ARRIVE) / (DOWN - ARRIVE))
      }
      this.doorTime += dt * (powering ? (BACK - RELEASE) / QUICK_RETURN : 1)
      if (this.repeat && this.doorTime >= UP) {
        this.command = this.repeat
        this.repeat = null
        this.doorTime = ARRIVE + this.doorTime - UP
      }
      this.doorTime = Math.min(BACK, this.doorTime)
    }
    const closed = this.doorsWereOpen && !open
    this.doorsWereOpen = open

    // Train advances its target when the doors finish closing, or when
    // passing a missed stop at speed. Only the former is a new departure.
    if (s.targetStationIndex !== this.target) {
      this.target = s.targetStationIndex
      this.departurePending = closed || s.speedKmh <= 1
      // Some entire legs are shorter than the 250-unit approach board.
      // Allow for the leading cab, arm lift and sightline past the left
      // pillar. Leave enough distance after departure on short legs.
      this.approachAt = s.desk
        ? Math.min(RAIL_ADVISORY_BOARD_UNITS + 65, s.distanceToStation * .7)
        : Math.min(RAIL_ADVISORY_BOARD_UNITS, s.distanceToStation * .6)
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
