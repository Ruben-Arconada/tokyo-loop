import { LEGACY_STAMPS, STATIONS } from '../data/stations.ts'
import { readPref, writePref } from '../storage.ts'
import type { StopResult } from './Train.ts'

// A seal follows the place on the sign, even if it moves to a different
// platform. Only the order of the service depends on the route.
export const PASSPORT_KEY = 'yamanote-passport-v1'
export const MILESTONES = [3, 5, 10] as const
type Milestone = typeof MILESTONES[number]
const serviceStops = STATIONS.slice(1, MILESTONES[MILESTONES.length - 1] + 1)
const SERVICE = serviceStops.map(s => s.placeId)
export const FIRST_SERVICE: readonly string[] = SERVICE.slice(0, MILESTONES[0])
// Prior to the change of place names each city's key was its platform id.
// Keep that order solely for validating awards already in a saved book.
const SAVED_ROUTES = [SERVICE, serviceStops.map(s => s.id),
  serviceStops.map((s, i) => LEGACY_STAMPS.find(p => p.index === i + 1)?.placeId ?? s.placeId)]
const ALL_STAMPS = [...STATIONS, ...LEGACY_STAMPS]
const RANK = { ok: 1, good: 2, perfect: 3 } as const
export type Medal = keyof typeof RANK

function isMedal(value: unknown): value is Medal {
  return value === 'ok' || value === 'good' || value === 'perfect'
}

// Keep signed metres at the train's precision. Rounding before comparing
// would lose improvements and conflate grades at the 3 m and 8 m marks.
function matchesMedal(offset: unknown, medal: Medal): offset is number {
  if (typeof offset !== 'number' || !Number.isFinite(offset)) return false
  const metres = Math.abs(offset)
  return metres <= 26 && (metres <= 3 ? 'perfect' : metres <= 8 ? 'good' : 'ok') === medal
}

export class Passport {
  private readonly stamps = new Map<string, Medal>()
  private readonly offsets = new Map<string, number>()
  private latest: string | undefined
  private completed: 0 | Milestone = 0
  private earned: 0 | Milestone = 0
  // A broken route (null) requires a fresh departure from JL01.
  private consecutive: number | null = 0
  private unsaved = false

  constructor() {
    this.latest = this.mergeSaved()
  }

  get count(): number { return this.stamps.size - this.archive.length }
  get archive() { return LEGACY_STAMPS.filter(s => this.stamps.has(s.placeId)) }
  get progress(): number { return this.completed === 10 ? 10 : this.consecutive ?? 0 }
  get firstService(): boolean { return this.completed >= 3 }
  get latestMilestone(): number { return this.earned }
  get bestMilestone(): number { return this.completed }
  get nextTarget(): Milestone | undefined { return MILESTONES.find(n => n > this.completed) }
  get sessionOnly(): boolean { return this.unsaved }
  get latestStamp(): string | undefined { return this.latest }

  best(id: string): Medal | undefined {
    return this.stamps.get(id)
  }

  bestOffset(id: string): number | undefined {
    return this.offsets.get(id)
  }

  /** A jump, a skipped station or a benchmark breaks the run, never the collection. */
  interrupt(): void {
    this.consecutive = null
    this.earned = 0
  }

  /** Called on a real, graded stop. The flags describe this stop, not the whole career. */
  record(index: number, grade: StopResult['grade'], errorUnits?: number): { improved: boolean; firstService: boolean } {
    const station = STATIONS[index]
    if (!station || !Number.isInteger(index) || !isMedal(grade)) {
      this.interrupt()
      return { improved: false, firstService: false }
    }

    // Another tab can have earned a better stamp since this page was opened.
    const savedLatest = this.mergeSaved()
    const id = station.placeId
    const previous = this.best(id)
    const changed = this.upgrade(id, grade, errorUnits)
    const improved = this.best(id) !== previous // Medal notices are still grade-based.
    this.latest = id
    this.earned = 0
    const target = this.nextTarget
    if (target) {
      // Only a continuous run from JL01 counts, even when the previous
      // departure city is elsewhere on the route. A restart keeps only awards.
      if (index === 0) this.consecutive = 0
      else if (this.consecutive !== null && index === this.consecutive + 1) this.consecutive++
      else this.interrupt()
      if (this.consecutive === target) this.completed = this.earned = target
    }
    // A full or disabled store must not interrupt driving. Keep the in-memory
    // medals, mark them as temporary in the book and retry on the next stop.
    if (changed || savedLatest !== id || this.earned || this.unsaved) {
      this.unsaved = !writePref(PASSPORT_KEY, JSON.stringify({
        stamps: Object.fromEntries(this.stamps),
        offsets: Object.fromEntries(this.offsets),
        latest: id,
        firstService: this.firstService,
        milestone: this.completed,
      }))
    }
    return { improved, firstService: this.earned === 3 }
  }

  private upgrade(id: string, medal: Medal, offset: unknown): boolean {
    const old = this.stamps.get(id)
    if (old && RANK[old] > RANK[medal]) return false
    if (old !== medal) {
      this.stamps.set(id, medal)
      // Older versions saved medals only. Never display a lesser stop's
      // distance alongside an upgraded medal from one of those books.
      this.offsets.delete(id)
    }
    if (matchesMedal(offset, medal) && Math.abs(offset) < Math.abs(this.offsets.get(id) ?? Infinity)) {
      this.offsets.set(id, offset)
      return true
    }
    return old !== medal
  }

  private mergeSaved(): string | undefined {
    const raw = readPref(PASSPORT_KEY)
    if (!raw) return
    let book: { stamps?: Record<string, unknown>; offsets?: Record<string, unknown>; latest?: unknown; firstService?: unknown; milestone?: unknown } | null
    try { book = JSON.parse(raw) } catch { return }
    if (!book?.stamps || typeof book.stamps !== 'object' || Array.isArray(book.stamps)) return
    const stamps = book.stamps
    for (const { placeId } of ALL_STAMPS) {
      const grade = stamps[placeId]
      if (isMedal(grade)) this.upgrade(placeId, grade, book.offsets?.[placeId])
    }
    const latest = typeof book.latest === 'string' && isMedal(stamps[book.latest]) &&
      STATIONS.some(s => s.placeId === book.latest) ? book.latest : undefined
    // Older books only had firstService. All stamps for an award must be
    // present in the same save and belong to one complete route prefix.
    if (book.firstService !== true) return latest
    const target = book.milestone === undefined ? 3 : book.milestone
    if (target !== 3 && target !== 5 && target !== 10) return latest
    for (const n of MILESTONES) {
      if (n > target) break
      const verified = SAVED_ROUTES.some(route => route.slice(0, n).every(id => isMedal(stamps[id])))
      if (!verified) break
      if (n > this.completed) this.completed = n
    }
    return latest
  }
}

export const passport = new Passport()
