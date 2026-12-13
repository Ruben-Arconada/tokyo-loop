import { AXLE_Z, BOGIE_Z, CAR_OFFSETS } from '../game/TrainConsist.ts'
import { doubleFields } from '../game/doubleFields.ts'

const bogies = CAR_OFFSETS.flatMap((z) => [z + BOGIE_Z, z - BOGIE_Z])
const axles = bogies.flatMap((z) => [z + AXLE_Z, z - AXLE_Z])

/** Stationary roadside listener. The traction car is in the middle, but
 * the wheels fill the frame long before it arrives and after it leaves. */
export class CrossingMix {
  active = false
  private previous = -Infinity
  motor = 1
  wheels = 1
  pitch = 1
  pan = 0
  contact = -1

  constructor() {
    doubleFields(this, ['motor', 'wheels', 'pitch', 'pan'])
  }

  update(active: boolean, remaining: number, speedKmh: number) {
    this.active = active
    this.contact = -1
    if (!active) {
      this.previous = -Infinity
      this.motor = this.wheels = this.pitch = 1
      this.pan = 0
      return
    }

    // Right to left. Use the actual km/h for Doppler, the game distance
    // for framing. Limit the stereo width so the bell remains the anchor.
    const distance = Math.sqrt(remaining * remaining + 12 * 12)
    const radial = remaining / distance
    this.pan = 0.34 * radial
    this.pitch = 343 / (343 - (radial * speedKmh) / 3.6)
    this.motor = 12 / distance
    let energy = 0
    for (let i = 0; i < bogies.length; i++) {
      const d = (remaining - bogies[i]) / 5
      energy += 1 / (1 + d * d)
    }
    this.wheels = 0.91 * Math.sqrt(energy)

    // One brief joint sound per axle at the crossing deck instead of the
    // two bogies heard through the cab floor. No backlog on cuts or seeks.
    const travel = this.previous - remaining
    if (speedKmh > 0 && travel > 0 && travel < 2 * AXLE_Z) {
      for (let i = 0; i < axles.length; i++) {
        if (remaining <= axles[i] && this.previous > axles[i]) {
          this.contact = i
          break
        }
      }
    }
    this.previous = remaining
  }
}

/** Two close modes carry the metallic beat. Higher, inharmonic modes die
 * before the next flash. Mono, generated once at unlock, under 31 KiB. */
export function buildCrossingBell(ctx: BaseAudioContext) {
  const hz = 24000
  const buffer = ctx.createBuffer(1, 0.32 * hz, hz)
  const data = buffer.getChannelData(0)
  for (const [frequency, amplitude, decay] of [
    [642, 0.141, 0.074],
    [650, 0.038, 0.057],
    [1137, 0.062, 0.047],
    [1655, 0.042, 0.032],
    [2492, 0.021, 0.022],
    [3643, 0.013, 0.012],
  ]) {
    for (let i = 0; i < data.length; i++) {
      const t = i / hz
      data[i] += amplitude * Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t / decay)
    }
  }
  for (let i = 0; i < data.length; i++) {
    data[i] *= Math.min(1, i / 52, (data.length - 1 - i) / 640)
  }
  return buffer
}
