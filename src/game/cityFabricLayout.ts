// ————————————————————————————————————————————————————————————————
// The urban fabric's plan, as numbers (design meeting 2 of 0.2.4, D2-2).
//
// The blind test put 0.2.4 at 1.8 times and the judges said why: between the
// corridor fence and the first tower there was nothing but flat ground — "an
// empty plain", "a model railway". This module deals the low blocks that
// stand there: street fronts aligned with the track, a taller second row
// behind them, and cross streets that are only the gaps between blocks.
//
// Pure on purpose — no three, no DOM — so test/cityFabric.test.ts runs it on
// the REAL Track under node and checks every rule against the lots it
// actually deals. cityFabric.ts wraps the plan in meshes and publishes it
// (cityFabricTypes.ts) for the streets of D2-5, which must never roll the
// 'city-fabric' stream a second time.
//
// Convention (the builders' own): `normal = (−tangent.z, 0, tangent.x)` is
// the driver's RIGHT, `side = +1` stands that way. A box turned by
// `rotation.y = θ` has its local +z along (sin θ, cos θ) and its local +x
// along (cos θ, −sin θ); with θ = atan2(tangent.x, tangent.z) local +z runs
// along the track and local +x points to the driver's LEFT (−normal), so a
// lot's ±x faces are the ones that face the rails — the faces the facade
// shader sizes by the instance's z scale (the frontage).
// ————————————————————————————————————————————————————————————————

import { STATIONS, type ZoneTier } from '../data/stations.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { insidePlatformKeepOut } from './tracksideClearance.ts'
import { CROSSING_GAP_HALF, TRENCH_APPROACH, TRENCH_DEPTH_GAP } from './corridorLayout.ts'
import { ART021_STATIONS } from './art021Contract.ts'
import { ART023_STATIONS } from './art023Contract.ts'
import { FLOOR_H } from './facadeLayout.ts'
import { UTILITY_POLES, type PolePlacement } from './poleLayout.ts'
import type { FabricLot } from './cityFabricTypes.ts'

/** Half-width of the tower grid's spread, radians: ±0.14 rad ≈ ±8° off the tangent. */
export const TOWER_GRID_SPREAD = 0.28

/** `rotation.y` that lays a box's local +z along the track at a tangent (x, z). */
export function tangentYaw(tx: number, tz: number): number {
  return Math.atan2(tx, tz)
}

/**
 * The turn of one background tower. ONE die either way — the same
 * `rngCity()` the release candidate drew for its free turn — so the city
 * stream is consumed exactly as before and every tower, landmark and shade
 * after this one is the one it was. `grid` (the default, `?towergrid=legacy`
 * turns it off) keeps the tower within ±8° of the track's tangent so a row
 * of towers reads as a block, not as a hand of cards.
 */
export function towerYaw(trackYaw: number, die: number, grid: boolean): number {
  return grid ? trackYaw + (die - 0.5) * TOWER_GRID_SPREAD : die * Math.PI
}

/** The four plan corners of a w × d box (w along local x, d along local z) at (x, z) turned by `yaw`. */
export function boxCorners(x: number, z: number, w: number, d: number, yaw: number): [number, number][] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const out: [number, number][] = []
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const lx = (a * w) / 2
    const lz = (b * d) / 2
    // three's Y rotation: x' = x·cos + z·sin, z' = −x·sin + z·cos.
    out.push([x + lx * c + lz * s, z - lx * s + lz * c])
  }
  return out
}

/**
 * t of THE level crossing — Scenery.levelCrossingT's formula (0.55 into the
 * Uji→Kiyomizu stretch), restated because City is built before Scenery and
 * cannot import it without a cycle. The test pins it to Scenery's source.
 */
export function fabricCrossingT(track: Pick<FabricTrack, 'markerFor'>): number {
  const idx = STATIONS.findIndex((s) => s.id === 'uji')
  const a = track.markerFor(idx).tFraction
  const b = track.markerFor((idx + 1) % STATIONS.length).tFraction
  return a + (((b - a + 1) % 1) || 0.02) * 0.55
}

/** Scenery.COAST_SPAN, restated for the same reason (pinned by the test). */
export const FABRIC_COAST = Object.freeze({ from: 0.775, to: 0.955 })

// ── The plan's numbers ──────────────────────────────────────────────────────

/** Rows by tier: the lateral band each row's boxes stand in (near face ≥ inner, back face ≤ outer). */
export interface FabricRowBand {
  inner: number
  outer: number
  /** Storeys, inclusive. */
  floors: readonly [number, number]
}

export const FABRIC = Object.freeze({
  /** Frontage along the track, whole units, before the distance growth. */
  front: { min: 14, max: 24 },
  /** Depth across the track. */
  depth: { min: 12, max: 24 },
  /** A cross street: a gap this wide… */
  street: { min: 6, max: 10 },
  /** …after this many lots. */
  blockLots: { min: 2, max: 5 },
  rows: {
    /**
     * Urban: the street front from the corridor's edge (14, the acta's floor
     * over the 7.0 fence) to 45, the taller row from 55 to 110.
     */
    urban: { 1: { inner: 14, outer: 45, floors: [3, 6] }, 2: { inner: 55, outer: 110, floors: [4, 8] } },
    /**
     * Mid: the same bands at mid heights. The acta kept everything under 60
     * clear of Scenery's house rows; that clearance is now the rows' own
     * slots (`houseSlotKeepOuts`, the bound of their formula over every
     * seed): measured, a blanket 60 leaves 92 % of the ground between the
     * fence and the towers bare by geometry alone, and the gate could not
     * move (docs/SISTEMAS-0.2.4.md, D2-2).
     */
    mid: { 1: { inner: 14, outer: 45, floors: [2, 4] }, 2: { inner: 55, outer: 110, floors: [3, 4] } },
  } satisfies Record<'urban' | 'mid', Record<1 | 2, FabricRowBand>>,
  /**
   * Kyoto's low townscape (Haruto, D2-2 d): around these stations the street
   * front stays at 2–4 storeys and the row behind at 3–5, whatever the tier.
   */
  historic: { ids: ['kiyomizu', 'fushimi-inari', 'uji', 'arashiyama', 'nishiki'], floors: { 1: [2, 4], 2: [3, 5] } },
  /** Each block's front line steps back up to this much from the row's inner edge. */
  setback: 1.6,
  /** A box turned ±0.05 rad swings its front corners up to 0.85 u (half of a 34 u frontage × sin 0.05) toward the rails: the front line starts this far behind the band's inner edge, so no corner comes inside it. */
  yawAir: 1,
  /** ±radians off the tangent. */
  yawJitter: 0.05,
  /** Every box's base is sunk this far under the lowest ground of its footprint. */
  sink: 0.5,
  /** A footprint whose ground varies more than this is not built (it would float on one side). */
  maxGroundStep: 1.2,
  /** Lot size grows with the row's distance so nothing far is under a pixel: × this per unit past the row-1 inner edge, capped. */
  grow: { perUnit: 0.004, max: 1.4 },
  /** The station neon (placeNeonSigns in neonAtlas.ts, called by Scenery): −60…+130 along from the marker, 10–40 out, either side. */
  neon: { from: -60, to: 130, inner: 10, outer: 40 },
  /** Past the level crossing's own gap, the road's approach. */
  crossingApproach: 30,
  /** Air around a tower or a landmark footprint. */
  obstacleAir: 1.5,
  /** The road's half-width plus air, as City's own check. */
  roadAir: 6,
  /** Ring cap (acta: ≤ 6.000 lots × 10 tri). */
  maxLots: 6000,
  /** Windows the rhythm rules are measured over (Aiko, Yui). */
  heightWindow: 10,
  heightsPerWindow: 3,
  pairWindow: 6,
})

