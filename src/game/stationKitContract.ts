import { PLATFORM_GEOM } from './platformGeom.ts'
import { CCTV_AIM, CCTV_BACK, CCTV_FOV, CCTV_HEIGHT, CCTV_LATERAL } from './cctvMount.ts'
import { focalPixelsFromFov, hysteresis, projectedPixels } from './projectedSize.ts'
import {
  DRIVER_BOARD,
  HANGING_SIGN,
  LAMP_RADIUS,
  LANTERN_RADIUS,
  LED_STRIP,
  PRIMITIVE_TRIANGLES,
  RAIL_LAYER,
  STOPPED_EYE,
  WINDSCREEN_CONE,
  addSlabReading,
  coneTop,
  type KitBuilder,
  type KitPieceOptions,
  type StationKitParams,
  type StationKitRecipe,
  type Vec3,
} from './stationKitRecipe.ts'

// ————————————————————————————————————————————————————————————————
// The StationKit contract: what every family's shell must pass, at all thirty.
//
// Pure, Node-testable, like art021Contract / art023Contract. The recipes run
// through `KitRecorder` (a builder that only writes down pieces) and every
// rule below is a function of those pieces in the station's own unsigned
// frame (see stationKitRecipe.ts). StationKit.ts calls `enforceStationKit`
// with its REAL post-merge report: development throws, production logs and
// keeps the station on screen (AGENTS.md rule 8).
//
// The numbers are the team's (acta §1.3 C1, §2.4) and Haruto's: they are not
// tuning knobs. Changing one is a panel decision, not a code review.
// ————————————————————————————————————————————————————————————————

/**
 * Per-station cost (acta §2.4, «Kit por estación»). `lod0Triangles` is the
 * family's own shell (or a substrate's furniture); the common railway layer
 * the core adds to every kit station has its own `commonTriangles`, in the
 * same solid draw — so a family file written against 2,800 keeps its budget
 * whatever the core lays on the slab, and the real LOD0 is ≤ 3,100.
 */
export const STATIONKIT_BUDGET = {
  lod0Draws: 2,
  lod0Triangles: 2800,
  commonTriangles: 300,
  lod1Draws: 1,
  lod1Triangles: 200,
  textures: 0,
  lights: 0,
} as const

/**
 * Gálibo (Haruto's veto, C1): 0 kit vertices with |x| < 2.2 below y = 7.2.
 * HALF_W (2.15) plus margin, and above the contact wire's envelope. Only a
 * catenary portal may cross the track, and only above this height.
 */
export const GALIBO = { halfWidth: 2.2, height: 7.2 } as const

/** Haruto: canopy overhang ≤ 4.5 from its column row (0.2.3 had 12.4: columns at 13.4, eave at 1.0). */
export const MAX_OVERHANG = 4.5

/**
 * The train's door centres (TrainConsist.DOOR_ZS). Written out because
 * TrainConsist imports three and the canvas makers, which node cannot load;
 * StationKit checks in development that the two lists agree, so this copy
 * cannot drift silently.
 */
export const CONTRACT_DOOR_ZS: readonly number[] = [-23.6, -14.4, -4.6, 4.6, 14.4, 23.6]

/** Where passengers queue at each door (Passengers.ts): unsigned x span, ± along Z, and head height. */
export const DOOR_LANE = { x0: 4.75, x1: 6.3, halfZ: 1.15, height: 2.2 } as const
/** The station master's spot (Passengers.ts: inner + 1.7, z = 29.5). */
export const STATION_MASTER = { x: PLATFORM_GEOM.inner + 1.7, z: 29.5, radius: 0.5 } as const

/** The CCTV mount, in the unsigned frame. */
export const CCTV_EYE: Vec3 = [CCTV_LATERAL, CCTV_HEIGHT, -CCTV_BACK]
const CCTV_TARGET: Vec3 = [PLATFORM_GEOM.inner + CCTV_AIM.insideEdge, CCTV_AIM.up, CCTV_BACK * CCTV_AIM.aheadFraction]

/** Calibration of the CCTV checks. The camera is part of the station volume (AGENTS.md rule 4). */
export const CCTV_RULES = {
  /** Nothing of the kit in this box around the lens: half-widths in X/Z, and how far below/above the eye. */
  mountHalf: 0.8,
  mountBelow: 1.0,
  mountAbove: 0.25,
  /** The frame the coverage is judged in: the capture format (800 × 370). */
  aspect: 800 / 370,
  /** Rays traced through the LOWER half of the base pose (platform, queues, train), per axis. */
  raysU: 41,
  raysV: 16,
  /** Past this the platform camera is looking at the next block anyway. */
  maxDistance: 45,
  /** Share of those rays the kit may stop before they reach the platform floor. */
  maxOccluded: 0.12,
} as const

/**
 * LOD. LOD0 must be on by 300 u at the latest — clear of the arrival
 * announcement at 260 u (Train.ts ARRIVING_ANNOUNCE_DISTANCE), so the swap
 * never lands on the frame the announcement starts — and is judged in
 * PROJECTED size, so a larger screen switches earlier, never later.
 */
