// ————————————————————————————————————————————————————————————————
// The lineside strip, as numbers (design meeting 4 of 0.2.4, D4-4).
//
// From the cab the ground is seen at a grazing angle: what fills the
// windscreen is what stands up near the line. Between the corridor fence
// (7 u) and the first block of the fabric (15 u and beyond) there was a band
// of bare ground that was half of everything a driver saw — 51 % in Tokyo,
// 64 % on the way into Fukuoka (MATERIAL §5) — because the earlier actas
// forbade building there. This deals what stands there on any Japanese line:
// block walls and hedges at the property line, the backs of one- and
// two-storey houses under a gable, 物置 sheds, a pair of unbranded vending
// machines, a bicycle shelter, a carport; on the quiet stretches 蔵, barns,
// fenced vegetable plots and 生垣, sparser.
//
// Pure on purpose — no three, no DOM — so test/nearRow.test.ts runs it on
// the REAL Track under node and checks every rule against the pieces it
// actually deals. nearRow.ts turns the plan into two meshes.
//
// The band (acta D4-4): from 8.5 u out to 14 u on urban and mid stretches
// and to 18 u on quiet ones. A piece's height is bounded by the outside
// view's line to the train (orbitBlocks, the fabric's own test) and by the
// driver's sightlines (fabricSightLines, the pieces as solids), never by a
// blanket ceiling.
//
// What the strip asks before it stands (all of it read, nothing re-rolled):
// the fabric's lots WITH their shop podium (getFabricLots — a lot of D4-2
// with `podium` is occupied ground from its podium's face back), the station
// shells and platforms with their cameras, the level crossing and its road,
// the trench and its portals, the coast's beach, the mountain road, the
// authored ground of 0.2.1/0.2.3, Scenery's house rows and the utility line.
// In the game the builder also hands in what Scenery actually planted (a
// query over the built instances: pines, neon pylons, boards, the poles…),
// because those were rolled by streams this file must never draw again.
//
// Convention (cityFabricLayout's): `normal = (−tangent.z, 0, tangent.x)` is
// the driver's RIGHT and `side = +1` stands that way. A piece is a frame at
// (x, z) turned by `yaw` = the track's tangent yaw (± a hair); its parts are
// given in `out` (away from the track, positive) and `along` (with the
// direction of travel) — nearRow.ts maps them, so no sign is re-derived twice.
// ————————————————————————————————————————————————————————————————

import { STATIONS, type ZoneTier } from '../data/stations.ts'
import { GFX } from './gfxFlags.ts'
import { quietJourneyReserved } from './quietJourneyLayout.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { insidePlatformKeepOut, PLATFORM_CLEAR_END } from './tracksideClearance.ts'
import { CORRIDOR, CROSSING_GAP_HALF, TRENCH_APPROACH, TRENCH_DEPTH_GAP } from './corridorLayout.ts'
import { CCTV_BACK } from './cctvMount.ts'
import { UTILITY_POLES } from './poleLayout.ts'
import type { FabricLot } from './cityFabricTypes.ts'
import { ARCHETYPES, KANBAN_BOARD_WEDGE, baysFor, facadeHashJs, inApproachBoardBox, storeysFor, type FacadePalette } from './facadeLayout.ts'
import { STOPPED_EYE } from './stationKitRecipe.ts'
import { PARCEL, PARCEL_CROSSINGS } from './terrainArt.ts'
import {
  FABRIC_ORBIT,
  FABRIC_SIGHT,
  ORBIT_VIEWS,
  iconTowerBase,
  fabricSightTargets,
  onArtGround,
  orbitFront,
  segmentAt,
  tangentYaw,
  type FabricObstacle,
  type FabricSolid,
  type FabricTrack,
  type SightLine,
} from './cityFabricLayout.ts'

// ── The plan's numbers ──────────────────────────────────────────────────────

export const NEAR_ROW = Object.freeze({
  /** Nothing nearer the centreline than this (acta: «nada a menos de 8,5 u del eje»). */
  inner: 8.5,
  /** Outer edge of the band by tier (acta: 14 on urban/mid, 18 on quiet). */
  outer: { urban: 14, mid: 14, quiet: 18 } as Record<ZoneTier, number>,
  /** Air to the corridor fence (acta ≥ 0.3); the fence stands at 7.0 / −6.6, so `inner` holds it with room. */
  fenceAir: 0.3,
  /** Share of the band's run that gets a piece rather than a gap (quiet: the acta's 30–40 %, held near 36 %). */
  density: { urban: 0.9, mid: 0.87, quiet: 0.9 } as Record<ZoneTier, number>,
  /** Gap between two pieces along the track, by tier. */
  gap: { urban: [0.8, 2.2], mid: [1, 3], quiet: [1.5, 5] } as Record<ZoneTier, readonly [number, number]>,
  /** A skipped stretch (the density die said no): this long. */
  skip: { urban: [3, 6], mid: [3, 8], quiet: [6, 16] } as Record<ZoneTier, readonly [number, number]>,
  /** The base sinks this far below the lowest corner (acta: −0.1). */
  sink: 0.1,
  /** A footprint whose ground differs more than this between corners is not built (acta: 0.8). */
  maxStep: 0.8,
  /** Air to every other thing on the ground (acta: obstaclesOverlap with 0.3). */
  air: 0.3,
  /** ± yaw off the tangent, radians. */
  yawJitter: 0.03,
  /** The level crossing's own gap plus its road approach (acta: CROSSING_GAP_HALF + 30). */
  crossingApproach: 30,
  /**
   * Behind an approach board (the yellow 500/250/100, on the sign side), from
   * this far before it to this far past it, the band is the board's ring of
   * background from the cab at the distances it is read (≥ 10 px at 800×370:
   * up to ~48 u, where the ring reaches 0.13–0.87 of the distance past the
   * board). Pieces there are DISPLACED out of the window (acta: «se desplaza
   * o cambia de tipo»): a change of type does not hold. Measured with the
   * board harness at 10:30 and 22:00: with dark pieces there, the boards
   * whose face stands in its own shadow by day (face 0.13 against a sunlit
   * ring of 0.18–0.29) fell under today's contrast — Yokohama 1.28 → 1.00,
   * Arashiyama 1.62 → 1.16, Kobe 1.46 → 1.16 — and pale ones lose against
   * the headlight at night (face 0.46, ring 0.06). The band is not lowered
   * anywhere else.
   */
  boardShadow: [5, 60] as const,
  /**
   * The hectometre posts (white, CORRIDOR.hecto: 1.15 tall at −5.98, on the
   * ground there) see the band's foot behind them: the ray from the cab eye
   * over the top of a post's ring (its own height again above it, about 1.8
   * over the rail) falls to about 1.3 over the rail at the inner band and to
   * 0.1 at its outer edge — `skirtAt`. On the sign side every face that starts
   * under that ray keeps to the ground's own value range, `skirtMin`…`skirtY`
   * (linear luminance of its albedo): neither a pale wall that lifts the
   * ring behind a sunlit post nor a black box that sinks it behind one in
   * shadow. A house there stands behind a concrete block wall up to the ray;
   * a 蔵 or a barn on a dark base as tall.
   */
  skirtMin: 0.09,
  skirtY: 0.15,
  postHeight: CORRIDOR.hecto.height,
  postLateral: Math.abs(CORRIDOR.hecto.lateral),
  /** The sign side's block walls and bases: as tall as the ray needs over ground that lies below the rail. */
  signFence: 2.2,
  /** The side the track's signs stand on (boards −7.5, posts −5.98). */
  signSide: -1 as const,
  /**
   * The stopped driver's 駅名標 (stationKitRecipe.DRIVER_BOARD: 7 u ahead of
   * the stopped eye, 3.8 u out on the door side, level with it) is read
   * against whatever stands past the platform's end on that side: seen from
   * the cab, stopped or running in, the ring round its face sweeps the band
   * from the platform's end to ~`to` u past the station's marker, from the
   * ground up. The first integrated measurement found a white two-storey
   * house there at Dōtonbori (contrast 2.16 → 1.72, under the acta's floor),
   * Enoshima and Kawasaki. So on the door side, over that stretch, the row
   * wears the sign side's dress (the ground's value range) and nothing in it
   * stands taller than `top`: walls, hedges, sheds and shelters — no house,
   * 蔵 or barn, whose pale storey is exactly the board's background.
   */
  driverBackdrop: { from: PLATFORM_GEOM.len / 2, to: 130, top: 3.0 },
  /**
   * The outside view's STARTING camera (Game.EXT_DEFAULT_YAW, behind-right at
   * the starting pitch) stands on this side. Between it and the train, a
   * piece must stay under the line from its eye to the consist's lower edge
   * (the bogie skirt, `skirt` above the rail at `skirtLat` out), not only
   * under the line to the focus the fabric's orbitBlocks reads.
   */
  cameraSide: 1 as const,
  silhouette: { skirt: 1.2, skirtLat: 1.4, air: 0.3 },
  /**
   * Where the line runs on an embankment or in a cut (its retaining wall at
   * the corridor's edge), the band's ground is this far below or above the
   * rail: a piece keeps `inset` back from the wall's lip and is a roofed one
   * or a hedge — never a loose box or a slab on the edge.
   */
  lip: { drop: 1.2, inset: 2.5 },
  /** A piece taller than this on a quiet stretch (a barn, a 蔵) does not stand in front of one of Scenery's houses: it takes the gaps between them, and only walls, hedges, sheds and gardens stand before a house. */
  frontOfHouse: 3,
  /** Round a station the house die weighs double (the 駅前 is denser). */
  stationTown: 160,
  /** The utility line's wires hang at −9; anything under them stays this much below their low point. */
  wireAir: 0.6,
  /** Rhythm (acta): in any 8 consecutive pieces of a side, ≥ 3 kinds and no kind+size 3 times running. */
  window: 8,
  minKinds: 3,
  maxRepeat: 2,
  /** Ring caps (acta D4-4: houses ≤ 15k; D5-1 opens the whole to 46k for the dress and the cars). */
  maxTriangles: 46_000,
  maxHouseTriangles: 15_000,
})

/**
 * The nearest the coast's shore comes to the line (Scenery.buildCoast:
 * shoreAt = 95 + 18·sin + 9·sin ≥ 68; the test pins the formula), and its
 * pines stand 28 or more inside it. The strip's band ends at 18: the sea side
 * of the coast is ordinary ground there, not beach.
 */
export const NEAR_ROW_SHORE_MIN = 95 - 18 - 9

/** Residential storey height of the strip's houses (the facade shader counts storeys by it). */
export const NEAR_ROW_FLOOR_H = 2.9

export type NearRowKind =
  // urban and mid
  | 'house'
  | 'wall'
  | 'hedge'
  | 'shed'
  | 'vending'
  | 'bikes'
  | 'carport'
  // quiet
  | 'kura'
  | 'barn'
  | 'garden'
  // D5-1 (`rowcars`): parked in the asphalt lots, beyond the band — never in the walk
  | 'car'

/** What may stand where (acta: «en quiet, solo piezas rurales»). */
/** The dark front of a 自販機 sits low: on the sign side (the posts' ring) there are none. */
export const NOT_ON_SIGN_SIDE: ReadonlySet<NearRowKind> = new Set<NearRowKind>(['vending'])

export const KINDS_BY_TIER: Readonly<Record<ZoneTier, readonly NearRowKind[]>> = Object.freeze({
  urban: ['house', 'wall', 'hedge', 'shed', 'vending', 'bikes', 'carport'],
  mid: ['house', 'wall', 'hedge', 'shed', 'vending', 'bikes', 'carport'],
  quiet: ['kura', 'barn', 'garden', 'hedge', 'shed', 'wall'],
})

/** Weights of the kind die, by tier (the rhythm rule overrides them when it must). */
const WEIGHTS: Readonly<Record<ZoneTier, Partial<Record<NearRowKind, number>>>> = {
  urban: { house: 0.64, wall: 0.06, hedge: 0.07, shed: 0.09, vending: 0.05, bikes: 0.04, carport: 0.05 },
  mid: { house: 0.62, wall: 0.06, hedge: 0.08, shed: 0.09, vending: 0.04, bikes: 0.04, carport: 0.07 },
  quiet: { kura: 0.28, barn: 0.34, garden: 0.14, hedge: 0.14, shed: 0.06, wall: 0.04 },
}

// ── The palette (accessibility: tested against the signal colours) ──────────

/**
 * Every colour a piece may wear, sRGB. Nothing saturated, nothing that could
 * be read as a signal aspect or a tell-tale — the test holds each at
 * ΔE2000 ≥ 15 from SIGNAL_COLOURS, also under deutan and protan simulation —
 * and nothing that is a real brand's livery (a vending machine is white,
 * cream, silver or slate, its front a dark panel). No piece emits.
 */
export const NEAR_ROW_PALETTE = Object.freeze({
  // Measured, not chosen by eye: under deutan and protan simulation the
  // signal green (#19c38a) turns into a pale grey-olive of L* ≈ 68–73 and the
  // signal reds into a dark olive of L* ≈ 39–47, so a warm mid grey, a tan,
  // a brown above L* 30 or any sage or mid green reads as one of them; a
  // COOL grey of any value does not (it keeps its blue against the olive).
  // So concrete and sheet are cool greys, timber is a grey board or a dark
  // brown, the evergreens a deep teal, and the test holds each colour — and
  // each shade the mesh derives from it (NEAR_ROW_SHADES, `shade`) — at
  // ΔE2000 ≥ 15 from every signal colour.
  // Roofs: silver and charcoal 瓦, the blue glazed tile of the Sea of Japan
  // side, a dark brown sheet — no terracotta (under protan simulation it IS
  // the red aspect).
  roof: [0x3b4350, 0x50565c, 0x2f4a6e, 0x3a5578, 0x4a3630, 0x503428, 0x6a6e72, 0x2f3540] as const,
  roofTin: [0x5d6670, 0x6a6e72, 0x48566a, 0x707478] as const,
  /** Block walls: pale render, or concrete block in a cool grey with a paler coping. */
  block: [0xa8b0b8, 0x9098a0, 0xb8c0c8] as const,
  /** On the sign side the hectometre posts see the wall: concrete block, a cool mid grey. */
  blockDark: [0x606870, 0x5f6470] as const,
  coping: 0xcfd5de,
  hedge: [0x24504a, 0x2a5450, 0x244c44, 0x2a5048] as const,
  shed: [0xe3dfd4, 0xdadcdf, 0x737d88, 0x6a6e72, 0x7a8490] as const,
  /** The dark half of the shed family (on the sign side, behind a board). */
  shedDark: [0x646a70, 0x606870, 0x5d636a] as const,
  /** The sliding door of a pale shed: cool concrete grey (a warm one sits on the signal green under protan simulation). */
  shedDoor: 0x9098a0,
  /** On the sign side (the posts' ring, the ground's value range): doors, panels, timber, hedge. */
  signDoor: 0x5d636a,
  timberSign: 0x6a6660,
  hedgeSign: 0x3a7470,
  soilSign: 0x6e6258,
  vendingBody: [0xe6e6e2, 0xdadcdf, 0xe6e2d6, 0x5f6f86] as const,
  vendingPanel: 0x2b3036,
  vendingDisplay: 0xd7dde2,
  shelterRoof: 0x707478,
  steel: 0x5a5f64,
  bikes: [0x2a2c30, 0x5d6168, 0x3b4352] as const,
  car: [0xe6e6e2, 0xdadcdf, 0x6a6e72, 0x556a85, 0xe6e2d6] as const,
  carDark: [0x606870, 0x556a85] as const,
  carGlass: 0x30363d,
  kuraWall: [0xe6e2d6, 0xeae6dc] as const,
  kuraBase: 0x5e6268,
  /** 腰板: the barn's dark timber wainscot; above it plaster or weathered board. */
  barnWood: [0x5f5a55, 0x5e5650] as const,
  /** The country's 板塀: weathered board, grey and light enough to read as timber, not as a black slab. */
  boardFence: [0x6e6a66, 0x77706a] as const,
  barnUpper: [0xe3dfd4, 0x77706a, 0x6e6a66] as const,
  door: 0x3c4a5c,
  bamboo: 0x807870,
  soil: [0x77706a, 0x6e6258] as const,
  crop: [0x24504a, 0x2a5450, 0x2a5048] as const,
  /** Wall-mounted air-conditioner units and balcony fronts. */
  unit: 0xd9dcd9,
  balcony: [0xe3dfd4, 0xc8ccd0, 0x8a8e94] as const,
})

/**
 * After dark an unlit wall is dark. Every facade already takes its albedo
 * down with the lamps (facadeShader NIGHT_ALBEDO on uWindowDusk), and the
 * ground under the strip goes down with the night (Game's NIGHT_GROUND); the
 * strip's fused pieces did neither, so a pale shed stood at its noon albedo
 * under the moon — 71 to 83 of luma (two readings of the same shed) against a
 * ground of 12 at Kiyomizu, 18:45, and
 * the acceptance panel's eye went straight to it. `albedo` is what a piece
 * keeps at full lamp, next to the facades' own 0.1: measured on the capture,
 * the same shed then sits at 14 against that ground of 12, and Takayama's
 * white 蔵 at 67 where the platform it stands by is at 79
 * (docs/rc/rc-0.2.4/franja-noche.json). Not in winter:
 * the snow takes no night multiplier, and Game hands a lamp of 0.
 */
export const NEAR_ROW_NIGHT = Object.freeze({ albedo: 0.12 })

/** The colour multiplier of the strip's fused pieces at `lamp` (DayNight.lampFactor, 0…1); `on` is the `nearrownight` fuse (GFX.nearRowNight). */
export function nearRowNightScalar(lamp: number, on: boolean): number {
  if (!on) return 1
  return 1 + (NEAR_ROW_NIGHT.albedo - 1) * Math.min(1, Math.max(0, lamp))
}

/** The shades the mesh derives from a part's colour (nearRow.ts): a box's foot, a slab's underside, a gable's soffit and its far slope. */
export const NEAR_ROW_SHADES = Object.freeze({ foot: 0.5, under: 0.5, soffit: 0.55, farSlope: 1.1 })

/** Relative luminance of an sRGB hex (linear, Rec. 709): what the dark and skirt rules read. */
export function lumaOf(hex: number): number {
  const cached = LUMA.get(hex)
  if (cached !== undefined) return cached
  const lin = (v: number) => {
    v /= 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const y = 0.2126 * lin((hex >> 16) & 255) + 0.7152 * lin((hex >> 8) & 255) + 0.0722 * lin(hex & 255)
  LUMA.set(hex, y)
  return y
}
const LUMA = new Map<number, number>()

/** Every colour of the palette, flat — what the accessibility test walks. */
export function nearRowColours(): number[] {
  const out: number[] = []
  for (const v of Object.values(NEAR_ROW_PALETTE)) {
    if (typeof v === 'number') out.push(v)
    else out.push(...v)
  }
  return out
}

// ── The plan's types ────────────────────────────────────────────────────────

/** One solid of a piece in its own frame: `out` away from the track from the piece's near face, `along` from its centre. */
export interface NearRowPart {
  /** box: a closed box without a floor; gable/hip/mono: roofs; face: one quad on the plane `out0`, facing the track. */
  shape: 'box' | 'gable' | 'hip' | 'mono' | 'face'
  /** Near face, out from the piece's near face (≥ 0). */
  out0: number
  out1: number
  along0: number
  along1: number
  /** Above the piece's base. */
  y0: number
  y1: number
  /** Gable/hip: rise of the ridge above y1; `ridge` = which way the ridge runs (a hip's always runs along). Mono: rise of the far edge above y1. */
  rise?: number
  ridge?: 'along' | 'out'
  /** sRGB hex. */
  colour: number
  /** Second colour: a box's top face (coping, the hedge's sunlit top); a mono roof's underside. */
  top?: number
  /** Darken the foot of the box toward the ground (the facade-less pieces' only AO). */
  foot?: boolean
  /** A box seen from below (a balcony): it gets its underside too. */
  floor?: true
  /**
   * Faces a box leaves out because nothing ever sees them: 'back' (against
   * a wall), 'ends' (a 18 cm wall's two ends, under a pixel from every
   * camera), 'sides' (a slab of soil 14 cm high: only its top).
   */
  open?: 'back' | 'ends' | 'sides'
  /** The house walls: drawn by the facade mesh, not the fused one. */
  facade?: true
  /** D5-1 (A5-B): a facade wall whose windows never light — a dressed house's lean-to, one storey off the ground. */
  unlit?: true
  /** Season pool of its vertices: roofs take snow, hedges and crops follow the season. */
  season?: 'roof' | 'pine' | 'scrub'
  /**
   * D5-1, a mono roof over a house: its two side triangles closed in this
   * colour (the wall's), between the flat wall top and the sloped sheet.
   * Only the dress writes it: today's sheets keep their two faces.
   */
  ends?: number
}

export interface NearRowPiece {
  index: number
  kind: NearRowKind
  side: -1 | 1
  tier: ZoneTier
  zone: number
  /** Track fraction and arc length of the piece's centre. */
  t: number
  s: number
  /** Lateral of the near face, and the footprint's extent across (depth) and along (length). */
  front: number
  depth: number
  length: number
  /** Top above the base (roof included). */
  height: number
  /** World-space centre of the footprint, the frame's yaw and the base (lowest corner − sink). */
  x: number
  z: number
  yaw: number
  baseY: number
  /** Lowest and highest ground under the corners (the support rule). */
  groundMin: number
  groundMax: number
  /** kind + rounded size: the rhythm rule's «tipo+tamaño». */
  sizeKey: string
  parts: NearRowPart[]
  /** D5-1 (`rowlife`): the rhythm's terna, class + cladding + roof (the walk still reads `sizeKey`). */
  dressKey?: string
  /** D5-1 (`rowlife`): a house's cladding, roof and night, as the dress dealt them. */
  house?: NearRowHouseLife
}

/** What the dress decided for one house (D5-1). */
export interface NearRowHouseLife {
  /** Index into NEAR_ROW_CLADDINGS. */
  cladding: number
  /** The facade's own per-building mix between the palette's two walls (facadeWallMix of the core's centre). */
  t: number
  /** The wall's value multiplier the instance colour carries (cladding × the piece's shade, clamped to what the shader can carry). */
  value: number
  /** The wall as the facade paints it by day, sRGB: what the fused parts of the same house (lean-to, gable ends) wear. */
  colour: number
  roof: 'hip' | 'gable' | 'mono'
  /** Lights after dark (rownight): only where every lit-sight rule holds. */
  lit: boolean
  /** Bottom of the lowest window above the highest ground under the house (u). */
  windowBase: number
}

/** Why a candidate was not built, counted (dev report and tests). */
export type NearRowRefusal =
  | 'band'
  | 'art'
  | 'authored'
  | 'seaward'
  | 'station'
  | 'trench'
  | 'crossing'
  | 'road'
  | 'shell'
  | 'fabric'
  | 'house'
  | 'pole'
  | 'occupied'
  | 'ground'
  | 'sight'
  | 'sign'
  | 'orbit'
  | 'cap'

export interface NearRowPlan {
  pieces: NearRowPiece[]
  refused: Record<NearRowRefusal, number>
  /** Where each refusal fell (arc length, side, reason): the dev report draws it. */
  misses: { s: number; side: -1 | 1; why: NearRowRefusal }[]
  /** Every refused draft, by `kind:reason` — only when the caller traced the drafts (dev). */
  refusedByKind: Record<string, number>
  triangles: { facade: number; fused: number }
  /** Where the construction time went, ms: the track table, the sightlines, the masks and grids, each side's run (the dev report prints it). */
  ms: { table: number; sight: number; masks: number; right: number; left: number }
  /** D5-1 (`rowcars`): cars parked in the asphalt lots' stalls, beyond the band (empty with the fuse off). */
  cars: NearRowPiece[]
  /** D5-1: what the dress did (null with every fuse of the package off). */
  life: NearRowLifeReport | null
}

/** What the D5-1 pass did, counted (dev report and tests). */
export interface NearRowLifeReport {
  /** Pieces that took the full dress, only its colours (the full one cut a rule), or kept today's. */
  dressed: number
  coloured: number
  plain: number
  /** Houses lit after dark, and houses left dark by each lit-sight rule. */
  lit: number
  dark: Record<'low' | 'wedge' | 'board' | 'crossing' | 'off', number>
  /** Pieces taken out of the line from the cab to the icon tower (Kamakura), and any that could not be (with why). */
  icon: number
  iconStuck: string[]
  /** Stalls asked, and why a stall got no car. */
  stalls: number
  carRefused: Record<string, number>
  /** Triangles the pass added over the walk's plan. */
  addedTriangles: number
  /** Where its time went, ms (the tower's line, the dress, the cars). */
  ms: { icon: number; dress: number; cars: number }
}

/** What the plan needs from the world that only the builders know. */
export interface NearRowWorld {
  /** Station shells (ShellClearance.propBlocked; `shells` with their reach lets the plan skip the stretches no shell reaches). */
  shells?: { propBlocked(x: number, z: number, radius: number): boolean; shells?: readonly { reach: number }[] }
  /** The mountain road's centreline samples. */
  road?: readonly { x: number; z: number }[]
  /** t of the level crossing. */
  crossingT: number
  /** Loop fractions of the coast: no piece on its sea side (the beach). */
  coast: { from: number; to: number }
  /** Ground height at world (x, z), `lateral` off a track point of height `trackY` (groundHeightAt + terrainRelief). */
  groundAt(trackY: number, lateral: number, x: number, z: number): number
  /** The fabric's plan (getFabricLots), podium and all. */
  lots?: readonly FabricLot[]
  /** Scenery's houses as discs that hold the whole yard (the built ones in the game, the slot bound in the test). */
  houses?: readonly { x: number; z: number; reach: number }[]
  /** Utility-pole feet in world XZ (shaft + crossarm reach is added here). */
  poles?: readonly { x: number; z: number }[]
  /**
   * Anything else already planted (the game's query over the built
   * instances): does this plan box, grown by `air`, standing from `y0` to
   * `y1`, meet one? Trunks, walls and poles meet it at any height; tree
   * crowns only where they come down to it.
   */
  occupied?: (box: FabricObstacle, air: number, y0: number, y1: number) => boolean
  /**
   * Scenery's houses as built (centre and half their frontage): on a quiet
   * stretch a tall piece does not stand in front of one, so the 民家 the
   * country stretches are built around stays in view.
   */
  houseFronts?: readonly { x: number; z: number; r: number }[]
  /** The stretches that have authored rows (the rest are never asked). */
  authoredSegments?: readonly number[]
  /** Authored ground (tracksideClearance.onAuthoredGround), in the scatter's terms. */
  authored?: (segment: number, segmentLength: number, fraction: number, side: 1 | -1, alongBack: number, alongAhead: number, near: number, far: number) => boolean
}

// ── Small helpers ───────────────────────────────────────────────────────────

const N = STATIONS.length
const wrap01 = (t: number) => ((t % 1) + 1) % 1

/**
 * The track sampled every `step` units of arc — position and tangent — and
 * read back by linear interpolation. The plan asks for the frame tens of
 * thousands of times (every draft, every sightline, every orbit eye); the
 * spline costs 0.2 µs a call and the construction budget is 40 ms (acta).
 * At 2 u it stays within a centimetre on the tighter bends of the return
 * (the test holds it to that).
 */
export class TrackTable {
  readonly L: number
  readonly step: number
  readonly n: number
  private readonly a: Float64Array
  constructor(track: Pick<FabricTrack, 'getLength' | 'pointAt'>, step = 2) {
    this.L = track.getLength()
    this.n = Math.ceil(this.L / step)
    this.step = this.L / this.n
    this.a = new Float64Array(this.n * 6)
    // Positions from the spline; tangents by central difference of the
    // neighbours (one spline call per sample, not three: the sample is 2 u,
    // and over ±2 u a curve of the ring's radii turns its chord by a
    // hundredth of a degree from the tangent).
    for (let i = 0; i < this.n; i++) {
      const q = track.pointAt((i * this.step) / this.L)
      this.a[i * 6] = q.x
      this.a[i * 6 + 1] = q.y
      this.a[i * 6 + 2] = q.z
    }
    for (let i = 0; i < this.n; i++) {
      const o = ((i + 1) % this.n) * 6
      const u = ((i - 1 + this.n) % this.n) * 6
      const dx = this.a[o] - this.a[u]
      const dy = this.a[o + 1] - this.a[u + 1]
      const dz = this.a[o + 2] - this.a[u + 2]
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
      this.a[i * 6 + 3] = dx / l
      this.a[i * 6 + 4] = dy / l
      this.a[i * 6 + 5] = dz / l
    }
    // Cumulative |heading change| from sample 0: the turning of any stretch in O(1).
    this.turn = new Float64Array(this.n + 1)
    for (let i = 0; i < this.n; i++) {
      const o = i * 6
      const q = ((i + 1) % this.n) * 6
      const d = Math.abs(Math.atan2(this.a[o + 3] * this.a[q + 5] - this.a[o + 5] * this.a[q + 3], this.a[o + 3] * this.a[q + 3] + this.a[o + 5] * this.a[q + 5]))
      this.turn[i + 1] = this.turn[i] + d
    }
  }
  private readonly turn: Float64Array
  /** Total |heading change| over arc s0 → s1 (s1 ≥ s0, at most a lap), radians, to the sample. */
  turning(s0: number, s1: number): number {
    const i0 = Math.floor((((s0 % this.L) + this.L) % this.L) / this.step)
    const span = Math.ceil((s1 - s0) / this.step) + 1
    const i1 = i0 + span
    const full = this.turn[this.n]
    const at = (i: number) => Math.floor(i / this.n) * full + this.turn[i % this.n]
    return at(i1) - at(i0)
  }
  /** Position and raw tangent at arc length `s` (any real; wrapped). */
  sample(s: number, out: { x: number; y: number; z: number; fx: number; fy: number; fz: number }) {
    let u = (((s % this.L) + this.L) % this.L) / this.step
    let i = Math.floor(u)
    if (i >= this.n) i = this.n - 1
    u -= i
    const j = (i + 1) % this.n
    const a = this.a
    const o = i * 6
    const q = j * 6
    out.x = a[o] + (a[q] - a[o]) * u
    out.y = a[o + 1] + (a[q + 1] - a[o + 1]) * u
    out.z = a[o + 2] + (a[q + 2] - a[o + 2]) * u
    out.fx = a[o + 3] + (a[q + 3] - a[o + 3]) * u
    out.fy = a[o + 4] + (a[q + 4] - a[o + 4]) * u
    out.fz = a[o + 5] + (a[q + 5] - a[o + 5]) * u
    return out
  }
  /** The plan frame at `s`: track point, unit tangent and the driver's-right normal, horizontal. */
  frame(s: number) {
    return this.frameInto(s, { t: 0, p: { x: 0, y: 0, z: 0 }, tx: 0, tz: 0, nx: 0, nz: 0 })
  }
  private readonly k = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0 }
  /** `frame` into a caller's scratch (the plan asks it for every draft: no allocation). */
  frameInto(s: number, out: TrackFrame): TrackFrame {
    const k = this.sample(s, this.k)
    const fn = Math.sqrt(k.fx * k.fx + k.fz * k.fz) || 1
    out.t = wrap01(s / this.L)
    out.p.x = k.x
    out.p.y = k.y
    out.p.z = k.z
    out.tx = k.fx / fn
    out.tz = k.fz / fn
    out.nx = -k.fz / fn
    out.nz = k.fx / fn
    return out
  }
  /** World point `lateral` off the track at `s` (driver's right positive): cityFabricLayout's worldAt. */
  worldAt(s: number, lateral: number) {
    const f = this.frame(s)
    return { x: f.p.x + f.nx * lateral, y: f.p.y, z: f.p.z + f.nz * lateral }
  }
}

