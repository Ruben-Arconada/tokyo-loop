// THE PUBLISHED STREET (5d231f7 · src/game/streetLife.ts), byte for byte but for its import paths.
// test/npcLife.test.ts runs it beside today's StreetLife with `?npclife=off&kids=off` and holds the two to the
// same plan, the same writes and the same dice, frame by frame. Never edit it: it is what «as published» means.
// (Regenerate: git show 5d231f7:src/game/streetLife.ts, imports pointed at ../../src.)
// Explicit `.ts` imports: test/streetLife.test.ts runs this under node's own runner.
import * as THREE from 'three'
import { STATIONS } from '../../src/data/stations.ts'
import { groundHeightAt } from '../../src/game/Track.ts'
import { PLATFORM_GEOM } from '../../src/game/platformGeom.ts'
import { ART021_STATIONS } from '../../src/game/art021Contract.ts'
import { KANBAN_APPROACH_BOX } from '../../src/game/facadeLayout.ts'
import { PARCEL_LOTS5, cityParcelStops, parcelAt, parcelHash, type UrbanStop } from '../../src/game/terrainArt.ts'

// ————————————————————————————————————————————————————————————————
// The street that is lived in (design meeting 5, D5-4, `?street=off`).
//
// The seven blind judges said it of every downtown pose: «la calle no tiene
// nada» — no people, no bicycles. This puts people on the pavements beside
// the line, and parked bicycles, in the SAME instanced sprite draw as the
// platforms' crowd (Passengers.ts): no draw, no program, no texture.
//
// Two halves, both here so a node test can drive them without a browser:
//
//   · planStreetSpots — WHERE a person may stand. Static: computed once from
//     the built world, its jitter rolled from the 'street-life' stream (no
//     other system draws from it). A spot is refused in the gauge and the
//     corridor (inside the fence), in a station's volume (the 70 m platform
//     and the cameras around it, both sides), at a level crossing and on its
//     road, behind an approach board (its whole KANBAN_APPROACH_BOX) and
//     wherever something already stands on the ground (the obstacle grid
//     below: the strip's pieces, the fabric, the houses, the authored edges,
//     the station kits, the poles). Consecutive free spots of one lane and
//     side are a RUN: what a walker walks along.
//   · StreetLife — WHO stands there now. Dynamic and unseeded on purpose (it
//     is life, not the map; userData.dynamic keeps it out of the
//     fingerprints): ≤ STREET.maxActive slots recycled around the eye. A slot
//     appears or leaves only out of the view frustum or beyond the 108 u at
//     which the platform crowd already turns to sprites — except on a cut
//     (a teleport, a change of camera), which may reseed everything at once.
//
// Frame cost: positions of the active walkers only, one bounded update range,
// no allocation (typed arrays and scratch vectors made once).
// ————————————————————————————————————————————————————————————————

export const STREET = Object.freeze({
  /**
   * Live slots, walkers + standers + bicycles (acta: ≤ 120). 4 triangles each
   * (the sprite and its contact shadow), drawn or not: with the 袖看板's cap
   * (neonAtlas.SODE.max) that is the acta's +1.000 at night.
   */
  maxActive: 105,
  /** Slots live within this distance of the eye (acta: 160 u). */
  radius: 160,
  /** Nothing appears or leaves inside the frustum nearer than this (the 3D crowd's sprite cut, acta: 108 u). */
  lodDistance: 108,
  /** The frustum test's margin: a sprite is 1.15 u wide and the frustum is the previous frame's. */
  frustumPad: 2.5,
  /** Spots along a lane, world units. */
  pitch: 2.5,
  /** Lane laterals from the centreline: just behind the corridor fence (7.0 / −6.6), then out toward the buildings. */
  lanes: [7.9, 9.5, 11.3, 13.3, 15.4, 17.6] as readonly number[],
  /** ± this much per run start (the 'street-life' stream). */
  laneJitter: 0.25,
  /** Nothing nearer the centreline than this — the fence, and 4 u clear of the outer rail many times over. */
  innerMin: 7.6,
  /**
   * A station's volume, either side of its marker and on both sides of the
   * line: the 70 m platform, its 3 u ends, the CCTV mount beyond, and as much
   * again so nobody on the street reads as standing at the platform's head
   * beside the 駅員 (revision: Nagoya).
   */
  stationHalf: PLATFORM_GEOM.len / 2 + 14,
  /** The level crossing's cone and road (terrainArt.PARCEL.crossingClear 30 + its fade 8, plus a body). */
  crossingClear: 39,
  /** A body is a column from just above the ground to above head height; anything solid in it refuses the spot. */
  bodyFrom: 0.15,
  bodyTo: 2.0,
  bodyR: 0.45,
  /** Share of spots that hold a parked bicycle instead of a walkway (they break the run there). */
  bikeShare: 0.07,
  /** Share of the people that stand (talking, waiting) instead of walking. */
  standShare: 0.15,
  /** A walkway shorter than this many spots holds people standing, never walking (one spot: a walk on the spot). */
  minWalkRun: 3,
  /**
   * The walk cycle the sprite sheet draws: 4 frames at 7.5 frames/s
   * (Passengers.ts' vertex shader), two steps of 0.4 u. A walker moves at
   * stride / cycle ± speedJitter — the feet do not slide (acta: ±15 %).
   */
  frames: 4,
  frameRate: 7.5,
  stride: 0.8,
  speedJitter: 0.1,
  /** No two walkers nearer than this share a phase (frame offset of the cycle). */
  phaseRadius: 10,
  /** An eye that jumps this far in one frame was cut (teleport, change of view): the street may reseed. */
  cut: 30,
  /** Density by the eye's urbanity (AmbienceTrack.sample at the EYE's t): a floor for the Kyoto market streets, all slots downtown. */
  densityFloor: 0.4,
  /** On a reseed, this share of the slots goes to spots inside the frustum (a cut is the only time a slot may appear in view). */
  seedInView: 0.85,
  /** …and of those, this share within seedNearDistance of the eye (the density near the eye comes first: acta, Aiko). */
  seedNear: 0.8,
  seedNearDistance: 60,
  /** Non-roof triangles whose lowest point is above this are not stored (no body on the walked ground reaches them). */
  wallSkipAbove: 4,
  /**
   * The ground round a spot that must be walked ground too (the four
   * neighbours at this distance, along the line and across it): a person
   * at the very edge of a paddy or a 畑 reads as standing in it (the blind
   * look: «de pie sobre los arrozales inundados» at Nara, figures on the
   * furrows at Enoshima).
   */
  groundAround: 2,
  /**
   * In a car park with painted stalls or rope markers (lotMarked), further
   * than this from an OUTER joint (one with something that is not a marked
   * lot on its other side) is the middle of the lot: nobody stands there and
   * no bicycle is left there, people only walk through it (the blind look:
   * «gente de pie en medio de las plazas de un aparcamiento vacío»; the
   * brief: «en el borde/acera del solar o caminando por él»).
   */
  lotEdge: 1.2,
  /** A walker arrives in the middle of a marked car park only with at most this many walkers within phaseRadius. */
  lotWalkersNear: 2,
  /** At night (the day cycle's nightFactor over this) no bicycle is parked out: one in a dark street read as clutter. */
  bikeNight: 0.5,
  /** Two people never closer than this when one appears. */
  personal: 1.4,
  /** …and no more than `clusterMax` within `clusterRadius` of a newcomer: a street, not a gathering on one lot (revision: Nishiki). */
  clusterRadius: 7,
  clusterMax: 3,
})

