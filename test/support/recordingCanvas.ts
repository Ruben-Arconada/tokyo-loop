import { createHash } from 'node:crypto'

// ————————————————————————————————————————————————————————————————
// A stand-in for <canvas> that paints nothing and remembers everything.
//
// Node has no canvas, so a texture maker cannot be run for its pixels here.
// But a 2D canvas is a deterministic machine: the same calls with the same
// arguments in the same order leave the same pixels behind. So the list of
// calls IS the picture, one step removed — and comparing two lists is an
// exact test of "did this maker paint the same thing?" that needs no GPU, no
// fonts and no browser. (`__artworkHash()` in dev is the same question asked
// of the real pixels.)
//
// Every call and every property write becomes one line of text; numbers are
// written with String(), which round-trips a double exactly, so a difference
// in the last bit of one random draw is a different transcript.
//
// That exactness has one enemy. Math.sin and Math.cos are "implementation-
// approximated" in the language spec: an engine may return either neighbour
// of the true value, and builds of the same engine for different CPUs
// legitimately do (one fused multiply-add inside the polynomial is enough).
// A digest recorded on an arm64 laptop could then fail on the x64 CI runner
// with no texture changed — and CI runs these tests before every deploy.
// So while recording, trig is done in plain arithmetic: + − × ÷ are exact in
// IEEE 754 and cannot differ anywhere. Nothing else the makers call today is
// approximated (floor, round, min, abs are exact). A maker that reaches for
// pow, exp, log, atan2 or hypot needs the same treatment before its digest
// can be trusted across machines.
// ————————————————————————————————————————————————————————————————

/**
 * sin by Taylor series after folding onto [−π/2, π/2]. Within a few ulps of
 * the engine's own — nowhere near a pixel — and, unlike it, the same bits on
 * every machine. It only has to agree with ITSELF: the digests it feeds were
 * recorded through it too.
 */
function portableSin(x: number): number {
  if (!Number.isFinite(x)) return NaN
  // sin(x) = (−1)^k · sin(x − kπ)
  const k = Math.round(x / Math.PI)
  const r = x - k * Math.PI
  const r2 = r * r
  let term = r
  let sum = r
  // The x²⁵ term is below 1e-20 at π/2: twelve rounds is past double precision.
  for (let n = 1; n <= 12; n++) {
    term *= -r2 / (2 * n * (2 * n + 1))
    sum += term
  }
  return k % 2 === 0 ? sum : -sum
}

const portableCos = (x: number): number => portableSin(x + Math.PI / 2)

export interface RecordingCanvas {
  width: number
  height: number
  getContext(kind: string): unknown
  /** One line per 2D call or property write, in the order they happened. */
  readonly lines: readonly string[]
  /** `WxH:` plus a digest of `lines` — what a golden value pins. */
  digest(): string
}

const isRecordingCanvas = (v: unknown): v is RecordingCanvas =>
  !!v && typeof v === 'object' && typeof (v as RecordingCanvas).digest === 'function' && Array.isArray((v as RecordingCanvas).lines)

function makeRecordingCanvas(): RecordingCanvas {
  const lines: string[] = []
  // Gradients and patterns are objects the maker passes back in (`fillStyle =
  // gradient`); each gets a serial name so the transcript can say which one.
  const handles = new Map<object, string>()
  const written = new Map<string, unknown>()

  const show = (v: unknown): string => {
    if (typeof v === 'number') return String(v)
    if (typeof v === 'string') return JSON.stringify(v)
    if (v && typeof v === 'object') {
      const handle = handles.get(v)
      if (handle) return handle
      if (isRecordingCanvas(v)) return `canvas(${v.digest()})`
      // ImageData and friends: the pixels are the argument.
      const data = (v as { data?: unknown }).data
      if (ArrayBuffer.isView(data)) {
        const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        return `pixels(${createHash('sha256').update(bytes).digest('hex').slice(0, 16)})`
      }
    }
    return String(v)
  }

  const imageData = (w: unknown, h: unknown) => {
    const width = Math.max(0, Math.floor(Number(w)))
    const height = Math.max(0, Math.floor(Number(h)))
    return { width, height, data: new Uint8ClampedArray(width * height * 4) }
  }

  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === 'symbol') return undefined
        if (written.has(prop)) return written.get(prop)
        return (...args: unknown[]) => {
          lines.push(`${prop}(${args.map(show).join(',')})`)
          switch (prop) {
            case 'createRadialGradient':
            case 'createLinearGradient':
            case 'createConicGradient':
            case 'createPattern': {
              const name = `g${handles.size}`
              const handle = {
                addColorStop: (offset: number, color: string) => {
                  lines.push(`${name}.addColorStop(${show(offset)},${show(color)})`)
                },
              }
              handles.set(handle, name)
              return handle
            }
            // Text is measured by the platform's fonts; any fixed answer will
            // do here as long as it is the SAME answer every run.
            case 'measureText':
              return { width: [...String(args[0])].length * 10 }
            // Blank pixels of the right shape, so a maker that builds its
            // picture in an ImageData still runs; what it writes into them is
            // captured when it hands them back to putImageData.
            case 'createImageData':
              return imageData(args[0], args[1])
            case 'getImageData':
              return imageData(args[2], args[3])
            default:
              return undefined
          }
        }
      },
      set(_target, prop, value) {
        if (typeof prop === 'symbol') return true
        written.set(prop, value)
        lines.push(`${prop}=${show(value)}`)
        return true
      },
    },
  )

  const canvas: RecordingCanvas = {
    width: 0,
    height: 0,
    lines,
    getContext: () => ctx,
    digest() {
      const hash = createHash('sha256')
      for (const line of lines) hash.update(line).update('\n')
      return `${canvas.width}x${canvas.height}:${hash.digest('hex').slice(0, 16)}`
    },
  }
  return canvas
}

/**
 * Puts a `document` on the global that hands out recording canvases, and
 * returns the list they are appended to. The texture makers only ever ask the
 * document for `createElement('canvas')`, so that is all this one knows.
 *
 * Also swaps Math.sin/Math.cos for the portable pair above, for the rest of
 * the process — which is this test file and nothing else: the node runner
 * gives every file a process of its own.
 */
export function installRecordingDocument(): RecordingCanvas[] {
  Math.sin = portableSin
  Math.cos = portableCos
  const canvases: RecordingCanvas[] = []
  ;(globalThis as { document?: unknown }).document = {
    createElement(tag: string) {
      if (tag !== 'canvas') throw new Error(`recordingCanvas: nobody taught this document to make <${tag}>`)
      const canvas = makeRecordingCanvas()
      canvases.push(canvas)
      return canvas
    },
  }
  return canvases
}
