import { Vector3 } from 'three'
import { AXLE_Z, BOGIE_Z, CAR_OFFSETS, CONSIST_LEN, NOSE_LEN } from './TrainConsist.ts'
import { MAX_SPEED_KMH, SPEED_SCALE, type Train } from './Train.ts'
import type { Track } from './Track.ts'
import { shortestLoopDelta } from './renderInterp.ts'

/** In each car's own frame, +X left, +Z forwards. Angles in radians. */
export interface RidePose {
  roll: number
  pitch: number
  sway: number
  heave: number
}

const limit = (x: number, max: number) => Math.min(max, Math.max(-max, x))

/** Wind on the right face. The pressure front pushes the body to the
 * left, followed by a softer suction and a brief release at the tail.
 * The forcing travels along the cars, independently of camera and fps. */
export function passingPressure(gap: number, closingSpeed: number) {
  const length = CONSIST_LEN + NOSE_LEN * 2
  if (gap > 16 || gap < -length - 16 || closingSpeed <= 0) return 0
  const nose = Math.max(0, 1 - Math.abs(gap) / 6)
  const suction = Math.max(0, 1 - Math.abs(gap + 9) / 12)
  const tail = Math.max(0, 1 - Math.abs(gap + length) / 8)
  return Math.min(1, (closingSpeed / 40) ** 2) * (nose - 0.64 * suction + 0.58 * tail)
}

/** Unit-mass damped spring, semi-implicit Euler at the train's fixed 60 Hz. */
class Spring {
  previous = 0
  value = 0
  velocity = 0

  step(target: number, frequency: number, damping: number, dt: number) {
    this.previous = this.value
    const w = frequency * 2 * Math.PI
    this.velocity += (w * w * (target - this.value) - 2 * damping * w * this.velocity) * dt
    this.value += this.velocity * dt
    if (target === 0 && Math.abs(this.value) + Math.abs(this.velocity) < 1e-6) this.reset()
  }

  sample(alpha: number, scale: number, max: number) {
    return limit(this.previous + (this.value - this.previous) * alpha, max) * scale
  }

  reset() {
    this.previous = this.value = this.velocity = 0
  }
}

class Suspension {
  readonly roll = new Spring()
  readonly pitch = new Spring()
  readonly sway = new Spring()
  readonly heave = new Spring()
  readonly pose: RidePose = { roll: 0, pitch: 0, sway: 0, heave: 0 }

  sample(alpha: number, scale: number) {
    this.pose.roll = this.roll.sample(alpha, scale, 0.021)
    this.pose.pitch = this.pitch.sample(alpha, scale, 0.0032)
    this.pose.sway = this.sway.sample(alpha, scale, 0.014)
    this.pose.heave = this.heave.sample(alpha, scale, 0.009)
  }

  reset() {
    this.roll.reset()
    this.pitch.reset()
    this.sway.reset()
    this.heave.reset()
    this.sample(1, 0)
  }
}

type TrainStep = Pick<Train, 'progressFraction' | 'prevProgressFraction' | 'speedKmh' | 'prevSpeedKmh'>
export interface RailContact { joint: number; trailing: boolean; strength: number }

/**
 * Secondary motion only. Never feeds back into the timetable, adhesion or stop solver.
 * All axles meet the same joints, including at the seam. Distances use the game's
 * track units. Whole cycles around the loop keep the alignment profile continuous.
 */
export class TrainRide {
  private readonly track: Track
  private readonly length: number
  private readonly carriage: boolean
  readonly jointSpacing: number
  readonly jointOffset: number
  private readonly before = new Vector3()
  private readonly after = new Vector3()
  private readonly springs = CAR_OFFSETS.map(() => new Suspension())
  readonly cars = this.springs.map(s => s.pose)
  private readonly nod = new Spring()
  private readonly lean = new Spring()
  private readonly lateralLag = new Spring()
  private readonly seat = new Spring()
  headPitch = 0
  headRoll = 0
  headSway = 0
  headHeave = 0
  strikeJoint = 0
  strikeTrailing = false
  private strike = 0
  private lastGap = Infinity
  private passingImpact = 0
  private rearPending = false
  private readonly rear = { joint: 0, trailing: false, strength: 0 }

