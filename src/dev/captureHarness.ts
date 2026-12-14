import type * as THREE from 'three'
import type { Game } from '../game/Game'
import type { Track } from '../game/Track'
import type { Train } from '../game/Train'
import type { DayNightCycle } from '../game/DayNightCycle'
import type { CabInterior } from '../game/CabInterior'
import type { Season, Weather } from '../game/Seasons'
import type { CameraMode } from '../game/cameraModes'
import { SPEED_SCALE } from '../game/Train'
import { STATIONS } from '../data/stations'
import { audio } from '../audio/AudioEngine'
import { GFX, activeGfxFlags } from '../game/gfxFlags'
import { WORLD_SEED } from '../game/Rng'
import {
  BASE_POSES,
  COST_TABLE_GRID,
  costTablePoses,
  findBasePose,
  parsePoseParam,
  poseOf,
  resolvePose,
  type BasePose,
  type CostRow,
  type PoseInput,
  type ResolvedPose,
} from './basePoses'
import { lumaGrid, meanAbsDiff, ndcToBuffer, rectStats, rectToNdc, type NdcBox, type RectSpec, type RectStats } from './frameStats'
import { measureFrame, textureInventoryOf, type MeasureOptions, type MeasureReport } from './measure'
import { writeRenderInfo, type RenderInfoSnapshot } from './renderInfo'

// ————————————————————————————————————————————————————————————————
// The capture harness (dev only).
//
// A before/after comparison is only worth anything if both frames are the
// same place at the same instant under the same sky. Taken by hand they never
// were: the day lasts eight minutes and the clock kept running, the teleport
// toast sat on the windscreen, and a weather front could roll in between two
// screenshots. This puts the game in a stated pose and holds it there.
//
//   __pose({ station, distance, camera, hour, season, weather, hud })
//   __advance(steps, { dt, speedKmh })   more simulation, then one frame
//   __shot()                             PNG data URL of the canvas
//   __stats(rects)                       luma / colour statistics per rectangle
//   __frameDiff(rects)                   mean |Δluma| against the previous call
//   __measure()                          draws, shadow pass, programs, MiB, GPU ms
//   __baseline()                         every base pose that fits this window, with its statistics
//   __table()                            the cost table: 11 stations × 3 cameras × noon and night
//   __release()                          hand the game back
//
// and the same from the URL, for tabs nobody is typing into:
//   ?canon&capture&pose=B-nagoya-1300        (add &shot and/or &measure)
// The results land in data-pose / data-shot / data-measure on <html>, because
// automation often runs in an isolated JS world that cannot see `window.__pose`.
//
// THREE DECISIONS WORTH KNOWING
//
// 1. The animation loop is STOPPED while a pose is held, and frames are drawn
//    by hand. requestAnimationFrame is frozen in background and automation
//    tabs, so a harness that waited for the loop would wait for ever there;
//    and a loop left running would let the train roll off the pose on any
//    downhill. Physics never runs under a pose — only the presentation step.
//
// 2. It reaches into Game's PRIVATE state through a cast. Adding a public
//    capture API to Game.ts would have meant a dozen new methods in a file
//    several packages are rewriting at once. The price is that TypeScript
//    cannot see a rename, so `missingInternals` checks every name at install
//    and the harness refuses to run, by name, instead of misbehaving quietly.
//
// 3. A pose is never a preference. Setting the camera or the weather through
//    the game's own setters writes localStorage; everything a pose touches is
//    snapshotted and put back, so a capture session leaves the browser as it
//    found it (the reference-capture rule, worldHash.ts).
//
// WHAT IT CANNOT PIN: the passengers and the rain. Both are seeded from
// Math.random() when the Game is constructed — before this module exists — so
// who stands on a platform and where each streak falls differ from load to
// load. Everything static, the sky, the light and the clouds are repeatable.
// ————————————————————————————————————————————————————————————————

