import { STATIONS } from '../data/stations.ts'
import { t } from '../i18n/index.ts'
import type { Track } from './Track'
import { DOOR_ANIM_SECONDS, GRADE_ACCEL_KMH_S, SPEED_SCALE, serviceRates, type RailCondition } from './Train.ts'
import { doubleFields } from './doubleFields.ts'

// ————————————————————————————————————————————————————————————————
// The timetable. Without one, holding the doors open costs nothing and the
// choice Rubén wanted — cut the boarding short to buy time, and wear the
// passengers you strand — has no other side. The clock is that other side.
//
// Train physics and the timetable both run in real seconds. Choosing a
// faster sky or freezing the hour has no effect on travel times.
// ————————————————————————————————————————————————————————————————

const N = STATIONS.length

/**
 * Where a station falls within one lap of the timetable. A lap is counted
 * from LEAVING station 0, so station 1 comes first and station 0 — the stop
 * the lap returns to — comes last.
 */
const lapOrder = (station: number) => (station - 1 + N) % N

/** Base dwell allowed at every stop, in seconds. A full platform can need longer. */
export const DWELL_ALLOWANCE = 12

export type ScheduleLevel = 'relaxed' | 'normal' | 'strict'

export const SCHEDULE_LEVELS: { id: ScheduleLevel; margin: number }[] = [
  // `margin` multiplies the reference run time for each segment. 1.0
  // would mean flooring the power the instant the doors shut and braking at
  // the last possible metre, every single time.
  // Each level's name and its one-line hint are `schedule.<id>` and
  // `schedule.<id>.hint` in the catalogue.
  { id: 'relaxed', margin: 1.2 },
  { id: 'normal', margin: 1.04 },
  { id: 'strict', margin: 0.94 },
]

// Calibrated against a scripted driver that powers up immediately and brakes
// on B5 at the last sensible moment: it runs at ~0.94× the reference below,
// so Normal hands a careful human about a four-second cushion per segment and
// Strict demands a near-perfect run. The first guess (1.18) let that driver
// bank ten seconds a stop, which is not a timetable, it is a formality.

// The run profile the timetable assumes: accelerate on full power, hold, then
// brake on a service application (not emergency). In world units per second².
const ACCEL = 3.3 * SPEED_SCALE
const BRAKE = 3.0 * SPEED_SCALE
// In the dry, B5 beats the timetable's conservative 3.0. On slippery rails
// both run at the cap. Restore that small buffer: across 30 guided starts
// Strict then costs about the same per leg as in the dry (scheduleWeather.test).
const SLIPPERY_REFERENCE_FACTOR = 1.02

/** How late you may be before it stops being "on time", in seconds. */
export const ON_TIME_TOLERANCE = 6
/** Past this, the arrival counts as a real delay and the score notices. */
export const LATE_TOLERANCE = 15
/**
 * The most credit a run can bank. A train does not depart before its time, so
 * without a cap a good driver simply accumulates a two-minute lead over a lap
 * and the timetable stops meaning anything for the second half.
 */
export const CREDIT_CAP = 25

/**
 * The fastest a train can physically cover `distance` from a stand to a stand.
 *
 * The first version of this divided distance by a fraction of line speed,
 * which produced a timetable nobody could keep: an average 422-unit hop was
 * allowed 23 seconds when accelerating and braking through it cannot be done
 * in under 40. A schedule has to be built from the train's own capabilities,
 * not from a guess about average speed.
 */
export function minimumRunTime(distance: number, maxSpeed: number): number {
  // Distance used getting up to line speed and back down again.
  const dAccel = (maxSpeed * maxSpeed) / (2 * ACCEL)
  const dBrake = (maxSpeed * maxSpeed) / (2 * BRAKE)
  if (dAccel + dBrake <= distance) {
    // Long enough to cruise: accelerate, hold, brake.
    return maxSpeed / ACCEL + maxSpeed / BRAKE + (distance - dAccel - dBrake) / maxSpeed
  }
  // Too short to reach line speed: a triangular run, peaking partway.
  const peak = Math.sqrt(distance / (1 / (2 * ACCEL) + 1 / (2 * BRAKE)))
  return peak / ACCEL + peak / BRAKE
}

