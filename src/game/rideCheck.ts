import { STATIONS, type StationDef } from '../data/stations.ts'

/** One fixed route, available only before boarding. Never accept coordinates,
 * a destination, or a score from a link. The lab tools stay in development. */
function leg(place: StationDef['placeId'], from: number, until = 10, exterior = false) {
  return { station: STATIONS.findIndex(s => s.placeId === place), from, until, exterior }
}

export const CHECK_ROUTE = [
  leg('himeji', 340), // Includes the approaching JL 302.
  leg('hiroshima', 218),
  leg('beppu', 634, 95), // Both mouths, with time to see daylight again.
  leg('beppu', 634, 95, true),
  leg('hirosaki', 236),
  leg('kurashiki', 218),
] as const

export const CHECK_SPEED = 90

/** Mean FPS over elapsed time, nearest-rank p95, and raw hitch counts.
 * Sorting happens once the animation loop has stopped, never while driving. */
export function frameSummary(intervals: readonly number[]) {
  const values = [...intervals].sort((a, b) => a - b)
  const ms = values.reduce((sum, dt) => sum + dt, 0)
  return {
    frames: values.length,
    ms,
    fps: ms > 0 ? 1000 * values.length / ms : 0,
    p95: values[Math.ceil(values.length * .95) - 1] ?? 0,
    over50: values.filter(dt => dt > 50).length,
    worst: values.at(-1) ?? 0,
  }
}

export type RideReport = {
  total: ReturnType<typeof frameSummary>
  legs: ReturnType<typeof frameSummary>[]
  width: number
  height: number
  muted: boolean
}

export type CheckViewer = {
  progress: (index: number) => void
  done: (report: RideReport | null) => void
}

/**
 * A slow first draw may span the entire second without advancing the ride.
 * Give each interval at most 250 ms of warmup credit, matching the maximum
 * catch-up of 15 simulation steps. Keep the uncut time in the tour report.
 * Both tools count the interval crossing the threshold as part of entry.
 */
export class ApproachClock {
  private warmup = 0

  consume(ms: number): 'ignore' | 'entry' | 'travel' {
    if (!Number.isFinite(ms) || ms <= 0) return 'ignore'
    if (this.warmup >= 1000) return 'travel'
    this.warmup += Math.min(ms, 250)
    return 'entry'
  }

  reset() { this.warmup = 0 }
}

export class RideCheck {
  private readonly intervals = CHECK_ROUTE.map((): number[] => [])
  private index = 0
  private readonly clock = new ApproachClock()
  readonly width: number
  readonly height: number
  readonly viewer: CheckViewer

  constructor(viewer: CheckViewer, width: number, height: number) {
    this.viewer = viewer
    this.width = width
    this.height = height
  }

  get leg() { return CHECK_ROUTE[this.index] }

  /** Called before the next physics step. The raw delta describes the image
   * just drawn. Drop the first second of every scene (including the cut), so
   * uploads from switching to a distant station aren't counted as hitches. */
  sample(ms: number, remaining: number): 'continue' | 'advance' | 'finish' {
    if (this.clock.consume(ms) === 'travel') this.intervals[this.index].push(ms)
    if (remaining > this.leg.until) return 'continue'
    if (this.index === CHECK_ROUTE.length - 1) return 'finish'
    this.index++
    this.clock.reset()
    return 'advance'
  }

  showProgress() {
    this.viewer.progress(this.index)
  }

  report(muted: boolean): RideReport | null {
    if (this.intervals.some(frames => frames.length === 0)) return null
    return {
      total: frameSummary(this.intervals.flat()),
      legs: this.intervals.map(frameSummary),
      width: this.width,
      height: this.height,
      muted,
    }
  }
}
