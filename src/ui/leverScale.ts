/**
 * The master controller's geometry, in ONE place.
 *
 * The lever used to carry three private copies of "where is notch n": the
 * handle (`(n − MIN) / 14` of the rail), the hit-test (the same division, read
 * backwards) and the printed scale (flexbox, `column-reverse`). The first two
 * agreed with each other and neither agreed with the third — the scale read EB
 * at the top while the handle put P5 there, and no tick sat beside its notch.
 *
 * So everything now asks these functions. A notch is a FRACTION of the
 * handle's travel, 0 at the emergency brake and 1 at full power; the travel is
 * the rail minus a pad at each end, so the handle rests fully inside the rail
 * at both extremes instead of hanging half out of the bottom at EB. The pad
 * itself is a stylesheet length (`--lever-pad`): pixels belong to the CSS,
 * the notch arithmetic belongs here.
 *
 * No DOM, no three: the test runner imports this file directly.
 */

/** 0 at `min` (emergency brake, bottom of the rail) … 1 at `max` (full power, top). */
export function notchFraction(notch: number, min: number, max: number): number {
  return (notch - min) / (max - min)
}

/**
 * The inverse, with every detent owning an equal slice of the travel — half a
 * pitch either side of its tick. Anything past either end stays on that end's
 * notch, which is what lets a thumb overshoot the rail and still land on EB.
 */
export function notchAtFraction(f: number, min: number, max: number): number {
  const raw = min + f * (max - min)
  // `+ 0`: Math.round(-0.4) is NEGATIVE zero, and N should be a plain 0 for
  // anything that compares it strictly or prints it.
  return Math.round(Math.min(max, Math.max(min, raw))) + 0
}

/** Where a screen Y falls on the travel: 0 at the lower detent, 1 at the upper, unclamped. */
export function railFractionAt(clientY: number, railTop: number, railHeight: number, padPx: number): number {
  return (railTop + railHeight - padPx - clientY) / (railHeight - 2 * padPx)
}

/**
 * Picking the handle up versus sending it somewhere.
 *
 * A press on the handle (or within `slopPx` of it — a thumb is not a cursor)
 * returns how far off-centre the finger landed; the drag subtracts that for as
 * long as it lasts, so resting a thumb on the lever moves nothing. The old
 * code mapped the raw touch point instead, and since a notch is narrower than
 * the handle is tall, simply taking hold of it could add power or brake.
 *
 * A press anywhere else on the rail returns null: that one IS a request to
 * jump to the finger.
 */
export function leverGrabOffset(pressY: number, handleCenterY: number, handleHalfHeight: number, slopPx: number): number | null {
  const offset = pressY - handleCenterY
  return Math.abs(offset) <= handleHalfHeight + slopPx ? offset : null
}
