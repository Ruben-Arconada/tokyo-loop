import { Vector3 } from 'three'
import { STATIONS } from '../data/stations.ts'
import type { Track } from './Track.ts'
import { CONSIST_LEN, NOSE_LEN, CONTACT_WIRE_Y, type ContactWire } from './TrainConsist.ts'
import { SPEED_SCALE } from './Train.ts'
import { shortestLoopDelta } from './renderInterp.ts'
import { CORRIDOR } from './corridorLayout.ts'

/** Both pairs of stations have left platforms and flat approaches. A passing
 * loop starts before the first platform and rejoins beyond the second. */
const RUNS = [
  ['nagoya', 'himeji'],
  ['shizuoka', 'yokkaichi'],
] as const
export const PARALLEL = 5.6
export const TURNOUT_END = 168
const FULL_WIDTH = 66
export const TRAIN_LENGTH = CONSIST_LEN + 2 * NOSE_LEN
export function fenceShift(offset: number) {
  return 0.48 * offset
}
export function mastShift(offset: number) {
  return 0.55 * offset
}
export interface PassingSection {
  start: number
  span: number
  cruise: number
}

export class PassingLine {
  readonly sections: PassingSection[]
  readonly length: number
  private readonly main: Track
  private readonly tangent = new Vector3()
  private readonly back = new Vector3()
  private mainWire?: ContactWire

  useWire(wire: ContactWire) {
    this.mainWire = wire
  }

  /** Transition to the sag of the main wire at each switch blade. The
   * roof and the visible conductor sample the same height in reverse. */
  centreY(reverse: number) {
    const gap = this.offset(-reverse)
    if (!this.mainWire || gap > 0.6) return CONTACT_WIRE_Y
    const blend = gap / 0.6
    return this.mainWire.centreY(-reverse) * (1 - blend) + CONTACT_WIRE_Y * blend
  }

  constructor(track: Track) {
    this.main = track
    this.length = track.getLength()
    this.sections = RUNS.map(([from, to], i) => {
      const n = STATIONS.findIndex((s) => s.placeId === from)
      const next = STATIONS[n + 1]
      if (n < 0 || next?.placeId !== to || STATIONS[n].doorSide !== 'left' || next.doorSide !== 'left')
        throw Error('Passing loop needs two adjacent left-door platforms')
      const start = track.markerFor(n).tFraction
      return { start, span: (track.markerFor(n + 1).tFraction - start) * this.length, cruise: (i ? 63 : 54) * SPEED_SCALE }
    })
  }

  getLength() {
    return this.length
  }

  /** Footpaths and bicycles stay on the street side of the widened fence,
   * including where it is interrupted by a yard or an authored entrance. */
  insideFence(t: number, lateral: number, radius: number) {
    if (lateral < 0 || lateral > CORRIDOR.fence.right + fenceShift(PARALLEL) + radius + 0.32) return false
    const gap = this.offset(t)
    return gap > 0 && lateral < CORRIDOR.fence.right + fenceShift(gap) + radius + 0.32
  }

  /** Positive = right of the player. Masts, fences, sleepers and vehicles
   * all follow this same easing, including the seam just before Nagoya. */
  offset(t: number) {
    for (const section of this.sections) {
      const s = shortestLoopDelta(section.start, t) * this.length
      const end = Math.max(-s, s - section.span)
      if (end >= TURNOUT_END) continue
      const x = Math.min(1, (TURNOUT_END - end) / (TURNOUT_END - FULL_WIDTH))
      return PARALLEL * x * x * (3 - 2 * x)
    }
    return 0
  }

  // The passing train's own progress increases in the reverse direction.
  pointAt(reverse: number, out = new Vector3()) {
    const t = -reverse
    const f = this.main.tangentAt(t, this.tangent)
    const p = this.main.pointAt(t, out)
    const x = this.offset(t)
    p.x -= x * f.z
    p.z += x * f.x
    return p
  }

  tangentAt(reverse: number, out = new Vector3()) {
    const h = 0.6 / this.length
    this.pointAt(reverse - h, this.back)
    return this.pointAt(reverse + h, out)
      .sub(this.back)
      .normalize()
  }
}

/** Train waiting on the far running line. Its driver sets off as soon as
 * our train has moved out. Once released it keeps its own clock, even if
 * the player coasts or brakes to a standstill. One movement per traversal. */
export class PassingService {
  private readonly line: PassingLine
  private section?: PassingSection
  private elapsed = 0
  private last = 0
  private position = 0
  private speed = 0
  private anchor = 0
  gap = Infinity
  closingSpeed = 0
  reverseProgress = 0

  constructor(line: PassingLine) {
    this.line = line
  }

  reset() {
    this.section = undefined
    this.elapsed = this.last = this.position = this.speed = this.closingSpeed = 0
    this.gap = Infinity
  }

  step(progress: number, dt: number) {
    const length = this.line.length
    let selected: PassingSection | undefined
    let s = 0
    for (const section of this.line.sections) {
      s = shortestLoopDelta(section.start, progress) * length
      if (s >= -480 && s <= section.span + 750) {
        selected = section
        break
      }
    }
    if (selected !== this.section) {
      this.reset()
      // Starting a new game at the far platform must not conjure a train
      // beside the cab. Only a service that approached it can continue past.
      if (selected && s > selected.span - TRAIN_LENGTH) return
      this.section = selected
      if (selected) {
        this.anchor = selected.start
        this.last = this.position = selected.span
      }
    }
    if (!selected) return
    this.last = this.position
    if (s > 6 && dt > 0) {
      // Constant acceleration, then line speed. No catch-up or repositioning.
      const duration = 16
      this.elapsed += dt
      const ramp = Math.min(duration, this.elapsed)
      this.speed = (selected.cruise * ramp) / duration
      this.position = selected.span - selected.cruise * ((ramp * ramp) / (2 * duration) + this.elapsed - ramp)
    }
  }

  /** Signed nose-to-nose distance feeds both air pressure and sound. */
  sample(progress: number, kmh: number, alpha: number) {
    if (this.section) {
      const other = this.last + (this.position - this.last) * alpha
      const distance = other - shortestLoopDelta(this.anchor, progress) * this.line.length
      if (distance > -750 && distance < 850) {
        this.reverseProgress = -this.anchor - other / this.line.length
        this.gap = distance - TRAIN_LENGTH
        this.closingSpeed = this.speed + kmh * SPEED_SCALE
        return true
      }
    }
    this.gap = Infinity
    this.closingSpeed = 0
    return false
  }
}
