import { spanKm } from '../data/stations.ts'
import { CCTV_AIM, CCTV_BACK, CCTV_LATERAL } from './cctvMount.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'

// Pure: no three, no DOM. test/groveLayout.test.ts runs this under node's own
// runner on the real ring, and Scenery builds the meshes from its output.

// ————————————————————————————————————————————————————————————————
// The groves (D2-3, third commit): 雑木林 and 屋敷林 on the quiet stretches.
//
// Between the corridor fence and the horizon the quiet stretches were bare
// meadow — "an empty plain". A grove is a MASS: ten to forty crowns of one
// blob, each scaled and turned by its own dice, heights spread ±30 % within
// the grove, every one sunk into the ground so the mass rises out of it
// instead of resting on it like a pompom. 屋敷林 is the farmhouse windbreak:
// only beside houses that already stand there, and only on their north and
// west sides, where it is planted against the winter wind.
//
// What a grove may never do is written as rules the test runs on the real
// ring (and the builder runs before planting):
//   · stand outside a quiet stretch, near a station (platforms, shells,
//     vignettes and landmarks all live within STATION_CLEAR of the marker),
//     on the mountain road, over the trench, on the hill, or on a house;
//   · show in any pose of an urban or bay station: the three cameras of
//     each, as the game aims them, out to the fog (poseViews) — those poses
//     are D2-2's budget, not this package's;
//   · stand in a driver's sight line: 300 u before every station, 260 u each
//     way from the level crossing, 150 u before each tunnel portal and 300 u
//     before every lineside board (Diego, Lena);
//   · show in the central 60 % of the Nara approach (Aiko: nara-cab-day must
//     be the same picture with and without groves);
//   · drop below 3 px on screen before the fog has swallowed it, across or
//     up (Yui).
//
// Every crown rolls its dice whether or not it is planted, and every grove
// rolls the same number of dice for every crown it could have had, so a
// refusal never moves another grove.
// ————————————————————————————————————————————————————————————————

/** The platform camera's mount (cctvMount.ts) and the platform's inner edge (platformGeom.ts), as the pose views need them. */
const CCTV = { lateral: CCTV_LATERAL, back: CCTV_BACK, inner: PLATFORM_GEOM.inner, ...CCTV_AIM }

export interface Vec2 {
  x: number
  z: number
}
export interface Vec3 extends Vec2 {
  y: number
}

/** What the layout asks of the world. Scenery passes the real things; the test passes the same. */
export interface GroveWorld {
  length: number
  pointAt(t: number): Vec3
  tangentAt(t: number): Vec3
  trenchDepthAt(t: number): number
  /** Loop fraction of every station marker, in ring order. */
  markers: readonly number[]
  /** Zone tier of each station (its stretch runs from its marker to the next). */
  tiers: readonly ('quiet' | 'mid' | 'urban')[]
  /** Whether each station is a bay station (Kamakura, Enoshima, Kobe): its poses must see no grove either. */
  bay: readonly boolean[]
  /** Whether each station's doors (and platform, and platform camera) are on the driver's left. */
  doorLeft: readonly boolean[]
  /** Ground height at a plan point `off` units (signed) from the line at `t`. */
  groundAt(t: number, off: number, x: number, z: number): number
  /** Station shells and authored ground (ShellClearance.propBlocked). */
  propBlocked(x: number, z: number, r: number): boolean
  /** The mountain road. */
  nearRoad(x: number, z: number, r: number): boolean
  /** Houses as built: plan centre and the disc that holds the whole yard. */
  houses: readonly GroveHouse[]
  /** The driver's sight targets (stations, crossing, portals, boards). */
  sights: readonly SightTarget[]
  /** Loop fraction of the hill's crest (its own wood and walls live within HILL_WINDOW). */
  hillCenter: number
  /** Index of Nara in `markers`. */
  naraIndex: number
}

export interface GroveHouse {
  x: number
  z: number
  reach: number
  /** Loop fraction and signed offset (driver's right positive) of the house. */
  t: number
  off: number
}

/** One thing the driver must see, from `reach` units of line before it (both ways when `both`). */
export interface SightTarget {
  kind: 'station' | 'crossing' | 'portal' | 'board'
  t: number
  points: readonly Vec3[]
  reach: number
  both: boolean
}

export type GroveKind = 'zoki' | 'yashiki'

export interface GroveCrown {
  x: number
  z: number
  /** Centre height of the blob. */
  y: number
  /** Radii of the blob (scale of the unit crown). */
  rx: number
  ry: number
  rz: number
  yaw: number
  /** HSL of its spring colour. */
  h: number
  s: number
  l: number
  /** Lowest ground under its base ring (what the vertex test sinks it below). */
  ground: number
}

export interface Grove {
  kind: GroveKind
  t: number
  /** For 屋敷林: the house it shelters. */
  house?: GroveHouse
  crowns: GroveCrown[]
}

export interface GroveChunk {
  /** The open run of the ring this chunk covers (loop fractions). */
  t0: number
  t1: number
  groves: Grove[]
}

export interface GroveLayout {
  chunks: GroveChunk[]
  /** Crowns rolled and refused, by reason (dev report). */
  refused: Record<string, number>
}

