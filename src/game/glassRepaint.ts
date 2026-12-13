/**
 * When the cab's windscreen pane may repaint its dressing.
 *
 * The pane's tint, wiper haze and winter frost live in ONE 1024×400 canvas
 * texture (CabInterior.paintGlassDressing). Repainting it is a full-canvas
 * job — gradients, up to 144 crystals — followed by a 1.56 MiB upload and a
 * fresh mip chain, so the rule has always been "only when the picture takes a
 * visible step". The rule was right and the step was wrong, twice over:
 *
 * · Night was a trigger on its own, but night only tints the FROST. Three
 *   seasons out of four, every dusk and every dawn repainted and re-uploaded
 *   the same pixels twenty times.
 * · Frost was quantised to 1/100, which is fine for a pane that sits still
 *   and a burst for one that does not. Frost eases at 0.4/s and its goal is
 *   multiplied by (1 − tunnel): diving into the tunnel in a blizzard crossed
 *   28 steps in the first second — a repaint and an upload every other frame,
 *   exactly at the portal, where the frame is already at its busiest.
 *
 * The cure that would cost nothing per transition — frost on a second texture,
 * faded by opacity — does not fit: the cab contract is at 20/20 draws and
 * 10/10 textures, and uniform opacity cannot grow crystals one by one. So the
 * repaint stays, and this gate bounds it instead:
 *
 * · a pane without frost has ONE state, whatever the hour;
 * · frost moves in coarser steps, each still far below what the eye resolves
 *   at the pane's edge alphas;
 * · and no two repaints are closer than GLASS_REPAINT_INTERVAL, so a fast
 *   ramp is drawn as a few slightly larger steps instead of a burst.
 *
 * It only DECIDES. CabInterior asks `due` from the pane's own onBeforeRender,
 * which is the one place that knows the pane is about to be drawn — a hidden
 * cab (outside views) paints nothing, and the first cab frame after coming
 * back is never stale by more than one interval.
 *
 * Pure numbers, no three and no DOM: test/glassRepaint.test.ts runs it in Node.
 */

// ── Calibration ─────────────────────────────────────────────────────────────
/**
 * Frost resolution, clear → full. One step moves the strongest alpha on the
 * pane (the sill gradient, 0.23 × frost × night lift) by under 0.9 %, and
 * brings in four crystals.
 *
 * Keep it a multiple of 20. The game rests the frost at 0.5 (winter) and 0.85
 * (blizzard), and both must land ON a step: the pane at rest has to be the
 * very picture that was certified, and a resting value that falls halfway
 * between two steps (0.85 × 50 = 42.5) is painted a step off, on whichever
 * side the last float rounding leaves it. Raise it for a finer thaw; the
 * interval below, not this, is what bounds the cost of a fast ramp.
 */
export const GLASS_FROST_STEPS = 40
/** Night resolution for the frost's after-dark lift (unchanged from 0.2.0). */
export const GLASS_NIGHT_STEPS = 20
/**
 * Minimum seconds between two repaints. At the steepest ramp the game can
 * produce (blizzard frost 0.85 collapsing at the portal, 0.34/s) this makes
 * each repaint a step of about 0.07 frost — some 2 % alpha at the sill,
 * while the whole frame is dimming into the tunnel anyway. Lower it if the
 * thaw is seen to tick; every halving doubles the repaints per second.
 */
export const GLASS_REPAINT_INTERVAL = 0.2
/** At or below this the painter draws no frost at all (its own `frost > 0.01` test). */
export const GLASS_FROST_FLOOR = 0.01

const NIGHT_RADIX = GLASS_NIGHT_STEPS + 1
const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0)

/**
 * The pane's picture as one integer: equal keys paint identical pixels.
 * 0 is the bare dressing — reached by ANY night value once frost is at or
 * under the painter's floor, because night is only ever read to tint frost.
 */
export function glassStateKey(frost: number, night: number): number {
  const fq = Math.round(clamp01(frost) * GLASS_FROST_STEPS)
  if (fq / GLASS_FROST_STEPS <= GLASS_FROST_FLOOR) return 0
  return fq * NIGHT_RADIX + Math.round(clamp01(night) * GLASS_NIGHT_STEPS)
}

/** The quantised frost a key stands for — what the painter is handed. */
export function glassKeyFrost(key: number): number {
  return Math.floor(key / NIGHT_RADIX) / GLASS_FROST_STEPS
}

/** The quantised night a key stands for. */
export function glassKeyNight(key: number): number {
  return (key % NIGHT_RADIX) / GLASS_NIGHT_STEPS
}

export class GlassRepaintGate {
  /** What the canvas holds. Starts bare, which is what the pane is built with. */
  private painted = 0
  private wanted = 0
  /** Starts expired, so the first real change is not held back. */
  private sinceRepaint = GLASS_REPAINT_INTERVAL

  /** Once per frame, whether or not the pane is drawn. Allocates nothing. */
  advance(dt: number, frost: number, night: number) {
    // Saturating: the clock only has to answer "has the interval passed".
    if (this.sinceRepaint < GLASS_REPAINT_INTERVAL) this.sinceRepaint += dt
    this.wanted = glassStateKey(frost, night)
  }

  /** The pane is stale and enough time has passed. Ask only when it is about to be drawn. */
  get due(): boolean {
    return this.wanted !== this.painted && this.sinceRepaint >= GLASS_REPAINT_INTERVAL
  }

  /** Claims the repaint: returns the key to paint and restarts the interval. */
  take(): number {
    this.painted = this.wanted
    this.sinceRepaint = 0
    return this.painted
  }
}
