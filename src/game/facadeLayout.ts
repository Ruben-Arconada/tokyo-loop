// ————————————————————————————————————————————————————————————————
// Metric facade: the numbers, kept apart from the shader so a node test can
// hold them to the plan (no three, no DOM at import time).
//
// facadeShader.ts writes every constant below into its GLSL as a literal, so
// the test and the picture cannot disagree: change a number here and both
// move. What the release plan asks of a facade (acta §2.2, lectura 1):
//
//   · storeys that can be COUNTED and are a real size — a 130 u tower shows
//     36-40, a 14 u block shows 4 (0.2.3 always drew 20 rows, whatever the box)
//   · the same mean night energy as the 0.2.3 window grids, so the certified
//     night profile does not move
// ————————————————————————————————————————————————————————————————

/** Target storey height in world units (≈ metres). Office floors run 3.3-3.6 m slab to slab. */
export const FLOOR_H = 3.4

/**
 * Storeys of a facade of height `h`: the nearest whole number of FLOOR_H,
 * so storeys are exactly equal and the top one ends at the roof line (a
 * stretched last storey would read as a mezzanine). The ground storey is the
 * shopfront, the rest carry windows.
 */
export function storeysFor(h: number, floorH = FLOOR_H): number {
  return Math.max(1, Math.floor(h / floorH + 0.5))
}

/** Window bays across a face of width `w` for a bay of nominal width `bay` — same rounding as the storeys. */
export function baysFor(w: number, bay: number): number {
  return Math.max(1, Math.floor(w / bay + 0.5))
}

/**
 * The three facade archetypes, picked per building by a hash of where it
 * stands. Window rectangle as fractions of one bay × one storey cell
 * (x0..x1 across, y0..y1 up), and the nominal bay width.
 *
 * · ribbon — horizontal glass bands with thin mullions: the 1970s-90s office
 *   block, and the one that still reads as stripes at 600 u.
 * · punched — square windows in a solid wall: apartments, older offices.
 * · fins — tall glass between vertical piers: the newer towers.
 */
export const ARCHETYPES = Object.freeze([
  Object.freeze({ name: 'ribbon', bay: 1.7, x0: 0.04, x1: 0.96, y0: 0.36, y1: 0.86 }),
  Object.freeze({ name: 'punched', bay: 3.0, x0: 0.2, x1: 0.8, y0: 0.32, y1: 0.84 }),
  Object.freeze({ name: 'fins', bay: 1.4, x0: 0.16, x1: 0.84, y0: 0.1, y1: 0.9 }),
] as const)

export type Archetype = (typeof ARCHETYPES)[number]

/** Glass share of one window cell. */
export function windowFraction(a: { x0: number; x1: number; y0: number; y1: number }): number {
  return (a.x1 - a.x0) * (a.y1 - a.y0)
}

/**
 * What the 0.2.3 grids lit, per unit of facade: every cell drew its window at
 * 64 % × 64 % of the cell (signage.ts, makeWindowGridTexture), and the
 * material multiplied the map by an emissive intensity of 1.25.
 */
export const LEGACY_WINDOW_FRACTION = 0.64 * 0.64
export const LEGACY_EMISSIVE = 1.25
/** The distant belt (Scenery.buildSkylineRing) used 1.2. */
export const LEGACY_SKYLINE_EMISSIVE = 1.2

/**
 * Night calibration: one lit window's radiance, chosen so that the facade's
 * MEAN emission equals the 0.2.3 grid it replaces. A ribbon facade has more
 * glass per cell than the old grid and so lights each window a little less;
 * a punched one has less glass and lights each window more. Same chance of a
 * window being lit, same colours, same switch-on thresholds.
 *
 * `trim` is the one hand knob (NIGHT_TRIM in facadeShader.ts): what the
 * night poses measured, not what the arithmetic predicts — tone mapping is
 * not linear, so many small bright windows and few large dim ones do not
 * display the same luma at the same energy.
 */
export function windowRadiance(a: { x0: number; x1: number; y0: number; y1: number }, legacyEmissive = LEGACY_EMISSIVE, trim = 1): number {
  return (legacyEmissive * LEGACY_WINDOW_FRACTION) / windowFraction(a) * trim
}

/**
 * The switch-on schedule. 0.2.3 baked a threshold `key = 0.08 + r·0.9` into
 * each window and lit it once `dusk > 1 − key`; the shader keeps exactly that
 * rule. This is the share of lit-able windows that are on at a given dusk,
 * which is also what a far facade fades to when its windows are smaller than
 * a pixel (`windowsOn` · `litChance` · mean colour).
 */
export function windowsOn(dusk: number): number {
  // P(0.08 + 0.9 r > 1 − dusk) = P(r > (0.92 − dusk) / 0.9)
  const r = (0.92 - dusk) / 0.9
  return Math.min(1, Math.max(0, 1 - r))
}

/** sRGB hex triplets: these are artwork, converted to linear by the shader module. */
export interface FacadePalette {
  /** Two ends of the district's wall family; each building takes a point between. Linear albedo 0.35-0.55. */
  wallA: number
  wallB: number
  /** Ground-storey frame: stone, timber, dark metal. */
  plinth: number
  /** The strip above the shopfront. */
  accent: number
  /** 0 = the strip is plinth-coloured, 1 = full accent. */
  accentAmount: number
  /** Lit-window colours, four of them (the 0.2.3 lists, padded). */
  lit: readonly [number, number, number, number]
  /** Chance that a window is one that lights at all. */
  litChance: number
}