/**
 * An approach board as the cab reads it (Scenery.buildApproachBoards: a
 * 1.7 × 1.25 plate 2.15 over the ground, 7.5 u to the driver's left), its
 * rectangle grown by half its size on every side, and the eye distances it
 * is read from (36 u in: further, the plate is a few pixels and a figure
 * beside it is a figure in the street). A pedestrian whose body
 * falls inside that rectangle from any of those eyes is refused: nothing
 * walks behind or in front of the board's face as the driver reads it
 * (measured against the tableros of ed1fc43, night and day). Everywhere else on
 * the board's side the street is the street (revision: the whole
 * KANBAN_APPROACH_BOX emptied the pavements of every reclaimed pose; the box
 * is for loud emitters, and still holds for the 袖看板).
 */
export const BOARD_SIGHT = Object.freeze({
  lateral: 7.5,
  halfW: 0.85,
  y: 2.15,
  halfH: 0.625,
  grow: 0.5,
  eyeY: 3.15,
  eyes: [10, 13, 16, 20, 24, 28, 32, 36] as readonly number[],
})

/**
 * The parcel families nobody walks on (terrainArt.parcelAt): a 畑's furrows
 * and a paddy's water or crop. The lots of the town (asphalt, gravel, earth),
 * a meadow and the verge inside the first row are ground a person crosses.
 */
export const STREET_UNWALKABLE: readonly string[] = Object.freeze(['paddy', 'field'])

/**
 * Is the ground at (x, z), `lateral` from the centreline, ground a person
 * walks on? A parcel that is a 畑 or a paddy is not (the revision found
 * people on furrows at Nishiki and on a flooded paddy at Nara). The verge
 * inside the first row of parcels is: a path between the fence and the
 * fields, the 畦道 of a farmed stretch. `parcel` is terrainArt.parcelAt at
 * the spot's own t (Game supplies it).
 */
export function streetGroundWalkable(x: number, z: number, lateral: number, parcel: (x: number, z: number, lateral: number) => { strength: number; family: string }): boolean {
  return groundWalkable(parcel(x, z, lateral))
}

/** The parcel the terrain paints at a point, as far as the street needs it (terrainArt.ParcelSample). */
export interface StreetGround {
  strength: number
  family: string
  /** Distance to the nearest 畦 / joint (u). */
  edge: number
  /** parcelKey(row, cell): the cell's own hash, which decides its markings. */
  key: number
}

/** A parcel a person walks on: faint (the fence's verge, a crossing) or not a 畑 or a paddy. */
export function groundWalkable(p: { strength: number; family: string }): boolean {
  return p.strength < 0.5 || !STREET_UNWALKABLE.includes(p.family)
}

/**
 * A car park the terrain marks out: asphalt (stalls) or, with D5-3's lots
 * (`lots5`), the gravel lots whose cell die is under ropeShare (トラロープ)
 * — the shader's own test (terrainArt's lot branch: fo = the hash's low
 * byte). Parcels the terrain paints at less than half weight are not.
 */
export function lotMarked(p: StreetGround, lots5: boolean): boolean {
  if (p.strength < 0.5) return false
  if (p.family === 'asphalt') return true
  return lots5 && p.family === 'gravel' && (parcelHash(p.key) & 255) / 256 < PARCEL_LOTS5.ropeShare
}

/** The graphics fuses the street's ground answers to (gfxFlags' names; Game hands GFX itself). */
export interface StreetGroundFlags {
  readonly parcels: boolean
  readonly groundTone: boolean
  readonly lots5: boolean
}

/**
 * The parcel the terrain PAINTS at a street spot (D5-4), asked of
 * terrainArt.parcelAt exactly as nearRow.ts' nearRowLife asks it for its
 * cars — TWIN of its `mineralAt`: the same three conditions, changed
 * together.
 *   · `?groundtone=off`: the mineral weight is 0 (writeGroundTone writes k = 0).
 *   · a trench (trenchDepthAt > 0.4): 0 (the ribbon writes 0 there).
 *   · `?parcels=off`: no parcel is painted, so there is no ground to ask —
 *     undefined, and every spot is walked ground.
 * Otherwise the AmbienceTrack's mineral (`mineralOf`, Game's
 * ambience.sample(t).groundMineral.w), in 4 u bins like nearRow's. With
 * D5-3's lots (`?lots`, GFX.lots5) the city stops go in too, the ones
 * createTerrainMaterial hands the shader (cityParcelStops from the station
 * markers): a 畑 by a city station is painted as a gravel lot there.
 */
export function streetGroundSampler(
  track: StreetTrack,
  mineralOf: (t: number) => number,
  flags: StreetGroundFlags,
): ((x: number, z: number, t: number, lateral: number) => StreetGround) | undefined {
  if (!flags.parcels) return undefined
  const L = track.getLength()
  const mineralCache = new Map<number, number>()
  const mineralAt = (s: number) => {
    if (!flags.groundTone) return 0
    const bin = Math.floor(s / 4)
    let m = mineralCache.get(bin)
    if (m === undefined) {
      const t = ((((bin + 0.5) * 4) / L) % 1 + 1) % 1
      if (track.trenchDepthAt(t) > 0.4) m = 0
      else m = mineralOf(t)
      mineralCache.set(bin, m)
    }
    return m
  }
  let urban: UrbanStop[] | null = null
  if (flags.lots5) {
    const p = new THREE.Vector3()
    urban = cityParcelStops(
      STATIONS.map((st, i) => {
        const t = track.markerFor(i).tFraction
        track.pointAt(t, p)
        return { x: p.x, z: p.z, s: t * L, district: st.theme.district }
      }),
    )
  }
  const opts = { urban }
  return (x, z, t, lateral) => {
    const s = (((t * L) % L) + L) % L
    return parcelAt(x, z, mineralAt(s), lateral, s, 0, opts)
  }
}

/** The walk speed whose cycle matches the drawn stride. */
export const STREET_WALK_SPEED = STREET.stride / (STREET.frames / STREET.frameRate)

/** How many of the slots are live at an eye of this urbanity. */
export function streetDensity(urbanity: number): number {
  const u = Math.min(1, Math.max(0, urbanity))
  return STREET.densityFloor + (1 - STREET.densityFloor) * u
}

// ——— Where a person may stand ——————————————————————————————————————

export interface StreetTrack {
  getLength(): number
  pointAt(t: number, target?: THREE.Vector3): THREE.Vector3
  tangentAt(t: number, target?: THREE.Vector3): THREE.Vector3
  markerFor(s: number): { tFraction: number }
  trenchDepthAt(t: number): number
}

export interface StreetWorld {
  /** Something solid stands in a body column at (x, z) whose ground is `y`? (ObstacleGrid.blocked, the fabric, the station shells.) */
  blocked(x: number, z: number, y: number, r: number): boolean
  /** World (x, z) of each level crossing (terrainArt.PARCEL_CROSSINGS). */
  crossings: readonly (readonly [number, number])[]
  /** Every approach board: (x, y) the track point abreast of it, (z, w) the direction of travel (facadeShader's layout). */
  boards: readonly { x: number; y: number; z: number; w: number }[]
  /**
   * The parcel the terrain paints at (x, z), track fraction t, signed
   * lateral `lateral`: Game asks terrainArt.parcelAt with the mineral the
   * ground is painted with, the same numbers that paint the fields.
   * A spot needs walked ground under it AND around it (STREET.groundAround).
   * Omitted (or `?parcels=off`, where no parcel is painted): everything is
   * walked ground and no lot is marked.
   */
  ground?(x: number, z: number, t: number, lateral: number): StreetGround
  /** D5-3's lots are drawn (GFX.lots5): the gravel lots carry rope markers. */
  lotMarks?: boolean
}

