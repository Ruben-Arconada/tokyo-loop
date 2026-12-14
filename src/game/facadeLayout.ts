import { STATIONS } from '../data/stations.ts'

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
  /** Shop signs (看板) painted by the facade shader; absent = none (green, bay, the belt, the landmarks). */
  kanban?: KanbanPalette
}

// ————————————————————————————————————————————————————————————————
// Shop signs (看板), design meeting 2, package D2-1.
//
// A sign is a layer of the facade program, decided per building by the same
// position hash that picks its archetype: whether it carries one, on which
// EDGE (a tategaki column wrapping one vertical corner, so it reads from both
// faces), its width and colour; and, in the loud districts, a band of panels
// over the shop floor. No texture: the "characters" are rectangles the hash
// draws, each either one solid block or two parallel bars (Haruto's rule —
// nothing that could read as a malformed kanji or kana, no crossings, hooks
// or diagonals), and they fold into the panel's mean colour before they get
// smaller than two pixels (Yui's grain rule, the same box filter as the
// windows). Static by design: no blink, sweep or colour cycle (Lena, Diego).
// ————————————————————————————————————————————————————————————————

/** sRGB hex. Backgrounds of a district's signs and the colour of their "ink". */
export interface KanbanPalette {
  /** Share of the district's buildings that carry a sign (per building, from the position hash). */
  share: number
  /** Only buildings of at most this many storeys (0 = any): shitamachi signs are on the low houses. */
  maxStoreys: number
  /** Most rows of the panel band over the shop floor: 0 = columns only, 1-2 = the "wall of signs". */
  bandRows: number
  /**
   * Share of the signed buildings that also carry the band (its own lottery,
   * per building): with every tower banded at the same height a street read
   * as one repeated stripe — tinted glass, not signs (Yui's finish).
   */
  bandShare: number
  /** Column width range in world units, inside [KANBAN_COL_W_MIN, KANBAN_COL_W_MAX]. */
  colWidth: readonly [number, number]
  /** Panel/column backgrounds, four of them. HSV S ≤ KANBAN_MAX_SAT; none near a signal colour. */
  colors: readonly [number, number, number, number]
  /** The pseudo-glyphs' colour on a dark background, and on a light one. */
  inkLight: number
  inkDark: number
}

/** Column width limits, in world units (acta: 1.2-2 u); each district picks its range inside, each sign its width from the hash. */
export const KANBAN_COL_W_MIN = 1.2
export const KANBAN_COL_W_MAX = 2.0
/** Tategaki proportion: a column is at least this many widths tall (Haruto: ≥ 4:1), or it is not drawn. */
export const KANBAN_MIN_ASPECT = 4
/** A column runs from the second storey up to this share of the building's height … */
export const KANBAN_COL_TOP_SHARE = 1 / 3
/** … but never higher than this above the ground (a third of the tallest tower the city deals, 130 u). */
export const KANBAN_COL_MAX_TOP = 44
/** Tolerance on the whole number of characters in a column (float32 on the GPU, float64 here). */
export const KANBAN_CHAR_EPS = 1e-3
/** Clearance kept below the parapet. */
export const KANBAN_TOP_CLEAR = 2
/** Bays per panel in the band over the shop floor (from the hash, min..max): wide enough for a word, not one box per window. */
export const KANBAN_PANEL_MIN_BAYS = 3
/** … and at least this wide in world units (so a panel on the narrow 1.4 u fins holds a line, not one character); then up to one bay more. */
export const KANBAN_PANEL_MIN_W = 5
/** Gap between two band panels, as a share of a panel at each side. */
export const KANBAN_PANEL_GAP = 0.06
/** Extra bays a panel can take over its minimum (from the hash). */
export const KANBAN_PANEL_EXTRA_BAYS = 1
/**
 * The band's line of characters, as a share of the storey: small enough for
 * two to four characters to a panel, so a panel reads as a line of text and
 * never as ONE giant character framed by the panel's own edge (口, ヨ, 二 —
 * Haruto). The line is centred in the panel, with at least half a cell of
 * clear background at each end.
 */
export const KANBAN_BAND_LINE = 0.4
/** Clear background at each end of a band's line, in cells (plus the glyph's own margin). */
export const KANBAN_BAND_END_CLEAR = 0.5
/** Share of a band's panels left blank (a window shows), dealt per building inside this range. */
export const KANBAN_PANEL_BLANK: readonly [number, number] = [0.12, 0.4]
/** The band starts on the second storey or the third (per building). */
export const KANBAN_BAND_MAX_LIFT = 1
/** Day ceiling for a sign colour's HSV saturation (Yui: S ≤ 0.75). */
export const KANBAN_MAX_SAT = 0.75
/** Minimum CIEDE2000 distance from every signal-like colour (Lena: ≥ 15). */
export const KANBAN_SIGNAL_DE = 15
/**
 * The colours a sign must never be mistaken for: the cab's three tell-tales
 * (CabInterior: door 0x36ff7a, ATS 0xffa93a, emergency 0xff4436) and the
 * aspects of a Japanese colour-light signal (red, yellow, the blue-green
 * "green"). There are no lit signals in the world (vetoed), so this list is
 * the whole of what "looks like a signal" means here.
 */
export const SIGNAL_COLOURS: readonly number[] = Object.freeze([0x36ff7a, 0xffa93a, 0xff4436, 0xe8231c, 0xffc21a, 0x19c38a])

/**
 * The glyph pattern, in fractions of one character cell (a square as wide as
 * the column, or as tall as the band's line). Each character is ONE of:
 * a solid block, two vertical bars, two horizontal bars, or a space. The
 * smallest feature (a bar, or the gap between two) is what the 2-pixel rule
 * is measured on.
 */
export const KANBAN_GLYPH = Object.freeze({
  /** Margin around the ink inside a cell (the gap between two characters is twice this). */
  margin: 0.15,
  /** One bar of a two-bar character, as a share of the cell. */
  bar: 0.24,
  /** Cumulative chance of each kind: solid < 0.42, vertical pair < 0.70, horizontal pair < 0.94, else a space. */
  solid: 0.42,
  vpair: 0.7,
  hpair: 0.94,
})

/** Smallest feature of a glyph, as a share of its cell: a bar, or the gap between the two bars. */
export function glyphFeature(): number {
  const g = KANBAN_GLYPH
  const gap = 1 - 2 * g.margin - 2 * g.bar
  return Math.min(g.bar, gap, 2 * g.margin)
}

/** Ink coverage of each kind of character (what it folds into once smaller than two pixels). */
export function glyphCoverage(kind: 'solid' | 'vpair' | 'hpair' | 'space'): number {
  const g = KANBAN_GLYPH
  const inner = 1 - 2 * g.margin
  if (kind === 'solid') return inner * inner
  if (kind === 'space') return 0
  return 2 * g.bar * inner
}