/** Everything this file touches behind Game's back. One list, checked at install. */
interface GameInternals {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  track: Track
  train: Train
  ride: { reset(): void }
  dayNight: DayNightCycle
  cab: CabInterior
  passengers: { endBoarding(): void }
  flow: { waiting: Float64Array }
  schedule: { resync(target: number, segmentProgress: number): void }
  controls: { syncNotch(n: number): void }
  ui: { setWeatherAuto(auto: boolean): void }
  scenery: object
  city: object
  season: Season
  weather: Weather
  weatherAuto: boolean
  cameraMode: CameraMode
  started: boolean
  running: boolean
  probe: unknown
  transfer: unknown
  physicsAccumulator: number
  wetLingerSeconds: number
  atmoTipShown: boolean
  railTipShown: boolean
  lookYaw: number
  lookPitch: number
  extYaw: number
  extAuto: boolean
  extLead: number
  extPitch: number
  platformStation: number
  platYaw: number
  platPitch: number
  start(): void
  setRunning(running: boolean): void
  step(dt: number): void
  applyAtmosphere(): void
  applyRailCondition(): void
  abortProbe(): void
  updateCameraFromTrain(): void
}

const INTERNAL_NAMES: readonly (keyof GameInternals)[] = [
  'renderer', 'scene', 'camera', 'track', 'train', 'dayNight', 'cab', 'passengers', 'flow', 'schedule', 'controls', 'ui',
  'scenery', 'city', 'season', 'weather', 'weatherAuto', 'cameraMode', 'started', 'running', 'probe', 'transfer',
  'physicsAccumulator', 'wetLingerSeconds', 'atmoTipShown', 'railTipShown', 'lookYaw', 'lookPitch', 'extYaw', 'extPitch', 'extAuto', 'extLead',
  'platformStation', 'platYaw', 'platPitch', 'start', 'setRunning', 'step', 'applyAtmosphere', 'applyRailCondition',
  'abortProbe', 'updateCameraFromTrain', 'ride',
]

/** Names from the list above that this build of Game no longer has. */
export function missingInternals(game: object): string[] {
  return INTERNAL_NAMES.filter((name) => !(name in game))
}

/**
 * Simulated seconds per settling step. The game itself never hands the
 * presentation step more than this (MAX_FRAME_DT in Game.ts), so nothing is
 * being asked to integrate over an interval it was not written for.
 */
const SETTLE_DT = 0.25
/** The frame that is actually drawn is one ordinary 60 Hz step past the settling. */
const FRAME_DT = 1 / 60
/** Train.ts's STATION_ZONE_HALF_WIDTH: how far past a marker the train must be before the next station becomes the target. */
const STOP_ZONE = 26

/**
 * Rectangles every capture can be measured on without choosing any. In
 * windscreen space (see frameStats.RectSpace), so they frame the same piece
 * of world whichever lens the cab is drawn with.
 */
export const STANDARD_RECTS: Readonly<Record<string, RectSpec>> = Object.freeze({
  /** The whole glass. */
  windscreen: { x0: 0, y0: 0, x1: 1, y1: 1, space: 'windscreen' },
  /** Its central 70 % — where no persistent HUD is allowed to sit. */
  'glass-centre': { x0: 0.15, y0: 0.15, x1: 0.85, y1: 0.85, space: 'windscreen' },
  /** Top third: sky, in every pose that has one. */
  'glass-upper': { x0: 0, y0: 2 / 3, x1: 1, y1: 1, space: 'windscreen' },
  /** Bottom third: track bed and near ground. */
  'glass-lower': { x0: 0, y0: 0, x1: 1, y1: 1 / 3, space: 'windscreen' },
  /** Everything below the glass, across its width: the desk. The out-of-range y is clamped to the screen edge. */
  desk: { x0: 0, y0: -10, x1: 1, y1: -0.04, space: 'windscreen' },
})

export interface StatsOptions {
  /** Measure buffer pixels as they are, without reducing them to CSS pixels first. */
  native?: boolean
}

export interface StatsFrame {
  camera: CameraMode
  bufferWidth: number
  bufferHeight: number
  pixelRatio: number
  /** Buffer pixels averaged into each sample. */
  cell: number
  /** The glass in NDC, or null outside the cab. */
  windscreen: NdcBox | null
}

export type RectResult = (RectStats & { box: NdcBox; px: { x: number; y: number; w: number; h: number } }) | { error: string }

