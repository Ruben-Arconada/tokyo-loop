import { PLATFORM_GEOM } from './platformGeom.ts'
import { STATIONS } from '../data/stations.ts'
import { pieceCorners, type Aabb } from './stationKitContract.ts'

/**
 * The three authored stations of the 0.2.1/0.2.3 passes — Susukino and
 * Nishiki (ArtPass021), Nara (ArtPass023) — as RECIPES over a sink, in the
 * station's own signed frame (artStationFrame: +z along the line, x signed by
 * the door side, `sx`).
 *
 * They lived inside ArtPass021/023, which import three's addons and the
 * browser-only half of the world, so nothing under node could read what they
 * plant. Two readers need the same calls:
 *   · ArtPass021/023 bind each sink to a GeometryBatch and the station's
 *     frame — the batches receive the very same calls, in the same order,
 *     with the same arguments as before (not one vertex moves);
 *   · artPlatformObstacles() binds them to a recorder, and the waiting
 *     crowd's life routes round what stands on the slab
 *     (Passengers.setPlatformObstacles). Before this, the queue knew only the
 *     StationKit's pieces, and at these three stations the kit lays only the
 *     substrate: a step at Susukino ended inside a column's foot.
 * A column moved here moves for both. Nothing here rolls a die.
 */

export const ART_STATION = Object.freeze({ susukino: 2, nishiki: 3, nara: 4 } as const)

export type ArtVec3 = readonly [number, number, number]

/** What a recipe draws into: GeometryBatch.box / cylinder without the frame. */
export interface ArtSink {
  box(xyz: ArtVec3, scale: ArtVec3, color: number, rotation?: ArtVec3): void
  cylinder(xyz: ArtVec3, scale: ArtVec3, color: number, sides?: 6 | 8, rotation?: ArtVec3): void
}

export type ArtSinkKind = 'opaque' | 'glass' | 'light' | 'snow'
export type ArtSinks = Record<ArtSinkKind, ArtSink>

/** +1 when the doors (and the platform) are on the left: ArtKit's artStationSide. */
export function artSideOf(stationIndex: number): 1 | -1 {
  return STATIONS[stationIndex].doorSide === 'left' ? 1 : -1
}

const PLATFORM_INNER = PLATFORM_GEOM.inner
const PLATFORM_OUTER = PLATFORM_GEOM.outer
const PLATFORM_MID = (PLATFORM_INNER + PLATFORM_OUTER) / 2
const STATION_LEN = PLATFORM_GEOM.len
const BAY = 14

export interface ArtPalette {
  structure: number
  structure2: number
  wall: number
  wall2: number
  roof: number
  accent: number
  warm: number
}

export const URBAN: ArtPalette = {
  structure: 0x1b2026,
  structure2: 0x354047,
  wall: 0x596068,
  wall2: 0x837c72,
  roof: 0x243b34,
  accent: 0x9b376d,
  warm: 0xffc46a,
}

export const MARKET: ArtPalette = {
  structure: 0x30261f,
  structure2: 0x5c4432,
  wall: 0xc4b49a,
  wall2: 0x82705d,
  roof: 0x31383c,
  accent: 0xa34032,
  warm: 0xffc76c,
}

/** Nara's green family (ArtPass023: the station and its park edge). */
export const NARA_PALETTE = {
  timber: 0x3b2b20,
  timberWarm: 0x634633,
  plaster: 0xd7c9aa,
  stone: 0x77766e,
  stoneDark: 0x535952,
  kawara: 0x2e3b3b,
  green: 0x486b43,
  greenDark: 0x294b35,
  moss: 0x71864f,
  deer: 0x8b6746,
  deerDark: 0x4e392b,
  warm: 0xffbd68,
} as const

function addCrossBraces(batch: ArtSink, x: number, z: number, color: number, side: number) {
  batch.box([x, 4.55, z], [0.13, 3.1, 0.13], color, [0, 0, side * 0.67])
  batch.box([x, 4.55, z], [0.13, 3.1, 0.13], color, [0, 0, -side * 0.67])
}

