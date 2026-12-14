import * as THREE from 'three'
import type { Track } from './Track'
import { STATIONS, nextStationIndex } from '../data/stations.ts'
import { doubleFields } from './doubleFields.ts'

// World units traveled per second per km/h of speed. Chosen so the loop
// (built from the stylized track shape) takes a few minutes of pure running
// time — an arcade pace, not a literal 1:1 physical simulation.
export const SPEED_SCALE = 0.32

export const MAX_NOTCH = 5
export const MIN_NOTCH = -8 // -8 = emergency brake, -1..-7 = B1..B7

function spellNotch(n: number): string {
  if (n === MIN_NOTCH) return 'EB'
  if (n < 0) return `B${-n}`
  if (n === 0) return 'N'
  return `P${n}`
}

/** The labels of the lever's whole notches, spelt once: the HUD asks every frame. */
const NOTCH_LABELS: readonly string[] = Array.from({ length: MAX_NOTCH - MIN_NOTCH + 1 }, (_, k) => spellNotch(MIN_NOTCH + k))

export function notchLabel(n: number): string {
  return Number.isInteger(n) && n >= MIN_NOTCH && n <= MAX_NOTCH ? NOTCH_LABELS[n - MIN_NOTCH] : spellNotch(n)
}

const POWER_ACCEL_KMH_S = [0.9, 1.5, 2.1, 2.7, 3.3] // P1..P5
const BRAKE_DECEL_KMH_S = [1.0, 1.6, 2.2, 2.8, 3.4, 4.0, 4.6] // B1..B7
const EMERGENCY_DECEL_KMH_S = 6.0
const COAST_DRAG_KMH_S = 0.15
export const MAX_SPEED_KMH = 95

// ——— Adhesion (H1) ———
// Wet or icy rail does not weaken the brakes — it caps how much deceleration
// the wheel/rail contact can transmit before sliding. So low notches are
// untouched (they never exceeded the adhesion limit anyway) and the high
// service notches all flatten onto the cap, which is exactly how a real
// railhead behaves. EB gets its own, higher cap: sanding and magnetic help,
// but physics still collects. Dry caps are Infinity ⇒ min(table, cap) is the
// table itself, bit for bit — the agreed criterion that dry braking must not
// move by a single meter.
export type RailCondition = 'dry' | 'wet' | 'snow'
const SERVICE_BRAKE_CAP_KMH_S: Record<RailCondition, number> = { dry: Infinity, wet: 2.6, snow: 2.0 }
const EMERGENCY_BRAKE_CAP_KMH_S: Record<RailCondition, number> = { dry: Infinity, wet: 4.6, snow: 3.6 }
/** The same contact patch limits TRACTION: P4-P5 spin down to this on a bad railhead (panel round 1, Aiko + Haruto). */
const TRACTION_CAP_KMH_S: Record<RailCondition, number> = { dry: Infinity, wet: 2.2, snow: 1.6 }
/** The timetable's P5 and B5, in km/h per second before grade resistance. */
export function serviceRates(rail: RailCondition) {
  return {
    power: Math.min(POWER_ACCEL_KMH_S[MAX_NOTCH - 1], TRACTION_CAP_KMH_S[rail]),
    brake: Math.min(BRAKE_DECEL_KMH_S[4], SERVICE_BRAKE_CAP_KMH_S[rail]),
  }
}

/**
 * Advisory approach speed per condition, shown in the HUD warning. Chosen by
 * simulation so that full service (B5) from the 250 m board still stops
 * inside the platform zone: 250+26 units needs ≤66 km/h on wet rail and
 * ≤57 km/h on snow at these caps. That is on the FLAT: the HUD shows
 * railAdvisoryKmh(), which takes this as its ceiling and lowers it where a
 * station's descent needs it (Shirakawa-go).
 */
export const RAIL_ADVISORY_KMH: Record<RailCondition, number> = { dry: 0, wet: 65, snow: 55 }
// Grade resistance with the agreed arcade factor 0.25: the visual ~16% hill
// behaves like a physical ~4% — g·3.6·0.25 ≈ 8.8 (km/h)/s per unit of
// tangent slope. Climbing bleeds momentum, descending feeds it.
export const GRADE_ACCEL_KMH_S = 8.8

