import { STATIONS, type StationDef } from '../data/stations'
import type { StopResult } from '../game/Train'
import { TEAM, AUTHOR_CREDIT } from '../data/team'
import { SEASONS, WEATHERS, weatherFace, rainPhaseKey, type Season, type Weather } from '../game/Seasons'
import { CAMERA_MODES, type CameraMode } from '../game/cameraModes'
import { getQuality, getQualityPreference, setQualityPreference, type QualityLevel } from '../game/quality'
import { CAB_VIEWS, CAB_VIEW_EVENT, getCabView, setCabView, type CabView } from '../game/cabView'
import { Schedule, SCHEDULE_LEVELS, ON_TIME_TOLERANCE, LATE_TOLERANCE, type ScheduleLevel } from '../game/Schedule'
import type { DayPhase } from '../game/DayNightCycle'
import { DoorTapGuard, doorPhaseActionable, type DoorPhase } from './doorButton'
import { ToastStack } from './toastStack'
import { t, tn, getLocale, setLocale, onLocaleChange, isLocale, LOCALES, LANGUAGE_HEADING, type MessageKey } from '../i18n'
import { tt, type TesterKey } from '../i18n/tester'
import { armTesterGesture, isTesterMode } from '../tester'
import { GFX } from '../game/gfxFlags'
import { HUD_WAKE_MS, accessoriesDimmed, nextRunning } from './hudCruise'
import { markPressed, optionGroup } from './optionGroup'
import { paintWideHud, wideHudActive } from './cabViewHud'
import { buildJukebox, type JukeboxSource } from './jukebox'
// The MIT licence of three.js, read from the package itself so the copyright
// line can never fall out of step with the version that is actually bundled.
// The licence asks for one thing — that the notice travels with every copy —
// and the minifier strips the `@license` banner from the vendor chunk, so
// until now no copy of this game carried it anywhere.
import THREE_LICENSE from '../../node_modules/three/LICENSE?raw'

export interface UICallbacks {
  onStart: () => void
  onPauseToggle: (paused: boolean) => void
  onTimeScaleChange: (scale: number) => void
  /** The player tapped a preset in the clock's time picker. */
  onTimeSet: (hour: number) => void
  /** The player tapped the door button (open or close — the game decides). */
  onDoorAction: () => void
  /** Season / weather chosen from the HUD pickers. */
  onSeasonSet: (season: Season) => void
  onWeatherSet: (weather: Weather) => void
  /** The AUTO chip in the weather section: fronts roll through on their own. */
  onWeatherAutoSet: (auto: boolean) => void
  /** HUD mute switch. */
  onMuteToggle: (muted: boolean) => void
  /** First time the player opens the Atmosphere panel — stops the discovery pulse for good. */
  onAtmoOpened: () => void
  /** How tight the timetable is. */
  onScheduleLevelSet: (level: ScheduleLevel) => void
  /** Which eye the player looks through: cab, outside, or standing on the platform. */
  onCameraSet: (mode: CameraMode) => void
  /** Second PA language (Japanese is always there). */
  onPaLangSet: (lang: 'en' | 'es' | 'off') => void
  /** Picked a station from the «Go to a station» sheet. */
  onTeleport: (stationIndex: number) => void
  /** Frame-time recording: start/stop, hand over the log, throw it away. */
  onPerfToggle: () => void
  /** The automated probe: the game drives the whole diagnostic itself. Today it A/Bs the ring sectorisation; it used to hunt the per-station hitch, which is closed. */
  onProbeStart: () => void
  /** Worst-case 0.2.3 Nara↔Nishiki run, split by place and thermal half. */
  onGraphicsProbeStart: () => void
  /** Clear spring noon with the shadow pass on: Dōtonbori↔Otaru tunnel, Nagoya and Takayama, by place and thermal half. */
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
// ABRIR», «◀ CERRAR YA», «◀ CERRAR», «CERRANDO…» in the language they were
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
    el.textContent = t(el.dataset.i18n as MessageKey)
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

/**
 * The keys that drive the train: lever, emergency brake, doors, and the
 * recording toggle. Controls.ts and Game.ts each listen for their own on
 * `window`; they are listed here so ONE place can fence them off (onModalKey).
 */
// P (the recording toggle) is a tester tool: a store build has no listener
// for it, so it is not a driving key there and is left entirely to the browser.
const TESTER_KEYS = import.meta.env.VITE_STORE_BUILD !== '1' ? ['KeyP'] : []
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
  { icon: '☀️', key: 'time.midday', hour: 12.5 },
  { icon: '🌇', key: 'time.sunset', hour: 17.6 },
  { icon: '🌆', key: 'time.dusk', hour: 19 },
  { icon: '🌙', key: 'time.night', hour: 22 },
]

