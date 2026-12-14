import { MIN_NOTCH, Train, type StopResult } from './Train.ts'
import type { Track } from './Track.ts'
import type { DoorPhase } from '../ui/doorButton.ts'

export type Cue = 'start' | 'creep' | 'open' | 'wait' | 'close' | number | null

/**
 * Advice only. A second Train with NO event handlers answers "if I brake
 * now, where do I stop?". The live train, its timetable and its callbacks
 * are never driven by the guide, including on a replay halfway up a hill.
 */
export class DriveGuide {
  private readonly trial: Train
  private readonly dt: number
  private sampledAt = Infinity
  private lastStation = -1
  private lastNotch = 0
  private lastRail = ''
  private suggestion: Cue = null

  constructor(track: Track, dt: number) {
    this.trial = new Train(track)
    this.dt = dt
  }

  cue(train: Readonly<Train>, phase: DoorPhase, analog = false): Cue {
    if (phase === 'can-open') return 'open'
    if (phase === 'boarding') return 'wait'
    if (phase === 'can-close') return 'close'
    if (phase === 'closing') return null

    const remaining = train.distanceToTarget
    if (train.speedKmh === 0) {
      this.sampledAt = Infinity
      // A low power notch can still be motionless on a steep climb.
      return train.announcedArriving && train.notch <= 0 ? 'creep' : 'start'
    }
    // At the desk the driver reads the boards. Keep the stationary lesson,
    // but do not simulate a second train or prescribe a brake notch in motion.
    if (analog) {
      this.sampledAt = Infinity
      return null
    }
    // A changed control/rail/destination or another four world units
    // travelled, never a simulation per render tick. A crawl costs little.
    if (train.targetStationIndex !== this.lastStation || train.railCondition !== this.lastRail ||
        train.notch !== this.lastNotch || Math.abs(remaining - this.sampledAt) >= 4) {
      this.lastStation = train.targetStationIndex
      this.lastRail = train.railCondition
      this.lastNotch = train.notch
      this.sampledAt = remaining
      this.suggestion = this.brakeCue(train)
    }
    return this.suggestion
  }

  private brakeCue(train: Readonly<Train>): Cue {
    // At and above B4 wet / B3 snow, stronger service brakes do nothing.
    // Ask for more only when the previous choice would skip this platform.
    const dry = train.railCondition === 'dry'
    let notch = dry ? -5 : train.railCondition === 'wet' ? -4 : -3
    if (train.notch <= notch) notch = train.notch
    if (notch === MIN_NOTCH) return null
    while (notch > MIN_NOTCH) {
      const result = this.forecast(train, notch)
      if (result?.grade !== 'overshot') {
        // Leave time for the thumb to reach the brake. The early end of
        // the platform is still a valid stop for an instant response.
        if (notch === train.notch) return null
        return result && result.errorUnits >= -20 ? notch : null
      }
      notch = dry ? notch - 1 : MIN_NOTCH
    }
    return MIN_NOTCH
  }

  private forecast(live: Readonly<Train>, notch: number): StopResult | null {
    const trial = this.trial
    trial.progressFraction = live.progressFraction
    trial.targetStationIndex = live.targetStationIndex
    trial.speedKmh = live.speedKmh
    trial.railCondition = live.railCondition
    trial.announcedArriving = true
    trial.lastStopResult = null
    trial.state = 'running'
    trial.setNotch(notch)
    // All service brakes used here bring the train to rest even on the
    // steepest descent. Keep a bound should the physics ever change.
    for (let k = 0; k < 120 / this.dt && trial.speedKmh > 0 && !trial.lastStopResult; ++k) {
      trial.update(this.dt)
    }
    return trial.lastStopResult
  }
}
