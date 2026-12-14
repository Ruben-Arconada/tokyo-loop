/**
 * The three eyes the player can look through. Kept in its own module because
 * both Game (which owns the cameras) and UI (which offers the chip) need it,
 * and importing one from the other would make a cycle.
 */
export type CameraMode = 'cab' | 'exterior' | 'platform'

// No names here: what a view is CALLED depends on the interface language, so
// the chip asks the catalogue for `camera.<id>` when it draws.
export const CAMERA_MODES: { id: CameraMode }[] = [
  { id: 'cab' },
  { id: 'exterior' },
  { id: 'platform' },
]

/** Automatic outside view passes below the sunblind and above the sill. */
export const DRIVER_PITCH = .043

// Keep the low tracking shot in the corridor between the street fronts.
// The front arc remains circular. Blend into a narrower orbit on the sides,
// opening the radius as the player lifts the camera above the roofs.
export function exteriorLateral(x: number, pitch: number) {
  const a = Math.min(1, Math.max(0, (pitch - .09) / .64))
  const limit = 7.6 + 28.4 * a * a * (3 - 2 * a)
  const d = Math.abs(x) - limit + 3
  if (d <= 0) return x
  return Math.sign(x) * (limit - 3 * Math.exp(-d / 3))
}

// Frame the window in both orientations. Reserve more room for the tip
// of the index finger than the ordinary cab framing does.
export function driverWindowFov(aspect: number) {
  return 2 * Math.atan(Math.max(.43, .64 / Math.max(.4, aspect))) * 180 / Math.PI
}

/** Keep the driver in the front pane, clear of the corner post. Ease
 * towards the nose under canopies, until the player's first drag. */
export function showaYaw(canopyDistance: number): number {
  const u = Math.max(0, Math.min(1, (canopyDistance - 67) / 112))
  return 1.64 + 0.046 * u * u * (3 - 2 * u)
}
