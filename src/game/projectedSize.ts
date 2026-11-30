// ————————————————————————————————————————————————————————————————
// How big is it on screen?
//
// Level-of-detail decisions in this game used to be written in world units
// ("sprites beyond 108 u", "sleepers beyond 420 u"), which silently means
// something different on every screen: 420 units is a sub-pixel smear on a
// phone held sideways and a clearly resolved ladder on a desktop at 2×. A cut
// expressed in PIXELS means the same thing everywhere, and stays right when
// the framing changes (the wide CCTV lens, a future lens shift, a resize).
//
// Pure numbers, no three: the callers pass one element of the camera's
// projection matrix and the drawing buffer's height.
// ————————————————————————————————————————————————————————————————

/**
 * The camera's focal length in pixels: how many pixels one world unit covers
 * at one unit of distance.
 *
 * `projectionM11` is `camera.projectionMatrix.elements[5]`, i.e. 1 / tan(fovY/2).
 * Reading it from the matrix rather than from `camera.fov` is deliberate: it
 * is what the frame is actually drawn with, so it follows zoom, the CCTV
 * lens and any off-axis (lens-shift) projection without this module having to
 * know they exist. `viewportHeightPx` is the DRAWING BUFFER height — device
 * pixels, not CSS pixels.
 */
export function focalPixels(projectionM11: number, viewportHeightPx: number): number {
  return projectionM11 * viewportHeightPx * 0.5
}

/** The same thing from a vertical field of view in degrees, for callers (and tests) that have no matrix. */
export function focalPixelsFromFov(fovYDeg: number, viewportHeightPx: number): number {
  return focalPixels(1 / Math.tan((fovYDeg * Math.PI) / 360), viewportHeightPx)
}

/**
 * Pixels a feature `size` units across covers at `distance`, seen FACE-ON.
 *
 * That makes it an upper bound: any tilt only foreshortens the feature
 * further. A cut placed where this bound drops below a pixel threshold is
 * therefore safe from every angle, which is what lets one number serve the
 * cab (grazing), the outside orbit and the platform camera.
 */
export function projectedPixels(size: number, distance: number, focalPx: number): number {
  return distance > 0 ? (size * focalPx) / distance : Infinity
}

/** The distance at which `size` units cover exactly `pixels` — the inverse of `projectedPixels`. */
export function distanceForPixels(size: number, pixels: number, focalPx: number): number {
  return (size * focalPx) / pixels
}

/**
 * A switch with a dead band: turns on at `onAt`, and once on stays on down to
 * `offAt` (< onAt). Without the band, something sitting exactly on the
 * threshold flips every frame as the camera breathes.
 */
export function hysteresis(wasOn: boolean, value: number, onAt: number, offAt: number): boolean {
  return value >= (wasOn ? offAt : onAt)
}
