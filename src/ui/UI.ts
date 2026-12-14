import { isSkyPace, type SkyPace } from '../game/skyClock'
import { railIcon } from './railIcon'
import { passport } from '../game/passport'
import { createPassport, passportLabel, milestoneMessage } from './passport'
import { checkTitle, rideCheckDialog } from './rideCheck'
import type { CheckViewer } from '../game/rideCheck'
import { STATIONS, nextStationIndex, type StationDef } from '../data/stations'
import { departureFocus, departureIndex, rememberDeparture } from '../game/departure'
import { OPEN_AUTO_SECONDS, type StopResult } from '../game/Train'
import { TEAM, AUTHOR_CREDIT } from '../data/team'
import { SEASONS, WEATHERS, weatherFace, rainPhaseKey, type Season, type Weather } from '../game/Seasons'
import { CAMERA_MODES, type CameraMode } from '../game/cameraModes'
import { CINEMA_MODES, getCinemaMode, setCinemaMode, type CinemaMode } from '../game/cinemaSettings'
import type { CinemaState } from '../game/crossingCinema'
import { getQuality, getQualityPreference, setQualityPreference, type QualityLevel } from '../game/quality'
import { CAB_VIEWS, CAB_VIEW_EVENT, getCabView, setCabView, type CabView } from '../game/cabView'
import { getRideMotion, setRideMotion, hasRideHaptics, getRideHaptics, setRideHaptics, getLampContact, setLampContact } from '../game/rideSettings'
import {
  getVoiceMode, setVoiceMode, VOICE_MODES, type VoiceMode,
  getJapaneseLevel, setJapaneseLevel, JAPANESE_LEVELS, type JapaneseLevel,
} from '../audio/stationVoices'
import { Schedule, SCHEDULE_LEVELS, ON_TIME_TOLERANCE, LATE_TOLERANCE, type ScheduleLevel } from '../game/Schedule'
import type { DayPhase } from '../game/DayNightCycle'
import { DoorTapGuard, doorPhaseActionable, type DoorPhase } from './doorButton'
import { ToastStack } from './toastStack'
import { scoreChange } from './scoreChange'
import { t, tn, stopOffset, getLocale, setLocale, onLocaleChange, isLocale, LOCALES, LANGUAGE_HEADING, type MessageKey } from '../i18n'
import { tt, type TesterKey } from '../i18n/tester'
import { isTesterMode } from '../tester'
import { GFX } from '../game/gfxFlags'
import { HUD_WAKE_MS, accessoriesDimmed, nextRunning } from './hudCruise'
import { pauseHold, removeDialog, routeDriveKey } from './pauseHold'
import { markPressed, optionGroup } from './optionGroup'
import { readEnumPref, writePref } from '../storage'
import { FORCE_CANONICAL } from '../game/worldHash'
import { paintApproachPlate } from '../game/approachPlate'
import type { PassageSpeeds } from '../game/approachCard'
import { markStrip, outsideMetres, writeMark, type MarkNote } from './markNote'
import { lessonInvite } from './lessonInvite'
import { StationStamp } from './stationStamp'
import { boardingEntry, lessonRoute, printedDiamond } from './workingCard'
import { speedAngle, speedFace, watchAngles, watchFace } from './analogInstruments'
import { paintWideHud, wideHudActive } from './cabViewHud'
import { buildJukebox, type JukeboxSource } from './jukebox'
// The MIT licence of three.js, read from the package itself so the copyright
// line can never fall out of step with the version that is actually bundled.
// The licence asks for one thing — that the notice travels with every copy —
// and the minifier strips the `@license` banner from the vendor chunk, so
// until now no copy of this game carried it anywhere.
import THREE_LICENSE from '../../node_modules/three/LICENSE?raw'

export interface UICallbacks {
  onInstrumentsChange?: () => void
  onStart: (origin: number) => void
  onCheckStart: (view: CheckViewer) => void
  onCheckCancel: () => void
  instructor: () => boolean
  shouldAskInstructor: () => boolean
  onInstructor: (enabled: boolean) => void
  onPauseToggle: (paused: boolean) => void
  onTimeScaleChange: (pace: SkyPace | null) => void
  /** The player tapped a preset in the clock's time picker. */
  onTimeSet: (hour: number) => void
  /** The player tapped the door button (open or close — the game decides). */
  onDoorAction: () => void
  /** Season / weather chosen from the HUD pickers. */
  onSeasonSet: (season: Season) => void
  onWeatherSet: (weather: Weather) => void
  /** The AUTO chip in the weather section: fronts roll through on their own. */
  onWeatherAutoSet: () => void
  /** HUD mute switch. */
  onMuteToggle: (muted: boolean) => void
  onVoiceChange: () => void
  /** First time the player opens the Atmosphere panel — stops the discovery pulse for good. */
  onAtmoOpened: () => void
  /** How tight the timetable is. */
  onScheduleLevelSet: (level: ScheduleLevel) => void
  /** Which eye the player looks through: cab, outside, or standing on the platform. */
  onCameraSet: (mode: CameraMode) => void
  onCinemaMode: (mode: CinemaMode) => void
  onCinemaAction: () => void
  /** Picked a station from the «Go to a station» sheet. */
  onTeleport: (stationIndex: number) => void
  /** Frame-time recording: start/stop, hand over the log, throw it away. */
  onPerfToggle: () => void
  /** The automated probe: the game drives the whole diagnostic itself. Today it A/Bs the ring sectorisation; it used to hunt the per-station hitch, which is closed. */
  onProbeStart: () => void
  /** Worst-case 0.2.3 Nara↔Nishiki run, split by place and thermal half. */
  onGraphicsProbeStart: () => void
  /** Clear spring noon with the shadow pass on: Dōtonbori↔Beppu tunnel, Tokyo and Takayama, by place and thermal half. */
  onNoonProbeStart: () => void
  onPerfExport: () => string
  onPerfClear: () => void
  /** The tester's listening screen: play one station's jingle — or the legacy melody it replaces — once. Seconds until it ends; 0 if nothing could sound. */
  onJingleAudition: (stationId: string, source: JukeboxSource) => number
  /** …and cut whatever it is playing. */
  onJingleAuditionStop: () => void
}

export type { DoorPhase }

// Every label names what a press does NOW. 'boarding' used to read «EMBARQUE»,
// a state, because the button was dead until the transfer finished; it is live
// now (see doorPhaseActionable), and a live button that only names a state
// would hide the one decision the timetable is built on. The amber fill behind
// it still shows how far the boarding has got.
//
// The words themselves are `door.<phase>` in the catalogue: «PUERTAS», «▶
// ABRIR», «◀ FORZAR», «◀ CERRAR», «CERRANDO…» in the language they were
// first written in.
function doorLabel(phase: DoorPhase): string {
  return t(`door.${phase}`)
}

/**
 * The door button's spoken name. A fixed aria-label («Puertas») overrode the
 * visible text, so a screen reader heard the same word in all five phases and
 * never learned which move was on offer. Derived from the label itself — minus
 * the arrow glyphs, and lower-cased so a synthesiser does not spell out a short
 * capitalised word — so the two cannot drift apart.
 */
function doorSpokenLabel(phase: DoorPhase): string {
  const name = doorLabel('idle').toLowerCase()
  if (phase === 'idle') return name
  return `${name}: ${doorLabel(phase).replace(/[▶◀…]/g, '').trim().toLowerCase()}`
}

// ————————————————————————————————————————————————————————————————
// Text. Nothing a player reads is written in this file any more: static
// markup carries `data-i18n="key"` and `localize()` fills it in, and anything
// computed (a toast, a station name, the clock's caption) asks `t()` when it
// paints. That split is what makes the language switch live — `localize()`
// walks the same attributes again, and every computed field has a `paint*`
// method that redraws from the state it last saw. A switch happens with the
// game PAUSED (the selector lives in the pause menu and on the welcome
// screen), so "the next frame will fix it" is not available: nothing is drawn
// until the player resumes, and by then the menu has been showing two
// languages at once.
// ————————————————————————————————————————————————————————————————

/** The markup hooks. Keys are typed, so a misspelt one fails `tsc` here instead of rendering a blank button. */
const i18n = (key: MessageKey) => `data-i18n="${key}"`
const i18nAria = (key: MessageKey) => `data-i18n-aria="${key}"`
const i18nTitle = (key: MessageKey) => `data-i18n-title="${key}"`

/**
 * Fills every hooked element under `root` in the active language. Text goes
 * in as `textContent`, never as HTML: a catalogue entry is prose («Directora
 * creativa & ex-conductora…»), and prose must not be able to open a tag.
 */
function localize(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as MessageKey
    if (key === 'start.route') {
      el.textContent = lessonRoute(Number(el.dataset.origin), stationName)
    } else if (key === 'howto.service' || key === 'help.doors') {
      el.textContent = t(key, { seconds: OPEN_AUTO_SECONDS })
    } else {
      el.textContent = t(key)
    }
  })
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria as MessageKey))
  })
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle as MessageKey)
  })
}

/**
 * What a station is called on screen. In Japanese the HUD, the station sheet
 * and the toasts use the kanji (東京, 横浜…) — a Japanese reader does not look
 * for "Tokyo" in a list of stations. Everywhere else it is the romaji. The
 * platform camera's caption and everything painted in the 3D world keep their
 * own script regardless: those are objects in Japan, not interface.
 */
function stationName(station: StationDef): string {
  return getLocale() === 'ja' ? station.nameJa : station.nameEn
}

/** A «**Label:** sentence» bullet, as used by the welcome list and the controls reference. */
const helpLine = (label: MessageKey, body: MessageKey) => `<li><strong ${i18n(label)}></strong> <span ${i18n(body)}></span></li>`

/** One button per interface language, each written in its own language — the only way a lost reader can find theirs. */
function languageButtons(): string {
  return LOCALES.map((l) => `<button data-locale="${l.id}" lang="${l.id}" aria-pressed="false">${l.name}</button>`).join('')
}

/**
 * «v0.2.3 · 537065f». The commit is how a tester certifies WHICH build a
 * phone was serving, so it stays wherever testers look; a store build shows
 * the version alone, which is the number the store itself prints, and a build
 * made without git (`desconocido`, see vite.config.ts) does not print its own
 * fallback at the player.
 */
function buildStamp(): string {
  const version = `v${__APP_VERSION__}`
  if (import.meta.env.VITE_STORE_BUILD === '1' || __APP_COMMIT__ === 'desconocido') return version
  return `${version} · ${__APP_COMMIT__}`
}

if (import.meta.env.DEV && isTesterMode()) void import('./tester.css')

/**
 * The keys that drive the train: lever, emergency brake, doors, and the
 * recording toggle. Controls.ts and Game.ts each listen for their own on
 * `window`; they are listed here so ONE place can fence them off (onModalKey).
 */
// Leave the recording key to the browser outside the dev tools.
const TESTER_KEYS = import.meta.env.DEV && isTesterMode() ? ['KeyP'] : []
const DRIVE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyN', 'Space', 'KeyD', ...TESTER_KEYS])
/** Of those, the ones that act once per press — held down, auto-repeat would act again. */
const ONE_SHOT_KEYS = new Set(['KeyD', ...TESTER_KEYS])

/** A toast line fades for this long before it is taken out of the DOM (matches .toast-line's transition). */
const TOAST_FADE_MS = 250

/**
 * Is there a touch pointer at all? `any-pointer`, NOT `pointer`: the latter
 * reports only the PRIMARY pointer, so an iPad with a trackpad or a Surface
 * with a mouse answers "fine" and would get a keyboard-led welcome despite
 * being touch devices. What we agreed for hybrids is to lead with the finger,
 * because that is the input everyone there is holding — and `any-pointer:
 * coarse` is the question that actually asks that.
 *
 * Two things this deliberately does NOT claim. It is not a keyboard test: a
 * fine pointer proves a mouse, never a keyboard, which is exactly why the
 * shortcuts live unconditionally in the pause menu and the welcome screen
 * only decides whether to LEAD with them. And it is not a one-time snapshot —
 * see the `change` listener in the constructor: plugging a trackpad in or out
 * re-renders the list instead of waiting for a reload.
 */
const touchQuery = window.matchMedia?.('(any-pointer: coarse)') ?? null

/** Presets offered when tapping the HUD clock. */
const TIME_PRESETS: { icon: string; key: MessageKey; hour: number }[] = [
  { icon: '🌅', key: 'time.sunrise', hour: 6.2 },
  { icon: '🌤️', key: 'phase.morning', hour: 7.5 },
  { icon: '☀️', key: 'time.midday', hour: 12.5 },
  { icon: '🌇', key: 'time.sunset', hour: 17.6 },
  { icon: '🌆', key: 'time.dusk', hour: 19 },
  { icon: '🌙', key: 'time.night', hour: 22 },
]

const INSTRUMENTS_KEY = 'yamanote-instruments-v1'
const INSTRUMENTS = ['analog', 'full'] as const

