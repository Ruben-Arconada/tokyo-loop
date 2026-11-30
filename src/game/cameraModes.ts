/**
 * The three eyes the player can look through. Kept in its own module because
 * both Game (which owns the cameras) and UI (which offers the chip) need it,
 * and importing one from the other would make a cycle.
 */
export type CameraMode = 'cab' | 'exterior' | 'platform'

// No names here: what a view is CALLED depends on the interface language, so
// the chip asks the catalogue for `camera.<id>` when it draws.
export const CAMERA_MODES: { id: CameraMode; icon: string }[] = [
  { id: 'cab', icon: '🚉' },
  { id: 'exterior', icon: '🚃' },
  { id: 'platform', icon: '🧍' },
]