export const STATIONKIT_LOD = {
  /** LOD0 is always on within this distance, whatever the screen or lens. */
  lod0MinDistance: 300,
  /** The reference screen: a phone held sideways (780 device px tall) at the cab's 68°. */
  refFovDeg: 68,
  refViewportPx: 780,
  /** The feature the cut is judged on: a canopy bay's depth. */
  featureSize: 10,
  /** Dead band, as a fraction: on at the threshold, off only this much further away. */
  hysteresis: 0.12,
} as const

/** Pixels the feature covers at 300 u on the reference screen: the LOD0 threshold everywhere. */
export const LOD0_ON_PX = projectedPixels(
  STATIONKIT_LOD.featureSize,
  STATIONKIT_LOD.lod0MinDistance,
  focalPixelsFromFov(STATIONKIT_LOD.refFovDeg, STATIONKIT_LOD.refViewportPx),
)

/**
 * The runtime LOD decision, pure so its frontier can be tested: LOD0 within
 * 300 u always, and further out for as long as the shell still covers what it
 * covers at 300 u on the reference phone. Past the fog the whole station is
 * switched off by drawDistance (on view depth, its own exact rule), not here.
 */
export function stationKitLod0(wasLod0: boolean, distance: number, focalPx: number): boolean {
  const L = STATIONKIT_LOD
  if (distance <= L.lod0MinDistance * (wasLod0 ? 1 + L.hysteresis : 1)) return true
  return hysteresis(wasLod0, projectedPixels(L.featureSize, distance, focalPx), LOD0_ON_PX, LOD0_ON_PX * (1 - L.hysteresis))
}

// ————————————————————————————————————————————————————————————————
// Recording a recipe
// ————————————————————————————————————————————————————————————————

export interface KitPiece {
  shape: 'box' | 'cylinder' | 'cone'
  sides: 6 | 8
  /** Cones: top diameter / base diameter, snapped (coneTop); 0 elsewhere. */
  top: number
  center: Vec3
  size: Vec3
  rot: Vec3
  color: number
  glow: boolean
  glass: boolean
  snow: boolean
  rest?: 'slab' | 'ground'
  role?: 'roof' | 'column'
}

/** A builder that writes nothing but the list of pieces. */
export class KitRecorder implements KitBuilder {
  readonly pieces: KitPiece[] = []

  box(center: Vec3, size: Vec3, color: number, o: KitPieceOptions = {}) {
    this.pieces.push(piece('box', 8, center, size, color, o))
  }

  cylinder(center: Vec3, size: Vec3, color: number, o: KitPieceOptions = {}) {
    this.pieces.push(piece('cylinder', o.sides ?? 8, center, size, color, o))
  }

  cone(center: Vec3, size: Vec3, color: number, o: KitPieceOptions = {}) {
    this.pieces.push(piece('cone', o.sides ?? 8, center, size, color, o))
  }
}

function piece(shape: KitPiece['shape'], sides: 6 | 8, center: Vec3, size: Vec3, color: number, o: KitPieceOptions): KitPiece {
  return {
    shape,
    sides,
    top: shape === 'cone' ? coneTop(o.top) : 0,
    center,
    size,
    rot: o.rot ?? [0, 0, 0],
    color,
    glow: o.glow === true,
    glass: o.glass === true,
    snow: o.snow === true,
    rest: o.rest,
    role: o.role,
  }
}

export interface RecordedStation {
  /** 'shell' builds a LOD1; a 'substrate' (furniture under an authored shell) has none. */
  kind: 'shell' | 'substrate'
  /** What is drawn at LOD0: the recipe's own pieces followed by the common layer, one solid draw. */
  lod0: KitPiece[]
  lod1: KitPiece[]
  /** The recipe's own LOD0 pieces (what `lod0Triangles` budgets). */
  own: KitPiece[]
  /** The common railway layer the core added (what `commonTriangles` budgets). */
  common: KitPiece[]
}

/** Everything about the common layer that is not the station's own business. */
export interface RecordOptions {
  kind?: 'shell' | 'substrate'
  /** GFX.boardingMarks (`?boarding=off`). */
  boardingMarks?: boolean
}

/**
 * Runs the recipe, then lays the common railway layer after it — closing
 * each platform end with a fence unless the recipe says it owns that end or
 * already drew something across it. What this returns is exactly what
 * StationKit fuses, so the contract checks what is drawn.
 */
export function recordStation(recipe: StationKitRecipe, params: StationKitParams, options: RecordOptions = {}): RecordedStation {
  const a = new KitRecorder()
  recipe.lod0(a, params)
  const own = a.pieces.slice()
  const c = new KitRecorder()
  addSlabReading(c, params, {
    boardingMarks: options.boardingMarks ?? true,
    fenceArrival: !(recipe.ownsEndFence?.arrival ?? false) && !endFenceOwned(own, -1),
    fenceDeparture: !(recipe.ownsEndFence?.departure ?? false) && !endFenceOwned(own, 1),
  })
  const b = new KitRecorder()
  recipe.lod1(b, params)
  return { kind: options.kind ?? 'shell', lod0: [...own, ...c.pieces], lod1: b.pieces, own, common: c.pieces }
}