/**
 * The outside view's orbit (Game.ts: EXT_DISTANCE, EXT_FOCUS_Y, the starting
 * `extPitch` and EXT_DEFAULT_YAW; restated because Game is not importable
 * under node — the test pins every number to Game's source). The camera
 * circles the train at 36 u, aimed 2.8 u above the rail: a street front
 * standing between the eye and the train is a roof filling the frame
 * (Sendai, Enoshima and Kobe in the first review). The plan keeps every lot
 * under the eye → train line of the two starting flanks (behind-left and
 * behind-right, ±(π − 0.55)) at the starting pitch and above: a taller block
 * steps back from the fence instead (`orbitFront`), as Japanese street
 * fronts do, and every lot is checked in 3D against the real camera
 * (`orbitBlocks`). Below the starting pitch the eye drops toward the train's
 * height and a block between the two is a block in the way, as on any street
 * — measured and declared, not guaranteed (docs/SISTEMAS-0.2.4.md §10).
 */
export const FABRIC_ORBIT = Object.freeze({
  distance: 36,
  focusY: 2.8,
  pitch: 0.42,
  pitchMax: 0.95,
  /** |yaw| of the starting flanks: −(π − 0.55) is behind-right; its mirror, −0.55, behind-left. */
  flank: 0.55,
  /** Air between a lot and the line of sight, all ways. */
  air: 0.6,
  /** Train positions sampled every this many units along the lot's reach. */
  step: 2,
})

/** Lateral reach of the eye at the starting pitch on a flank: the line rises `rise` per unit of lateral distance until it reaches it. */
function orbitFlank(pitch = FABRIC_ORBIT.pitch) {
  const dist = FABRIC_ORBIT.distance * Math.cos(pitch)
  const lateral = dist * Math.cos(FABRIC_ORBIT.flank)
  return { lateral, rise: (FABRIC_ORBIT.distance * Math.sin(pitch)) / lateral }
}

/**
 * The nearest face offset a street-front block of `height` (above the rail)
 * may stand at so the flank camera's line to the train passes over it:
 * height ≤ focusY + rise · offset − air, or past the eye's lateral reach.
 */
export function orbitFront(height: number): number {
  const { lateral, rise } = orbitFlank()
  const need = (height - FABRIC_ORBIT.focusY + FABRIC_ORBIT.air) / rise
  return Math.min(Math.max(0, need), lateral + FABRIC_ORBIT.air)
}

/** A box in 3D: the plan box plus its vertical extent. */
export interface FabricSolid extends FabricObstacle {
  y0: number
  y1: number
}

/** Does the 3D segment a→b pass through the box (grown by `air`)? Slab test in the box's own frame. */
export function segmentHitsSolid(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, box: FabricSolid, air = 0): boolean {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  const lx = (x: number, z: number) => (x - box.x) * c - (z - box.z) * s
  const lz = (x: number, z: number) => (x - box.x) * s + (z - box.z) * c
  const p0 = [lx(a.x, a.z), a.y, lz(a.x, a.z)]
  const p1 = [lx(b.x, b.z), b.y, lz(b.x, b.z)]
  const lo = [-box.w / 2 - air, box.y0 - air, -box.d / 2 - air]
  const hi = [box.w / 2 + air, box.y1 + air, box.d / 2 + air]
  let t0 = 0
  let t1 = 1
  for (let k = 0; k < 3; k++) {
    const d = p1[k] - p0[k]
    if (Math.abs(d) < 1e-12) {
      if (p0[k] < lo[k] || p0[k] > hi[k]) return false
      continue
    }
    let ta = (lo[k] - p0[k]) / d
    let tb = (hi[k] - p0[k]) / d
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return false
  }
  return true
}

/** The orbit camera exactly as Game.ts places it: train at arc length `s`, the given yaw and pitch. */
export function orbitEye(track: FabricTrack, s: number, yaw: number, pitch: number): { eye: { x: number; y: number; z: number }; focus: { x: number; y: number; z: number } } {
  const L = track.getLength()
  const t = wrap01(s / L)
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  // Game: normal = (tangent.z, 0, −tangent.x).normalize() — the driver's LEFT.
  const nl = Math.hypot(f.z, f.x) || 1
  const nx = f.z / nl
  const nz = -f.x / nl
  const dist = FABRIC_ORBIT.distance * Math.cos(pitch)
  const focus = { x: p.x, y: p.y + FABRIC_ORBIT.focusY, z: p.z }
  const eye = {
    x: focus.x + nx * Math.cos(yaw) * dist + f.x * Math.sin(yaw) * dist,
    y: focus.y + f.y * Math.sin(yaw) * dist + FABRIC_ORBIT.distance * Math.sin(pitch),
    z: focus.z + nz * Math.cos(yaw) * dist + f.z * Math.sin(yaw) * dist,
  }
  return { eye, focus }
}

/** The starting flanks (behind-right, behind-left) at the starting pitch and at the top of the range. */
export const ORBIT_VIEWS: readonly { yaw: number; pitch: number }[] = Object.freeze(
  [-(Math.PI - FABRIC_ORBIT.flank), -FABRIC_ORBIT.flank].flatMap((yaw) => [FABRIC_ORBIT.pitch, FABRIC_ORBIT.pitchMax].map((pitch) => ({ yaw, pitch }))),
)

/** Does the box stand between the orbit camera and the train for any train position along its reach, in any of `views`? */
export function orbitBlocks(track: FabricTrack, sCenter: number, box: FabricSolid, views: readonly { yaw: number; pitch: number }[] = ORBIT_VIEWS): boolean {
  const reach = FABRIC_ORBIT.distance + Math.hypot(box.w, box.d) / 2 + FABRIC_ORBIT.step
  for (let s = sCenter - reach; s <= sCenter + reach; s += FABRIC_ORBIT.step) {
    for (const v of views) {
      const { eye, focus } = orbitEye(track, s, v.yaw, v.pitch)
      if (segmentHitsSolid(eye, focus, box, FABRIC_ORBIT.air)) return true
    }
  }
  return false
}