export interface TrackFrame {
  t: number
  p: { x: number; y: number; z: number }
  tx: number
  tz: number
  nx: number
  nz: number
}

/**
 * cityFabricLayout.segmentHitsSolid without a single allocation (the plan
 * runs it hundreds of thousands of times): the same slab test in the box's
 * own frame, the same air. The test holds the two equal.
 */
export function hitsSolid(ax: number, ay: number, az: number, bx: number, by: number, bz: number, box: FabricSolid, air: number): boolean {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  const p0x = (ax - box.x) * c - (az - box.z) * s
  const p0z = (ax - box.x) * s + (az - box.z) * c
  const p1x = (bx - box.x) * c - (bz - box.z) * s
  const p1z = (bx - box.x) * s + (bz - box.z) * c
  let t0 = 0
  let t1 = 1
  // x
  {
    const lo = -box.w / 2 - air
    const hi = box.w / 2 + air
    const d = p1x - p0x
    if (Math.abs(d) < 1e-12) {
      if (p0x < lo || p0x > hi) return false
    } else {
      let ta = (lo - p0x) / d
      let tb = (hi - p0x) / d
      if (ta > tb) [ta, tb] = [tb, ta]
      if (ta > t0) t0 = ta
      if (tb < t1) t1 = tb
      if (t0 > t1) return false
    }
  }
  // y
  {
    const lo = box.y0 - air
    const hi = box.y1 + air
    const d = by - ay
    if (Math.abs(d) < 1e-12) {
      if (ay < lo || ay > hi) return false
    } else {
      let ta = (lo - ay) / d
      let tb = (hi - ay) / d
      if (ta > tb) [ta, tb] = [tb, ta]
      if (ta > t0) t0 = ta
      if (tb < t1) t1 = tb
      if (t0 > t1) return false
    }
  }
  // z
  {
    const lo = -box.d / 2 - air
    const hi = box.d / 2 + air
    const d = p1z - p0z
    if (Math.abs(d) < 1e-12) {
      if (p0z < lo || p0z > hi) return false
    } else {
      let ta = (lo - p0z) / d
      let tb = (hi - p0z) / d
      if (ta > tb) [ta, tb] = [tb, ta]
      if (ta > t0) t0 = ta
      if (tb < t1) t1 = tb
      if (t0 > t1) return false
    }
  }
  return true
}

/**
 * cityFabricLayout.orbitFront as a line (it is one, clamped): the near face
 * offset a piece of height `h` over the rail needs for the starting flank's
 * eye line to pass over it. Read once from the function itself; the test
 * holds the two equal.
 */
export const ORBIT_FRONT = (() => {
  const a = orbitFront(4)
  const b = orbitFront(5)
  const slope = b - a
  const zero = a - 4 * slope
  const cap = orbitFront(1e6)
  return { at: (h: number) => Math.min(Math.max(0, zero + slope * h), cap) }
})()

/**
 * cityFabricLayout.orbitBlocks on the table: the orbit camera exactly as
 * Game places it (orbitEye), for every train position along the solid's
 * reach and every starting view, against all the solids of one piece at once.
 */
export function orbitBlocksAny(tab: TrackTable, sCenter: number, solids: readonly FabricSolid[], views: readonly { yaw: number; pitch: number }[] = ORBIT_VIEWS, count = solids.length, bound?: FabricSolid): boolean {
  if (!count) return false
  let diag = 0
  for (let i = 0; i < count; i++) diag = Math.max(diag, Math.sqrt(solids[i].w * solids[i].w + solids[i].d * solids[i].d) / 2)
  const reach = FABRIC_ORBIT.distance + diag + FABRIC_ORBIT.step
  const k = ORBIT_K
  // The solids' plan centre and reach: a view whose eye stands on the other
  // side of the track from all of them cannot have them between it and the
  // focus (the segment runs from the eye's side to the centreline).
  let cx = 0
  let cz = 0
  for (let i = 0; i < count; i++) {
    cx += solids[i].x
    cz += solids[i].z
  }
  cx /= count
  cz /= count
  let spread = 0
  for (let i = 0; i < count; i++) spread = Math.max(spread, Math.sqrt((solids[i].x - cx) * (solids[i].x - cx) + (solids[i].z - cz) * (solids[i].z - cz)) + Math.sqrt(solids[i].w * solids[i].w + solids[i].d * solids[i].d) / 2)
  spread += FABRIC_ORBIT.air
  for (let s = sCenter - reach; s <= sCenter + reach; s += FABRIC_ORBIT.step) {
    tab.sample(s, k)
    const nl = Math.sqrt(k.fz * k.fz + k.fx * k.fx) || 1
    const nx = k.fz / nl
    const nz = -k.fx / nl
    // Lateral of the solids' centre on Game's normal (the driver's LEFT).
    const lat = (cx - k.x) * nx + (cz - k.z) * nz
    const fy = k.y + FABRIC_ORBIT.focusY
    for (const v of views) {
      const cyaw = Math.cos(v.yaw)
      if (Math.sign(cyaw) * lat < -spread) continue
      const dist = FABRIC_ORBIT.distance * Math.cos(v.pitch)
      const sy = Math.sin(v.yaw)
      const ex = k.x + nx * cyaw * dist + k.fx * sy * dist
      const ey = fy + k.fy * sy * dist + FABRIC_ORBIT.distance * Math.sin(v.pitch)
      const ez = k.z + nz * cyaw * dist + k.fz * sy * dist
      // The piece's whole box first (every solid is inside it): a line that misses it misses them all.
      if (bound && !hitsSolid(ex, ey, ez, k.x, fy, k.z, bound, FABRIC_ORBIT.air)) continue
      for (let i = 0; i < count; i++) if (hitsSolid(ex, ey, ez, k.x, fy, k.z, solids[i], FABRIC_ORBIT.air)) return true
    }
  }
  return false
}
const ORBIT_K = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0 }

/**
 * The starting outside view's line to the consist's lower edge, on the
 * camera's side: the height a piece's top may reach at lateral `lat`
 * (positive away from the track on `NEAR_ROW.cameraSide`), above the rail.
 * The camera is Game's (EXT_DISTANCE 36, EXT_FOCUS_Y 2.8, the starting yaw
 * and pitch); the line falls from its eye to the skirt and is the same at
 * every train position on a straight — the stricter of the two the layout
 * asks (the focus line is higher).
 */
export function silhouetteCeiling(lat: number): number {
  const dist = FABRIC_ORBIT.distance * Math.cos(FABRIC_ORBIT.pitch)
  const eyeLat = Math.cos(FABRIC_ORBIT.flank) * dist
  const eyeY = FABRIC_ORBIT.focusY + FABRIC_ORBIT.distance * Math.sin(FABRIC_ORBIT.pitch)
  const { skirt, skirtLat } = NEAR_ROW.silhouette
  return skirt + ((eyeY - skirt) * (lat - skirtLat)) / (eyeLat - skirtLat)
}

/** The world box of one part (plan rectangle + height), for the sight, orbit and overlap tests. */
/** A mono sheet's thickness above its underside (nearRow.ts draws its top this much higher). */
export const MONO_SHEET = 0.12

/** The top of a part above the piece's base: a roof's ridge, a sheet's upper face. */
export function partTop(part: NearRowPart): number {
  if (part.shape === 'box' || part.shape === 'face') return part.y1
  return part.y1 + (part.rise ?? 0) + (part.shape === 'mono' ? MONO_SHEET : 0)
}

type PieceFrame = Pick<NearRowPiece, 'x' | 'z' | 'yaw' | 'side' | 'depth' | 'baseY'>

/** One box of a part, written into `o`: the plan rectangle out0..out1 × along0..along1 from y0 to y1 above the base. */
function solidInto(piece: PieceFrame, out0: number, out1: number, along0: number, along1: number, y0: number, y1: number, o: FabricSolid) {
  // The piece frame: local +x of a box turned by `yaw` is the driver's LEFT
  // (cityFabricLayout's convention), so `out` (away from the track) is −side
  // along local x. Its near face is at local x = side · depth / 2.
  const c = Math.cos(piece.yaw)
  const s = Math.sin(piece.yaw)
  const lx = -piece.side * ((out0 + out1) / 2 - piece.depth / 2)
  const lz = (along0 + along1) / 2
  o.x = piece.x + lx * c + lz * s
  o.z = piece.z - lx * s + lz * c
  o.w = out1 - out0
  o.d = along1 - along0
  o.yaw = piece.yaw
  o.y0 = piece.baseY + y0
  o.y1 = piece.baseY + y1
}

/** The world box of one part (plan rectangle + height), for the sight, orbit and overlap tests. */
export function partSolid(piece: PieceFrame, part: NearRowPart): FabricSolid {
  const o = { x: 0, z: 0, w: 0, d: 0, yaw: 0, y0: 0, y1: 0 }
  solidInto(piece, part.out0, part.out1, part.along0, part.along1, part.y0, partTop(part), o)
  return o
}

/**
 * The solids the outside camera must see past. A gable is NOT one box (its
 * bounding box would forbid a roof that the line clears by a metre): it is
 * three stacked slabs that contain the prism, each as wide as the prism at
 * its own foot — conservative, never inside it. Written into `out` from
 * `start`; returns how many (the plan's scratch: no allocation).
 */
export function partSolidsInto(piece: PieceFrame, part: NearRowPart, out: FabricSolid[], start: number): number {
  if (part.shape === 'box' || part.shape === 'face' || !part.rise) {
    solidInto(piece, part.out0, part.out1, part.along0, part.along1, part.y0, partTop(part), out[start])
    return 1
  }
  solidInto(piece, part.out0, part.out1, part.along0, part.along1, part.y0, part.y1, out[start])
  const steps = 3
  const sheet = part.shape === 'mono' ? MONO_SHEET : 0
  for (let k = 0; k < steps; k++) {
    const h0 = part.y1 + (part.rise * k) / steps
    const h1 = part.y1 + (part.rise * (k + 1)) / steps + sheet
    // Width left at h0 of a prism that tapers to 0 at the ridge (gable) or keeps the near side (mono).
    const keep = 1 - k / steps
    let { out0, out1, along0, along1 } = part
    if (part.shape === 'gable' || part.shape === 'hip') {
      if (part.ridge === 'along' || part.shape === 'hip') {
        const mid = (out0 + out1) / 2
        const half = ((out1 - out0) / 2) * keep
        out0 = mid - half
        out1 = mid + half
      } else {
        const mid = (along0 + along1) / 2
        const half = ((along1 - along0) / 2) * keep
        along0 = mid - half
        along1 = mid + half
      }
    } else {
      // Mono pitch rising away from the track: the high part is at the back.
      out0 = out1 - (out1 - out0) * keep
    }
    solidInto(piece, out0, out1, along0, along1, h0, h1, out[start + 1 + k])
  }
  return 1 + steps
}

export function partSolids(piece: PieceFrame, part: NearRowPart): FabricSolid[] {
  const out = Array.from({ length: 4 }, () => ({ x: 0, z: 0, w: 0, d: 0, yaw: 0, y0: 0, y1: 0 }))
  return out.slice(0, partSolidsInto(piece, part, out, 0))
}

/**
 * cityFabricLayout.obstaclesOverlap (A grown by `air`, separating axes)
 * without allocating: the plan's overlap test runs for every draft against
 * every neighbour. The test holds the two equal.
 */
export function boxesOverlap(a: FabricObstacle, b: FabricObstacle, air = 0): boolean {
  const ca = Math.cos(a.yaw)
  const sa = Math.sin(a.yaw)
  const cb = Math.cos(b.yaw)
  const sb = Math.sin(b.yaw)
  const aw = a.w / 2 + air
  const ad = a.d / 2 + air
  const bw = b.w / 2
  const bd = b.d / 2
  const dx = b.x - a.x
  const dz = b.z - a.z
  // The four axes: each box's local x (cos, −sin) and z (sin, cos).
  for (let k = 0; k < 4; k++) {
    const c = k < 2 ? ca : cb
    const s = k < 2 ? sa : sb
    const ux = k & 1 ? s : c
    const uz = k & 1 ? c : -s
    const ra = aw * Math.abs(ca * ux - sa * uz) + ad * Math.abs(sa * ux + ca * uz)
    const rb = bw * Math.abs(cb * ux - sb * uz) + bd * Math.abs(sb * ux + cb * uz)
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false
  }
  return true
}

/** Triangles each shape costs in the meshes (nearRow.ts builds exactly these). */
export const PART_TRIANGLES = Object.freeze({ box: 10, gable: 8, hip: 8, mono: 4, face: 2, facade: 10, floor: 2 })

export function partTriangles(part: NearRowPart): number {
  if (part.facade) return PART_TRIANGLES.facade
  const open = part.open === 'back' ? 2 : part.open === 'ends' ? 4 : part.open === 'sides' ? 8 : 0
  return PART_TRIANGLES[part.shape] + (part.floor ? PART_TRIANGLES.floor : 0) - (part.shape === 'box' ? open : 0) + (part.shape === 'mono' && part.ends !== undefined ? 2 : 0)
}

// ── The pieces, as kits of parts ────────────────────────────────────────────

type Roll = (min: number, max: number) => number

interface Draft {
  kind: NearRowKind
  /** Footprint: across (depth) and along (length). */
  depth: number
  length: number
  /** Near face out from the band's inner edge (≥ 0). */
  inset: number
  parts: NearRowPart[]
  sizeKey: string
  /** Top above the base, roofs included (fitted() measures it once). */
  height: number
  /** Out from the near face of the nearest part that reaches the utility line's wires (Infinity: none does). */
  tallOut: number
}

/** Where a draft will stand: the side's duties, read by the kits (only what the dice mean changes, never how many are drawn). */
export interface DraftSite {
  /** Under the utility line's wires (its side). */
  wire: boolean
  /** The signs' side: the hectometre posts see the foot of every piece. */
  sign: boolean
  /** The starting outside camera's side: a two-storey volume steps back under its line to the consist. */
  camera: boolean
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]

/**
 * The posts' ring ray over the rail at `lateral`: from the cab eye over the
 * top of the ring of a post whose foot stands `postFoot` over the rail
 * (negative: the ground lies below it), its own height again above its top.
 */
export function skirtAt(lateral: number, postFoot: number): number {
  const eye = NEAR_ROW_SIGHT.eye
  const ringTop = postFoot + 2 * NEAR_ROW.postHeight
  return eye - ((eye - ringTop) * lateral) / NEAR_ROW.postLateral
}

/**
 * The foot of the draft, as a hectometre post sees it: every face that
 * starts under `skirtTop` (above the piece's base) in the ground's value
 * range (`skirtMin`…`skirtY`), with no darkened foot. A house's walls (the
 * facade) count only if a block wall at the near face stands in front of
 * them at least as tall.
 */
export function draftSkirtFits(parts: readonly NearRowPart[], skirtTop: number): boolean {
  const fits = (hex: number) => {
    const y = lumaOf(hex)
    return y >= NEAR_ROW.skirtMin && y <= NEAR_ROW.skirtY
  }
  const walled = parts.some((p) => p.shape === 'box' && !p.facade && p.out0 <= 1e-9 && p.y0 <= 0 && p.y1 >= skirtTop && fits(p.colour))
  for (const p of parts) {
    if (p.y0 >= skirtTop) continue
    if (p.facade) {
      if (!walled) return false
      continue
    }
    if (!fits(p.colour) || p.foot) return false
    // A box's top under the skirt is seen too (a garden's soil, a crate's lid).
    if (p.shape === 'box' && p.y1 < skirtTop && p.top !== undefined && !fits(p.top)) return false
  }
  return true
}

/**
 * The footprint is whatever the parts cover, eaves and lips included: the
 * draft's parts are shifted so the nearest of them is the piece's near face
 * (out = 0) and the footprint's depth and length hold them all. The band,
 * the overlap and the sight tests then see the eave, not the wall under it.
 */
function fitted(d: Omit<Draft, 'height' | 'tallOut'>): Draft {
  let o0 = Infinity
  let o1 = -Infinity
  let a = 0
  let height = 0
  let tallOut = Infinity
  for (const p of d.parts) {
    o0 = Math.min(o0, p.out0)
    o1 = Math.max(o1, p.out1)
    a = Math.max(a, -p.along0, p.along1)
    const top = partTop(p)
    height = Math.max(height, top)
    if (top > UTILITY_POLES.wireLow - NEAR_ROW.wireAir) tallOut = Math.min(tallOut, p.out0)
  }
  if (o0 !== 0) for (const p of d.parts) {
    p.out0 -= o0
    p.out1 -= o0
  }
  // The inset keeps the WALL where the draft put it when there is room; the near face moves out by the lip.
  return { ...d, depth: o1 - o0, length: Math.max(d.length, 2 * a), inset: Math.max(0, d.inset + o0), height, tallOut: tallOut - o0 }
}

function draftOf(kind: NearRowKind, tier: ZoneTier, room: number, rand: () => number, site: DraftSite): Draft {
  return fitted(draftParts(kind, tier, room, rand, site))
}

/** A storey and the eaves of the strip's houses. */
const STOREY = NEAR_ROW_FLOOR_H
const WALL_TOP = (storeys: number) => storeys * STOREY + 0.25