/**
 * Pieces lower than this over the walking surface are PAINT, not things: the
 * boarding marks and the edge line. A passenger stands on them and the
 * platform camera sees the floor through them, so the door-lane and CCTV
 * occlusion rules do not count them (and there is no other way for a mark to
 * sit on a door lane, which is the whole point of a boarding mark).
 */
export const PAINT_MAX = 0.03

export function isPaint(p: KitPiece): boolean {
  const b = pieceAabb(p)
  return b.max[1] <= PLATFORM_GEOM.top + PAINT_MAX
}

/**
 * Does the recipe already close the platform end at `end` (−1 arrival,
 * +1 departure)? Yes when what it drew within a metre of that end, at railing
 * height, spans at least 60 % of the slab's depth behind the safety strip — a
 * railing, a wall, a building front. Then the core adds no fence of its own
 * there (two railings a few centimetres apart flicker and read as a mistake).
 */
export function endFenceOwned(pieces: readonly KitPiece[], end: -1 | 1): boolean {
  const { top, len, outer } = PLATFORM_GEOM
  const zEnd = (end * len) / 2
  const x0 = RAIL_LAYER.fence.x0
  const spans: [number, number][] = []
  for (const p of pieces) {
    const b = pieceAabb(p)
    if (b.max[2] < Math.min(zEnd, zEnd - end * 1.0) || b.min[2] > Math.max(zEnd, zEnd - end * 1.0)) continue
    if (b.max[1] < top + 0.4 || b.min[1] > top + 1.2) continue
    const lo = Math.max(b.min[0], x0)
    const hi = Math.min(b.max[0], outer)
    if (hi > lo) spans.push([lo, hi])
  }
  spans.sort((u, v) => u[0] - v[0])
  let covered = 0
  let reach = x0
  for (const [lo, hi] of spans) {
    if (hi <= reach) continue
    covered += hi - Math.max(lo, reach)
    reach = hi
  }
  return covered >= 0.6 * (outer - x0)
}

export function pieceTriangles(p: KitPiece): number {
  if (p.shape === 'box') return PRIMITIVE_TRIANGLES.box
  if (p.shape === 'cone') {
    if (p.top > 0) return p.sides === 6 ? PRIMITIVE_TRIANGLES.frustum6 : PRIMITIVE_TRIANGLES.frustum8
    return p.sides === 6 ? PRIMITIVE_TRIANGLES.cone6 : PRIMITIVE_TRIANGLES.cone8
  }
  return p.sides === 6 ? PRIMITIVE_TRIANGLES.cylinder6 : PRIMITIVE_TRIANGLES.cylinder8
}

export function lodCost(pieces: readonly KitPiece[]) {
  let triangles = 0
  let solid = false
  let glass = false
  for (const p of pieces) {
    triangles += pieceTriangles(p)
    if (p.glass) glass = true
    else solid = true
  }
  return { triangles, draws: (solid ? 1 : 0) + (glass ? 1 : 0), glass }
}

// ————————————————————————————————————————————————————————————————
// Geometry of a piece (three's Euler 'XYZ': R = Rx · Ry · Rz)
// ————————————————————————————————————————————————————————————————

function rotation(rot: Vec3): number[] {
  const a = Math.cos(rot[0])
  const b = Math.sin(rot[0])
  const c = Math.cos(rot[1])
  const d = Math.sin(rot[1])
  const e = Math.cos(rot[2])
  const f = Math.sin(rot[2])
  const ae = a * e
  const af = a * f
  const be = b * e
  const bf = b * f
  // Row-major 3×3, exactly Matrix4.makeRotationFromEuler for order 'XYZ'.
  return [c * e, -c * f, d, af + be * d, ae - bf * d, -b * c, bf - ae * d, be + af * d, a * c]
}

/**
 * The eight corners of the piece's local unit box, placed. A cylinder's
 * corners are its bounding box's: conservative, so a cylinder can only fail a
 * clearance it might have passed, never the other way round.
 */
export function pieceCorners(p: KitPiece): Vec3[] {
  const R = rotation(p.rot)
  const out: Vec3[] = []
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      for (const sz of [-0.5, 0.5]) {
        const x = sx * p.size[0]
        const y = sy * p.size[1]
        const z = sz * p.size[2]
        out.push([
          p.center[0] + R[0] * x + R[1] * y + R[2] * z,
          p.center[1] + R[3] * x + R[4] * y + R[5] * z,
          p.center[2] + R[6] * x + R[7] * y + R[8] * z,
        ])
      }
    }
  }
  return out
}

export interface Aabb {
  min: Vec3
  max: Vec3
}

export function pieceAabb(p: KitPiece): Aabb {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const c of pieceCorners(p)) {
    for (let k = 0; k < 3; k++) {
      if (c[k] < min[k]) min[k] = c[k]
      if (c[k] > max[k]) max[k] = c[k]
    }
  }
  return { min: min as unknown as Vec3, max: max as unknown as Vec3 }
}