/** Every number the rules use, in one place. */
export const GROVE_RULES = Object.freeze({
  /** Keep this far (plan) from every station marker: the platform's far corner is 37 out, plus its 20 u, plus margin. Shells and vignettes are asked separately (propBlocked). */
  stationClear: 100,
  /**
   * How far a pose camera can see a crown: the longest fog of the day
   * (1600 at noon) with NO haze multiplier — `?air=legacy`, a rung of the
   * C2 ladder, sets it to 1, and anywhere else it only shortens the reach.
   */
  viewReach: 1600,
  /**
   * Where the pose cameras of a station stand: the two distances every
   * measured pose uses (capture harness, cost table and blind sessions) —
   * 300 u before the marker (approach) and on it (stopped).
   */
  poseDistances: [300, 0] as const,
  /**
   * Half the widest horizontal lens of each camera, plus 5° of margin: the
   * fitted cab and orbit lens never exceeds 94.66° across (framing.ts), the
   * platform camera's 95° vertical is 134° across at the widest phone.
   */
  cabHalfDeg: 52,
  exteriorHalfDeg: 52,
  platformHalfDeg: 72,
  /** Vertical lens of each, for the size on screen: the fitted cab/orbit lens at the widest phone, and the CCTV's fixed one. */
  cabFovDeg: 53,
  platformFovDeg: 95,
  /**
   * Under this many pixels tall (on the 370 px frame) a crown is not drawn
   * at all (Scenery.beforeRender), whatever the fog: across the ring, at the
   * edge of the platform camera's 134° lens, it is a speck. Kept at 1 so
   * dropping one can change at most a speck at the edge of a wide lens;
   * Yui's 3 px rule (below) is about what is PLANTED, and holds on-axis to
   * the max view depth.
   */
  minDrawPx: 1,
  /** The hill crest round Kiyomizu (its station grove, walls and maples) is left alone; the road is asked separately. */
  hillWindow: spanKm(0.77),
  /** 雑木林 sits beyond the house rows and the corridor. */
  zokiOff: [60, 220] as const,
  /** No crown edge nearer the line than this. */
  crownMinOff: 42,
  /** Crowns per 雑木林. */
  zokiCrowns: [10, 40] as const,
  /** A grove's mean crown height: never under what keeps its lowest crown (edge, −30 %) 3 px tall at the max view depth. */
  heightOverR: 1.6,
  /** Crowns per 屋敷林. */
  yashikiCrowns: [4, 7] as const,
  /** Candidate spacing along the quiet stretches (loop fraction), per side. */
  step: spanKm(0.27),
  /** Share of candidates that become a grove. */
  keep: 0.7,
  /** Share of quiet houses that get a windbreak. */
  yashikiShare: 0.3,
  /** Unit crown: base ring height (flattened), as a fraction of the vertical radius. */
  baseRing: -0.35,
  /** How far below the lowest ground under it the base ring goes. */
  sink: 1.0,
  /** Height spread inside a grove: the first two crowns take the extremes. */
  heightSpread: 0.3,
  /** The view used for the 3 px rule: cab lens (53° vertical) on a 370 px tall frame… */
  vfovDeg: 53,
  screenPx: 370,
  /** …at the depth where the noon fog has taken 95 % of the colour (220…1600, smoothstep). */
  maxViewDepth: 1407,
  minPx: 3,
  /**
   * The Nara approach: its pose eye 300 u before the marker, ±36° (central
   * 60 % of a 94° frame and margin), out to where the ground haze has taken
   * all of it at 10:30 (fog ≈ 1517 at 10:30, ×1.40 near the ground: ≈ 1080 u;
   * past it a crown is the exact fog colour of the meadow behind it).
   * Deliberately NOT the worst case: under `?air=legacy` (a rung of the C2
   * ladder, multiplier 1) crowns 1080-1520 u up the line come back as
   * fog-veiled shapes in that frame. Taking 1520 instead empties Koyasan →
   * Uji — the very stretch takayama-cab-day looks down — for a fuse that is
   * only pulled in an emergency. The pose cameras of the other stations
   * (poseViews) DO take the worst case: there it is a draw, not a tint.
   */
  naraEyeBefore: 300,
  naraHalfAngleDeg: 36,
  naraRange: 1120,
})

/** Projected diameter in px of a crown of plan radius `r` at the rule's max view depth. */
export function crownPixels(r: number): number {
  const f = GROVE_RULES.screenPx / (2 * Math.tan(((GROVE_RULES.vfovDeg / 2) * Math.PI) / 180))
  return ((2 * r) / GROVE_RULES.maxViewDepth) * f
}
/** Smallest plan radius that keeps 3 px there. */
export const MIN_CROWN_R = (() => {
  let r = 1
  while (crownPixels(r) < GROVE_RULES.minPx) r += 0.05
  return r
})()
/** A crown's largest dimension on screen (what the 1 px draw cut reads): across, or up out of the ground. */
export function crownSize(rx: number, ry: number, rz: number): number {
  return Math.max(2 * rx, 2 * rz, emergentHeight(ry))
}
/** How tall a crown stands over the lowest ground under it: from its sunk base ring to its top. */
export function emergentHeight(ry: number): number {
  return (CROWN_TOP - GROVE_RULES.baseRing) * ry - GROVE_RULES.sink
}
/**
 * Smallest vertical radius that keeps 3 px UP as well as across: the crown
 * must stand 2 × MIN_CROWN_R over the ground. The first cut checked only
 * the plan radius, and 112 of its 160 crowns stood 5 u out of the ground —
 * 1.4 px at the max view depth, the edge that twinkles.
 */