function draftParts(kind: NearRowKind, tier: ZoneTier, room: number, rand: () => number, site: DraftSite): Omit<Draft, 'height' | 'tallOut'> {
  const roll: Roll = (a, b) => a + rand() * (b - a)
  const P = NEAR_ROW_PALETTE
  switch (kind) {
    case 'house': {
      // The back of a one- or two-storey house under a hipped roof (寄棟),
      // often behind its own block wall at the property line, sometimes
      // with a one-storey lean-to (下屋) in front of a two-storey core, a
      // balcony on the upper floor and an air-conditioner unit on the wall.
      const length = Math.round(roll(6, 10) * 2) / 2
      let two = rand() < (tier === 'urban' ? 0.72 : 0.62)
      const roof = pick(P.roof, rand())
      const fenceDie = rand()
      const fenceColDie = rand()
      const fenceH = site.sign ? NEAR_ROW.signFence + rand() * 0.2 : roll(1.35, 1.8)
      const bodyDie = roll(3.8, 4.8)
      const riseK = roll(0.42, 0.6)
      const insetDie = rand()
      const balconyDie = rand()
      const balconyCol = pick(P.balcony, rand())
      const acDie = rand()
      const acAt = roll(0.12, 0.88)
      // On the sign side every house stands behind concrete block (the posts see its foot).
      const fenced = site.sign || fenceDie < 0.55
      const fence = site.sign ? pick(P.blockDark, fenceColDie) : pick(P.block, fenceColDie)
      const coping = site.sign ? shade(fence, 1.1) : P.coping
      const eave = 0.45
      const slack = 0.35
      const yard = fenced ? 0.9 : eave
      // Where the two-storey wall may start, out from the near face, for the piece's own duty:
      // under the wires (−9 ± their reach), or under the starting camera's line to the consist.
      let coreMin = 0
      let coreEave = eave
      let riseMax = Infinity
      if (two && site.wire) coreMin = Math.abs(UTILITY_POLES.offset) + UTILITY_POLES.wireReach + 0.05 + eave - NEAR_ROW.inner
      if (two && site.camera) {
        coreEave = 0.2
        // The first roof slab (a third of the rise over the wall) under the line, at the eave's lateral.
        riseMax = 0.9
        const top = WALL_TOP(2) + riseMax / 3 + NEAR_ROW.silhouette.air + 0.15
        coreMin = Math.ceil((silhouetteLat(top) + coreEave - NEAR_ROW.inner) * 20) / 20
      }
      // Two storeys need their core at coreMin or beyond and 3 u of body before the band's edge: else one storey.
      const stepped = two && (site.wire || site.camera)
      const inset0 = stepped ? 0.3 : 0.3 + insetDie * Math.max(0, room - yard - 3.8 - eave - slack - 0.3)
      // The stepped core keeps the yaw's swing but not the full slack (its eave is small).
      const coreSlack = 0.25
      if (stepped && room - coreSlack - coreEave - inset0 - Math.max(yard, coreMin - inset0) < 2.3) two = false
      const storeys = two ? 2 : 1
      const wall = WALL_TOP(storeys)
      const parts: NearRowPart[] = []
      let inset = inset0
      let coreOut = yard
      let body: number
      let rEave = eave
      if (two && stepped) {
        coreOut = Math.max(yard, coreMin - inset0)
        rEave = coreEave
        body = Math.min(Math.round(bodyDie * 2) / 2, Math.floor((room - coreSlack - rEave - inset0 - coreOut) * 4) / 4)
        inset = inset0
      } else {
        body = Math.min(Math.floor((room - slack - yard - eave) * 2) / 2, Math.round(bodyDie * 2) / 2)
        inset = Math.min(inset0, Math.max(0.3, room - slack - yard - body - eave))
      }
      const span = body / 2 + rEave
      const rise = Math.min(span * riseK, riseMax)
      if (fenced) parts.push({ shape: 'box', out0: 0, out1: 0.18, along0: -length / 2 + 0.3, along1: length / 2 - 0.3, y0: 0, y1: fenceH, colour: fence, top: coping, foot: !site.sign || undefined, open: 'ends' })
      // A lean-to in front of a stepped-back core: one storey of facade under a sheet that rises to the core.
      const lean = coreOut - yard
      if (lean >= 1.2) {
        parts.push({ shape: 'box', out0: yard, out1: coreOut, along0: -length / 2 + 0.6, along1: length / 2 - 0.6, y0: -STOREY, y1: WALL_TOP(1), colour: 0xffffff, facade: true })
        parts.push({ shape: 'mono', out0: yard - 0.3, out1: coreOut, along0: -length / 2 + 0.4, along1: length / 2 - 0.4, y0: WALL_TOP(1) - 0.05, y1: WALL_TOP(1) - 0.05, rise: 0.4, colour: roof, season: 'roof' })
      }
      parts.push(
        // The walls: the metric facade, one storey sunk under the ground so
        // the facade's shop floor is buried and every storey that shows is a
        // row of punched windows (the shader counts storeys by the height).
        { shape: 'box', out0: coreOut, out1: coreOut + body, along0: -length / 2, along1: length / 2, y0: -STOREY, y1: wall, colour: 0xffffff, facade: true },
        { shape: 'hip', out0: coreOut - rEave, out1: coreOut + body + rEave, along0: -length / 2 - rEave, along1: length / 2 + rEave, y0: wall - 0.02, y1: wall - 0.02, rise, ridge: 'along', colour: roof, season: 'roof' },
      )
      // The upper floor's balcony (a solid parapet with its floor), where no lean-to covers that wall.
      if (two && lean < 1.2 && balconyDie < 0.6) {
        const a0 = -length / 2 + 0.6
        const a1 = a0 + Math.max(2.4, length * 0.5)
        parts.push({ shape: 'box', out0: coreOut - 0.85, out1: coreOut, along0: a0, along1: a1, y0: STOREY + 0.2, y1: STOREY + 1.15, colour: balconyCol, top: balconyCol, floor: true, open: 'back' })
      }
      // An air-conditioner unit on the wall (室外機), above the skirt and under the eave.
      if (acDie < 0.35) {
        const a = -length / 2 + 0.7 + acAt * (length - 2.2)
        const y = two ? STOREY + 0.45 : site.sign ? 2.35 : 1.55
        parts.push({ shape: 'box', out0: coreOut - 0.32, out1: coreOut, along0: a, along1: a + 0.8, y0: y, y1: y + 0.6, colour: P.unit, open: 'back' })
      }
      return { kind, depth: 0, length, inset, sizeKey: `house:${Math.round(length)}x${storeys}`, parts }
    }
    case 'wall': {
      // ブロック塀: the property line, hugging the band's inner edge.
      const length = Math.round(roll(tier === 'quiet' ? 6 : 4, tier === 'quiet' ? 14 : 9))
      const h = roll(1.5, 2.1)
      const colDie = rand()
      // In town a block wall; in the country a dark timber 板塀 (the same die, another family).
      // In town a block wall, in the country a timber 板塀; on the sign side both in the ground's value range.
      const colour = tier === 'quiet' ? (site.sign ? P.timberSign : pick(P.boardFence, colDie)) : site.sign ? pick(P.blockDark, colDie) : pick(P.block, colDie)
      const inset = roll(0, 0.9)
      const top = site.sign ? shade(colour, 1.1) : tier === 'quiet' ? shade(colour, 0.7) : P.coping
      return {
        kind,
        depth: 0.2,
        length,
        inset,
        sizeKey: `wall:${length}`,
        parts: [{ shape: 'box', out0: 0, out1: 0.2, along0: -length / 2, along1: length / 2, y0: 0, y1: h, colour, top, foot: !site.sign || undefined, open: 'ends' }],
      }
    }
    case 'hedge': {
      const length = Math.round(roll(4, tier === 'quiet' ? 14 : 11))
      const depth = roll(0.75, 1.15)
      const h = roll(1.4, tier === 'quiet' ? 2.4 : 2.1)
      const hedgeDie = rand()
      const colour = site.sign ? P.hedgeSign : pick(P.hedge, hedgeDie)
      const onWall = tier !== 'quiet' && rand() < 0.4
      const inset = roll(0, 1.2)
      const parts: NearRowPart[] = []
      let y = 0
      if (onWall) {
        // 生垣 on a low block base: the base is the wall's colour family.
        const base = site.sign ? P.blockDark[0] : P.block[1]
        parts.push({ shape: 'box', out0: 0, out1: depth, along0: -length / 2, along1: length / 2, y0: 0, y1: 0.55, colour: base, top: site.sign ? base : shade(base, 0.5), foot: !site.sign || undefined })
        y = 0.55
      }
      parts.push({ shape: 'box', out0: onWall ? 0.08 : 0, out1: depth - (onWall ? 0.08 : 0), along0: -length / 2 + 0.05, along1: length / 2 - 0.05, y0: y, y1: y + h, colour, top: site.sign ? colour : shade(colour, 1.35), season: 'pine' })
      return { kind, depth, length, inset, sizeKey: `hedge:${length}`, parts }
    }
    case 'shed': {
      const length = Math.round(roll(1.8, 3.4) * 2) / 2
      const depth = roll(1.3, 2.1)
      const h = roll(1.95, 2.45)
      const colDie = rand()
      const colour = site.sign ? pick(P.shedDark, colDie) : pick(P.shed, colDie)
      // The lid: a dark sheet over a light body, a darker one over a dark body — never a mid grey.
      const lid = lumaOf(colour) > 0.4 ? P.roofTin[0] : P.roof[7]
      const inset = roll(0.4, Math.max(0.4, Math.min(room - depth - 0.1, 3.5)))
      return {
        kind,
        depth,
        length,
        inset,
        sizeKey: `shed:${length}`,
        parts: [
          { shape: 'box', out0: 0, out1: depth, along0: -length / 2, along1: length / 2, y0: 0, y1: h, colour, foot: !site.sign || undefined },
          // The sliding door on the face to the track.
          { shape: 'face', out0: -0.01, out1: -0.01, along0: -length / 2 + 0.2, along1: -length / 2 + 0.2 + Math.min(1.4, length * 0.55), y0: 0.1, y1: h - 0.3, colour: lumaOf(colour) > 0.4 ? P.shedDoor : site.sign ? P.signDoor : shade(colour, 0.75) },
          { shape: 'mono', out0: -0.25, out1: depth + 0.15, along0: -length / 2 - 0.18, along1: length / 2 + 0.18, y0: h, y1: h, rise: 0.38, colour: lid, top: shade(lid, 0.7), season: 'roof' },
        ],
      }
    }
    case 'vending': {
      // 自販機: two or three, unlit, unbranded, facing the lineside lane.
      const n = rand() < 0.65 ? 2 : 3
      const bodies = [pick(P.vendingBody, rand()), pick(P.vendingBody, rand()), pick(P.vendingBody, rand())]
      if (site.sign) bodies.fill(P.vendingBody[3])
      const w = 0.95
      const length = n * (w + 0.06)
      const inset = roll(0.2, 1.4)
      const parts: NearRowPart[] = []
      let a = -length / 2
      for (let k = 0; k < n; k++) {
        parts.push({ shape: 'box', out0: 0.06, out1: 0.82, along0: a, along1: a + w, y0: 0, y1: 1.83, colour: bodies[k], foot: true })
        // The front: a dark panel with the lighter display strip above it, a hair proud of the body.
        parts.push({ shape: 'face', out0: 0.03, out1: 0.03, along0: a + 0.08, along1: a + w - 0.08, y0: 0.25, y1: 1.25, colour: P.vendingPanel })
        parts.push({ shape: 'face', out0: 0.03, out1: 0.03, along0: a + 0.08, along1: a + w - 0.08, y0: 1.32, y1: 1.62, colour: P.vendingDisplay })
        a += w + 0.06
      }
      return { kind, depth: 0.82, length, inset, sizeKey: `vending:${n}`, parts }
    }
    case 'bikes': {
      // 駐輪場: a cantilever shelter over a row of bicycles, a back panel carrying it.
      const length = Math.round(roll(5, 9))
      const depth = 2.1
      const inset = roll(0.3, Math.max(0.3, Math.min(room - depth - 0.1, 2.5)))
      const toneDie = rand()
      const tone2Die = rand()
      const tone = site.sign ? P.signDoor : pick(P.bikes, toneDie)
      const tone2 = site.sign ? P.shedDark[1] : pick(P.bikes, tone2Die)
      const sheet = P.shelterRoof
      return {
        kind,
        depth,
        length,
        inset,
        sizeKey: `bikes:${length}`,
        parts: [
          { shape: 'mono', out0: -0.1, out1: depth, along0: -length / 2, along1: length / 2, y0: 2.15, y1: 2.15, rise: 0.25, colour: sheet, top: shade(sheet, 0.6) },
          { shape: 'box', out0: depth - 0.12, out1: depth, along0: -length / 2 + 0.2, along1: length / 2 - 0.2, y0: 0.9, y1: 2.3, colour: site.sign ? P.signDoor : P.steel },
          { shape: 'box', out0: 0.45, out1: 1.75, along0: -length / 2 + 0.5, along1: 0, y0: 0, y1: 1.0, colour: tone, top: site.sign ? tone : shade(tone, 1.2) },
          { shape: 'box', out0: 0.45, out1: 1.75, along0: 0.15, along1: length / 2 - 0.5, y0: 0, y1: 0.95, colour: tone2, top: site.sign ? tone2 : shade(tone2, 1.2) },
        ],
      }
    }
    case 'carport': {
      const length = Math.round(roll(3.2, 3.8) * 2) / 2
      const depth = Math.min(room - 0.2, 5.2)
      const carDie = rand()
      const car = site.sign ? pick(P.carDark, carDie) : pick(P.car, carDie)
      const carLen = Math.min(depth - 0.5, roll(3.7, 4.4))
      const inset = roll(0.2, Math.max(0.2, room - depth - 0.1))
      const c0 = (depth - carLen) / 2
      const sheet = P.shelterRoof
      const post = site.sign ? P.signDoor : P.steel
      return {
        kind,
        depth,
        length,
        inset,
        sizeKey: `carport:${length}`,
        parts: [
          { shape: 'mono', out0: 0, out1: depth, along0: -length / 2, along1: length / 2, y0: 2.3, y1: 2.3, rise: 0.15, colour: sheet, top: shade(sheet, 0.6) },
          { shape: 'box', out0: depth - 0.16, out1: depth, along0: -length / 2, along1: -length / 2 + 0.16, y0: 0, y1: 2.35, colour: post },
          { shape: 'box', out0: depth - 0.16, out1: depth, along0: length / 2 - 0.16, along1: length / 2, y0: 0, y1: 2.35, colour: post },
          // The car, nose to the track: body and cabin.
          { shape: 'box', out0: c0, out1: c0 + carLen, along0: -0.85, along1: 0.85, y0: 0.18, y1: 0.95, colour: car, top: site.sign ? car : shade(car, 1.05), foot: !site.sign || undefined },
          { shape: 'box', out0: c0 + carLen * 0.28, out1: c0 + carLen * 0.8, along0: -0.75, along1: 0.75, y0: 0.95, y1: 1.5, colour: site.sign ? P.signDoor : P.carGlass, top: car },
        ],
      }
    }
    case 'kura': {
      const length = Math.round(roll(4, 5.6) * 2) / 2
      const depth = roll(3.6, 4.6)
      const h = roll(4.0, 4.9)
      const wall = pick(P.kuraWall, rand())
      const ridgeAlong = rand() < 0.6
      const span = ridgeAlong ? depth : length
      const rise = (span / 2 + 0.5) * roll(0.5, 0.62)
      const roof = pick(P.roof, rand())
      const inset = roll(1, Math.max(1, room - depth - 0.2))
      // なまこ壁 up to the posts' ray on the sign side, 1.3 elsewhere.
      const base = site.sign ? NEAR_ROW.signFence : 1.3
      return {
        kind,
        depth,
        length,
        inset,
        sizeKey: `kura:${Math.round(length)}`,
        parts: [
          // なまこ壁: the dark base, a hair proud of the white body.
          { shape: 'box', out0: -0.04, out1: depth + 0.04, along0: -length / 2 - 0.04, along1: length / 2 + 0.04, y0: 0, y1: base, colour: P.kuraBase, top: shade(P.kuraBase, 1.4) },
          { shape: 'box', out0: 0, out1: depth, along0: -length / 2, along1: length / 2, y0: base, y1: h, colour: wall, top: wall },
          // The heavy door and a small high window on the face to the track.
          { shape: 'face', out0: -0.06, out1: -0.06, along0: -0.55, along1: 0.55, y0: 0.2, y1: 2.3, colour: site.sign ? P.signDoor : P.door },
          { shape: 'face', out0: -0.01, out1: -0.01, along0: length / 2 - 1.3, along1: length / 2 - 0.6, y0: h - 1.3, y1: h - 0.7, colour: P.door },
          { shape: 'gable', out0: -0.5, out1: depth + 0.5, along0: -length / 2 - 0.5, along1: length / 2 + 0.5, y0: h, y1: h, rise, ridge: ridgeAlong ? 'along' : 'out', colour: roof, top: wall, season: 'roof' },
        ],
      }
    }
    case 'barn': {
      // 納屋: a dark timber wainscot (腰板), plastered or weathered board above, a door and a window to the track.
      const length = Math.round(roll(6, 9.5) * 2) / 2
      const depth = roll(4, 5.6)
      const h = roll(3.1, 3.9)
      const woodDie = rand()
      const wood = site.sign ? P.timberSign : pick(P.barnWood, woodDie)
      const upper = pick(P.barnUpper, rand())
      const roof = pick(P.roofTin, rand())
      const rise = (depth / 2 + 0.4) * roll(0.4, 0.55)
      const inset = roll(1, Math.max(1, room - depth - 0.2))
      const doorAt = roll(-0.25, 0.1) * length
      const base = site.sign ? NEAR_ROW.signFence : 1.3
      return {
        kind,
        depth,
        length,
        inset,
        sizeKey: `barn:${Math.round(length)}`,
        parts: [
          { shape: 'box', out0: -0.03, out1: depth + 0.03, along0: -length / 2 - 0.03, along1: length / 2 + 0.03, y0: 0, y1: base, colour: wood, top: site.sign ? wood : shade(wood, 1.3) },
          { shape: 'box', out0: 0, out1: depth, along0: -length / 2, along1: length / 2, y0: base, y1: h, colour: upper, top: upper },
          { shape: 'face', out0: -0.06, out1: -0.06, along0: doorAt - 1.1, along1: doorAt + 1.1, y0: 0.05, y1: Math.min(2.6, h - 0.4), colour: site.sign ? P.signDoor : P.door },
          { shape: 'face', out0: -0.01, out1: -0.01, along0: length / 2 - 2.2, along1: length / 2 - 1.0, y0: h - 1.4, y1: h - 0.6, colour: P.carGlass },
          { shape: 'gable', out0: -0.4, out1: depth + 0.4, along0: -length / 2 - 0.4, along1: length / 2 + 0.4, y0: h, y1: h, rise, ridge: 'along', colour: roof, top: upper, season: 'roof' },
        ],
      }
    }
    case 'garden': {
      // 畑 behind a low bamboo fence: tilled earth, crop rows on it.
      const length = Math.round(roll(6, 12))
      const depth = Math.min(room - 0.2, roll(3.5, 6))
      const rows = depth > 4.6 ? 3 : 2
      const crop: number[] = [pick(P.crop, rand()), pick(P.crop, rand()), pick(P.crop, rand())]
      if (site.sign) crop.fill(P.hedgeSign)
      const cropH = roll(0.45, 0.85)
      const inset = roll(0, Math.max(0, room - depth - 0.2))
      const soilDie = rand()
      const soil = site.sign ? P.soilSign : pick(P.soil, soilDie)
      const fenceH = 0.9
      const parts: NearRowPart[] = [
        { shape: 'box', out0: 0, out1: 0.1, along0: -length / 2, along1: length / 2, y0: 0, y1: fenceH, colour: site.sign ? P.timberSign : P.bamboo, top: site.sign ? P.timberSign : shade(P.bamboo, 0.85), open: 'ends' },
        { shape: 'box', out0: 0.2, out1: depth, along0: -length / 2 + 0.2, along1: length / 2 - 0.2, y0: 0, y1: 0.14, colour: site.sign ? soil : shade(soil, 0.85), top: soil, open: 'sides' },
      ]
      const pitch = (depth - 0.6) / rows
      for (let r = 0; r < rows; r++) {
        const o0 = 0.5 + r * pitch
        // The rows take the roofs' season: snow lies on them in winter, bare earth shows between.
        parts.push({ shape: 'box', out0: o0, out1: o0 + pitch * 0.5, along0: -length / 2 + 0.5, along1: length / 2 - 0.5, y0: 0.14, y1: 0.14 + cropH * (0.8 + 0.2 * r), colour: crop[r], top: site.sign ? crop[r] : shade(crop[r], 1.3), season: 'roof' })
      }
      return { kind, depth, length, inset, sizeKey: `garden:${length}`, parts }
    }
    case 'car':
      // Never drafted: the car pass parks them (parkCars), beyond the band.
      throw new Error('nearRow: un coche no se dibuja en el paseo')
  }
}

/** The lateral (out from the centreline, camera side) where the starting view's line to the consist stands `top` above the rail. */
export function silhouetteLat(top: number): number {
  // silhouetteCeiling is linear in the lateral: invert it.
  const a = silhouetteCeiling(0)
  const b = silhouetteCeiling(1) - a
  return (top - a) / b
}

/** A colour scaled in sRGB value, clamped. */
export function shade(hex: number, k: number): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)))
  return (c((hex >> 16) & 255) << 16) | (c((hex >> 8) & 255) << 8) | c(hex & 255)
}

// ── Sightlines, bucketed ────────────────────────────────────────────────────

/**
 * The driver's eye above the rail (Game's CAB_EYE_Y, private there; the
 * test pins it to Game's source), and the lowest point of each target that
 * must stay in view, above its own ground or rail: the platform's walking
 * surface, an approach board's lower edge (its face is 1.25 tall centred
 * 2.15 up), the body of a hectometre post (1.15 tall), the crossing's
 * barriers, a portal's mouth.
 */
export const NEAR_ROW_SIGHT = Object.freeze({
  eye: 3.15,
  target: { station: 1.2, board: 1.55, hecto: 0.6, crossing: 0.8, portal: 1.5 } as Record<string, number>,
  /** Air around a solid a sightline may not enter. */
  air: 0.3,
})

/** A sightline in 3D: the fabric's plan line with the eye and the target's heights. */
export interface SightLine3 extends SightLine {
  ay: number
  by: number
}

/** The fabric's sightlines (same targets, same eyes) lifted to 3D: the strip's pieces are solids, so a low wall under the line does not cut it. */
export function nearRowSightLines(track: FabricTrack, world: Pick<NearRowWorld, 'groundAt' | 'crossingT'>, tab: TrackTable = new TrackTable(track), reach = 0): SightLine3[] {
  const out: SightLine3[] = []
  const e = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0 }
  const q = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0 }
  /**
   * Can a chord from the eye (on the centreline) to a point `lat` off it come
   * `reach` from the centreline? Not if the track over the chord's stretch
   * barely turns: a stretch of length ℓ that turns θ in all lies within
   * ℓ·θ/2 of its chord (a circular arc, within ℓ·θ/8). An analytic bound —
   * it keeps a few lines it need not, never drops one it needs (the test
   * crosses every unfiltered line with every piece).
   */
  const mayLeave = (lat: number, s0: number, s1: number) => Math.abs(lat) + ((s1 - s0) * tab.turning(s0, s1)) / 2 + 0.5 >= reach
  const k = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0 }
  /**
   * Does the plan chord a→b (arc s0→s1) come `reach` from the centreline?
   * The longer approaches can cross an inflection. Test each side of an
   * S-bend at intervals no longer than 18 u (a chord sags less than 1 u even
   * at a radius of 50 u). A fixed quarter-span sample can miss either lobe.
   */
  const leaves = (ax: number, az: number, bx: number, bz: number, s0: number, s1: number) => {
    const steps = Math.max(4, Math.ceil((s1 - s0) / 18))
    for (let j = 1; j < steps; j++) {
      const f = j / steps
      tab.sample(s0 + (s1 - s0) * f, k)
      const fn = Math.sqrt(k.fx * k.fx + k.fz * k.fz) || 1
      const x = ax + (bx - ax) * f
      const z = az + (bz - az) * f
      if (Math.abs(((x - k.x) * -k.fz + (z - k.z) * k.fx) / fn) + 1 >= reach) return true
    }
    return false
  }
  for (const tg of fabricSightTargets(track, world.crossingT)) {
    const h = NEAR_ROW_SIGHT.target[tg.kind] ?? 0.5
    if (reach > 0 && !mayLeave(Math.max(...tg.laterals.map(Math.abs)), tg.s - tg.reach, tg.s + Math.max(...tg.alongs))) continue
    // fabricSightLines' own loops: an eye every FABRIC_SIGHT.step of the approach, every point of the target.
    for (let d = FABRIC_SIGHT.step; d <= tg.reach; d += FABRIC_SIGHT.step) {
      const eyeS = tg.s - d
      tab.sample(eyeS, e)
      for (const along of tg.alongs) {
        if (along <= -d) continue
        for (const lat of tg.laterals) {
          if (reach > 0 && Math.abs(lat) < reach && !mayLeave(lat, eyeS, tg.s + along)) continue
          tab.sample(tg.s + along, q)
          const fn = Math.sqrt(q.fx * q.fx + q.fz * q.fz) || 1
          const px = q.x + (-q.fz / fn) * lat
          const pz = q.z + (q.fx / fn) * lat
          if (reach > 0 && Math.abs(lat) < reach && !leaves(e.x, e.z, px, pz, eyeS, tg.s + along)) continue
          // Boards and posts stand on the ground beside the line; the platform and the crossing are measured from the rail.
          const base = tg.kind === 'board' || tg.kind === 'hecto' ? world.groundAt(q.y, lat, px, pz) : q.y
          out.push({ ax: e.x, az: e.z, bx: px, bz: pz, s0: eyeS, s1: tg.s + along, label: tg.label, ay: e.y + NEAR_ROW_SIGHT.eye, by: base + h })
        }
      }
    }
  }
  return out
}

/**
 * Ground that refuses any piece, sampled on the table: outer/authored
 * ground (onArtGround) and the trench's depth past TRENCH_DEPTH_GAP. A window
 * is asked by prefix sums. Sampled at the table's step, plus the window's own
 * ends exactly, so a window never misses a sample it covers.
 */
class RingMasks {
  private readonly artSum: Int32Array
  private readonly trenchSum: Int32Array
  private readonly n: number
  private readonly step: number
  private readonly L: number
  private readonly track: FabricTrack
  /** Markers by arc length, sorted, with their station index. */
  private readonly markers: { s: number; i: number }[]
  private readonly authored: Set<number> | null
  constructor(track: FabricTrack, tab: TrackTable, authoredSegments?: readonly number[]) {
    this.track = track
    this.n = tab.n
    this.step = tab.step
    this.L = tab.L
    this.artSum = new Int32Array(this.n + 1)
    this.trenchSum = new Int32Array(this.n + 1)
    for (let i = 0; i < this.n; i++) {
      const t = (i * this.step) / this.L
      this.artSum[i + 1] = this.artSum[i] + (onArtGround(track, t) ? 1 : 0)
      this.trenchSum[i + 1] = this.trenchSum[i] + (track.trenchDepthAt(t) > TRENCH_DEPTH_GAP ? 1 : 0)
    }
    this.markers = STATIONS.map((_, i) => ({ s: track.markerFor(i).tFraction * this.L, i })).sort((a, b) => a.s - b.s)
    this.authored = authoredSegments ? new Set(authoredSegments) : null
  }
  /** Index into `markers` of the last marker at or before arc `s` (wrapped). */
  private before(s: number): number {
    const u = ((s % this.L) + this.L) % this.L
    let lo = 0
    let hi = this.markers.length - 1
    if (u < this.markers[0].s) return this.markers.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.markers[mid].s <= u) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  /** The stretch (departing station) arc `s` falls in: cityFabricLayout.segmentAt, by bisection. */
  segment(s: number): number {
    return this.markers[this.before(s)].i
  }
  /** The two markers either side of arc `s`. */
  nearestStations(s: number): [number, number] {
    const k = this.before(s)
    return [this.markers[k].i, this.markers[(k + 1) % this.markers.length].i]
  }
  /** Whether a stretch has authored rows at all (when the world says which do). */
  authoredSegment(seg: number): boolean {
    return !this.authored || this.authored.has(seg)
  }
  private count(sum: Int32Array, s0: number, s1: number): number {
    const i0 = Math.ceil(s0 / this.step)
    const i1 = Math.floor(s1 / this.step)
    let n = 0
    // Split the window where it wraps round the ring.
    for (let a = i0; a <= i1; ) {
      const k = ((a % this.n) + this.n) % this.n
      const run = Math.min(i1 - a, this.n - 1 - k)
      n += sum[k + run + 1] - sum[k]
      a += run + 1
    }
    return n
  }
  /** Sample i is outer/authored ground. */
  artSample(i: number): boolean {
    return this.artSum[i + 1] - this.artSum[i] > 0
  }
  /** Sample i is in the trench past its depth gap. */
  trenchSample(i: number): boolean {
    return this.trenchSum[i + 1] - this.trenchSum[i] > 0
  }
  art(s0: number, s1: number): boolean {
    return this.count(this.artSum, s0, s1) > 0 || onArtGround(this.track, s0 / this.L) || onArtGround(this.track, s1 / this.L)
  }
  trench(s0: number, s1: number): boolean {
    return this.count(this.trenchSum, s0, s1) > 0 || this.track.trenchDepthAt(wrap01(s0 / this.L)) > TRENCH_DEPTH_GAP || this.track.trenchDepthAt(wrap01(s1 / this.L)) > TRENCH_DEPTH_GAP
  }
}

/**
 * The sightlines filed by where they pass in the world: every line goes into
 * the cells of a 32 u grid its plan segment crosses, and a draft asks only
 * the cells its disc touches — the few lines that really pass by, not every
 * line of an approach whose eyes are behind it.
 */
