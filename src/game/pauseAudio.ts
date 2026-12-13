// ————————————————————————————————————————————————————————————————
// What a pause may and may not do to the game's own audio calls.
//
// Two decisions Game takes around a pause, pulled out so node can pin them
// without WebGL. Both are about the same thing: the AudioEngine already
// knows how to sit behind a menu (setGamePaused parks the moving sounds and
// the melody loop, and brings them back on resume), so Game must neither
// throw away a request the engine would have parked, nor send a running-game
// request after the menu has opened.
// ————————————————————————————————————————————————————————————————

import type { TrainRunState } from './Train'

/** What the melody timer can see when the door chime ends. */
export interface DoorMelodyMoment {
  /** The loop threw (Game.failLoop): the screen says «reload» and the audio is muted. */
  fatal: boolean
  /** Whether the render loop is running — false under the pause menu. Deliberately not asked: see below. */
  running: boolean
  /** Whether the page is hidden. Deliberately not asked either. */
  hidden: boolean
  doors: TrainRunState
  /** The station the train is stopped at (its target while standing). */
  target: number
}

/**
 * Whether the station melody starts now, `station` being the stop whose doors
 * armed the timer.
 *
 * Only «are these doors still the ones open» — the loop re-arms itself for
 * ever, and every way a stop ends (closing warning, close, teleport, probe)
 * goes through Game.stopStationMelody. NOT «is the game running» or «is the
 * page visible»: that guard dropped the request for good when the menu (or
 * the station sheet, or a locked phone) came inside the ~0.64 s of the door
 * chime, and nothing asked again — the whole stop went without its melody.
 * The engine parks a loop asked for under the pause or behind a hidden page,
 * with no timer, and plays it on resume.
 *
 * After a fatal error, nothing: the context is muted, so the loop would keep
 * its retry timer going for the rest of the page, and nobody will ever close
 * these doors.
 */
export function melodyStartsAfterChime(station: number, m: DoorMelodyMoment): boolean {
  if (m.fatal) return false
  return m.doors === 'doors_open' && m.target === station
}

/**
 * Whether what is left of a frame may still drive the ambient beds.
 *
 * finishProbe pauses from INSIDE step() (it opens the menu), and the rest of
 * that step() used to reach audio.updateAmbient() — which takes any frame as
 * proof the game runs, lifts the pause, and put motor, rails and weather back
 * at running levels behind the menu, with no later frame to bring them down.
 * A frame that finds the loop stopped leaves the audio to the pause.
 *
 * Alone this is an identity; what it holds is the PAIR, and that is tested
 * against the real engine (audioEngine.test.ts, «the frame that paused from
 * inside itself…»). Not covered by it: applyPrecipitation() also runs after
 * the probe's end in that step(), and setRain/setWind do not ask about the
 * pause — they only write when the level moved by more than 0.03 since the
 * call endProbe made a moment earlier, which takes a tunnel mouth on that
 * very frame.
 */
export function frameDrivesAmbient(running: boolean): boolean {
  return running
}