export function addSusukinoStation(batches: ArtSinks) {
  const side = artSideOf(ART_STATION.susukino)
  const sx = (x: number) => side * x

  // Five explicitly repeated structural bays: the reference scale is encoded
  // here, not inferred from a little diorama.
  for (let bay = 0; bay < 5; bay++) {
    const z = -STATION_LEN / 2 + BAY / 2 + bay * BAY
    for (const x of [PLATFORM_INNER + 2.1, PLATFORM_OUTER - 0.75]) {
      batches.opaque.box([sx(x), 3.72, z], [0.48, 5.04, 0.58], URBAN.structure)
      batches.opaque.box([sx(x), 1.5, z], [0.75, 0.28, 0.85], URBAN.structure2)
    }
    batches.opaque.box([sx(PLATFORM_MID), 6.28, z], [12.8, 0.24, 0.28], URBAN.structure2)
    addCrossBraces(batches.opaque, sx(PLATFORM_OUTER - 2.2), z, URBAN.structure2, side)

    // A folded canopy gives the station a silhouette from 300 m away. The old
    // flat roof remains below as waterproof backing, completely hidden here.
    batches.opaque.box([sx(5.1), 6.62, z], [7.0, 0.22, BAY - 0.18], URBAN.roof, [0, 0, side * 0.065])
    batches.opaque.box([sx(11.7), 6.72, z], [7.0, 0.22, BAY - 0.18], URBAN.roof, [0, 0, -side * 0.045])
    batches.snow.box([sx(5.1), 6.76, z], [6.8, 0.035, BAY - 0.28], 0xe7edf1, [0, 0, side * 0.065])
    batches.snow.box([sx(11.7), 6.86, z], [6.8, 0.035, BAY - 0.28], 0xe7edf1, [0, 0, -side * 0.045])

    // Under-canopy services read as a real place rather than an empty slab.
    batches.light.box([sx(7.2), 5.9, z - 3.8], [2.8, 0.1, 0.18], URBAN.warm)
    batches.light.box([sx(7.2), 5.9, z + 3.8], [2.8, 0.1, 0.18], URBAN.warm)
  }

  // Enclosed waiting room: set just outside the canopy footprint. The CCTV
  // mount lives at x=12.2,z=-22 and looks diagonally inward; placing this at
  // the old x=10.65 put the camera literally behind its wall.
  batches.opaque.box([sx(17.3), 1.55, -7], [5.2, 0.7, 12.0], URBAN.structure2)
  batches.opaque.box([sx(17.3), 4.85, -7], [5.4, 0.24, 12.2], URBAN.structure)
  for (const z of [-12.6, -9.8, -7, -4.2, -1.4]) {
    batches.opaque.box([sx(14.69), 3.1, z], [0.16, 3.1, 0.16], URBAN.structure)
    batches.opaque.box([sx(19.91), 3.1, z], [0.16, 3.1, 0.16], URBAN.structure)
  }
  batches.glass.box([sx(14.73), 3.05, -7], [0.06, 2.75, 11.2], 0xa9ced2)
  batches.glass.box([sx(19.87), 3.05, -7], [0.06, 2.75, 11.2], 0xa9ced2)

  // Full-height station access at the departure end: the vertical counterform
  // prevents all thirty stations from being the same horizontal canopy.
  batches.opaque.box([sx(18.2), 4.2, 27.5], [7.0, 8.4, 10.0], URBAN.wall)
  batches.opaque.box([sx(18.2), 8.65, 27.5], [7.8, 0.5, 10.8], URBAN.roof)
  batches.opaque.box([sx(14.55), 4.3, 27.5], [0.35, 7.2, 8.4], URBAN.structure)
  for (let floor = 0; floor < 3; floor++) {
    batches.glass.box([sx(14.34), 2.35 + floor * 2.05, 27.5], [0.08, 1.25, 6.9], 0x9fb8bc)
  }
  batches.light.box([sx(14.24), 6.9, 27.5], [0.08, 0.65, 5.5], URBAN.accent)
}