const STATION_ZONE_HALF_WIDTH = 26 // world units either side of the platform marker
const STOP_SPEED_THRESHOLD_KMH = 3
// Early enough for the trilingual arrival announcement to finish before the
// platform. A station can widen it via announceUnitsBefore (JL21, past the tunnel).
const ARRIVING_ANNOUNCE_DISTANCE = 260
export const DOOR_ANIM_SECONDS = 1.4

// ——— Manual door timing (the player is the conductor) ———
// Doors never open or close on their own while the player is on the ball;
// the auto fallbacks only exist so a distracted player is never soft-locked
// in a station. Bonus windows are generous enough to hit on a phone.
export const OPEN_INSTANT_SECONDS = 2.0 // open within this after stopping → top bonus
export const OPEN_QUICK_SECONDS = 4.5 // → smaller bonus
export const OPEN_AUTO_SECONDS = 9 // conductor takes over, no bonus
export const CLOSE_WINDOW_SECONDS = 3.5 // close within this after boarding ends → departure bonus
export const CLOSE_HURRY_SECONDS = 5.5 // hurry-up warning if doors still open past this
const CLOSE_AUTO_SECONDS = 9.5 // doors close on their own, no bonus

export type TrainRunState = 'running' | 'stopped' | 'doors_open' | 'doors_closing'

/** How a door transition happened and how sharp the player was. */
export interface DoorActionInfo {
  /** Seconds since the moment the action first became available. */
  delaySeconds: number
  /** True when the fallback timer acted, not the player. */
  auto: boolean
  /** Close only: the doors shut on a boarding still in progress. Always false for an open. */
  interrupted: boolean
}

/**
 * Whether a close earns the sharp-departure bonus.
 *
 * `delaySeconds` counts from the moment boarding ENDS, so a close that cuts
 * the boarding short reports 0 — which is inside the window. Open, close at
 * once: +30 for the open, +30 "on time" for the close, nobody moved, and the
 * left-behind penalty (nothing up to twelve people, a third of a point a
 * head beyond) rarely covers it. Cutting a transfer short buys time against
 * the timetable; it does not also pay a punctuality bonus.
 */
export function isSharpDeparture(info: DoorActionInfo): boolean {
  return !info.auto && !info.interrupted && info.delaySeconds <= CLOSE_WINDOW_SECONDS
}

export interface BoardPass {
  readonly speedKmh: number
  readonly rail: RailCondition
}

export interface StopResult {
  grade: 'perfect' | 'good' | 'ok' | 'overshot' | 'undershot'
  errorUnits: number
}

export interface TrainEvents {
  onDepartAnnounce?: (stationIndex: number, nextIndex: number) => void
  onArrivingAnnounce?: (stationIndex: number) => void
  onStopped?: (stationIndex: number, result: StopResult) => void
  onMissed?: (stationIndex: number, result: StopResult) => void
  onDoorsOpen?: (stationIndex: number, info: DoorActionInfo) => void
  /** A displaced stop may send the last queue to the next car. */
  transferPending?: () => boolean
  /** Passengers are all aboard — the close window (and its bonus timer) starts now. */
  onBoardingComplete?: (stationIndex: number) => void
  /** Player is dawdling with the doors open; fire the "doors are closing" warning. */
  onCloseHurryUp?: (stationIndex: number) => void
  onDoorsClose?: (stationIndex: number, info: DoorActionInfo) => void
}

function wrappedSignedDelta(a: number, b: number): number {
  return (((a - b) % 1) + 1.5) % 1 - 0.5
}

export class Train {
  progressFraction = 0
  speedKmh = 0
  /**
   * progressFraction and speedKmh as they stood BEFORE the latest update() —
   * the far end of the span the picture is drawn across (renderInterp.ts).
   * The board log also interpolates speed here. Neither physics nor scoring reads it.
   */
  prevProgressFraction = 0
  prevSpeedKmh = 0
  notch = 0
  /** Rail adhesion state — set by the game from season+weather. 'dry' leaves every table untouched. */
  railCondition: RailCondition = 'dry'
  currentStationIndex = 0
  originStationIndex = 0
  targetStationIndex = 1
  state: TrainRunState = 'running'
  doorsOpenAmount = 0
  lastStopResult: StopResult | null = null
  private boardUnitsBefore: number | null = null
  boardPass: BoardPass | null = null
  /** Seconds passengers need to board once the doors open — set per stop (rush hour takes longer). */
  boardingSeconds = 8
  boardingRemaining = 0
  boardingComplete = false
  /** True when the last door close cut a transfer short — the HUD explains it once. */
  lastCloseInterrupted = false
  private track: Track
  private events: TrainEvents
  /** True once the arrival announcement for the current target has fired. Read by the automated hitch probe, which waits for it before jumping on. */
  announcedArriving = false
  private stoppedElapsed = 0
  private closeElapsed = 0
  private hurryUpFired = false
  private waitingForPower = false
  private firstLegLimit = Infinity