function overlaps(a: Aabb, b: Aabb, shrink = 0): boolean {
  for (let k = 0; k < 3; k++) {
    if (a.max[k] - shrink <= b.min[k] || a.min[k] + shrink >= b.max[k]) return false
  }
  return true
}

/** Does the segment from `o` along unit `d`, between t0 and t1, pass through the piece's oriented box? */
export function segmentHitsPiece(p: KitPiece, o: Vec3, d: Vec3, t0: number, t1: number): number | null {
  const R = rotation(p.rot)
  // Into the piece's frame: Rᵀ (o − c) and Rᵀ d.
  const ox = o[0] - p.center[0]
  const oy = o[1] - p.center[1]
  const oz = o[2] - p.center[2]
  const lo = [R[0] * ox + R[3] * oy + R[6] * oz, R[1] * ox + R[4] * oy + R[7] * oz, R[2] * ox + R[5] * oy + R[8] * oz]
  const ld = [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]]
  let tmin = t0
  let tmax = t1
  for (let k = 0; k < 3; k++) {
    const h = p.size[k] / 2
    if (Math.abs(ld[k]) < 1e-12) {
      if (lo[k] < -h || lo[k] > h) return null
      continue
    }
    let ta = (-h - lo[k]) / ld[k]
    let tb = (h - lo[k]) / ld[k]
    if (ta > tb) [ta, tb] = [tb, ta]
    if (ta > tmin) tmin = ta
    if (tb < tmax) tmax = tb
    if (tmin > tmax) return null
  }
  return tmin
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2])
  return [v[0] / l, v[1] / l, v[2] / l]
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
const fmt = (n: number) => n.toFixed(2)
function describe(p: KitPiece): string {
  return `${p.shape} en (${p.center.map(fmt).join(', ')})`
}

// ————————————————————————————————————————————————————————————————
// The checks. Each returns the list of violations, in Spanish, one per
// offending piece or fixture — empty means pass.
// ————————————————————————————————————————————————————————————————

/** 0 vertices with |x| < 2.2 below y = 7.2 — checked on the piece's box, so nothing straddles the track either. */
export function checkGalibo(pieces: readonly KitPiece[]): string[] {
  const out: string[] = []
  for (const p of pieces) {
    const b = pieceAabb(p)
    if (b.min[1] < GALIBO.height && b.min[0] < GALIBO.halfWidth && b.max[0] > -GALIBO.halfWidth) {
      out.push(`gálibo: ${describe(p)} entra en |x| < ${GALIBO.halfWidth} por debajo de y = ${GALIBO.height}`)
    }
  }
  return out
}

/** Every canopy piece is carried by columns under it, and overhangs them by ≤ 4.5 on each side. */
export function checkOverhang(pieces: readonly KitPiece[]): string[] {
  const out: string[] = []
  const columns = pieces.filter((p) => p.role === 'column').map((p) => ({ p, box: pieceAabb(p) }))
  for (const roof of pieces.filter((p) => p.role === 'roof')) {
    const r = pieceAabb(roof)
    const under = columns.filter((c) => c.box.max[2] > r.min[2] && c.box.min[2] < r.max[2])
    if (under.length === 0) {
      out.push(`voladizo: ${describe(roof)} no tiene pilares debajo`)
      continue
    }
    const minX = Math.min(...under.map((c) => c.p.center[0]))
    const maxX = Math.max(...under.map((c) => c.p.center[0]))
    const overhang = Math.max(minX - r.min[0], r.max[0] - maxX)
    if (overhang > MAX_OVERHANG + 1e-6) {
      out.push(`voladizo: ${describe(roof)} vuela ${fmt(overhang)} u desde su fila de pilares (máx. ${MAX_OVERHANG})`)
    }
  }
  return out
}

/** Nothing in the door queues, nothing on the station master's spot. */
export function checkDoorLanes(pieces: readonly KitPiece[], doorZs: readonly number[] = CONTRACT_DOOR_ZS): string[] {
  const out: string[] = []
  const top = PLATFORM_GEOM.top
  const lanes: { name: string; box: Aabb }[] = doorZs.map((z) => ({
    name: `cola de la puerta z = ${z}`,
    box: { min: [DOOR_LANE.x0, top, z - DOOR_LANE.halfZ], max: [DOOR_LANE.x1, top + DOOR_LANE.height, z + DOOR_LANE.halfZ] },
  }))
  const m = STATION_MASTER
  lanes.push({
    name: 'puesto del jefe de estación',
    box: { min: [m.x - m.radius, top, m.z - m.radius], max: [m.x + m.radius, top + DOOR_LANE.height, m.z + m.radius] },
  })
  for (const p of pieces) {
    if (isPaint(p)) continue
    const b = pieceAabb(p)
    for (const lane of lanes) if (overlaps(b, lane.box)) out.push(`carril de puerta: ${describe(p)} invade la ${lane.name}`)
  }
  return out
}