  constructor(track: Track, carriage = true) {
    this.carriage = carriage
    this.track = track
    this.length = track.getLength()
    this.jointSpacing = this.length / Math.round(this.length / 25)
    // At the initial platform, leave a quarter rail ahead of the first axle.
    // One fixed grid for the entire loop, including every other car and stop.
    const firstAxle = track.markerFor(0).tFraction * this.length + CAR_OFFSETS[0] + BOGIE_Z + AXLE_Z
    this.jointOffset = (firstAxle + this.jointSpacing / 4) % this.jointSpacing
  }

  reset() {
    for (const car of this.springs) car.reset()
    this.nod.reset()
    this.lean.reset()
    this.seat.reset()
    this.lateralLag.reset()
    this.headSway = this.headHeave = this.strikeJoint = 0
    this.strikeTrailing = false
    this.lastGap = Infinity
    this.passingImpact = 0
    this.rearPending = false
    this.headPitch = this.headRoll = this.strike = 0
  }

  /** Consume once per rendered frame. Never replay a backlog after a stall. */
  takeStrike(): number {
    const strength = this.strike
    this.strike = 0
    return strength
  }

  /** A single nose-to-nose pulse, even across several physics ticks. */
  takePassingImpact(): number {
    const strength = this.passingImpact
    this.passingImpact = 0
    return strength
  }

  /** The far end of this car reaches the same rail later. No delayed
   * playback timer and no extra haptic. Reuse this record each frame. */
  takeRearStrike(): Readonly<RailContact> | undefined {
    if (!this.rearPending) return
    this.rearPending = false
    return this.rear
  }

  private bogie(s: Suspension, z: number, travel: number, speed: number, front: boolean, audible: boolean) {
    // At most one axle of this bogie crosses per tick (0.51 u vs 1.90 u).
    z -= this.jointOffset
    const first = Math.floor((z + AXLE_Z) / this.jointSpacing)
    const leading = first !== Math.floor((z + AXLE_Z - travel) / this.jointSpacing)
    const joint = leading ? first : Math.floor((z - AXLE_Z) / this.jointSpacing)
    if (!leading && joint === Math.floor((z - AXLE_Z - travel) / this.jointSpacing)) return
    const phase = 2 * Math.PI * joint * this.jointSpacing / this.length
    const strength = (0.88 + 0.12 * Math.sin(phase * 137)) * (leading ? 1 : 0.81)
    const hit = strength * speed
    s.heave.velocity += 0.057 * hit
    s.pitch.velocity += (front ? -0.009 : 0.009) * hit
    s.roll.velocity += 0.021 * hit * Math.sin(phase * 89)
    if (audible && !front) {
      if (!this.rearPending || strength > this.rear.strength) {
        this.rearPending = true
        this.rear.joint = joint
        this.rear.trailing = !leading
        this.rear.strength = strength
      }
    } else if (audible) {
      // The leading wheelset compresses the seat before its rebound.
      this.seat.velocity -= 0.102 * hit
      if (strength > this.strike) {
        this.strike = strength
        this.strikeTrailing = !leading
        this.strikeJoint = joint
      }
    }
  }

