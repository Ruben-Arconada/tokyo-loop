import { PLATFORM_GEOM } from './platformGeom.ts'
import { mulberry32, worldStream, type WorldStream } from './Rng.ts'
import { STATIONS, type ZoneTier } from '../data/stations.ts'
import { STATION_ART, STATION_FAMILIES, type StationArt, type StationFamily } from '../data/stationArt.ts'

// ————————————————————————————————————————————————————————————————
// The StationKit RECIPE API — what a family file writes against.
//
// Pure on purpose (no three, no DOM): the contract tests run every recipe of
// every family under node, with a recording builder, and check gálibo,
// overhang, the CCTV view, the door lanes, the ground and the budget before a
// single triangle exists. StationKit.ts runs the SAME recipe through a fused
// geometry builder to make the meshes. One recipe, two builders: what the test
// proved is what gets drawn.
//
// Conventions a recipe can rely on:
//   · Station-local frame, metres-ish world units. Y is height above the
//     RAIL HEAD (the slab's walking surface is `geom.top` = 1.2). Z runs along
//     the direction of travel, 0 at the station marker; the train stops with
//     its cab at z ≈ +27.5, so +Z is the departure end.
//   · X is UNSIGNED: distance from the track centreline TOWARDS THE PLATFORM.
//     A recipe never thinks about which side the doors open; the builder
//     mirrors x and the y/z rotations for right-door stations.
//   · Rotations are Euler XYZ (three's default), in that same unsigned frame.
//   · Dice only from `p.rng` — a per-station stream (see stationKitRngs).
// ————————————————————————————————————————————————————————————————

export type Vec3 = readonly [number, number, number]

export interface KitPieceOptions {
  /** Euler XYZ, radians, unsigned frame. */
  rot?: Vec3
  /** Glows at night in its own colour (lamp face, lit window). Never shaded. */
  glow?: boolean
  /** Transparent: goes to the station's second draw. Use sparingly — a skylight, a glazed room. */
  glass?: boolean
  /** Its upward faces whiten in winter (roofs, copings, sills). */
  snow?: boolean
  /**
   * What it stands on, and the contract checks it: 'slab' = its foot is on the
   * platform's walking surface; 'ground' = its foot reaches `p.ground(x)` at
   * every bottom corner (AGENTS.md rule 1). Anything that goes below the slab
   * surface, or sits low beside it, MUST declare 'ground'.
   */
  rest?: 'slab' | 'ground'
  /**
   * 'roof': part of the PLATFORM canopy (sheet, gutter, ridge cap) — measured
   * for overhang. 'column': a canopy support — what the overhang is measured
   * from. The station building's own roof is not a 'roof'.
   */
  role?: 'roof' | 'column'
  /** Cylinders only: 6 or 8 sides (default 8). */
  sides?: 6 | 8
}

export interface KitBuilder {
  /** A box of `size` centred on `center`. */
  box(center: Vec3, size: Vec3, color: number, options?: KitPieceOptions): void
  /** A cylinder along its local Y, `size` = [diameter, height, diameter]. */
  cylinder(center: Vec3, size: Vec3, color: number, options?: KitPieceOptions): void
}

/** Triangles of each primitive, as three builds them (BoxGeometry 1×1×1; CylinderGeometry with caps). */
export const PRIMITIVE_TRIANGLES = { box: 12, cylinder6: 24, cylinder8: 32 } as const

// ————————————————————————————————————————————————————————————————
// The legacy fixtures the kit KEEPS.
//
// Eight of City's twenty-four platform pools have live wiring (lamp and
// lantern emissives written every frame, the night halos read back from their
// instance positions, the safety and tactile strips, the vending glow, the
// のりば boards) and are never retired (acta §1.3, C1). A kit station decides
// WHERE its lamps, boards, LED strip and lanterns hang — they must hang from
// kit geometry — and City puts those instances there. Defaults are exactly the
// 0.2.3 positions, written with City's own expressions so nothing moves for a
// station without a shell.
// ————————————————————————————————————————————————————————————————

/** The sixteen legacy platform pools a kit shell replaces at its station (acta §1.3, C1). */
export const RETIRED_LEGACY_POOLS: readonly string[] = [
  'platform-roof',
  'platform-fascia',
  'platform-columns',
  'platform-column-bands',
  'platform-struts',
  'platform-lamp-housings',
  'platform-sign-frames',
  'platform-sign-rods',
  'platform-benches',
  'platform-clock-poles',
  'platform-clock-faces',
  'platform-map-boards',
  'platform-ridges',
  'platform-lantern-posts',
  'platform-windbreaks',
  'platform-beams',
]

