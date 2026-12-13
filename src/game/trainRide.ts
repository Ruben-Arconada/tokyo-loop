import { Vector3 } from 'three'
import { AXLE_Z, BOGIE_Z, CAR_OFFSETS } from './TrainConsist.ts'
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

/**
 * Secondary motion only. Never feeds back into the timetable, adhesion or stop solver.
 * All axles meet the same joints, including at the seam. Distances use the game's
 * track units. Whole cycles around the loop keep the alignment profile continuous.
 */
export class TrainRide {
  private readonly track: Track
  private readonly length: number
  readonly jointSpacing: number
  readonly jointOffset: number
  private readonly before = new Vector3()
  private readonly after = new Vector3()
  private readonly springs = CAR_OFFSETS.map(() => new Suspension())
  readonly cars = this.springs.map(s => s.pose)
  private readonly nod = new Spring()
  private readonly lean = new Spring()
  headPitch = 0
  headRoll = 0
  private strike = 0

  constructor(track: Track) {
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
    this.headPitch = this.headRoll = this.strike = 0
  }

  /** Consume once per rendered frame. Never replay a backlog after a stall. */
  takeStrike(): number {
    const strength = this.strike
    this.strike = 0
    return strength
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
    if (audible) this.strike = Math.max(this.strike, strength)
  }

  step(train: TrainStep, dt: number) {
    const v = train.speedKmh * SPEED_SCALE
    const speed = train.speedKmh / MAX_SPEED_KMH
    const travel = shortestLoopDelta(train.prevProgressFraction, train.progressFraction) * this.length
    if (travel < -1e-6 || travel > MAX_SPEED_KMH * SPEED_SCALE * dt + 1e-6) {
      this.reset()
      return
    }
    // finalizeStop snaps the final few km/h to zero. Release the springs at
    // rest instead of interpreting that bookkeeping as enormous deceleration.
    const braking = v === 0 ? 0 : limit((train.prevSpeedKmh - train.speedKmh) / (3.6 * dt), 1.8)
    if (speed < 0.06) this.strike = 0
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
          this.bogie(s, z - BOGIE_Z, travel, speed, false, false)
        }
      }
      s.roll.step(0.0105 * lateral + 0.0065 * uneven, 0.94, 0.46, dt)
      s.sway.step(-0.006 * lateral - 0.007 * uneven, 1.16, 0.55, dt)
      s.heave.step(0.0038 * vertical, 1.84, 0.42, dt)
      s.pitch.step(0.00155 * braking + 0.00055 * vertical, 1.26, 0.5, dt)
      if (i === 0) {
        // The driver's weight shifts a little later than the car, with a
        // small counter-roll to steady the horizon. Free look stays separate.
        this.nod.step(0.0058 * braking - 0.046 * s.heave.velocity, 1.5, 0.52, dt)
        this.lean.step(-0.27 * s.roll.value - 0.046 * s.roll.velocity, 1.3, 0.61, dt)
      }
    }
  }

  sample(alpha: number, scale: number) {
    for (let i = 0; i < this.springs.length; i++) this.springs[i].sample(alpha, scale)
    this.headPitch = this.nod.sample(alpha, scale, 0.011)
    this.headRoll = this.lean.sample(alpha, scale, 0.006)
  }
}
