import { BOGIE_Z, CAB_OFFSET, CAR_OFFSETS, CONSIST_LEN, NOSE_LEN } from '../game/TrainConsist.ts'
import { SPEED_SCALE } from '../game/Train.ts'
import { doubleFields } from '../game/doubleFields.ts'

const half = CONSIST_LEN / 2 + NOSE_LEN
const bogies = CAR_OFFSETS.flatMap((z) => [half - z - BOGIE_Z, half - z + BOGIE_Z])
const range = 136

/** The nose of the other train is measured from our nose. Allow for
 * listening from the rear as well, even in a front-on approach. */
export function passingInRange(gap: number, speed: number) {
  return speed > 0 && Number.isFinite(speed) && gap < range && gap > -range - 4 * half
}

/** A lightly beating electric drive. Integer cycles in the loop keep every
 * partial continuous across its seam. Synthesised once, 64 kB mono. */
export function buildPassingMotor(ctx: BaseAudioContext) {
  const hz = 16000
  const buffer = ctx.createBuffer(1, hz, hz)
  const data = buffer.getChannelData(0)
  for (const [frequency, amplitude] of [
    [118, 0.18],
    [121, 0.07],
    [237, 0.15],
    [242, 0.066],
    [353, 0.036],
    [479, 0.045],
    [487, 0.024],
    [718, 0.032],
    [951, 0.014],
  ]) {
    const step = (2 * Math.PI * frequency) / hz
    for (let i = 0; i < hz; i++) data[i] += amplitude * Math.sin(step * i + frequency)
  }
  return buffer
}

function lobe(gap: number, width: number) {
  const d = gap / width
  return 1 / (1 + d * d)
}

/** The six distinct bursts follow distance, not a timer or a prerecorded
 * pass. Air at the nose compresses first, then the edge of the roof and
 * the bogies go by the window. The wake is softer and a little longer. */
export class PassingMix {
  pitch = 1
  pan = 0
  motor = 0
  body = 0
  air = 0
  brightness = 0

  constructor() {
    doubleFields(this, ['pitch', 'pan', 'motor', 'body', 'air', 'brightness'])
  }

  update(gap: number, speed: number, cab: boolean, yaw: number) {
    const facing = cab ? -1 : Math.sin(yaw)
    const nose = gap + half + CAB_OFFSET * facing
    const centre = nose + half
    const tail = centre + half
    const outside = Math.max(0, nose, -tail)
    const broadside = Math.sqrt(lobe(outside, cab ? 13 : 20))
    const rolloff = Math.min(1, Math.max(0, (range - outside) / 44))
    const rate = Math.min(1.25, speed / (150 * SPEED_SCALE))
    const level = Math.sqrt(rate) * rolloff
    const radial = centre / Math.sqrt(centre * centre + (cab ? 9 : 19) ** 2)
    // The animation runs in world units. Doppler needs actual m/s.
    const ms = (rate * 150) / 3.6
    this.pitch = 343 / (343 - ms * radial)
    this.pan = cab ? 0.06 + 0.5 * broadside : -0.23 * facing - 0.59 * Math.cos(yaw) * radial

    const pressure = lobe(nose - 1.35, 1.7)
    const wake = lobe(tail + 3, 5.2)
    let wheels = 0
    for (let i = 0; i < bogies.length; i++) wheels += lobe(nose + bogies[i], cab ? 1.2 : 2.6)
    const drive = Math.sqrt(lobe(centre, 32))
    // Recognisable sequence even on a phone speaker: a close pressure
    // slap, six separate sets of wheels, then air spilling off the tail.
    // Keep the distant motor subdued and the near effect mostly low-mid.
    // The exterior has no windscreen treble cut. Reserve peak headroom
    // when the orbit puts the closest bogie hard to one side.
    const near = cab ? level : level * (1 - 0.18 * broadside)
    this.motor = near * drive * (0.109 + 0.029 * radial) * (1 + 0.36 * broadside)
    this.body = near * (0.29 * broadside + 1.36 * pressure + 0.47 * wake + 0.37 * wheels)
    this.air = near * (0.102 * broadside + rate * (0.72 * pressure + 0.18 * wake) + 0.335 * wheels)
    this.brightness = (490 + 460 * broadside + 770 * wheels + 690 * pressure) * this.pitch
  }
}