/**
 * Where a building's tategaki column goes, or null when it cannot be one.
 * The SAME rule the shader writes (it reads these constants): from the top of
 * the shop floor (the second storey) to a third of the height, capped, in
 * whole characters, and only if that makes a column at least 4:1.
 */
export function kanbanColumn(h: number, width: number, floorH = FLOOR_H): { y0: number; y1: number; chars: number } | null {
  const nF = storeysFor(h, floorH)
  const fh = h / nF
  const y0 = fh
  const top = Math.min(Math.max(h * KANBAN_COL_TOP_SHARE, y0 + KANBAN_MIN_ASPECT * width), KANBAN_COL_MAX_TOP, h - KANBAN_TOP_CLEAR)
  // The tolerance keeps a whole number of characters whole in float32 too (GLSL emits the same).
  const chars = Math.floor((top - y0) / width + KANBAN_CHAR_EPS)
  if (chars < KANBAN_MIN_ASPECT) return null
  return { y0, y1: y0 + chars * width, chars }
}

/** A number as a GLSL float literal, exact enough for the column rule (the test compares against kanbanColumn). */
const glslF = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : n.toPrecision(9))

/**
 * The column rule and the eligibility rule AS GLSL, emitted from the same
 * constants as kanbanColumn() and kanbanEligible() — the vertex shader pastes
 * this text, and test/facadeKanban.test.ts evaluates it, so the TS functions
 * and what is drawn cannot drift apart. Inputs (GLSL names): kH (height),
 * cw (column width), uFacFloorH, uFacKanbanCfg (x share, y max storeys).
 * Declares kNF, kFh, kEligible, cTop and cChars (0 = no column).
 */
export function kanbanColumnGlsl(): string {
  return [
    'float kNF = max(1.0, floor(kH / uFacFloorH + 0.5));',
    'float kFh = kH / kNF;',
    'bool kEligible = uFacKanbanCfg.x > 0.0 && (uFacKanbanCfg.y <= 0.0 || kNF <= uFacKanbanCfg.y);',
    `float cTop = min(min(max(kH * ${glslF(KANBAN_COL_TOP_SHARE)}, kFh + ${glslF(KANBAN_MIN_ASPECT)} * cw), ${glslF(KANBAN_COL_MAX_TOP)}), kH - ${glslF(KANBAN_TOP_CLEAR)});`,
    `float cChars = floor((cTop - kFh) / cw + ${glslF(KANBAN_CHAR_EPS)});`,
    `cChars = cChars >= ${glslF(KANBAN_MIN_ASPECT)} ? cChars : 0.0;`,
  ].join('\n')
}

/** Does a building of height `h` take part in the district's sign lottery at all? */
export function kanbanEligible(k: KanbanPalette | undefined, h: number, floorH = FLOOR_H): boolean {
  if (!k || k.share <= 0) return false
  return k.maxStoreys <= 0 || storeysFor(h, floorH) <= k.maxStoreys
}

/**
 * Night: a sign's mean radiance against the arithmetic mean of the windows
 * it covers (1 = the same energy), at the two ends of the windows' own fold.
 *
 * · NEAR, where single windows are resolved, below 1 for the reason
 *   BAND_TRIM exists (facadeShader.ts): a uniformly lit panel displays
 *   brighter, after tone mapping and sRGB, than the scatter of lit and dark
 *   windows it replaces at the same energy. The column, which now carries
 *   the light ink, sits at BAND_TRIM even near (at 0.25 Nagoya's night
 *   windscreen rose by 0.01 of 255 — «Nagoya no puede subir»); the band,
 *   whose panels carry a short line of ink, at 0.45.
 * · FAR, where the windows have folded into storey bands at BAND_TRIM of
 *   their mean, the sign takes AT MOST that same BAND_TRIM: the acta asks for
 *   the windows' energy and Aiko forbids raising it, so a far column gains
 *   presence by width and density (youth), never by glowing more than the
 *   folded windows it covers. (A first version kept 0.8 here — four times
 *   the windows — to make 2 u columns show at 300 u.)
 *
 * Calibrated on the windscreen luma of dotonbori-cab-night and
 * nagoya-cab-night (±3 %, and Nagoya not up).
 */
/** Night: the sign's colour is raised to this power (then energy-normalised), so a pastel by day glows as its hue. */
export const KANBAN_NIGHT_DEEPEN = 1.8

/**
 * Far windows at night fold into storey bands at this share of their mean
 * radiance (the facade shader's reason is in its comment); here because the
 * signs' far trim is held to it, and the test reads both.
 */
export const BAND_TRIM = 0.2

export const KANBAN_NIGHT_TRIM = Object.freeze({ columnNear: 0.2, bandNear: 0.45, far: BAND_TRIM })

/**
 * The signs of each district (acta D2-1).
 *
 * · youth: the wall of signs. Every building carries a column (the 0.35 first
 *   written showed one column in the Dōtonbori night pose; Aiko's condition
 *   allows density or width in youth, never energy), the widest the acta
 *   allows; HALF of them also carry the band, of one or two rows, on the
 *   second storey or the third, with their own panel widths and blanks — at
 *   share 1 with one band each, a street of towers read as one repeated tinted
 *   stripe (Yui's finish).
 * · downtown: columns only, cold. The acta's two promises — Dōtonbori gains
 *   neon and «Nagoya sigue fría», with the two nights told apart blind —
 *   assumed Nagoya was business; in stations.ts it is downtown (with Susukino
 *   and Fukuoka). So downtown keeps a quarter of its buildings signed but
 *   with no band and a palette of blues, teal and cool white: Nagoya's
 *   nearest building no longer carries Dōtonbori's magenta and cyan wall.
 *   (Option (b), the full wall plus a blind test, is the panel's to choose.)
 * · business: scarce, white and cold. shitamachi: a few, on the low houses.
 *   green and bay: none. «urban» in the acta is a TIER (City.ts TIER_PARAMS),
 *   not a district: each district has one tier, so its 0.15 has nowhere to
 *   apply and is not used.
 *
 * By day a sign must never be louder than the station's own graphics (Yui:
 * the 駅名標 and the platform edge line stay the most salient things): its
 * value is matched to the wall-and-glass it covers, so it differs from its
 * facade by HUE, and the glyph's ink differs from its panel little in value
 * (a dark ink on a matched panel was most of what the signs added to the
 * frame-to-frame difference in motion). At most S 0.75; no red at all (so
 * neither vermilion + white nor red + gold can ever be a sign — Haruto's
 * shrine rule), and none within ΔE2000 15 of a signal (Lena) —
 * test/facadeKanban.test.ts holds all three. At night the shader deepens
 * the same colours (KANBAN_NIGHT_DEEPEN) so a lit sign reads as colour, not
 * as one more white window, with the LIGHT ink on it.
 */
