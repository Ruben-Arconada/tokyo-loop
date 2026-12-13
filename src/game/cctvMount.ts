// ————————————————————————————————————————————————————————————————
// Where each station's own camera hangs, as plain numbers.
//
// They lived as private constants in Game.ts, which was fine while the only
// thing that needed them was the camera solve. The station kit has to keep
// that camera's view clear (AGENTS.md rule 4: the station volume includes its
// cameras), and a contract that cannot read the mount would be a contract
// about a guess. Moved here unchanged; Game imports them back.
//
// Station-local, in City's frame: lateral offsets on the door side of the
// track, heights above the rail head, Z along the direction of travel.
// ————————————————————————————————————————————————————————————————

/** Where the station's own camera hangs: high, at the back, under the canopy. */
export const CCTV_HEIGHT = 5.15
export const CCTV_LATERAL = 12.2
export const CCTV_BACK = 22
/** Pan/tilt limits from its mount — enough to follow the platform, never enough to lose it. */
export const CCTV_YAW_LIMIT = 0.62
export const CCTV_PITCH_MIN = -0.28
export const CCTV_PITCH_MAX = 0.2
// Security lenses are wide. Was 84, then 88 — Rubén could not tell the
// difference from the cab's 68 at 88, so it now overshoots into clearly-a-
// cheap-wide-lens territory (2026-07-30).
export const CCTV_FOV = 95
/** What the mount looks at by default: just inside the platform edge, 1.6 up, ahead of the eye. Offsets are from the inner edge / the station marker. */
export const CCTV_AIM = { insideEdge: 1.6, up: 1.6, aheadFraction: 0.55 } as const
