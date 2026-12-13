// ————————————————————————————————————————————————————————————————
// Real GPU time, where the browser will tell us — and how far to trust it.
//
// `renderMs` in the PerfLog is the CPU time BLOCKED inside renderer.render().
// WebGL is asynchronous: the call returns once the commands are queued, so a
// frame that costs the GPU 9 ms can report 2 ms of render and the same 2 ms
// after its fragment cost has doubled. Every budget of the release candidate
// that says "ms of GPU" needs the other clock.
//
// EXT_disjoint_timer_query_webgl2 is that clock: it brackets a run of GL
// commands and reports how long they took. It is not everywhere (Safari does
// not expose it; a browser may withdraw it), which is why everything here
// answers `null` rather than a guess when it is missing — a table cell that
// says "n/d" is honest, one that says 0 is not.
//
// WHAT WAS LEARNED MEASURING WITH IT (Chromium on ANGLE/Metal, Apple M2 Pro),
// because each of these produced a wrong table before it was understood:
//
//  · The query runs from the moment its commands are SUBMITTED to the moment
//    the GPU has finished them. With other frames still queued in front, that
//    wait is counted: twenty-four frames issued back to back each "took" 10 to
//    12 ms, growing along the queue, for a frame that takes one. So the queue
//    is drained (a 1×1 readPixels blocks until the GPU is idle) immediately
//    before every timed frame.
//
//  · The GPU clocks itself to its load, and a 1–2 ms frame is hardly any. The
//    same pose, same pixels, comes back on PLATEAUS — about 0.74, 0.99, 1.17
//    and 2.03 ms were all seen for one frame — steady for a few samples and
//    then on another. Untimed frames are drawn before each sample to push the
//    clock up, and the figure reported is the FASTEST sample: nothing makes a
//    frame finish early, so the minimum is the nearest thing to "at full
//    clock" and the most repeatable of the statistics.
//
//  · Even so it moves between runs on that machine. A gate of "no slower than
//    the baseline" cannot be decided by one number against a stored one:
//    measure both builds in the same sitting, alternating, and compare several
//    runs — the rule this project already follows for a phone's thermals.
//
// Dev tooling only: nothing in the game's own loop calls this.
// ————————————————————————————————————————————————————————————————

/** The extension's two enums; its typings are not in lib.dom. */
interface TimerQueryExt {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

export interface GpuTiming {
  /** The FASTEST valid sample, in milliseconds — see the note above for why the minimum and not the median. */
  ms: number
  median: number
  max: number
  /** Every valid sample, in the order taken. */
  samples: number[]
  /** How many were asked for; fewer valid ones means disjoint events or timeouts in between. */
  asked: number
}

export interface GpuTimerOptions {
  /** Timed frames. Default 15. */
  samples?: number
  /** Untimed frames drawn back to back before each timed one, to bring the GPU's clock up. Default 6. */
  warmup?: number
  /** Milliseconds of continuous drawing before the first sample. Default 150. */
  prerollMs?: number
}

/** How long to wait for one query before giving up on it. */
const QUERY_TIMEOUT_MS = 3000

/**
 * A macrotask boundary that a background tab does not throttle.
 *
 * Query results only become readable after the task that issued the query has
 * ended, so there has to be a yield — and it cannot be requestAnimationFrame
 * (frozen in automation tabs) nor setTimeout alone (clamped to once a second
 * when the tab is hidden, which would stretch a fifteen-sample measurement to
 * a quarter of a minute). A MessageChannel hop is neither.
 */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel()
    ch.port1.onmessage = () => {
      ch.port1.close()
      resolve()
    }
    ch.port2.postMessage(0)
  })
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export class GpuTimer {
  private gl: WebGL2RenderingContext
  private ext: TimerQueryExt
  private readonly onePixel = new Uint8Array(4)

  private constructor(gl: WebGL2RenderingContext, ext: TimerQueryExt) {
    this.gl = gl
    this.ext = ext
  }

  /** Null when the context cannot time anything — the caller reports "not available", never zero. */
  static create(gl: WebGLRenderingContext | WebGL2RenderingContext): GpuTimer | null {
    if (typeof (gl as WebGL2RenderingContext).createQuery !== 'function') return null
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQueryExt | null
    return ext ? new GpuTimer(gl as WebGL2RenderingContext, ext) : null
  }

  /** Waits (without a frame callback) until `query` has a result, or the deadline passes. */
  private async settled(query: WebGLQuery): Promise<boolean> {
    const { gl } = this
    const deadline = performance.now() + QUERY_TIMEOUT_MS
    let polls = 0
    while (performance.now() < deadline) {
      // Mostly cheap hops; a real sleep now and then so a slow GPU process is
      // waited for rather than spun against.
      if (++polls % 8 === 0) await sleep(2)
      else await nextTask()
      if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return true
    }
    return false
  }

  /** Blocks until the GPU has finished everything queued so far. */
  private drain() {
    const { gl } = this
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.onePixel)
  }

  /** One timed execution of `draw` on an empty queue. Null on a disjoint event or a timeout. */
  private async once(draw: () => void): Promise<number | null> {
    const { gl, ext } = this
    // Reading the flag clears it, so a disjoint event from before this query
    // (a throttled GPU, another tab) is not blamed on it.
    gl.getParameter(ext.GPU_DISJOINT_EXT)
    const query = gl.createQuery()
    if (!query) return null
    try {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
      try {
        draw()
      } finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT)
      }
      gl.flush()
      if (!(await this.settled(query))) return null
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) return null
      return (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6
    } finally {
      gl.deleteQuery(query)
    }
  }

  /**
   * GPU milliseconds for one execution of `draw`: the fastest of `samples`
   * timed frames, each drawn on a drained queue straight after `warmup`
   * untimed ones. Null if not a single sample came back clean.
   */
  async measure(draw: () => void, opts: GpuTimerOptions = {}): Promise<GpuTiming | null> {
    const samples = opts.samples ?? 15
    const warmup = opts.warmup ?? 6
    const prerollUntil = performance.now() + (opts.prerollMs ?? 150)
    // Drained every few frames, or the pre-roll would only measure how fast
    // commands can be queued and leave a backlog in front of the first sample.
    for (let n = 1; performance.now() < prerollUntil; n++) {
      draw()
      if (n % 4 === 0) this.drain()
    }
    const got: number[] = []
    for (let i = 0; i < samples; i++) {
      for (let k = 0; k < warmup; k++) draw()
      this.drain()
      const ms = await this.once(draw)
      if (ms !== null) got.push(ms)
    }
    if (got.length === 0) return null
    const sorted = got.slice().sort((a, b) => a - b)
    const mid = sorted.length >> 1
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    const r = (v: number) => Math.round(v * 1000) / 1000
    return { ms: r(sorted[0]), median: r(median), max: r(sorted[sorted.length - 1]), samples: got.map(r), asked: samples }
  }
}
