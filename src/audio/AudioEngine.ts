// Explicit `.ts`: test/audioEngine.test.ts loads this file under node's own
// test runner, which resolves nothing it is not told exactly.
import type { PlayableNote } from '../data/melodies.ts'
import { ATTENTION_CHIME, RETRO_FANFARE } from '../data/melodies.ts'
import type { Jingle } from '../data/jingles.ts'
import { scheduleJingle, type ScheduledJingle } from './jingleSynth.ts'
import { perfMark, perfTime, perfTimeout } from '../game/PerfLog.ts'
import { PA_CLIPS, type PaLang } from '../data/paClips.ts'
import { GFX } from '../game/gfxFlags.ts'

export type Timbre = 'bell' | 'chime' | 'attention' | 'retro'
export type AnnounceLang = 'ja' | 'en' | 'es'

/**
 * One piece of a spoken line: either a recorded clip — `'frag:next'`,
 * `'name:kiyomizu'` — or a beat of silence in seconds.
 *
 * Announcements are assembled from fragments the way real JR ones are, which
 * is why thirty stations cost thirty names instead of sixty sentences. The
 * clips and the table that indexes them come out of `npm run pa:build`.
 */
export type PaPiece = string | number

export interface AnnounceSegment {
  lang: AnnounceLang
  pieces: PaPiece[]
}

export interface AnnounceOptions {
  fanfare?: boolean
  /**
   * Checked before the announcement starts AND before each language: an
   * arrival announcement for a station already behind you is worse than
   * silence. Blowing through the loop at speed used to queue them until the
   * PA was two stations out of date.
   */
  valid?: () => boolean
  /**
   * Announcements of the same kind replace each other while waiting in the
   * queue (e.g. a newer "depart" makes a stale queued "depart" pointless),
   * but a playing announcement is never cut off mid-sentence.
   */
  kind?: string
}

interface QueuedAnnouncement {
  segments: AnnounceSegment[]
  fanfare: boolean
  kind: string
  valid?: () => boolean
}

/** Pause between languages within one announcement, and between two queued announcements — breathing room so the PA never feels rushed. */
const SEGMENT_GAP_MS = 750
const ANNOUNCEMENT_GAP_MS = 1400

// A natural, clear masculine voice for English — the retro chiptune fanfare
// and chime already carry the "80s videogame" flavor, so the voice itself
// should just read well (a robotic novelty voice here was tried and vetoed).

/**
 * One trim per recorded voice, so the three languages leave the tannoy at the
 * same loudness.
 *
 * `say` does not hand back voices at a common level and scripts/build-pa.mjs
 * does not normalise them, so every announcement used to read its Japanese
 * line and then the player's language at more than twice the amplitude.
 * Measured on the eighteen shipped sprites, decoded with afconvert and run
 * through the same chain the game uses (HP 300 / LP 3400 / +4 dB at 1.8 kHz),
 * RMS over the frames that carry voice:
 *
 *   ja 0.0656 (peak 0.395) · es 0.1336, +6.2 dB (0.616) · en 0.1549, +7.5 dB (0.994)
 *
 * The target is 0.095: midway, in dB, between Japanese — the first line of
 * every announcement — and Spanish. Meeting in the middle lifts Japanese
 * about 3 dB and lowers the other two, instead of pulling everything down to
 * the quietest voice and leaving the duck and the carrier hiss set around a
 * PA that is no longer there. It also gives English its headroom back: its
 * peak used to reach the dry bus at 0.99 with the reverb return still to be
 * added and nothing in the graph to catch the sum; it now arrives at 0.61.
 *
 * These are equal-RMS figures, not a listening test. Re-measure if
 * `npm run pa:build` is ever run again — a different macOS can hand back
 * different voices (test/audioEngine.test.ts keeps the measurements).
 */
export const PA_VOICE_GAIN: Record<AnnounceLang, number> = { ja: 1.45, es: 0.71, en: 0.61 }

/** The level the master sits at when the game is not muted. */
const MASTER_LEVEL = 0.85
/** How long the mute fade is given to land before anything else may happen to the context. */
const MUTE_FADE_S = 0.35
/** The longest room in the graph (the tunnel's impulse response) — how long a sound outlives its own source. */
const REVERB_TAIL_S = 2.8
/** How far short of fully drained still counts as drained (see `drained`). Also the shortest wait the drain timer is ever armed for. */
const DRAIN_SLACK_S = 0.05

/** Rest between two passes of a looping station melody. */
const MELODY_LOOP_GAP_S = 0.7
/**
 * The level a station jingle's lead part is played at. The legacy bell melody
 * went out at 0.4; the instrument trims in jingleVoices.ts are set by
 * measurement so that a jingle at THIS level is as loud as that was
 * (scripts/audio/measure-jingles.mjs, docs/JINGLES.md).
 */
export const JINGLE_VOLUME = 0.4
/**
 * How far ahead of now a jingle pass is scheduled. The pass is built part by
 * part, the tune first, and the build has measured up to tens of milliseconds
 * on a throttled desktop: a part whose first note is already in the past when
 * it is built starts at once with its attack gone. The legacy bell's 0.02 is
 * left as published.
 */
export const JINGLE_LEAD_S = 0.1
/** How often a melody loop that cannot sound yet looks again. */
const MELODY_LOOP_RETRY_MS = 500
/** The fade that cuts an audition when the listening screen moves on: long enough not to click, short enough to feel like a cut. */
const AUDITION_CUT_S = 0.04
/** The fade that takes a station's jingle away when the train jumps to another station: a jump, so quick, but not a cut. */
const STATION_JUMP_FADE_S = 0.3
/** The cab muffle's cutoff with the camera as the driver's eye, and wide open in the outside views (setListenerInCab). */
export const CAB_MUFFLE_HZ = 3200
export const OPEN_AIR_HZ = 20000
/** How quickly the muffle follows a change of view. */
const CAB_MUFFLE_TC = 0.25

// Brake air. The numbers below are the old one-shot's, re-expressed per
// SECOND instead of per frame: it took the needle's per-frame step (×12, the
// caller's scaling), ignored anything under 0.02 and peaked at
// min(0.055, 0.02 + 0.12 × step). At 60 fps that floor is a rate of 1.2 per
// second and the slope 0.002 per unit of rate.
const BRAKE_AIR_MIN_RATE = 1.2
const BRAKE_AIR_FLOOR = 0.02
const BRAKE_AIR_PER_RATE = 0.002
const BRAKE_AIR_CEILING = 0.055
/**
 * The old code started a fresh hiss every frame, so what anyone ever heard
 * was a STACK of them. Summed as power at 60 fps the stack sat this far above
 * a single hiss — more on release, whose one-shots were longer and so
 * overlapped more. Keeping the factors keeps the loudness the game has had
 * (simulated, the peak and energy of every gesture land within about 1 dB of
 * the old stack at 60 fps); what goes is the stack itself.
 */
const BRAKE_AIR_STACK_APPLY = 1.3
const BRAKE_AIR_STACK_RELEASE = 1.7
/** If no frame renews the hiss for this long, it lets go on its own. Longer than a slow frame, shorter than anything audible. */
const BRAKE_AIR_HOLD_S = 0.06
const BRAKE_AIR_DECAY_APPLY_S = 0.035
const BRAKE_AIR_DECAY_RELEASE_S = 0.075
/**
 * Each old one-shot swept its highpass down (1900 → 1100 Hz applying,
 * 1500 → 900 releasing) — but it faded several times faster than it swept,
 * and a new, bright one started every frame. Weighted by how loud each was
 * at each moment, the stack sat at about these cutoffs and barely moved.
 */
const BRAKE_AIR_HP_APPLY = 1750
const BRAKE_AIR_HP_RELEASE = 1400

/** How far the weather beds are turned down behind the pause menu. */
const PAUSE_WEATHER = 0.5
/** Time constant of the fade into the pause levels — about half a second to get there, and no click. */
const PAUSE_FADE_TC = 0.18

/** Rough crowd curve around one rush hour. Module-level on purpose: as a closure inside rushFactor it was allocated twice a frame. */
function rushProximity(hour: number, center: number, width: number): number {
  return Math.max(0, 1 - Math.abs(((hour - center + 36) % 24) - 12) / width)
}