/**
 * On a slippery grade the uphill start and downhill approach are asymmetric.
 * Step forward under P5 and backward from the mark under B5, using v² = u² + 2as.
 * The lower speed at each point permits both the start and the stop. This runs
 * only when booking a leg, never in the physics or HUD loops.
 */
function slipperyRunTime(track: Track, target: number, distance: number, maxSpeed: number, rail: RailCondition): number {
  const { power, brake } = serviceRates(rail)
  const steps = 96
  const dx = distance / steps
  const scale = 2 * dx * SPEED_SCALE
  const end = track.markerFor(target).tFraction
  const length = track.getLength()
  const limit = maxSpeed * maxSpeed
  const grades = new Float64Array(steps)
  const forward = new Float64Array(steps + 1)
  for (let i = 0; i < steps; i++) {
    grades[i] = track.gradeYAt(end - (distance - (i + 0.5) * dx) / length) * GRADE_ACCEL_KMH_S
    forward[i + 1] = Math.min(limit, forward[i] + scale * (power - grades[i]))
  }
  let backward = 0
  let nextSpeed = 0
  let seconds = 0
  for (let i = steps - 1; i >= 0; i--) {
    backward = Math.min(limit, backward + scale * (brake + grades[i]))
    const speed = Math.sqrt(Math.min(forward[i], backward))
    seconds += 2 * dx / (speed + nextSpeed)
    nextSpeed = speed
  }
  return seconds
}

export class Schedule {
  level: ScheduleLevel = 'normal'
  /** Real seconds since the run began. */
  elapsed = 0
  /** Target run time for the segment leaving station i, in seconds. */
  private runTarget = new Float64Array(N)
  /** Length of that same segment in world units — what turns "units still to run" into a share of its run time. */
  private segmentUnits = new Float64Array(N)
  /**
   * Scheduled arrival at station i, in seconds from the START OF A LAP. Entry
   * 0 is the largest, not the smallest: station 0 is where a lap ends.
   */
  private schedArrival = new Float64Array(N)
  /**
   * The real second the current lap's timetable starts from — the scheduled
   * departure from station 0. Every booked time is this plus a row of the
   * table above.
   *
   * The table used to be read as absolute, with nothing counting laps: from
   * the second lap on every stop was 27 minutes "late" (a whole lap; −90
   * points each, for the rest of the session), and on the first segment of
   * every run the chip read −26:55, because station 0's row holds a full lap.
   * Everything that moves a timetable now moves this one number: a completed
   * lap pushes it on, lead beyond CREDIT_CAP pulls it back, a teleport
   * re-anchors it.
   */
  private lapStart = 0
  /** Index of the station we are running toward. */
  private target = 1
  /** Seconds spent stopped at the current station. */
  private dwellElapsed = 0
  private dwellAllowance = DWELL_ALLOWANCE
  private stopped = false
  /** Delay recorded at the last arrival — what the toast reports. */
  lastArrivalDelay = 0
  /**
   * The leg being run: how long the timetable allows for it and how many
   * world units it covers. Normally the whole segment out of the previous
   * station; a teleport lands mid-line and books its own (see resync).
   */
  private legSeconds = 0
  private legUnits = 1
  /** World units still to run to the target, as of the last update(). */
  private unitsToTarget = 0
  private track: Track
  private rail: RailCondition = 'dry'
  private maxWorldSpeed = 0
  private margin = 1

  constructor(track: Track, maxWorldSpeed: number, level: ScheduleLevel = 'normal') {
    // Both turn fractional on the first crowded arrival (doubleFields.ts).
    const fields = ['lastArrivalDelay', 'dwellAllowance'] as const
    doubleFields(this as unknown as Record<(typeof fields)[number], number>, fields)
    this.track = track
    this.level = level
    this.rebuild(track, maxWorldSpeed)
    this.reset(1)
  }

