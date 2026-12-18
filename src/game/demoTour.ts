import { STATIONS, type StationDef } from '../data/stations.ts'
import type { CameraMode } from './cameraModes.ts'
import { ApproachClock, frameSummary } from './rideCheck.ts'

// One camera per approach. Keep the shot on the same side of the line and
// stop before the train can miss the station or create a stop result.
function shot(place: StationDef['placeId'], hour: number, camera: CameraMode,
  from: number, until: number, speed: number, yaw = 0, pan = 0, pitch = 0) {
  const station = STATIONS.findIndex(s => s.placeId === place)
  if (station < 0) throw Error('Estación desconocida')
  return { place, station, hour, camera, from, until, speed, yaw, pan, pitch }
}

export const TOUR = [
  shot('hirosaki', 7.25, 'exterior', 305, 46, 64, 1.94, -.24, .085),
  shot('himeji', 10.5, 'cab', 340, 12, 81),
  shot('takayama', 13, 'exterior', 205, 30, 48, -1.05, -.34, .50),
  shot('kurashiki', 17.65, 'exterior', 315, 52, 68, 1.20, .25, .12),
  shot('nara', 17.85, 'platform', 108, 8, 34),
  shot('beppu', 18.25, 'cab', 634, 95, 90),
  shot('dotonbori', 18.75, 'exterior', 311, 54, 68, -.75, .32, .19),
  shot('tokyo', 21, 'cab', 265, 10, 64),
] as const

export function angle(s: typeof TOUR[number], remaining: number) {
  const t = Math.max(0, Math.min(1, (s.from - remaining) / (s.from - s.until)))
  return s.yaw + s.pan * (t*t*(3-2*t))
}

// Measure the previous presented scene, including the cost of switching to
// it. Also retain steady travel separately so the cut cannot hide a hitch.
export class TourMeter {
  index = 0
  lap = 1
  private samples: number[] = []
  private readonly clock = new ApproachClock()
  private cut = 0
  private slowest = 0
  private at = 0
  get shot() { return TOUR[this.index] }
  sample(ms: number, remaining: number, skip = false) {
    const part = this.clock.consume(ms)
    if (part !== 'ignore') {
      this.samples.push(ms)
      if (part === 'entry') this.cut++
      if (ms > this.slowest) { this.slowest = ms; this.at = remaining }
    }
    if (!skip && remaining > this.shot.until) return
    const result = {
      lap: this.lap, index: this.index, ...this.shot, skipped: skip,
      slowestAt: Math.round(this.at), total: frameSummary(this.samples),
      entry: frameSummary(this.samples.slice(0, this.cut)),
      travel: frameSummary(this.samples.slice(this.cut)),
    }
    this.index = (this.index + 1) % TOUR.length
    if (!this.index) this.lap++
    this.clock.reset()
    this.samples.length = this.cut = this.slowest = this.at = 0
    return result
  }
}
