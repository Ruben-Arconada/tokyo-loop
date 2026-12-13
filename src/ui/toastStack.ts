/**
 * Which toasts are on screen.
 *
 * There used to be one toast element and `textContent = text`. Stopping at a
 * platform reports two things in the same call — how well you stopped and how
 * late you are — so the second overwrote the first before the browser painted
 * anything: "¡Parada perfecta! +100" never reached the screen at any stop,
 * only the punctuality verdict did. Closing the doors lost the transfer
 * summary to the departure bonus the same way.
 *
 * A stack rather than a queue, deliberately. A queue shows everything but
 * LATE: the door bonus would trail the tap that earned it by several seconds,
 * and a rail-adhesion or weather notice would wait its turn behind score
 * chatter. Here every message appears the moment it is raised, under the ones
 * already showing, and each leaves on its own clock.
 *
 * Pure bookkeeping — the HUD mirrors `lines` into the DOM. No timers and no
 * DOM in this file, so the test runner can drive it with a made-up clock.
 */

export interface ToastLine {
  readonly id: number
  readonly text: string
  readonly grade: string
  /** Clock time at which this line leaves. */
  until: number
}

export class ToastStack {
  private readonly maxLines: number
  private readonly ttlMs: number
  private readonly staggerMs: number
  private readonly live: ToastLine[] = []
  private nextId = 1

  /**
   * @param maxLines  More than this and the OLDEST line gives way — three is a
   *                  stop verdict, its punctuality and the door bonus that
   *                  follows a second later.
   * @param ttlMs     How long a line that arrives alone stays up.
   * @param staggerMs Lines that share the screen leave this far apart, in the
   *                  order they arrived: two verdicts raised together are two
   *                  things to read, and the second gets the extra beat.
   */
  constructor(maxLines = 3, ttlMs = 3200, staggerMs = 600) {
    this.maxLines = maxLines
    this.ttlMs = ttlMs
    this.staggerMs = staggerMs
  }

  /** Oldest first — the order they are drawn, top to bottom. */
  get lines(): readonly ToastLine[] {
    return this.live
  }

  push(text: string, grade: string, now: number) {
    this.prune(now)
    const newest = this.live[this.live.length - 1]
    const until = Math.max(now + this.ttlMs, newest ? newest.until + this.staggerMs : 0)
    // Saying the same thing twice keeps it up longer; it does not stack a copy.
    const same = this.live.find((l) => l.text === text && l.grade === grade)
    if (same) {
      same.until = Math.max(same.until, now + this.ttlMs)
      return
    }
    this.live.push({ id: this.nextId++, text, grade, until })
    while (this.live.length > this.maxLines) this.live.shift()
  }

  /** Drops every line whose time is up. */
  prune(now: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      if (this.live[i].until <= now) this.live.splice(i, 1)
    }
  }

  /** When the next line is due to leave, or null with nothing showing. */
  nextExpiry(): number | null {
    let next: number | null = null
    for (const l of this.live) if (next === null || l.until < next) next = l.until
    return next
  }
}