class SightBuckets {
  private readonly cell = 32
  /** The grid over the lines' bounds: per cell the head of a linked list of (line) entries. */
  private readonly x0: number
  private readonly z0: number
  private readonly nx: number
  private readonly nz: number
  private readonly head: Int32Array
  private next: Int32Array
  private line: Int32Array
  private used = 0
  /** Which query last saw each line (a line sits in several cells: it is tested once). */
  private readonly seen: Int32Array
  /** ax ay az bx by bz per line, flat. */
  private readonly g: Float64Array
  private readonly lines: readonly SightLine3[]
  private query = 0
  constructor(lines: readonly SightLine3[]) {
    this.lines = lines
    this.seen = new Int32Array(lines.length)
    this.g = new Float64Array(lines.length * 6)
    const c = this.cell
    let minX = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxZ = -Infinity
    for (const l of lines) {
      minX = Math.min(minX, l.ax, l.bx)
      maxX = Math.max(maxX, l.ax, l.bx)
      minZ = Math.min(minZ, l.az, l.bz)
      maxZ = Math.max(maxZ, l.az, l.bz)
    }
    if (!lines.length) minX = maxX = minZ = maxZ = 0
    this.x0 = Math.floor(minX / c) - 2
    this.z0 = Math.floor(minZ / c) - 2
    this.nx = Math.floor(maxX / c) - this.x0 + 3
    this.nz = Math.floor(maxZ / c) - this.z0 + 3
    this.head = new Int32Array(this.nx * this.nz).fill(-1)
    this.next = new Int32Array(lines.length * 8)
    this.line = new Int32Array(lines.length * 8)
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      const o = i * 6
      this.g[o] = l.ax
      this.g[o + 1] = l.ay
      this.g[o + 2] = l.az
      this.g[o + 3] = l.bx
      this.g[o + 4] = l.by
      this.g[o + 5] = l.bz
      // Walk the segment at half a cell and file every cell a sample falls in; a query asks one cell more all round.
      const len = Math.sqrt((l.bx - l.ax) * (l.bx - l.ax) + (l.bz - l.az) * (l.bz - l.az))
      const steps = Math.max(1, Math.ceil(len / (c / 2)))
      let last = -1
      for (let k = 0; k <= steps; k++) {
        const cell = (Math.floor((l.ax + ((l.bx - l.ax) * k) / steps) / c) - this.x0) * this.nz + Math.floor((l.az + ((l.bz - l.az) * k) / steps) / c) - this.z0
        if (cell === last) continue
        last = cell
        if (this.used === this.next.length) {
          const grow = (a: Int32Array) => {
            const b = new Int32Array(a.length * 2)
            b.set(a)
            return b
          }
          this.next = grow(this.next)
          this.line = grow(this.line)
        }
        this.line[this.used] = i
        this.next[this.used] = this.head[cell]
        this.head[cell] = this.used++
      }
    }
  }
  /**
   * The first sightline any of the first `count` solids cuts: the plan disc
   * first, then the line's height over it, then `bound` (the piece's whole
   * box, every solid inside it), then each solid.
   */
  blocked(plan: FabricObstacle, bound: FabricSolid, solids: readonly FabricSolid[], count: number): SightLine3 | null {
    const q = ++this.query
    const g = this.g
    // The disc that holds the plan box: a line farther than that from its centre cannot touch it.
    const r = Math.sqrt(plan.w * plan.w + plan.d * plan.d) / 2 + NEAR_ROW_SIGHT.air
    const c = this.cell
    const top = bound.y1
    // A half-cell walk can cut a cell's corner between two samples: ask one cell more all round.
    const cx0 = Math.max(0, Math.floor((plan.x - r) / c) - 1 - this.x0)
    const cx1 = Math.min(this.nx - 1, Math.floor((plan.x + r) / c) + 1 - this.x0)
    const cz0 = Math.max(0, Math.floor((plan.z - r) / c) - 1 - this.z0)
    const cz1 = Math.min(this.nz - 1, Math.floor((plan.z + r) / c) + 1 - this.z0)
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let e = this.head[cx * this.nz + cz]; e >= 0; e = this.next[e]) {
          const id = this.line[e]
          if (this.seen[id] === q) continue
          this.seen[id] = q
          const o = id * 6
          const ax = g[o]
          const ay = g[o + 1]
          const az = g[o + 2]
          const bx = g[o + 3]
          const by = g[o + 4]
          const bz = g[o + 5]
          const dx = bx - ax
          const dz = bz - az
          const dd = dx * dx + dz * dz || 1
          const k = Math.max(0, Math.min(1, ((plan.x - ax) * dx + (plan.z - az) * dz) / dd))
          const ex = ax + dx * k - plan.x
          const ez = az + dz * k - plan.z
          if (ex * ex + ez * ez > r * r) continue
          // The line's lowest point over the stretch that can pass the piece: under it, nothing is cut.
          const dk = r / Math.sqrt(dd)
          const yA = ay + (by - ay) * Math.max(0, k - dk)
          const yB = ay + (by - ay) * Math.min(1, k + dk)
          if (Math.min(yA, yB) - NEAR_ROW_SIGHT.air > top) continue
          if (!hitsSolid(ax, ay, az, bx, by, bz, bound, NEAR_ROW_SIGHT.air)) continue
          for (let i = 0; i < count; i++) if (hitsSolid(ax, ay, az, bx, by, bz, solids[i], NEAR_ROW_SIGHT.air)) return this.lines[id]
        }
      }
    }
    return null
  }
}

/** The fabric's lots and podiums as plan boxes, bucketed by world cell. */
export function fabricObstacles(lots: readonly FabricLot[]): FabricObstacle[] {
  const out: FabricObstacle[] = []
  for (const lot of lots) {
    out.push({ x: lot.x, z: lot.z, w: lot.depth, d: lot.width, yaw: lot.yaw })
    if (lot.podium) {
      // The podium's own box: from its face toward the track, `depth` away
      // from it, the lot's frontage along. Laid on the lot's frame (its centre
      // line runs through the lot's centre, at offset `front + depth/2`).
      const c = Math.cos(lot.yaw)
      const s = Math.sin(lot.yaw)
      // Local +x of the lot is the driver's LEFT; the podium sits `shift` toward the track from the lot's centre.
      const shift = lot.offset - (lot.podium.front + lot.podium.depth / 2)
      const lx = lot.side * shift
      out.push({ x: lot.x + lx * c, z: lot.z - lx * s, w: lot.podium.depth, d: lot.width, yaw: lot.yaw })
    }
  }
  return out
}

class Grid<T extends { x: number; z: number }> {
  private readonly cells = new Map<number, T[]>()
  private readonly cell: number
  private static key(cx: number, cz: number) {
    return (cx + 32768) * 65536 + (cz + 32768)
  }
  constructor(items: readonly T[], reach: (item: T) => number, cell = 32) {
    this.cell = cell
    for (const it of items) {
      const r = reach(it)
      for (let cx = Math.floor((it.x - r) / cell); cx <= Math.floor((it.x + r) / cell); cx++) {
        for (let cz = Math.floor((it.z - r) / cell); cz <= Math.floor((it.z + r) / cell); cz++) {
          const key = Grid.key(cx, cz)
          let list = this.cells.get(key)
          if (!list) this.cells.set(key, (list = []))
          list.push(it)
        }
      }
    }
  }
  private readonly scratch: T[] = []
  /**
   * Everything filed in the cells a disc touches (an item may come twice:
   * the tests are idempotent). The array is the grid's own scratch, valid
   * until the next call: read it at once.
   */
  near(x: number, z: number, r: number): T[] {
    const out = this.scratch
    out.length = 0
    for (let cx = Math.floor((x - r) / this.cell); cx <= Math.floor((x + r) / this.cell); cx++) {
      for (let cz = Math.floor((z - r) / this.cell); cz <= Math.floor((z + r) / this.cell); cz++) {
        const list = this.cells.get(Grid.key(cx, cz))
        if (list) for (const it of list) out.push(it)
      }
    }
    return out
  }
}

// ── The plan ────────────────────────────────────────────────────────────────

/** The tier of the stretch at a loop fraction. */
export function tierAt(track: FabricTrack, t: number): ZoneTier {
  return STATIONS[segmentAt(track, t)].theme.tier
}

/** Does the plan box stand in a disc of radius r at (x, z)? */
function boxMeetsDisc(box: FabricObstacle, x: number, z: number, r: number): boolean {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  const dx = x - box.x
  const dz = z - box.z
  const u = Math.abs(dx * c - dz * s) - box.w / 2
  const v = Math.abs(dx * s + dz * c) - box.d / 2
  const ou = Math.max(u, 0)
  const ov = Math.max(v, 0)
  return (u <= 0 && v <= 0) || ou * ou + ov * ov < r * r
}

/**
 * The plan. `rand` is `worldStream('near-row')` — drawn here and nowhere
 * else. Order: side +1 then side −1, each once round the ring from Nishiki
 * (authored ground: the seam falls where nothing is built).
 *
 * Cost (acta: ≤ 40 ms of construction on a desktop): the frame, the solids
 * and the sight and orbit tests write into scratch and allocate nothing per
 * draft; the checks run cheapest first, the 3D ones only for a draft that
 * already stands on free ground.
 */