export class UI {
  private hud: HTMLDivElement
  private startOverlay: HTMLDivElement
  private menuOverlay: HTMLDivElement
  private atmoOverlay: HTMLDivElement
  private teleportOverlay: HTMLDivElement
  private toastEl: HTMLDivElement
  /** What is on the toast rail right now, and the DOM line mirroring each entry. */
  private toasts = new ToastStack()
  private toastLineEls = new Map<number, HTMLDivElement>()
  private toastTimer = 0
  private probeProgressEl: HTMLDivElement
  private menuOpen = false
  private atmoOpen = false
  private teleportOpen = false
  private paused = false
  /**
   * Are the lab tools (frame-time recorder, probes, the fps chip, the build
   * stamp on the welcome and pause cards) part of this session? Read once.
   * Every use repeats the `VITE_STORE_BUILD` half next to it on purpose: that
   * literal is what lets the bundler delete the guarded code from a store
   * build, which a field read at runtime cannot do — see src/tester.ts.
   */
  private readonly tester = import.meta.env.VITE_STORE_BUILD !== '1' && isTesterMode()
  /**
   * Open dialogs, innermost LAST — a stack, because they nest: Credits opens
   * on top of the pause menu. A single slot meant closing Credits left the
   * still-visible menu unregistered, so Escape and the Tab trap went dead
   * until you dismissed it with the mouse.
   */
  private modalStack: { el: HTMLElement; close: () => void; returnFocus: HTMLElement | null }[] = []
  private atmoChip!: HTMLButtonElement
  private atmoGlyphEl!: HTMLSpanElement
  /** Tester tools only — absent from the DOM (and undefined here) for a player. */
  private perfChip?: HTMLDivElement
  private camChip!: HTMLButtonElement
  private muteChip!: HTMLButtonElement
  private railChip!: HTMLDivElement
  private srAnnouncer!: HTMLDivElement
  private lastRailText = ''
  private cctvEl!: HTMLDivElement
  private lastCctvStation = ''
  private occFill!: HTMLDivElement
  private occLabel!: HTMLElement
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
  private howtoEl!: HTMLUListElement
  private mount: HTMLElement
  private cb: UICallbacks

