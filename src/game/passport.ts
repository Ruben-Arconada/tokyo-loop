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

export class Passport {
  private readonly stamps = new Map<string, Medal>()
  private completed: 0 | Milestone = 0
  private earned: 0 | Milestone = 0
  // A broken route (null) requires a fresh departure from JL01.
  private consecutive: number | null = 0
  private unsaved = false

  constructor() {
    this.mergeSaved()
  }

  get count(): number { return this.stamps.size - this.archive.length }
  get archive() { return LEGACY_STAMPS.filter(s => this.stamps.has(s.placeId)) }
  get progress(): number { return this.completed === 10 ? 10 : this.consecutive ?? 0 }
  get firstService(): boolean { return this.completed >= 3 }
  get latestMilestone(): number { return this.earned }
  get bestMilestone(): number { return this.completed }
  get nextTarget(): Milestone | undefined { return MILESTONES.find(n => n > this.completed) }
  get sessionOnly(): boolean { return this.unsaved }

  best(id: string): Medal | undefined {
    return this.stamps.get(id)
  }

  /** A jump, a skipped station or a benchmark breaks the run, never the collection. */
  interrupt(): void {
    this.consecutive = null
    this.earned = 0
  }

  /** Called on a real, graded stop. The flags describe this stop, not the whole career. */
  record(index: number, grade: StopResult['grade']): { improved: boolean; firstService: boolean } {
    const station = STATIONS[index]
    if (!station || !Number.isInteger(index) || !isMedal(grade)) {
      this.interrupt()
      return { improved: false, firstService: false }
    }

    // Another tab can have earned a better stamp since this page was opened.
    this.mergeSaved()
    const improved = this.upgrade(station.placeId, grade)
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
    if (improved || this.earned || this.unsaved) {
      this.unsaved = !writePref(PASSPORT_KEY, JSON.stringify({
        stamps: Object.fromEntries(this.stamps),
        firstService: this.firstService,
        milestone: this.completed,
      }))
    }
    return { improved, firstService: this.earned === 3 }
  }

  private upgrade(id: string, medal: Medal): boolean {
    const old = this.stamps.get(id)
    if (old && RANK[old] >= RANK[medal]) return false
    this.stamps.set(id, medal)
    return true
  }

  private mergeSaved(): void {
    const raw = readPref(PASSPORT_KEY)
    if (!raw) return
    let book: { stamps?: Record<string, unknown>; firstService?: unknown; milestone?: unknown } | null
    try { book = JSON.parse(raw) } catch { return }
    if (!book?.stamps || typeof book.stamps !== 'object' || Array.isArray(book.stamps)) return
    const stamps = book.stamps
    for (const { placeId } of ALL_STAMPS) {
      const grade = stamps[placeId]
      if (isMedal(grade)) this.upgrade(placeId, grade)
    }
    // Older books only had firstService. All stamps for an award must be
    // present in the same save and belong to one complete route prefix.
    if (book.firstService !== true) return
    const target = book.milestone === undefined ? 3 : book.milestone
    if (target !== 3 && target !== 5 && target !== 10) return
    for (const n of MILESTONES) {
      if (n > target) break
      const verified = SAVED_ROUTES.some(route => route.slice(0, n).every(id => isMedal(stamps[id])))
      if (!verified) break
      if (n > this.completed) this.completed = n
    }
  }
}

export const passport = new Passport()