export const MIN_CROWN_RY = (2 * MIN_CROWN_R + GROVE_RULES.sink) / (unitCrownTop() - GROVE_RULES.baseRing)
function unitCrownTop(): number {
  const { position } = groveCrownArrays()
  let top = -Infinity
  for (let i = 1; i < position.length; i += 3) top = Math.max(top, position[i])
  return top
}
/** The unit crown's highest point (its lumps push it past 1). */
export const CROWN_TOP = unitCrownTop()

const wrap01 = (t: number) => ((t % 1) + 1) % 1
/** Signed shortest loop-fraction distance a − b. */
const dT = (a: number, b: number) => {
  const d = wrap01(a - b)
  return d > 0.5 ? d - 1 : d
}

function stationOf(world: GroveWorld, t: number): number {
  const tt = wrap01(t)
  for (let s = world.markers.length - 1; s >= 0; s--) if (world.markers[s] <= tt) return s
  return world.markers.length - 1
}

/** Whether loop fraction `t` may hold a grove at all (tier, hill crest, trench). The other stations' cameras are asked per crown (inPoseView). */
export function groveArcOpen(world: GroveWorld, t: number): boolean {
  const s = stationOf(world, t)
  if (world.tiers[s] !== 'quiet') return false
  if (Math.abs(dT(t, world.hillCenter)) < GROVE_RULES.hillWindow) return false
  if (world.trenchDepthAt(t) > 0.01) return false
  return true
}

/** Plan distance from point p to segment ab. */
export function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x
  const abz = b.z - a.z
  const l2 = abx * abx + abz * abz
  let u = l2 > 0 ? ((p.x - a.x) * abx + (p.z - a.z) * abz) / l2 : 0
  u = Math.max(0, Math.min(1, u))
  return Math.hypot(p.x - (a.x + abx * u), p.z - (a.z + abz * u))
}

/** The sight lines of one target: eye points every 15 u over its reach (one or both ways), each to every target point. */
export function sightSegments(world: GroveWorld, target: SightTarget): [Vec3, Vec3][] {
  const out: [Vec3, Vec3][] = []
  for (const dir of target.both ? [-1, 1] : [-1]) {
    for (let d = 15; d <= target.reach; d += 15) {
      const p = world.pointAt(wrap01(target.t + (dir * d) / world.length))
      const eye = { x: p.x, y: p.y + 3.4, z: p.z }
      for (const q of target.points) out.push([eye, q])
    }
  }
  return out
}