/** The eight with live wiring, never retired. */
export const KEPT_LEGACY_POOLS: readonly string[] = [
  'platform-slab',
  'platform-safety-strip',
  'platform-tactile-strip',
  'platform-lamp-bodies',
  'platform-lanterns',
  'platform-led-strips',
  'platform-vending',
  'platform-hanging-signs',
]

const LEGACY_COLUMN_TOP = PLATFORM_GEOM.top + 5.0
const LEGACY_ROOF_INNER = PLATFORM_GEOM.inner - 2
const LEGACY_ROOF_OUTER = PLATFORM_GEOM.inner + (PLATFORM_GEOM.outer - PLATFORM_GEOM.inner) + 1.5
const LEGACY_ROOF_MID = (LEGACY_ROOF_INNER + LEGACY_ROOF_OUTER) / 2
const LEGACY_PLATFORM_MID = (PLATFORM_GEOM.inner + (PLATFORM_GEOM.inner + (PLATFORM_GEOM.outer - PLATFORM_GEOM.inner))) / 2

/** Lamp bodies: a sphere of this radius, centred on the anchor. */
export const LAMP_RADIUS = 0.25
/** のりば boards: a 1.5 × 0.55 plane facing ±Z, centred on the anchor. */
export const HANGING_SIGN = { width: 1.5, height: 0.55 } as const
/** The LED strip: 0.1 × 0.06 × (len − 6), along Z, centred on the anchor. */
export const LED_STRIP = { width: 0.1, height: 0.06, length: PLATFORM_GEOM.len - 6 } as const
/** Paper lanterns: a sphere of this radius, centred on the anchor. */
export const LANTERN_RADIUS = 0.19

export interface FixtureAnchors {
  /** Five lamp bodies. */
  lamps: readonly Vec3[]
  /** Two のりば boards (each is a front/back pair at the same spot). */
  hangingSigns: readonly Vec3[]
  /** The LED strip, on stations that are not 'quiet'. */
  ledStrip: Vec3
  /** Two paper lanterns, on 'quiet' stations. */
  lanterns: readonly Vec3[]
}

export const LEGACY_LAMP_ZS: readonly number[] = [-28, -14, 0, 14, 28]

export const LEGACY_FIXTURES: FixtureAnchors = Object.freeze({
  lamps: LEGACY_LAMP_ZS.map((z) => [LEGACY_PLATFORM_MID, 5.75, z] as Vec3),
  hangingSigns: [-18, 18].map((z) => [LEGACY_ROOF_MID - 1, LEGACY_COLUMN_TOP - 0.62, z] as Vec3),
  ledStrip: [LEGACY_ROOF_INNER + 0.4, LEGACY_COLUMN_TOP - 0.32, 0] as Vec3,
  lanterns: [-24, 24].map((z) => [PLATFORM_GEOM.inner + 2.2, PLATFORM_GEOM.top + 2.25, z] as Vec3),
})

/**
 * The station name board (its two painted faces stay in City, untouched: they
 * are textured, residency-managed and fingerprinted as they are). The kit
 * supplies what the retired pools used to: the frame they are mounted on and
 * the rods that hang it.
 */
export const NAME_BOARD = (() => {
  const width = 7
  const height = width / (1024 / 384)
  return Object.freeze({
    x: PLATFORM_GEOM.inner + 1.2,
    y: 4.15,
    z: 10,
    width,
    height,
    frameW: width + 0.4,
    frameH: height + 0.28,
  })
})()

/** The vending machine (kept: its glow is wired). The kit must leave it room. */
export const VENDING = Object.freeze({
  x: PLATFORM_GEOM.outer - 1.2,
  y: PLATFORM_GEOM.top + 0.95,
  z: -8,
  size: [0.9, 1.9, 1.3] as Vec3,
})

// ————————————————————————————————————————————————————————————————
// What a recipe is handed, and what it hands back.
// ————————————————————————————————————————————————————————————————

/** What is known before any die is rolled — enough to place the fixtures. */
export interface StationKitSite {
  index: number
  id: string
  art: StationArt
  tier: ZoneTier
  geom: typeof PLATFORM_GEOM
}

export interface StationKitParams extends StationKitSite {
  /** +1 doors left, −1 doors right. Informational: the builder already mirrors. */
  side: 1 | -1
  /** The district's accent (stations.ts theme). ONE accent per canopy (Haruto). */
  accent: number
  /** Door centres along the train, in Z (TrainConsist.DOOR_ZS, via the contract). */
  doorZs: readonly number[]
  /** Local height of the ground at unsigned lateral `x` (y relative to the rail head). */
  ground: (x: number) => number
  /** This station's own dice. */
  rng: () => number
  /** Where the kept fixtures will hang, after this recipe's own `anchors`. */
  anchors: FixtureAnchors
  board: typeof NAME_BOARD
  vending: typeof VENDING
}