  /**
   * Turns the ring's real geometry into run times: the calibrated time for
   * each segment, times the level's margin. The margin IS the difficulty.
   */
  rebuild(track: Track, maxWorldSpeed: number) {
    const len = track.getLength()
    this.track = track
    this.maxWorldSpeed = maxWorldSpeed
    this.margin = SCHEDULE_LEVELS.find((l) => l.id === this.level)!.margin
    for (let i = 0; i < N; i++) {
      const a = track.markerFor(i).tFraction
      const b = track.markerFor((i + 1) % N).tFraction
      const segment = ((((b - a) % 1) + 1) % 1) * len
      this.segmentUnits[i] = segment
      this.runTarget[i] = this.bookedRun(segment, (i + 1) % N)
    }
    this.recomputeArrivals()
  }

  /** What this level allows for `units` of track, stand to stand. */
  private bookedRun(units: number, target = this.target): number {
    const dry = minimumRunTime(units, this.maxWorldSpeed)
    if (this.rail === 'dry') return dry * this.margin
    const slippery = slipperyRunTime(this.track, target, units, this.maxWorldSpeed, this.rail)
    return Math.max(dry, slippery * SLIPPERY_REFERENCE_FACTOR) * this.margin
  }

  private recomputeArrivals() {
    let t = 0
    for (let i = 1; i <= N; i++) {
      t += this.runTarget[i - 1] + (i > 1 ? DWELL_ALLOWANCE : 0)
      this.schedArrival[i % N] = t
    }
  }

  /**
   * Changing the level changes what the REST of the run is judged against,
   * not what has already happened: the clock reads the same the instant
   * after as the instant before. Without that, tightening the timetable at
   * station 15 while on time put the train a minute late on the spot — a
   * minute Strict leaves no way to win back, at −90 a stop.
   */
  setLevel(level: ScheduleLevel, track: Track, maxWorldSpeed: number) {
    const before = this.delay()
    this.level = level
    this.rebuild(track, maxWorldSpeed)
    this.legSeconds = this.bookedRun(this.legUnits)
    this.lapStart += this.delay() - before
  }

  /** Retain the current delay exactly as for a level change, even after a jump. */
  setRailCondition(rail: RailCondition) {
    if (rail === this.rail) return
    this.rail = rail
    this.setLevel(this.level, this.track, this.maxWorldSpeed)
  }

  /** Restarts the clock — a fresh run, standing at the start of the leg into `target`. */
  reset(target: number) {
    this.elapsed = 0
    this.target = target
    this.dwellElapsed = 0
    this.dwellAllowance = DWELL_ALLOWANCE
    this.stopped = false
    this.lastArrivalDelay = 0
    this.bookSegmentLeg()
    // Zero is the departure for this leg, whichever leg it is.
    this.lapStart = this.legSeconds - this.schedArrival[target]
  }

  /** The ordinary leg: the whole segment out of the station before the target, nothing run yet. */
  private bookSegmentLeg() {
    const prev = (this.target - 1 + N) % N
    this.legSeconds = this.runTarget[prev]
    this.legUnits = this.segmentUnits[prev] || 1
    this.unitsToTarget = this.legUnits
  }

  /**
   * Aims the timetable at `station`. The train only ever runs forward, so a
   * station that sits EARLIER in the lap than the one it replaces can only
   * mean the lap wrapped: the next one starts where this one ended, plus
   * the dwell the timetable books at station 0 like at any other stop.
   */
  private aim(station: number) {
    if (lapOrder(station) < lapOrder(this.target)) this.lapStart += this.schedArrival[0] + DWELL_ALLOWANCE
    this.target = station
    this.bookSegmentLeg()
  }

  /** `unitsToTarget`: world units still to run to the target's stopping mark (0 at a stand there). */
  update(dt: number, stopped: boolean, unitsToTarget: number) {
    this.elapsed += dt
    if (stopped) this.dwellElapsed += dt
    this.stopped = stopped
    this.unitsToTarget = unitsToTarget
  }

  /**
   * Where the timetable says you should be right now, in seconds since the
   * start. While stopped it advances only for as long as the booked dwell
   * lasts: past that, every extra second of open doors is a second late.
   *
   * On the move it counts BACK from the booked arrival, by the share of the
   * leg still to run. Counting forward from the previous station's row was
   * what read station 0's — a whole lap — as the base of the first segment.
   */
  private scheduledNow(): number {
    const arrival = this.lapStart + this.schedArrival[this.target]
    if (this.stopped) return arrival + Math.min(this.dwellElapsed, this.dwellAllowance)
    return arrival - this.legSeconds * Math.min(1, Math.max(0, this.unitsToTarget / this.legUnits))
  }

