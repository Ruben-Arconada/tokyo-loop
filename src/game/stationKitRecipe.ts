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
  /** Cylinders and cones only: 6 or 8 sides (default 8). */
  sides?: 6 | 8
  /**
   * Cones only: the top's diameter as a fraction of the base's, 0–1. 0 (the
   * default) is a pointed cone; anything above makes a frustum, which costs
   * as much as a cylinder (it keeps a top cap). Snapped to tenths: each value
   * is one unit geometry shared by every piece that uses it.
   */
  top?: number
}

export interface KitBuilder {
  /** A box of `size` centred on `center`. */
  box(center: Vec3, size: Vec3, color: number, options?: KitPieceOptions): void
  /** A cylinder along its local Y, `size` = [diameter, height, diameter]. */
  cylinder(center: Vec3, size: Vec3, color: number, options?: KitPieceOptions): void
  /**
   * A cone (or, with `top`, a frustum) along its local Y, base down, `size` =
   * [base diameter, height, base diameter] — the same box as a cylinder, so
   * every contract check treats it like one (conservatively). What a conifer,
   * a spire or a tapering post is made of: stacked cylinders read as toys.
   */
  cone(center: Vec3, size: Vec3, color: number, options?: KitPieceOptions): void
}

/**
 * Triangles of each primitive, as three builds them (BoxGeometry 1×1×1;
 * CylinderGeometry with caps; a pointed ConeGeometry has no top cap and one
 * triangle per side on its flank, so it is HALF a cylinder; a frustum is a
 * cylinder with a smaller top). test/stationKitContract.test.ts counts
 * three's own index buffers against this table.
 */
export const PRIMITIVE_TRIANGLES = { box: 12, cylinder6: 24, cylinder8: 32, cone6: 12, cone8: 16, frustum6: 24, frustum8: 32 } as const

/** A cone's `top` as the builder uses it: clamped to 0–0.9 and snapped to tenths (one unit geometry per value). */
export function coneTop(top: number | undefined): number {
  if (!top || !(top > 0)) return 0
  return Math.min(9, Math.max(1, Math.round(top * 10))) / 10
}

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
  /**
   * The common railway layer closes both platform ends with a fence. A recipe
   * whose own vignette already does that at an end can say so here; it does
   * not have to — the core also sees a railing it drew across the end (see
   * `endFenceOwned` in the contract) and skips its own. Default: neither end.
   */
  ownsEndFence?: { arrival?: boolean; departure?: boolean }
}

/**
 * What the core gives a station whose shell is AUTHORED (ArtPass021/023):
 * the platform furniture the sixteen retired pools used to put under that
 * shell, and nothing above it. No LOD1 — past 300 u furniture is not a
 * silhouette — and never a roof (acta: nunca doble cubierta).
 */