  step(train: TrainStep, dt: number, gap = Infinity, closingSpeed = 0) {
    const v = train.speedKmh * SPEED_SCALE
    const speed = train.speedKmh / MAX_SPEED_KMH
    const travel = shortestLoopDelta(train.prevProgressFraction, train.progressFraction) * this.length
    if (travel < -1e-6 || travel > MAX_SPEED_KMH * SPEED_SCALE * dt + 1e-6) {
      this.reset()
      return
    }
    if (this.lastGap > 0 && Number.isFinite(this.lastGap) && gap <= 0 && closingSpeed > 0) {
      this.passingImpact = Math.min(1, closingSpeed / 40)
    }
    this.lastGap = gap
    // finalizeStop snaps the final few km/h to zero. Release the springs at
    // rest instead of interpreting that bookkeeping as enormous deceleration.
    const braking = v === 0 ? 0 : limit((train.prevSpeedKmh - train.speedKmh) / (3.6 * dt), 1.8)
    if (speed < 0.06) {
      this.strike = 0
      this.rearPending = false
    }
    const d = BOGIE_Z / this.length
    for (let i = 0; i < this.springs.length; i++) {
      const s = this.springs[i]
      const z = train.progressFraction * this.length + CAR_OFFSETS[i]
      const t = z / this.length
      let lateral = 0
      let uneven = 0
      let vertical = 0
      if (v > 0) {
        const a = this.track.tangentAt(t - d, this.before).setY(0).normalize()
        const b = this.track.tangentAt(t + d, this.after).setY(0).normalize()
        // Signed lateral acceleration v² / radius, positive on a left bend.
        lateral = limit(v * v * (a.z * b.x - a.x * b.z) / (2 * BOGIE_Z), 1.4)
        const phase = 2 * Math.PI * t
        uneven = speed * (Math.sin(phase * 213) + 0.42 * Math.sin(phase * 349 + 0.7))
        vertical = speed * (Math.sin(phase * 487) + 0.46 * Math.sin(phase * 811))
        if (speed >= 0.06 && travel > 0) {
          this.bogie(s, z + BOGIE_Z, travel, speed, true, i === 0)
          this.bogie(s, z - BOGIE_Z, travel, speed, false, i === 0)
        }
      }
      // A sharp lateral load as the trains meet. Drive the actual coach
      // springs harder, leaving their end stops and the track profile alone.
      const gust = this.carriage ? 2.85 * passingPressure(gap + CAR_OFFSETS[0] - CAR_OFFSETS[i], closingSpeed) : 0
      // Long-wave cross level is most apparent when gathering speed.
      // Leave axle impacts and the suspension travel limits untouched.
      const gain = this.carriage ? 1 + 0.54 * (1 - 0.65 * speed) : 1
      // More of the slow lateral rocking, half as much extra lift. Scale
      // the rail profile, never joint impacts, braking, passing air or limits.
      const lateralGain = this.carriage ? gain * 1.16 : 1
      const liftGain = this.carriage ? gain * 1.08 : 1
      uneven *= lateralGain
      s.roll.step(0.0105 * lateral + 0.0065 * uneven - 0.014 * gust, 0.94, 0.46, dt)
      s.sway.step(-0.006 * lateral - 0.007 * uneven + 0.012 * gust, 1.16, 0.55, dt)
      s.heave.step(0.0038 * vertical * liftGain, 1.84, 0.42, dt)
      s.pitch.step(0.00155 * braking + 0.00055 * vertical, 1.26, 0.5, dt)
      if (i === 0) {
        // The driver's weight shifts a little later than the car, with a
        // small counter-roll to steady the horizon. Free look stays separate.
        // A seated driver follows the coach with a lag. Different spatial
        // wavelengths for cross-level and vertical irregularities let the
        // instruments move against the horizon without shaking the HUD.
        // Whole wavelengths around the loop keep the ride continuous.
        const phase = 2 * Math.PI * t
        const activity = speed * (1.65 - 0.65 * speed)
        const drift = activity * lateralGain * (0.65 * Math.sin(phase * 257) + 0.35 * Math.sin(phase * 409))
        const rise = activity * liftGain * (0.68 * Math.sin(phase * 331) + 0.32 * Math.sin(phase * 617))
        this.lateralLag.step(0.014 * drift - 0.005 * lateral - 0.07 * s.sway.velocity - 0.011 * gust, 1.18, 0.58, dt)
        this.seat.step(0.009 * rise - 0.048 * s.heave.velocity, 1.66, 0.49, dt)
        this.nod.step(0.0072 * braking - 0.052 * s.heave.velocity + 0.0038 * rise + 0.0025 * gust, 1.5, 0.52, dt)
        this.lean.step(-0.27 * s.roll.value - 0.046 * s.roll.velocity + 0.0034 * drift, 1.3, 0.61, dt)
      }
    }
  }

  sample(alpha: number, scale: number) {
    for (let i = 0; i < this.springs.length; i++) this.springs[i].sample(alpha, scale)
    this.headPitch = this.nod.sample(alpha, scale, 0.011)
    this.headRoll = this.lean.sample(alpha, scale, 0.006)
    this.headSway = this.lateralLag.sample(alpha, scale, 0.017)
    this.headHeave = this.seat.sample(alpha, scale, 0.013)
  }
}