/** The base pose of the platform camera, as a frame: forward, right, up. */
function cctvFrame() {
  const f = normalize([CCTV_TARGET[0] - CCTV_EYE[0], CCTV_TARGET[1] - CCTV_EYE[1], CCTV_TARGET[2] - CCTV_EYE[2]])
  const r = normalize(cross(f, [0, 1, 0]))
  const u = cross(r, f)
  return { f, r, u }
}

/**
 * Of the CCTV rays (base pose, lower half of the frame) that land on what the
 * camera is FOR — the platform and the train beside it, within reach — the
 * share the pieces stop first. Rays that would land on the sky, the town or
 * past the far end do not count either way: hiding those hides nothing the
 * camera is mounted to see. Exposed for the docs and tests.
 */
export function cctvOccludedShare(pieces: readonly KitPiece[]): number {
  const solid = pieces.filter((p) => !p.glass && !isPaint(p))
  const { f, r, u } = cctvFrame()
  const tanV = Math.tan((CCTV_FOV * Math.PI) / 360)
  const tanH = tanV * CCTV_RULES.aspect
  const { top, outer, len } = PLATFORM_GEOM
  let hit = 0
  let total = 0
  for (let i = 0; i < CCTV_RULES.raysU; i++) {
    const su = (i / (CCTV_RULES.raysU - 1)) * 2 - 1
    for (let j = 0; j < CCTV_RULES.raysV; j++) {
      const sv = -((j + 0.5) / CCTV_RULES.raysV)
      const d = normalize([
        f[0] + r[0] * su * tanH + u[0] * sv * tanV,
        f[1] + r[1] * su * tanH + u[1] * sv * tanV,
        f[2] + r[2] * su * tanH + u[2] * sv * tanV,
      ])
      if (d[1] >= 0) continue
      const reach = (CCTV_EYE[1] - top) / -d[1]
      if (reach > CCTV_RULES.maxDistance) continue
      const lx = CCTV_EYE[0] + d[0] * reach
      const lz = CCTV_EYE[2] + d[2] * reach
      // Platform and train: from the far side of the car body to the back edge, end to end.
      if (lx < -GALIBO.halfWidth || lx > outer || Math.abs(lz) > len / 2) continue
      total++
      for (const p of solid) {
        if (segmentHitsPiece(p, CCTV_EYE, d, 0, reach) !== null) {
          hit++
          break
        }
      }
    }
  }
  return total === 0 ? 0 : hit / total
}

/**
 * The platform camera keeps its view: nothing at its mount, an open line to
 * every door queue ahead of it, and no more than 12 % of what it looks down
 * at hidden by the shell (a column row reads as a column row; a kiosk parked
 * in front of the lens is the 0.2.1 mistake).
 */
export function checkCctv(pieces: readonly KitPiece[], doorZs: readonly number[] = CONTRACT_DOOR_ZS): string[] {
  const out: string[] = []
  const [ex, ey, ez] = CCTV_EYE
  const R = CCTV_RULES
  const mount: Aabb = {
    min: [ex - R.mountHalf, ey - R.mountBelow, ez - R.mountHalf],
    max: [ex + R.mountHalf, ey + R.mountAbove, ez + R.mountHalf],
  }
  for (const p of pieces) if (overlaps(pieceAabb(p), mount)) out.push(`CCTV: ${describe(p)} ocupa el montaje de la cámara`)
  const solid = pieces.filter((p) => !p.glass)
  for (const z of doorZs) {
    if (z < ez + 4) continue
    const target: Vec3 = [DOOR_LANE.x0 + 0.75, PLATFORM_GEOM.top + 1.0, z]
    const v: Vec3 = [target[0] - ex, target[1] - ey, target[2] - ez]
    const len = Math.hypot(v[0], v[1], v[2])
    const d = normalize(v)
    for (const p of solid) {
      if (segmentHitsPiece(p, CCTV_EYE, d, 0.3, len - 0.3) !== null) {
        out.push(`CCTV: ${describe(p)} tapa la cola de la puerta z = ${z}`)
        break
      }
    }
  }
  const share = cctvOccludedShare(pieces)
  if (share > R.maxOccluded) out.push(`CCTV: la carcasa tapa el ${(share * 100).toFixed(1)} % de lo que mira la cámara (máx. ${R.maxOccluded * 100} %)`)
  return out
}

/** Distance in plan from a point to a box. */
function planDistance(b: Aabb, x: number, z: number): number {
  const dx = Math.max(b.min[0] - x, 0, x - b.max[0])
  const dz = Math.max(b.min[2] - z, 0, z - b.max[2])
  return Math.hypot(dx, dz)
}

/**
 * AGENTS.md rule 1: everything that stands asks the ground. 'slab' pieces
 * stand on the walking surface inside the footprint; 'ground' pieces reach
 * `ground(x)` under every bottom corner (and are not buried more than 1.6 u).
 * A piece that goes below the slab surface, or sits low off the slab, without
 * saying so is a violation: that is how the 0.2.1 annexes ended up floating.
 */
