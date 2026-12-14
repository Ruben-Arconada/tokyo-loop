// ————————————————————————————————————————————————————————————————
// Who holds the game: the pause menu, station sheet and sky picker.
//
// All three stop the train while they are open, and they can be open at once —
// the sheet on top of the menu (opened from «Ir a una estación» in Pausa), or
// the menu on top of the sheet (the page hid, or the GL context was lost,
// with the sheet up: Game opens the pause menu from code). The menu used to
// set the flag to its own state alone. Hidden behind the sheet (both overlays
// sit at the same z-index and the sheet is later in the DOM), it still took
// Escape as the innermost dialog, and closing it restarted the train behind a
// sheet that was still covering the whole view. (Pause opened from code now
// closes the sheet beneath it — see removeDialog below — so that second
// case no longer stays on screen; the rule still holds the game throughout.)
//
// Pure (no DOM) so the rule is tested under node; UI.ts cannot be imported
// there.
// ————————————————————————————————————————————————————————————————

/**
 * The value to hand to `onPauseToggle` after the menu or the sheet opened or
 * closed, or `null` when the game's hold did not change. The game is held
 * while any of them is open. A repeated value is not announced: Game.setPaused is
 * not free (it abandons a probe, re-parks the audio, re-pushes the perf
 * state), and a second «pause» that changes nothing has no business doing
 * any of that.
 */
export function pauseHold(paused: boolean, menuOpen: boolean, sheetOpen: boolean, atmoOpen: boolean, reviewing = false): boolean | null {
  const held = menuOpen || sheetOpen || atmoOpen || reviewing
  return held === paused ? null : held
}

// ————————————————————————————————————————————————————————————————
// Dialogs own the keyboard while the game is held, including Atmosphere.
// Let the focused control keep its native Space and arrow-key behaviour.
export function routeDriveKey(top: 'none' | 'holding', modifier: boolean, repeatOfOneShot: boolean) {
  return { toTrain: top === 'none' && !modifier && !repeatOfOneShot }
}

// Taking a dialog off the stack when it is not the innermost one.
//
// Pause opened from code (the page hid, the context was lost, a probe ended)
// now closes the Atmosphere panel or the station sheet that was open under
// it, so the dialog the player comes back to is the one holding the game.
// Those close BELOW the menu: handing focus back to the clock chip or the
// station pill would pull it out of the menu, onto a HUD button behind the
// overlay. And the menu remembered, as its way back, a button inside the
// dialog that is now gone.
// ————————————————————————————————————————————————————————————————

export interface StackedDialog<E, F> {
  el: E
  returnFocus: F | null
}

/**
 * Removes the dialog at `at` (mutates `stack`) and returns where focus goes
 * now: its own way back if it was the innermost dialog, `null` if a dialog
 * above it keeps focus. Any dialog above whose way back pointed INTO the one
 * removed takes over that dialog's way back.
 */
export function removeDialog<E, F>(stack: StackedDialog<E, F>[], at: number, contains: (el: E, node: F) => boolean): F | null {
  const [closed] = stack.splice(at, 1)
  const wasInnermost = at === stack.length
  for (const above of stack.slice(at)) {
    if (above.returnFocus !== null && contains(closed.el, above.returnFocus)) above.returnFocus = closed.returnFocus
  }
  return wasInnermost ? closed.returnFocus : null
}