/** The spots, as flat arrays (one entry per spot), and the runs over them. */
export interface StreetSpots {
  count: number
  x: Float32Array
  y: Float32Array
  z: Float32Array
  /** Track fraction of the spot. */
  t: Float32Array
  /** −1 / +1, frameAt's convention (normal = (−tz, 0, tx) is +1). */
  side: Int8Array
  /** Signed lateral offset from the centreline. */
  lateral: Float32Array
  /** Run index of a walkway spot, −1 for a bicycle's. */
  run: Int32Array
  /** Bicycle spots, by spot index. */
  bikes: Int32Array
  /** Per run: its first spot and how many it has (walkway spots are consecutive in the arrays). */
  runStart: Int32Array
  runLength: Int32Array
  runCount: number
  /** Spots bucketed by track fraction (BUCKET_U of arc each): bucketStart[b]…bucketStart[b+1] index into bucketSpots. */
  bucketStart: Int32Array
  bucketSpots: Int32Array
  buckets: number
  /** Where each kind of refusal fell (the dev report). */
  refused: Record<StreetRefusal, number>
  /**
   * 1 where the spot is the middle of a marked car park (refused.lot counts
   * them): somebody may walk through it, nobody stands in it and no bicycle
   * is left there.
   */
  walkOnly: Uint8Array
}

export type StreetRefusal = 'zone' | 'trench' | 'station' | 'crossing' | 'board' | 'surface' | 'lot' | 'solid'

/** Arc length of a spot bucket. */
export const BUCKET_U = 20

/** Districts whose streets are walked: the tiers with a street front, and the authored Susukino and Nishiki edges. */
export function streetZone(stationIndex: number): boolean {
  const st = STATIONS[stationIndex]
  if (!st) return false
  return st.theme.tier !== 'quiet' || (ART021_STATIONS as readonly number[]).includes(stationIndex)
}