interface IndexedSegment {
  a: Vec3
  b: Vec3
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** The Nara pose eye and heading. */
export function naraEye(world: GroveWorld): { eye: Vec3; hx: number; hz: number } {
  const t = wrap01(world.markers[world.naraIndex] - GROVE_RULES.naraEyeBefore / world.length)
  const p = world.pointAt(t)
  const tan = world.tangentAt(t)
  const l = Math.hypot(tan.x, tan.z)
  return { eye: { x: p.x, y: p.y + 3.4, z: p.z }, hx: tan.x / l, hz: tan.z / l }
}

/** Whether a disc of radius r at (x, z) shows in the central cone of the Nara approach. */
export function inNaraCone(world: GroveWorld, x: number, z: number, r: number, cone = naraEye(world)): boolean {
  const dx = x - cone.eye.x
  const dz = z - cone.eye.z
  const d = Math.hypot(dx, dz)
  if (d > GROVE_RULES.naraRange + r) return false
  if (d <= r) return true
  const ahead = (dx * cone.hx + dz * cone.hz) / d
  const half = (GROVE_RULES.naraHalfAngleDeg * Math.PI) / 180 + Math.asin(Math.min(1, r / d))
  return ahead > Math.cos(half)
}

/** Disc vs the world's hard exclusions (everything but the sight lines). */
function discBlocked(world: GroveWorld, stations: readonly Vec2[], x: number, z: number, r: number, size: number, t: number, ownHouse: GroveHouse | null, cone: ReturnType<typeof naraEye>): string | null {
  const stationClear = GROVE_RULES.stationClear + r
  for (const p of stations) {
    const dx = p.x - x
    const dz = p.z - z
    if (dx * dx + dz * dz < stationClear * stationClear) return 'station'
  }
  if (world.propBlocked(x, z, r)) return 'shell'
  if (world.nearRoad(x, z, r + 4)) return 'road'
  for (const h of world.houses) {
    if (Math.abs(h.x - x) > 60 || Math.abs(h.z - z) > 60) continue
    // Its own house: the crown may overhang the yard, never the walls (≈ 60 % of the yard disc).
    const clear = h === ownHouse ? h.reach * 0.6 + r * 0.8 : h.reach + r + 2
    if (Math.hypot(h.x - x, h.z - z) < clear) return 'house'
  }
  // Nearest point of the line: the crown edge stays outside the corridor band.
  const p = world.pointAt(t)
  if (Math.hypot(p.x - x, p.z - z) - r < GROVE_RULES.crownMinOff && !ownHouse) return 'corridor'
  if (inNaraCone(world, x, z, r, cone)) return 'nara'
  if (inPoseView(world, x, z, r, size)) return 'pose-view'
  return null
}

/**
 * The outside orbit's resting yaw (Game.ts EXT_DEFAULT_YAW, the one every
 * pose uses) and its fixed distance and elevation. Copied, not imported:
 * Game cannot load under node. The 66-pose measurement is what checks it.
 */
export const EXTERIOR_REST = Object.freeze({ yaw: -(Math.PI - 0.55), distance: 36, pitch: 0.42 })

/** One camera of one pose: where it stands (plan), where it looks (unit, plan), how wide. */
export interface PoseView {
  x: number
  z: number
  hx: number
  hz: number
  /** Half the horizontal angle it can see, radians. */
  half: number
  /** Pixels per unit of size per unit of distance on the 370 px frame (screenPx / 2 tan(fov/2)). */
  focal: number
}

/** Pixels per unit of size at unit distance, for a vertical lens on the rule's frame. */
export function focalPx(fovDeg: number, screenPx: number = GROVE_RULES.screenPx): number {
  return screenPx / (2 * Math.tan(((fovDeg / 2) * Math.PI) / 180))
}

const poseViewCache = new WeakMap<GroveWorld, PoseView[]>()
/**
 * The pose cameras of every urban or bay station (the acta's «0 en las poses
 * urban y bay») — cab, outside orbit and platform camera, aimed the way the
 * game aims them at rest, at the distances the poses use. A crown none of them can see before the fog has
 * it costs those poses nothing. The first cut kept 1,500 u in a straight
 * line from every point within 400 u of each urban or bay station instead,
 * which is most of the ring: only Takayama→Uji was left, and the plain
 * stayed empty everywhere else.
 *
 * What this does NOT promise: a camera swung round by hand, or a train
 * between poses, can see a grove at the fog's edge from a station that is
 * urban or bay, or from any pose of a mid station (Tokyo, Yokohama…). That
 * is inside the package's own ceiling (≤ 2 grove draws from
 * anywhere, the in-view bound) — the 0 is for the measured poses, which are
 * D2-2's budget.
 */
export function poseViews(world: GroveWorld): PoseView[] {
  let views = poseViewCache.get(world)
  if (views) return views
  views = []
  const R = GROVE_RULES
  const deg = Math.PI / 180
  const ext = EXTERIOR_REST
  for (let i = 0; i < world.markers.length; i++) {
    if (world.tiers[i] !== 'urban' && !world.bay[i]) continue
    for (const d of R.poseDistances) {
      const t = wrap01(world.markers[i] - d / world.length)
      const p = world.pointAt(t)
      const tan = world.tangentAt(t)
      const l = Math.hypot(tan.x, tan.z)
      const tx = tan.x / l
      const tz = tan.z / l
      // The cab looks down the line.
      views.push({ x: p.x, z: p.z, hx: tx, hz: tz, half: R.cabHalfDeg * deg, focal: focalPx(R.cabFovDeg) })
      // The orbit: eye at focus + (n cos yaw + T sin yaw)·dist, n = (Tz, −Tx), looking back at the train.
      const ox = tz * Math.cos(ext.yaw) + tx * Math.sin(ext.yaw)
      const oz = -tx * Math.cos(ext.yaw) + tz * Math.sin(ext.yaw)
      const reach = ext.distance * Math.cos(ext.pitch)
      views.push({ x: p.x + ox * reach, z: p.z + oz * reach, hx: -ox, hz: -oz, half: R.exteriorHalfDeg * deg, focal: focalPx(R.cabFovDeg) })
    }
    // The platform camera (Game: the CCTV mount, cctvMount.ts), on the door side.
    const t = world.markers[i]
    const p = world.pointAt(t)
    const tan = world.tangentAt(t)
    const l = Math.hypot(tan.x, tan.z)
    const tx = tan.x / l
    const tz = tan.z / l
    const side = world.doorLeft[i] ? 1 : -1
    const nx = tz * side
    const nz = -tx * side
    const ex = p.x + nx * CCTV.lateral - tx * CCTV.back
    const ez = p.z + nz * CCTV.lateral - tz * CCTV.back
    const ax = p.x + nx * (CCTV.inner + CCTV.insideEdge) + tx * CCTV.back * CCTV.aheadFraction - ex
    const az = p.z + nz * (CCTV.inner + CCTV.insideEdge) + tz * CCTV.back * CCTV.aheadFraction - ez
    const al = Math.hypot(ax, az)
    views.push({ x: ex, z: ez, hx: ax / al, hz: az / al, half: R.platformHalfDeg * deg, focal: focalPx(R.platformFovDeg) })
  }
  poseViewCache.set(world, views)
  return views
}

/**
 * Whether any pose camera of an urban or bay station draws a crown of
 * plan radius r and largest size `size` at (x, z): in its lens, before the
 * fog takes it (by depth, as three fogs) and not under minDrawPx (by
 * distance) — the two tests Scenery.beforeRender makes every frame.
 */
export function inPoseView(world: GroveWorld, x: number, z: number, r: number, size = 2 * r): boolean {
  for (const v of poseViews(world)) {
    const dx = x - v.x
    const dz = z - v.z
    const d = Math.hypot(dx, dz)
    if (d <= r) return true
    const depth = dx * v.hx + dz * v.hz
    if (depth - r > GROVE_RULES.viewReach) continue
    if ((size / (d - r)) * v.focal < GROVE_RULES.minDrawPx) continue
    const half = v.half + Math.asin(Math.min(1, r / d))
    if (half >= Math.PI) return true
    if (depth / d > Math.cos(half)) return true
  }
  return false
}

/**
 * The layout. `rng` is the 'groves' stream. The dice per grove are fixed:
 * 7 for the grove, then 7 for each of zokiCrowns[1] crowns — planted or not.
 * The dice per house are 2, then 7 for each of yashikiCrowns[1] crowns.
 */
export function layoutGroves(world: GroveWorld, rng: () => number): GroveLayout {
  const refused: Record<string, number> = {}
  const refuse = (why: string) => (refused[why] = (refused[why] ?? 0) + 1)
  const cone = naraEye(world)
  const stations = world.markers.map((m) => world.pointAt(m))
  const segs: IndexedSegment[] = []
  for (const target of world.sights) {
    for (const [a, b] of sightSegments(world, target)) {
      segs.push({ a, b, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) })
    }
  }
  const blocksSight = (x: number, z: number, r: number) => {
    for (const s of segs) {
      if (x + r < s.minX || x - r > s.maxX || z + r < s.minZ || z - r > s.maxZ) continue
      if (segmentDistance({ x, z }, s.a, s.b) < r + 1) return true
    }
    return false
  }
  const groves: Grove[] = []
  const placedDiscs: { x: number; z: number; r: number }[] = []
  const overlapsGrove = (x: number, z: number, r: number) => placedDiscs.some((d) => Math.hypot(d.x - x, d.z - z) < d.r + r - 2)

