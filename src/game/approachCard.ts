import { MAX_SPEED_KMH, Train, type BoardPass, type RailCondition } from './Train.ts'
import type { Track } from './Track.ts'
import { CAB_OFFSET } from './TrainConsist.ts'

// The 100 m sign stands 100 units before the station marker. Its plane
// passes the driver's eye while the train centre is still CAB_OFFSET back.
export const APPROACH_BOARD_UNITS = 100 + CAB_OFFSET
// finalBoard() is placed relative to the stopped cab itself. The eye
// crosses the enamel when the train centre is exactly 30 units short.
export const FINAL_BOARD_UNITS = 30

export interface PassageSpeeds {
  actual: number
  suggested: number
}

/** The driver may stop short and restart on different adhesion after
 * passing the plate. The receipt always uses the conditions at crossing. */
export function passageSpeeds(track: Track, station: number, pass: BoardPass | null): PassageSpeeds | null {
  return pass && {
    actual: Math.round(pass.speedKmh),
    suggested: approachCardKmh(track, station, pass.rail),
  }
}

/** One pencilled speed for passing the 100 m board. The cab reaches it
 * before the train centre does. Allow a short coast before a moderate
 * service application. The card never follows the player's speed or notch.
 * Recompute only on a lesson's change of station or adhesion. */
export function approachCardKmh(track: Track, station: number, rail: RailCondition): number {
  return boardKmh(track, station, rail, { unitsBefore: APPROACH_BOARD_UNITS, coastFrames: 42, stepKmh: 5 })
}

/** Speed to aim for at the last board with B3 already applied. At this
 * distance even a single km/h matters, so pick the closest whole speed. */
export function finalBoardKmh(track: Track, station: number, rail: RailCondition): number {
  return boardKmh(track, station, rail, { unitsBefore: FINAL_BOARD_UNITS, coastFrames: 0, stepKmh: 1 })
}

function boardKmh(
  track: Track, station: number, rail: RailCondition,
  { unitsBefore, coastFrames, stepKmh }: { unitsBefore: number, coastFrames: number, stepKmh: number },
): number {
  const trial = new Train(track)
  const dt = 1 / 60
  function stopError(kmh: number): number {
    trial.jumpToApproach(station, unitsBefore)
    trial.railCondition = rail
    trial.announcedArriving = true
    trial.speedKmh = kmh
    for (let frame = 0; frame < 60 * 90; frame++) {
      if (frame === coastFrames) trial.setNotch(-3)
      trial.update(dt)
      if (trial.lastStopResult) return trial.lastStopResult.errorUnits
      if (trial.speedKmh === 0) return -trial.distanceToTarget
    }
    return Infinity
  }

  // Bracket the platform mark, then take the closer stop.
  let low = 0
  let high = MAX_SPEED_KMH / stepKmh
  let before = -Infinity
  let after = Infinity
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    const error = stopError(mid * stepKmh)
    if (error <= 0) {
      low = mid
      before = error
    } else {
      high = mid
      after = error
    }
  }
  const rounded = (after < -before ? high : low) * stepKmh
  // Keep the easy-to-read value unless rounding eats most of the platform
  // tolerance, as it does on the icy descent into Shirakawa-go.
  if (stepKmh === 1 || Math.min(after, -before) <= 15) return rounded
  let best = rounded
  let miss = Math.min(after, -before)
  for (let speed = low * stepKmh + 1; speed < high * stepKmh; speed++) {
    const error = Math.abs(stopError(speed))
    if (error < miss) {
      miss = error
      best = speed
    }
  }
  return best
}
