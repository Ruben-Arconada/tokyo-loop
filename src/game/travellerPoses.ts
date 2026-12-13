/** The drawing uses the old 128 × 192 design grid. Trim only the empty
 * horizontal margins. 342 cells still fit the pixel budget of 66. */
export const TRAVELLER_SHEET = Object.freeze({
  rows: 19, cols: 18, width: 48, height: 98, span: 94, feet: 182,
})

/** Signed (column + 1). Negative side views face left. Column 18 is a
 * virtual idle: the shader chooses a weight shift or an occasional gesture.
 * An inactive slot (0) uses the underlying simulation frame. */
export const REST = 19
export const PROFILE = 17
export const BACK = 18
export const CHAT = 20

/** Two poses per adult archetype use the same underlying simulation row.
 * Keep staff (including bicycle cells), schoolchildren and the original
 * dice untouched. Only cast older walkers for the slower street paces. */
export function travellerRow(row: number, slot: number, speed = 0, schoolmateSide = 0): number {
  if (row >= 8) return row
  if (schoolmateSide) return schoolmateSide > 0 ? 2 : 16
  const alternate = ((slot * 13 + (slot >> 2) * 7 + row * 5) & 7) < 4
  const variant = alternate ? row + 11 : row
  if (speed > 1.15 && (variant === 4 || variant === 13)) return alternate ? 14 : 3
  return variant
}

/** Direction in the horizontal plane relative to the viewer at the
 * person's feet, not the centre of the screen. A dead band keeps a
 * traveller near the diagonal from flickering between two drawings. */
export function facingColumn(dx: number, dz: number, toEyeX: number, toEyeZ: number, last: number): number {
  const product = (dx * dx + dz * dz) * (toEyeX * toEyeX + toEyeZ * toEyeZ)
  const prev = Math.abs(last)
  // A camera cut, or an exact stop on the pivot, has no new bearing.
  // Keep the previous axis, never the phase or a virtual gesture column.
  if (product < 1e-10) {
    if (prev >= 7 && prev <= 14) return prev < 11 ? 7 : 11
    return last < 0 ? -3 : 3
  }
  const toward = dx * toEyeX + dz * toEyeZ
  const threshold = prev >= 7 && prev <= 14 ? .40 : .53
  if (toward * toward > product * threshold) return toward > 0 ? 7 : 11
  return dx * toEyeZ - dz * toEyeX < 0 ? -3 : 3
}

export function stridePose(bearing: number, step: number): number {
  return bearing + (bearing < 0 ? -1 : 1) * (Math.floor(step) & 3)
}

/** A queue faces the train. Most of the approach reads as a three-quarter
 * view. In the CCTV looking out from behind the queue we see their backs. */
export function queuePose(dx: number, dz: number, toEyeX: number, toEyeZ: number): number {
  const toward = dx * toEyeX + dz * toEyeZ
  const across = dx * toEyeZ - dz * toEyeX
  if (toward < -Math.abs(across) * .52) return BACK
  if (toward < Math.abs(across) * .12) return across < 0 ? -PROFILE : PROFILE
  return REST
}
