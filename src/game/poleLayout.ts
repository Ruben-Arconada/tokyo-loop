// ————————————————————————————————————————————————————————————————
// Where the two pole lines stand, as plain numbers.
//
// The catenary masts (Game.buildCatenary) and the street utility poles
// (Scenery.buildUtilityPoles) are each planted at a fixed lateral offset all
// the way round the ring, and neither builder ever asked whether a platform
// was in the way. A reviewer measured the result against the built world:
// masts through the slab and canopy of the right-door stations, utility poles
// through the left-door ones.
//
// The decision of WHERE each pole goes lives here, apart from the builders,
// for one reason: a test can only confirm the fault — and later confirm the
// fix — if it measures the same line the game builds. A replica of the
// arithmetic in a test file would keep passing long after the builders moved.
// So both builders read their placements from this module, and so does
// test/platformClearance.test.ts.
//
// No three and no DOM: the test imports this next to the real Track.
//
// RC2 (WP-P) moves the poles that were in the way — and only those. Each line
// is first laid exactly as it always was (same count, same `t`, same offsets,
// bit for bit), and then the instances whose foot falls inside a platform
// footprint are relocated: a catenary mast crosses to the other side of the
// track for the length of a right-door platform, and a utility pole steps
// back behind a left-door platform, the way the line already jogs round the
// open cutting. Neither line draws from a worldStream, so moving a pole cannot
// reshuffle anything else; `?poles=legacy` lays them as 0.2.3 did.
// ————————————————————————————————————————————————————————————————

import { PLATFORM_GEOM } from './platformGeom.ts'
import { STATIONS } from '../data/stations.ts'
import { ART021_STATIONS } from './art021Contract.ts'
import { ART023_STATIONS } from './art023Contract.ts'

/** The slice of Track the placement needs — structural, so this file stays free of three. */
export interface PoleTrack {
  getLength(): number
  trenchDepthAt(t: number): number
}

/** What the footprint check needs on top of that. Track satisfies both. */
export interface PoleFrameTrack extends PoleTrack {
  pointAt(t: number): { x: number; y: number; z: number }
  tangentAt(t: number): { x: number; y: number; z: number }
}

export interface PolePlacement {
  /** Loop fraction of the pole's foot. */
  t: number
  /**
   * Signed lateral distance from the centreline along the builders' own
   * `normal = (-tangent.z, 0, tangent.x)`, which points to the driver's RIGHT.
   * Positive = right of the train, negative = left.
   */
  offset: number
  /** No above-ground span. Contact wire in the tunnel is carried by the lining. */
  buried: boolean
  /**
   * Moved off a platform by the clearance pass. A relocated foot no longer
   * stands where the line's old height rule assumed (the track's own Y), so
   * the builders plant it on `groundHeightAt` instead; the instances that
   * never moved keep their 0.2.3 matrices to the bit.
   */
  relocated?: boolean
  /** Relocated, but every candidate spot was occupied: stands on the first one anyway. */
  blocked?: boolean
}

/** Catenary masts: one every 42 units on the driver's right, 5.6 out. */
export const CATENARY_MASTS = {
  spacing: 42,
  minCount: 8,
  offset: 5.6,
  /** Trench depth past which the mast would stab through the tunnel ceiling. */
  buryDepth: 1,
} as const

/** If every route behind a block is occupied, take the street cables
 * underground between the two unobstructed poles. Also leave the forest
 * clear. Retain the indices so neither adjacent span bridges the gap. */
export function streetCableRoute(plan: PolePlacement[], underground: (t: number) => boolean) {
  for (const pole of plan) {
    if (pole.blocked || underground(pole.t)) pole.buried = true
  }
  return plan
}