/** Index of the station whose zone (midpoint to midpoint between markers) holds track fraction t. */
export function zoneOfT(markers: readonly number[], t: number): number {
  const n = markers.length
  let best = 0
  let bestD = Infinity
  for (let s = 0; s < n; s++) {
    let d = Math.abs(t - markers[s])
    d = Math.min(d, 1 - d)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

/** Signed arc fraction from `from` to `to`, wrapped into (−½, ½]. */
function wrapDelta(to: number, from: number): number {
  let d = to - from
  d -= Math.round(d)
  return d
}

/**
 * Is a body at (x, z) inside an approach board's box (KANBAN_APPROACH_BOX)?
 * `boards` are every board of the ring as the scene holds them — (x, z) the
 * track point abreast of the board, (z, w) the direction of travel there,
 * facadeShader's layout. All of them, not only the loud ones: a pedestrian
 * is no shop sign, but a figure walking in the ring round a board's face is
 * exactly what the board's contrast is measured against.
 */
export function behindApproachBoard(boards: readonly { x: number; y: number; z: number; w: number }[], x: number, z: number, r: number): boolean {
  const B = KANBAN_APPROACH_BOX
  for (const bd of boards) {
    const dx = x - bd.x
    const dz = z - bd.y
    const a = dx * bd.z + dz * bd.w
    const l = dx * bd.w - dz * bd.z
    if (a + r > -B.back && a - r < B.ahead && l + r > B.inner && l - r < B.outer) return true
  }
  return false
}

/**
 * Does a body (0.15–1.9 over the ground, radius r) at (x, z) fall inside an
 * approach board's grown rectangle as the cab reads it from any of
 * BOARD_SIGHT.eyes? The eye sits on the axis, 3.15 over the ground; for a
 * point `a` along the line past the board and `l` toward its side, the ray
 * from an eye `D` short of the board crosses the board's plane at
 * f = D / (D + a) of the way: lateral l·f, height eye + (y − eye)·f.
 */
export function inBoardSightline(boards: readonly { x: number; y: number; z: number; w: number }[], x: number, z: number, r: number): boolean {
  const B = BOARD_SIGHT
  const half = B.halfW * (1 + 2 * B.grow)
  const halfH = B.halfH * (1 + 2 * B.grow)
  for (const bd of boards) {
    const dx = x - bd.x
    const dz = z - bd.y
    const a = dx * bd.z + dz * bd.w
    const l = dx * bd.w - dz * bd.z
    if (l + r < B.lateral - half) continue
    for (const D of B.eyes) {
      if (D + a < 1) continue
      const f = D / (D + a)
      if (l * f + r * f < B.lateral - half || (l - r) * f > B.lateral + half) continue
      const yLow = B.eyeY + (STREET.bodyFrom - B.eyeY) * f
      const yHigh = B.eyeY + (STREET.bodyTo - B.eyeY) * f
      if (Math.max(yLow, yHigh) < B.y - halfH || Math.min(yLow, yHigh) > B.y + halfH) continue
      return true
    }
  }
  return false
}

/**
 * Every spot of the ring. `rng` is the 'street-life' stream; it is rolled a
 * fixed number of times per candidate (two) BEFORE any refusal, so what the
 * world refuses never shifts the dice of a later spot.
 */
export function planStreetSpots(track: StreetTrack, world: StreetWorld, rng: () => number): StreetSpots {
  const L = track.getLength()
  const n = STATIONS.length
  const markers = Array.from({ length: n }, (_, s) => track.markerFor(s).tFraction)
  const eligible = Array.from({ length: n }, (_, s) => streetZone(s))
  const perLane = Math.floor(L / STREET.pitch)
  const refused: Record<StreetRefusal, number> = { zone: 0, trench: 0, station: 0, crossing: 0, board: 0, surface: 0, lot: 0, solid: 0 }
  const xs: number[] = []
  const ys: number[] = []
  const zs: number[] = []
  const ts: number[] = []
  const sides: number[] = []
  const lats: number[] = []
  const runs: number[] = []
  const bikes: number[] = []
  const runStart: number[] = []
  const runLength: number[] = []
  const walkOnly: number[] = []
  // What does not depend on the lane, once per step along the line.
  const why = new Int8Array(perLane) // 0 open, else the refusal's index + 1
  const REASON: StreetRefusal[] = ['zone', 'trench', 'station']
  const px = new Float32Array(perLane)
  const py = new Float32Array(perLane)
  const pz = new Float32Array(perLane)
  const tx = new Float32Array(perLane)
  const tz = new Float32Array(perLane)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let k = 0; k < perLane; k++) {
    const t = (k + 0.5) / perLane
    if (!eligible[zoneOfT(markers, t)]) {
      why[k] = 1
      continue
    }
    if (track.trenchDepthAt(t) > 0.25) {
      why[k] = 2
      continue
    }
    let inStation = false
    for (let s = 0; s < n && !inStation; s++) if (Math.abs(wrapDelta(t, markers[s])) * L < STREET.stationHalf) inStation = true
    if (inStation) {
      why[k] = 3
      continue
    }
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    px[k] = p.x
    py[k] = p.y
    pz[k] = p.z
    tx[k] = tg.x
    tz[k] = tg.z
  }

  /** Why a body may not stand at lateral `lat` of step k (null: it may). The dice are rolled before, never here. */
  const refusal = (k: number, t: number, side: number, lat: number): StreetRefusal | null => {
    const x = px[k] - tz[k] * side * lat
    const z = pz[k] + tx[k] * side * lat
    for (const [cx, cz] of world.crossings) if (Math.hypot(x - cx, z - cz) < STREET.crossingClear) return 'crossing'
    if (inBoardSightline(world.boards, x, z, STREET.bodyR)) return 'board'
    if (world.blocked(x, z, groundHeightAt(py[k], lat), STREET.bodyR)) return 'solid'
    // (After the cheaper grid: five parcel lookups a candidate.)
    // A pavement or a street, never a field, nor its very edge: the reviewers found people walking on 畑 furrows and
    // standing on a flooded paddy. The spot and its four neighbours (along the line and across it) are walked ground.
    if (!world.ground) return null
    const marks = !!world.lotMarks
    const c = world.ground(x, z, t, side * lat)
    if (!groundWalkable(c)) return 'surface'
    const d = STREET.groundAround
    // …and never in the middle of a marked car park: on its edge, its curb. An edge is a joint with something that
    // is not a marked lot on its other side (a neighbour that is not one): the joint between two stall cells, or two
    // rows of one car park, is the middle of the car park (revision: the aisle at Enoshima).
    let outerEdge = false
    for (let q = 0; q < 4; q++) {
      const along = q === 0 ? d : q === 1 ? -d : 0
      const across = q === 2 ? d : q === 3 ? -d : 0
      const nx = x + tx[k] * along - tz[k] * side * across
      const nz = z + tz[k] * along + tx[k] * side * across
      const nt = (((t + along / L) % 1) + 1) % 1
      const n = world.ground(nx, nz, nt, side * (lat + across))
      if (!groundWalkable(n)) return 'surface'
      if (!lotMarked(n, marks)) outerEdge = true
    }
    if (lotMarked(c, marks) && (c.edge > STREET.lotEdge || !outerEdge)) return 'lot'
    return null
  }

  for (const side of [1, -1] as const) {
    for (const lane of STREET.lanes) {
      let open = -1
      let jitter = 0
      const close = () => {
        if (open >= 0) {
          runLength.push(xs.length - runStart[open])
          open = -1
        }
      }
      for (let k = 0; k < perLane; k++) {
        const t = (k + 0.5) / perLane
        // Fixed dice per candidate, whatever happens to it.
        const jRoll = rng()
        const kindRoll = rng()
        if (why[k]) {
          refused[REASON[why[k] - 1]]++
          close()
          continue
        }
        // A run takes its lane offset once, at its first spot: a walker does not weave.
        if (open < 0) jitter = (jRoll - 0.5) * 2 * STREET.laneJitter
        const lat = Math.max(STREET.innerMin, lane + jitter)
        const no = refusal(k, t, side, lat)
        if (no === 'solid' || no === 'crossing' || no === 'board' || no === 'surface') {
          refused[no]++
          close()
          continue
        }
        // The middle of a marked car park is a place to walk THROUGH, never to stand or leave a bicycle in (the
        // brief: «en el borde/acera del solar o caminando por él»). Refusing it emptied the lot nearest the cab at
        // Nishiki (revision: 14 figures of ≥ 12 px down to 3); its walkway goes on through it instead.
        const lotMiddle = no === 'lot'
        if (lotMiddle) refused.lot++
        const x = px[k] - tz[k] * side * lat
        const z = pz[k] + tx[k] * side * lat
        const y = groundHeightAt(py[k], lat)
        walkOnly.push(lotMiddle ? 1 : 0)
        if (kindRoll < STREET.bikeShare && !lotMiddle) {
          // A parked bicycle stands where it is and ends the walkway there.
          close()
          bikes.push(xs.length)
          runs.push(-1)
        } else {
          if (open < 0) {
            open = runStart.length
            runStart.push(xs.length)
          }
          runs.push(open)
        }
        xs.push(x)
        ys.push(y)
        zs.push(z)
        ts.push(t)
        sides.push(side)
        lats.push(side * lat)
      }
      close()
    }
  }
  // Buckets by arc, for the per-frame search near the eye.
  const buckets = Math.max(1, Math.ceil(L / BUCKET_U))
  const counts = new Int32Array(buckets + 1)
  const bucketOf = (t: number) => Math.min(buckets - 1, Math.floor(t * buckets))
  for (const t of ts) counts[bucketOf(t) + 1]++
  for (let b = 0; b < buckets; b++) counts[b + 1] += counts[b]
  const bucketSpots = new Int32Array(ts.length)
  const fill = counts.slice(0, buckets)
  ts.forEach((t, i) => {
    bucketSpots[fill[bucketOf(t)]++] = i
  })
  return {
    count: xs.length,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    z: Float32Array.from(zs),
    t: Float32Array.from(ts),
    side: Int8Array.from(sides),
    lateral: Float32Array.from(lats),
    run: Int32Array.from(runs),
    bikes: Int32Array.from(bikes),
    runStart: Int32Array.from(runStart),
    runLength: Int32Array.from(runLength),
    runCount: runStart.length,
    bucketStart: counts,
    bucketSpots,
    buckets,
    refused,
    walkOnly: Uint8Array.from(walkOnly),
  }
}

/**
 * A coarse mask of the ground the streets can touch: cells of 16 u within
 * the outermost lane (plus a body) of a track sample in a walked zone. The
 * obstacle grid drops everything outside it before storing a box.
 */
export function streetCorridorMask(track: StreetTrack): (x: number, z: number) => boolean {
  const CELL = 16
  const L = track.getLength()
  const n = STATIONS.length
  const markers = Array.from({ length: n }, (_, s) => track.markerFor(s).tFraction)
  const reach = STREET.lanes[STREET.lanes.length - 1] + STREET.laneJitter + STREET.bodyR + CELL
  const steps = Math.ceil(L / 8)
  const pts: number[] = []
  const p = new THREE.Vector3()
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let k = 0; k < steps; k++) {
    const t = k / steps
    if (!streetZone(zoneOfT(markers, t))) continue
    track.pointAt(t, p)
    pts.push(p.x, p.z)
    minX = Math.min(minX, p.x - reach)
    maxX = Math.max(maxX, p.x + reach)
    minZ = Math.min(minZ, p.z - reach)
    maxZ = Math.max(maxZ, p.z + reach)
  }
  if (pts.length === 0) return () => false
  // A flat bitmap over the walked stretches' bounds: one array read per question.
  const x0 = Math.floor(minX / CELL)
  const z0 = Math.floor(minZ / CELL)
  const cols = Math.floor(maxX / CELL) - x0 + 1
  const rows = Math.floor(maxZ / CELL) - z0 + 1
  const bits = new Uint8Array(cols * rows)
  for (let i = 0; i < pts.length; i += 2) {
    for (let cx = Math.floor((pts[i] - reach) / CELL); cx <= Math.floor((pts[i] + reach) / CELL); cx++) {
      for (let cz = Math.floor((pts[i + 1] - reach) / CELL); cz <= Math.floor((pts[i + 1] + reach) / CELL); cz++) bits[(cz - z0) * cols + (cx - x0)] = 1
    }
  }
  return (x, z) => {
    const cx = Math.floor(x / CELL) - x0
    const cz = Math.floor(z / CELL) - z0
    return cx >= 0 && cz >= 0 && cx < cols && cz < rows && bits[cz * cols + cx] === 1
  }
}

// ——— What stands on the ground (built once, from the scene) ——————————————

/**
 * Axis-aligned boxes of what stands near the street, in a flat grid. Built
 * from the scene AFTER every builder ran, so whatever the strip, the fabric
 * or the kits put down — today's or a later package's — is what the
 * pedestrians keep out of. For a fused mesh each triangle gives a box (a
 * box's top face or a gable covers its footprint); an instanced pool gives
 * one per instance.
 */
export class ObstacleGrid {
  static readonly CELL = 4
  /** Floats per box: x0, x1, y0, y1, z0, z1, soft. */
  static readonly STRIDE = 7
  private readonly minX: number
  private readonly minZ: number
  private readonly cols: number
  private readonly rows: number
  private readonly start: Int32Array
  private readonly boxes: Float32Array
  readonly boxCount: number