export function checkSupports(pieces: readonly KitPiece[], ground: (x: number) => number): string[] {
  const out: string[] = []
  const { top, inner, outer } = PLATFORM_GEOM
  for (const p of pieces) {
    const corners = pieceCorners(p)
    const b = pieceAabb(p)
    const minY = b.min[1]
    if (p.rest === 'slab') {
      if (minY < top - 0.35 || minY > top + 0.02) out.push(`apoyo: ${describe(p)} dice apoyarse en el andén pero su pie está en y = ${fmt(minY)}`)
      if (b.min[0] < inner - 0.05 || b.max[0] > outer + 0.05) out.push(`apoyo: ${describe(p)} dice apoyarse en el andén pero se sale de la losa`)
      continue
    }
    if (p.rest === 'ground') {
      for (const c of corners) {
        if (c[1] > minY + 0.05) continue
        const g = ground(c[0])
        if (c[1] > g + 0.02) out.push(`apoyo: ${describe(p)} flota ${fmt(c[1] - g)} u sobre el suelo en x = ${fmt(c[0])}`)
        else if (c[1] < g - 1.6) out.push(`apoyo: ${describe(p)} se entierra ${fmt(g - c[1])} u en x = ${fmt(c[0])}`)
        else continue
        break
      }
      continue
    }
    const offSlab = b.min[0] > outer + 0.05 || b.max[0] < inner - 0.05
    if (minY < top - 0.35) out.push(`apoyo: ${describe(p)} baja a y = ${fmt(minY)} sin preguntar al suelo (rest: 'ground')`)
    else if (offSlab && minY < top) out.push(`apoyo: ${describe(p)} está fuera del andén y a ras de suelo sin declarar su apoyo`)
  }
  return out
}

/**
 * The kept fixtures hang from (or, lanterns, stand on) kit geometry, and none
 * of them is swallowed by it; the name board has its backing frame and a hanger
 * at each end; the vending machine keeps its place.
 */
export function checkFixtures(pieces: readonly KitPiece[], p: StationKitParams): string[] {
  const out: string[] = []
  const boxes = pieces.map((piece) => ({ piece, box: pieceAabb(piece) }))
  const hasAbove = (x: number, z: number, top: number, reach: number, plan: number) =>
    boxes.some(({ box }) => box.min[1] >= top - 0.05 && box.min[1] <= top + reach && planDistance(box, x, z) <= plan)
  const hasBelow = (x: number, z: number, bottom: number, plan: number) =>
    boxes.some(({ box }) => Math.abs(box.max[1] - bottom) <= 0.05 && planDistance(box, x, z) <= plan)
  const inside = (x: number, y: number, z: number) =>
    boxes.find(({ box }) => x > box.min[0] + 0.02 && x < box.max[0] - 0.02 && y > box.min[1] + 0.02 && y < box.max[1] - 0.02 && z > box.min[2] + 0.02 && z < box.max[2] - 0.02)

  const a = p.anchors
  a.lamps.forEach(([x, y, z], i) => {
    if (!hasAbove(x, z, y + LAMP_RADIUS, 1.2, 0.35)) out.push(`fijación: la lámpara ${i} (z = ${z}) no cuelga de nada del kit`)
    const swallowed = inside(x, y, z)
    if (swallowed) out.push(`fijación: la lámpara ${i} queda dentro de ${describe(swallowed.piece)}`)
  })
  a.hangingSigns.forEach(([x, y, z], i) => {
    if (!hasAbove(x, z, y + HANGING_SIGN.height / 2, 1.2, 0.8)) out.push(`fijación: la tablilla のりば ${i} (z = ${z}) no cuelga de nada del kit`)
    const swallowed = inside(x, y, z)
    if (swallowed) out.push(`fijación: la tablilla ${i} queda dentro de ${describe(swallowed.piece)}`)
  })
  if (p.tier !== 'quiet') {
    const [x, y, z] = a.ledStrip
    const half = LED_STRIP.length / 2 - 1
    for (const dz of [-half, 0, half]) {
      if (!hasAbove(x, z + dz, y + LED_STRIP.height / 2, 0.6, 0.4)) out.push(`fijación: la tira LED no está sujeta a nada del kit en z = ${fmt(z + dz)}`)
    }
  } else {
    a.lanterns.forEach(([x, y, z], i) => {
      const held = hasBelow(x, z, y - LANTERN_RADIUS, 0.3) || hasAbove(x, z, y + LANTERN_RADIUS, 1.2, 0.35)
      if (!held) out.push(`fijación: el farol ${i} (z = ${z}) ni cuelga ni se apoya en el kit`)
    })
  }
  const bd = p.board
  if (!inside(bd.x, bd.y, bd.z)) out.push('fijación: el rótulo de estación no tiene marco del kit detrás')
  const boardTop = bd.y + bd.frameH / 2
  for (const dz of [-1, 1]) {
    if (!hasAbove(bd.x, bd.z + dz * (bd.frameW / 2 - 0.15), boardTop, 1.6, 0.5)) {
      out.push(`fijación: el rótulo de estación no cuelga de nada por su extremo z ${dz > 0 ? '+' : '−'}`)
    }
  }
  const v = p.vending
  const vend: Aabb = {
    min: [v.x - v.size[0] / 2, v.y - v.size[1] / 2, v.z - v.size[2] / 2],
    max: [v.x + v.size[0] / 2, v.y + v.size[1] / 2, v.z + v.size[2] / 2],
  }
  for (const { piece, box } of boxes) if (overlaps(box, vend, 0.02)) out.push(`fijación: ${describe(piece)} se mete en la máquina expendedora`)
  return out
}

