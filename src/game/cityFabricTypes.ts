// ————————————————————————————————————————————————————————————————
// The urban fabric's plan, as the ONE thing two systems share.
//
// cityFabricLayout.ts (D2-2) decides where the low blocks stand; the streets
// of streetLayout.ts (D2-5) only exist in the gaps those blocks leave. The
// streets must never ask the 'city-fabric' stream again — Rng.ts refuses a
// second consumer, and a second roll would be a second city — so the fabric
// publishes its plan here once and the streets read it.
//
// Pure on purpose (no three, no DOM): both layouts are exercised under node.
// ————————————————————————————————————————————————————————————————

/** One block of the fabric: a box standing on the ground, aligned with the track. */
export interface FabricLot {
  /** Position in the plan (stable for a given seed and track). */
  readonly index: number
  /** Track fraction 0..1 of the lot's centre. */
  readonly t: number
  /** Which side of the track, in `frameAt`'s convention. */
  readonly side: -1 | 1
  /** 1 = the street front (from the corridor's edge to ~45 u); 2 = the taller row behind it (~55–110 u). */
  readonly row: 1 | 2
  /** Distance from the track's centre line to the lot's centre, world units, positive. */
  readonly offset: number
  /** Frontage ALONG the track, world units. */
  readonly width: number
  /** Depth ACROSS the track (away from it), world units. */
  readonly depth: number
  /** Storeys; `height` is `floors × FLOOR_H`. */
  readonly floors: number
  readonly height: number
  /** World-space centre of the footprint and the ground height the box stands on (its base is sunk below this). */
  readonly x: number
  readonly z: number
  readonly groundY: number
  /** `rotation.y` of the box: the track's tangent yaw, give or take a few hundredths. */
  readonly yaw: number
  /** Facade palette key — the district theme whose material the pool shares. */
  readonly district: string
  /** Density tier of the stretch. Quiet stretches get no fabric. */
  readonly tier: 'urban' | 'mid'
  /** Station zone (midpoint to midpoint between markers) the lot's pool belongs to, as a station index. */
  readonly zone: number
  /**
   * Run of consecutive lots on one side and row with no street between them.
   * Two lots with the same `side`, `row` and `block` are neighbours; a change
   * of `block` between two consecutive lots of the same side and row IS a
   * cross street, `gapBefore` world units wide.
   */
  readonly block: number
  /** Width of the street gap between this lot and the previous one of its side and row (0 inside a block). */
  readonly gapBefore: number
  /**
   * The low shop podium in front of the lot's tower (design meeting 4, D4-2),
   * when it has one: `front` is the distance from the track's centre line to
   * the podium's face toward the track, `depth` its depth away from it,
   * `floors` its storeys. Absent under `?fabrictall=off`, on second-row lots
   * and on the wall flank. Whoever builds beside the track (D4-4, D2-5) reads
   * it as occupied ground.
   */
  readonly podium?: { readonly front: number; readonly depth: number; readonly floors: number }
}

/**
 * A lot's podium as a box (D4-2): the lot's own frame — same yaw, same
 * frontage — slid across toward the rails until its face stands `front`
 * out. three's Y rotation puts the box's local +x at (cos yaw, −sin yaw),
 * which is the way to the rails on side +1 and away from them on side −1.
 * The layout checks, the builder draws and `fabricBlocks` keeps clear this
 * one box. Null when the lot has none.
 */
export function fabricPodiumBox(lot: FabricLot): { x: number; z: number; width: number; depth: number; yaw: number } | null {
  const p = lot.podium
  if (!p) return null
  const shift = (lot.offset - (p.front + p.depth / 2)) * lot.side
  return { x: lot.x + Math.cos(lot.yaw) * shift, z: lot.z - Math.sin(lot.yaw) * shift, width: lot.width, depth: p.depth, yaw: lot.yaw }
}

let published: readonly FabricLot[] = Object.freeze([])
let reservations = published
let grid: Map<string, Pick<FabricLot, 'x' | 'z' | 'width' | 'depth' | 'yaw'>[]> | null = null
const CELL = 64

/** Publish the buildings and keep the original drawing order, including lots replaced by a road. */
export function publishFabricLots(lots: readonly FabricLot[], slots: readonly FabricLot[] = lots): void {
  published = Object.freeze(lots.slice())
  reservations = slots === lots ? published : Object.freeze(slots.slice())
  grid = null
}

/**
 * Does a disc of `radius` at world (x, z) touch a reserved lot? For whatever is
 * planted AFTER the fabric (Scenery's pines and scrub): the rule that the
 * kit's shells already impose — what is built later asks the footprint of
 * what stands there (AGENTS, 0.2.4 rule 7). Always false under `?fabric=off`.
 */
export function fabricBlocks(x: number, z: number, radius: number): boolean {
  if (reservations.length === 0) return false
  if (!grid) {
    grid = new Map()
    // Every reserved box: each lot, and its podium where it has one (D4-2).
    const boxes: Pick<FabricLot, 'x' | 'z' | 'width' | 'depth' | 'yaw'>[] = []
    for (const lot of reservations) {
      boxes.push(lot)
      const podium = fabricPodiumBox(lot)
      if (podium) boxes.push(podium)
    }
    for (const lot of boxes) {
      const reach = Math.hypot(lot.width, lot.depth) / 2
      for (let cx = Math.floor((lot.x - reach) / CELL); cx <= Math.floor((lot.x + reach) / CELL); cx++) {
        for (let cz = Math.floor((lot.z - reach) / CELL); cz <= Math.floor((lot.z + reach) / CELL); cz++) {
          const key = `${cx},${cz}`
          let list = grid.get(key)
          if (!list) grid.set(key, (list = []))
          list.push(lot)
        }
      }
    }
  }
  const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)
  if (!list) return false
  for (const lot of list) {
    // The lot's frame: local x across the track (depth), local z along it (frontage), turned by `yaw`.
    const c = Math.cos(lot.yaw)
    const s = Math.sin(lot.yaw)
    const dx = x - lot.x
    const dz = z - lot.z
    const u = Math.abs(dx * c - dz * s) - lot.depth / 2
    const v = Math.abs(dx * s + dz * c) - lot.width / 2
    const ou = Math.max(u, 0)
    const ov = Math.max(v, 0)
    if ((u <= 0 && v <= 0) || ou * ou + ov * ov < radius * radius) return true
  }
  return false
}

/** The plan the fabric built, in ring order per side and row. Empty until City has built it, and empty for good under `?fabric=off`. */
export function getFabricLots(): readonly FabricLot[] {
  return published
}

/** Includes the junction's lots so drawing the next street or sign consumes the same dice. */
export function getFabricReservations(): readonly FabricLot[] {
  return reservations
}
