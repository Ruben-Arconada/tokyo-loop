import { STATIONS } from '../data/stations.ts'

/**
 * Ground beside the track that is already spoken for, so the procedural
 * scatter (house rows, pylon signs) can be asked "may I stand here?" before
 * it plants anything.
 *
 * Pure numbers and predicates — no three, no world — so the native test
 * runner covers them. Everything is expressed the way the scatter itself
 * thinks: a stretch between two stations, a fraction along it, a side, and a
 * lateral offset from the rail.
 *
 * ── Why this exists ─────────────────────────────────────────────────────────
 * The authored art passes (0.2.1 Susukino, 0.2.3 Nara) build their own edge
 * of town right beside the rails. City moved its tower blocks back for them;
 * the house rows never heard about it and kept dealing houses into the same
 * 16–33 unit band. With the default seed a whole stone lantern stood inside a
 * living room, a cedar grew through a roof, and three houses sat embedded in
 * authored tower blocks.
 */

/**
 * One band of authored geometry, as a rectangle in (fraction of a stretch,
 * lateral offset) on one or both sides of the track.
 */
export interface AuthoredRow {
  /** Index of the station the stretch DEPARTS from — the `s` of the scatter loops. */
  segment: number
  /** First and last object CENTRE along the stretch, as fractions of it. */
  from: number
  to: number
  /** How far an object of the row reaches past its centre along the track, world units. */
  reach: number
  /** +1 the driver's right, −1 the left, 0 both — the sign that multiplies `normal = (−tangent.z, 0, tangent.x)`. */
  side: -1 | 0 | 1
  /** Near and far edge of the band, as offsets from the rail (world units). */
  inner: number
  outer: number
}

const stationIndex = (id: string) => STATIONS.findIndex((s) => s.id === id)
const YOKOHAMA = stationIndex('yokohama')
const NISHIKI = stationIndex('nishiki')
const NARA = stationIndex('nara')
/** The Nara park sits across the rails from Nara's platform — ArtKit's `artStationSide`, in this file's sign. */
const NARA_PARK_SIDE = STATIONS[NARA]?.doorSide === 'left' ? 1 : -1

/**
 * What the authored passes occupy. Each number is the bound of a formula in
 * the builder named beside it, over EVERY seed (the builders jitter with
 * their own streams), not a measurement of the default world — a fix that
 * only held for one seed would be the same bug with a longer fuse.
 *
 * If either builder moves, this table moves with it. They are not derived
 * from one another yet; the numbers were checked against the built world
 * (every authored vertex falls inside its row).
 */
export const AUTHORED_ROWS: readonly AuthoredRow[] = [
  // ArtPass021.buildUrbanEdge — 22 tower blocks on both lanes.
  //   centre: 0.28 + 0.46·((i + 0.5)/22) ± 0.009        → 0.2815 … 0.7385
  //   depth along the track 8…16 plus balcony lips, yawed ±0.09 → reach 9.2
  //   offset 15.8…23.0, width up to 13 × 1.18            → 7.4 … 31.4
  // (the service edge of cabinets and railings at 12.4…13.6 lies inside it)
  { segment: YOKOHAMA, from: 0.2815, to: 0.7385, reach: 9.2, side: 0, inner: 7.4, outer: 31.4 },
  // ArtPass023.buildNaraEdge — four rows, all on the park side.
  //   fence: centres 0.25 + 0.34·((i + 0.5)/7), panels 9.8 long at 16.8/17.5
  { segment: NISHIKI, from: 0.2743, to: 0.5657, reach: 5.0, side: NARA_PARK_SIDE, inner: 16.3, outer: 18.0 },
  //   cedars: centres 0.27 + 0.29·((i + 0.5)/6), crowns 4.3 across at 26…36
  { segment: NISHIKI, from: 0.2942, to: 0.5358, reach: 2.2, side: NARA_PARK_SIDE, inner: 23.8, outer: 38.2 },
  //   stone lanterns: 0.3 + 0.075·i, 1.2 across at 21.5
  { segment: NISHIKI, from: 0.3, to: 0.525, reach: 0.6, side: NARA_PARK_SIDE, inner: 20.9, outer: 22.1 },
  //   deer: 0.32 + 0.095·i, at 23.5/25, head and tail to ±1.35
  { segment: NISHIKI, from: 0.32, to: 0.51, reach: 1.0, side: NARA_PARK_SIDE, inner: 22.1, outer: 26.4 },
]

/** The ground a scattered object would cover, in the scatter's own terms. */
export interface TracksideFootprint {
  segment: number
  /** Length of that stretch in world units — what turns units into fractions. */
  segmentLength: number
  /** Centre, as a fraction of the stretch. */
  fraction: number
  /** Which side of the track it stands on (+1 right, −1 left). */
  side: 1 | -1
  /** How far it extends from its centre toward the departure station, and toward the next one (world units). */
  alongBack: number
  alongAhead: number
  /** Nearest and farthest lateral offset it covers. */
  near: number
  far: number
}

/**
 * True if the footprint overlaps any authored row. Touching counts: two
 * things sharing an edge are already z-fighting.
 */
export function onAuthoredGround(f: TracksideFootprint, rows: readonly AuthoredRow[] = AUTHORED_ROWS): boolean {
  if (!(f.segmentLength > 0)) return false
  const lo = f.fraction - f.alongBack / f.segmentLength
  const hi = f.fraction + f.alongAhead / f.segmentLength
  for (const row of rows) {
    if (row.segment !== f.segment) continue
    if (row.side !== 0 && row.side !== f.side) continue
    const reach = row.reach / f.segmentLength
    if (hi < row.from - reach || lo > row.to + reach) continue
    if (f.far < row.inner || f.near > row.outer) continue
    return true
  }
  return false
}

// ── Platforms ───────────────────────────────────────────────────────────────

/**
 * The platform slab as City publishes it (`PLATFORM_GEOM`). Passed in rather
 * than imported: City is three-bound and this file must stay loadable by the
 * test runner — and the footprint has exactly one home (AGENTS.md, rule 7).
 */
export interface PlatformFootprint {
  /** Far edge of the slab, as an offset from the rail. */
  outer: number
  /** Length of the slab along the track. */
  len: number
}

/**
 * Air a planted prop must leave behind a platform, past the slab's far edge:
 * the canopy overhangs the slab by 1.5 and a pylon sign wants as much again
 * between its banner and the fascia.
 */
export const PLATFORM_CLEAR_SIDE = 3
/** The same past each END of the slab (the canopy runs one unit over it). */
export const PLATFORM_CLEAR_END = 3
/**
 * The authored stations (Susukino, Nishiki, Nara) build a waiting room and an
 * entrance hall BEHIND the slab, out to 22.6 from the rail; their keep-out
 * runs this deep instead.
 */
export const PLATFORM_CLEAR_SIDE_AUTHORED = 9

/**
 * True if something planted `along` units from a station marker (signed,
 * along the track), `offset` from the rail, would stand in that station's
 * platform, under its canopy or against its fascia.
 */
export function insidePlatformKeepOut(along: number, onPlatformSide: boolean, offset: number, platform: PlatformFootprint, authoredStation = false): boolean {
  if (!onPlatformSide) return false
  if (Math.abs(along) >= platform.len / 2 + PLATFORM_CLEAR_END) return false
  return offset < platform.outer + (authoredStation ? PLATFORM_CLEAR_SIDE_AUTHORED : PLATFORM_CLEAR_SIDE)
}
