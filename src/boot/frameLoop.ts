// ————————————————————————————————————————————————————————————————
// Start/stop for three's animation loop that is safe to call from INSIDE a
// frame.
//
// `renderer.setAnimationLoop(null)` is not. three's WebGLAnimation runs the
// callback and only THEN requests the next frame — unconditionally:
//
//     function onAnimationFrame(time, frame) {
//       animationLoop(time, frame)
//       requestId = context.requestAnimationFrame(onAnimationFrame)
//     }
//
// Stopped from within the callback, stop() cancels a request that has already
// fired and clears `isAnimating`; then the callback returns and the next frame
// is requested anyway. The chain carries on as an empty rAF spinning behind
// the pause menu, and because `isAnimating` is false the next resume opens a
// SECOND chain on top of it: the game ticks twice per vsync until reload.
//
// That is the state a finished probe used to leave the game in. finishProbe()
// opens the pause menu from inside step() — the one pause that originates in
// the callback — so after either automated test the session ran double, and a
// second measurement in it read alternating frame times and a false fps.
//
// The fix is to cancel when there is something to cancel. A microtask runs as
// soon as the callback has returned to three and three has made its request;
// nothing else can run in between.
//
// No three or DOM import: test/frameLoop.test.ts drives this against three's
// real WebGLAnimation and a fake requestAnimationFrame.
// ————————————————————————————————————————————————————————————————

/** Raw frame intervals in seconds. As with the old THREE.Clock, each read
 * consumes the interval. Resume relies on a discarded read to skip the pause.
 * The simulation owns its own clamping and fixed steps. */
export class FrameClock {
  private previous: number | undefined

  start(now = performance.now()): void {
    this.previous = now
  }

  getDelta(now = performance.now()): number {
    const previous = this.previous
    this.previous = now
    return previous === undefined ? 0 : (now - previous) / 1000
  }
}

/** The one thing this needs from WebGLRenderer. */
export interface AnimationLoopHost {
  setAnimationLoop(callback: (() => void) | null): void
}

export class FrameLoop {
  private running = false
  private inFrame = false
  /** A stop is already waiting for the current frame to end. */
  private haltQueued = false
  private readonly host: AnimationLoopHost
  private readonly onStopped: () => void
  private readonly callback: () => void

  /**
   * @param frame     one animation frame. May throw; the exception propagates.
   * @param onStopped runs once the loop has REALLY stopped — the place to
   *                  repaint the single frame a paused game shows.
   */
  constructor(host: AnimationLoopHost, frame: () => void, onStopped: () => void) {
    this.host = host
    this.onStopped = onStopped
    // One function for the lifetime of the loop: starting never allocates.
    this.callback = () => {
      this.inFrame = true
      try {
        frame()
      } finally {
        this.inFrame = false
      }
    }
  }

  start(): void {
    this.running = true
    // A no-op in three if the chain is already alive, which is exactly right
    // for "stopped and restarted within the same frame".
    this.host.setAnimationLoop(this.callback)
  }

  stop(): void {
    this.running = false
    if (this.inFrame) {
      if (this.haltQueued) return
      this.haltQueued = true
      queueMicrotask(() => {
        this.haltQueued = false
        // Restarted before the frame ended: the chain never broke, leave it.
        if (!this.running) this.halt()
      })
      return
    }
    this.halt()
  }

  private halt(): void {
    this.host.setAnimationLoop(null)
    this.onStopped()
  }
}