  constructor(track: Track, events: TrainEvents = {}) {
    // A double from birth: the first stop sets it to a fraction (Game.onStopped), and a Smi field turning
    // fractional rewrites the train's map — 20 functions thrown away at the first stop (doubleFields.ts).
    doubleFields(this, ['boardingSeconds'])
    this.track = track
    this.events = events
    this.progressFraction = track.markerFor(0).tFraction
    this.prevProgressFraction = this.progressFraction
  }

  /**
   * Once moving, keep the same braking distance all the way to this platform.
   * Game samples the latest weather again on release, a skip or a jump.
   */
  setRailCondition(next: RailCondition, newLeg = false): boolean {
    if (this.railCondition === next || (!newLeg && (this.state !== 'running' || this.speedKmh > 0))) return false
    this.railCondition = next
    return true
  }

  /** Opt in only on the driver's train. Physics trials and the ride check
   * never need to record a board. Coordinates refer to the train centre. */
  measureApproach(boardUnitsBefore: number | null) {
    this.boardUnitsBefore = boardUnitsBefore
    this.boardPass = null
  }

  setNotch(n: number) {
    this.notch = THREE.MathUtils.clamp(n, MIN_NOTCH, MAX_NOTCH)
  }

  /** Begin a service at the marker with doors shut. No stop, grade or boarding event. */
  departFrom(origin: number) {
    this.originStationIndex = STATIONS[origin] ? origin : 0
    this.place(nextStationIndex(this.originStationIndex), this.track.markerFor(this.originStationIndex).tFraction)
    // Hold on a slope until the driver applies power. On short hops leave
    // room for the welcome call before announcing the next platform.
    this.waitingForPower = true
    const threshold = STATIONS[this.targetStationIndex].announceUnitsBefore ?? ARRIVING_ANNOUNCE_DISTANCE
    if (this.distanceToTarget <= threshold) this.firstLegLimit = this.distanceToTarget * 0.65
  }

  /**
   * Test/tester teleport: drops the train `unitsBefore` short of a station's
   * platform, at a stand, in clean 'running' state. Sets BOTH station
   * indices (stop detection only reads the target — the trap every ad-hoc
   * teleport falls into) and clears every latch a jump could leave armed:
   * the arrival announcement, door state, boarding flags.
   */
  jumpToApproach(stationIndex: number, unitsBefore = 300) {
    const idx = ((stationIndex % STATIONS.length) + STATIONS.length) % STATIONS.length
    const marker = this.track.markerFor(idx)
    this.place(idx, THREE.MathUtils.euclideanModulo(marker.tFraction - unitsBefore / this.track.getLength(), 1))
  }

  private place(idx: number, fraction: number) {
    this.progressFraction = fraction
    this.currentStationIndex = (idx - 1 + STATIONS.length) % STATIONS.length
    this.targetStationIndex = idx
    this.state = 'running'
    this.speedKmh = 0
    this.notch = 0
    this.doorsOpenAmount = 0
    this.waitingForPower = false
    this.firstLegLimit = Infinity
    this.lastStopResult = null
    this.boardPass = null
    this.stoppedElapsed = this.closeElapsed = 0
    this.hurryUpFired = false
    this.boardingSeconds = 8
    this.boardingComplete = false
    this.boardingRemaining = 0
    this.announcedArriving = false
    this.lastCloseInterrupted = false
    // A jump is not travel. Collapse the interpolation span onto the landing
    // point, or the next frame would be drawn part-way along the ring between
    // where the train was and where it now is.
    this.prevProgressFraction = this.progressFraction
    this.prevSpeedKmh = this.speedKmh
  }

  get speed01(): number {
    return this.speedKmh / MAX_SPEED_KMH
  }

