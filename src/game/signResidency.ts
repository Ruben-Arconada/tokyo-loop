// ————————————————————————————————————————————————————————————————
// Station name boards on demand (PRE-5).
//
// Thirty boards of 1024×384 were painted at load and stayed resident for
// ever: 45 MiB of canvas held by three, and 60 MiB of GPU once the lap had
// drawn each one — each upload landing on the frame the platform first
// entered the view, at speed, which is the per-station hitch the PerfLog
// chased. A board is only READ within a station or two of where the train is,
// so only the boards around the target are real; the rest wear one shared
// 64×24 stand-in, indistinguishable past the distance where a board is a few
// pixels wide.
//
// The uploads are moved to where nobody can feel them: the train standing at
// a platform with its doors open. Not the instant they open (the chime and the
// melody start there), not after the boarding cue, never once the doors start
// to close. A teleport is already a discontinuity of its own and paints what
// it lands next to synchronously.
//
// This module is the decision only — which stations, and whether now is a
// moment to upload — so node can pin it without three or a canvas.
// ————————————————————————————————————————————————————————————————

/** Calibration, in one place. Seconds are real time from the doors opening. */
export const SIGN_RESIDENCY = Object.freeze({
  /** Boards kept real on each side of the target station: target ± reach. */
  reach: 2,
  /**
   * Earliest upload after the doors open. The acta asks ≥ 1 s; the melody
   * loop starts at the open chime's end + 0.12 s (≈ 0.62 s), and nothing
   * uploads within 0.5 s of an audio cue, so 1.25 s clears both.
   */
  firstAfterOpen: 1.25,
  /** Between two uploads in the same dwell: one 2 MiB upload per gap, never two in a frame. */
  spacing: 0.3,
  /**
   * Latest upload after the doors open. Boarding lasts at least 5.5 s
   * (BOARDING_BASE_SECONDS) and ends with a cue; 0.5 s before that is 5.0,
   * and 4.5 leaves the margin. The close warning and the automatic close come
   * 5.5 s and more after THAT. Eleven slots: a dwell needs one, a skipped run
   * of stations at most six.
   */
  lastAfterOpen: 4.5,
})

/** Signed ring offset of `index` from `target`, in (−count/2, count/2]. */
export function ringOffset(index: number, target: number, count: number): number {
  let d = (((index - target) % count) + count) % count
  if (d > count / 2) d -= count
  return d
}

/** Whether a station's board belongs to the resident set while `target` is the target. */
export function signWanted(index: number, target: number, count: number, reach = SIGN_RESIDENCY.reach): boolean {
  return Math.abs(ringOffset(index, target, count)) <= reach
}

/**
 * The order a dwell fills the set in: the platform under the train first (it
 * is only missing after a run of skipped stops), then the stations ahead,
 * nearest first — the next target's set is what the dwell prepares — and the
 * ones behind last. Offsets from the station being dwelt at.
 */
export function dwellFillOrder(reach = SIGN_RESIDENCY.reach): number[] {
  const order = [0]
  for (let k = 1; k <= reach + 1; k++) order.push(k)
  for (let k = 1; k <= reach; k++) order.push(-k)
  return order
}

/**
 * The upload window of one dwell. Armed when the doors open; closes for good
 * the moment they are no longer open (a manual close, a teleport) or when the
 * late edge passes. Times are any monotonic seconds the caller keeps.
 */
export class SignUploadWindow {
  private armed = false
  private openedAt = 0
  private last = -Infinity

  arm(now: number) {
    this.armed = true
    this.openedAt = now
    this.last = -Infinity
  }

  /** May one board be uploaded at `now`? `doorsOpen` is the train's live state. */
  due(now: number, doorsOpen: boolean): boolean {
    if (!this.armed) return false
    if (!doorsOpen) {
      this.armed = false
      return false
    }
    const t = now - this.openedAt
    if (t > SIGN_RESIDENCY.lastAfterOpen) {
      this.armed = false
      return false
    }
    return t >= SIGN_RESIDENCY.firstAfterOpen && now - this.last >= SIGN_RESIDENCY.spacing
  }

  uploaded(now: number) {
    this.last = now
  }

  get isArmed(): boolean {
    return this.armed
  }
}