export const KANBAN = Object.freeze({
  youth: { share: 1, maxStoreys: 0, bandRows: 2, bandShare: 0.5, colWidth: [1.8, 2.0], colors: [0xdc78bc, 0x7090e2, 0xa07ede, 0x64b4dc], inkLight: 0xf6f2e8, inkDark: 0x4a3e58 },
  downtown: { share: 0.25, maxStoreys: 0, bandRows: 0, bandShare: 0, colWidth: [1.4, 2.0], colors: [0x88aee0, 0x80bccc, 0xdde6f0, 0x98a6d4], inkLight: 0xf0f4f8, inkDark: 0x3a4660 },
  business: { share: 0.08, maxStoreys: 0, bandRows: 0, bandShare: 0, colWidth: [1.2, 1.6], colors: [0xe4eaf0, 0xd6e0ea, 0xeef2f6, 0xc8d6e4], inkLight: 0xf0f4f8, inkDark: 0x3c4c66 },
  shitamachi: { share: 0.1, maxStoreys: 4, bandRows: 0, bandShare: 0, colWidth: [1.2, 1.6], colors: [0x8a96b8, 0x9c9080, 0xe0dcd4, 0x92a096], inkLight: 0xeceae4, inkDark: 0x3e3a38 },
} satisfies Record<string, KanbanPalette>)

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
  business: { wallA: 0xbbbfc3, wallB: 0xc6c3bb, plinth: 0x5c6168, accent: 0x8fa3c4, accentAmount: 0.45, lit: [0xeef3ff, 0xdce8ff, 0xfff6da, 0xeef3ff], litChance: 0.42, kanban: KANBAN.business },
  downtown: { wallA: 0xc0b3ae, wallB: 0xc6bab0, plinth: 0x4e4650, accent: 0xe0559a, accentAmount: 1, lit: [0xfff6da, 0xffe9b0, 0xffd2f0, 0xc8f4ff], litChance: 0.5, kanban: KANBAN.downtown },
  shitamachi: { wallA: 0xc2b097, wallB: 0xc8b99f, plinth: 0x6a4a33, accent: 0x8b8375, accentAmount: 1, lit: [0xffdf9e, 0xffe9b0, 0xfff6da, 0xffdf9e], litChance: 0.55, kanban: KANBAN.shitamachi },
  green: { wallA: 0xbabdaa, wallB: 0xc4c2ac, plinth: 0x7b786a, accent: 0x7a5a3c, accentAmount: 1, lit: [0xffe9b0, 0xfff6da, 0xffe9b0, 0xfff6da], litChance: 0.4 },
  youth: { wallA: 0xc4b9c0, wallB: 0xbabec8, plinth: 0x4a4452, accent: 0xff5da2, accentAmount: 1, lit: [0xfff6da, 0xffb8e2, 0xa5e8ff, 0xffe9b0], litChance: 0.52, kanban: KANBAN.youth },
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

// ————————————————————————————————————————————————————————————————
// D5-2 · the facade with depth (`?facdepth=off` takes all of it away).
//
// What the blind judges said of today's towers: «prismas con ventanas como
// parches planos», «planta baja muerta». So, painted in the same program and
// only where a window cell is several pixels wide (WINDOW_DEPTH_PX):
//
// · the window is a HOLE: its glass sits WINDOW_DEPTH behind the wall, seen
//   with parallax from the eye, so jambs, head and sill show on the side
//   away from the eye and the head throws the sun's shadow on the glass;
// · a light sill under each window, with its own thin shadow;
// · on volumes of 3+ storeys, a shopfront: a dark display window between
//   mullions, and over most shops a muted awning with its shadow below it.
// ————————————————————————————————————————————————————————————————

/** How far the glass sits behind the wall, in world units (≈ m): a real reveal is 0.15-0.3. */
export const WINDOW_DEPTH = 0.42
/** The aluminium sash in the opening: frame and meeting-stile width (world units) and its linear albedo (a light anodised grey, cool: a neutral grey that light reads as the green aspect to a deuteranope, test/facadeKanban.test.ts). */
export const SASH_W = 0.07
export const SASH_COLOUR = 0x9aa0aa
/** Grazing limit of the parallax: |view·N| is taken at least this (no smear along a wall seen edge-on). */
export const WINDOW_DEPTH_GRAZE = 0.25
/**
 * The depth appears between these window-cell sizes, in device pixels (gone
 * below the first: no grain, no moiré) — the acta's 4 px. At 300-600 u, where
 * the acta's __frameDiff gate looks, a bay is under 4 px from the cab: the
 * depth is not drawn there at all.
 */
export const WINDOW_DEPTH_PX: readonly [number, number] = [4, 7]
/** The sun's shadow of head and jambs on the glass: the glass keeps this share of itself (never the reveal's 0.22: that read as a black hole, Kawasaki). */
export const WINDOW_SUN_SHADE = 0.58
/** The reveal faces (jamb, head, sill) are never darker than this share of the sunlit wall: sky light reaches into a 0.4 u reveal. */
export const REVEAL_FLOOR = 0.5
/** The sill: its height under the opening, how far it runs past each side, and the thin shadow under it (world units). */
export const SILL_H = 0.12
export const SILL_OVERHANG = 0.08
export const SILL_SHADOW_H = 0.1
/** Shopfront mullions: one every SHOP_MULLION u, this share of it wide; the display glass at this share of the glass colour. */
export const SHOP_MULLION = 1.25
export const SHOP_MULLION_SHARE = 0.07
export const SHOP_GLASS_DARK = 0.42
/** The awning over a shop, as fractions of the ground storey (bottom, top), and the band of its shadow on the window below. */
export const AWNING_Y: readonly [number, number] = [0.68, 0.79]
export const AWNING_SHADOW_Y = 0.55
// ————————————————————————————————————————————————————————————————
// D5-2 · balconies on the fabric's street front (row 1).
//
// One more box per residential lot, in the SAME pool and geometry as the lot
// (a floorless unit box: 10 triangles, no new draw, no new program), standing
// out from the face that looks at the line, from the second storey to just
// under the roof. The facade program paints it as balconies, not as a
// building: per storey the slab's edge, a pale parapet and, behind it, the
// glass doors of the flat in the shadow of the slab above; its two ends show
// the parapet and the open dark of the balcony. It is told from a building by
// its instance colour: the green channel moved down by BALCONY_MARK (no
// instance of the game has a negative channel), which the shader adds back.
// ————————————————————————————————————————————————————————————————

/** Added to the green of a balcony's instance colour (the marker), and taken back by the shader. */
export const BALCONY_MARK = 4
/** How far the balconies stand out from the face (u), and how much of the frontage they run along. */
export const BALCONY_DEPTH = 1.15
export const BALCONY_SPAN = 0.84
/** The parapet's top and the slab's edge, as fractions of a storey; the band under the next slab in its shadow. */
export const BALCONY_PARAPET = 0.34
export const BALCONY_SLAB = 0.06
export const BALCONY_SOFFIT = 0.12
/** Share of the street-front lots that are flats with balconies (a fixed hash of the lot's index: no die is drawn). */
export const BALCONY_SHARE = 0.6
/** No balcony on a face nearer the line than this (poles, sight lines, the wall flank): world units from the centre line. */
export const BALCONY_MIN_FACE = 14