export function nearRowPlan(track: FabricTrack, world: NearRowWorld, rand: () => number, traceDrafts?: { s: number; side: -1 | 1; kind: NearRowKind; why: NearRowRefusal; detail?: string }[], life?: NearRowLifeInput): NearRowPlan {
  const L = track.getLength()
  const refused = Object.fromEntries(
    (['band', 'art', 'authored', 'seaward', 'station', 'trench', 'crossing', 'road', 'shell', 'fabric', 'house', 'pole', 'occupied', 'ground', 'sight', 'sign', 'orbit', 'cap'] as const).map((k) => [k, 0]),
  ) as Record<NearRowRefusal, number>
  const pieces: NearRowPiece[] = []
  const misses: NearRowPlan['misses'] = []
  const byKind: Record<string, number> = {}
  const clock = [performance.now()]
  const tab = new TrackTable(track)
  clock.push(performance.now())
  // Only the lines that ever leave the corridor can meet a piece (which never comes inside `inner`):
  // on a straight every board and post line stays in it; the filter keeps a half-metre of margin.
  const sight = new SightBuckets(nearRowSightLines(track, world, tab, NEAR_ROW.inner - NEAR_ROW_SIGHT.air - 0.5))
  clock.push(performance.now())
  const startS = track.markerFor(STATIONS.findIndex((s) => s.id === 'nishiki')).tFraction * L
  const markerT = STATIONS.map((_, i) => track.markerFor(i).tFraction)
  const markersS = markerT.map((t) => t * L)
  const lotBoxes = new Grid(fabricObstacles(world.lots ?? []), (b) => Math.sqrt(b.w * b.w + b.d * b.d) / 2)
  const houseGrid = new Grid(world.houses ?? [], (h) => h.reach)
  const frontGrid = new Grid(world.houseFronts ?? [], (h) => h.r)
  const poleGrid = new Grid(world.poles ?? [], () => UTILITY_POLES.armReach)
  const roadGrid = new Grid(world.road ?? [], () => 0)
  // Per-sample masks on the table, asked once: authored/outer ground and the
  // trench (with its approach) — every draft reads a window of them.
  const ring = new RingMasks(track, tab, world.authoredSegments)
  // The approach boards (the fabric's own sight targets): what stands behind one, seen from the cab, is its background.
  const boards = fabricSightTargets(track, world.crossingT)
    .filter((tg) => tg.kind === 'board')
    .map((tg) => ({ s: tg.s, side: Math.sign(tg.laterals[0]) as -1 | 1 }))
  const roll = (a: number, b: number) => a + rand() * (b - a)
  const arc = (a: number, b: number) => {
    let d = (a - b) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    return d
  }
  /**
   * Ground no piece may take, per side, on the table's samples: the
   * platforms with their clearance and CCTV mount, the trench with its
   * approach, the level crossing and its road, outer and authored stretches.
   * The cursor jumps to the next open sample instead of drafting a piece to
   * be refused there (place() still asks every rule of each piece it gets).
   */
  const openFrom = { [1]: new Int32Array(0), [-1]: new Int32Array(0) } as Record<-1 | 1, Int32Array>
  {
    const n = tab.n
    const lo = -Math.max(PLATFORM_GEOM.len / 2, CCTV_BACK) - PLATFORM_CLEAR_END
    const hi = PLATFORM_GEOM.len / 2 + PLATFORM_CLEAR_END
    // Both sides: outer/authored ground and the trench with its approach, from the ring's prefix sums.
    const common = new Uint8Array(n)
    const reach = Math.ceil(TRENCH_APPROACH / tab.step) + 1
    for (let i = 0; i < n; i++) if (ring.artSample(i)) common[i] = 1
    for (let i = 0; i < n; i++) if (ring.trenchSample(i)) for (let k = -reach; k <= reach; k++) common[(((i + k) % n) + n) % n] = 1
    const shut = (side: -1 | 1) => {
      const m = common.slice()
      const mark = (a: number, b: number) => {
        for (let i = Math.ceil(a / tab.step); i <= Math.floor(b / tab.step); i++) m[((i % n) + n) % n] = 1
      }
      STATIONS.forEach((st, i) => {
        if ((st.doorSide === 'left' ? -1 : 1) === side) mark(markersS[i] + lo, markersS[i] + hi)
      })
      const cs = world.crossingT * L
      mark(cs - CROSSING_GAP_HALF - NEAR_ROW.crossingApproach, cs + CROSSING_GAP_HALF + NEAR_ROW.crossingApproach)
      // The approach boards' background windows on their side (place() asks each piece's own reach exactly).
      for (const b of boards) if (b.side === side) mark(b.s - NEAR_ROW.boardShadow[0], b.s + NEAR_ROW.boardShadow[1])
      // The next open sample from each sample, round the ring (n when the whole ring is shut).
      const next = new Int32Array(n)
      let k = -1
      for (let pass = 0; pass < 2; pass++) {
        for (let i = n - 1; i >= 0; i--) {
          if (!m[i]) k = i
          if (pass === 1) next[i] = k < 0 ? n : k
        }
      }
      return next
    }
    openFrom[1] = shut(1)
    openFrom[-1] = shut(-1)
  }
  /** Where the cursor lands if it stands on shut ground on `side`: the next open sample (the arc moves forward only). */
  const skipClosed = (side: -1 | 1, cursor: number) => {
    const u = ((cursor % L) + L) % L
    const i = Math.min(tab.n - 1, Math.floor(u / tab.step))
    const j = openFrom[side][i]
    if (j === i || j >= tab.n) return cursor
    const d = j > i ? j - i : j + tab.n - i
    return cursor + d * tab.step - (u - i * tab.step)
  }
  const wireSide = Math.sign(UTILITY_POLES.offset)
  const wire = Math.abs(UTILITY_POLES.offset)
  // How far a station's shell reaches from its marker (Infinity when the world does not say: every draft asks).
  const shellReach = world.shells?.shells ? Math.max(0, ...world.shells.shells.map((sh) => sh.reach)) : Infinity
  let triFacade = 0
  let triFused = 0
  // Scratch: the frame and up to 32 solids of the draft being placed.
  const fr: TrackFrame = { t: 0, p: { x: 0, y: 0, z: 0 }, tx: 0, tz: 0, nx: 0, nz: 0 }
  const solids: FabricSolid[] = Array.from({ length: 64 }, () => ({ x: 0, z: 0, w: 0, d: 0, yaw: 0, y0: 0, y1: 0 }))
  const box: FabricObstacle = { x: 0, z: 0, w: 0, d: 0, yaw: 0 }
  const bound: FabricSolid = { x: 0, z: 0, w: 0, d: 0, yaw: 0, y0: 0, y1: 0 }
  const at: PieceFrame = { x: 0, z: 0, yaw: 0, side: 1, depth: 0, baseY: 0 }

  /**
   * The rules a piece's SOLIDS answer to (not its footprint): the starting
   * outside view's line to the consist, the cab's sightlines, the orbit
   * camera. `fr` must already be the frame at `sCenter`. The walk asks it of
   * every draft that stands on free ground, and the D5-1 dress asks it again
   * of a piece whose parts it changed — the same code, so a dressed piece
   * answers exactly the rules a drafted one does.
   */
  const solidsRefusal = (side: -1 | 1, sCenter: number, x: number, z: number, yaw: number, depth: number, length: number, baseY: number, height: number, front: number, parts: readonly NearRowPart[]): { why: NearRowRefusal; detail?: string } | null => {
    box.x = x
    box.z = z
    box.w = depth
    box.d = length
    box.yaw = yaw
    // The solids, into scratch.
    let count = 0
    at.x = x
    at.z = z
    at.yaw = yaw
    at.side = side
    at.depth = depth
    at.baseY = baseY
    for (const part of parts) count += partSolidsInto(at, part, solids, count)
    // The starting outside view, on its own side: every solid under its line to the consist's skirt.
    if (side === NEAR_ROW.cameraSide) {
      // Nothing under the line where it is lowest (the band's inner edge) can meet it.
      const floor = silhouetteCeiling(NEAR_ROW.inner) - NEAR_ROW.silhouette.air
      for (let i = 0; i < count; i++) {
        const b = solids[i]
        if (b.y1 - fr.p.y <= floor) continue
        // The solid's nearest lateral to the track (its four corners), and its top above the rail.
        const c = Math.cos(b.yaw)
        const sn = Math.sin(b.yaw)
        let near = Infinity
        for (let k = 0; k < 4; k++) {
          const lx = ((k & 1 ? 1 : -1) * b.w) / 2
          const lz = ((k & 2 ? 1 : -1) * b.d) / 2
          const lat = (b.x + lx * c + lz * sn - fr.p.x) * fr.nx + (b.z - lx * sn + lz * c - fr.p.z) * fr.nz
          near = Math.min(near, lat * side)
        }
        if (b.y1 - fr.p.y + NEAR_ROW.silhouette.air > silhouetteCeiling(near)) return { why: 'orbit', detail: 'silhouette' }
      }
    }
    bound.x = x
    bound.z = z
    bound.w = depth
    bound.d = length
    bound.yaw = yaw
    bound.y0 = baseY
    bound.y1 = baseY + height
    const cut = sight.blocked(box, bound, solids, count)
    if (cut) return { why: 'sight', detail: cut.label }
    // The outside view: never between the orbit camera and the train. A
    // piece under the starting flank's line with a metre to spare (orbitFront,
    // the fabric's own bound) cannot block it; the rest are tested in 3D.
    if (front < ORBIT_FRONT.at(baseY + height - fr.p.y + 1)) {
      if (orbitBlocksAny(tab, sCenter, solids, ORBIT_VIEWS, count, bound)) return { why: 'orbit' }
    }
    return null
  }

  /** Why a draft at arc `sCenter` on `side` cannot stand, or the piece. */
  const place = (side: -1 | 1, sCenter: number, d: Draft, tier: ZoneTier): { piece?: NearRowPiece; why?: NearRowRefusal; detail?: string; skip?: number } => {
    tab.frameInto(sCenter, fr)
    const t = fr.t
    const half = d.length / 2
    // The near face: the draft's inset, but never so near that the yaw's
    // swing brings a corner inside `inner`, nor so far that the back passes
    // the band's outer edge; and a piece tall enough to reach the utility
    // line's wires (on its side, at −9) steps out from under them. The draft
    // only moves — no die.
    const swing = Math.sin(NEAR_ROW.yawJitter) * half + 0.02
    const height = d.height
    // The back keeps the same swing (and a hair for the curve) inside the outer edge.
    let inset = Math.min(Math.max(d.inset, swing), NEAR_ROW.outer[tier] - NEAR_ROW.inner - d.depth - swing - 0.05)
    // Under the wires only what is tall: the nearest part that reaches their low point steps out from under them.
    const tallOut = side === wireSide ? d.tallOut : Infinity
    if (NEAR_ROW.inner + inset + tallOut < wire + UTILITY_POLES.wireReach) inset = Math.max(inset, wire + UTILITY_POLES.wireReach + 0.05 - NEAR_ROW.inner - tallOut)
    // A pole of the line standing in the piece's stretch: the piece steps back behind its shaft.
    if (side === wireSide && NEAR_ROW.inner + inset < wire + UTILITY_POLES.shaftReach + NEAR_ROW.air + 0.01) {
      const cx = fr.p.x + fr.nx * side * wire
      const cz = fr.p.z + fr.nz * side * wire
      for (const pole of poleGrid.near(cx, cz, half + 2)) {
        const along = (pole.x - fr.p.x) * fr.tx + (pole.z - fr.p.z) * fr.tz
        if (Math.abs(along) < half + UTILITY_POLES.shaftReach + NEAR_ROW.air + 0.2) {
          inset = Math.max(inset, wire + UTILITY_POLES.shaftReach + NEAR_ROW.air + 0.01 - NEAR_ROW.inner)
          break
        }
      }
    }
    // An embankment or a cut: back from the lip of its wall, and only what has a roof (or is a hedge).
    {
      const lat = side * (NEAR_ROW.inner + 0.5)
      const drop = fr.p.y - world.groundAt(fr.p.y, lat, fr.p.x + fr.nx * lat, fr.p.z + fr.nz * lat)
      if (Math.abs(drop) > NEAR_ROW.lip.drop) {
        if (!LIP_KINDS.has(d.kind)) return { why: 'band' }
        inset = Math.max(inset, NEAR_ROW.lip.inset)
      }
    }
    if (inset < swing - 1e-9) return { why: 'band' }
    const front = NEAR_ROW.inner + inset
    const back = front + d.depth
    if (back + swing > NEAR_ROW.outer[tier] + 1e-9) return { why: 'band' }
    // Outer stretches and authored ground (0.2.1 / 0.2.3 and Yokohama's edge).
    if (GFX.quietJourney && quietJourneyReserved(track, t, front, half + 1)) return { why: 'art' }
    if (ring.art(sCenter - half, sCenter + half)) return { why: 'art' }
    const seg = ring.segment(sCenter)
    if (world.authored && ring.authoredSegment(seg)) {
      const a = markerT[seg]
      const b = markerT[(seg + 1) % N]
      const span = (((b - a) % 1) + 1) % 1 || 0.02
      const segLen = span * L
      const fraction = wrap01(t - a) / span
      if (world.authored(seg, segLen, fraction, side, half + 1, half + 1, front - 0.5, back + 0.5)) return { why: 'authored' }
    }
    // The beach: the shore never comes nearer than NEAR_ROW_SHORE_MIN (Scenery's shoreAt), past the band; asked anyway.
    const seaward = (fr.nx * fr.p.x + fr.nz * fr.p.z) * side > 0
    if (seaward && t >= world.coast.from && t <= world.coast.to && back > NEAR_ROW_SHORE_MIN - 20) return { why: 'seaward' }
    // Stations: the platform with its clearance and the CCTV mount behind it,
    // on the platform side (acta: the 70 m footprint, the CCTV volume and
    // PLATFORM_CLEAR_END — no margin of the strip's own).
    // Markers stand ≥ 198 u apart and the keep-out reaches 60: the two nearest are the only candidates.
    const near2 = ring.nearestStations(sCenter)
    for (let j = 0; j < 2; j++) {
      const i = near2[j]
      const along = arc(sCenter, markersS[i])
      if (Math.abs(along) > 200) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      if (side === platformSide) {
        const lo = -Math.max(PLATFORM_GEOM.len / 2, CCTV_BACK) - PLATFORM_CLEAR_END
        const hi = PLATFORM_GEOM.len / 2 + PLATFORM_CLEAR_END
        if (along + half > lo && along - half < hi) return { why: 'station' }
      }
      if (insidePlatformKeepOut(along - half, side === platformSide, front, PLATFORM_GEOM, false)) return { why: 'station' }
      if (insidePlatformKeepOut(along, side === platformSide, front, PLATFORM_GEOM, false)) return { why: 'station' }
      if (insidePlatformKeepOut(along + half, side === platformSide, front, PLATFORM_GEOM, false)) return { why: 'station' }
    }
    if (ring.trench(sCenter - half - TRENCH_APPROACH, sCenter + half + TRENCH_APPROACH)) return { why: 'trench' }
    if (Math.abs(arc(sCenter, world.crossingT * L)) < half + CROSSING_GAP_HALF + NEAR_ROW.crossingApproach) return { why: 'crossing' }
    // The signs: an approach board's background window stays bare (the piece is displaced past it); on the posts' side, a foot in the ground's value range.
    for (const b of boards) {
      if (b.side !== side) continue
      const along = arc(sCenter, b.s)
      if (along + half > -NEAR_ROW.boardShadow[0] && along - half < NEAR_ROW.boardShadow[1]) return { why: 'sign', skip: NEAR_ROW.boardShadow[1] - along + half }
    }

    const yaw = tangentYaw(fr.tx, fr.tz) + (rand() - 0.5) * 2 * NEAR_ROW.yawJitter
    const offset = front + d.depth / 2
    const x = fr.p.x + fr.nx * side * offset
    const z = fr.p.z + fr.nz * side * offset
    box.x = x
    box.z = z
    box.w = d.depth
    box.d = d.length
    box.yaw = yaw
    const halfDiag = Math.sqrt(d.depth * d.depth + d.length * d.length) / 2
    // The near face's swing with the yaw: a corner may not come inside `inner`.
    if (front - Math.sin(NEAR_ROW.yawJitter) * half < NEAR_ROW.inner - 1e-6) return { why: 'band' }
    {
      const r = 5 + halfDiag
      for (const q of roadGrid.near(x, z, r)) if ((q.x - x) ** 2 + (q.z - z) ** 2 < r * r) return { why: 'road' }
    }
    // A shell stands at its station's marker and reaches `shellReach` from it: further along, none can be met.
    if (world.shells && Math.min(Math.abs(arc(sCenter, markersS[near2[0]])), Math.abs(arc(sCenter, markersS[near2[1]]))) < shellReach + halfDiag + 40) {
      if (world.shells.propBlocked(x, z, halfDiag)) return { why: 'shell' }
    }
    for (const o of lotBoxes.near(x, z, halfDiag + NEAR_ROW.air)) {
      // Discs first: the separating-axis test only where the two can touch.
      const rr = halfDiag + Math.sqrt(o.w * o.w + o.d * o.d) / 2 + NEAR_ROW.air
      if ((o.x - x) ** 2 + (o.z - z) ** 2 > rr * rr) continue
      if (boxesOverlap(box, o, NEAR_ROW.air)) return { why: 'fabric' }
    }
    for (const h of houseGrid.near(x, z, halfDiag + 1)) if (boxMeetsDisc(box, h.x, h.z, h.reach + NEAR_ROW.air)) return { why: 'house' }
    // On a quiet stretch, a tall piece leaves the view of Scenery's houses to them: it takes the gaps between.
    if (tier === 'quiet' && height > NEAR_ROW.frontOfHouse) {
      for (const h of frontGrid.near(x, z, half + 14)) {
        const lat = ((h.x - fr.p.x) * fr.nx + (h.z - fr.p.z) * fr.nz) * side
        if (lat < front) continue
        const along = (h.x - fr.p.x) * fr.tx + (h.z - fr.p.z) * fr.tz
        // Refused: the cursor moves past the house's frontage (no taller draft will stand before it ends).
        if (Math.abs(along) < half + h.r + 1.5) return { why: 'house', skip: along + h.r + 1.5 + half }
      }
    }
    // Utility poles: the shaft everywhere; the crossarms (±1.1 at 7.2 up) over anything that tall.
    for (const pole of poleGrid.near(x, z, halfDiag + UTILITY_POLES.armReach)) {
      if (boxMeetsDisc(box, pole.x, pole.z, UTILITY_POLES.shaftReach + NEAR_ROW.air)) return { why: 'pole' }
      if (height > UTILITY_POLES.armLow - NEAR_ROW.wireAir && boxMeetsDisc(box, pole.x, pole.z, UTILITY_POLES.armReach + NEAR_ROW.air)) return { why: 'pole' }
    }
    // The wires: on the line's side, every part that reaches under −9 stays under their low point.
    if (side === wireSide && front + tallOut < wire + UTILITY_POLES.wireReach && back > wire - UTILITY_POLES.wireReach) return { why: 'pole' }
    // The ground under every corner and the centre: the base under the lowest.
    let gMin = Infinity
    let gMax = -Infinity
    {
      // The four corners (boxCorners' turn, inline) and the centre.
      const c = Math.cos(yaw)
      const sn = Math.sin(yaw)
      for (let k = 0; k < 5; k++) {
        const lx = k === 4 ? 0 : ((k === 1 || k === 2 ? 1 : -1) * d.depth) / 2
        const lz = k === 4 ? 0 : ((k >= 2 ? 1 : -1) * d.length) / 2
        const cx = x + lx * c + lz * sn
        const cz = z - lx * sn + lz * c
        const lat = (cx - fr.p.x) * fr.nx + (cz - fr.p.z) * fr.nz
        const g = world.groundAt(fr.p.y, lat, cx, cz)
        if (g < gMin) gMin = g
        if (g > gMax) gMax = g
      }
    }
    if (gMax - gMin > NEAR_ROW.maxStep) return { why: 'ground' }
    const baseY = gMin - NEAR_ROW.sink
    // The posts' side: every face under their ring's ray (over the rail, at the near face) in the ground's value range.
    if (side === NEAR_ROW.signSide) {
      const lat = side * NEAR_ROW.postLateral
      const postFoot = world.groundAt(fr.p.y, lat, fr.p.x + fr.nx * lat, fr.p.z + fr.nz * lat) - fr.p.y
      if (!draftSkirtFits(d.parts, skirtAt(front, postFoot) + fr.p.y - baseY)) return { why: 'sign' }
    }
    if (world.occupied?.(box, NEAR_ROW.air, baseY, baseY + height)) return { why: 'occupied' }
    const solid = solidsRefusal(side, sCenter, x, z, yaw, d.depth, d.length, baseY, height, front, d.parts)
    if (solid) return solid
    const piece: NearRowPiece = {
      index: pieces.length,
      kind: d.kind,
      side,
      tier,
      zone: zoneOf(t),
      t,
      s: wrap01(sCenter / L) * L,
      front,
      depth: d.depth,
      length: d.length,
      height,
      x,
      z,
      yaw,
      baseY,
      groundMin: gMin,
      groundMax: gMax,
      sizeKey: d.sizeKey,
      parts: d.parts,
    }
    return { piece }
  }
  /** cityFabricLayout.zoneAt (the nearest marker), on the cached fractions. */
  const zoneOf = (t: number) => {
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < N; i++) {
      let dd = Math.abs(t - markerT[i])
      dd = Math.min(dd, 1 - dd)
      if (dd < bestD) {
        bestD = dd
        best = i
      }
    }
    return best
  }

  /** The kinds the rhythm rule still allows after `recent` (the side's last pieces). */
  const allowed = (all: readonly NearRowKind[], recent: readonly NearRowPiece[]): readonly NearRowKind[] => {
    const w = NEAR_ROW.window - 1
    if (recent.length < w) return all
    const seen = new Set<NearRowKind>()
    for (let i = recent.length - w; i < recent.length; i++) seen.add(recent[i].kind)
    if (seen.size >= NEAR_ROW.minKinds) return all
    const fresh = all.filter((k) => !seen.has(k))
    return fresh.length ? fresh : all
  }
  const repeats = (recent: readonly NearRowPiece[], key: string) => {
    const n = NEAR_ROW.maxRepeat
    if (recent.length < n) return false
    for (let i = recent.length - n; i < recent.length; i++) if (recent[i].sizeKey !== key) return false
    return true
  }
  const behindDriverBoard = (side: -1 | 1, s: number): boolean => {
    const B = NEAR_ROW.driverBackdrop
    for (const i of ring.nearestStations(s)) {
      if ((STATIONS[i].doorSide === 'left' ? -1 : 1) !== side) continue
      const along = arc(s, markersS[i])
      if (along >= B.from && along <= B.to) return true
    }
    return false
  }
  const signKinds = Object.fromEntries((['urban', 'mid', 'quiet'] as const).map((tier) => [tier, KINDS_BY_TIER[tier].filter((k) => !NOT_ON_SIGN_SIDE.has(k))])) as Record<ZoneTier, NearRowKind[]>

  clock.push(performance.now())
  for (const side of [1, -1] as const) {
    const mine: NearRowPiece[] = []
    let cursor = startS
    const end = startS + L
    while (cursor < end) {
      const open = skipClosed(side, cursor)
      if (open !== cursor) {
        cursor = open
        continue
      }
      const tier = STATIONS[ring.segment(cursor)].theme.tier
      if (rand() > NEAR_ROW.density[tier]) {
        cursor += roll(...NEAR_ROW.skip[tier])
        continue
      }
      // The kind die, inside what the rhythm allows (and, behind a board,
      // among the kinds with a dark dress); then two fallbacks if the first
      // will not stand.
      const room = NEAR_ROW.outer[tier] - NEAR_ROW.inner
      // Past a platform's end on its door side: the stopped driver's board is read against this stretch.
      const backdrop = behindDriverBoard(side, cursor)
      const signDress = side === NEAR_ROW.signSide || backdrop
      const kinds = allowed(signDress ? signKinds[tier] : KINDS_BY_TIER[tier], mine)
      // Round a station (駅前) the town is denser: within STATION_TOWN of a marker the house die weighs double.
      const n2 = ring.nearestStations(cursor)
      const near = Math.abs(arc(cursor, markersS[n2[0]])) < NEAR_ROW.stationTown || Math.abs(arc(cursor, markersS[n2[1]])) < NEAR_ROW.stationTown
      const weights = WEIGHTS[tier]
      const w = (k: NearRowKind) => (weights[k] ?? 0) * (near && k === 'house' ? 2 : 1)
      let total = 0
      for (const k of kinds) total += w(k)
      let r = rand() * total
      let first = kinds[kinds.length - 1]
      for (const k of kinds) {
        r -= w(k)
        if (r <= 0) {
          first = k
          break
        }
      }
      const order = [first, ...kinds.filter((k) => k !== first).sort((a, b) => FALLBACK_RANK[a] - FALLBACK_RANK[b])].slice(0, 3)
      const site: DraftSite = { wire: side === wireSide, sign: signDress, camera: side === NEAR_ROW.cameraSide }
      let built: NearRowPiece | null = null
      let lastWhy: NearRowRefusal = 'art'
      let skip = 0
      for (const kind of order) {
        const d = draftOf(kind, tier, room, rand, site)
        if (backdrop && d.height > NEAR_ROW.driverBackdrop.top) {
          lastWhy = 'sign'
          continue
        }
        if (repeats(mine, d.sizeKey)) continue
        const res = place(side, cursor + d.length / 2, d, tier)
        if (res.piece) {
          built = res.piece
          break
        }
        lastWhy = res.why!
        if (res.skip) skip = Math.max(skip, res.skip)
        if (traceDrafts) traceDrafts.push({ s: wrap01((cursor + d.length / 2) / L) * L, side, kind, why: lastWhy, detail: res.detail })
        // Ground that refuses any piece (authored, a platform, the trench, the crossing): no smaller draft will stand.
        if (POSITIONAL.has(lastWhy)) break
      }
      if (!built) {
        refused[lastWhy]++
        misses.push({ s: wrap01(cursor / L) * L, side, why: lastWhy })
        cursor += Math.max(POSITIONAL.has(lastWhy) ? 4 : 2, skip)
        continue
      }
      let triF = 0
      let triU = 0
      for (const p of built.parts) {
        if (p.facade) triF += partTriangles(p)
        else triU += partTriangles(p)
      }
      if (triFacade + triF > NEAR_ROW.maxHouseTriangles || triFacade + triFused + triF + triU > NEAR_ROW.maxTriangles) {
        refused.cap++
        cursor += built.length
        continue
      }
      triFacade += triF
      triFused += triU
      built.index = pieces.length
      pieces.push(built)
      mine.push(built)
      cursor += built.length + roll(...NEAR_ROW.gap[tier])
    }
    clock.push(performance.now())
  }
  if (traceDrafts) for (const d of traceDrafts) byKind[`${d.kind}:${d.why}`] = (byKind[`${d.kind}:${d.why}`] ?? 0) + 1
  const lap = (i: number) => Math.round((clock[i + 1] - clock[i]) * 10) / 10
  const plan: NearRowPlan = { pieces, refused, refusedByKind: byKind, misses, triangles: { facade: triFacade, fused: triFused }, ms: { table: lap(0), sight: lap(1), masks: lap(2), right: lap(3), left: lap(4) }, cars: [], life: null }
  if (!life || (!life.life && !life.cars)) return plan

  // ── D5-1: the barrio — AFTER the walk, so the walk is today's ──────────────
  // The walk above dealt exactly today's pieces from exactly today's dice:
  // the 'near-row' stream gains and loses nothing, and the ring is not
  // re-dealt (integrator's notice, informe-integracion-tanda4 §6.2/§7). What
  // follows only changes pieces that already stand — their colours and parts,
  // each re-asked every rule its solids answer to — takes a few out of the
  // line to Kamakura's tower, and parks cars beyond the band. Its dice come
  // from 'near-row-dress' and 'near-row-cars', a fixed number per piece, drawn
  // before any rule is asked: what one piece's rules say never moves another's.
  const report: NearRowLifeReport = { dressed: 0, coloured: 0, plain: 0, lit: 0, dark: { low: 0, wedge: 0, board: 0, crossing: 0, off: 0 }, icon: 0, iconStuck: [], stalls: 0, carRefused: {}, addedTriangles: 0, ms: { icon: 0, dress: 0, cars: 0 } }
  const lifeClock = performance.now()
  plan.life = report
  const facadeBefore = triFacade
  const fusedBefore = triFused
  let iconSight: SightBuckets | null = null
  /** Do these parts, standing where `q` stands, cut the line from the cab to the icon tower? */
  const cutsIcon = (q: NearRowPiece, parts: readonly NearRowPart[], height: number) => {
    if (!iconSight) return false
    let count = 0
    for (const part of parts) count += partSolidsInto(q, part, solids, count)
    const pb: FabricObstacle = { x: q.x, z: q.z, w: q.depth, d: q.length, yaw: q.yaw }
    const bb: FabricSolid = { ...pb, y0: q.baseY, y1: q.baseY + height }
    return !!iconSight.blocked(pb, bb, solids, count)
  }
  const skirtRel = new WeakMap<NearRowPiece, number>()
  const iconAt = STATIONS.findIndex((st) => st.id === NEAR_ROW_ICON.station)
  const iconS = iconAt >= 0 ? markersS[iconAt] : -1e9
  if (life.life) {
    // The line from the cab to the icon tower: a piece that cuts it gives way
    // to a low block wall or hedge of its own length, or leaves — whichever
    // first clears the line and keeps the row's rhythm (no die moves).
    iconSight = new SightBuckets(nearRowIconLines(track, world, tab))
    const cuts = (q: NearRowPiece) => cutsIcon(q, q.parts, q.height)
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i]
      // Only what stands between the first eye and the station can cut a line from it.
      const along = arc(p.s, iconS)
      if (along < -NEAR_ROW_ICON.arrivals[0] - 20 || along > 40) continue
      if (!cuts(p)) continue
      report.icon++
      refused.sight++
      misses.push({ s: p.s, side: p.side, why: 'sight' })
      const sign = p.side === NEAR_ROW.signSide
      const P = NEAR_ROW_PALETTE
      const lowWall = (): NearRowPiece => {
        const colour = sign ? P.blockDark[0] : P.block[i % P.block.length]
        return { ...p, kind: 'wall', sizeKey: `wall:${Math.round(p.length)}`, height: 1.6, parts: [{ shape: 'box', out0: 0, out1: 0.2, along0: -p.length / 2, along1: p.length / 2, y0: 0, y1: 1.6, colour, top: sign ? shade(colour, 1.1) : P.coping, foot: sign ? undefined : true, open: 'ends' }] }
      }
      const lowHedge = (): NearRowPiece => {
        const colour = sign ? P.hedgeSign : P.hedge[i % P.hedge.length]
        const d = Math.min(1, p.depth)
        return { ...p, kind: 'hedge', sizeKey: `hedge:${Math.round(p.length)}`, height: 1.5, parts: [{ shape: 'box', out0: 0, out1: d, along0: -p.length / 2 + 0.05, along1: p.length / 2 - 0.05, y0: 0, y1: 1.5, colour, top: sign ? colour : shade(colour, 1.35), season: 'pine' }] }
      }
      const lowShed = (): NearRowPiece => iconLowShed(p, sign, i)
      const lowVending = (): NearRowPiece => {
        const parts: NearRowPart[] = []
        let a = -1.01
        for (let k = 0; k < 2; k++) {
          parts.push({ shape: 'box', out0: 0.06, out1: 0.82, along0: a, along1: a + 0.95, y0: 0, y1: 1.83, colour: P.vendingBody[(i + k) % 3], foot: true })
          parts.push({ shape: 'face', out0: 0.03, out1: 0.03, along0: a + 0.08, along1: a + 0.87, y0: 0.25, y1: 1.25, colour: P.vendingPanel })
          a += 1.01
        }
        return { ...p, kind: 'vending', sizeKey: 'vending:2', height: 1.83, parts }
      }
      const lowBikes = (): NearRowPiece => {
        const len = Math.max(4, Math.min(p.length, 7))
        const d = Math.min(p.depth, 2.1)
        const sheet = NEAR_ROW_DRESS_PALETTE.shelterSheet
        return {
          ...p,
          kind: 'bikes',
          sizeKey: `bikes:${Math.round(len)}`,
          height: 2.15 + 0.25 + MONO_SHEET,
          parts: [
            { shape: 'mono', out0: 0, out1: d, along0: -len / 2, along1: len / 2, y0: 2.15, y1: 2.15, rise: 0.25, colour: sheet, top: shade(sheet, 0.6) },
            { shape: 'box', out0: d - 0.12, out1: d, along0: -len / 2 + 0.2, along1: len / 2 - 0.2, y0: 0.9, y1: 2.3, colour: sign ? P.signDoor : P.steel },
            { shape: 'box', out0: 0.45, out1: Math.min(1.75, d - 0.2), along0: -len / 2 + 0.5, along1: len / 2 - 0.5, y0: 0, y1: 1.0, colour: sign ? P.signDoor : P.bikes[i % 3], top: sign ? P.signDoor : shade(P.bikes[i % 3], 1.2) },
          ],
        }
      }
      // The rhythm rule, asked of the side's pieces round this one (a window reaches 8 either way).
      const sideRun = (list: readonly NearRowPiece[]) => {
        const run: NearRowPiece[] = []
        for (let k = Math.max(0, i - 40); k < Math.min(list.length, i + 40); k++) if (list[k].side === p.side) run.push(list[k])
        return nearRowRhythmFaults(run)
      }
      let placed = false
      const tried: string[] = []
      for (const make of sign ? [lowWall, lowHedge, lowShed, lowBikes] : [lowWall, lowHedge, lowShed, lowVending, lowBikes]) {
        const q = make()
        if (cuts(q)) {
          tried.push(`${q.kind}:icon`)
          continue
        }
        tab.frameInto(q.s, fr)
        if (!skirtHolds(q, q.parts)) {
          tried.push(`${q.kind}:skirt`)
          continue
        }
        const solid = solidsRefusal(q.side, q.s, q.x, q.z, q.yaw, q.depth, q.length, q.baseY, q.height, q.front, q.parts)
        if (solid) {
          tried.push(`${q.kind}:${solid.why}`)
          continue
        }
        const trial = pieces.slice()
        trial[i] = q
        const f = sideRun(trial)
        if (f.kinds || f.repeats) {
          tried.push(`${q.kind}:rhythm`)
          continue
        }
        pieces[i] = q
        placed = true
        break
      }
      if (placed) continue
      const trial = pieces.slice(0, i).concat(pieces.slice(i + 1))
      const f = sideRun(trial)
      if (f.kinds || f.repeats) {
        report.iconStuck.push(`${p.kind}@${Math.round(p.s)}: ${tried.join(' ')} remove:rhythm`)
        continue
      }
      pieces.splice(i, 1)
      i--
    }
    pieces.forEach((q, i) => (q.index = i))
    triFacade = 0
    triFused = 0
    for (const q of pieces) for (const part of q.parts) part.facade ? (triFacade += partTriangles(part)) : (triFused += partTriangles(part))
    report.ms.icon = Math.round((performance.now() - lifeClock) * 10) / 10
    const stops = STATIONS.map((st, i) => {
      const f = tab.frame(markersS[i])
      return { x: f.p.x + f.tx * STOPPED_EYE.z, z: f.p.z + f.tz * STOPPED_EYE.z, tx: f.tx, tz: f.tz, door: (st.doorSide === 'left' ? -1 : 1) as -1 | 1 }
    })
    const boardFrames = boards.map((b) => ({ ...tab.frame(b.s), side: b.side }))
    const crossingS = world.crossingT * L
    // Per side: the last house dressed, and the rhythm keys of the last two pieces (the terna's window is three).
    const lastHouse = new Map<number, { cladding: number; value: number }>()
    const lastKeys = new Map<number, [string | null, string | null]>()
    const DRESSED: ReadonlySet<NearRowKind> = new Set<NearRowKind>(['house', 'shed', 'bikes', 'kura', 'barn'])
    for (const p of pieces) {
      // Every piece draws its dice (the stream never depends on what it is); the kinds the dress leaves as they
      // are (walls, hedges, gardens, carports, vending) stop there — their version WAS the walk's own.
      const dice: number[] = []
      for (let k = 0; k < DRESS_DICE; k++) dice.push(life.dress())
      const [k1, k2] = lastKeys.get(p.side) ?? [null, null]
      if (!DRESSED.has(p.kind)) {
        p.dressKey = p.sizeKey
        report.plain++
        lastKeys.set(p.side, [p.sizeKey, k1])
        continue
      }
      const old = isOldZone(p.zone)
      const variants = dressVariants(p, dice, old, { prev: lastHouse.get(p.side) ?? null, avoid: k1 !== null && k1 === k2 ? k1 : null })
      let done = false
      let oldF = 0
      let oldU = 0
      for (const part of p.parts) part.facade ? (oldF += partTriangles(part)) : (oldU += partTriangles(part))
      for (let v = 0; v < variants.length && !done; v++) {
        const cand = variants[v].make()
        if (!dressFits(p, cand)) continue
        let triF = 0
        let triU = 0
        for (const part of cand.parts) part.facade ? (triF += partTriangles(part)) : (triU += partTriangles(part))
        if (triFacade - oldF + triF > NEAR_ROW.maxHouseTriangles || triFacade + triFused - oldF - oldU + triF + triU > NEAR_ROW.maxTriangles) continue
        triFacade += triF - oldF
        triFused += triU - oldU
        if (cand.house) {
          const h = cand.house
          const why = !life.night ? 'off' : h.windowBase < NEAR_ROW_LIFE.litBase ? 'low' : litSightZone(p, stops, boardFrames, crossingS, L)
          h.lit = why === null
          if (h.lit) report.lit++
          else report.dark[why as keyof NearRowLifeReport['dark']]++
        }
        const changed = cand.parts !== p.parts
        p.parts = cand.parts
        p.height = cand.height
        p.house = cand.house
        p.dressKey = cand.dressKey
        if (!changed) report.plain++
        else if (cand.geometry) report.dressed++
        else report.coloured++
        done = true
      }
      if (!done) report.plain++
      if (p.house) lastHouse.set(p.side, { cladding: p.house.cladding, value: p.house.value })
      lastKeys.set(p.side, [p.dressKey ?? p.sizeKey, k1])
    }
  }
  report.ms.dress = Math.round((performance.now() - lifeClock) * 10) / 10 - report.ms.icon
  if (life.cars && life.parcel) {
    const carSolids = (c: NearRowPiece) => {
      tab.frameInto(c.s, fr)
      return solidsRefusal(c.side, c.s, c.x, c.z, c.yaw, c.depth, c.length, c.baseY, c.height, c.front, c.parts)?.why ?? null
    }
    const cars = parkCars(track, world, tab, life, report, { lotBoxes, roadGrid, poleGrid, ring, markersS, wireSide, solids: carSolids })
    // The strip's cap (≤ 46k) is shared with the dress: when the stalls ask more than is left, the cars the
    // driver and the platforms see the longest stay — those nearest a station first, then by a hash of the
    // stall (no die) — never the first ones in ring order, which left the last stations of the loop empty.
    const keep = nearRowCarKeep(cars, markersS, L, NEAR_ROW.maxTriangles - triFacade - triFused)
    for (const c of cars) if (!keep.has(c)) report.carRefused.cap = (report.carRefused.cap ?? 0) + 1
    cars.forEach((c) => {
      if (!keep.has(c)) return
      triFused += carTriangles(c)
      c.index = plan.cars.length
      plan.cars.push(c)
    })
  }
  report.ms.cars = Math.round((performance.now() - lifeClock) * 10) / 10 - report.ms.icon - report.ms.dress
  plan.triangles = { facade: triFacade, fused: triFused }
  report.addedTriangles = triFacade + triFused - facadeBefore - fusedBefore
  return plan

  /** Does a dressed version of piece `p` still answer every rule its new parts could break? */
  function dressFits(p: NearRowPiece, cand: DressVariant): boolean {
    if (cand.geometry === false) {
      // Colours only: the posts' skirt is the one rule a colour can break.
      return skirtHolds(p, cand.parts)
    }
    if (!skirtHolds(p, cand.parts)) return false
    if (behindDriverBoard(p.side, p.s - p.length / 2) && cand.height > NEAR_ROW.driverBackdrop.top) return false
    tab.frameInto(p.s, fr)
    // Every part inside the footprint the walk placed (the band, the overlaps and the ground were asked of it).
    for (const part of cand.parts) {
      if (part.out0 < -1e-6 || part.out1 > p.depth + 1e-6) return false
      if (part.along0 < -p.length / 2 - 1e-6 || part.along1 > p.length / 2 + 1e-6) return false
    }
    // Taller than the walk's piece: the wires, the poles' arms and what stands overhead.
    if (cand.height > p.height + 1e-6) {
      if (p.side === wireSide) {
        let tallOut = Infinity
        for (const part of cand.parts) if (partTop(part) > UTILITY_POLES.wireLow - NEAR_ROW.wireAir) tallOut = Math.min(tallOut, part.out0)
        if (p.front + tallOut < wire + UTILITY_POLES.wireReach && p.front + p.depth > wire - UTILITY_POLES.wireReach) return false
      }
      const pb: FabricObstacle = { x: p.x, z: p.z, w: p.depth, d: p.length, yaw: p.yaw }
      const halfDiag = Math.sqrt(p.depth * p.depth + p.length * p.length) / 2
      if (cand.height > UTILITY_POLES.armLow - NEAR_ROW.wireAir) {
        for (const pole of poleGrid.near(p.x, p.z, halfDiag + UTILITY_POLES.armReach)) if (boxMeetsDisc(pb, pole.x, pole.z, UTILITY_POLES.armReach + NEAR_ROW.air)) return false
      }
      if (world.occupied?.(pb, NEAR_ROW.air, p.baseY, p.baseY + cand.height)) return false
    }
    // The solids rules are asked of each solid on its own: the parts the walk already passed (the same shape in
    // the same place, or one the dress only made smaller) cannot fail them now — only what is new is asked.
    // They are asked as what they are: their own top (the bound and the outside view's flank line) and their own
    // nearest face (an addition behind the wall cannot come nearer the line than the wall did).
    const fresh = cand.parts.filter((q, i) => !(p.parts[i] && sameOrInside(q, p.parts[i])) && !p.parts.some((o) => sameOrInside(q, o)))
    if (fresh.length) {
      let top = 0
      let out = Infinity
      for (const q of fresh) {
        top = Math.max(top, partTop(q))
        out = Math.min(out, q.out0)
      }
      if (solidsRefusal(p.side, p.s, p.x, p.z, p.yaw, p.depth, p.length, p.baseY, top, p.front + Math.max(0, out), fresh)) return false
    }
    // …and the line to the icon tower, which the walk never asked (only where the icon pass looks: what stands
    // between the first eye and the station).
    const along = arc(p.s, iconS)
    if (along < -NEAR_ROW_ICON.arrivals[0] - 20 || along > 40) return true
    return !cutsIcon(p, cand.parts, cand.height)
  }

  function skirtHolds(p: NearRowPiece, parts: readonly NearRowPart[]): boolean {
    if (p.side !== NEAR_ROW.signSide) return true
    // The skirt's height over the piece's base is the piece's own (the ground under the posts at its arc): asked
    // once per piece, however many versions of it the dress tries.
    let rel = skirtRel.get(p)
    if (rel === undefined) {
      tab.frameInto(p.s, fr)
      const lat = p.side * NEAR_ROW.postLateral
      const postFoot = world.groundAt(fr.p.y, lat, fr.p.x + fr.nx * lat, fr.p.z + fr.nz * lat) - fr.p.y
      rel = skirtAt(p.front, postFoot) + fr.p.y - p.baseY
      skirtRel.set(p, rel)
    }
    return draftSkirtFits(parts, rel)
  }
}

/** What may stand by the lip of an embankment's or a cut's wall: roofed pieces and hedges. */
const LIP_KINDS: ReadonlySet<NearRowKind> = new Set<NearRowKind>(['house', 'shed', 'carport', 'bikes', 'kura', 'barn', 'hedge'])

/** Refusals that are about the ground, not the piece: the cursor moves on without trying another kind. */
const POSITIONAL = new Set<NearRowRefusal>(['art', 'authored', 'station', 'trench', 'crossing'])

/**
 * Fallback order when the drawn kind will not stand: the long low things
 * that keep the row continuous first (a hedge, a wall), then the small
 * upright ones, the big ones last.
 */
const FALLBACK_RANK: Record<NearRowKind, number> = { shed: 0, wall: 1, carport: 2, hedge: 3, garden: 4, vending: 5, bikes: 6, barn: 7, kura: 8, house: 9, car: 10 }


/**
 * The share of the quiet stretches' band run (both sides) that pieces take:
 * the acta's 30–40 % (the test on its plan, the dev report on the game's).
 */
export function quietShare(track: Pick<FabricTrack, 'getLength' | 'markerFor'>, pieces: readonly NearRowPiece[]): number {
  const L = track.getLength()
  let run = 0
  for (let i = 0; i < N; i++) {
    if (STATIONS[i].theme.tier !== 'quiet') continue
    const a = track.markerFor(i).tFraction
    const b = track.markerFor((i + 1) % N).tFraction
    run += 2 * ((((b - a) % 1) + 1) % 1) * L
  }
  let built = 0
  for (const p of pieces) if (p.tier === 'quiet') built += p.length
  return run > 0 ? built / run : 0
}