/** Street utility poles: one every 58 units on the driver's left, 9 out — and 32 out around the open cutting. */
export const UTILITY_POLES = {
  spacing: 58,
  offset: -9,
  cutOffset: -32,
  /** Trench depth past which the ground plane has a hole and a pole at -9 would float over it. */
  cutDepth: 0.25,
  /**
   * How far behind a left-door platform's far edge (PLATFORM_GEOM.outer) a
   * displaced pole stands: at 18 its 2.2-unit crossarms reach in to 16.9,
   * clear of the canopy's 15.5. Not 17 (tracksideClearance's keep-out):
   * Tokyo, Nagoya and Chūkagai sit on curves, the poles follow the track
   * while the platform is a straight box, and a straight wire between two
   * poles 17 out bowed to 16.5 at the canopy's end — the margin, exactly.
   * At 18 the closest wire passes 16.96 out.
   */
  behind: 4,
  /**
   * The same behind an authored station (0.2.1 Susukino / Nishiki, 0.2.3
   * Nara): their waiting rooms and entrance halls stand behind the slab out
   * to 22.6 (PLATFORM_CLEAR_SIDE_AUTHORED's reason), so the pole goes to 24
   * and its arms (±1.1) stay out of the hall.
   */
  behindAuthored: 10,
  /**
   * When something already stands where a displaced pole would go (see
   * `OccupiedQuery`), it steps a further 1.5 out, up to 16 times (18 → 42),
   * past the deepest house yard of the 16.5–32.5 rows.
   */
  dodgeStep: 1.5,
  dodgeSteps: 16,
  /** The shaft's radius plus air. */
  shaftReach: 0.35,
  /** Half the crossarm (2.2) plus air: the ground a pole's head covers. */
  armReach: 1.3,
  /** Lowest arm, above the track height at the pole (arms at 7.2 and 7.9 over a foot 0.58 under). */
  armLow: 6.8,
  /** A wire's own clearance from what it passes over. */
  wireReach: 0.4,
  /** Lowest point of the lower wire above the track height: top 7.85 − 0.65 − 0.9 of sag, less air. */
  wireLow: 6.0,
} as const

/**
 * The clearances the pole lines are held to — what the test asserts and what
 * the builders enforce at load.
 */
export const POLE_CLEARANCE = {
  /** Air around a platform footprint, all four sides — the acta's "±1 u". */
  margin: 1,
  /**
   * Nothing of a pole line may stand closer than this to the track
   * centreline: the train's half width plus margin, the gauge Haruto set for
   * the station kit (|x| < 2.2 belongs to the train).
   */
  gauge: 2.2,
  /**
   * The canopy over a slab reaches past it: 2 units over the track side
   * (City's ROOF_INNER = inner − 2), 1.5 past the far edge (ROOF_OUTER) and
   * 1 past each end. A utility wire's lowest point (≈6.3 at mid-span) is
   * below the canopy top, so no wire may cross this plan at all — and the
   * plan is taken from the centreline out, so no wire may reach the rails.
   */
  canopyBack: 1.5,
  canopyEnd: 1,
  /**
   * How far down into the ground a relocated foot sinks below
   * `groundHeightAt`. On a platform's crown (ground = track − 0.48) this is
   * exactly the old foot of track − 0.58.
   */
  footSink: 0.1,
} as const

/**
 * The catenary line. `t = i / count` and the comparisons are written exactly
 * as the builder had them: this is a relocation, and the instance matrices
 * (which the world fingerprint digests) must not move by a bit.
 */
export function catenaryMasts(track: PoleFrameTrack, stops: readonly PlatformStop[] = [], shells?: ShellQuery): PolePlacement[] {
  const count = Math.max(CATENARY_MASTS.minCount, Math.floor(track.getLength() / CATENARY_MASTS.spacing))
  const out: PolePlacement[] = []
  for (let i = 0; i < count; i++) {
    const t = i / count
    out.push({ t, offset: CATENARY_MASTS.offset, buried: track.trenchDepthAt(t) > CATENARY_MASTS.buryDepth })
  }
  // A mast standing in a (right-door) platform crosses to the far side of the
  // track for the length of that platform: same `t`, mirrored offset, its arm
  // reaching in from the left. The contact wire runs on the centreline
  // (CatenaryCurve) and sags between `i / count`, so it does not notice which
  // side holds it up — not one wire vertex moves.
  if (stops.length > 0) {
    for (const hit of polesInsidePlatforms(track, out, stops, PLATFORM_GEOM, POLE_CLEARANCE.margin)) {
      const mast = out[hit.pole]
      if (mast.relocated) continue
      out[hit.pole] = { ...mast, offset: -mast.offset, relocated: true }
    }
  }
  // The same move for a mast that a station SHELL reaches past the slab: a
  // right-door station's vignette (relay hut, staff steps, a pipe rack) runs
  // along the track on the masts' side up to ~30 units past the platform end.
  // Shells only ever stand on their platform's side (the kit's x ≥ 2.3), so
  // the far side is open — `blocked` records the case where it is not, and
  // the report counts it.
  if (shells) {
    for (let i = 0; i < out.length; i++) {
      const mast = out[i]
      if (mast.buried || !mastHitsShell(track, mast, shells)) continue
      const across = { ...mast, offset: -mast.offset, relocated: true }
      out[i] = mastHitsShell(track, across, shells) ? { ...mast, blocked: true } : across
    }
  }
  return out
}

