// ————————————————————————————————————————————————————————————————
// A Web Audio graph that plays nothing and writes everything down.
//
// Just enough of BaseAudioContext for jingleSynth.ts: it records which nodes
// were built, what was plugged into what, when each source starts and stops
// and every value a parameter was sent to. (test/audioEngine.test.ts has a
// bigger one of its own for the whole engine; this is the small one a pure
// scheduling function needs.)
// ————————————————————————————————————————————————————————————————

export interface ParamEvent {
  kind: 'set' | 'linear' | 'exp'
  value: number
  time: number
}

export class RecordingParam {
  value: number
  events: ParamEvent[] = []
  /** Nodes plugged into this parameter (an LFO). */
  inputs: RecordingNode[] = []
  constructor(value: number) {
    this.value = value
  }
  setValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'set', value, time })
    return this
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push({ kind: 'linear', value, time })
    return this
  }
  /**
   * Stricter than recording: an exponential ramp has to start from a value
   * of its own sign. A browser throws on a target of zero, and from a value
   * of zero it holds zero to the end and then jumps — an attack written that
   * way is silent and then clicks, which a test that only reads the events
   * would never notice.
   */
  exponentialRampToValueAtTime(value: number, time: number) {
    const from = this.last ? this.last.value : this.value
    if (!(value > 0 || value < 0)) throw new RangeError(`an exponential ramp to ${value}`)
    if (!(from * value > 0)) throw new RangeError(`an exponential ramp from ${from} to ${value}: it holds and then jumps`)
    this.events.push({ kind: 'exp', value, time })
    return this
  }
  /** The last thing the parameter was told, in the order it was told. */
  get last(): ParamEvent | null {
    return this.events.length ? this.events[this.events.length - 1] : null
  }
}

export class RecordingNode {
  kind: string
  type = ''
  loop = false
  buffer: unknown = null
  outputs: (RecordingNode | RecordingParam)[] = []
  startedAt: number | null = null
  stoppedAt: number | null = null
  gain!: RecordingParam
  frequency!: RecordingParam
  detune!: RecordingParam
  Q!: RecordingParam
  pan!: RecordingParam
  constructor(kind: string, params: Record<string, number>) {
    this.kind = kind
    for (const [name, value] of Object.entries(params)) (this as unknown as Record<string, RecordingParam>)[name] = new RecordingParam(value)
  }
  connect(dst: RecordingNode | RecordingParam) {
    this.outputs.push(dst)
    if (dst instanceof RecordingParam) dst.inputs.push(this)
    return dst
  }
  /** A source starts once: a browser throws InvalidStateError on the second start(). */
  start(when = 0) {
    if (this.startedAt !== null) throw new Error(`a ${this.kind} was started twice`)
    this.startedAt = when
  }
  /** stop() may be called again — the browser applies the last call — but never before start(). */
  stop(when = 0) {
    if (this.startedAt === null) throw new Error(`a ${this.kind} was stopped before it was started`)
    this.stoppedAt = when
    this.stops++
  }
  /** How many times stop() was called. */
  stops = 0
  /** Every parameter this node has. */
  get params(): RecordingParam[] {
    return Object.values(this).filter((v): v is RecordingParam => v instanceof RecordingParam)
  }
}

export class RecordingContext {
  currentTime = 0
  sampleRate = 48000
  nodes: RecordingNode[] = []
  buffers = 0
  private make(kind: string, params: Record<string, number>) {
    const node = new RecordingNode(kind, params)
    this.nodes.push(node)
    return node
  }
  createGain() {
    return this.make('gain', { gain: 1 })
  }
  createOscillator() {
    return this.make('osc', { frequency: 440, detune: 0 })
  }
  createBiquadFilter() {
    return this.make('biquad', { frequency: 350, Q: 1, detune: 0 })
  }
  createBufferSource() {
    return this.make('source', { detune: 0 })
  }
  createStereoPanner() {
    return this.make('panner', { pan: 0 })
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    this.buffers++
    const data = new Float32Array(length)
    return { length, sampleRate, duration: length / sampleRate, getChannelData: () => data }
  }
  /** A node to play into that is not counted as part of what the synth built. */
  sink(): RecordingNode {
    return new RecordingNode('sink', {})
  }
  of(kind: string): RecordingNode[] {
    return this.nodes.filter((n) => n.kind === kind)
  }
}

/** The fake, typed as the real thing for the function under test. */
export const asAudioContext = (ctx: RecordingContext) => ctx as unknown as BaseAudioContext
export const asAudioNode = (node: RecordingNode) => node as unknown as AudioNode