export class UI {
  private readonly instrumentChoice = GFX.analog && GFX.hudLandscape &&
    GFX.frame !== 'legacy' && !FORCE_CANONICAL
  private instruments: typeof INSTRUMENTS[number] = this.instrumentChoice ? readEnumPref(INSTRUMENTS_KEY, INSTRUMENTS, 'analog') : 'full'
  get analog() { return this.instruments === 'analog' }
  private hourHand!: SVGPathElement
  private minuteHand!: SVGPathElement
  private speedHand!: SVGPathElement
  private speedReference!: SVGPathElement
  private markedSpeed: number | null = null
  private skyLabel = ''
  private lookingAway = false
  private approachCard!: HTMLSpanElement
  private dwellCard!: HTMLSpanElement
  private readonly stationStamp: StationStamp
  private dwellGrade: StopResult['grade'] = 'ok'
  private reviewing = false
  private dwellError: number | null = null
  private dwellSpeeds: PassageSpeeds | null = null
  private cardSpeed: number | null = null
  private cardNote: MarkNote | null = null
  private cardSide: 'left' | 'right' = 'left'
  private outsideNote: number | null = null
  private outsideReference: number | null = null
  private hud: HTMLDivElement
  private startOverlay: HTMLDivElement
  private departure = departureIndex(window.location.search)
  private menuOverlay: HTMLDivElement
  private atmoOverlay: HTMLDivElement
  private teleportOverlay?: HTMLDivElement
  private toastEl: HTMLDivElement
  /** What is on the toast rail right now, and the DOM line mirroring each entry. */
  private toasts = new ToastStack()
  private toastLineEls = new Map<number, HTMLDivElement>()
  private toastTimer = 0
  private probeProgressEl?: HTMLDivElement
  private menuOpen = false
  private atmoOpen = false
  private fixedHour = false
  private teleportOpen = false
  private paused = false
  // Keep the DEV literal at each use so Vite drops the tools in both player builds.
  private readonly tester = import.meta.env.DEV && isTesterMode()
  /**
   * Open dialogs, innermost LAST — a stack, because they nest: Credits opens
   * on top of the pause menu. A single slot meant closing Credits left the
   * still-visible menu unregistered, so Escape and the Tab trap went dead
   * until you dismissed it with the mouse.
   */
  private modalStack: { el: HTMLElement; close: () => void; returnFocus: HTMLElement | null }[] = []
  /** Presses that went to the train before a dialog took focus. */
  private keysToTrain = new Set<string>()
  private atmoChip!: HTMLButtonElement
  private atmoGlyphEl!: HTMLSpanElement
  /** Tester tools only — absent from the DOM (and undefined here) for a player. */
  private perfChip?: HTMLDivElement
  private camChip!: HTMLButtonElement
  private cinemaChip!: HTMLButtonElement
  private cinemaDistance!: HTMLElement
  private cinemaState: CinemaState = 'idle'
  private lastCinemaMetres = -1
  private muteChip!: HTMLButtonElement
  private railChip!: HTMLDivElement
  private srAnnouncer!: HTMLDivElement
  private lastRailText = ''
  private railDetailSeconds = 0
  private cctvEl!: HTMLDivElement
  private lastCctvStation = ''
  private occFill!: HTMLDivElement
  private occLabel!: HTMLElement
  private occCount!: HTMLElement
  private cameraMode: CameraMode = 'cab'
  /** The cab view Game last reported as EFFECTIVE (setEffectiveCabView); null = none since the last change of view or camera. */
  private effectiveCabView: CabView | null = null
  /** Tester tools only, like perfChip. */
  private perfMenuBtn?: HTMLButtonElement
  private perfHeadlineEl?: HTMLParagraphElement
  private perfActionsEl?: HTMLDivElement
  private delayChip!: HTMLDivElement
  private delayValueEl!: HTMLSpanElement
  private lastFpsText = ''
  private lastAtmoWinter: boolean | null = null

  // ——— What each computed text was last painted FROM ———
  // The values, not the strings: a language switch has to redraw every one of
  // these from scratch, and a cached string in the old language can only say
  // "nothing changed". Comparing the value is also cheaper per frame — a
  // number or a key against the last one, with nothing formatted or allocated
  // until it actually differs.
  /** Whole seconds on the delay chip, and which side of on-time they fall. NaN = not painted yet. */
  private lastDelayWhole = NaN
  private lastDelaySign = 0
  private lastDelaySeconds = 0
  /** Rounded head count on the occupancy chip. */
  private lastOnboard = -1
  /** The stretch of the day under the clock. Starts on the hour the game opens at. */
  private lastPhase: DayPhase = 'morning'
  /** The minute (h·60 + m) on the clock and on the station camera's timecode, and its text; −1 = not painted yet. */
  private lastClockMinute = -1
  private lastCctvMinute = -1
  private clockStamp = ''
  /** Which rain/snow phase the Atmosphere sheet names; `undefined` = not painted yet, `null` = nothing falling. */
  private lastRainKey: MessageKey | null | undefined = undefined
  private atmo: { season: Season; weather: Weather; hour: number } | null = null
  private rail: { cond: 'dry' | 'wet' | 'snow'; advisoryKmh: number } = { cond: 'dry', advisoryKmh: 0 }
  private muted = false
  private best = 0
  private streak = 0

  private clockEl!: HTMLSpanElement
  private phaseEl!: HTMLSpanElement
  private speedEl!: HTMLSpanElement
  private notchEl!: HTMLSpanElement
  private stationNowEl!: HTMLSpanElement
  private stationNextEl!: HTMLSpanElement
  private stationNowCodeEl!: HTMLSpanElement
  private stationNextCodeEl!: HTMLSpanElement
  private segmentFillEl!: HTMLDivElement
  private segmentTrainEl!: HTMLDivElement
  private lineDiagram!: HTMLDivElement
  private stationDots: HTMLDivElement[] = []
  private doorBtn!: HTMLButtonElement
  private doorBtnLabel!: HTMLSpanElement
  private doorBtnProgress!: HTMLSpanElement
  /** Null until the first update applies a phase, so the initial paint isn't skipped. */
  private lastDoorPhase: DoorPhase | null = null
  private doorTapGuard = new DoorTapGuard()

  /** One guard across the HUD, desk and D key. A second tap must never
   * cut boarding short even if the player switches between controls. */
  pressDoorButton() {
    if (this.doorTapGuard.press(this.lastDoorPhase, performance.now())) this.cb.onDoorAction()
  }
  private scoreValueEl!: HTMLSpanElement
  private scoreBestEl!: HTMLElement
  private lastNotchLabel = 'N'
  // Last value written to each per-frame HUD field. -1 / '' mean "nothing
  // painted yet", so the first frame always draws.
  private lastSpeedText = ''
  private lastCurrentIdx = -1
  private lastTargetIdx = -1
  private lastSegmentPct = -1
  private lastDoorWidth = ''
  // ——— Landscape HUD while running (WP-2H, see hudCruise.ts) ———
  /** Last answer of nextRunning(), as applied to the HUD's `hud-moving` class. */
  private running = false
  /** Last answer of accessoriesDimmed(), as applied to `hud-dim`. */
  private dimmed = false
  /** performance.now() until which a tap keeps the accessories awake. */
  private wakeUntil = 0
  /** Hint cards on screen — the first-run teaching. The HUD does not dim under one. */
  private hintsUp = 0
  /** An automated probe is running: its laps must look the same every time. */
  private probing = false
  private howtoEl: HTMLUListElement | null = null
  private mount: HTMLElement
  private cb: UICallbacks

  constructor(mount: HTMLElement, cb: UICallbacks) {
    this.mount = mount
    this.cb = cb
    this.stationStamp = new StationStamp(mount)
    this.hud = document.createElement('div')
    this.hud.className = 'hud'
    // The landscape phone layout (last block of style.css) hangs off this
    // class, so `?hud=legacy` brings back the 0.2.3 HUD in one switch.
    if (GFX.hudLandscape) document.documentElement.classList.add('hud-rc')
    document.documentElement.classList.toggle('analog-drive', this.analog)
    if (GFX.hudBlurLegacy) document.documentElement.classList.add('hud-blur-legacy')
    // The wide cab view lays the HUD out around the desk it shows (style.css,
    // "Wide cab view"; cabViewHud.ts says when). Kept in step with Pause →
    // Cab view by the same event the lens listens to — and registered HERE,
    // before Game adds its own listener, so the lens is re-solved against the
    // HUD it will sit under. A change of camera repaints it in
    // setCameraMode, which Game calls before it re-solves the lens. Either
    // change voids Game's last report of the view in force (a fallback to
    // the classic lens was about the old view): Game reports afresh after
    // its re-solve (setEffectiveCabView).
    this.paintWideHud()
    window.addEventListener(CAB_VIEW_EVENT, () => this.setEffectiveCabView(null))
    // The platform camera's RC filter (style.css, station camera block).
    if (GFX.cctvLegacy) document.documentElement.classList.add('cctv-legacy')
    // 'low' is the lite variant: no backdrop blur at all, moving or not.
    if (getQuality() === 'low' && !GFX.hudBlurLegacy) this.hud.classList.add('hud-noblur')
    this.buildHud()
    // Any touch on the HUD brings the dimmed chips back for a moment — they
    // are still live while dim, and a tap is the player looking for one.
    this.hud.addEventListener('pointerdown', () => {
      this.wakeUntil = performance.now() + HUD_WAKE_MS
    }, { passive: true })
    mount.appendChild(this.hud)

    // The probe banner must precede the toast rail for the sibling selector.
    if (import.meta.env.DEV && this.tester) {
      this.probeProgressEl = document.createElement('div')
      this.probeProgressEl.className = 'probe-progress'
      this.probeProgressEl.setAttribute('role', 'status')
      mount.appendChild(this.probeProgressEl)
    }

    this.toastEl = document.createElement('div')
    this.toastEl.className = 'toast'
    mount.appendChild(this.toastEl)

    this.startOverlay = this.buildStartOverlay()
    mount.appendChild(this.startOverlay)

    this.menuOverlay = this.buildMenuOverlay()
    mount.appendChild(this.menuOverlay)

    this.atmoOverlay = this.buildAtmoOverlay()
    mount.appendChild(this.atmoOverlay)

    this.teleportOverlay = this.buildTeleportOverlay()
    if (this.teleportOverlay) mount.appendChild(this.teleportOverlay)

    // The welcome screen is a dialog too. Unregistered, Tab walked the six HUD
    // buttons hidden behind it before reaching «Subir a la cabina», and the
    // driving keys worked a train nobody had boarded. Escape has nothing to
    // dismiss here — boarding is the only way out, and it must be a real
    // gesture because it unlocks the audio — and focus is left where it is, so
    // a touch screen does not open with a focus ring on the button.
    this.setModalOpen(this.startOverlay, true, () => {}, false)
    if (new URLSearchParams(location.search).get('ridecheck') === '1') {
      // Only offer the tour. Audio and motion wait for a real tap.
      const url = new URL(location.href)
      url.searchParams.delete('ridecheck')
      try { history.replaceState(history.state, '', url) } catch { /* embedded web view */ }
      this.showRideCheck()
    }

    // One listener for every dialog: Escape dismisses, Tab cannot walk out
    // behind the card. Registered in CAPTURE so it wins before the driving
    // keys — Escape must never reach the train.
    window.addEventListener('keydown', (e) => this.onModalKey(e), true)
    // A focused <button> answers Space on the RELEASE: a press that went to
    // the train before a dialog opened must not also press its button.
    window.addEventListener(
      'keyup',
      (e) => {
        if (this.keysToTrain.delete(e.code)) e.preventDefault()
      },
      true,
    )

    // Pointer capabilities are not a constant: attaching or removing a
    // trackpad flips them mid-session. Read once, the welcome screen would go
    // on describing hardware that is no longer there until a reload.
    touchQuery?.addEventListener('change', () => this.renderHowto())

    this.bindLanguageSwitch()
    onLocaleChange(() => this.refreshLocale())
  }