  /**
   * `near(x, z)` says whether a box there can matter at all (a coarse corridor
   * mask); everything else is dropped before it is stored. `soft(mesh)` marks
   * what a body cannot walk through but light can lie under (a hedge, a
   * shrub): `blocked(…, hardOnly)` skips it.
   */
  constructor(meshes: readonly THREE.Mesh[], near: (x: number, z: number) => boolean, soft: (mesh: THREE.Mesh) => boolean = () => false) {
    const list: number[] = []
    const m = new THREE.Matrix4()
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false)
      const kind = soft(mesh) ? 1 : 0
      const geo = mesh.geometry
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        const inst = mesh as THREE.InstancedMesh
        if (!geo.boundingBox) geo.computeBoundingBox()
        // Each instance's box by its centre and the absolute matrix (Arvo): six numbers, not eight corners.
        const bb = geo.boundingBox!
        const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2
        const hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2
        const world = inst.matrixWorld
        const identity = world.equals(IDENTITY)
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, m)
          if (!identity) m.premultiply(world)
          const e = m.elements
          const X = e[0] * cx + e[4] * cy + e[8] * cz + e[12]
          const Z = e[2] * cx + e[6] * cy + e[10] * cz + e[14]
          if (!near(X, Z)) continue
          const Y = e[1] * cx + e[5] * cy + e[9] * cz + e[13]
          const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz
          const ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz
          const ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz
          list.push(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, kind)
        }
        continue
      }
      const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined
      if (!pos) continue
      const idx = geo.getIndex()
      const triCount = idx ? idx.count / 3 : pos.count / 3
      // Raw arrays and the matrix's own numbers: this loop sees every triangle
      // of the strip, the edges and the kits (≈ 10⁵), once, at load.
      const P = pos.array as ArrayLike<number>
      const stride = (pos as THREE.BufferAttribute & { data?: { stride: number } }).data ? -1 : pos.itemSize
      const I = idx ? (idx.array as ArrayLike<number>) : null
      const e = mesh.matrixWorld.elements
      const tx = new Float64Array(3)
      const ty = new Float64Array(3)
      const tz = new Float64Array(3)
      for (let f = 0; f < triCount; f++) {
        for (let c = 0; c < 3; c++) {
          const vi = I ? I[f * 3 + c] : f * 3 + c
          let px: number, py: number, pz: number
          if (stride > 0) {
            px = P[vi * stride]
            py = P[vi * stride + 1]
            pz = P[vi * stride + 2]
          } else {
            px = pos.getX(vi)
            py = pos.getY(vi)
            pz = pos.getZ(vi)
          }
          tx[c] = e[0] * px + e[4] * py + e[8] * pz + e[12]
          ty[c] = e[1] * px + e[5] * py + e[9] * pz + e[13]
          tz[c] = e[2] * px + e[6] * py + e[10] * pz + e[14]
        }
        const x0 = Math.min(tx[0], tx[1], tx[2])
        const x1 = Math.max(tx[0], tx[1], tx[2])
        const z0 = Math.min(tz[0], tz[1], tz[2])
        const z1 = Math.max(tz[0], tz[1], tz[2])
        if (!near((x0 + x1) / 2, (z0 + z1) / 2)) continue
        let y0 = Math.min(ty[0], ty[1], ty[2])
        const y1 = Math.max(ty[0], ty[1], ty[2])
        // A roof, a flat top or a soffit: what it covers is solid down to the
        // ground (a body inside a house touches none of its walls' slabs).
        // Walls keep their own height: a sign hanging above the pavement does
        // not close the pavement under it.
        const ax = tx[1] - tx[0], ay = ty[1] - ty[0], az = tz[1] - tz[0]
        const bx = tx[2] - tx[0], by = ty[2] - ty[0], bz = tz[2] - tz[0]
        const nx = ay * bz - az * by
        const ny = az * bx - ax * bz
        const nz = ax * by - ay * bx
        const len = Math.hypot(nx, ny, nz)
        if (len > 1e-9 && Math.abs(ny) / len > 0.5) y0 = -Infinity
        // A wall that starts above any walked ground's head height cannot touch a body (the walked zones lie within a few units of 0).
        else if (y0 > STREET.wallSkipAbove) continue
        list.push(x0, x1, y0, y1, z0, z1, kind)
      }
    }
    const B = ObstacleGrid.STRIDE
    const count = list.length / B
    this.boxCount = count
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    for (let i = 0; i < count; i++) {
      minX = Math.min(minX, list[i * B])
      maxX = Math.max(maxX, list[i * B + 1])
      minZ = Math.min(minZ, list[i * B + 4])
      maxZ = Math.max(maxZ, list[i * B + 5])
    }
    if (count === 0) {
      minX = minZ = 0
      maxX = maxZ = 1
    }
    const C = ObstacleGrid.CELL
    this.minX = minX
    this.minZ = minZ
    this.cols = Math.max(1, Math.ceil((maxX - minX) / C) + 1)
    this.rows = Math.max(1, Math.ceil((maxZ - minZ) / C) + 1)
    const cells = this.cols * this.rows
    const counts = new Int32Array(cells + 1)
    const span = (i: number, f: (cell: number) => void) => {
      const cx0 = Math.floor((list[i * B] - minX) / C)
      const cx1 = Math.floor((list[i * B + 1] - minX) / C)
      const cz0 = Math.floor((list[i * B + 4] - minZ) / C)
      const cz1 = Math.floor((list[i * B + 5] - minZ) / C)
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) f(cz * this.cols + cx)
    }
    for (let i = 0; i < count; i++) span(i, (c) => counts[c + 1]++)
    for (let c = 0; c < cells; c++) counts[c + 1] += counts[c]
    const fill = counts.slice(0, cells)
    const refs = new Int32Array(counts[cells])
    for (let i = 0; i < count; i++) span(i, (c) => (refs[fill[c]++] = i))
    this.start = counts
    // Store the boxes in reference order: one lookup reads contiguous memory.
    const boxes = new Float32Array(refs.length * B)
    for (let r = 0; r < refs.length; r++) for (let k = 0; k < B; k++) boxes[r * B + k] = list[refs[r] * B + k]
    this.boxes = boxes
  }

  /**
   * Does a body column of radius r on ground y at (x, z) touch a stored box
   * (only the hard ones — walls, not hedges — with `hardOnly`; from `from`
   * over the ground up to head height: from 1.6, a wall but not a garden fence)?
   */
  blocked(x: number, z: number, y: number, r: number, hardOnly = false, from: number = STREET.bodyFrom): boolean {
    const C = ObstacleGrid.CELL
    const y0 = y + from
    const y1 = y + STREET.bodyTo
    const cx0 = Math.floor((x - r - this.minX) / C)
    const cx1 = Math.floor((x + r - this.minX) / C)
    const cz0 = Math.floor((z - r - this.minZ) / C)
    const cz1 = Math.floor((z + r - this.minZ) / C)
    for (let cz = cz0; cz <= cz1; cz++) {
      if (cz < 0 || cz >= this.rows) continue
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cx < 0 || cx >= this.cols) continue
        const c = cz * this.cols + cx
        for (let k = this.start[c]; k < this.start[c + 1]; k++) {
          const b = k * ObstacleGrid.STRIDE
          if (hardOnly && this.boxes[b + 6] > 0) continue
          if (x + r < this.boxes[b] || x - r > this.boxes[b + 1]) continue
          if (z + r < this.boxes[b + 4] || z - r > this.boxes[b + 5]) continue
          if (y1 < this.boxes[b + 2] || y0 > this.boxes[b + 3]) continue
          return true
        }
      }
    }
    return false
  }
}

/**
 * The groups whose meshes stand on the ground near the streets. Ground, track,
 * sky and far scenery are left out on purpose (they would block everything or
 * nothing), and so is what hangs above head height (it fails the column test
 * anyway). A new group of standing things belongs here.
 */
/** A pool of light is refused by what stands above this over the ground: a wall, not a garden fence (neonAtlas, through Game). */
export const POOL_WALL_FROM = 1.6