  const plantCrown = (
    grove: Grove,
    t: number,
    off: number,
    x: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    yaw: number,
    hsl: [number, number, number],
    ownHouse: GroveHouse | null,
  ): boolean => {
    const r = Math.max(rx, rz)
    const why = discBlocked(world, stations, x, z, r, crownSize(rx, ry, rz), t, ownHouse, cone) ?? (blocksSight(x, z, r) ? 'sight' : null)
    if (why) {
      refuse(why)
      return false
    }
    // Lowest ground under the base ring: the centre and twelve points just
    // outside it, each at its own offset from the line (the embankment slopes).
    const p = world.pointAt(t)
    const tan = world.tangentAt(t)
    const tl = Math.hypot(tan.x, tan.z)
    const nx = -tan.z / tl
    const nz = tan.x / tl
    let ground = world.groundAt(t, off, x, z)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      const sx = x + Math.cos(a) * r * 1.1
      const sz = z + Math.sin(a) * r * 1.1
      ground = Math.min(ground, world.groundAt(t, (sx - p.x) * nx + (sz - p.z) * nz, sx, sz))
    }
    const baseY = ground - GROVE_RULES.sink
    grove.crowns.push({ x, z, y: baseY - GROVE_RULES.baseRing * ry, rx, ry, rz, yaw, h: hsl[0], s: hsl[1], l: hsl[2], ground })
    return true
  }

  // ——— 雑木林: candidates along the quiet stretches, both sides ———
  for (let c = 0, t = 0; t < 1; c++, t = c * GROVE_RULES.step) {
    for (const side of [1, -1]) {
      // The grove's own dice, rolled for every candidate.
      const keepRoll = rng()
      const offRoll = rng()
      const countRoll = rng()
      const spreadRoll = rng()
      const alongRoll = rng()
      const hueRoll = rng()
      const sizeRoll = rng()
      const tc = wrap01(t + (alongRoll - 0.5) * GROVE_RULES.step * 0.8)
      const n = Math.round(GROVE_RULES.zokiCrowns[0] + countRoll * (GROVE_RULES.zokiCrowns[1] - GROVE_RULES.zokiCrowns[0]))
      const crownDice: number[][] = []
      for (let k = 0; k < GROVE_RULES.zokiCrowns[1]; k++) crownDice.push([rng(), rng(), rng(), rng(), rng(), rng(), rng()])
      if (keepRoll > GROVE_RULES.keep || !groveArcOpen(world, tc)) continue
      const off = GROVE_RULES.zokiOff[0] + offRoll * (GROVE_RULES.zokiOff[1] - GROVE_RULES.zokiOff[0])
      const p = world.pointAt(tc)
      const tan = world.tangentAt(tc)
      const tl = Math.hypot(tan.x, tan.z)
      const ax = tan.x / tl
      const az = tan.z / tl
      // Driver's right (Scenery's `normal`).
      const nx = -az
      const nz = ax
      const cx = p.x + nx * side * off
      const cz = p.z + nz * side * off
      // Broad crowns: the triangles in view are the ceiling (18k), so each
      // crown should cover ground — fewer, bigger oaks make more wood per
      // triangle than many small ones.
      const meanR = MIN_CROWN_R + 1.5 + sizeRoll * 2.5
      // The grove's mean crown height: tall enough that its lowest crown (an
      // edge crown at −30 %) still stands 3 px tall at the max view depth.
      const meanH = Math.max(GROVE_RULES.heightOverR * meanR, MIN_CROWN_RY / ((1 - GROVE_RULES.heightSpread) * 0.9))
      // The mass: an ellipse laid along the line, sized so crowns overlap by about a third.
      const area = n * Math.PI * meanR * meanR * 0.42
      const along = Math.sqrt(area / Math.PI) * (1.2 + spreadRoll * 0.8)
      const across = area / (Math.PI * along)
      const extent = Math.max(along, across) + meanR * 1.3
      if (overlapsGrove(cx, cz, extent)) {
        refuse('grove-overlap')
        continue
      }
      const grove: Grove = { kind: 'zoki', t: tc, crowns: [] }
      const baseH = 0.24 + hueRoll * 0.1
      for (let k = 0; k < n; k++) {
        const [u, v, sr, hr, yr, hh, ll] = crownDice[k]
        // Uniform in the ellipse.
        const rad = Math.sqrt(u)
        const ang = v * Math.PI * 2
        const lx = Math.cos(ang) * rad * along
        const lz = Math.sin(ang) * rad * across
        const x = cx + ax * lx + nx * lz
        const z = cz + az * lx + nz * lz
        // Never under the 3 px radius, in either plan axis.
        const rx = Math.max(MIN_CROWN_R, meanR * (0.88 + sr * 0.24))
        const rz = Math.max(MIN_CROWN_R, rx * (0.85 + yr * 0.3))
        // Height spread ±30 % round the grove's mean, the first two crowns pinned to the ends.
        const hf = k === 0 ? 1 - GROVE_RULES.heightSpread : k === 1 ? 1 + GROVE_RULES.heightSpread : 1 + (hr * 2 - 1) * GROVE_RULES.heightSpread
        // Trees, not bushes: the mass stands 10-14 u over the meadow, twice a house.
        // …and the middle of the mass stands a little taller than its edge (a wood, not a hedge).
        const ry = Math.max(MIN_CROWN_RY, meanH * hf * (1.1 - 0.2 * rad))
        const crownOff = (x - p.x) * nx + (z - p.z) * nz
        // Dark: inside the band between pine-foliage (≈0.01 linear) and the
        // scrub (≈0.2-0.35), so the mass reads darker than the meadow round
        // it — the first cut sat at the scrub's own value and a low sun
        // turned it to beige bales (kiyomizu-exterior-dusk).
        plantCrown(grove, tc, crownOff, x, z, rx, ry, rz, yr * Math.PI * 2, [baseH + hh * 0.03, 0.4 + hh * 0.08, 0.05 + ll * 0.025], null)
      }
      if (grove.crowns.length < GROVE_RULES.zokiCrowns[0]) {
        refuse('grove-too-thin')
        continue
      }
      groves.push(grove)
      placedDiscs.push({ x: cx, z: cz, r: extent })
    }
  }

  // ——— 屋敷林: on the north and west of existing quiet houses ———
  for (const house of world.houses) {
    const plantRoll = rng()
    const countRoll = rng()
    const crownDice: number[][] = []
    for (let k = 0; k < GROVE_RULES.yashikiCrowns[1]; k++) crownDice.push([rng(), rng(), rng(), rng(), rng(), rng(), rng()])
    if (plantRoll > GROVE_RULES.yashikiShare || !groveArcOpen(world, house.t)) continue
    if (overlapsGrove(house.x, house.z, house.reach + MIN_CROWN_R * 2.5)) continue
    const n = Math.round(GROVE_RULES.yashikiCrowns[0] + countRoll * (GROVE_RULES.yashikiCrowns[1] - GROVE_RULES.yashikiCrowns[0]))
    const grove: Grove = { kind: 'yashiki', t: house.t, house, crowns: [] }
    const p = world.pointAt(house.t)
    const tan = world.tangentAt(house.t)
    const tl = Math.hypot(tan.x, tan.z)
    const nx = -tan.z / tl
    const nz = tan.x / tl
    const sideSign = Math.sign(house.off) || 1
    for (let k = 0; k < n; k++) {
      const [u, , sr, hr, yr, hh, ll] = crownDice[k]
      // An L from due west (θ = π) round to due north (θ = −π/2, north is −z).
      const theta = Math.PI + (n === 1 ? 0.5 : k / (n - 1)) * (Math.PI / 2) + (u - 0.5) * 0.15
      const rx = MIN_CROWN_R * (1 + sr * 0.15)
      const dist = house.reach * 0.6 + rx * 0.85
      const x = house.x + Math.cos(theta) * dist
      const z = house.z + Math.sin(theta) * dist
      // Behind or beside the house, never between it and the line.
      const crownOff = (x - p.x) * nx + (z - p.z) * nz
      if (crownOff * sideSign < Math.abs(house.off) - 2) {
        refuse('yashiki-trackside')
        continue
      }
      const ry = Math.max(MIN_CROWN_RY, rx * (1.5 + hr * 0.4))
      plantCrown(grove, house.t, crownOff, x, z, rx, ry, rx, yr * Math.PI * 2, [0.3 + hh * 0.05, 0.32, 0.04 + ll * 0.02], house)
    }
    if (grove.crowns.length >= 2) {
      groves.push(grove)
      placedDiscs.push({ x: house.x, z: house.z, r: house.reach + MIN_CROWN_R * 2.5 })
    } else refuse('yashiki-too-thin')
  }

  // ——— Chunks: one mesh per open run of the ring ———
  const runs = openRuns(world)
  const byRun = new Map<number, Grove[]>()
  for (const g of groves) {
    // The run that holds it (or the nearest, at a sampled edge).
    let key = runs.findIndex((r) => inRun(r, g.t))
    if (key < 0) key = runs.reduce((best, r, i) => (Math.min(Math.abs(dT(g.t, r[0])), Math.abs(dT(g.t, r[1]))) < Math.min(Math.abs(dT(g.t, runs[best][0])), Math.abs(dT(g.t, runs[best][1]))) ? i : best), 0)
    if (!byRun.has(key)) byRun.set(key, [])
    byRun.get(key)!.push(g)
  }
  let chunks: GroveChunk[] = [...byRun.keys()].sort((a, b) => a - b).map((k) => ({ t0: runs[k][0], t1: runs[k][1], groves: byRun.get(k)! }))
  // The triangle ceiling in view: while some point of the line can see more
  // than GROVE_TRIANGLES_IN_VIEW, the smallest 雑木林 goes (no dice: by
  // size, then by place; windbreaks only when no coppice is left), so what
  // is left is the big masses.
  for (;;) {
    if (inViewBound(world, chunkSpheres({ chunks, refused })).triangles <= GROVE_TRIANGLES_IN_VIEW) break
    let worst: { c: number; g: number; n: number; t: number } | null = null
    chunks.forEach((c, ci) =>
      c.groves.forEach((g, gi) => {
        // Windbreaks last: they are small by nature, and the only 屋敷林 there is.
        const n = g.crowns.length + (g.kind === 'yashiki' ? 1000 : 0)
        if (!worst || n < worst.n || (n === worst.n && g.t > worst.t)) worst = { c: ci, g: gi, n, t: g.t }
      }),
    )
    if (!worst) break
    const { c, g } = worst as { c: number; g: number }
    refuse('triangles-in-view')
    chunks[c] = { ...chunks[c], groves: chunks[c].groves.filter((_, i) => i !== g) }
    chunks = chunks.filter((ch) => ch.groves.length > 0)
  }
  // One mesh per run, unless more than GROVE_DRAWS_IN_VIEW of them can be in
  // view from one point of the line: then the two nearest neighbours share a
  // mesh, until none can.
  while (chunks.length > 1 && inViewBound(world, chunkSpheres({ chunks, refused })).draws > GROVE_DRAWS_IN_VIEW) {
    let best = 0
    let gap = Infinity
    for (let i = 0; i + 1 < chunks.length; i++) {
      const g = chunks[i + 1].t0 - chunks[i].t1
      if (g < gap) {
        gap = g
        best = i
      }
    }
    const [a, b] = [chunks[best], chunks[best + 1]]
    chunks = [...chunks.slice(0, best), { t0: a.t0, t1: b.t1, groves: [...a.groves, ...b.groves] }, ...chunks.slice(best + 2)]
  }
  return { chunks, refused }
}