/** Share of a quiet street's shops without an awning (the loud ones put it on the shops without a sign over the shutter). */
export const AWNING_NONE_SHARE = 0.3
/**
 * The awnings: muted canvas (toldo apagado), never a signal colour, never red
 * (test/facadeKanban.test.ts holds them to ΔE2000 ≥ 15 of every signal and
 * tell-tale, in deutan and protan too). The sage, rust and khaki first chosen
 * failed exactly there (protan read them as the red aspect, ΔE 10-12): the
 * canvas is teal, slate, mauve and blue-grey.
 */
export const AWNING_COLOURS: readonly [number, number, number, number] = Object.freeze([0x4a6a6a, 0x52667e, 0x7a6a80, 0x5a6470]) as unknown as readonly [number, number, number, number]

/** Height of the accent strip on a face of height `h` (same formula as the shader). */
export function accentStripHeight(h: number): number {
  return Math.min(ACCENT_STRIP_H, ACCENT_STRIP_SHARE * h)
}

/** Share of a face of height `h` that the accent strip takes (one strip, over the ground storey). */
export function accentShare(h: number): number {
  return accentStripHeight(h) / h
}

/** Bays of a band panel's two widths on a facade of bay `bay` (min, max) — the shader's rule. */
export function kanbanPanelBays(bay: number): [number, number] {
  const min = Math.max(KANBAN_PANEL_MIN_BAYS, Math.ceil(KANBAN_PANEL_MIN_W / bay - 1e-6))
  return [min, min + KANBAN_PANEL_EXTRA_BAYS]
}

/** Characters on a band panel `panelW` wide on storeys of `fh` (the shader's rule), and the clear ground left at each end, in cells. */
export function kanbanBandChars(panelW: number, fh = FLOOR_H, gap = KANBAN_PANEL_GAP): { chars: number; endClear: number } {
  const lineH = fh * KANBAN_BAND_LINE
  const inner = panelW * (1 - 2 * gap)
  const chars = Math.max(0, Math.floor(inner / lineH - 2 * KANBAN_BAND_END_CLEAR))
  return { chars, endClear: (inner - chars * lineH) / 2 / lineH }
}

/** Smallest generic building the city deals (TIER_PARAMS.quiet.minH in City.ts). */
export const MIN_BUILDING_H = 8

// ————————————————————————————————————————————————————————————————
// Finish families (design meeting 4, package D4-3, `?facadefam=off`).
//
// Up to here every tower and every tall block of a district wore the same
// lilac-grey wall with the same grid: ±8 % of shade was all that told two
// buildings apart. A family is a FINISH — curtain-wall glass, white concrete,
// brown tile, dark precast, a muted colour panel — with its own wall, glass,
// mirror, shade range and window archetype, so neighbours differ by value
// and by chroma, not by a few percent.
//
// Who gets one: volumes of MORE than two storeys (the shader's own storey
// rounding). The two-storey shop floors, the houses and the near-row pieces
// keep their district wall: a 商業ビル reads as a commercial base under a
// finished body.
//
// Which finishes a district may deal (FAMILY_MASKS), and where:
// · near the line (FAMILY_NEAR_LAT from the track's centre line, measured on
//   the FAMILY_TRACK_POINTS polyline the shader also gets) a district never
//   deals white concrete: from the cab it is the volume nearest the glass, and
//   white concrete with punched windows reads as the district wall it
//   replaced (review of D4-3: Kamakura's two near blocks «siguen pareciendo
//   off»). Far away it is the light value plane against the dark towers.
// · the quiet districts (shitamachi, green) deal only white concrete, tile and
//   precast: a dark curtain wall in a mountain village is not their town.
// · around Tokyo's station (FAMILY_TOKYO_RADIUS) no tile: the brick station
//   is the only warm masonry there.
//
// How it is picked — artwork, never a world die (no rngCity, no stream):
//
// · instanced: from where the building stands (instanceMatrix[3].xz, the
//   same source as vFacadeSeed), in the VERTEX stage, as a flat varying —
//   no hash per fragment. The ring is cut into FAMILY_CELLS angular cells
//   around its centre and FAMILY_BAND-wide radial bands; K consecutive cells
//   (K = the finishes the mask allows there) form a group whose picks are an
//   affine permutation of 0..K-1 (f = pos·m + o mod K, m coprime to K),
//   dealt by a hash of (group, band); the pick is the f-th finish of the
//   mask. Two neighbouring cells of a group can never match, and the band
//   (narrower than the corridor between the two rows) gives the two flanks of
//   the line their own permutations, so the street is not a mirror.
// · baked (the landmarks): from the per-building seed in aFacade.w.
//
// FAMILY_SALT was searched on the default world's plan for the anti-pattern
// rules of the acta (no fabric row with the same family six lots running,
// at most two adjacent towers on one side); test/facadeLayout.test.ts holds
// the fabric plan to it and City.ts audits the towers it built (data-facade-families).
// ————————————————————————————————————————————————————————————————

export interface FacadeFamily {
  readonly name: string
  /** sRGB hex: the two ends of the wall (or the two panel colours, when `step`). */
  readonly wallA: number
  readonly wallB: number
  /** sRGB hex: the glass of this finish (the district glass is not used by a family). */
  readonly glass: number
  /** Horizon mirror on the glass, added to the shared REFLECT_* values (it REPLACES a material's reflectBoost; < 0 darkens a punched window). */
  readonly reflect: number
  /** The range the instance shade (0.85-1.15 on towers) is clamped to on this finish (replaces 0.92-1.08). */
  readonly shade: readonly [number, number]
  /** Window archetype this finish always uses (index into ARCHETYPES). */
  readonly archetype: number
  /** Multiplies the glass colour (GLASS_GAIN on top): how much the glass weighs against the wall. */
  readonly glassGain: number
  /** true: each building takes wallA OR wallB (two panel colours), not a point between. */
  readonly step: boolean
}