// ── The utility line behind the platforms ───────────────────────────────────

/**
 * Where the utility line leaves its street at −9 (poleLayout.utilityPoles:
 * behind a left-door platform, around a shell) it walks out, 1.5 u a step,
 * until its shaft, arms and wires stand on free ground — asking Scenery's
 * occupancy, which counts the fabric's blocks as standing (they are built
 * first). So the fabric leaves it room to stand: from the pole before each
 * displaced run to the pole after it, on the run's side, a strip out to
 * `POLE_STRIP_STEPS` candidates plus the crossarm and air — and the whole
 * reach of the walk where a house slot shares the stretch (a house sends the
 * pole past its yard). The street front steps back behind the strip, as it
 * does behind the station neon. The run is the layout's own (pure).
 */
export const POLE_STRIP_STEPS = 8
export interface PoleKeepOut {
  s0: number
  s1: number
  side: -1 | 1
  /** Lateral reach, from the centreline out. */
  out: number
  /**
   * A housed foot: the reach peaks at `peakOut` there and falls linearly to
   * `out` at s0 and s1 (its two wires, straight to the poles either side).
   */
  peakS?: number
  peakOut?: number
}

/** The lateral a lot spanning arc sA…sB must keep clear of on the keep-out's side (0 = untouched). */
export function poleReach(po: PoleKeepOut, sA: number, sB: number, L: number): number {
  // Arc from s0, in (−L/2, L/2]: the keep-out is [0, span] in it.
  const rel = (s: number) => {
    let d = (((s - po.s0) % L) + L) % L
    if (d > L / 2) d -= L
    return d
  }
  const span = po.s1 - po.s0
  const a = rel(sA)
  const b = a + (sB - sA)
  if (!(b > 0 && a < span)) return 0
  if (po.peakS === undefined || po.peakOut === undefined) return po.out
  const p = rel(po.peakS)
  // The lot's nearest arc to the peak, and the reach there.
  const near = p < a ? a : p > b ? b : p
  const half = near <= p ? p : span - p
  const k = Math.min(1, Math.abs(near - p) / Math.max(1, half))
  return po.peakOut - (po.peakOut - po.out) * k
}

export function poleKeepOuts(track: FabricTrack, poles: readonly Pick<PolePlacement, 't' | 'offset' | 'relocated'>[], houses: readonly HouseKeepOut[] = houseSlotKeepOuts(track)): PoleKeepOut[] {
  const L = track.getLength()
  const n = poles.length
  const out: PoleKeepOut[] = []
  for (let i = 0; i < n; i++) {
    if (!poles[i].relocated || poles[(i - 1 + n) % n].relocated) continue
    let far = 0
    let side: -1 | 1 = poles[i].offset < 0 ? -1 : 1
    const housedFeet: number[] = []
    let k = i
    for (let c = 0; c < n && poles[k % n].relocated; c++, k++) {
      const pole = poles[k % n]
      far = Math.max(far, Math.abs(pole.offset))
      side = pole.offset < 0 ? -1 : 1
      // A house slot at this foot (its reach along, plus the crossarm) sends the pole past its yard.
      const foot = pole.t * L
      if (houses.some((h) => h.side === side && Math.abs(((((h.s - foot) % L) + L * 1.5) % L) - L / 2) < HOUSE_ROWS.along + UTILITY_POLES.armReach + 1)) housedFeet.push(k % n)
    }
    const before = poles[(i - 1 + n) % n].t * L
    let after = poles[k % n].t * L
    if (after < before) after += L
    const reach = (steps: number) => far + steps * UTILITY_POLES.dodgeStep + UTILITY_POLES.armReach + 1.5
    out.push({ s0: before, s1: after, side, out: reach(POLE_STRIP_STEPS) })
    // …and the whole walk around a housed foot, peaking at the foot and
    // falling along its two wires to the poles either side.
    for (const j of housedFeet) {
      const a = poles[(j - 1 + n) % n].t * L
      let b = poles[(j + 1) % n].t * L
      if (b < a) b += L
      let peak = poles[j].t * L
      if (peak < a) peak += L
      out.push({ s0: a, s1: b, side, out: reach(POLE_STRIP_STEPS), peakS: peak, peakOut: reach(UTILITY_POLES.dodgeSteps) })
    }
  }
  return out
}

/** The two sightline reaches (Diego, Haruto, Yui): what the driver must see, and from how far. */
export const FABRIC_SIGHT = Object.freeze({
  station: 300,
  crossing: 260,
  portal: 150,
  board: 300,
  hecto: 300,
  /** Eye positions every this many units along the approach. */
  step: 10,
  /** Air around a lot that a sightline may not enter. */
  air: 1,
})

// ── Inputs ──────────────────────────────────────────────────────────────────

/** What the plan needs from a Track — structural, so the test hands in the real one and this file stays free of three. */
export interface FabricTrack {
  getLength(): number
  pointAt(t: number): { x: number; y: number; z: number }
  tangentAt(t: number): { x: number; y: number; z: number }
  markerFor(stationIndex: number): { tFraction: number }
  trenchDepthAt(t: number): number
}

/** A box in plan: centre, size along its local x and z, and `rotation.y`. */
export interface FabricObstacle {
  x: number
  z: number
  /** Extent along local x. */
  w: number
  /** Extent along local z. */
  d: number
  yaw: number
}

/** What the plan needs from the world that only the builders know. */
export interface FabricWorld {
  /** Station shells (stationShells.ts): the prop rule. */
  shells?: { propBlocked(x: number, z: number, radius: number): boolean }
  /** The mountain road's centreline samples (Track.mountainRoadPath). */
  road?: readonly { x: number; z: number }[]
  /** The towers City built (their real, turned footprints). */
  towers?: readonly FabricObstacle[]
  /** Landmark props, as world-aligned boxes. */
  landmarks?: readonly FabricObstacle[]
  /** t of the level crossing (Scenery.levelCrossingT). */
  crossingT: number
  /** Loop fractions of the coast (Scenery.COAST_SPAN): no block on its sea side. */
  coast: { from: number; to: number }
  /** Ground height a box at world (x, z), `lateral` off a track point of height `trackY`, stands on. */
  groundAt(trackY: number, lateral: number, x: number, z: number): number
  /** The utility line as poleLayout lays it (Scenery plants it after the fabric): its displaced runs are kept clear. */
  poles?: readonly Pick<PolePlacement, 't' | 'offset' | 'relocated'>[]
}

// ── Small geometry ──────────────────────────────────────────────────────────

