import { MIN_NOTCH, RAIL_ADVISORY_BOARD_UNITS } from './Train.ts'

export type LessonTarget = 'speed' | 'left' | 'right'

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
  /** Steady through one lesson, null between two checks of the same kind. */
  lesson?: LessonTarget | null
}

const RAISE = 0.45
const HOLD = 0.35
const LOWER = 0.5
const END = RAISE + HOLD + LOWER
const QUICK_RETURN = 0.12

export type DoorCommand = 'open' | 'close'
type ButtonCommand = DoorCommand | 'emergency'

// Button travel is separate from the reach: the fingertip arrives first,
// follows the spring through its stroke and releases before pulling away.
const ARRIVE = 0.29
const DOWN = ARRIVE + 0.065
function stroke(hold: number) {
  const release = DOWN + hold
  const up = release + 0.085
  return { release, up, back: up + 0.28 }
}
const DOOR = stroke(0.10)
const EMERGENCY = stroke(0.17)

function ease(x: number): number {
  const u = Math.max(0, Math.min(1, x))
  return u * u * (3 - 2 * u)
}

/** Unsmoothed extension, shared by the pose and an interrupted return. */
function reach(t: number): number {
  return Math.min(t / RAISE, 1, (END - t) / LOWER)
}

/** Left on the master controller and doors, right on the brake, EB and
 * the departure/approach checks. The two adjacent keys share reach space. */
export class DriverGestures {
  private target = -1
  private departurePending = false
  private doorsWereOpen = false
  private approachAt = -Infinity
  private elapsed = END
  private returning = false
  private lastLesson: LessonTarget | null = null
  private pointing: LessonTarget | null = null
  private lessonTime = END
  private button = DOOR
  private pressTime = DOOR.back
  private pending: ButtonCommand | null = null
  private command: DoorCommand = 'open'

  /** Called on a successful train transition, including automatic operation.
   * Never delay the train, sound, scoring or haptics for the animation. */
  pressDoor(command: DoorCommand): void {
    if (this.pending !== 'emergency') this.press(command)
  }

  /** Trigger once on entering EB, even if the player releases it before
   * the next simulation step. Holding the detent cannot repeat a press. */
  pressEmergency(): void {
    this.press('emergency')
  }

  private press(command: ButtonCommand, queued = false): void {
    const next = command === 'emergency' ? EMERGENCY : DOOR
    const { up, back } = this.button
    // A second tap can start in place. Let one glove withdraw before
    // reaching for the neighbouring key with the other.
    if (this.pressTime < (next === this.button ? up : back)) {
      this.pending = command
      return
    }
    this.pressTime = queued && next === this.button
      ? ARRIVE + (this.pressTime - up)
      : ARRIVE * (back - this.pressTime) / (back - up)
    this.button = next
    if (command !== 'emergency') this.command = command
    this.pending = null
  }

  private get extension(): number {
    const { back, up } = this.button
    return ease(Math.min(this.pressTime / ARRIVE, (back - this.pressTime) / (back - up)))
  }

  private get depth(): number {
    const { up, release } = this.button
    return ease(Math.min((this.pressTime - ARRIVE) / (DOWN - ARRIVE), (up - this.pressTime) / (up - release)))
  }

  get doorCommand(): DoorCommand { return this.command }
  get doorReach(): number { return this.button === DOOR ? this.extension : 0 }
  get doorDepth(): number { return this.button === DOOR ? this.depth : 0 }
  get emergencyReach(): number { return this.button === EMERGENCY ? this.extension : 0 }
  get emergencyDepth(): number { return this.button === EMERGENCY ? this.depth : 0 }
  get lessonTarget(): LessonTarget | null { return this.pointing }
  get lessonReach(): number { return ease(reach(this.lessonTime)) }

  private restHands(): void {
    this.pressTime = this.button.back
    this.pending = null
  }

  reset(): void {
    this.target = -1
    this.doorsWereOpen = false
    this.elapsed = END
    this.lastLesson = this.pointing = null
    this.lessonTime = END
    this.restHands()
  }

  /** Seconds of game time. Zero freezes the pose and consumes no events. */
  update(dt: number, input: DriverInput): number {
    if (dt > 0) this.advance(dt, input)
    if (!input.enabled) return 0
    return ease(reach(this.elapsed))
  }

  private advanceButton(dt: number, powering: boolean): void {
    const { release, up, back } = this.button
    if (this.pressTime >= back) return

    // Release the door key early for EB or traction. Start the return
    // from the exact reach and spring compression already on screen.
    if (this.button === DOOR && (powering || this.pending === 'emergency')) {
      if (powering && this.pending !== 'emergency') this.pending = null
      if (this.pressTime < ARRIVE) this.pressTime = back - (back - up) * this.pressTime / ARRIVE
      else if (this.pressTime < release) this.pressTime = up - (up - release) * Math.min(1, (this.pressTime - ARRIVE) / (DOWN - ARRIVE))
      dt *= (back - release) / QUICK_RETURN
    }
    this.pressTime = Math.min(back, this.pressTime + dt)
    if (this.pending && this.pressTime >= up) this.press(this.pending, true)
  }

  // The left glove can show a landmark even under service braking. Keep
  // the right on the brake and yield both hands to real button presses.
  private advanceLesson(dt: number, cue: LessonTarget | null, busy: boolean): void {
    if (busy || !cue) this.lastLesson = cue
    if (!this.pointing && cue && cue !== this.lastLesson) {
      this.lastLesson = this.pointing = cue
      this.lessonTime = 0
    }
    if (!this.pointing) return
    if (busy || cue !== this.pointing || this.lastLesson !== cue) {
      // Withdraw along the same arc before starting the next indication.
      this.lessonTime = END - LOWER * reach(this.lessonTime)
      dt *= LOWER / (busy ? QUICK_RETURN : 0.25)
    }
    this.lessonTime = Math.min(END, this.lessonTime + dt)
    if (this.lessonTime === END) this.pointing = null
  }

  private advance(dt: number, s: DriverInput): void {
    const open = s.doorsOpenAmount > 0
    if (s.enabled) this.advanceButton(dt, !open && s.notch > 0 && s.speedKmh > 0)
    else this.restHands()
    const closed = this.doorsWereOpen && !open
    this.doorsWereOpen = open
    const cue = s.lesson ?? null
    if (!s.enabled) {
      this.lessonTime = END
      this.pointing = null
      this.lastLesson = cue
    } else {
      this.advanceLesson(dt, cue, open || s.notch === MIN_NOTCH || this.pressTime < this.button.back)
    }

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
    } else if (open || braking || cue || this.pointing) {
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
