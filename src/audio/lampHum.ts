import { mulberry32 } from '../game/Rng.ts'
import { LAMP_ATTACK } from '../game/readingLamp.ts'

/** Short, warm ballast resonance. A mono buffer made at unlock lets even a
 * slow frame play the entire envelope, with no free-running oscillator. */
export function buildLampHum(ctx: BaseAudioContext): AudioBuffer {
  const rate = 12000
  const duration = 0.64
  const buffer = ctx.createBuffer(1, duration * rate, rate)
  const data = buffer.getChannelData(0)
  const random = mulberry32(0x301ac)
  let air = 0
  let low = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate
    const u = t < LAMP_ATTACK ? t / LAMP_ATTACK : (duration - t) / (duration - LAMP_ATTACK)
    const env = u * u * (3 - 2 * u)
    // Soft rustle around the mains harmonics. The second harmonic keeps
    // the hum identifiable on small speakers without adding a sharp buzz.
    air += 0.31 * (random() - 0.5 - air)
    low += 0.07 * (air - low)
    const phase = 2 * Math.PI * 100 * t
    const windings = 0.54 * Math.sin(phase) + 0.31 * Math.sin(2 * phase) + 0.11 * Math.sin(3 * phase)
    data[i] = env * (windings + 0.64 * (air - low))
  }
  return buffer
}