/**
 * Per-station cost, on the recorded pieces. The common layer rides in the
 * solid draw: it may add triangles (≤ 300) but never a draw, never glass, and
 * nothing of it is drawn at LOD1. A substrate has no LOD1 at all.
 */
export function checkBudget(rec: Pick<RecordedStation, 'lod0' | 'lod1'> & Partial<RecordedStation>): string[] {
  const out: string[] = []
  const B = STATIONKIT_BUDGET
  const own = lodCost(rec.own ?? rec.lod0)
  const common = lodCost(rec.common ?? [])
  const l0 = lodCost(rec.lod0)
  const l1 = lodCost(rec.lod1)
  if (l0.draws > B.lod0Draws) out.push(`presupuesto: LOD0 ${l0.draws} draws > ${B.lod0Draws}`)
  if (own.triangles > B.lod0Triangles) out.push(`presupuesto: LOD0 ${own.triangles} triángulos > ${B.lod0Triangles}`)
  if (common.triangles > B.commonTriangles) out.push(`presupuesto: capa ferroviaria común ${common.triangles} triángulos > ${B.commonTriangles}`)
  if (common.glass) out.push('presupuesto: la capa ferroviaria común no puede llevar vidrio')
  if (rec.common?.length && own.draws === 0) out.push('presupuesto: la capa común necesita el draw sólido de la estación')
  if (rec.kind === 'substrate') {
    if (l1.draws !== 0) out.push(`presupuesto: un sustrato no tiene LOD1 (${l1.draws} draws)`)
    return out
  }
  if (l1.draws !== B.lod1Draws) out.push(`presupuesto: LOD1 ${l1.draws} draws != ${B.lod1Draws}`)
  if (l1.glass) out.push('presupuesto: LOD1 no puede llevar vidrio')
  if (l1.triangles > B.lod1Triangles) out.push(`presupuesto: LOD1 ${l1.triangles} triángulos > ${B.lod1Triangles}`)
  return out
}

/** The four corners and the centre of the driver's board face, unsigned frame. */
export function driverBoardPoints(): Vec3[] {
  const d = DRIVER_BOARD
  const hw = d.width / 2
  const hh = d.height / 2
  return [
    [d.x, d.y, d.z],
    [d.x - hw, d.y - hh, d.z],
    [d.x + hw, d.y - hh, d.z],
    [d.x - hw, d.y + hh, d.z],
    [d.x + hw, d.y + hh, d.z],
  ]
}

/** Is `point` inside the stopped driver's windscreen, seen from the eye at lateral `eyeX`? */
export function inWindscreen(point: Vec3, eyeX: number): boolean {
  const dz = point[2] - STOPPED_EYE.z
  if (dz <= 0.5) return false
  const side = Math.abs(point[0] - eyeX) / dz
  const rise = (point[1] - STOPPED_EYE.y) / dz
  return side <= WINDSCREEN_CONE.side && rise <= WINDSCREEN_CONE.up && -rise <= WINDSCREEN_CONE.down
}

/**
 * The 駅名標 the stopped driver reads (E3): it has its frame behind it, the
 * whole face sits inside the windscreen from either side of the axis, and no
 * piece of the station stands between the eye and any corner of it.
 */
export function checkDriverBoard(pieces: readonly KitPiece[]): string[] {
  const out: string[] = []
  const d = DRIVER_BOARD
  const behind: Vec3 = [d.x, d.y, d.z + d.frameDepth / 2 + 0.01]
  const framed = pieces.some((p) => {
    const b = pieceAabb(p)
    return behind[0] > b.min[0] && behind[0] < b.max[0] && behind[1] > b.min[1] && behind[1] < b.max[1] && behind[2] > b.min[2] && behind[2] < b.max[2]
  })
  if (!framed) out.push('rótulo del maquinista: no tiene marco del kit detrás')
  const solid = pieces.filter((p) => !p.glass && !isPaint(p))
  for (const eyeX of STOPPED_EYE.xs) {
    const eye: Vec3 = [eyeX, STOPPED_EYE.y, STOPPED_EYE.z]
    for (const pt of driverBoardPoints()) {
      if (!inWindscreen(pt, eyeX)) {
        out.push(`rótulo del maquinista: (${pt.map(fmt).join(', ')}) queda fuera del parabrisas desde x = ${eyeX}`)
        continue
      }
      const v: Vec3 = [pt[0] - eye[0], pt[1] - eye[1], pt[2] - eye[2]]
      const len = Math.hypot(v[0], v[1], v[2])
      const dir = normalize(v)
      const blocker = solid.find((p) => segmentHitsPiece(p, eye, dir, 0.3, len - 0.05) !== null)
      if (blocker) out.push(`rótulo del maquinista: ${describe(blocker)} lo tapa desde x = ${eyeX}`)
    }
  }
  return out
}