  get brakeAmount01(): number {
    return this.notch < 0 ? Math.abs(this.notch) / 8 : 0
  }

  /**
   * World units still to run before the target's stopping mark — 0 on it, and
   * 0 past it.
   *
   * NOT the forward distance round the ring, which is what this used to
   * return: that cannot go negative, so a hand's width past the mark it read
   * a whole lap (12 675 u). A stop is valid up to 26 u long, so about every
   * other one sat through its dwell with the HUD's segment bar back at zero,
   * the timetable chip flashing forty seconds late on the way in, the
   * platform murmur silent and the attendant dropping his arm before the bow.
   * The target is never legitimately half a ring ahead — the longest hop is
   * about an eighteenth of it — so anything that far "ahead" is a mark the
   * train has already run past.
   */
  get distanceToTarget(): number {
    return Math.max(0, this.signedDistanceToMark)
  }

  /** Positive before the mark, negative during the last few metres of an overrun. */
  get signedDistanceToMark(): number {
    const marker = this.track.markerFor(this.targetStationIndex)
    return -wrappedSignedDelta(this.progressFraction, marker.tFraction) * this.track.getLength()
  }

  private forwardDistanceUnits(targetT: number): number {
    const frac = ((targetT - this.progressFraction) % 1 + 1) % 1
    return frac * this.track.getLength()
  }

  /**
   * Player door control. In 'stopped' it opens the doors; with the doors open
   * and boarding finished it closes them. Any other moment is a no-op (early
   * closes are swallowed — passengers are still boarding). Returns true if the
   * press did something, so the UI can give tactile feedback only on real acts.
   */
  requestDoorAction(): boolean {
    if (this.state === 'stopped') {
      this.openDoors(false)
      return true
    }
    if (this.state === 'doors_open') {
      // Closing mid-boarding is allowed on purpose. It is the only way to buy
      // back time against the timetable, and the only way the "people left
      // behind" rule can ever fire from a decision rather than an accident.
      // The caller is told whether it was a clean close or an interruption
      // (DoorActionInfo.interrupted — closeDoors works it out).
      this.closeDoors(false)
      return true
    }
    return false
  }

  private openDoors(auto: boolean) {
    this.state = 'doors_open'
    this.doorsOpenAmount = 0
    this.boardingRemaining = this.boardingSeconds
    this.boardingComplete = false
    this.closeElapsed = 0
    this.hurryUpFired = false
    this.events.onDoorsOpen?.(this.targetStationIndex, { delaySeconds: this.stoppedElapsed, auto, interrupted: false })
  }

  private closeDoors(auto: boolean) {
    this.state = 'doors_closing'
    // closeElapsed only starts counting once boarding is complete, so on its
    // own it cannot tell "closed the instant boarding ended" from "closed
    // before it did" — both read 0. This flag is what separates them.
    this.lastCloseInterrupted = !this.boardingComplete
    this.events.onDoorsClose?.(this.targetStationIndex, { delaySeconds: this.closeElapsed, auto, interrupted: this.lastCloseInterrupted })
  }

