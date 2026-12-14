import { QUIET_JOURNEY, type JourneyKind } from '../game/quietJourneyLayout.ts'
import { shortestLoopDelta } from '../game/renderInterp.ts'
import type { StationMarker } from '../game/Track.ts'
import { doubleFields } from '../game/doubleFields.ts'

/** Longest scheduled voice. Allow it to drain before suspending on mute. */
export const QUIET_TAIL_S = 0.78

/** One shared nature clock, even in the woods. No new beds, loops or timers. */
export class QuietSound {
  depth = 0
  private kind?: JourneyKind
  private reply = false

  constructor() {
    doubleFields(this, ['depth'])
  }

  /** Match the lens, including the stationary platform camera and the lap seam. */
  position(marker: StationMarker, viewT: number, length: number) {
    const id = marker.id
    if (id !== 'bamboo' && id !== 'forest-inn') {
      if (!this.kind) return
      this.depth = 0
      this.kind = undefined
      this.reply = false
      return
    }
    const s = shortestLoopDelta(marker.tFraction, viewT) * length
    const edge = Math.min(s - QUIET_JOURNEY.start, QUIET_JOURNEY.end - s)
    const x = edge <= 1e-6 ? 0 : Math.min(1, edge / 52)
    this.depth = x * x * (3 - 2 * x)
    if (!this.depth || this.kind !== id) this.reply = false
    this.kind = id
  }

  /** Zero leaves the slot to the ordinary seasonal chorus. A distant reply
   * is decided on its own frame, never pre-scheduled across a pause or jump. */
  play(ctx: BaseAudioContext, bus: AudioNode, noise: AudioBuffer, t: number, level: number, night: boolean): number {
    if (!this.depth || level <= 0) return 0
    const gain = this.depth * level
    if (this.kind === 'bamboo') {
      // Give every other slot back to the birds or insects.
      this.reply = !this.reply
      if (!this.reply) return 0
      leaves(ctx, bus, noise, t, gain)
      return 1.6 + Math.random() * 1.7
    }
    if (!night) {
      this.reply = false
      return 0
    }
    cricket(ctx, bus, t, gain, this.reply)
    this.reply = !this.reply && Math.random() < 0.78
    return this.reply ? 0.47 + Math.random() * 0.42 : 1.55 + Math.random() * 1.45
  }
}

/** A single voice per call. Wing strokes share a pitch with a slight fall,
 * each side has its own pitch range and the far side is softer and shorter. */
function cricket(ctx: BaseAudioContext, bus: AudioNode, t: number, level: number, far: boolean) {
  const osc = ctx.createOscillator()
  const envelope = ctx.createGain()
  const side = ctx.createStereoPanner()
  side.pan.value = (far ? 1 : -1) * (0.32 + Math.random() * 0.3)
  osc.connect(envelope)
  envelope.connect(side)
  side.connect(bus)
  const pitch = (far ? 4110 : 3510) + Math.random() * 230
  const strokes = (far ? 2 : 3) + Math.floor(Math.random() * 2)
  const peak = (far ? 0.011 : 0.023) * level
  const start = t + 0.012
  let at = start
  for (let i = 0; i < strokes; i++) {
    const f = pitch * (1 + Math.random() * 0.009)
    const hit = peak * (0.76 + Math.random() * 0.24)
    osc.frequency.setValueAtTime(f, at)
    osc.frequency.linearRampToValueAtTime(f * 0.973, at + 0.036)
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(hit, at + 0.007)
    envelope.gain.exponentialRampToValueAtTime(hit * 0.045, at + 0.034)
    envelope.gain.linearRampToValueAtTime(0, at + 0.042)
    at += 0.049 + Math.random() * 0.014
  }
  osc.start(start)
  osc.stop(at)
}

/** A breeze turning bamboo leaves. A single short slice of the existing
 * noise, with a second, smaller gust on its way out. */
function leaves(ctx: BaseAudioContext, bus: AudioNode, noise: AudioBuffer, t: number, level: number) {
  const src = ctx.createBufferSource()
  src.buffer = noise
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 0.75
  band.frequency.setValueAtTime(1050, t)
  band.frequency.linearRampToValueAtTime(3450, t + 0.21)
  band.frequency.linearRampToValueAtTime(1280, t + 0.76)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(level * 0.03, t + 0.18)
  g.gain.linearRampToValueAtTime(level * 0.011, t + 0.31)
  g.gain.linearRampToValueAtTime(level * 0.021, t + 0.42)
  g.gain.linearRampToValueAtTime(0, t + 0.76)
  src.connect(band)
  band.connect(g)
  const side = ctx.createStereoPanner()
  side.pan.value = (Math.random() - 0.5) * 1.2
  g.connect(side)
  side.connect(bus)
  src.start(t, Math.random())
  src.stop(t + QUIET_TAIL_S)
}