/**
 * The plan re-checked piece by piece against the acta's rules — the dev
 * build runs it on the plan it built (the test runs its own, independent
 * computations in node): every corner in the band, nothing on a platform or
 * its CCTV, nothing in a board's window, the sign side's foot in the
 * ground's range, the camera side under the starting view's line, nothing
 * between the orbit camera and the train, no sightline of the fabric's
 * targets cut. Counts of faults (all zero when the plan holds).
 */
export function nearRowAudit(
  track: FabricTrack,
  world: NearRowWorld,
  pieces: readonly NearRowPiece[],
  life: { icon?: boolean } = {},
): Record<'band' | 'station' | 'board' | 'skirt' | 'silhouette' | 'orbit' | 'sight' | 'lit-sight', number> {
  const out = { band: 0, station: 0, board: 0, skirt: 0, silhouette: 0, orbit: 0, sight: 0, 'lit-sight': 0 }
  const L = track.getLength()
  const tab = new TrackTable(track)
  const fr: TrackFrame = { t: 0, p: { x: 0, y: 0, z: 0 }, tx: 0, tz: 0, nx: 0, nz: 0 }
  const arc = (a: number, b: number) => {
    let d = (a - b) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    return d
  }
  const markersS = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
  const boards = fabricSightTargets(track, world.crossingT).filter((tg) => tg.kind === 'board')
  // With the dress on, the line to Kamakura's tower is one more sightline of NEAR_ROW_SIGHT (D5-1).
  const sight = new SightBuckets([...nearRowSightLines(track, world, tab, 0), ...(life.icon ? nearRowIconLines(track, world, tab) : [])])
  const solids: FabricSolid[] = Array.from({ length: 64 }, () => ({ x: 0, z: 0, w: 0, d: 0, yaw: 0, y0: 0, y1: 0 }))
  // The lit-sight zones, from the track's own markers and the fabric's own boards (not the plan's scratch).
  const stops = STATIONS.map((st, i) => {
    const f = tab.frame(markersS[i])
    return { x: f.p.x + f.tx * STOPPED_EYE.z, z: f.p.z + f.tz * STOPPED_EYE.z, tx: f.tx, tz: f.tz, door: (st.doorSide === 'left' ? -1 : 1) as -1 | 1 }
  })
  const boardFrames = boards.map((b) => ({ ...tab.frame(b.s), side: Math.sign(b.laterals[0]) as -1 | 1 }))
  for (const p of pieces) {
    if (p.house?.lit) {
      // A lit house: none of its windows under 1.5 over the ground, none in a 駅名標 wedge, a board's box or a crossing's cone.
      let core: NearRowPart | null = null
      for (const part of p.parts) if (part.facade && (!core || part.y1 > core.y1)) core = part
      const rows = core ? houseFacadeRows(core.y0, core.y1) : null
      if (!rows || rows.shopTop > 0 || p.baseY + rows.windowBottom - p.groundMax < NEAR_ROW_LIFE.litBase - 1e-6) out['lit-sight']++
      else if (litSightZone(p, stops, boardFrames, world.crossingT * L, L)) out['lit-sight']++
    }
    tab.frameInto(p.s, fr)
    const c = Math.cos(p.yaw)
    const sn = Math.sin(p.yaw)
    for (let k = 0; k < 4; k++) {
      const lx = ((k & 1 ? 1 : -1) * p.depth) / 2
      const lz = ((k & 2 ? 1 : -1) * p.length) / 2
      const lat = ((p.x + lx * c + lz * sn - fr.p.x) * fr.nx + (p.z - lx * sn + lz * c - fr.p.z) * fr.nz) * p.side
      if (lat < NEAR_ROW.inner - 0.05 || lat > NEAR_ROW.outer[p.tier] + 0.05) {
        out.band++
        break
      }
    }
    for (let i = 0; i < N; i++) {
      if ((STATIONS[i].doorSide === 'left' ? -1 : 1) !== p.side) continue
      const along = arc(p.s, markersS[i])
      const lo = -Math.max(PLATFORM_GEOM.len / 2, CCTV_BACK) - PLATFORM_CLEAR_END
      const hi = PLATFORM_GEOM.len / 2 + PLATFORM_CLEAR_END
      if (along + p.length / 2 > lo && along - p.length / 2 < hi) out.station++
    }
    for (const b of boards) {
      if (Math.sign(b.laterals[0]) !== p.side) continue
      const along = arc(p.s, b.s)
      if (along + p.length / 2 > -NEAR_ROW.boardShadow[0] && along - p.length / 2 < NEAR_ROW.boardShadow[1]) out.board++
    }
    if (p.side === NEAR_ROW.signSide) {
      const lat = p.side * NEAR_ROW.postLateral
      const foot = world.groundAt(fr.p.y, lat, fr.p.x + fr.nx * lat, fr.p.z + fr.nz * lat) - fr.p.y
      if (!draftSkirtFits(p.parts, skirtAt(p.front, foot) + fr.p.y - p.baseY)) out.skirt++
    }
    let count = 0
    for (const part of p.parts) count += partSolidsInto(p, part, solids, count)
    if (p.side === NEAR_ROW.cameraSide) {
      for (let i = 0; i < count; i++) {
        const b = solids[i]
        const bc = Math.cos(b.yaw)
        const bs = Math.sin(b.yaw)
        let near = Infinity
        for (let k = 0; k < 4; k++) {
          const lx = ((k & 1 ? 1 : -1) * b.w) / 2
          const lz = ((k & 2 ? 1 : -1) * b.d) / 2
          near = Math.min(near, ((b.x + lx * bc + lz * bs - fr.p.x) * fr.nx + (b.z - lx * bs + lz * bc - fr.p.z) * fr.nz) * p.side)
        }
        if (b.y1 - fr.p.y + NEAR_ROW.silhouette.air > silhouetteCeiling(near) + 1e-6) {
          out.silhouette++
          break
        }
      }
    }
    if (orbitBlocksAny(tab, p.s, solids, ORBIT_VIEWS, count)) out.orbit++
    const plan: FabricObstacle = { x: p.x, z: p.z, w: p.depth, d: p.length, yaw: p.yaw }
    const bound: FabricSolid = { ...plan, y0: p.baseY, y1: p.baseY + p.height }
    if (sight.blocked(plan, bound, solids, count)) out.sight++
  }
  return out
}

// ── D5-1: the barrio that is not a clone and lights up ──────────────────────
//
// Fifth design meeting (acta-diseno-0.2.4-ronda5.md, D5-1), behind three
// fuses (`?rowlife=off`, `?rowcars=off`, `?rownight=off`): the strip's houses
// take a cladding, a roof of their own and a few things on the wall; the
// sheds a darker lid over a smaller, mid-value body; Kamakura's row opens on
// its tower; cars stand in the asphalt lots' stalls; after dark a share of
// the houses' windows light. Every number here was asked of the rules the
// strip already answers (the walk's solids test, the posts' skirt, the
// driver's 駅名標) and of the accessibility test (ΔE2000 ≥ 15 from every
// signal colour, normal, deutan and protan).

/** What the builder hands the pass: the fuses, the two new streams and the live parcel query. */
export interface NearRowLifeInput {
  /** `GFX.rowLife`: claddings, roofs, dress, sheds, Kamakura's gap. */
  life: boolean
  /** `GFX.rowCars`. */
  cars: boolean
  /** `GFX.rowNightLit`: houses whose windows may light (only with `life`: today's houses keep their sunk storey and its low windows). */
  night: boolean
  /** worldStream('near-row-dress'), drawn DRESS_DICE times per piece. */
  dress: () => number
  /** worldStream('near-row-cars'), drawn CAR_DICE times per stall whose ground is asphalt. */
  carRand: () => number
  /**
   * The parcel the terrain paints on the ribbon at a world point, asked LIVE
   * (terrainArt.parcelAt with the ground's own mineral weight, in nearRow.ts):
   * whatever the terrain calls asphalt is where a car may park. Never a copy.
   */
  parcel?: (x: number, z: number, lateral: number, s: number) => { family: string; strength: number; key: number; edge: number }
  /** Whether any lot can stand at arc `s` (the ground's mineral weight there is above 0): a column where none can is not probed. */
  lotsPossible?: (s: number) => boolean
}

export const NEAR_ROW_LIFE = Object.freeze({
  /**
   * The houses' buried storey becomes a foundation (基礎): the box sinks only
   * as far as the facade's shopfront glass (0.7 of its ground storey) plus
   * this, so no shop band ever shows above the ground and the first windows
   * rise — the lit-sight rule wants their sills ≥ `litBase` over the ground.
   */
  shopMargin: 0.03,
  /** One-storey eaves over the base with the full dress (3.15 today): what puts their sills over `litBase`. */
  oneStoreyWall: 3.45,
  /** No lit window under this, over the highest ground beneath the house (acta: ≥ 1.5 m). */
  litBase: 1.5,
  /** Either side of the level crossing's gap, no lit window (the 踏切's cone). */
  crossingCone: 60,
  /** Cars: out to this from the centreline (acta: < 64 u), stall pitch and car size. */
  carReach: 64,
  carInner: 22,
  carLength: 4.3,
  carWidth: 1.72,
  /** A car's profile (≈ 1.5 for 4.3 long): lower it read as a slab from the cab. */
  carHeight: 1.55,
  carBelt: 0.82,
  /** Nose this far off the row's edge (the bund's half-width and a hair). */
  carNose: 0.9,
  /**
   * Share of the painted stalls a car stands in (every stall is asked: 2.6 u
   * apart, a 1.72 u car), and at most this many in one lot. Second version
   * (A5-B): the first asked every other stall at 0.45, five a lot, and only
   * over a weight of 0.7 — 125 cars on the whole ring, none in a frame of
   * Enoshima, Nishiki or Kamakura: the blind look read the painted lots as
   * «un solar muerto».
   */
  carShare: 0.42,
  carsPerLot: 14,
  /** Corner-to-corner ground step a parked car tolerates. */
  carStep: 0.35,
  /**
   * The ground's mineral weight a column needs before a car parks in it.
   * The shader decides each cell lot-or-field by its own byte against the
   * weight and paints a lot in full (terrainArt, `pLot`), but the weight is
   * interpolated between vertices: where it is low or changing, a cell can be
   * a lot at one corner and a field at the other. 0.5 holds the coast's and
   * Kamakura's lots (a flat 0.55, painted in full on the captures); a car
   * there stood on a painted, curbed asphalt lot, not «in the field».
   */
  carMineral: 0.5,
  /**
   * The lot is asked at this share of the weight: a cell whose byte sits just
   * under the weight (the one an interpolated corner could flip) holds no car.
   */
  carLotMargin: 0.85,
  /** When the cap cannot hold every car the stalls ask for: bands of this length from the nearest station, nearest first (the last one holds everything farther). */
  carStationBand: 45,
  carStationBands: 4,
  /** A cell joint / bund this near a car's corner: the car would cross it. */
  carEdge: 0.75,
})

/** Dice the dress draws per piece, whatever the piece — fixed, so the stream never depends on what a rule said. */
export const DRESS_DICE = 10
/** Dice a stall draws once its ground is asphalt (share, colour, turn). */
export const CAR_DICE = 3

/**
 * The houses' facade family with the dress on — SECOND VERSION (fifth train,
 * A5-B). The first one made the walls dark (toasted brown ↔ slate) to pass
 * the accessibility test at the facade's foot shading; the blind look on the
 * integrated build read those houses as «grey-violet, dirty, underexposed at
 * noon» and preferred the published ones by 15 to 9. So the walls go back to
 * the published pair — cream 0xf2ede4 ↔ pale blue-grey 0xc8d0d8 — and every
 * value they are painted at stays light (≥ 0.92 × the mix: the scan in the
 * test holds ΔE2000 ≥ 15 from every signal colour, normal, deutan and protan,
 * from 0.9 up; a light wall of high L* passes, a mid one does not). The
 * variety between neighbours is what did not darken anything: the roof's
 * shape and its published colours, two light values per hue, and the dress.
 * The lit windows keep the cool white of a home's fluorescent ceiling light
 * (≥ 15 at every energy from 0.05 to 1; any warm white falls under it).
 */
export const NEAR_ROW_HOUSE_PALETTE_LIFE: FacadePalette = Object.freeze({
  wallA: 0xf2ede4,
  wallB: 0xc8d0d8,
  plinth: 0x585b60,
  accent: 0x585b60,
  accentAmount: 0,
  lit: [0xe8f0ff, 0xe4ecff, 0xf4f0ff, 0xdce8ff] as const,
  litChance: 0.4,
})

export interface NearRowCladding {
  name: string
  /** The span of the facade's own mix (facadeWallMix) this cladding reads in. */
  t: readonly [number, number]
  /** Value multiplier of the mixed wall. */
  value: number
  /** Only in the old families (Takayama, Nishiki, Kamakura: shitamachi and Kamakura's stretch), only urban, or never old. */
  only?: 'old' | 'urban'
  notOld?: true
}

/**
 * The claddings. A house's hue is the facade's own per-building mix (its
 * position hash, which the dress cannot choose): the cream half and the
 * blue-grey half of the published pair. Inside its half the dress chooses a
 * bright and a softer light value (by tier and piece index through a hash,
 * the neighbour's value pushed away by claddingOrder), so two houses in a
 * row differ a step in value without either going dark. No dark wood: a
 * value under 0.9 of these walls is a mid warm grey, the signal's olive to
 * a deuteranope, and the dark walls were what the blind look rejected.
 */
export const NEAR_ROW_CLADDINGS: readonly NearRowCladding[] = Object.freeze([
  { name: 'enlucido blanco', t: [0, 0.5], value: 1.1 },
  { name: 'enlucido crema', t: [0, 0.5], value: 0.94 },
  { name: 'siding perla', t: [0.5, 1], value: 1.1 },
  { name: 'siding gris azulado', t: [0.5, 1], value: 0.94 },
] as const)

/** Per-house shade with the dress on, by piece index — no die: the published cycle's gentleness (0.98–1.04), never darker. */
export const NEAR_ROW_HOUSE_SHADE_LIFE: readonly number[] = Object.freeze([1.02, 0.98, 1.0, 1.04, 0.99, 1.01])

/** The lightest and the darkest value a dressed wall is painted at (the test walks the whole range). */
export const NEAR_ROW_WALL_VALUES: readonly [number, number] = (() => {
  let lo = Infinity
  let hi = 0
  for (const c of NEAR_ROW_CLADDINGS) for (const k of NEAR_ROW_HOUSE_SHADE_LIFE) {
    lo = Math.min(lo, c.value * k)
    hi = Math.max(hi, c.value * k)
  }
  return [lo, hi]
})()

/** The value range the facade can carry in an instance colour: its 0.92–1.08 shade clamp times its 0.6–1.4 value plane. */
export const FACADE_VALUE_RANGE: readonly [number, number] = [0.92 * 0.6, 1.08 * 1.4]

/**
 * Roof colours. The walk already dealt each house a roof from the published
 * palette (NEAR_ROW_PALETTE.roof: silver and charcoal 瓦, the Sea of Japan's
 * glazed blue, a dark brown sheet) — the «tejado azul», «tejado marrón» the
 * blind look named with pleasure: the dress keeps it. Only the old families
 * (Takayama, Nishiki, Kamakura: Haruto) never wear the glazed blue; a house
 * there the walk gave blue takes one of `old` instead. No terracotta: under
 * protan it IS the red aspect, so the brown sheet is the warmest roof.
 */
/** The two glazed blues of the published palette (NEAR_ROW_PALETTE.roof[2] and [3]): the only roofs an old family gives up. */
export const NEAR_ROW_GLAZED_BLUE: readonly number[] = Object.freeze([0x2f4a6e, 0x3a5578])

export const NEAR_ROW_ROOFS = Object.freeze({
  other: NEAR_ROW_PALETTE.roof,
  /** The published palette without its two glazed blues. */
  old: NEAR_ROW_PALETTE.roof.filter((c) => !NEAR_ROW_GLAZED_BLUE.includes(c)) as readonly number[],
})

/** A dressed house's roof: the walk's own, unless an old family's house drew one of the two glazed blues (then one of `old`, by `die`). */
export function nearRowRoofColour(walk: number, old: boolean, die: number): number {
  if (!old || !NEAR_ROW_GLAZED_BLUE.includes(walk)) return walk
  return pick(NEAR_ROW_ROOFS.old, die)
}

/**
 * After dark a dressed house's wall falls in value with the lamps (B2): the
 * facade already takes every wall to NIGHT_ALBEDO (0.1) of its noon albedo
 * on uWindowDusk, but a cream wall at a tenth still read «lit as by day»
 * next to the dark fabric (the blind look, on the published night), while
 * the dark walls of the first version read as a credible night street with
 * its windows on. This is the extra factor the houses' wall uniforms
 * (uFacWallA/B) take at full lamp — a uniform write when the lamp moves,
 * never a program. Not in winter (Game hands a lamp of 0: black boxes on
 * the snow).
 */
export const NEAR_ROW_WALL_NIGHT = 0.4

/** The houses' wall multiplier at `lamp` (0…1), with the dress and its night fuse on; 1 otherwise. */
export function nearRowWallNightScalar(lamp: number, on: boolean): number {
  if (!on) return 1
  return 1 + (NEAR_ROW_WALL_NIGHT - 1) * Math.min(1, Math.max(0, lamp))
}

/** What the dress adds to the walls and the yard, sRGB (all in the accessibility test). */
export const NEAR_ROW_DRESS_PALETTE = Object.freeze({
  gutter: 0x464b52,
  gate: 0x4a3c34,
  laundry: [0xd6dcea, 0xc8d4e6, 0xe2d4ea] as const,
  shelterSheet: 0x4d535a,
  kuraWindow: 0x3a4048,
  /** Parked cars: white and silver as the streets have them, and the dark ones a white lot needs to read as cars. */
  car: [0xe6e6e2, 0xdadcdf, 0x6a6e72, 0x556a85, 0x2a2d33, 0x2f3a52, 0x8a8f96, 0xe6e2d6] as const,
})

/** The old families: shitamachi stretches and Kamakura's (Haruto: 瓦 only, toasted wood allowed). */
export function isOldZone(zone: number): boolean {
  const st = STATIONS[zone]
  return !!st && (st.theme.district === 'shitamachi' || st.id === 'kamakura')
}

/**
 * The facade's per-building mix between its two walls (facadeShader.ts
 * VERTEX_MAIN: `mix(uFacWallA, uFacWallB, facadeRand(vFacadeSeed))`, the seed
 * a hash of the metre cell the instance's centre stands in), in JS. The
 * instance matrix is float32: the centre is rounded the same way first.
 */
export function facadeWallMix(x: number, z: number): number {
  const cx = Math.floor(Math.fround(x))
  const cz = Math.floor(Math.fround(z))
  const seed = facadeHashJs((Math.imul((cx + 65536) >>> 0, 0x8da6b343) ^ Math.imul((cz + 65536) >>> 0, 0xd8163841)) >>> 0)
  return (facadeHashJs(seed) >>> 8) / 16777216
}

const srgbToLin = (v: number) => {
  v /= 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const linToSrgb = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))