/**
 * District wall families. The old `buildingColor` of each district is now the
 * colour of its GLASS (City.ts passes it in), and the wall is a real wall:
 * linear albedo 0.35-0.55 instead of the 0.04-0.05 of 0.2.3, which was the
 * reflectance of asphalt.
 *
 * Accent rule (Haruto, acta C9 and §2.2 «sin parque temático»): saturated only
 * in downtown and youth; business and bay keep a sober strip; shitamachi and
 * green get stone and timber, never a colour.
 */
export const FACADE_PALETTES: Readonly<Record<'business' | 'downtown' | 'shitamachi' | 'green' | 'youth' | 'bay', FacadePalette>> = Object.freeze({
  business: { wallA: 0xbbbfc3, wallB: 0xc6c3bb, plinth: 0x5c6168, accent: 0x8fa3c4, accentAmount: 0.45, lit: [0xeef3ff, 0xdce8ff, 0xfff6da, 0xeef3ff], litChance: 0.42 },
  downtown: { wallA: 0xc0b3ae, wallB: 0xc6bab0, plinth: 0x4e4650, accent: 0xe0559a, accentAmount: 1, lit: [0xfff6da, 0xffe9b0, 0xffd2f0, 0xc8f4ff], litChance: 0.5 },
  shitamachi: { wallA: 0xc2b097, wallB: 0xc8b99f, plinth: 0x6a4a33, accent: 0x8b8375, accentAmount: 1, lit: [0xffdf9e, 0xffe9b0, 0xfff6da, 0xffdf9e], litChance: 0.55 },
  green: { wallA: 0xbabdaa, wallB: 0xc4c2ac, plinth: 0x7b786a, accent: 0x7a5a3c, accentAmount: 1, lit: [0xffe9b0, 0xfff6da, 0xffe9b0, 0xfff6da], litChance: 0.4 },
  youth: { wallA: 0xc4b9c0, wallB: 0xbabec8, plinth: 0x4a4452, accent: 0xff5da2, accentAmount: 1, lit: [0xfff6da, 0xffb8e2, 0xa5e8ff, 0xffe9b0], litChance: 0.52 },
  bay: { wallA: 0xb7c2c9, wallB: 0xbec3c7, plinth: 0x56606a, accent: 0x5ad1e0, accentAmount: 0.4, lit: [0xe2f0ff, 0xfff6da, 0xd0e6ff, 0xe2f0ff], litChance: 0.4 },
})

/**
 * The accent strip over the shopfront: 0.4 u tall, but never more than
 * ACCENT_STRIP_SHARE of the face — on an 8 u house-sized block a fixed 0.4
 * would be 5 %, over the plan's 4 % ceiling.
 */
export const ACCENT_STRIP_H = 0.4
export const ACCENT_STRIP_SHARE = 0.035
export const ACCENT_MAX_SHARE = 0.04

/** Height of the accent strip on a face of height `h` (same formula as the shader). */
export function accentStripHeight(h: number): number {
  return Math.min(ACCENT_STRIP_H, ACCENT_STRIP_SHARE * h)
}

/** Share of a face of height `h` that the accent strip takes (one strip, over the ground storey). */
export function accentShare(h: number): number {
  return accentStripHeight(h) / h
}

/** Smallest generic building the city deals (TIER_PARAMS.quiet.minH in City.ts). */
export const MIN_BUILDING_H = 8

/**
 * The box landmarks (EDI-02), on the same shader with their own palettes.
 * Nagoya: glass towers (fins, mirror-heavy glass). Fukuoka: a smooth skin
 * with one observation band (Haruto's condition, acta C9). Fushimi: shops on
 * the youth palette, each with its own awning colour. Tokyo: red brick with
 * white stone bands — the `plinth` slot is the stone.
 */
export const LANDMARK_PALETTES = Object.freeze({
  nagoya: { wallA: 0xb6bec6, wallB: 0xbdc3c9, plinth: 0x4c535c, accent: 0x8fa3c4, accentAmount: 0.3, lit: [0xeef3ff, 0xdce8ff, 0xfff6da, 0xeef3ff], litChance: 0.5 },
  fukuoka: { wallA: 0x9ba4b0, wallB: 0x9ba4b0, plinth: 0x5a6478, accent: 0x5a6478, accentAmount: 0, lit: [0xfff1d0, 0xfff1d0, 0xffe9b0, 0xfff1d0], litChance: 1 },
  shops: FACADE_PALETTES.youth,
  tokyo: { wallA: 0x9a4a38, wallB: 0xa65440, plinth: 0xd8d0c2, accent: 0xd8d0c2, accentAmount: 0, lit: [0xfff1d0, 0xffe9b0, 0xfff1d0, 0xffe9b0], litChance: 0.6 },
} satisfies Record<string, FacadePalette>)

/** Tokyo's brick storeys: the Marunouchi building is three storeys in 16 u. */
export const TOKYO_FLOOR_H = 5.2

/** The distant belt (Scenery.buildSkylineRing): a neutral, slightly cool wall at ≈0.45, 0.2.3's default lit colours. */
export const SKYLINE_PALETTE: FacadePalette = Object.freeze({
  wallA: 0xaeb3ba,
  wallB: 0xbfc0c0,
  plinth: 0x666b72,
  accent: 0x666b72,
  accentAmount: 0,
  lit: [0xfff6da, 0xfff6da, 0xfff6da, 0xffe9b0] as const,
  litChance: 0.45,
})