/** The acta's ceilings on grove draws and triangles in view (groveContract.ts holds the rest of the budget). */
export const GROVE_DRAWS_IN_VIEW = 2
export const GROVE_TRIANGLES_IN_VIEW = 18_000

/** The furthest the draw-distance pass keeps a grove: 1.08 × the longest open-air fog (1600 at noon). */
export const GROVE_VIEW_CUT = 1.08 * 1600

export interface ChunkSphere {
  x: number
  z: number
  r: number
  triangles: number
}

/** Plan bounding circle and triangle count of each chunk of a layout. */
export function chunkSpheres(layout: GroveLayout): ChunkSphere[] {
  return layout.chunks.map((c) => {
    const crowns = c.groves.flatMap((g) => g.crowns)
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const k of crowns) {
      minX = Math.min(minX, k.x - k.rx)
      maxX = Math.max(maxX, k.x + k.rx)
      minZ = Math.min(minZ, k.z - k.rz)
      maxZ = Math.max(maxZ, k.z + k.rz)
    }
    const x = (minX + maxX) / 2
    const z = (minZ + maxZ) / 2
    let r = 0
    for (const k of crowns) r = Math.max(r, Math.hypot(k.x - x, k.z - z) + Math.max(k.rx, k.rz))
    return { x, z, r, triangles: crowns.length * GROVE_CROWN_TRIANGLES }
  })
}

