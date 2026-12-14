// Explicit `.ts` specifiers: pure modules the node test runner loads directly.
import { hysteresis, projectedPixels } from './projectedSize.ts'
import { SLEEPER_PITCH } from './trackBed.ts'

// ————————————————————————————————————————————————————————————————
// The sleepers, cut into arcs of track.
//
// 11,484 boards were one InstancedMesh whose bounding sphere was the whole
// ring: always in the frustum, always drawn in full — 137,808 triangles a
// frame for a ladder that stops being resolvable a few hundred units out.
//
// They are laid in order of track fraction, so a contiguous run of indices
// IS a contiguous stretch of track. Cutting the pool into 74 such runs makes
// each piece local (about 264 units of line), which gives the frustum
// something to bite on and lets the far ones be switched off by projected
// size. This is the "partition by FRACTION OF TRACK, not by angle" the
// sectorisation trial asked for: the ring is a stadium, not a circle.
//
// The contract (AGENTS.md): same geometry, same `tagGroup('sleepers')`, same
// instances — so the SEMANTIC world hash cannot move, and the structural one
// must. The test builds both layouts and checks exactly that.
// ————————————————————————————————————————————————————————————————

/** How many arcs. 74 × ~155 boards: local enough to cull, few enough that a frame draws only a handful. */
export const SLEEPER_ARCS = 74

/**
 * When an arc's boards are worth drawing — the calibration.
 *
 * The feature that has to stop being visible is the LADDER, whose period is
 * the sleeper pitch. `projectedPixels` measures it face-on, an upper bound;
 * from the cab the same ladder is foreshortened a further ~100× at these
 * distances, and from the outside orbit ~10×. So at the cut the ladder is
 * already far below a pixel from every camera the game has, and what replaces
 * it — each board's footprint painted on the bed in the board's own colour
 * (trackBed.ts) — carries the same tone. Raise both numbers together to cull
 * harder, lower them if a cut line ever shows; keep `hidePx` under `showPx`.
 *
 * In device pixels. At 852×393 @2× (focal ≈ 583 px) this shows arcs within
 * ~410 units and drops them past ~500; at the 800×370 @1× capture size, 195
 * and 235.
 */
export const SLEEPER_LOD = {
  featureSize: SLEEPER_PITCH,
  showPx: 2.4,
  hidePx: 2.0,
} as const

/**
 * Where each arc starts in the sleeper index, plus a final entry equal to
 * `count`: arc k owns [starts[k], starts[k+1]). Contiguous, exhaustive, and
 * sizes differ by at most one.
 */
export function arcStarts(count: number, arcs: number = SLEEPER_ARCS): Int32Array {
  const starts = new Int32Array(arcs + 1)
  for (let k = 0; k <= arcs; k++) starts[k] = Math.ceil((k * count) / arcs)
  return starts
}

/** Which arc sleeper `index` belongs to — the inverse of `arcStarts`. */
export function arcOf(index: number, count: number, arcs: number = SLEEPER_ARCS): number {
  return Math.floor((index * arcs) / count)
}

/**
 * Should this arc be drawn, given where the camera is?
 *
 * Distance is to the NEAREST point of the arc's bounding sphere, so an arc is
 * kept as long as any board in it could still be over the threshold; standing
 * inside the sphere always shows it.
 */
export function arcVisible(
  wasVisible: boolean,
  camX: number,
  camY: number,
  camZ: number,
  centreX: number,
  centreY: number,
  centreZ: number,
  radius: number,
  focalPx: number,
): boolean {
  const nearest = Math.hypot(camX - centreX, camY - centreY, camZ - centreZ) - radius
  return hysteresis(wasVisible, projectedPixels(SLEEPER_LOD.featureSize, nearest, focalPx), SLEEPER_LOD.showPx, SLEEPER_LOD.hidePx)
}
