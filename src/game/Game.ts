import { gardenStrip, reliefWeight } from './gardenStrip.ts'
import { fitMountainRoad } from './mountainSurface.ts'
import { passport } from './passport'
import { precisionService } from './gameCenter'
import { readSkyClock, saveSkyClock } from './skyClock'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Track, RailTubeCurve, CatenaryCurve, HILL_PEAK, EMBANKMENT, BASE_GROUND_Y, embankmentSurface, groundHeightAt, terrainRelief, trenchPortalOffset } from './Track'
import { buildBallastBed, ribbonIndicesPlusFirst, nextWetness, wetMultiplier, SLEEPER_PITCH, SLEEPER_WOOD, SLEEPERS_PER_TILE, WET, type BedSample } from './trackBed'
import { makeSleeperGeometry, makeSleeperTexture } from './sleeperTexture'
import { makeBallastBedTexture } from './signage'
import { arcStarts, arcVisible, SLEEPER_ARCS } from './trackArcs'
import { isStopSleeper } from './trackBed'
import { filteredArcFocal, filterSleepers, prepareStopGuides } from './sleeperFilter.ts'
import { focalPixels } from './projectedSize'
import { Train, notchLabel, MAX_NOTCH, MIN_NOTCH, MAX_SPEED_KMH, SPEED_SCALE, OPEN_INSTANT_SECONDS, OPEN_QUICK_SECONDS, CLOSE_HURRY_SECONDS, railAdvisoryKmh, isSharpDeparture, type DoorActionInfo, type RailCondition } from './Train'
import { WindshieldFX } from './WindshieldFX'
import { WindscreenClip } from './windscreenClip.ts'
import { PlatformCutaway } from './platformCutaway'
import { City, PLATFORM_GEOM } from './City'
import { CCTV_AIM, CCTV_BACK, CCTV_HEIGHT, CCTV_LATERAL, CCTV_PITCH_MAX, CCTV_PITCH_MIN, CCTV_YAW_LIMIT } from './cctvMount'
import { Passengers, type PassengerContext } from './Passengers'
import { creditCrossings, type StopTransfer } from './thresholdWalk'
import { timeBuild } from './buildTimes'
import { Precipitation } from './Precipitation'
import { CAB_EYE_Y } from './stopDiamond'
import { TrainConsist, CAB_OFFSET, CAR_OFFSETS, CONTACT_WIRE_Y, CONSIST_LEN } from './TrainConsist'
import { TrainRide } from './trainRide'
import { PassingLine, PassingService, mastShift } from './passingLine'
import { PassingTrack } from './PassingTrack'
import { getLampContact, getRideMotion } from './rideSettings'
import { ReadingLamp } from './readingLamp'
import { controlHaptic, passingHaptic, railHaptic, stopRideHaptics } from './rideHaptics'
import { interpolateLoopProgress, shortestLoopDelta, stepAlpha } from './renderInterp'
import { CabInterior, CAB_FRAMING } from './CabInterior'
import { CabDriver } from './CabDriver'
import { SeatedDriver } from './SeatedDriver'
import { DriverVisibility } from './driverVisibility'
import { ExteriorDriver } from './ExteriorDriver'
import type { DriverInput } from './driverGestures'
import { measureFraming, readHudRects, solveFraming, type Framing, type FramingInput } from './framing'
import { RouteVisibility } from './routeVisibility'
import { requestedSectors, sectorizeWorld, setSectorsEnabled, type SectorizeReport } from './sectorize'
import {
  graphicsProbeSegment,
  NOON_PORTAL_LINGER_SECONDS,
  NOON_PROBE_LEGS,
  NOON_PROBE_PLACES,
  NOON_PROBE_ROUTE,
  NOON_PROBE_SCENE,
  NOON_TUNNEL_LANDING_UNITS,
  noonProbeLeg,
  noonProbeSegment,
  probeLegPlan,
} from './probePlan'
import { AmbienceTrack, GROUND_NIGHT_LOOKAHEAD, GroundToneSwap, darkGroundSoak, groundToneSet, nightGroundTint } from './zoneAmbience'
import { ATMO_UNIFORMS, HAZE_GROUND_EXTRA, HAZE_SCALE_HEIGHT, MORNING_MIST_GROUND, SUN_HAZE_TINT, atmosphereStrengths, findUnhazed, installAtmosphere, newAtmosphereInput, type AtmosphereInput } from './atmosphere'
import { doubleFields } from './doubleFields'
import { GlowCards, wetShownOf } from './glowCards'
import { SODE_FRONT_GROUPS, hangSodeSigns, sodeFacadeFronts, sodeLot, type SodeFront } from './neonAtlas'
import { ObstacleGrid, POOL_WALL_FROM, STREET_OBSTACLE_GROUPS, STREET_SOFT_GROUPS, planStreetSpots, streetBustle, streetCorridorMask, streetGroundSampler, zoneOfT } from './streetLife'
import { fabricBlocks, getFabricLots, getFabricReservations } from './cityFabricTypes'
import { FACADE_STOPS_UNIFORM, prepareFacadeStatic } from './facadeShader'
import { ArtPass021, type ArtPass021Report } from './ArtPass021'
import { ArtPass023, type ArtPass023Report } from './ArtPass023'
import { Matsuri } from './Matsuri'
import { NaraDeer } from './NaraDeer'
import { junctionFrame, junctionLift, junctionReserve, junctionT, refineRailRings } from './junctionLayout'
import { buildJunction } from './Junction'
import { buildJunctionShops } from './JunctionShops'
import { RoadTraffic } from './RoadTraffic'
import { NagoyaShops } from './NagoyaShops'
import { NAGOYA, SHOPS } from './nagoyaLayout'
import { TakayamaGrove } from './TakayamaGrove'
import { TempleSites } from './TempleSites'
import { payphones } from './payphoneLayout'
import { MountainStops, mountainObstacles } from './MountainStops'
import { Hiroshima } from './Hiroshima'
import { reservePlaces } from './placePlots'
import { LocalViews } from './LocalViews'
import { NEIGHBOUR_LIMIT } from './matsuriStreet'
import { STALLS, TAKAYAMA } from './matsuriLayout'
import { artPlatformObstacles } from './artStations'
import { hybridModelLodDistance, setHybridModelFocal, type HybridPassengerReport } from './HybridPassengers021'
import { StationKit, stationKitPlan } from './StationKit'
import { ShellClearance, recordStationKit } from './stationShells'
import { auditShellClearance, enforceShellClearance } from './shellAudit'
import type { StationKitReport } from './stationKitContract'
import { NEON_SIGNS } from './Scenery'
import { platformSound } from './platformSound'
import type { CameraMode } from './cameraModes'
import { PerfLog, setActivePerfLog, perfMark, perfPhase, perfHeadline } from './PerfLog'
import { drawDistance } from './drawDistance'
import { PassengerFlow, TRAIN_CAPACITY } from './PassengerFlow'
import { Schedule, ON_TIME_TOLERANCE, LATE_TOLERANCE, type ScheduleLevel } from './Schedule'
import { registerPool, applySeasonToPool, overcastTarget, precipProfile, type Season, type Weather, type SeasonalPool } from './Seasons'
import { WORLD_SEED, worldStream } from './Rng'
import { CANONICAL_SCENARIO, FORCE_CANONICAL, tagGroup, type WorldScenario } from './worldHash'
import { GFX, OPAQUE_ORDER, activeGfxFlags } from './gfxFlags'
import { CAB_VIEW_EVENT, getCabView, getCabViewSource } from './cabView'
import { catenaryMasts, enforcePoleClearance, platformStops, poleClearanceReport, utilityPoles, POLE_CLEARANCE } from './poleLayout'
import { fabricBalconies } from './cityFabricLayout'
import { writeRenderInfo } from '../dev/renderInfo'
import { TextureUploadWatch } from './textureWatch'
import { registerWarmupObject, startWarmup } from './warmup'
import { Scenery, levelCrossingT } from './Scenery'
import { DayNightCycle, ENVIRONMENT_ENCLOSED } from './DayNightCycle'
import { QUALITY, renderPixelRatio } from './quality'
import { audio } from '../audio/AudioEngine'
import { Controls } from '../ui/Controls'
import { ViewDoubleTap } from '../ui/lookDrag'
import { UI } from '../ui/UI'
import { DriveCoach } from '../ui/driveCoach'
import { CabLesson } from '../ui/cabLesson'
import '../ui/cabLesson.css'
import { APPROACH_BOARD_UNITS, passageSpeeds } from './approachCard'
import '../ui/driveCoach.css'
import { WIDE_HUD_CLASS, refitToHud } from '../ui/cabViewHud'
import { QuietJourney } from './QuietJourney'
import { STATIONS, nextStationIndex, COAST_SPAN, spanKm } from '../data/stations'
import { getStationMelody, DOOR_CHIME_OPEN, DOOR_CHIME_CLOSE, BOARDING_DONE_CUE } from '../data/melodies'
import { stationJingle } from '../data/jingles'
import { makeBallastTexture, makeTracksideWearTexture, WINDOW_DUSK_UNIFORM } from './signage'
import { setNearRowLamp } from './nearRow.ts'
import { createTerrainMaterial, setTerrainCctv, setTerrainSeason, setTerrainSnow, warmTerrain, EMBANKMENT_UV_TILE, NO_WEAR_LATERAL } from './terrainMaterial'
import { GROUND_TONE_FADE_FAR, GROUND_TONE_FADE_NEAR, PARCEL, PARCEL_CROSSINGS, TERRAIN_ALBEDO, TERRAIN_BASE, relAlbedo, writeGroundTone } from './terrainArt'
// The shell: safe storage, the error/notice screens and the wake lock. Kept as
// their own import lines (and the value lists below apart from the type
// imports above) so they do not collide with edits to the lines above.
import { writePref, readEnumPref, readFlagPref, readCountPref } from '../storage'
import { showFatalError, graphicsLost, graphicsRestored, bootTiming } from '../boot'
import { ScreenWakeLock } from '../boot/wakeLock'
import { FrameClock, FrameLoop } from '../boot/frameLoop'
import { SEASONS, WEATHERS } from './Seasons'
import { CAMERA_MODES, DRIVER_PITCH, driverWindowFov, exteriorLateral, showaYaw } from './cameraModes'
import { orbitProgress, TunnelCamera, TunnelCull } from './tunnelCamera'
import { CrossingCinema, crossingFov, type CinemaState } from './crossingCinema'
import { getCinemaMode } from './cinemaSettings'
import { SCHEDULE_LEVELS } from './Schedule'
import { t, getLocale, onLocaleChange } from '../i18n'
import { tt } from '../i18n/tester'
import { isTesterMode } from '../tester'
import { Trackside } from './Trackside'
import { frameDrivesAmbient, melodyStartsAfterChime } from './pauseAudio'
import { playerSceneChange } from './probeGuard'
import { CHECK_SPEED, RideCheck, type CheckViewer } from './rideCheck'
import { skipRefreshesScore } from './skipScore'
import { startsNewLap } from './lapResults'

const LOOK_YAW_LIMIT = 1.2 // ~69°, enough to look out the side windows
const LOOK_PITCH_LIMIT = 0.55
const LAP_PITCH_LIMIT = 66 * Math.PI / 180

// Fixed-timestep physics: train integration/scoring must be identical
// regardless of device frame rate. FIXED_DT matches the original ~60Hz
// tuning (notch accel/brake tables, stop-zone width) so play feel doesn't
// shift; MAX_FRAME_DT/MAX_CATCHUP_STEPS bound how much simulated time a
// single stall (GC pause, tab hitch) can demand, so a long stall spreads
// its catch-up over a couple of frames instead of freezing the render loop.
const FIXED_DT = 1 / 60
const MAX_FRAME_DT = 0.25
const MAX_CATCHUP_STEPS = 15
// The picture is drawn BETWEEN the last two physics states (renderInterp.ts),
// so a frame that owes zero steps still moves and one that owes two does not
// lurch. A gap between those two states wider than this many world units
// cannot be one step's travel — top speed covers about half a unit — so it is
// a jump (the tester sheet, a probe leg, a dev console) and is drawn at its
// landing point instead of being blended across the ring.
const INTERP_SNAP_UNITS = MAX_SPEED_KMH * SPEED_SCALE * FIXED_DT * 4

const CAMERA_KEY = 'yamanote-camera'
const SCHEDULE_KEY = 'yamanote-schedule'
const INTERRUPT_TIP_KEY = 'yamanote-tip-interrupt'
/** Punctuality points: on time pays, late costs, and the cap keeps one bad stop from ruining a lap. */
const ON_TIME_POINTS = 40
const LATE_PENALTY_PER_SECOND = 2
const LATE_PENALTY_CAP = 90

const BEST_SCORE_KEY = 'yamanote-best-score'
const SEASON_KEY = 'yamanote-season'
const WEATHER_KEY = 'yamanote-weather'
const WEATHER_AUTO_KEY = 'yamanote-weather-auto'
const MUTE_KEY = 'yamanote-muted'
const ATMO_SEEN_KEY = 'yamanote-atmo-seen'
const RAIL_TIP_KEY = 'yamanote-tip-rail'

// ————————————————————————————————————————————————————————————————
// H3: the sky with a life of its own. In AUTO mode weather fronts arrive and
// pass on their own schedule — a Markov walk over the four states, with
// dwell times long enough that a front feels like an EVENT and short enough
// that a journey day can see several. Picking any specific weather
// in the panel takes manual control back; the AUTO chip hands it over again.
// ————————————————————————————————————————————————————————————————
const FRONT_CHAIN: Record<Weather, [Weather, number][]> = {
  clear: [['cloudy', 0.8], ['clear', 0.2]],
  cloudy: [['rain', 0.45], ['clear', 0.4], ['storm', 0.15]],
  rain: [['cloudy', 0.5], ['storm', 0.3], ['rain', 0.2]],
  storm: [['rain', 0.6], ['cloudy', 0.4]],
}
const FRONT_DWELL: Record<Weather, [number, number]> = {
  clear: [180, 360],
  cloudy: [120, 240],
  rain: [105, 210],
  storm: [60, 120],
}
/** The Kamakura coast arc of the loop (see Scenery.buildCoast) — where the sea is audible. */
const { from: BAY_T0, to: BAY_T1 } = COAST_SPAN
/** Arcade scoring per stop grade; perfects chain into a streak bonus. */
const GRADE_POINTS: Record<string, number> = { perfect: 100, good: 60, ok: 30 }
const STREAK_BONUS = 25
const STREAK_BONUS_CAP = 200
/** Door-work bonuses — the conductor half of the job. */
const DOOR_OPEN_INSTANT_POINTS = 30
const DOOR_OPEN_QUICK_POINTS = 15
const DOOR_CLOSE_SHARP_POINTS = 30
/** Orbit radius of the outside view, and what it aims at. */
const EXT_DISTANCE = 36
const EXT_FOCUS_Y = 2.8
/** Automatic viewing angle and manual elevation limits. */
const EXT_PITCH_MIN = 0.18
const EXT_INSPECT_PITCH = .018
const EXT_PITCH_MAX = 0.95
// The high rear view also defines the building setback used by the city.
// For the 301, start on the same unobstructed flank at Nagoya, looking
// towards the driving cab. Never reverse the orbit as door sides change.
const EXT_DEFAULT_YAW = -(Math.PI - 0.55)
/** How far past a platform the train must get before the platform camera hands over. */
const PLATFORM_HANDOVER_UNITS = 150
// The station camera's mount (lateral, height, back, pan/tilt) lives in
// cctvMount.ts: the station kit's contract keeps that view clear and has to
// read the same numbers. The lenses (68° for the cab and the orbit, the
// CCTV's 95°) live in framing.ts with the rule that fits the cab's to the HUD
// on wide screens.
/** Shared read-only up vector for camera solves — never mutated. */
const WORLD_UP = new THREE.Vector3(0, 1, 0)
/**
 * Sleeper jitter comes from the seed like the rest of the built world. The
 * weather-front timers in this file deliberately stay on Math.random(): they
 * are gameplay, not layout, and a front you can predict is a worse front.
 */
const tracksideRnd = worldStream('trackside')
/**
 * How far ahead of the cab the tunnel looks when deciding to restore the
 * far plane (world units). Restored this early the whole ring is drawing
 * again ~3.5 s before the portal at line speed — while the cab is still
 * fully enclosed and the fog still ends at 260, so the world fades back in
 * through the opening fog instead of popping into place at the exit
 * (Rubén saw the pop leaving at 95 km/h).
 */
const FAR_RESTORE_LOOKAHEAD = 110
const BOARDING_BASE_SECONDS = 5.5
const BOARDING_CROWD_SECONDS = 5.5
/** A skipped station can sting, but it must never wipe a good run. */
const SKIP_PENALTY_CAP = 120
/** What the air inside the tunnel looks like — warm-dark, sodium-tinged. */
const TUNNEL_FOG = new THREE.Color(0x16120d)
/** Scratch for the district tint — zoneAmbience hands back plain numbers. */
const ZONE_TINT = new THREE.Color()
/** The open-air fog colour of this frame, kept before the tunnel overrides it: the haze the sky's band and Fuji's foot dissolve into. */
const ATMO_HORIZON = new THREE.Color()
/** Scratch for the haze colour toward a low sun. */
const ATMO_SUN_TINT = new THREE.Color()
const ATMO_INPUT: AtmosphereInput = newAtmosphereInput(GFX.air === 'legacy')
const ATMO_STRENGTHS = { height: 0, sun: 0 }
/**
 * Game's numbers that are whole for whole drives and fractional after (the night, the wetness and the tunnel as
 * shown): doubles from birth (doubleFields.ts, in the constructor). test/doubleFields.test.ts holds this list.
 */
export const GAME_DOUBLE_FIELDS = ['nightShown', 'wetShown', 'tunnelF', 'viewTunnelF', 'lastTunnelAudioF'] as const
/** Colour multiplier of the plain and the embankment at full night (linear RGB). Winter keeps its own snow tint. */
const NIGHT_GROUND: readonly [number, number, number] = [0.56, 0.55, 0.7]
/**
 * Share of the ground-haze layer the exterior orbit keeps. Measured effect:
 * small — the pink veil of a dusk seen from outside is mostly the sky's own
 * horizon band, not this layer. Kept because from 40 u up it only ever adds.
 */
const EXTERIOR_GROUND_HAZE = 0.35
/** How much of a district's fog and sun tint gives way to the sunset (DayNightCycle.sunsetAir). */
const SUNSET_DISTRICT_YIELD = 0.85
/** Dev only: frames between two walks of the scene for fogged materials the haze missed. */
const ATMO_ASSERT_EVERY = 240

export class Game {
  private renderer: THREE.WebGLRenderer
  /** Readable so the dev fingerprint harness can walk the built world. */
  readonly scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private track: Track
  private readonly streetTrack: Track
  private readonly ride: TrainRide
  private readonly parallel?: PassingLine
  private readonly service?: PassingService
  private readonly passingTrack?: PassingTrack
  private readonly oncoming?: TrainConsist
  private readonly readingLamp = new ReadingLamp()
  private ambience: AmbienceTrack
  private glowCards!: GlowCards
  private train: Train
  private city: City
  private artPass021: ArtPass021
  private artPass023: ArtPass023
  /** The 0.2.4 railway corridor; null under `?corridor=off`. */
  readonly trackside: Trackside | null = null
  private canopyCut?: PlatformCutaway
  private stationKit: StationKit
  private readonly festival: Matsuri | null
  private readonly naraDeer: NaraDeer | null
  private readonly nagoyaShops: NagoyaShops | null
  private readonly takayamaGrove: TakayamaGrove | null
  private readonly templeSites: TempleSites | null
  private readonly mountainStops: MountainStops | null
  private readonly hiroshima?: Hiroshima
  private readonly quietJourney?: QuietJourney
  private readonly localViews?: LocalViews
  private readonly traffic: RoadTraffic | null
  private neighbourhoodTime = 0
  /**
   * What the station shells occupy, known before anything else is planted
   * (stationShells.ts): the pole lines, the scatter and the corridor all ask
   * it. Empty under `?stationkit=legacy`.
   */
  private shells: ShellClearance = ShellClearance.none
  private passengers: Passengers
  private scenery: Scenery
  private dayNight: DayNightCycle
  private precipitation: Precipitation
  private windshield!: WindshieldFX
  private consist!: TrainConsist
  private cabRig!: THREE.Group
  private cab!: CabInterior
  private driver!: CabDriver
  private seatedDriver?: SeatedDriver
  private exteriorDriver?: ExteriorDriver
  private driverVisibility?: DriverVisibility
  private readonly driverInput: DriverInput = {
    speedKmh: 0, notch: 0, doorsOpenAmount: 0, targetStationIndex: 0,
    distanceToStation: 0, enabled: true,
  }
  /**
   * Which eye the player is looking through. The train is only BUILT into the
   * world in the outside views, so the default cab view costs exactly what it
   * always did.
   */
  private cameraMode: CameraMode = readEnumPref(CAMERA_KEY, CAMERA_MODES.map((m) => m.id), 'cab')
  private readonly cinema = new CrossingCinema()
  private cinemaMode = getCinemaMode()
  // `?canon` pins season/weather/auto to the scenario the reference hashes are
  // quoted in, so a capture cannot silently inherit whatever this browser
  // profile was last left on. See CANONICAL_SCENARIO in worldHash.
  // Stored values are validated against the real lists: an id that no longer
  // exists used to reach `SEASONS.find(...)!` / `FRONT_CHAIN[weather]` and throw
  // on every launch, because the bad value stays stored.
  private season: Season = FORCE_CANONICAL ? CANONICAL_SCENARIO.season : readEnumPref(SEASON_KEY, SEASONS.map((s) => s.id), 'spring')
  private weather: Weather = FORCE_CANONICAL ? CANONICAL_SCENARIO.weather : readEnumPref(WEATHER_KEY, WEATHERS.map((w) => w.id), 'clear')
  /** Last rain/wind levels actually pushed to the audio engine — the per-frame profile only reaches it when they have moved. */
  private lastRainAudioLevel = -1
  private lastWindAudioLevel = -1
  private lastShoreAudioLevel = -1
  private lastTunnelAudioF = -1
  /** 0 = open air, 1 = inside the Dōtonbori tunnel — recomputed each frame from the cab's position. */
  private tunnelF = 0
  /**
   * The same factor at the EYE — what the picture (light, fog, far plane,
   * rain curtain) and acoustics read. The exterior lens can trail the cab
   * by a whole consist. A fixed platform camera stays in the open air.
   */
  private viewTunnelF = 0
  private wasInTunnel = false
  /** What the windshield overlay needs from the last precipitation profile. */
  private wsIntensity = 0
  private wsSnow = false
  /** H3 auto weather: on by default for a sky with a life of its own — off under `?canon`, where a front arriving mid-capture would move the sky under the measurement. */
  private weatherAuto = FORCE_CANONICAL ? CANONICAL_SCENARIO.weatherAuto : readFlagPref(WEATHER_AUTO_KEY, true)
  private frontTimer = 120 + Math.random() * 120
  /** Atmosphere-panel discovery: pulse + one hint until the player opens it once. */
  private atmoSeen = readFlagPref(ATMO_SEEN_KEY, false)
  private dismissAtmo?: () => void
  private atmoTipShown = false
  private railTipShown = readFlagPref(RAIL_TIP_KEY, false)
  private muted = readFlagPref(MUTE_KEY, false)
  /** Which station the perf log has already been told about — one mark per change, not per frame. */
  private lastMarkedStation = -1
  /** DayNightCycle's own starting hour, so the line starts already populated for it. */
  private readonly dayNightStartHour = 7.5
  private flow!: PassengerFlow
  private schedule!: Schedule
  /** Shown once, the first time the player cuts a boarding short. */
  private interruptTipShown = readFlagPref(INTERRUPT_TIP_KEY, false)
  /** Throttles the sprite refresh — the counts move slowly, the queue redraw is a DOM-free but non-trivial pass. */
  private waitingRefresh = 0
  /** Ground + embankment vertex-color pools, retinted per season alongside the vegetation. */
  private terrainPools: SeasonalPool[] = []
  /** Nara and Nishiki's green ground in spring and summer, the release candidate's in autumn and winter (D2-4; empty under `?greentone=legacy`). */
  private groundToneSwaps: { swap: GroundToneSwap; attr: THREE.BufferAttribute }[] = []
  private groundMat!: THREE.MeshStandardMaterial
  private embMat!: THREE.MeshStandardMaterial
  private ballastMat!: THREE.MeshStandardMaterial
  private wearMat!: THREE.MeshStandardMaterial
  private headlight!: THREE.SpotLight
  private controls: Controls
  private ui: UI
  private readonly coach: DriveCoach
  private readonly lesson: CabLesson
  private clock = new FrameClock()
  private started = false
  private rideCheck?: RideCheck
  /** Whether the WebGL animation loop is actually spinning (false = single static frame, no rAF). */
  private running = false
  /**
   * three's animation loop, behind a start/stop that is safe to call from
   * inside a frame — a bare `setAnimationLoop(null)` in there leaves a zombie
   * rAF and doubles the tick rate on resume (boot/frameLoop.ts has the story).
   * Stopping repaints once: the frame a paused game shows.
   */
  private loop = new FrameLoop(
    { setAnimationLoop: (callback) => this.renderer.setAnimationLoop(callback) },
    () => this.tick(),
    () => {
      // Not after a fatal error: the render may be the very thing that threw.
      if (!this.fatal) this.renderOnce()
    },
  )
  /** Between webglcontextlost and webglcontextrestored there is nothing to draw with. */
  private contextLost = false
  /** How many times that has happened to this Game — the performance log says so (see togglePerfRecording). */
  private contextLosses = 0
  /** «Resume» pressed while the context was lost — honoured when it comes back. */
  private resumeOnRestore = false
  /** The loop died on an exception and the error screen is up; nothing may restart it. */
  private fatal = false
  /** Held exactly while the loop runs: driving keeps the screen on, the pause menu lets the phone sleep. */
  private wakeLock = new ScreenWakeLock()
  /** Leftover real time not yet consumed by a fixed physics step. */
  private physicsAccumulator = 0
  /**
   * Where the picture sits between the previous physics state (0) and the
   * latest one (1): the blend the last step() placed the world with.
   *
   * KEPT between frames on purpose. A camera switch while paused re-places
   * the camera and nothing else — the consist, the headlight and the tunnel
   * air stay where the last frame of the loop put them — so it has to land on
   * that same frame's blend. Snapped back to 1 after each tick, that camera
   * would sit a fraction of a step ahead of the train it is framing, and
   * slide back by as much on the first frame after resuming.
   *
   * It is 1 until the loop first runs (the start screen) and again whenever
   * step() is called by hand (the dev harness), which is what keeps those at
   * the physics state itself.
   */
  private renderAlpha = 1
  private readonly skyClock = readSkyClock(FORCE_CANONICAL)
  private timeScale: number = this.skyClock.fixed === null ? this.skyClock.pace : 0
  private lookYaw = 0
  private lookPitch = 0
  private readonly viewTaps = new ViewDoubleTap()
  /** Outside-view orbit: yaw is free, pitch is fenced (see EXT_PITCH_*). */
  private extAuto = GFX.showa
  private extLead = 0
  private driverWindow = false
  private driverWindowTipShown = false
  private extYaw = GFX.showa ? showaYaw(Infinity) : EXT_DEFAULT_YAW
  private extPitch = GFX.showa ? DRIVER_PITCH : 0.42
  /** Which platform the standing camera is on — it lags the train's target on purpose. */
  private platformStation = 0
  private readonly platformMix = doubleFields({
    level: 0, pan: 0, stationDistance: 0, trainDistance: 0,
  }, ['level', 'pan', 'stationDistance', 'trainDistance'])
  /** Pan/tilt of the platform camera, relative to its mounted aim. */
  private platYaw = 0
  private platPitch = 0
  private lastDestinationIdx = -1
  /** What the sectorisation pass actually did — read by the dev harness. */
  private readonly routeVisibility = new RouteVisibility()
  sectorReport!: SectorizeReport
  /** Auditable cost and scope of the 0.2.1 visual vertical slice. */
  artReport!: ArtPass021Report
  /** Auditable incremental cost and scope of the 0.2.3 Nara green slice. */
  art023Report!: ArtPass023Report
  /** RC2 station shells: what was built, retired and checked (dev: `data-stationkit`). */
  stationKitReport!: StationKitReport
  /** The 0.2.1 figures' budget report; null with `?npc3d` off (the default: they are not built). */
  passengerArtReport!: HybridPassengerReport | null
  /** Seconds since the last `data-npc` (DEV, ≤ 1 Hz). */
  private npcReportAccum = 0
  /** Track fractions of the station markers, for the district of the eye's zone (streetLife.zoneOfT). */
  private streetMarkers: number[] = []
  /** Reused projected aperture, shared by the glass effects and the cab weather mask. */
  private readonly wsClip = new WindscreenClip()
  /** What the cab asks of the pane beyond the weather: frost, flare. */
  private readonly glassState = { frost: 0, flare: 0, flareX: 0, flareY: 0, coreMul: 1 }
  /** Blended 0..1 urbanity at the cab, refreshed each frame by f:ambience. */
  private zoneUrbanity = 0
  private readonly sunNdc = new THREE.Vector3()
  private lastCrossingPhase = false
  private readonly perf = import.meta.env.DEV && isTesterMode() ? new PerfLog() : null
  private score = 0
  /** The transfer in progress at a stop: people cross the doorway over time, not all at once. */
  private transfer: StopTransfer | null = null
  private perfectStreak = 0
  private bestScore = readCountPref(BEST_SCORE_KEY, 0)

