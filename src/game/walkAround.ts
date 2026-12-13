/**
 * Walking round what stands on a platform, for the walks that are not the
 * waiting crowd's life: the riders getting off (beginAlighting) and the files
 * walking to the doors (releaseQueue).
 *
 * Their routes are the published ones — straight out of the door, then off
 * along the platform; along the file to the doorway's centre line, then in —
 * and they were drawn before anything was planted on the slab. At Susukino,
 * Nishiki and Nara a canopy column stands 0.4 m off a doorway's centre line
 * and Nara's pavilion and bench sit where the alighters head off, so those
 * straight lines went through columns, the pavilion and the bench (review of
 * the authored-obstacle fix: about one walker sample in ten at Nara).
 *
 * Here a route keeps its published points and dice, and only where a leg
 * meets a piece does it go round it: a point that falls on a piece is moved
 * the least way out of it, and a leg that crosses one goes by one or two of
 * its corners — whichever way round is shorter. No dice: the same stop walks
 * the same way. Boxes are the platform's obstacle list (Passengers.
 * platformBoxes): [uMin, uMax, zMin, zMax] per piece, in the unsigned station
 * frame (u = side · x). Pure numbers, so node's test runner can load it.
 */

import { PLATFORM_GEOM } from './platformGeom'

export const WALK_AROUND = Object.freeze({
  /** A walker's centre keeps this from a piece's face (a sprite is ~0.5 wide). */
  clearance: 0.3,
  /** …and a corner it goes by is this much further out, so the legs from it do not graze. */
  margin: 0.06,
  /** The pieces whose corners a detour may use: within this of the leg's bounds. */
  near: 4,
  /** Never closer than this to the platform's edges (u) or ends (z). */
  edge: 0.25,
  /** A detour never turns back more sharply than this (degrees): walkUnreverse drops the point. */
  backTurn: 100,
})

function inside(boxes: Float32Array, k: number, u: number, z: number, w: number): boolean {
  return u > boxes[k] - w && u < boxes[k + 1] + w && z > boxes[k + 2] - w && z < boxes[k + 3] + w
}

/** The parameter where the segment enters box k grown by w, or -1 if it does not pass through it (slab test). */
function entry(boxes: Float32Array, k: number, au: number, az: number, bu: number, bz: number, w: number): number {
  let t0 = 0
  let t1 = 1
  const lo0 = boxes[k] - w + 1e-4
  const hi0 = boxes[k + 1] + w - 1e-4
  const lo1 = boxes[k + 2] - w + 1e-4
  const hi1 = boxes[k + 3] + w - 1e-4
  const du = bu - au
  const dz = bz - az
  if (Math.abs(du) < 1e-12) {
    if (au <= lo0 || au >= hi0) return -1
  } else {
    let a = (lo0 - au) / du
    let c = (hi0 - au) / du
    if (a > c) [a, c] = [c, a]
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, c)
    if (t0 >= t1) return -1
  }
  if (Math.abs(dz) < 1e-12) {
    if (az <= lo1 || az >= hi1) return -1
  } else {
    let a = (lo1 - az) / dz
    let c = (hi1 - az) / dz
    if (a > c) [a, c] = [c, a]
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, c)
    if (t0 >= t1) return -1
  }
  return t0
}

/**
 * Does the leg meet box k: pass within the clearance of it — or, when one of
 * its ends already stands that near (a published place by a column), through
 * the piece itself?
 */
function legEntry(boxes: Float32Array, k: number, au: number, az: number, bu: number, bz: number): number {
  const c = WALK_AROUND.clearance
  // An end nearer than the clearance (in the box metric `inside` uses) lets the leg come no nearer than that end:
  // judging the whole box with no clearance let a leg graze a piece at 5 cm (review of 7f35f75).
  const g = Math.min(gap(boxes, k, au, az), gap(boxes, k, bu, bz))
  const w = g >= c ? c : Math.max(0, g - 1e-3)
  return entry(boxes, k, au, az, bu, bz, w)
}