export interface StatsReport {
  frame: StatsFrame
  rects: Record<string, RectResult>
}

export interface AppliedPose {
  pose: ResolvedPose
  /** Where that put the train and the eye. */
  progress: number
  distanceToTarget: number
  currentStation: string
  targetStation: string
  trainState: string
  eye: [number, number, number]
  /** The scenario the world fingerprint would record. */
  seed: string
  render: RenderInfoSnapshot
}

export interface ShotOptions {
  /**
   * Draw the frame as the page shows it rather than as the buffer holds it:
   * the station camera's desaturation is a CSS filter on the canvas, and the
   * rain on the glass is a second canvas on top. Off by default — the
   * statistics are taken from the buffer, and a shot should match them.
   */
  composite?: boolean
  /** Also save it under this file name. */
  download?: string
}

/** One base pose as measured: what the manifest of a capture session records. */
export interface BaselineEntry {
  id: string
  block: BasePose['block']
  viewport: readonly [number, number]
  pose: ResolvedPose
  render: RenderInfoSnapshot
  windscreen: NdcBox | null
  rects: Record<string, RectStats | { error: string }>
}

export interface BaselineReport {
  /** CSS size of the canvas the poses were taken at. */
  viewport: [number, number]
  pixelRatio: number
  taken: BaselineEntry[]
  /** Base poses left out because they belong to another window size. */
  skipped: string[]
}

export interface CaptureHarness {
  pose(input: PoseInput | string): AppliedPose
  advance(steps?: number, opts?: { dt?: number; speedKmh?: number }): RenderInfoSnapshot
  shot(opts?: ShotOptions): string
  stats(rects?: RectSpec[] | Record<string, RectSpec>, opts?: StatsOptions): StatsReport
  frameDiff(rects?: RectSpec[] | Record<string, RectSpec>): Record<string, number | null>
  measure(opts?: MeasureOptions): Promise<MeasureReport>
  baseline(opts?: { ids?: readonly string[] }): BaselineReport
  table(opts?: { grid?: typeof COST_TABLE_GRID; samples?: number }): Promise<CostRow[]>
  release(): void
  readonly held: boolean
}