export const FACADE_FAMILIES: readonly FacadeFamily[] = Object.freeze([
  // 0 · Curtain wall: dark glass between slate mullions. Its mirror is the
  //     shared one only: with Fukuoka's +0.1 the drum read light against a
  //     light sky, the opposite of a dark tower (review).
  Object.freeze({ name: 'curtain-glass', wallA: 0x3e4a58, wallB: 0x364456, glass: 0x08101e, reflect: 0, shade: [0.85, 1.15] as const, archetype: 2, glassGain: 1, step: false }),
  // 1 · White concrete, punched windows that read as holes (no extra mirror, a little less of the shared one).
  Object.freeze({ name: 'white-concrete', wallA: 0xf2f0ea, wallB: 0xe6e2d8, glass: 0x1a1e24, reflect: -0.04, shade: [0.94, 1.04] as const, archetype: 1, glassGain: 1, step: false }),
  // 2 · Tile: the brown-ochre 磁器タイル of the 1970s-80s マンション and office
  //     block — not the red brick of a European street (Haruto, review).
  Object.freeze({ name: 'warm-tile', wallA: 0x8a7058, wallB: 0xa48868, glass: 0x22262c, reflect: 0, shade: [0.85, 1.12] as const, archetype: 1, glassGain: 1, step: false }),
  // 3 · Dark precast: ribbon windows in a charcoal-grey frame, a value plane
  //     of its own (the mid grey of the first pass read as the district wall in sun).
  Object.freeze({ name: 'grey-precast', wallA: 0x4c5054, wallB: 0x5a5e62, glass: 0x14181e, reflect: 0, shade: [0.82, 1.18] as const, archetype: 0, glassGain: 1, step: false }),
  // 4 · Muted colour panel: a dusty teal or a dusty slate blue, one or the other.
  Object.freeze({ name: 'muted-panel', wallA: 0x467d76, wallB: 0x5a6c8a, glass: 0x1e242a, reflect: 0.04, shade: [0.85, 1.15] as const, archetype: 2, glassGain: 1, step: true }),
])

/**
 * The opening stretch is 428 u long. The two circles overlap even at
 * the buildings 75 u off the track. The fade is in WORLD space, never
 * distance to the eye: a block keeps its finish as the cab passes it.
 * The stop indices refer to City.fillFacadeSite's uFacStops.
 */
export const DEPARTURE = Object.freeze({
  portStop: 1,
  fullRadius: 270,
  outerRadius: 335,
  // Unglazed shop fascia colours: indigo, plum, wisteria, sea green. They
  // are not lights and the approach boards keep an undecorated backdrop.
  fascia: [0x33569a, 0x95668a, 0xa882bd, 0x258891] as const,
  display: 0xa7bad6,
  trimGain: 1.3,
})

/** A volume takes a family only above this many storeys (storeysFor, the shader's rounding). */
export const FAMILY_MIN_STOREYS = 3
/** From this many storeys a family's wall is taken down to FAMILY_TALL_VALUE: towers read dark against the sky, the street lighter in front. */
export const FAMILY_TALL_STOREYS = 12
export const FAMILY_TALL_VALUE = 0.42
/** Angular cells and radial bands avoid repeated finishes in the longer outer bends. */
export const FAMILY_CELLS = 952
export const FAMILY_BAND = 26
/** Fixed artwork salt (searched on the default plan; see the header). */
export const FAMILY_SALT = 10337
/** Key xor-ed into a landmark's seed before its family is hashed (so it is not the archetype's die). */
export const FAMILY_SEED_KEY = 0x2f6b1c3d
/** Curtain glass: the family Fukuoka's drum is built in (acta: «el cilindro gana retícula»). */
export const FAMILY_GLASS = 0
/** Seed base of Nagoya's six baked glass towers (City.ts bakes FAMILY_NAGOYA_SEED + i; the test reads the same constant). */
export const NAGOYA_TOWER_SEED = 301

/** Bit of each finish in a mask. */
export const FAMILY_ALL = 0b11111
const bit = (f: number) => 1 << f
/** Finishes a district may deal far from the line and near it (bits of FACADE_FAMILIES). */
export const FAMILY_MASKS: Readonly<Record<'urban' | 'mid' | 'quiet', { far: number; near: number }>> = Object.freeze({
  urban: { far: FAMILY_ALL, near: FAMILY_ALL & ~bit(1) },
  mid: { far: FAMILY_ALL, near: FAMILY_ALL & ~bit(1) },
  quiet: { far: bit(1) | bit(2) | bit(3), near: bit(1) | bit(2) | bit(3) },
})
/** Distance from the track's centre line under which a volume is «near the line». */
export const FAMILY_NEAR_LAT = 75
/** No tile within this distance of Tokyo's station (its brick is the landmark). */
export const FAMILY_TOKYO_RADIUS = 520
/** Points of the closed polyline the shader measures «near the line» on (two per vec4 uniform). */
export const FAMILY_TRACK_POINTS = 112

/** The closed track polyline the vertex stage measures distance to the line on: FAMILY_TRACK_POINTS × (x, z). */
export function familyTrackPolyline(track: { pointAt(t: number): { x: number; z: number } }): Float32Array {
  // Put the samples where the train turns. Equal spacing needed almost
  // twice this many uniforms to follow the return bends within 8 units.
  const n = 1024
  const p = Array.from({ length: n + 1 }, (_, i) => track.pointAt(i / n))
  function chord(a: number, b: number) {
    const dx = p[b].x - p[a].x, dz = p[b].z - p[a].z
    const scale = 1 / Math.hypot(dx, dz)
    let score = -1, split = a
    for (let i = a + 1; i < b; i++) {
      const error = Math.abs((p[i].z - p[a].z) * dx - (p[i].x - p[a].x) * dz) * scale
      if (error > score) { score = error; split = i }
    }
    return { a, b, split, score }
  }
  const spans = [chord(0, n / 2), chord(n / 2, n)]
  while (spans.length < FAMILY_TRACK_POINTS) {
    let k = 0
    for (let j = 1; j < spans.length; j++) if (spans[j].score > spans[k].score) k = j
    const { a, b, split } = spans[k]
    spans.splice(k, 1, chord(a, split), chord(split, b))
  }
  return Float32Array.from(spans.flatMap(({ a }) => [p[a].x, p[a].z]))
}

/** Where a family is picked: the district's mask pair, the line, and Tokyo's station. */
export interface FamilySite {
  readonly far: number
  readonly near: number
  readonly track: Float32Array
  readonly tokyo: { x: number; z: number }
}

const imul = Math.imul
/** The facade shader's integer hash (facadeShader.ts COMMON_GLSL), in JS. */
export function facadeHashJs(x: number): number {
  x >>>= 0
  x ^= x >>> 16
  x = imul(x, 0x7feb352d) >>> 0
  x ^= x >>> 15
  x = imul(x, 0x846ca68b) >>> 0
  x ^= x >>> 16
  return x >>> 0
}

/** Squared distance from (x, z) to the closed polyline, the way the shader takes it (nearest vertex, then its two segments). */
export function lineDistance(track: Float32Array, x: number, z: number): number {
  const n = track.length / 2
  let best = Infinity
  let bi = 0
  for (let i = 0; i < n; i++) {
    const dx = x - track[2 * i]
    const dz = z - track[2 * i + 1]
    const d = dx * dx + dz * dz
    if (d < best) {
      best = d
      bi = i
    }
  }
  const seg = (a: number, b: number) => {
    const ax = track[2 * a], az = track[2 * a + 1]
    const ex = track[2 * b] - ax, ez = track[2 * b + 1] - az
    const u = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / Math.max(ex * ex + ez * ez, 1e-6)))
    const dx = x - (ax + ex * u), dz = z - (az + ez * u)
    return dx * dx + dz * dz
  }
  return Math.sqrt(Math.min(seg(bi, (bi + 1) % n), seg((bi + n - 1) % n, bi)))
}