/**
 * The station shells as the pole lines see them — structural, so this file
 * stays free of the recorder (stationShells.ts implements it): the first
 * shell box a disc at world (x, z) touches among those reaching above
 * `minTop` and starting below `maxBottom`.
 */
export interface ShellQuery {
  hit(x: number, z: number, radius: number, minTop?: number, maxBottom?: number): { station: string; index: number } | null
}

/** What the pole lines keep from a station shell (the acta for package A). */
export const SHELL_POLES = {
  /** No shaft within 0.6 u of a shell: the catenary shaft's radius (0.16) plus that. */
  mastShaft: 0.76,
  /** Mast shaft top over the track height (the arm is at +7). */
  mastTop: 7.1,
  /** The mast arm: a 0.1 bar, sampled every half unit, with this much air round it. */
  mastArm: 0.35,
  /**
   * Added to every radius the utility line already asks with (shaft 0.35,
   * arms 1.3, wire 0.4 — see UTILITY_POLES): 0.35 + 0.41 = the shaft's 0.16
   * plus the 0.6 the acta asks for.
   */
  utilityPad: 0.41,
  /** A wire must pass this far above the top of a shell box it crosses. */
  wireAbove: 0.5,
} as const

function mastHitsShell(track: PoleFrameTrack, mast: PolePlacement, shells: ShellQuery): boolean {
  const f = poleFootXZ(track, mast)
  const y = track.pointAt(mast.t).y
  if (shells.hit(f.x, f.z, SHELL_POLES.mastShaft, -Infinity, y + SHELL_POLES.mastTop)) return true
  // The arm reaches 4.6 in towards the wire, at the mast's top.
  const tan = track.tangentAt(mast.t)
  const tn = Math.hypot(tan.x, tan.z) || 1
  const inward = -Math.sign(mast.offset)
  const nx = (-tan.z / tn) * inward
  const nz = (tan.x / tn) * inward
  for (let d = 0; d <= 4.6; d += 0.5) {
    if (shells.hit(f.x + nx * d, f.z + nz * d, SHELL_POLES.mastArm, y + 6.85, y + 7.15)) return true
  }
  return false
}

/** The utility line's own occupancy questions, asked of the shells: shaft, arms and wire, each with the shell's air added. */
export function shellOccupancy(shells: ShellQuery): OccupiedQuery {
  return (x, z, radius, minTop) => shells.hit(x, z, radius + SHELL_POLES.utilityPad, minTop - SHELL_POLES.wireAbove) !== null
}

