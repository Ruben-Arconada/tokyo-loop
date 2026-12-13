import { STATIONS } from '../data/stations.ts'
import type { Track } from './Track.ts'
import type { CameraMode } from './cameraModes.ts'
import { shortestLoopDelta } from './renderInterp.ts'

interface PlatformMix {
  level: number
  pan: number
  stationDistance: number
  trainDistance: number
}

// The tracking cameras ride with the train. CCTV stays where it is mounted,
// including while it holds the departing train before handing over to the next stop.
export function platformSound(
  out: PlatformMix, track: Pick<Track, 'markerFor' | 'getLength'>, progress: number,
  current: number, target: number, view: CameraMode, platform: number, yaw: number,
) {
  const length = track.getLength()
  let index = platform
  if (view === 'platform') {
    out.trainDistance = Math.abs(shortestLoopDelta(progress, track.markerFor(platform).tFraction)) * length
    out.stationDistance = 0
    out.pan = 0
  } else {
    // A precise stop may be just short of the marker, even across the loop seam.
    const from = Math.abs(shortestLoopDelta(progress, track.markerFor(current).tFraction))
    const to = Math.abs(shortestLoopDelta(progress, track.markerFor(target).tFraction))
    index = from < to ? current : target
    out.stationDistance = Math.min(from, to) * length
    out.trainDistance = 0
    const side = STATIONS[index].doorSide === 'left' ? -0.55 : 0.55
    out.pan = side * (view === 'exterior' ? -Math.sin(yaw) : 1)
  }
  out.level = Math.max(0, 1 - out.stationDistance / 180) * (STATIONS[index].landmark ? 1 : 0.55)
}
