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
// ————————————————————————————————————————————————————————————————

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
  /** Catenary only: sunk out of sight, because inside the bore the wire hangs from the lining. */
  buried: boolean
}

/** Catenary masts: one every 42 units on the driver's right, 5.6 out. */
export const CATENARY_MASTS = {
  spacing: 42,
  minCount: 8,
  offset: 5.6,
  /** Trench depth past which the mast would stab through the tunnel ceiling. */
  buryDepth: 1,
} as const

/** Street utility poles: one every 58 units on the driver's left, 9 out — and 32 out around the open cutting. */
export const UTILITY_POLES = {
  spacing: 58,
  offset: -9,
  cutOffset: -32,
  /** Trench depth past which the ground plane has a hole and a pole at -9 would float over it. */
  cutDepth: 0.25,
} as const

/**
 * The catenary line. `t = i / count` and the comparisons are written exactly
 * as the builder had them: this is a relocation, and the instance matrices
 * (which the world fingerprint digests) must not move by a bit.
 */
export function catenaryMasts(track: PoleTrack): PolePlacement[] {
  const count = Math.max(CATENARY_MASTS.minCount, Math.floor(track.getLength() / CATENARY_MASTS.spacing))
  const out: PolePlacement[] = []
  for (let i = 0; i < count; i++) {
    const t = i / count
    out.push({ t, offset: CATENARY_MASTS.offset, buried: track.trenchDepthAt(t) > CATENARY_MASTS.buryDepth })
  }
  return out
}

/** The utility line. Same contract as above: identical arithmetic, new address. */
export function utilityPoles(track: PoleTrack): PolePlacement[] {
  const count = Math.floor(track.getLength() / UTILITY_POLES.spacing)
  const out: PolePlacement[] = []
  for (let i = 0; i < count; i++) {
    const t = i / count
    const inCut = track.trenchDepthAt(t) > UTILITY_POLES.cutDepth
    out.push({ t, offset: inCut ? UTILITY_POLES.cutOffset : UTILITY_POLES.offset, buried: false })
  }
  return out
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