  update(dt: number) {
    // Taken on EVERY step, whatever the state — that is what lets a train at
    // a stand collapse the span to a point. Taken only while running, `prev`
    // would stay one step short of the stop for the whole dwell and the
    // picture would rock between the two with every frame.
    this.prevProgressFraction = this.progressFraction
    this.prevSpeedKmh = this.speedKmh
    if (this.state === 'stopped') {
      // Doors shut, waiting on the player's OPEN. The conductor covers for a
      // distracted driver after a while — without any bonus.
      this.stoppedElapsed += dt
      if (this.stoppedElapsed >= OPEN_AUTO_SECONDS) this.openDoors(true)
      return
    }
    if (this.state === 'doors_open') {
      this.doorsOpenAmount = Math.min(1, this.doorsOpenAmount + dt / DOOR_ANIM_SECONDS)
      if (!this.boardingComplete) {
        this.boardingRemaining -= dt
        if (this.boardingRemaining <= 0) {
          // Keep the advertised dwell as a minimum. A long approach uses
          // the conductor's grace period, never an unbounded wait. A forced
          // close with people left outside is still an interruption.
          if (this.events.transferPending?.()) {
            if (this.boardingRemaining <= -CLOSE_AUTO_SECONDS) this.closeDoors(true)
            return
          }
          this.boardingComplete = true
          this.events.onBoardingComplete?.(this.targetStationIndex)
        }
      } else {
        this.closeElapsed += dt
        if (!this.hurryUpFired && this.closeElapsed >= CLOSE_HURRY_SECONDS) {
          this.hurryUpFired = true
          this.events.onCloseHurryUp?.(this.targetStationIndex)
        }
        if (this.closeElapsed >= CLOSE_AUTO_SECONDS) this.closeDoors(true)
      }
      return
    }
    if (this.state === 'doors_closing') {
      this.doorsOpenAmount = Math.max(0, this.doorsOpenAmount - dt / DOOR_ANIM_SECONDS)
      if (this.doorsOpenAmount <= 0) {
        this.boardPass = null
        this.currentStationIndex = this.targetStationIndex
        this.targetStationIndex = nextStationIndex(this.currentStationIndex)
        this.firstLegLimit = Infinity
        this.announcedArriving = false
        this.state = 'running'
        this.events.onDepartAnnounce?.(this.currentStationIndex, this.targetStationIndex)
      }
      return
    }

    if (this.waitingForPower) {
      if (this.notch <= 0 && this.speedKmh === 0) return
      this.waitingForPower = false
    }

    // Running: integrate speed from the current controller notch. Braking is
    // clamped to the railhead's adhesion cap (see the H1 note up top) — on
    // dry rail the caps are Infinity and this is exactly the old table.
    let accelKmhS = -COAST_DRAG_KMH_S
    if (this.notch === MIN_NOTCH) accelKmhS = -Math.min(EMERGENCY_DECEL_KMH_S, EMERGENCY_BRAKE_CAP_KMH_S[this.railCondition])
    else if (this.notch < 0) accelKmhS = -Math.min(BRAKE_DECEL_KMH_S[Math.abs(this.notch) - 1], SERVICE_BRAKE_CAP_KMH_S[this.railCondition])
    else if (this.notch > 0) accelKmhS = Math.min(POWER_ACCEL_KMH_S[this.notch - 1], TRACTION_CAP_KMH_S[this.railCondition])

    // The Komagome grade pushes back (or shoves along) at the arcade factor.
    accelKmhS -= this.track.gradeYAt(this.progressFraction) * GRADE_ACCEL_KMH_S

    this.speedKmh = THREE.MathUtils.clamp(this.speedKmh + accelKmhS * dt, 0, MAX_SPEED_KMH)

    const worldSpeed = this.speedKmh * SPEED_SCALE
    this.progressFraction = THREE.MathUtils.euclideanModulo(
      this.progressFraction + (worldSpeed * dt) / this.track.getLength(),
      1,
    )

    const marker = this.track.markerFor(this.targetStationIndex)
    const distForward = this.forwardDistanceUnits(marker.tFraction)
    const signedError = wrappedSignedDelta(this.progressFraction, marker.tFraction) * this.track.getLength()

    // Use the step actually travelled, even when the ring wraps. At most
    // one observation per leg. A jump past the board is not a crossing.
    if (this.boardUnitsBefore !== null && !this.boardPass && worldSpeed > 0) {
      const beyond = signedError + this.boardUnitsBefore
      const travelled = worldSpeed * dt
      if (travelled > 0 && beyond >= -1e-8 && beyond <= travelled + 1e-8) {
        const part = THREE.MathUtils.clamp(1 - beyond / travelled, 0, 1)
        this.boardPass = {
          speedKmh: THREE.MathUtils.lerp(this.prevSpeedKmh, this.speedKmh, part),
          rail: this.railCondition,
        }
      }
    }

    const announceDistance = STATIONS[this.targetStationIndex].announceUnitsBefore ?? ARRIVING_ANNOUNCE_DISTANCE
    if (!this.announcedArriving && distForward < Math.min(announceDistance, this.firstLegLimit)) {
      this.announcedArriving = true
      this.events.onArrivingAnnounce?.(this.targetStationIndex)
    }

    const inZone = Math.abs(signedError) <= STATION_ZONE_HALF_WIDTH
    if (inZone && this.speedKmh <= STOP_SPEED_THRESHOLD_KMH) {
      this.finalizeStop(signedError)
    } else if (!inZone && signedError > STATION_ZONE_HALF_WIDTH && signedError < STATION_ZONE_HALF_WIDTH + 40) {
      // Rolled through the platform zone without stopping.
      const result: StopResult = { grade: 'overshot', errorUnits: signedError }
      this.lastStopResult = result
      this.boardPass = null
      this.events.onMissed?.(this.targetStationIndex, result)
      this.currentStationIndex = this.targetStationIndex
      this.targetStationIndex = nextStationIndex(this.currentStationIndex)
      this.firstLegLimit = Infinity
      this.announcedArriving = false
    }
  }

