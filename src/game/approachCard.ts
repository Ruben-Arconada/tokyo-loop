import { MAX_SPEED_KMH, Train, type RailCondition } from './Train.ts'
import type { Track } from './Track.ts'
import { CAB_OFFSET } from './TrainConsist.ts'

/** One pencilled speed for passing the final board. The cab reaches it
 * before the train centre does. Allow a short coast before a moderate
 * service application. The card never follows the player's speed or notch.
 * Recompute only on a lesson's change of station or adhesion. */
export function approachCardKmh(track: Track, station: number, rail: RailCondition): number {
  const trial = new Train(track)
  const dt = 1 / 60
  function stopError(kmh: number): number {
    trial.jumpToApproach(station, 100 + CAB_OFFSET)
    trial.railCondition = rail
    trial.announcedArriving = true
    trial.speedKmh = kmh
    for (let frame = 0; frame < 60 * 90; frame++) {
      if (frame === 42) trial.setNotch(-3)
      trial.update(dt)
      if (trial.lastStopResult) return trial.lastStopResult.errorUnits
      if (trial.speedKmh === 0) return -trial.distanceToTarget
    }
    return Infinity
  }

  // Bracket the platform mark in 5 km/h steps, then take the closer stop.
  let low = 0
  let high = MAX_SPEED_KMH / 5
  let before = -Infinity
  let after = Infinity
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    const error = stopError(mid * 5)
    if (error <= 0) {
      low = mid
      before = error
    } else {
      high = mid
      after = error
    }
  }
  const rounded = (after < -before ? high : low) * 5
  // Keep the easy-to-read value unless rounding eats most of the platform
  // tolerance, as it does on the icy descent into Shirakawa-go.
  if (Math.min(after, -before) <= 15) return rounded
  let best = rounded
  let miss = Math.min(after, -before)
  for (let speed = low * 5 + 1; speed < high * 5; speed++) {
    const error = Math.abs(stopError(speed))
    if (error < miss) {
      miss = error
      best = speed
    }
  }
  return best
}