export interface StationKitSubstrate {
  anchors?: StationKitRecipe['anchors']
  lod0: (b: KitBuilder, p: StationKitParams) => void
  ownsEndFence?: StationKitRecipe['ownsEndFence']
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
  /** 'shell': a family's carcass. 'substrate': furniture under an authored shell (stationKitSubstrate.ts). */
  kind: 'shell' | 'substrate'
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
export function planStationKit(
  modules: readonly StationKitFamilyModule[],
  substrates: Readonly<Record<string, StationKitSubstrate>> = {},
): (StationKitPlanEntry | null)[] {
  const plan: (StationKitPlanEntry | null)[] = STATIONS.map(() => null)
  for (const id of Object.keys(substrates)) {
    const index = STATIONS.findIndex((s) => s.id === id)
    if (index < 0) throw new Error(`StationKit: sustrato para una estación que no existe: ${id}`)
    const site = stationKitSite(index)
    if (site.art.shell !== 'authored') {
      throw new Error(`StationKit: ${id} no tiene carcasa autoral; el sustrato solo va bajo una ArtPass`)
    }
    const s = substrates[id]
    const recipe: StationKitRecipe = { anchors: s.anchors, lod0: s.lod0, lod1: () => {}, ownsEndFence: s.ownsEndFence }
    plan[index] = { index, site, kind: 'substrate', recipe, anchors: resolveAnchors(recipe, site) }
  }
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
      plan[index] = { index, site, kind: 'shell', recipe, anchors: resolveAnchors(recipe, site) }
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

// ————————————————————————————————————————————————————————————————
// The sixteen retired pools, as a table City sizes them from.
//
// How many instances each pool holds per legacy station. A station with a
// kit shell or a substrate holds none. City builds every retired pool with
// exactly `legacyPoolCounts(plan)` instances and does not build a pool whose
// count is 0 — so the day the last family lands, none of the sixteen exists:
// no draw, no zero-count InstancedMesh left in the graph, nothing to warm.
// Pure, so the node test can plant all thirty and prove it; City checks in
// development that what it actually placed is this table (they cannot drift).
// ————————————————————————————————————————————————————————————————

/** Which stations a pool serves: all, only 'quiet' ones (rustic ridge, lantern posts) or only the others (windbreaks). */
export type LegacyPoolTiers = 'all' | 'quiet' | 'not-quiet'

export const LEGACY_POOL_LAYOUT: Readonly<Record<string, { perStation: number; tiers: LegacyPoolTiers }>> = {
  'platform-roof': { perStation: 1, tiers: 'all' },
  'platform-fascia': { perStation: 1, tiers: 'all' },
  'platform-columns': { perStation: 5, tiers: 'all' },
  'platform-column-bands': { perStation: 5, tiers: 'all' },
  'platform-struts': { perStation: 5, tiers: 'all' },
  'platform-lamp-housings': { perStation: 5, tiers: 'all' },
  'platform-sign-frames': { perStation: 1, tiers: 'all' },
  'platform-sign-rods': { perStation: 2, tiers: 'all' },
  'platform-benches': { perStation: 1, tiers: 'all' },
  'platform-clock-poles': { perStation: 1, tiers: 'all' },
  'platform-clock-faces': { perStation: 1, tiers: 'all' },
  'platform-map-boards': { perStation: 1, tiers: 'all' },
  'platform-ridges': { perStation: 1, tiers: 'quiet' },
  'platform-lantern-posts': { perStation: 2, tiers: 'quiet' },
  'platform-windbreaks': { perStation: 2, tiers: 'not-quiet' },
  'platform-beams': { perStation: 5, tiers: 'all' },
}

/** Instances each retired pool needs for this plan: 0 = the pool is not built at all. */
export function legacyPoolCounts(plan: readonly (StationKitPlanEntry | null)[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const name of RETIRED_LEGACY_POOLS) {
    const { perStation, tiers } = LEGACY_POOL_LAYOUT[name]
    let n = 0
    STATIONS.forEach((station, i) => {
      if (plan[i]) return
      const quiet = station.theme.tier === 'quiet'
      if (tiers === 'quiet' && !quiet) return
      if (tiers === 'not-quiet' && quiet) return
      n += perStation
    })
    out[name] = n
  }
  return out
}

// ————————————————————————————————————————————————————————————————
// THE COMMON RAILWAY LAYER (EST-5, as kit geometry — acta C10).
//
// What makes a slab a Japanese platform rather than a grey floor, the same at
// every kit station, added by the core: families never call it and cannot
// forget it. It goes into the station's LOD0 solid draw (0 extra draws) and
// nothing of it reaches LOD1. `platform-slab`, the yellow safety strip and
// the 点字 tactile strip are live pools and are NOT touched: this is laid on
// and around them.
//
//   · A white edge line on the coping, turned down the platform face so the
//     driver reads the edge at grazing angles.
//   · Six boarding marks (乗車位置) at DOOR_ZS — two lines bracketing each
//     queue, which is where the passengers already stand. Behind
//     `?boarding=off` (Rubén's call, C10).
//   · A fence across each platform end, unless the shell already closes it.
//   · A second 駅名標 the STOPPED driver can read: the only board stood at
//     z = +10, 17.5 u behind the cab. Its painted face is a second quad of
//     City's board mesh (same material, same draw, hash-neutral); the kit
//     supplies its frame and post.
//
// Everything flat sits a centimetre or so ABOVE the slab, never on it: with a
// 0.3 near plane a 24-bit depth buffer separates 12 mm out to ~250 u, which
// is past where LOD0 hands over. No polygon offset — that would be a second
// material, i.e. a second draw.
// ————————————————————————————————————————————————————————————————

export const RAIL_LAYER = Object.freeze({
  /** Paint thickness over the walking surface (see the depth note above). */
  paint: 0.012,
  /** The edge line: from just proud of the platform face to the safety strip (which starts at inner + 0.1), turned down 0.15. */
  edge: { x0: PLATFORM_GEOM.inner - 0.02, x1: PLATFORM_GEOM.inner + 0.09, drop: 0.15, color: 0xeceae2 },
  /** Boarding marks: two lines per door, across the queue (x 4.75–6.3), just outside its ±1.15. */
  marks: { x0: PLATFORM_GEOM.inner + 1.3, x1: PLATFORM_GEOM.inner + 3.45, halfGap: 1.3, width: 0.2, color: 0x9ed02e },
  /** End fences: just inside the slab's end, from behind the safety strip to the back edge. */
  fence: { inset: 0.15, x0: PLATFORM_GEOM.inner + 0.4, x1: PLATFORM_GEOM.outer - 0.12, height: 1.15, color: 0x5d6368 },
})

/**
 * The stopped driver's eye, in the unsigned station frame: CAB_OFFSET ahead
 * of the marker (StationKit checks it against TrainConsist in development)
 * and Game's CAB_EYE_Y over the rail (private there; CabInterior copies it
 * too). Laterally it is on the track axis, but
 * the slab is straight and the track is not: on the ring's curves the axis
 * is up to ~0.6 u off the station's own at z = 27.5 (Tokyo measured 0.41),
 * either way, so the checks try both.
 */
export const STOPPED_EYE = Object.freeze({ z: 27.5, y: 3.15, xs: [-0.6, 0.6] as readonly number[] })

/**
 * What the stopped driver sees through the windscreen at 800 × 370 (the
 * phone the panel judges, `frame=fit`): measured on the capture, the glass
 * spans ±0.725 NDC across a 94° lens and +0.476/−0.62 NDC up/down a 53° one.
 * As tangents of the angle off straight ahead, with a little margin.
 */
export const WINDSCREEN_CONE = Object.freeze({ side: 0.76, up: 0.22, down: 0.29 })

/**
 * The second name board, for the stopped driver. The platform ahead of the
 * cab is only 7.5 u long and the glass sees at most ~37° off axis, so a board
 * parallel to the track (the z = +10 kind) would sit outside the windscreen
 * whatever its size. This one stands at the departure end, square to the
 * track, facing the arriving cab — as wide as the cone allows while staying
 * ON the platform: a 駅名標 never hangs over the gap, and at 2.0 u wide this
 * one overhung the edge by half a unit. 1.4 u, its near edge 0.1 u inside
 * the coping, still fills the cone. Same canvas as the main board (1024 × 384).
 */
export const DRIVER_BOARD = (() => {
  const width = 1.4
  const height = width / (1024 / 384)
  return Object.freeze({
    x: PLATFORM_GEOM.inner + 0.1 + width / 2,
    y: 3.35,
    z: PLATFORM_GEOM.len / 2 - 0.45,
    width,
    height,
    /** The frame behind it (towards +z), and the post under its centre. */
    frameDepth: 0.06,
    frameMargin: 0.06,
    postX: PLATFORM_GEOM.inner + 0.1 + width / 2,
  })
})()

export interface CommonLayerOptions {
  /** `?boarding=off` turns the six boarding marks off (GFX.boardingMarks). */
  boardingMarks: boolean
  /** Close the arrival (−z) / departure (+z) end with a fence. */
  fenceArrival: boolean
  fenceDeparture: boolean
}

/** Lays the common railway layer into `b`. Pure: the same pieces whatever the dice. */
export function addSlabReading(b: KitBuilder, p: StationKitParams, o: CommonLayerOptions) {
  const L = RAIL_LAYER
  const { top, len } = p.geom

  // Edge line: paint-thin over the coping, and down the platform front.
  const e = L.edge
  const edgeTop = top + L.paint
  b.box([(e.x0 + e.x1) / 2, edgeTop - (e.drop + L.paint) / 2, 0], [e.x1 - e.x0, e.drop + L.paint, len - 0.3], e.color, { rest: 'slab' })

  if (o.boardingMarks) {
    const m = L.marks
    for (const z of p.doorZs) {
      for (const s of [-1, 1]) {
        b.box([(m.x0 + m.x1) / 2, top + L.paint / 2, z + s * m.halfGap], [m.x1 - m.x0, L.paint, m.width], m.color, { rest: 'slab' })
      }
    }
  }

  const f = L.fence
  for (const [end, wanted] of [[-1, o.fenceArrival], [1, o.fenceDeparture]] as const) {
    if (!wanted) continue
    const z = end * (len / 2 - f.inset)
    const span = f.x1 - f.x0
    for (const y of [top + 0.55, top + f.height - 0.03]) b.box([(f.x0 + f.x1) / 2, y, z], [span, 0.06, 0.05], f.color)
    for (const x of [f.x0 + 0.04, (f.x0 + f.x1) / 2, f.x1 - 0.04]) {
      b.box([x, top + f.height / 2, z], [0.08, f.height, 0.08], f.color, { rest: 'slab' })
    }
  }

  // The driver's board: the frame behind the painted quad City hangs, and one post.
  const d = DRIVER_BOARD
  const frameH = d.height + 2 * d.frameMargin
  const frameZ = d.z + d.frameDepth / 2 + 0.01
  b.box([d.x, d.y, frameZ], [d.width + 2 * d.frameMargin, frameH, d.frameDepth], 0x3a3f45)
  const postTop = d.y - frameH / 2
  b.box([d.postX, (top + postTop) / 2, frameZ], [0.1, postTop - top, 0.08], f.color, { rest: 'slab' })
}
