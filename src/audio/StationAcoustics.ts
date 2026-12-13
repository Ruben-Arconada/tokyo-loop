import type { CameraMode } from '../game/cameraModes.ts'
import { doubleFields } from '../game/doubleFields.ts'

/** Some values first leave zero after several stations or a change of view. */
export function newAcousticState() {
  return doubleFields({ doors: 0, side: 0, fade: 0, train: 0 }, ['doors', 'side', 'fade', 'train'])
}

/**
 * A public-address loudspeaker under a canopy, the people beside it and the
 * PA inside the train. One fixed graph per session. The music comes from the
 * platform even as the last notes ring behind the departing train.
 */
export class StationAcoustics {
  /** The music fades under each chime. Door cues bypass that dip. */
  readonly music: GainNode
  /** Train sounds recede from the fixed platform microphone. */
  readonly rolling: GainNode
  private readonly rollingTone: BiquadFilterNode
  readonly speaker: BiquadFilterNode
  /** PA carrier, key, fanfare and chime. */
  readonly announcement: BiquadFilterNode
  /** Murmur and footsteps share the room, without the speaker's coloration. */
  readonly room: BiquadFilterNode

  private readonly onTrain: GainNode
  private readonly atPlatform: GainNode
  private readonly trainLevel: GainNode
  private readonly trainTone: BiquadFilterNode
  private readonly direct: GainNode
  private readonly direction: StereoPannerNode
  private readonly reflection: GainNode
  private readonly reflectedDirection: StereoPannerNode
  private view?: CameraMode
  private readonly last = newAcousticState()

  constructor(ctx: AudioContext, master: GainNode, wetSend: GainNode, view: CameraMode) {
    this.rolling = ctx.createGain()
    // Floor and windscreen soften rail hiss inside the cab. Reflections
    // use the existing room/tunnel crossfade AFTER platform attenuation.
    this.rollingTone = ctx.createBiquadFilter()
    this.rollingTone.type = 'lowpass'
    this.rollingTone.Q.value = -3
    this.rolling.connect(this.rollingTone)
    this.rollingTone.connect(master)
    const railRoom = ctx.createGain()
    railRoom.gain.value = 0.27
    this.rollingTone.connect(railRoom)
    railRoom.connect(wetSend)
    this.music = ctx.createGain()
    this.speaker = ctx.createBiquadFilter()
    this.speaker.type = 'highpass'
    this.speaker.frequency.value = 120
    this.speaker.Q.value = -3
    // Fold down the stereo arrangements before placing the source. 2–3 kHz
    // carries the bell partials and consonants: a shallow dip tames both.
    this.speaker.channelCount = 1
    this.speaker.channelCountMode = 'explicit'
    const presence = ctx.createBiquadFilter()
    presence.type = 'peaking'
    presence.frequency.value = 2550
    presence.gain.value = -2.4
    presence.Q.value = 0.9
    this.direction = ctx.createStereoPanner()
    this.room = ctx.createBiquadFilter()
    this.room.type = 'lowpass'
    this.room.Q.value = -3
    this.direct = ctx.createGain()
    this.music.connect(this.speaker)
    this.speaker.connect(presence)
    presence.connect(this.direction)
    this.direction.connect(this.room)
    this.room.connect(this.direct)
    this.direct.connect(master)
    // The existing shared room supplies the diffuse tail. Both it and the
    // single early reflection follow the closed doors and distance roll-off.
    this.direct.connect(wetSend)
    const canopy = ctx.createDelay(0.06)
    canopy.delayTime.value = 0.033
    const bounce = ctx.createBiquadFilter()
    bounce.type = 'lowpass'
    bounce.frequency.value = 1950
    bounce.Q.value = -3
    bounce.channelCount = 1
    bounce.channelCountMode = 'explicit'
    this.reflectedDirection = ctx.createStereoPanner()
    this.reflection = ctx.createGain()
    this.direct.connect(canopy)
    canopy.connect(bounce)
    bounce.connect(this.reflectedDirection)
    this.reflectedDirection.connect(this.reflection)
    this.reflection.connect(master)

    // Soften the chime and the key click before routing them to the
    // train or the platform speaker.
    this.announcement = ctx.createBiquadFilter()
    this.announcement.type = 'highshelf'
    this.announcement.frequency.value = 1750
    this.announcement.gain.value = -2
    this.atPlatform = ctx.createGain()
    this.atPlatform.gain.value = 0
    this.onTrain = ctx.createGain()
    this.trainTone = ctx.createBiquadFilter()
    this.trainTone.type = 'lowpass'
    this.trainTone.Q.value = -3
    this.trainLevel = ctx.createGain()
    this.announcement.connect(this.atPlatform)
    this.atPlatform.connect(this.speaker)
    this.announcement.connect(this.onTrain)
    this.onTrain.connect(this.trainTone)
    this.trainTone.connect(this.trainLevel)
    this.trainLevel.connect(master)
    this.trainLevel.connect(wetSend)
    this.update(view, 0, 0, 0, 0, 0)
  }