export function addNishikiStation(batches: ArtSinks) {
  const side = artSideOf(ART_STATION.nishiki)
  const sx = (x: number) => side * x
  const roofAngle = 0.12

  for (let bay = 0; bay < 5; bay++) {
    const z = -STATION_LEN / 2 + BAY / 2 + bay * BAY
    for (const x of [PLATFORM_INNER + 2.0, PLATFORM_OUTER - 0.7]) {
      batches.opaque.box([sx(x), 3.7, z], [0.5, 5.0, 0.5], MARKET.structure2)
      batches.opaque.box([sx(x), 1.52, z], [0.8, 0.3, 0.8], MARKET.structure)
      batches.opaque.box([sx(x), 5.1, z], [0.18, 2.7, 0.18], MARKET.structure, [0, 0, side * 0.55])
    }
    batches.opaque.box([sx(PLATFORM_MID), 6.2, z], [13.2, 0.34, 0.36], MARKET.structure)

    // Paired tile planes form a long kirizuma roof. Broad eaves, visible
    // rafters and a ridge cap do the Japanese work through silhouette.
    batches.opaque.box([sx(5.2), 6.72, z], [7.2, 0.25, BAY + 0.5], MARKET.roof, [0, 0, side * roofAngle])
    batches.opaque.box([sx(11.8), 6.72, z], [7.2, 0.25, BAY + 0.5], MARKET.roof, [0, 0, -side * roofAngle])
    batches.opaque.cylinder([sx(8.5), 7.15, z], [0.28, BAY + 0.6, 0.28], MARKET.structure, 8, [Math.PI / 2, 0, 0])
    batches.snow.box([sx(5.2), 6.87, z], [7.0, 0.035, BAY + 0.25], 0xe8eceb, [0, 0, side * roofAngle])
    batches.snow.box([sx(11.8), 6.87, z], [7.0, 0.035, BAY + 0.25], 0xe8eceb, [0, 0, -side * roofAngle])

    for (const rz of [-5.2, -2.6, 0, 2.6, 5.2]) {
      batches.opaque.box([sx(PLATFORM_MID), 6.0, z + rz], [12.4, 0.13, 0.18], MARKET.structure2)
    }
    batches.light.box([sx(6.4), 5.25, z - 3.7], [0.48, 0.7, 0.48], MARKET.warm)
    batches.opaque.box([sx(6.4), 5.65, z - 3.7], [0.56, 0.12, 0.56], MARKET.structure)
  }

  // Shoji-inspired waiting enclosure. Frosted, not transparent: it remains a
  // mobile-friendly plane and never asks the renderer to sort an interior.
  batches.opaque.box([sx(17.0), 1.6, -7], [5.0, 0.8, 11.0], MARKET.structure)
  batches.opaque.box([sx(17.0), 4.75, -7], [5.2, 0.25, 11.2], MARKET.roof)
  batches.glass.box([sx(14.48), 3.05, -7], [0.08, 2.45, 10.4], 0xd6d1bd)
  for (let z = -11.5; z <= -2.5; z += 1.5) {
    batches.opaque.box([sx(14.4), 3.05, z], [0.13, 2.6, 0.13], MARKET.structure2)
  }
  for (const y of [2.25, 3.05, 3.85]) {
    batches.opaque.box([sx(14.38), y, -7], [0.14, 0.1, 10.3], MARKET.structure2)
  }

  // A small machiya entrance building stitches the platform into the market
  // lane. It is architecture, not a freestanding landmark ornament.
  batches.opaque.box([sx(18), 3.1, 27.5], [8.0, 6.2, 10.0], MARKET.wall)
  batches.opaque.box([sx(18), 1.8, 22.35], [8.4, 2.3, 0.35], MARKET.structure2)
  for (let x = -3.2; x <= 3.2; x += 0.8) {
    batches.opaque.box([sx(18 + x), 2.2, 22.1], [0.12, 2.8, 0.16], MARKET.structure)
  }
  batches.opaque.box([sx(15.8), 6.45, 27.5], [4.8, 0.28, 10.8], MARKET.roof, [0, 0, side * 0.18])
  batches.opaque.box([sx(20.2), 6.45, 27.5], [4.8, 0.28, 10.8], MARKET.roof, [0, 0, -side * 0.18])
  batches.light.box([sx(13.8), 3.55, 23], [0.48, 0.72, 0.48], MARKET.warm)
  batches.light.box([sx(22.2), 3.55, 23], [0.48, 0.72, 0.48], MARKET.warm)
}