/**
 * A substrate furnishes an authored shell; it never roofs it again (acta:
 * nunca doble cubierta). No canopy or column roles, and nothing broad
 * overhead: a piece above head height may not cover more than 2 m² in plan
 * (a clock, a board, a lamp housing, a cable rail — not a sheet).
 */
export function checkSubstrate(pieces: readonly KitPiece[]): string[] {
  const out: string[] = []
  for (const p of pieces) {
    if (p.role) out.push(`sustrato: ${describe(p)} es '${p.role}'; la cubierta y sus pilares son de la ArtPass`)
    const b = pieceAabb(p)
    const w = b.max[0] - b.min[0]
    const d = b.max[2] - b.min[2]
    const area = w * d
    // Broad in BOTH directions: a 64 u cable rail is long, not a roof.
    if (b.min[1] > PLATFORM_GEOM.top + 2.4 && area > 2 && Math.min(w, d) > 0.6) out.push(`sustrato: ${describe(p)} cubre ${fmt(area)} m² por encima de las cabezas: sería una segunda cubierta`)
  }
  return out
}

/** Every rule at once, for one recorded station. */
export function checkStationKitStation(rec: RecordedStation, p: StationKitParams): string[] {
  return [
    ...checkBudget(rec),
    ...checkGalibo(rec.lod0),
    ...checkGalibo(rec.lod1),
    ...checkOverhang(rec.lod0),
    ...checkDoorLanes(rec.lod0, p.doorZs),
    ...checkCctv(rec.lod0, p.doorZs),
    ...checkSupports(rec.lod0, p.ground),
    ...checkSupports(rec.lod1, p.ground),
    ...checkFixtures(rec.lod0, p),
    ...checkDriverBoard(rec.lod0),
    ...(rec.kind === 'substrate' ? checkSubstrate(rec.own) : []),
  ]
}

// ————————————————————————————————————————————————————————————————
// The runtime report and its enforcement.
// ————————————————————————————————————————————————————————————————

export interface StationKitStationReport {
  id: string
  family: string
  subvariant: number
  /** 'shell' (a family's carcass) or 'substrate' (furniture under an authored ArtPass; no LOD1). */
  kind: 'shell' | 'substrate'
  /** Real, post-merge: meshes and triangles of what was built. LOD0 includes the common layer. */
  lod0Draws: number
  lod0Triangles: number
  /** The common railway layer's share of `lod0Triangles` (recorded; it is fused into the same draw). */
  commonTriangles: number
  lod1Draws: number
  lod1Triangles: number
  textures: number
  lights: number
  /** What the geometric checks said about this station's recorded pieces. */
  violations: string[]
}

export interface StationKitReport {
  /** Families with a module in src/game/stationkit/. */
  families: string[]
  stations: StationKitStationReport[]
  /** Legacy pool → instances it no longer holds because a kit shell replaced them. */
  retired: Record<string, number>
  meshes: number
  triangles: number
}

export function assertStationKitReport(report: StationKitReport) {
  const B = STATIONKIT_BUDGET
  for (const s of report.stations) {
    const problems = [...s.violations]
    if (s.lod0Draws > B.lod0Draws) problems.push(`LOD0 ${s.lod0Draws} draws > ${B.lod0Draws}`)
    if (s.lod0Triangles > B.lod0Triangles + B.commonTriangles) problems.push(`LOD0 ${s.lod0Triangles} triángulos > ${B.lod0Triangles} + ${B.commonTriangles}`)
    if (s.commonTriangles > B.commonTriangles) problems.push(`capa común ${s.commonTriangles} triángulos > ${B.commonTriangles}`)
    const lod1Draws = s.kind === 'substrate' ? 0 : B.lod1Draws
    if (s.lod1Draws !== lod1Draws) problems.push(`LOD1 ${s.lod1Draws} draws != ${lod1Draws}`)
    if (s.lod1Triangles > B.lod1Triangles) problems.push(`LOD1 ${s.lod1Triangles} triángulos > ${B.lod1Triangles}`)
    if (s.textures !== B.textures) problems.push(`${s.textures} texturas != ${B.textures}`)
    if (s.lights !== B.lights) problems.push(`${s.lights} luces != ${B.lights}`)
    if (problems.length) throw new Error(`StationKit ${s.id}: ${problems.join(' · ')}`)
  }
}

export function enforceStationKit(
  report: StationKitReport,
  crashOnViolation: boolean,
  reportViolation: (message: string) => void = console.error,
) {
  try {
    assertStationKitReport(report)
    return true
  } catch (error) {
    if (crashOnViolation) throw error
    reportViolation(error instanceof Error ? error.message : String(error))
    return false
  }
}