  /** Positive = late, negative = ahead of the timetable. */
  delay(): number {
    return this.elapsed - this.scheduledNow()
  }

  /** Called when the train comes to a stand at `station`. */
  arrive(station: number, boardingSeconds = 0): number {
    // Already the target unless a release went unreported; aim() keeps the
    // lap count right even then.
    if (station !== this.target) this.aim(station)
    this.dwellElapsed = 0
    // Opening runs alongside boarding. Closing needs its own animation, plus
    // half a second each for the player's two door taps.
    this.dwellAllowance = Math.max(DWELL_ALLOWANCE, boardingSeconds + DOOR_ANIM_SECONDS + 1)
    this.stopped = true
    this.unitsToTarget = 0
    let delay = this.elapsed - (this.lapStart + this.schedArrival[station])
    // Bank only up to the cap; the rest is given back to the timetable, the
    // way waiting at the platform for your booked departure gives it back.
    if (delay < -CREDIT_CAP) {
      this.lapStart += delay + CREDIT_CAP
      delay = -CREDIT_CAP
    }
    this.lastArrivalDelay = delay
    return delay
  }

  /**
   * Called when the train is released toward `nextStation`: the doors have
   * finished closing, or it rolled through the platform without stopping.
   * Either way the timetable moves on with it — the dwell it books at a
   * station belongs to the lap whether or not anyone stood there for it.
   *
   * Released, not "closing": the train sits at the platform for the 1.4 s the
   * doors take, and calling this when they STARTED to move showed the next
   * station's arrival time against a train that had not left (−44 s on the
   * chip at every departure).
   */
  depart(nextStation: number) {
    // Pay only the extra boarding time used. Rushing a full platform or
    // skipping it cannot bank a larger lead than an ordinary short stop.
    this.lapStart += Math.max(0, Math.min(this.dwellElapsed, this.dwellAllowance) - DWELL_ALLOWANCE)
    this.aim(nextStation)
    this.dwellElapsed = 0
    this.dwellAllowance = DWELL_ALLOWANCE
    this.stopped = false
  }

  /**
   * After a teleport: the train is at a stand, `unitsToTarget` short of
   * `target`, and the timetable is rebuilt around that fact — the arrival is
   * due exactly one booked run of that distance from now. A jump is not a
   * delay, and it is not two minutes of credit either: the clock reads ON
   * TIME at the landing point and stays honest all the way in.
   *
   * It used to zero the clock against the landing's share of the SEGMENT,
   * which is a different question: a train dropped 300 units out, at a
   * stand, was booked a slice of a flying run to cover them. Every teleport
   * cost between four and ten seconds nobody could win back (the longer the
   * segment, the worse; where the landing sits before the previous station —
   * Nara, Takayama — the share clamped to zero), and one to station 1 read
   * the table's lap-long row and arrived 27 minutes late.
   */
  resync(target: number, unitsToTarget: number) {
    this.target = target
    this.dwellElapsed = 0
    this.dwellAllowance = DWELL_ALLOWANCE
    this.stopped = false
    this.legUnits = Math.max(1, unitsToTarget)
    this.legSeconds = this.bookedRun(this.legUnits)
    this.unitsToTarget = this.legUnits
    this.lapStart = this.elapsed + this.legSeconds - this.schedArrival[target]
  }

  /**
   * mm:ss with a sign, for the HUD. Under a minute it is bare seconds with the
   * language's own unit («12s», «12秒»); m:ss reads the same everywhere.
   */
  static format(seconds: number): string {
    // Inside a second either way the train is ON TIME, and it has to say so:
    // a bare «1s» with no sign read as a second of delay.
    if (Math.abs(seconds) <= 1) return `±${t('unit.seconds', { s: 0 })}`
    const sign = seconds < 0 ? '−' : '+'
    const abs = Math.abs(Math.round(seconds))
    const m = Math.floor(abs / 60)
    const s = abs % 60
    return `${sign}${m > 0 ? `${m}:${String(s).padStart(2, '0')}` : t('unit.seconds', { s })}`
  }
}