/** How far (u, z) stands outside box k, per axis at most (negative inside): the metric of `inside`. */
function gap(boxes: Float32Array, k: number, u: number, z: number): number {
  return Math.max(boxes[k] - u, u - boxes[k + 1], boxes[k + 2] - z, z - boxes[k + 3])
}

/** Does the leg meet any piece (the test walkLeg routes by)? */
export function walkLegMeets(boxes: Float32Array | null, au: number, az: number, bu: number, bz: number): boolean {
  return !!boxes && firstMet(boxes, au, az, bu, bz) >= 0
}

/** Length of the walk from (au, az) through the u, z pairs of `pts`. */
export function walkLength(au: number, az: number, pts: readonly number[]): number {
  let l = 0
  for (let k = 0; k < pts.length; k += 2) {
    l += Math.hypot(pts[k] - au, pts[k + 1] - az)
    au = pts[k]
    az = pts[k + 1]
  }
  return l
}

/**
 * No walking back: drops, in place, a waypoint of `pts` (u, z pairs, from
 * (au, az)) that the walk reaches and leaves the way it came — a turn of
 * more than WALK_AROUND.backTurn — when the leg past it meets no piece (or,
 * when that corner is needed, the point it doubles back to, if the leg past
 * THAT meets none), and any waypoint of no length. Planning leg by leg through a published point
 * that went round a piece made walkers touch it and come back by the same
 * corners (review of 7f35f75: Nara, a 5 m loop). The last point stays.
 */
export function walkUnreverse(boxes: Float32Array | null, au: number, az: number, pts: number[]) {
  const cos = Math.cos((WALK_AROUND.backTurn * Math.PI) / 180)
  for (let guard = 0; guard < 64; guard++) {
    let dropped = false
    for (let k = 0; k + 2 < pts.length && !dropped; k += 2) {
      const pu = k === 0 ? au : pts[k - 2]
      const pz = k === 0 ? az : pts[k - 1]
      const iu = pts[k] - pu
      const iz = pts[k + 1] - pz
      const ou = pts[k + 2] - pts[k]
      const oz = pts[k + 3] - pts[k + 1]
      const li = Math.hypot(iu, iz)
      const lo = Math.hypot(ou, oz)
      const back = li < 1e-4 || lo < 1e-4 || (iu * ou + iz * oz) / (li * lo) < cos
      if (!back) continue
      if (li < 1e-4 || lo < 1e-4 || !walkLegMeets(boxes, pu, pz, pts[k + 2], pts[k + 3])) {
        pts.splice(k, 2)
        dropped = true
      } else if (k + 4 < pts.length && !walkLegMeets(boxes, pts[k], pts[k + 1], pts[k + 4], pts[k + 5])) {
        // The corner is needed, the point it doubles back to is not: go on from the corner.
        pts.splice(k + 2, 2)
        dropped = true
      }
    }
    if (!dropped) return
  }
}

/** The first box the leg meets (smallest entry), or -1. */
function firstMet(boxes: Float32Array, au: number, az: number, bu: number, bz: number): number {
  let best = -1
  let bestT = Infinity
  for (let k = 0; k < boxes.length; k += 4) {
    const t = legEntry(boxes, k, au, az, bu, bz)
    if (t >= 0 && t < bestT) {
      bestT = t
      best = k
    }
  }
  return best
}

function onPlatform(u: number, z: number): boolean {
  const e = WALK_AROUND.edge
  return u >= PLATFORM_GEOM.inner + e && u <= PLATFORM_GEOM.outer - e && Math.abs(z) <= PLATFORM_GEOM.len / 2 - e
}

function clearOfAll(boxes: Float32Array, u: number, z: number): boolean {
  for (let k = 0; k < boxes.length; k += 4) if (inside(boxes, k, u, z, WALK_AROUND.clearance)) return false
  return true
}