/** The mask that applies at (x, z): near or far, and no tile around Tokyo. */
export function familyMaskAt(site: FamilySite, x: number, z: number): number {
  let mask = lineDistance(site.track, x, z) < FAMILY_NEAR_LAT ? site.near : site.far
  if ((x - site.tokyo.x) ** 2 + (z - site.tokyo.z) ** 2 < FAMILY_TOKYO_RADIUS ** 2) mask &= ~bit(2)
  return mask
}

/** The k-th set bit of a 5-bit mask. */
function nthFamily(mask: number, k: number): number {
  for (let f = 0; f < 5; f++) {
    if (mask & bit(f)) {
      if (k === 0) return f
      k--
    }
  }
  return 0
}

/** Family of an instanced building standing at world (x, z) in a district: the shader's rule (familyGlsl), in JS. */
export function familyAt(x: number, z: number, site: FamilySite): number {
  const mask = familyMaskAt(site, x, z)
  let K = 0
  for (let f = 0; f < 5; f++) if (mask & bit(f)) K++
  if (K <= 1) return nthFamily(mask, 0)
  const a = Math.atan2(z, x) * (0.5 / Math.PI) + 0.5
  const c = Math.min(FAMILY_CELLS - 1, Math.floor(a * FAMILY_CELLS))
  const g = Math.floor(c / K)
  const pos = c - g * K
  const b = Math.floor(Math.hypot(x, z) / FAMILY_BAND)
  const h = facadeHashJs((imul(g, 0x9e3779b1) ^ imul(b, 0x85ebca6b) ^ FAMILY_SALT) >>> 0)
  // m coprime to K: K=5 → 1..4, K=4 → 1|3, K=3 → 1|2, K=2 → 1.
  const m = K === 5 ? 1 + (h & 3) : K === 4 ? 1 + 2 * (h & 1) : K === 3 ? 1 + (h & 1) : 1
  return nthFamily(mask, (pos * m + ((h >>> 2) % K)) % K)
}

/** Family of a baked landmark from its `aFacade.w` seed (vFacadeSeed is hashed from it first, as the shader does). */
export function familyOfSeed(seed: number): number {
  const vSeed = facadeHashJs((imul(seed >>> 0, 0x9e3779b1) + 0x632be5ab) >>> 0)
  return facadeHashJs((vSeed ^ FAMILY_SEED_KEY ^ FAMILY_SALT) >>> 0) % 5
}

/** Does a volume of height `h` take a family? */
export function takesFamily(h: number, floorH = FLOOR_H): boolean {
  return storeysFor(h, floorH) >= FAMILY_MIN_STOREYS
}

/**
 * The family rule AS GLSL for the vertex stage, from the same constants as
 * familyAt / familyOfSeed (test/facadeLayout.test.ts evaluates it). Inputs:
 * `famP` (vec2 world xz) for the instanced variant, `vFacadeSeed` for the
 * baked one; the uniforms uFacFamMask (far, near), uFacTrack (the polyline,
 * two points per vec4) and uFacTokyo. Declares `uint famPick`.
 */
export function familyGlsl(baked: boolean): string {
  if (baked) return `uint famPick = facadeHash(vFacadeSeed ^ ${FAMILY_SEED_KEY >>> 0}u ^ ${FAMILY_SALT >>> 0}u) % 5u;`
  const n = FAMILY_TRACK_POINTS
  // Written component by component (no vector maths) so the test can run it as JS.
  return [
    // Distance to the line: the nearest polyline vertex, then its two segments.
    'float famBest = 1e20;',
    'int famI = 0;',
    `for (int i = 0; i < ${n}; i++) {`,
    '  vec4 tp = uFacTrack[i >> 1];',
    '  float tdx = famP.x - ((i & 1) == 0 ? tp.x : tp.z);',
    '  float tdz = famP.y - ((i & 1) == 0 ? tp.y : tp.w);',
    '  float tdd = tdx * tdx + tdz * tdz;',
    '  if (tdd < famBest) { famBest = tdd; famI = i; }',
    '}',
    'float famLat = 1e20;',
    'for (int j = -1; j <= 0; j++) {',
    `  int ia = (famI + j + ${n}) % ${n};`,
    `  int ib = (ia + 1) % ${n};`,
    '  vec4 qa = uFacTrack[ia >> 1];',
    '  vec4 qb = uFacTrack[ib >> 1];',
    '  float pax = (ia & 1) == 0 ? qa.x : qa.z;',
    '  float paz = (ia & 1) == 0 ? qa.y : qa.w;',
    '  float pex = ((ib & 1) == 0 ? qb.x : qb.z) - pax;',
    '  float pez = ((ib & 1) == 0 ? qb.y : qb.w) - paz;',
    '  float su = clamp(((famP.x - pax) * pex + (famP.y - paz) * pez) / max(pex * pex + pez * pez, 1e-6), 0.0, 1.0);',
    '  float sdx = famP.x - (pax + pex * su);',
    '  float sdz = famP.y - (paz + pez * su);',
    '  famLat = min(famLat, sdx * sdx + sdz * sdz);',
    '}',
    `uint famMask = uint(sqrt(famLat) < ${FAMILY_NEAR_LAT.toFixed(1)} ? uFacFamMask.y : uFacFamMask.x);`,
    `float famTx = famP.x - uFacTokyo.x;`,
    `float famTz = famP.y - uFacTokyo.y;`,
    `if (famTx * famTx + famTz * famTz < ${(FAMILY_TOKYO_RADIUS * FAMILY_TOKYO_RADIUS).toFixed(1)}) famMask &= ~4u;`,
    'uint famK5 = 0u;',
    'for (uint f = 0u; f < 5u; f++) famK5 += (famMask >> f) & 1u;',
    'uint famPick = 0u;',
    'uint famSel = 0u;',
    'if (famK5 > 1u) {',
    `  float famA = atan(famP.y, famP.x) * ${(0.5 / Math.PI).toPrecision(9)} + 0.5;`,
    `  uint famC = uint(min(${FAMILY_CELLS - 1}.0, floor(famA * ${FAMILY_CELLS}.0)));`,
    '  uint famG = famC / famK5;',
    '  uint famPos = famC - famG * famK5;',
    `  uint famB = uint(floor(sqrt(famP.x * famP.x + famP.y * famP.y) / ${FAMILY_BAND.toFixed(1)}));`,
    `  uint famH = facadeHash((famG * 0x9e3779b1u) ^ (famB * 0x85ebca6bu) ^ ${FAMILY_SALT >>> 0}u);`,
    '  uint famM = famK5 == 5u ? 1u + (famH & 3u) : famK5 == 4u ? 1u + 2u * (famH & 1u) : famK5 == 3u ? 1u + (famH & 1u) : 1u;',
    '  famSel = (famPos * famM + ((famH >> 2u) % famK5)) % famK5;',
    '}',
    'for (uint f = 0u; f < 5u; f++) {',
    '  if (((famMask >> f) & 1u) == 1u) {',
    '    if (famSel == 0u) { famPick = f; break; }',
    '    famSel--;',
    '  }',
    '}',
  ].join('\n')
}