  constructor(mount: HTMLElement, cb: UICallbacks) {
    this.mount = mount
    this.cb = cb
    this.hud = document.createElement('div')
    this.hud.className = 'hud'
    // The landscape phone layout (last block of style.css) hangs off this
    // class, so `?hud=legacy` brings back the 0.2.3 HUD in one switch.
    if (GFX.hudLandscape) document.documentElement.classList.add('hud-rc')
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

    // The probe banner goes in BEFORE the toast rail: both hang at the same
    // height, and the stylesheet drops the rail below the banner with a
    // sibling selector while a probe runs, so a stop verdict never covers the
    // progress line.
    this.probeProgressEl = document.createElement('div')
    this.probeProgressEl.className = 'probe-progress'
    this.probeProgressEl.setAttribute('role', 'status')
    mount.appendChild(this.probeProgressEl)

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
    mount.appendChild(this.teleportOverlay)

    // The welcome screen is a dialog too. Unregistered, Tab walked the six HUD
    // buttons hidden behind it before reaching «Subir a la cabina», and the
    // driving keys worked a train nobody had boarded. Escape has nothing to
    // dismiss here — boarding is the only way out, and it must be a real
    // gesture because it unlocks the audio — and focus is left where it is, so
    // a touch screen does not open with a focus ring on the button.
    this.setModalOpen(this.startOverlay, true, () => {}, false)

    // One listener for every dialog: Escape dismisses, Tab cannot walk out
    // behind the card. Registered in CAPTURE so it wins before the driving
    // keys — Escape must never reach the train.
    window.addEventListener('keydown', (e) => this.onModalKey(e), true)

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

  private paintLanguage() {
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
    this.renderHowto()
    this.paintStations()
    this.paintDoor()
    this.paintCamera()
    this.paintMute()
    this.paintOccupancy()
    this.paintBest()
    this.paintPhase()
    this.paintDelay()
    this.paintPerfTools()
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
    // Propagation stops but the default does NOT, so the key still does
    // whatever the browser or the focused control meant by it.
    if (DRIVE_KEYS.has(e.code)) {
      const fenced = !!modal || e.ctrlKey || e.metaKey || e.altKey || (e.repeat && ONE_SHOT_KEYS.has(e.code))
      if (fenced || (e.code === 'KeyD' && !this.doorTapGuard.press(this.lastDoorPhase, performance.now()))) e.stopPropagation()
    }
    if (!modal) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      modal.close()
      return
    }
    if (e.key !== 'Tab') return
    const focusable = [...modal.el.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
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
      if (focus) el.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')?.focus()
    } else if (at !== -1) {
      const [closed] = this.modalStack.splice(at, 1)
      // Back to whatever opened it — for a nested dialog that is a control
      // inside its parent, so focus lands back in the dialog underneath.
      // Losing focus to <body> strands a keyboard or switch-control user at
      // the top of the document.
      closed.returnFocus?.focus()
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
      <div class="rail-chip hidden"><span class="rail-icon">☔</span><span class="rail-text"></span></div>
      <!-- Reserved for spoken-announcement subtitles: the landscape layout
           keeps this slot clear of every persistent chip. Empty = not drawn. -->
      <div class="hud-subtitles"></div>
      <div class="sr-announcer" role="status" aria-live="polite"></div>
      ${import.meta.env.VITE_STORE_BUILD !== '1' && this.tester ? '<div class="perf-chip hidden"><span class="perf-dot"></span><span class="perf-fps">--</span><small>fps</small></div>' : ''}
      <div class="hud-left-stack">
        <div class="occupancy-chip">
          <div class="occupancy-bar"><div class="occupancy-fill"></div></div>
          <small class="occupancy-label"></small>
        </div>
        <div class="score-chip">
          <span class="score-value">0</span>
          <small class="score-best"></small>
        </div>
      </div>
    `
    this.clockEl = this.hud.querySelector('.hud-clock-time')!
    this.phaseEl = this.hud.querySelector('.hud-clock-phase')!
    this.speedEl = this.hud.querySelector('.speed-value')!
    this.notchEl = this.hud.querySelector('.notch-readout')!
    this.stationNowEl = this.hud.querySelector('.hud-station-now-name')!
    this.stationNextEl = this.hud.querySelector('.hud-station-next-name')!
    this.stationNowCodeEl = this.hud.querySelector('.hud-station-now-code')!
    this.stationNextCodeEl = this.hud.querySelector('.hud-station-next-code')!
    this.segmentFillEl = this.hud.querySelector('.segment-progress-fill')!
    this.delayChip = this.hud.querySelector('.delay-chip')!
    this.delayValueEl = this.hud.querySelector('.delay-value')!
    this.segmentTrainEl = this.hud.querySelector('.segment-progress-train')!
    this.doorBtn = this.hud.querySelector('.door-btn')!
    this.doorBtnLabel = this.hud.querySelector('.door-btn-label')!
    this.doorBtnProgress = this.hud.querySelector('.door-btn-progress')!
    this.doorBtn.addEventListener('click', () => {
      // The second tap of a double tap is not a decision to close (DoorTapGuard).
      if (this.doorTapGuard.press(this.lastDoorPhase, performance.now())) this.cb.onDoorAction()
    })
    this.scoreValueEl = this.hud.querySelector('.score-value')!
    this.scoreBestEl = this.hud.querySelector('.score-best')!
    this.lineDiagram = this.hud.querySelector('.line-diagram')!
    this.perfChip = this.hud.querySelector<HTMLDivElement>('.perf-chip') ?? undefined
    this.camChip = this.hud.querySelector('.cam-chip')!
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
    // The station sheet's door: the line diagram AND the station pills both
    // open the picker — "arriba donde las estaciones" means the pills to a
    // thumb, and the diagram alone was a 10px target nobody hits on a phone.
    this.lineDiagram.addEventListener('click', () => this.toggleTeleport(true))
    // The PILLS themselves, not the column that holds them. That column
    // stretches from the clock to the screen edge, and as the click target it
    // turned the whole empty strip of sky between the two into an invisible
    // teleport button — one that also swallowed any look-drag begun there.
    this.hud.querySelectorAll('.hud-station-now, .hud-station-next').forEach((pill) => {
      pill.addEventListener('click', () => this.toggleTeleport(true))
    })
    this.atmoChip = this.hud.querySelector('.hud-clock')!
    this.atmoGlyphEl = this.hud.querySelector('.hud-clock-atmo')!
    this.atmoChip.addEventListener('click', () => this.toggleAtmo())

    // First paint of everything the template left empty. The HUD shows
    // through the welcome screen's backdrop, so it has to read right before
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
    this.teleportOverlay?.querySelectorAll<HTMLElement>('[data-tp]').forEach((btn) => {
      btn.querySelector('.tp-name')!.textContent = stationName(STATIONS[Number(btn.dataset.tp)])
    })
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
    const m = CAMERA_MODES.find((x) => x.id === this.cameraMode)!
    const view = t(`camera.${m.id}`)
    ;(this.camChip.querySelector('.cam-icon') as HTMLElement).textContent = m.icon
    ;(this.camChip.querySelector('.cam-label') as HTMLElement).textContent = view
    this.camChip.setAttribute('aria-label', t('hud.camera', { view }))
  }

  private paintMute() {
    this.muteChip.textContent = this.muted ? '🔇' : '🔊'
    this.muteChip.setAttribute('aria-pressed', String(this.muted))
    this.muteChip.setAttribute('aria-label', t(this.muted ? 'hud.unmute' : 'hud.mute'))
    this.muteChip.classList.toggle('muted', this.muted)
  }

  private paintOccupancy() {
    this.occLabel.textContent = t('hud.onboard', { n: Math.max(0, this.lastOnboard) })
  }

  private paintBest() {
    this.scoreBestEl.textContent = t('hud.best', { n: this.best }) + (this.streak >= 2 ? ` · 🔥x${this.streak}` : '')
  }

  private paintPhase() {
    this.phaseEl.textContent = t(`phase.${this.lastPhase}`)
  }

  private paintDelay() {
    this.delayValueEl.textContent = Schedule.format(this.lastDelaySeconds)
  }

  /**
   * The atmosphere panel: hour, season and weather in ONE centered sheet
   * instead of three look-alike dropdowns fighting over the top bar. That bar
   * is 40px of screen on a phone — every chip it doesn't carry is a chip that
   * isn't pushing the station pills onto a second row.
   *
   * Deliberately does NOT pause: the whole point of this panel is watching
   * the sky answer, so the world keeps running behind a lighter-than-usual
   * backdrop while it's open.
   */
  private buildAtmoOverlay(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'overlay atmo-overlay hidden'
    el.innerHTML = `
      <div class="overlay-card atmo-card" role="dialog" aria-modal="true" ${i18nAria('atmo.title')}>
        <h2 ${i18n('atmo.title')}></h2>
        <p class="atmo-hint" ${i18n('atmo.hint')}></p>
        <div class="atmo-sections">
          <section class="atmo-section">
            <h3 id="atmo-opt-time" ${i18n('atmo.time')}></h3>
            <div class="atmo-grid atmo-grid-time" role="group" aria-labelledby="atmo-opt-time">
              ${TIME_PRESETS.map((p) => `<button data-hour="${p.hour}"><span aria-hidden="true">${p.icon}</span><span ${i18n(p.key)}></span></button>`).join('')}
            </div>
          </section>
          <section class="atmo-section">
            <h3 id="atmo-opt-season" ${i18n('atmo.season')}></h3>
            <div class="atmo-grid" role="group" aria-labelledby="atmo-opt-season">
              ${SEASONS.map((s) => `<button data-season="${s.id}" aria-pressed="false"><span class="atmo-icon">${s.icon}</span><span ${i18n(`season.${s.id}`)}></span></button>`).join('')}
            </div>
          </section>
          <section class="atmo-section">
            <h3 id="atmo-opt-weather" ${i18n('atmo.weather')}></h3>
            <div class="atmo-grid atmo-grid-weather" role="group" aria-labelledby="atmo-opt-weather">
              <button class="atmo-auto" data-weather-auto aria-pressed="false"><span class="atmo-icon">🔄</span><span class="atmo-weather-label" ${i18n('atmo.auto')}></span></button>
              ${WEATHERS.map((w) => `<button data-weather="${w.id}" aria-pressed="false"><span class="atmo-icon">${w.icon}</span><span class="atmo-weather-label"></span></button>`).join('')}
            </div>
            <p class="atmo-auto-hint hidden" ${i18n('atmo.autoHint')}></p>
            <p class="atmo-phase hidden"></p>
          </section>
        </div>
        <button class="btn-close" ${i18n('atmo.done')}></button>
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
    el.querySelector('[data-weather-auto]')!.addEventListener('click', () => this.cb.onWeatherAutoSet(true))
    return el
  }

  /**
   * «Go to a station»: every station as a tappable row, tap → land 300 units
   * short of its platform, at a stand. Two deliberate taps (open, then pick)
   * so a stray finger can never yank the train across Japan.
   *
   * This began as a tester shortcut hidden behind the line diagram, and it
   * shipped that way: reachable only by tapping something that did not look
   * like a button, described nowhere, and promising a train «en marcha» that
   * in fact lands stopped. A lap is thirty stations, so being able to start
   * anywhere is worth having on purpose — it is a player feature now, with a
   * button in the pause menu, a line in the controls help, and a sheet that
   * holds the game while it is open (see toggleTeleport).
   */
  private buildTeleportOverlay(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'overlay teleport-overlay hidden'
    el.innerHTML = `
      <div class="overlay-card teleport-card" role="dialog" aria-modal="true" ${i18nAria('teleport.title')}>
        <h2 ${i18n('teleport.title')}></h2>
        <p class="atmo-hint" ${i18n('teleport.hint')}></p>
        <div class="teleport-grid">
          ${STATIONS.map((st, i) => `<button data-tp="${i}"><span class="tl-badge">JL${String(i + 1).padStart(2, '0')}</span><span class="tp-name">${stationName(st)}</span></button>`).join('')}
        </div>
        <button class="btn-close" ${i18n('teleport.cancel')}></button>
      </div>
    `
    localize(el)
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
   * platform you never saw. Unlike the Atmosphere panel, which stays live
   * because watching the sky answer is its whole point, there is nothing to
   * watch here. When the pause menu is underneath, the game is already held
   * and stays held.
   */
  private toggleTeleport(open: boolean) {
    if (open === this.teleportOpen) return
    this.teleportOpen = open
    this.teleportOverlay.classList.toggle('hidden', !open)
    this.setModalOpen(this.teleportOverlay, open, () => this.toggleTeleport(false))
    if (!this.menuOpen) {
      this.paused = open
      this.cb.onPauseToggle(open)
    }
  }

  /** Feedback after the jump lands. */
  /** Opens the pause menu from code — where the automated probe leaves you, with the log ready to copy. */
  openPauseMenu() {
    if (!this.menuOpen) this.toggleMenu()
  }

  /** Persistent progress while an automated probe runs; a six-minute test must not look frozen. */
  showProbeToast(text: string) {
    this.probeProgressEl.textContent = text
    this.probeProgressEl.classList.add('show')
    this.probing = true
  }

  hideProbeProgress() {
    this.probeProgressEl.classList.remove('show')
    this.probing = false
  }

  showTeleportToast(stationIndex: number) {
    this.flashToast(t('teleport.done', { station: stationName(STATIONS[stationIndex]) }), 'good')
  }

  private toggleAtmo(force?: boolean) {
    this.atmoOpen = force ?? !this.atmoOpen
    this.atmoOverlay.classList.toggle('hidden', !this.atmoOpen)
    this.atmoChip.setAttribute('aria-expanded', String(this.atmoOpen))
    this.setModalOpen(this.atmoOverlay, this.atmoOpen, () => this.toggleAtmo(false))
    if (this.atmoOpen && this.atmoChip.classList.contains('pulse')) {
      this.atmoChip.classList.remove('pulse')
      this.cb.onAtmoOpened()
    }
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
    const text = cond === 'dry' ? '' : t(cond === 'wet' ? 'rail.wet' : 'rail.snow', { kmh: advisoryKmh })
    if (text === this.lastRailText) return
    this.lastRailText = text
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
    this.atmoChip.setAttribute('aria-label', t('hud.atmo.now', { season: t(`season.${season}`), weather: t(face.key) }))
    markPressed(this.atmoOverlay.querySelectorAll<HTMLButtonElement>('[data-season]'), (b) => b.dataset.season === season)
    markPressed(this.atmoOverlay.querySelectorAll<HTMLButtonElement>('[data-weather]'), (b) => b.dataset.weather === weather)
    this.updateAtmoPhase(season, weather, hour)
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

  /** Paints a station's dot with its stop result; the color persists for the rest of the loop. */
  setStationResult(idx: number, grade: StopResult['grade'] | 'missed') {
    const dot = this.stationDots[idx]
    if (!dot) return
    dot.classList.remove('grade-perfect', 'grade-good', 'grade-ok', 'grade-miss')
    const cls = grade === 'perfect' ? 'grade-perfect' : grade === 'good' ? 'grade-good' : grade === 'ok' ? 'grade-ok' : 'grade-miss'
    dot.classList.add(cls)
  }

  private buildStartOverlay(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'overlay start-overlay'
    el.innerHTML = `
      <div class="overlay-card">
        <h1><span class="title-ja" lang="ja">ジャパンループ</span> <span class="title-en" lang="en">Japan Loop</span></h1>
        ${this.buildStampHtml()}
        <p class="tagline" ${i18n('start.tagline')}></p>
        <ul class="howto"></ul>
        <button class="btn-start" ${i18n('start.board')}></button>
        <button class="btn-credits" ${i18n('about.title')}></button>
        <p class="disclaimer" ${i18n('about.legal')}></p>
        <div class="lang-switch lang-switch-quiet" role="group" aria-label="${LANGUAGE_HEADING}">${languageButtons()}</div>
      </div>
    `
    localize(el)
    el.querySelector('.btn-start')!.addEventListener('click', (e) => {
      el.classList.add('hidden')
      this.setModalOpen(el, false, () => {})
      // Not every engine drops focus from a control that has just become
      // invisible, and a focused button answers Enter: without this, a key
      // press mid-drive could "board" a second time.
      ;(e.currentTarget as HTMLElement).blur()
      this.cb.onStart()
    })
    el.querySelector('.btn-credits')!.addEventListener('click', () => this.showAbout())
    this.howtoEl = el.querySelector('.howto')!
    this.renderHowto()
    return el
  }

  /**
   * The version line on the welcome and pause cards — for testers only. It is
   * there so a phone can be certified against a known build, and to a player
   * «537065f» on the title screen is noise. Everyone can still read the
   * version: it is the first line of About, one tap from either card.
   */
  private buildStampHtml(): string {
    return import.meta.env.VITE_STORE_BUILD !== '1' && this.tester ? `<p class="build-stamp">${buildStamp()}</p>` : ''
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
    const touch = touchQuery?.matches ?? false
    this.howtoEl.innerHTML = `
      ${helpLine('howto.goal.label', 'howto.goal')}
      ${helpLine('howto.lever.label', 'howto.lever')}
      ${helpLine('howto.doors.label', 'howto.doors')}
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
        ${optionGroup({
          id: 'menu-opt-timescale',
          block: 'time-scale-row',
          titleClass: '',
          titleAttrs: i18n('menu.timeScale'),
          row: 'time-scale-buttons',
          buttons: `
            <button data-scale="0.3" aria-pressed="false" ${i18n('menu.timeScale.slow')}></button>
            <button data-scale="1" class="active" aria-pressed="true" ${i18n('menu.timeScale.normal')}></button>
            <button data-scale="4" aria-pressed="false" ${i18n('menu.timeScale.fast')}></button>`,
        })}
        <button class="btn-atmo" ${i18n('menu.atmo')}></button>
        <button class="btn-teleport" ${i18n('teleport.title')}></button>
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
          id: 'menu-opt-pa',
          titleAttrs: i18n('menu.pa'),
          row: 'pa-lang-row',
          buttons: `
            <button data-pa="es" aria-pressed="false"><span lang="ja">日本語</span> + <span lang="es">Español</span></button>
            <button data-pa="en" aria-pressed="false"><span lang="ja">日本語</span> + <span lang="en">English</span></button>
            <button data-pa="off" aria-pressed="false" ${i18n('menu.pa.off')}></button>`,
        })}
        ${optionGroup({ id: 'menu-opt-lang', titleText: LANGUAGE_HEADING, row: 'pa-lang-row lang-switch', buttons: languageButtons() })}
        <div class="perf-block">
          <span class="perf-title" ${i18n('menu.controls')}></span>
          <ul class="controls-help">
            ${helpLine('help.lever.label', 'help.lever')}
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
    // From the pause menu, the panel replaces the menu rather than stacking
    // on it — and unpauses, since its whole job is showing the sky respond.
    el.querySelector('.btn-atmo')!.addEventListener('click', () => {
      this.toggleMenu()
      this.toggleAtmo(true)
    })
    el.querySelector('.btn-close')!.addEventListener('click', () => this.toggleMenu())
    el.querySelector('.btn-credits')!.addEventListener('click', () => this.showAbout())
    // On top of the menu, like About: cancelling the sheet lands back here.
    el.querySelector('.btn-teleport')!.addEventListener('click', () => this.toggleTeleport(true))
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
    el.querySelectorAll<HTMLButtonElement>('[data-sched]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onScheduleLevelSet(btn.dataset.sched as ScheduleLevel))
    })
    el.querySelectorAll<HTMLButtonElement>('[data-pa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.pa as 'en' | 'es' | 'off'
        this.cb.onPaLangSet(lang)
        this.setPaLang(lang)
      })
    })
    // The listeners live behind the SAME condition as the markup they reach
    // for (perfToolsHtml): these are `querySelector(...)!`, so wiring them to a
    // block that was never built would throw while the menu is being made.
    if (import.meta.env.VITE_STORE_BUILD !== '1' && this.tester) {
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
    el.querySelectorAll('.time-scale-buttons button').forEach((btn) => {
      btn.addEventListener('click', () => {
        markPressed(el.querySelectorAll<HTMLElement>('.time-scale-buttons button'), (b) => b === btn)
        this.cb.onTimeScaleChange(parseFloat((btn as HTMLElement).dataset.scale!))
      })
    })
    return el
  }

  /**
   * The «Rendimiento» block of the pause menu: the frame-time recorder, the
   * three automated probes and the log hand-off. BUILT only for a tester — an
   * empty string otherwise, not a hidden element. A probe takes the train
   * away for up to eight minutes and forces its own season, sky and hour on
   * the world; that is a workbench, and a player's menu must not have it in the
   * DOM at all (nor a store bundle in its code: see `tester`).
   *
   * Its labels are filled in by setPerfState and by `tt()` here, not through
   * `data-i18n`: they belong to the tester catalogue, which a store build
   * drops entirely.
   */
  private perfToolsHtml(): string {
    if (import.meta.env.VITE_STORE_BUILD === '1' || !this.tester) return ''
    return `
        <div class="perf-block perf-tools">
          <span class="perf-title" data-tt="perf.title"></span>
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
    if (import.meta.env.VITE_STORE_BUILD === '1' || !this.tester) return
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
    if (import.meta.env.VITE_STORE_BUILD === '1' || !this.tester) return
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
    // Seven taps on the stamp turn the tester tools on or off — the way in for an installed PWA (tester.ts).
    if (import.meta.env.VITE_STORE_BUILD !== '1') armTesterGesture(el.querySelector('.build-stamp'))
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
    el.querySelector('.btn-close')!.addEventListener('click', close)
    this.mount.appendChild(el)
    // Appended AFTER mounting: focusing an element outside the document does
    // nothing, and the trap needs to measure real visibility.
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
  showTransferToast(stationIdx: number, alighted: number, boarded: number, missed: number) {
    const station = STATIONS[stationIdx]
    const bits: string[] = []
    if (alighted > 0) bits.push(`↓${alighted}`)
    if (boarded > 0) bits.push(`↑${boarded}`)
    if (!bits.length) bits.push(t('transfer.none'))
    // `tn`: this used to be a fixed plural glued to a number, and read
    // «1 se quedaron con las puertas cerradas» whenever one person missed out.
    const tail = missed > 0 ? ` · ${tn('transfer.missed', missed)}` : ''
    this.flashToast(`${stationName(station)}  ${bits.join(' ')}${tail}`, missed > 12 ? 'overshot' : 'good')
  }

  /** Rolled past a platform: says who paid for it, which is the point of the penalty. */
  showSkipToast(stationIdx: number, stranded: number, carried: number, penalty: number) {
    const station = STATIONS[stationIdx]
    const bits: string[] = []
    if (stranded > 0) bits.push(t('skip.stranded', { n: stranded }))
    if (carried > 0) bits.push(tn('skip.carried', carried))
    const detail = bits.length ? ` — ${bits.join(t('list.separator'))}` : ''
    this.flashToast(`${t('skip.title', { station: stationName(station) })}${detail}${penalty > 0 ? `  −${penalty}` : ''}`, 'overshot')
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
  showPunctualityToast(delay: number) {
    if (delay <= ON_TIME_TOLERANCE) {
      this.flashToast(delay < -ON_TIME_TOLERANCE ? t('punctuality.early', { time: Schedule.format(delay) }) : t('punctuality.onTime'), 'perfect')
    } else if (delay <= LATE_TOLERANCE) {
      this.flashToast(t('punctuality.tight', { time: Schedule.format(delay) }), 'ok')
    } else {
      this.flashToast(t('punctuality.late', { time: Schedule.format(delay) }), 'overshot')
    }
  }

  setScheduleLevel(level: ScheduleLevel) {
    markPressed(this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-sched]'), (b) => b.dataset.sched === level)
  }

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
      this.hintsUp--
      el.remove()
    }
    // "Tapping it" means the CARD: it appears while the player is driving and
    // sits over the camera and mute chips, so the way out cannot be a 34px
    // strip at its bottom edge. The button's own click bubbles up to here.
    el.addEventListener('click', close)
    window.setTimeout(close, 11000)
    this.mount.appendChild(el)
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

  setCameraMode(mode: CameraMode) {
    this.cameraMode = mode
    this.paintCamera()
    this.setEffectiveCabView(null)
  }

  setPaLang(lang: 'en' | 'es' | 'off') {
    markPressed(this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-pa]'), (b) => b.dataset.pa === lang)
  }

  /** Live frame counter (tester tools). Only touches the DOM when the rounded number changes. */
  updatePerfChip(fps: number, recording: boolean) {
    if (import.meta.env.VITE_STORE_BUILD === '1' || !this.perfChip) return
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
    if (import.meta.env.VITE_STORE_BUILD === '1' || !this.perfMenuBtn) return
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
    if (import.meta.env.VITE_STORE_BUILD === '1' || !this.perfActionsEl) return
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

  private toggleMenu() {
    this.menuOpen = !this.menuOpen
    this.menuOverlay.classList.toggle('hidden', !this.menuOpen)
    this.paused = this.menuOpen
    this.cb.onPauseToggle(this.paused)
    this.setModalOpen(this.menuOverlay, this.menuOpen, () => this.toggleMenu())
  }

  updateClock(timeOfDay: number, phase: DayPhase) {
    const h = Math.floor(timeOfDay)
    const m = Math.floor((timeOfDay - h) * 60)
    const stamp = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    this.clockEl.textContent = stamp
    // The caption changes eleven times a day; the id is compared every frame
    // and translated only on the frames where it moves.
    if (phase !== this.lastPhase) {
      this.lastPhase = phase
      this.paintPhase()
    }
    // The timecode only matters while the station camera is up.
    if (!this.cctvEl.classList.contains('hidden')) {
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
  }) {
    // Everything here runs 60 times a second, and almost none of it changes
    // 60 times a second: the speed rounds to the same integer for many frames
    // in a row, the station names hold for a whole segment, and the notch
    // holds until the driver moves the lever. Each field remembers what it
    // last wrote and only touches the DOM on a real change.
    const speedText = String(Math.round(opts.speedKmh))
    if (speedText !== this.lastSpeedText) {
      this.lastSpeedText = speedText
      this.speedEl.textContent = speedText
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
    const pct = Math.round(opts.segmentProgress * 100)
    if (pct !== this.lastSegmentPct) {
      this.lastSegmentPct = pct
      this.segmentFillEl.style.width = `${pct}%`
      this.segmentTrainEl.style.left = `${pct}%`
    }
    // Door button: class/label churn only on phase change; the boarding
    // fill is the one thing that really does animate.
    if (opts.doorPhase !== this.lastDoorPhase) {
      // The doors have just come open — by the player's tap or because the
      // conductor got tired of waiting. Either way the next press is not yet
      // a considered one.
      if (opts.doorPhase === 'boarding') this.doorTapGuard.doorsOpened(performance.now())
      this.lastDoorPhase = opts.doorPhase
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

  showStopToast(stationIdx: number, result: StopResult, gained = 0) {
    const station = STATIONS[stationIdx]
    const points = gained > 0 ? `  +${gained}` : ''
    this.flashToast(`${t('stop.verdict', { station: stationName(station), verdict: t(`stop.${result.grade}`) })}${points}`, result.grade)
  }

  /** The H3 front director narrating the sky: rain starting/stopping only. */
  showWeatherToast(text: string) {
    this.flashToast(text, 'ok')
  }

  /** Door-work bonus feedback — same toast rail as stop grades, always positive. */
  showDoorToast(label: string, points: number) {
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