/**
 * A walk that starts INSIDE a piece (a published place 5 mm into Nara's
 * pavilion base) first steps out of it the shortest way, to just past its
 * face — otherwise every leg from there met the piece, no way was found and
 * the walk went straight through what stood in between. Null when the point
 * is in no piece (or there is no way out on the platform).
 */
export function walkStepOut(boxes: Float32Array | null, u: number, z: number): [number, number] | null {
  if (!boxes) return null
  let moved = false
  for (let pass = 0; pass < 4; pass++) {
    let k = -1
    for (let j = 0; j < boxes.length && k < 0; j += 4) if (gap(boxes, j, u, z) < 0) k = j
    if (k < 0) return moved ? [u, z] : null
    const e = 0.01
    const options: [number, number][] = [
      [boxes[k] - e, z],
      [boxes[k + 1] + e, z],
      [u, boxes[k + 2] - e],
      [u, boxes[k + 3] + e],
    ]
    let best: [number, number] | null = null
    let bestD = Infinity
    for (const o of options) {
      const d = Math.hypot(o[0] - u, o[1] - z)
      if (onPlatform(o[0], o[1]) && d < bestD) {
        bestD = d
        best = o
      }
    }
    if (!best) return null
    u = best[0]
    z = best[1]
    moved = true
  }
  return null
}

/**
 * A point of a route that falls on a piece (within the clearance) moves the
 * least way out of it, to a spot on the platform clear of every piece; if
 * there is none it stays (and the legs to it go through the piece only).
 */
export function walkPointOut(boxes: Float32Array | null, u: number, z: number): [number, number] {
  if (!boxes) return [u, z]
  const e = WALK_AROUND.clearance + WALK_AROUND.margin
  for (let pass = 0; pass < 4; pass++) {
    let k = -1
    for (let j = 0; j < boxes.length && k < 0; j += 4) if (inside(boxes, j, u, z, WALK_AROUND.clearance)) k = j
    if (k < 0) return [u, z]
    const options: [number, number][] = [
      [boxes[k] - e, z],
      [boxes[k + 1] + e, z],
      [u, boxes[k + 2] - e],
      [u, boxes[k + 3] + e],
    ]
    let best: [number, number] | null = null
    let bestD = Infinity
    for (const o of options) {
      if (!onPlatform(o[0], o[1])) continue
      const d = Math.hypot(o[0] - u, o[1] - z)
      if (d < bestD && clearOfAll(boxes, o[0], o[1])) {
        bestD = d
        best = o
      }
    }
    if (!best) {
      // Out of this piece, even if into another's margin: the next pass moves it on.
      for (const o of options) {
        if (!onPlatform(o[0], o[1])) continue
        const d = Math.hypot(o[0] - u, o[1] - z)
        if (d < bestD) {
          bestD = d
          best = o
        }
      }
      if (!best) return [u, z]
    }
    u = best[0]
    z = best[1]
  }
  return [u, z]
}

/**
 * A platform's corners for walkLeg, found once per obstacle list: each
 * piece's four corners a clearance and a margin out, those on the platform
 * and clear of every piece, in piece order — and, filled as walks ask, which
 * pairs of them see each other (a leg between them meets no piece). The
 * corner-to-corner legs are the bulk of a detour's cost and the same at
 * every stop (review of 7f35f75: up to 2.7 ms in the frame the doors open).
 * The walks it gives are those walkLeg gives without it, point for point.
 */
export interface WalkGraph {
  readonly boxes: Float32Array
  /** The corners, u and z, and the piece (its offset in `boxes`) each belongs to. */
  readonly cu: Float64Array
  readonly cz: Float64Array
  readonly box: Int32Array
  /** n × n: 0 not asked yet, 1 the leg between the two corners is clear, 2 it meets a piece. */
  readonly sees: Uint8Array
}