/** The utility line. Same contract as above: identical arithmetic, new address. */
export function utilityPoles(
  track: PoleFrameTrack,
  stops: readonly PlatformStop[] = [],
  occupied?: OccupiedQuery,
  shells?: ShellQuery,
): PolePlacement[] {
  const count = Math.floor(track.getLength() / UTILITY_POLES.spacing)
  const out: PolePlacement[] = []
  for (let i = 0; i < count; i++) {
    const t = i / count
    const inCut = track.trenchDepthAt(t) > UTILITY_POLES.cutDepth
    out.push({ t, offset: inCut ? UTILITY_POLES.cutOffset : UTILITY_POLES.offset, buried: false })
  }
  // With no platforms AND no shells there is nothing to clear. A shell alone
  // still is: returning here whenever `stops` was empty silently skipped the
  // shell steps below for any caller that asked about shells only.
  if (stops.length === 0 && !shells) return out

  // 1. A pole inside a (left-door) platform steps back behind it, on the same
  //    side: the street the line serves runs behind the station, and the
  //    wires must never cross the track to dodge it.
  const behindOf = (stop: PlatformStop) =>
    (stop.doorSide === 'left' ? -1 : 1) * (PLATFORM_GEOM.outer + (stop.authored ? UTILITY_POLES.behindAuthored : UTILITY_POLES.behind))
  const stopById = new Map(stops.map((s) => [s.id, s]))
  for (const hit of polesInsidePlatforms(track, out, stops, PLATFORM_GEOM, POLE_CLEARANCE.margin)) {
    out[hit.pole] = { ...out[hit.pole], offset: behindOf(stopById.get(hit.station)!), relocated: true }
  }
  // 1b. The station SHELLS stand further back than the slab: a kit building
  //     reaches x 21–24.5, so a pole stepped to `outer + 4` (18) stands in
  //     it, and a vignette past the platform end can catch a pole the slab
  //     never did. Every pole (or its arms) inside a shell is displaced the
  //     same way — behind the station on its own side — and step 3 walks it
  //     out past the shell, which is in its occupancy from here on.
  const shellOcc = shells ? shellOccupancy(shells) : undefined
  const away = (pole: PolePlacement) => {
    const sign = Math.sign(pole.offset) || -1
    return { ...pole, offset: sign * Math.max(Math.abs(pole.offset), PLATFORM_GEOM.outer + UTILITY_POLES.behind), relocated: true }
  }
  if (shellOcc) {
    for (let i = 0; i < out.length; i++) {
      if (!out[i].relocated && footOccupied(track, out[i], shellOcc)) out[i] = away(out[i])
    }
  }
  // 2. The wires hang straight from top to top. A span from a displaced pole
  //    back to an untouched one at -9 cuts diagonally across the end of the
  //    canopy, low enough to pass through its roof — so the untouched end
  //    steps back too. That end stands beyond the platform (spans are 58
  //    long, the canopy 72), so the diagonal it now carries runs clear of the
  //    station. Repeated until nothing moves; in practice one round.
  //    A span through a shell (a wire under a station building's eaves, over
  //    a vignette's pipe rack) displaces its untouched ends the same way.
  for (let round = 0; round < 4; round++) {
    const spans = wireSpansOverPlatforms(track, out, stops)
    const shellSpans = shellOcc ? spansThrough(track, out, shellOcc) : []
    if (spans.length === 0 && shellSpans.every(([a, b]) => out[a].relocated && out[b].relocated)) break
    for (const span of spans) {
      const behind = behindOf(stopById.get(span.station)!)
      for (const end of [span.from, span.to]) {
        if (out[end].relocated) continue
        out[end] = { ...out[end], offset: behind, relocated: true }
      }
    }
    for (const [a, b] of shellSpans) {
      for (const end of [a, b]) if (!out[end].relocated) out[end] = away(out[end])
    }
  }
  // 3. Behind a platform is where the town starts: the house rows deal from
  //    16.5 out and the trees stand where they fell, all seeded before this
  //    line is laid. A displaced pole planted in a living room is the same
  //    bug one row further back, so when the builder can say what already
  //    stands there, each displaced pole walks further out until its shaft
  //    stands on open ground and its arms and its wire back to the previous
  //    pole pass over whatever is there (a wire over a low roof is a Tokyo
  //    street; a wire through a roof is not).
  //    The run is walked in ring order so "the previous pole" is final.
  //    The shells are part of "what stands there" — the builder's scatter
  //    query does not see them (they are built after this line), so they are
  //    asked separately and either answer occupies the ground.
  const ask: OccupiedQuery | undefined =
    occupied && shellOcc ? (x, z, r, top) => shellOcc(x, z, r, top) || occupied(x, z, r, top) : (occupied ?? shellOcc)
  if (ask) {
    const n = out.length
    // Runs of consecutive displaced poles, each bounded by two that stay.
    // (A ring that is ALL displaced cannot happen: 47 of 218 at most.)
    const runs: number[][] = []
    for (let i = 0; i < n; i++) {
      if (!out[i].relocated || out[(i - 1 + n) % n].relocated) continue
      const run: number[] = []
      for (let k = i; out[k % n].relocated && run.length < n; k++) run.push(k % n)
      runs.push(run)
    }
    for (const run of runs) placeRun(track, out, run, ask)
  }
  return out
}

