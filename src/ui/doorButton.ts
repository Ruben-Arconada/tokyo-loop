/**
 * The door button's rules, away from the DOM so they can be tested.
 */

/** What the door button offers right now — mirrors the train's door state. */
export type DoorPhase = 'idle' | 'can-open' | 'boarding' | 'can-close' | 'closing'

/**
 * Can a press do anything in this phase?
 *
 * 'boarding' is the one that matters. Closing while people are still crossing
 * the doorway is the central decision of the timetable — the only way to buy
 * time back, paid for with whoever is left on the platform — and the train has
 * accepted it since the schedule shipped. The button, though, kept the rule of
 * the version before and stayed disabled until the transfer finished; a
 * disabled <button> emits no click, so on a touch screen the decision did not
 * exist at all (it lived on the D key only).
 */
export function doorPhaseActionable(phase: DoorPhase): boolean {
  return phase === 'can-open' || phase === 'boarding' || phase === 'can-close'
}

/**
 * How long after the doors open a further press is still the SAME gesture.
 * Longer than a double tap (and than the ~640 ms the station melody takes to
 * start behind the door chime), far shorter than the shortest boarding.
 */
export const DOOR_REPRESS_GUARD_MS = 700

/**
 * Swallows the second half of a double tap.
 *
 * Opening the doors pays a bonus for reflexes, so players hammer the button —
 * and now that the very next press means "close, leave them behind", the
 * second tap of that hammering would shut the doors on a full platform the
 * instant they opened. The same goes for a tap aimed at OPEN that lands just
 * after the conductor opened them unprompted.
 *
 * Time is passed in rather than read here, so the rule is testable and the
 * caller decides the clock.
 */
export class DoorTapGuard {
  private readonly windowMs: number
  private quietUntil = Number.NEGATIVE_INFINITY

  constructor(windowMs: number = DOOR_REPRESS_GUARD_MS) {
    this.windowMs = windowMs
  }

  /**
   * A press on the door control — the button, or the D key, which the HUD
   * routes through the same guard. Returns whether it should reach the game.
   * `painted` is the phase the button was showing — when it showed OPEN, this
   * press is the one that opens the doors, and it starts the quiet window
   * itself: the HUD only learns the new phase on the next frame, and a
   * hitching frame is long enough for a second tap to arrive first.
   */
  press(painted: DoorPhase | null, now: number): boolean {
    if (now < this.quietUntil) return false
    if (painted === 'can-open') this.quietUntil = now + this.windowMs
    return true
  }

  /** The HUD saw the doors come open — whoever opened them. */
  doorsOpened(now: number) {
    this.quietUntil = Math.max(this.quietUntil, now + this.windowMs)
  }
}