export function walkGraph(boxes: Float32Array): WalkGraph {
  const e = WALK_AROUND.clearance + WALK_AROUND.margin
  const cu: number[] = []
  const cz: number[] = []
  const box: number[] = []
  for (let k = 0; k < boxes.length; k += 4) {
    const ou = [boxes[k] - e, boxes[k + 1] + e, boxes[k + 1] + e, boxes[k] - e]
    const oz = [boxes[k + 2] - e, boxes[k + 2] - e, boxes[k + 3] + e, boxes[k + 3] + e]
    for (let c = 0; c < 4; c++) {
      if (!onPlatform(ou[c], oz[c]) || !clearOfAll(boxes, ou[c], oz[c])) continue
      cu.push(ou[c])
      cz.push(oz[c])
      box.push(k)
    }
  }
  return { boxes, cu: Float64Array.from(cu), cz: Float64Array.from(cz), box: Int32Array.from(box), sees: new Uint8Array(cu.length * cu.length) }
}

/**
 * The leg (au, az) → (bu, bz), going round what it meets: pushes the corners
 * it goes by and then (bu, bz) onto `out` as u, z pairs. Where the straight
 * leg meets nothing it is pushed as it is (the published route). Otherwise
 * the shortest way by the corners of the pieces near it, each corner a
 * clearance and a margin out and clear of every piece, every leg of it
 * meeting none (Dijkstra over that small visibility graph); if there is no
 * such way, the straight leg. `graph` (walkGraph of the same boxes) only
 * saves work.
 */
export function walkLeg(boxes: Float32Array | null, au: number, az: number, bu: number, bz: number, out: number[], graph?: WalkGraph) {
  if (!boxes || firstMet(boxes, au, az, bu, bz) < 0) {
    out.push(bu, bz)
    return
  }
  const g = graph && graph.boxes === boxes ? graph : walkGraph(boxes)
  const near = WALK_AROUND.near
  const lo0 = Math.min(au, bu) - near
  const hi0 = Math.max(au, bu) + near
  const lo1 = Math.min(az, bz) - near
  const hi1 = Math.max(az, bz) + near
  // Nodes: 0 = start, 1 = end, then the corners of the pieces near the leg (their index in the graph).
  const nu = [au, bu]
  const nz = [az, bz]
  const id = [-1, -1]
  for (let c = 0; c < g.cu.length; c++) {
    const k = g.box[c]
    if (boxes[k + 1] < lo0 || boxes[k] > hi0 || boxes[k + 3] < lo1 || boxes[k + 2] > hi1) continue
    nu.push(g.cu[c])
    nz.push(g.cz[c])
    id.push(c)
  }
  const n = nu.length
  const m = g.cu.length
  const clear = (v: number, x: number): boolean => {
    if (id[v] < 0 || id[x] < 0) return firstMet(boxes, nu[v], nz[v], nu[x], nz[x]) < 0
    const at = id[v] * m + id[x]
    if (g.sees[at] === 0) {
      const r = firstMet(boxes, nu[v], nz[v], nu[x], nz[x]) < 0 ? 1 : 2
      g.sees[at] = r
    }
    return g.sees[at] === 1
  }
  const dist = new Float64Array(n).fill(Infinity)
  const prev = new Int32Array(n).fill(-1)
  const done = new Uint8Array(n)
  dist[0] = 0
  for (;;) {
    let v = -1
    for (let x = 0; x < n; x++) if (!done[x] && dist[x] < Infinity && (v < 0 || dist[x] < dist[v])) v = x
    if (v < 0 || v === 1) break
    done[v] = 1
    for (let x = 1; x < n; x++) {
      if (done[x]) continue
      const d = dist[v] + Math.hypot(nu[x] - nu[v], nz[x] - nz[v])
      if (d >= dist[x]) continue
      if (!clear(v, x)) continue
      dist[x] = d
      prev[x] = v
    }
  }
  if (prev[1] < 0) {
    out.push(bu, bz)
    return
  }
  const path: number[] = []
  for (let v = 1; v > 0; v = prev[v]) path.push(v)
  for (let k = path.length - 1; k >= 0; k--) out.push(nu[path[k]], nz[path[k]])
}