/**
 * The in-view bound: from every 25 u of the line, the chunks whose bounding
 * circle comes within the cut, in ANY direction (so it holds for the cab,
 * the outside orbit and the platform camera alike) — the worst count and
 * the worst sum of triangles.
 */
export function inViewBound(world: Pick<GroveWorld, 'length' | 'pointAt'>, spheres: readonly ChunkSphere[], cut = GROVE_VIEW_CUT): { draws: number; triangles: number } {
  let draws = 0
  let triangles = 0
  const step = 25 / world.length
  for (let t = 0; t < 1; t += step) {
    const p = world.pointAt(t)
    let d = 0
    let tri = 0
    for (const s of spheres) {
      if (Math.hypot(s.x - p.x, s.z - p.z) - s.r <= cut) {
        d++
        tri += s.triangles
      }
    }
    draws = Math.max(draws, d)
    triangles = Math.max(triangles, tri)
  }
  return { draws, triangles }
}

/**
 * Every crown that crosses a driver's sight line (Diego, Lena): the world's
 * own targets — every station, every lineside board as built, the level
 * crossing and the tunnel portals — and, for any sign anyone may yet put on
 * the line, a target every 50 u at 8 u either side, read from 300 u. The
 * layout refuses the first kind as it plants; this counts what got through,
 * and the builder's contract demands 0.
 */