/** Three short-lived sources per encounter, never one per bogie. The
 * shared train bus already knows about windows, distance and reflections. */
export class PassingTrain {
  private readonly mix = new PassingMix()
  private readonly drive: AudioBufferSourceNode
  private readonly roar: AudioBufferSourceNode
  private readonly wind: AudioBufferSourceNode
  private readonly motor: GainNode
  private readonly body: GainNode
  private readonly air: GainNode
  private readonly tone: BiquadFilterNode
  private readonly direction: StereoPannerNode
  private readonly output: GainNode
  private ducked?: boolean

  constructor(ctx: AudioContext, bus: AudioNode, motor: AudioBuffer, rail: AudioBuffer, noise: AudioBuffer) {
    this.output = ctx.createGain()
    this.output.gain.value = 0
    this.output.connect(bus)
    this.direction = ctx.createStereoPanner()
    this.direction.connect(this.output)

    // Keep the low pressure centred. The upper wheel band and gears
    // travel together across the image. Offset the shared PCM from the
    // player's own rolling noise and the weather.
    const start = (buffer: AudioBuffer, end: AudioNode, offset: number) => {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true
      src.connect(end)
      src.start(ctx.currentTime, offset)
      return src
    }
    this.motor = ctx.createGain()
    this.motor.gain.value = 0
    this.motor.connect(this.direction)
    this.drive = start(motor, this.motor, 0)
    this.body = ctx.createGain()
    this.body.gain.value = 0
    this.body.connect(this.output)
    const low = ctx.createBiquadFilter()
    low.type = 'bandpass'
    low.frequency.value = 183
    low.Q.value = 0.86
    low.connect(this.body)
    this.roar = start(rail, low, 1.47)
    this.air = ctx.createGain()
    this.air.gain.value = 0
    this.air.connect(this.direction)
    this.tone = ctx.createBiquadFilter()
    this.tone.type = 'bandpass'
    this.tone.Q.value = 0.92
    this.tone.connect(this.air)
    this.wind = start(noise, this.tone, 0.61)
  }

  update(t: number, gap: number, speed: number, cab: boolean, yaw: number, duck: boolean) {
    const m = this.mix
    m.update(gap, speed, cab, yaw)
    this.direction.pan.setTargetAtTime(m.pan, t, 0.046)
    this.drive.playbackRate.setTargetAtTime(m.pitch, t, 0.028)
    this.roar.playbackRate.setTargetAtTime(0.84 * m.pitch, t, 0.035)
    this.wind.playbackRate.setTargetAtTime(0.73 * m.pitch, t, 0.035)
    // At P5 from Nagoya the arrival call overlaps the whole encounter.
    // Leave room for consonants but keep the pressure in the low band.
    const upper = duck ? 0.7 : 1
    this.motor.gain.setTargetAtTime(m.motor * upper, t, 0.045)
    this.body.gain.setTargetAtTime(m.body, t, 0.014)
    this.air.gain.setTargetAtTime(m.air * upper, t, 0.014)
    this.tone.frequency.setTargetAtTime(m.brightness, t, 0.012)
    if (duck !== this.ducked) {
      this.output.gain.setTargetAtTime(duck ? 0.56 : 1, t, duck ? 0.018 : 0.075)
      this.ducked = duck
    }
  }

  stop(t: number, immediate: boolean) {
    if (!immediate) this.output.gain.setTargetAtTime(0, t, 0.024)
    const end = immediate ? t : t + 0.18
    this.drive.onended = () => this.output.disconnect()
    this.drive.stop(end)
    this.roar.stop(end)
    this.wind.stop(end)
  }
}