export interface StationKitRecipe {
  /**
   * Where the kept fixtures hang. Pure and dice-free: City places those pool
   * instances before the kit itself is built. Omitted fields keep 0.2.3's.
   */
  anchors?: (legacy: FixtureAnchors, site: StationKitSite) => Partial<FixtureAnchors>
  /** The full shell: one fused solid draw (+ one glass draw if any piece is glass). ≤ 2,800 triangles. */
  lod0: (b: KitBuilder, p: StationKitParams) => void
  /** The silhouette past ~300 u: one draw, no glass, ≤ 200 triangles. */
  lod1: (b: KitBuilder, p: StationKitParams) => void
}

/** What a file in src/game/stationkit/ exports as `family`. */
export interface StationKitFamilyModule {
  readonly family: StationFamily
  /** Station id → its recipe. Only stations of THIS family with `shell: 'kit'`. */
  readonly recipes: Readonly<Record<string, StationKitRecipe>>
}

export interface StationKitPlanEntry {
  index: number
  site: StationKitSite
  recipe: StationKitRecipe
  anchors: FixtureAnchors
}

export function stationKitSite(index: number): StationKitSite {
  const station = STATIONS[index]
  return { index, id: station.id, art: STATION_ART[station.id], tier: station.theme.tier, geom: PLATFORM_GEOM }
}

/**
 * Which stations get a kit shell, from the family modules that exist.
 * Throws on a module that claims a station outside its family, an authored
 * station, or a family twice — those are authoring mistakes, and the kit must
 * never stack a second roof over an ArtPass (acta: nunca doble cubierta).
 */
export function planStationKit(modules: readonly StationKitFamilyModule[]): (StationKitPlanEntry | null)[] {
  const plan: (StationKitPlanEntry | null)[] = STATIONS.map(() => null)
  const seen = new Set<StationFamily>()
  for (const mod of modules) {
    if (!STATION_FAMILIES.includes(mod.family)) throw new Error(`StationKit: familia desconocida '${mod.family}'`)
    if (seen.has(mod.family)) throw new Error(`StationKit: la familia '${mod.family}' está registrada dos veces`)
    seen.add(mod.family)
    for (const id of Object.keys(mod.recipes)) {
      const index = STATIONS.findIndex((s) => s.id === id)
      if (index < 0) throw new Error(`StationKit: '${mod.family}' trae receta para una estación que no existe: ${id}`)
      const site = stationKitSite(index)
      if (site.art.family !== mod.family) {
        throw new Error(`StationKit: ${id} es de la familia '${site.art.family}', no de '${mod.family}'`)
      }
      if (site.art.shell !== 'kit') {
        throw new Error(`StationKit: ${id} tiene carcasa autoral; el kit solo puede darle sustrato, nunca otra cubierta`)
      }
      const recipe = mod.recipes[id]
      plan[index] = { index, site, recipe, anchors: resolveAnchors(recipe, site) }
    }
  }
  return plan
}

/** Everything a recipe is handed, from a plan entry and the three things only the caller knows. */
export function makeStationKitParams(
  entry: StationKitPlanEntry,
  ground: (x: number) => number,
  rng: () => number,
  doorZs: readonly number[],
): StationKitParams {
  const station = STATIONS[entry.index]
  return {
    ...entry.site,
    side: station.doorSide === 'left' ? 1 : -1,
    accent: station.theme.accentColor,
    doorZs,
    ground,
    rng,
    anchors: entry.anchors,
    board: NAME_BOARD,
    vending: VENDING,
  }
}

export function resolveAnchors(recipe: StationKitRecipe, site: StationKitSite): FixtureAnchors {
  const own = recipe.anchors?.(LEGACY_FIXTURES, site) ?? {}
  const anchors: FixtureAnchors = { ...LEGACY_FIXTURES, ...own }
  if (anchors.lamps.length !== LEGACY_FIXTURES.lamps.length) throw new Error(`StationKit: ${site.id} debe colgar ${LEGACY_FIXTURES.lamps.length} lámparas`)
  if (anchors.hangingSigns.length !== LEGACY_FIXTURES.hangingSigns.length) throw new Error(`StationKit: ${site.id} debe colgar ${LEGACY_FIXTURES.hangingSigns.length} tablillas`)
  if (anchors.lanterns.length !== LEGACY_FIXTURES.lanterns.length) throw new Error(`StationKit: ${site.id} debe colocar ${LEGACY_FIXTURES.lanterns.length} faroles`)
  return anchors
}

const FAMILY_STREAM: Readonly<Record<StationFamily, WorldStream>> = {
  terminal: 'stationkit-terminal',
  market: 'stationkit-market',
  urban: 'stationkit-urban',
  green: 'stationkit-green',
  bay: 'stationkit-bay',
  youth: 'stationkit-youth',
}