/**
 * Night multiplier of the signs, per district material (City.ts sets it):
 * > 1 only in the loud districts, where a lit 看板 outshines the windows it
 * sits among — a multiple of a LIT window's radiance there, not of the facade
 * mean. Everywhere else 1, which keeps the 0.2.4 rule (the sign at most the
 * folded windows' energy). Decided per material, never from fNight (which is
 * 1 on every grey tower of every district).
 */
export const KANBAN_NIGHT_BOOST: Readonly<Record<string, number>> = Object.freeze({ youth: 2.2, downtown: 2.2 })
/** The multiplier a district's material carries, with the fuse on or off. */
export function kanbanNightMultiplier(district: string, familiesOn: boolean): number {
  return familiesOn ? (KANBAN_NIGHT_BOOST[district] ?? 1) : 1
}
/** A loud sign's colour after dark is raised to this power (KANBAN_NIGHT_DEEPEN elsewhere): saturated neon, not a pastel window. */
export const KANBAN_LOUD_DEEPEN = 2.6
/** …and its glyphs to this one: a lighter tint of the same hue, never white (the white of a signal, and burnt pixels). */
export const KANBAN_LOUD_INK = 0.8
/** Share of a loud district's signed buildings that also carry the band of panels (youth's own share is 0.5). */
export const KANBAN_LOUD_BAND_SHARE = 0.9
/** …with this share of the usual blank panels (KANBAN_PANEL_BLANK). */
export const KANBAN_LOUD_BLANK = 0.5
/**
 * Far, a loud sign folds to this share of its near radiance (the windows fold
 * to BAND_TRIM of their mean). Not an energy rule: the far neon IS the loud
 * street seen down the line; it only keeps a sub-pixel panel from out-shining
 * the near one it stands for.
 */
export const KANBAN_LOUD_FAR = 0.75
/**
 * The stopped driver's 駅名標 (acta D4-3, [lectura ferroviaria]): no loud sign
 * inside the board's rectangle grown by its own size on every side. From the
 * stopped eye (STOPPED_EYE, on the axis) the driver's board spans 23°-32° to
 * its side of the line; grown, 14°-41°. A building whose footprint enters the
 * wedge from the line out to WEDGE_TAN (≈ 42°) on the board's side, from
 * the eye to WEDGE_LEN ahead, keeps the 0.2.4 sign rule (×1, no shop signs):
 * it is what stands behind the board when the driver reads it. Checked in the
 * vertex stage against all stops (City.ts fills the stops uniform).
 */
export const KANBAN_BOARD_WEDGE = Object.freeze({ tan: 0.9, len: 165 })
/**
 * The approach boards (500 / 250 / 100, on the driver's left, 7.5 u from the
 * axis: Scenery.buildApproachBoards) get the same protection as the 駅名標,
 * for the same reason and by the same acta line: «ningún emisor de kanban
 * dentro del rect proyectado del tablero ampliado 1× por lado». The first
 * integrated measurement found 675 sign pixels behind Dōtonbori's 250 board
 * from the cab — the new podium's shop signs — where there had been none.
 *
 * As the cab closes on a board from 100 u to about 15, what stands behind its
 * grown rectangle sweeps a fan on the board's side of the line: from just
 * behind the board to ~70 u past it, and from the fence out to ~46 u. A loud
 * building whose footprint enters that box keeps the quiet sign rule, as in
 * the wedge above. Unsigned station-frame units, origin at the track point
 * abreast of the board: `along` is the direction of travel, `left` away from
 * the axis on the driver's left.
 */
export const KANBAN_APPROACH_BOX = Object.freeze({ back: 2, ahead: 72, inner: 4.9, outer: 46 })
/** Twin of the vertex-stage test (facadeShader.ts): does a footprint of radius `r` centred `along`/`left` of a board's track point enter its box? */
export function inApproachBoardBox(along: number, left: number, r: number): boolean {
  const B = KANBAN_APPROACH_BOX
  return along + r > -B.back && along - r < B.ahead && left + r > B.inner && left - r < B.outer
}
/** Reserve three boards per bright district plus an adjoining approach,
 * including boards whose own nearest station is quiet. */
export const FACADE_BOARD_COUNT = 4 * STATIONS.filter(s => s.theme.tier === 'urban').length
/** The stops the 駅名標 wedge is checked against (one per station; City.ts fills them). */
export const FACADE_STOP_COUNT = STATIONS.length

// ————————————————————————————————————————————————————————————————
// The quiet-backdrop rule, per building (D4-3), and its twin (D5-2).
//
// Until the fifth train every vertex of a loud tower walked the 30 stops and
// the 24 approach boards to decide something that is the same for the whole
// building and never changes: «does this footprint stand in a 駅名標 wedge or
// behind an approach board?». The GLSL below is that test, emitted from the
// same constants as before (byte for byte the text the shader carried), and
// `boardRuleAt` is the same test in TypeScript: the facade computes it ONCE
// per instance into `aFacStatic` and the vertex stage reads the answer
// (`?facstatic=legacy` keeps the loops). test/facadeStatic.test.ts runs this
// GLSL as JS against the twin on every instance of the real plan.
// ————————————————————————————————————————————————————————————————

const g5 = (n: number) => n.toFixed(5)

/**
 * The wedge and box loops AS GLSL (vertex stage). Inputs: `wP` (vec2, the
 * instance's xz), `wR` (half the footprint's diagonal), the uniforms
 * uFacStops and uFacBoards; sets the bool `kBoard` (declared by the caller).
 */
