// Explicit `.ts` on the runtime imports: test/shellClearance.test.ts loads
// this module under node's own runner. No three and no DOM here.
import { STATIONS } from '../data/stations.ts'
import { groundHeightAt } from './Track.ts'
import { CONTRACT_DOOR_ZS, isPaint, pieceAabb, recordStation, type KitPiece, type RecordedStation } from './stationKitContract.ts'
import { makeStationKitParams, stationKitRngs, type StationKitParams, type StationKitPlanEntry } from './stationKitRecipe.ts'

// ————————————————————————————————————————————————————————————————
// What the station shells occupy, before anything else is planted.
//
// The StationKit gave every station a building behind the platform (out to
// x ≈ 24.5 from the track axis) and a departure/arrival vignette that runs
// along the track well past the slab (z −56…+66 against the slab's ±35). The
// world built BEFORE the kit — the two pole lines, the trees, the houses, the
// pylon signs, the city blocks, the landmark props, the corridor fence —
// knew only the 70 × 11 slab, so reviewers found wires through the Fukuoka
// and Nagoya buildings, a utility pole standing inside Nagoya's, a pine in
// Kawasaki's pipe rack.
//
// This module answers "is this ground a station shell's?" for all of them.
// It runs each recipe ONCE through the recorder the contract already uses
// (the same pieces StationKit fuses — so what is avoided is exactly what is
// drawn) and reduces those ~150–200 pieces per station to a few plan boxes
// with heights. Everything here is pure and cheap (a few ms for the 30), so
// Game runs it before Scenery and City scatter anything, and the node test
// runs it with the real recipes.
// ————————————————————————————————————————————————————————————————

/** What the pre-pass needs from a Track. Track satisfies it; tests can hand in the real one. */
export interface ShellTrack {
  pointAt(t: number): { x: number; y: number; z: number }
  tangentAt(t: number): { x: number; y: number; z: number }
  markerFor(stationIndex: number): { tFraction: number }
}

/** One recipe, recorded once: StationKit fuses these pieces and the footprints are reduced from them. */
export interface RecordedKitStation {
  entry: StationKitPlanEntry
  params: StationKitParams
  rec: RecordedStation
}

/**
 * Runs every planned recipe through the recorder, exactly as StationKit used
 * to do inside its constructor (same params, same per-station dice). It has
 * to happen exactly ONCE: each station's die is a stateful mulberry32 handed
 * out by `stationKitRngs`, so recording twice would give the second pass
 * different pieces — and claiming the family streams twice trips Rng's guard.
 */
export function recordStationKit(track: ShellTrack, plan: readonly (StationKitPlanEntry | null)[], boardingMarks = true): RecordedKitStation[] {
  const entries = plan.filter((e): e is StationKitPlanEntry => e !== null)
  // Drawn once per family for every kit station, recipe or not: see stationKitRngs.
  const rngs = entries.length > 0 ? stationKitRngs() : new Map<number, () => number>()
  return entries.map((entry) => {
    const i = entry.index
    const side = STATIONS[i].doorSide === 'left' ? 1 : -1
    const railY = track.pointAt(track.markerFor(i).tFraction).y
    const ground = (x: number) => groundHeightAt(railY, side * x) - railY
    // A substrate has no dice of its own (its stations are not in any family stream).
    const params = makeStationKitParams(entry, ground, rngs.get(i) ?? (() => 0.5), CONTRACT_DOOR_ZS)
    const rec = recordStation(entry.recipe, params, { kind: entry.kind, boardingMarks })
    return { entry, params, rec }
  })
}

/**
 * One block of a shell, in the station's own kit frame: `x` UNSIGNED from the
 * track axis towards the platform (the kit mirrors right-door stations), `z`
 * along the direction of travel from the marker, `y` over the rail head at
 * the marker.
 */
export interface ShellBox {
  x0: number
  x1: number
  z0: number
  z1: number
  y0: number
  y1: number
}

/** How the pieces are reduced. */
export const SHELL_REDUCTION = Object.freeze({
  /** Plan raster. Coarse enough for a handful of boxes, fine enough not to fill the yard between a building and its vignette. */
  cell: 2,
  /**
   * Cells only merge with cells of the same height band, so a 1.2-unit fence
   * beside a 9-unit building does not become a 9-unit wall a wire must clear.
   */
  heightBand: 3,
})