  /** Both selectors — the row in the pause menu and the quiet one on the welcome card — are the same buttons. */
  private bindLanguageSwitch() {
    this.mount.querySelectorAll<HTMLButtonElement>('[data-locale]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.locale
        // Even when it is already the active one: that tap turns the
        // browser's guess into the player's choice (setLocale persists it).
        if (isLocale(id)) setLocale(id)
      })
    })
    this.paintLanguage()
  }

  private paintPassport() {
    this.mount.querySelectorAll('.passport-label').forEach((el) => { el.textContent = passportLabel() })
  }

  private paintLanguage() {
    this.paintPassport()
    const active = getLocale()
    this.mount.querySelectorAll<HTMLButtonElement>('[data-locale]').forEach((btn) => {
      const on = btn.dataset.locale === active
      btn.classList.toggle('active', on)
      btn.setAttribute('aria-pressed', String(on))
    })
  }

  /**
   * The language changed: redraw every word on screen, now.
   *
   * Not "mark dirty and let the frame loop catch up" — there is no frame
   * loop. The switch is made from the pause menu or the welcome screen, and
   * in both the render loop is stopped, so nothing per-frame runs again until
   * the player resumes. Static markup is re-read from its `data-i18n` hooks;
   * every computed field repaints from the value it last showed.
   */
  private refreshLocale() {
    localize(this.mount)
    this.paintCoachButton()
    this.paintDeparture(this.startOverlay)
    this.renderHowto()
    this.paintStations()
    this.paintDoor()
    this.paintCamera()
    this.paintCinema()
    this.paintMute()
    this.paintOccupancy()
    this.paintBest()
    this.paintPhase()
    this.paintDelay()
    this.setApproachCard(this.cardSpeed, this.cardNote, this.cardSide)
    if (this.dwellError !== null) this.writeDwellOffset(this.dwellError)
    if (this.menuOpen) this.paintServiceLog()
    this.paintPerfTools(this.mount)
    // The rail chip and the Atmosphere sheet rebuild their own sentences, so
    // forget what they last compared against and run them again.
    this.lastRailText = ''
    this.setRailCondition(this.rail.cond, this.rail.advisoryKmh)
    this.lastAtmoWinter = null
    this.lastRainKey = undefined
    if (this.atmo) this.setAtmo(this.atmo.season, this.atmo.weather, this.atmo.hour)
    this.paintLanguage()
  }

  /**
   * Keyboard contract for the overlays. Without this a dialog was a visual
   * trap only: the panel covered the screen while Tab kept cycling the HUD
   * buttons underneath it, and there was no way out except the mouse.
   */
  private onModalKey(e: KeyboardEvent) {
    // Only the innermost dialog listens; the ones underneath wait their turn.
    const modal = this.modalStack[this.modalStack.length - 1]
    // Arrow keys do not reach the grid itself. Handle them inside the
    // modal fence, using the current layout even after a screen rotation.
    if (modal?.el.classList.contains('origin-overlay') && !e.ctrlKey && !e.metaKey && !e.altKey &&
        e.target instanceof HTMLButtonElement && e.target.hasAttribute('data-origin') && modal.el.contains(e.target)) {
      const rows = [...modal.el.querySelectorAll<HTMLButtonElement>('button[data-origin]')]
      const columns = rows.findIndex(button => button.offsetTop !== rows[0].offsetTop)
      const next = departureFocus(Number(e.target.dataset.origin), columns < 1 ? rows.length : columns, e.key)
      if (next !== null) {
        e.preventDefault()
        e.stopPropagation()
        rows[next].focus({ preventScroll: true })
        rows[next].scrollIntoView({ block: 'nearest' })
        return
      }
    }
    // The driving keys are fenced off HERE, once, for both listeners that act
    // on them (the lever in Controls, doors and recording in Game): this runs
    // in the capture phase, ahead of either. Four presses are not driving —
    //  · any press while a dialog is open. Behind the pause menu the arrows
    //    still moved the lever, D still worked the doors, and Space braked
    //    instead of pressing the focused button (the lever's preventDefault
    //    cancelled the activation);
    //  · any press with a modifier held: Cmd/Ctrl+P belongs to the browser;
    //  · the auto-repeat of a one-shot key: holding D opened the doors and,
    //    half a second later, shut them on the whole platform;
    //  · a second D right behind the one that opened the doors — the
    //    keyboard's double tap, held to the same guard as the button's.
    // Behind a dialog that holds the game, propagation stops but the default
    // does NOT, so the key still does whatever the browser or the focused
    // control meant by it.
    if (DRIVE_KEYS.has(e.code)) {
      const top = modal ? 'holding' : 'none'
      const route = routeDriveKey(top, e.ctrlKey || e.metaKey || e.altKey, e.repeat && ONE_SHOT_KEYS.has(e.code))
      if (route.toTrain && e.code === 'Space') this.keysToTrain.add(e.code)
      else if (!e.repeat) this.keysToTrain.delete(e.code)
      if (modal && e.repeat && this.keysToTrain.has(e.code)) e.preventDefault()
      if (!route.toTrain || (e.code === 'KeyD' && !this.doorTapGuard.press(this.lastDoorPhase, performance.now()))) e.stopPropagation()
    }
    if (!modal) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      modal.close()
      return
    }
    if (e.key !== 'Tab') return
    const focusable = [...modal.el.querySelectorAll<HTMLElement>('button, summary, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
      (n) => !n.hasAttribute('disabled') && n.offsetParent !== null,
    )
    if (!focusable.length) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const active = document.activeElement as HTMLElement | null
    // Wrap at both ends, and catch the case where focus escaped the card
    // entirely (it starts on <body> the first time a dialog opens).
    if (e.shiftKey && (active === first || !modal.el.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || !modal.el.contains(active))) {
      e.preventDefault()
      first.focus()
    }
  }

  /** Pushes/pops a dialog on the stack and hands focus over and back. `focus: false` registers it without moving focus. */
  private setModalOpen(el: HTMLElement, open: boolean, close: () => void, focus = true) {
    const at = this.modalStack.findIndex((m) => m.el === el)
    if (open) {
      if (at !== -1) return // already open — don't stack it on itself
      this.modalStack.push({ el, close, returnFocus: document.activeElement as HTMLElement | null })
      if (focus) el.querySelector<HTMLElement>('button, summary, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')?.focus()
    } else if (at !== -1) {
      // Back to whatever opened it — for a nested dialog that is a control
      // inside its parent, so focus lands back in the dialog underneath.
      // Losing focus to <body> strands a keyboard or switch-control user at
      // the top of the document. Closed from under another dialog (see
      // openPauseMenu), focus stays in the one above.
      removeDialog(this.modalStack, at, (box, node) => box.contains(node))?.focus()
    }
  }

  private buildHud() {
    this.hud.innerHTML = `
      <div class="hud-top">
        <button class="hud-menu-btn" ${i18nAria('hud.menu')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <button class="hud-clock" aria-label="${t('hud.atmo')}" aria-haspopup="dialog" aria-expanded="false">
          ${watchFace()}
          <span class="hud-clock-row">
            <span class="hud-clock-time">07:30</span>
            <span class="hud-clock-atmo" aria-hidden="true">🌸☀️</span>
          </span>
          <span class="hud-clock-phase"></span>
        </button>
        <div class="hud-stations">
          <div class="hud-stations-row">
            <div class="hud-station-now">
              <small ${i18n('hud.station.now')}></small>
              <span class="hud-station-row"><span class="tl-badge hud-station-now-code">JL01</span><span class="hud-station-now-name"></span></span>
            </div>
            <div class="hud-station-next">
              <small ${i18n('hud.station.next')}></small>
              <span class="hud-station-row"><span class="tl-badge hud-station-next-code">JL02</span><span class="hud-station-next-name"></span></span>
              <span class="approach-card" role="img" hidden>
                <canvas width="128" height="96" aria-hidden="true"></canvas>
                <span class="printed-speed"><span ${i18n('hud.passAt')}></span><span><b></b> km/h</span></span>
                ${markStrip}
                <span class="final-board" hidden><span></span><strong></strong></span>
                <span class="printed-stop">${printedDiamond}<span ${i18n('hud.lineUp')}></span></span>
              </span>
              <span class="dwell-card" hidden>
                <span class="dwell-result" role="status" aria-atomic="true">
                  <b class="dwell-grade"></b>
                  <b class="dwell-offset"></b>
                </span>
                <span class="dwell-passage" role="img" hidden>
                  <span class="dwell-plate">100 m</span>
                  <span><span ${i18n('hud.passActual')}></span> <b class="dwell-actual"></b></span>
                  <span><span ${i18n('hud.passSuggested')}></span> <b class="dwell-suggested"></b></span>
                  <span class="dwell-unit">km/h</span>
                </span>
                <span class="dwell-count"></span><span class="dwell-clock"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6"/><path d="M8 3v5l3 2"/></svg><span class="dwell-delay"></span></span>
              </span>
            </div>
          </div>
          <div class="segment-progress">
            <div class="segment-progress-fill"></div>
            <div class="segment-progress-train">🚃</div>
          </div>
        </div>
        <!-- Children of the row so a phone held sideways can fold them INTO
             it (style.css, landscape block); everywhere else they keep their
             old place under it, offset from the row instead of the screen. -->
        <div class="line-diagram"></div>
        <div class="delay-chip on-time"><small ${i18n('hud.timetable')}></small><span class="delay-value"></span></div>
      </div>
      <div class="hud-bottom">
        <button class="door-btn">
          <span class="door-btn-progress"></span>
          <span class="door-btn-label"></span>
        </button>
        <div class="speed-gauge">
          ${speedFace()}
          <span class="speed-value">0</span>
          <span class="speed-unit">km/h</span>
        </div>
        <div class="notch-readout">N</div>
      </div>
      <div class="cctv hidden" aria-hidden="true">
        <span class="cctv-noise"></span>
        <span class="cctv-corner tl"></span><span class="cctv-corner tr"></span>
        <div class="cctv-banner">
          <span class="cctv-rec"><i></i>REC</span>
          <span>CAM 01 · <b class="cctv-station">—</b></span>
          <span class="cctv-time">--:--</span>
        </div>
      </div>
      <button class="cam-chip">
        <span class="cam-icon"></span><span class="cam-label"></span>
      </button>
      <button class="mute-chip" aria-pressed="false"></button>
      <button class="cinema-chip" type="button" aria-labelledby="cinema-label" aria-describedby="cinema-distance" hidden>
        <span class="cinema-icon"></span>
        <span><span id="cinema-label"></span><span id="cinema-distance"></span></span>
      </button>
      <div class="rail-chip hidden" role="img"><span class="rail-icon">☔</span><span class="rail-text"></span></div>
      <!-- Keep the classic landscape framing reference. See framing.ts. -->
      <div class="hud-subtitles"></div>
      <div class="sr-announcer" role="status" aria-live="polite"></div>
      ${import.meta.env.DEV && this.tester ? '<div class="perf-chip hidden"><span class="perf-dot"></span><span class="perf-fps">--</span><small>fps</small></div>' : ''}
      <div class="hud-left-stack">
        <div class="occupancy-chip">
          <div class="occupancy-bar"><div class="occupancy-fill"></div></div>
          <small class="occupancy-label"></small>
          <span class="occ-compact" aria-hidden="true">${railIcon('passenger')}<b></b></span>
        </div>
        <div class="score-chip">
          <span class="score-value">0</span>
          <small class="score-best"></small>
        </div>
      </div>
    `
    this.clockEl = this.hud.querySelector('.hud-clock-time')!
    this.hourHand = this.hud.querySelector('.watch-hour')!
    this.minuteHand = this.hud.querySelector('.watch-minute')!
    this.speedHand = this.hud.querySelector('.speed-hand')!
    this.speedReference = this.hud.querySelector('.speed-reference')!
    this.phaseEl = this.hud.querySelector('.hud-clock-phase')!
    this.speedEl = this.hud.querySelector('.speed-value')!
    this.notchEl = this.hud.querySelector('.notch-readout')!
    this.stationNowEl = this.hud.querySelector('.hud-station-now-name')!
    this.stationNextEl = this.hud.querySelector('.hud-station-next-name')!
    this.stationNowCodeEl = this.hud.querySelector('.hud-station-now-code')!
    this.stationNextCodeEl = this.hud.querySelector('.hud-station-next-code')!
    this.approachCard = this.hud.querySelector('.approach-card')!
    const plate = this.approachCard.querySelector('canvas')!.getContext('2d')
    if (plate) paintApproachPlate(plate, 100)
    this.dwellCard = this.hud.querySelector('.dwell-card')!
    this.segmentFillEl = this.hud.querySelector('.segment-progress-fill')!
    this.delayChip = this.hud.querySelector('.delay-chip')!
    this.delayValueEl = this.hud.querySelector('.delay-value')!
    this.segmentTrainEl = this.hud.querySelector('.segment-progress-train')!
    this.doorBtn = this.hud.querySelector('.door-btn')!
    this.doorBtnLabel = this.hud.querySelector('.door-btn-label')!
    this.doorBtnProgress = this.hud.querySelector('.door-btn-progress')!
    this.doorBtn.addEventListener('click', () => this.pressDoorButton())
    this.scoreValueEl = this.hud.querySelector('.score-value')!
    this.scoreBestEl = this.hud.querySelector('.score-best')!
    this.lineDiagram = this.hud.querySelector('.line-diagram')!
    if (import.meta.env.DEV && this.tester) this.perfChip = this.hud.querySelector<HTMLDivElement>('.perf-chip') ?? undefined
    this.camChip = this.hud.querySelector('.cam-chip')!
    this.cinemaChip = this.hud.querySelector('.cinema-chip')!
    this.cinemaDistance = this.cinemaChip.querySelector('#cinema-distance')!
    this.cinemaChip.addEventListener('click', () => {
      if (this.cinemaState !== 'idle') this.cb.onCinemaAction()
    })
    this.muteChip = this.hud.querySelector('.mute-chip')!
    this.railChip = this.hud.querySelector('.rail-chip')!
    this.srAnnouncer = this.hud.querySelector('.sr-announcer')!
    this.muteChip.addEventListener('click', () => {
      const muted = this.muteChip.getAttribute('aria-pressed') !== 'true'
      this.setMuted(muted)
      this.cb.onMuteToggle(muted)
    })
    this.cctvEl = this.hud.querySelector('.cctv')!
    this.occFill = this.hud.querySelector('.occupancy-fill')!
    this.occLabel = this.hud.querySelector('.occupancy-label')!
    this.occCount = this.hud.querySelector('.occ-compact b')!
    // One tap cycles: the three views are few enough that a picker would be
    // more taps than just stepping through them.
    this.camChip.addEventListener('click', () => {
      const i = CAMERA_MODES.findIndex((m) => m.id === this.cameraMode)
      this.cb.onCameraSet(CAMERA_MODES[(i + 1) % CAMERA_MODES.length].id)
    })

    for (let i = 0; i < STATIONS.length; i++) {
      const dot = document.createElement('div')
      dot.className = 'line-dot'
      this.lineDiagram.appendChild(dot)
      this.stationDots.push(dot)
    }

    this.hud.querySelector('.hud-menu-btn')!.addEventListener('click', () => this.toggleMenu())
    this.atmoChip = this.hud.querySelector('.hud-clock')!
    this.atmoGlyphEl = this.hud.querySelector('.hud-clock-atmo')!
    this.atmoChip.addEventListener('click', () => this.toggleAtmo())

    // First paint of everything the template left empty. The HUD shows
    // as the welcome screen fades out, so it has to read right before
    // the game has pushed a single value into it.
    localize(this.hud)
    this.paintStations()
    this.paintDoor()
    this.paintCamera()
    this.paintMute()
    this.paintOccupancy()
    this.paintBest()
    this.paintPhase()
    this.paintDelay()
  }

  // ——— Repaints: each draws one computed text from the state it last saw. ———
  // Called from the setter that owns the value AND from refreshLocale(), so
  // there is exactly one place that knows how each sentence is built.

  /**
   * Every place a station is named: the two pills, the thirty dots' tooltips
   * and the rows of the sheet (which does not exist yet the first time this
   * runs, hence the `?.`). Before the game has reported a position the pills
   * show the first hop, which is where every run starts.
   */
  private paintStations() {
    const current = this.lastCurrentIdx < 0 ? 0 : this.lastCurrentIdx
    const target = this.lastTargetIdx < 0 ? 1 : this.lastTargetIdx
    this.stationNowEl.textContent = stationName(STATIONS[current])
    this.stationNextEl.textContent = stationName(STATIONS[target])
    for (let i = 0; i < STATIONS.length; i++) this.stationDots[i].title = stationName(STATIONS[i])
    if (import.meta.env.DEV && this.tester) {
      this.teleportOverlay?.querySelectorAll<HTMLElement>('[data-tp]').forEach((btn) => {
        btn.querySelector('.tp-name')!.textContent = stationName(STATIONS[Number(btn.dataset.tp)])
      })
    }
  }

  private paintDoor() {
    const phase = this.lastDoorPhase ?? 'idle'
    this.doorBtnLabel.textContent = doorLabel(phase)
    this.doorBtn.setAttribute('aria-label', doorSpokenLabel(phase))
  }

  private paintWideHud(): boolean {
    return paintWideHud(document.documentElement, wideHudActive(getCabView(), this.cameraMode, GFX.frame === 'legacy', this.effectiveCabView))
  }

  /**
   * The cab view the lens EFFECTIVELY gives (`Framing.view`), for Game to
   * report after it solves the framing. When the wide solver finds no lens at
   * this size Game falls back to the classic one, and the HUD must follow it
   * — the wide layout around a classic lens moved the chips for nothing.
   * `null` forgets the report and lays the HUD out for the view asked for
   * (what Game measures first). Only takes the wide layout away, never grants
   * it (cabViewHud.ts). Returns true when the layout changed, i.e. the HUD's
   * rects Game just read are stale. A class toggle, no per-frame work: Game
   * calls it on a re-solve only.
   */
  setEffectiveCabView(view: CabView | null): boolean {
    this.effectiveCabView = view
    return this.paintWideHud()
  }

  private paintCamera() {
    const view = t(`camera.${this.cameraMode}`)
    ;(this.camChip.querySelector('.cam-icon') as HTMLElement).innerHTML = railIcon(this.cameraMode)
    ;(this.camChip.querySelector('.cam-label') as HTMLElement).textContent = view
    this.camChip.setAttribute('aria-label', t('hud.camera', { view }))
  }

  private paintMute() {
    this.muteChip.innerHTML = railIcon(this.muted ? 'muted' : 'sound')
    this.muteChip.setAttribute('aria-pressed', String(this.muted))
    this.muteChip.setAttribute('aria-label', t(this.muted ? 'hud.unmute' : 'hud.mute'))
    this.muteChip.classList.toggle('muted', this.muted)
  }

  private paintOccupancy() {
    const n = Math.max(0, this.lastOnboard)
    this.occLabel.textContent = t('hud.onboard', { n })
    this.dwellCard.querySelector('.dwell-count')!.textContent = this.occLabel.textContent
    this.occCount.textContent = String(n)
  }

  private paintBest() {
    this.scoreBestEl.textContent = t('hud.best', { n: this.best }) + (this.streak >= 2 ? ` · 🔥x${this.streak}` : '')
  }

  private paintPhase() {
    this.phaseEl.textContent = t(`phase.${this.lastPhase}`)
  }

  private paintDelay() {
    this.delayValueEl.textContent = Schedule.format(this.lastDelaySeconds)
    const delay = this.dwellCard.querySelector('.dwell-delay')!
    delay.textContent = this.delayValueEl.textContent
    delay.setAttribute('aria-label', t('hud.timetable') + ' ' + delay.textContent)
  }

  /** Write once when the driver opens the book, never on a frame tick. */
  private paintServiceLog() {
    if (!this.analog) return
    const log = this.menuOverlay.querySelector('.service-log')!
    log.replaceChildren(...[
      this.clockStamp,
      this.stationNextEl.textContent,
      `${t('hud.timetable')} ${Schedule.format(this.lastDelaySeconds)}`,
      t('hud.onboard', { n: Math.max(0, this.lastOnboard) }),
      t('hud.score', { n: Number(this.scoreValueEl.textContent) }),
      t('hud.best', { n: this.best }),
    ].map(label => {
      const field = document.createElement('span')
      field.textContent = label
      return field
    }))
  }

  /** One short sheet, with the frozen scene still visible behind it. */
  private buildAtmoOverlay(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'overlay atmo-overlay hidden'
    el.innerHTML = `
      <div class="overlay-card atmo-card" role="dialog" aria-modal="true" ${i18nAria('atmo.title')}>
        <div class="atmo-header">
          <div><h2 ${i18n('atmo.title')}></h2><span ${i18n('atmo.hint')}></span></div>
          <button class="btn-close" ${i18n('atmo.done')}></button>
        </div>
        <div class="atmo-nav" role="group" ${i18nAria('atmo.title')}>
          ${(['time', 'season', 'weather'] as const).map((id, i) => `<button data-atmo-tab="${id}" class="${i ? '' : 'active'}" aria-pressed="${!i}" aria-controls="atmo-${id}" ${i18n(`atmo.${id}`)}></button>`).join('')}
        </div>
        <div class="atmo-sections">
          <section class="atmo-section" id="atmo-time">
            <h3 id="atmo-opt-time" ${i18n('atmo.time')}></h3>
            <div class="atmo-grid atmo-grid-time" role="group" aria-labelledby="atmo-opt-time">
              ${TIME_PRESETS.map((p) => `<button data-hour="${p.hour}" aria-pressed="false"><span aria-hidden="true">${p.icon}</span><span ${i18n(p.key)}></span></button>`).join('')}
            </div>
            <div class="atmo-pin">
              <strong class="atmo-reading"></strong>
              <button data-sky-pin aria-pressed="false"></button>
            </div>
            <details class="atmo-speed">
              <summary ${i18n('atmo.speed')}></summary>
            ${optionGroup({
              id: 'menu-opt-timescale',
              block: 'time-scale-row',
              titleClass: '',
              titleAttrs: i18n('menu.timeScale'),
              row: 'time-scale-buttons',
              buttons: `
                <button data-scale="0.3" class="active" aria-pressed="true" ${i18n('menu.timeScale.slow')}></button>
                <button data-scale="1" aria-pressed="false" ${i18n('menu.timeScale.normal')}></button>
                <button data-scale="4" aria-pressed="false" ${i18n('menu.timeScale.fast')}></button>`,
            })}
            </details>
          </section>
          <section class="atmo-section" id="atmo-season" hidden>
            <h3 id="atmo-opt-season" ${i18n('atmo.season')}></h3>
            <div class="atmo-grid" role="group" aria-labelledby="atmo-opt-season">
              ${SEASONS.map((s) => `<button data-season="${s.id}" aria-pressed="false"><span class="atmo-icon">${s.icon}</span><span ${i18n(`season.${s.id}`)}></span></button>`).join('')}
            </div>
          </section>
          <section class="atmo-section" id="atmo-weather" hidden>
            <h3 id="atmo-opt-weather" ${i18n('atmo.weather')}></h3>
            <div class="atmo-grid atmo-grid-weather" role="group" aria-labelledby="atmo-opt-weather">
              <button class="atmo-auto" data-weather-auto aria-pressed="false"><span class="atmo-icon">🔄</span><span class="atmo-weather-label" ${i18n('atmo.auto')}></span></button>
              ${WEATHERS.map((w) => `<button data-weather="${w.id}" aria-pressed="false"><span class="atmo-icon">${w.icon}</span><span class="atmo-weather-label"></span></button>`).join('')}
            </div>
            <p class="atmo-auto-hint hidden" ${i18n('atmo.autoHint')}></p>
            <p class="atmo-phase hidden"></p>
          </section>
        </div>
      </div>
    `
    localize(el)
    el.querySelector('.btn-close')!.addEventListener('click', () => this.toggleAtmo(false))
    // Tapping the dimmed area outside the card dismisses it.
    el.addEventListener('click', (e) => {
      if (e.target === el) this.toggleAtmo(false)
    })
    el.querySelectorAll<HTMLButtonElement>('[data-hour]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onTimeSet(parseFloat(btn.dataset.hour!)))
    })
    el.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onSeasonSet(btn.dataset.season as Season))
    })
    el.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onWeatherSet(btn.dataset.weather as Weather))
    })
    el.querySelector('[data-weather-auto]')!.addEventListener('click', () => this.cb.onWeatherAutoSet())
    el.querySelector('[data-sky-pin]')!.addEventListener('click', () => this.cb.onTimeScaleChange(null))
    el.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pace = Number(btn.dataset.scale)
        if (isSkyPace(pace)) this.cb.onTimeScaleChange(pace)
      })
    })
    const tabs = el.querySelectorAll<HTMLButtonElement>('[data-atmo-tab]')
    tabs.forEach(btn => btn.addEventListener('click', () => {
      markPressed(tabs, b => b === btn)
      for (const section of el.querySelectorAll<HTMLElement>('.atmo-section')) {
        section.hidden = section.id !== btn.getAttribute('aria-controls')
      }
    }))
    return el
  }

  /** Dev-only jump from the pause menu. The HUD is informational. */
  private buildTeleportOverlay(): HTMLDivElement | undefined {
    if (!import.meta.env.DEV || !this.tester) return
    const el = document.createElement('div')
    el.className = 'overlay teleport-overlay hidden'
    el.innerHTML = `
      <div class="overlay-card teleport-card" role="dialog" aria-modal="true" aria-labelledby="tp-title">
        <h2 id="tp-title" data-tt="teleport.title"></h2>
        <p class="atmo-hint" data-tt="teleport.hint"></p>
        <div class="teleport-grid">
          ${STATIONS.map((st, i) => `<button data-tp="${i}"><span class="tl-badge">JL${String(i + 1).padStart(2, '0')}</span><span class="tp-name">${stationName(st)}</span></button>`).join('')}
        </div>
        <button class="btn-close" data-tt="teleport.cancel"></button>
      </div>
    `
    this.paintPerfTools(el)
    el.querySelector('.btn-close')!.addEventListener('click', () => this.toggleTeleport(false))
    el.addEventListener('click', (e) => {
      if (e.target === el) this.toggleTeleport(false)
    })
    el.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        // The jump comes FIRST, while the game is still held. Closing the
        // sheet (or the menu under it) un-pauses, and an un-pause with the
        // doors open restarts the platform's melody loop: in the old order
        // that built a fresh pass of the station being left, a beat before
        // the jump, and it played at the landing point.
        this.cb.onTeleport(parseInt(btn.dataset.tp!, 10))
        this.toggleTeleport(false)
        // Opened from the pause menu, the sheet sits on top of it: picking a
        // station is also the decision to go back to driving.
        if (this.menuOpen) this.toggleMenu()
      })
    })
    return el
  }

  /**
   * Opens or closes the station sheet — and holds the game while it is open.
   *
   * It used not to. The sheet covers the whole view, and behind it the train
   * went on at line speed: read the list for five seconds and you had run a
   * platform you never saw. When the pause menu is underneath, the game is already held
   * and stays held.
   */
  private toggleTeleport(open: boolean) {
    if (!import.meta.env.DEV || !this.teleportOverlay || open === this.teleportOpen) return
    this.teleportOpen = open
    this.teleportOverlay.classList.toggle('hidden', !open)
    this.setModalOpen(this.teleportOverlay, open, () => this.toggleTeleport(false))
    this.holdGame()
  }

  /**
   * The menu and the sheet hold the game together (see pauseHold.ts): with
   * the sheet up and the page hidden, the pause menu opened UNDER it, took
   * Escape, and restarted the train behind a sheet still on screen.
   */
  private holdGame() {
    const next = pauseHold(this.paused, this.menuOpen, this.teleportOpen, this.atmoOpen, this.reviewing)
    if (next === null) return
    this.paused = next
    this.cb.onPauseToggle(next)
  }

  /** Opens the pause menu from code — where the automated probe leaves you, with the log ready to copy. */
  openPauseMenu() {
    // Already open: whatever is above it (the station sheet opened FROM the
    // menu) was opened on top, is drawn on top and holds the game with it.
    if (this.menuOpen || this.reviewing) return
    this.toggleMenu()
    // Open the menu before closing any other sheet. This keeps the game
    // paused continuously and the visible dialog in control of focus.
    if (this.teleportOpen) this.toggleTeleport(false)
    if (this.atmoOpen) this.toggleAtmo(false)
  }

  /** Persistent progress while an automated probe runs; a six-minute test must not look frozen. */
  showProbeToast(text: string) {
    if (!import.meta.env.DEV || !this.probeProgressEl) return
    this.probeProgressEl.textContent = text
    this.probeProgressEl.classList.add('show')
    this.probing = true
  }

  hideProbeProgress() {
    if (!import.meta.env.DEV || !this.probeProgressEl) return
    this.probeProgressEl.classList.remove('show')
    this.probing = false
  }

  showTeleportToast(stationIndex: number) {
    if (!import.meta.env.DEV || !this.tester) return
    this.flashToast(tt('teleport.done', { station: stationName(STATIONS[stationIndex]) }), 'good')
  }

  private toggleAtmo(force?: boolean) {
    this.atmoOpen = force ?? !this.atmoOpen
    this.atmoOverlay.classList.toggle('hidden', !this.atmoOpen)
    if (this.atmoOpen) this.atmoOverlay.querySelector('.atmo-card')!.scrollTop = 0
    this.atmoChip.setAttribute('aria-expanded', String(this.atmoOpen))
    // A hidden element cannot receive focus. Reveal Pause before giving
    // focus back and only hide it after the dialog recorded its opener.
    if (!this.atmoOpen) this.menuOverlay.classList.remove('atmo-behind')
    this.holdGame()
    if (this.atmoOpen) {
      this.atmoOverlay.querySelector('details')!.open = false
      this.paintSkyClock()
    }
    this.setModalOpen(this.atmoOverlay, this.atmoOpen, () => this.toggleAtmo(false))
    if (this.atmoOpen && this.menuOpen) this.menuOverlay.classList.add('atmo-behind')
    if (this.atmoOpen && this.atmoChip.classList.contains('pulse')) {
      this.atmoChip.classList.remove('pulse')
      this.cb.onAtmoOpened()
    }
  }

  setSkyClock(pace: SkyPace, fixed: boolean) {
    this.fixedHour = fixed
    markPressed(this.atmoOverlay.querySelectorAll<HTMLElement>('[data-scale]'), b => !fixed && Number(b.dataset.scale) === pace)
    this.atmoChip.classList.toggle('atmo-fixed', fixed)
    this.paintSkyClock()
  }

  private paintSkyClock() {
    const pin = this.atmoOverlay.querySelector<HTMLButtonElement>('[data-sky-pin]')!
    pin.textContent = t(this.fixedHour ? 'atmo.release' : 'atmo.pin')
    pin.setAttribute('aria-pressed', String(this.fixedHour))
    this.atmoOverlay.querySelector('.atmo-reading')!.textContent = this.clockStamp
    markPressed(this.atmoOverlay.querySelectorAll<HTMLElement>('[data-hour]'), b => Math.abs(Number(b.dataset.hour) - (this.atmo?.hour ?? -1)) < 1 / 60)
  }

  /** Gentle glow on the clock chip until the player discovers the Atmosphere panel. */
  setAtmoPulse(on: boolean) {
    this.atmoChip.classList.toggle('pulse', on)
  }

  /** Reflects (and persists via the callback) the mute switch. */
  setMuted(muted: boolean) {
    this.muted = muted
    this.paintMute()
  }

  /** Marks the AUTO weather chip; individual weathers stay tappable (tapping one leaves auto). */
  setWeatherAuto(auto: boolean) {
    markPressed(this.atmoOverlay.querySelectorAll<HTMLElement>('[data-weather-auto]'), () => auto)
    this.atmoOverlay.querySelector('.atmo-auto-hint')!.classList.toggle('hidden', !auto)
  }

  /**
   * The adhesion warning (H1). Not a toast — it stays up as long as the rail
   * is wet, because "the rail is still wet" is exactly the thing a driver
   * forgets three stations after the rain started.
   */
  setRailCondition(cond: 'dry' | 'wet' | 'snow', advisoryKmh: number) {
    this.rail.cond = cond
    this.rail.advisoryKmh = advisoryKmh
    // The advisory speed leads the sentence: it is the one actionable datum,
    // and a narrow portrait truncates from the END (Lena, round 1). Every
    // language keeps that order in its `rail.*` entry.
    const text = cond === 'dry' ? '' : t(this.analog ? `rail.desk.${cond}` : `rail.${cond}`, { kmh: advisoryKmh })
    if (text === this.lastRailText) return
    this.lastRailText = text
    // Measure visible driving time. Opening Atmosphere or pausing shouldn't
    // use up the driver's chance to read a newly lowered recommendation.
    this.railDetailSeconds = text && GFX.hudLandscape && !this.analog ? 6 : 0
    this.railChip.setAttribute('aria-label', text)
    this.railChip.classList.toggle('hidden', !text)
    this.railChip.classList.toggle('snow', cond === 'snow')
    if (text) {
      ;(this.railChip.querySelector('.rail-icon') as HTMLElement).textContent = cond === 'snow' ? '❄️' : '☔'
      ;(this.railChip.querySelector('.rail-text') as HTMLElement).textContent = text
      this.announce(text)
    }
  }

  /**
   * Speaks through the one live region that exists from page load. A live
   * region revealed from display:none in the same frame as its text enters
   * the accessibility tree already filled — there is no CHANGE to announce,
   * so VoiceOver said nothing the first time the rail chip appeared (Lena,
   * round 2). Clearing first also forces re-announcement of repeat text.
   */
  private announce(msg: string) {
    this.srAnnouncer.textContent = ''
    window.setTimeout(() => {
      this.srAnnouncer.textContent = msg
    }, 80)
  }

  /** Reflects the applied season/weather on the HUD chip and marks the active options. */
  setAtmo(season: Season, weather: Weather, hour: number) {
    this.atmo = { season, weather, hour }
    const s = SEASONS.find((x) => x.id === season)!
    const face = weatherFace(weather, season)
    this.atmoGlyphEl.textContent = `${s.icon}${face.icon}`
    this.skyLabel = t('hud.atmo.now', { season: t(`season.${season}`), weather: t(face.key) })
    this.paintWatchLabel()
    markPressed(this.atmoOverlay.querySelectorAll<HTMLButtonElement>('[data-season]'), (b) => b.dataset.season === season)
    markPressed(this.atmoOverlay.querySelectorAll<HTMLButtonElement>('[data-weather]'), (b) => b.dataset.weather === weather)
    this.updateAtmoPhase(season, weather, hour)
    if (this.atmoOpen) this.paintSkyClock()
  }

  /**
   * Keeps the weather names honest against the calendar (winter's "Lluvia"
   * is Nieve, its "Tormenta" is Ventisca) and shows which PHASE the hour has
   * the rain in right now — that's how the hour of the day earns its say in the
   * weather without adding a single extra option to the menu.
   * Called every frame, so it only touches the DOM when the phase changes —
   * and compares catalogue KEYS, which are constants: nothing is translated,
   * formatted or allocated on a frame where the sky has not moved on.
   */
  updateAtmoPhase(season: Season, weather: Weather, hour: number) {
    // Kept current so a language switch repaints the phase of THIS hour, not
    // of the hour the weather was last changed at.
    if (this.atmo) this.atmo.hour = hour
    const winter = season === 'winter'
    if (winter !== this.lastAtmoWinter) {
      this.lastAtmoWinter = winter
      this.atmoOverlay.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((b) => {
        const opt = WEATHERS.find((w) => w.id === b.dataset.weather)!
        const face = weatherFace(opt.id, season)
        b.querySelector('.atmo-icon')!.textContent = face.icon
        b.querySelector('.atmo-weather-label')!.textContent = t(face.key)
      })
    }
    const key = rainPhaseKey(weather, season, hour)
    if (key !== this.lastRainKey) {
      this.lastRainKey = key
      const el = this.atmoOverlay.querySelector('.atmo-phase') as HTMLElement
      // The phase names are stored the way they sit in this sentence. The
      // Spanish used to be capitalised labels pushed through toLowerCase(),
      // which only works in a language that has letter case to begin with.
      el.textContent = key ? t('atmo.now', { phase: t(key) }) : ''
      el.classList.toggle('hidden', !key)
    }
  }

  /** Wipes every stop grade off the line diagram: a new lap starts (Game decides when — lapResults.ts). */
  clearStationResults() {
    for (const dot of this.stationDots) dot.classList.remove('grade-perfect', 'grade-good', 'grade-ok', 'grade-miss')
  }

  /** Paints a station's dot with its stop result; the color persists for the rest of the loop. */
  setStationResult(idx: number, grade: StopResult['grade'] | 'missed') {
    const dot = this.stationDots[idx]
    if (!dot) return
    dot.classList.remove('grade-perfect', 'grade-good', 'grade-ok', 'grade-miss')
    const cls = grade === 'perfect' ? 'grade-perfect' : grade === 'good' ? 'grade-good' : grade === 'ok' ? 'grade-ok' : 'grade-miss'
    dot.classList.add(cls)
  }

  private passportButton(): string {
    return `<button class="btn-passport" aria-haspopup="dialog">${railIcon('passport')}<span class="passport-label"></span></button>`
  }

  private showPassport() {
    const close = () => {
      this.setModalOpen(el, false, close)
      el.remove()
    }
    const el = createPassport(close)
    this.mount.appendChild(el)
    this.setModalOpen(el, true, close)
  }

  private showInstructions() {
    const el = document.createElement('div')
    el.className = 'overlay instructions-overlay'
    el.innerHTML = `
      <div class="overlay-card" role="dialog" aria-modal="true" ${i18nAria('start.help')}>
        <h2 ${i18n('start.help')}></h2>
        <div class="instructions-body" tabindex="0">
          <div>
            <h3 ${i18n('start.first')}></h3>
            <p ${i18n('start.route')} data-origin="${this.departure}"></p>
          </div>
          <ul class="howto"></ul>
        </div>
        <button class="btn-close" ${i18n('about.back')}></button>
      </div>`
    localize(el)
    this.howtoEl = el.querySelector('.howto')!
    this.renderHowto()
    const close = () => {
      this.setModalOpen(el, false, close)
      this.howtoEl = null
      el.remove()
    }
    el.querySelector('.btn-close')!.addEventListener('click', close)
    this.mount.appendChild(el)
    this.setModalOpen(el, true, close)
  }

  private paintDeparture(el: HTMLElement) {
    const btn = el.querySelector<HTMLButtonElement>('.btn-origin')!
    const from = STATIONS[this.departure]
    const next = STATIONS[nextStationIndex(this.departure)]
    btn.querySelector('.origin-code')!.textContent = `JL${String(this.departure + 1).padStart(2, '0')}`
    btn.querySelector('.origin-name')!.textContent = stationName(from)
    btn.querySelector('.origin-next')!.textContent = stationName(next)
  }

  private showDepartures(restart = false) {
    let choice = this.departure
    const el = document.createElement('div')
    el.className = 'overlay origin-overlay'
    el.innerHTML = `
      <div class="overlay-card origin-board" role="dialog" aria-modal="true" aria-labelledby="origin-title">
        <header>
          <h2 id="origin-title" ${i18n('start.departure')}></h2>
          <button class="origin-dismiss" ${i18nAria('about.back')}>×</button>
        </header>
        <div class="origin-list">
          ${STATIONS.map((st, i) => {
            const stamped = passport.best(st.placeId) !== undefined
            const prefecture = getLocale() === 'ja' ? st.prefectureJa : st.prefecture
            const secondary = getLocale() === 'ja' ? st.nameEn : st.nameJa
            return `
            <button data-origin="${i}" aria-pressed="${i === this.departure}">
              <span class="origin-code">JL${String(i + 1).padStart(2, '0')}${stamped ? `<i role="img" aria-label="${t('start.stamped')}">✓</i>` : ''}</span>
              <span>${stationName(st)}<small><span aria-hidden="true" lang="${getLocale() === 'ja' ? 'en' : 'ja'}">${secondary} · </span>${prefecture}</small></span>
            </button>`
          }).join('')}
        </div>
        ${restart ? `<footer>
          <span ${i18n('menu.newTripHint')}></span>
          <button class="btn-confirm-trip"></button>
        </footer>` : ''}
      </div>`
    localize(el)
    const confirm = el.querySelector<HTMLButtonElement>('.btn-confirm-trip')
    const paintChoice = () => {
      if (confirm) confirm.textContent = t('menu.newTripConfirm', { station: stationName(STATIONS[choice]) })
    }
    paintChoice()
    const close = () => {
      this.setModalOpen(el, false, close)
      el.remove()
    }
    el.addEventListener('click', e => {
      const target = e.target as HTMLElement
      if (target === el || target.closest('.origin-dismiss')) return close()
      const row = target.closest<HTMLButtonElement>('[data-origin]')
      if (row) {
        choice = Number(row.dataset.origin)
        if (restart) {
          el.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
          row.setAttribute('aria-pressed', 'true')
          paintChoice()
          return
        }
      } else if (target !== confirm) return
      this.departure = choice
      rememberDeparture(this.departure)
      // An explicit choice also supersedes a shared link on refresh.
      const url = new URL(location.href)
      if (url.searchParams.has('from') || (restart && /^https?:$/.test(url.protocol))) {
        url.searchParams.set('from', STATIONS[this.departure].placeId)
        try { history.replaceState(history.state, '', url) } catch { /* embedded web view */ }
      }
      // Start a fresh game after confirmation. A paused trip can have an
      // active passenger transfer, open doors or a voice still in flight.
      if (restart) return location.reload()
      this.paintDeparture(this.startOverlay)
      close()
    })
    this.mount.appendChild(el)
    this.setModalOpen(el, true, close, false)
    const selected = el.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!
    selected.focus({ preventScroll: true })
    selected.scrollIntoView({ block: 'center' })
  }

  private buildStartOverlay(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'overlay start-overlay'
    el.innerHTML = `
      <div class="jl-departure" role="dialog" aria-modal="true" aria-labelledby="jl-title">
        <div class="jl-illustration" aria-hidden="true"></div>
        <div class="jl-departure-body">
          <h1 class="jl-brand" id="jl-title">
            <span lang="ja">ジャパンループ</span>
            <b lang="en">Japan Loop</b>
          </h1>
          ${this.buildStampHtml()}
          <p class="tagline" ${i18n('start.tagline')}></p>
          <button class="btn-origin" aria-haspopup="dialog">
            <span class="origin-code"></span>
            <span><small ${i18n('start.from')}></small><strong class="origin-name"></strong></span>
            ${railIcon('arrow')}
            <span><small ${i18n('start.next')}></small><strong class="origin-next"></strong></span>
            <i aria-hidden="true"></i>
          </button>
          <button class="btn-start">${railIcon('cab')}<span ${i18n('start.board')}></span>${railIcon('arrow')}</button>
          ${this.passportButton()}
          <div class="jl-links">
            <button class="btn-guide" aria-haspopup="dialog">${railIcon('guide')}<span ${i18n('start.help')}></span></button>
            <button class="btn-credits" aria-haspopup="dialog">${railIcon('info')}<span ${i18n('about.title')}></span></button>
          </div>
          <div class="lang-switch lang-switch-quiet" role="group" aria-label="${LANGUAGE_HEADING}">${languageButtons()}</div>
        </div>
      </div>
    `
    localize(el)
    this.paintDeparture(el)
    el.querySelector('.btn-origin')!.addEventListener('click', () => this.showDepartures())
    const start = el.querySelector<HTMLButtonElement>('.btn-start')!
    const board = () => {
      el.classList.add('hidden')
      this.setModalOpen(el, false, () => {})
      // Not every engine drops focus from a control that has just become
      // invisible, and a focused button answers Enter: without this, a key
      // press mid-drive could "board" a second time.
      start.blur()
      this.cb.onStart(this.departure)
    }
    start.addEventListener('click', () => {
      if (!this.cb.shouldAskInstructor()) return board()
      this.askInstructor(board)
    })
    el.querySelector('.btn-credits')!.addEventListener('click', () => this.showAbout())
    el.querySelector('.btn-guide')!.addEventListener('click', () => this.showInstructions())
    el.querySelector('.btn-passport')!.addEventListener('click', () => this.showPassport())
    return el
  }

  /** Three guided stops completed. Pause only after the last doors close,
   * so no answer can cost the driver a door bonus or a late departure. */
  reviewLesson() {
    if (this.reviewing) return
    this.reviewing = true
    this.holdGame()
    this.askInstructor()
  }

  private askInstructor(board?: () => void) {
    const invite = lessonInvite(this.reviewing)
    const close = (guided?: boolean) => {
      this.setModalOpen(invite, false, close)
      invite.remove()
      if (guided !== undefined) this.cb.onInstructor(guided)
      if (this.reviewing) {
        this.reviewing = false
        this.holdGame()
      } else if (guided !== undefined) board?.()
    }
    invite.querySelector('.lesson-yes')!.addEventListener('click', () => close(true))
    invite.querySelector('.lesson-no')!.addEventListener('click', () => close(false))
    this.mount.appendChild(invite)
    this.setModalOpen(invite, true, close)
  }

  /** The version line on the welcome and pause cards is for testers only.
   * Everyone can still read it in About, one tap from either card. */
  private buildStampHtml(): string {
    return import.meta.env.DEV && this.tester ? `<p class="build-stamp">${buildStamp()}</p>` : ''
  }

  /**
   * The welcome bullets, in the order you need them: what you are trying to
   * do, then the lever, then the doors. The keyboard line is appended only
   * when there is NO touch pointer — on anything you can tap, it would be the
   * second thing a player reads and the first thing they cannot use. It is
   * never lost, though: the pause menu lists it unconditionally, because a
   * pointer says nothing about whether a keyboard is attached.
   */
  private renderHowto() {
    if (!this.howtoEl) return
    const touch = touchQuery?.matches ?? false
    this.howtoEl.innerHTML = `
      ${helpLine('howto.goal.label', 'howto.goal')}
      ${helpLine('howto.lever.label', 'howto.lever')}
      ${helpLine('howto.boards.label', this.analog ? 'howto.boards' : 'howto.boardsFull')}
      ${helpLine('howto.doors.label', 'howto.service')}
      ${touch ? '' : helpLine('help.keyboard.label', 'help.keyboard')}
    `
    localize(this.howtoEl)
  }

  private buildMenuOverlay(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'overlay menu-overlay hidden'
    el.innerHTML = `
      <div class="overlay-card" role="dialog" aria-modal="true" ${i18nAria('menu.title')}>
        <h2 ${i18n('menu.title')}></h2>
        ${this.buildStampHtml()}
        <button class="btn-resume" ${i18n('menu.resume')}></button>
        <div class="service-log"></div>
        <div class="jl-pause-tools">
          ${this.passportButton()}
          <button class="btn-coach">${railIcon('guide')}<span ${i18n('lesson.enable')}></span></button>
        </div>
        <div class="jl-trip-tools">
          <button class="btn-atmo" ${i18n('menu.atmo')}></button>
          <button class="btn-new-trip" aria-haspopup="dialog" ${i18n('menu.newTrip')}></button>
        </div>
        ${this.instrumentChoice ? optionGroup({
          id: 'menu-opt-instruments',
          titleAttrs: i18n('menu.instruments'),
          row: 'pa-lang-row instruments-row',
          buttons: INSTRUMENTS.map((v) => `<button data-instruments="${v}" aria-pressed="false" ${i18n(`menu.instruments.${v}`)}></button>`).join(''),
        }) : ''}
        ${optionGroup({
          id: 'menu-opt-timetable',
          titleAttrs: i18n('menu.timetable'),
          row: 'pa-lang-row sched-row',
          buttons: SCHEDULE_LEVELS.map((l) => `<button data-sched="${l.id}" aria-pressed="false" ${i18n(`schedule.${l.id}`)} ${i18nTitle(`schedule.${l.id}.hint`)}></button>`).join(''),
        })}
        ${optionGroup({
          id: 'menu-opt-quality',
          titleAttrs: i18n('menu.quality'),
          row: 'pa-lang-row quality-row',
          buttons: `
            <button data-quality="high" aria-pressed="false" ${i18n('menu.quality.high')}></button>
            <button data-quality="low" aria-pressed="false" ${i18n('menu.quality.low')}></button>`,
          after: `<p class="quality-hint hidden"><span ${i18n('menu.quality.hint')}></span> <button class="btn-quality-reload" ${i18n('menu.quality.reload')}></button></p>`,
        })}
        ${optionGroup({
          id: 'menu-opt-cabview',
          titleAttrs: i18n('menu.cabView'),
          row: 'pa-lang-row cabview-row',
          buttons: CAB_VIEWS.map((v) => `<button data-cabview="${v}" aria-pressed="false"><span class="cabview-mark" aria-hidden="true" hidden>✓ </span><span ${i18n(`menu.cabView.${v}`)}></span></button>`).join(''),
        })}
        ${optionGroup({
          id: 'menu-opt-cinema',
          titleAttrs: i18n('menu.cinema'),
          row: 'pa-lang-row cinema-row',
          buttons: CINEMA_MODES.map(mode => `<button data-cinema="${mode}" aria-pressed="false" ${i18n(`menu.cinema.${mode}`)}></button>`).join(''),
        })}
        ${optionGroup({
          id: 'menu-opt-motion',
          titleAttrs: i18n('menu.rideMotion'),
          row: 'pa-lang-row ride-row',
          buttons: `
            <button data-ride-motion="0" aria-pressed="false" ${i18n('menu.rideMotion.off')}></button>
            <button data-ride-motion="0.5" aria-pressed="false" ${i18n('menu.rideMotion.gentle')}></button>
            <button data-ride-motion="1" aria-pressed="false" ${i18n('menu.rideMotion.normal')}></button>`,
        })}
        ${optionGroup({
          id: 'menu-opt-lamp',
          titleAttrs: i18n('menu.lamp'),
          row: 'pa-lang-row ride-row',
          buttons: `
            <button data-lamp="0" aria-pressed="false" ${i18n('menu.lamp.off')}></button>
            <button data-lamp="1" aria-pressed="false" ${i18n('menu.lamp.on')}></button>`,
        })}
        ${hasRideHaptics() ? optionGroup({
          id: 'menu-opt-haptics',
          titleAttrs: i18n('menu.rideHaptics'),
          row: 'pa-lang-row ride-row',
          buttons: `
            <button data-ride-haptics="0" aria-pressed="false" ${i18n('menu.rideHaptics.off')}></button>
            <button data-ride-haptics="1" aria-pressed="false" ${i18n('menu.rideHaptics.on')}></button>`,
        }) : ''}
        ${optionGroup({
          id: 'menu-opt-voices',
          titleAttrs: i18n('menu.voices'),
          row: 'pa-lang-row voice-row',
          buttons: VOICE_MODES.map(v => `<button data-voice="${v}" aria-pressed="false" ${i18n(`menu.voices.${v}`)}></button>`).join(''),
        })}
        ${optionGroup({
          id: 'menu-opt-ja-volume',
          titleAttrs: i18n('menu.japaneseVolume'),
          row: 'pa-lang-row',
          buttons: JAPANESE_LEVELS.map(v => `<button data-ja-volume="${v}" aria-pressed="false" ${i18n(`menu.japaneseVolume.${v}`)}></button>`).join(''),
        })}
        ${optionGroup({ id: 'menu-opt-lang', titleText: LANGUAGE_HEADING, row: 'pa-lang-row lang-switch', buttons: languageButtons() })}
        <div class="perf-block">
          <span class="perf-title" ${i18n('menu.controls')}></span>
          <ul class="controls-help">
            ${helpLine('help.lever.label', 'help.lever')}
            ${helpLine('howto.boards.label', 'howto.boards')}
            ${helpLine('help.doors.label', 'help.doors')}
            ${helpLine('help.view.label', 'help.view')}
            ${helpLine('help.stations.label', 'help.stations')}
            ${helpLine('help.keyboard.label', 'help.keyboard')}
          </ul>
        </div>
        ${this.perfToolsHtml()}
        <button class="btn-credits" ${i18n('about.title')}></button>
        <button class="btn-close" ${i18n('menu.close')}></button>
      </div>
    `
    localize(el)
    this.paintPerfTools(el)
    el.querySelector('.btn-resume')!.addEventListener('click', () => this.toggleMenu())
    el.querySelector('.btn-passport')!.addEventListener('click', () => this.showPassport())
    el.querySelector('.btn-coach')!.addEventListener('click', () => {
      this.cb.onInstructor(!this.cb.instructor())
      this.toggleMenu()
    })
    // Keep the hold and return focus. Only the backdrop is hidden for the preview.
    el.querySelector('.btn-atmo')!.addEventListener('click', () => this.toggleAtmo(true))
    el.querySelector('.btn-new-trip')!.addEventListener('click', () => this.showDepartures(true))
    el.querySelector('.btn-close')!.addEventListener('click', () => this.toggleMenu())
    el.querySelector('.btn-credits')!.addEventListener('click', () => this.showAbout())
    // On top of the menu, like About: cancelling the sheet lands back here.
    // Graphics level: a static choice read before the renderer exists, so it
    // cannot change under a running game — the pick is stored and takes effect
    // on the next load. The hint (with a reload button) appears only when the
    // stored level differs from the one in force.
    const qualityButtons = el.querySelectorAll<HTMLButtonElement>('[data-quality]')
    const qualityHint = el.querySelector<HTMLElement>('.quality-hint')!
    const paintQuality = (level: QualityLevel, pending: boolean) => {
      markPressed(qualityButtons, (b) => b.dataset.quality === level)
      qualityHint.classList.toggle('hidden', !pending)
    }
    paintQuality(getQualityPreference(), getQualityPreference() !== getQuality())
    qualityButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = btn.dataset.quality as QualityLevel
        paintQuality(level, setQualityPreference(level))
      })
    })
    el.querySelector('.btn-quality-reload')!.addEventListener('click', () => window.location.reload())
    // Cab view (D4-1): applies at once — the lens is re-solved behind the menu.
    // The pick is marked by a ✓ and aria-pressed, not by colour alone.
    const instrumentButtons = el.querySelectorAll<HTMLButtonElement>('[data-instruments]')
    const paintInstruments = () => markPressed(instrumentButtons, b => b.dataset.instruments === this.instruments)
    paintInstruments()
    for (const btn of instrumentButtons) {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.instruments
        if ((mode !== 'analog' && mode !== 'full') || mode === this.instruments) return
        this.instruments = mode
        writePref(INSTRUMENTS_KEY, mode)
        document.documentElement.classList.toggle('analog-drive', this.analog)
        this.paintApproach()
        this.setRailCondition(this.rail.cond, this.rail.advisoryKmh)
        paintInstruments()
        this.paintCoachButton()
        this.paintServiceLog()
        this.renderHowto()
        this.setEffectiveCabView(null)
        this.cb.onInstrumentsChange?.()
      })
    }

    const cabViewButtons = el.querySelectorAll<HTMLButtonElement>('[data-cabview]')
    const paintCabView = () => {
      const now = getCabView()
      cabViewButtons.forEach((b) => {
        const on = b.dataset.cabview === now
        b.classList.toggle('active', on)
        b.setAttribute('aria-pressed', String(on))
        b.querySelector<HTMLElement>('.cabview-mark')!.hidden = !on
      })
    }
    paintCabView()
    cabViewButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        setCabView(btn.dataset.cabview as CabView)
        paintCabView()
      })
    })
    const cinemaButtons = el.querySelectorAll<HTMLButtonElement>('[data-cinema]')
    const paintCinemaMode = () => markPressed(cinemaButtons, b => b.dataset.cinema === getCinemaMode())
    paintCinemaMode()
    cinemaButtons.forEach(btn => btn.addEventListener('click', () => {
      setCinemaMode(btn.dataset.cinema as CinemaMode)
      paintCinemaMode()
      this.cb.onCinemaMode(getCinemaMode())
    }))
    const motionButtons = el.querySelectorAll<HTMLButtonElement>('[data-ride-motion]')
    const voiceButtons = el.querySelectorAll<HTMLButtonElement>('[data-voice]')
    const levelButtons = el.querySelectorAll<HTMLButtonElement>('[data-ja-volume]')
    const paintVoices = () => {
      markPressed(voiceButtons, b => b.dataset.voice === getVoiceMode())
      markPressed(levelButtons, b => b.dataset.jaVolume === getJapaneseLevel())
      levelButtons.forEach(b => { b.disabled = getVoiceMode() === 'off' })
    }
    paintVoices()
    voiceButtons.forEach(btn => btn.addEventListener('click', () => {
      setVoiceMode(btn.dataset.voice as VoiceMode)
      this.cb.onVoiceChange()
      paintVoices()
    }))
    levelButtons.forEach(btn => btn.addEventListener('click', () => {
      setJapaneseLevel(btn.dataset.jaVolume as JapaneseLevel)
      this.cb.onVoiceChange()
      paintVoices()
    }))
    const hapticButtons = el.querySelectorAll<HTMLButtonElement>('[data-ride-haptics]')
    const lampButtons = el.querySelectorAll<HTMLButtonElement>('[data-lamp]')
    const paintRideSettings = () => {
      markPressed(motionButtons, (b) => Number(b.dataset.rideMotion) === getRideMotion())
      markPressed(lampButtons, b => b.dataset.lamp === (getLampContact() ? '1' : '0'))
      markPressed(hapticButtons, (b) => b.dataset.rideHaptics === (getRideHaptics() ? '1' : '0'))
    }
    paintRideSettings()
    motionButtons.forEach((btn) => btn.addEventListener('click', () => {
      setRideMotion(Number(btn.dataset.rideMotion))
      paintRideSettings()
    }))
    lampButtons.forEach(btn => btn.addEventListener('click', () => {
      setLampContact(btn.dataset.lamp === '1')
      paintRideSettings()
    }))
    hapticButtons.forEach((btn) => btn.addEventListener('click', () => {
      setRideHaptics(btn.dataset.rideHaptics === '1')
      paintRideSettings()
    }))
    el.querySelectorAll<HTMLButtonElement>('[data-sched]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onScheduleLevelSet(btn.dataset.sched as ScheduleLevel))
    })
    // The listeners live behind the SAME condition as the markup they reach
    // for (perfToolsHtml): these are `querySelector(...)!`, so wiring them to a
    // block that was never built would throw while the menu is being made.
    if (import.meta.env.DEV && this.tester) {
      el.querySelector('.btn-teleport')!.addEventListener('click', () => this.toggleTeleport(true))
      this.perfMenuBtn = el.querySelector<HTMLButtonElement>('.btn-perf')!
      this.perfHeadlineEl = el.querySelector<HTMLParagraphElement>('.perf-headline')!
      this.perfActionsEl = el.querySelector<HTMLDivElement>('.perf-actions')!
      this.perfMenuBtn.addEventListener('click', () => this.cb.onPerfToggle())
      // Closes the menu FIRST: the probe must run with the loop going, and a
      // pause mid-run renders frames that the log never sees.
      el.querySelector('.btn-sector-probe')!.addEventListener('click', () => {
        this.toggleMenu()
        this.cb.onProbeStart()
      })
      el.querySelector('.btn-graphics-probe')!.addEventListener('click', () => {
        this.toggleMenu()
        this.cb.onGraphicsProbeStart()
      })
      el.querySelector('.btn-noon-probe')!.addEventListener('click', () => {
        this.toggleMenu()
        this.cb.onNoonProbeStart()
      })
      // Clipboard writes must happen inside the gesture, so the export runs here
      // rather than being pushed in from the game loop.
      el.querySelector('.btn-perf-copy')!.addEventListener('click', () => this.copyPerfLog())
      el.querySelector('.btn-perf-clear')!.addEventListener('click', () => this.cb.onPerfClear())
      el.querySelector('.btn-jukebox')!.addEventListener('click', () => this.showJukebox())
    }
    return el
  }

  /** Only the dev server gets the station picker, probes and listening screen. */
  private perfToolsHtml(): string {
    if (!import.meta.env.DEV || !this.tester) return ''
    return `
        <div class="perf-block perf-tools">
          <span class="perf-title" data-tt="perf.title"></span>
          <button class="btn-teleport" data-tt="teleport.title"></button>
          <button class="btn-perf"></button>
          <button class="btn-probe btn-sector-probe" data-tt="perf.probeSectors"></button>
          <button class="btn-probe btn-graphics-probe" data-tt="perf.probeGraphics"></button>
          <button class="btn-probe btn-noon-probe" data-tt="perf.probeNoon"></button>
          <p class="perf-headline"></p>
          <div class="perf-actions hidden">
            <button class="btn-perf-copy" data-tt="perf.copy"></button>
            <button class="btn-perf-clear" data-tt="perf.clear"></button>
          </div>
          <button class="btn-probe btn-jukebox" data-tt="jukebox.open"></button>
        </div>`
  }

  /**
   * The listening screen (jukebox.ts), on top of the pause menu — which is
   * where the game is already held, so nothing has to be paused for it and
   * the doors-open loop of the platform outside is parked. Built on each
   * opening, like About: it is a tester's sheet, opened a handful of times,
   * and that way it always speaks the language the menu was left in.
   */
  private showJukebox() {
    if (!import.meta.env.DEV || !this.tester) return
    const jukebox = buildJukebox({
      play: (stationId, source) => this.cb.onJingleAudition(stationId, source),
      stop: () => this.cb.onJingleAuditionStop(),
      stationName,
      muted: () => this.muted,
    })
    const { el } = jukebox
    const close = () => {
      jukebox.halt()
      this.setModalOpen(el, false, close)
      el.remove()
    }
    el.querySelector('.btn-close')!.addEventListener('click', close)
    el.addEventListener('click', (e) => {
      if (e.target === el) close()
    })
    this.mount.appendChild(el)
    this.setModalOpen(el, true, close)
  }

  /** `localize()` for the tester block, against the tester catalogue. */
  private paintPerfTools(root: ParentNode = this.menuOverlay) {
    if (!import.meta.env.DEV || !this.tester) return
    root.querySelectorAll<HTMLElement>('[data-tt]').forEach((el) => {
      el.textContent = tt(el.dataset.tt as TesterKey)
    })
  }

  /**
   * About: who made this, what it does with your data, whose code it carries,
   * and the small print. Replaces «Sobre el equipo».
   *
   * The old screen opened in the first person — «Japan Loop lo hacemos siete
   * personas…» — and only admitted at the very bottom, in the smallest type
   * on the card, that the seven do not exist. On a store page sold under one
   * individual's name that is a false statement about the developer. The crew
   * is still here, because it is a nice piece of the game's world, but the
   * sentence that says it is fiction now comes BEFORE the list and in body
   * type, and the screen leads with what is real.
   *
   * It also carries the two things both stores require inside the app and
   * that the game had nowhere: a link to the privacy policy, and the MIT
   * notice of three.js.
   */
  private showAbout() {
    const el = document.createElement('div')
    el.className = 'overlay credits-overlay'
    el.innerHTML = `
      <div class="overlay-card credits-card about-card" role="dialog" aria-modal="true" ${i18nAria('about.title')}>
        <h2 ${i18n('about.title')}></h2>
        <p class="build-stamp">${buildStamp()}</p>
        <p class="credits-intro"><span ${i18n('about.independent')}></span> <span class="about-author"></span></p>
        <section class="about-section">
          <h3 ${i18n('about.privacy.title')}></h3>
          <p ${i18n('about.privacy')}></p>
          <p><a class="about-link" href="privacy/" target="_blank" rel="noopener" ${i18n('about.privacy.link')}></a></p>
        </section>
        <section class="about-section">
          <h3 ${i18n('about.licenses.title')}></h3>
          <details class="about-license">
            <summary ${i18n('about.licenses.three')}></summary>
            <pre lang="en"></pre>
          </details>
        </section>
        <section class="about-section">
          <h3 ${i18n('about.crew.title')}></h3>
          <p class="about-fiction" ${i18n('about.crew.fiction')}></p>
          <ul class="team-list">
            ${TEAM.map((m) => `<li><strong>${m.name}</strong> — <span ${i18n(`team.${m.id}.role`)}></span><br><span class="team-note" ${i18n(`team.${m.id}.note`)}></span></li>`).join('')}
          </ul>
        </section>
        <section class="about-section">
          <h3 ${i18n('about.legal.title')}></h3>
          <p ${i18n('about.legal')}></p>
        </section>
        <button class="btn-close" ${i18n('about.back')}></button>
      </div>
    `
    localize(el)
    // The real credit, when there is one to give (AUTHOR_CREDIT is empty until
    // the author decides how to sign). As text, like everything else here.
    el.querySelector('.about-author')!.textContent = AUTHOR_CREDIT ? t('about.createdBy', { author: AUTHOR_CREDIT }) : ''
    // The licence is a legal text in English and stays in English, verbatim.
    el.querySelector('.about-license pre')!.textContent = THREE_LICENSE.trim()
    const close = () => {
      this.setModalOpen(el, false, close)
      el.remove()
    }
    if (!this.startOverlay.classList.contains('hidden')) {
      const link = document.createElement('button')
      link.className = 'rc-link'
      link.textContent = checkTitle()
      link.onclick = () => { close(); this.showRideCheck() }
      el.querySelector('.build-stamp')!.after(link)
    }
    el.querySelector('.btn-close')!.addEventListener('click', close)
    this.mount.appendChild(el)
    // Appended AFTER mounting: focusing an element outside the document does
    // nothing, and the trap needs to measure real visibility.
    this.setModalOpen(el, true, close)
  }

  private showRideCheck() {
    const { el, close } = rideCheckDialog(view => {
      this.startOverlay.classList.add('hidden')
      this.mount.classList.add('rc-tour')
      this.cb.onCheckStart(view)
    }, this.cb.onCheckCancel, () => {
      this.setModalOpen(el, false, close)
      el.remove()
    })
    this.mount.appendChild(el)
    this.setModalOpen(el, true, close)
  }

  /** How full the train is. Turns amber as it fills and red once nobody else fits. */
  setOccupancy(onboard: number, capacity: number, full: boolean) {
    const pct = Math.min(100, Math.round((onboard / capacity) * 100))
    const count = Math.round(onboard)
    if (count !== this.lastOnboard) {
      this.lastOnboard = count
      this.paintOccupancy()
    }
    this.occFill.style.width = `${pct}%`
    this.occFill.className = `occupancy-fill${pct > 92 ? ' packed' : pct > 70 ? ' busy' : ''}`
    if (full) this.flashToast(t('transfer.full'), 'overshot')
  }

  /**
   * What the stop actually moved. `missed` are the people who were still
   * queueing (or still aboard) when the doors shut — the number that makes
   * closing early cost something.
   */
  showTransferToast(stationIdx: number, alighted: number, boarded: number, missed: number, delta: number) {
    const station = STATIONS[stationIdx]
    if (this.analog) {
      const note = missed > 0 ? tn('transfer.missed', missed) : boardingEntry(boarded, alighted)
      this.flashToast(`${stationName(station)} · ${note}`, missed > 0 ? 'overshot' : 'ok')
      return
    }
    const bits: string[] = []
    if (alighted > 0) bits.push(`↓${alighted}`)
    if (boarded > 0) bits.push(`↑${boarded}`)
    if (!bits.length) bits.push(t('transfer.none'))
    // `tn`: this used to be a fixed plural glued to a number, and read
    // «1 se quedaron con las puertas cerradas» whenever one person missed out.
    const tail = missed > 0 ? ` · ${tn('transfer.missed', missed)}` : ''
    this.flashToast(`${stationName(station)}  ${bits.join(' ')}${tail}${scoreChange(delta)}`, missed > 12 ? 'overshot' : 'good')
  }

  /** Rolled past a platform: says who paid for it, which is the point of the penalty. */
  showSkipToast(stationIdx: number, stranded: number, carried: number, delta: number) {
    const station = STATIONS[stationIdx]
    const bits: string[] = []
    if (stranded > 0) bits.push(t('skip.stranded', { n: stranded }))
    if (carried > 0) bits.push(tn('skip.carried', carried))
    const detail = bits.length ? ` — ${bits.join(t('list.separator'))}` : ''
    this.flashToast(`${t('skip.title', { station: stationName(station) })}${detail}${this.analog ? '' : scoreChange(delta)}`, 'overshot')
  }

  /**
   * Running punctuality. Green while you are on the timetable, amber as it
   * slips, red once the arrival would count as late — the same thresholds the
   * score uses, so the colour is a promise and not decoration.
   */
  setDelay(seconds: number) {
    // Called every frame. The readout only changes when the whole second
    // does, or when the delay crosses the ±1 s line that gives it a sign
    // (Schedule.format) — so compare those two numbers and format, translate
    // and touch the DOM only then. The old version built the string sixty
    // times a second just to find out it was the same one.
    this.lastDelaySeconds = seconds
    const whole = Math.round(seconds)
    const sign = seconds < -1 ? -1 : seconds > 1 ? 1 : 0
    if (whole !== this.lastDelayWhole || sign !== this.lastDelaySign) {
      this.lastDelayWhole = whole
      this.lastDelaySign = sign
      this.paintDelay()
    }
    const cls = seconds > LATE_TOLERANCE ? 'late' : seconds > ON_TIME_TOLERANCE ? 'slipping' : 'on-time'
    if (!this.delayChip.classList.contains(cls)) this.delayChip.className = `delay-chip ${cls}`
  }

  /** Verdict on an arrival, in the language a train crew would use. */
  showPunctualityToast(delay: number, delta: number) {
    if (this.analog) return
    const points = scoreChange(delta)
    if (delay <= ON_TIME_TOLERANCE) {
      const label = delay < -ON_TIME_TOLERANCE ? t('punctuality.early', { time: Schedule.format(delay) }) : t('punctuality.onTime')
      this.flashToast(label + points, 'perfect')
    } else if (delay <= LATE_TOLERANCE) {
      this.flashToast(t('punctuality.tight', { time: Schedule.format(delay) }), 'ok')
    } else {
      this.flashToast(t('punctuality.late', { time: Schedule.format(delay) }) + points, 'overshot')
    }
  }

  setScheduleLevel(level: ScheduleLevel) {
    markPressed(this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-sched]'), (b) => b.dataset.sched === level)
  }

  get hasHint() { return this.hintsUp > 0 }

  /**
   * A one-off explanation, shown when the game does something the player
   * needs to understand rather than merely notice. Dismissed by tapping it —
   * it never blocks the train.
   */
  showHint(title: string, body: string) {
    const el = document.createElement('div')
    el.className = 'hint-card'
    // Text, not markup: title and body arrive already translated, and a
    // sentence with an ampersand or an angle bracket in it must stay a sentence.
    el.innerHTML = '<strong></strong><p></p><button></button>'
    el.querySelector('strong')!.textContent = title
    el.querySelector('p')!.textContent = body
    el.querySelector('button')!.textContent = t('hint.ok')
    // While a hint is up the HUD it talks about stays at full strength.
    this.hintsUp++
    let open = true
    const close = () => {
      if (!open) return // the tap and the timeout both land here
      open = false
      window.clearTimeout(timer)
      this.hintsUp--
      el.remove()
    }
    // "Tapping it" means the CARD: it appears while the player is driving and
    // sits over the camera and mute chips, so the way out cannot be a 34px
    // strip at its bottom edge. The button's own click bubbles up to here.
    el.addEventListener('click', close)
    const timer = window.setTimeout(close, 11000)
    this.mount.appendChild(el)
    return close
  }

  /** The station-camera dressing: shown only while looking through it. */
  setCctv(on: boolean) {
    this.cctvEl.classList.toggle('hidden', !on)
    // The look itself (desaturation) rides on the body so the stylesheet can
    // reach the GL canvas, which this class never holds.
    document.body.classList.toggle('cctv-look', on)
  }

  setCctvLabel(station: string) {
    if (station === this.lastCctvStation) return
    this.lastCctvStation = station
    ;(this.cctvEl.querySelector('.cctv-station') as HTMLElement).textContent = station.toUpperCase()
  }

  setApproachCard(kmh: number | null, note: MarkNote | null = null, side: 'left' | 'right' = 'left') {
    this.cardSpeed = kmh
    this.cardNote = note
    this.cardSide = side
    this.paintApproach()
  }

  setOutsideReference(kmh: number | null) {
    if (kmh === this.outsideReference) return
    this.outsideReference = kmh
    this.paintApproach()
  }

  private paintApproach() {
    const kmh = this.cardSpeed
    // The camera is looking back at the driver. A distance belongs here
    // even during the first approach, when the stop diamond is off screen.
    const note = this.outsideNote ?? this.cardNote
    const side = kmh === null ? STATIONS[this.lastTargetIdx]?.doorSide ?? 'left' : this.cardSide
    const card = this.approachCard
    card.hidden = kmh === null && note === null
    // 'find' means the eye has already passed the 100 m plate. The
    // measured speed is final, even with 127 m still left to travel.
    const hundred = this.outsideNote !== null && this.cardNote === null
    const reference = kmh === null || this.outsideNote === null ? null : hundred ? kmh : this.outsideReference
    if (reference !== this.markedSpeed) {
      this.markedSpeed = reference
      this.speedReference.setAttribute('display', reference === null ? 'none' : 'inline')
      if (reference !== null) this.speedReference.setAttribute('transform', `rotate(${speedAngle(reference)} 50 50)`)
    }
    if (card.hidden) return
    card.classList.toggle('distance-only', this.outsideNote !== null)
    const final = card.querySelector<HTMLElement>('.final-board')!
    final.hidden = reference === null
    if (reference !== null) {
      // The full panel already recommends a live notch. Never pair that
      // instruction with the desk's fixed B3 example for the 30 m board.
      final.firstElementChild!.textContent = hundred ? '100 m' : this.analog ? '30 m · B3' : '30 m'
      final.querySelector('strong')!.textContent = '≈ ' + reference + ' km/h'
    }
    const strip = card.querySelector<HTMLElement>('.mark-strip')!
    strip.hidden = note === null
    card.classList.toggle('mark-left', note !== null && side === 'left')
    if (note === null && kmh !== null) {
      card.querySelector('b')!.textContent = String(kmh)
      card.setAttribute('aria-label', t('hud.approachCard', { kmh }))
    } else if (note !== null) {
      const mark = writeMark(strip, note, side)
      const speed = reference === null ? '' : ' · ' + t(hundred ? 'lesson.hundred' :
        this.analog ? 'lesson.thirty' : 'lesson.thirtyFull', { kmh: reference })
      card.setAttribute('aria-label', mark + speed)
    }
  }

  setLookingAway(away: boolean) {
    if (this.lookingAway === away) return
    this.lookingAway = away
    this.hud.classList.toggle('looking-away', away)
  }

  setCameraMode(mode: CameraMode) {
    this.cameraMode = mode
    this.setDriverWindow(false)
    if (mode === 'cab') this.setOutsideReference(null)
    if (mode === 'cab' && this.outsideNote !== null) {
      this.outsideNote = null
      this.paintApproach()
    }
    this.hud.dataset.view = mode
    this.paintCamera()
    this.setEffectiveCabView(null)
  }

  setDriverWindow(active: boolean) {
    document.body.classList.toggle('driver-window', active)
    if (active || this.cameraMode !== 'exterior') {
      const tip = this.toasts.lines.find(line => line.grade === 'driver-window')
      if (tip) {
        tip.until = 0
        this.syncToasts()
      }
    }
  }

  showDriverWindowTip() {
    this.flashToast(t('hud.driverWindow'), 'driver-window')
  }

  setCinema(state: CinemaState): void {
    if (this.cinemaState === state) return
    this.cinemaState = state
    this.cinemaChip.hidden = state === 'idle'
    this.cinemaChip.dataset.state = state
    this.lastCinemaMetres = -1
    this.cinemaDistance.textContent = ''
    this.paintCinema()
  }

  private paintCinema() {
    if (this.cinemaState === 'idle') return
    this.cinemaChip.querySelector('.cinema-icon')!.innerHTML = railIcon(this.cinemaState === 'playing' ? 'cab' : 'cinema')
    this.cinemaChip.querySelector('#cinema-label')!.textContent = t(`cinema.${this.cinemaState}`)
  }

  /** Live frame counter (tester tools). Only touches the DOM when the rounded number changes. */
  updatePerfChip(fps: number, recording: boolean) {
    if (!import.meta.env.DEV || !this.perfChip) return
    this.perfChip.classList.toggle('hidden', !recording)
    if (!recording) return
    const text = String(Math.round(fps))
    if (text === this.lastFpsText) return
    this.lastFpsText = text
    ;(this.perfChip.querySelector('.perf-fps') as HTMLElement).textContent = text
  }

  /**
   * Refreshes the tester block. The game calls this again after a language
   * change (the headline is a sentence it builds), which is why the block's
   * fixed labels are repainted from here too.
   */
  setPerfState(recording: boolean, headline: string, hasData: boolean) {
    if (!import.meta.env.DEV || !this.perfMenuBtn) return
    this.paintPerfTools()
    this.perfMenuBtn.textContent = tt(recording ? 'perf.stop' : 'perf.measure')
    this.perfMenuBtn.classList.toggle('recording', recording)
    this.perfHeadlineEl!.textContent = headline
    this.perfActionsEl!.classList.toggle('hidden', !hasData || recording)
  }

  /**
   * Hands the log over. Clipboard first (one tap); if the platform refuses —
   * and iOS will, outside a trusted gesture or over plain http — fall back to
   * a selected textarea, which always works. The toast says what happened and
   * no more: it used to end «pégamelo en el chat», one developer's workflow
   * addressed to whoever was holding the phone.
   */
  private async copyPerfLog() {
    if (!import.meta.env.DEV || !this.perfActionsEl) return
    const payload = this.cb.onPerfExport()
    if (!payload) return
    try {
      await navigator.clipboard.writeText(payload)
      this.flashToast(tt('perf.copied', { kb: Math.round(payload.length / 1024) }), 'good')
    } catch {
      // One dump at a time — tapping copy twice must not stack textareas.
      this.menuOverlay.querySelector('.perf-dump')?.remove()
      const ta = document.createElement('textarea')
      ta.className = 'perf-dump'
      ta.value = payload
      ta.readOnly = true
      // Next to the button that was just pressed. The menu has several
      // `.perf-block`s and a bare querySelector returned the FIRST — the dump
      // landed under the timetable buttons, a scroll away from «Copiar log».
      this.perfActionsEl.parentElement!.appendChild(ta)
      ta.scrollIntoView({ block: 'nearest' })
      ta.focus()
      ta.select()
      this.flashToast(tt('perf.copyByHand'), 'ok')
    }
  }

  private paintCoachButton() {
    const label = this.menuOverlay.querySelector<HTMLElement>('.btn-coach span[data-i18n]')!
    label.textContent = t(this.cb.instructor() ? 'lesson.disable' : 'lesson.enable')
    const help = this.menuOverlay.querySelector<HTMLElement>('.controls-help [data-i18n="howto.boards"], .controls-help [data-i18n="howto.boardsFull"]')!
    const key = this.analog ? 'howto.boards' : 'howto.boardsFull'
    help.dataset.i18n = key
    help.textContent = t(key)
  }

  private toggleMenu() {
    this.menuOpen = !this.menuOpen
    if (this.menuOpen) {
      this.paintCoachButton()
      this.paintPassport()
      this.paintServiceLog()
    }
    this.menuOverlay.classList.toggle('hidden', !this.menuOpen)
    this.holdGame()
    this.setModalOpen(this.menuOverlay, this.menuOpen, () => this.toggleMenu())
  }

  private paintWatchLabel() {
    this.atmoChip.setAttribute('aria-label', `${this.clockStamp} · ${this.skyLabel || t('hud.atmo')}`)
  }

  updateClock(timeOfDay: number, phase: DayPhase) {
    // Called every frame; the readout changes once a minute of game time.
    // The stamp is built and written only then: rewriting the same text
    // sixty times a second still replaced the text node (and a string or
    // three a frame were built to do it).
    const h = Math.floor(timeOfDay)
    const m = Math.floor((timeOfDay - h) * 60)
    const minute = h * 60 + m
    if (minute !== this.lastClockMinute) {
      this.lastClockMinute = minute
      this.clockStamp = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      this.clockEl.textContent = this.clockStamp
      const angles = watchAngles(minute)
      this.hourHand.setAttribute('transform', `rotate(${angles.hour} 50 50)`)
      this.minuteHand.setAttribute('transform', `rotate(${angles.minute} 50 50)`)
      this.paintWatchLabel()
    }
    const stamp = this.clockStamp
    // The caption changes eleven times a day; the id is compared every frame
    // and translated only on the frames where it moves.
    if (phase !== this.lastPhase) {
      this.lastPhase = phase
      this.paintPhase()
    }
    // The timecode only matters while the station camera is up.
    if (!this.cctvEl.classList.contains('hidden') && minute !== this.lastCctvMinute) {
      this.lastCctvMinute = minute
      ;(this.cctvEl.querySelector('.cctv-time') as HTMLElement).textContent = stamp
    }
  }

  updateTrain(opts: {
    speedKmh: number
    notchLabel: string
    currentStationIdx: number
    targetStationIdx: number
    doorsOpenAmount: number
    doorPhase: DoorPhase
    /** 0..1 — how much of the boarding time has elapsed (only meaningful while boarding). */
    boardingProgress: number
    /** 0..1 — how far along the current inter-station segment the train is. */
    segmentProgress: number
    /** Signed, including an overrun. */
    distanceToTarget?: number
  }, dt = 0) {
    if (this.railDetailSeconds > 0) {
      this.railDetailSeconds -= dt
      if (this.railDetailSeconds <= 0) {
        const key = this.rail.cond === 'wet' ? 'rail.wet.short' : 'rail.snow.short'
        this.railChip.querySelector('.rail-text')!.textContent = t(key, { kmh: this.rail.advisoryKmh })
      }
    }
    // Everything here runs 60 times a second, and almost none of it changes
    // 60 times a second: the speed rounds to the same integer for many frames
    // in a row, the station names hold for a whole segment, and the notch
    // holds until the driver moves the lever. Each field remembers what it
    // last wrote and only touches the DOM on a real change.
    const speedText = String(Math.round(opts.speedKmh))
    if (speedText !== this.lastSpeedText) {
      this.lastSpeedText = speedText
      this.speedEl.textContent = speedText
      this.speedHand.setAttribute('transform', `rotate(${speedAngle(Number(speedText))} 50 50)`)
    }
    if (opts.notchLabel !== this.lastNotchLabel) {
      this.lastNotchLabel = opts.notchLabel
      this.speedEl.classList.add('bump')
      window.setTimeout(() => this.speedEl.classList.remove('bump'), 120)
      this.notchEl.textContent = opts.notchLabel
      this.notchEl.className = 'notch-readout' + (opts.notchLabel.startsWith('B') || opts.notchLabel === 'EB' ? ' braking' : opts.notchLabel.startsWith('P') ? ' powering' : '')
    }
    if (opts.currentStationIdx !== this.lastCurrentIdx || opts.targetStationIdx !== this.lastTargetIdx) {
      this.stationNowEl.textContent = stationName(STATIONS[opts.currentStationIdx])
      this.stationNextEl.textContent = stationName(STATIONS[opts.targetStationIdx])
      // "JL" (Japan Loop) numbering — the ring's own code, not any operator's.
      this.stationNowCodeEl.textContent = `JL${String(opts.currentStationIdx + 1).padStart(2, '0')}`
      this.stationNextCodeEl.textContent = `JL${String(opts.targetStationIdx + 1).padStart(2, '0')}`
      // Four dots move, not thirty: clear the two that were marked and mark
      // the two that take over. The old sweep did 60 classList calls a frame
      // to change at most two of them.
      this.stationDots[this.lastCurrentIdx]?.classList.remove('current')
      this.stationDots[this.lastTargetIdx]?.classList.remove('next')
      this.stationDots[opts.currentStationIdx]?.classList.add('current')
      this.stationDots[opts.targetStationIdx]?.classList.add('next')
      this.lastCurrentIdx = opts.currentStationIdx
      this.lastTargetIdx = opts.targetStationIdx
    }
    const metresOutside = this.cameraMode !== 'cab' && (this.analog || this.cb.instructor()) && opts.doorPhase === 'idle'
      && opts.distanceToTarget !== undefined ? outsideMetres(opts.distanceToTarget) : null
    if (metresOutside !== this.outsideNote) {
      this.outsideNote = metresOutside
      // The instructor already repaints its own numbered notes this tick.
      if (typeof this.cardNote !== 'number') this.paintApproach()
    }
    if (this.cinemaState === 'playing' && opts.distanceToTarget !== undefined) {
      // The exterior shot loses the cab's stopping reference. Keep this one quiet.
      const metres = Math.max(0, Math.round(opts.distanceToTarget / 5) * 5)
      if (metres !== this.lastCinemaMetres) {
        this.lastCinemaMetres = metres
        this.cinemaDistance.textContent = `${this.stationNextCodeEl.textContent} · ${metres} m`
      }
    }
    const pct = Math.round(opts.segmentProgress * 100)
    if (pct !== this.lastSegmentPct) {
      this.lastSegmentPct = pct
      this.segmentFillEl.style.width = `${pct}%`
      // Keep the full vehicle inside its own rail, even at either endpoint.
      this.segmentTrainEl.style.left = `clamp(0.7em, ${pct}%, calc(100% - 0.7em))`
    }
    // Door button: class/label churn only on phase change; the boarding
    // fill is the one thing that really does animate.
    if (opts.doorPhase !== this.lastDoorPhase) {
      // The doors have just come open — by the player's tap or because the
      // conductor got tired of waiting. Either way the next press is not yet
      // a considered one.
      if (opts.doorPhase === 'boarding') this.doorTapGuard.doorsOpened(performance.now())
      this.lastDoorPhase = opts.doorPhase
      if (opts.doorPhase === 'idle') {
        this.stationStamp.clear()
        this.dwellError = null
        this.dwellSpeeds = null
        this.dwellCard.hidden = true
      }
      this.doorBtn.className = `door-btn door-${opts.doorPhase}`
      this.doorBtn.disabled = !doorPhaseActionable(opts.doorPhase)
      this.paintDoor()
    }
    const doorWidth = opts.doorPhase === 'boarding' ? `${Math.round(opts.boardingProgress * 100)}%` : '0%'
    if (doorWidth !== this.lastDoorWidth) {
      this.lastDoorWidth = doorWidth
      this.doorBtnProgress.style.width = doorWidth
    }
    // Running / dimmed: two booleans compared every frame, a class written
    // only on the frame one flips. Outside the landscape layout the classes
    // match no rule, so portrait and 4:3 never change.
    const running = nextRunning(this.running, opts.speedKmh, opts.doorPhase === 'idle')
    if (running !== this.running) {
      this.running = running
      // ?hudblur=legacy: the A/B keeps 0.2.3's blur on the move.
      if (!GFX.hudBlurLegacy) this.hud.classList.toggle('hud-moving', running)
    }
    const dimmed = accessoriesDimmed(running, performance.now(), this.wakeUntil, this.hintsUp > 0 || this.probing)
    if (dimmed !== this.dimmed) {
      this.dimmed = dimmed
      this.hud.classList.toggle('hud-dim', dimmed)
    }
  }

  /** Score chip refresh; a short streak flourish appears from 2 consecutive perfects. */
  setScore(score: number, best: number, streak: number) {
    this.scoreValueEl.textContent = String(score)
    this.best = best
    this.streak = streak
    this.paintBest()
    this.scoreValueEl.classList.add('bump')
    window.setTimeout(() => this.scoreValueEl.classList.remove('bump'), 160)
  }

  // Keep the accepted error on the paper slip throughout the dwell, even
  // if the driver changes instruments or language before closing the doors.
  private writeDwellOffset(error: number) {
    this.dwellError = error
    const grade = this.dwellCard.querySelector<HTMLElement>('.dwell-grade')!
    grade.dataset.grade = this.dwellGrade
    grade.textContent = t(this.dwellGrade === 'perfect' ? 'hud.perfect' : `stop.${this.dwellGrade}`)
    this.dwellCard.querySelector('.dwell-offset')!.textContent = stopOffset(error)
    const note = this.dwellCard.querySelector<HTMLElement>('.dwell-passage')!
    note.hidden = !this.dwellSpeeds
    if (this.dwellSpeeds) {
      const { actual, suggested } = this.dwellSpeeds
      note.querySelector('.dwell-actual')!.textContent = String(actual)
      note.querySelector('.dwell-suggested')!.textContent = String(suggested)
      note.setAttribute('aria-label', t('hud.passSummary', { actual, suggested }))
    }
    this.dwellCard.hidden = false
  }

  showStopToast(stationIdx: number, result: StopResult, gained = 0, milestone = false, stamp = false, speeds: PassageSpeeds | null = null) {
    const station = STATIONS[stationIdx]
    this.dwellSpeeds = speeds
    this.dwellGrade = result.grade
    this.writeDwellOffset(result.errorUnits)
    if (stamp) this.stationStamp.show(stationIdx, getRideMotion() > 0)
    if (this.analog) return
    const points = gained > 0 ? `  +${gained}` : ''
    const verdict = t('stop.verdict', { station: stationName(station), verdict: t(`stop.${result.grade}`) })
    const note = milestone ? milestoneMessage() : ''
    this.flashToast(`${verdict} · ${stopOffset(result.errorUnits)}${points}${note ? ' · ' + note : ''}`, result.grade)
  }

  /** The H3 front director narrating the sky: rain starting/stopping only. */
  showWeatherToast(text: string) {
    this.flashToast(text, 'ok')
  }

  /** Door-work bonus feedback — same toast rail as stop grades, always positive. */
  showDoorToast(label: string, points: number) {
    if (this.analog) return
    this.flashToast(`${label}  +${points}`, 'good')
  }

  showMissedToast(stationIdx: number) {
    this.flashToast(t('stop.missed', { station: stationName(STATIONS[stationIdx]) }), 'overshot')
  }

  /**
   * Raises a toast. It joins the ones already showing instead of replacing
   * them (toastStack.ts has the why): a stop reports its accuracy AND its
   * punctuality in the same call, and with a single slot the second erased
   * the first before either was painted.
   */
  private flashToast(text: string, grade: string) {
    this.toasts.push(text, grade, performance.now())
    this.syncToasts()
  }

  /**
   * Brings the rail's DOM in line with the stack and books the next expiry.
   * Runs when a toast is raised and when one is due to leave — never per frame.
   */
  private syncToasts() {
    const now = performance.now()
    this.toasts.prune(now)
    const lines = this.toasts.lines
    for (const [id, el] of this.toastLineEls) {
      if (lines.some((l) => l.id === id)) continue
      this.toastLineEls.delete(id)
      el.classList.add('leaving')
      window.setTimeout(() => el.remove(), TOAST_FADE_MS)
    }
    for (const line of lines) {
      if (this.toastLineEls.has(line.id)) continue
      const el = document.createElement('div')
      el.className = `toast-line grade-${line.grade}`
      // A receipt belongs to the cab. Copy confirmations raised from the
      // menu itself must still be visible while that menu is open.
      if (!this.menuOpen) el.classList.add('ride-note')
      el.textContent = line.text
      this.toastEl.appendChild(el)
      this.toastLineEls.set(line.id, el)
    }
    window.clearTimeout(this.toastTimer)
    const next = this.toasts.nextExpiry()
    // A hair late on purpose: a timer that fires a millisecond early would
    // find nothing expired yet and have to book itself again.
    if (next !== null) this.toastTimer = window.setTimeout(() => this.syncToasts(), Math.max(0, next - now) + 20)
  }
}