/** What a body cannot cross but light lies under: vegetation of the corridor and the scatter. */
export const STREET_SOFT_GROUPS = /^(scrub|veg-corridor|pine-trunks|sakura-trunks|hill-trunks)/

export const STREET_OBSTACLE_GROUPS =
  /^(near-row|city-fabric|city-buildings|art021-|art023-|stationkit-|house-(walls|gables|hips|fences|gate-posts|decks|deck-posts|doors|awnings)|utility-poles|neon-sign-poles|approach-poles|platform-|scrub|pine-trunks|sakura-trunks|hill-(walls|trunks)|veg-corridor|catenary-poles|landmark|tunnel-|trench-)/

// ——— Who stands there now ————————————————————————————————————————————

const IDENTITY = new THREE.Matrix4()

/** At most this many arrivals and departures are logged per frame (the step spawns ≤ 4; departures are bounded by maxActive). */
const STREET_EVENTS_MAX = 96

/** aData.y modes of Passengers.ts' sprite shader. */
export const STREET_MODE = Object.freeze({ idle: 0, walk: 1, hidden: 2, pose: 3 })
/** Kinds of a live slot. */
const WALK = 0
const STAND = 1
const BIKE = 2

/** Where the street's slots live in the sprite attributes, and what they may draw. */
export interface StreetSink {
  /** aOffset (vec3 per instance). */
  offsets: Float32Array
  /** aData (row, mode, phase per instance). */
  data: Float32Array
  /** aMisc (scale, flip per instance). */
  misc: Float32Array
  /** First instance of the street's block. */
  base: number
  /** Sprite rows a person may wear (the commuter archetypes). */
  peopleRows: number
  /** The bicycles' cells: a row and the fixed frames (MODE_POSE). */
  bikeRow: number
  bikeFrames: readonly number[]
}

/** What one update wrote, for the attribute owner. */
export interface StreetWrites {
  /** Instance range of aOffset rewritten (count 0: none). */
  offsetFrom: number
  offsetCount: number
  dataDirty: boolean
  miscDirty: boolean
  /** vec3 writes this frame (the acta's ≤ 120). */
  vec3Writes: number
  /** Slots that appeared or left this frame, and whether the street was reseeded. */
  appeared: number
  left: number
  reseeded: boolean
}

/** Inputs of one frame. Plain numbers and one frustum, so a test can drive it. */
export interface StreetFrame {
  dt: number
  eye: THREE.Vector3
  /** Track fraction of the eye (Game's viewT). */
  eyeT: number
  urbanity: number
  /** The camera's frustum, or null (then nothing is "in view" and only distance decides). */
  frustum: THREE.Frustum | null
  /** Camera right on the ground plane, for which way a walker's profile faces. */
  rightX: number
  rightZ: number
  /** The day cycle's nightFactor (0 day … 1 night): no bicycle is parked out after dark (STREET.bikeNight). Omitted: day. */
  night?: number
}