/**
 * Reduces a station's pieces to plan boxes: every non-paint piece's AABB is
 * rasterised onto a coarse grid (each cell keeps the lowest bottom and the
 * highest top over it), cells are merged greedily into rectangles of one
 * height band, and each rectangle is then shrunk back to the pieces it
 * actually covers — so a box never claims more than a cell's worth of air
 * past what is drawn.
 *
 * Paint (boarding marks, edge line) is not an obstacle to anything.
 */
export function shellBoxes(pieces: readonly KitPiece[], reduction: { cell: number; heightBand: number } = SHELL_REDUCTION): ShellBox[] {
  const boxes = pieces.filter((p) => !isPaint(p)).map(pieceAabb)
  if (boxes.length === 0) return []
  const { cell, heightBand } = reduction
  let xMin = Infinity
  let zMin = Infinity
  let xMax = -Infinity
  let zMax = -Infinity
  for (const b of boxes) {
    xMin = Math.min(xMin, b.min[0])
    xMax = Math.max(xMax, b.max[0])
    zMin = Math.min(zMin, b.min[2])
    zMax = Math.max(zMax, b.max[2])
  }
  const ox = Math.floor(xMin / cell) * cell
  const oz = Math.floor(zMin / cell) * cell
  const nx = Math.max(1, Math.ceil((xMax - ox) / cell))
  const nz = Math.max(1, Math.ceil((zMax - oz) / cell))
  const top = new Float64Array(nx * nz).fill(-Infinity)
  const bottom = new Float64Array(nx * nz).fill(Infinity)
  for (const b of boxes) {
    const i0 = Math.max(0, Math.floor((b.min[0] - ox) / cell))
    const i1 = Math.min(nx - 1, Math.ceil((b.max[0] - ox) / cell) - 1)
    const k0 = Math.max(0, Math.floor((b.min[2] - oz) / cell))
    const k1 = Math.min(nz - 1, Math.ceil((b.max[2] - oz) / cell) - 1)
    for (let i = i0; i <= i1; i++) {
      for (let k = k0; k <= k1; k++) {
        const c = i * nz + k
        if (b.max[1] > top[c]) top[c] = b.max[1]
        if (b.min[1] < bottom[c]) bottom[c] = b.min[1]
      }
    }
  }
  const band = (c: number) => Math.ceil(top[c] / heightBand)
  const used = new Uint8Array(nx * nz)
  const out: ShellBox[] = []
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const c0 = i * nz + k
      if (used[c0] || top[c0] === -Infinity) continue
      const b0 = band(c0)
      const free = (ii: number, kk: number) => {
        const c = ii * nz + kk
        return !used[c] && top[c] !== -Infinity && band(c) === b0
      }
      // Grow along z, then widen in x while the whole z-run is free.
      let k1 = k
      while (k1 + 1 < nz && free(i, k1 + 1)) k1++
      let i1 = i
      for (;;) {
        if (i1 + 1 >= nx) break
        let ok = true
        for (let kk = k; kk <= k1 && ok; kk++) ok = free(i1 + 1, kk)
        if (!ok) break
        i1++
      }
      let y0 = Infinity
      let y1 = -Infinity
      for (let ii = i; ii <= i1; ii++) {
        for (let kk = k; kk <= k1; kk++) {
          const c = ii * nz + kk
          used[c] = 1
          y0 = Math.min(y0, bottom[c])
          y1 = Math.max(y1, top[c])
        }
      }
      // Shrink the cell rectangle to the pieces that fall in it.
      const cx0 = ox + i * cell
      const cx1 = ox + (i1 + 1) * cell
      const cz0 = oz + k * cell
      const cz1 = oz + (k1 + 1) * cell
      let tx0 = Infinity
      let tx1 = -Infinity
      let tz0 = Infinity
      let tz1 = -Infinity
      for (const b of boxes) {
        if (b.max[0] <= cx0 || b.min[0] >= cx1 || b.max[2] <= cz0 || b.min[2] >= cz1) continue
        tx0 = Math.min(tx0, Math.max(b.min[0], cx0))
        tx1 = Math.max(tx1, Math.min(b.max[0], cx1))
        tz0 = Math.min(tz0, Math.max(b.min[2], cz0))
        tz1 = Math.max(tz1, Math.min(b.max[2], cz1))
      }
      out.push({ x0: tx0, x1: tx1, z0: tz0, z1: tz1, y0, y1 })
    }
  }
  return out
}

