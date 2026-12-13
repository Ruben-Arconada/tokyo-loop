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
export function travellerRow(row: number, slot: number, speed = 0, schoolmateSide = 0, rural = false): number {
  if (row >= 8) return row
  if (schoolmateSide) return schoolmateSide > 0 ? 2 : 16
  // Give one in eight quiet places an extra older resident. Use different
  // bits for the portrait and for its admission, without a new die.
  if (rural && speed <= 1.15) {
    const identity = Math.imul(slot + row * 37, 0x9e3779b1) >>> 0
    if (identity < 0x20000000) return identity & 0x10000000 ? 4 : 13
  }
  const alternate = ((slot * 13 + (slot >> 2) * 7 + row * 5) & 7) < 4
  const variant = alternate ? row + 11 : row
  if (speed > 1.15 && (variant === 4 || variant === 13)) return alternate ? 14 : 3
  return variant
}

/** A rural queue fills door by door. Spread the two older portraits over
 * different doors and depths, even if the original dice rolled the same
 * person several times. Children and the uniformed staff keep their rows. */
export function quietQueueRow(row: number, slot: number, station: number, place: number, doors: number): number {
  if (row >= 8) return row
  // Rotate through the first half of the train. Offset the two deeper
  // places by one door each way so they get different fabrics too.
  const half = doors / 2
  const first = (station + half - 1) % half
  const opposite = first + half
  const manFirst = (station & 2) === 0
  if (place === first || place === 2 * doors + (first + doors - 1) % doors) return manFirst ? 4 : 13
  if (place === opposite || place === doors + first + 1) return manFirst ? 13 : 4
  const base = travellerRow(row, slot)
  if (base === 4) return (place & 1) ? 11 : 15
  if (base === 13) return (place & 1) ? 12 : 18
  return base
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