/** Separating-axis test of two turned rectangles, each grown by `air`. */
export function obstaclesOverlap(a: FabricObstacle, b: FabricObstacle, air = 0): boolean {
  const axes: [number, number][] = []
  for (const o of [a, b]) {
    const c = Math.cos(o.yaw)
    const s = Math.sin(o.yaw)
    axes.push([c, -s], [s, c])
  }
  const ca = boxCorners(a.x, a.z, a.w + 2 * air, a.d + 2 * air, a.yaw)
  const cb = boxCorners(b.x, b.z, b.w, b.d, b.yaw)
  for (const [ax, az] of axes) {
    let minA = Infinity
    let maxA = -Infinity
    let minB = Infinity
    let maxB = -Infinity
    for (const [x, z] of ca) {
      const p = x * ax + z * az
      minA = Math.min(minA, p)
      maxA = Math.max(maxA, p)
    }
    for (const [x, z] of cb) {
      const p = x * ax + z * az
      minB = Math.min(minB, p)
      maxB = Math.max(maxB, p)
    }
    if (maxA < minB || maxB < minA) return false
  }
  return true
}

/** Does the plan segment a→b pass through the box (grown by `air`)? Slab test in the box's own frame. */
export function segmentHitsBox(ax: number, az: number, bx: number, bz: number, box: FabricObstacle, air = 0): boolean {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  // World → local: the inverse of boxCorners' turn.
  const toLocal = (x: number, z: number): [number, number] => {
    const dx = x - box.x
    const dz = z - box.z
    return [dx * c - dz * s, dx * s + dz * c]
  }
  const [x0, z0] = toLocal(ax, az)
  const [x1, z1] = toLocal(bx, bz)
  const hx = box.w / 2 + air
  const hz = box.d / 2 + air
  let t0 = 0
  let t1 = 1
  for (const [p, d, h] of [[x0, x1 - x0, hx], [z0, z1 - z0, hz]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (p < -h || p > h) return false
      continue
    }
    let ta = (-h - p) / d
    let tb = (h - p) / d
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return false
  }
  return true
}

/** A lot as the box it is. */
export function lotBox(lot: Pick<FabricLot, 'x' | 'z' | 'depth' | 'width' | 'yaw'>): FabricObstacle {
  return { x: lot.x, z: lot.z, w: lot.depth, d: lot.width, yaw: lot.yaw }
}

// ── The ring's structure ────────────────────────────────────────────────────

const N = STATIONS.length
const wrap01 = (t: number) => ((t % 1) + 1) % 1

/** The stretch (departing station) a loop fraction falls in. */
export function segmentAt(track: FabricTrack, t: number): number {
  const tt = wrap01(t)
  for (let s = N - 1; s >= 0; s--) if (tt >= track.markerFor(s).tFraction) return s
  return N - 1
}