  /**
   * Everything that decides WHICH world got built, for the fingerprint to
   * record alongside the hash. The seed is only half of it: the season
   * repaints twelve instance-colour buffers on the way in, so a hash without
   * its scenario is a number nobody can reproduce.
   */
  get scenario(): WorldScenario {
    return { seed: WORLD_SEED, season: this.season, weather: this.weather, weatherAuto: this.weatherAuto }
  }

  /**
   * Dresses the world in a season WITHOUT storing the preference — for the
   * reference capture, which walks all four and must leave the browser as it
   * found it. A capture that persisted its last season would hand the next
   * clean load a different world, which is how a winter capture once got
   * written down as the spring reference.
   */
  setSeasonForCapture(season: Season) {
    this.season = season
    this.applyAtmosphere()
  }

  constructor(mount: HTMLElement) {
    // Doubles from birth (doubleFields.ts): numbers that stay whole for whole drives and turn fractional at the first
    // dusk or the first tunnel mouth. Their first fraction rewrote Game's map there, and 25–36 functions that read
    // Game lost their optimized code in one frame (whole ring under --trace-deopt).
    doubleFields(this as unknown as Record<(typeof GAME_DOUBLE_FIELDS)[number], number>, GAME_DOUBLE_FIELDS)
    // QUALITY was resolved when its module loaded — before this line, which
    // is the point: MSAA belongs to the context being created right here and
    // cannot be changed afterwards. A new preference applies on reload.
    this.renderer = new THREE.WebGLRenderer({
      antialias: QUALITY.antialias,
      powerPreference: 'high-performance',
      // Screenshot harness only (?capture): keeps the drawing buffer
      // readable for canvas.drawImage-based captures. Costs memory/perf, so
      // never on by default — nobody plays with this flag. A tester tool: a
      // player's URL cannot switch it on, and a store build has no code for it.
      preserveDrawingBuffer:
        import.meta.env.DEV && isTesterMode() && new URLSearchParams(window.location.search).has('capture'),
    })
    // One fixed ratio for the whole session (quality.ts). Never adapted at
    // runtime: two laps are only comparable at the same ratio. `?dpr=` (dev
    // and tester mode only, see gfxFlags) overrides it so a probe can be
    // repeated with more pixels than the phone normally draws — that is how
    // headroom gets measured instead of assumed.
    this.renderer.setPixelRatio(GFX.dpr ?? renderPixelRatio())
    // Mobile GPUs dither blended gradients by default (GL_DITHER is on unless
    // someone turns it off), which speckled the soft cloud sprites into visible
    // static on phones. A no-op on desktop GPUs.
    this.applyOwnGlState()
    // 'low' has no shadow pass at all. The sun's own castShadow is gated on
    // the same field (DayNightCycle), so nothing is left asking for a map.
    this.renderer.shadowMap.enabled = QUALITY.shadows
    // PCFShadowMap explicitly: PCFSoftShadowMap is deprecated in three 0.185
    // and the renderer silently swaps it for exactly this, warning as it goes.
    // Same pixels as before — we simply stop believing we have soft shadows.
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    // The Shibuya trench and the exterior camera’s platform cutaway.
    this.renderer.localClippingEnabled = true
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.domElement.classList.add('game-canvas')
    mount.prepend(this.renderer.domElement)

    // A single generic, soft-lit environment map so metallic materials (rails,
    // signage frames, towers) pick up plausible reflections instead of
    // flat black — generated once, never regenerated per Marco's perf budget.
    // (The one exception is a restored GL context: see buildEnvironment.)
    this.buildEnvironment()
    // 0.15 is the night (and tunnel) value; under a high sun DayNightCycle
    // trims it every frame so the shade is lit by the sky, not by a room.
    this.scene.environmentIntensity = 0.15

    // Near plane at 0.3 (nearest cab prop sits ~0.5 away): 3x the depth
    // precision of the old 0.1, which is what made distant geometry shimmer.
    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.3, 9000)
    this.scene.add(this.camera)