/**
 * Picks an offset for every pole of a displaced run so that each shaft stands
 * on open ground and every wire of the run — including the two that tie it
 * back to the poles that stayed — passes clear. A small depth-first search
 * (runs are 1–4 poles, 13 candidates each, and almost every candidate is free),
 * with a node budget; the poles of a run that finds no solution keep their
 * first candidate and are marked `blocked` for the load-time report.
 */
function placeRun(track: PoleFrameTrack, out: PolePlacement[], run: readonly number[], occupied: OccupiedQuery) {
  const n = out.length
  const before = out[(run[0] - 1 + n) % n]
  const after = out[(run[run.length - 1] + 1) % n]
  const candidates = run.map((i) => {
    const sign = Math.sign(out[i].offset)
    const base = Math.abs(out[i].offset)
    const list: PolePlacement[] = []
    for (let step = 0; step <= UTILITY_POLES.dodgeSteps; step++) {
      const c = { ...out[i], offset: sign * (base + step * UTILITY_POLES.dodgeStep) }
      if (!footOccupied(track, c, occupied)) list.push(c)
    }
    return list
  })
  const chosen: PolePlacement[] = []
  // A suffix depends only on the previous pole. Cache dead ends instead
  // of walking the same yard again for every combination in the prefix.
  const dead = new Set<PolePlacement>()
  let budget = 4000
  const search = (k: number, prev: PolePlacement): boolean => {
    if (k === run.length) return !spanOccupied(track, prev, after, occupied)
    for (const c of candidates[k]) {
      if (dead.has(c)) continue
      if (--budget < 0) return false
      if (spanOccupied(track, prev, c, occupied)) continue
      chosen[k] = c
      if (search(k + 1, c)) return true
      dead.add(c)
    }
    return false
  }
  if (search(0, before)) {
    run.forEach((i, k) => (out[i] = chosen[k]))
  } else {
    run.forEach((i) => (out[i] = { ...out[i], blocked: true }))
  }
}

/**
 * "Does something already stand here, reaching above `minTop`?" — asked by
 * the utility line about a world-space disc (XZ) and a world height. Supplied
 * by the builder, which can see what the earlier scatter planted; the pure
 * layout cannot. `-Infinity` asks about anything at all.
 */
export type OccupiedQuery = (x: number, z: number, radius: number, minTop: number) => boolean

/** World XZ of a placement's foot, exactly as the builders compute it. */
export function poleFootXZ(track: PoleFrameTrack, pole: PolePlacement): { x: number; z: number } {
  const p = track.pointAt(pole.t)
  const tan = track.tangentAt(pole.t)
  const tn = Math.hypot(tan.x, tan.z) || 1
  return { x: p.x + (-tan.z / tn) * pole.offset, z: p.z + (tan.x / tn) * pole.offset }
}

function footOccupied(track: PoleFrameTrack, pole: PolePlacement, occupied: OccupiedQuery): boolean {
  const f = poleFootXZ(track, pole)
  const y = track.pointAt(pole.t).y
  // The shaft: nothing at all may stand there, not even a garden fence.
  if (occupied(f.x, f.z, UTILITY_POLES.shaftReach, -Infinity)) return true
  // The crossarms reach 1.1 either side, ~7.2 up; the disc covers them in any heading.
  return occupied(f.x, f.z, UTILITY_POLES.armReach, y + UTILITY_POLES.armLow)
}

