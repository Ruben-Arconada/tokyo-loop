import { CONSIST_LEN, NOSE_LEN } from './TrainConsist.ts'
import { SPEED_SCALE } from './Train.ts'

// Distances refer to the centre of the three-car consist. Camera offsets,
// the clock speed and drawing a second view must never move the gates.
export const CLEAR_TAIL = CONSIST_LEN / 2 + NOSE_LEN + 7
export const GATE_X = 5.7
export const STOP = -9.65 // centre of first car, 1.7 u shy of the arm at maximum length
export const RUN = 21.6 // car centres wrap inside the two dark covered approaches
const FOLLOW = 5.85
const CRUISE = 6.8
const BRAKE = 4.7
const COMMITTED = STOP - (CRUISE * CRUISE) / (2 * BRAKE) - 0.45
const car = (s: number) => ({ s, v: CRUISE, through: false, braking: false, reaction: 0 })

export class Fumikiri {
  // Position increases with direction of travel, through 0 on the tracks.
  readonly cars = [car(-17), car(4), car(13), car(-8)]
  private previous = Infinity
  private elapsed = 0
  private closing = false
  private phase = 0
  alarm = false
  closed = 0
  blink = false

  private drive(i: number, dt: number, stop: boolean) {
    const a = this.cars[i],
      b = this.cars[i ^ 1]
    // The second driver reacts to the first, not to the lever on the
    // opposite side of the road. The two queues never launch in lockstep.
    if (stop && a.v === 0) a.reaction = (i < 2 ? 0.36 : 0.12) + (a.s < STOP - 2 ? 0.41 : 0)
    if (!stop && a.reaction > 0) {
      a.reaction -= dt
      return
    }
    let limit = stop && !a.through ? STOP : Infinity
    // A follower leaving the queue has to accelerate behind the first car.
    // Once the leader exits, the next pair already has room to emerge.
    if (b.s > a.s) limit = Math.min(limit, b.s - FOLLOW)
    const gap = Math.max(0, limit - a.s)
    const target = Math.min(CRUISE, Math.sqrt(2 * BRAKE * gap))
    const speed = Math.min(target, a.v + 2.45 * dt)
    a.braking = speed < a.v || speed < 0.1
    a.s += Math.min(gap, dt * (speed + a.v) * 0.5)
    a.v = speed
    if (a.s >= RUN) {
      a.s -= RUN * 2
      a.through = false
    }
  }

  update(dt: number, d: number, kmh: number) {
    const jump = Math.abs(this.previous - d) > 8
    this.previous = d
    if (Math.abs(d) > 440 && !this.alarm && !this.closed) return
    const v = kmh * SPEED_SCALE
    const warning = Math.max(128, 48 + 5.35 * v)
    const lower = Math.max(88, 52 + 2.35 * v)
    const ahead = d > -CLEAR_TAIL
    const active = ahead && (this.alarm && !jump ? d < 245 : d <= warning)
    if (jump) {
      // Teleports can land right over the road. Never initialise a car
      // between the rails or an arm upright through an arriving train.
      this.alarm = this.closing = active
      this.elapsed = 0
      this.phase = active ? 1 : 0
      for (let i = 0; i < 4; i++) {
        const a = this.cars[i]
        a.through = false
        a.v = active ? 0 : CRUISE
        a.braking = active
        a.reaction = 0
        a.s = active ? STOP - FOLLOW * (i % 2) : -17 + (i % 2) * RUN + (i > 1 ? 8 : 0)
      }
    }
    if (active && !this.alarm) {
      // A driver already too close to stop finishes crossing, on the exit
      // half of the carriageway. Only the entrance half has a moving arm.
      for (const a of this.cars) a.through = a.s > COMMITTED
      this.elapsed = 0
    }
    this.alarm = active
    if (active) this.elapsed += dt
    this.closing = active && (this.closing || d <= lower || this.elapsed >= 6)
    this.blink = active && Math.sin(this.elapsed * Math.PI * 2.8) > 0
    this.phase = this.closing ? Math.min(1, this.phase + dt / 2.25) : Math.max(0, this.phase - dt / 2.05)
    this.closed = this.phase * this.phase * (3 - 2 * this.phase)
    if (!dt) return
    // In particular a queued driver waits through the entire opening.
    const stop = active || this.phase > 0
    for (let i = 0; i < 4; i += 2) {
      const first = this.cars[i].s > this.cars[i + 1].s ? i : i + 1
      this.drive(first, dt, stop)
      this.drive(first ^ 1, dt, stop)
    }
  }
}