/** Nara draws no glass: its recipe takes the three sinks ArtPass023 has. */
export function addNaraStation(opaque: ArtSink, lights: ArtSink, snow: ArtSink) {
  const P = NARA_PALETTE
  const SIDE = artSideOf(ART_STATION.nara)
  const sx = (x: number) => SIDE * x
  const INNER = PLATFORM_INNER
  const OUTER = PLATFORM_OUTER
  const MID = PLATFORM_MID
  // Five honest structural bays keep the 70 m railway scale. Stone bases,
  // timber posts and deep eaves are the hierarchy; ornament stays secondary.
  for (let bay = 0; bay < 5; bay++) {
    const z = -STATION_LEN / 2 + BAY / 2 + bay * BAY
    for (const x of [INNER + 1.55, OUTER - 0.65]) {
      opaque.box([sx(x), 1.4, z], [0.82, 0.4, 0.86], P.stone)
      opaque.box([sx(x), 3.95, z], [0.44, 4.7, 0.46], P.timber)
    }
    opaque.box([sx(MID), 6.18, z], [12.9, 0.34, 0.38], P.timberWarm)
    opaque.box([sx(MID), 5.82, z], [11.6, 0.16, 0.18], P.timber)
    // Rafter ends are broad enough to read in motion and are baked into the
    // same station draw instead of becoming repeated child meshes.
    for (const x of [2.0, 4.6, 7.2, 9.8, 12.4, 15.0]) {
      opaque.box([sx(x), 6.48, z], [0.16, 0.16, BAY - 0.35], P.timber)
    }
    lights.box([sx(7.1), 5.92, z - 3.7], [2.4, 0.1, 0.22], P.warm)
    lights.box([sx(7.1), 5.92, z + 3.7], [2.4, 0.1, 0.22], P.warm)
  }

  // Wide paired kawara planes hide the generic flat canopy without sharing
  // its plane. A shorter raised roof over the middle forms the Nara-specific
  // irimoya-like silhouette: low, open, but unmistakable from the cab.
  opaque.box([sx(5.0), 7.64, 0], [8.4, 0.28, 72.4], P.kawara, [0, 0, SIDE * 0.22])
  opaque.box([sx(12.8), 7.64, 0], [8.4, 0.28, 72.4], P.kawara, [0, 0, -SIDE * 0.22])
  opaque.cylinder([sx(8.9), 8.56, 0], [0.34, 72.9, 0.34], P.kawara, 8, [Math.PI / 2, 0, 0])
  opaque.box([sx(6.65), 9.02, 2], [5.0, 0.25, 31], P.kawara, [0, 0, SIDE * 0.27])
  opaque.box([sx(11.15), 9.02, 2], [5.0, 0.25, 31], P.kawara, [0, 0, -SIDE * 0.27])
  opaque.cylinder([sx(8.9), 9.7, 2], [0.27, 31.4, 0.27], P.kawara, 8, [Math.PI / 2, 0, 0])
  snow.box([sx(5.0), 7.8, 0], [8.1, 0.035, 72.0], 0xe9eef0, [0, 0, SIDE * 0.22])
  snow.box([sx(12.8), 7.8, 0], [8.1, 0.035, 72.0], 0xe9eef0, [0, 0, -SIDE * 0.22])
  snow.box([sx(6.65), 9.17, 2], [4.76, 0.035, 30.7], 0xf1f3f1, [0, 0, SIDE * 0.27])
  snow.box([sx(11.15), 9.17, 2], [4.76, 0.035, 30.7], 0xf1f3f1, [0, 0, -SIDE * 0.27])

  // An open waiting pavilion and timetable: enough human scale for a real
  // railway stop, deliberately no torii, pagoda or platform shrine dressing.
  opaque.box([sx(11.7), 1.55, 11], [4.8, 0.7, 15.5], P.stoneDark)
  for (const z of [4.2, 10.9, 17.7]) {
    opaque.box([sx(13.8), 3.45, z], [0.3, 3.45, 0.32], P.timber)
    opaque.box([sx(9.6), 3.45, z], [0.3, 3.45, 0.32], P.timber)
  }
  opaque.box([sx(11.7), 5.22, 11], [5.2, 0.24, 15.8], P.timberWarm)
  opaque.box([sx(13.95), 3.45, 11], [0.18, 2.9, 12.0], P.plaster)
  for (const z of [6.2, 8.1, 10, 11.9, 13.8, 15.7]) {
    opaque.box([sx(9.42), 3.25, z], [0.16, 2.7, 0.13], P.timber)
  }
  opaque.box([sx(9.38), 2.05, 11], [0.16, 0.13, 11.8], P.timber)
  opaque.box([sx(9.38), 3.1, 11], [0.16, 0.13, 11.8], P.timber)
  opaque.box([sx(7.2), 2.05, -15], [3.6, 0.28, 0.85], P.timberWarm)
  opaque.box([sx(7.2), 3.35, -15], [3.2, 1.85, 0.18], P.plaster)
  opaque.box([sx(7.2), 4.36, -15], [3.5, 0.18, 0.25], P.timber)
}

