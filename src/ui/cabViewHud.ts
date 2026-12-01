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
 * far end. The case where the wide solver finds no lens at this size and
 * falls back to the classic one is decided inside Game (framing.ts) and is
 * not seen from here.
 */
export function wideHudActive(view: CabView, camera: CameraMode, frameLegacy: boolean): boolean {
  return view === 'wide' && camera === 'cab' && !frameLegacy
}

/** The one class every wide-view rule hangs off, on `<html>`. */
export const WIDE_HUD_CLASS = 'cabview-wide'

export function paintWideHud(root: { classList: { toggle(name: string, force?: boolean): boolean } }, active: boolean) {
  root.classList.toggle(WIDE_HUD_CLASS, active)
}