/**
 * Almost all sound here is synthesized live with the Web Audio API: the
 * station melodies are original compositions (see data/melodies.ts) and the
 * motor, brakes and room tone are procedural noise, not recordings.
 *
 * The ONE exception is the spoken announcements, and it is worth knowing why
 * the game gave up its "no audio assets to ship" property for them. They used
 * to come from the browser's Web Speech API, which on iOS runs in its own
 * audio session: every time the utterance queue drained, the main thread
 * froze for about a third of a second — measured, once per station, and
 * proven by a cold muted lap that had none of them. It also meant the voice
 * could never enter this graph, so it could not have the platform reverb, the
 * ducking, or the band limiting that makes a tannoy sound like a tannoy.
 *
 * So the voice is recorded now, assembled from fragments the way real JR
 * announcements are, and plays as buffers through the chain below. It costs
 * ~110 KB per language. See scripts/build-pa.mjs.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private dryGain: GainNode | null = null
  private wetSend: GainNode | null = null
  private convolver: ConvolverNode | null = null
  /** Closes over the outside world when the camera is inside the cab. */
  private cabMuffle: BiquadFilterNode | null = null
  /**
   * Where the listener sits, remembered even before there is a context to
   * hear it: Game sets its camera in its constructor and the context only
   * exists from the first tap, so a session that opened in the cab used to
   * build the muffle wide open and keep it open until the view changed.
   */
  private listenerInCab = false
  /** Per-room levels behind the shared send: the platform's short IR and the tunnel's long dark one. */
  private roomWet: GainNode | null = null
  private tunnelWet: GainNode | null = null
  private tunnelConvolver: ConvolverNode | null = null

  private motorOsc: OscillatorNode | null = null
  private motorFilter: BiquadFilterNode | null = null
  private motorGain: GainNode | null = null
  private noiseSource: AudioBufferSourceNode | null = null
  private noiseFilter: BiquadFilterNode | null = null
  private noiseGain: GainNode | null = null
  private roomToneSource: AudioBufferSourceNode | null = null
  private roomToneFilter: BiquadFilterNode | null = null
  private roomToneGain: GainNode | null = null

  private noiseBuffer: AudioBuffer | null = null
  private bitcrushCurveCache: Float32Array<ArrayBuffer> | null = null

  private motorSubOsc: OscillatorNode | null = null

  private duckUntil = 0
  /**
   * The melody the game has asked to keep looping (doors open), or null. It
   * outlives a mute, a pause and a trip to the background on purpose: those
   * stop the loop from SOUNDING, not from being wanted. A mute and the
   * background each used to forget it, so the platform came back silent.
   *
   * Kept as "how to play one pass" rather than as notes: a station jingle
   * (startJingleLoop) and the legacy bell melody (startMelodyLoop) are
   * scheduled by different code and loop through the same clockwork.
   */
  private melodyLoop: { play: () => number } | null = null
  private melodyLoopHandle: number | null = null
  /**
   * Context time at which the loop's latest pass runs out — the next one is
   * measured from here, not from the wall clock. -Infinity while no pass has
   * played: 0 would make a brand-new loop wait out a gap after nothing.
   */
  private melodyFreeAt = Number.NEGATIVE_INFINITY
  /** The bus of the pass the listening screen is playing, or null (see auditionJingle). */
  private audition: GainNode | null = null
  /** That pass, when it is a composed jingle: what stopAudition() stops besides fading the bus. */
  private auditionPass: ScheduledJingle | null = null
  /**
   * The doors-open loop's latest composed pass and its bus. On the platform
   * the pass in the air rings out, past the doors closing too (an open
   * question in docs/JINGLES.md). Two things cut it: the listening screen, so
   * a jingle left ringing behind the pause menu does not play under the first
   * one auditioned (see cutPlatformPass), and a jump to another station, so it
   * does not follow the train there (see silenceStationMelody).
   */
  private platformPass: { bus: GainNode; pass: ScheduledJingle } | null = null
  /** Where pluck() sends its notes while an audition is being scheduled; null means the usual dry + wet. */
  private pluckOut: AudioNode | null = null
  private autoResumeInstalled = false
  private announcing = false
  private announceQueue: QueuedAnnouncement[] = []
  private currentItem: QueuedAnnouncement | null = null
  /** Bumped on every start/abort so stale callbacks from an old sequence die quietly. */
  private announceEpoch = 0
  /** Head of the announcement voice chain — everything spoken enters here. */
  private paVoiceIn: BiquadFilterNode | null = null
  /** One level trim per recorded voice, in front of the chain (see PA_VOICE_GAIN). */
  private paVoiceGain: Partial<Record<AnnounceLang, GainNode>> = {}
  /** A sprite that will not load is reported once, not once per station. */
  private paWarned = false
  /** Decoded sprites, keyed `lang:group`. Arcs arrive as the train approaches them. */
  private paSprites = new Map<string, AudioBuffer>()
  private paFetching = new Map<string, Promise<void>>()
  /** Sources of the announcement currently sounding, so a stale one can be cut. */
  private paPlaying: AudioBufferSourceNode[] = []
  private lastAmbientAt = 0
  private jointTimer = 0.8
  private ambNextAt = 0
  private paBedGain: GainNode | null = null
  /** The brake cylinders' air: one hiss that runs for the whole session and is only ever turned up and down. */
  private brakeAirGain: GainNode | null = null
  private brakeAirFilter: BiquadFilterNode | null = null
  /** Which way the pressure was last moving — the filter is only touched when this flips. */
  private brakeAirApplying = true
  /** When brakeAir() last heard from the needle (performance.now), to turn a per-frame step into a rate. */
  private brakeAirAt = 0
  private crowdGain: GainNode | null = null
  private footstepNextAt = 0
  private stationMurmurGain: GainNode | null = null
  private stationMurmurPanner: StereoPannerNode | null = null
  private rainWashGain: GainNode | null = null
  private rainPatterGain: GainNode | null = null
  /** Kept so the patter can be re-voiced per frame — speed opens it up, doors open it further. */
  private rainPatterFilter: BiquadFilterNode | null = null
  private rainWashFilter: BiquadFilterNode | null = null
  /** The actual looping sources — created when the layer wakes, STOPPED once it has faded out (see sleepLayer). */
  private rainSources: AudioBufferSourceNode[] = []
  private rainStopHandle: number | null = null
  private rainLevel = 0
  private windGain: GainNode | null = null
  private windFilter: BiquadFilterNode | null = null
  private windSource: AudioBufferSourceNode | null = null
  private windStopHandle: number | null = null
  private windLevel = 0
  /** Sea wash for the Kamakura coast stretch — same sleep discipline as the rain. */
  private shoreGain: GainNode | null = null
  private shoreFilter: BiquadFilterNode | null = null
  private shoreSource: AudioBufferSourceNode | null = null
  private shoreStopHandle: number | null = null
  private shoreLevel = 0
  /** All small nature voices route through this bus + lowpass, so rain can genuinely muffle them (not just duck). */
  private natureBus: GainNode | null = null
  private natureLP: BiquadFilterNode | null = null
  /** Season shapes the insect chorus — set from the game, defaults to spring. */
  private season: 'spring' | 'summer' | 'autumn' | 'winter' = 'spring'
  /** 0 = open air, 1 = inside the tunnel: more reverb, louder reflections, weather gone. */
  private tunnelFactor = 0
  /** Master mute: silences the Web Audio graph AND the speech announcements, then suspends the context to save battery. */
  private muted = false
  private muteSuspendHandle: number | null = null
  /**
   * Context time until which something ALREADY scheduled is still due to
   * sound — the rest of a melody, a thunderclap that has not arrived yet.
   * Muting must not suspend the context before this (see suspendOnceDrained).
   * Only sounds that can outlast the mute fade report here; anything shorter
   * is over before the fade is.
   */
  private tailUntil = 0
  /** The pause menu is open: the train's own noise is down and the melody loop is parked (see setGamePaused). */
  private gamePaused = false
  /** The level each platform bed was last asked for — what a pause recedes from (see setGamePaused). */
  private crowdTarget = 0
  private stationMurmurTarget = 0
  private roomToneTarget = 0
  /**
   * The street's layer (D5-4): whether it exists at all (`?street=off`: the
   * node is never created), the urbanity the game last handed over (the
   * EYE's, the one number that also decides how many people walk the
   * pavements) and the gain it was last driven to.
   */
  private readonly streetLayer: boolean
  private streetUrbanity = 0
  private streetGain: GainNode | null = null
  private streetTarget = 0

  constructor(options: { streetLayer?: boolean } = {}) {
    this.streetLayer = options.streetLayer ?? GFX.streetLife
  }

  get ready() {
    return this.ctx !== null
  }

  /**
   * Must be called from a user gesture (tap-to-start) to satisfy mobile
   * autoplay rules. iOS Safari in particular often creates the AudioContext
   * already `suspended` even from a real tap, and separately requires
   * speechSynthesis.speak() to run at least once synchronously inside a
   * gesture before *later* (setTimeout-scheduled) speak() calls are allowed
   * to actually produce sound — so both get an explicit kick here, plus an
   * ongoing safety net in case anything still ends up suspended (e.g. after
   * the phone screen locks and the page comes back).
   */
  unlock() {
    if (this.ctx) {
      this.resumeContext()
      return
    }
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    this.ctx = new Ctx()
    this.master = this.ctx.createGain()
    this.master.gain.value = MASTER_LEVEL
    this.master.connect(this.ctx.destination)

    this.dryGain = this.ctx.createGain()
    this.dryGain.gain.value = 1

    // The dry bus — the platform, its melodies and PA, the insect chorus —
    // passes this on its way to the master, so one filter can shut the cab's
    // windows on all of it at once. Wide open outside; rolled off when the
    // camera is the driver's eye. The weather does NOT come through here:
    // setListenerInCab() says what is and is not behind this filter, and why.
    this.cabMuffle = this.ctx.createBiquadFilter()
    this.cabMuffle.type = 'lowpass'
    // Born where the listener already is: no glide from open on the first tap.
    this.cabMuffle.frequency.value = this.listenerInCab ? CAB_MUFFLE_HZ : OPEN_AIR_HZ
    this.cabMuffle.connect(this.master)
    this.dryGain.connect(this.cabMuffle)

    // Nature voices (birds, cicadas, crickets) live behind a shared lowpass:
    // rain rolls the cutoff down so the chorus goes MUFFLED and distant, the
    // way small sounds actually behave under a downpour — the old gain-only
    // duck kept them crisp, just quieter.
    this.natureLP = this.ctx.createBiquadFilter()
    this.natureLP.type = 'lowpass'
    this.natureLP.frequency.value = 16000
    this.natureBus = this.ctx.createGain()
    this.natureBus.connect(this.natureLP)
    this.natureLP.connect(this.dryGain)

    // One shared reverb send, two rooms behind it: the platform's short IR
    // and the tunnel's long dark one. setTunnel crossfades the room gains,
    // so every source that already taps wetSend moves between spaces for
    // free. The send bus itself stays at unity — the room gains carry the
    // level (roomWet's 0.22 is the old wetSend baseline).
    this.convolver = this.ctx.createConvolver()
    this.convolver.buffer = this.buildImpulseResponse()
    this.tunnelConvolver = this.ctx.createConvolver()
    this.tunnelConvolver.buffer = this.buildTunnelImpulseResponse()
    this.wetSend = this.ctx.createGain()
    this.wetSend.gain.value = 1
    this.roomWet = this.ctx.createGain()
    this.roomWet.gain.value = 0.22
    this.tunnelWet = this.ctx.createGain()
    this.tunnelWet.gain.value = 0
    this.wetSend.connect(this.roomWet)
    this.roomWet.connect(this.convolver)
    this.convolver.connect(this.master)
    this.wetSend.connect(this.tunnelWet)
    this.tunnelWet.connect(this.tunnelConvolver)
    this.tunnelConvolver.connect(this.master)
    // A touch of the nature chorus reaches the reverb too (birdsong used to).
    const natureWet = this.ctx.createGain()
    natureWet.gain.value = 0.4
    this.natureLP!.connect(natureWet)
    natureWet.connect(this.wetSend)

    // The platform speaker the announcements come out of. Recorded voice can
    // finally go through the graph — the synthesized one never could, because
    // iOS runs it in a separate audio session — so it gets the band limiting
    // that makes a tannoy sound like a tannoy, and the station reverb with it.
    const paHP = this.ctx.createBiquadFilter()
    paHP.type = 'highpass'
    paHP.frequency.value = 300
    const paLP = this.ctx.createBiquadFilter()
    paLP.type = 'lowpass'
    paLP.frequency.value = 3400
    const paPresence = this.ctx.createBiquadFilter()
    paPresence.type = 'peaking'
    paPresence.frequency.value = 1800
    paPresence.Q.value = 0.9
    paPresence.gain.value = 4
    this.paVoiceIn = paHP
    paHP.connect(paLP)
    paLP.connect(paPresence)
    paPresence.connect(this.dryGain)
    paPresence.connect(this.wetSend)
    // Each voice enters through its own trim, so a line is levelled by which
    // node it is plugged into and nothing has to be automated per sentence.
    for (const lang of ['ja', 'es', 'en'] as const) {
      const trim = this.ctx.createGain()
      trim.gain.value = PA_VOICE_GAIN[lang]
      trim.connect(paHP)
      this.paVoiceGain[lang] = trim
    }

    this.noiseBuffer = this.buildNoiseBuffer()
    this.startAmbientBed()
    this.ensurePaBed()
    this.ensureBrakeAir()
    // If the weather was already rainy before the tap-to-start unlock, the
    // rain bed has a level waiting for its nodes.
    if (this.rainLevel > 0) this.setRain(this.rainLevel)
    if (this.windLevel > 0) this.setWind(this.windLevel)
    if (this.shoreLevel > 0) this.setShore(this.shoreLevel)

    this.resumeContext()
    this.kickSilentBuffer()
    this.installAutoResume()
    if (this.muted) this.applyMute(true)
  }

  /**
   * Resumes the AudioContext if the platform left it (or put it back) in a
   * suspended state.
   *
   * `force` asks even when the context still reads 'running': suspend() is
   * asynchronous, so a page that comes straight back from the background can
   * get here with its own suspension still on the way. Checking the state
   * first skipped the resume and left the game mute until the next tap;
   * resuming a context that really is running is a no-op.
   */
  private resumeContext(force = false) {
    const ctx = this.ctx
    if (!ctx) return
    if (this.muted) {
      // A muted engine stays suspended on purpose — unless it went under
      // with sound still on its timeline (the page hid in the middle of the
      // drain). Then it has to be let run, silently, until that is gone.
      if (!this.drained) {
        ctx.resume().catch(() => {})
        this.suspendOnceDrained()
      }
      return
    }
    if (force || ctx.state !== 'running') ctx.resume().catch(() => {})
  }

  /**
   * Silenced on purpose: muted, or behind a hidden page. Nothing at all is
   * scheduled while this holds.
   *
   * The page is ASKED whether it is hidden, each time, rather than
   * remembered from setBackgrounded(): iOS has been seen to skip the
   * visibilitychange on the way back into a PWA, and a flag that never
   * cleared would silence the rest of the session.
   */
  private get parked(): boolean {
    return this.muted || document.hidden
  }

  /**
   * True while the audio clock is actually advancing — what anything that
   * schedules REPEATEDLY has to ask first: every frame, or from a chain of
   * timers.
   *
   * Frames and timers run on wall time. `currentTime` does not: it stands
   * still while the context is suspended (muted, in the background,
   * interrupted by iOS for a call). Whatever is scheduled in that state lands
   * on one frozen instant, and the whole pile plays at once when the context
   * returns — both languages of an announcement on top of each other, one
   * copy of the station melody per lap of its loop, a minute of rail joints
   * as a single bang, and an automation event per parameter per frame for
   * the audio thread to chew through.
   *
   * It is stricter than `parked`, and the difference is a context that is
   * merely STARTING: on a slow audio route the first resume() can take the
   * better part of a second, and the welcome announcement is due half a
   * second after the tap. Its fanfare, scheduled into a clock that has not
   * started yet, simply plays as it starts — so announce() asks only
   * `parked` for its lead-in, and `live` again before each spoken line.
   * Everything else loses nothing audible by waiting for the clock.
   *
   * Only the states known to mean "stopped" close the gate, so an engine
   * that reports something unexpected fails open.
   */
  private get live(): boolean {
    const ctx = this.ctx
    if (!ctx || this.parked) return false
    const state = ctx.state as string
    return state !== 'suspended' && state !== 'interrupted' && state !== 'closed'
  }

  /** Something scheduled will still be sounding until `until` (context time). */
  private holdTail(until: number) {
    if (until > this.tailUntil) this.tailUntil = until
  }

  /**
   * Everything that was scheduled has sounded, and the longest room has
   * finished handing it back.
   *
   * ONE definition, slack included, for both places that ask. The timer that
   * suspends a muted context is allowed to land a few hundredths early (the
   * clock the page reads trails the wall clock by up to an output buffer);
   * the tap handler that wakes a muted context with sound still pending used
   * to ask the same question WITHOUT that slack. A context suspended inside
   * the difference read as "not drained" for good, so every tap on a muted
   * game resumed it and put it back to sleep.
   */
  private get drained(): boolean {
    return this.ctx!.currentTime >= this.tailUntil + REVERB_TAIL_S - DRAIN_SLACK_S
  }

  get isMuted(): boolean {
    return this.muted
  }

  /**
   * The HUD mute switch. More than a gain of zero: speech synthesis renders
   * OUTSIDE the Web Audio graph (a master at 0 would not silence the PA), and
   * a muted context might as well stop burning battery — so announcements are
   * dropped at the door and the context is suspended once the fade has landed
   * and whatever was already scheduled has played out (see suspendOnceDrained).
   */
  setMuted(muted: boolean) {
    this.muted = muted
    if (this.ctx) this.applyMute(muted)
  }

  private applyMute(muted: boolean) {
    const ctx = this.ctx!
    this.clearMuteSuspend()
    if (muted) {
      // The melody loop is not stopped here: it checks `live` on every pass,
      // so it simply stops scheduling, and picks up again on unmute if the
      // doors are still open. (Stopping it forgot it for good.)
      this.dropAnnouncements()
      this.master!.gain.setTargetAtTime(0, ctx.currentTime, 0.06)
      // The fade is itself something still sounding.
      this.holdTail(ctx.currentTime + MUTE_FADE_S)
      this.suspendOnceDrained()
    } else {
      ctx.resume().catch(() => {})
      this.master!.gain.setTargetAtTime(MASTER_LEVEL, ctx.currentTime, 0.08)
    }
  }

  private clearMuteSuspend() {
    if (this.muteSuspendHandle !== null) {
      window.clearTimeout(this.muteSuspendHandle)
      this.muteSuspendHandle = null
    }
  }

  /**
   * Suspends the muted context — but only once its timeline is empty.
   *
   * It used to suspend a flat 350 ms after the fade. A station melody is
   * scheduled whole, up front, and a thunderclap seconds ahead of its sound;
   * suspending freezes `currentTime` with those still pending, and they then
   * played when the sound came back — the last three seconds of a melody from
   * two stations ago, in the middle of open track. The master is already at
   * zero, so letting the clock run until they are done costs nothing audible
   * and a few seconds of an idle graph. The reverb tail is waited out too, or
   * the rooms would hand back the end of whatever was last played into them.
   */
  private suspendOnceDrained() {
    const ctx = this.ctx!
    this.clearMuteSuspend()
    const armedAt = ctx.currentTime
    const wait = Math.max(DRAIN_SLACK_S, this.tailUntil + REVERB_TAIL_S - armedAt)
    this.muteSuspendHandle = window.setTimeout(() => {
      this.muteSuspendHandle = null
      if (!this.muted) return
      // The wall clock can get ahead of the audio clock — a context that was
      // slow to start, or one the platform held up for a while. As long as
      // the audio clock has MOVED since this wait was armed, the drain is
      // still happening: wait out the rest.
      if (!this.drained && ctx.currentTime > armedAt) {
        this.suspendOnceDrained()
        return
      }
      // Drained — or not, and the clock stood still through the whole wait.
      // Then waiting again would only wait for ever: a timer re-armed for as
      // long as the game stays muted. That is a page that hid mid-drain and
      // took the context down with it (asking again is free); an
      // interruption, which the platform may end by resuming the context on
      // its own — and a muted context must not come back RUNNING with
      // nothing armed to stop it; or a context that says 'running' and is
      // not, as iOS has been reported to leave one, where a suspend and a
      // later resume is the usual way out. Whatever was left on the
      // timeline, resumeContext() lets it out the next time the page is
      // shown or touched.
      ctx.suspend().catch(() => {})
    }, wait * 1000)
  }

  /** The old "silent 1-sample buffer" trick — belt-and-braces alongside resume() for older iOS/Safari builds. */
  private kickSilentBuffer() {
    if (!this.ctx) return
    const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate)
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.connect(this.ctx.destination)
    source.start(0)
  }

  /** Keeps retrying resume() on later taps/visibility changes, in case the initial unlock didn't fully take. */
  private installAutoResume() {
    if (this.autoResumeInstalled) return
    this.autoResumeInstalled = true
    const retry = () => {
      // visibilitychange fires on the way out too, and resuming there would
      // undo the suspension setBackgrounded() has just asked for.
      if (document.hidden) return
      this.resumeContext()
      // The safety net for a return the game never heard about.
      this.kickMelodyLoop()
    }
    document.addEventListener('visibilitychange', retry)
    window.addEventListener('pageshow', retry)
    document.addEventListener('pointerdown', retry)
  }

  private buildNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx!
    const len = ctx.sampleRate * 2
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  /** A short synthesized impulse response (exponential-decay filtered noise) standing in for platform reverb. */
  private buildImpulseResponse(): AudioBuffer {
    const ctx = this.ctx!
    const duration = 1.7
    const len = Math.floor(ctx.sampleRate * duration)
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch)
      let prev = 0
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.4)
        const raw = (Math.random() * 2 - 1) * decay
        prev = prev * 0.35 + raw * 0.65 // gentle lowpass so the tail isn't hissy
        data[i] = prev
      }
    }
    return buffer
  }

  /**
   * The tunnel's own impulse response: longer and much darker than the
   * platform's, the way a concrete tube swallows treble and keeps low-mids
   * rolling. Same synthesized-noise recipe, different room.
   *
   * Do NOT try to set the room's loudness from inside this buffer.
   * `ConvolverNode.normalize` defaults to true and is not turned off here, so
   * the node scales whatever it is handed to a fixed power — a uniform factor
   * on these samples cancels out exactly. (An earlier version multiplied by
   * 1.9 to "make up for" the heavy smoothing; rendered offline against the
   * same IR without it, the output RMS ratio is 1.00000.) What this function
   * controls is the SHAPE — decay length and tone — and the shape is what
   * makes the tunnel read as bigger. The level lives in the room gains.
   */
  private buildTunnelImpulseResponse(): AudioBuffer {
    const ctx = this.ctx!
    const duration = 2.8
    const len = Math.floor(ctx.sampleRate * duration)
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch)
      let prev = 0
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 1.9)
        const raw = (Math.random() * 2 - 1) * decay
        prev = prev * 0.78 + raw * 0.22
        data[i] = prev
      }
    }
    return buffer
  }

  /** A stair-stepped transfer curve (quantizes a clean waveform) for the retro/chiptune timbre — an 8-bit "feel" without any loss of clarity. */
  private bitcrushCurve(): Float32Array<ArrayBuffer> {
    if (this.bitcrushCurveCache) return this.bitcrushCurveCache
    const steps = 5
    const n = 512
    const curve = new Float32Array(new ArrayBuffer(n * 4))
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1
      curve[i] = Math.round(x * steps) / steps
    }
    this.bitcrushCurveCache = curve
    return curve
  }

  private startAmbientBed() {
    const ctx = this.ctx!
    // Motor hum: a triangle fundamental plus a sine an octave below, through
    // a gentle lowpass — rounder and warmer than the old raw sawtooth, which
    // read as an angry buzz rather than a traction motor.
    this.motorOsc = ctx.createOscillator()
    this.motorOsc.type = 'triangle'
    this.motorOsc.frequency.value = 60
    this.motorSubOsc = ctx.createOscillator()
    this.motorSubOsc.type = 'sine'
    this.motorSubOsc.frequency.value = 30
    this.motorFilter = ctx.createBiquadFilter()
    this.motorFilter.type = 'lowpass'
    this.motorFilter.frequency.value = 200
    this.motorGain = ctx.createGain()
    this.motorGain.gain.value = 0
    this.motorOsc.connect(this.motorFilter)
    this.motorSubOsc.connect(this.motorFilter)
    this.motorFilter.connect(this.motorGain)
    this.motorGain.connect(this.master!)
    this.motorOsc.start()
    this.motorSubOsc.start()

    // Rolling wheel/rail noise bed.
    this.noiseSource = ctx.createBufferSource()
    this.noiseSource.buffer = this.noiseBuffer
    this.noiseSource.loop = true
    this.noiseFilter = ctx.createBiquadFilter()
    this.noiseFilter.type = 'bandpass'
    this.noiseFilter.frequency.value = 400
    this.noiseFilter.Q.value = 0.7
    this.noiseGain = ctx.createGain()
    this.noiseGain.gain.value = 0
    this.noiseSource.connect(this.noiseFilter)
    this.noiseFilter.connect(this.noiseGain)
    this.noiseGain.connect(this.master!)
    this.noiseSource.start()

    // Platform "room tone" — reuses the same noise buffer, band-limited to a
    // distant-murmur range, gated on by stillness rather than always-on so it
    // doesn't compete with the motor/rail bed while running.
    this.roomToneSource = ctx.createBufferSource()
    this.roomToneSource.buffer = this.noiseBuffer
    this.roomToneSource.loop = true
    this.roomToneFilter = ctx.createBiquadFilter()
    this.roomToneFilter.type = 'bandpass'
    this.roomToneFilter.frequency.value = 550
    this.roomToneFilter.Q.value = 0.5
    this.roomToneGain = ctx.createGain()
    this.roomToneGain.gain.value = 0
    this.roomToneSource.connect(this.roomToneFilter)
    this.roomToneFilter.connect(this.roomToneGain)
    this.roomToneGain.connect(this.master!)
    this.roomToneSource.start()
  }

  /**
   * speed01: 0..1 fraction of top speed. brakeAmount: 0..1 how hard braking.
   * hour: game time of day, drives the nature/city soundscape. crowd: 0..1
   * how much boarding bustle to play (doors-open amount).
   */
  updateAmbient(speed01: number, brakeAmount: number, hour = 12, crowd = 0, stationMurmur = 0, stationPan = 0) {
    // A frame is proof the game is running. If the pause was never lifted —
    // a caller that resumed the loop without saying so — lift it here rather
    // than drive a whole session with the melody loop parked.
    if (this.gamePaused) this.setGamePaused(false)
    // Muted = suspended context: currentTime is frozen, so every
    // setTargetAtTime would pile un-pruned automation events for the whole
    // silence (Diego's round-1 catch) — the opposite of the battery win. The
    // same goes for a context the platform has stopped under us (see `live`).
    if (!this.ctx || !this.live) return
    const t = this.ctx.currentTime
    const dt = Math.min(Math.max(t - this.lastAmbientAt, 0), 0.1)
    this.lastAmbientAt = t
    const eased = Math.pow(speed01, 0.6)
    const ducked = t < this.duckUntil
    const duckMul = ducked ? 0.5 : 1
    // The lining throws the train's own sound straight back at the cab.
    const tunnelBoost = 1 + 0.55 * this.tunnelFactor

    // Softer motor: lower ceiling than before, and the sub follows an octave down.
    this.motorOsc?.frequency.setTargetAtTime(55 + eased * 190, t, 0.08)
    this.motorSubOsc?.frequency.setTargetAtTime((55 + eased * 190) / 2, t, 0.08)
    this.motorFilter?.frequency.setTargetAtTime(130 + eased * 640, t, 0.08)
    this.motorGain?.gain.setTargetAtTime(speed01 > 0.01 ? (0.045 + eased * 0.095) * duckMul * tunnelBoost : 0, t, 0.15)

    this.noiseFilter?.frequency.setTargetAtTime(300 + eased * 2200, t, 0.1)
    this.noiseGain?.gain.setTargetAtTime(speed01 > 0.01 ? (0.02 + eased * 0.055) * duckMul * tunnelBoost : 0, t, 0.15)

    if (brakeAmount > 0.55 && speed01 > 0.03 && speed01 < 0.5) {
      this.noiseFilter?.frequency.setTargetAtTime(1800 + brakeAmount * 1500, t, 0.05)
      this.noiseGain?.gain.setTargetAtTime((0.05 + brakeAmount * 0.1) * duckMul, t, 0.05)
    }

    const stillness = 1 - Math.min(1, speed01 * 6)
    this.roomToneTarget = 0.03 * stillness * duckMul
    this.roomToneGain?.gain.setTargetAtTime(this.roomToneTarget, t, 0.4)

    // `crowd` is how far the doors are open (the caller's name for it) —
    // the weather bed cares about that as much as the platform noise does.
    this.updateWeatherBed(t, speed01, crowd, ducked)

    this.updateRailJoints(dt, speed01, duckMul)
    this.updateTimeAmbience(t, hour, speed01, duckMul)
    this.updateCrowd(t, hour, crowd, duckMul)
    this.updateStationMurmur(t, hour, stationMurmur, stationPan, duckMul)
    this.updateStreet(t, speed01, duckMul)
  }

  /**
   * Re-voices rain and wind every frame. Two things decide how weather
   * SOUNDS from inside a train, and neither is the weather itself:
   *
   * - Speed. Standing at a platform you hear the rain out there — a wash,
   *   soft and distant. Running, the drops arrive ON the cab: the patter
   *   band takes over and opens up in frequency. Same rain, different seat.
   * - Doors. Open them and the outside floods in, brighter and louder;
   *   close them and the glass puts it back behind a wall. This is the
   *   moment the weather is loudest in the whole game.
   *
   * The PA duck applies here too — gentler than on the motor, so a storm
   * still breathes underneath an announcement instead of vanishing.
   */
  private updateWeatherBed(t: number, speed01: number, doorsOpen: number, ducked: boolean) {
    const duck = ducked ? 0.65 : 1
    const open = 1 + 0.55 * doorsOpen
    if (this.rainLevel > 0 && this.rainWashGain && this.rainPatterGain) {
      // A statistically constant level is something the ear deletes in
      // minutes, so the wash breathes on a slow ±20% swell.
      const swell = 1 + 0.2 * Math.sin(t * 0.44)
      this.rainWashGain.gain.setTargetAtTime(this.rainLevel * 0.05 * swell * open * duck, t, 0.6)
      this.rainPatterGain.gain.setTargetAtTime(this.rainLevel * 0.016 * (1 + 1.2 * speed01) * open * duck, t, 0.35)
      this.rainPatterFilter?.frequency.setTargetAtTime(3200 + speed01 * 2400 + doorsOpen * 700, t, 0.4)
    }
    if (this.windLevel > 0 && this.windGain) {
      // Two detuned sines: gusts that never land on the same beat twice.
      const gust = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.23) * Math.cos(t * 0.07))
      this.windGain.gain.setTargetAtTime(this.windLevel * 0.055 * gust * open * duck, t, 0.7)
      // The gust whistles as it rises, and the cab's own slipstream adds to it.
      this.windFilter?.frequency.setTargetAtTime(380 + gust * 520 + speed01 * 340, t, 0.6)
    }
    if (this.shoreLevel > 0 && this.shoreGain) {
      // Waves breathe far slower than rain — the ~13-second swell of surf.
      // Ducked under rain (three noise beds stacked in 300-850 Hz read as
      // one mud otherwise), and the filter opens toward ~1.2 kHz on the
      // crest so the foam gets its "shhh" instead of reading as traffic.
      const swell = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.48) * Math.sin(t * 0.31 + 1.2))
      const rainDuck = 1 - 0.6 * Math.min(1, this.rainLevel)
      this.shoreGain.gain.setTargetAtTime(this.shoreLevel * 0.055 * swell * open * duck * rainDuck, t, 0.9)
      // Squared crest: the retreating wave sinks to a distant ~320 Hz rumble
      // and the foam's "shhh" blooms only on the crest itself — linear left
      // the trough at ~800 Hz, close enough to traffic to blur the swell
      // (Diego, round 2).
      const crest = (swell - 0.55) / 0.45
      this.shoreFilter?.frequency.setTargetAtTime(320 + crest * crest * 880, t, 0.8)
    }
  }

  /**
   * Positional platform murmur: swells as the cab nears a station, panned
   * toward the platform side, and scaled by how busy that station is (the
   * caller folds in landmark status; the rush-hour curve is applied here).
   */
  private updateStationMurmur(t: number, hour: number, level: number, pan: number, duckMul: number) {
    const ctx = this.ctx!
    if (!this.stationMurmurGain) perfTime('a:src-murmur', () => {
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer
      src.loop = true
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 540
      bp.Q.value = 0.7
      this.stationMurmurGain = ctx.createGain()
      this.stationMurmurGain.gain.value = 0
      this.stationMurmurPanner = ctx.createStereoPanner()
      src.connect(bp)
      bp.connect(this.stationMurmurGain)
      this.stationMurmurGain.connect(this.stationMurmurPanner)
      this.stationMurmurPanner.connect(this.dryGain!)
      this.stationMurmurPanner.connect(this.wetSend!)
      src.start()
    })
    const rush = this.rushFactor(hour)
    // `!` because the assignment above now happens inside a timed callback,
    // which is opaque to the narrowing — it is still assigned by this point.
    this.stationMurmurTarget = level * (0.35 + 0.65 * rush) * 0.05 * duckMul
    this.stationMurmurGain!.gain.setTargetAtTime(this.stationMurmurTarget, t, 0.35)
    this.stationMurmurPanner!.pan.setTargetAtTime(pan, t, 0.3)
  }

  /**
   * How busy the street around the eye is (Game.zoneUrbanity: AmbienceTrack
   * at the eye's t — never the ground's lookahead, or the street would be
   * heard 300 u before it is seen). Only stored: updateAmbient applies it.
   */
  setStreet(urbanity01: number) {
    this.streetUrbanity = urbanity01
  }

  /** The street bed's last target gain (0 while silent or under `?street=off`). */
  get streetLevel(): number {
    return this.streetTarget
  }

  /**
   * The street's bed: traffic and voices under a low band, one looped source
   * started once and never stopped (a BufferSource start on the hot path is
   * what froze iOS before), its gain following streetGainFor. Nothing is
   * built under `?street=off`, nor while the street is silent.
   */
  private updateStreet(t: number, speed01: number, duckMul: number) {
    if (!this.streetLayer) return
    const target = streetGainFor(this.streetUrbanity, speed01, this.tunnelFactor, duckMul)
    if (!this.streetGain) {
      if (target <= 0) return
      const ctx = this.ctx!
      perfTime('a:src-street', () => {
        const src = ctx.createBufferSource()
        src.buffer = this.noiseBuffer
        src.loop = true
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = STREET_SOUND.lowpassHz
        lp.Q.value = 0.5
        const bp = ctx.createBiquadFilter()
        bp.type = 'peaking'
        bp.frequency.value = STREET_SOUND.voicesHz
        bp.Q.value = 0.9
        bp.gain.value = 4
        this.streetGain = ctx.createGain()
        this.streetGain.gain.value = 0
        src.connect(lp)
        lp.connect(bp)
        bp.connect(this.streetGain)
        this.streetGain.connect(this.dryGain!)
        src.start()
      })
    }
    this.streetTarget = target
    this.streetGain!.gain.setTargetAtTime(target, t, STREET_SOUND.timeConstant)
  }

  setSeason(season: 'spring' | 'summer' | 'autumn' | 'winter') {
    this.season = season
  }

  /**
   * Rain bed: a broadband wash (lowpassed noise) plus a bright patter band —
   * both looping the shared noise buffer, faded by level. The MIX between the
   * two layers is not set here: updateWeatherBed() re-voices it every frame
   * from the train's speed and doors (see the note there).
   *
   * SLEEP DISCIPLINE (the panel's ask): the filter/gain chain is persistent,
   * but the looping SOURCES are stopped a few seconds after the level hits 0
   * and recreated on demand — a clear afternoon no longer drags two silent
   * buffer loops through the whole session. The start() cost only ever lands
   * on a weather change, never on the per-station hot path.
   */
  setRain(level01: number) {
    this.rainLevel = level01
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    const t = ctx.currentTime
    if (!this.rainWashGain) {
      // Persistent half of the chain, built once.
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 850
      this.rainWashFilter = lp
      this.rainWashGain = ctx.createGain()
      this.rainWashGain.gain.value = 0
      lp.connect(this.rainWashGain)
      this.rainWashGain.connect(this.master)

      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 3600
      bp.Q.value = 0.6
      this.rainPatterFilter = bp
      this.rainPatterGain = ctx.createGain()
      this.rainPatterGain.gain.value = 0
      bp.connect(this.rainPatterGain)
      this.rainPatterGain.connect(this.master)
    }
    if (level01 > 0) {
      if (this.rainStopHandle !== null) {
        window.clearTimeout(this.rainStopHandle)
        this.rainStopHandle = null
      }
      if (this.rainSources.length === 0) perfTime('a:src-rain', () => {
        const wash = ctx.createBufferSource()
        wash.buffer = this.noiseBuffer
        wash.loop = true
        wash.connect(this.rainWashFilter!)
        wash.start()
        const patter = ctx.createBufferSource()
        patter.buffer = this.noiseBuffer
        patter.loop = true
        patter.playbackRate.value = 1.31 // detune vs the wash so the two layers never phase-lock
        patter.connect(this.rainPatterFilter!)
        patter.start()
        this.rainSources.push(wash, patter)
      })
    } else if (this.rainSources.length > 0 && this.rainStopHandle === null) {
      // Let the 1.2 s fade land first, then genuinely stop the loops.
      this.rainStopHandle = perfTimeout('a:tmr-rain-stop', () => {
        this.rainStopHandle = null
        if (this.rainLevel > 0) return // weather turned again while fading
        for (const src of this.rainSources) {
          try { src.stop() } catch { /* already stopped */ }
          src.disconnect()
        }
        this.rainSources.length = 0
      }, 3000)
    }
    // Slow fades: weather rolls in, it doesn't switch.
    this.rainWashGain.gain.setTargetAtTime(level01 * 0.05, t, 1.2)
    this.rainPatterGain!.gain.setTargetAtTime(level01 * 0.016, t, 1.2)
    // The nature chorus goes muffled under rain: the shared lowpass closes
    // from wide open down toward 2.4 kHz as the rain gets serious.
    this.natureLP?.frequency.setTargetAtTime(16000 - 13600 * Math.min(1, level01 * 1.3), t, 0.8)
  }

  /**
   * Storm wind: a low, wide noise bed with its own gust life. This is the
   * voice a ventisca has and a nevada doesn't — snow itself is silent, so
   * without wind a blizzard sounds exactly like a clear winter afternoon.
   * Level is stored here; the gusting happens per frame in updateWeatherBed.
   * Sleeps like the rain: the source stops once the level has faded to 0.
   */
  setWind(level01: number) {
    this.windLevel = level01
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    if (!this.windGain) {
      this.windFilter = ctx.createBiquadFilter()
      this.windFilter.type = 'bandpass'
      this.windFilter.frequency.value = 480
      this.windFilter.Q.value = 0.5
      this.windGain = ctx.createGain()
      this.windGain.gain.value = 0
      this.windFilter.connect(this.windGain)
      this.windGain.connect(this.master)
    }
    if (level01 > 0) {
      if (this.windStopHandle !== null) {
        window.clearTimeout(this.windStopHandle)
        this.windStopHandle = null
      }
      if (!this.windSource) perfTime('a:src-wind', () => {
        const src = ctx.createBufferSource()
        src.buffer = this.noiseBuffer
        src.loop = true
        src.playbackRate.value = 0.62 // slower than the rain layers: wind is a bigger, lazier noise
        src.connect(this.windFilter!)
        src.start()
        this.windSource = src
      })
    } else {
      this.windGain.gain.setTargetAtTime(0, ctx.currentTime, 1.4)
      if (this.windSource && this.windStopHandle === null) {
        this.windStopHandle = perfTimeout('a:tmr-wind-stop', () => {
          this.windStopHandle = null
          if (this.windLevel > 0 || !this.windSource) return
          try { this.windSource.stop() } catch { /* already stopped */ }
          this.windSource.disconnect()
          this.windSource = null
        }, 3600)
      }
    }
  }

  /**
   * The sea, for the Kamakura coast stretch: a deep, slow wash that only
   * exists while the train is near the water (and mostly when it is slow
   * enough to hear anything past its own motor). Same sleep rules as the
   * rain — inland, this layer is not merely silent, it is OFF.
   */
  setShore(level01: number) {
    this.shoreLevel = level01
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    if (!this.shoreGain) {
      this.shoreFilter = ctx.createBiquadFilter()
      this.shoreFilter.type = 'lowpass'
      this.shoreFilter.frequency.value = 420
      this.shoreGain = ctx.createGain()
      this.shoreGain.gain.value = 0
      this.shoreFilter.connect(this.shoreGain)
      this.shoreGain.connect(this.master)
    }
    if (level01 > 0) {
      if (this.shoreStopHandle !== null) {
        window.clearTimeout(this.shoreStopHandle)
        this.shoreStopHandle = null
      }
      if (!this.shoreSource) perfTime('a:src-shore', () => {
        const src = ctx.createBufferSource()
        src.buffer = this.noiseBuffer
        src.loop = true
        src.playbackRate.value = 0.48 // the sea is the biggest, laziest noise of all
        src.connect(this.shoreFilter!)
        src.start()
        this.shoreSource = src
      })
    } else {
      this.shoreGain.gain.setTargetAtTime(0, ctx.currentTime, 1.6)
      if (this.shoreSource && this.shoreStopHandle === null) {
        this.shoreStopHandle = perfTimeout('a:tmr-shore-stop', () => {
          this.shoreStopHandle = null
          if (this.shoreLevel > 0 || !this.shoreSource) return
          try { this.shoreSource.stop() } catch { /* already stopped */ }
          this.shoreSource.disconnect()
          this.shoreSource = null
        }, 4200)
      }
    }
  }

  /**
   * Inside the tunnel the world changes shape: every sound the train makes
   * comes straight back off the lining (more reverb, louder motor bed), and
   * the sky's voices are simply gone — the caller already zeroes rain/wind,
   * this handles what the tunnel ADDS.
   */
  setTunnel(f01: number) {
    this.tunnelFactor = f01
    if (!this.ctx || !this.roomWet || !this.tunnelWet) return
    // A crossfade of ROOMS, not a louder send: pushing more level into the
    // 1.7 s platform IR read as "wetter", never as "bigger". Both convolvers
    // normalize, so these two numbers are directly comparable as loudness —
    // 0.62 sits just above the 0.58 the old boosted send reached, and the
    // BIGNESS comes from the tunnel IR being 2.8 s and dark rather than from
    // level. The platform room keeps a floor so the fade never passes through
    // bone-dry, which is what makes the portal crossing audible in both
    // directions.
    const t = this.ctx.currentTime
    this.roomWet.gain.setTargetAtTime(0.22 - 0.12 * f01, t, 0.4)
    this.tunnelWet.gain.setTargetAtTime(0.62 * f01, t, 0.4)
  }

  /**
   * The pressure event of crossing a portal at speed: a 300 ms swell of
   * lowpassed noise with a soft thump under it. Same one-shot pattern as
   * railClack (which starts a fresh source every second of cruising), so it
   * adds nothing new to the iOS start() hot-path story — and it turns the
   * tunnel from a crossfade into an EVENT (Aiko, round 1).
   */
  tunnelWhoosh(entering: boolean, speed01: number) {
    if (!this.ctx || !this.master || !this.noiseBuffer || !this.live) return
    const ctx = this.ctx
    const t = ctx.currentTime + 0.01
    const vol = (0.05 + 0.1 * speed01) * (entering ? 1 : 0.8)
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.playbackRate.value = 0.7
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    // Entering: the world closes in (filter slams shut). Leaving: it opens.
    lp.frequency.setValueAtTime(entering ? 1600 : 500, t)
    lp.frequency.exponentialRampToValueAtTime(entering ? 500 : 1600, t + 0.3)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.09)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
    src.connect(lp)
    lp.connect(g)
    g.connect(this.master)
    g.connect(this.wetSend!)
    src.start(t)
    src.stop(t + 0.4)
    // Just longer than the mute fade, so by tailUntil's own rule it reports.
    this.holdTail(t + 0.4)
    // The thump: the cab's own body flexing through the pressure step.
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(64, t)
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.16)
    const og = ctx.createGain()
    og.gain.setValueAtTime(0.0001, t)
    og.gain.exponentialRampToValueAtTime(vol * 0.8, t + 0.02)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
    osc.connect(og)
    og.connect(this.master)
    osc.start(t)
    osc.stop(t + 0.24)
  }

  /**
   * One thunderclap, scheduled `delay` seconds out — the gap between the
   * flash and the sound IS the distance, so the caller times it, not us.
   * `strength` 0..1 shapes what arrives: a far strike is all low rumble with
   * a long tail, a near one leads with a bright crack.
   */
  thunder(strength: number, delay: number) {
    if (!this.ctx || !this.master || !this.noiseBuffer || !this.live) return
    const ctx = this.ctx
    const at = ctx.currentTime + Math.max(0, delay)
    const near = Math.min(1, Math.max(0, strength))
    const body = 2.2 + (1 - near) * 3.4 // far thunder rolls for much longer
    // Loud relative to the rain bed (0.05) on purpose — thunder is the one
    // sound in the game that's allowed to be bigger than the train. UNDER
    // the city, though, the storm is a rumor: the lining eats the clap
    // (Diego's round-1 catch — full-volume thunder into a 0.58 wet send
    // inside a tunnel where every other weather voice is at zero).
    const vol = (0.07 + near * 0.15) * (1 - 0.85 * this.tunnelFactor)

    // Rumble: noise dragged through a lowpass that closes as it decays, so
    // the tail gets darker the way real thunder does rolling off the city.
    const rumble = ctx.createBufferSource()
    rumble.buffer = this.noiseBuffer
    rumble.loop = true
    rumble.playbackRate.value = 0.35 + Math.random() * 0.15
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(220 + near * 420, at)
    lp.frequency.exponentialRampToValueAtTime(70, at + body)
    lp.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    // Rolls IN over a beat when far, slams when near.
    g.gain.exponentialRampToValueAtTime(vol, at + 0.06 + (1 - near) * 0.5)
    // Two swells inside the decay keep it from sounding like one noise fade.
    g.gain.exponentialRampToValueAtTime(vol * 0.45, at + body * 0.35)
    g.gain.exponentialRampToValueAtTime(vol * 0.7, at + body * 0.55)
    g.gain.exponentialRampToValueAtTime(0.0001, at + body)
    rumble.connect(lp)
    lp.connect(g)
    g.connect(this.master)
    g.connect(this.wetSend!)
    rumble.start(at)
    rumble.stop(at + body + 0.2)
    // Seconds out, and long: the one sound most likely to be caught pending by a mute.
    this.holdTail(at + body + 0.2)

    // The crack, only for strikes close enough to have one — and never
    // underground, where only the rumble makes it through.
    if (near > 0.45 && this.tunnelFactor < 0.5) {
      const crack = ctx.createBufferSource()
      crack.buffer = this.noiseBuffer
      crack.playbackRate.value = 1.4
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 900
      const cg = ctx.createGain()
      const cvol = (near - 0.45) * 0.22
      cg.gain.setValueAtTime(0.0001, at)
      cg.gain.linearRampToValueAtTime(cvol, at + 0.012)
      cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.5)
      crack.connect(hp)
      hp.connect(cg)
      cg.connect(this.master)
      cg.connect(this.wetSend!)
      crack.start(at)
      crack.stop(at + 0.6)
    }
  }

  /** Rough crowd curve — peaks at the morning/evening rush, quiet overnight. */
  private rushFactor(hour: number): number {
    return Math.max(rushProximity(hour, 8, 2.5), rushProximity(hour, 18, 2.5))
  }

  /** The da-dum of rail joints: paired soft clacks whose cadence tracks speed. */
  private updateRailJoints(dt: number, speed01: number, duckMul: number) {
    if (speed01 < 0.06) return
    this.jointTimer -= dt
    if (this.jointTimer > 0) return
    this.jointTimer = Math.min(Math.max(1.7 - speed01 * 1.15, 0.55), 1.7)
    const t = this.ctx!.currentTime
    const vol = (0.03 + speed01 * 0.05) * duckMul
    this.railClack(t + 0.01, vol)
    this.railClack(t + 0.105, vol * 0.85)
  }

  /**
   * The detent under a notch. Now that the cab has two handles that visibly
   * sweep the desk, moving one in silence reads as broken — the picture
   * promises a mechanism the mix never acknowledged.
   *
   * Two handles, two timbres, so you can hear WHICH one you moved without
   * looking: the master controller is a bright dry tick, the brake valve a
   * lower, blunter one. Emergency gets a doubled, harder pair.
   *
   * Same one-shot shape as railClack, which already starts a fresh source
   * every second of cruising — this adds nothing new to the iOS start() cost.
   */
  notchDetent(notch: number, previous: number) {
    if (!this.ctx || !this.master || !this.noiseBuffer || !this.live) return
    const brakeSide = notch < 0 || (notch === 0 && previous < 0)
    const emergency = notch === -8
    const t = this.ctx.currentTime + 0.005
    const hit = (when: number, freq: number, vol: number, decay: number) => {
      const ctx = this.ctx!
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer
      src.playbackRate.value = 0.9 + Math.random() * 0.25
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = freq
      bp.Q.value = 2.4
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(vol, when + 0.003)
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      src.connect(bp)
      bp.connect(g)
      g.connect(this.dryGain!)
      src.start(when)
      src.stop(when + decay + 0.02)
      // A little body under the tick, so it lands like a mechanism rather
      // than a click track.
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq * 0.42, when)
      osc.frequency.exponentialRampToValueAtTime(freq * 0.26, when + decay)
      const og = ctx.createGain()
      og.gain.setValueAtTime(0, when)
      og.gain.linearRampToValueAtTime(vol * 0.5, when + 0.004)
      og.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(og)
      og.connect(this.dryGain!)
      osc.start(when)
      osc.stop(when + decay + 0.02)
    }
    if (emergency) {
      hit(t, 900, 0.09, 0.07)
      hit(t + 0.055, 780, 0.07, 0.09)
      return
    }
    hit(t, brakeSide ? 620 : 1150, brakeSide ? 0.05 : 0.042, brakeSide ? 0.065 : 0.045)
  }

  /**
   * The brake air's source: built once, inside the unlock gesture, and left
   * running at gain 0 — the PA carrier's arrangement, for the PA carrier's
   * reason (see ensurePaBed).
   */
  private ensureBrakeAir() {
    if (this.brakeAirGain) return
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = true
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = BRAKE_AIR_HP_APPLY
    this.brakeAirFilter = hp
    this.brakeAirGain = ctx.createGain()
    this.brakeAirGain.gain.value = 0
    src.connect(hp)
    hp.connect(this.brakeAirGain)
    this.brakeAirGain.connect(this.dryGain!)
    this.brakeAirGain.connect(this.wetSend!)
    // Entered part-way through the buffer: the rolling-noise bed loops the
    // same samples from zero and shares this band under braking, and two
    // copies in step would add up as one coloured signal, not as two noises.
    src.start(0, 0.83)
  }

  /**
   * Brake air. Tied to the SAME cylinder pressure the gauge needle reads, so
   * what you hear and what the instrument says are one number: a short hiss
   * as it rises, a longer, darker one as it releases.
   *
   * Call it every frame with that frame's step of the needle (the caller's
   * ×12 scaling). The step is turned into a RATE here — hand over
   * `dtSeconds` if the frame time is to hand, otherwise the gap between calls
   * is measured — and the rate sets the level of ONE hiss that has been
   * running since unlock().
   *
   * It used to build and start a fresh BufferSource + filter + gain on every
   * one of those frames: twelve for a single notch, forty-four for an
   * emergency application, about a hundred start() calls per station stop, at
   * sixty a second, in the middle of precision braking and again as the doors
   * open. That is the call ensurePaBed() singles out as the one iOS is
   * slowest at, and it left up to forty-four filters sweeping at once on the
   * audio thread. How many stacked — so how loud the hiss was — also depended
   * on the frame rate. Now nothing is created and nothing is started: a frame
   * costs three automation events while the needle moves and nothing while
   * it rests, and the level is the same at 30, 60 and 120 fps.
   *
   * Every call arms its own release a few hundredths of a second ahead, and
   * the next call cancels it. So the hiss cannot stick open: if the calls
   * stop — the camera leaves the cab, the game is paused mid-application —
   * the release that was armed last simply runs.
   */
  brakeAir(delta: number, dtSeconds?: number) {
    const now = performance.now()
    const gap = (now - this.brakeAirAt) / 1000
    this.brakeAirAt = now
    const gain = this.brakeAirGain
    const filter = this.brakeAirFilter
    if (!this.ctx || !gain || !filter || !this.live) return
    // The first call after a break (back from another camera) has no previous
    // frame to measure from, so it is taken for an ordinary one.
    const dt = dtSeconds !== undefined && dtSeconds > 0 ? dtSeconds : gap > 0.002 && gap < 0.1 ? gap : 1 / 60
    const rate = Math.abs(delta) / dt
    if (rate < BRAKE_AIR_MIN_RATE) return
    const applying = delta > 0
    const t = this.ctx.currentTime
    const level =
      Math.min(BRAKE_AIR_CEILING, BRAKE_AIR_FLOOR + rate * BRAKE_AIR_PER_RATE) *
      (applying ? BRAKE_AIR_STACK_APPLY : BRAKE_AIR_STACK_RELEASE)
    if (applying !== this.brakeAirApplying) {
      // Set, never swept: an automated cutoff would keep this filter
      // recomputing its coefficients per sample from the first brake on.
      this.brakeAirApplying = applying
      filter.frequency.value = applying ? BRAKE_AIR_HP_APPLY : BRAKE_AIR_HP_RELEASE
    }
    // Cancels only what is still ahead — last frame's release. The curve
    // already under way stays, so the level carries on from wherever it is
    // rather than stepping.
    gain.gain.cancelScheduledValues(t)
    gain.gain.setTargetAtTime(level, t, 0.012)
    const release = t + BRAKE_AIR_HOLD_S
    const decay = applying ? BRAKE_AIR_DECAY_APPLY_S : BRAKE_AIR_DECAY_RELEASE_S
    gain.gain.setTargetAtTime(0, release, decay)
    this.holdTail(release + decay * 6)
  }

  /**
   * Where the listener is sitting. Inside a sealed cab the platform — its
   * murmur, the boarding bustle, the melodies, the PA — and the insect chorus
   * are heard THROUGH the body, so they roll off; in the outside views they
   * are open.
   *
   * One filter on the dry bus rather than one per layer. This comment used to
   * claim more than the wiring does, so, exactly:
   *
   * - The WEATHER is not behind it. Rain, wind, sea, thunder and the tunnel
   *   whoosh connect straight to the master. Most of them would not notice
   *   the filter anyway — the wash, the wind and the sea already live below
   *   1.3 kHz. The one that would is the rain patter (3.2–6.3 kHz), and
   *   updateWeatherBed() voices that as drops landing ON the cab: an inside
   *   sound. Behind a 3.2 kHz lowpass it would all but disappear.
   * - Two sounds born INSIDE the cab do ride the dry bus, and so are rolled
   *   off along with the world: the notch detent and the brake air. Their
   *   level and tone were set by ear through this filter.
   * - The REVERB returns are not behind it either: wetSend → roomWet /
   *   tunnelWet → their convolvers → master. So the wet part of everything
   *   that sends to the reverb (PA, murmur, crowd, doors, jingles, bells,
   *   nature, brake air…) keeps its top end in the cab; only the dry part
   *   rolls off.
   *
   * Both are the mix as it was tuned. Rewiring either changes a timbre
   * nobody has listened to since — a mix pass with ears on, not a refactor.
   *
   * May be called before unlock(), and is: the camera is set in Game's
   * constructor. The engine keeps the answer and unlock() builds the muffle
   * already there.
   */
  setListenerInCab(inCab: boolean) {
    this.listenerInCab = inCab
    if (!this.ctx || !this.cabMuffle) return
    this.cabMuffle.frequency.setTargetAtTime(inCab ? CAB_MUFFLE_HZ : OPEN_AIR_HZ, this.ctx.currentTime, CAB_MUFFLE_TC)
  }

  private railClack(when: number, vol: number) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.playbackRate.value = 0.8 + Math.random() * 0.3
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 320 + Math.random() * 120
    filter.Q.value = 1.2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, when)
    g.gain.linearRampToValueAtTime(vol, when + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06)
    src.connect(filter)
    filter.connect(g)
    g.connect(this.master!)
    src.start(when)
    src.stop(when + 0.09)
  }

  /**
   * Nature/city soundscape by game hour, loudest when the train is still:
   * dawn songbirds, daytime cicadas, evening higurashi, night crickets.
   */
  private updateTimeAmbience(t: number, hour: number, speed01: number, duckMul: number) {
    if (t < this.ambNextAt) return
    const still = 1 - Math.min(1, speed01 * 0.85)
    const vol = still * duckMul * (1 - 0.9 * this.tunnelFactor)
    if (vol < 0.15) {
      this.ambNextAt = t + 1.2
      return
    }
    // Rain pushes the small voices into the distance — floored, not muted:
    // insects under rain sound far away, they don't cease to exist.
    const rainMute = Math.max(0.25, 1 - this.rainLevel * 1.2)
    // The seasonal chorus: winter is hushed (dawn birds only), spring is
    // birdsong (a cicada in April would be as impossible as October sakura,
    // and without the director's licence), summer howls with cicadas,
    // autumn belongs to the bell crickets.
    const winter = this.season === 'winter'
    if (hour >= 4.5 && hour < 9) {
      this.playBirdChirp(t, 0.032 * vol * rainMute * (winter ? 0.5 : 1))
      this.ambNextAt = t + (winter ? 3.2 : 1.6) + Math.random() * 3.4
    } else if (winter) {
      // Snow hush — the countryside goes quiet outside the dawn chorus.
      this.ambNextAt = t + 3
    } else if (hour >= 9 && hour < 17) {
      if (this.season === 'spring') {
        this.playBirdChirp(t, 0.02 * vol * rainMute)
        this.ambNextAt = t + 2.6 + Math.random() * 4
      } else {
        this.playCicada(t, 0.014 * (this.season === 'summer' ? 2.1 : 0.15) * vol * rainMute)
        this.ambNextAt = t + (this.season === 'summer' ? 1.3 : 2.2) + Math.random() * 3.6
      }
    } else if (hour >= 17 && hour < 19.5) {
      this.playHigurashi(t, 0.022 * vol * rainMute * (this.season === 'summer' ? 1.4 : 1))
      this.ambNextAt = t + 2.6 + Math.random() * 3.2
    } else if (this.season === 'autumn') {
      this.playSuzumushi(t, 0.024 * vol * rainMute)
      this.ambNextAt = t + 0.9 + Math.random() * 1.3
    } else {
      this.playCrickets(t, 0.02 * vol * rainMute)
      this.ambNextAt = t + 0.9 + Math.random() * 1.4
    }
  }

  /** 2–4 quick upward sine sweeps — a generic songbird, uguisu-adjacent. */
  private playBirdChirp(when: number, vol: number) {
    const ctx = this.ctx!
    const n = 2 + Math.floor(Math.random() * 3)
    let start = when + 0.02
    for (let i = 0; i < n; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      const f0 = 2200 + Math.random() * 900
      osc.frequency.setValueAtTime(f0, start)
      osc.frequency.exponentialRampToValueAtTime(f0 * (1.25 + Math.random() * 0.3), start + 0.07)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, start)
      g.gain.linearRampToValueAtTime(vol, start + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.1)
      osc.connect(g)
      g.connect(this.natureBus!)
      osc.start(start)
      osc.stop(start + 0.12)
      start += 0.1 + Math.random() * 0.12
    }
    this.holdTail(start + 0.05)
  }

  /** A short pulsing high noise band — distant summer cicadas. */
  private playCicada(when: number, vol: number) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 5200
    filter.Q.value = 9
    const g = ctx.createGain()
    const dur = 0.7 + Math.random() * 0.9
    g.gain.setValueAtTime(0, when)
    g.gain.linearRampToValueAtTime(vol, when + 0.15)
    g.gain.setTargetAtTime(0, when + dur, 0.12)
    // Tremolo: the churring pulse — a stage of its own, in SERIES with the
    // envelope. It used to be added straight into the envelope's gain, and an
    // AudioParam's value is its own curve PLUS whatever is plugged into it:
    // once the envelope had faded to nothing the LFO was still swinging the
    // gain by ±half the volume (a negative gain passes signal too), so the
    // burst never faded — it buzzed on at half level until stop() cut it
    // dead. Multiplied instead, the pulse is exactly as deep while the burst
    // holds (vol × (1 ± 0.5)) and dies away with it.
    const trem = ctx.createGain()
    trem.gain.value = 1
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 19 + Math.random() * 8
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.5
    lfo.connect(lfoGain)
    lfoGain.connect(trem.gain)
    src.connect(filter)
    filter.connect(trem)
    trem.connect(g)
    g.connect(this.natureBus!)
    src.start(when)
    src.stop(when + dur + 0.6)
    lfo.start(when)
    lfo.stop(when + dur + 0.6)
    this.holdTail(when + dur + 0.6)
  }

  /** Descending "kana-kana" glides — the evening higurashi cicada. */
  private playHigurashi(when: number, vol: number) {
    const ctx = this.ctx!
    let start = when
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(3800 - i * 180, start)
      osc.frequency.exponentialRampToValueAtTime(3100 - i * 180, start + 0.32)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, start)
      g.gain.linearRampToValueAtTime(vol, start + 0.04)
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.38)
      osc.connect(g)
      g.connect(this.natureBus!)
      osc.start(start)
      osc.stop(start + 0.42)
      start += 0.42
    }
    this.holdTail(start)
  }

  /** Triplet pulses of a high sine — crickets after dark. */
  private playCrickets(when: number, vol: number) {
    const ctx = this.ctx!
    let start = when + 0.02
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = 4100 + Math.random() * 250
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, start)
      g.gain.linearRampToValueAtTime(vol, start + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.045)
      osc.connect(g)
      g.connect(this.natureBus!)
      osc.start(start)
      osc.stop(start + 0.06)
      start += 0.07
    }
  }

  /**
   * The autumn bell cricket (suzumushi): two longer ~4.5 kHz pulses with a
   * slow vibrato — the "rin, rin" that owns Japanese autumn nights, distinct
   * from the generic cricket's dry triplet.
   */
  private playSuzumushi(when: number, vol: number) {
    const ctx = this.ctx!
    let start = when + 0.02
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = 4400 + Math.random() * 220
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 26 + Math.random() * 8
      const lfoGain = ctx.createGain()
      lfoGain.gain.value = 55
      lfo.connect(lfoGain)
      lfoGain.connect(osc.frequency)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, start)
      g.gain.linearRampToValueAtTime(vol, start + 0.02)
      g.gain.setValueAtTime(vol, start + 0.08)
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14)
      osc.connect(g)
      g.connect(this.natureBus!)
      osc.start(start)
      osc.stop(start + 0.16)
      lfo.start(start)
      lfo.stop(start + 0.16)
      start += 0.24
    }
    this.holdTail(start)
  }

  /** Pneumatic hiss + clunk of the doors; `open` alters the envelope slightly. */
  playDoorCycle(open: boolean) {
    if (!this.ctx || !this.live) return
    const ctx = this.ctx
    const t = ctx.currentTime + 0.02
    const hiss = ctx.createBufferSource()
    hiss.buffer = this.noiseBuffer
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1400
    const hg = ctx.createGain()
    const hissDur = open ? 0.45 : 0.6
    hg.gain.setValueAtTime(0, t)
    hg.gain.linearRampToValueAtTime(0.07, t + 0.05)
    hg.gain.exponentialRampToValueAtTime(0.0001, t + hissDur)
    hiss.connect(hp)
    hp.connect(hg)
    hg.connect(this.dryGain!)
    hg.connect(this.wetSend!)
    hiss.start(t)
    hiss.stop(t + hissDur + 0.1)

    const clunkAt = (when: number, vol: number) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(110, when)
      osc.frequency.exponentialRampToValueAtTime(65, when + 0.07)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(vol, when + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.11)
      osc.connect(g)
      g.connect(this.dryGain!)
      g.connect(this.wetSend!)
      osc.start(when)
      osc.stop(when + 0.14)
    }
    if (open) clunkAt(t + hissDur - 0.04, 0.11)
    else {
      clunkAt(t + hissDur - 0.05, 0.1)
      clunkAt(t + hissDur + 0.04, 0.13)
    }
    this.holdTail(t + hissDur + 0.2)
  }

  /** Boarding bustle while the doors are open: vocal-band murmur + scattered footsteps, scaled by the rush-hour curve. */
  private updateCrowd(t: number, hour: number, crowd: number, duckMul: number) {
    const ctx = this.ctx!
    if (!this.crowdGain) {
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer
      src.loop = true
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 620
      bp.Q.value = 0.9
      this.crowdGain = ctx.createGain()
      this.crowdGain.gain.value = 0
      src.connect(bp)
      bp.connect(this.crowdGain)
      this.crowdGain.connect(this.dryGain!)
      this.crowdGain.connect(this.wetSend!)
      src.start()
    }
    const level = crowd * (0.35 + 0.65 * this.rushFactor(hour))
    this.crowdTarget = level * 0.045 * duckMul
    this.crowdGain.gain.setTargetAtTime(this.crowdTarget, t, 0.3)

    if (level > 0.15 && t >= this.footstepNextAt) {
      this.footstepNextAt = t + 0.12 + Math.random() * 0.35 / Math.max(level, 0.25)
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer
      src.playbackRate.value = 0.5 + Math.random() * 0.3
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 260 + Math.random() * 140
      const g = ctx.createGain()
      const vol = (0.02 + Math.random() * 0.025) * level * duckMul
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vol, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
      const pan = ctx.createStereoPanner()
      pan.pan.value = (Math.random() - 0.5) * 1.2
      src.connect(lp)
      lp.connect(g)
      g.connect(pan)
      pan.connect(this.dryGain!)
      src.start(t)
      src.stop(t + 0.1)
    }
  }

  /** Ducks the motor/rail/room-tone bed for `seconds` so melodies and announcements read clearly. */
  private duckFor(seconds: number) {
    if (!this.ctx) return
    this.duckUntil = Math.max(this.duckUntil, this.ctx.currentTime + seconds)
  }

  /**
   * Schedules a melody on the audio clock and returns how long, from NOW,
   * until its last note is over (0 if nothing could be scheduled).
   *
   * `startOffset` pushes the whole melody that many seconds later, which is
   * how two of them are queued back to back without a timer in between — the
   * return value then already includes the wait, so it is still "when this
   * one ends". Left at 0 it behaves exactly as it always has.
   */
  playMelody(notes: PlayableNote[], timbre: Timbre = 'bell', volume = 0.5, startOffset = 0): number {
    if (!this.ctx || !this.master || !this.live) return 0
    return this.scheduleMelody(notes, timbre, volume, startOffset)
  }

  /**
   * The scheduling itself, with no gate of its own. Only the announcement's
   * lead-in calls it directly: that has already asked `parked`, and must not
   * lose its fanfare to a context that is still starting (see `live`).
   */
  private scheduleMelody(notes: PlayableNote[], timbre: Timbre, volume: number, startOffset: number): number {
    const ctx = this.ctx!
    let t = ctx.currentTime + 0.02 + startOffset
    for (const note of notes) {
      if (note.freq) this.pluck(note.freq, t, note.duration, timbre, volume)
      t += note.duration
    }
    const duration = t - ctx.currentTime
    this.duckFor(duration + 0.3)
    return duration
  }

  /**
   * Loops a melody (with a short pause between repeats) until
   * stopMelodyLoop() is called — e.g. while doors are open.
   *
   * The loop is a standing request, not a chain of timers that has to
   * survive on its own. Every pass first asks whether sound can be scheduled
   * right now; if it cannot — muted, paused, in the background, context
   * stopped by the platform — the loop waits instead of scheduling into a
   * clock that is not moving. The old chain did exactly that: started behind
   * a hidden page it laid one more copy of the melody on the same frozen
   * instant every six seconds, and they all played together on return.
   */
  startMelodyLoop(notes: PlayableNote[], timbre: Timbre = 'bell', volume = 0.42) {
    this.loopPasses(() => this.playMelody(notes, timbre, volume))
  }

  /**
   * One pass of a station's own jingle (data/jingles.ts), scheduled whole on
   * the audio clock by jingleSynth. Returns how long until its last written
   * note is over, 0 if nothing could be scheduled — the same contract as
   * playMelody, so the loop below does not care which of the two it repeats.
   *
   * A pass is a few hundred nodes built in one go. It happens with the train
   * standing at a platform, and it is timed (`a:jingle`) so a phone that
   * chokes on it shows up in the performance log and not as a mystery hitch.
   *
   * The pass plays through a unity bus of its own, which feeds the dry path
   * and the reverb send exactly as its parts used to directly. Only this
   * composed path has one: `?jingles=legacy` stays the published bell, routed
   * as it was.
   */
  playJingle(jingle: Jingle, volume = JINGLE_VOLUME): number {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.live) return 0
    const { bus, pass } = perfTime('a:jingle', () => {
      const bus = ctx.createGain()
      bus.connect(this.dryGain!)
      bus.connect(this.wetSend!)
      return { bus, pass: scheduleJingle(ctx, { dry: bus }, jingle, ctx.currentTime + JINGLE_LEAD_S, volume) }
    })
    this.platformPass = { bus, pass }
    // A struck note rings past its written length: a mute must wait for that too.
    this.holdTail(pass.tail)
    this.duckFor(JINGLE_LEAD_S + pass.duration + 0.3)
    return JINGLE_LEAD_S + pass.duration
  }

  /** Loops a station jingle until stopMelodyLoop() — the doors-open loop, for the composed jingles. */
  startJingleLoop(jingle: Jingle, volume = JINGLE_VOLUME) {
    this.loopPasses(() => this.playJingle(jingle, volume))
  }

  /**
   * The tester's listening screen (ui/jukebox.ts): ONE pass of a jingle, on a
   * bus of its own so the next tap can cut it. In the game a jingle is never
   * cut — the pass in the air rings out — but somebody judging thirty of them
   * in a row will not wait five seconds of temple bell before the next one.
   *
   * Same gate and same return as playJingle: 0 means nothing could sound
   * (muted, hidden, not unlocked) and the screen says so instead of counting
   * down a silence. It does NOT ask `gamePaused`: the screen opens from the
   * pause menu, and a paused context keeps running (see setGamePaused).
   */
  auditionJingle(jingle: Jingle, volume = JINGLE_VOLUME): number {
    const out = this.openAudition()
    const ctx = this.ctx
    if (!out || !ctx) return 0
    // No `wet` of its own: the audition bus feeds both paths, which is the same routing with one more unity gain in it.
    const pass = scheduleJingle(ctx, { dry: out }, jingle, ctx.currentTime + JINGLE_LEAD_S, volume)
    this.auditionPass = pass
    this.holdTail(pass.tail)
    this.duckFor(JINGLE_LEAD_S + pass.duration + 0.3)
    return JINGLE_LEAD_S + pass.duration
  }

  /** The same, for a legacy melody — what `?jingles=legacy` plays, so the two can be heard side by side. */
  auditionMelody(notes: PlayableNote[], timbre: Timbre = 'bell', volume = 0.4): number {
    const out = this.openAudition()
    if (!out) return 0
    this.pluckOut = out
    try {
      return this.scheduleMelody(notes, timbre, volume, 0)
    } finally {
      this.pluckOut = null
    }
  }

  /**
   * Cuts whatever the listening screen is playing: a short fade on its bus,
   * on the audio clock, and a composed pass's sources stopped where the fade
   * lands, so up to ten seconds of a jingle do not go on running silent
   * behind the next one. (A legacy melody's few bell notes run out by
   * themselves at the stop times they were given.) No timer, and nothing to
   * clean up later.
   */
  stopAudition() {
    const out = this.audition
    const pass = this.auditionPass
    this.audition = null
    this.auditionPass = null
    if (!out || !this.ctx) return
    this.cut(out, pass)
  }

  /** Cuts the previous audition and opens a bus for the next one, or null if nothing can sound right now. */
  private openAudition(): GainNode | null {
    this.stopAudition()
    const ctx = this.ctx
    if (!ctx || !this.master || !this.live) return null
    this.cutPlatformPass()
    const out = ctx.createGain()
    out.connect(this.dryGain!)
    out.connect(this.wetSend!)
    this.audition = out
    return out
  }

  /**
   * The listening screen opens from the pause menu, and a pause parks the
   * doors-open loop but lets the pass in the air ring out — up to nine
   * seconds of the platform's jingle under the first one auditioned. That
   * pass is cut like an audition. The loop itself is left alone (the doors
   * are still open: forgetting it would bring the platform back silent), and
   * its next pass is measured from the cut, so closing the menu brings a
   * fresh pass after the usual rest rather than a long silence.
   */
  private cutPlatformPass(fade = AUDITION_CUT_S) {
    const platform = this.platformPass
    this.platformPass = null
    if (!platform || !this.ctx) return
    const end = this.cut(platform.bus, platform.pass, fade)
    this.melodyFreeAt = Math.min(this.melodyFreeAt, end)
  }

  /**
   * The train jumps to another station («Go to a station», the probes): the
   * jingle of the station being left does not come along. stopMelodyLoop()
   * only cancels the next pass, and the one in the air would ring on at the
   * landing point for up to ten seconds; it fades out instead. Call it after
   * stopMelodyLoop(). Only a composed pass has a bus to fade: a legacy bell
   * melody's few notes run out by themselves, as published.
   */
  silenceStationMelody() {
    this.cutPlatformPass(STATION_JUMP_FADE_S)
  }

  /** Fades `bus` to silence over `fade` seconds and stops `pass` where the fade lands. Returns that instant. */
  private cut(bus: GainNode, pass: ScheduledJingle | null, fade = AUDITION_CUT_S): number {
    const t = this.ctx!.currentTime
    const end = t + fade
    bus.gain.setValueAtTime(1, t)
    bus.gain.linearRampToValueAtTime(0, end)
    pass?.stop(end)
    return end
  }

  /** Replaces whatever was looping with `play`, and starts it. */
  private loopPasses(play: () => number) {
    this.stopMelodyLoop()
    this.melodyLoop = { play }
    this.melodyFreeAt = Number.NEGATIVE_INFINITY
    this.melodyLoopTick()
  }

  /** Lets any currently-sounding notes ring out naturally; only cancels the *next* scheduled repeat. */
  stopMelodyLoop() {
    this.melodyLoop = null
    this.haltMelodyLoop()
  }

  /** Stops the loop's clockwork without forgetting the melody — kickMelodyLoop() sets it going again. */
  private haltMelodyLoop() {
    if (this.melodyLoopHandle !== null) {
      window.clearTimeout(this.melodyLoopHandle)
      this.melodyLoopHandle = null
    }
  }

  /** Sets a halted loop going again. Does nothing if it is already ticking, or if no melody is wanted. */
  private kickMelodyLoop() {
    if (this.melodyLoop && this.melodyLoopHandle === null) this.melodyLoopTick()
  }

  /** One turn of the loop: play a pass if it can and it is time, then book the next look. Bound once — it is its own timer callback. */
  private readonly melodyLoopTick = () => {
    this.melodyLoopHandle = null
    const loop = this.melodyLoop
    const ctx = this.ctx
    // Paused, or behind a hidden page: parked with no timer at all, so a long
    // stay in the menu or in the background costs nothing. Closing the menu
    // and coming back to the foreground each kick it.
    if (!loop || !ctx || this.gamePaused || document.hidden) return
    let waitMs = MELODY_LOOP_RETRY_MS
    if (this.live) {
      // Measured on the AUDIO clock, not from when the timer was set: after a
      // pause or a spell in the background the previous pass can still be
      // ringing — or frozen half-way through — whatever the wall clock says,
      // and a new pass on top of it is two melodies at once.
      const rest = this.melodyFreeAt + MELODY_LOOP_GAP_S - ctx.currentTime
      if (rest > 0.25) waitMs = rest * 1000
      else {
        const duration = loop.play() || 1
        this.melodyFreeAt = ctx.currentTime + duration
        waitMs = (duration + MELODY_LOOP_GAP_S) * 1000
      }
    }
    this.melodyLoopHandle = window.setTimeout(this.melodyLoopTick, waitMs)
  }

  // <reference-bell> The published melodies' bell is also the yardstick the
  // jingles' loudness is set against: scripts/audio/measure-jingles.mjs plays a
  // transcription of it, and this text and that one are both inside the
  // fingerprint test/jingleLevels.test.ts checks. Change it, change the
  // transcription with it, and measure again.
  private pluck(freq: number, startTime: number, duration: number, timbre: Timbre, volume: number) {
    const ctx = this.ctx!
    const isPercussive = timbre === 'attention' || timbre === 'retro'
    const attack = isPercussive ? 0.003 : 0.008
    const release = isPercussive ? Math.min(Math.max(duration * 0.8, 0.09), 0.22) : Math.max(duration * 0.9, 0.15)
    const stopAt = startTime + attack + release + 0.1
    this.holdTail(stopAt)

    const envelope = (peak: number, rel: number) => {
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, startTime)
      g.gain.linearRampToValueAtTime(peak, startTime + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + attack + rel)
      // An audition goes through its own bus (which feeds both paths); everything else, straight in as always.
      if (this.pluckOut) g.connect(this.pluckOut)
      else {
        g.connect(this.dryGain!)
        g.connect(this.wetSend!)
      }
      return g
    }

    if (timbre === 'attention') {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      osc.connect(envelope(volume, release))
      osc.start(startTime)
      osc.stop(stopAt)
      return
    }

    if (timbre === 'retro') {
      // A clean square wave through a stair-stepped shaper — the classic
      // 8-bit/chiptune arpeggio timbre, snappy and bright rather than muddy.
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.value = freq
      const shaper = ctx.createWaveShaper()
      shaper.curve = this.bitcrushCurve()
      osc.connect(shaper)
      shaper.connect(envelope(volume, release))
      osc.start(startTime)
      osc.stop(stopAt)
      return
    }

    // A pair of slightly detuned, oppositely-panned fundamentals gives the
    // note some width/chorus instead of a single dead-centered mono tone.
    const fundamentalEnv = envelope(volume, release)
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator()
      osc.type = timbre === 'bell' ? 'sine' : 'triangle'
      osc.frequency.value = freq
      osc.detune.value = detune
      const panner = ctx.createStereoPanner()
      panner.pan.value = detune > 0 ? 0.22 : -0.22
      osc.connect(panner)
      panner.connect(fundamentalEnv)
      osc.start(startTime)
      osc.stop(stopAt)
    }

    // Inharmonic partials (bell/glockenspiel character), decaying faster than the fundamental.
    const partialRatios = timbre === 'bell' ? [2.76, 4.2] : [2.0]
    const partialPeak = timbre === 'bell' ? volume * 0.3 : volume * 0.15
    const partialEnv = envelope(partialPeak, release * (timbre === 'bell' ? 0.55 : 0.6))
    for (const ratio of partialRatios) {
      const partial = ctx.createOscillator()
      partial.type = 'sine'
      partial.frequency.value = freq * ratio
      partial.connect(partialEnv)
      partial.start(startTime)
      partial.stop(stopAt)
    }
  }
  // </reference-bell>

  /**
   * Queues a PA announcement: an optional retro chiptune fanfare, an
   * attention chime, then each segment spoken in order with a breathing
   * pause between languages. Announcements NEVER cut each other off —
   * if one is already playing, the new one waits its turn (with a longer
   * pause between announcements), and while waiting, a newer announcement
   * of the same `kind` replaces the stale queued one. Each segment has a
   * fallback timer in case the browser never fires `onend`. Entirely
   * asynchronous — never blocks the game loop or player input.
   */
  announce(segments: AnnounceSegment[], opts: AnnounceOptions = {}) {
    // `segments` may be EMPTY on purpose: the "no voice" setting keeps the
    // chime and the PA bed and says nothing. That path never touches
    // speechSynthesis at all, which is also what isolates it as a suspect —
    // the per-station freezes all land on the announcement's teardown.
    //
    // Dropped, not queued, while muted or behind a hidden page: by the time
    // it could sound it would be stale. (A timer can still get here with the
    // page hidden — the welcome cue is on one.)
    if (!this.ctx || this.parked) return
    const item: QueuedAnnouncement = { segments, fanfare: !!opts.fanfare, kind: opts.kind ?? 'general', valid: opts.valid }
    if (this.announcing) {
      // A newer announcement of the same kind makes the playing one stale, so
      // cut it off rather than letting the queue drift out of sync with the
      // world. `valid` is what decides — the caller knows which station it
      // was about.
      if (this.currentItem?.kind === item.kind && this.currentItem.valid && !this.currentItem.valid()) {
        this.abortCurrentAnnouncement()
        this.playAnnouncement(item)
        return
      }
      const queuedIdx = this.announceQueue.findIndex((q) => q.kind === item.kind)
      if (queuedIdx >= 0) this.announceQueue[queuedIdx] = item
      else if (this.announceQueue.length < 3) this.announceQueue.push(item)
      else this.announceQueue[this.announceQueue.length - 1] = item
      return
    }
    this.playAnnouncement(item)
  }

  get isAnnouncing(): boolean {
    return this.announcing
  }

  /**
   * PA "speaker" dressing: the Web Speech API renders outside the Web Audio
   * graph, so true reverb on the voice itself is impossible — instead a soft
   * speaker-band hiss opens with a keying click and stays under the whole
   * announcement, which reads as "coming through the train's PA".
   */
  /**
   * The PA's carrier hiss. Built ONCE and left running at gain 0 — it used to
   * be created and started per announcement, which put an
   * AudioBufferSourceNode.start() on the main thread at the exact moment the
   * attention chime sounds. That is once per station, which is exactly the
   * cadence of the ~320 ms freezes the first real-device lap recorded, and
   * starting a fresh source is one of the calls iOS is slowest at.
   */
  private ensurePaBed() {
    if (this.paBedGain) return
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1500
    bp.Q.value = 0.35
    this.paBedGain = ctx.createGain()
    this.paBedGain.gain.value = 0
    src.connect(bp)
    bp.connect(this.paBedGain)
    this.paBedGain.connect(this.dryGain!)
    this.paBedGain.connect(this.wetSend!)
    src.start()
  }

  private startPaBed() {
    const ctx = this.ctx!
    this.ensurePaBed()
    const t = ctx.currentTime
    this.paBedGain!.gain.cancelScheduledValues(t)
    this.paBedGain!.gain.setValueAtTime(this.paBedGain!.gain.value, t)
    this.paBedGain!.gain.linearRampToValueAtTime(0.011, t + 0.25)
    // Keying click.
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = 820
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.035, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03)
    osc.connect(g)
    g.connect(this.dryGain!)
    osc.start(t)
    osc.stop(t + 0.05)
  }

  /** Fades the carrier out; the source itself keeps running silently (see ensurePaBed). */
  private stopPaBed() {
    if (!this.ctx || !this.paBedGain) return
    const t = this.ctx.currentTime
    this.paBedGain.gain.cancelScheduledValues(t)
    this.paBedGain.gain.setValueAtTime(this.paBedGain.gain.value, t)
    this.paBedGain.gain.setTargetAtTime(0, t, 0.18)
  }

  /**
   * Fetches and decodes one announcement sprite, once. Decoding happens off
   * the main thread, so a sprite arriving mid-ride cannot cost a frame.
   *
   * A sprite that never arrives is not an error worth shouting about: the
   * announcement simply skips the pieces it cannot find, so a failed download
   * costs you the words, not the chime and not the game. It is worth SAYING
   * once, though — a PA that has lost its voice still chimes, and so passes
   * for working in any quick test.
   */
  private loadSprite(lang: PaLang, group: string): Promise<void> {
    const key = `${lang}:${group}`
    if (this.paSprites.has(key)) return Promise.resolve()
    const pending = this.paFetching.get(key)
    if (pending) return pending
    const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/'
    const job = fetch(`${base}audio/pa/${lang}-${group}.m4a`)
      .then((r) => {
        // `ok` alone is the wrong test. Inside a native shell the page comes
        // from a custom URL scheme, and WKWebView answers media files there
        // with a plain URLResponse that carries no HTTP status at all:
        // fetch() reports status 0 and ok === false with every byte of the
        // body delivered. That is what Capacitor's iOS asset handler does
        // for .m4a, and requiring `ok` left the app's PA mute with nothing in
        // the console. A real HTTP failure still has a real status and is
        // still refused; whatever gets through has yet to pass the size
        // check and the decoder.
        if (!r.ok && r.status !== 0) throw new Error(`HTTP ${r.status}`)
        return r.arrayBuffer()
      })
      .then((bytes) => {
        if (bytes.byteLength === 0) throw new Error('empty response')
        return this.ctx!.decodeAudioData(bytes)
      })
      .then((buf) => {
        this.paSprites.set(key, buf)
      })
      .catch((err: unknown) => {
        // No voice for that piece; the announcement still sounds, with its
        // chime. Reported once per session: the next station asks again, and
        // an offline lap would otherwise warn at every one of them.
        if (this.paWarned) return
        this.paWarned = true
        console.warn(`[audio] PA sprite ${lang}-${group} unavailable: announcements keep their chime but lose their words.`, err)
      })
      .finally(() => {
        this.paFetching.delete(key)
      })
    this.paFetching.set(key, job)
    return job
  }

  /**
   * Asks for the pieces the next few stations will need: the fixed fragments
   * once, and the arcs of the ring around where the train is. Called as the
   * train moves, so the audio for a station is resident before it is due and
   * the rest of the ring is not.
   */
  preloadAnnouncements(langs: PaLang[], arcs: number[]) {
    if (!this.ctx) return
    for (const lang of langs) {
      if (!PA_CLIPS[lang]) continue
      void this.loadSprite(lang, 'frag')
      for (const arc of arcs) void this.loadSprite(lang, `name${arc}`)
    }
  }

  /**
   * Schedules one language's line back to back and returns how long it runs.
   * Pieces are slices of a sprite — `start(when, offset, duration)` plays an
   * arbitrary cut of a buffer already in memory, so there is no seeking and
   * no per-clip cost.
   */
  private scheduleLine(seg: AnnounceSegment): number {
    const ctx = this.ctx!
    // Only the line being spoken needs to be interruptible, and the previous
    // one has already finished by the time this runs — so the list is reset
    // rather than appended to, which otherwise grows for the whole lap.
    this.paPlaying.length = 0
    const start = ctx.currentTime + 0.03
    let t = start
    for (const piece of seg.pieces) {
      if (typeof piece === 'number') {
        t += piece
        continue
      }
      const [group, key] = piece.split(':')
      const sprite = this.paSprites.get(`${seg.lang}:${group}`)
      const slice = PA_CLIPS[seg.lang]?.[group]?.[key]
      if (!sprite || !slice) continue
      const src = ctx.createBufferSource()
      src.buffer = sprite
      // Through this voice's own trim, so all three reach the tannoy level.
      src.connect(this.paVoiceGain[seg.lang] ?? this.paVoiceIn!)
      src.start(t, slice.at, slice.dur)
      this.paPlaying.push(src)
      t += slice.dur
    }
    return t - start
  }

  /** Silences whatever is mid-sentence — the graph equivalent of cutting the mic. */
  private stopPaVoice() {
    for (const src of this.paPlaying) {
      try {
        src.stop()
      } catch {
        /* ya había terminado */
      }
    }
    this.paPlaying.length = 0
  }

  /** Cuts the current announcement dead (used when it has gone stale). */
  private abortCurrentAnnouncement() {
    this.announceEpoch++
    this.stopPaVoice()
    this.stopPaBed()
    this.announcing = false
    this.currentItem = null
  }

  /**
   * Empties the queue and cuts whatever is on air — for the moments after
   * which nothing the PA was about to say can still be current: a mute, the
   * page going to the background, the clock stopping under it.
   */
  private dropAnnouncements() {
    this.announceQueue.length = 0
    this.abortCurrentAnnouncement()
  }

  private playAnnouncement(item: QueuedAnnouncement) {
    if (this.parked) {
      // Reached from the queue after the page hid or the sound went off.
      this.dropAnnouncements()
      return
    }
    if (item.valid && !item.valid()) {
      // Went stale while it waited its turn — drop it and take the next one.
      const next = this.announceQueue.shift()
      if (next) this.playAnnouncement(next)
      return
    }
    perfMark('announce')
    this.currentItem = item
    const epoch = ++this.announceEpoch
    this.announcing = true
    // The real length, from the clips themselves — the old estimate counted
    // characters because the browser's synthesizer never said how long it
    // would take. The duck can now match the sentence exactly.
    const spoken = item.segments.reduce((n, seg) => n + this.lineDuration(seg), 0)
    const fanfareDuration = item.fanfare ? perfTime('a:fanfare', () => this.scheduleMelody(RETRO_FANFARE, 'retro', 0.4, 0)) : 0
    this.duckFor(1.2 + spoken + (item.segments.length - 1) * (SEGMENT_GAP_MS / 1000) + fanfareDuration)
    // The chime is booked, on the audio clock, for the moment the fanfare
    // ends. The two used to be scheduled for the same instant — the chime
    // landed on the fanfare's first four notes — while the voice went on
    // waiting out the SUM of both, which left half a second of bare carrier
    // before the first word. `leadIn` is that same sum (so the voice starts
    // exactly when it always did); it is now filled. Booked rather than
    // chained from a timer: a timer here would be one more link to guard
    // against an abort.
    const leadIn = perfTime('chime', () => this.scheduleMelody(ATTENTION_CHIME, 'attention', 0.32, fanfareDuration))
    perfTime('pa-bed', () => this.startPaBed())

    perfTimeout(
      'a:tmr-speak-start',
      () => {
        if (epoch !== this.announceEpoch) return
        // Nothing to say — the chime-only setting, or a sprite that never
        // arrived. Either way the announcement still happened.
        if (item.segments.length === 0) {
          this.finishAnnouncement()
          return
        }
        const sayLine = (i: number) => {
          // Epoch guard: an aborted announcement must not keep talking from
          // inside its own chain.
          if (epoch !== this.announceEpoch) return
          if (i >= item.segments.length || (item.valid && !item.valid())) {
            this.finishAnnouncement()
            return
          }
          // The clock stopped under the announcement and nobody aborted it —
          // an interruption the page was never told about. This chain runs on
          // timers, so every remaining line would be scheduled on the same
          // frozen instant and come back as two languages at once.
          if (!this.live) {
            this.dropAnnouncements()
            return
          }
          const seconds = this.scheduleLine(item.segments[i])
          // Driven by the clips' own length instead of waiting on an `onend`
          // the browser might never fire — the old path needed a fallback
          // timer for exactly that.
          perfTimeout('a:tmr-segment', () => sayLine(i + 1), seconds * 1000 + SEGMENT_GAP_MS)
        }
        sayLine(0)
      },
      leadIn * 1000 + 150,
    )
  }

  /** How long a line runs, from the table — known before a single sample plays. */
  private lineDuration(seg: AnnounceSegment): number {
    let n = 0
    for (const piece of seg.pieces) {
      if (typeof piece === 'number') n += piece
      else n += PA_CLIPS[seg.lang]?.[piece.split(':')[0]]?.[piece.split(':')[1]]?.dur ?? 0
    }
    return n
  }

  /** Breathing gap after an announcement, then the next queued one (if any) takes the mic. */
  private finishAnnouncement() {
    this.stopPaBed()
    this.currentItem = null
    // The gap belongs to THIS announcement. Without the guard, a gap left
    // running by an announcement that was since aborted would fire in the
    // middle of the next one, clear `announcing` under it, and let a third
    // start on top.
    const epoch = this.announceEpoch
    perfTimeout(
      'a:tmr-announce-gap',
      () => {
        if (epoch !== this.announceEpoch) return
        this.announcing = false
        const next = this.announceQueue.shift()
        if (next) this.playAnnouncement(next)
      },
      ANNOUNCEMENT_GAP_MS,
    )
  }

  /**
   * Background/foreground handling: when the page hides (app switch, screen
   * lock, kiosk tab change) the render loop freezes but the Web Audio graph
   * and the melody timers would keep sounding — so everything audible gets
   * suspended, and any in-flight announcement is dropped (it would be stale
   * by the time the player returns anyway).
   *
   * "Dropped" has to mean ABORTED. This used to clear `announcing` and stop
   * the voice by hand, which left the announcement's epoch untouched — so its
   * own timers still passed their guard and went on scheduling the remaining
   * line against a suspended clock. Where timers keep running in the
   * background that put both languages on the same frozen instant; where
   * they do not, the orphaned second line simply played on return.
   */
  setBackgrounded(hidden: boolean) {
    if (!this.ctx) return
    if (hidden) {
      // Halted, not stopped: the doors are still open when the player comes back.
      this.haltMelodyLoop()
      this.dropAnnouncements()
      this.ctx.suspend().catch(() => {})
    } else {
      this.resumeContext(true)
      this.kickMelodyLoop()
    }
  }

  /**
   * The pause menu opening and closing. The render loop stops while paused,
   * and with it the only thing that ever updates the beds — so without this
   * they sit at whatever the last frame asked for: a motor droning at
   * 90 km/h for as long as the menu is open, or the brake squeal, the
   * loudest thing in the bed, held like a stuck note. And the station melody,
   * which runs on timers rather than frames, repeats behind the menu for as
   * long as the doors stay open — which, with the physics stopped, is forever.
   *
   * So on pause the train's own noise fades out, the weather drops to a
   * background level, and the melody loop is parked (the pass in the air
   * rings out). Nothing is suspended and nothing is stopped or restarted:
   * the context keeps running, so an announcement in flight finishes
   * normally instead of piling up on a frozen clock, and no resume() has to
   * be won back from iOS outside a gesture.
   *
   * Resuming needs no state restored here. The first frame's updateAmbient()
   * re-targets every bed through its usual time constants — that IS the
   * click-free restore — and the loop picks up where its last pass ended.
   * updateAmbient() also lifts a pause nobody lifted, so a missed call can
   * cost a quiet menu but never a quiet session.
   *
   * Ignored before unlock(): there is no graph to quieten, and the game
   * always starts running.
   */
  setGamePaused(paused: boolean) {
    if (!this.ctx || this.gamePaused === paused) return
    this.gamePaused = paused
    if (!paused) {
      this.kickMelodyLoop()
      return
    }
    this.haltMelodyLoop()
    const t = this.ctx.currentTime
    // The squeal lives on the rolling-noise gain, so this takes it too.
    this.motorGain?.gain.setTargetAtTime(0, t, PAUSE_FADE_TC)
    this.noiseGain?.gain.setTargetAtTime(0, t, PAUSE_FADE_TC)
    // The sky is still there behind a menu, just further away: the flat
    // level each bed has before speed, doors and gusts are applied, halved.
    if (this.rainLevel > 0 && this.rainWashGain && this.rainPatterGain) {
      this.rainWashGain.gain.setTargetAtTime(this.rainLevel * 0.05 * PAUSE_WEATHER, t, PAUSE_FADE_TC)
      this.rainPatterGain.gain.setTargetAtTime(this.rainLevel * 0.016 * PAUSE_WEATHER, t, PAUSE_FADE_TC)
    }
    if (this.windLevel > 0 && this.windGain) {
      this.windGain.gain.setTargetAtTime(this.windLevel * 0.055 * 0.55 * PAUSE_WEATHER, t, PAUSE_FADE_TC)
    }
    if (this.shoreLevel > 0 && this.shoreGain) {
      // Still ducked under rain, as updateWeatherBed() has it — or pausing in a downpour would turn the sea UP.
      const rainDuck = 1 - 0.6 * Math.min(1, this.rainLevel)
      this.shoreGain.gain.setTargetAtTime(this.shoreLevel * 0.055 * 0.55 * PAUSE_WEATHER * rainDuck, t, PAUSE_FADE_TC)
    }
    // The platform stops with the game. Its three beds are only written while
    // the loop runs, so paused with the doors open they held their last value:
    // a fixed hiss behind the menu, with no footsteps in it. They recede like
    // the weather; the first frame after resuming writes them again.
    // From the last level each one was ASKED for, not from `gain.value`: read
    // in the middle of a setTargetAtTime ramp that getter has never agreed
    // between engines (WebKit returns the value at the last render quantum,
    // or the one set by hand).
    this.crowdGain?.gain.setTargetAtTime(this.crowdTarget * PAUSE_WEATHER, t, PAUSE_FADE_TC)
    this.stationMurmurGain?.gain.setTargetAtTime(this.stationMurmurTarget * PAUSE_WEATHER, t, PAUSE_FADE_TC)
    this.roomToneGain?.gain.setTargetAtTime(this.roomToneTarget * PAUSE_WEATHER, t, PAUSE_FADE_TC)
    // The street's layer (D5-4) is a background like the others: written only
    // while the loop runs, so it too held its last level behind the menu.
    // Absent under `?street=off` (the node is never made).
    this.streetGain?.gain.setTargetAtTime(this.streetTarget * PAUSE_WEATHER, t, PAUSE_FADE_TC)
  }

  /**
   * One "kan" of a level-crossing bell — a short, bright damped strike.
   * Called by the game on each blink flip while the train nears the crossing,
   * so light and bell stay in lockstep.
   */
  crossingTick(volume: number) {
    if (!this.ctx || volume <= 0.01 || !this.live) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = 640
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume * 0.24, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    osc.connect(g)
    g.connect(this.dryGain!)
    g.connect(this.wetSend!)
    osc.start(t)
    osc.stop(t + 0.2)
  }
}

/**
 * The street's bed (D5-4). Silent below STREET_SOUND.from of urbanity (the
 * countryside), full downtown; a running train hears it through the glass
 * at half, a tunnel not at all, and an announcement ducks it like the rest.
 */
export const STREET_SOUND = Object.freeze({ peak: 0.022, from: 0.2, runningMul: 0.5, lowpassHz: 900, voicesHz: 520, timeConstant: 0.9 })

export function streetGainFor(urbanity: number, speed01: number, tunnel: number, duckMul = 1): number {
  const u = Math.min(1, Math.max(0, (urbanity - STREET_SOUND.from) / (1 - STREET_SOUND.from)))
  const shaped = u * u * (3 - 2 * u)
  const running = 1 - (1 - STREET_SOUND.runningMul) * Math.min(1, Math.max(0, speed01))
  return STREET_SOUND.peak * shaped * running * (1 - Math.min(1, Math.max(0, tunnel))) * duckMul
}

export const audio = new AudioEngine()