/**
 * One independent die per kit station. Each family stream draws ONE number
 * per kit station of the family, in ring order, whether or not that station's
 * recipe exists yet — the number seeds the station's own mulberry32. So a
 * recipe can roll as many dice as it likes without moving its neighbours, and
 * a family landing a new station never reseeds the ones already certified.
 */
export function stationKitRngs(families: readonly StationFamily[] = STATION_FAMILIES): Map<number, () => number> {
  const out = new Map<number, () => number>()
  for (const family of families) {
    const stream = worldStream(FAMILY_STREAM[family])
    STATIONS.forEach((station, index) => {
      const art = STATION_ART[station.id]
      if (art.family !== family || art.shell !== 'kit') return
      out.set(index, mulberry32(Math.floor(stream() * 0x100000000)))
    })
  }
  return out
}

// ————————————————————————————————————————————————————————————————
// SUBSTRATE: what every shell has to put back from the sixteen retired pools.
//
// The canopy is a family's identity; the furniture under it is common railway
// equipment. These helpers build that furniture in the kit's own batch, hung
// from the height the recipe says its structure is at. Using them is how a
// family passes the "kept fixtures hang from kit geometry" checks without
// thinking about them.
// ————————————————————————————————————————————————————————————————

/** Frame behind the name board, and its two rods up to `hangTo` (the underside of the kit member above it). */
export function addNameBoardMount(b: KitBuilder, p: StationKitParams, hangTo: number, frameColor: number, rodColor: number) {
  const bd = p.board
  b.box([bd.x, bd.y, bd.z], [0.15, bd.frameH, bd.frameW], frameColor)
  const top = bd.y + bd.frameH / 2
  const len = hangTo - top
  if (len <= 0.02) return
  for (const dz of [-1, 1]) {
    b.box([bd.x, top + len / 2, bd.z + dz * (bd.frameW / 2 - 0.15)], [0.07, len, 0.07], rodColor)
  }
}

/** A housing over each kept lamp body, and a rod up to `hangTo` when the housing does not already touch it. */
export function addLampHousings(b: KitBuilder, p: StationKitParams, hangTo: number, color: number) {
  for (const [x, y, z] of p.anchors.lamps) {
    const housingY = y + LAMP_RADIUS + 0.06
    b.box([x, housingY, z], [0.5, 0.12, 0.5], color)
    const rod = hangTo - (housingY + 0.06)
    if (rod > 0.02) b.box([x, housingY + 0.06 + rod / 2, z], [0.05, rod, 0.05], color)
  }
}

/** Two rods from each のりば board up to `hangTo`. */
export function addHangingSignRods(b: KitBuilder, p: StationKitParams, hangTo: number, color: number) {
  for (const [x, y, z] of p.anchors.hangingSigns) {
    const top = y + HANGING_SIGN.height / 2
    const len = hangTo - top
    if (len <= 0.02) continue
    for (const dx of [-0.6, 0.6]) b.box([x + dx, top + len / 2, z], [0.04, len, 0.04], color)
  }
}

/** A post under each kept paper lantern, standing on the slab (quiet stations only). */
export function addLanternPosts(b: KitBuilder, p: StationKitParams, color: number) {
  if (p.tier !== 'quiet') return
  for (const [x, y, z] of p.anchors.lanterns) {
    const top = y - LANTERN_RADIUS
    const h = top - p.geom.top
    b.box([x, p.geom.top + h / 2, z], [0.1, h, 0.1], color, { rest: 'slab' })
  }
}

/** A platform bench: two legs on the slab, seat and back. Runs along Z. */
export function addBench(b: KitBuilder, p: StationKitParams, x: number, z: number, seat: number, frame: number) {
  const top = p.geom.top
  for (const dz of [-0.95, 0.95]) b.box([x, top + 0.22, z + dz], [0.55, 0.44, 0.08], frame, { rest: 'slab' })
  b.box([x, top + 0.47, z], [0.6, 0.06, 2.3], seat)
  b.box([x + 0.27, top + 0.78, z], [0.06, 0.5, 2.3], seat)
}

/** An octagonal double-faced platform clock hung from `hangTo`, faces along Z (readable from the cab). */
export function addClock(b: KitBuilder, x: number, y: number, z: number, hangTo: number, face: number, rim: number) {
  b.cylinder([x, y, z], [0.8, 0.12, 0.8], face, { rot: [Math.PI / 2, 0, 0] })
  b.cylinder([x, y, z], [0.9, 0.08, 0.9], rim, { rot: [Math.PI / 2, 0, 0] })
  const top = y + 0.4
  const len = hangTo - top
  if (len > 0.02) b.box([x, top + len / 2, z], [0.05, len, 0.05], rim)
}