export class StreetLife {
  readonly spots: StreetSpots
  private readonly sink: StreetSink
  private readonly rng: () => number
  /** Per slot: kind (−1 free), spot (stand/bike) or run (walk), position along the run in spots, direction, speed in spots/s, phase. */
  private readonly kind: Int8Array
  private readonly spot: Int32Array
  private readonly run: Int32Array
  private readonly pos: Float32Array
  private readonly dir: Int8Array
  private readonly speed: Float32Array
  private readonly phase: Int8Array
  private readonly flip: Int8Array
  private readonly wx: Float32Array
  private readonly wz: Float32Array
  /** Which spot is held by a standing person or a parked bicycle (one each). */
  private readonly held: Uint8Array
  private active = 0
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0)
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), STREET.frustumPad)
  readonly writes: StreetWrites = { offsetFrom: 0, offsetCount: 0, dataDirty: false, miscDirty: false, vec3Writes: 0, appeared: 0, left: 0, reseeded: false }
  /**
   * Where this frame's arrivals and departures happened (x, y, z each, in that
   * order; `eventCount` of them): what the test holds against the frustum.
   */
  readonly events = new Float32Array(STREET_EVENTS_MAX * 3)
  eventCount = 0

  constructor(spots: StreetSpots, sink: StreetSink, rng: () => number = Math.random) {
    this.spots = spots
    this.sink = sink
    this.rng = rng
    const n = STREET.maxActive
    this.kind = new Int8Array(n).fill(-1)
    this.spot = new Int32Array(n)
    this.run = new Int32Array(n)
    this.pos = new Float32Array(n)
    this.dir = new Int8Array(n)
    this.speed = new Float32Array(n)
    this.phase = new Int8Array(n)
    this.flip = new Int8Array(n).fill(1)
    this.wx = new Float32Array(n)
    this.wz = new Float32Array(n)
    this.held = new Uint8Array(spots.count)
    for (let i = 0; i < n; i++) this.hide(i)
  }

  /** Live slots right now. */
  get activeCount(): number {
    return this.active
  }

  /** Slot i's kind: 'walk' | 'stand' | 'bike' | null — for the tests and the dev report. */
  kindOf(i: number): 'walk' | 'stand' | 'bike' | null {
    const k = this.kind[i]
    return k === WALK ? 'walk' : k === STAND ? 'stand' : k === BIKE ? 'bike' : null
  }

  /** World (x, z) of slot i (valid while live). */
  positionOf(i: number): { x: number; z: number } {
    return { x: this.wx[i], z: this.wz[i] }
  }

  phaseOf(i: number): number {
    return this.phase[i]
  }

  /** Speed of a walker in world units per second (0 for the others). */
  worldSpeedOf(i: number): number {
    return this.kind[i] === WALK ? this.speed[i] * STREET.pitch : 0
  }

  update(f: StreetFrame): StreetWrites {
    const w = this.writes
    w.offsetFrom = Infinity
    w.offsetCount = 0
    w.dataDirty = false
    w.miscDirty = false
    w.vec3Writes = 0
    w.appeared = 0
    w.left = 0
    w.reseeded = false
    this.eventCount = 0
    const target = Math.min(STREET.maxActive, Math.round(STREET.maxActive * streetDensity(f.urbanity)))
    const jumped = this.lastEye.distanceToSquared(f.eye) > STREET.cut * STREET.cut
    this.lastEye.copy(f.eye)
    if (jumped) {
      this.reseed(f, target)
    } else {
      this.step(f, target)
    }
    if (w.offsetCount === 0) w.offsetFrom = 0
    else w.offsetCount = w.offsetCount - w.offsetFrom
    return w
  }

  // ——— internals ———

  private logEvent(x: number, y: number, z: number) {
    if (this.eventCount >= STREET_EVENTS_MAX) return
    const o = this.eventCount * 3
    this.events[o] = x
    this.events[o + 1] = y
    this.events[o + 2] = z
    this.eventCount++
  }

  private hide(i: number) {
    const d = this.sink.data
    const o = (this.sink.base + i) * 3
    d[o + 1] = STREET_MODE.hidden
  }

  /**
   * Is a body standing on (x, y, z) — its middle, 0.9 over its feet — in the
   * frustum and nearer than the sprite cut? The cut is padded like the
   * frustum (the frame read is the previous one, and the eye closes in at
   * speed): a body just past 108 u does not come or go in front of a cab
   * that will be within 108 of it next frame.
   */
  private inView(f: StreetFrame, x: number, y: number, z: number): boolean {
    const dx = x - f.eye.x
    const dz = z - f.eye.z
    const dy = y + 0.9 - f.eye.y
    const reach = STREET.lodDistance + STREET.frustumPad
    if (dx * dx + dy * dy + dz * dz >= reach * reach) return false
    if (!f.frustum) return false
    this.sphere.center.set(x, y + 0.9, z)
    return f.frustum.intersectsSphere(this.sphere)
  }

  private wroteOffset(i: number) {
    const w = this.writes
    if (i < w.offsetFrom) w.offsetFrom = i
    if (i + 1 > w.offsetCount) w.offsetCount = i + 1
    w.vec3Writes++
  }

  /** Where a walker is: between its run's spots. */
  private place(i: number) {
    const s = this.spots
    const start = s.runStart[this.run[i]]
    const len = s.runLength[this.run[i]]
    const p = Math.min(Math.max(this.pos[i], 0), len - 1)
    const k0 = Math.floor(p)
    const k1 = Math.min(len - 1, k0 + 1)
    const u = p - k0
    const a = start + k0
    const b = start + k1
    const o = (this.sink.base + i) * 3
    const x = s.x[a] + (s.x[b] - s.x[a]) * u
    const z = s.z[a] + (s.z[b] - s.z[a]) * u
    this.sink.offsets[o] = x
    this.sink.offsets[o + 1] = s.y[a] + (s.y[b] - s.y[a]) * u
    this.sink.offsets[o + 2] = z
    this.wx[i] = x
    this.wz[i] = z
    this.wroteOffset(i)
  }

  private placeAtSpot(i: number, spot: number) {
    const s = this.spots
    const o = (this.sink.base + i) * 3
    this.sink.offsets[o] = s.x[spot]
    this.sink.offsets[o + 1] = s.y[spot]
    this.sink.offsets[o + 2] = s.z[spot]
    this.wx[i] = s.x[spot]
    this.wz[i] = s.z[spot]
    this.wroteOffset(i)
  }

  /** Walkers within phaseRadius of (x, z), other than i. */
  private walkersNear(i: number, x: number, z: number): number {
    let n = 0
    const r2 = STREET.phaseRadius * STREET.phaseRadius
    for (let j = 0; j < STREET.maxActive; j++) {
      if (j === i || this.kind[j] !== WALK) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      if (dx * dx + dz * dz < r2) n++
    }
    return n
  }

  /** A phase no walker within phaseRadius holds, or −1. */
  private freePhase(i: number, x: number, z: number): number {
    let used = 0
    const r2 = STREET.phaseRadius * STREET.phaseRadius
    for (let j = 0; j < STREET.maxActive; j++) {
      if (j === i || this.kind[j] !== WALK) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      if (dx * dx + dz * dz < r2) used |= 1 << this.phase[j]
    }
    const start = Math.floor(this.rng() * STREET.frames)
    for (let k = 0; k < STREET.frames; k++) {
      const ph = (start + k) % STREET.frames
      if (!(used & (1 << ph))) return ph
    }
    return -1
  }

  /** Writes a slot's sprite cell, mode and phase. */
  private dress(i: number, mode: number, row: number, z: number, scale: number) {
    const o = (this.sink.base + i) * 3
    this.sink.data[o] = row
    this.sink.data[o + 1] = mode
    this.sink.data[o + 2] = z
    this.sink.misc[(this.sink.base + i) * 2] = scale
    this.writes.dataDirty = true
    this.writes.miscDirty = true
  }

  /** Brings slot i to life on spot `spot`. False if nothing fits there now. */
  private spawn(i: number, spot: number, f: StreetFrame): boolean {
    const s = this.spots
    const r = this.rng
    if (s.run[spot] < 0) {
      // A parked bicycle: its own cell of the staff row, a fixed frame.
      if (this.held[spot]) return false
      this.held[spot] = 1
      this.kind[i] = BIKE
      this.spot[i] = spot
      this.placeAtSpot(i, spot)
      const frame = this.sink.bikeFrames[Math.floor(r() * this.sink.bikeFrames.length)]
      this.dress(i, STREET_MODE.pose, this.sink.bikeRow, frame, 1.35)
      this.setFlip(i, r() < 0.5 ? 1 : -1)
      return true
    }
    const row = Math.floor(r() * this.sink.peopleRows)
    const scale = 0.92 + r() * 0.14
    // The die is always rolled (every arrival draws the same count up to here), but a walkway too short to walk
    // along keeps its person standing: on a run of one spot a walker stepped on the spot, on two it paced 2.5 u.
    // A walker that cannot walk here still rolls its way and its pace (two dice): every arrival on a walkway draws
    // the same count whatever the run's length (revision: the short-run branch used to skip them).
    const walks = r() >= STREET.standShare
    // Through the middle of a car park, only where the walkers round it leave phases to spare: there a walker that
    // later finds every phase taken cannot stop and stand (resolvePhases), so it should rarely have to. (Asked at the
    // spot, before anything is written.)
    const crowdedLot = s.walkOnly[spot] === 1 && this.walkersNear(i, s.x[spot], s.z[spot]) > STREET.lotWalkersNear
    if (walks && (s.runLength[s.run[spot]] < STREET.minWalkRun || crowdedLot)) {
      r()
      r()
    } else if (walks) {
      this.kind[i] = WALK
      this.run[i] = s.run[spot]
      this.pos[i] = spot - s.runStart[s.run[spot]]
      this.dir[i] = r() < 0.5 ? 1 : -1
      this.speed[i] = (STREET_WALK_SPEED * (1 + (r() * 2 - 1) * STREET.speedJitter)) / STREET.pitch
      this.place(i)
      const ph = this.freePhase(i, this.wx[i], this.wz[i])
      if (ph >= 0) {
        this.phase[i] = ph
        // The shader's walk frame is 2 + mod(floor(uTime·7.5 + aData.z·7), 4): z = ph/7 offsets it by whole frames.
        this.dress(i, STREET_MODE.walk, row, ph / 7, scale)
        this.facing(i, f)
        return true
      }
      // Every walking phase is taken here: this one waits instead.
    }
    // Nobody stands in the middle of a marked car park: there one only walks through.
    if (this.held[spot] || s.walkOnly[spot]) {
      this.kind[i] = -1
      return false
    }
    this.held[spot] = 1
    this.kind[i] = STAND
    this.spot[i] = spot
    this.placeAtSpot(i, spot)
    this.dress(i, STREET_MODE.idle, row, Math.floor(r() * 2), scale)
    this.setFlip(i, r() < 0.5 ? 1 : -1)
    return true
  }

  private release(i: number) {
    const k = this.kind[i]
    if ((k === STAND || k === BIKE) && this.spot[i] >= 0) this.held[this.spot[i]] = 0
    this.kind[i] = -1
    this.hide(i)
    this.writes.dataDirty = true
  }

  private setFlip(i: number, flip: number) {
    if (this.flip[i] === flip) return
    this.flip[i] = flip
    this.sink.misc[(this.sink.base + i) * 2 + 1] = flip
    this.writes.miscDirty = true
  }

  /** A walker's profile faces its way of walking as the camera sees it (hysteresis, like the platform's walkers). */
  private facing(i: number, f: StreetFrame) {
    const s = this.spots
    const start = s.runStart[this.run[i]]
    const len = s.runLength[this.run[i]]
    if (len < 2) return
    const k = Math.min(len - 2, Math.max(0, Math.floor(this.pos[i])))
    const dx = (s.x[start + k + 1] - s.x[start + k]) * this.dir[i]
    const dz = (s.z[start + k + 1] - s.z[start + k]) * this.dir[i]
    const d = Math.hypot(dx, dz) || 1
    const dot = (f.rightX * dx + f.rightZ * dz) / d
    if (Math.abs(dot) > 0.25) this.setFlip(i, dot >= 0 ? 1 : -1)
  }

  /** Is someone already within arm's length of (x, z), or are there enough people round it already? Two people never stand in one place, and a street is not a gathering. */
  private crowded(x: number, z: number): boolean {
    const r2 = STREET.personal * STREET.personal
    const c2 = STREET.clusterRadius * STREET.clusterRadius
    let near = 0
    for (let j = 0; j < STREET.maxActive; j++) {
      if (this.kind[j] < 0) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      const d2 = dx * dx + dz * dz
      if (d2 < r2) return true
      if (d2 < c2 && ++near >= STREET.clusterMax) return true
    }
    return false
  }

  /** A random free spot in reach of the eye (within `maxDist`), or −1. `wantView`: −1 any, 0 out of view only, 1 in view only. */
  private pickSpot(f: StreetFrame, wantView: number, tries: number, maxDist: number = STREET.radius): number {
    const s = this.spots
    if (s.count === 0) return -1
    const centre = Math.floor((((f.eyeT % 1) + 1) % 1) * s.buckets)
    const reach = Math.ceil(maxDist / BUCKET_U) + 1
    const r2 = maxDist * maxDist
    for (let k = 0; k < tries; k++) {
      const b = (((centre + Math.floor((this.rng() * 2 - 1) * reach)) % s.buckets) + s.buckets) % s.buckets
      const n = s.bucketStart[b + 1] - s.bucketStart[b]
      if (n === 0) continue
      const spot = s.bucketSpots[s.bucketStart[b] + Math.floor(this.rng() * n)]
      // After dark no bicycle comes out: a parked one in an unlit street read as clutter (the blind look, Dōtonbori).
      if (s.run[spot] < 0 && (f.night ?? 0) > STREET.bikeNight) continue
      const dx = s.x[spot] - f.eye.x
      const dz = s.z[spot] - f.eye.z
      if (dx * dx + dz * dz > r2) continue
      const seen = this.inView(f, s.x[spot], s.y[spot], s.z[spot])
      if (wantView === 0 && seen) continue
      if (wantView === 1 && !(f.frustum && this.inFrustumFar(f, spot))) continue
      if (this.crowded(s.x[spot], s.z[spot])) continue
      return spot
    }
    return -1
  }

  /** In the frustum at any distance (for the reseed's preference). */
  private inFrustumFar(f: StreetFrame, spot: number): boolean {
    const s = this.spots
    this.sphere.center.set(s.x[spot], s.y[spot] + 0.9, s.z[spot])
    return f.frustum!.intersectsSphere(this.sphere)
  }

  private reseed(f: StreetFrame, target: number) {
    for (let i = 0; i < STREET.maxActive; i++) if (this.kind[i] >= 0) this.release(i)
    this.active = 0
    this.writes.reseeded = true
    const inView = Math.round(target * STREET.seedInView)
    const near = Math.round(inView * STREET.seedNear)
    for (let i = 0; i < target; i++) {
      let placed = false
      for (let attempt = 0; attempt < 6 && !placed; attempt++) {
        // A cut shows the street as a walk would find it: most of the people
        // in view, and of those most within a stone's throw.
        const spot = this.pickSpot(f, i < inView ? 1 : -1, 24, i < near ? STREET.seedNearDistance : STREET.radius)
        if (spot >= 0) placed = this.spawn(i, spot, f)
      }
      if (placed) this.active++
      else this.kind[i] = -1
    }
  }

  private step(f: StreetFrame, target: number) {
    const s = this.spots
    const r2 = STREET.radius * STREET.radius
    for (let i = 0; i < STREET.maxActive; i++) {
      const k = this.kind[i]
      if (k < 0) continue
      if (k === WALK) {
        const len = s.runLength[this.run[i]]
        let p = this.pos[i] + this.dir[i] * this.speed[i] * f.dt
        if (p <= 0 || p >= len - 1) {
          // The end of the walkway (a crossing street, a bicycle, a station):
          // turn round and walk back — one frame of the cycle, no jump.
          p = Math.min(Math.max(p, 0), len - 1)
          this.dir[i] = -this.dir[i] as -1 | 1
        }
        this.pos[i] = p
        this.place(i)
        this.facing(i, f)
      }
      const dx = this.wx[i] - f.eye.x
      const dz = this.wz[i] - f.eye.z
      // A walker stopped in the middle of a marked car park (resolvePhases) is not one more stander: it goes too.
      const far = dx * dx + dz * dz > r2 || (k === STAND && this.spot[i] < 0 && this.inWalkOnly(i))
      // At the person's own feet, as every arrival is tested: at the EYE's height the outside view (up to 34 u up,
      // looking down) counted the figures on screen as out of view, and they left in front of the player.
      const y = this.sink.offsets[(this.sink.base + i) * 3 + 1]
      if ((far || this.active > target) && !this.inView(f, this.wx[i], y, this.wz[i])) {
        this.logEvent(this.wx[i], y, this.wz[i])
        this.release(i)
        this.active--
        this.writes.left++
      }
    }
    // Phases: two walkers that came within reach of each other in step get apart.
    this.resolvePhases(f)
    // New arrivals, only where nobody sees them appear.
    let budget = 4
    for (let i = 0; i < STREET.maxActive && this.active < target && budget > 0; i++) {
      if (this.kind[i] >= 0) continue
      budget--
      const spot = this.pickSpot(f, 0, 12)
      if (spot < 0) continue
      if (this.spawn(i, spot, f)) {
        this.logEvent(this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i])
        this.active++
        this.writes.appeared++
      } else this.kind[i] = -1
    }
  }

  /** Is walker i between two spots of which one is the middle of a marked car park (STREET.lotEdge)? */
  private inWalkOnly(i: number): boolean {
    const s = this.spots
    const start = s.runStart[this.run[i]]
    const len = s.runLength[this.run[i]]
    const k = Math.min(len - 1, Math.max(0, Math.floor(this.pos[i])))
    return s.walkOnly[start + k] === 1 || s.walkOnly[start + Math.min(len - 1, k + 1)] === 1
  }

  /**
   * Two walkers in step within phaseRadius: the second takes a free phase,
   * or with none free it stops and stands — but in the middle of a marked
   * car park, where nobody stands, it leaves instead when nobody sees it go.
   */
  private resolvePhases(f: StreetFrame) {
    const n = STREET.maxActive
    const r2 = STREET.phaseRadius * STREET.phaseRadius
    for (let i = 0; i < n; i++) {
      if (this.kind[i] !== WALK) continue
      for (let j = i + 1; j < n; j++) {
        if (this.kind[j] !== WALK || this.phase[j] !== this.phase[i]) continue
        const dx = this.wx[j] - this.wx[i]
        const dz = this.wz[j] - this.wz[i]
        if (dx * dx + dz * dz >= r2) continue
        const ph = this.freePhase(j, this.wx[j], this.wz[j])
        if (ph >= 0) {
          this.phase[j] = ph
          this.sink.data[(this.sink.base + j) * 3 + 2] = ph / 7
        } else if (this.inWalkOnly(j) && !this.inView(f, this.wx[j], this.sink.offsets[(this.sink.base + j) * 3 + 1], this.wz[j])) {
          // In the middle of a marked car park nobody stands: out of view it leaves instead (an arrival elsewhere
          // takes the slot). In view it may not leave, so it stands as anywhere else, and leaves (step) the first
          // frame nobody sees it: walking on in step instead put thousands of pairs in step in the test drive.
          const y = this.sink.offsets[(this.sink.base + j) * 3 + 1]
          this.logEvent(this.wx[j], y, this.wz[j])
          this.release(j)
          this.active--
          this.writes.left++
          continue
        } else {
          // Nowhere to go in step: this one stops and stands (its idle cycle, not a walk frame).
          this.kind[j] = STAND
          this.spot[j] = -1
          this.sink.data[(this.sink.base + j) * 3 + 1] = STREET_MODE.idle
        }
        this.writes.dataDirty = true
      }
    }
  }
}
