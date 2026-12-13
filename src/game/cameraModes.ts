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

/** Before the first drag only. Ease 10 degrees towards the nose to clear
 * the canopy on our side. Both sides of a stop share the same sightline. */
export function showaYaw(canopyDistance: number): number {
  const u = Math.max(0, Math.min(1, (canopyDistance - 67) / 112))
  return 1.64 + 0.17 * u * u * (3 - 2 * u)
}