// ————————————————————————————————————————————————————————————————
// What the recipes plant, as the waiting crowd reads it.
// ————————————————————————————————————————————————————————————————

/** One primitive a recipe emitted, in the station's signed frame. */
export interface ArtRecordedPiece {
  kind: ArtSinkKind
  shape: 'box' | 'cylinder'
  center: ArtVec3
  size: ArtVec3
  rot: ArtVec3
}

/** Sinks that write nothing but the list of primitives, in call order. */
export function recordingSinks(): { sinks: ArtSinks; pieces: ArtRecordedPiece[] } {
  const pieces: ArtRecordedPiece[] = []
  const sink = (kind: ArtSinkKind): ArtSink => ({
    box: (xyz, scale, _color, rotation) => pieces.push({ kind, shape: 'box', center: xyz, size: scale, rot: rotation ?? [0, 0, 0] }),
    cylinder: (xyz, scale, _color, _sides, rotation) => pieces.push({ kind, shape: 'cylinder', center: xyz, size: scale, rot: rotation ?? [0, 0, 0] }),
  })
  return { sinks: { opaque: sink('opaque'), glass: sink('glass'), light: sink('light'), snow: sink('snow') }, pieces }
}

/** Every primitive of the authored station `index` (2, 3 or 4), recorded through its real recipe. */
export function recordArtStation(index: number): ArtRecordedPiece[] {
  const { sinks, pieces } = recordingSinks()
  if (index === ART_STATION.susukino) addSusukinoStation(sinks)
  else if (index === ART_STATION.nishiki) addNishikiStation(sinks)
  else if (index === ART_STATION.nara) addNaraStation(sinks.opaque, sinks.light, sinks.snow)
  return pieces
}

/**
 * A recorded primitive's bounds in the station's UNSIGNED frame (x = distance
 * from the track on the door side, the StationKit's and placeClear's `u`):
 * the eight corners of its box (a cylinder's bounding box, conservative,
 * as stationKitContract.pieceCorners does) placed with its rotation in the
 * signed frame, then x × side.
 */
export function artPieceAabb(p: ArtRecordedPiece, side: number): Aabb {
  const corners = pieceCorners({
    shape: 'box',
    sides: 8,
    top: 0,
    center: [p.center[0], p.center[1], p.center[2]],
    size: [p.size[0], p.size[1], p.size[2]],
    rot: [p.rot[0], p.rot[1], p.rot[2]],
    color: 0,
    glow: false,
    glass: false,
    snow: false,
  })
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const c of corners) {
    const v = [side * c[0], c[1], c[2]]
    for (let k = 0; k < 3; k++) {
      if (v[k] < min[k]) min[k] = v[k]
      if (v[k] > max[k]) max[k] = v[k]
    }
  }
  return { min: min as unknown as Aabb['min'], max: max as unknown as Aabb['max'] }
}

/**
 * Everything the three authored stations plant, as unsigned boxes per
 * station — what Game hands Passengers.setPlatformObstacles next to the kit's
 * pieces. Unfiltered: the crowd applies its own body band and footprint, the
 * same it applies to the kit.
 */
export function artPlatformObstacles(): { index: number; boxes: Aabb[] }[] {
  return [ART_STATION.susukino, ART_STATION.nishiki, ART_STATION.nara].map((index) => {
    const side = artSideOf(index)
    return { index, boxes: recordArtStation(index).map((p) => artPieceAabb(p, side)) }
  })
}
