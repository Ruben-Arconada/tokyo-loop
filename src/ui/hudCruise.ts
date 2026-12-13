// ————————————————————————————————————————————————————————————————
// When the landscape HUD steps back (WP-2H).
//
// Two separate questions, answered once per frame from values the HUD already
// has, so the DOM is only touched when an answer flips:
//
// · Is the train RUNNING? Then the chips drop their backdrop blur (a blurred
//   chip is a region of the WebGL canvas the compositor re-blurs every frame)
//   and take a more opaque glass instead.
// · Should the accessories DIM? Running, nobody touched the HUD in the last
//   few seconds, and nothing is being taught or measured.
//
// Pure (no DOM) so the hysteresis is tested under node.
// ————————————————————————————————————————————————————————————————

/** Above this the train counts as running. */
export const CRUISE_ON_KMH = 8
/**
 * …and it stops counting below this. The gap is the hysteresis: a driver
 * creeping the last metres to the mark hovers around one number, and a single
 * threshold would flick the whole HUD in and out of its dimmed state there.
 */
export const CRUISE_OFF_KMH = 5
/** A tap on the HUD wakes the dimmed chips for this long. */
export const HUD_WAKE_MS = 3000

/**
 * Is the train running, given whether it was last frame? Only with the doors
 * idle: from the moment the train is at a stand with a door action available
 * until the doors have shut again, the station work is what the HUD is for.
 */
export function nextRunning(wasRunning: boolean, speedKmh: number, doorsIdle: boolean): boolean {
  if (!doorsIdle) return false
  return wasRunning ? speedKmh > CRUISE_OFF_KMH : speedKmh > CRUISE_ON_KMH
}

/**
 * Whether the accessory chips dim. `held` is anything that must keep the
 * whole HUD at full strength: a hint card on screen (the first-run teaching)
 * or an automated probe, whose laps must look the same on every run.
 */
export function accessoriesDimmed(running: boolean, now: number, wakeUntil: number, held: boolean): boolean {
  return running && !held && now >= wakeUntil
}
