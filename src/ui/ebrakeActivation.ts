// ————————————————————————————————————————————————————————————————
// Which `click` on the on-screen emergency brake button brakes.
//
// The button brakes on `pointerdown` (at the touch, without waiting for the
// release). That left it deaf to everything that activates a <button>
// without a pointer: Enter on the button focused with Tab, or an assistive
// technology that sends a bare `click` — and it announces itself as the
// emergency brake (aria-label hud.ebrake).
//
// But a pointer press ALSO ends in a `click`, on release. If, between the
// press and the release, another finger moved the lever (P3, say), honouring
// that click would throw it back to EB. So only a click that did not come
// from a pointer brakes: `detail` is the click count, ≥ 1 for a mouse, pen or
// touch press and 0 for one produced by the keyboard (Enter/Space on the
// focused button) or by `element.click()`. The pointer press keeps braking
// through `pointerdown`, as before.
//
// Pure so it is tested under node; Controls.ts needs a DOM.
// ————————————————————————————————————————————————————————————————

/** True for a `click` that no pointer press produced (keyboard, `element.click()`). */
export function isNonPointerClick(e: { detail: number }): boolean {
  return e.detail === 0
}