export function boardRuleGlsl(): string {
  const W = KANBAN_BOARD_WEDGE
  const B = KANBAN_APPROACH_BOX
  return `for (int i = 0; i < ${FACADE_STOP_COUNT}; i++) {
      vec4 st = uFacStops[i];
      float fl = length(st.zw);
      vec2 wF = st.zw / max(fl, 1e-6);
      vec2 wG = (fl < 1.5 ? 1.0 : -1.0) * vec2(wF.y, -wF.x);
      vec2 wD = wP - st.xy;
      float wA = dot(wD, wF);
      float wL = dot(wD, wG);
      if (wA + wR > 0.0 && wA - wR < ${g5(W.len)} && wL + wR > 0.0 && wL - wR < ${g5(W.tan)} * (wA + wR)) kBoard = true;
    }
    // …and behind an approach board (500 / 250 / 100) as the cab closes on it.
    for (int i = 0; i < ${FACADE_BOARD_COUNT}; i++) {
      vec4 bd = uFacBoards[i];
      vec2 bD = wP - bd.xy;
      float bA = dot(bD, bd.zw);
      float bL = dot(bD, vec2(bd.w, -bd.z));
      if (bA + wR > ${g5(-B.back)} && bA - wR < ${g5(B.ahead)} && bL + wR > ${g5(B.inner)} && bL - wR < ${g5(B.outer)}) kBoard = true;
    }`
}

/**
 * The same test in TypeScript, in float32 where the GPU has float32 inputs
 * (the instance matrix and the uniforms). `stops` and `boards`: four floats
 * per entry, as the uniforms hold them (x, z, then the direction).
 */
export function boardRuleAt(x: number, z: number, r: number, stops: ArrayLike<number>, boards: ArrayLike<number>): boolean {
  const f = Math.fround
  const W = KANBAN_BOARD_WEDGE
  const B = KANBAN_APPROACH_BOX
  for (let i = 0; i + 3 < stops.length; i += 4) {
    const sx = f(stops[i]), sz = f(stops[i + 1]), dx = f(stops[i + 2]), dz = f(stops[i + 3])
    const fl = Math.hypot(dx, dz)
    const fx = dx / Math.max(fl, 1e-6), fz = dz / Math.max(fl, 1e-6)
    const k = fl < 1.5 ? 1 : -1
    const gx = k * fz, gz = -k * fx
    const ox = x - sx, oz = z - sz
    const a = ox * fx + oz * fz
    const l = ox * gx + oz * gz
    if (a + r > 0 && a - r < W.len && l + r > 0 && l - r < W.tan * (a + r)) return true
  }
  for (let i = 0; i + 3 < boards.length; i += 4) {
    const bx = f(boards[i]), bz = f(boards[i + 1]), tx = f(boards[i + 2]), tz = f(boards[i + 3])
    const ox = x - bx, oz = z - bz
    const a = ox * tx + oz * tz
    const l = ox * tz - oz * tx
    if (a + r > -B.back && a - r < B.ahead && l + r > B.inner && l - r < B.outer) return true
  }
  return false
}

/** What `aFacStatic.x` holds when the material deals no family. */
export const FAC_STATIC_NO_FAMILY = 5

/**
 * The per-building answer the vertex stage reads with `?facstatic` on: the
 * finish family (0-4, or FAC_STATIC_NO_FAMILY) and the quiet-backdrop flag,
 * for one instance standing at (x, z) with footprint half-diagonal `r`.
 * `site` null = the material takes no family; `loud` false = the material's
 * signs are not loud, so the shader never asks (the flag stays 0).
 */
export function facStaticOf(x: number, z: number, r: number, site: FamilySite | null, loud: boolean, stops: ArrayLike<number>, boards: ArrayLike<number>): [number, number] {
  const fx = Math.fround(x)
  const fz = Math.fround(z)
  return [site ? familyAt(fx, fz, site) : FAC_STATIC_NO_FAMILY, loud && boardRuleAt(fx, fz, Math.fround(r), stops, boards) ? 1 : 0]
}
/** By day, with the fuse on, a sign takes its own value: this range of its own colour, per sign. */
export const KANBAN_OWN_VALUE: readonly [number, number] = [0.8, 1.0]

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
  // The youth palette without its signs: these five shops flank the torii
  // approach at Fushimi Inari, a dozen units from the platform.
  shops: { ...FACADE_PALETTES.youth, kanban: undefined },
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

/**
 * Colours a district's palette changes while the fuse is on (D4-3), so every
 * sign ground, and every window of the two loud districts, keeps ΔE2000 ≥ 15
 * from the red, green, yellow AND white of a signal and a tell-tale — also
 * under deutan and protan simulation (test/facadeKanban.test.ts). The 0.2.4
 * palettes had near-white signs (business, downtown, shitamachi) and a warm
 * white and a pale yellow window that a deuteranope reads as the ATS amber;
 * now that a loud sign outshines the windows they had to move. Downtown stays
 * cold (blues, periwinkle, lavender), youth stays pink and cyan.
 */
export interface FamilyOnPalette {
  kanbanColors?: readonly [number, number, number, number]
  /** The light glyph ink (by day on a dark ground): a pale tint, never the near-white of 0.2.4 (ΔE ≥ 15 from a signal's white). */
  inkLight?: number
  lit?: readonly [number, number, number, number]
  /** Downtown's wall of signs: more signed buildings, and a band of panels (fuse on only). */
  share?: number
  bandRows?: number
  bandShare?: number
}
export const FAMILY_ON_PALETTES: Readonly<Partial<Record<keyof typeof FACADE_PALETTES, FamilyOnPalette>>> = Object.freeze({
  business: { kanbanColors: [0xa9c1df, 0x9fb9d6, 0xb3c3e6, 0x9bb3cf], inkLight: 0xc0d4ff },
  // Downtown gains a lavender among its blues and a band of panels up the wall (Nagoya by night, review).
  downtown: { kanbanColors: [0x88aee0, 0x80bccc, 0xc4a0f0, 0x98a6d4], inkLight: 0xc0d4ff, lit: [0xb8d8ff, 0xe8d8ff, 0xffd2f0, 0xb0e8ff], share: 0.5, bandRows: 2, bandShare: 0.6 },
  shitamachi: { kanbanColors: [0x8a96b8, 0x9a8cb0, 0xb4a8cc, 0x88a0b8], inkLight: 0xd8ccf4 },
  // Youth's pink moves to a magenta (hue 300°): deepened for the loud night, 0xdc78bc sat 5° from the red band.
  youth: { kanbanColors: [0xd078d0, 0x7090e2, 0xa07ede, 0x64b4dc], inkLight: 0xffd2ee, lit: [0xffd0e0, 0xffb8e2, 0xa5e8ff, 0xe8d8ff] },
})

/** A district's facade palette with the fuse on or off (off: exactly FACADE_PALETTES). */
export function districtPalette(district: keyof typeof FACADE_PALETTES, familiesOn: boolean): FacadePalette {
  const base = FACADE_PALETTES[district]
  const over = familiesOn ? FAMILY_ON_PALETTES[district] : undefined
  if (!over) return base
  const k = base.kanban
  return {
    ...base,
    lit: over.lit ?? base.lit,
    kanban: k
      ? {
          ...k,
          colors: over.kanbanColors ?? k.colors,
          inkLight: over.inkLight ?? k.inkLight,
          share: over.share ?? k.share,
          bandRows: over.bandRows ?? k.bandRows,
          bandShare: over.bandShare ?? k.bandShare,
        }
      : k,
  }
}