function spanOccupied(track: PoleFrameTrack, a: PolePlacement, b: PolePlacement, occupied: OccupiedQuery): boolean {
  const pa = poleFootXZ(track, a)
  const pb = poleFootXZ(track, b)
  const d = Math.hypot(pb.x - pa.x, pb.z - pa.z)
  // Skip the last couple of units at each end: that ground is the poles' own.
  const steps = Math.max(1, Math.ceil(d))
  const ya = track.pointAt(a.t).y
  const yb = track.pointAt(b.t).y
  for (let k = 2; k <= steps - 2; k++) {
    const f = k / steps
    const low = ya + (yb - ya) * f + UTILITY_POLES.wireLow
    if (occupied(pa.x + (pb.x - pa.x) * f, pa.z + (pb.z - pa.z) * f, UTILITY_POLES.wireReach, low)) return true
  }
  return false
}

/** Every utility span (i → i + 1, wrapping) the query says something stands in. */
function spansThrough(track: PoleFrameTrack, poles: readonly PolePlacement[], occupied: OccupiedQuery): [number, number][] {
  const out: [number, number][] = []
  const n = poles.length
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    if (poles[i].buried || poles[j].buried) continue
    if (spanOccupied(track, poles[i], poles[j], occupied)) out.push([i, j])
  }
  return out
}

/** How the pole lines sit against the shells: what the test asserts and the load-time report carries. */
export interface ShellPoleReport {
  /** Standing poles (shaft or arms) inside a shell box plus its air. */
  poles: number
  /** Utility wire spans through a shell box below its top + 0.5 (always 0 for the catenary). */
  spans: number
}

export function shellPoleReport(line: 'catenary' | 'utility', track: PoleFrameTrack, poles: readonly PolePlacement[], shells: ShellQuery): ShellPoleReport {
  if (line === 'catenary') {
    return { poles: poles.filter((m) => !m.buried && mastHitsShell(track, m, shells)).length, spans: 0 }
  }
  const occ = shellOccupancy(shells)
  return {
    poles: poles.filter((p) => !p.buried && footOccupied(track, p, occ)).length,
    spans: spansThrough(track, poles, occ).length,
  }
}

/** The rectangle a platform occupies, in the units of PLATFORM_GEOM. */
export interface PlatformFootprint {
  inner: number
  outer: number
  len: number
}

/** A station as the footprint check sees it. */
export interface PlatformStop {
  id: string
  /** Loop fraction of the station marker. */
  t: number
  doorSide: 'left' | 'right'
  /** An authored station (ArtPass021/023), whose buildings stand deeper behind the slab. */
  authored?: boolean
}

/**
 * The thirty stations as the clearance pass sees them, from the same markers
 * City plants its platforms on.
 */
export function platformStops(track: { markerFor(stationIndex: number): { tFraction: number } }): PlatformStop[] {
  const authored = new Set<number>([...ART021_STATIONS, ...ART023_STATIONS])
  return STATIONS.map((s, i) => ({ id: s.id, t: track.markerFor(i).tFraction, doorSide: s.doorSide, authored: authored.has(i) }))
}

export interface PoleHit {
  /** Index into the placements that were checked. */
  pole: number
  station: string
  /** Lateral distance from the centreline measured TOWARDS the platform, in station-local units. */
  lateral: number
  /** Position along the platform, 0 at the marker, positive in the direction of travel. */
  along: number
}

/**
 * A pole's foot in a station's own frame — the one City builds the platform
 * in: `group.lookAt(point + tangent)` puts local +Z along the direction of
 * travel and local +X = up × forward, which is the driver's LEFT.
 *
 * Horizontal only. The frame tilts with the grade and a pole stands plumb, but
 * every station sits where the grade is a fraction of a degree, and what is
 * being asked is whether a post comes up through the slab, not where on its
 * height it does.
 */
