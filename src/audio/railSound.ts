import { mulberry32 } from '../game/Rng.ts'

// Short mono material. At this rate the entire set, including the moving
// contact patch, occupies 480 KiB. Web Audio resamples at the output rate.
const RATE = 24000
const PROFILES = 4

/**
 * Excite a damped mode of the steel or the car floor with a contact force.
 * The poles are a conjugate pair with the given decay time. The difference
 * at the input rejects DC. All of this runs at unlock, never in the drive.
 */
function resonate(out: Float32Array, force: Float32Array, hz: number, decayMs: number, gain: number, lagMs: number) {
  const r = Math.exp(-1000 / (decayMs * RATE))
  const a = 2 * r * Math.cos(2 * Math.PI * hz / RATE)
  const b = r * r
  let prev = 0, prev2 = 0, x = 0
  for (let i = 0, j = Math.round(lagMs * RATE / 1000); j < out.length; i++, j++) {
    const next = a * prev - b * prev2 + (force[i] - x)
    out[j] += gain * next
    prev2 = prev
    prev = next
    x = force[i]
  }
}

function buildImpact(ctx: BaseAudioContext, profile: number, trailing: boolean): AudioBuffer {
  const joint = mulberry32(0x5ca100 + profile)
  const grit = mulberry32(0xb091e0 + profile * 2 + Number(trailing))
  const buffer = ctx.createBuffer(1, Math.round(RATE * 0.14), RATE)
  const data = buffer.getChannelData(0)
  const force = new Float32Array(data.length)
  // Two wheel treads cross slightly out of line. Each patch compresses,
  // unloads and scrapes over the lip. No second axle is baked into the sound.
  const width = (trailing ? 0.39 : 0.28) + 0.08 * joint()
  const stagger = 2.8 + 4.2 * joint()
  const scrape = 5.4 + 2.4 * joint()
  for (let side = 0; side < 2; side++) {
    const offset = side * Math.round(stagger * RATE / 1000)
    for (let i = 1; i < RATE * 0.068; i++) {
      const ms = i * 1000 / RATE
      const pressure = ms / width
      const bump = pressure * Math.exp(1 - pressure)
      const rough = (grit() - 0.5) * Math.min(1, ms / 0.32) * Math.exp(-ms / scrape)
      force[i + offset] += (side ? 0.67 : 1) * (bump + 6.1 * rough)
    }
  }

  // A low blow in the underframe followed by a spray of much shorter
  // modes. A handful of high-Q tones alone sounds like a hollow ball.
  const steel = 0.94 + joint() * 0.12
  const box = trailing ? 0.9 : 1
  const lag = trailing ? 4.1 : 2.7
  resonate(data, force,   78,       15, 0.75,       lag)
  resonate(data, force,  122 * box, 11, 0.48,       lag + 0.8)
  resonate(data, force,  197 * box,  8, 0.29,       lag)
  resonate(data, force,  283 * box,  5, 0.19,       lag + 1.8)
  const clang = new Float32Array(data.length)
  for (let n = 0; n < 18; n++) {
    const hz = (410 + 98 * (n + joint())) * steel
    const amplitude = 0.18 + 0.18 * joint()
    resonate(clang, force, hz, 6 + 6 * joint(), amplitude, 0.3 + joint() * 6)
  }

  // A spray of steel grit and the return through the hollow frame both
  // follow the leading edge. Keep these broadband to avoid a pitched beep.
  for (let i = 0; i < force.length; i++) {
    const ms = i * 1000 / RATE - 4
    force[i] = ms > 0 ? (grit() - 0.5) * ms * Math.exp(-ms / 9) : 0
  }
  for (let n = 0; n < 16; n++) {
    resonate(clang, force, 530 + (n + joint()) * 80, 1.65, 1.4, 5 * joint())
  }

  for (const delay of [11, 19, 26]) {
    const d = Math.round((delay + joint() * 3) * RATE / 1000)
    const gain = 0.76 * Math.exp(-delay / 19)
    for (let i = data.length - 1; i >= d; i--) {
      data[i] += data[i - d] * gain
      clang[i] += clang[i - d] * gain
    }
  }

  // Weight floor and edge separately so that the brighter axle is still
  // audible on a small speaker even on a particularly bass-heavy joint.
  const attack = RATE * 0.024
  const toLevel = (samples: Float32Array, level: number) => {
    let energy = 0
    for (let i = 0; i < attack; i++) energy += samples[i] * samples[i]
    return level * Math.sqrt(attack / energy)
  }
  const bass = toLevel(data, trailing ? 0.31 : 0.27)
  const edge = toLevel(clang, trailing ? 0.17 : 0.21)
  for (let i = 0; i < data.length; i++) {
    const y = data[i] * bass + clang[i] * edge
    const damping = Math.exp(-Math.max(0, i / RATE - 0.033) * 172)
    data[i] = y / Math.sqrt(1 + y * y) * damping
  }
  return buffer
}

export function buildRailImpacts(ctx: BaseAudioContext): AudioBuffer[] {
  return Array.from({ length: 2 * PROFILES }, (_, i) => buildImpact(ctx, i >> 1, (i & 1) !== 0))
}

/** Both axles see the same surface, including when revisiting a place. */
export function railProfile(joint: number, trailing: boolean): number {
  return (Math.imul(joint, 0x9e3779b1) >>> 30) * 2 + Number(trailing)
}

/**
 * Contact texture that travels with the wheels. Interpolate roughness on
 * two length scales, wrapping both at the loop point. The body's low roar
 * and the higher rub use this one source, independent of rain and brakes.
 */
export function buildRailBed(ctx: BaseAudioContext): AudioBuffer {
  const random = mulberry32(0x7261696c)
  const buffer = ctx.createBuffer(1, RATE * 4, RATE)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1
  for (const count of [17, 103]) {
    const start = random()
    let previous = start
    for (let k = 1, i = 0; k <= count; k++) {
      const next = k === count ? start : random()
      const from = i
      const end = Math.round(k * data.length / count)
      for (; i < end; i++) data[i] *= 0.62 + 0.38 * (previous + (next - previous) * (i - from) / (end - from))
      previous = next
    }
  }
  return buffer
}
