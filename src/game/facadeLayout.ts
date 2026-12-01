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
