/** Shared by the seated view and the same room seen from the platform.
 * Distances along the train are positive ahead of the driver's eye. */
export const CAB_FIT = {
  eyeHeight: 3.15, eyeBehindNose: .7, bulkheadBehindEye: 1.05,
  saloonDoor: { x: -.72, width: .86, top: 3.55 },
  halfDesk: 1.72, deskNear: 1.02, setback: .2,
  consoleHeight: .46, consoleTilt: .38, handlesX: .62, handlesAhead: 1.36,
}

// Third-person proportions. The cab camera and the real control contacts
// stay fixed. Move the seat and the seated figure together towards the desk.
export const DRIVER_SEAT = { advance: .27, drop: .11 }