    this.track = new Track()
    this.streetTrack = GFX.junction ? new Track(this.track) : this.track
    this.ride = new TrainRide(this.track, GFX.carriage)
    if (GFX.passing) {
      this.parallel = new PassingLine(this.track)
      this.service = new PassingService(this.parallel)
    }
    this.streetMarkers = STATIONS.map((_, s) => this.track.markerFor(s).tFraction)
    // The ring's air: each station marker carries its district's atmosphere
    // profile, and step() blends between them as the train moves.
    this.ambience = new AmbienceTrack(
      this.track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })),
    )
    this.train = new Train(this.track, {
      onDepartAnnounce: (cur, next) => {
        // The timetable changes target exactly when the train does: here,
        // with the doors shut and the train released — see Schedule.depart.
        this.schedule.depart(next)
        if (startsNewLap({ kind: 'departed', from: cur }, this.train.originStationIndex)) this.ui.clearStationResults()
        this.handleDepartAnnounce(next)
        this.applyRailCondition(next)
        if (this.started && !this.probe && !this.rideCheck && this.coach.completedStop()) {
          this.ui.reviewLesson()
        }
      },
      onArrivingAnnounce: (idx) => {
        perfMark('arriving')
        this.handleArrivingAnnounce(idx)
      },
      onStopped: (idx, result) => {
        if (this.rideCheck) return
        // Nobody moves yet — the stop only PLANS the transfer. People walk
        // through the doors while they are open (see updateTransfer), so
        // closing early really does leave them behind.
        const plan = this.flow.planStop(idx)
        const moving = plan.toAlight + plan.toBoard
        this.train.boardingSeconds = THREE.MathUtils.clamp(
          BOARDING_BASE_SECONDS + (moving / 40) * BOARDING_CROWD_SECONDS,
          BOARDING_BASE_SECONDS,
          BOARDING_BASE_SECONDS + BOARDING_CROWD_SECONDS * 2.2,
        )
        this.transfer = {
          station: idx,
          alightLeft: plan.toAlight,
          boardLeft: plan.toBoard,
          alighted: 0,
          boarded: 0,
          phase: 'waiting',
        }
        const gained = this.applyScore(result.grade)
        // Diagnostics drive the same train. Only the player's own arrivals
        // get a stamp, and a jump breaks the three-stop introductory service.
        const driving = this.started && !this.probe && !FORCE_CANONICAL
        const stamp = driving ? passport.record(idx, result.grade, result.errorUnits) : null
        const speeds = driving ? passageSpeeds(this.track, idx, this.train.boardPass) : null
        this.ui.showStopToast(idx, result, gained, driving && passport.latestMilestone > 0, stamp?.improved, speeds)
        this.ui.setStationResult(idx, result.grade)
        // Punctuality is scored separately from stopping accuracy: they are
        // two different skills and conflating them hides which one you failed.
        const beforeTime = this.score
        const delay = this.schedule.arrive(idx, this.train.boardingSeconds)
        if (driving) precisionService.stop(idx, result, delay, this.schedule.level, this.train.railCondition)
        else precisionService.interrupt()
        if (delay <= ON_TIME_TOLERANCE) {
          this.score += ON_TIME_POINTS
        } else if (delay > LATE_TOLERANCE) {
          this.score = Math.max(0, this.score - Math.min(LATE_PENALTY_CAP, Math.round((delay - LATE_TOLERANCE) * LATE_PENALTY_PER_SECOND)))
        }
        this.commitScore()
        this.ui.showPunctualityToast(delay, this.score - beforeTime)
      },
      onMissed: (idx) => {
        if (this.rideCheck) return
        passport.interrupt()
        precisionService.interrupt()
        perfMark('missed')
        // The train moves its target on as this returns; the timetable goes
        // with it, or the chip spends the whole next segment measuring
        // against the platform that was skipped.
        this.schedule.depart((idx + 1) % STATIONS.length)
        const streakBefore = this.perfectStreak
        this.perfectStreak = 0
        // Skipping is not free any more: the platform's crowd stays (and
        // grows), and the riders who wanted this station are still aboard.
        const skipped = this.flow.skip(idx)
        const beforeSkip = this.score
        const penalty = Math.min(SKIP_PENALTY_CAP, Math.round(skipped.stranded * 0.5 + skipped.carried * 1.5))
        if (penalty > 0) this.score = Math.max(0, this.score - penalty)
        if (skipRefreshesScore(penalty, streakBefore)) this.commitScore()
        this.ui.showSkipToast(idx, skipped.stranded, skipped.carried, this.score - beforeSkip)
        if (startsNewLap({ kind: 'missed', station: idx }, this.train.originStationIndex)) this.ui.clearStationResults()
        this.ui.setStationResult(idx, 'missed')
        // Train moves its target only AFTER this callback (railAdvisory.test.ts
        // pins that order): the station now being run at is the next one.
        this.applyRailCondition(nextStationIndex(idx))
      },
      onDoorsOpen: (idx, info) => this.handleDoorsOpen(idx, info),
      transferPending: () => this.transfer?.phase === 'alighting' || this.transfer?.phase === 'boarding'
        || this.passengers.clearingDoors(),
      onBoardingComplete: () => {
        this.closeAtmoTip()
        audio.playMelody(BOARDING_DONE_CUE, 'attention', 0.4)
      },
      onCloseHurryUp: () => this.handleDoorsClosingWarning(),
      onDoorsClose: (_idx, info) => this.handleDoorsClose(info),
    })
    // Which stations wear a StationKit shell is decided before City builds the
    // platforms: it must leave out the legacy props each shell replaces.
    const kitPlan = stationKitPlan()
    // …and every recipe is RECORDED here, once, before anything else is
    // planted: the pieces are cheap numbers (no mesh yet), and they are what
    // the pole lines, the trees, the houses, the city blocks and the corridor
    // must keep clear of. StationKit fuses these same records further down.
    const kitRecords = recordStationKit(this.track, kitPlan, GFX.boardingMarks)
    this.shells = ShellClearance.fromRecords(this.track, kitRecords)
    if (GFX.stationKit && GFX.places) this.shells = reservePlaces(this.track, this.shells)
    this.city = new City(this.scene, this.streetTrack, kitPlan, this.shells)
    // A board painted on the move (a train that never dwells) is uploaded at once, not on the frame it enters the view.
    this.city.useSignUploader(this.renderer)
    this.flow = new PassengerFlow(this.skyClock.fixed ?? this.dayNightStartHour)
    this.schedule = new Schedule(
      this.track,
      MAX_SPEED_KMH * SPEED_SCALE,
      readEnumPref<ScheduleLevel>(SCHEDULE_KEY, SCHEDULE_LEVELS.map((l) => l.id), 'normal'),
    )
    const festivalOn = GFX.stationKit && GFX.matsuri && TAKAYAMA >= 0
    const streetOn = festivalOn && GFX.neighbours && GFX.nearRow && GFX.streetLife && GFX.npcLife
    this.passengers = new Passengers(this.scene, this.track, this.camera, GFX.streetLife, streetOn ? NEIGHBOUR_LIMIT : 0)
    // Reserve the existing festival slot in the static world. Its mesh now
    // depends on the real fronts that Scenery plants on the opposite side.
    const festivalRoot = festivalOn ? new THREE.Group() : null
    if (festivalRoot) this.scene.add(festivalRoot)
    this.scenery = new Scenery(this.scene, this.streetTrack, this.shells, this.track)
    this.festival = festivalRoot ? new Matsuri(festivalRoot, this.track, this.scenery.festivalBarns) : null
    if (streetOn && this.festival) this.passengers.setNeighbours(this.festival.neighbours)
    // What stands on each platform (columns, benches, posts): the waiting crowd's steps and strolls route round it —
    // the kit's pieces, and what ArtPass021/023 plant at Susukino, Nishiki and Nara, recorded from their own recipes.
    const shopsOn = GFX.stationKit && GFX.shops && NAGOYA >= 0
    this.passengers.setPlatformObstacles(
      kitRecords.map((r) => ({ index: r.entry.index, pieces: r.rec.lod0 })),
      [
        ...artPlatformObstacles(),
        ...(GFX.stationKit && GFX.showa ? payphones() : []),
        ...(GFX.stationKit && GFX.mountainstops ? mountainObstacles() : []),
        ...(this.festival ? [{ index: TAKAYAMA, boxes: STALLS.map(s => s.bounds), avoidOnExit: true }] : []),
        ...(shopsOn ? [{ index: NAGOYA, boxes: SHOPS.map(s => s.bounds), avoidOnExit: true }] : []),
      ],
    )
    this.passengerArtReport = this.passengers.hybridReport
    this.artPass021 = new ArtPass021(this.scene, this.track)
    this.artReport = this.artPass021.report
    this.artPass023 = new ArtPass023(this.scene, this.track)
    this.art023Report = this.artPass023.report
    this.stationKit = new StationKit(this.scene, this.track, kitRecords, this.city.retiredLegacy)
    this.stationKitReport = this.stationKit.report
    if (GFX.canopy) this.canopyCut = new PlatformCutaway(this.scene)
    this.dayNight = new DayNightCycle(this.scene)
    if (this.skyClock.fixed !== null) this.dayNight.timeOfDay = this.skyClock.fixed
    this.consist = new TrainConsist(this.scene, this.track)
    this.consist.prepareFootboards()
    this.buildTrackVisual()
    this.buildCabRig()
    this.buildHeadlight()

    // Registered once, here, so the upload watch is already tracking them long
    // before anyone presses record — that is what keeps its baseline honest.
    if (this.uploadWatch) this.city.collectSignTextures(this.uploadWatch)
    // The draw-distance pass runs before the frame's camera solve; a CUT
    // (teleport, change of view, the platform camera handing over) is caught
    // again here, before three collects what to draw — and so are the frames
    // drawn outside the loop.
    // …and the station shells' LOD, by projected size, for whichever camera is
    // about to draw — the loop, a paused frame, the capture harness alike.
    this.scene.onBeforeRender = (renderer, _s, camera) => {
      this.tunnelCull?.beforeRender(this.track, this.cameraMode === 'cab' && camera === this.camera, this.presentedProgress())
      this.driverVisibility?.beforeRender(this.cameraMode === 'cab' && camera === this.camera ? camera : null)
      drawDistance.beforeRender(camera)
      this.routeVisibility.beforeRender(camera, this.scene.fog instanceof THREE.Fog ? this.scene.fog.far : Infinity)
      this.scenery.beforeRender(camera) // D2-3: groves past the fog (Scenery.beforeRender)
      this.trackside?.beforeRender(renderer, camera)
      this.canopyCut?.beforeRender(this.cameraMode === 'exterior' && !this.extAuto && camera === this.camera && !this.cinema.playing)
      this.stationKit.beforeRender(camera, renderer.domElement.height)
      const height = renderer.domElement.height
      this.naraDeer?.beforeRender(camera, height, this.neighbourhoodTime)
      this.nagoyaShops?.beforeRender(camera, height, this.neighbourhoodTime)
      this.takayamaGrove?.beforeRender(camera, height, this.neighbourhoodTime)
      this.templeSites?.beforeRender(camera, height)
      this.mountainStops?.beforeRender(camera, height)
      this.hiroshima?.beforeRender(camera, height, this.neighbourhoodTime)
      this.localViews?.beforeRender(camera, height)
      this.quietJourney?.beforeRender(camera, height, this.dayNight.lampFactor)
      this.passingTrack?.beforeRender(camera)
      this.traffic?.beforeRender(camera, this.neighbourhoodTime)
      if (this.festival) {
        const close = this.festival.beforeRender(camera, renderer.domElement.height)
        this.glowCards.showFestival(close)
        this.passengers.setNeighboursVisible(close)
      }
    }
    // The corridor goes in LAST among the static world (after the track, the
    // cab and the headlight): appended at the end of the traversal, it keeps
    // every existing key of the structural fingerprint where it was.
    this.trackside = GFX.corridor ? new Trackside(this.scene, this.track, this.shells, this.parallel) : null
    // D5-4: the 袖看板 of the loud streets, fused into the neon mesh Scenery
    // built (same draw), BEFORE the shell audit checks the world and the
    // halos read it back; and the street's spots, asked of the world as built.
    if (GFX.sodeKanban || GFX.streetLife) timeBuild('street', () => this.buildStreetNight())
    // Append local landmarks after the corridor. Older pools retain their
    // traversal keys and the pedestrians' random stream stays untouched.
    const places = new THREE.Group()
    this.nagoyaShops = shopsOn ? new NagoyaShops(places, this.track) : null
    this.naraDeer = GFX.deer ? new NaraDeer(places, this.track) : null
    this.takayamaGrove = GFX.grove && GFX.groves && this.scenery.festivalBarns.length
      ? new TakayamaGrove(places, this.track, this.scenery.festivalBarns) : null
    this.templeSites = GFX.shrines ? new TempleSites(places, this.track) : null
    if (GFX.junction) {
      buildJunction(places, this.track)
      buildJunctionShops(places, this.streetTrack)
    }
    this.traffic = this.scenery.crossing
      ? new RoadTraffic(places, this.scene, this.streetTrack, levelCrossingT(this.track), this.scenery.crossing, this.scenery.fittedRoad) : null
    this.mountainStops = GFX.stationKit && GFX.mountainstops ? new MountainStops(places, this.track, this.city.towerFootprints) : null
    if (GFX.stationKit && GFX.places) this.hiroshima = new Hiroshima(places, this.track)
    if (GFX.quietJourney) this.quietJourney = new QuietJourney(places, this.track)
    if (GFX.stationKit && GFX.places) this.localViews = new LocalViews(places, this.track)
    if (this.parallel) {
      this.oncoming = this.consist.returnService(this.scene, this.parallel)
      this.passingTrack = new PassingTrack(places, this.parallel, this.ballastMat, this.sleeperMat, this.sleeperTimber)
    }
    if (places.children.length) this.scene.add(places)
    // The static world is complete: does any of it stand inside a station
    // shell? Each builder asked before planting; this checks what they built
    // (the catenary, the utility line, the scatter, the landmark props), so a
    // builder that forgets to ask is caught at load, not by a reviewer.
    if (import.meta.env.DEV && this.shells.shells.length > 0) {
      const audit = auditShellClearance(this.scene, this.shells)
      // `refused`: what the scatter rolled and did not plant because a shell
      // stands there — the size of the hash change, by group.
      document.documentElement.dataset.shellClearance = JSON.stringify({ ...audit, refused: { ...this.scenery.shellRefusals, ...this.city.shellRefusals } })
      enforceShellClearance(audit, true)
    }

    // AFTER every builder has finished: the night halos read the lit fixtures'
    // instance positions back from the tagged pools (a post-pass, no new dice),
    // and the sectorizer cuts the ring. Order between the two is free — the
    // halos are dynamic and the sectorizer skips them.
    this.glowCards = new GlowCards(this.scene, NEON_SIGNS.map((d) => d.fg), {
      pools: GFX.sodeKanban, festival: this.festival?.glows, canopy: this.canopyCut?.haloPlanes,
    })
    // A longer route must not draw 47 stations' worth of props. Only immutable
    // pools with no seasonal colour ranges, after collecting lamps and shadows.
    // Keep fences together. Extra fence sectors would exceed the 20-call shadow budget.
    const fixed = new Set(['catenary-poles', 'platform-lamp-bodies'])
    const local = sectorizeWorld(this.scene, { sectors: 8, only: fixed })
    for (const { pieces } of local.pairs) for (const mesh of pieces) {
      if (mesh.castShadow) continue
      mesh.computeBoundingSphere()
      const sphere = mesh.boundingSphere!
      drawDistance.add(mesh, sphere.center, sphere.radius)
    }
    this.scene.traverse((object) => {
      if (object.userData.semanticGroup === 'near-row-pieces') this.routeVisibility.add((object as THREE.Mesh).geometry)
    })
    // Only when asked for with `?sectors=N`. Cutting the ring's pools into
    // angular sectors is the experiment that buys the graphics budget for what
    // comes next; leaving it behind a flag is what makes it measurable against
    // the world exactly as it is today.
    // A tester tool as well, and for a sharper reason than tidiness: with the
    // pieces live, a season change repaints pools that are not the ones being
    // drawn (see setSectorsEnabled), so `?sectors=6` on the public URL was a
    // visual bug anyone could switch on.
    this.sectorReport = sectorizeWorld(this.scene, {
      sectors: import.meta.env.DEV && isTesterMode() ? requestedSectors() : 1,
    })
    
    this.controls = new Controls(mount, {
      onNotchChange: (n) => {
        this.viewTaps.reset()
        // The detent is the sound of the handle the cab now visibly moves.
        audio.notchDetent(n, this.train.notch)
        this.train.setNotch(n)
        // Button, lever and keyboard share the same detent transition.
        if (n === MIN_NOTCH) this.driver.gestures.pressEmergency()
      },
      onLook: (dx, dy, tapping) => {
        if (tapping && this.cameraMode === 'exterior') return
        this.handleLook(dx, dy)
      },
      onViewTapCancel: () => this.viewTaps.reset(),
      onViewTap: (x, y) => {
        if (!this.running || !this.started) return
        if (this.cinema.playing) return this.cancelCinema()
        if (this.cameraMode === 'exterior' && this.exteriorDriver) {
          if (this.viewTaps.tap(x, y, performance.now())) {
            // A displaced orbit always comes home first. Only the next
            // deliberate pair of taps brings the window up close.
            const detail = this.extAuto && !this.driverWindow
            this.extAuto = true
            this.extPitch = DRIVER_PITCH
            this.setDriverWindow(detail)
          }
          return
        }
        if (this.cameraMode !== 'cab') return
        const key = this.cab.buttonAt(this.camera, this.renderer.domElement.getBoundingClientRect(), x, y)
        if (key === 'emergency') {
          this.viewTaps.reset()
          this.controls.pressEmergency()
          return
        }
        if (key === 'door' && (this.train.state === 'stopped' || this.train.state === 'doors_open')) {
          this.viewTaps.reset()
          this.ui.pressDoorButton()
          return
        }
        if (this.viewTaps.tap(x, y, performance.now())) {
          this.lookPitch = this.lookYaw = 0
        }
      },
    })
    this.lesson = new CabLesson(mount, this.track, this.scenery, this.cab)
    this.coach = new DriveCoach(mount, this.track, FIXED_DT, FORCE_CANONICAL, (kmh, note) => {
      this.ui.setApproachCard(kmh, note, STATIONS[this.train.targetStationIndex].doorSide)
    })
    this.ui = new UI(mount, {
      instructor: () => this.coach.instructor,
      shouldAskInstructor: () => this.coach.shouldAsk,
      onInstructor: enabled => {
        this.closeAtmoTip()
        this.coach.chooseInstructor(enabled)
        if (enabled && this.started) this.faceInstructorView()
      },
      onInstrumentsChange: () => this.applyProjection(true),
      onStart: (origin) => this.start(FORCE_CANONICAL ? 0 : origin),
      onCheckStart: view => this.startRideCheck(view),
      onCheckCancel: () => this.endRideCheck(false),
      onPauseToggle: (p) => this.setPaused(p),
      onTimeScaleChange: (pace) => this.byPlayer(() => {
        if (pace) this.skyClock.pace = pace
        this.timeScale = pace ?? (this.timeScale === 0 ? this.skyClock.pace : 0)
        this.syncSkyClock()
      }),
      onTimeSet: (hour) => this.byPlayer(() => {
        this.dayNight.timeOfDay = hour
        this.syncSkyClock()
        this.previewAtmosphere()
      }),
      onDoorAction: () => this.handleDoorButton(),
      onSeasonSet: (s) => this.byPlayer(() => {
        if (this.season === s) return
        this.season = s
        writePref(SEASON_KEY, s)
        this.applyAtmosphere()
        this.previewAtmosphere()
      }),
      onCameraSet: (m) => this.byPlayer(() => this.setCameraMode(m)),
      onCinemaMode: (mode) => {
        if (mode === this.cinemaMode) return
        this.cinemaMode = mode
        this.cancelCinema()
      },
      onCinemaAction: () => {
        if (!this.running || !this.started) return
        if (this.cinema.playing) return this.cancelCinema()
        const before = this.cinema.state
        this.cinema.accept()
        this.syncCinema(before)
      },
      onVoiceChange: () => this.prepareVoices(),
      onScheduleLevelSet: (level) => {
        if (level !== 'normal') precisionService.interrupt()
        this.schedule.setLevel(level, this.track, MAX_SPEED_KMH * SPEED_SCALE)
        writePref(SCHEDULE_KEY, level)
        this.ui.setScheduleLevel(level)
      },
      onTeleport: (idx) => this.teleportToStation(idx),
      onPerfToggle: () => this.togglePerfRecording(),
      onProbeStart: () => this.startProbe('sectors'),
      onGraphicsProbeStart: () => this.startProbe('graphics023'),
      onNoonProbeStart: () => this.startProbe('noon'),
      onPerfExport: () => import.meta.env.DEV && this.perf ? (this.perf.frames > 0 ? this.perf.export() : PerfLog.stored()) : '',
      onPerfClear: () => {
        if (!import.meta.env.DEV || !isTesterMode()) return
        PerfLog.clearStored()
        this.pushPerfState()
      },
      onJingleAudition: (stationId, source) => this.auditionStation(stationId, source),
      onJingleAuditionStop: () => { if (import.meta.env.DEV && isTesterMode()) audio.stopAudition() },
      onWeatherSet: (w) => this.byPlayer(() => {
        // Picking a specific weather takes the sky back from the director.
        this.setWeatherAuto(false)
        this.applyWeather(w)
        this.previewAtmosphere()
      }),
      onWeatherAutoSet: () => this.byPlayer(() => {
        this.setWeatherAuto(!this.weatherAuto)
        // Let the chosen weather settle before the next front rolls in.
        this.frontTimer = 120 + Math.random() * 120
      }),
      onMuteToggle: (m) => {
        this.muted = m
        writePref(MUTE_KEY, m ? '1' : '0')
        audio.setMuted(m)
      },
      onAtmoOpened: () => {
        this.closeAtmoTip()
        this.atmoSeen = true
        writePref(ATMO_SEEN_KEY, '1')
      },
    })

    this.precipitation = new Precipitation(this.scene)
    this.windshield = new WindshieldFX(mount)
    // Sound follows light: the flash is drawn the frame it happens, the clap
    // arrives however many seconds later its distance says.
    this.dayNight.onLightning = (delay, strength) => audio.thunder(strength, delay)
    audio.setMuted(this.muted)
    this.ui.setMuted(this.muted)
    this.ui.setWeatherAuto(this.weatherAuto)
    this.ui.setAtmoPulse(!this.atmoSeen)
    this.ui.setSkyClock(this.skyClock.pace, this.timeScale === 0)
    this.applyAtmosphere()

    window.addEventListener('resize', () => this.onResize())
    // iOS can move the VISUAL viewport (toolbar collapse, PWA chrome)
    // without firing a window resize — track it explicitly (RC gate item).
    window.visualViewport?.addEventListener('resize', () => this.onResize())
    // Refit the lens and the controls without resizing the drawing buffer.
    window.addEventListener(CAB_VIEW_EVENT, () => {
      this.applyProjection(true)
      if (!this.running) this.renderOnce()
    })
    window.addEventListener('keydown', (e) => {
      // One press, one act. Both keys are toggles: held past the system's
      // repeat delay, D opened the doors and shut them again on the boarding
      // it had just started (and P started and stopped the recording).
      if (e.repeat) return
      // P starts and stops the frame-time recording: a tester tool, like the
      // block in the pause menu it mirrors.
      if (import.meta.env.DEV && e.code === 'KeyP' && isTesterMode()) this.togglePerfRecording()
      if (e.code === 'KeyD') this.handleDoorButton()
    })
    onLocaleChange(() => this.prepareVoices())
    if (import.meta.env.DEV) onLocaleChange(() => this.pushPerfState())
    // Leaving the page is a PAUSE, not just silence. This used to only mute:
    // rAF freezes by itself while the tab is hidden, so the simulation simply
    // carried on from where it was the moment the player came back — after a
    // phone call or a notification, with the train at line speed, the notch
    // still set and a platform arriving. Going through the pause menu stops
    // the loop for real (nothing advances in the background, and resuming
    // discards the stale clock interval, so there is no jump of dt either),
    // and it is where the player finds themselves on return: they decide when
    // the train moves again.
    //
    // Through the UI rather than setPaused() directly — the menu owns the
    // paused flag, and a loop stopped behind its back would leave a HUD that
    // looks live over a train that is not. Like any pause, this abandons a
    // probe in progress (see setPaused); the wake lock is what keeps a probe
    // from being interrupted by the screen locking in the first place.
    const onHidden = () => {
      audio.setBackgrounded(true)
      this.endRideCheck(false)
      if (this.started) this.ui.openPauseMenu()
    }
    const onShown = () => {
      // Behind the error screen there is nothing to wake up.
      if (this.fatal) return
      audio.setBackgrounded(false)
      // The system drops a wake lock whenever the page hides. A no-op unless
      // the loop is (still) meant to be running.
      this.wakeLock.reacquire()
      // Nobody repaints a stopped loop, and a browser is free to discard a
      // hidden canvas: the start screen and the pause menu get a fresh frame.
      if (!this.running) this.renderOnce()
    }
    document.addEventListener('visibilitychange', () => (document.hidden ? onHidden() : onShown()))
    // pagehide/pageshow cover what visibilitychange misses on WebKit: a page
    // parked in (and revived from) the back/forward cache. Both handlers are
    // idempotent, so the usual double delivery costs nothing.
    window.addEventListener('pagehide', onHidden)
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) onShown()
    })

    // The GL context can be taken away — phones do it to a backgrounded page
    // under memory pressure. three restores its OWN state when it comes back;
    // everything else about the moment was unhandled: render() returns
    // silently on a lost context while tick() kept driving, so the train ran
    // blind, scoring and announcing stations behind a frozen frame.
    const canvas = this.renderer.domElement
    canvas.addEventListener('webglcontextlost', (e) => {
      // three calls this too — without it the browser never restores — but
      // our recovery must not hang on another module's listener.
      e.preventDefault()
      this.contextLost = true
      this.contextLosses++
      this.endRideCheck(false)
      if (this.started) this.ui.openPauseMenu()
      graphicsLost()
      // These maps are routinely replaced as the train moves. Let three's
      // old dispose listeners run while their own context is still lost.
      // Otherwise a later station change deletes handles in the new context.
      this.city.releaseSignGpuResources()
      this.cab.releaseDestinationGpuResources()
    })
    canvas.addEventListener('webglcontextrestored', () => {
      // Listeners run in registration order and three registered its own in
      // the renderer's constructor, so by now it has rebuilt its state on the
      // new context and rendering works again. What three cannot know about is
      // ours to put back.
      try {
        this.applyOwnGlState()
        this.buildEnvironment()
        this.city.restoreSignImages()
      } catch (err) {
        // A context that came back unusable. Stay "lost": the notice is still
        // up and turns into a request to reload on its own.
        console.error('[webgl] could not restore the game\'s GL state', err)
        return
      }
      this.contextLost = false
      graphicsRestored()
      // If the player pressed «resume» while the context was gone, that wish
      // was parked (see setRunning). Otherwise the loop is stopped and nobody
      // else would repaint the pause menu's backdrop.
      if (this.resumeOnRestore) this.setRunning(true)
      else this.renderOnce()
    })
    this.pushPerfState()
    // The HUD's markup says "MEJOR 0"; a returning player's record should be
    // there from the first frame, not from their first stop.
    this.ui.setScore(this.score, this.bestScore, 0)
    this.ui.setScheduleLevel(this.schedule.level)
    // Every facade pool gets its per-building answer NOW, before anything is drawn (D5-2's aFacStatic):
    // setCameraMode below is the scene's first render, and a pool answered inside its own first draw is
    // held out of that draw — the first picture of the game came out without towers, fabric or houses.
    prepareFacadeStatic(this.scene, this.renderer)
    if (GFX.bore) this.tunnelCull = new TunnelCull(this.scene)
    this.setCameraMode(this.cameraMode)
    this.onResize()
    this.updateCameraFromTrain()
    // The haze's uniforms (atmosphere.ts) go to every fogged material NOW:
    // after the last builder, before the first program is linked. A material
    // made later must call withAtmosphere() itself — the dev assert in
    // writeAtmosphere() names it if it does not.
    installAtmosphere(this.scene)
    // No animation loop yet: the start screen is a single static render, not
    // a spinning render loop burning battery behind the overlay. tick()
    // proper only starts once the player actually taps "start".
    this.renderOnce()
    // LAST, once every builder has added its objects and the start-screen
    // frame exists: link each light-signature variant of every shader now, in
    // slices behind the overlay, instead of on the frame that first needs it
    // (dusk, the tunnel mouth, the first closed sky). `warmupReady` in
    // warmup.ts is what a loading screen waits for.
    this.canopyCut?.warm(registerWarmupObject)
    startWarmup({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      sun: this.dayNight.sunLight,
      headlight: this.headlight,
      // The rainy-day passenger sheet: baked AND uploaded here, so the first
      // front of the ride swaps a texture that is already on the GPU.
      textures: () => [this.passengers.prebakeWet()],
      busy: () => this.running,
    })
  }

  /**
   * GL state three does not manage, so a restored context comes back without
   * it. Applied at construction and again on webglcontextrestored.
   */
  private applyOwnGlState() {
    const gl = this.renderer.getContext()
    gl.disable(gl.DITHER)
  }

  /**
   * The environment map is a PMREM render target: it has no image three could
   * re-upload, so after a context loss it is an empty texture and every
   * metallic surface reflects black for the rest of the session. Regenerating
   * costs a visible hitch (a few shader compiles and cube renders), which is
   * why it happens exactly twice in the worst case — at start-up, and when a
   * context comes back, behind the pause menu.
   */
  private buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    // 64 px a face (LUZ-1/PRE-5): the room is a soft blur sampled by rough
    // metals, and 256 px bought ~6 MiB of RGBA16F for detail nobody can see
    // through a roughness above 0.3. `?light=legacy` keeps 0.2.3's 256.
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: GFX.lightLegacy ? 256 : 64 }).texture
    pmrem.dispose()
  }

  /**
   * Starts/stops a frame-time recording. Everything the log can't ask for
   * later — device, screen, renderer, what the weather was — is captured at
   * the moment it starts, because a frame-time number without the context it
   * was measured in is unfalsifiable.
   */
  private togglePerfRecording(persistDuringRun = true, runContext: Record<string, unknown> = {}) {
    // Nothing below exists in a store build: the recorder reads the user
    // agent and the unmasked GPU, and a game sold to players has no business
    // collecting either, even into a log that never leaves the device.
    if (!import.meta.env.DEV || !this.perf) return
    if (this.perf.recording) {
      this.perf.stop()
      setActivePerfLog(null)
    } else {
      setActivePerfLog(this.perf)
      const gl = this.renderer.getContext()
      const dbg = gl.getExtension('WEBGL_debug_renderer_info')
      this.perf.start({
        // Which BUILD produced this lap. Without it, two logs can only be
        // compared by trusting that nothing changed in between.
        version: __APP_VERSION__,
        commit: __APP_COMMIT__,
        ua: navigator.userAgent,
        gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'n/d',
        dpr: window.devicePixelRatio,
        cap: this.renderer.getPixelRatio(),
        vw: window.innerWidth,
        vh: window.innerHeight,
        // A PWA on the home screen and the same page in a Safari tab are not
        // the same runtime, and they don't perform the same.
        pwa: window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true,
        season: this.season,
        weather: this.weather,
        // A lap driven under auto fronts is not repeatable: the sky changes
        // itself mid-measurement, so "same conditions" is not a claim you can
        // make about it afterwards.
        weatherAuto: this.weatherAuto,
        // The view decides what gets drawn at all — the cab hides the consist
        // entirely, the outside views build it.
        camera: this.cameraMode,
        hour: Math.round(this.dayNight.timeOfDay * 10) / 10,
        timeScale: this.timeScale,
        // The renderer SETTING. Whether the pass actually ran is `shadowFrames`
        // in the summary: under a closed sky the sun stops casting, so a rainy
        // lap reports `shadows: true` and never pays for one.
        shadows: this.renderer.shadowMap.enabled,
        // The static quality level and the opaque draw order this lap ran
        // with. 'low' is uncertified and `occluder: false` is the 0.2.3 order
        // (?occluder=legacy): a lap is only comparable with one that matches.
        quality: QUALITY.level,
        msaa: QUALITY.antialias,
        occluder: GFX.occluder,
        // The audio A/B needs this on the record: two cold runs, one muted,
        // are the only way left to test the audio path now that the stall is
        // known to be outside every synchronous phase we measure.
        muted: this.muted,
        // The rest of the v6 header (PerfLog lifts these, with `muted`, into
        // `head`). `quality` above is live; so are the framing and, beside it,
        // the cab view (D4-1). `gfx` already is live;
        // `?sectors=N` predates gfxFlags and keeps its own parser, so it is
        // appended by hand rather than read twice.
        frame: `${GFX.frame}`,
        // The cab view EFFECTIVELY framed (the solver's, not the request: a
        // 'wide' it cannot honour on this screen is 'classic') and where the
        // choice came from (url, pref, default, canon), always — a probe run
        // in the installed PWA with «wide» picked in Pause must not read as
        // the default (D4-1, Sam).
        cabView: this.framing.view ?? getCabView(),
        cabViewSource: getCabViewSource(),
        gfx: requestedSectors() > 1 ? [...activeGfxFlags(), `sectors=${requestedSectors()}`] : activeGfxFlags(),
        // Seconds since this Game was built. Cold versus warm decided a whole
        // A/B once: a muted run taken minutes into a session had everything
        // already uploaded, so "the stalls went away" was equally consistent
        // with the audio being the cause and with there being nothing left to
        // load. Inferring it from ctx.hour and texUploads0 worked, but a run
        // should state its own starting conditions.
        uptime: Math.round((performance.now() - this.bornAt) / 1000),
        // Whether real GPU timing is even available on this device. `renderMs`
        // is CPU-blocked time, so it cannot tell deferred driver work from no
        // work at all; this says whether the honest measurement is on the
        // table here or whether we are stuck with inference.
        gpuTimer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
        // Whether the system was holding the screen awake for us as the lap
        // began. A probe drives for minutes with nobody touching the glass;
        // without the lock it only finishes if the tester's own auto-lock
        // happens to be off, and the log should say which of the two it was.
        wakeLock: this.wakeLock.held,
        // GL contexts lost since this Game was built. A lap taken after one
        // runs on re-uploaded textures and relinked programs — not the same
        // starting conditions as a session that never lost its context.
        glLosses: this.contextLosses,
        // How the launch went on THIS device: ms until the world build began,
        // and ms the build took (see boot/bootTiming).
        boot: bootTiming(),
        ...runContext,
      }, {
        // Read here, before the lap's first render. Inferring this from the
        // first sample instead would fold whatever that render compiled into
        // the baseline — and the first frame after pressing record is the
        // likeliest of the whole lap to compile something.
        programs: this.renderer.info.programs?.length ?? 0,
        textures: this.renderer.info.memory.textures,
        // Already true when we get here: the watch polls every frame, not
        // only while recording, so nothing resident gets counted as new.
        texUploads: this.uploadWatch?.poll() ?? 0,
      }, persistDuringRun)
    }
    this.pushPerfState()
  }

  private pushPerfState() {
    // The block this feeds is only built for a tester (UI.perfToolsHtml), so
    // for a player there is nothing to format — and nothing to read from
    // storage on every pause.
    if (!import.meta.env.DEV || !this.perf) return
    this.ui.setPerfState(this.perf.recording, perfHeadline(this.perf), this.perf.frames > 0 || PerfLog.hasStored())
  }

  // A fixed tour from the title, never an existing drive. The start modal
  // stays in the keyboard stack and 'started' stays false throughout. The
  // result screen returns via a fresh launch, like starting a new service.
  private startRideCheck(view: CheckViewer) {
    if (this.started || this.rideCheck || this.fatal || this.contextLost || document.hidden) return view.done(null)
    const canvas = this.renderer.domElement
    this.rideCheck = new RideCheck(view, canvas.width, canvas.height)
    this.timeScale = 0
    this.dayNight.timeOfDay = NOON_PROBE_SCENE.hour
    this.weatherAuto = false
    this.season = NOON_PROBE_SCENE.season
    this.weather = NOON_PROBE_SCENE.weather
    // A previous rainy drive can leave the rail wet after the sky clears.
    this.wetness = this.wetLingerSeconds = 0
    this.applyAtmosphere()
    this.dayNight.overcast = this.dayNight.overcastGoal
    try { audio.unlock() } catch { /* as on boarding, silent play is supported */ }
    this.placeRideCheck(this.rideCheck)
    this.clock.start()
    this.setRunning(true)
  }

  private placeRideCheck(check: RideCheck) {
    const { station, from, exterior } = check.leg
    audio.clearStationCall()
    this.train.jumpToApproach(station, from)
    this.train.prevSpeedKmh = this.train.speedKmh = CHECK_SPEED
    this.physicsAccumulator = 0
    this.ride.reset()
    this.service?.reset()
    this.oncoming?.setVisible(false)
    this.driver.gestures.reset()
    this.schedule.resync(station, from)
    this.applyRailCondition(station)
    this.applyCamera(exterior ? 'exterior' : 'cab', true)
    this.prepareVoices()
    check.showProgress()
  }

  private endRideCheck(complete: boolean) {
    const check = this.rideCheck
    if (!check) return
    this.rideCheck = undefined
    this.setRunning(false)
    audio.setGamePaused(true)
    check.viewer.done(complete ? check.report(this.muted) : null)
  }

  /** Show the desk for instruction, keeping the driver's saved camera. */
  private faceInstructorView() {
    this.cancelCinema()
    this.lookPitch = this.lookYaw = 0
    if (this.cameraMode !== 'cab') this.applyCamera('cab', true)
  }

  private start(origin: number) {
    if (this.started) return
    if (this.coach.instructor) this.faceInstructorView()
    this.train.departFrom(origin)
    if (!FORCE_CANONICAL) this.train.measureApproach(APPROACH_BOARD_UNITS)
    if (this.train.originStationIndex !== 0) passport.interrupt()
    this.platformStation = this.train.targetStationIndex
    this.controls.syncNotch(0)
    this.ride.reset()
    this.service?.reset()
    this.oncoming?.setVisible(false)
    this.readingLamp.settle()
    this.driver.gestures.reset()
    this.applyRailCondition(this.train.targetStationIndex)
    this.schedule.reset(this.train.targetStationIndex)
    precisionService.start(this.train.originStationIndex, this.schedule.level, this.train.railCondition)
    this.updateCameraFromTrain()
    // A phone with no usable Web Audio must still be drivable. unlock() creates
    // the AudioContext, and if that threw it did so AFTER the UI had hidden the
    // start overlay and BEFORE `started` was set: a still frame under a HUD
    // that answered nothing. Silent is a far better failure than that.
    try {
      audio.unlock()
      this.prepareVoices()
    } catch (err) {
      console.warn('[audio] unlock failed — running silent', err)
    }
    // Mark the initial station on the first frame of a new run.
    this.lastMarkedStation = -1
    // Bake AND upload the rainy-day sprite sheet here, on the tap, while the
    // picture is still the static start screen: the front director can start
    // rain mid-drive, and the first frame to bind that sheet would otherwise
    // pay for its upload (768×1728 RGBA plus mipmaps) with the train at speed.
    // Baking alone never covered that — three uploads a texture the first
    // time it is DRAWN, not when it is created — and where requestIdleCallback
    // does not exist (iOS) even the bake used to land 2.5 s into the drive.
    // Watched like the station boards, so if this upload ever slips back into
    // a lap, PerfLog's texUploads says so on the very frame.
    //
    // The dry sheet goes through the same door, because the debt is not
    // rain's, it is whichever sheet the session did NOT open on: the weather
    // is remembered between sessions, so one that opens under rain has only
    // ever drawn the wet sheet and would pay this same upload on the first
    // dry frame. On a fair-weather start it is already resident and this is
    // a bind.
    if (!this.started) {
      const wetSheet = this.passengers.prebakeWet()
      const drySheet = this.passengers.drySheet
      if (this.uploadWatch) {
        this.uploadWatch.watch(wetSheet)
        this.uploadWatch.watch(drySheet)
      }
      this.renderer.initTexture(wetSheet)
      this.renderer.initTexture(drySheet)
    }
    this.started = true
    this.clock.start()
    this.setRunning(true)
    // Fire-and-forget — never blocks the game loop or player input, which
    // can already move the train while this plays out.
    window.setTimeout(() => this.handleWelcomeAnnounce(), 500)
  }

  /** Menu open/close: a real pause, not just a frozen simulation — the render loop itself stops. */
  private setPaused(p: boolean) {
    this.viewTaps.reset()
    // Pausing mid-probe invalidates the run: stopping the loop renders a frame
    // nobody records, which warms resources outside the log — the exact thing
    // the probe exists to prevent. Better to abandon it loudly than to hand
    // back a lap that looks fine and is not.
    if (p) this.closeAtmoTip()
    const leavingProbe = p && this.probe !== null
    if (p && this.probe) this.abortProbe()
    if (this.started) this.setRunning(!p)
    if (leavingProbe) this.previewAtmosphere()
    // The menu must not sit on top of a running motor: the engine parks the
    // moving sounds and the melody loop, and the first frame after resuming
    // brings the levels back on their usual time constants.
    audio.setGamePaused(p)
    // The menu is where the recording is read, so refresh its numbers as it opens.
    if (p) this.pushPerfState()
  }

  /**
   * Starts or stops the actual WebGL animation loop. Stopping it (rather
   * than just skipping `step()` inside a loop that keeps spinning) is what
   * saves battery/heat on the start screen and while paused — `tick()` was
   * previously called every frame regardless of game state.
   */
  private setRunning(running: boolean) {
    // After a fatal error the screen says «reload»; a key press reaching the
    // menu underneath must not restart a loop that already failed once.
    if (this.fatal) return
    // With the GL context gone there is nothing to draw with: a loop started
    // now would drive the train blind. Park the wish; the restore handler
    // honours it (and pausing again withdraws it).
    this.resumeOnRestore = running && this.contextLost
    if (this.resumeOnRestore) return
    this.running = running
    // Awake while driving, and ONLY while driving: the start screen and the
    // pause menu let the phone sleep, or a forgotten phone never would.
    this.wakeLock.hold(running)
    if (running) {
      this.clock.getDelta() // discard the stale interval built up while stopped
      this.loop.start()
    } else {
      this.loop.stop()
      this.readingLamp.settle()
      stopRideHaptics()
    }
  }

  /**
   * The loop threw. three does not re-request the frame after an exception,
   * so until now that meant a frozen picture with the audio still playing and
   * no word of explanation. Stop cleanly, go quiet, and say so.
   */
  private failLoop(err: unknown) {
    if (this.fatal) return
    this.fatal = true
    this.running = false
    this.resumeOnRestore = false
    this.wakeLock.hold(false)
    this.loop.stop()
    stopRideHaptics()
    try {
      // Muted rather than backgrounded: the engine resumes a backgrounded
      // context on the next tap, and the next tap is on the error screen.
      // Not persisted — the player's own mute setting is untouched on reload.
      audio.setMuted(true)
    } catch {
      // Silencing is best-effort; the screen below is what matters.
    }
    showFatalError('runtime', err)
  }

  /** Renders exactly one frame without advancing simulation — the start screen backdrop and the frame shown right when pausing/resizing. */
  /** Keeps a ground's autumn/winter organic set where it differs from the green one (D2-4); nothing under `?greentone=legacy`. */
  private addGroundToneSwap(attr: THREE.BufferAttribute, dry: Float32Array) {
    const swap = new GroundToneSwap(attr.array as Float32Array, dry)
    if (swap.size > 0) this.groundToneSwaps.push({ swap, attr })
  }

  private renderOnce() {
    this.updateSleeperArcs()
    this.renderer.render(this.scene, this.camera)
  }

  /**
   * Applies the selected season + weather across every system that cares:
   * vegetation/terrain recolor, Fuji snowline, platform canopies, overcast
   * lighting, the precipitation curtain (rain, or snow in winter) and the
   * audio layers. One-off cost on change; nothing per-frame.
   */
  private applyAtmosphere() {
    this.scenery.setSeason(this.season)
    this.takayamaGrove?.setSeason(this.season)
    this.mountainStops?.setSeason(this.season)
    this.hiroshima?.setSeason(this.season)
    this.localViews?.setSeason(this.season)
    this.quietJourney?.setSeason(this.season)
    this.scenery.setWeather(this.weather)
    this.city.setSeason(this.season)
    this.artPass021.setSeason(this.season)
    this.artPass023.setSeason(this.season)
    this.trackside?.setSeason(this.season)
    this.stationKit.setSeason(this.season)
    for (const pool of this.terrainPools) applySeasonToPool(pool, this.season)
    for (const { swap, attr } of this.groundToneSwaps) if (swap.apply(groundToneSet(this.season))) attr.needsUpdate = true
    // The rail corridor joins the winter: the open-air bed moves onto the
    // atlas's snow tile and the beaten-earth band fades under snow. This used
    // to be `ballastMat.color × 1.65`, tuned while the bed was still facing
    // the ground and nobody could see it — on a rust-brown gravel that gives
    // tan, not snow, and it would have whitened the painted sleeper
    // footprints along with it (see trackBed.ts). A UV swap whitens only what
    // snow would lie on, and leaves the tunnel's bed alone.
    const winter = this.season === 'winter'
    this.passingTrack?.setWinter(winter)
    const bedUv = this.ballastUv
    ;(bedUv.attribute.array as Float32Array).set(winter ? bedUv.snow : bedUv.dry)
    bedUv.attribute.needsUpdate = true
    this.wearMat.opacity = winter ? 0.25 : 1
    // The lines below reset the ground tints, so the wet look has to be
    // written again on the next frame even if the wetness itself has not moved.
    this.wetShown = -1
    // There used to be a winter counter-tint here (1.24, 1.06, 1.32): the
    // frost vertex colours multiplied a GREEN grass texture and a blizzard
    // fell on sage. The terrain shader's detail is neutral now and winter's
    // albedo is neutral too (terrainArt.ts), so the material colour is plain
    // white in every season and only the wet look writes it. The shader
    // learns about the snow so the hue drift and the earth band stand down.
    this.groundMat.color.setRGB(1, 1, 1)
    this.embMat.color.setRGB(1, 1, 1)
    setTerrainSnow(winter ? 1 : 0)
    // Spring's flecks and fresh green, summer's harder mottle (seasonLook.ts).
    setTerrainSeason(this.season)
    this.dayNight.overcastGoal = overcastTarget(this.weather)
    // Snow bounces the light back up: an overcast winter noon stays BRIGHT
    // (H1's "invierno apagado bajo nublado" fix lives in DayNightCycle).
    this.dayNight.snowAlbedo = winter ? 1 : 0
    this.dayNight.season = this.season
    // Thundersnow is a freak event, not a Tokyo January: a winter storm is a
    // ventisca — all wind and snow, no lightning.
    this.dayNight.stormy = this.weather === 'storm' && !winter
    // Precipitation itself is driven per frame from applyPrecipitation(),
    // because its strength also depends on the hour, which never stops moving.
    this.applyPrecipitation()
    this.applyRailCondition()
    audio.setSeason(this.season)
    this.ui.setAtmo(this.season, this.weather, this.dayNight.timeOfDay)
  }

  /**
   * Weather-only change (the panel's weather buttons and the H3 front
   * director): everything applyAtmosphere does EXCEPT the seasonal recolor
   * passes, which a weather change doesn't need — the director changes the
   * sky every couple of minutes and repainting 500 houses for that would be
   * a self-inflicted hitch.
   */
  private applyWeather(w: Weather) {
    this.weather = w
    writePref(WEATHER_KEY, w)
    this.scenery.setWeather(w)
    this.dayNight.overcastGoal = overcastTarget(w)
    this.dayNight.stormy = w === 'storm' && this.season !== 'winter'
    this.applyPrecipitation()
    this.applyRailCondition()
    this.ui.setAtmo(this.season, w, this.dayNight.timeOfDay)
  }

  private syncSkyClock() {
    this.skyClock.fixed = this.timeScale === 0 ? this.dayNight.timeOfDay : null
    if (!FORCE_CANONICAL) saveSkyClock(this.skyClock.pace, this.skyClock.fixed)
    this.ui.setSkyClock(this.skyClock.pace, this.timeScale === 0)
  }

  /** One redraw per selection. No animation loop, train tick or timetable tick. */
  private previewAtmosphere() {
    if (this.running || this.contextLost || this.fatal) return
    this.dayNight.overcast = this.dayNight.overcastGoal
    this.step(0, this.renderAlpha, true)
    this.renderOnce()
  }

  private setWeatherAuto(auto: boolean, persist = true) {
    this.weatherAuto = auto
    if (persist) writePref(WEATHER_AUTO_KEY, auto ? '1' : '0')
    this.ui.setWeatherAuto(auto)
  }

  /** One step of the H3 front director: walk the chain, dwell, tell the player what's rolling in. */
  private advanceFront() {
    const options = FRONT_CHAIN[this.weather]
    let roll = Math.random()
    let next: Weather = this.weather
    for (const [w, p] of options) {
      roll -= p
      if (roll <= 0) {
        next = w
        break
      }
    }
    const [dMin, dMax] = FRONT_DWELL[next]
    this.frontTimer = dMin + Math.random() * (dMax - dMin)
    if (next === this.weather) return
    const wasFalling = this.weather === 'rain' || this.weather === 'storm'
    const winter = this.season === 'winter'
    this.applyWeather(next)
    // Narrate only the moments that change the driving: precipitation
    // starting or stopping. Cloud cover comes and goes without commentary.
    if (!wasFalling && (next === 'rain' || next === 'storm')) {
      this.ui.showWeatherToast(t(winter ? 'front.snowStart' : next === 'storm' ? 'front.stormStart' : 'front.rainStart'))
    } else if (wasFalling && next !== 'rain' && next !== 'storm') {
      this.ui.showWeatherToast(t(winter ? 'front.snowStop' : 'front.rainStop'))
    }
  }

  /** Seconds of reduced adhesion left after the rain stops — a railhead doesn't dry the instant the sky closes. */
  private wetLingerSeconds = 0
  /** 0 dry … 1 soaked: how wet the ground LOOKS. Rises with the rain, dries on the adhesion clock above. */
  private wetness = 0
  /** The wetness last written into the material colours; −1 forces a rewrite. */
  private wetShown = -1
  private nightShown = -1
  /** The district's night ground (zoneAmbience `groundNight`), sampled with the air; and the value last written. */
  private zoneGroundNight = 1
  private groundNightShown = -1
  private sleeperMat!: THREE.MeshStandardMaterial
  private sleeperTimber!: THREE.BoxGeometry
  private sleeperFilter?: (focal: number) => void
  /** The sleepers, as 48 contiguous arcs of track, and each arc's bounding sphere (x, y, z, radius). */
  private sleeperArcs: THREE.InstancedMesh[] = []
  private sleeperArcBounds = new Float32Array(0)
  /**
   * Dev switch for A/B-ing the sleeper cut from the console
   * (`__game.sleeperArcLod = false` draws every arc the frustum keeps).
   */
  sleeperArcLod = true
  /** The bed's uv attribute and its two mappings: bare gravel, and winter's (open-air segments on the snow tile). */
  private ballastUv!: { attribute: THREE.BufferAttribute; dry: Float32Array; snow: Float32Array }

  /**
   * Draws the sleeper arcs whose boards the camera could still resolve and
   * hides the rest — 48 distance tests against precomputed spheres, nothing
   * allocated. By projected size, not by a distance in units: the cut lands
   * where the ladder's period falls under ~2 device pixels even face-on,
   * whatever the screen, the lens or the camera mode (trackArcs.ts,
   * SLEEPER_LOD). Beyond it the bed's painted footprints carry the ladder.
   *
   * Runs before EVERY render, including the single frames drawn while paused:
   * a teleport or a camera change from the pause menu moves the eye across
   * the ring with no step() in between.
   */
  private updateSleeperArcs() {
    const arcs = this.sleeperArcs
    const bounds = this.sleeperArcBounds
    const eye = this.camera.position
    const focal = focalPixels(this.camera.projectionMatrix.elements[5], this.renderer.domElement.height)
    this.sleeperFilter?.(focal)
    for (let a = 0; a < arcs.length; a++) {
      const o = a * 4
      // Only marked arcs have a private stop mask and need extra range.
      const arcFocal = this.sleeperFilter ? filteredArcFocal(focal, arcs[a].geometry !== this.sleeperTimber) : focal
      arcs[a].visible = !this.sleeperArcLod || arcVisible(arcs[a].visible, eye.x, eye.y, eye.z, bounds[o], bounds[o + 1], bounds[o + 2], bounds[o + 3], arcFocal)
    }
  }

  /**
   * D5-4, once, after every builder: the 袖看板 (`?sode`) hung on the loud
   * lots and fused into the neon mesh, and the street's spots (`?street`)
   * found in the world as built. Each has its own stream ('neon-sode',
   * 'street-life'); with both fuses off nothing here runs and nothing rolls.
   */
  private buildStreetNight() {
    const t0 = performance.now()
    // Every approach board as placed (Scenery dropped some and nudged others):
    // the track point abreast of it and the direction of travel, the layout
    // of facadeShader's own board uniform — which holds only the loud ones.
    const boards: THREE.Vector4[] = []
    if (GFX.sodeKanban || GFX.streetLife) {
      const m = new THREE.Matrix4()
      const p = new THREE.Vector3()
      const f = new THREE.Vector3()
      this.scene.traverse((o) => {
        const inst = o as THREE.InstancedMesh
        if (!inst.isInstancedMesh || !/^approach-boards-/.test((o.userData.semanticGroup as string) ?? '')) return
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, m)
          p.setFromMatrixPosition(m)
          // The board's face looks back down the line: its +Z is −tangent; it stands 7.5 to the driver's left.
          f.setFromMatrixColumn(m, 2).setY(0).normalize().negate()
          boards.push(new THREE.Vector4(p.x - f.z * 7.5, p.z + f.x * 7.5, f.x, f.z))
        }
      })
    }
    // The street fronts the cab sees (the strip's houses, the authored edges), read back from the built world.
    let sodeFronts: SodeFront[] = []
    if (GFX.sodeKanban) {
      const walls: THREE.Mesh[] = []
      this.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !o.userData.dynamic && SODE_FRONT_GROUPS.test((o.userData.semanticGroup as string) ?? '')) walls.push(o as THREE.Mesh)
      })
      sodeFronts = sodeFacadeFronts(walls, this.streetTrack)
    }
    const tFronts = performance.now()
    // What stands on the ground near the streets, once for both: the pools keep out of it, and so do the people.
    let grid: ObstacleGrid | null = null
    if (GFX.sodeKanban || GFX.streetLife) {
      const meshes: THREE.Mesh[] = []
      const soft = new Set<THREE.Mesh>()
      this.scene.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh || o.userData.dynamic) return
        // A mesh takes its group from the nearest ancestor that declares one (a landmark's props are children of their group).
        let group: unknown = undefined
        for (let a: THREE.Object3D | null = o; a && group === undefined; a = a.parent) group = a.userData.semanticGroup
        if (!STREET_OBSTACLE_GROUPS.test((group as string) ?? '')) return
        meshes.push(o as THREE.Mesh)
        if (STREET_SOFT_GROUPS.test(group as string)) soft.add(o as THREE.Mesh)
      })
      grid = new ObstacleGrid(meshes, streetCorridorMask(this.streetTrack), (m) => soft.has(m))
    }
    const tGrid = performance.now()
    const reserved = junctionReserve(this.streetTrack)
    const solid = (x: number, z: number, y: number, r: number) => reserved(x, z, r, y, y + 2.2) || grid!.blocked(x, z, y, r) || fabricBlocks(x, z, r) || this.shells.propBlocked(x, z, r)
    // A pool of light lies under a hedge's leaves and across a garden fence's foot, never through a wall (what stands above 1.6).
    const wall = (x: number, z: number, y: number, r: number) => reserved(x, z, r, y, y + 2.2) || grid!.blocked(x, z, y, r, true, POOL_WALL_FROM) || fabricBlocks(x, z, r) || this.shells.propBlocked(x, z, r)
    const sode = GFX.sodeKanban
      ? hangSodeSigns(
          this.scene,
          this.streetTrack,
          getFabricReservations(),
          worldStream('neon-sode'),
          {
            stops: FACADE_STOPS_UNIFORM.value,
            boards,
            solid: wall,
            roadLots: this.city.fabric?.roadLots,
            // The utility line exactly as Scenery lays it (the same stops and shells, the same `?poles=legacy`
            // switch, as cityFabric asks it): its wires cross the band of the signs on the driver's left.
            poles: utilityPoles(this.streetTrack, GFX.poleClearance ? platformStops(this.streetTrack) : [], undefined, GFX.poleClearance ? this.shells : undefined),
            // The balconies cityFabric built (its own call, read-only; none under ?facdepth=off or the legacy facade),
            // asked only for the lots that hang signs and with neither of the two things that only ever take a
            // balcony away (the driver's sight lines and the orbit's gate): a superset of what was built, whatever
            // the front, for a few ms instead of ~130. A sign is refused where a balcony might be.
            balconies: GFX.facadeDepth && !GFX.facadeLegacy ? fabricBalconies(getFabricLots().filter(sodeLot), this.streetTrack, [], GFX.facadeFamilies, false, false) : [],
          },
          sodeFronts,
        )
      : null
    const t1 = performance.now()
    let street: Record<string, unknown> | null = null
    if (GFX.streetLife && grid) {
      const spots = planStreetSpots(
        this.streetTrack,
        {
          blocked: solid,
          insideFence: this.parallel?.insideFence.bind(this.parallel),
          crossings: PARCEL_CROSSINGS,
          boards,
          // The ground the terrain paints there (terrainArt.parcelAt, read-only, the shader's twin): never a 畑 or a paddy.
          // As nearRow.ts asks it for its cars: no mineral under ?groundtone=off or in a trench, nothing under ?parcels=off.
          ground: streetGroundSampler(this.streetTrack, (t) => this.ambience.sample(t).groundMineral.w, GFX),
          lotMarks: GFX.lots5,
        },
        worldStream('street-life'),
      )
      // The grid goes along for the dev report's line of sight only (`data-npc` calle.aLaVista).
      this.passengers.enableStreet(spots, undefined, import.meta.env.DEV ? grid : null)
      street = { spots: spots.count, runs: spots.runCount, bikes: spots.bikes.length, boxes: grid.boxCount, refused: spots.refused }
    }
    if (import.meta.env.DEV) {
      // Milliseconds: the fronts and the boards read back, the obstacle grid, the 袖看板, the street's plan.
      const ms = { fronts: +(tFronts - t0).toFixed(1), grid: +(tGrid - tFronts).toFixed(1), sode: +(t1 - tGrid).toFixed(1), street: +(performance.now() - t1).toFixed(1), total: +(performance.now() - t0).toFixed(1) }
      document.documentElement.dataset.streetNight = JSON.stringify({ sode, street, ms })
    }
  }

  /**
   * What the track needs once per frame: the sleeper cut above, and the wet
   * look. Rain darkens the bed, the boards, the plain and the embankment
   * through their material colours (trackBed.ts, WET) — no shader, no
   * specular, nothing that touches the fingerprinted vertex data. The colours
   * are only written when the value has actually moved.
   *
   * Winter is excluded on purpose: what falls then is snow, and the ground
   * tints belong to the season's counter-tint. Under the tunnel lining
   * nothing is wet, so the look fades out with the same `tunnelF` that drives
   * the fog and the light — one material covers the whole ring, and this is
   * the cheapest way to keep a storm from soaking the bore.
   */
  private updateTrackView(dt: number) {
    this.updateSleeperArcs()
    const winter = this.season === 'winter'
    const falling = this.weather === 'rain' || this.weather === 'storm'
    this.wetness = winter ? 0 : nextWetness(this.wetness, falling, this.wetLingerSeconds, dt)
    // The EYE's tunnel, not the train's: from the platform camera the slab
    // and the bed are under the rain even while the train is underground —
    // with the train's factor Otaru's platform stood dry under a downpour.
    const shown = wetShownOf(this.wetness, this.viewTunnelF)
    const night = this.dayNight.nightFactor
    const zoneNight = this.zoneGroundNight
    if (shown === this.wetShown && night === this.nightShown && zoneNight === this.groundNightShown) return
    this.wetShown = shown
    this.nightShown = night
    this.groundNightShown = zoneNight
    this.ballastMat.color.setScalar(wetMultiplier(shown, WET.ballast))
    this.sleeperMat.color.setScalar(wetMultiplier(shown, WET.sleepers))
    if (!winter) {
      // The terrain shader gave the ground a real albedo, and under the same
      // moon a brighter albedo is a brighter night: the lawn glowed green at
      // 21:30, lighter than the sky above it. The same colour multiplier that
      // wets it also takes it down and towards blue as the night comes (moonlit
      // grass is grey to the eye), back to where the 0.2.3 night sat.
      // A district whose ground is lighter than its night (business and
      // downtown, D2-4) goes further down, on the same night curve — and the
      // rain keeps taking away what it took before (darkGroundSoak).
      const { r, g: gr, b, share } = nightGroundTint(NIGHT_GROUND, night, zoneNight)
      const g = wetMultiplier(shown, darkGroundSoak(WET.ground, share))
      const e = wetMultiplier(shown, darkGroundSoak(WET.embankment, share))
      this.groundMat.color.setRGB(g * r, g * gr, g * b)
      this.embMat.color.setRGB(e * r, e * gr, e * b)
    }
  }

  /**
   * The HUD's wet/snow advice for the station being run at. Per destination:
   * the flat-track figure rolled through Shirakawa-go's descent (Train.ts,
   * railAdvisoryKmh). Asked when the condition or the destination changes —
   * the setter is idempotent by text — and each answer is kept: it is a few
   * hundred integrator steps, not something for a frame.
   */
  private syncRailAdvisory(stationIdx: number): number {
    const cond = this.train.railCondition
    const key = `${cond}:${stationIdx}`
    let kmh = this.railAdvisoryByStation.get(key)
    if (kmh === undefined) {
      kmh = railAdvisoryKmh(this.track, cond, stationIdx)
      this.railAdvisoryByStation.set(key, kmh)
    }
    this.ui.setRailCondition(cond, kmh)
    return kmh
  }
  private readonly railAdvisoryByStation = new Map<string, number>()

  /** Sky changes immediately. Physics, timetable and advice change together at a leg boundary. */
  private applyRailCondition(newTarget?: number) {
    const falling = this.weather === 'rain' || this.weather === 'storm'
    if (falling) this.wetLingerSeconds = WET.lingerSeconds
    const slick = falling || this.wetLingerSeconds > 0
    const cond: RailCondition = !slick ? 'dry' : this.season === 'winter' ? 'snow' : 'wet'
    if (!this.train.setRailCondition(cond, newTarget !== undefined)) {
      if (newTarget !== undefined) this.syncRailAdvisory(newTarget)
      return
    }
    this.schedule.setRailCondition(cond)
    if (cond !== 'dry') precisionService.interrupt()
    const kmh = this.syncRailAdvisory(newTarget ?? this.train.targetStationIndex)
    if (cond !== 'dry' && !this.railTipShown && this.started && !this.probe) {
      this.railTipShown = true
      writePref(RAIL_TIP_KEY, '1')
      // The same figure as the chip. Written into the sentence it was 65/55
      // for everyone — and the first rain of a profile on the way down to
      // Shirakawa-go put «below 65» on screen next to a chip saying 45.
      this.closeAtmoTip()
      this.ui.showHint(t('hint.rail.title'), this.ui.analog
        ? t(cond === 'wet' ? 'hint.desk.wet' : 'hint.desk.snow', { kmh })
        : t(cond === 'wet' ? 'hint.rail.wet' : 'hint.rail.snow', { kmh }))
    }
  }

  /**
   * Pushes the current weather+season+hour into the precipitation curtain and
   * the rain bed. Called every frame: the hour is a continuous input (rain
   * builds through the afternoon and eases overnight — see rainPhase01), so
   * this can't be a one-off on the weather change. Writing the profile costs
   * a few uniform-bound numbers into a shared scratch object; the audio side
   * only gets poked when the level has actually moved, since each call
   * schedules Web Audio ramps.
   */
  private applyPrecipitation() {
    const p = precipProfile(this.weather, this.season, this.dayNight.timeOfDay)
    // Inside the tunnel there is no sky: the curtain thins to nothing and
    // the rain bed goes with it (the profile is a scratch object — mutating
    // it here is exactly what it is for).
    // Two questions, asked of two places: the curtain is what the EYE sees
    // (viewTunnelF), the bed is what the train hears. Kept as two tests —
    // nesting the first inside the second ties the picture back to where
    // the train is, which is the mistake viewTunnelF exists to undo.
    if (this.viewTunnelF > 0.001) p.density *= 1 - this.viewTunnelF
    if (this.tunnelF > 0.001) {
      // Floor, not zero, while it IS raining outside: the storm keeps
      // resonating faintly down the trench, and — the real reason — the
      // rain sources never sleep+restart across a 20-second tunnel transit
      // (BufferSource.start() at the exit portal is exactly the iOS
      // hot-path call the chime freeze taught us to avoid).
      p.audioLevel = Math.max(p.audioLevel * (1 - this.tunnelF), p.falling && !p.snow ? 0.02 : 0)
      p.windAudio *= 1 - 0.85 * this.tunnelF
    }
    this.precipitation.set(p)
    // Wet-day wardrobe: commuters carry (furled) umbrellas while anything falls.
    this.passengers.setWet(p.falling)
    // The windshield overlay reads the same profile the curtain does.
    this.wsIntensity = p.falling ? p.density : 0
    this.wsSnow = p.snow
    // Rain sounds louder from a train that's running: the same drops arrive
    // at the glass with the train's speed behind them. The visual half of
    // that idea is the streak rake in Precipitation.
    const level = p.audioLevel * (1 + 0.4 * this.train.speed01)
    if (Math.abs(level - this.lastRainAudioLevel) > 0.03 || (level === 0) !== (this.lastRainAudioLevel === 0)) {
      this.lastRainAudioLevel = level
      perfPhase('a:setRain', () => audio.setRain(level))
    }
    if (Math.abs(p.windAudio - this.lastWindAudioLevel) > 0.03 || (p.windAudio === 0) !== (this.lastWindAudioLevel === 0)) {
      this.lastWindAudioLevel = p.windAudio
      perfPhase('a:setWind', () => audio.setWind(p.windAudio))
    }
  }

  /**
   * Moves people through the open doorway, a few per frame. Alighters first
   * and the queue only after they are clear — the order is the whole point of
   * the ritual, and it is also why holding the doors an extra second is worth
   * something. Whatever has not crossed when the doors shut simply never
   * happened: those riders are still aboard and those people are still on the
   * platform, and the counters say so.
   */
  private updateTransfer() {
    const tr = this.transfer
    if (!tr || tr.phase === 'waiting' || tr.phase === 'done') return
    if (!this.consist.platformDoors || this.train.doorsOpenAmount < 0.6) return

    const phase = tr.phase
    const planned = phase === 'alighting' ? tr.alightLeft + tr.alighted : tr.boardLeft + tr.boarded
    if (!creditCrossings(tr, this.flow, this.passengers.throughDoors(phase, planned))) return
    if (phase === 'alighting' && tr.phase === 'boarding') {
      // The files may step in, in the time the alighters have left them.
      this.passengers.releaseQueue(tr.station, Math.max(0, this.train.boardingRemaining), tr.boardLeft)
    }
    this.ui.setOccupancy(this.flow.onboard, TRAIN_CAPACITY, false)
  }

  /**
   * «Go to a station» (DEV pause menu and automated probes): land 300 units short of the chosen platform, at a
   * stand. Any half-open stop is abandoned WITHOUT the left-behind penalty —
   * a jump is a fresh start, not a service failure — and the timetable
   * resyncs to ON TIME at the landing point.
   */
  private teleportToStation(idx: number, announce = true, landingUnits = 300) {
    if (!import.meta.env.DEV || !isTesterMode() || !this.started) return
    this.cancelCinema()
    audio.clearStationCall()
    passport.interrupt()
    precisionService.interrupt()
    // Do not carry a braking instruction across a jump. Probe teleports
    // must not consume the first-run guide on behalf of the player.
    this.coach.finish(announce)
    this.closeAtmoTip()
    // Abandon any in-progress stop cleanly: melody off, sprites back to
    // their queues, no transfer left half-counted. «Melody off» is both
    // halves: no next pass, and the one in the air faded out rather than
    // ringing on at the landing point.
    this.transfer = null
    this.stopStationMelody()
    audio.silenceStationMelody()
    this.passengers.endBoarding(true)

    // The landing has to sit BEHIND this station's own announcement threshold,
    // not behind the global one. A flat 300 was 40 units of slack past the
    // usual 260 — about nine seconds of driving, which is what gives `step()`
    // time to ask for the arc's voice sprite. Otaru asks to be called at 450,
    // so a flat landing fired the announcement in the first physics step with
    // the train still at a stand and nothing decoded: the chime played and the
    // words were silently skipped. Same cushion, measured from the real
    // threshold; for Otaru that is 490, still deep inside the tunnel.
    // `landingUnits` only ever moves the landing FURTHER back (the noon
    // probe's tunnel leg starts before the entry portal); the cushion above
    // still holds as a floor.
    const UNITS_BEFORE = Math.max(landingUnits, (STATIONS[idx].announceUnitsBefore ?? 0) + 40)
    this.train.jumpToApproach(idx, UNITS_BEFORE)
    this.applyRailCondition(idx)
    this.ride.reset()
    this.service?.reset()
    this.oncoming?.setVisible(false)
    this.readingLamp.settle()
    this.driver.gestures.reset()
    stopRideHaptics()
    // The timetable is told the DISTANCE, not a share of the segment: the
    // landing can sit before the previous station altogether (Nishiki→Nara is
    // 197 units, Kanazawa→Takayama 230), and a share clamped to zero booked
    // the train a run it had not been given the room for.
    this.schedule.resync(idx, UNITS_BEFORE)
    // The platform camera should watch the platform being approached now.
    if (this.cameraMode === 'platform') {
      this.platformStation = idx
      this.platYaw = 0
      this.platPitch = 0
    }
    this.controls.syncNotch(0)
    perfMark('teleport')
    if (announce) this.ui.showTeleportToast(idx)
    this.updateCameraFromTrain()
    if (!this.running) this.renderOnce()
  }

  /** One control for both door moves — the train decides which (if any) applies right now. */
  private handleDoorButton() {
    if (!this.started) return
    this.viewTaps.reset()
    const wasBoarding = this.train.state === 'doors_open' && !this.train.boardingComplete
    if (!this.train.requestDoorAction()) return
    controlHaptic('doors')
    // The first time you cut a boarding short, say what the trade actually is.
    // It is the central decision of the job and it is not obvious from a button.
    if (wasBoarding && !this.interruptTipShown) {
      this.interruptTipShown = true
      writePref(INTERRUPT_TIP_KEY, '1')
      this.ui.showHint(t('hint.interrupt.title'), t('hint.interrupt'))
    }
  }

  private setDriverWindow(active: boolean) {
    if (active === this.driverWindow) return
    this.driverWindow = active
    if (active) this.closeAtmoTip()
    this.ui.setDriverWindow(active)
    this.applyProjection()
  }

  private handleLook(dx: number, dy: number) {
    if (this.cinema.playing) return
    if (this.cameraMode === 'exterior') {
      // Free all the way round the sides; the elevation is what gets fenced.
      // Outside views pan opposite to the cab: dragging moves the CAMERA,
      // not the head, so the sign flips (Rubén, 0.1.9).
      if (dx || dy) {
        this.extAuto = false
        // Ease the extra tracking distance out with the gesture, rather
        // than jumping back 18 m on the first pixel of a drag.
        this.extLead = Math.max(0, this.extLead - Math.hypot(dx, dy) / 160)
        this.setDriverWindow(false)
      }
      this.extYaw += dx * (GFX.showa ? .0035 : .005)
      this.extPitch = THREE.MathUtils.clamp(this.extPitch + dy * (GFX.showa ? .0025 : .004),
        GFX.showa ? EXT_INSPECT_PITCH : EXT_PITCH_MIN, EXT_PITCH_MAX)
      if (!this.running) this.renderOnce()
      return
    }
    if (this.cameraMode === 'platform') {
      // Same camera-not-head convention as the exterior view for the horizontal
      // axis. The vertical one is the OPPOSITE sign by Rubén's decision
      // (2026-07-30, pending since 0.1.9): finger down tilts the lens down.
      this.platYaw = THREE.MathUtils.clamp(this.platYaw + dx * 0.0035, -CCTV_YAW_LIMIT, CCTV_YAW_LIMIT)
      this.platPitch = THREE.MathUtils.clamp(this.platPitch + dy * 0.003, CCTV_PITCH_MIN, CCTV_PITCH_MAX)
      if (!this.running) this.renderOnce()
      return
    }
    if (this.cameraMode !== 'cab') return
    const sens = 0.0032
    this.lookYaw = THREE.MathUtils.clamp(this.lookYaw - dx * sens, -LOOK_YAW_LIMIT, LOOK_YAW_LIMIT)
    const down = this.seatedDriver ? LAP_PITCH_LIMIT - (this.framing.pitchDown ?? 0) : LOOK_PITCH_LIMIT
    this.lookPitch = THREE.MathUtils.clamp(this.lookPitch - dy * sens, -down, LOOK_PITCH_LIMIT)
  }

  private prepareVoices() {
    const idx = this.train.targetStationIndex
    audio.prepareVoices(STATIONS[idx], STATIONS[nextStationIndex(idx)], getLocale())
  }

  private handleWelcomeAnnounce() {
    const idx = this.train.targetStationIndex
    audio.announce({ fanfare: true, kind: 'depart', stop: STATIONS[idx], valid: () => idx === this.train.targetStationIndex })
  }

  private handleDepartAnnounce(nextIdx: number) {
    audio.announce({
      stop: STATIONS[nextIdx],
      kind: 'depart',
      valid: () => this.train.targetStationIndex === nextIdx,
    })
  }

  private handleArrivingAnnounce(idx: number) {
    audio.announce({
      stop: STATIONS[idx],
      kind: 'arriving',
      valid: () => this.train.targetStationIndex === idx,
    })
  }

  private closeAtmoTip() {
    this.dismissAtmo?.()
    this.dismissAtmo = undefined
  }

  private handleDoorsOpen(idx: number, info: DoorActionInfo) {
    audio.clearStationCall()
    this.driver.gestures.pressDoor('open')
    this.controls.syncNotch(0)
    audio.playDoorCycle(true)
    const chimeDuration = audio.playMelody(DOOR_CHIME_OPEN, 'attention', 0.45) || 0.5
    this.stopStationMelody()
    this.melodyStartTimer = window.setTimeout(() => {
      this.melodyStartTimer = null
      // Belt and braces with stopStationMelody(): the loop re-arms itself for
      // ever, so it only starts if these doors are still the ones open. Under
      // the pause menu or behind a hidden page it DOES start: the engine
      // parks it and plays it on resume. Dropping it there (as this guard
      // once did) left the whole stop without its melody. See pauseAudio.ts.
      const moment = {
        fatal: this.fatal, running: this.running, hidden: document.hidden,
        doors: this.train.state, target: this.train.targetStationIndex,
      }
      if (!melodyStartsAfterChime(idx, moment)) return
      this.startStationMelody(STATIONS[idx].placeId)
    }, chimeDuration * 1000 + 120)
    // The platform reacts to the doors actually opening: waiting sprites
    // stream aboard, a few riders step off first.
    // Doors open: the alighting half of the ritual starts. The queue is
    // released only once these are clear (updateTransfer decides when).
    const tr = this.transfer?.station === idx ? this.transfer : null
    this.passengers.setWaitingCounts(this.flow.waiting)
    // Recompute the openings even at an empty stop. A single rider getting
    // off should still be seen when a busy stop uses one figure per group.
    const leaving = tr && tr.alightLeft > 0 ? Math.max(1, Math.round(tr.alightLeft / 6)) : 0
    const doors = this.passengers.beginAlighting(idx, leaving, {
      track: this.track, progress: this.train.progressFraction,
    })
    this.consist.setBoardingPlatform(this.passengers.platformMatrix(idx), doors)
    if (tr) {
      tr.phase = !this.consist.platformDoors ? 'done' : tr.alightLeft > 0 ? 'alighting' : tr.boardLeft > 0 ? 'boarding' : 'done'
      if (tr.phase === 'boarding') this.passengers.releaseQueue(idx, this.train.boardingSeconds, tr.boardLeft)
    }
    // Standing with the doors open is when the next stretch's name boards
    // reach the GPU (signResidency.ts): never at speed, never on a cue.
    this.city.armSignUploads(this.renderer, this.train)
    // The old fixed 22 s hint arrived as a new driver needed to brake
    // for Yokohama. Leave the first guided boarding to the door prompts.
    if (!this.atmoSeen && !this.atmoTipShown && !this.driverWindow && !this.coach.active && !this.probe && !FORCE_CANONICAL && !this.ui.hasHint) {
      this.atmoTipShown = true
      this.dismissAtmo = this.ui.showHint(t('hint.atmo.title'), t('hint.atmo'))
    }
    if (!info.auto) {
      if (info.delaySeconds <= OPEN_INSTANT_SECONDS) this.applyDoorBonus(DOOR_OPEN_INSTANT_POINTS, t('bonus.doorsInstant'))
      else if (info.delaySeconds <= OPEN_QUICK_SECONDS) this.applyDoorBonus(DOOR_OPEN_QUICK_POINTS, t('bonus.doorsQuick'))
    }
  }

  /**
   * Loops a station's departure jingle: the one composed for it
   * (data/jingles.ts), or — with `?jingles=legacy`, or for a station nobody
   * has written one for — the melody the published game drew from a hash.
   */
  private startStationMelody(stationId: string) {
    const jingle = GFX.jingles === 'legacy' ? null : stationJingle(stationId)
    if (jingle) audio.startJingleLoop(jingle)
    else audio.startMelodyLoop(getStationMelody(stationId), 'bell', 0.4)
  }

  /**
   * The tester's listening screen (ui/jukebox.ts): one pass of a station's
   * jingle or legacy melody, directly, as a reference without the speaker.
   * Returns the duration in seconds, or zero when unavailable.
   */
  private auditionStation(stationId: string, source: 'new' | 'legacy'): number {
    if (!import.meta.env.DEV || !isTesterMode()) return 0
    const jingle = source === 'new' ? stationJingle(stationId) : null
    if (jingle) return audio.auditionJingle(jingle)
    if (source === 'new') return 0
    return audio.auditionMelody(getStationMelody(stationId), 'bell', 0.4)
  }

  /** The pending start of the station melody loop, armed when the doors open — null once it has fired or been cancelled. */
  private melodyStartTimer: number | null = null

  /**
   * Silences the station melody whether it is already looping or still
   * waiting behind the door chime.
   *
   * The second half is the point. The loop starts ~640 ms after the doors
   * open, off a timer nobody used to keep hold of, and audio.stopMelodyLoop()
   * can only cancel a loop that exists. Close the doors (or teleport) inside
   * that window and the stop found nothing to stop; the timer then started a
   * loop that re-arms itself, and the station's melody played over the whole
   * run to the next platform.
   */
  private stopStationMelody() {
    if (this.melodyStartTimer !== null) {
      window.clearTimeout(this.melodyStartTimer)
      this.melodyStartTimer = null
    }
    audio.stopMelodyLoop()
  }

  private handleDoorsClosingWarning() {
    // Stop future melody repeats so the closing-warning window reads
    // clearly instead of competing with the next loop iteration.
    this.stopStationMelody()
    audio.announce({ kind: 'closing', stop: STATIONS[this.train.targetStationIndex] })
  }

  /** Doors shut: settle up. Whoever did not cross is simply still where they were. */
  private settleTransfer() {
    const tr = this.transfer
    if (!tr) return
    this.transfer = null
    const missed = tr.alightLeft + tr.boardLeft
    this.ui.setOccupancy(this.flow.onboard, TRAIN_CAPACITY, false)
    const beforeTransfer = this.score
    // Cutting a transfer short is a real failure of the job, not a shortcut.
    if (missed > 12) {
      const penalty = Math.min(60, Math.round(missed * 0.35))
      this.score = Math.max(0, this.score - penalty)
      this.commitScore()
    }
    this.ui.showTransferToast(tr.station, tr.alighted, tr.boarded, missed, this.score - beforeTransfer)
  }

  private handleDoorsClose(info: DoorActionInfo) {
    this.driver.gestures.pressDoor('close')
    this.closeAtmoTip()
    this.coach.finish()
    this.settleTransfer()
    this.stopStationMelody()
    audio.playDoorCycle(false)
    audio.playMelody(DOOR_CHIME_CLOSE, 'attention', 0.4)
    this.passengers.endBoarding()
    if (!info.auto && info.delaySeconds < CLOSE_HURRY_SECONDS) {
      audio.announce({ kind: 'manualClose', stop: STATIONS[this.train.targetStationIndex] })
    }
    // Not for a close that cut the boarding short — see isSharpDeparture.
    if (isSharpDeparture(info)) this.applyDoorBonus(DOOR_CLOSE_SHARP_POINTS, t('bonus.departure'))
  }

  /**
   * Publishes the score after it has moved: lifts and persists the record if
   * it was beaten, then refreshes the HUD. The punctuality bonus used to add
   * its +40 and go straight to the HUD, which showed a score above "MEJOR"
   * and, if the session ended on that stop, saved a record forty points short
   * of what was earned. A penalty can call this too: the record only moves up.
   */
  private commitScore() {
    if (this.score > this.bestScore) {
      this.bestScore = this.score
      // Every score event ends here, most of them from inside the train's own
      // update. writePref never throws: a browser that refuses the write
      // (storage blocked or full) costs the saved record, not the rest of the
      // stop — the record still stands for this session.
      writePref(BEST_SCORE_KEY, String(this.bestScore))
    }
    this.ui.setScore(this.score, this.bestScore, this.perfectStreak)
  }

  /** Door bonuses ride the same score pool but never touch the perfect-stop streak. */
  private applyDoorBonus(points: number, label: string) {
    this.score += points
    this.commitScore()
    this.ui.showDoorToast(label, points)
  }

  private buildTrackVisual() {
    const trackLen = this.track.getLength()
    const segments = Math.ceil(trackLen / 12)
    // The same count the sleeper loop below lays. The bed's texture is indexed
    // in boards (five to a tile), which is what keeps its painted footprints
    // and contact shadows under the real ones all the way round the ring.
    const sleeperCount = Math.floor(trackLen / SLEEPER_PITCH)

    // ——— The ballast bed ———
    // Section, winding and mapping live in trackBed.ts, where they are
    // tested. Until this build the bed was triangulated facing the ground and
    // FrontSide-culled from every camera: what you saw under the track was
    // the embankment's crown, 0.4 units below the sleepers.
    //
    // Ring stations are the 900 the rails and the embankment also use — so
    // all three bend at the same places and the bed keeps its 45 cm over the
    // crown through every vertical curve — plus one exactly at each tunnel
    // mouth, so winter's snow line sits ON the lining's edge instead of up to
    // a segment (14 units) inside or outside it.
    const tunnelCentre = this.track.trenchCenterFraction
    const tunnelHalf = trenchPortalOffset()
    const bedTs = refineRailRings(Array.from({ length: segments + 1 }, (_, i) => i / segments), this.track)
    for (const mouth of [tunnelCentre - tunnelHalf, tunnelCentre + tunnelHalf]) {
      const t = THREE.MathUtils.euclideanModulo(mouth, 1)
      if (!bedTs.some((ring) => Math.abs(ring - t) < 1e-7)) bedTs.push(t)
    }
    bedTs.sort((a, b) => a - b)
    const bedSamples: BedSample[] = bedTs.map((t) => {
      const p = this.track.pointAt(t)
      const tangent = this.track.tangentAt(t)
      return { x: p.x, y: p.y, z: p.z, tx: tangent.x, ty: tangent.y, tz: tangent.z, v: (t * sleeperCount) / SLEEPERS_PER_TILE }
    })
    const bedBuffers = buildBallastBed(bedSamples, (segment) => {
      // Under the lining? Both of a segment's rings are on the same side of a
      // mouth (the mouths are rings), so its midpoint answers for all of it.
      let d = (bedTs[segment] + bedTs[segment + 1]) / 2 - tunnelCentre
      d -= Math.round(d)
      return Math.abs(d) < tunnelHalf
    })
    const bedGeo = new THREE.BufferGeometry()
    bedGeo.setAttribute('position', new THREE.BufferAttribute(bedBuffers.positions, 3))
    bedGeo.setAttribute('normal', new THREE.BufferAttribute(bedBuffers.normals, 3))
    const bedUvAttr = new THREE.BufferAttribute(new Float32Array(bedBuffers.uvDry), 2)
    bedGeo.setAttribute('uv', bedUvAttr)
    bedGeo.setIndex(new THREE.BufferAttribute(bedBuffers.indices, 1))
    this.ballastUv = { attribute: bedUvAttr, dry: bedBuffers.uvDry, snow: bedBuffers.uvSnow }
    // The old 256² gravel map is no longer drawn, but its maker still runs:
    // every maker in signage.ts pulls from ONE shared sequence, so dropping
    // this call would re-grain the ground, the wear band and the cab panels
    // that are built after it. It goes the day each maker has its own seed.
    makeBallastTexture()
    const ballastTex = makeBallastBedTexture()
    // The bed is only ever seen at a grazing angle; without this the mip
    // chain that stops the gravel boiling also smears it to one flat tone a
    // few units ahead of the cab.
    ballastTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    const bedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ballastTex, roughness: 1 })
    this.ballastMat = bedMat
    this.routeVisibility.add(bedGeo)
    const bed = new THREE.Mesh(bedGeo, bedMat)
    bed.receiveShadow = true
    this.scene.add(tagGroup(bed, 'ballast-bed'))

    // Sleepers: individual boards with air between them (they used to be
    // longer than their spacing and fused into a dark ribbon), each with a
    // little placement/size jitter and its own wood tone — and a warm honey
    // tint inside every station's stop zone so the braking area reads at a
    // glance from the cab.
    const sleeperMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      map: GFX.sleeperPlates ? makeSleeperTexture() : null,
    })
    // Kept: rain darkens the boards together with the bed (updateTrackView).
    if (import.meta.env?.VITE_JL_TRACK_FILTER === '1' && !QUALITY.antialias) this.sleeperFilter = filterSleepers(sleeperMat)
    this.sleeperMat = sleeperMat
    // Not one pool but 48, each a contiguous run of boards — i.e. a contiguous
    // arc of track, since they are laid in order of track fraction. One pool
    // spanned the whole ring, so its bounding sphere was always in the
    // frustum and all 89,472 triangles were drawn every frame; an arc is
    // local, so the frustum can drop it and updateSleeperArcs() can switch it
    // off once its boards are too small to resolve. See trackArcs.ts.
    //
    // The world is the same world: ONE shared geometry, the same group name,
    // the same loop below with the same draws in the same order. Only which
    // mesh an instance lands in changes — the semantic fingerprint cannot
    // tell, and the structural one is supposed to.
    const sleeperGeo = makeSleeperGeometry(GFX.sleeperPlates)
    this.sleeperTimber = sleeperGeo
    const markGuide = this.sleeperFilter ? prepareStopGuides(sleeperGeo, sleeperCount) : undefined
    const arcStart = arcStarts(sleeperCount, SLEEPER_ARCS)
    const sleeperArcs: THREE.InstancedMesh[] = []
    for (let a = 0; a < SLEEPER_ARCS; a++) {
      const n = arcStart[a + 1] - arcStart[a]
      const arc = new THREE.InstancedMesh(sleeperGeo, sleeperMat, n)
      arc.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
      arc.receiveShadow = true
      sleeperArcs.push(tagGroup(arc, 'sleepers'))
    }
    // Baked contact shadow: a soft-edged AO pad barely larger than each
    // board — a hard black rectangle read as a floating slab of its own.
    const shadowTex = (() => {
      const c = document.createElement('canvas')
      c.width = 128
      c.height = 64
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(64, 32, 4, 64, 32, 62)
      g.addColorStop(0, 'rgba(0,0,0,0.55)')
      g.addColorStop(0.55, 'rgba(0,0,0,0.35)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.save()
      ctx.translate(64, 32)
      ctx.scale(1, 0.5)
      ctx.translate(-64, -32)
      ctx.fillStyle = g
      ctx.fillRect(0, -32, 128, 128)
      ctx.restore()
      const tex = new THREE.CanvasTexture(c)
      return tex
    })()
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.8, depthWrite: false })
    const sleeperShadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.6, 1.15), shadowMat, sleeperCount)
    const sleeperDummy = new THREE.Object3D()
    const sleeperTint = new THREE.Color()
    const zoneTint = new THREE.Color(0x7d5f2e)
    const markerTs = STATIONS.map((_, i) => this.track.markerFor(i).tFraction)
    let arcIndex = 0
    for (let i = 0; i < sleeperCount; i++) {
      // Boards arrive in index order, so the arc only ever steps forward.
      if (i >= arcStart[arcIndex + 1]) arcIndex++
      const sleepers = sleeperArcs[arcIndex]
      const slot = i - arcStart[arcIndex]
      const t = i / sleeperCount
      const p = this.track.pointAt(t)
      const tangent = this.track.tangentAt(t)
      // Just a whisper of irregularity — boards laid by hand, not scattered.
      sleeperDummy.position.set(
        p.x + (tracksideRnd() - 0.5) * 0.05,
        p.y - 0.02,
        p.z + (tracksideRnd() - 0.5) * 0.05,
      )
      // Pitch each board along the grade: the lookAt target must carry the
      // tangent's vertical component, or on a slope the sleepers stay level and
      // read as a staircase instead of a ramp.
      sleeperDummy.lookAt(p.x + tangent.x, p.y - 0.02 + tangent.y, p.z + tangent.z)
      sleeperDummy.rotateY((tracksideRnd() - 0.5) * 0.018)
      sleeperDummy.scale.set(0.97 + tracksideRnd() * 0.06, 1, 0.95 + tracksideRnd() * 0.1)
      sleeperDummy.updateMatrix()
      sleepers.setMatrixAt(slot, sleeperDummy.matrix)

      sleeperDummy.position.y = p.y - 0.088
      sleeperDummy.rotateX(-Math.PI / 2)
      sleeperDummy.updateMatrix()
      sleeperShadows.setMatrixAt(i, sleeperDummy.matrix)
      sleeperDummy.rotation.set(0, 0, 0)

      // Dark creosote wood with slight per-board variation…
      // (The ranges live in trackBed.ts: the bed paints each board's footprint
      // in their mean, so the two cannot be allowed to drift apart.)
      sleeperTint.setHSL(
        SLEEPER_WOOD.hue + tracksideRnd() * SLEEPER_WOOD.hueSpan,
        SLEEPER_WOOD.sat + tracksideRnd() * SLEEPER_WOOD.satSpan,
        SLEEPER_WOOD.light + tracksideRnd() * SLEEPER_WOOD.lightSpan,
      )
      // …shifted toward honey inside a stop zone: the braking guide.
      if (isStopSleeper(t, markerTs, trackLen)) {
        sleeperTint.lerp(zoneTint, 0.55)
        markGuide?.(sleepers, slot)
      }
      sleepers.setColorAt(slot, sleeperTint)
    }
    // Each arc's bounding sphere, taken once: it is what the frustum culls
    // against and what the size test measures the camera's distance to.
    this.sleeperArcs = sleeperArcs
    this.sleeperArcBounds = new Float32Array(SLEEPER_ARCS * 4)
    sleeperArcs.forEach((arc, a) => {
      arc.instanceMatrix.needsUpdate = true
      if (arc.instanceColor) arc.instanceColor.needsUpdate = true
      arc.computeBoundingSphere()
      const sphere = arc.boundingSphere!
      this.sleeperArcBounds.set([sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius], a * 4)
    })
    sleeperShadows.instanceMatrix.needsUpdate = true
    // The contact pads are switched off, not removed. They were placed while
    // the bed was invisible and sit 5.8 cm UNDER it (−0.088 against −0.03), so
    // now that the gravel draws they are buried anyway — and the bed's own
    // artwork carries a contact shadow round every board. Hidden rather than
    // deleted because removing the pool (or lifting it) changes the world
    // fingerprint; `visible` does not. 7,456 blended quads the frame no
    // longer pays for.
    sleeperShadows.visible = false
    this.scene.add(...sleeperArcs, tagGroup(sleeperShadows, 'sleeper-shadows'))

    // Wide ground plane so the world doesn't feel like it ends at the ballast
    // edge. Sized well past the skyline belt (see LOOP_SCALE in Track.ts) so no
    // edge is ever visible, even with the longer night fog range. Its detail
    // comes from the shared terrain shader (terrainMaterial.ts), read in world
    // space; its value and hue from the vertex colours below.
    // Segmented + vertex-colored: the corridor grass the embankment ribbon
    // rides on, opening into meadow and dry-field patches farther out — the
    // uniform billiard felt made the whole plain read as one flat slab.
    const GROUND_SEGS = 96
    const gardensOn = import.meta.env?.VITE_JL_GARDENS === '1'
    const groundSize = 14000
    const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize, GROUND_SEGS, GROUND_SEGS)
    const trackPts: { x: number; z: number }[] = []
    for (let i = 0; i < 256; i++) {
      const p = this.track.pointAt(i / 256)
      trackPts.push({ x: p.x, z: p.z })
    }
    const gPos = groundGeo.attributes.position
    const gColors = new Float32Array(gPos.count * 3)
    // Albedos relative to the shader's grey base (terrainArt.ts): a vertex
    // colour of 1 is the luminance of the retired 0.2.3 map, so these may
    // exceed 1 — the seasons repaint them from here.
    const corridor = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.corridor))
    const meadow = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.meadow))
    const scorch = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.scorch))
    const vCol = new THREE.Color()
    // The district's ground (WP-32): sampled from the same AmbienceTrack as
    // the air, at the nearest point of the line, and faded out with distance
    // so the plain between far-apart stretches of the ring does not become a
    // patchwork of whichever station happens to be closest.
    const gOrg = new Float32Array(gPos.count * 4)
    const gMin = new Float32Array(gPos.count * 4)
    // Autumn and winter's organic pull (zoneAmbience.groundToneSet), written alongside: the same mineral.
    const gOrgDry = new Float32Array(gPos.count * 4)
    const toneOn = GFX.groundTone
    for (let i = 0; i < gPos.count; i++) {
      // Plane is later rotated -90° around X, so local (x, y) is world (x, -z).
      const wx = gPos.getX(i)
      const wz = -gPos.getY(i)
      let d2min = Infinity
      let nearIdx = 0
      for (let k = 0; k < trackPts.length; k++) {
        const dx = trackPts[k].x - wx
        const dz = trackPts[k].z - wz
        const d2 = dx * dx + dz * dz
        if (d2 < d2min) {
          d2min = d2
          nearIdx = k
        }
      }
      const dist = Math.sqrt(d2min)
      // Terrain 2.0: the far plain rolls. Amplitude is zero near the rail
      // corridor by construction (see terrainRelief) and masked to zero on
      // the seaward side of the bay arc, where the water needs a dead-flat
      // bed to sit on. Local +z becomes world +y after the -90° rotation.
      const nearT = nearIdx / trackPts.length
      const tp = trackPts[nearIdx]
      const seaward = wx * wx + wz * wz > tp.x * tp.x + tp.z * tp.z
      const inBaySea = seaward && nearT > BAY_T0 - spanKm(0.58) && nearT < BAY_T1 + spanKm(0.2)
      const relief = !gardensOn ? 1 : reliefWeight(dist, groundSize / GROUND_SEGS, trackLen / trackPts.length, EMBANKMENT.crown + EMBANKMENT.skirt)
      gPos.setZ(i, inBaySea ? 0 : terrainRelief(wx, wz, dist) * relief)
      // Neutral until past the embankment's reach, then out into the fields.
      const far = THREE.MathUtils.clamp((dist - 160) / 320, 0, 1)
      // Low-frequency patchwork so the far ground varies instead of tiling:
      // meadows with the occasional dry scorched field.
      const n = Math.sin(wx * 0.0021 + wz * 0.0013) + Math.sin(wx * 0.0007 - wz * 0.0019 + 2.1)
      const green = THREE.MathUtils.clamp(0.55 + n * 0.42, 0, 1)
      vCol.copy(corridor)
        .lerp(meadow, far * green)
        .lerp(scorch, far * (1 - green) * 0.35)
      gColors[i * 3] = vCol.r
      gColors[i * 3 + 1] = vCol.g
      gColors[i * 3 + 2] = vCol.b
      // Written even when off (k = 0): a zeroed buffer would mean "weight 1, black".
      const zone = this.ambience.sample(nearT)
      const kTone = toneOn ? 1 - THREE.MathUtils.smoothstep(dist, GROUND_TONE_FADE_NEAR, GROUND_TONE_FADE_FAR) : 0
      writeGroundTone(gOrg, gMin, i, zone.groundOrganic, zone.groundMineral, kTone)
      writeGroundTone(gOrgDry, gMin, i, zone.groundOrganicDry, zone.groundMineral, kTone)
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3))
    groundGeo.setAttribute('aTerrOrg', new THREE.BufferAttribute(gOrg, 4))
    this.addGroundToneSwap(groundGeo.getAttribute('aTerrOrg') as THREE.BufferAttribute, gOrgDry)
    groundGeo.setAttribute('aTerrMin', new THREE.BufferAttribute(gMin, 4))
    groundGeo.computeVertexNormals() // the displaced hills need real normals to shade
    this.terrainPools.push(registerPool('terrain', groundGeo.getAttribute('color') as THREE.BufferAttribute))
    // ——— The hole over the Shibuya trench ———
    // The plane is one seamless sheet at -0.5, so without this it slices
    // straight across the cutting: diving toward the portal, the cab's eye
    // crossed y=-0.5 and visibly passed THROUGH the ground (Rubén's device
    // report). Four clipping planes with clipIntersection form the corridor
    // prism, and only fragments inside ALL four (the corridor) are dropped —
    // a clean rectangular opening that reads as the open cut it is. The
    // corridor is a chord approximation of the curved window: the track
    // deviates from the chord by up to 16.61 units over this arc (measured
    // numerically against the real CatmullRom — NOT the ~12 first guessed),
    // so ±26 of lateral margin covers the bore (±6.4 → reaches 23.0 from
    // the chord) everywhere along it. Anything placed at street level near
    // this window must clear the hole measured FROM THE CHORD: pines/scrub
    // resample under off<44, City blocks clamp to ≥59 (off − 16.61 − reach
    // must beat 26). If the ground ever gains castShadow, it also needs
    // clipShadows=true or its shadow won't have the hole.
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy()
    const roadCut = GFX.junction ? junctionFrame(this.track) : undefined
    const groundMat = createTerrainMaterial('plane', maxAniso, roadCut)
    // Kept for the wet look (trackBed.ts WET), which darkens the material
    // colour. The shader multiplies after it, so the two never fight.
    this.groundMat = groundMat
    {
      const holeHalfWidth = 26
      const capMargin = 6
      const tCenter = this.track.trenchCenterFraction
      const portalOff = trenchPortalOffset()
      const pA = this.track.pointAt(tCenter - portalOff)
      const pB = this.track.pointAt(tCenter + portalOff)
      const chord = new THREE.Vector3(pB.x - pA.x, 0, pB.z - pA.z).normalize()
      const lateral = new THREE.Vector3(-chord.z, 0, chord.x)
      const mid = new THREE.Vector3((pA.x + pB.x) / 2, 0, (pA.z + pB.z) / 2)
      // Outward normals: a fragment inside the corridor sits BEHIND all four
      // planes, which with clipIntersection=true is exactly what gets cut.
      const planes = [
        new THREE.Plane().setFromNormalAndCoplanarPoint(chord.clone().negate(), pA.clone().addScaledVector(chord, -capMargin)),
        new THREE.Plane().setFromNormalAndCoplanarPoint(chord.clone(), pB.clone().addScaledVector(chord, capMargin)),
        new THREE.Plane().setFromNormalAndCoplanarPoint(lateral.clone(), mid.clone().addScaledVector(lateral, holeHalfWidth)),
        new THREE.Plane().setFromNormalAndCoplanarPoint(lateral.clone().negate(), mid.clone().addScaledVector(lateral, -holeHalfWidth)),
      ]
      groundMat.clippingPlanes = planes
      groundMat.clipIntersection = true
    }
    const ground = new THREE.Mesh(groundGeo, groundMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.5
    ground.receiveShadow = true
    this.scene.add(tagGroup(ground, 'ground-plane'))
    warmTerrain(groundMat, ground)

    // Trackside embankment: a ribbon that follows the rails and carries the
    // ground up and over the hill in the quiet green zone. On flat stretches its
    // crown sits a hair above the city ground (a realistic raised rail bed);
    // where the curve climbs, it becomes a grassy hillside whose skirts tuck
    // back under the ground plane, so the hill grows out of the plain with no
    // seam. Vertex colour greens the slopes only where the land actually rises.
    const EMB_CROWN = EMBANKMENT.crown
    const EMB_SKIRT = EMBANKMENT.skirt
    const embLateral = [-(EMB_CROWN + EMB_SKIRT), -EMB_CROWN, EMB_CROWN, EMB_CROWN + EMB_SKIRT]
    const embPositions: number[] = []
    const embColors: number[] = []
    const embUvs: number[] = []
    // The district's ground, per ring (WP-32); the trench rings keep none.
    const embOrg = new Float32Array((segments + 1) * 16)
    const embMin = new Float32Array((segments + 1) * 16)
    const embOrgDry = new Float32Array((segments + 1) * 16)
    // The ribbon IS the visible ground beside the rails. Its vertex colour is
    // the same corridor grass as the plain it tucks under at the skirt foot
    // (so the two can never show a seam), deepening as the land rises; the
    // beaten earth beside the ballast is painted by the terrain shader from
    // the lateral distance in uv.x, not by the crown vertices, which sit 24 u
    // out and could only ever give a 48-unit smear.
    const crownGrass = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.corridor))
    const grassCol = new THREE.Color().setRGB(...relAlbedo(TERRAIN_ALBEDO.hill))
    // Inside the trench the ground is ballast and slab, not meadow — and it
    // must NOT join the seasonal repaint (snow doesn't fall inside a covered
    // tunnel). The trench rings get this fixed tone and are excluded from
    // the pool registration below (Yui, round 1).
    // 0x8b8d90 times the retired #6d7361 map, over the shader's grey base:
    // the 0.2.3 floor, unchanged.
    const trenchFloor = new THREE.Color(0x8b8d90).multiply(new THREE.Color(0x6d7361)).multiplyScalar(1 / TERRAIN_BASE)
    let trenchRingFirst = -1
    let trenchRingLast = -1
    const embCol = new THREE.Color()
    // uv.x carries the lateral distance for the shader's earth band (the
    // detail itself is read in world space and needs no UVs).
    const EMB_TILE = EMBANKMENT_UV_TILE
    const embTrackLen = this.streetTrack.getLength()
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const p = this.streetTrack.pointAt(t)
      const tangent = this.streetTrack.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const climb = THREE.MathUtils.clamp(p.y / HILL_PEAK, 0, 1)
      const inTrench = this.streetTrack.trenchDepthAt(t) > 0.4
      if (inTrench) {
        if (trenchRingFirst < 0) trenchRingFirst = i
        trenchRingLast = i
      }
      const zone = this.ambience.sample(t)
      const kTone = inTrench || !GFX.groundTone ? 0 : 1
      for (let k = 0; k < 4; k++) {
        writeGroundTone(embOrg, embMin, i * 4 + k, zone.groundOrganic, zone.groundMineral, kTone)
        writeGroundTone(embOrgDry, embMin, i * 4 + k, zone.groundOrganicDry, zone.groundMineral, kTone)
        const crown = k === 1 || k === 2
        // On level ground, end at the first full field boundary. The old
        // skirt crossed the plain at 33.67, right through the outer yards.
        // Leave a 1 cm lip. Hills and the cutting retain their full slopes.
        const levelEdge = gardensOn && !crown && p.y === 0
        const lateral = levelEdge ? Math.sign(embLateral[k]) * PARCEL.ribbonEdges[0] : embLateral[k]
        const y = levelEdge ? BASE_GROUND_Y + .01 : embankmentSurface(p.y, lateral)
        const pos = p.clone().addScaledVector(normal, lateral)
        embPositions.push(pos.x, y, pos.z)
        if (inTrench) embCol.copy(trenchFloor)
        else embCol.copy(crownGrass).lerp(grassCol, crown ? climb : climb * 0.6)
        embColors.push(embCol.r, embCol.g, embCol.b)
        // The trench floor is slab and ballast, not a path: no earth band.
        const lat = inTrench ? NO_WEAR_LATERAL : lateral
        embUvs.push(lat / EMB_TILE, (t * embTrackLen) / EMB_TILE)
      }
    }
    // Winding matters: with the lateral axis running along the track normal and
    // the strip advancing along the tangent, the naive order produces DOWNWARD
    // face normals — the whole hill renders inside-out and vanishes through
    // backface culling. This order keeps the surface facing the sky.
    const embIndices: number[] = []
    for (let i = 0; i < segments; i++) {
      const base = i * 4
      const next = (i + 1) * 4
      for (let k = 0; k < 3; k++) {
        const a = base + k, b = base + k + 1, c = next + k, d = next + k + 1
        embIndices.push(a, b, c, b, d, c)
      }
    }
    const embGeo = new THREE.BufferGeometry()
    embGeo.setAttribute('position', new THREE.Float32BufferAttribute(embPositions, 3))
    embGeo.setAttribute('color', new THREE.Float32BufferAttribute(embColors, 3))
    embGeo.setAttribute('uv', new THREE.Float32BufferAttribute(embUvs, 2))
    embGeo.setAttribute('aTerrOrg', new THREE.BufferAttribute(embOrg, 4))
    this.addGroundToneSwap(embGeo.getAttribute('aTerrOrg') as THREE.BufferAttribute, embOrgDry)
    embGeo.setAttribute('aTerrMin', new THREE.BufferAttribute(embMin, 4))
    embGeo.setIndex(embIndices)
    if (gardensOn) {
      // The road must follow the actual terrain triangles before culling
      // starts reordering their indices. Its XZ footprint and UVs stay put.
      const road = this.scenery.mountainRoad
      road.geometry = fitMountainRoad(road.geometry, groundGeo, embGeo)
      this.scenery.fittedRoad = road
    }
    embGeo.computeVertexNormals()
    // Two pools bracketing the trench window, so the seasons never repaint
    // the tunnel floor (winter frost INSIDE a covered box read as a bug).
    const embAttr = embGeo.getAttribute('color') as THREE.BufferAttribute
    if (trenchRingFirst >= 0) {
      this.terrainPools.push(registerPool('terrain', embAttr, 0, trenchRingFirst * 4))
      this.terrainPools.push(registerPool('terrain', embAttr, (trenchRingLast + 1) * 4))
    } else {
      this.terrainPools.push(registerPool('terrain', embAttr))
    }
    // The same shader as the plane, so grain and green agree across the seam.
    const yards = this.scenery.gardens
    const embMat = createTerrainMaterial('embankment', maxAniso, roadCut, yards.length ? gardenStrip(yards, embTrackLen) : undefined)
    this.embMat = embMat
    this.routeVisibility.add(embGeo)
    const embankment = new THREE.Mesh(embGeo, embMat)
    embankment.receiveShadow = true
    // No castShadow: a ribbon this large self-shadows into acne across the
    // slope, and the ground plane it blends into doesn't cast either.
    this.scene.add(tagGroup(embankment, 'embankment'))
    warmTerrain(embMat, embankment)

    // Worn corridor beside the rails: a wider, alpha-edged band of beaten
    // earth riding just above the ground plane, so the trackside looks used
    // and the pristine ground only starts a little way out.
    const wearPositions: number[] = []
    const wearUvs: number[] = []
    const wearHalf = 14
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const p = this.track.pointAt(t)
      const tangent = this.track.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const pl = p.clone().addScaledVector(normal, wearHalf)
      const pr = p.clone().addScaledVector(normal, -wearHalf)
      wearPositions.push(pl.x, p.y - 0.42, pl.z, pr.x, p.y - 0.42, pr.z)
      wearUvs.push(0, t * 260, 1, t * 260)
    }
    const wearGeo = new THREE.BufferGeometry()
    wearGeo.setAttribute('position', new THREE.Float32BufferAttribute(wearPositions, 3))
    wearGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wearUvs, 2))
    // Its own index list: it used to borrow the bed's, and so shared the
    // bed's upside-down winding — this band has never been drawn either.
    wearGeo.setIndex(ribbonIndicesPlusFirst(segments))
    wearGeo.computeVertexNormals()
    const wearMat = new THREE.MeshStandardMaterial({
      map: makeTracksideWearTexture(),
      transparent: true,
      depthWrite: false,
      roughness: 1,
    })
    this.wearMat = wearMat
    const wear = new THREE.Mesh(wearGeo, wearMat)
    wear.receiveShadow = true
    // Fixed, and then left OFF: turned the right way up it is a 28-unit
    // blended band across the foreground of every cab frame, on top of an
    // embankment tone that was approved without it. The worked-earth corridor
    // belongs to the terrain material's pass; until then it stays in the
    // scene (and in the fingerprint) but out of the frame.
    wear.visible = false
    this.scene.add(tagGroup(wear, 'trackside-wear'))

    // Rails: still the six-sided tube (four sides would turn the head into a
    // knife edge, and this is the first build where the rail reads against
    // gravel). What changes is colour only: polished steel on the running
    // surface, rust down the web, as a vertex attribute — the material colour
    // stays what it was, so the head is exactly the rail of the last release.
    const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.85, vertexColors: true })
    const railHead = new THREE.Color(1, 1, 1)
    const railWeb = new THREE.Color(0.46, 0.25, 0.15)
    const railTint = new THREE.Color()
    for (const offset of [0.75, -0.75]) {
      const curve = new RailTubeCurve(this.track, offset, segments)
      const railGeo = new THREE.TubeGeometry(curve, curve.segments, 0.09, 6, true)
      // From the tube's own normals rather than from the vertex order, so it
      // holds wherever the Frenet frames happen to put the seam.
      const railNormal = railGeo.getAttribute('normal')
      const railColor = new Float32Array(railNormal.count * 3)
      for (let i = 0; i < railNormal.count; i++) {
        railTint.copy(railWeb).lerp(railHead, THREE.MathUtils.smoothstep(railNormal.getY(i), 0.15, 0.9))
        railColor[i * 3] = railTint.r
        railColor[i * 3 + 1] = railTint.g
        railColor[i * 3 + 2] = railTint.b
      }
      railGeo.setAttribute('color', new THREE.BufferAttribute(railColor, 3))
      this.routeVisibility.add(railGeo)
      const rail = new THREE.Mesh(railGeo, railMat)
      // No castShadow: an 18 cm rail is well under a texel of the sun's
      // shadow map, so its 21,600 triangles went through the shadow pass to
      // draw nothing. The dark line under each rail is painted into the bed.
      rail.receiveShadow = true
      this.scene.add(tagGroup(rail, 'rails'))
    }

    this.buildCatenary()
  }

  private buildCatenary() {
    // Where each mast stands is decided in poleLayout.ts: the platform
    // clearance test measures that same list, so it cannot drift from this.
    // The masts that stood in a right-door platform cross to the other side
    // of the track for its length (WP-P); `?poles=legacy` keeps 0.2.3's line.
    // Masts a station shell reaches past its slab cross over as well (the
    // shells are known before any of this is built: see stationShells.ts).
    const stops = GFX.poleClearance ? platformStops(this.track) : []
    const shells = GFX.poleClearance ? this.shells : undefined
    const masts = catenaryMasts(this.track, stops, shells)
    for (const mast of masts) {
      const gap = this.parallel?.offset(mast.t)
      if (gap && mast.offset > 0) {
        mast.offset += mastShift(gap)
        mast.relocated = true
      }
    }
    if (GFX.poleClearance) {
      const report = poleClearanceReport('catenary', this.track, masts, stops, shells)
      enforcePoleClearance(report, import.meta.env.DEV)
      if (import.meta.env.DEV) document.documentElement.dataset.polesCatenary = JSON.stringify(report)
    }
    const poleCount = masts.length
    const poleHeight = 7
    const armLength = 4.6
    const wireHeight = CONTACT_WIRE_Y

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.5, roughness: 0.5 })
    // Shafts run longer so their feet sink just below the ground plane
    // (-0.58) instead of hovering at track height.
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.16, poleHeight + 0.58, 8), poleMat, poleCount)
    // No castShadow: a 30 cm shaft is about one texel of the sun's shadow map
    // at best, so all 301 went through the shadow pass for a line too thin to
    // survive its filtering.
    poles.castShadow = false
    const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(armLength, 0.1, 0.1), poleMat, poleCount)

    const dummy = new THREE.Object3D()
    for (let i = 0; i < poleCount; i++) {
      const t = masts[i].t
      const p = this.track.pointAt(t)
      const tangent = this.track.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const base = p.clone().addScaledVector(normal, masts[i].offset)
      // Inside the tunnel the wire hangs from the lining, not from poles —
      // bury the instances that would otherwise stab through the ceiling.
      const buried = masts[i].buried ? -500 : 0
      // +1 on the driver's right (where the line runs), −1 for a mast moved
      // across the track: the arm always reaches in towards the wire.
      const side = Math.sign(masts[i].offset)

      if (masts[i].relocated) {
        // A moved mast is planted on the ground it now stands on, not on the
        // track's Y: the shaft runs from just under `groundHeightAt` up to
        // the same top as every other mast, so the arm still meets the wire.
        const foot = groundHeightAt(p.y, masts[i].offset) - POLE_CLEARANCE.footSink
        const top = p.y + poleHeight
        dummy.position.set(base.x, (foot + top) / 2, base.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(1, (top - foot) / (poleHeight + 0.58), 1)
        dummy.updateMatrix()
        dummy.scale.set(1, 1, 1)
      } else {
        dummy.position.set(base.x, base.y + (poleHeight - 0.58) / 2 + buried, base.z)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
      }
      poles.setMatrixAt(i, dummy.matrix)

      const reach = this.parallel?.offset(t) ? Math.abs(masts[i].offset) + 0.5 : armLength
      const armCenter = base.clone().addScaledVector(normal, (-reach / 2) * side)
      dummy.scale.x = reach / armLength
      dummy.position.set(armCenter.x, base.y + poleHeight + buried, armCenter.z)
      const inward = normal.clone().multiplyScalar(-side)
      dummy.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), inward)
      dummy.updateMatrix()
      arms.setMatrixAt(i, dummy.matrix)
      dummy.scale.x = 1
    }
    poles.instanceMatrix.needsUpdate = true
    arms.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(poles, 'catenary-poles'), tagGroup(arms, 'catenary-arms'))

    const wireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.6, roughness: 0.4 })
    const wireCurve = new CatenaryCurve(this.track, wireHeight, 0.18, poleCount)
    // Four segments a span (~10.5 units), down from eight. The wire is 7 cm
    // across and 6.6 up: its 18 cm sag is all it shows, and four chords sample
    // it at 0, 0.71, 1, 0.71 of full depth — the kink at each quarter point is
    // about a degree. Real contact wire is a run of near-straight chords
    // between droppers anyway. Being a whole multiple of the pole count keeps
    // a ring of vertices on every pole, so the wire still meets each arm.
    // Halves the wire's triangles (~24k → ~12k).
    const wireGeo = new THREE.TubeGeometry(wireCurve, poleCount * 4, 0.035, 5, true)
    this.routeVisibility.add(wireGeo)
    const wire = new THREE.Mesh(wireGeo, wireMat)
    this.scene.add(tagGroup(wire, 'catenary-wire'))
  }

  /**
   * The cab, built in eye-local coordinates but hung from the SCENE, not from
   * the camera. Parented to the camera it rotated with your head — you could
   * never turn to look at your own console, because the console turned with
   * you. Now updateCameraFromTrain() plants the rig at the eye's base
   * transform each frame and only the camera takes the look rotation, so the
   * cab stays bolted to the train and you look around inside it.
   */
  private buildCabRig() {
    // The cab used to be assembled right here: a windscreen tint, a console
    // box, two uprights, a visor, three lamp beads and a stick. It now lives in
    // CabInterior, which derives every measurement from the same TrainConsist
    // constants the exterior is built from — that agreement is the point.
    this.cab = new CabInterior(this.scene)
    this.cabRig = this.cab.group
    // The operator is budgeted separately from the desk itself.
    const order = GFX.occluder ? OPAQUE_ORDER.cab : 0
    const crafted = GFX.cabCraft && GFX.cabFinish
    if (GFX.cabDriver && GFX.seatedDriver && crafted) {
      this.seatedDriver = new SeatedDriver(order)
      this.driverVisibility = new DriverVisibility(this.seatedDriver)
      this.cabRig.add(this.seatedDriver.group)
    }
    this.driver = new CabDriver(order, crafted, !!this.seatedDriver)
    this.driver.group.visible = GFX.cabDriver
    this.cabRig.add(this.driver.group)
    if (GFX.showa && this.seatedDriver && this.driver.arms) {
      // Register before the atmosphere and the first camera cut.
      this.exteriorDriver = new ExteriorDriver(this.seatedDriver, this.driver, this.cab)
      this.scene.add(this.exteriorDriver.mesh)
    }
    // Only worth voicing from inside: outside you cannot hear the cylinders.
    this.cab.onBrakeAir = (d) => {
      if (this.cameraMode === 'cab') audio.brakeAir(d * 12)
    }
  }

  /** Train headlight — a soft forward spot that only matters after dusk, when it sweeps the ballast ahead of the cab. */
  private buildHeadlight() {
    this.headlight = new THREE.SpotLight(0xfff4d8, 0, 130, 0.42, 0.55, 1.2)
    // A double from birth (doubleFields.ts): 0 all day, its first fraction at dusk rewrote the light's map.
    doubleFields(this.headlight, ['intensity'])
    this.headlight.castShadow = false
    this.scene.add(this.headlight)
    this.scene.add(this.headlight.target)
  }

  /**
   * Where along the loop the train is DRAWN this frame: between its last two
   * physics states, by as much as the leftover frame time reaches into the
   * next step. Camera, cab rig, consist, headlight and the tunnel/district air
   * all take this one value — two of them disagreeing by a fraction of a step
   * is the train shivering against its own camera in the outside views.
   *
   * Anything that DECIDES something (stop detection, scoring, the timetable,
   * announcements, the platform crowd, PerfLog) keeps reading
   * train.progressFraction.
   */
  private presentedProgress(): number {
    return interpolateLoopProgress(
      this.train.prevProgressFraction,
      this.train.progressFraction,
      this.renderAlpha,
      INTERP_SNAP_UNITS / this.track.getLength(),
    )
  }

  private updateHeadlight() {
    const night = this.dayNight.nightFactor
    // The tunnel counts as night for every lamp the train owns.
    const dark = Math.max(night, this.tunnelF)
    // The cab's own lamp breathes with the dark from inside CabInterior.update.
    // Fully off (and skipped by the renderer) in daylight — an intensity-0
    // spot still costs per-fragment work in every standard material.
    this.headlight.visible = dark > 0.01
    if (!this.headlight.visible) return
    this.consist.aimHeadlight(this.headlight, this.presentedProgress(), this.ride.cars[0])
    this.headlight.intensity = Math.max(night, this.tunnelF) * 260
  }

  /** Adds points for a stop grade (with perfect-streak bonus), persists the best, and returns what was gained. */
  private applyScore(grade: string): number {
    let gained = GRADE_POINTS[grade] ?? 0
    if (grade === 'perfect') {
      this.perfectStreak++
      gained += Math.min((this.perfectStreak - 1) * STREAK_BONUS, STREAK_BONUS_CAP)
    } else {
      this.perfectStreak = 0
    }
    this.score += gained
    this.commitScore()
    return gained
  }

  private updateLever(dt: number) {
    this.cab.update(dt, {
      // The needle is drawn, so it reads the drawn state like the rest of the cab.
      speedKmh: THREE.MathUtils.lerp(this.train.prevSpeedKmh, this.train.speedKmh, this.renderAlpha),
      notch: this.train.notch,
      doorsOpenAmount: this.train.doorsOpenAmount,
      nightFactor: this.dayNight.nightFactor,
      tunnelFactor: this.tunnelF,
      lampDip: this.readingLamp.dip,
      // A closed winter sky presses the warmth harder — the amber must
      // survive even a whiteout JPEG (Yui, round 2).
      coldOutside: this.season === 'winter' ? 1 + 0.35 * this.dayNight.overcast : 0,
      // Eased in the windshield block (last frame's value: the frost creeps
      // over seconds, one frame of lag is nothing). The pane repaints itself
      // on quantised steps.
      frost: this.glassState.frost,
      // The horizon seen through the glass, by reference (no copy): the room
      // takes the hour's warmth from it, under ?cabsky=on (opt-in).
      skyTint: this.dayNight.horizonColor,
    })
    this.updateDriver(dt)
    if (this.train.targetStationIndex !== this.lastDestinationIdx) {
      this.lastDestinationIdx = this.train.targetStationIndex
      // Watch the REPLACEMENT: its upload is a real per-station cost that the
      // resident texture count cannot see. The outgoing roll may never have
      // been drawn, so stop waiting for it first.
      const watch = this.uploadWatch
      const fresh = this.cab.setDestination(this.train.targetStation.nameEn.toUpperCase(),
        watch ? (old) => watch.forget(old) : undefined)
      watch?.watch(fresh)
    }
  }

  private updateDriver(dt: number) {
    if (!GFX.cabDriver) return
    const driver = this.driverInput
    driver.speedKmh = this.train.speedKmh
    driver.notch = this.train.notch
    driver.doorsOpenAmount = this.train.doorsOpenAmount
    driver.distanceToStation = this.train.distanceToTarget
    driver.desk = this.ui.analog || this.coach.instructor
    driver.targetStationIndex = this.train.targetStationIndex
    driver.enabled = GFX.rideMotion && getRideMotion() > 0
    const outside = this.cameraMode !== 'cab'
    if (outside && !this.exteriorDriver) {
      this.driver.gestures.update(dt, driver)
      return
    }
    const { headPitch, headRoll, headSway } = this.ride
    this.seatedDriver?.update(this.cab.handleLight, headPitch, headRoll, headSway)
    this.driver.update(dt, driver, this.cab.masterGrip, this.cab.brakeGrip, this.cab.handleLight,
      this.camera.aspect < 1, this.cab.doorControl, outside ? 'exterior' : this.seatedDriver?.torso, this.cab.emergencyControl)
    if (outside && this.exteriorDriver) {
      this.exteriorDriver.update(this.consist.carMatrix(0), STATIONS[driver.targetStationIndex].doorSide,
        driver.enabled, Math.max(this.dayNight.nightFactor, this.tunnelF))
    }
  }

  private cancelCinema() {
    const before = this.cinema.state
    this.cinema.cancel()
    this.syncCinema(before)
  }

  private syncCinema(before: CinemaState, automaticReturn = false) {
    const state = this.cinema.state
    if (before === state) return
    this.ui.setCinema(state)
    if (state === 'playing') this.applyCamera('exterior', true)
    if (before === 'playing') {
      audio.setCrossingView(false, 0, 0)
      this.applyCamera('cab', true)
      // One live WebGL image throughout. Fade only the canvas, never
      // controls, and keep an explicit tap back to the cab immediate.
      if (automaticReturn && getRideMotion() > 0) {
        this.renderer.domElement.animate?.([{ opacity: .48 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
      }
    }
  }

  /** Persistent views chosen by the player always take priority over a shot. */
  setCameraMode(mode: CameraMode) {
    if (this.cinema.state !== 'idle') {
      if (this.cinema.playing) audio.setCrossingView(false, 0, 0)
      this.cinema.cancel()
      this.ui.setCinema('idle')
    }
    writePref(CAMERA_KEY, mode)
    this.applyCamera(mode, false)
    if (mode === 'exterior' && this.extAuto && this.exteriorDriver && !this.driverWindowTipShown
      && this.running && this.started && this.coach.active && this.coach.instructor
      && this.train.distanceToTarget > 250 && !this.probe && !FORCE_CANONICAL) {
      this.ui.showDriverWindowTip()
      this.driverWindowTipShown = true
    }
  }

  private applyCamera(mode: CameraMode, temporary: boolean) {
    this.viewTaps.reset()
    this.driverWindow = false
    this.cameraMode = mode
    this.cabRig.visible = mode === 'cab'
    this.consist.setVisible(mode !== 'cab')
    if (this.exteriorDriver) this.exteriorDriver.mesh.visible = false
    this.ui.setCameraMode(mode)
    // The cab's head rotation is its own; entering an outside view resets it
    // so returning to the cab always faces down the track.
    if (!temporary && mode !== 'cab') {
      this.lookYaw = 0
      this.lookPitch = 0
    }
    if (mode === 'platform') {
      this.platformStation = this.train.targetStationIndex
      this.platYaw = 0
      this.platPitch = 0
    }
    // A security lens is wide; everything else keeps the game's own framing
    // (fitted to the HUD on wide screens — see applyProjection).
    this.applyProjection(true)
    this.ui.setCctv(mode === 'platform')
    // Spring's flowers are hue; in the CCTV's grey they would read as glare.
    setTerrainCctv(mode === 'platform')
    // Remember the perspective even before the first tap unlocks Web Audio.
    audio.setListenerView(mode)
    this.updateCameraFromTrain()
    // A cut while paused has no simulation step. Place the front bogie
    // and its driver together without consuming an input or a gesture.
    if (mode !== 'cab' && !this.running) {
      this.consist.update(this.presentedProgress(), this.train.doorsOpenAmount,
        STATIONS[this.train.targetStationIndex].doorSide, this.dayNight.nightFactor, this.ride.cars, this.flow.onboard)
      this.updateDriver(0)
    }
    if (!this.running) this.renderOnce()
  }

  /** The lens currently applied: field of view and lens shift (framing.ts). */
  private framing: Framing = { fovY: 68, fovX: 0, shiftY: 0 }
  /** Last HUD measurement and the viewport it was taken at — see measureHudGap. */
  private hudGap: { w: number; h: number; wide: boolean; input: FramingInput | null } = { w: 0, h: 0, wide: false, input: null }
  private safeProbe: HTMLDivElement | null = null

  /**
   * THE place the camera's projection is built. Three things used to call
   * updateProjectionMatrix on their own (a change of view, a resize, the
   * tunnel's far plane); with a lens shift that is no longer a one-liner, and
   * any caller that rebuilt the matrix without it would make the picture jump
   * as the cab entered a tunnel. The shift goes through three's view offset,
   * which updateProjectionMatrix itself applies, so even a stray rebuild
   * elsewhere (warm-up, the harness) keeps it.
   *
   * `refit` re-solves the framing — reads the HUD's rects, which forces a
   * layout — and only happens on a resize or a change of view. The tunnel's
   * far-plane swap passes nothing: same lens, new far plane, no DOM read on
   * the frame path.
   */
  private applyProjection(refit = false) {
    const cam = this.camera
    const w = Math.max(1, this.renderer.domElement.clientWidth || window.innerWidth)
    const h = Math.max(1, this.renderer.domElement.clientHeight || window.innerHeight)
    // The lens is fitted to the HUD as it is laid out for the view the lens really takes (cabViewHud.refitToHud:
    // measure for the view asked for, solve, and if the wide solver fell back to the classic lens, once more
    // against the classic HUD). On a refit only — a resize, a change of view or of camera — never per frame.
    let input: FramingInput | null = null
    if (refit) {
      const fitted = refitToHud({
        setEffective: (view) => this.ui?.setEffectiveCabView(view) ?? false,
        measure: () => this.measureHudGap(w, h),
        solve: (i, forceClassic) => solveFraming(forceClassic ? { ...i, view: 'classic' } : i),
      })
      input = fitted.input
      this.framing = fitted.framing
      if (this.cameraMode === 'cab') {
        this.cab.setPortraitDesk(!!this.framing.pitchDown)
        this.lookPitch = Math.max(this.lookPitch, (this.framing.pitchDown ?? 0) - LAP_PITCH_LIMIT)
        // A paused rotation must also put the hands on the new handles.
        this.updateDriver(0)
        this.updateCameraFromTrain()
      }
    }
    cam.fov = this.cinema.playing ? crossingFov(w / h)
      : this.driverWindow ? driverWindowFov(w / h) : this.framing.fovY
    if (!this.cinema.playing && !this.driverWindow && this.framing.shiftY !== 0) {
      // +shift NDC moves the picture up: the frustum window slides DOWN by
      // shift × h/2 px of a full view the same size as the canvas.
      cam.setViewOffset(w, h, 0, (this.framing.shiftY * h) / 2, w, h)
    } else if (cam.view) {
      cam.clearViewOffset()
    }
    cam.updateProjectionMatrix()
    // The 3D figures' cut follows the lens (art021Contract.ART021_MODEL_LOD) — only when they exist (`?npc3d=on`).
    if (GFX.npc3d) setHybridModelFocal(focalPixels(cam.projectionMatrix.elements[5], this.renderer.domElement.height))
    // `data-frame`: what the lens gives the world, for the acta's framing
    // gates. Always measured for the CAB lens (the gates are about the
    // windscreen), whichever view is live; only on a refit, never per frame.
    if (import.meta.env.DEV && input) {
      const f = this.framing
      const cabInput = { ...input, mode: 'cab' as const }
      const cabLens = input.mode === 'cab' ? f : solveFraming(cabInput)
      const r = measureFraming(cabInput, cabLens)
      document.documentElement.setAttribute(
        'data-frame',
        JSON.stringify({
          mode: input.mode,
          frame: GFX.frame,
          viewport: [w, h],
          fovY: +f.fovY.toFixed(2),
          pitchDown: +THREE.MathUtils.radToDeg(f.pitchDown ?? 0).toFixed(2),
          fovX: +f.fovX.toFixed(2),
          shiftY: +f.shiftY.toFixed(4),
          cab: { fovY: +cabLens.fovY.toFixed(2), shiftY: +cabLens.shiftY.toFixed(4), ...r },
          figureLod: Math.round(hybridModelLodDistance()),
          hudRects: input.hud.length,
          safe: input.safe,
        }),
      )
    }
  }

  /**
   * The HUD's free gap for the framing: its persistent rects and the safe-area.
   *
   * A capture with the HUD switched off (`hud: false` hides the layers with
   * display:none) must still be framed exactly as the game with its HUD, or
   * the harness would be measuring a lens no player sees. So a measurement
   * that finds the layers not laid out reuses the last one at the same size,
   * and failing that lifts the harness's switch for the duration of one
   * synchronous read (layout only, no paint in between).
   */
  private measureHudGap(w: number, h: number): FramingInput {
    const mode = this.cameraMode
    // Read even when the result cannot use it (legacy lens, CCTV): the
    // instrument still has to say how much of the glass the HUD covers.
    const base = { width: w, height: h, mode, legacy: GFX.frame === 'legacy', cab: CAB_FRAMING,
      portraitDesk: GFX.portraitDesk && GFX.cabCraft && GFX.cabFinish }
    const layers = Array.from(document.querySelectorAll('.hud, .controls-layer'))
    const laidOut = layers.length > 0 && layers.every((el) => el.getClientRects().length > 0)
    const root = document.documentElement
    // The remembered rects are those of ONE layout: the wide view's HUD and the classic one's are not each
    // other's (after a fall back to the classic lens, a capture without HUD would fit the wide lens to the
    // classic rects).
    const wide = root.classList.contains(WIDE_HUD_CLASS)
    if (!laidOut && this.hudGap.input && this.hudGap.w === w && this.hudGap.h === h && this.hudGap.wide === wide) {
      return { ...base, hud: this.hudGap.input.hud, safe: this.hudGap.input.safe }
    }
    const captureHud = root.getAttribute('data-capture-hud')
    if (!laidOut && captureHud !== null) root.removeAttribute('data-capture-hud')
    try {
      const hud = readHudRects(layers, w)
      const safe = this.readSafeArea()
      const input: FramingInput = { ...base, hud, safe }
      // Only a real measurement is remembered.
      if (hud.length > 0) this.hudGap = { w, h, wide, input }
      return input
    } finally {
      if (!laidOut && captureHud !== null) root.setAttribute('data-capture-hud', captureHud)
    }
  }

  /** The safe-area insets in px, through a probe element: `env()` only resolves inside a property. */
  private readSafeArea() {
    if (!this.safeProbe) {
      const el = document.createElement('div')
      el.style.cssText =
        'position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;width:0;height:0;' +
        'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'
      document.body.appendChild(el)
      this.safeProbe = el
    }
    const cs = getComputedStyle(this.safeProbe)
    const px = (v: string) => parseFloat(v) || 0
    return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) }
  }

  // Scratch space for the per-frame camera solve — this runs every rendered
  // frame in all three views, so it must not feed the GC (Marco, round 2:
  // the old body allocated ~10 temporaries per frame).
  private readonly camPoint = new THREE.Vector3()
  private readonly camTangent = new THREE.Vector3()
  private readonly camNormal = new THREE.Vector3()
  private readonly camEye = new THREE.Vector3()
  private readonly tunnelCamera = new TunnelCamera()
  private tunnelCull?: TunnelCull
  private readonly camAim = new THREE.Vector3()
  private readonly camMat = new THREE.Matrix4()
  private readonly camQuatBase = new THREE.Quaternion()
  private readonly camQuatLook = new THREE.Quaternion()
  private readonly camEuler = new THREE.Euler()

  private updateCameraFromTrain() {
    // The consist is centred on progressFraction, so the driver's eye sits a
    // half-train ahead of it — which also means a perfect stop now leaves the
    // cab at the platform's leading end, the way a real one does.
    const len = this.track.getLength()
    const t = this.presentedProgress()

    if (this.cameraMode === 'cab') {
      const tCab = THREE.MathUtils.euclideanModulo(t + CAB_OFFSET / len, 1)
      const point = this.track.pointAt(tCab, this.camPoint)
      const tangent = this.track.tangentAt(tCab, this.camTangent)
      // Dead on the centreline: offset to one side, the track ran off-centre
      // in the windscreen and the whole view read as crooked.
      const eye = this.camEye.copy(point)
      eye.y += CAB_EYE_Y
      this.camMat.lookAt(eye, this.camAim.copy(eye).add(tangent), WORLD_UP)
      const baseQuat = this.camQuatBase.setFromRotationMatrix(this.camMat)
      // Car +X/+Z are camera -X/-Z. Rotate the eye around the same point
      // under the leading car as the exterior, preserving the original lens.
      const car = this.ride.cars[0]
      if (car.roll || car.pitch || car.sway || car.heave) {
        const offset = CAB_OFFSET - CAR_OFFSETS[0]
        const body = this.camQuatLook.setFromEuler(this.camEuler.set(-car.pitch, 0, -car.roll, 'ZXY'))
        const delta = this.camNormal.set(0, CAB_EYE_Y, -offset).applyQuaternion(body)
        delta.set(delta.x - car.sway, delta.y - CAB_EYE_Y + car.heave, delta.z + offset)
        eye.add(delta.applyQuaternion(baseQuat))
        baseQuat.multiply(body)
      }
      this.cabRig.position.copy(eye)
      this.cabRig.quaternion.copy(baseQuat)
      this.camera.position.copy(eye)
      // Only the driver's head takes the inertial nod and the manual look.
      const { headPitch, headRoll, headSway, headHeave } = this.ride
      if (headPitch || headRoll || headSway || headHeave) {
        this.camera.position.add(this.camNormal.set(headRoll * 1.1 + headSway, headHeave, -headPitch * 0.8).applyQuaternion(baseQuat))
        baseQuat.multiply(this.camQuatLook.setFromEuler(this.camEuler.set(-headPitch, 0, -headRoll, 'ZXY')))
      }
      const pitch = Math.max(-LAP_PITCH_LIMIT, this.lookPitch - (this.framing.pitchDown ?? 0))
      // Lean over the lap as the chin drops, keeping the near plane clear
      // of the collar. The normal driving eye stays on its original mount.
      if (this.seatedDriver && pitch < -.32) {
        const lean = .15 * THREE.MathUtils.smoothstep(-pitch, .32, LAP_PITCH_LIMIT)
        this.camera.position.add(this.camNormal.set(0, 0, -lean).applyQuaternion(this.cabRig.quaternion))
      }
      const lookQuat = this.camQuatLook.setFromEuler(this.camEuler.set(pitch, this.lookYaw, 0, 'YXZ'))
      this.camera.quaternion.copy(baseQuat).multiply(lookQuat)
      return
    }

    if (this.cinema.playing && this.traffic) {
      this.cinema.place(this.camera, this.traffic.crossingFrame, GFX.rideMotion ? getRideMotion() : 0)
      this.camera.getWorldDirection(this.camTangent)
      return
    }
    if (this.cameraMode === 'exterior') {
      // An orbit around the consist, deliberately fenced in: you can swing all
      // the way around the sides, but the elevation is clamped so the camera
      // never drops to train height (which put you inside the bodywork and
      // lost the train entirely) and never rises to a map view.
      // Never mirror the orbit on a change of platform or interfere
      // with the player's chosen angle. Only the automatic orbit lifts
      // over the interchange. Keep the actual angles for a seamless drag.
      const point = this.track.pointAt(t, this.camPoint)
      const tangent = this.track.tangentAt(t, this.camTangent)
      const normal = this.camNormal.set(tangent.z, 0, -tangent.x).normalize()
      const toBridge = GFX.junction && GFX.rideMotion && getRideMotion() === 1 && !this.driverWindow
        ? (junctionT(this.track) - t) * len : Infinity
      const lift = junctionLift(-toBridge)
      this.extLead = this.extAuto ? lift : Math.min(this.extLead, lift)
      if (this.extAuto) {
        const from = this.train.currentStationIndex, to = this.train.targetStationIndex
        const behind = STATIONS[from].doorSide === 'right' ? Math.abs(shortestLoopDelta(t, this.track.markerFor(from).tFraction)) : Infinity
        const ahead = STATIONS[to].doorSide === 'right' ? Math.abs(shortestLoopDelta(t, this.track.markerFor(to).tFraction)) : Infinity
        // Open out on the climb, then look back through the two forks.
        const yaw = 1.94 + .5 * THREE.MathUtils.smoothstep(toBridge, 39, 101)
        this.extYaw = THREE.MathUtils.lerp(showaYaw(Math.min(behind, ahead) * len), yaw, lift)
        this.extPitch = THREE.MathUtils.lerp(DRIVER_PITCH, .546, lift)
      }
      if (this.driverWindow) {
        // Ride the same leading-car frame as the driver's hands. The lens
        // stays just outside the sliding side sash, even in the tunnel.
        const car = this.consist.carMatrix(0)
        const z = CAB_OFFSET - CAR_OFFSETS[0]
        const eye = this.camEye.set(-2.56, 3.37, z + 1.87).applyMatrix4(car)
        const focus = this.camAim.set(0, 2.665, z + .93).applyMatrix4(car)
        this.camMat.lookAt(eye, focus, this.camNormal.set(0, 1, 0).transformDirection(car))
        this.camera.position.copy(eye)
        this.camera.quaternion.setFromRotationMatrix(this.camMat)
        this.canopyCut?.update(point, tangent, eye, CONSIST_LEN)
        return
      }
      const yaw = this.extYaw
      const dist = EXT_DISTANCE * Math.cos(this.extPitch)
      const height = EXT_DISTANCE * Math.sin(this.extPitch)
      const focus = this.camAim.copy(point)
      focus.y += EXT_FOCUS_Y
      const lateral = Math.cos(yaw) * dist
      const eye = this.camEye
        .copy(focus)
        .addScaledVector(normal, GFX.showa ? exteriorLateral(lateral, this.extPitch) : lateral)
        .addScaledVector(tangent, Math.sin(yaw) * dist)
      eye.y += height
      // On the low frontal arc the middle car used to aim the lens over the
      // driver's head. Ease the aim towards the front cab, keeping the orbit
      // and the rear, side and high views unchanged.
      const front = THREE.MathUtils.smoothstep(Math.sin(yaw), GFX.showa ? .05 : .79, .99)
      const low = 1 - THREE.MathUtils.smoothstep(this.extPitch, EXT_PITCH_MIN, 0.42)
      focus.addScaledVector(tangent, front * low * CAB_OFFSET)
      if (this.extLead) {
        eye.addScaledVector(tangent, 18 * this.extLead)
        focus.addScaledVector(tangent, 12 * this.extLead)
      }
      this.canopyCut?.update(point, tangent, eye, CONSIST_LEN)
      if (GFX.bore) this.tunnelCamera.blend(this.track, t, yaw, this.extPitch, eye, focus)
      this.camMat.lookAt(eye, focus, WORLD_UP)
      this.camera.position.copy(eye)
      this.camera.quaternion.setFromRotationMatrix(this.camMat)
      return
    }


    // Platform view: standing on the slab of the station being approached,
    // roughly where a passenger waits, watching the train come in.
    // The platform camera stays put until the train has really gone. Following
    // targetStationIndex teleported you to the next station the instant the
    // train's nose cleared this one, mid-departure.
    if (this.platformStation !== this.train.targetStationIndex) {
      const held = this.track.markerFor(this.platformStation).tFraction
      const behind = ((((t - held) % 1) + 1) % 1) * len
      if (behind > PLATFORM_HANDOVER_UNITS && behind < len * 0.5) this.platformStation = this.train.targetStationIndex
    }
    const marker = this.track.markerFor(this.platformStation)
    const pPoint = this.track.pointAt(marker.tFraction, this.camPoint)
    const pTangent = this.track.tangentAt(marker.tFraction, this.camTangent)
    const pNormal = this.camNormal.set(pTangent.z, 0, -pTangent.x).normalize()
    const pSide = STATIONS[this.platformStation].doorSide === 'left' ? 1 : -1

    // Mounted high at the back of the platform under the canopy, looking down
    // its length — where a station's own camera hangs, and the angle that
    // frames the doorways, the queues and the train's flank all at once.
    const eye = this.camEye
      .copy(pPoint)
      .addScaledVector(pNormal, pSide * CCTV_LATERAL)
      .addScaledVector(pTangent, -CCTV_BACK)
    eye.y += CCTV_HEIGHT
    // Pan and tilt from that fixed mount. A security camera swivels; it does
    // not walk, and it does not lose the platform: both axes are fenced so it
    // can never end up staring at the sky or away down the line.
    const aim = this.camAim
      .copy(pPoint)
      .addScaledVector(pNormal, pSide * (PLATFORM_GEOM.inner + CCTV_AIM.insideEdge))
      .addScaledVector(pTangent, CCTV_BACK * CCTV_AIM.aheadFraction)
    aim.y += CCTV_AIM.up
    // `aim` is fully consumed as the base direction before being reused below.
    const baseDir = aim.sub(eye)
    const baseYaw = Math.atan2(baseDir.x, baseDir.z)
    const basePitch = Math.asin(THREE.MathUtils.clamp(baseDir.y / baseDir.length(), -1, 1))
    // platYaw is a world-yaw delta, NOT mirrored by pSide: mirroring made the
    // drag direction depend on which side the platform was on.
    const yaw = baseYaw + this.platYaw
    const pitch = basePitch + this.platPitch
    const target = this.camAim
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .add(eye)
    this.camMat.lookAt(eye, target, WORLD_UP)
    this.camera.position.copy(eye)
    this.camera.quaternion.setFromRotationMatrix(this.camMat)
  }

  /**
   * Watches the canvas-built textures for their first arrival on the GPU: the
   * thirty station boards and the destination roll.
   *
   * Why not `renderer.info.memory.textures`: that counts what is RESIDENT.
   * The destination roll is disposed and rebuilt at every station
   * (`updateLever`), so one leaves as one arrives and the total never moves —
   * the single texture we KNOW churns once per stop is invisible to it.
   *
   * In DEV it polls on EVERY frame, recording or not. Gating it on `recording` was a
   * bug with the same shape as the one-frame offset it was added to replace:
   * the counter stayed at zero until the moment the lap began, so the first
   * recorded frame discovered every already-resident board at once and booked
   * the lot as fresh uploads — a fabricated spike, in the first frame, naming
   * the very suspect under investigation. Polling always means the count is
   * already true when `start()` reads it, and the loop stops costing anything
   * once everything has arrived.
   */
  private readonly uploadWatch = import.meta.env.DEV && isTesterMode() ? new TextureUploadWatch<THREE.Texture>((tex) => {
    // three's own bookkeeping: an uploaded texture has a __webglTexture.
    const props = (this.renderer as unknown as { properties?: { get(o: object): { __webglTexture?: unknown } } }).properties
    return !!props?.get(tex)?.__webglTexture
  }) : null

  // ————————————————————————————————————————————————————————————————
  // The automated hitch probe.
  //
  // The manual protocol for chasing the per-station freezes has four
  // conditions, and every one of them invalidates the run if it slips:
  // alternate TWO stations (jumping to the same one twice never changes
  // `targetStationIndex`, so the destination roll is never rebuilt and that
  // hypothesis goes untested), stay in the CAB (the roll hangs off `cabRig`,
  // which is hidden in the outside views, so it would be rebuilt and never
  // uploaded), let each leg reach the arrival announcement (the jump lands 40
  // units behind the threshold — 300 against the usual 260 — so leaving early
  // tests the visuals and never the audio; the gap is what matters, not the
  // pair of numbers, since a station can move its own threshold with
  // `announceUnitsBefore`), and never open Pause in between (`setRunning(false)`
  // renders a frame that no one records, warming resources outside the log).
  //
  // Four conditions to hold in your head while driving a phone is how a lap
  // gets thrown away. So the game drives instead.
  // ————————————————————————————————————————————————————————————————

  /** The historical sector A/B remains on its two distant, deliberately unequal scenes. */
  private static readonly SECTOR_PROBE_STATIONS = [9, 18]
  /** 0.2.3 alternates the adjacent control (Nishiki) and authored green hero (Nara). */
  private static readonly GRAPHICS_PROBE_STATIONS = [3, 4]
  /**
   * The noon run's destinations in NOON_PROBE_PLACES order (tunnel → Otaru,
   * urban → Nagoya, quiet → Takayama), resolved by id so that reordering the
   * ring cannot silently swap a place for another.
   */
  private static readonly NOON_PROBE_STATIONS = NOON_PROBE_PLACES.map((place) =>
    STATIONS.findIndex((s) => s.id === NOON_PROBE_ROUTE[place]))
  /**
   * The world each long probe forces for its whole run (restored by endProbe).
   * 0.2.3's is the heaviest precipitation costume under a closed winter night;
   * the noon one is the opposite worst case — clear sky, sun high, the shadow
   * pass on every open-air frame — which no phone run had ever paid for.
   */
  private static readonly PROBE_SCENES = {
    graphics023: { hour: 22, season: 'winter', weather: 'storm' },
    noon: NOON_PROBE_SCENE,
  } as const satisfies Record<'graphics023' | 'noon', { hour: number; season: Season; weather: Weather }>
  /**
   * The button's job CHANGED with the sectorisation experiment (Rubén's call).
   * The per-station hitch it used to hunt is closed — it was speechSynthesis,
   * fixed and shipped — so the probe now answers the question that is open:
   * does cutting the ring into sectors buy frame time ON THIS PHONE?
   *
   * A/B INTERLEAVED within one run: two separate runs would be worthless here
   * — this phone throttles from 58.8 fps to 43-44 in six minutes with LESS on
   * screen, so condition B would always run on a hotter chip than condition A
   * and the lap would measure the thermals. The leg schedule (which station,
   * which world) lives in probePlan.ts with its own tests, after the first
   * real run shipped with station and condition locked in phase and measured
   * scenery instead of sectorisation.
   *
   * The old protocol's own rules still carry: alternate two stations so the
   * destination roll rebuilds, stay in the cab, reach each announcement, never
   * pause. `perfMark('sectors:on'/'sectors:off')` stamps every leg so the log
   * splits cleanly by condition.
   */
  private static readonly PROBE_AB = true
  /** Four visits each — the first two arrive cold, the rest with everything already warm. */
  private static readonly PROBE_LEGS = 8
  /**
   * Three times the A/B run: long enough to cross the six-minute point where
   * the reference iPhone previously throttled. Twelve legs per half keep the
   * same two station approaches balanced in both thermal windows.
   */
  private static readonly GRAPHICS_PROBE_LEGS = 24
  /** After the announcement fires, keep going: the speech itself starts a couple of seconds later. */
  private static readonly PROBE_LINGER_SECONDS = 5
  /** A leg that never announces (something went wrong) must not hang the run. */
  private static readonly PROBE_LEG_TIMEOUT = 40
  /**
   * A noon tunnel leg is twice as long (~460 units from a standing start in
   * the open trench to the exit portal: ~30 s at P5's 3.3 km/h/s); this bounds
   * the wait for the exit portal if the cab never reports leaving the tunnel.
   */
  private static readonly NOON_TUNNEL_LEG_TIMEOUT = 60

  /** Frames to draw in the cab BEFORE recording starts — see `arming` in startProbe. */
  private static readonly PROBE_ARM_FRAMES = 3

  private probe: {
    kind: 'sectors' | 'graphics023' | 'noon'
    leg: number
    /**
     * Noon tunnel legs only: the leg is not over until the cab has gone
     * through the tunnel AND out of the exit portal (see updateProbe).
     * `sawTunnel` tells "not in yet" from "already out".
     */
    portalPending: boolean
    sawTunnel: boolean
    totalLegs: number
    linger: number
    legTime: number
    arming: number
    cameraBefore: CameraMode
    seasonBefore: Season
    weatherBefore: Weather
    weatherAutoBefore: boolean
    overcastBefore: number
    hourBefore: number
    timeScaleBefore: number
    sectorsBefore: boolean
    abReady: boolean
  } | null = null

  /**
   * Runs the whole diagnostic by itself: forces the cab view, starts the
   * recording, alternates the two stations waiting for each arrival, then
   * stops and opens the menu with the log ready to copy.
   */
  private startProbe(kind: 'sectors' | 'graphics023' | 'noon') {
    if (!import.meta.env.DEV || !this.perf) return
    if (!this.started || this.probe) return
    this.cancelCinema()
    if (this.perf.recording) this.togglePerfRecording()
    const before = {
      cameraBefore: this.cameraMode,
      seasonBefore: this.season,
      weatherBefore: this.weather,
      weatherAutoBefore: this.weatherAuto,
      overcastBefore: this.dayNight.overcast,
      hourBefore: this.dayNight.timeOfDay,
      timeScaleBefore: this.timeScale,
      // A developer may enter with `?sectors=6`. The graphics log promises
      // sectors:off, so remember the actual tree state instead of inferring it
      // from the normal production URL.
      sectorsBefore: this.sectorReport.pairs.some(({ original }) => !original.parent),
    }
    this.setCameraMode('cab')
    this.lookYaw = 0
    this.lookPitch = 0
    if (kind !== 'sectors') {
      // Whole world BEFORE the seasonal pass: seasonal pools retain handles
      // to the originals, so recolouring while pieces are live would update a
      // hidden copy and make the winter probe visually false.
      if (before.sectorsBefore) setSectorsEnabled(this.sectorReport, false)
      // Reproducible worst case for the run: a fixed season, sky and hour
      // and no moving clock (PROBE_SCENES). These are temporary test
      // conditions; endProbe restores every prior setting.
      const scene = Game.PROBE_SCENES[kind]
      this.timeScale = 0
      this.dayNight.timeOfDay = scene.hour
      this.setWeatherAuto(false, false)
      this.season = scene.season
      this.weather = scene.weather
      this.applyAtmosphere()
      // Pin the actual lid as well as the target, independent of the
      // previous frame. Both probes must start under their stated sky.
      this.dayNight.overcast = this.dayNight.overcastGoal
    }
    // Armed for a few frames before recording begins: coming from an outside
    // view, the cab's own textures and shaders reach the GPU on its first
    // draw, and starting the log before that would open the lap with a spike
    // that belongs to the camera switch and not to any station.
    // The A/B needs both worlds on hand. Built lazily HERE, not at startup:
    // the pass costs a couple hundred ms and only the probe wants it.
    const abReady = kind === 'sectors' && Game.PROBE_AB
      && (this.sectorReport.pairs.length > 0 || (this.sectorReport = sectorizeWorld(this.scene, { sectors: 6 })).pairs.length > 0)
    this.train.measureApproach(null)
    this.probe = {
      kind,
      totalLegs: kind === 'graphics023' ? Game.GRAPHICS_PROBE_LEGS : kind === 'noon' ? NOON_PROBE_LEGS : Game.PROBE_LEGS,
      leg: -1,
      portalPending: false,
      sawTunnel: false,
      linger: 0,
      legTime: 0,
      arming: Game.PROBE_ARM_FRAMES,
      ...before,
      abReady,
    }
  }

  private nextProbeLeg() {
    if (!import.meta.env.DEV || !this.perf) return
    const p = this.probe!
    p.leg++
    if (p.leg >= p.totalLegs) {
      this.finishProbe()
      return
    }
    p.linger = Game.PROBE_LINGER_SECONDS
    p.legTime = 0
    p.portalPending = false
    p.sawTunnel = false
    let station: number
    let landing = 300
    let sectorsNote = ''
    if (p.kind === 'noon') {
      // Its own schedule (a three-place Latin square, see probePlan.ts) and
      // its own landing: the tunnel leg starts in the open trench before the
      // entry portal and is held until it is out of the exit one.
      const noon = noonProbeLeg(p.leg)
      const label = noonProbeSegment(p.leg, p.totalLegs, noon.place)
      // Six rows, place × thermal half, like the 0.2.3 run's four.
      perfMark(label)
      this.perf.setSegment(label)
      station = Game.NOON_PROBE_STATIONS[noon.slot]
      if (noon.place === 'tunnel') {
        p.portalPending = true
        landing = NOON_TUNNEL_LANDING_UNITS
      }
    } else {
      // The schedule lives in probePlan.ts with its own tests, because the first
      // real run shipped confounded: station and condition both came from
      // `leg % 2`, so sectors:off only ever measured the Kiyomizu climb and
      // sectors:on only ever the Fushimi run. Now stations alternate every leg
      // and the condition runs ABBA over them.
      const stations = p.kind === 'graphics023' ? Game.GRAPHICS_PROBE_STATIONS : Game.SECTOR_PROBE_STATIONS
      const plan = probeLegPlan(p.leg, stations.length)
      station = stations[plan.stationSlot]
      // Flip BEFORE the teleport: the jump already absorbs a discontinuity, so
      // the swap's own cost lands in the between-legs seam and not mid-drive.
      if (p.abReady) {
        setSectorsEnabled(this.sectorReport, plan.sectorsOn)
        // The mark annotates hitches; the SEGMENT is what splits the frame
        // statistics into the log's A and B rows.
        const label = plan.sectorsOn ? 'sectors:on' : 'sectors:off'
        perfMark(label)
        this.perf.setSegment(label)
        sectorsNote = tt(plan.sectorsOn ? 'probe.sectorsOn' : 'probe.sectorsOff')
      } else if (p.kind === 'graphics023') {
        const label = graphicsProbeSegment(p.leg, p.totalLegs, plan.stationSlot)
        // Four rows isolate place and thermal half. Mark each transition because
        // station alternates every leg while the segment owns the actual split.
        perfMark(label)
        this.perf.setSegment(label)
      }
    }
    // The persistent probe status already names the destination. Suppress the
    // ordinary teleport toast or both cards overlap for three seconds on each
    // mobile leg, exactly where the tester needs a clean progress readout.
    this.teleportToStation(station, false, landing)
    // Full power: the leg is 300 units and we want it driven, not crawled.
    this.train.setNotch(MAX_NOTCH)
    this.controls.syncNotch(MAX_NOTCH)
    this.ui.showProbeToast(tt('probe.progress', {
      label: tt(p.kind === 'graphics023' ? 'probe.graphics' : p.kind === 'noon' ? 'probe.noon' : 'probe.sectors'),
      muted: this.muted ? tt('probe.muted') : '',
      leg: p.leg + 1,
      total: p.totalLegs,
      sectors: sectorsNote,
    }))
  }

  /** What each probe stamps on its log, beside the ordinary context. */
  private probeRunContext(kind: 'sectors' | 'graphics023' | 'noon'): Record<string, unknown> {
    if (!import.meta.env.DEV || !isTesterMode()) return {}
    if (kind === 'graphics023') {
      return {
        probe: 'graphics-023-mobile',
        art023: this.art023Report,
        cab0212: this.cab.report,
        route: ['nishiki', 'nara'],
        sectors: 'off',
      }
    }
    if (kind === 'noon') {
      // `shadows` in the ordinary context is the renderer SETTING; whether the
      // sun actually cast is `summary.shadowFrames` (and per row in
      // `segments`). A noon lap with shadowFrames 0 — 'low' quality, or a sky
      // that never opened — did not measure what it is named after.
      return {
        probe: 'noon-mobile',
        scene: NOON_PROBE_SCENE,
        route: NOON_PROBE_PLACES.map((place) => (place === 'tunnel' ? 'dotonbori-otaru' : NOON_PROBE_ROUTE[place])),
        tunnelLanding: NOON_TUNNEL_LANDING_UNITS,
        art023: this.art023Report,
        cab0212: this.cab.report,
        sectors: 'off',
      }
    }
    return { probe: 'sectors-ab' }
  }

  private updateProbe(dt: number) {
    if (!import.meta.env.DEV || !isTesterMode()) return
    const p = this.probe!
    if (p.arming > 0) {
      p.arming--
      if (p.arming === 0) {
        // No mid-run persistence: a two-minute automated run must not also be
        // writing the log to disk every five seconds, because WebKit flushes
        // that store on its own schedule and the flush would land exactly
        // where the unexplained stall lands — outside every timer we own.
        // The run stops by itself, and stopping persists.
        this.togglePerfRecording(false, this.probeRunContext(p.kind))
        this.nextProbeLeg()
      }
      return
    }
    p.legTime += dt
    if (p.portalPending) {
      // `tunnelF` is last frame's cab value (it is recomputed after this
      // call), which is all a portal crossing needs. Once out, a short linger
      // keeps the first open-air frames — sky, fog and shadow pass coming
      // back — inside this leg rather than in the teleport seam.
      if (this.tunnelF > 0) p.sawTunnel = true
      else if (p.sawTunnel) {
        p.portalPending = false
        p.linger = Math.max(p.linger, NOON_PORTAL_LINGER_SECONDS)
      }
    }
    if (this.train.announcedArriving) {
      p.linger -= dt
      if (p.linger > 0) return
      // Only a noon tunnel leg can still be waiting here, and never forever.
      if (p.portalPending && p.legTime < Game.NOON_TUNNEL_LEG_TIMEOUT) return
    } else if (p.legTime < Game.PROBE_LEG_TIMEOUT) {
      return
    }
    this.nextProbeLeg()
  }

  private finishProbe() {
    if (!import.meta.env.DEV || !isTesterMode()) return
    const kind = this.probe!.kind
    this.endProbe()
    // Straight to the menu, where the log is waiting behind «Copiar log».
    this.ui.openPauseMenu()
    // Both long runs end asking how hot the phone got: the thermal state is
    // half of what a mobile certification records.
    if (kind === 'graphics023') this.ui.showHint(tt('probe.done.title'), tt('probe.done'))
    if (kind === 'noon') this.ui.showHint(tt('probe.noon.done.title'), tt('probe.done'))
  }

  /**
   * A scene or camera change made by the PLAYER (the Atmosphere panel, the
   * camera chip): during a probe it cancels the run first, then applies — see
   * probeGuard.ts. The probe's own changes call setCameraMode and the scene
   * directly and must never come through here.
   */
  private byPlayer(apply: () => void) {
    playerSceneChange(this.probe !== null, () => this.abortProbe('scene'), apply)
  }

  /**
   * Pausing mid-run makes the log unusable, and so does changing the scene
   * it declares: say which one happened instead of leaving a half-run behind.
   */
  private abortProbe(reason: 'pause' | 'scene' = 'pause') {
    if (!import.meta.env.DEV || !isTesterMode()) return
    const kind = this.probe?.kind
    const minutes = kind === 'graphics023' ? 6 : kind === 'noon' ? 8 : 2
    this.endProbe()
    this.ui.showHint(tt('probe.cancelled.title'), tt(reason === 'scene' ? 'probe.cancelled.scene' : 'probe.cancelled', { minutes }))
  }

  private endProbe() {
    if (!import.meta.env.DEV || !this.perf) return
    const p = this.probe!
    this.probe = null
    if (this.coach.instructor && !this.coach.active) this.coach.replay()
    if (!FORCE_CANONICAL) this.train.measureApproach(APPROACH_BOARD_UNITS)
    this.ui.hideProbeProgress()
    this.train.setNotch(0)
    this.controls.syncNotch(0)
    if (this.perf.recording) this.togglePerfRecording()
    this.perf.setSegment(null)
    // However the run ended, the world goes back to WHOLE: the sectorised
    // copy is a measurement rig, not (yet) how the game ships.
    if (p.abReady) {
      setSectorsEnabled(this.sectorReport, false)
    }
    if (p.kind !== 'sectors') {
      this.timeScale = p.timeScaleBefore
      this.dayNight.timeOfDay = p.hourBefore
      this.season = p.seasonBefore
      this.weather = p.weatherBefore
      this.setWeatherAuto(p.weatherAutoBefore, false)
      this.dayNight.overcast = p.overcastBefore
      this.applyAtmosphere()
      if (p.sectorsBefore) setSectorsEnabled(this.sectorReport, true)
    }
    this.setCameraMode(p.cameraBefore)
  }

  private onResize() {
    // The VISUAL viewport when the platform reports one: on iOS the layout
    // viewport can disagree with what is actually visible (collapsing
    // toolbars), and sizing to the wrong one leaves letterbox bands.
    const vv = window.visualViewport
    const w = Math.round(vv?.width ?? window.innerWidth)
    const h = Math.round(vv?.height ?? window.innerHeight)
    // Backgrounded rotations can report 0×0 for a beat — sizing the drawing
    // buffer to zero blanks the canvas until the next real resize.
    if (w === 0 || h === 0) return
    this.camera.aspect = w / h
    this.renderer.setSize(w, h)
    this.applyProjection(true)
    this.windshield?.resize()
    // The animation loop won't pick up the new size on its own if it isn't
    // running (start screen / paused) — repaint once so a rotate mid-pause
    // doesn't leave a stale frame at the old dimensions.
    if (!this.running) this.renderOnce()
  }

  /**
   * The animation callback. Everything a frame does lives in frame(); this
   * wrapper exists so that an exception in there ends in an error screen
   * instead of a frozen one (see failLoop).
   */
  private tick() {
    try {
      this.frame()
    } catch (err) {
      this.failLoop(err)
      // Development keeps its loud failure: the budget reports THROW in dev on
      // purpose (AGENTS.md, rule 8) and the console must show the real stack.
      if (import.meta.env.DEV) throw err
    }
  }

  private frame() {
    // Taken FIRST, before anything else in the callback: the gap is the time
    // the page spent outside our code, and measuring it after any work of ours
    // would fold that work into it.
    const tickStart = import.meta.env.DEV ? performance.now() : 0
    const gapMs = this.lastTickEnd > 0 ? tickStart - this.lastTickEnd : 0
    // The raw interval is what the player felt; the clamped one is what the
    // simulation is allowed to swallow. The recorder wants the former.
    const rawDt = this.clock.getDelta()
    if (this.rideCheck) {
      const check = this.rideCheck
      const canvas = this.renderer.domElement
      if (canvas.width !== check.width || canvas.height !== check.height) return this.endRideCheck(false)
      const action = check.sample(rawDt * 1000, this.train.distanceToTarget)
      if (action === 'finish') return this.endRideCheck(true)
      if (action === 'advance') this.placeRideCheck(check)
    }
    const frameDt = Math.min(rawDt, MAX_FRAME_DT)
    // Train physics (position/speed integration, stop detection, scoring)
    // runs in FIXED steps via an accumulator — decoupled from the render
    // frame rate, so the exact same lever input produces the exact same
    // stop position and score on a stuttering phone as on a smooth one.
    // Below ~20fps, a variable dt clamped at the frame level would silently
    // run the simulation in slow motion instead; this catches up instead.
    this.physicsAccumulator = Math.min(this.physicsAccumulator + frameDt, FIXED_DT * MAX_CATCHUP_STEPS)
    // Timed as phases so the frame adds up: physics + step + render should
    // account for frameMs. Whatever is left over is NOT our code — and after
    // the probe found 320 ms stalls with a 5 ms render, knowing that is the
    // whole question.
    perfPhase('f:physics', () => {
      while (this.physicsAccumulator >= FIXED_DT) {
        this.train.update(FIXED_DT)
        const service = this.service
        if (service) {
          service.step(this.train.progressFraction, FIXED_DT)
          service.sample(this.train.progressFraction, this.train.speedKmh, 1)
        }
        this.ride.step(this.train, FIXED_DT, service?.gap, service?.closingSpeed)
        this.physicsAccumulator -= FIXED_DT
      }
    })
    // What is left in the accumulator is real time physics has not simulated
    // yet. Draw that far into the latest step (renderInterp.ts) rather than
    // the step itself, which only moves on the frames a step happens to land
    // in — a frozen frame, then a double one, at a flawless frame rate.
    const alpha = stepAlpha(this.physicsAccumulator, FIXED_DT)
    perfPhase('f:step', () => this.step(frameDt, alpha))
    // Timed around the call itself. `rawDt` above is the interval BEFORE this
    // frame, so pairing it with resources read after this render mis-attributes
    // a stall by exactly one frame — the render that compiled would look fast
    // and the frame that reported it would look resourceless.
    const renderT0 = import.meta.env.DEV ? performance.now() : 0
    this.renderer.render(this.scene, this.camera)
    if (!import.meta.env.DEV) return
    const renderMs = performance.now() - renderT0
    // Sampled AFTER the draw: renderer.info resets per render, so these are
    // the counts for the frame that was just put on screen.
    const info = this.renderer.info.render
    if (import.meta.env.DEV && tickStart - this.lastDevRenderReport > 500) {
      this.lastDevRenderReport = tickStart
      // One writer, shared with the capture harness (which stops this loop and
      // draws by hand): the frame's draws and triangles as before, plus the
      // renderer's programs, geometries and textures.
      writeRenderInfo(this.renderer, {
        station: this.train.targetStationIndex,
        camera: this.cameraMode,
        shadowPass: this.dayNight.shadowPassThisFrame,
      })
    }
    if (!this.perf) return
    this.perf.record({
      frameMs: rawDt * 1000,
      renderMs,
      // Both describe the interval BEFORE this tick, which is the one frameMs
      // measures — so the three can be compared without mixing frames.
      prevTickMs: this.lastTickCpuMs,
      gapMs,
      draws: info.calls,
      tris: info.triangles,
      speedKmh: this.train.speedKmh,
      progress: this.train.progressFraction,
      stationIdx: this.train.targetStationIndex,
      // Cumulative, not per-frame: three links a program the first time a
      // material is drawn, so growth here IS first-draw work happening.
      programs: this.renderer.info.programs?.length ?? 0,
      textures: this.renderer.info.memory.textures,
      texUploads: this.uploadWatch?.poll() ?? 0,
      shadowPass: this.dayNight.shadowPassThisFrame,
    })
    this.ui.updatePerfChip(this.perf.fpsNow, this.perf.recording)
    // Last line of the callback, so `lastTickCpuMs` covers EVERYTHING we do —
    // including record(), the upload poll and the fps chip, none of which any
    // phase wraps.
    this.lastTickEnd = performance.now()
    this.lastTickCpuMs = this.lastTickEnd - tickStart
  }

  /** When this Game was constructed — the log reports uptime so cold and warm runs are told apart by measurement, not by inference. */
  private readonly bornAt = performance.now()

  /** End of the previous animation callback, and how long that whole callback took. */
  private lastTickEnd = 0
  private lastTickCpuMs = 0
  /** Dev-only cadence for the DOM-readable renderer snapshot. */
  private lastDevRenderReport = 0

  /** What step() hands the HUD each frame: one object for the game's life, filled in place. */
  private readonly hudTrain: Parameters<UI['updateTrain']>[0] = {
    speedKmh: 0,
    notchLabel: 'N',
    currentStationIdx: 0,
    targetStationIdx: 0,
    doorsOpenAmount: 0,
    doorPhase: 'idle',
    boardingProgress: 1,
    segmentProgress: 0,
    distanceToTarget: 0,
  }

  /**
   * The haze's uniforms for this frame (atmosphere.ts), AFTER the tunnel
   * override, so the same viewTunnelF that pulls the fog to the lining takes
   * the thinning with height and the glow toward the sun away with it.
   * Colours go up in OUTPUT space: the fog chunk mixes them after the
   * colour-space conversion, exactly as three does with fogColor.
   */
  private writeAtmosphere() {
    const dn = this.dayNight
    ATMO_INPUT.lightElevationDeg = dn.lightElevationDeg
    ATMO_INPUT.overcast = dn.overcast
    ATMO_INPUT.tunnel = this.viewTunnelF
    const s = atmosphereStrengths(ATMO_INPUT, ATMO_STRENGTHS)
    const u = ATMO_UNIFORMS
    u.uAtmo.value.x = 1 / HAZE_SCALE_HEIGHT
    u.uAtmo.value.y = s.height
    u.uAtmo.value.z = s.sun
    // The morning mist thickens only the thin ground layer (atmosphere.ts):
    // it sits inside the height term, so the tunnel still cancels it.
    u.uAtmo.value.w = (this.cameraMode === 'exterior' ? HAZE_GROUND_EXTRA * EXTERIOR_GROUND_HAZE : HAZE_GROUND_EXTRA) * (1 + MORNING_MIST_GROUND * dn.morningMist)
    u.uAtmoSunDir.value.x = dn.sunDirection.x
    u.uAtmoSunDir.value.y = dn.sunDirection.y
    u.uAtmoSunDir.value.z = dn.sunDirection.z
    ATMO_HORIZON.getRGB(u.uAtmoHorizon.value, THREE.SRGBColorSpace)
    // Toward the sun the AIR glows: the haze's own colour leaning to the
    // sun's, never the bare sun colour.
    ATMO_SUN_TINT.copy(ATMO_HORIZON).lerp(dn.sunColor, SUN_HAZE_TINT).getRGB(u.uAtmoSunTint.value, THREE.SRGBColorSpace)
    if (import.meta.env?.DEV && ++this.atmoAssertFrames >= ATMO_ASSERT_EVERY) {
      this.atmoAssertFrames = 0
      // Thrown like the art budgets: a fogged material that missed the haze
      // draws the flat 0.2.3 fog, and nobody would ever see why.
      const missed = findUnhazed(this.scene)
      if (missed.length) throw new Error(`[atmosphere] ${missed.length} material(es) con niebla sin la bruma (llama a withAtmosphere() al crearlos): ${missed.slice(0, 6).join('; ')}`)
    }
  }

  private atmoAssertFrames = 0

  /**
   * Presentation layer: runs once per rendered frame with the real frame
   * delta (not the fixed physics step) — camera, ambient visuals, audio and
   * UI only ever READ the train's state here, so nothing here needs to be
   * re-run per physics step.
   *
   * `alpha` is how far between the last two physics states this frame is
   * drawn (see renderAlpha). tick() passes the accumulator's leftover. Anyone
   * stepping by hand — the dev harness: train.update() + step() +
   * renderOnce() — leaves it out and gets the latest physics state, exactly
   * as it did before the picture was interpolated.
   */
  private step(dt: number, alpha = 1, preview = false) {
    // First, before anything is placed: the probe just below can teleport the
    // train and re-place the camera from inside this very call.
    this.renderAlpha = alpha
    if (!preview) this.neighbourhoodTime += dt
    if (!preview && this.probe) this.updateProbe(dt)
    this.ride.sample(alpha, GFX.rideMotion ? getRideMotion() : 0)
    // H3: the front director only runs while the sky is on AUTO and the
    // world is actually moving (a paused menu shouldn't ambush anyone).
    if (!preview && this.started && this.weatherAuto) {
      this.frontTimer -= dt
      if (this.frontTimer <= 0) this.advanceFront()
    }

    // H4: how deep inside the tunnel the cab is right now. Everything that
    // follows (lighting, fog, precipitation, audio, headlight) reads this.
    const trackLen = this.track.getLength()
    // Everything PLACED this frame reads this one value (see
    // presentedProgress). Taken after the probe above, which may just have
    // teleported the train. The portal whoosh below rides it too, on purpose:
    // it lands with the portal the player sees, a step at most after physics.
    const drawnT = this.presentedProgress()
    if (!preview && this.traffic && this.started && !this.probe && !FORCE_CANONICAL) {
      const d = shortestLoopDelta(drawnT, this.traffic.crossingT) * trackLen
      const before = this.cinema.state
      this.cinema.step(dt, d, this.train.speedKmh, this.cinemaMode, this.cameraMode === 'cab', this.scenery.crossing!.closed)
      this.syncCinema(before, true)
      if (this.cinema.playing) audio.setCrossingView(true, d, this.train.speedKmh)
    }
    this.tunnelF = this.track.tunnelAmountAt(drawnT + CAB_OFFSET / trackLen)
    // The lens and the air it hears cross a portal together.
    const viewT = this.cameraMode === 'platform'
      ? this.track.markerFor(this.platformStation).tFraction
      : this.cameraMode === 'exterior' && GFX.bore && !this.driverWindow
        ? orbitProgress(this.track, drawnT, this.extYaw)
        : drawnT + CAB_OFFSET / trackLen
    this.viewTunnelF = this.cameraMode === 'cab' ? this.tunnelF : this.track.tunnelAmountAt(viewT)
    // The light still fades over ~34 m. The pressure step happens at
    // the first covered sample, where the cab crosses the actual lining.
    const inTunnel = this.tunnelF > 0
    if (inTunnel !== this.wasInTunnel) {
      this.wasInTunnel = inTunnel
      if (inTunnel) perfMark('tunnel')
      // The portal is an EVENT: pressure whoosh + thump, in both directions.
      perfPhase('a:whoosh', () => audio.tunnelWhoosh(inTunnel, this.train.speed01))
    }
    // Deep inside, fog ends at ~260 — everything beyond is invisible, so
    // stop paying for it: pull the far plane in and the frustum culls the
    // city, skyline and clouds wholesale (free thermal headroom exactly
    // where a phone wants it). The restore is the delicate half: snapping
    // 900→9000 at the cab's own crossing happened with the fog already half
    // open, and the whole ring popped into view in one frame at the exit.
    // Now the far plane only stays pulled in while the track WELL AHEAD is
    // also deep inside — leaving, it restores with the cab still enclosed
    // (fog closed at 260) and the world is simply there, behind fog, when
    // the portal arrives. Entering, the ahead point is always deeper, so
    // culling still starts at the cab's own crossing, buried in the lining.
    const aheadF = this.track.tunnelAmountAt(drawnT + (CAB_OFFSET + FAR_RESTORE_LOOKAHEAD) / trackLen)
    const wantFar = this.viewTunnelF > 0.6 && aheadF > 0.6 ? 900 : 9000
    if (this.camera.far !== wantFar) {
      this.camera.far = wantFar
      this.applyProjection()
    }

    // The camera mode and the track's forward (last frame's, like the eye
    // position itself) only steer the sun's shadow box — see shadowRig.ts.
    perfPhase('f:daynight', () => this.dayNight.update(dt, this.camera.position, this.cameraMode, this.camTangent, this.timeScale))

    // The district's air — a modest tint and density bias that follows the
    // train around the ring (zoneAmbience.ts). Applied AFTER the sky writes
    // its frame values and BEFORE the tunnel override, so the day cycle and
    // the weather keep their authority and the tunnel keeps its word. Under
    // a closed sky the district colour cedes to the weather's gray.
    // Measured as its own phase: what runs every frame gets a number in the
    // PerfLog (Marco, round 3).
    perfPhase('f:ambience', () => {
      const zone = this.ambience.sample(viewT)
      this.zoneUrbanity = zone.urbanity
      // The night ground follows what the eye looks at: from the cab, the
      // stretch ahead (zoneAmbience.groundNightAt); the orbit and the
      // platform look at the ground around the train, so they take its own.
      this.zoneGroundNight = this.cameraMode === 'cab' ? this.ambience.groundNightAt(viewT + GROUND_NIGHT_LOOKAHEAD / trackLen) : zone.groundNight
      const night = this.dayNight.nightFactor
      const zw = 1 - 0.55 * this.dayNight.overcast
      ZONE_TINT.setRGB(
        THREE.MathUtils.lerp(zone.fogTintDay.r, zone.fogTintNight.r, night),
        THREE.MathUtils.lerp(zone.fogTintDay.g, zone.fogTintNight.g, night),
        THREE.MathUtils.lerp(zone.fogTintDay.b, zone.fogTintNight.b, night),
      )
      // At sunset the hour owns the air: a district's daytime tint (pink at
      // Nagoya, lilac at Kiyomizu) turned the orange dusk into a pastel veil,
      // the one pose of the blind pairs where the new build lost a reading.
      const hourOwns = 1 - SUNSET_DISTRICT_YIELD * this.dayNight.sunsetAir
      const tintW = THREE.MathUtils.lerp(zone.fogTintW, zone.fogTintWNight, night) * hourOwns
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.lerp(ZONE_TINT, tintW * zw)
        this.scene.fog.near *= THREE.MathUtils.lerp(1, zone.fogNearMul, zw)
        this.scene.fog.far *= THREE.MathUtils.lerp(1, zone.fogFarMul, zw)
      }
      // The horizon band is where a district's air reads first — tie the
      // sky's bottom stop to the same tint, at half strength.
      const skyMat = this.dayNight.skyMesh.material as THREE.ShaderMaterial
      skyMat.uniforms.bottomColor.value.lerp(ZONE_TINT, tintW * zw * 0.5)
      ZONE_TINT.setRGB(zone.hemiTint.r, zone.hemiTint.g, zone.hemiTint.b)
      // The bounce tint eases off after dark — a quiet lawn under lanterns
      // must not keep its daylight saturation (Yui, round 3).
      this.dayNight.ambient.color.lerp(ZONE_TINT, zone.hemiW * zw * (1 - 0.3 * night))
      ZONE_TINT.setRGB(zone.sunTint.r, zone.sunTint.g, zone.sunTint.b)
      this.dayNight.sunLight.color.lerp(ZONE_TINT, zone.sunW * zw * hourOwns)
      // The lamp halos follow the lamps, not the sky.
      this.glowCards.update(this.dayNight.lampFactor, Math.max(0, this.wetShown))
    })

    // Draw distance = fog (drawDistance.ts), decided HERE: after the sky and
    // the district have written this frame's fog, before the tunnel pulls it
    // in to 260 — on the tunnel's fog everything would switch off inside and
    // sweep back in at the portal (Diego, C15).
    perfPhase('f:drawdist', () => drawDistance.update(this.camera, this.scene.fog instanceof THREE.Fog ? this.scene.fog.far : Infinity))
    if (this.trackside) this.trackside.fogFar = this.scene.fog instanceof THREE.Fog ? this.scene.fog.far : Infinity

    // The open air's haze, before the tunnel takes the fog over: the sky seen
    // through a portal is still the outside sky (atmosphere.ts).
    if (this.scene.fog instanceof THREE.Fog) ATMO_HORIZON.copy(this.scene.fog.color)

    // The tunnel overrides the sky's word on light and fog: the lining is
    // close, dark and warm-lit, whatever the weather is doing overhead.
    if (this.viewTunnelF > 0.001) {
      const f = this.viewTunnelF
      this.dayNight.sunLight.intensity *= 1 - 0.97 * f
      // Since LUZ-1 the moon IS the sun light (one directional): dim it once.
      if (this.dayNight.moonLight !== this.dayNight.sunLight) this.dayNight.moonLight.intensity *= 1 - 0.97 * f
      // 0.84 (0.78 under ?light=legacy): LUZ-1's day hemisphere is ~1.5× the
      // 0.2.3 one, and the lining must not come out brighter than it was.
      this.dayNight.ambient.intensity = this.dayNight.ambient.intensity * (1 - (GFX.lightLegacy ? 0.78 : 0.84) * f) + 0.15 * f
      // The day's environment fill is trimmed for the sun (DayNightCycle);
      // underground there is no sun, so it goes back to the enclosed value.
      this.scene.environmentIntensity = THREE.MathUtils.lerp(this.scene.environmentIntensity, ENVIRONMENT_ENCLOSED, f)
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.lerp(TUNNEL_FOG, f)
        this.scene.fog.near = THREE.MathUtils.lerp(this.scene.fog.near, 22, f)
        this.scene.fog.far = THREE.MathUtils.lerp(this.scene.fog.far, 260, f)
      }
    }
    this.writeAtmosphere()
    if (Math.abs(this.viewTunnelF - this.lastTunnelAudioF) > 0.04 || (this.viewTunnelF === 0) !== (this.lastTunnelAudioF === 0)) {
      this.lastTunnelAudioF = this.viewTunnelF
      perfPhase('a:setTunnel', () => audio.setTunnel(this.viewTunnelF))
    }
    // Every window-lit material shares this: windows pop on one by one
    // through dusk as it rises from 0 to 1. (The halos ride the same dusk,
    // updated inside f:ambience above.)
    // lampFactor, not nightFactor: lights run a little ahead of the clock in
    // the evening only, so sunset shows the first windows and morning none.
    WINDOW_DUSK_UNIFORM.value = this.dayNight.lampFactor
    // The lineside strip's unlit pieces go down with the same lamps (a colour write when it moves) —
    // except under snow, where the ground takes no night multiplier either (updateTrackView) and a
    // darkened shed would be a black box on a pale field.
    setNearRowLamp(this.season === 'winter' ? 0 : this.dayNight.lampFactor)
    if (this.train.targetStationIndex !== this.lastMarkedStation) {
      this.lastMarkedStation = this.train.targetStationIndex
      this.prepareVoices()
      perfMark('station')
    }
    const lamps = this.dayNight.lampFactor
    perfPhase('f:city', () => this.city.update(dt, lamps, this.train.targetStationIndex))
    perfPhase('f:art021', () => this.artPass021.update(lamps))
    perfPhase('f:art023', () => this.artPass023.update(lamps))
    perfPhase('f:stationkit', () => this.stationKit.update(lamps, this.dayNight.ambient))
    if (preview) {
      // Draw the same lighting path including district, tunnel and lamps.
      // Settle only the particle curtain. Flow, doors, schedule and audio
      // must not run even a zero-length gameplay update behind the panel.
      this.scenery.update(0, this.dayNight, this.train.progressFraction, this.train.speedKmh)
      this.applyPrecipitation()
      this.precipitation.update(2, this.camera.position, this.dayNight.nightFactor)
      this.updateLever(0)
      this.updateHeadlight()
      this.updateTrackView(0)
      this.ui.updateClock(this.dayNight.timeOfDay, this.dayNight.phase)
      this.ui.setAtmo(this.season, this.weather, this.dayNight.timeOfDay)
      return
    }
    // Real seconds, not clock-scaled: the train runs in real time, so if
    // arrivals followed the accelerated day the platform would win by default.
    perfPhase('f:flow', () => this.flow.update(dt, this.dayNight.timeOfDay))
    const dwelling = this.train.state === 'stopped' || this.train.state === 'doors_open' || this.train.state === 'doors_closing'
    perfPhase('f:schedule', () => this.schedule.update(dt, dwelling, this.train.distanceToTarget))
    this.waitingRefresh += dt
    if (this.waitingRefresh > 1.4) {
      this.waitingRefresh = 0
      this.passengers.setWaitingCounts(this.flow.waiting)
    }
    const prevMarkerT = this.track.markerFor(this.train.currentStationIndex).tFraction
    const passengerCtx: PassengerContext = {
      targetStation: this.train.targetStationIndex,
      distanceToTarget: this.train.distanceToTarget,
      distanceBehind: ((((this.train.progressFraction - prevMarkerT) % 1) + 1) % 1) * this.track.getLength(),
      // Closing doors are still a train at a stand. Left out, the last few
      // frames of the close (doors under 5 % open, target not yet moved on)
      // fell through to "approaching" and the attendant's arm twitched out —
      // at every stop, now that a long one no longer reads a lap away.
      stopped: dwelling,
      doorsOpen: this.train.doorsOpenAmount,
      doorsClosing: this.train.state === 'doors_closing',
      speed01: this.train.speed01,
      eyeT: viewT,
      urbanity: this.zoneUrbanity,
      // The clock: the schoolchildren are out at school hours only (streetLife.SCHOOL).
      hour: this.dayNight.timeOfDay,
      // How busy the eye's district is: the street's pace and crowd with GFX.npcLife (streetLife.STREET_BUSTLE).
      bustle: streetBustle(zoneOfT(this.streetMarkers, viewT)),
    }
    perfPhase('f:passengers', () => this.passengers.update(dt, this.dayNight.nightFactor, passengerCtx))
    if (import.meta.env.DEV) {
      // `data-npc`: what the characters are doing, measured (Passengers.report), at most once a second.
      this.npcReportAccum += dt
      if (this.npcReportAccum >= 1) {
        this.npcReportAccum = 0
        // From the cab only the windscreen sees out (last frame's box: windscreenNdc runs every cab frame).
        document.documentElement.dataset.npc = JSON.stringify(this.passengers.report(passengerCtx, this.cameraMode === 'cab' ? this.wsClip : null))
      }
    }
    perfPhase('f:scenery', () => this.scenery.update(dt, this.dayNight, this.train.progressFraction, this.train.speedKmh))
    // Kan-kan: one bell strike per blink flip while the crossing is active.
    if (this.scenery.crossingBlinkPhase !== this.lastCrossingPhase) {
      this.lastCrossingPhase = this.scenery.crossingBlinkPhase
      if (this.scenery.crossingBellActive) perfPhase('a:bell', () => audio.crossingTick(0.7))
    }
    perfPhase('f:transfer', () => this.updateTransfer())
    // The doors only ever open at the station being served, and while stopped
    // that is the TARGET: currentStationIndex still names the previous one
    // until the doors finish closing, which opened the wrong side wherever
    // two consecutive platforms disagreed.
    perfPhase('f:consist', () =>
      this.consist.update(
        drawnT,
        this.train.doorsOpenAmount,
        STATIONS[this.train.targetStationIndex].doorSide,
        this.dayNight.nightFactor,
        this.ride.cars,
        this.flow.onboard,
      ),
    )
    if (this.service && this.oncoming) {
      const visible = this.service.sample(drawnT, this.train.speedKmh, alpha)
      this.oncoming.setVisible(visible)
      if (visible) this.oncoming.update(this.service.reverseProgress, 0, 'left', this.dayNight.nightFactor, undefined, 64)
    }
    this.applyPrecipitation()
    // The railhead dries on its own clock, not the weather's.
    if (this.wetLingerSeconds > 0 && this.weather !== 'rain' && this.weather !== 'storm') {
      this.wetLingerSeconds -= dt
      if (this.wetLingerSeconds <= 0) {
        this.wetLingerSeconds = 0
        this.applyRailCondition()
      }
    }
    perfPhase('f:camera', () => this.updateCameraFromTrain())
    perfPhase('f:precip', () => this.precipitation.update(dt, this.camera.position, this.dayNight.nightFactor))
    perfPhase('f:windshield', () => {
      // The head's pose was applied to the camera earlier this frame, but
      // matrixWorldInverse is only refreshed by render() — one frame late.
      // Rubén read that lag as the overlay "accompanying" his look-around:
      // refresh it here so the clip polygon and the flare are projected with
      // the SAME pose this frame will draw. render() redoes this anyway.
      this.camera.updateMatrixWorld()
      this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert()
      // Rain belongs on the glass, not on the instrument panel.
      if (this.cameraMode === 'cab') {
        this.cabRig.updateWorldMatrix(false, false)
        this.cab.windscreenNdc(this.camera, this.wsClip)
      }
      this.precipitation.setCabView(this.cameraMode === 'cab' ? this.wsClip.cabFromView : null)
      // Frost creeps in and thaws slowly — winter's grip on the pane, gone
      // inside the tunnel where the air is milder than the open ring.
      const frostGoal = this.season === 'winter' ? (this.wsSnow && this.wsIntensity > 0.02 ? 0.85 : 0.5) * (1 - this.tunnelF) : 0
      this.glassState.frost += (frostGoal - this.glassState.frost) * Math.min(1, dt * 0.4)
      // The sun stands in the glass: project the sprite and let the flare
      // fade in from the windscreen's edge. The sprite's own opacity already
      // folds elevation and overcast, so night and storms cost nothing here.
      let flare = 0
      const sprite = this.dayNight.sunSprite
      if (this.cameraMode === 'cab' && sprite.visible && this.tunnelF < 0.45) {
        const op = (sprite.material as THREE.SpriteMaterial).opacity
        if (op > 0.03) {
          const v = this.sunNdc.copy(sprite.position).applyMatrix4(this.camera.matrixWorldInverse)
          if (v.z < 0) {
            v.applyMatrix4(this.camera.projectionMatrix)
            const c = this.wsClip
            const hx = Math.max(0.001, (c.x1 - c.x0) / 2)
            const hy = Math.max(0.001, (c.y1 - c.y0) / 2)
            const dx = Math.abs(v.x - (c.x0 + c.x1) / 2) / (hx * 1.15)
            const dy = Math.abs(v.y - (c.y0 + c.y1) / 2) / (hy * 1.15)
            const inGlass = Math.max(0, 1 - Math.max(dx, dy))
            flare = op * (1 - this.tunnelF / 0.45) * Math.min(1, inGlass * 2.2)
            this.glassState.flareX = v.x
            this.glassState.flareY = v.y
            // No real occlusion fits the budget, but a low sun in a tower
            // canyon WOULD be behind something most of the time — so the
            // core (not the veil) concedes to the skyline (Haruto, round 3).
            const sunHeight01 = THREE.MathUtils.clamp((sprite.position.y - this.camera.position.y) / 1900 / 0.14, 0, 1)
            this.glassState.coreMul = 1 - 0.45 * this.zoneUrbanity * (1 - sunHeight01)
          }
        }
      }
      this.glassState.flare = flare
      this.windshield.update(dt, this.wsIntensity, this.wsSnow, this.train.speed01, this.cameraMode === 'cab', this.cameraMode === 'cab' ? this.wsClip : null, this.glassState)
    })
    this.updateHeadlight()

    // H5: the sea is audible along the bay arc — loudest standing at a
    // coastal platform, a whisper at line speed under the motor.
    let bay = 0
    const tt = THREE.MathUtils.euclideanModulo(this.train.progressFraction, 1)
    if (tt > BAY_T0 - 0.012 && tt < BAY_T1 + 0.012) {
      const edge = Math.min(tt - (BAY_T0 - 0.012), BAY_T1 + 0.012 - tt)
      bay = THREE.MathUtils.clamp(edge / 0.02, 0, 1)
    }
    const shore = bay * (0.25 + 0.75 * (1 - this.train.speed01)) * (1 - this.tunnelF)
    if (Math.abs(shore - this.lastShoreAudioLevel) > 0.05 || (shore === 0) !== (this.lastShoreAudioLevel === 0)) {
      this.lastShoreAudioLevel = shore
      perfPhase('a:setShore', () => audio.setShore(shore))
    }

    const mix = this.platformMix
    platformSound(mix, this.track, this.train.progressFraction, this.train.currentStationIndex,
      this.train.targetStationIndex, this.cameraMode, this.platformStation, this.extYaw)
    audio.setStreet(this.zoneUrbanity)
    if (GFX.quietJourney) audio.setQuietJourney(this.track.markerFor(this.train.targetStationIndex), viewT, trackLen)
    audio.setTraction(this.train.notch)
    // Not on the frame that paused from inside itself (finishProbe opens the
    // menu mid-step): updateAmbient would lift that pause and leave motor and
    // weather at running levels behind the menu. See pauseAudio.ts.
    const strike = this.ride.takeStrike()
    const passingImpact = this.ride.takePassingImpact()
    const rear = this.ride.takeRearStrike()
    const lampContact = this.readingLamp.step(dt,
      this.running && this.started && !preview && !this.probe && this.cameraMode === 'cab'
        && GFX.cabCraft && GFX.cabFinish && getLampContact(),
      this.train.speedKmh, this.ride.strikeTrailing ? 0 : strike, this.ride.strikeJoint)
    if (strike > 0) audio.setRailContact(this.ride.strikeJoint, this.ride.strikeTrailing)
    if (frameDrivesAmbient(this.running)) {
      perfPhase('f:audio', () => audio.updateAmbient(this.train.speed01, this.train.brakeAmount01, this.dayNight.timeOfDay, this.train.doorsOpenAmount, mix.level, mix.pan, strike, mix.stationDistance, mix.trainDistance, rear, lampContact))
      if (this.service) audio.updatePassingTrain(this.service.gap, this.service.closingSpeed, this.extYaw)
      if (!preview && !this.probe && this.cameraMode !== 'platform') {
        if (passingImpact > 0) passingHaptic(passingImpact)
        else if (strike > 0) railHaptic(this.train.speed01, strike, this.service?.gap, this.service?.closingSpeed)
      }
    }
    this.controls.syncNotch(this.train.notch)
    perfPhase('f:track', () => this.updateTrackView(dt))
    perfPhase('f:lever', () => this.updateLever(dt))
    this.ui.updateClock(this.dayNight.timeOfDay, this.dayNight.phase)
    const lookingAway = Math.abs(this.lookYaw) > .35 || this.lookPitch > .11 || this.lookPitch < -.57
    this.ui.setLookingAway(lookingAway)
    if (this.cameraMode === 'platform') this.ui.setCctvLabel(STATIONS[this.platformStation].nameEn)
    this.ui.updateAtmoPhase(this.season, this.weather, this.dayNight.timeOfDay)
    // Progress along the current segment for the HUD's reference bar.
    const currentT = this.track.markerFor(this.train.currentStationIndex).tFraction
    const targetT = this.track.markerFor(this.train.targetStationIndex).tFraction
    const segLen = ((((targetT - currentT) % 1) + 1) % 1) * this.track.getLength() || 1
    const distanceToMark = this.train.signedDistanceToMark
    const distanceToTarget = Math.max(0, distanceToMark)
    const segmentProgress = THREE.MathUtils.clamp(1 - distanceToTarget / segLen, 0, 1)
    // Door-button phase for the HUD: what a tap would do right now.
    const doorPhase =
      this.train.state === 'stopped' ? 'can-open'
      : this.train.state === 'doors_open' ? (this.train.boardingComplete ? 'can-close' : 'boarding')
      : this.train.state === 'doors_closing' ? 'closing'
      : 'idle'
    this.ui.setDelay(this.schedule.delay())
    perfPhase('f:hud', () => {
      const o = this.hudTrain
      o.speedKmh = this.train.speedKmh
      o.notchLabel = notchLabel(this.train.notch)
      o.currentStationIdx = this.train.currentStationIndex
      o.targetStationIdx = this.train.targetStationIndex
      o.doorsOpenAmount = this.train.doorsOpenAmount
      o.doorPhase = doorPhase
      const tr = this.transfer
      const elapsed = this.train.boardingSeconds > 0 ? 1 - this.train.boardingRemaining / this.train.boardingSeconds : 1
      const moved = tr ? tr.alighted + tr.boarded : 0
      const left = tr ? tr.alightLeft + tr.boardLeft : 0
      o.boardingProgress = Math.min(elapsed, left > 0 ? moved / (moved + left) : 1)
      o.segmentProgress = segmentProgress
      o.distanceToTarget = distanceToMark
      this.ui.updateTrain(o, this.running && this.started && !preview ? dt : 0)
      if (this.started && !this.probe) this.coach.update(this.train, doorPhase, this.ui.analog, this.transfer)
      const inside = this.cameraMode === 'cab'
      const instruct = this.started && !this.probe && this.coach.instructor && this.coach.active &&
        (inside ? !lookingAway : !!this.exteriorDriver) && !this.cinema.playing
      this.driverInput.lesson = this.lesson.update(this.train, this.camera, this.wsClip,
        instruct ? this.coach.referenceKmh : null, inside, this.ui.analog)
      this.ui.setOutsideReference(this.lesson.outsideReference)
    })
  }
}
