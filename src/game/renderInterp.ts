// ————————————————————————————————————————————————————————————————
// Render interpolation for the fixed-step train.
//
// Train physics advances in whole steps of 1/60 s (FIXED_DT in Game.ts) so a
// stop lands on the same sleeper, and scores the same, on every device. But a
// frame is not a step. The display's period is never exactly 1/60 s, and the
// clock it is measured with is quantised (1 ms in WebKit), so each frame the
// accumulator owes 0, 1 or 2 steps. Drawing the latest state as-is turns that
// into motion: a frame where nothing moved, then one that moves double. At a
// perfect 59.9 fps it comes in bursts every few seconds; on a 90 Hz panel the
// cadence is a permanent 1,1,0; at 120 Hz half the frames are repeats. PerfLog
// cannot see any of it — it measures the interval between frames, not how far
// the world slid in one.
//
// So the picture is drawn BETWEEN the last two physics states, at
// alpha = accumulator / step. Physics, scoring, audio and the HUD keep
// reading the real state; only what is drawn reads this.
//
// Its own module, free of three and the DOM, so the seam and the snap can be
// tested under node.
// ————————————————————————————————————————————————————————————————

/** Signed shortest way round the unit loop from `from` to `to`, in [-0.5, 0.5). */
export function shortestLoopDelta(from: number, to: number): number {
  return ((((to - from) % 1) + 1.5) % 1) - 0.5
}

/**
 * How far into the NEXT step the leftover real time reaches, 0..1 — the blend
 * between the previous physics state (0) and the latest one (1).
 */
export function stepAlpha(accumulator: number, fixedDt: number): number {
  const a = accumulator / fixedDt
  // NaN (a zero or missing step) lands on 1: the latest state, never a guess.
  return a >= 0 && a < 1 ? a : a < 0 ? 0 : 1
}

/**
 * Where on the loop to DRAW something that physics moved from `prev` to
 * `curr` in its latest step. Returns a fraction in [0, 1).
 *
 * Two things a plain lerp gets wrong on a ring:
 *
 * - The seam. Crossing t=1→0, prev≈0.9999 and curr≈0.0001 are a hair apart,
 *   but their numeric midpoint is the far side of the ring. The blend runs
 *   along the SHORT way round.
 * - Jumps. A teleport is not travel: blending across it would sweep the
 *   camera through half the ring in one frame. Any gap wider than
 *   `snapBeyond` — the caller's bound on what one step can cover — is drawn at
 *   `curr` outright. That covers every way the train can be moved by hand
 *   (the tester sheet, the probes, a dev console assigning progressFraction)
 *   without each of them having to remember to say so.
 */
export function interpolateLoopProgress(prev: number, curr: number, alpha: number, snapBeyond: number): number {
  const delta = shortestLoopDelta(prev, curr)
  // Written as a negated <= so a NaN delta snaps too instead of leaking out.
  // At alpha 1 the answer is `curr` itself, not prev+delta: the start screen
  // and anyone stepping the game by hand get the physics value back bit for
  // bit. (A train at a stand gets it at ANY alpha: its delta is exactly 0.)
  if (!(Math.abs(delta) <= snapBeyond) || !(alpha < 1)) return wrap01(curr)
  return wrap01(prev + delta * (alpha > 0 ? alpha : 0))
}

/**
 * Folds any real number onto [0, 1). Values already inside pass through
 * untouched — the `+ 1` of the general fold would cost them their last bits,
 * and "a train at a stand draws exactly where physics put it" is a promise.
 * Outside, a tiny negative rounds up to exactly 1 on the `+ 1` and the second
 * modulo folds that to 0, so 1 itself can never come out of here.
 */
function wrap01(t: number): number {
  return t >= 0 && t < 1 ? t : ((t % 1) + 1) % 1
}
