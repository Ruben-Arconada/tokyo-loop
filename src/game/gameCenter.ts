import { STATIONS } from '../data/stations.ts'
import { readPref, writePref } from '../storage.ts'
import { MILESTONES, type Passport } from './passport.ts'
import { ON_TIME_TOLERANCE, type ScheduleLevel } from './Schedule.ts'
import type { RailCondition, StopResult } from './Train.ts'

// The leaderboard compares ONE timed service. The game's unbounded running
// score, the traveller's identity and the list of visited places never cross
// this bridge. All records remain local until a player asks to share them.
const KEY = 'yamanote-precision-jl01-jl04-v1'
const LAST = 3
const MAX_ERROR = 26 // Train.finalizeStop only runs inside the platform.
const SCALE = 100

export class PrecisionService {
  private next = 0
  private error = 0
  private best: number | undefined

  constructor() {
    const raw = readPref(KEY)
    if (raw && /^(0|[1-9]\d{0,3})$/.test(raw) && Number(raw) <= LAST * MAX_ERROR * SCALE) this.best = Number(raw)
  }

  get bestCm(): number | undefined { return this.best }

  start(origin: number, level: ScheduleLevel, rail: RailCondition) {
    this.next = origin === 0 && level === 'normal' && rail === 'dry' ? 1 : 0
    this.error = 0
  }

  interrupt() { this.next = 0 }

  stop(index: number, result: StopResult, delay: number, level: ScheduleLevel, rail: RailCondition) {
    if (!this.next) return
    const error = Math.abs(result.errorUnits)
    if (index !== this.next || level !== 'normal' || rail !== 'dry' ||
        !Number.isFinite(delay) || delay > ON_TIME_TOLERANCE ||
        !Number.isFinite(error) || error > MAX_ERROR ||
        (result.grade !== 'perfect' && result.grade !== 'good' && result.grade !== 'ok')) {
      this.interrupt()
      return
    }
    // A short stop and an overrun never cancel. Round only once, at JL04.
    this.error += error
    if (this.next++ < LAST) return
    this.interrupt()
    const cm = Math.round(this.error * SCALE)
    if (this.best === undefined || cm < this.best) {
      this.best = cm
      writePref(KEY, String(cm))
    }
  }
}

export function perfectStops(book: Passport): number {
  return STATIONS.reduce((n, s) => n + Number(book.best(s.placeId) === 'perfect'), 0)
}

export function gameCenterResults(book: Passport, run: PrecisionService) {
  const awards: string[] = []
  for (const n of MILESTONES) if (book.bestMilestone >= n) awards.push('service' + n)
  if (book.count === STATIONS.length) {
    awards.push('collector')
    if (perfectStops(book) === STATIONS.length) awards.push('perfect')
  }
  return { awards, ...(run.bestCm === undefined ? {} : { cm: run.bestCm }) }
}

type Request = { action: 'open' } | { action: 'share' } & ReturnType<typeof gameCenterResults>
interface GameCenterBridge {
  postMessage(message: Request): Promise<'opened' | 'shared' | 'cancelled'>
}

/** Only an explicitly configured Apple target registers this reply handler. */
export function gameCenterBridge(): GameCenterBridge | undefined {
  try {
    const host = globalThis as { webkit?: { messageHandlers?: { japanLoopGameCenter?: GameCenterBridge } } }
    const handler = host.webkit?.messageHandlers?.japanLoopGameCenter
    return typeof handler?.postMessage === 'function' ? handler : undefined
  } catch {
    return undefined
  }
}

// The challenge works without a network or an Apple account on every platform.
export const precisionService = new PrecisionService()