  startAnnouncement(closing: boolean, t: number) {
    // The next announcement has its own chime. Route before the first note.
    this.atPlatform.gain.setTargetAtTime(closing ? 1 : 0, t, 0.004)
    this.onTrain.gain.setTargetAtTime(closing ? 0 : 1, t, 0.004)
    this.music.gain.setTargetAtTime(0.48, t, 0.06)
  }

  endAnnouncement(t: number) {
    this.music.gain.setTargetAtTime(1, t, 0.23)
  }

  /** Skip one-shot rail sources beyond earshot. */
  get trainAudible() {
    return this.last.train < 1
  }

  update(view: CameraMode, doors: number, side: number, distance: number, trainDistance: number, t: number) {
    const cab = view === 'cab'
    const platform = view === 'platform'
    // Keep the entire stop window at full level. The driver may stop a
    // little long or short. On the platform the listener stays by the PA.
    const fade = platform ? 0 : Math.min(1, Math.max(0, (distance - 30) / 140))
    const changed = view !== this.view
    const initial = this.view === undefined
    const train = platform ? Math.min(1, Math.max(0, (trainDistance - 30) / 170)) : 0
    if (changed || train !== this.last.train) {
      tune(this.rolling.gain, (1 - train) ** 2, t, initial)
      // Keep the cues audible even with the train out of shot.
      tune(this.trainLevel.gain, cab ? 0.98 : platform ? 0.75 - 0.18 * train : 0.79, t, initial)
      tune(this.trainTone.frequency, cab ? 5000 : platform ? 3500 - 750 * train : 3900, t, initial)
      this.last.train = train
    }
    if (changed) {
      tune(this.rollingTone.frequency, cab ? 2450 : 8100, t, initial)
      tune(this.reflection.gain, cab ? 0.095 : platform ? 0.19 : 0.145, t, initial)
    }
    if (changed || side !== this.last.side) {
      const pan = side * (cab ? 0.47 : platform ? 0.32 : 0.69)
      tune(this.direction.pan, pan, t, initial)
      tune(this.reflectedDirection.pan, -pan * 0.86, t, initial)
      this.last.side = side
    }
    if (changed || (cab && doors !== this.last.doors) || fade !== this.last.fade) {
      const level = cab ? 0.56 + doors * 0.22 : platform ? 0.96 : 0.86
      const cutoff = cab ? 2050 + doors * 1850 : platform ? 6100 : 5100
      tune(this.direct.gain, level * (1 - fade) ** 2, t, initial)
      tune(this.room.frequency, cutoff - fade * (cutoff - 1150), t, initial)
      this.last.doors = doors
      this.last.fade = fade
    }
    this.view = view
  }
}

/** No opening sweep on the first tap, no steps while a note is sounding. */
function tune(param: AudioParam, value: number, t: number, initial: boolean) {
  if (initial) param.value = value
  else param.setTargetAtTime(value, t, 0.12)
}