export function poleInStationFrame(track: PoleFrameTrack, pole: PolePlacement, stationT: number): { x: number; z: number } {
  // The pole, placed exactly as the builders place it.
  const p = track.pointAt(pole.t)
  const pt = track.tangentAt(pole.t)
  const pn = Math.hypot(pt.x, pt.z) || 1
  const wx = p.x + (-pt.z / pn) * pole.offset
  const wz = p.z + (pt.x / pn) * pole.offset
  // The station frame.
  const o = track.pointAt(stationT)
  const f = track.tangentAt(stationT)
  const fn = Math.hypot(f.x, f.z) || 1
  const dx = wx - o.x
  const dz = wz - o.z
  return {
    // +X = (f.z, 0, -f.x): the driver's left.
    x: (dx * f.z - dz * f.x) / fn,
    z: (dx * f.x + dz * f.z) / fn,
  }
}

/**
 * Every pole standing inside a platform's footprint, grown by `margin` on all
 * four sides — a post flush against the slab edge is as wrong as one through
 * the middle of it, and the canopy overhangs the slab by more than that anyway.
 *
 * Buried masts are skipped: they are 500 units underground by construction.
 */
export function polesInsidePlatforms(
  track: PoleFrameTrack,
  poles: readonly PolePlacement[],
  stops: readonly PlatformStop[],
  footprint: PlatformFootprint,
  margin = 1,
): PoleHit[] {
  const hits: PoleHit[] = []
  const len = track.getLength()
  // Nothing further along the ring than this can reach a platform, however
  // the track bends between the two points. Saves 30 × 500 frame solves.
  const reach = footprint.len / 2 + footprint.outer + margin + Math.abs(CATENARY_MASTS.offset) + Math.abs(UTILITY_POLES.cutOffset)
  for (let i = 0; i < poles.length; i++) {
    const pole = poles[i]
    if (pole.buried) continue
    for (const stop of stops) {
      let d = pole.t - stop.t
      d -= Math.round(d)
      if (Math.abs(d) * len > reach) continue
      const local = poleInStationFrame(track, pole, stop.t)
      // 'left' platforms occupy +X, 'right' ones -X.
      const lateral = (stop.doorSide === 'left' ? 1 : -1) * local.x
      if (lateral < footprint.inner - margin || lateral > footprint.outer + margin) continue
      if (Math.abs(local.z) > footprint.len / 2 + margin) continue
      hits.push({ pole: i, station: stop.id, lateral, along: local.z })
    }
  }
  return hits
}

/** A utility wire span (pole `from` to pole `to = from + 1`, wrapping) that crosses a canopy. */
export interface SpanHit {
  from: number
  to: number
  station: string
}

/**
 * Every wire span whose plan crosses a platform's canopy, grown by the
 * margin. The canopy is wider than the slab (see POLE_CLEARANCE) and the
 * wires sag below its roof line, so the canopy plan is what a wire must keep
 * out of — from the centreline out, which also rules out a span reaching
 * over the rails.
 *
 * Straight lines in plan: the builder lerps each wire between the two pole
 * tops in world space, and the station frame is a rigid motion of it.
 */
export function wireSpansOverPlatforms(
  track: PoleFrameTrack,
  poles: readonly PolePlacement[],
  stops: readonly PlatformStop[],
  footprint: PlatformFootprint = PLATFORM_GEOM,
  margin: number = POLE_CLEARANCE.margin,
): SpanHit[] {
  const hits: SpanHit[] = []
  const n = poles.length
  if (n < 2) return hits
  const len = track.getLength()
  const xMax = footprint.outer + POLE_CLEARANCE.canopyBack + margin
  const zMax = footprint.len / 2 + POLE_CLEARANCE.canopyEnd + margin
  // A span is at most a pole spacing long, plus the lateral jog.
  const reach = zMax + UTILITY_POLES.spacing + Math.abs(UTILITY_POLES.cutOffset)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const a = poles[i]
    const b = poles[j]
    if (a.buried || b.buried) continue
    for (const stop of stops) {
      let da = a.t - stop.t
      da -= Math.round(da)
      let db = b.t - stop.t
      db -= Math.round(db)
      if (Math.abs(da) * len > reach && Math.abs(db) * len > reach) continue
      const sign = stop.doorSide === 'left' ? 1 : -1
      const pa = poleInStationFrame(track, a, stop.t)
      const pb = poleInStationFrame(track, b, stop.t)
      if (segmentHitsRect(sign * pa.x, pa.z, sign * pb.x, pb.z, 0, xMax, -zMax, zMax)) {
        hits.push({ from: i, to: j, station: stop.id })
      }
    }
  }
  return hits
}