/** A station's shell, placed on the ring. */
export interface StationShell {
  index: number
  id: string
  /** Sign of the platform side along City's local +X (the driver's left): +1 doors left, −1 doors right. */
  side: 1 | -1
  /** The marker: origin of the kit frame. `y` is the rail head there. */
  ox: number
  oy: number
  oz: number
  /** Horizontal unit tangent at the marker (local +Z). */
  fx: number
  fz: number
  boxes: ShellBox[]
  /** Farthest any box corner reaches from the origin in plan: a cheap first reject. */
  reach: number
}

/** A hit, for reports and tests: which station, which box. */
export interface ShellHit {
  station: string
  index: number
  box: ShellBox
}

/**
 * The air every planted thing keeps from a shell. Props are tested with
 * their own radius plus `prop`; the pole lines with what poleLayout asks.
 */
export const SHELL_CLEARANCE = Object.freeze({
  /** "Inflated ~0.5 u": a trunk, a house yard or a pylon may not come closer than this to any shell box. */
  prop: 0.5,
})

export class ShellClearance {
  readonly shells: readonly StationShell[]

  constructor(shells: readonly StationShell[]) {
    this.shells = shells
  }

  /** No shells: every query is false. `?stationkit=legacy` builds this. */
  static readonly none = new ShellClearance([])

  /**
   * Only the kit SHELLS. A substrate (the furniture under Susukino's,
   * Nishiki's and Nara's authored roofs) never leaves the slab — x 3…14,
   * |z| ≤ 35 — which the platform keep-outs already guard; counting it here
   * would only move the trees the certified 0.2.1/0.2.3 compositions were
   * built around, for no piece that is not already the platform's.
   */
  static fromRecords(track: ShellTrack, records: readonly RecordedKitStation[]): ShellClearance {
    return new ShellClearance(
      records.filter((r) => r.entry.kind === 'shell').map((r) => placeShell(track, r.entry.index, shellBoxes(r.rec.lod0))),
    )
  }

  /** World XZ → the station's unsigned kit frame (u towards the platform, v along travel). */
  toLocal(shell: StationShell, x: number, z: number): { u: number; v: number } {
    const dx = x - shell.ox
    const dz = z - shell.oz
    // City's local +X (driver's left) is (f.z, 0, −f.x); the kit's x is side × that.
    return { u: shell.side * (dx * shell.fz - dz * shell.fx), v: dx * shell.fx + dz * shell.fz }
  }

  /**
   * The first shell box a disc at world (x, z) of `radius` touches, among
   * the boxes whose world top is above `minTop` and whose world bottom is
   * below `maxBottom` — or null. `-Infinity`/`Infinity` ask about any height.
   * No allocation on the miss path (the hot one: thousands of props × 30).
   */
  hit(x: number, z: number, radius: number, minTop = -Infinity, maxBottom = Infinity): ShellHit | null {
    for (const s of this.shells) {
      const dx = x - s.ox
      const dz = z - s.oz
      const r = s.reach + radius
      if (dx * dx + dz * dz > r * r) continue
      const u = s.side * (dx * s.fz - dz * s.fx)
      const v = dx * s.fx + dz * s.fz
      for (const b of s.boxes) {
        if (s.oy + b.y1 <= minTop || s.oy + b.y0 >= maxBottom) continue
        const cu = u < b.x0 ? b.x0 - u : u > b.x1 ? u - b.x1 : 0
        const cv = v < b.z0 ? b.z0 - v : v > b.z1 ? v - b.z1 : 0
        if (cu * cu + cv * cv < radius * radius || (cu === 0 && cv === 0)) return { station: s.id, index: s.index, box: b }
      }
    }
    return null
  }

  blocks(x: number, z: number, radius: number, minTop = -Infinity, maxBottom = Infinity): boolean {
    return this.hit(x, z, radius, minTop, maxBottom) !== null
  }

  /** The prop rule: a thing of plan radius `radius` at world (x, z) may be planted. */
  propBlocked(x: number, z: number, radius: number): boolean {
    return this.blocks(x, z, radius + SHELL_CLEARANCE.prop)
  }
}

/** A shell's boxes, placed in the world at its station's marker. */
export function placeShell(track: ShellTrack, index: number, boxes: ShellBox[]): StationShell {
  const t = track.markerFor(index).tFraction
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const fn = Math.hypot(f.x, f.z) || 1
  let reach = 0
  for (const b of boxes) {
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) reach = Math.max(reach, Math.hypot(x, z))
  }
  return {
    index,
    id: STATIONS[index].id,
    side: STATIONS[index].doorSide === 'left' ? 1 : -1,
    ox: p.x,
    oy: p.y,
    oz: p.z,
    fx: f.x / fn,
    fz: f.z / fn,
    boxes,
    reach,
  }
}