  private finalizeStop(signedError: number) {
    const abs = Math.abs(signedError)
    let grade: StopResult['grade']
    if (abs <= 3) grade = 'perfect'
    else if (abs <= 8) grade = 'good'
    else grade = 'ok'
    const result: StopResult = { grade, errorUnits: signedError }
    this.lastStopResult = result
    this.speedKmh = 0
    this.notch = 0
    // Doors stay SHUT: opening them is the player's job now (with a bonus
    // for a sharp reaction). See requestDoorAction().
    this.state = 'stopped'
    this.doorsOpenAmount = 0
    this.stoppedElapsed = 0
    this.events.onStopped?.(this.targetStationIndex, result)
  }

  get currentStation() {
    return STATIONS[this.currentStationIndex]
  }
  get targetStation() {
    return STATIONS[this.targetStationIndex]
  }
}

/** The board the HUD's advisory counts from: "from the 250 m board, below X". */
export const RAIL_ADVISORY_BOARD_UNITS = 250
/** Steps the advisory is checked at: the game's fixed physics step, and twice it as a margin. */
const RAIL_ADVISORY_CHECK_DTS = [1 / 60, 1 / 30]

/**
 * The advisory speed for one destination: RAIL_ADVISORY_KMH, lowered in
 * 5 km/h steps until full service (B5) from the 250 board no longer rolls
 * through THIS station's zone — never raised above the published figure.
 * Stopping short of it keeps the promise (the advice is a ceiling: on an
 * uphill platform the driver eases off sooner); running past it does not.
 *
 * The flat-track figure broke its promise at Shirakawa-go: the grade is added
 * after the adhesion cap (update()), and on its −0.148 descent it eats half
 * the wet brake and two thirds of the snowy one. Doing exactly what the HUD
 * said — 65 (wet) or 55 (snow) at the board, then B5 — rolled through the
 * platform at ~40 km/h: a skip, its penalty and the perfect streak gone.
 * Lowering the global figure instead would slow the whole ring in the rain
 * for one station, so the advice is per destination.
 *
 * Answered by running the real integrator (a throwaway Train on the same
 * track), so it is the model update() uses, grade and all, and nothing to
 * keep in step with it. A few hundred steps: call it when the condition or
 * the destination changes and keep the answer, never per frame.
 */
export function railAdvisoryKmh(track: Track, cond: RailCondition, stationIndex: number): number {
  const published = RAIL_ADVISORY_KMH[cond]
  if (published <= 0) return published
  for (let kmh = published; kmh > 5; kmh -= 5) {
    if (!RAIL_ADVISORY_CHECK_DTS.some((dt) => rollsThroughFromBoard(track, cond, stationIndex, kmh, dt))) return kmh
  }
  return 5
}

function rollsThroughFromBoard(track: Track, cond: RailCondition, stationIndex: number, kmh: number, dt: number): boolean {
  let missed = false
  let stopped = false
  const train = new Train(track, {
    onStopped: () => { stopped = true },
    onMissed: () => { missed = true },
  })
  train.jumpToApproach(stationIndex, RAIL_ADVISORY_BOARD_UNITS)
  train.railCondition = cond
  train.announcedArriving = true
  train.speedKmh = kmh
  train.setNotch(-5)
  // B5 from the board is over in well under a minute; the cap only guards the loop.
  let heldFor = 0
  for (let k = 0; k < 120 / dt && !missed && !stopped; k++) {
    train.update(dt)
    // Brought to a stand SHORT of the zone (an uphill platform: Kiyomizu, Uji,
    // Otaru): the promise is kept — the advice is a ceiling, and the driver
    // just eases off sooner. Only a train the grade starts again is not held.
    heldFor = train.speedKmh === 0 ? heldFor + dt : 0
    if (heldFor >= 1) return false
  }
  return missed
}