/** Liang–Barsky: does the segment (x0,z0)→(x1,z1) touch the rectangle? */
function segmentHitsRect(x0: number, z0: number, x1: number, z1: number, xMin: number, xMax: number, zMin: number, zMax: number): boolean {
  const p = [x0 - x1, x1 - x0, z0 - z1, z1 - z0]
  const q = [x0 - xMin, xMax - x0, z0 - zMin, zMax - z0]
  let u0 = 0
  let u1 = 1
  for (let k = 0; k < 4; k++) {
    if (p[k] === 0) {
      if (q[k] < 0) return false
      continue
    }
    const r = q[k] / p[k]
    if (p[k] < 0) {
      if (r > u1) return false
      if (r > u0) u0 = r
    } else {
      if (r < u0) return false
      if (r < u1) u1 = r
    }
  }
  return u0 <= u1
}

/** What the load-time clearance check found, for `enforcePoleClearance`. */
export interface PoleClearanceReport {
  line: 'catenary' | 'utility'
  /** Poles standing inside a platform footprint ± margin. */
  inside: number
  /** Utility wire spans crossing a canopy plan (0 for the catenary, whose wire follows the track). */
  spans: number
  /** Standing poles closer than the gauge to the track centreline. */
  inGauge: number
  /** How many instances the pass relocated — the size of the hash change. */
  relocated: number
  /** Relocated poles that found no open ground within reach (not a violation: reported). */
  blocked: number
  /** Poles (shaft or arms) inside a station shell plus its air; 0 when no shells were asked about. */
  inShell: number
  /** Utility wire spans through a station shell below its top + 0.5. */
  spansInShell: number
}

export function poleClearanceReport(
  line: 'catenary' | 'utility',
  track: PoleFrameTrack,
  poles: readonly PolePlacement[],
  stops: readonly PlatformStop[],
  shells?: ShellQuery,
): PoleClearanceReport {
  const shell = shells ? shellPoleReport(line, track, poles, shells) : { poles: 0, spans: 0 }
  return {
    line,
    inside: polesInsidePlatforms(track, poles, stops, PLATFORM_GEOM, POLE_CLEARANCE.margin).length,
    spans: line === 'utility' ? wireSpansOverPlatforms(track, poles, stops).length : 0,
    inGauge: poles.filter((p) => !p.buried && Math.abs(p.offset) < POLE_CLEARANCE.gauge).length,
    relocated: poles.filter((p) => p.relocated).length,
    blocked: poles.filter((p) => p.blocked).length,
    inShell: shell.poles,
    spansInShell: shell.spans,
  }
}

export function assertPoleClearance(report: PoleClearanceReport) {
  if (report.inside > 0) throw new Error(`poleLayout(${report.line}): ${report.inside} postes dentro de la huella de un andén ±${POLE_CLEARANCE.margin} u`)
  if (report.spans > 0) throw new Error(`poleLayout(${report.line}): ${report.spans} vanos de hilo cruzan la marquesina de un andén`)
  if (report.inGauge > 0) throw new Error(`poleLayout(${report.line}): ${report.inGauge} postes a menos de ${POLE_CLEARANCE.gauge} u del eje de la vía`)
  if (report.inShell > 0) throw new Error(`poleLayout(${report.line}): ${report.inShell} postes dentro de la carcasa de una estación (+0,6 u)`)
  if (report.spansInShell > 0) throw new Error(`poleLayout(${report.line}): ${report.spansInShell} vanos de hilo atraviesan la carcasa de una estación`)
}

/** Same shape as the art contracts: dev throws, production reports and keeps going. */
export function enforcePoleClearance(
  report: PoleClearanceReport,
  crashOnViolation: boolean,
  reportViolation: (message: string) => void = console.error,
): boolean {
  try {
    assertPoleClearance(report)
    return true
  } catch (error) {
    if (crashOnViolation) throw error
    reportViolation(error instanceof Error ? error.message : String(error))
    return false
  }
}