/** A house wall as the facade paints it: the palette's two walls mixed at `t` (in linear, as the shader does), times `value`; sRGB hex. */
export function claddingColour(t: number, value: number, palette: FacadePalette = NEAR_ROW_HOUSE_PALETTE_LIFE): number {
  const ch = (shift: number) => {
    const a = srgbToLin((palette.wallA >> shift) & 255)
    const b = srgbToLin((palette.wallB >> shift) & 255)
    return linToSrgb((a + (b - a) * t) * value)
  }
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/**
 * The claddings a house of this tier, family and index may wear where the
 * facade's mix is `t`, best first. Without a neighbour, by index through a
 * hash (no die). With the previous house of the same side (`prev`), the one
 * whose value stands farthest from that house's comes first and the
 * neighbour's own cladding last: two houses in a row differ in value at the
 * first glance (the review read a street of one slate, pale and pale again).
 */
export function claddingOrder(t: number, tier: ZoneTier, old: boolean, index: number, prev?: { cladding: number; value: number } | null): number[] {
  const fits = claddingFits(t, tier, old)
  const h = facadeHashJs((index * 0x9e3779b1) >>> 0)
  const first = fits[h % fits.length]
  if (!prev) return [first, ...fits.filter((i) => i !== first)]
  const far = (i: number) => Math.abs(Math.log(NEAR_ROW_CLADDINGS[i].value) - Math.log(prev.value))
  return fits.slice().sort((a, b) => (a === prev.cladding ? 1 : 0) - (b === prev.cladding ? 1 : 0) || far(b) - far(a) || (a === first ? -1 : b === first ? 1 : a - b))
}

/** The cladding a house of this tier, family and index wears where the facade's mix is `t` (no neighbour asked). */
export function claddingFor(t: number, tier: ZoneTier, old: boolean, index: number): number {
  return claddingOrder(t, tier, old, index)[0]
}

function claddingFits(t: number, tier: ZoneTier, old: boolean): number[] {
  const fits: number[] = []
  NEAR_ROW_CLADDINGS.forEach((c, i) => {
    if (t < c.t[0] || t > c.t[1]) return
    if (c.only === 'old' && !old) return
    if (c.only === 'urban' && tier !== 'urban') return
    if (c.notOld && old) return
    fits.push(i)
  })
  return fits
}

/** The opened shade cycle by piece index, through the same kind of hash. */
export function houseShadeLife(index: number): number {
  return NEAR_ROW_HOUSE_SHADE_LIFE[facadeHashJs((index * 0x85ebca6b + 0x27d4eb2d) >>> 0) % NEAR_ROW_HOUSE_SHADE_LIFE.length]
}

/** A wall value as the facade's instance colour carries it (clamped to what the shader can carry). */
export function carriedValue(v: number): number {
  return Math.min(FACADE_VALUE_RANGE[1], Math.max(FACADE_VALUE_RANGE[0], v))
}

/**
 * The instance colour that makes the facade paint `value` × its mixed wall
 * and light at `energy` (D4-2's contract, read the other way): the 0.92–1.08
 * shade clamp takes what it can, the green-over-red–blue plane the rest;
 * red − blue = 1 − energy (0: dark), never under 0.01.
 */
export function nearRowHouseColourLife(value: number, energy: number): [number, number, number] {
  const v = carriedValue(value)
  const m = Math.min(1.08, Math.max(0.92, v))
  const plane = v / m
  const delta = (plane - 1) / 2
  const s = m - delta / 3
  const split = Math.max(0.01, 1 - energy) / 2
  return [s + split, s + delta, s - split]
}

/**
 * Where a house's facade box puts its storeys (facadeShader: storeys of
 * fH / round(fH / floorH), a shopfront ground storey with its glass from 0.3
 * to 0.7 of it, punched windows from 0.32 to 0.84 of every storey above it,
 * and a parapet band at the top). Heights over the piece's base; `y0` the
 * box's bottom (negative: buried).
 */
export function houseFacadeRows(y0: number, y1: number) {
  const storeys = storeysFor(y1 - y0, NEAR_ROW_FLOOR_H)
  const fh = (y1 - y0) / storeys
  const win = ARCHETYPES[1]
  return { storeys, fh, shopTop: y0 + 0.7 * fh, windowBottom: y0 + fh * (1 + win.y0), windowTop: y0 + fh * (1 + win.y1) }
}

/** The foundation depth that buries the shopfront of a wall of `visible` storeys topping out at `wall` (NEAR_ROW_LIFE.shopMargin under it). */
export function foundationDepth(wall: number, visible: number): number {
  const n = visible + 1
  return (0.7 * wall / n + NEAR_ROW_LIFE.shopMargin) / (1 - 0.7 / n)
}

/** A dressed version of a piece, and whether it moved geometry (the colour-only one did not). */
interface DressVariant {
  parts: NearRowPart[]
  height: number
  geometry: boolean
  dressKey: string
  house?: NearRowHouseLife
}

/**
 * The versions of a piece the dress tries, best first: the full dress, then
 * its colours alone (a colour can only break the posts' skirt). `dice` are
 * the piece's DRESS_DICE draws, whatever it is and whichever version stands.
 */
function dressVariants(p: NearRowPiece, dice: readonly number[], old: boolean, near: DressNeighbours): DressTry[] {
  if (p.kind === 'house') return houseVariants(p, dice, old, near)
  const one = otherVariant(p, dice)
  return [{ key: one.dressKey, make: () => one }]
}

/** A version of a piece the dress may try: its rhythm key known before it is built. */
interface DressTry {
  key: string
  make: () => DressVariant
}

/** What the dress knows of the pieces before this one on its side. */
interface DressNeighbours {
  /** The last house dressed on this side (its cladding and value), if any. */
  prev: { cladding: number; value: number } | null
  /** A key the two pieces before this one share: a third would repeat the terna. */
  avoid: string | null
}

/** A piece that is not a house: its one dressed version (colours, and shapes that stay inside its own). */
function otherVariant(p: NearRowPiece, dice: readonly number[]): DressVariant {
  const P = NEAR_ROW_PALETTE
  const D = NEAR_ROW_DRESS_PALETTE
  const sign = p.side === NEAR_ROW.signSide
  const clone = (parts: readonly NearRowPart[]) => parts.map((q) => ({ ...q }))
  // The dress reshapes the walk's own parts: a piece of another shape (any pass before it may hand one over)
  // keeps its own, whole — never a half-read part (B5a: a two-part shed stopped the game at start-up).
  if (p.kind === 'shed' && (p.parts.length !== 3 || p.parts[0].shape !== 'box' || p.parts[1].shape !== 'face' || p.parts[2].shape !== 'mono')) {
    return { parts: p.parts, height: p.height, geometry: false, dressKey: p.sizeKey }
  }
  if (p.kind === 'shed') {
    // A smaller body (物置 are ~1.5–2.5 wide, under 2.1 tall) in the walk's own colours: by day the dress
    // never darkens the yard (A5-B review: a mid-grey shed under a dark lid read «oscuro a pleno sol» in the
    // foreground at Nagoya). After dark the fused pieces' lamp multiplier (nearRowNightScalar) takes it down.
    const [body, door, lid] = clone(p.parts)
    const k = 0.84
    const depth = body.out1 - body.out0
    const along = (body.along1 - body.along0) * 0.86
    const h = body.y1 * k
    const colour = body.colour
    const lidColour = lid.colour
    body.out1 = body.out0 + depth * 0.82
    body.along0 = -along / 2
    body.along1 = along / 2
    body.y1 = h
    body.colour = colour
    door.along0 = body.along0 + 0.18
    door.along1 = door.along0 + Math.min(1.2, along * 0.55)
    door.y1 = h - 0.28
    lid.out1 = body.out1 + 0.15
    lid.along0 = body.along0 - 0.16
    lid.along1 = body.along1 + 0.16
    lid.y0 = lid.y1 = h
    lid.colour = lidColour
    const parts = [body, door, lid]
    // A lower roof can meet a sightline which used to pass under the eave.
    return { parts, height: partTop(lid), geometry: true, dressKey: p.sizeKey }
  }
  if (p.kind === 'bikes') {
    const parts = clone(p.parts)
    if (!sign) {
      parts[0].colour = D.shelterSheet
      parts[0].top = shade(D.shelterSheet, 0.6)
    }
    return { parts, height: p.height, geometry: false, dressKey: p.sizeKey }
  }
  if (p.kind === 'kura') {
    // The 蔵 stood as a blind white slab, the palest thing of Takayama's arrival (Lena): its walls take a
    // dark timber wainscot (腰板) up to a band of plaster under the eaves, and two small windows in that band.
    const parts = clone(p.parts)
    const [base, body] = parts
    const h = body.y1
    const len = body.along1 - body.along0
    const band = Math.max(base.y1 + 0.4, h - 1.7)
    if (!sign) {
      parts.push({ shape: 'box', out0: body.out0 - 0.03, out1: body.out1 + 0.03, along0: body.along0 - 0.03, along1: body.along1 + 0.03, y0: base.y1, y1: band, colour: pick(P.barnWood, dice[0]), top: shade(pick(P.barnWood, dice[0]), 1.3) })
      body.y0 = band
    }
    // The kura already has one small high window at its + end (along L/2 − 1.3 … L/2 − 0.6): the two new
    // ones stand on the other side of the middle, clear of it whatever the length.
    for (const c of [-0.32, -0.04]) {
      const a = c * len
      if (a + 0.38 > len / 2 - 1.3 - 0.2) continue
      parts.push({ shape: 'face', out0: body.out0 - 0.05, out1: body.out0 - 0.05, along0: a - 0.38, along1: a + 0.38, y0: h - 1.45, y1: h - 0.9, colour: D.kuraWindow })
    }
    return { parts, height: p.height, geometry: true, dressKey: p.sizeKey }
  }
  if (p.kind === 'barn') {
    // The 納屋's pale upper wall becomes weathered board: no pale slab by the line.
    const parts = clone(p.parts)
    const upper = parts[1]
    if (!sign && lumaOf(upper.colour) > 0.4) {
      upper.colour = pick(P.boardFence, dice[0])
      upper.top = upper.colour
      parts[4].top = upper.colour
    }
    return { parts, height: p.height, geometry: false, dressKey: p.sizeKey }
  }
  return { parts: p.parts, height: p.height, geometry: false, dressKey: p.sizeKey }
}

/**
 * The house's versions: cladding, roof, foundation, dress — the roof the die
 * chose, then the full dress under a lower roof or a 寄棟 (a 切妻 that cannot
 * stand no longer takes the whole dress with it), and only then the same
 * colours on today's shapes. For each cladding in claddingOrder's order.
 */
function houseVariants(p: NearRowPiece, dice: readonly number[], old: boolean, near: DressNeighbours): DressTry[] {
  const D = NEAR_ROW_DRESS_PALETTE
  const sign = p.side === NEAR_ROW.signSide
  const parts = p.parts.map((q) => ({ ...q }))
  // The core: the tallest facade part; a lean-to is the lower one in front of it.
  let core = -1
  for (let i = 0; i < parts.length; i++) if (parts[i].facade && (core < 0 || parts[i].y1 > parts[core].y1)) core = i
  if (core < 0) return []
  const coreP = parts[core]
  const hipI = parts.findIndex((q) => q.shape === 'hip')
  const hip = parts[hipI]
  const two = coreP.y1 > WALL_TOP(1) + 1
  const coreOut = coreP.out0
  const body = coreP.out1 - coreP.out0
  const length = coreP.along1 - coreP.along0
  const rEave = coreOut - hip.out0
  // The facade box's centre in the world, as nearRow.ts places it: its hue is the facade's own.
  const oc = (coreP.out0 + coreP.out1) / 2 - p.depth / 2
  const lx = -p.side * oc
  const c = Math.cos(p.yaw)
  const sn = Math.sin(p.yaw)
  const ac = (coreP.along0 + coreP.along1) / 2
  const t = facadeWallMix(p.x + lx * c + ac * sn, p.z - lx * sn + ac * c)
  const roofKind: NearRowHouseLife['roof'] = dice[0] < 1 / 3 ? 'gable' : dice[0] < 2 / 3 ? 'hip' : 'mono'
  const tries: DressTry[] = []
  for (const cladding of claddingOrder(t, p.tier, old, p.index, near.prev)) {
    const value = carriedValue(NEAR_ROW_CLADDINGS[cladding].value * houseShadeLife(p.index))
    const key = (kind: NearRowHouseLife['roof']) => `house|${cladding}|${kind}`
    const add = (kind: NearRowHouseLife['roof'], full: boolean, low = false) => {
      if (key(kind) !== near.avoid) tries.push({ key: key(kind), make: () => version(cladding, value, kind, full, low) })
    }
    add(roofKind, true)
    if (roofKind === 'gable') add('gable', true, true)
    if (roofKind !== 'hip') add('hip', true)
    add('hip', false)
  }
  return tries

  function version(cladding: number, value: number, roofKind: NearRowHouseLife['roof'], full: boolean, low: boolean): DressVariant {
  const colour = claddingColour(t, value)
  // The walk's own roof colour (the published one), the old families' glazed blue excepted.
  const roofColour = nearRowRoofColour(hip.colour, old, dice[1])
  {
    const q = parts.map((x) => ({ ...x }))
    const cp = q[core]
    const wall = full && !two ? NEAR_ROW_LIFE.oneStoreyWall : cp.y1
    const lift = wall - cp.y1
    cp.y1 = wall
    cp.y0 = -foundationDepth(wall, two ? 2 : 1)
    // Every part that sat on the wall top rises with it (only a one-storey house's roof does).
    for (let i = 0; i < q.length; i++) {
      if (i === core) continue
      const x = q[i]
      if (x.shape === 'hip' || (x.y0 >= cp.y1 - lift - 0.3 && x.shape !== 'box')) {
        x.y0 += lift
        x.y1 += lift
      }
    }
    const roof = q[hipI]
    // The lean-to's sheet wore the walk's roof colour too: it follows the roof.
    for (const x of q) if (x.shape === 'mono' && x.colour === roof.colour) x.colour = roofColour
    roof.colour = roofColour
    let kind: NearRowHouseLife['roof'] = 'hip'
    if (full && roofKind === 'gable') {
      // 切妻 with its gable end to the track: the ridge runs away from the line.
      kind = 'gable'
      roof.shape = 'gable'
      roof.ridge = 'out'
      roof.rise = Math.min((length / 2 + rEave) * (low ? 0.22 : 0.32), low ? 1.0 : 1.5)
      roof.top = colour
    } else if (full && roofKind === 'mono') {
      // 片流れ: one sheet rising away from the track, its two sides closed in the wall's colour.
      kind = 'mono'
      roof.shape = 'mono'
      roof.rise = Math.min((body + 2 * rEave) * 0.24, 1.3)
      roof.ends = colour
      roof.top = shade(roofColour, NEAR_ROW_SHADES.soffit)
    }
    // The lean-to keeps its facade wall, with its windows, as published (A5-B: moved to the fused mesh as a
    // plain box, it lost them, and after dark it went to the fused pieces' 0.12 — a flat black block beside
    // Dōtonbori's platform). Its windows are one storey up from the ground at most: never lit (`unlit`).
    for (const x of q) if (x.facade && x !== cp) x.unlit = true
    const leanTo = q.some((x) => x.unlit)
    // The house's block wall in front keeps the walk's pale render by day (A5-B review: the slate-grey wall the
    // first dress gave it read darker and heavier than the published one at Tokyo, in full sun). After dark the
    // fused pieces' lamp multiplier (nearRowNightScalar) is what takes it down, as for every wall of the strip.
    const rows = houseFacadeRows(cp.y0, cp.y1)
    if (full) {
      const bays = baysFor(length, ARCHETYPES[1].bay)
      const bw = length / bays
      // 雨樋: a gutter along the eave over the track (hip and mono), and its downpipe down the wall.
      if (kind !== 'gable') {
        const o0 = Math.max(0, coreOut - rEave)
        q.push({ shape: 'box', out0: o0, out1: o0 + 0.12, along0: -length / 2 - rEave + 0.06, along1: length / 2 + rEave - 0.06, y0: cp.y1 - 0.2, y1: cp.y1 - 0.06, colour: D.gutter, open: 'ends' })
      }
      const pipeAt = dice[2] < 0.5 ? -1 : 1
      q.push({ shape: 'face', out0: coreOut - 0.06, out1: coreOut - 0.06, along0: pipeAt * (length / 2 - 0.42) - 0.06, along1: pipeAt * (length / 2 - 0.42) + 0.06, y0: 0.05, y1: cp.y1 - 0.2, colour: sign ? NEAR_ROW_PALETTE.signDoor : D.gutter })
      // A balcony on the upper floor of a two-storey house that has none (its rail at the storey line, its floor seen from below).
      let balcony = q.find((x) => x.floor)
      if (two && !balcony && !leanTo && dice[8] < 0.55) {
        const deep = Math.min(0.85, coreOut - 0.05)
        if (deep >= 0.5) {
          const span = Math.max(2.4, length * (0.45 + 0.3 * dice[9]))
          const a0 = Math.max(-length / 2 + 0.4, -span / 2 + (dice[9] - 0.5) * (length - span))
          const y0 = 2 * rows.fh + cp.y0 - 0.15
          balcony = { shape: 'box', out0: coreOut - deep, out1: coreOut, along0: a0, along1: Math.min(length / 2 - 0.4, a0 + span), y0, y1: y0 + 0.95, colour: pick(NEAR_ROW_PALETTE.balcony, dice[2]), top: pick(NEAR_ROW_PALETTE.balcony, dice[2]), floor: true, open: 'back' }
          q.push(balcony)
        }
      }
      // 庇: a small canopy over one first-storey window, clear of a balcony.
      if (dice[3] < 0.6) {
        const k = Math.min(bays - 1, Math.floor(dice[4] * bays))
        const mid = -length / 2 + (k + 0.5) * bw
        const half = 0.3 * bw + 0.2
        const y = rows.windowTop + 0.1
        const clear = !balcony || mid + half < balcony.along0 - 0.2 || mid - half > balcony.along1 + 0.2 || y + 0.2 < balcony.y0
        if (clear && y + 0.3 < cp.y1 - 0.3) q.push({ shape: 'mono', out0: coreOut - 0.55, out1: coreOut - 0.05, along0: mid - half, along1: mid + half, y0: y, y1: y, rise: 0.12, colour: roofColour, top: shade(roofColour, NEAR_ROW_SHADES.under) })
      }
      // 室外機 on the ground by the wall (the sign side keeps the ground's value).
      if (dice[5] < 0.45 && coreOut >= 0.5) {
        const a = -length / 2 + 0.6 + dice[6] * Math.max(0, length - 2.1)
        q.push({ shape: 'box', out0: coreOut - 0.4, out1: coreOut - 0.04, along0: a, along1: a + 0.95, y0: 0, y1: 0.72, colour: sign ? NEAR_ROW_PALETTE.signDoor : NEAR_ROW_PALETTE.unit, open: 'back' })
      }
      // 門扉: the block wall opens on a dark gate (only where there is a block wall).
      const fenceI = q.findIndex((x) => x.shape === 'box' && x.out0 === 0 && x.out1 <= 0.2 && x.open === 'ends')
      if (fenceI >= 0) {
        const f = q[fenceI]
        const g0 = -0.55 + (dice[7] - 0.5) * Math.max(0, length - 3)
        const g1 = g0 + 1.1
        if (g0 > f.along0 + 0.6 && g1 < f.along1 - 0.6) {
          const right = { ...f, along0: g1 }
          f.along1 = g0
          q.push(right)
          q.push({ shape: 'box', out0: 0.05, out1: 0.15, along0: g0, along1: g1, y0: 0, y1: Math.min(1.25, f.y1 - 0.08), colour: sign ? NEAR_ROW_PALETTE.signDoor : D.gate, open: 'back' })
        }
      }
      // Laundry on a balcony's rail (洗濯物), half the time.
      if (balcony && dice[4] < 0.5) {
        const a0 = balcony.along0 + 0.3
        const span = balcony.along1 - balcony.along0 - 0.6
        for (let k = 0; k < 2; k++) {
          const x0 = a0 + (k * span) / 2 + 0.1
          q.push({ shape: 'face', out0: coreOut - 0.45, out1: coreOut - 0.45, along0: x0, along1: x0 + span / 2 - 0.25, y0: balcony.y1 - 0.25, y1: balcony.y1 + 0.42, colour: pick(D.laundry, (dice[6] + k * 0.37) % 1) })
        }
      }
    }
    let height = 0
    for (const x of q) height = Math.max(height, partTop(x))
    const house: NearRowHouseLife = {
      cladding,
      t,
      value,
      colour,
      roof: kind,
      lit: false,
      windowBase: p.baseY + rows.windowBottom - p.groundMax,
    }
    return { parts: q, height, geometry: full, dressKey: `house|${cladding}|${kind}`, house }
  }
  }
}

/**
 * A part the walk already answered for: the same shape over the same plan, no higher, no lower than the one it
 * replaces (a facade box whose buried bottom rose stays inside the box the walk asked).
 */
function sameOrInside(q: NearRowPart, o: NearRowPart): boolean {
  if (q.shape !== o.shape || q.ridge !== o.ridge || (q.rise ?? 0) > (o.rise ?? 0) + 1e-9) return false
  if (q.shape !== 'box' && q.shape !== 'face' && (Math.abs(q.y0 - o.y0) > 1e-9 || Math.abs(q.y1 - o.y1) > 1e-9)) return false
  return q.out0 >= o.out0 - 1e-9 && q.out1 <= o.out1 + 1e-9 && q.along0 >= o.along0 - 1e-9 && q.along1 <= o.along1 + 1e-9 && q.y0 >= o.y0 - 1e-9 && q.y1 <= o.y1 + 1e-9
}

/** Is a house inside one of the lit-sight zones: the stopped driver's 駅名標 wedge, an approach board's box, the crossing's cone? */
export function litSightZone(
  p: Pick<NearRowPiece, 'x' | 'z' | 'depth' | 'length' | 's'>,
  stops: readonly { x: number; z: number; tx: number; tz: number; door: -1 | 1 }[],
  boards: readonly { p: { x: number; z: number }; tx: number; tz: number; nx: number; nz: number; side: -1 | 1 }[],
  crossingS: number,
  L: number,
): 'wedge' | 'board' | 'crossing' | null {
  const r = 0.5 * Math.hypot(p.depth, p.length)
  for (const st of stops) {
    // facadeShader's wedge: ahead of the stopped eye, on the door side, inside tan·ahead.
    const gx = st.door === -1 ? st.tz : -st.tz
    const gz = st.door === -1 ? -st.tx : st.tx
    const dx = p.x - st.x
    const dz = p.z - st.z
    const a = dx * st.tx + dz * st.tz
    const l = dx * gx + dz * gz
    if (a + r > 0 && a - r < KANBAN_BOARD_WEDGE.len && l + r > 0 && l - r < KANBAN_BOARD_WEDGE.tan * (a + r)) return 'wedge'
  }
  for (const b of boards) {
    const dx = p.x - b.p.x
    const dz = p.z - b.p.z
    const along = dx * b.tx + dz * b.tz
    const toward = (dx * b.nx + dz * b.nz) * b.side
    if (inApproachBoardBox(along, toward, r)) return 'board'
  }
  let d = (p.s - crossingS) % L
  if (d > L / 2) d -= L
  if (d < -L / 2) d += L
  if (Math.abs(d) < CROSSING_GAP_HALF + NEAR_ROW_LIFE.crossingCone) return 'crossing'
  return null
}

/**
 * The line from the cab to Kamakura's icon tower: from the eye on the centre
 * line at each of `arrivals` short of the station, to the tower's AXIS at
 * `heights` over its base. A piece that cuts one gives way.
 *
 * Second version (A5-B): ONE narrow window, not half the frontage. The first
 * fanned six arrivals × three heights × the axis and four feet (90 lines,
 * from 30 m up): it took eight houses in a row on Kamakura's approach and
 * left «una explanada vacía» where the published row stood (the blind look,
 * 7.1 against 10). The tower's upper half already stands over the row's
 * roofs from the cab; the window only keeps its shaft clear on the lines the
 * driver actually looks along as the train comes in.
 */
export const NEAR_ROW_ICON = Object.freeze({ station: 'kamakura', arrivals: [240] as readonly number[], heights: [90] as readonly number[] })

export function nearRowIconLines(track: FabricTrack, world: Pick<NearRowWorld, 'groundAt'>, tab: TrackTable = new TrackTable(track)): SightLine3[] {
  const out: SightLine3[] = []
  const i = STATIONS.findIndex((s) => s.id === NEAR_ROW_ICON.station)
  if (i < 0) return out
  const L = tab.L
  const c = iconTowerBase(track)
  const markerS = track.markerFor(i).tFraction * L
  for (const d of NEAR_ROW_ICON.arrivals) {
    const e = tab.frame(markerS - d)
    const baseY = world.groundAt(e.p.y, 420, c.x, c.z) - 1.6
    for (const h of NEAR_ROW_ICON.heights) {
      out.push({ ax: e.p.x, az: e.p.z, bx: c.x, bz: c.z, s0: markerS - d, s1: markerS, label: `icon:${NEAR_ROW_ICON.station}`, ay: e.p.y + NEAR_ROW_SIGHT.eye, by: baseY + h })
    }
  }
  return out
}

/**
 * The low 物置 the icon pass may put where a piece cut the line to the tower:
 * the walk's own three parts — body, sliding door, 片流れ lid — so the dress
 * that follows (otherVariant, which reshapes exactly those three) finds what
 * it expects. With two parts (no door) the dress read `undefined` for the
 * lid and the game did not start (review of the fifth train, B5a).
 */
export function iconLowShed(p: NearRowPiece, sign: boolean, i: number): NearRowPiece {
  const P = NEAR_ROW_PALETTE
  const colour = sign ? P.shedDark[i % P.shedDark.length] : P.shed[i % P.shed.length]
  const lid = P.roof[7]
  const len = Math.min(p.length, 2.6)
  const d = Math.min(p.depth, 1.5)
  const out0 = 0.25
  return {
    ...p,
    kind: 'shed',
    sizeKey: `shed:${len}`,
    height: 1.9 + 0.3 + MONO_SHEET,
    parts: [
      { shape: 'box', out0, out1: out0 + d - 0.4, along0: -len / 2, along1: len / 2, y0: 0, y1: 1.9, colour, foot: sign ? undefined : true },
      { shape: 'face', out0: out0 - 0.01, out1: out0 - 0.01, along0: -len / 2 + 0.2, along1: -len / 2 + 0.2 + Math.min(1.2, len * 0.55), y0: 0.1, y1: 1.6, colour: sign ? P.signDoor : shade(colour, 0.75) },
      { shape: 'mono', out0: 0, out1: Math.min(p.depth, d), along0: -len / 2 - 0.15, along1: len / 2 + 0.15, y0: 1.9, y1: 1.9, rise: 0.3, colour: lid, top: shade(lid, 0.7), season: 'roof' },
    ],
  }
}

/**
 * The dress of one piece that is not a house, as the plan applies it (its
 * first and only version), for the test: a piece of any shape the passes
 * before it can hand over must come out of it whole.
 */
export function dressOther(p: NearRowPiece, dice: readonly number[]): { parts: NearRowPart[]; height: number } {
  const v = otherVariant(p, dice)
  return { parts: v.parts, height: v.height }
}

/** A car's triangles, as the fused mesh writes them. */
function carTriangles(c: NearRowPiece): number {
  let tri = 0
  for (const part of c.parts) tri += partTriangles(part)
  return tri
}

/**
 * Which of the cars the stalls asked for fit in `room` triangles (the
 * strip's cap, ≤ 46k, is shared with the dress). Those the driver and the
 * platforms see the longest stay: bands of NEAR_ROW_LIFE.carStationBand from
 * the nearest station, nearest first, then a hash of the stall (no die) —
 * never the first ones in ring order, which left the last stations of the
 * loop empty. Pure: the same set whatever order the cars come in.
 */
export function nearRowCarKeep(cars: readonly NearRowPiece[], markersS: readonly number[], length: number, room: number): Set<NearRowPiece> {
  const arc = (a: number, b: number) => {
    let d = (a - b) % length
    if (d > length / 2) d -= length
    if (d < -length / 2) d += length
    return d
  }
  const nearestStop = (s: number) => {
    let best = Infinity
    for (const m of markersS) best = Math.min(best, Math.abs(arc(s, m)))
    return best
  }
  const rank = cars.map((c) => ({
    c,
    band: Math.min(NEAR_ROW_LIFE.carStationBands, Math.floor(nearestStop(c.s) / NEAR_ROW_LIFE.carStationBand)),
    h: facadeHashJs((Math.round(c.s * 8) * 0x9e3779b1 + (c.side > 0 ? 1 : 0)) >>> 0),
  }))
  // Ties past the hash (two cars of one stall column and side) by place, never by their index in the list.
  rank.sort((a, b) => a.band - b.band || a.h - b.h || a.c.s - b.c.s || a.c.front - b.c.front || a.c.side - b.c.side)
  const keep = new Set<NearRowPiece>()
  for (const r of rank) {
    const tri = carTriangles(r.c)
    if (tri > room) continue
    room -= tri
    keep.add(r.c)
  }
  return keep
}

/** Grids and masks the walk built, lent to the car pass. */
interface CarSite {
  lotBoxes: { near(x: number, z: number, r: number): FabricObstacle[] }
  roadGrid: { near(x: number, z: number, r: number): { x: number; z: number }[] }
  poleGrid: { near(x: number, z: number, r: number): { x: number; z: number }[] }
  ring: RingMasks
  markersS: readonly number[]
  wireSide: number
  /** The walk's own solids rules (silhouette, sightlines, orbit), asked of a car as of any piece. */
  solids: (p: NearRowPiece) => string | null
}

/** Laterals a column of stalls is probed at (one per ribbon row the cars may use: the row past the fence's, and the next). */
const CAR_PROBES: readonly number[] = [34, 54]

/**
 * Cars in the painted stalls of the asphalt lots, beyond the band and inside
 * NEAR_ROW_LIFE.carReach: the terrain is asked where its lots are (live), the
 * ground where they stand, and the cars keep off everything the strip keeps
 * off. A stall is a 2.6 u bay between two worn lines at the lot's edge; a
 * car stands in it nose to the edge, never across a joint.
 */
function parkCars(track: FabricTrack, world: NearRowWorld, tab: TrackTable, life: NearRowLifeInput, report: NearRowLifeReport, g: CarSite): NearRowPiece[] {
  const C = NEAR_ROW_LIFE
  const L = tab.L
  const parcel = life.parcel!
  const out: NearRowPiece[] = []
  const no = (why: string) => {
    report.carRefused[why] = (report.carRefused[why] ?? 0) + 1
  }
  const P = NEAR_ROW_PALETTE
  const fr = tab.frame(0)
  const fc = tab.frame(0)
  const crossingS = world.crossingT * L
  const pitch = 2.6
  /** Per lot (its key): the edge nearest the line last found, and how many cars it holds. */
  const lotEdges = new Map<number, number>()
  const perLot = new Map<number, number>()
  const arc = (a: number, b: number) => {
    let d = (a - b) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    return d
  }
  const columns = Math.ceil(L / pitch)
  /**
   * A lot is ≥ 16 u long (the ribbon's cut jitter): probing every 6th column (15.6 u) finds every one, and a find
   * opens the five columns either side of it (13 u) — the start-up budget pays for the probes, not the cars.
   */
  const STRIDE = 6
  // Whether a column's ground can hold a lot at all: the same for both sides, asked once per column.
  const possible = new Uint8Array(columns)
  for (let k = 0; k < columns; k++) possible[k] = !life.lotsPossible || life.lotsPossible(k * pitch) ? 1 : 0
  for (const side of [1, -1] as const) {
    // Which columns can hold a lot at all: a coarse pass, then the columns round each asphalt find.
    const wanted = new Uint8Array(columns)
    for (let k = 0; k < columns; k += STRIDE) {
      const s = k * pitch
      if (!possible[k]) continue
      tab.frameInto(s, fr)
      for (const probe of CAR_PROBES) {
        const q = parcel(fr.p.x + fr.nx * side * probe, fr.p.z + fr.nz * side * probe, side * probe, s)
        if (q.family !== 'asphalt') continue
        for (let j = Math.max(0, k - STRIDE + 1); j < Math.min(columns, k + STRIDE); j++) wanted[j] = 1
        break
      }
    }
    // Every stall of the column (2.6 u: a car and room for its doors), each asked once.
    for (let k = 0; k < columns; k++) {
      if (!wanted[k]) continue
      const s = k * pitch
      // The coarse pass marked the columns round a find: each one is asked again (the weight moves along).
      if (!possible[k]) continue
      tab.frameInto(s, fr)
      const at = (l: number) => parcel(fr.p.x + fr.nx * side * l, fr.p.z + fr.nz * side * l, side * l, s)
      // A lot's edge across, from a lateral inside it, outward (dir +1) or inward (−1): step 2 u until the key changes, then bisect.
      const edgeFrom = (l0: number, key: number, dir: 1 | -1) => {
        let lo = l0
        let hi = l0
        for (let n = 0; n < 24; n++) {
          hi = lo + 2 * dir
          if (at(hi).key !== key) break
          lo = hi
        }
        for (let it = 0; it < 7; it++) {
          const m = (lo + hi) / 2
          if (at(m).key === key) lo = m
          else hi = m
        }
        return (lo + hi) / 2
      }
      // The column of stalls: a probe per ribbon row; the first asphalt lot found gets its edge nearest the line (live, bisected).
      const edges: { lat: number; inward: -1 | 1; key: number }[] = []
      const seen = new Set<number>()
      for (const probe of CAR_PROBES) {
        const q = at(probe)
        if (seen.has(q.key)) continue
        seen.add(q.key)
        if (q.family !== 'asphalt' || q.strength < 0.98) continue
        // An edge already found for this lot is reused: the four corners of every car are asked again below,
        // so a lot whose edge moves along it (the first row's depth changes cell by cell) only loses that car.
        const known = lotEdges.get(q.key)
        const inner = known ?? edgeFrom(probe, q.key, -1)
        lotEdges.set(q.key, inner)
        // The stalls along the lot's edge nearest the line: the ones the cab sees.
        edges.push({ lat: inner, inward: 1, key: q.key })
        break
      }
      for (const e of edges) {
        report.stalls++
        const near = e.inward === 1 ? e.lat + C.carNose : e.lat - C.carNose - C.carLength
        const far = near + C.carLength
        if (far > C.carReach || near < C.carInner) continue
        // A stall whose ground is asphalt draws its dice — then, only if a car stands there, everything else is asked.
        const dice = Array.from({ length: CAR_DICE }, () => life.carRand())
        if (dice[0] > C.carShare) {
          no('empty')
          continue
        }
        if ((perLot.get(e.key) ?? 0) >= C.carsPerLot) {
          no('full')
          continue
        }
        // The car's four corners in the same lot, on asphalt, clear of its joints.
        let fits = true
        for (const l of [near + 0.1, far - 0.1]) {
          for (const a of [-C.carWidth / 2, C.carWidth / 2]) {
            const sa = s + a
            const fa = tab.frameInto(sa, fc)
            const q = parcel(fa.p.x + fa.nx * side * l, fa.p.z + fa.nz * side * l, side * l, sa)
            if (q.key !== e.key || q.family !== 'asphalt' || q.strength < 0.98 || q.edge < C.carEdge * 0.5) fits = false
          }
        }
        if (!fits) {
          no('lot')
          continue
        }
        const why = carRefusal(side, s, near, far)
        if (why) {
          no(why)
          continue
        }
        const yaw = tangentYaw(fr.tx, fr.tz) + (dice[2] - 0.5) * 0.08
        const mid = (near + far) / 2
        const x = fr.p.x + fr.nx * side * mid
        const z = fr.p.z + fr.nz * side * mid
        // Ground under the corners and the centre.
        let gMin = Infinity
        let gMax = -Infinity
        for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const l = mid + (u * C.carLength) / 2
          const sa = s + (v * C.carWidth) / 2
          const fa = tab.frameInto(sa, fc)
          const gy = world.groundAt(fa.p.y, side * l, fa.p.x + fa.nx * side * l, fa.p.z + fa.nz * side * l)
          gMin = Math.min(gMin, gy)
          gMax = Math.max(gMax, gy)
        }
        if (gMax - gMin > C.carStep) {
          no('ground')
          continue
        }
        const body = pick(NEAR_ROW_DRESS_PALETTE.car, dice[1])
        // Nose to the lot's edge: the cabin sits back from it.
        const noseNear = e.inward === 1
        // A bonnet in front of a cabin set back from it, glass all round under a roof in the body's colour.
        const cab0 = noseNear ? 0.36 : 0.16
        const cab1 = noseNear ? 0.84 : 0.64
        const parts: NearRowPart[] = [
          { shape: 'box', out0: 0, out1: C.carLength, along0: -C.carWidth / 2, along1: C.carWidth / 2, y0: 0.16, y1: C.carBelt, colour: body, top: shade(body, 1.05), foot: true },
          { shape: 'box', out0: C.carLength * cab0, out1: C.carLength * cab1, along0: -C.carWidth / 2 + 0.08, along1: C.carWidth / 2 - 0.08, y0: C.carBelt, y1: C.carHeight, colour: P.carGlass, top: body },
        ]
        const piece: NearRowPiece = {
          index: 0,
          kind: 'car',
          side,
          tier: STATIONS[g.ring.segment(s)].theme.tier,
          zone: 0,
          t: s / L,
          s,
          front: near,
          depth: C.carLength,
          length: C.carWidth,
          height: C.carHeight,
          x,
          z,
          yaw,
          baseY: gMin - 0.04,
          groundMin: gMin,
          groundMax: gMax,
          sizeKey: 'car',
          parts,
        }
        const solid = carSolids(piece) ?? g.solids(piece)
        if (solid) {
          no(solid)
          continue
        }
        perLot.set(e.key, (perLot.get(e.key) ?? 0) + 1)
        out.push(piece)
      }
    }
  }
  return out

  /** What keeps a car out of a stall: the strip's own rules, at the car's place. */
  function carRefusal(side: -1 | 1, s: number, near: number, far: number): string | null {
    const half = C.carWidth / 2
    if (g.ring.art(s - half, s + half)) return 'art'
    if (g.ring.trench(s - half - TRENCH_APPROACH, s + half + TRENCH_APPROACH)) return 'trench'
    if (Math.abs(arc(s, crossingS)) < half + CROSSING_GAP_HALF + NEAR_ROW.crossingApproach) return 'crossing'
    const t = s / L
    const seaward = (fr.nx * fr.p.x + fr.nz * fr.p.z) * side > 0
    // The coast's sea side is ordinary ground short of the shore (the strip's own rule): the lots the terrain
    // paints there hold cars too, as far as the strip itself would build.
    if (seaward && t >= world.coast.from && t <= world.coast.to && far > NEAR_ROW_SHORE_MIN - 20) return 'seaward'
    const [a, b] = g.ring.nearestStations(s)
    for (const i of [a, b]) {
      const along = arc(s, g.markersS[i])
      if (Math.abs(along) > 200) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      if (insidePlatformKeepOut(along, side === platformSide, near, PLATFORM_GEOM, false)) return 'station'
    }
    if (world.authored) {
      const seg = g.ring.segment(s)
      if (g.ring.authoredSegment(seg)) {
        const ta = track.markerFor(seg).tFraction
        const tb = track.markerFor((seg + 1) % N).tFraction
        const span = (((tb - ta) % 1) + 1) % 1 || 0.02
        if (world.authored(seg, span * L, wrap01(t - ta) / span, side, half + 1, half + 1, near - 0.5, far + 0.5)) return 'authored'
      }
    }
    return null
  }

  function carSolids(p: NearRowPiece): string | null {
    const box: FabricObstacle = { x: p.x, z: p.z, w: p.depth, d: p.length, yaw: p.yaw }
    const r = Math.hypot(p.depth, p.length) / 2
    for (const q of g.roadGrid.near(p.x, p.z, 5 + r)) if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (5 + r) ** 2) return 'road'
    if (world.shells?.propBlocked(p.x, p.z, r)) return 'shell'
    for (const o of g.lotBoxes.near(p.x, p.z, r + NEAR_ROW.air)) if (boxesOverlap(box, o, NEAR_ROW.air)) return 'fabric'
    for (const pole of g.poleGrid.near(p.x, p.z, r + UTILITY_POLES.shaftReach)) if (boxMeetsDisc(box, pole.x, pole.z, UTILITY_POLES.shaftReach + NEAR_ROW.air)) return 'pole'
    if (world.occupied?.(box, NEAR_ROW.air, p.baseY, p.baseY + p.height)) return 'occupied'
    return null
  }
}

