import { shortestLoopDelta } from './renderInterp.ts'
import { STATIONS } from '../data/stations.ts'

/** In world units relative to the arriving train's marker. Shared by the
 * planting plan, the clearance pass and the ambience, also across lap zero. */
export const QUIET_JOURNEY = { start: -340, end: -85, inn: -202, inner: 7, outer: 55 } as const
export type JourneyKind = 'bamboo' | 'forest-inn'
// The same interface is provided by both the full Track and the smaller
// survey used for choosing building plots.
interface JourneyTrack {
  getLength(): number
  markerFor(index: number): { tFraction: number }
}
interface Reach {
  kind: JourneyKind
  origin: number
  start: number
  end: number
}

const reaches = new WeakMap<JourneyTrack, Reach[]>()

function quietReaches(track: JourneyTrack): readonly Reach[] {
  let list = reaches.get(track)
  if (list) return list
  const length = track.getLength()
  list = []
  for (const [index, { id }] of STATIONS.entries()) {
    if (id !== 'bamboo' && id !== 'forest-inn') continue
    const origin = track.markerFor(index).tFraction
    // Deliberately keep start < end. A reach at stop zero has negative t.
    list.push({ kind: id, origin, start: origin + QUIET_JOURNEY.start / length, end: origin + QUIET_JOURNEY.end / length })
  }
  reaches.set(track, list)
  return list
}

export function quietJourneyAt(track: JourneyTrack, stationIndex: number) {
  const marker = STATIONS[stationIndex]
  return marker && quietReaches(track).find(r => r.kind === marker.id)
}

/** Called for thousands of lots. No placement samples or allocations after
 * the first visit. Signed lateral offsets are accepted on either side. */
export function quietJourneyReserved(track: JourneyTrack, t: number, lateral: number, radius = 0): boolean {
  return reserved(track, t, lateral, radius, QUIET_JOURNEY.outer, QUIET_JOURNEY.end)
}

/** A tall block beside the station projects back into the approach, above
 * the treetops. Keep low houses at the station and open up the sky. */
export function quietJourneyBackdrop(track: JourneyTrack, t: number, lateral: number, radius: number): boolean {
  return reserved(track, t, lateral, radius, 105, 0)
}

function reserved(track: JourneyTrack, t: number, lateral: number, radius: number, outer: number, end: number): boolean {
  const d = Math.abs(lateral)
  if (d + radius < QUIET_JOURNEY.inner || d - radius > outer) return false
  const strips = quietReaches(track)
  // At the inside of a bend a metre along the rail is a little shorter
  // along the back of a plot. Leave some room for its outermost corner.
  const pad = 1.2 * radius + 1e-6
  for (let i = 0; i < strips.length; i++) {
    const s = shortestLoopDelta(strips[i].origin, t) * track.getLength()
    if (s >= QUIET_JOURNEY.start - pad && s <= end + pad) return true
  }
  return false
}