export function installCaptureHarness(game: Game): CaptureHarness | null {
  const missing = missingInternals(game)
  if (missing.length) {
    console.error(
      `[capture] Game ya no tiene: ${missing.join(', ')}. El arnés de captura lee esos campos privados por nombre ` +
        `(src/dev/captureHarness.ts, GameInternals): actualiza la lista y el arnés volverá a funcionar. No se instala.`,
    )
    document.documentElement.dataset.pose = JSON.stringify({ ok: false, error: `arnés sin instalar: faltan ${missing.join(', ')}` })
    return null
  }
  const g = game as unknown as GameInternals
  const root = document.documentElement

  // Taken now, straight after construction: the outside view's resting orbit
  // and the platform crowds as the game dealt them. A pose puts both back, so
  // it does not depend on what was done to the session before it.
  const restExtYaw = g.extYaw
  const restExtAuto = g.extAuto
  const restExtPitch = g.extPitch
  const crowd0 = g.flow.waiting.slice()

  let held = false
  /** What the session looked like before the first pose took it over; `release` puts it back. */
  let sessionBefore: { paused: boolean; hour: number; season: Season; weather: Weather; weatherAuto: boolean; camera: CameraMode } | null = null
  let lastFrames = new Map<string, Float32Array>()

  // ——— HUD ———
  // Everything the UI adds is a sibling of the canvas inside the mount, so
  // one rule hides all of it — including cards that do not exist yet. The two
  // canvases stay: the second is the rain on the glass.
  const mount = g.renderer.domElement.parentElement
  mount?.setAttribute('data-capture-root', '')
  const style = document.createElement('style')
  style.textContent = 'html[data-capture-hud="off"] [data-capture-root] > :not(canvas) { display: none !important; }'
  document.head.appendChild(style)
  const setHud = (on: boolean) => {
    if (on) delete root.dataset.captureHud
    else root.dataset.captureHud = 'off'
  }

  /** Runs `fn` and then puts localStorage back exactly as it was. */
  const withoutPersisting = <T>(fn: () => T): T => {
    let before: [string, string][] | null = null
    try {
      before = []
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key !== null) before.push([key, localStorage.getItem(key) ?? ''])
      }
    } catch {
      before = null // storage blocked: then nothing can be persisted either
    }
    try {
      return fn()
    } finally {
      if (before) {
        try {
          const keep = new Map(before)
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i)
            if (key !== null && !keep.has(key)) localStorage.removeItem(key)
          }
          for (const [key, value] of keep) if (localStorage.getItem(key) !== value) localStorage.setItem(key, value)
        } catch {
          // Nothing useful to do; the pose itself is already applied.
        }
      }
    }
  }

  const ensureStarted = () => {
    if (g.started) return
    // Through the real button when it is there, so the start screen goes away
    // the way it does for a player; straight to start() if the UI has changed.
    document.querySelector<HTMLButtonElement>('.start-overlay .btn-start')?.click()
    if (!g.started) g.start()
  }

  const hold = () => {
    if (!held) {
      sessionBefore = {
        paused: g.dayNight.paused,
        hour: g.dayNight.timeOfDay,
        season: g.season,
        weather: g.weather,
        weatherAuto: g.weatherAuto,
        camera: g.cameraMode,
      }
    }
    held = true
    // Stopping the loop draws one frame of whatever was there; ours follows.
    if (g.running) g.setRunning(false)
  }

  const renderInfoState = () => ({
    station: g.train.targetStationIndex,
    camera: g.cameraMode,
    shadowPass: g.dayNight.sunLight.castShadow,
  })

  /** One frame, by hand. No simulation: calling it twice draws the same picture twice. */
  const draw = (): RenderInfoSnapshot => {
    g.updateCameraFromTrain()
    g.renderer.shadowMap.needsUpdate = true
    g.renderer.render(g.scene, g.camera)
    return writeRenderInfo(g.renderer, renderInfoState())
  }

  const placeTrain = (p: ResolvedPose) => {
    const train = g.train
    // The same clean-up the tester teleport does: no half-open stop survives.
    g.transfer = null
    audio.stopMelodyLoop()
    g.passengers.endBoarding()
    train.jumpToApproach(p.stationIndex, p.distance)
    g.ride.reset()
    if (p.state === 'departed') {
      train.currentStationIndex = p.stationIndex
      train.targetStationIndex = (p.stationIndex + 1) % STATIONS.length
    } else if (p.state === 'stopped') {
      // Standing at the platform with the doors shut, as after a stop — minus
      // the stop's events: no toast, no score, no transfer planned.
      train.state = 'stopped'
      ;(train as unknown as { stoppedElapsed: number }).stoppedElapsed = 0
    }
    train.speedKmh = p.speedKmh
    g.physicsAccumulator = 0
    g.controls.syncNotch(0)
    // Platform crowds back to what the game dealt at start, so the settling
    // adds the same arrivals to the same people every time.
    g.flow.waiting.set(crowd0)
  }

  /** A jump is not a delay: the timetable reads ON TIME at the pose. */
  const resyncSchedule = () => {
    const train = g.train
    const len = g.track.getLength()
    const prevT = g.track.markerFor(train.currentStationIndex).tFraction
    const targetT = g.track.markerFor(train.targetStationIndex).tFraction
    const segLen = ((((targetT - prevT) % 1) + 1) % 1) * len || 1
    g.schedule.resync(train.targetStationIndex, Math.min(1, Math.max(0, 1 - train.distanceToTarget / segLen)))
  }

  const aim = (p: ResolvedPose) => {
    if (p.camera === 'cab') {
      g.lookYaw = p.yaw ?? 0
      g.lookPitch = p.pitch ?? 0
    } else if (p.camera === 'exterior') {
      g.extLead = 0
      g.extYaw = p.yaw ?? restExtYaw
      g.extAuto = p.yaw == null && p.pitch == null && restExtAuto
      g.extPitch = p.pitch ?? restExtPitch
    } else {
      // The station's own camera watches THIS station, whichever one the
      // train is heading for.
      g.platformStation = p.stationIndex
      g.platYaw = p.yaw ?? 0
      g.platPitch = p.pitch ?? 0
    }
  }

  /** Zeroes a private animation clock where the owner still has one. */
  const rewind = (owner: object) => {
    const o = owner as { time?: unknown }
    if (typeof o.time === 'number') o.time = 0
  }

  const pose = (input: PoseInput | string): AppliedPose => {
    const p = resolvePose(typeof input === 'string' ? poseFromText(input) : input)
    withoutPersisting(() => {
      ensureStarted()
      hold()
      if (g.probe) g.abortProbe()

      // The two one-off hint cards a pose would otherwise trigger by itself:
      // "the sky is yours" after 22 s of play, and the wet-rail explanation.
      g.atmoTipShown = true
      g.railTipShown = true

      // Clock first: the weather's strength depends on the hour.
      g.dayNight.paused = true
      g.dayNight.timeOfDay = p.hour

      // Scenario, with no front director to change it behind the capture.
      g.weatherAuto = false
      g.ui.setWeatherAuto(false)
      g.weather = p.weather
      g.wetLingerSeconds = 0
      game.setSeasonForCapture(p.season) // applies season AND weather
      const falling = p.weather === 'rain' || p.weather === 'storm'
      if (!falling && p.wetLinger > 0) {
        g.wetLingerSeconds = p.wetLinger
        g.applyRailCondition()
      }
      // The cloud lid eases in over seconds; a still wants it already there.
      g.dayNight.overcast = g.dayNight.overcastGoal
      // Lightning strikes on Math.random(). A frame that may or may not have
      // a flash in it cannot be compared with anything.
      g.dayNight.stormy = false
      g.dayNight.flash = 0

      placeTrain(p)
      game.setCameraMode(p.camera)
      aim(p)
      setHud(p.hud)

      // Everything that animates on its own clock starts from zero, so the
      // clouds and the blossom sway are where they were the last time.
      rewind(g.scenery)
      rewind(g.city)

      for (let left = p.settle; left > 1e-9; left -= SETTLE_DT) g.step(Math.min(SETTLE_DT, left))
      resyncSchedule()
      g.step(FRAME_DT)
    })
    lastFrames = new Map()
    // Twice, and the second is the one reported. three builds the shadow
    // pass's depth programs from the PREVIOUS frame's light state, so the
    // first frame after any change of lighting (here: the headlight going out
    // on the first step of a session) still links four more on the next one.
    // Measured, not assumed: 68 programs after one draw, 72 after two, 72 ever after.
    draw()
    const render = draw()
    const eye = g.camera.position
    const applied: AppliedPose = {
      pose: p,
      progress: g.train.progressFraction,
      distanceToTarget: g.train.distanceToTarget,
      currentStation: STATIONS[g.train.currentStationIndex].id,
      targetStation: STATIONS[g.train.targetStationIndex].id,
      trainState: g.train.state,
      eye: [eye.x, eye.y, eye.z],
      seed: WORLD_SEED,
      render,
    }
    root.dataset.pose = JSON.stringify({ ok: true, ...applied })
    return applied
  }

  const advance = (steps = 1, opts: { dt?: number; speedKmh?: number } = {}): RenderInfoSnapshot => {
    hold()
    const dt = opts.dt ?? FRAME_DT
    const train = g.train
    const len = g.track.getLength()
    for (let i = 0; i < Math.max(0, Math.floor(steps)); i++) {
      if (opts.speedKmh !== undefined) {
        // Moved by hand rather than by the physics, on purpose: a clip at a
        // stated speed must not accelerate, obey a grade or stop at stations.
        train.speedKmh = opts.speedKmh
        train.progressFraction = (((train.progressFraction + (opts.speedKmh * SPEED_SCALE * dt) / len) % 1) + 1) % 1
        let past = train.progressFraction - g.track.markerFor(train.targetStationIndex).tFraction
        past -= Math.round(past)
        if (past * len > STOP_ZONE) {
          train.currentStationIndex = train.targetStationIndex
          train.targetStationIndex = (train.targetStationIndex + 1) % STATIONS.length
          train.announcedArriving = false
        }
      }
      g.step(dt)
    }
    return draw()
  }

  const windscreenBox = (): NdcBox | null => {
    if (g.cameraMode !== 'cab') return null
    // windscreenNdc projects through matrices that render() refreshes; do it
    // here as well so a call straight after a look change is not a frame old.
    g.cab.group.updateMatrixWorld(true)
    g.camera.updateMatrixWorld()
    g.camera.matrixWorldInverse.copy(g.camera.matrixWorld).invert()
    const box = { x0: 0, y0: 0, x1: 0, y1: 0 }
    g.cab.windscreenNdc(g.camera, box)
    return box
  }

  /**
   * Draws a frame and reads it back in the same task. That order is what makes
   * this work without `?capture`: the drawing buffer is only cleared after the
   * browser has composited it, which cannot happen before this returns.
   */
  const readFrame = () => {
    draw()
    const gl = g.renderer.getContext()
    const width = gl.drawingBufferWidth
    const height = gl.drawingBufferHeight
    const pixels = new Uint8Array(width * height * 4)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    return { pixels, width, height }
  }

  const crop = (frame: { pixels: Uint8Array; width: number }, px: { x: number; y: number; w: number; h: number }) => {
    const out = new Uint8Array(px.w * px.h * 4)
    for (let row = 0; row < px.h; row++) {
      const from = ((px.y + row) * frame.width + px.x) * 4
      out.set(frame.pixels.subarray(from, from + px.w * 4), row * px.w * 4)
    }
    return out
  }

  const named = (rects: RectSpec[] | Record<string, RectSpec> | undefined): [string, RectSpec][] => {
    if (!rects) return Object.entries(g.cameraMode === 'cab' ? STANDARD_RECTS : { frame: { x0: -1, y0: -1, x1: 1, y1: 1, space: 'ndc' } as RectSpec })
    if (Array.isArray(rects)) return rects.map((r, i) => [r.name ?? String(i), r])
    return Object.entries(rects)
  }

  /** Resolves every rectangle against one frame; `visit` gets the bytes of each that is on screen. */
  const eachRect = (
    rects: RectSpec[] | Record<string, RectSpec> | undefined,
    cell: number,
    visit: (name: string, bytes: Uint8Array, px: { x: number; y: number; w: number; h: number }, box: NdcBox) => void,
    fail: (name: string, error: string) => void,
  ) => {
    const windscreen = windscreenBox()
    const frame = readFrame()
    for (const [name, rect] of named(rects)) {
      const box = rectToNdc(rect, windscreen ? 'windscreen' : 'ndc', windscreen)
      if (!box) {
        fail(name, 'rectángulo en espacio «windscreen» fuera de la cabina')
        continue
      }
      const px = ndcToBuffer(box, frame.width, frame.height)
      if (px.w < cell || px.h < cell) {
        fail(name, 'rectángulo fuera de pantalla o más pequeño que una muestra')
        continue
      }
      visit(name, crop(frame, px), px, box)
    }
    return { windscreen, frame }
  }

  const cellFor = (native: boolean | undefined) => (native ? 1 : Math.max(1, Math.round(g.renderer.getPixelRatio())))

  const stats = (rects?: RectSpec[] | Record<string, RectSpec>, opts: StatsOptions = {}): StatsReport => {
    const cell = cellFor(opts.native)
    const out: Record<string, RectResult> = {}
    const { windscreen, frame } = eachRect(
      rects,
      cell,
      (name, bytes, px, box) => {
        const s = rectStats(bytes, px.w, px.h, cell)
        out[name] = s ? { ...s, box, px } : { error: 'sin muestras' }
      },
      (name, error) => {
        out[name] = { error }
      },
    )
    return {
      frame: {
        camera: g.cameraMode,
        bufferWidth: frame.width,
        bufferHeight: frame.height,
        pixelRatio: g.renderer.getPixelRatio(),
        cell,
        windscreen,
      },
      rects: out,
    }
  }

  const frameDiff = (rects?: RectSpec[] | Record<string, RectSpec>): Record<string, number | null> => {
    const cell = cellFor(false)
    const out: Record<string, number | null> = {}
    const now = new Map<string, Float32Array>()
    eachRect(
      rects,
      cell,
      (name, bytes, px) => {
        const grid = lumaGrid(bytes, px.w, px.h, cell)
        now.set(name, grid)
        const before = lastFrames.get(name)
        const d = before ? meanAbsDiff(before, grid) : null
        out[name] = d === null ? null : Math.round(d * 1000) / 1000
      },
      (name) => {
        out[name] = null
      },
    )
    lastFrames = now
    return out
  }

  const shot = (opts: ShotOptions = {}): string => {
    draw()
    const canvas = g.renderer.domElement
    let url: string
    if (opts.composite) {
      const flat = document.createElement('canvas')
      flat.width = canvas.width
      flat.height = canvas.height
      const ctx = flat.getContext('2d')!
      const filter = getComputedStyle(canvas).filter
      if (filter && filter !== 'none' && 'filter' in ctx) ctx.filter = filter
      ctx.drawImage(canvas, 0, 0)
      ctx.filter = 'none'
      for (const layer of mount?.querySelectorAll('canvas') ?? []) {
        if (layer === canvas || getComputedStyle(layer).display === 'none') continue
        ctx.drawImage(layer, 0, 0, flat.width, flat.height)
      }
      url = flat.toDataURL('image/png')
    } else {
      url = canvas.toDataURL('image/png')
    }
    if (opts.download) {
      const a = document.createElement('a')
      a.href = url
      a.download = opts.download
      a.click()
    }
    return url
  }

  const measure = (opts?: MeasureOptions): Promise<MeasureReport> =>
    measureFrame(
      {
        renderer: g.renderer,
        scene: g.scene,
        camera: g.camera,
        sunLight: g.dayNight.sunLight,
        describe: () => ({
          version: __APP_VERSION__,
          commit: __APP_COMMIT__,
          seed: WORLD_SEED,
          station: STATIONS[g.train.targetStationIndex].id,
          distanceToTarget: Math.round(g.train.distanceToTarget * 10) / 10,
          camera: g.cameraMode,
          hour: Math.round(g.dayNight.timeOfDay * 100) / 100,
          clockPaused: g.dayNight.paused,
          season: g.season,
          weather: g.weather,
          weatherAuto: g.weatherAuto,
          held,
          gfx: activeGfxFlags(),
          dprFlag: GFX.dpr,
        }),
      },
      opts,
    )

  /**
   * Every base pose whose format is the window's current one, each with the
   * statistics of the standard rectangles. A base pose names its viewport and
   * a page cannot resize its own window, so the two formats of the protocol
   * are two calls: size the window, call this, size it again, call it again.
   */
  const baseline = (opts: { ids?: readonly string[] } = {}): BaselineReport => {
    const canvas = g.renderer.domElement
    const viewport: [number, number] = [canvas.clientWidth, canvas.clientHeight]
    const taken: BaselineEntry[] = []
    const skipped: string[] = []
    for (const base of BASE_POSES) {
      if (opts.ids && !opts.ids.includes(base.id)) continue
      if (base.viewport[0] !== viewport[0] || base.viewport[1] !== viewport[1]) {
        skipped.push(base.id)
        continue
      }
      const applied = pose(poseOf(base))
      const s = stats()
      const rects: BaselineEntry['rects'] = {}
      for (const [name, r] of Object.entries(s.rects)) {
        if ('error' in r) rects[name] = r
        else {
          // The pixel box is this window's business, not the pose's.
          const { box: _box, px: _px, ...numbers } = r
          rects[name] = numbers
        }
      }
      taken.push({ id: base.id, block: base.block, viewport: base.viewport, pose: applied.pose, render: applied.render, windscreen: s.frame.windscreen, rects })
    }
    return { viewport, pixelRatio: g.renderer.getPixelRatio(), taken, skipped }
  }

  /**
   * The cost table, one row per pose of the grid.
   *
   * Two passes, and the order matters. `__measure()` forces the sun's shadow
   * on and off, which makes three link the other lighting variant of every
   * material in view — programs the game itself would not have at that point.
   * So the two CUMULATIVE columns (programs linked, texture bytes on the GPU)
   * are taken on a first pass that only poses, the way a session would grow
   * them, and the measuring happens on a second pass that can no longer
   * contaminate either. Run it on a fresh load, or both start from wherever
   * the session already was.
   */
  const table = async (opts: { grid?: typeof COST_TABLE_GRID; samples?: number } = {}): Promise<CostRow[]> => {
    const poses = costTablePoses(opts.grid ?? COST_TABLE_GRID)
    const grown = new Map<string, { programs: number; textureMib: number | null }>()
    for (const { id, ...input } of poses) {
      const programs = pose(input).render.programs
      grown.set(id, { programs, textureMib: textureInventoryOf(g.renderer, g.scene).uploadedMib })
    }
    const rows: CostRow[] = []
    for (const { id, ...input } of poses) {
      const applied = pose(input)
      const m = await measure({ samples: opts.samples })
      rows.push({
        id,
        station: applied.pose.station,
        camera: applied.pose.camera,
        hour: applied.pose.hour,
        draws: m.draws,
        triangles: m.triangles,
        shadowActive: m.shadow.active,
        shadowDraws: m.shadow.draws,
        shadowTriangles: m.shadow.triangles,
        programs: grown.get(id)?.programs ?? m.programs,
        textureMib: grown.get(id)?.textureMib ?? null,
        gpuMs: m.gpuMs,
        cpuRenderMs: m.cpuRenderMs,
      })
    }
    root.dataset.costTable = JSON.stringify(rows)
    return rows
  }

  /**
   * Hands the game back as it was found: the clock, the season, the sky, who
   * directs the weather and the camera all return to what they were before
   * the first pose. The train stays where the last pose put it — like a
   * teleport, there is no "where it would have been" to go back to.
   */
  const release = () => {
    if (!held) return
    held = false
    setHud(true)
    const was = sessionBefore
    sessionBefore = null
    withoutPersisting(() => {
      if (was) {
        g.dayNight.paused = was.paused
        g.dayNight.timeOfDay = was.hour
        g.weatherAuto = was.weatherAuto
        g.ui.setWeatherAuto(was.weatherAuto)
        g.weather = was.weather
        g.wetLingerSeconds = 0
        // Also recomputes what a pose overrides by hand — lightning, above all.
        game.setSeasonForCapture(was.season)
        game.setCameraMode(was.camera)
      } else {
        g.applyAtmosphere()
      }
    })
    if (g.started && !g.running) g.setRunning(true)
  }

  const harness: CaptureHarness = {
    pose,
    advance,
    shot,
    stats,
    frameDiff,
    measure,
    baseline,
    table,
    release,
    get held() {
      return held
    },
  }

  const w = window as unknown as Record<string, unknown>
  w.__pose = pose
  w.__advance = advance
  w.__shot = shot
  w.__stats = stats
  w.__frameDiff = frameDiff
  w.__measure = measure
  w.__baseline = baseline
  w.__table = table
  w.__release = release
  w.__poses = BASE_POSES
  w.__rects = STANDARD_RECTS

  // The URL form. Run now, in this task, like `?checkWorld`: nothing here may
  // wait on a frame callback, because in an automation tab there are none.
  const params = new URLSearchParams(location.search)
  if (params.has('pose')) {
    try {
      const applied = pose(params.get('pose') ?? '')
      root.dataset.pose = JSON.stringify({ ok: true, ...applied, stats: stats() })
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      console.error(`[capture] ${error}`)
      root.dataset.pose = JSON.stringify({ ok: false, error })
    }
  }
  if (params.has('shot')) root.dataset.shot = shot()
  if (params.has('measure')) void measure().catch((err) => console.error('[capture] __measure', err))

  root.dataset.captureHarness = 'ready'
  return harness
}

/** A string given to `__pose()` is read with the URL grammar, so `__pose('E-tokyo-cctv')` works from the console. */
function poseFromText(text: string): PoseInput {
  const base = findBasePose(text)
  if (base) return poseOf(base)
  const parsed = parsePoseParam(text)
  if (!parsed) throw new Error('pose: vacía')
  return parsed
}

export { BASE_POSES }