export function sightOcclusions(world: GroveWorld, layout: GroveLayout): number {
  const crowns = layout.chunks.flatMap((c) => c.groves.flatMap((g) => g.crowns))
  const segs: [Vec3, Vec3][] = []
  for (const target of world.sights) segs.push(...sightSegments(world, target))
  for (let d0 = 0; d0 < world.length; d0 += 50) {
    const t = d0 / world.length
    const p = world.pointAt(t)
    const tan = world.tangentAt(t)
    const l = Math.hypot(tan.x, tan.z)
    for (const off of [-8, 8]) {
      const q = { x: p.x - (tan.z / l) * off, y: p.y + 2, z: p.z + (tan.x / l) * off }
      for (let d = 15; d <= 300; d += 15) {
        const e = world.pointAt(wrap01(t - d / world.length))
        segs.push([{ x: e.x, y: e.y + 3.4, z: e.z }, q])
      }
    }
  }
  let n = 0
  for (const k of crowns) {
    const r = Math.max(k.rx, k.rz)
    for (const [a, b] of segs) {
      if (k.x + r < Math.min(a.x, b.x) || k.x - r > Math.max(a.x, b.x) || k.z + r < Math.min(a.z, b.z) || k.z - r > Math.max(a.z, b.z)) continue
      if (segmentDistance(k, a, b) < r) {
        n++
        break
      }
    }
  }
  return n
}

/** The ring's open arcs [t0, t1) where groves may stand (GROVE_RULES, groveArcOpen), in ring order. */
export function openRuns(world: GroveWorld, step = 0.0005): [number, number][] {
  const runs: [number, number][] = []
  let start = -1
  for (let t = 0; t < 1 + step; t += step) {
    const open = t < 1 && groveArcOpen(world, t)
    if (open && start < 0) start = t
    if (!open && start >= 0) {
      runs.push([start, t])
      start = -1
    }
  }
  return runs
}
const inRun = (r: [number, number], t: number) => wrap01(t) >= r[0] - 1e-9 && wrap01(t) < r[1] + 1e-9

/** Whether a crown sits in the north-west quadrant of its house (west = −x, north = −z), within `slack` radians. */
export function northWestOf(house: Vec2, crown: Vec2, slack = 0.1): boolean {
  const theta = Math.atan2(crown.z - house.z, crown.x - house.x) // −π…π
  // NW quadrant: θ ∈ [−π, −π/2] ∪ {π}.
  const a = theta > 0 ? theta - 2 * Math.PI : theta
  return a >= -Math.PI - slack && a <= -Math.PI / 2 + slack
}

// ——— The unit crown ———————————————————————————————————————————————

/**
 * The blob every crown is, as plain arrays: an icosphere subdivided once
 * (42 shared vertices, so it shades round — the 12-vertex icosahedron of the
 * first cut showed its facets and read as a boulder), each vertex pushed in
 * or out by a fixed amount (artwork, not a die), the lower vertices
 * flattened onto a ring at GROVE_RULES.baseRing — the base that is sunk into
 * the ground — and the faces lying wholly in that ring dropped: they are
 * under the ground in every crown, so they would only cost triangles.
 */
export function groveCrownArrays(): { position: Float32Array; index: Uint16Array } {
  const g = (1 + Math.sqrt(5)) / 2
  const verts: number[][] = [
    [-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0],
    [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g],
    [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z)
    return [x / l, y / l, z / l]
  })
  const base = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ]
  const mid = new Map<string, number>()
  const midpoint = (a: number, b: number) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    let i = mid.get(key)
    if (i === undefined) {
      const [ax, ay, az] = verts[a]
      const [bx, by, bz] = verts[b]
      const x = ax + bx
      const y = ay + by
      const z = az + bz
      const l = Math.hypot(x, y, z)
      i = verts.length
      verts.push([x / l, y / l, z / l])
      mid.set(key, i)
    }
    return i
  }
  const faces: number[] = []
  for (let f = 0; f < base.length; f += 3) {
    const [a, b, c] = [base[f], base[f + 1], base[f + 2]]
    const ab = midpoint(a, b)
    const bc = midpoint(b, c)
    const ca = midpoint(c, a)
    faces.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca)
  }
  // Fixed lumpiness per vertex (no dice): the same blob in every world.
  const position = new Float32Array(verts.length * 3)
  const onRing: boolean[] = []
  verts.forEach(([x, y, z], i) => {
    const lump = 1 + 0.07 * Math.sin(i * 2.399 + 0.7) * Math.cos(i * 1.13)
    let px = x * lump
    let py = y * lump
    let pz = z * lump
    onRing[i] = py < GROVE_RULES.baseRing
    if (onRing[i]) {
      // Flatten onto the base ring, pulled out so the skirt meets the ground wide.
      const k = 1.08
      px *= k
      pz *= k
      py = GROVE_RULES.baseRing
    }
    position.set([px, py, pz], i * 3)
  })
  const kept: number[] = []
  for (let f = 0; f < faces.length; f += 3) {
    if (onRing[faces[f]] && onRing[faces[f + 1]] && onRing[faces[f + 2]]) continue
    kept.push(faces[f], faces[f + 1], faces[f + 2])
  }
  return { position, index: new Uint16Array(kept) }
}
export const GROVE_CROWN_TRIANGLES = groveCrownArrays().index.length / 3

/** Every grove crown's crowns, flat, in chunk order: what the meshes hold. */
export function crownsOf(chunk: GroveChunk, kind?: GroveKind): GroveCrown[] {
  return chunk.groves.filter((g) => !kind || g.kind === kind).flatMap((g) => g.crowns)
}

/** The unit crown's base ring (the flattened vertices), for the vertex test. */
export function groveBaseRing(): [number, number, number][] {
  const { position } = groveCrownArrays()
  const out: [number, number, number][] = []
  for (let i = 0; i < position.length; i += 3) if (Math.abs(position[i + 1] - GROVE_RULES.baseRing) < 1e-6) out.push([position[i], position[i + 1], position[i + 2]])
  return out
}
