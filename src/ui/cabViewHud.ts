import type { CabView } from '../game/cabView'
import type { CameraMode } from '../game/cameraModes'

/**
 * When the HUD takes the wide cab view's layout (style.css, "Wide cab view",
 * D5-H): only while the wide lens is the one actually framing the CAB.
 *
 * The view the player asked for is not enough. `?frame=legacy` brings back
 * 0.2.3's 68° lens whatever the preference says (framing.ts), and the
 * exterior and platform cameras have lenses of their own — laying their HUD
 * out around a desk they do not show only moved chips onto the platform's
 * far end.
 *
 * Nor is it enough when the wide solver finds no lens at this size and Game
 * falls back to the classic one (framing.ts `solveFraming`): the player then
 * sees the classic lens, and the HUD must be the classic one too. Game is the
 * only one that knows, so it says so (`effective`, through
 * `UI.setEffectiveCabView`). `null` = nothing reported, follow the request.
 * The report can only take the wide layout away, never grant it: a 'wide'
 * report does not override a classic preference, another camera or
 * `?frame=legacy`.
 */
export function wideHudActive(view: CabView, camera: CameraMode, frameLegacy: boolean, effective: CabView | null = null): boolean {
  return view === 'wide' && camera === 'cab' && !frameLegacy && effective !== 'classic'
}

/** The one class every wide-view rule hangs off, on `<html>`. */
export const WIDE_HUD_CLASS = 'cabview-wide'

/** Puts the class on or off; true when that CHANGED the layout (the caller then has the HUD's rects to re-read). */
export function paintWideHud(root: { classList: { contains(name: string): boolean; toggle(name: string, force?: boolean): boolean } }, active: boolean): boolean {
  const was = root.classList.contains(WIDE_HUD_CLASS)
  root.classList.toggle(WIDE_HUD_CLASS, active)
  return was !== active
}

/**
 * One re-fit of the lens to the HUD (Game.applyProjection, on a resize or a
 * change of view or camera — never per frame), as a sequence both Game and
 * its test run:
 *
 * 1. forget the last report, so the HUD lays itself out for the view ASKED for;
 * 2. measure it and solve;
 * 3. tell the HUD the view the lens really took (only in the cab);
 * 4. if that took the wide layout away — the wide solver found no lens at this
 *    size and fell back to the classic one — measure ONCE more and solve the
 *    classic lens against its own HUD.
 *
 * At most two solves, and the second is told the view: it cannot loop, and it
 * never leaves a lens fitted to a HUD that is no longer on screen.
 */
export function refitToHud<I extends { mode: CameraMode }, F extends { view?: CabView }>(steps: {
  /** UI.setEffectiveCabView: true when the layout changed. */
  setEffective: (view: CabView | null) => boolean
  measure: () => I
  solve: (input: I, forceClassic: boolean) => F
}): { input: I; framing: F } {
  steps.setEffective(null)
  let input = steps.measure()
  let framing = steps.solve(input, false)
  if (steps.setEffective(input.mode === 'cab' ? (framing.view ?? null) : null)) {
    input = steps.measure()
    framing = steps.solve(input, true)
  }
  return { input, framing }
}