/** The station zone (midpoint to midpoint between markers) a loop fraction falls in. */
export function zoneAt(track: FabricTrack, t: number): number {
  const tt = wrap01(t)
  let best = 0
  let bestD = Infinity
  for (let s = 0; s < N; s++) {
    let d = Math.abs(tt - track.markerFor(s).tFraction)
    d = Math.min(d, 1 - d)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

const ART_STATIONS = new Set<number>([...ART021_STATIONS, ...ART023_STATIONS])
const YOKOHAMA = STATIONS.findIndex((s) => s.id === 'yokohama')
/** Yokohama→Susukino from this fraction on is ArtPass021's urban edge (corridorLayout.AUTHORED_FENCE_GAPS starts at 0.26). */
const AUTHORED_EDGE_FROM = 0.25

/** Is this fraction of the ring authored ground the fabric must not touch (art021, art023 and the Yokohama edge)? */
export function onArtGround(track: FabricTrack, t: number): boolean {
  if (ART_STATIONS.has(zoneAt(track, t))) return true
  const seg = segmentAt(track, t)
  if (ART_STATIONS.has(seg)) return true
  if (seg === YOKOHAMA) {
    const a = track.markerFor(seg).tFraction
    const b = track.markerFor((seg + 1) % N).tFraction
    const span = wrap01(b - a) || 1
    if (wrap01(t - a) / span >= AUTHORED_EDGE_FROM) return true
  }
  return false
}

const HISTORIC = new Set(FABRIC.historic.ids.map((id) => STATIONS.findIndex((s) => s.id === id)).filter((i) => i >= 0))

/** The row band a lot at `t` gets, or null where the fabric does not grow (quiet tier). */
export function rowBand(track: FabricTrack, t: number, row: 1 | 2): (FabricRowBand & { tier: 'urban' | 'mid'; historic: boolean }) | null {
  const seg = segmentAt(track, t)
  const tier: ZoneTier = STATIONS[seg].theme.tier
  if (tier === 'quiet') return null
  const band = FABRIC.rows[tier][row]
  const historic = HISTORIC.has(seg) || HISTORIC.has(zoneAt(track, t))
  // Kyoto's low row 1 is 2–4 whatever the tier (Haruto); row 2 never above its tier's own cap.
  const h = FABRIC.historic.floors[row]
  const floors: readonly [number, number] = historic ? (row === 1 ? [h[0], h[1]] : [h[0], Math.min(h[1], band.floors[1])]) : band.floors
  return { ...band, floors, tier, historic }
}

// ── Pools ───────────────────────────────────────────────────────────────────

/**
 * Which pool — and so which district material — a station zone's lots go
 * in. Measured (`__table()`, 66 poses), one pool per zone put up to 13 zones
 * inside the frustum at once (the far plane is 9.000 u — the whole ring — so
 * a zone's sphere culls only by direction; Nagoya's platform camera looks
 * down a ring of 300–700 u zones): +13 draws against a cap of +3 at noon and
 * +2 at night. Merged, as the acta orders before touching the cap, into two:
 * the warm, colourful run from Fukuoka to Dōtonbori (downtown and youth: the
 * youth facade) and the cool one, Sendai and Otaru round to Yokohama
 * (business and bay: the business facade). Zones outside both have no lots
 * (quiet, art021/023).
 */
export const FABRIC_POOLS = Object.freeze([
  { name: 'warm', district: 'youth', zones: [12, 13, 14, 15, 16, 18, 19] },
  // Sendai (17) is business, set in the warm run: its blocks wear its towers'
  // facade. Both pools span half the ring (the far plane is 9.000 u), so
  // moving a zone between them costs no draw (measured, __table()).
  { name: 'cool', district: 'business', zones: [17, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
] as const)

/** The pool a zone's lots are built in. */
export function poolOfZone(zone: number): (typeof FABRIC_POOLS)[number] {
  return FABRIC_POOLS.find((p) => (p.zones as readonly number[]).includes(zone)) ?? FABRIC_POOLS[1]
}

// ── Scenery's house rows, as the bound of their own formula ──────────────────

/**
 * Scenery.buildHouseRows, restated as a keep-out (the test pins the formula
 * to Scenery's source). Each stretch deals `HOUSES_PER_TIER` slots at
 * fraction 0.18 + 0.72·(k + ½)/n, on alternating sides (k even = the
 * driver's right), 16.5…32.5 out; a house with its yard, wing and the yaw
 * slack reaches at most 11.6 u from its centre (hypot(8.6 + 0.7, 6.2 + 0.7):
 * w, d ≤ 8.5; the L wing 8.6; the front yard 6.2; HOUSE_YAW_SLACK 0.7;
 * Scenery's own `houseReach`). The slots are deterministic — only the offset and size are rolled,
 * and those are bounded here — so this is the rows' footprint over EVERY
 * seed, not a reading of the built world (the same contract as
 * tracksideClearance.AUTHORED_ROWS). The 500-house cap never truncates a
 * stretch: the ring deals 470 slots.
 */
export const HOUSE_ROWS = Object.freeze({
  perTier: { quiet: 34, mid: 8, urban: 0 } as Record<ZoneTier, number>,
  from: 0.18,
  span: 0.72,
  /** Centre offset range plus the farthest reach of a house and its yard, plus air. */
  reach: 11.6,
  near: 16.5 - 11.6 - 1,
  far: 32.5 + 11.6 + 2,
  /** Along the track, either way from the slot's centre (reach 11.6 + air). */
  along: 13,
})

export interface HouseKeepOut {
  s: number
  side: -1 | 1
}

export function houseSlotKeepOuts(track: FabricTrack): HouseKeepOut[] {
  const L = track.getLength()
  const out: HouseKeepOut[] = []
  for (let s = 0; s < N; s++) {
    const n = HOUSE_ROWS.perTier[STATIONS[s].theme.tier]
    if (n <= 0) continue
    const a = track.markerFor(s).tFraction
    const b = track.markerFor((s + 1) % N).tFraction
    const span = ((b - a + 1) % 1) || 0.02
    for (let k = 0; k < n; k++) {
      const t = a + span * (HOUSE_ROWS.from + HOUSE_ROWS.span * ((k + 0.5) / n))
      out.push({ s: wrap01(t) * L, side: k % 2 === 0 ? 1 : -1 })
    }
  }
  return out
}

// ── Sightlines ──────────────────────────────────────────────────────────────

/** One thing the driver must see, from `reach` units before it: eye on the track centreline, target where it stands. */
export interface SightTarget {
  kind: 'station' | 'crossing' | 'portal' | 'board' | 'hecto'
  /** Arc length of the target along the track. */
  s: number
  /** Signed lateral offsets of the target's points (the driver's right positive). */
  laterals: readonly number[]
  /** Arc-length offsets of the target's points from `s` (a platform is 70 long). */
  alongs: readonly number[]
  reach: number
  label: string
}

/** A sightline in plan, with the stretch of arc length it spans (for bucketing). */
export interface SightLine {
  ax: number
  az: number
  bx: number
  bz: number
  s0: number
  s1: number
  label: string
}

/** Where the tunnel's covered bore begins (depth 0.3, Track.TUNNEL_COVER_DEPTH) on the way in, by scan. */
function portalS(track: FabricTrack): number[] {
  const L = track.getLength()
  const out: number[] = []
  let prev = track.trenchDepthAt(0)
  for (let s = 1; s < L; s += 1) {
    const d = track.trenchDepthAt(s / L)
    if (prev < 0.3 && d >= 0.3) out.push(s)
    prev = d
  }
  return out
}

/**
 * Everything the fabric must leave in view (D2-2 votes: Diego, Haruto, Yui):
 * each station's platform (both ends, the middle and the name board), each
 * level crossing, each tunnel portal, every approach board (the 500/250/100
 * boards of Scenery.buildApproachBoards, same placement rule) and every
 * hectometre post.
 */
export function fabricSightTargets(track: FabricTrack, crossingT: number): SightTarget[] {
  const L = track.getLength()
  const out: SightTarget[] = []
  for (let i = 0; i < N; i++) {
    const s = track.markerFor(i).tFraction * L
    const side = STATIONS[i].doorSide === 'left' ? -1 : 1
    out.push({
      kind: 'station',
      s,
      laterals: [side * PLATFORM_GEOM.inner, side * PLATFORM_GEOM.outer],
      alongs: [-PLATFORM_GEOM.len / 2, 0, 10, PLATFORM_GEOM.len / 2],
      reach: FABRIC_SIGHT.station,
      label: `station:${STATIONS[i].id}`,
    })
  }
  out.push({ kind: 'crossing', s: crossingT * L, laterals: [-5, 5], alongs: [0], reach: FABRIC_SIGHT.crossing, label: 'crossing' })
  for (const s of portalS(track)) out.push({ kind: 'portal', s, laterals: [-4, 4], alongs: [0], reach: FABRIC_SIGHT.portal, label: `portal@${Math.round(s)}` })
  // Approach boards: Scenery.buildApproachBoards' own rule.
  for (let i = 0; i < N; i++) {
    const marker = track.markerFor(i).tFraction
    const prev = track.markerFor((i - 1 + N) % N).tFraction
    const gap = wrap01(marker - prev) * L
    for (const d of [500, 250, 100]) {
      if (d > gap - 70) continue
      let t = marker - d / L
      if (Math.abs(wrap01(t - crossingT + 0.5) - 0.5) * L < 14) t -= 18 / L
      if (track.trenchDepthAt(t) > 0.5) continue
      out.push({ kind: 'board', s: wrap01(t) * L, laterals: [-7.5], alongs: [0], reach: FABRIC_SIGHT.board, label: `board:${STATIONS[i].id}:${d}` })
    }
  }
  for (let k = 1; k * 100 < L - 1; k++) out.push({ kind: 'hecto', s: k * 100, laterals: [-5.98], alongs: [0], reach: FABRIC_SIGHT.hecto, label: `hecto:${k}` })
  return out
}

/** World XZ of the point `lateral` off the track at arc length `s`. */
function worldAt(track: FabricTrack, s: number, lateral: number): { x: number; z: number; y: number } {
  const L = track.getLength()
  const t = wrap01(s / L)
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const fn = Math.hypot(f.x, f.z) || 1
  return { x: p.x + (-f.z / fn) * lateral, z: p.z + (f.x / fn) * lateral, y: p.y }
}

/** Every eye → target segment of every target, an eye every `FABRIC_SIGHT.step` units of the approach. */
export function fabricSightLines(track: FabricTrack, targets: readonly SightTarget[]): SightLine[] {
  const out: SightLine[] = []
  for (const tg of targets) {
    for (let d = FABRIC_SIGHT.step; d <= tg.reach; d += FABRIC_SIGHT.step) {
      const eyeS = tg.s - d
      const eye = worldAt(track, eyeS, 0)
      for (const along of tg.alongs) {
        // A point of the target the eye has already passed is not a sightline.
        if (along <= -d) continue
        for (const lat of tg.laterals) {
          const p = worldAt(track, tg.s + along, lat)
          out.push({ ax: eye.x, az: eye.z, bx: p.x, bz: p.z, s0: eyeS, s1: tg.s + along, label: tg.label })
        }
      }
    }
  }
  return out
}

/** Sightlines bucketed by arc length, so a lot only meets the ones that pass near it. */
class SightIndex {
  private readonly buckets = new Map<number, SightLine[]>()
  private readonly size = 50
  private readonly L: number
  constructor(lines: readonly SightLine[], L: number) {
    this.L = L
    for (const line of lines) {
      for (let s = Math.floor(line.s0 / this.size); s <= Math.floor(line.s1 / this.size); s++) {
        const key = ((s % this.bucketCount()) + this.bucketCount()) % this.bucketCount()
        let list = this.buckets.get(key)
        if (!list) this.buckets.set(key, (list = []))
        list.push(line)
      }
    }
  }
  private bucketCount() {
    return Math.ceil(this.L / this.size)
  }
  /** The first sightline the box blocks, among those spanning arc length s0…s1 (± one bucket). */
  blocked(box: FabricObstacle, s0: number, s1: number): SightLine | null {
    const n = this.bucketCount()
    for (let s = Math.floor(s0 / this.size) - 1; s <= Math.floor(s1 / this.size) + 1; s++) {
      const list = this.buckets.get(((s % n) + n) % n)
      if (!list) continue
      for (const line of list) if (segmentHitsBox(line.ax, line.az, line.bx, line.bz, box, FABRIC_SIGHT.air)) return line
    }
    return null
  }
}

// ── The plan ────────────────────────────────────────────────────────────────

/** Why a candidate lot was not built, counted (dev report and tests). */
export type FabricRefusal =
  | 'art'
  | 'tier'
  | 'seaward'
  | 'platform'
  | 'neon'
  | 'house'
  | 'trench'
  | 'crossing'
  | 'road'
  | 'shell'
  | 'tower'
  | 'landmark'
  | 'ground'
  | 'sight'
  | 'pole'
  | 'orbit'
  | 'cap'

export interface FabricPlan {
  lots: FabricLot[]
  refused: Record<FabricRefusal, number>
}

interface LotDraft {
  sCenter: number
  width: number
  depth: number
  front: number
  floors: number
}

/**
 * The plan. `rand` is `worldStream('city-fabric')` — drawn here and nowhere
 * else. Order: side +1 row 1, side −1 row 1, side +1 row 2, side −1 row 2,
 * each once round the ring from Nishiki (authored ground, so the seam falls
 * where nothing is built).
 */
export function fabricLots(track: FabricTrack, world: FabricWorld, rand: () => number): FabricPlan {
  const L = track.getLength()
  const refused = Object.fromEntries(
    (['art', 'tier', 'seaward', 'platform', 'neon', 'house', 'trench', 'crossing', 'road', 'shell', 'tower', 'landmark', 'ground', 'sight', 'pole', 'orbit', 'cap'] as const).map((k) => [k, 0]),
  ) as Record<FabricRefusal, number>
  const lots: FabricLot[] = []
  const sight = new SightIndex(fabricSightLines(track, fabricSightTargets(track, world.crossingT)), L)
  const startS = track.markerFor(STATIONS.findIndex((s) => s.id === 'nishiki')).tFraction * L
  const markersS = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
  const houses = houseSlotKeepOuts(track)
  const poleOuts = world.poles ? poleKeepOuts(track, world.poles, houses) : []
  const roll = (min: number, max: number) => min + rand() * (max - min)
  const rollInt = (min: number, max: number) => Math.min(max, Math.floor(min + rand() * (max - min + 1)))
  /** Signed shortest arc distance a − b round the ring. */
  const arc = (a: number, b: number) => {
    let d = (a - b) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    return d
  }
  // Street gaps of row 1, per side, as arc intervals: the other side keeps
  // clear of them (a street must never look as if it crossed the line), and
  // row 2 of the same side continues them.
  const streets: Record<string, [number, number][]> = { '1': [], '-1': [] }

  /** Offset-curve length per unit of track arc at s, `lateral` out (curves bunch the inside row up). */
  const stretch = (s: number, lateral: number) => {
    const a = worldAt(track, s - 1, lateral)
    const b = worldAt(track, s + 1, lateral)
    return Math.max(0.2, Math.hypot(b.x - a.x, b.z - a.z) / 2)
  }

  /** The reason a drafted lot cannot stand, or null. Also returns the built lot. */
  const place = (side: -1 | 1, row: 1 | 2, draft: LotDraft, band: NonNullable<ReturnType<typeof rowBand>>): { lot?: FabricLot; why?: FabricRefusal; stepTo?: number } => {
    const t = wrap01(draft.sCenter / L)
    const offset = draft.front + draft.depth / 2
    const p = track.pointAt(t)
    const f = track.tangentAt(t)
    const fn = Math.hypot(f.x, f.z) || 1
    const nx = -f.z / fn
    const nz = f.x / fn
    const x = p.x + nx * side * offset
    const z = p.z + nz * side * offset
    const k = stretch(draft.sCenter, side * offset)
    const halfAlong = draft.width / 2 / k
    const sA = draft.sCenter - halfAlong
    const sB = draft.sCenter + halfAlong

    if (onArtGround(track, t) || onArtGround(track, sA / L) || onArtGround(track, sB / L)) return { why: 'art' }
    // The whole lot in a stretch that grows fabric (the cursor's band was read
    // at the lot's start), and its storeys within the band at its centre and
    // its far end too (Kyoto's low townscape begins mid-stretch).
    for (const b of [rowBand(track, t, row), rowBand(track, sB / L, row)]) {
      if (!b || draft.floors < b.floors[0] || draft.floors > b.floors[1]) return { why: 'tier' }
    }
    // The sea side of the bay districts and of the whole coast (City's own seaward rule).
    const seg = segmentAt(track, t)
    const seaward = (nx * p.x + nz * p.z) * side > 0
    if (seaward && (STATIONS[seg].theme.district === 'bay' || (t >= world.coast.from && t <= world.coast.to))) return { why: 'seaward' }
    // Platforms, and the station neon's window, measured from the nearest marker.
    for (let i = 0; i < N; i++) {
      const along = arc(draft.sCenter, markersS[i])
      if (Math.abs(along) > 300) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      const authored = ART_STATIONS.has(i)
      for (const a of [along - halfAlong, along, along + halfAlong]) {
        if (insidePlatformKeepOut(a, side === platformSide, draft.front, PLATFORM_GEOM, authored)) return { why: 'platform' }
      }
      const n = FABRIC.neon
      // A metre of air along (a curve bends the corners off the centre's arc) and the yaw's swing across.
      if (along + halfAlong > n.from - 1 && along - halfAlong < n.to + 1 && draft.front - FABRIC.yawAir < n.outer && draft.front + draft.depth > n.inner) return { why: 'neon' }
    }
    // Scenery's house rows (their slots, bounded over every seed).
    if (draft.front < HOUSE_ROWS.far && draft.front + draft.depth > HOUSE_ROWS.near) {
      for (const h of houses) {
        if (h.side !== side) continue
        const d = arc(draft.sCenter, h.s)
        if (Math.abs(d) < halfAlong + HOUSE_ROWS.along) return { why: 'house' }
      }
    }
    // The trench, its hole and its portal hoods, plus the approach.
    for (let s = sA - TRENCH_APPROACH - 2; s <= sB + TRENCH_APPROACH + 2; s += 1) {
      if (track.trenchDepthAt(s / L) > TRENCH_DEPTH_GAP) return { why: 'trench' }
    }
    const cross = arc(draft.sCenter, world.crossingT * L)
    if (Math.abs(cross) < halfAlong + CROSSING_GAP_HALF + FABRIC.crossingApproach) return { why: 'crossing' }
    // The utility line's displaced runs (it is planted after us).
    for (const po of poleOuts) {
      if (po.side !== side) continue
      const need = poleReach(po, sA, sB, L)
      if (draft.front < need) return { why: 'pole', stepTo: need + FABRIC.yawAir }
    }
    const yaw = tangentYaw(f.x, f.z) + (rand() - 0.5) * 2 * FABRIC.yawJitter
    const box: FabricObstacle = { x, z, w: draft.depth, d: draft.width, yaw }
    const halfDiag = Math.hypot(draft.width, draft.depth) / 2
    if (world.road) {
      const r = FABRIC.roadAir + halfDiag
      for (const q of world.road) if ((q.x - x) ** 2 + (q.z - z) ** 2 < r * r) return { why: 'road' }
    }
    if (world.shells?.propBlocked(x, z, halfDiag)) return { why: 'shell' }
    if (world.towers?.some((o) => obstaclesOverlap(box, o, FABRIC.obstacleAir))) return { why: 'tower' }
    if (world.landmarks?.some((o) => obstaclesOverlap(box, o, FABRIC.obstacleAir))) return { why: 'landmark' }
    // The ground under every corner and the centre: the base goes under the lowest.
    let gMin = Infinity
    let gMax = -Infinity
    for (const [cx, cz] of [...boxCorners(x, z, draft.depth, draft.width, yaw), [x, z] as [number, number]]) {
      // Lateral of each corner: its distance along the normal from the track point (straight enough over a lot).
      const lat = (cx - p.x) * nx + (cz - p.z) * nz
      const g = world.groundAt(p.y, lat, cx, cz)
      gMin = Math.min(gMin, g)
      gMax = Math.max(gMax, g)
    }
    if (gMax - gMin > FABRIC.maxGroundStep) return { why: 'ground' }
    if (sight.blocked(box, sA - 20, sB + 20)) return { why: 'sight' }
    // The outside view: never between the orbit camera and the train.
    if (draft.front - FABRIC.yawAir < orbitFlank().lateral + FABRIC_ORBIT.air + 2) {
      const solid: FabricSolid = { ...box, y0: gMin - FABRIC.sink, y1: gMin + draft.floors * FLOOR_H }
      if (orbitBlocks(track, draft.sCenter, solid)) return { why: 'orbit' }
    }
    const zone = zoneAt(track, t)
    const lot: FabricLot = {
      index: lots.length,
      t,
      side,
      row,
      offset,
      width: draft.width,
      depth: draft.depth,
      floors: draft.floors,
      height: draft.floors * FLOOR_H,
      x,
      z,
      groundY: gMin,
      yaw,
      district: poolOfZone(zone).district,
      tier: band.tier,
      zone,
      block: 0,
      gapBefore: 0,
    }
    return { lot }
  }

  let blockId = 0
  for (const row of [1, 2] as const) {
    for (const side of [1, -1] as const) {
      const mine: FabricLot[] = []
      const myStreets = streets[String(side)]
      const otherStreets = streets[String(-side)]
      const rowStreets = streets[String(side)].slice()
      let cursor = startS
      const end = startS + L
      let inBlock = 0
      let blockLen = rollInt(FABRIC.blockLots.min, FABRIC.blockLots.max)
      let lastEnd = -Infinity
      let setback = roll(0, FABRIC.setback)
      blockId++
      const newBlock = () => {
        blockId++
        inBlock = 0
        blockLen = rollInt(FABRIC.blockLots.min, FABRIC.blockLots.max)
        setback = roll(0, FABRIC.setback)
      }
      while (cursor < end && lots.length < FABRIC.maxLots) {
        const t = wrap01(cursor / L)
        const band = rowBand(track, t, row)
        if (!band) {
          cursor += 10
          if (inBlock) newBlock()
          continue
        }
        // Size: frontage and depth grow with the row's distance; whole units, so the rhythm rule can compare them.
        const grow = Math.min(FABRIC.grow.max, 1 + Math.max(0, band.inner - FABRIC.rows.urban[1].inner) * FABRIC.grow.perUnit)
        const recent = mine.slice(-(FABRIC.pairWindow - 1))
        let width = 0
        let floors = 0
        // Yui: no (frontage, storeys) pair twice within six consecutive lots — re-roll the frontage if it would.
        for (let tries = 0; tries < 12; tries++) {
          width = Math.round(roll(FABRIC.front.min, FABRIC.front.max) * grow)
          floors = rollInt(band.floors[0], band.floors[1])
          if (!recent.some((l) => l.width === width && l.floors === floors)) break
        }
        // Aiko: at least three storey counts in every ten consecutive lots of a row.
        const windowLots = mine.slice(-(FABRIC.heightWindow - 1))
        if (windowLots.length === FABRIC.heightWindow - 1) {
          const seen = new Set(windowLots.map((l) => l.floors))
          seen.add(floors)
          if (seen.size < FABRIC.heightsPerWindow) {
            const options: number[] = []
            for (let f = band.floors[0]; f <= band.floors[1]; f++) if (!seen.has(f)) options.push(f)
            if (options.length) floors = options[Math.min(options.length - 1, Math.floor(rand() * options.length))]
          }
        }
        // A taller street-front block steps back from the fence until the
        // outside view's line to the train passes over it (FABRIC_ORBIT): low
        // shops at the fence, the taller ones set back — no die, the draft
        // only moves. Its depth keeps the acta's minimum; past the orbit's
        // reach the back face may run up to 2 u beyond the row's band.
        const front = Math.max(band.inner + FABRIC.yawAir + setback, row === 1 ? orbitFront(floors * FLOOR_H) + FABRIC.yawAir + setback : 0)
        const depth = Math.max(Math.min(FABRIC.depth.min, band.outer + 2 - front), Math.min(band.outer - front, Math.round(roll(FABRIC.depth.min, FABRIC.depth.max) * grow)))
        const k = stretch(cursor, side * (front + depth / 2))
        const along = width / k
        // Row 2 continues row 1's streets: a lot never straddles one.
        if (row === 2) {
          const hit = rowStreets.find(([a, b]) => arc(cursor + along, a) > 0 && arc(cursor, b) < 0)
          if (hit) {
            cursor = cursor + Math.max(1, arc(hit[1], cursor))
            if (inBlock) newBlock()
            continue
          }
        }
        const draft: LotDraft = { sCenter: cursor + along / 2, width, depth, front, floors }
        let res = place(side, row, draft, band)
        // The street front steps back behind the station's neon and its
        // platform (both end 40 out at most) and behind the utility line's
        // strip: the same lot, set back, short of row 2. No die: the draft
        // only moves. At most twice (the strip, then the neon).
        for (let k = 0; k < 2 && !res.lot && row === 1; k++) {
          const to = res.why === 'neon' || res.why === 'platform' ? FABRIC.neon.outer + 1 : res.why === 'pole' ? res.stepTo! : 0
          const front2 = Math.max(draft.front, to)
          const depth2 = Math.min(draft.depth, FABRIC.rows.urban[2].inner - 1 - front2)
          if (front2 <= draft.front || depth2 < FABRIC.depth.min - 2) break
          res = place(side, row, { ...draft, front: front2, depth: depth2 }, band)
        }
        if (!res.lot) {
          refused[res.why!]++
          cursor += 2
          if (inBlock) newBlock()
          continue
        }
        const lot = res.lot
        ;(lot as { block: number }).block = blockId
        ;(lot as { gapBefore: number }).gapBefore = inBlock ? 0 : Number.isFinite(lastEnd) ? Math.max(0, cursor - lastEnd) : 0
        lots.push(lot)
        mine.push(lot)
        cursor += along
        lastEnd = cursor
        inBlock++
        if (inBlock >= blockLen) {
          // A cross street — unless it would face one across the tracks, in
          // which case the block runs one lot longer (Haruto: a street that
          // seems to cross the line where there is no crossing).
          const gap = roll(FABRIC.street.min, FABRIC.street.max)
          const facing = row === 1 && otherStreets.some(([a, b]) => arc(cursor + gap + 3, a) > 0 && arc(cursor - 3, b) < 0)
          if (!facing) {
            if (row === 1) myStreets.push([cursor, cursor + gap])
            cursor += gap
            newBlock()
          }
        }
      }
      if (lots.length >= FABRIC.maxLots) refused.cap++
    }
  }
  // Index in plan order (the published contract), now that every lot is in.
  lots.forEach((l, i) => ((l as { index: number }).index = i))
  return { lots, refused }
}

// ── The rhythm rules, counted ───────────────────────────────────────────────

/**
 * The plan's own rules, counted on any list of lots — the node test runs
 * them on its plan and the game's dev audit on the plan it built (which is
 * NOT the test's: the towers and landmark props refuse lots, and the stream
 * is consumed lot by lot, so the game's plan is a different deal, not a
 * subset). Every count must be 0:
 *   heights   — a window of 10 consecutive row-1 lots with < 3 storey counts (Aiko);
 *   pairs     — a (frontage, storeys) pair twice within 6 consecutive lots (Yui a);
 *   sequences — a run of 6 pairs that appears twice on the ring (Yui a: no period);
 *   blocks    — a block of more than `blockLots.max + 1` lots;
 *   facing    — more than 2 row-1 cross streets facing one across the line (Haruto b).
 */
export function fabricRhythmFaults(lots: readonly FabricLot[], ringLength?: number): { heights: number; pairs: number; sequences: number; blocks: number; facing: number } {
  const out = { heights: 0, pairs: 0, sequences: 0, blocks: 0, facing: 0 }
  const runs: FabricLot[][] = []
  for (const row of [1, 2] as const) for (const side of [1, -1] as const) runs.push(lots.filter((l) => l.side === side && l.row === row))
  for (const run of runs) {
    const row = run[0]?.row
    for (let i = 0; row === 1 && i + FABRIC.heightWindow <= run.length; i++) {
      if (new Set(run.slice(i, i + FABRIC.heightWindow).map((l) => l.floors)).size < FABRIC.heightsPerWindow) out.heights++
    }
    for (let i = 0; i + FABRIC.pairWindow <= run.length; i++) {
      if (new Set(run.slice(i, i + FABRIC.pairWindow).map((l) => `${l.width}x${l.floors}`)).size < FABRIC.pairWindow) out.pairs++
    }
    const seen = new Set<string>()
    for (let i = 0; i + 6 <= run.length; i++) {
      const key = run.slice(i, i + 6).map((l) => `${l.width}x${l.floors}`).join('|')
      if (seen.has(key)) out.sequences++
      seen.add(key)
    }
    let len = 1
    for (let i = 1; i <= run.length; i++) {
      if (i < run.length && run[i].block === run[i - 1].block) len++
      else {
        if (len > FABRIC.blockLots.max + 1) out.blocks++
        len = 1
      }
    }
  }
  if (ringLength) {
    const L = ringLength
    const arcOf = (a: number, b: number) => {
      let d = (a - b) % L
      if (d > L / 2) d -= L
      if (d < -L / 2) d += L
      return d
    }
    const streets = (side: 1 | -1) => {
      const res: [number, number][] = []
      const run = lots.filter((l) => l.row === 1 && l.side === side)
      for (let i = 1; i < run.length; i++) {
        const g = run[i].gapBefore
        if (run[i].block !== run[i - 1].block && g >= FABRIC.street.min - 0.01 && g <= FABRIC.street.max + 0.01) {
          const end = run[i].t * L - run[i].width / 2
          res.push([end - g, end])
        }
      }
      return res
    }
    let facing = 0
    for (const [a0, a1] of streets(1)) for (const [b0, b1] of streets(-1)) if (arcOf(a1, b0) > 0 && arcOf(b1, a0) > 0) facing++
    out.facing = Math.max(0, facing - 2)
  }
  return out
}

// ── The memo the streets read ───────────────────────────────────────────────

let memo: { key: string; plan: FabricPlan } | null = null

/**
 * The plan for (seed, track), built once. The builder calls this with the
 * stream; anyone later gets the same object — the stream is never asked
 * twice (Rng.ts refuses a second consumer anyway).
 */
export function memoFabricLots(seed: string, track: FabricTrack, world: FabricWorld, rand: () => number): FabricPlan {
  const key = `${seed}|${track.getLength().toFixed(6)}`
  if (memo && memo.key === key) return memo.plan
  memo = { key, plan: fabricLots(track, world, rand) }
  return memo.plan
}