/**
 * The cars' own audit (the strip's nearRowAudit asks only its pieces, and a
 * car stands past the band on purpose): `crossing`, a car within
 * PARCEL.crossingClear of a 踏切; `lot`, a car whose four corners are not
 * all on the same asphalt lot (asked of `parcel` exactly as the plan asked).
 */
export function nearRowCarAudit(track: FabricTrack, cars: readonly NearRowPiece[], parcel: NonNullable<NearRowLifeInput['parcel']> | undefined, tab: TrackTable = new TrackTable(track)): { crossing: number; lot: number } {
  const out = { crossing: 0, lot: 0 }
  const f = tab.frame(0)
  for (const c of cars) {
    for (const [cx, cz] of PARCEL_CROSSINGS) if (Math.hypot(c.x - cx, c.z - cz) < PARCEL.crossingClear) out.crossing++
    if (!parcel) {
      out.lot++
      continue
    }
    let key: number | null = null
    let ok = true
    for (const l of [c.front + 0.1, c.front + c.depth - 0.1]) {
      for (const a of [-c.length / 2, c.length / 2]) {
        tab.frameInto(c.s + a, f)
        const q = parcel(f.p.x + f.nx * c.side * l, f.p.z + f.nz * c.side * l, c.side * l, c.s + a)
        if (q.family !== 'asphalt' || (key !== null && q.key !== key)) ok = false
        key = q.key
      }
    }
    if (!ok) out.lot++
  }
  return out
}

// ── The rhythm, counted ─────────────────────────────────────────────────────

/**
 * The acta's anti-pattern rule, counted on any plan (the test on its plan,
 * the game's dev audit on the plan it built): every window of 8 consecutive
 * pieces of a side holds ≥ 3 kinds, and no kind+size runs 3 times.
 */
export function nearRowRhythmFaults(pieces: readonly NearRowPiece[]): { kinds: number; repeats: number } {
  const out = { kinds: 0, repeats: 0 }
  for (const side of [1, -1] as const) {
    const run = pieces.filter((p) => p.side === side)
    for (let i = 0; i + NEAR_ROW.window <= run.length; i++) {
      if (new Set(run.slice(i, i + NEAR_ROW.window).map((p) => p.kind)).size < NEAR_ROW.minKinds) out.kinds++
    }
    for (let i = 0; i + NEAR_ROW.maxRepeat + 1 <= run.length; i++) {
      const w = run.slice(i, i + NEAR_ROW.maxRepeat + 1)
      // A dressed house is compared by the acta's terna (class, cladding, roof): its size no longer tells it apart.
      const key = (p: NearRowPiece) => p.dressKey ?? p.sizeKey
      if (w.every((p) => key(p) === key(w[0]))) out.repeats++
    }
  }
  return out
}

/** The corridor fence's lateral on each side (the air rule is measured against it). */
export const FENCE_LATERAL = Object.freeze({ right: CORRIDOR.fence.right, left: Math.abs(CORRIDOR.fence.left) })

// ── The houses' facade ──────────────────────────────────────────────────────

/**
 * The residential wall family the strip's houses wear (their own instance of
 * the metric facade): plaster and siding tones, the ground storey framed in
 * the wall's own family (no shop plinth that reads as a store), no accent
 * strip, no signs. The lit colours are never shown (the material's night
 * energy is 0) but are kept warm and pale in case a later package lights them.
 */
export const NEAR_ROW_HOUSE_PALETTE: FacadePalette = Object.freeze({
  wallA: 0xf2ede4,
  wallB: 0xc8d0d8,
  plinth: 0x6f6b64,
  accent: 0x6f6b64,
  accentAmount: 0,
  lit: [0xffe9c4, 0xfff3dc, 0xffe9c4, 0xfff3dc] as const,
  litChance: 0.4,
})
/** Glass tint of the houses' windows: a dark, slightly cool pane. */
export const NEAR_ROW_HOUSE_GLASS = 0x46505c
/** Per-house shades (the facade clamps the mean to 0.92…1.08 on the wall), cycled by piece index — no die. */
export const NEAR_ROW_HOUSE_SHADE: readonly number[] = Object.freeze([1.08, 0.94, 1.02, 0.92, 1.05, 0.97])
/**
 * A house's instance colour under D4-2's contract: mean of red and blue =
 * the shade, red − blue = 1 − the fabric's 'other' night energy, green = the
 * shade + (row-1 plane − 1)/2. nearRow.ts passes the fabric's live numbers
 * (cityFabric.FABRIC_NIGHT_ENERGY.other and FABRIC_ROW_PLANE[1]), so the
 * houses follow D4-2 when it retunes them. The split never falls under 0.01
 * (the facade's «fabric» marker is red above blue).
 */
export function nearRowHouseColour(shadeValue: number, otherEnergy: number, rowPlane: number): [number, number, number] {
  const split = Math.max(0.01, 1 - otherEnergy) / 2
  return [shadeValue + split, shadeValue + (rowPlane - 1) / 2, shadeValue - split]
}

// ── The fused mesh's faces, written to any sink (nearRow.ts's buffers, or a counter in node) ──

/** The season pools of the fused mesh, in the order its buffers hold them. */
export type NearRowSeason = 'roof' | 'pine' | 'scrub' | 'none'
export const NEAR_ROW_SEASONS: readonly NearRowSeason[] = ['roof', 'pine', 'scrub', 'none']

/** Where emitNearRowPart writes: nearRow.ts's Fused buffers in the game, a counter in the test (the same faces). */
export interface NearRowSink {
  tri(season: NearRowSeason, a: Float64Array, b: Float64Array, c: Float64Array, ca: number, cb?: number, cc?: number): void
  quad(season: NearRowSeason, a: Float64Array, b: Float64Array, c: Float64Array, d: Float64Array, ca: number, cb?: number, cc?: number, cd?: number): void
}

/**
 * Writes one part. The piece frame maps (out, along, up) to world: `out`
 * away from the track from the near face, `along` with the direction of
 * travel, `up` from the base. Faces are wound counter-clockwise from outside.
 */
/** Eight scratch corners, reused round-robin: a face asks for at most four at once. */
const CORNERS = Array.from({ length: 8 }, () => new Float64Array(3))
let corner = 0

/**
 * The season pool each face of a part writes into: a roof's snow lies only
 * on the faces that look at the sky (its slopes, a crop row's top); its
 * soffit, its gable ends and a box's walls keep their colour all year.
 * Hedges and crops are foliage all round.
 */
export function partSeasonTriangles(part: NearRowPart): Record<NearRowSeason, number> {
  const out: Record<NearRowSeason, number> = { roof: 0, pine: 0, scrub: 0, none: 0 }
  const total = partTriangles(part)
  const s = part.season ?? 'none'
  if (s !== 'roof') {
    out[s] += total
    return out
  }
  const up = part.shape === 'box' || part.shape === 'mono' ? 2 : part.shape === 'gable' ? 4 : part.shape === 'hip' ? 6 : 0
  out.roof += up
  out.none += total - up
  return out
}

/** The piece frame emitPart writes in (module scratch: no closure per part). */
const FRAME = { ox: 0, oz: 0, outX: 0, outZ: 0, sy: 0, cy: 0, baseY: 0 }
const HINT = new Float64Array(3)
let SINK: NearRowSink

/** A corner of the piece frame (out, along, up) in world space, from the scratch ring. */
function P(o: number, a: number, y: number) {
  const v = CORNERS[corner++ & 7]
  v[0] = FRAME.ox + FRAME.outX * o + FRAME.sy * a
  v[1] = FRAME.baseY + y
  v[2] = FRAME.oz + FRAME.outZ * o + FRAME.cy * a
  return v
}
/** The direction a face looks, in the piece frame (out, along, up). */
function look(dOut: number, dAlong: number, dUp: number) {
  HINT[0] = FRAME.outX * dOut + FRAME.sy * dAlong
  HINT[1] = dUp
  HINT[2] = FRAME.outZ * dOut + FRAME.cy * dAlong
  return HINT
}
/** A quad wound to face its hint (the frame's handedness flips with the side of the track; a face wound by hand once came out culled from above). */
function Q(season: NearRowSeason, h: Float64Array, a: Float64Array, b: Float64Array, c: Float64Array, d: Float64Array, ca: number, cb?: number, cc?: number, cd?: number) {
  const nx = (c[1] - a[1]) * (d[2] - b[2]) - (c[2] - a[2]) * (d[1] - b[1])
  const ny = (c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2])
  const nz = (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0])
  if (nx * h[0] + ny * h[1] + nz * h[2] >= 0) SINK.quad(season, a, b, c, d, ca, cb, cc, cd)
  else SINK.quad(season, d, c, b, a, cd ?? ca, cc ?? cb ?? ca, cb ?? ca, ca)
}
function T(season: NearRowSeason, h: Float64Array, a: Float64Array, b: Float64Array, c: Float64Array, ca: number) {
  const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
  const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  if (nx * h[0] + ny * h[1] + nz * h[2] >= 0) SINK.tri(season, a, b, c, ca)
  else SINK.tri(season, c, b, a, ca)
}

export function emitNearRowPart(sink: NearRowSink, piece: NearRowPiece, part: NearRowPart) {
  SINK = sink
  // The frame is the piece's own yaw (the layout's ± hair included): along = (sin yaw, cos yaw), driver's left = (cos yaw, −sin yaw).
  const sy = Math.sin(piece.yaw)
  const cy = Math.cos(piece.yaw)
  FRAME.sy = sy
  FRAME.cy = cy
  FRAME.outX = -piece.side * cy
  FRAME.outZ = piece.side * sy
  // Near face's centre line: the footprint centre minus half the depth, outward.
  FRAME.ox = piece.x - FRAME.outX * (piece.depth / 2)
  FRAME.oz = piece.z - FRAME.outZ * (piece.depth / 2)
  FRAME.baseY = piece.baseY
  const own: NearRowSeason = part.season ?? 'none'
  // Snow only on what looks up (partSeasonTriangles counts the same faces).
  const sky: NearRowSeason = own
  const wall: NearRowSeason = own === 'roof' ? 'none' : own
  const { out0: o0, out1: o1, along0: a0, along1: a1, y0, y1 } = part
  const side = part.colour
  const top = part.top ?? part.colour
  const foot = part.foot ? shade(side, NEAR_ROW_SHADES.foot) : side
  if (part.shape === 'box') {
    // Four sides (foot darker if asked), then the top. Corners listed bottom, bottom, top, top.
    const open = part.open
    if (open !== 'sides') {
      Q(wall, look(-1, 0, 0), P(o0, a1, y0), P(o0, a0, y0), P(o0, a0, y1), P(o0, a1, y1), foot, foot, side, side)
      if (open !== 'back') Q(wall, look(1, 0, 0), P(o1, a0, y0), P(o1, a1, y0), P(o1, a1, y1), P(o1, a0, y1), foot, foot, side, side)
      if (open !== 'ends') {
        Q(wall, look(0, -1, 0), P(o0, a0, y0), P(o1, a0, y0), P(o1, a0, y1), P(o0, a0, y1), foot, foot, side, side)
        Q(wall, look(0, 1, 0), P(o1, a1, y0), P(o0, a1, y0), P(o0, a1, y1), P(o1, a1, y1), foot, foot, side, side)
      }
    }
    Q(sky, look(0, 0, 1), P(o0, a0, y1), P(o1, a0, y1), P(o1, a1, y1), P(o0, a1, y1), top)
    if (part.floor) Q(wall, look(0, 0, -1), P(o0, a1, y0), P(o1, a1, y0), P(o1, a0, y0), P(o0, a0, y0), shade(side, NEAR_ROW_SHADES.under))
    return
  }
  if (part.shape === 'face') {
    Q(wall, look(-1, 0, 0), P(o0, a1, y0), P(o0, a0, y0), P(o0, a0, y1), P(o0, a1, y1), side)
    return
  }
  if (part.shape === 'mono') {
    // A sloped sheet rising away from the track by `rise`: its top and its underside (its edge is under a pixel from every camera).
    const r = part.rise ?? 0
    const k = MONO_SHEET
    const under = part.top ?? shade(side, NEAR_ROW_SHADES.under)
    Q(sky, look(0, 0, 1), P(o0, a0, y1 + k), P(o1, a0, y1 + r + k), P(o1, a1, y1 + r + k), P(o0, a1, y1 + k), side)
    Q(wall, look(0, 0, -1), P(o0, a1, y1), P(o1, a1, y1 + r), P(o1, a0, y1 + r), P(o0, a0, y1), under)
    if (part.ends !== undefined) {
      // D5-1: a house's 片流れ closes its two sides down to the flat wall top.
      T(wall, look(0, -1, 0), P(o0, a0, y1), P(o1, a0, y1), P(o1, a0, y1 + r + k), part.ends)
      T(wall, look(0, 1, 0), P(o1, a1, y1), P(o0, a1, y1), P(o1, a1, y1 + r + k), part.ends)
    }
    return
  }
  const r = part.rise ?? 1
  const soffit = shade(side, NEAR_ROW_SHADES.soffit)
  const far = shade(side, NEAR_ROW_SHADES.farSlope)
  if (part.shape === 'hip') {
    // 寄棟: four slopes to a ridge along the line, 45° hips in plan (a pyramid when the roof is square).
    const om = (o0 + o1) / 2
    const hw = (o1 - o0) / 2
    const am = (a0 + a1) / 2
    const ra0 = Math.min(a0 + hw, am)
    const ra1 = Math.max(a1 - hw, am)
    Q(sky, look(-r, 0, hw), P(o0, a1, y1), P(o0, a0, y1), P(om, ra0, y1 + r), P(om, ra1, y1 + r), side)
    Q(sky, look(r, 0, hw), P(o1, a0, y1), P(o1, a1, y1), P(om, ra1, y1 + r), P(om, ra0, y1 + r), far)
    T(sky, look(0, -r, hw), P(o0, a0, y1), P(o1, a0, y1), P(om, ra0, y1 + r), side)
    T(sky, look(0, r, hw), P(o1, a1, y1), P(o0, a1, y1), P(om, ra1, y1 + r), far)
    Q(wall, look(0, 0, -1), P(o0, a1, y1), P(o1, a1, y1), P(o1, a0, y1), P(o0, a0, y1), soffit)
    return
  }
  // Gable: two slopes, two end triangles in the walls' own colour (`top`), and the soffit.
  const end = part.top ?? shade(side, 1.6)
  if (part.ridge !== 'out') {
    const om = (o0 + o1) / 2
    Q(sky, look(-r, 0, (o1 - o0) / 2), P(o0, a1, y1), P(o0, a0, y1), P(om, a0, y1 + r), P(om, a1, y1 + r), side)
    Q(sky, look(r, 0, (o1 - o0) / 2), P(o1, a0, y1), P(o1, a1, y1), P(om, a1, y1 + r), P(om, a0, y1 + r), far)
    T(wall, look(0, -1, 0), P(o0, a0, y1), P(o1, a0, y1), P(om, a0, y1 + r), end)
    T(wall, look(0, 1, 0), P(o1, a1, y1), P(o0, a1, y1), P(om, a1, y1 + r), end)
  } else {
    const am = (a0 + a1) / 2
    Q(sky, look(0, -r, (a1 - a0) / 2), P(o0, a0, y1), P(o1, a0, y1), P(o1, am, y1 + r), P(o0, am, y1 + r), side)
    Q(sky, look(0, r, (a1 - a0) / 2), P(o1, a1, y1), P(o0, a1, y1), P(o0, am, y1 + r), P(o1, am, y1 + r), far)
    T(wall, look(-1, 0, 0), P(o0, a1, y1), P(o0, a0, y1), P(o0, am, y1 + r), end)
    T(wall, look(1, 0, 0), P(o1, a0, y1), P(o1, a1, y1), P(o1, am, y1 + r), end)
  }
  Q(wall, look(0, 0, -1), P(o0, a1, y1), P(o1, a1, y1), P(o1, a0, y1), P(o0, a0, y1), soffit)
}

/**
 * The triangles emitNearRowPart really writes for a part, by season pool:
 * the same function the builder runs, into a counter (B5b — the budget test
 * used to sum the plan's own forecast, partTriangles, and called it «from
 * the meshes»; this is what the fused mesh is handed, counted in node).
 */
export function emittedTriangles(piece: NearRowPiece, part: NearRowPart): Record<NearRowSeason, number> {
  const out: Record<NearRowSeason, number> = { roof: 0, pine: 0, scrub: 0, none: 0 }
  const counter: NearRowSink = {
    tri: (season) => void out[season]++,
    quad: (season) => void (out[season] += 2),
  }
  emitNearRowPart(counter, piece, part)
  return out
}

/**
 * The houses' unit box without its floor, as an index list: the box's six
 * face groups (BoxGeometry order: +x, −x, +y, −y, +z, −z) less the fourth,
 * its bottom. nearRow.ts builds the instanced geometry with this; the test
 * counts the same list.
 */
export function floorlessIndex(groups: readonly { start: number; count: number }[], index: { getX(i: number): number }): number[] {
  const out: number[] = []
  groups.forEach((g, i) => {
    if (i === 3) return
    for (let k = g.start; k < g.start + g.count; k++) out.push(index.getX(k))
  })
  return out
}

// ── The budget (rule 8: the builder calls it, the test exercises it) ─────────

export const NEAR_ROW_BUDGET = Object.freeze({
  /** Draws the strip may add in any pose: the houses and the fused mesh. */
  draws: 2,
  /** Ring triangles (acta D5-1: ≤ 46k, the cars included; houses ≤ 15k). */
  triangles: NEAR_ROW.maxTriangles,
  houseTriangles: NEAR_ROW.maxHouseTriangles,
  shadowCasters: 0,
  textures: 0,
  /**
   * Materials with emission: one, the houses' facade, for their windows only
   * (acta D5-1 lifts «ninguna pieza emite luz» for them, signed by the seven).
   * Sheds, cars, machines and walls keep no light of their own.
   */
  emissiveMaterials: 1,
})

export interface NearRowReport {
  pieces: number
  meshes: number
  triangles: number
  houseTriangles: number
  shadowCasters: number
  textures: number
  emissiveMaterials: number
}

/**
 * The report as built: meshes, shadow casters, textures, emitters AND the
 * triangles, all measured on the meshes the builder made (index.count / 3 of
 * each, times its instances; the cars are in the fused one). The plan's own
 * count is only a forecast: the contract reads what is drawn (Marco, D5-1;
 * the hole fabricContract.ts:220 has must not be born here).
 */
export function nearRowReportOf(
  plan: NearRowPlan,
  built: { meshes: number; shadowCasters: number; textures: number; emissiveMaterials: number; triangles: number; houseTriangles: number },
): NearRowReport {
  return {
    pieces: plan.pieces.length + plan.cars.length,
    meshes: built.meshes,
    triangles: built.triangles,
    houseTriangles: built.houseTriangles,
    shadowCasters: built.shadowCasters,
    textures: built.textures,
    emissiveMaterials: built.emissiveMaterials,
  }
}

export function assertNearRowBudget(report: NearRowReport) {
  const b = NEAR_ROW_BUDGET
  if (report.meshes > b.draws) throw new Error(`NearRow: ${report.meshes} mallas > ${b.draws} draws`)
  if (report.triangles > b.triangles) throw new Error(`NearRow: ${report.triangles} triángulos en el anillo > ${b.triangles}`)
  if (report.houseTriangles > b.houseTriangles) throw new Error(`NearRow: ${report.houseTriangles} triángulos de casas > ${b.houseTriangles}`)
  if (report.shadowCasters > b.shadowCasters) throw new Error(`NearRow: ${report.shadowCasters} mallas proyectan sombra`)
  if (report.textures > b.textures) throw new Error(`NearRow: ${report.textures} texturas`)
  if (report.emissiveMaterials > b.emissiveMaterials) throw new Error(`NearRow: ${report.emissiveMaterials} materiales emiten`)
}

/** Dev throws, production reports and keeps going (AGENTS rule 8). */
export function enforceNearRowBudget(report: NearRowReport, crashOnViolation: boolean, reportViolation: (message: string) => void = console.error) {
  try {
    assertNearRowBudget(report)
  } catch (err) {
    if (crashOnViolation) throw err
    reportViolation(`[NearRow] PRESUPUESTO EXCEDIDO; producción continúa: ${(err as Error).message}`)
  }
}
