import { STATIONS } from '../../data/stations.ts'
import {
  addBench,
  addClock,
  addHangingSignRods,
  addLampHousings,
  addNameBoardMount,
  type FixtureAnchors,
  type KitBuilder,
  type StationKitFamilyModule,
  type StationKitParams,
  type StationKitRecipe,
} from '../stationKitRecipe.ts'
import { GFX } from '../gfxFlags.ts'

// ————————————————————————————————————————————————————————————————
// TERMINAL family (the business district) — and the template every other
// family file copies.
//
// THIS FILE IS THE WHOLE FAMILY. Nothing else in the repo needs touching to
// add a station to it: StationKit.ts finds every module in this folder by
// itself, the contract test runs every recipe it finds, and City retires the
// legacy platform props of exactly the stations listed in `recipes` below.
//
// The rules a recipe lives by (all checked by test/stationKitContract.test.ts):
//   · Coordinates are station-local and UNSIGNED: x grows away from the track
//     towards the platform, y is height over the rail head (slab top 1.2),
//     +z is the departure end. The kit mirrors right-door stations for you.
//   · Gálibo: nothing below y = 7.2 closer than 2.2 to the track centre.
//   · Canopy pieces carry `role: 'roof'`, their supports `role: 'column'`;
//     no roof piece overhangs its column row by more than 4.5.
//   · Leave the door queues (x 4.75–6.3, ±1.15 around each door), the
//     station master's spot and the CCTV mount and its sight lines alone.
//   · Everything that stands says on what: `rest: 'slab'` or `rest: 'ground'`
//     (then its foot must reach `p.ground(x)`).
//   · Hang the kept lamps, のりば boards, LED strip / lanterns and the name
//     board from your structure (the substrate helpers do it in one line each).
//   · LOD0 ≤ 2,800 triangles in ≤ 2 draws (solid + glass); LOD1 ≤ 200 in 1.
//   · One accent colour (the district's) and railway typology on the
//     platform; allegory only in the station building and past the platform
//     end (Haruto). No lit signals (C16). Dice only from `p.rng`.
//
// How the family is organised (WP-K1): THREE canopies, written once each as
// functions — the subvariants of stationArt.ts — and nine stations that pick
// one and vary only what Haruto lets vary: the station building behind the
// platform, its colourway, and the departure vignette past the platform end.
// The canopy steel may be painted differently per station; the accent stays
// the district's blue-grey and appears ONCE per canopy (gutters or fascia).
//
// Budget note: the core will add a common slab-reading layer (edge line,
// boarding marks, end fences, ≤ 300 tri) to every station, so every recipe
// here stays at or under ~2,450 triangles at LOD0, not the contract's 2,800.
// ————————————————————————————————————————————————————————————————

/** The paint of one canopy. Per station; the accent is not here — it is always `p.accent`. */
interface CanopyStyle {
  column: number
  steel: number
  sheet: number
}

/** Platform furniture shared by the whole family (Tokyo's own values). */
const FURNITURE = {
  soffitLight: 0xfff0d2,
  slate: 0x3a3e43,
  fence: 0x5d6368,
  bench: 0x6b4a32,
  /** The bench as D2-4 repaints it (`GFX.terminalFix`). */
  benchSeat: 0x5a6670,
  clockFace: 0xf3efe4,
  totem: 0xeceadf,
  granite: 0x6f6b66,
  glass: 0xb9cdd6,
  roomGlass: 0xc6d8de,
} as const

/** Where the clock hangs under a canopy: x, y, z, and the underside it hangs from. */
type ClockSpot = readonly [number, number, number, number]

/** One canopy subvariant: how it is built near and far, where the fixtures hang, where the clock goes. */
interface Canopy {
  build: (b: KitBuilder, p: StationKitParams, s: CanopyStyle) => void
  far: (b: KitBuilder, p: StationKitParams, s: CanopyStyle) => void
  anchors: () => Partial<FixtureAnchors>
  clock: ClockSpot
}

/** The canopy runs the platform's length plus half a unit at each end. */
const ROOF_LEN = 71

/** A straight member between two points in the x–y plane at depth z (trusses, braces, rafters). */
function member(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d: number, color: number, rest?: 'ground') {
  const len = Math.hypot(x1 - x0, y1 - y0)
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, t, d], color, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)], rest })
}

// ════════════════════════════════════════════════════════════════
// Subvariant 1 · 'truss-gable'
// ════════════════════════════════════════════════════════════════
// A Japanese side-platform canopy of the 1900s–1930s kind still standing at
// the big Tokyo-area stations: ONE row of riveted steel columns down the
// middle of the platform, a shallow steel truss cantilevered to both sides,
// a corrugated roof with a gutter at each eave, and a raised monitor along
// the ridge glazed at both sides (the 明かり取り that lets daylight down onto
// the platform).

/** The column row. Lamps hang from its girder; the eaves stop 4.4 short of it either side. */
const ROW_X = 8.4
/** Outer edges of the two gutters. */
const EAVE_IN = 4.0
const EAVE_OUT = 12.8
/** Top of the roof sheet at the eaves, and its rise per unit run (≈ 7.4°: corrugated steel). */
const EAVE_Y = 6.78
const PITCH = 0.13
const SLOPE = Math.atan(PITCH)
/** Column tops = underside of the ridge girder. */
const COLUMN_TOP = 6.4
const GIRDER_H = 0.42
/** Columns sit between the kept lamps (z = 0, ±14, ±28) and clear of the CCTV's door sight lines. */
const COLUMN_ZS = [-33.5, -22.5, -8.5, 8.5, 22.5, 33.5]
/** The glazed ridge monitor: from the two sheet edges up to its cap. */
const MONITOR_IN = 7.55
const MONITOR_OUT = 9.25
/**
 * 8.05, not the first cut's 7.78: at 0.27 u tall the glazing was a hairline
 * and the truss gable could not be told from the butterfly at 300 u (the
 * family reviewers' note). A deeper monitor is the gable's signature.
 */
const MONITOR_CAP_Y = 8.05
/** The monitor glazing as LOD1 draws it (no glass there): a pale band, lit at night. */
const MONITOR_FAR = 0xdfe8e6

/** Top of the roof sheet at unsigned x (either slope). */
function sheetTop(x: number) {
  return x <= ROW_X ? EAVE_Y + (x - EAVE_IN) * PITCH : EAVE_Y + (EAVE_OUT - x) * PITCH
}

function trussCanopy(b: KitBuilder, p: StationKitParams, s: CanopyStyle) {
  const top = p.geom.top
  const girderY = COLUMN_TOP + GIRDER_H / 2

  // Columns, base plates and the girder the lamps hang from.
  for (const z of COLUMN_ZS) {
    b.box([ROW_X, (top + COLUMN_TOP) / 2, z], [0.34, COLUMN_TOP - top, 0.26], s.column, { rest: 'slab', role: 'column' })
    b.box([ROW_X, top + 0.03, z], [0.62, 0.06, 0.5], s.steel, { rest: 'slab' })
  }
  b.box([ROW_X, girderY, 0], [0.3, GIRDER_H, ROOF_LEN], s.steel)

  // One truss per column: bottom chord, two top chords under the sheet, knee
  // braces back to the column (the Y every passenger reads as "station"), and
  // the two posts that carry the ridge monitor.
  for (const z of COLUMN_ZS) {
    b.box([ROW_X, COLUMN_TOP + 0.02, z], [EAVE_OUT - EAVE_IN - 0.5, 0.12, 0.16], s.steel)
    member(b, EAVE_IN + 0.25, sheetTop(EAVE_IN + 0.25) - 0.17, ROW_X, sheetTop(ROW_X) - 0.17, z, 0.14, 0.16, s.steel)
    member(b, ROW_X, sheetTop(ROW_X) - 0.17, EAVE_OUT - 0.25, sheetTop(EAVE_OUT - 0.25) - 0.17, z, 0.14, 0.16, s.steel)
    member(b, ROW_X, 5.5, ROW_X - 1.5, COLUMN_TOP - 0.04, z, 0.12, 0.14, s.steel)
    member(b, ROW_X, 5.5, ROW_X + 1.5, COLUMN_TOP - 0.04, z, 0.12, 0.14, s.steel)
    for (const x of [MONITOR_IN - 0.1, MONITOR_OUT + 0.1]) {
      const y0 = sheetTop(x)
      b.box([x, (y0 + MONITOR_CAP_Y) / 2, z], [0.08, MONITOR_CAP_Y - y0, 0.08], s.steel)
    }
  }

  // Purlins along the run, under the sheets. The one at 7.25 carries the のりば boards.
  for (const x of [5.6, 7.25, 9.55, 11.2]) {
    b.box([x, sheetTop(x) - 0.17, 0], [0.1, 0.14, ROOF_LEN], s.steel)
  }

  // The roof: two sheets, the monitor cap, two gutters in the district's accent.
  const sheet = (x0: number, x1: number, rise: 1 | -1) => {
    const cx = (x0 + x1) / 2
    b.box([cx, sheetTop(cx) - 0.05, 0], [(x1 - x0) / Math.cos(SLOPE), 0.1, ROOF_LEN], s.sheet, {
      rot: [0, 0, rise * SLOPE],
      snow: true,
      role: 'roof',
    })
  }
  // The two sheets run up to the ridge and meet under the monitor, as LOD1
  // has always drawn them. The release candidate stopped them at the
  // monitor's glazing, and from the platform camera — which stands under the
  // outer sheet — the gap showed the monitor's flat, pale underside between
  // two dark slopes falling AWAY from each other: two roofs, one above the
  // other (the blind test's "double canopy", D2-4). Same boxes, same
  // triangles; the monitor still glows from outside and from the cab.
  // `?terminalfix=legacy` puts the gap back.
  const ridge = GFX.terminalFix ? ROW_X : null
  sheet(EAVE_IN + 0.2, ridge ?? MONITOR_IN, 1)
  sheet(ridge ?? MONITOR_OUT, EAVE_OUT - 0.2, -1)
  b.box([ROW_X, MONITOR_CAP_Y, 0], [2.1, 0.1, ROOF_LEN], s.sheet, { snow: true, role: 'roof' })
  // The monitor's lit inside, seen through its glazing: the same pale band
  // LOD1 draws for the whole monitor, so the ridge glows at night at every
  // distance and nothing lights up at the 300 u swap. From the platform it
  // is the skylight's luminous ceiling.
  const glazeBottom = sheetTop(MONITOR_IN) + 0.05
  b.box([ROW_X, (glazeBottom + MONITOR_CAP_Y - 0.06) / 2, 0], [MONITOR_OUT - MONITOR_IN - 0.06, MONITOR_CAP_Y - 0.06 - glazeBottom, ROOF_LEN - 2], MONITOR_FAR, {
    glow: true,
  })
  for (const x of [MONITOR_IN - 0.1, MONITOR_OUT + 0.1]) {
    const y0 = sheetTop(x)
    b.box([x, (y0 + MONITOR_CAP_Y) / 2 + 0.02, 0], [0.05, MONITOR_CAP_Y - y0 - 0.1, ROOF_LEN - 1], FURNITURE.glass, { glass: true })
  }
  b.box([EAVE_IN + 0.17, 6.62, 0], [0.34, 0.24, ROOF_LEN], p.accent, { snow: true, role: 'roof' })
  b.box([EAVE_OUT - 0.17, 6.62, 0], [0.34, 0.24, ROOF_LEN], p.accent, { snow: true, role: 'roof' })

  // The kept fixtures, hung from the structure above them.
  addLampHousings(b, p, COLUMN_TOP - 0.01, s.steel)
  addHangingSignRods(b, p, sheetTop(7.25) - 0.24, s.steel)
  addNameBoardMount(b, p, 6.5, s.steel, s.steel)
}

/** The truss canopy from 300 u on: two sheets and the monitor, the columns. */
function trussFar(b: KitBuilder, p: StationKitParams, s: CanopyStyle) {
  const top = p.geom.top
  const cxIn = (EAVE_IN + ROW_X) / 2
  const cxOut = (ROW_X + EAVE_OUT) / 2
  const w = (ROW_X - EAVE_IN) / Math.cos(SLOPE)
  b.box([cxIn, sheetTop(cxIn) - 0.1, 0], [w, 0.2, ROOF_LEN], s.sheet, { rot: [0, 0, SLOPE], snow: true, role: 'roof' })
  b.box([cxOut, sheetTop(cxOut) - 0.1, 0], [w, 0.2, ROOF_LEN], s.sheet, { rot: [0, 0, -SLOPE], snow: true, role: 'roof' })
  b.box([ROW_X, MONITOR_CAP_Y + 0.05, 0], [2.3, 0.2, ROOF_LEN], s.sheet, { snow: true, role: 'roof' })
  // The ridge skylight and the two accent gutters, which LOD1 used to drop:
  // past 300 u they are what tells this gable from the butterfly's V — a lit
  // band along the ridge and a coloured line at each eave.
  const glazeBottom = sheetTop(MONITOR_IN)
  b.box([ROW_X, (glazeBottom + MONITOR_CAP_Y - 0.05) / 2, 0], [MONITOR_OUT - MONITOR_IN + 0.1, MONITOR_CAP_Y - 0.05 - glazeBottom, ROOF_LEN - 1], MONITOR_FAR, {
    glow: true,
    role: 'roof',
  })
  b.box([EAVE_IN + 0.17, 6.62, 0], [0.34, 0.24, ROOF_LEN], p.accent, { snow: true, role: 'roof' })
  b.box([EAVE_OUT - 0.17, 6.62, 0], [0.34, 0.24, ROOF_LEN], p.accent, { snow: true, role: 'roof' })
  for (const z of COLUMN_ZS) b.box([ROW_X, (top + COLUMN_TOP) / 2, z], [0.34, COLUMN_TOP - top, 0.26], s.column, { rest: 'slab', role: 'column' })
}

const TRUSS: Canopy = {
  build: trussCanopy,
  far: trussFar,
  // Lamps and のりば boards stay exactly where 0.2.3 hung them — the columns
  // were placed around them. Only the LED strip moves: its old place (1 u
  // from the rail axis) hung from a canopy edge this kit no longer has; it
  // now runs under the track-side gutter.
  anchors: () => ({ ledStrip: [EAVE_IN + 0.17, 6.5 - 0.035, 0] }),
  clock: [ROW_X, 5.3, 3.5, COLUMN_TOP - 0.01],
}

// ════════════════════════════════════════════════════════════════
// Subvariant 2 · 'butterfly'
// ════════════════════════════════════════════════════════════════
// The post-war JNR side-platform roof (バタフライ屋根): two steel wings that
// rise AWAY from a central valley gutter, carried by one row of Y-shaped
// columns down the middle of the platform. The rain runs to the middle and
// down a pipe inside the column, so the eaves stay dry and high — which is
// what makes the silhouette: a shallow V against the sky, from the cab at
// 300 u and in the CCTV alike, where the truss gable is an inverted V with a
// lantern on top and the portal a flat line.

/** The column row = the valley. The kept lamps hang straight from the valley gutter. */
const BF_ROW_X = 8.5
/** Top of the sheet at the valley, and the wings' rise per unit run (≈ 9°). */
const BF_VALLEY_Y = 6.42
const BF_PITCH = 0.2
const BF_SLOPE = Math.atan(BF_PITCH)
/** The two eaves: 4.38 from the row, under the 4.5 the contract allows. */
const BF_EAVE_IN = 4.12
const BF_EAVE_OUT = 12.88
/** Half width of the valley gutter; its underside is where the lamp housings meet it. */
const BF_GUTTER_HALF = 0.28
const BF_GUTTER_BOTTOM = 6.12
/** Where the Y forks. Above it the stem continues only as the downpipe. */
const BF_FORK_Y = 4.9
/** How far out the fork arms meet the rafters. */
const BF_ARM_REACH = 2.3
/**
 * A different rhythm from the truss: the CCTV's door sight lines cross
 * x = 8.5 at z ≈ −17.8, −12.4, −7.3, −1.9 and 3.2, and the lamps hang at 0,
 * ±14, ±28; these miss all of them. The second stem stands just BEHIND the
 * lens (z −22): at −19.5 it took 6.8 % of the camera's platform on its own,
 * at −21 more than 12 %, at −23.5 nothing.
 */
const BF_COLUMN_ZS = [-32, -23.5, -11, 10, 21, 32]
/** The fascia at each eave — the canopy's one accent. */
const BF_FASCIA_H = 0.36
/**
 * How far the fascia stands ABOVE the wing's edge: a raised lip, so the two
 * high eaves read as bold coloured lines turned up at the sky (the V), not as
 * a sheet that merely tilts. Its underside — where the name board and the LED
 * strip hang — does not move.
 */
const BF_FASCIA_LIP = 0.26

/** Top of a wing's sheet at unsigned x. */
function bfSheetTop(x: number) {
  return BF_VALLEY_Y + Math.abs(x - BF_ROW_X) * BF_PITCH
}
const BF_FASCIA_X_IN = BF_EAVE_IN + 0.08
const BF_FASCIA_X_OUT = BF_EAVE_OUT - 0.08
const bfFasciaBottom = (x: number) => bfSheetTop(x) + 0.04 - BF_FASCIA_H

function butterflyCanopy(b: KitBuilder, p: StationKitParams, s: CanopyStyle) {
  const top = p.geom.top
  for (const z of BF_COLUMN_ZS) {
    // The stem, its base plate, and the downpipe that carries on to the gutter.
    b.box([BF_ROW_X, (top + BF_FORK_Y) / 2, z], [0.42, BF_FORK_Y - top, 0.32], s.column, { rest: 'slab', role: 'column' })
    b.box([BF_ROW_X, top + 0.03, z], [0.7, 0.06, 0.56], s.steel, { rest: 'slab' })
    b.box([BF_ROW_X, (BF_FORK_Y + BF_GUTTER_BOTTOM) / 2, z], [0.16, BF_GUTTER_BOTTOM - BF_FORK_Y + 0.02, 0.16], s.steel)
    for (const dir of [-1, 1] as const) {
      // The fork arm up to the rafter, and the rafter under the wing.
      const ax = BF_ROW_X + dir * BF_ARM_REACH
      member(b, BF_ROW_X + dir * 0.12, BF_FORK_Y - 0.12, ax, bfSheetTop(ax) - 0.3, z, 0.22, 0.28, s.column)
      const rx0 = BF_ROW_X + dir * BF_GUTTER_HALF
      const rx1 = dir < 0 ? BF_EAVE_IN + 0.2 : BF_EAVE_OUT - 0.2
      member(b, rx0, bfSheetTop(rx0) - 0.2, rx1, bfSheetTop(rx1) - 0.2, z, 0.2, 0.18, s.steel)
    }
  }

  // The valley gutter the whole roof drains into, and the purlins under the wings.
  b.box([BF_ROW_X, (BF_GUTTER_BOTTOM + BF_VALLEY_Y) / 2, 0], [BF_GUTTER_HALF * 2, BF_VALLEY_Y - BF_GUTTER_BOTTOM, ROOF_LEN], s.steel, {
    snow: true,
    role: 'roof',
  })
  for (const x of [5.6, 7.25, 9.75, 11.4]) b.box([x, bfSheetTop(x) - 0.17, 0], [0.1, 0.14, ROOF_LEN], s.steel)

  // The two wings.
  const wing = (x0: number, x1: number, rise: 1 | -1) => {
    const cx = (x0 + x1) / 2
    b.box([cx, bfSheetTop(cx) - 0.05, 0], [(x1 - x0) / Math.cos(BF_SLOPE), 0.1, ROOF_LEN], s.sheet, {
      rot: [0, 0, rise * BF_SLOPE],
      snow: true,
      role: 'roof',
    })
  }
  wing(BF_EAVE_IN, BF_ROW_X - BF_GUTTER_HALF, -1)
  wing(BF_ROW_X + BF_GUTTER_HALF, BF_EAVE_OUT, 1)
  // The accent: a deep fascia at each high eave, the line the eye follows.
  for (const x of [BF_FASCIA_X_IN, BF_FASCIA_X_OUT]) {
    const h = BF_FASCIA_H + BF_FASCIA_LIP
    b.box([x, bfFasciaBottom(x) + h / 2, 0], [0.16, h, ROOF_LEN], p.accent, { snow: true, role: 'roof' })
  }

  addLampHousings(b, p, BF_GUTTER_BOTTOM, s.steel)
  addHangingSignRods(b, p, bfSheetTop(7.25) - 0.24, s.steel)
  addNameBoardMount(b, p, bfFasciaBottom(BF_FASCIA_X_IN), s.steel, s.steel)
}

/** The butterfly from 300 u: the V and its stems. */
function butterflyFar(b: KitBuilder, p: StationKitParams, s: CanopyStyle) {
  const top = p.geom.top
  const w = (BF_ROW_X - BF_EAVE_IN) / Math.cos(BF_SLOPE)
  const cxIn = (BF_EAVE_IN + BF_ROW_X) / 2
  const cxOut = (BF_ROW_X + BF_EAVE_OUT) / 2
  b.box([cxIn, bfSheetTop(cxIn) - 0.1, 0], [w, 0.24, ROOF_LEN], s.sheet, { rot: [0, 0, -BF_SLOPE], snow: true, role: 'roof' })
  b.box([cxOut, bfSheetTop(cxOut) - 0.1, 0], [w, 0.24, ROOF_LEN], s.sheet, { rot: [0, 0, BF_SLOPE], snow: true, role: 'roof' })
  // The raised accent lips at both eaves (LOD1 had none): the V's two high
  // edges in colour, the butterfly's tell at 300 u.
  for (const x of [BF_FASCIA_X_IN, BF_FASCIA_X_OUT]) {
    const h = BF_FASCIA_H + BF_FASCIA_LIP
    b.box([x, bfFasciaBottom(x) + h / 2, 0], [0.2, h, ROOF_LEN], p.accent, { snow: true, role: 'roof' })
  }
  for (const z of BF_COLUMN_ZS) {
    b.box([BF_ROW_X, (top + BF_GUTTER_BOTTOM) / 2, z], [0.42, BF_GUTTER_BOTTOM - top, 0.32], s.column, { rest: 'slab', role: 'column' })
  }
}

const BUTTERFLY: Canopy = {
  build: butterflyCanopy,
  far: butterflyFar,
  // Lamps and boards stay where 0.2.3 hung them: the valley gutter was put at
  // the height of their housings. The LED strip runs under the track-side fascia.
  anchors: () => ({ ledStrip: [BF_FASCIA_X_IN, bfFasciaBottom(BF_FASCIA_X_IN) - 0.03, 0] }),
  clock: [BF_ROW_X, 5.45, 3.5, BF_GUTTER_BOTTOM],
}

// ════════════════════════════════════════════════════════════════
// Subvariant 3 · 'flat-portal'
// ════════════════════════════════════════════════════════════════
// The commonest platform roof of the 1970s–2000s rebuilds: a flat steel deck
// on portal frames — two rows of columns, a deep beam across each pair — with
// the deck cantilevered over the platform edge on a bracket and finished in a
// deep fascia. From the cab it is a hard horizontal band with a regular
// double row of legs under it; in the CCTV, a flat ceiling of beams.

/** The two column rows: the inner one just behind the door queues, the outer one along the back edge. */
const PT_IN_X = 6.7
const PT_OUT_X = 13.25
/** The deck: its top, its thickness, and its two edges. 3.4 of cantilever at the front, 0.5 at the back. */
const PT_DECK_TOP = 6.55
const PT_DECK_T = 0.2
const PT_DECK_BOTTOM = PT_DECK_TOP - PT_DECK_T
const PT_EAVE_IN = 3.3
const PT_EAVE_OUT = 13.75
/** The portal beams: their underside is where the columns stop. */
const PT_BEAM_BOTTOM = 5.95
/** The longitudinal purlins; the one at 8.5 carries the kept lamps (their housings top out at 6.12). */
const PT_PURLIN_BOTTOM = 6.12
/** The deep front fascia — the accent — and the LED strip under it. */
const PT_FASCIA_BOTTOM = 6.0
const PT_FASCIA_TOP = 6.62
/**
 * Seven frames ≈ 10.5 apart. The inner row stands at x 6.7, where the CCTV's
 * door sight lines cross at z ≈ −15.8, −7.7, −0.2, 7.8 and 15.4; the outer
 * row sits behind the camera (x 13.25 > 13.0, its mount box) and clear of the
 * vending machine (z −8 ± 0.65) and the station master (inner + 1.7, z 29.5).
 */
const PT_FRAME_ZS = [-32.5, -22, -11.5, -1.2, 9.5, 20, 30.5]

function portalCanopy(b: KitBuilder, p: StationKitParams, s: CanopyStyle) {
  const top = p.geom.top
  for (const z of PT_FRAME_ZS) {
    for (const x of [PT_IN_X, PT_OUT_X]) {
      b.box([x, (top + PT_BEAM_BOTTOM) / 2, z], [0.3, PT_BEAM_BOTTOM - top, 0.3], s.column, { rest: 'slab', role: 'column' })
      b.box([x, top + 0.03, z], [0.56, 0.06, 0.56], s.steel, { rest: 'slab' })
    }
    // The portal beam, the cantilever bracket out to the fascia, and its strut.
    b.box([(PT_IN_X + PT_OUT_X) / 2, (PT_BEAM_BOTTOM + PT_DECK_BOTTOM) / 2, z], [PT_OUT_X - PT_IN_X + 0.3, PT_DECK_BOTTOM - PT_BEAM_BOTTOM, 0.26], s.steel)
    member(b, PT_IN_X, PT_DECK_BOTTOM - 0.15, PT_EAVE_IN + 0.25, PT_DECK_BOTTOM - 0.08, z, 0.22, 0.2, s.steel)
    member(b, PT_IN_X - 0.1, 5.0, PT_IN_X - 1.9, PT_DECK_BOTTOM - 0.22, z, 0.12, 0.14, s.column)
  }
  for (const x of [5.0, 8.5, 11.5]) {
    b.box([x, (PT_PURLIN_BOTTOM + PT_DECK_BOTTOM) / 2, 0], [0.14, PT_DECK_BOTTOM - PT_PURLIN_BOTTOM, ROOF_LEN], s.steel)
  }

  // The deck, the deep front fascia in the accent, a plain upstand at the back.
  b.box([(PT_EAVE_IN + PT_EAVE_OUT) / 2, PT_DECK_TOP - PT_DECK_T / 2, 0], [PT_EAVE_OUT - PT_EAVE_IN, PT_DECK_T, ROOF_LEN], s.sheet, {
    snow: true,
    role: 'roof',
  })
  b.box([PT_EAVE_IN + 0.1, (PT_FASCIA_BOTTOM + PT_FASCIA_TOP) / 2, 0], [0.2, PT_FASCIA_TOP - PT_FASCIA_BOTTOM, ROOF_LEN], p.accent, {
    snow: true,
    role: 'roof',
  })
  b.box([PT_EAVE_OUT - 0.08, PT_DECK_TOP - 0.1, 0], [0.16, 0.36, ROOF_LEN], s.steel, { snow: true, role: 'roof' })

  addLampHousings(b, p, PT_PURLIN_BOTTOM, s.steel)
  addHangingSignRods(b, p, PT_DECK_BOTTOM, s.steel)
  addNameBoardMount(b, p, PT_DECK_BOTTOM, s.steel, s.steel)
}

/** The portal from 300 u: the deck, its fascia, and every other frame's legs. */
function portalFar(b: KitBuilder, p: StationKitParams, s: CanopyStyle) {
  const top = p.geom.top
  b.box([(PT_EAVE_IN + PT_EAVE_OUT) / 2, PT_DECK_TOP - 0.15, 0], [PT_EAVE_OUT - PT_EAVE_IN, 0.3, ROOF_LEN], s.sheet, { snow: true, role: 'roof' })
  b.box([PT_EAVE_IN + 0.1, (PT_FASCIA_BOTTOM + PT_FASCIA_TOP) / 2, 0], [0.2, PT_FASCIA_TOP - PT_FASCIA_BOTTOM, ROOF_LEN], p.accent, { role: 'roof' })
  for (const z of [PT_FRAME_ZS[0], PT_FRAME_ZS[2], PT_FRAME_ZS[4], PT_FRAME_ZS[6]]) {
    for (const x of [PT_IN_X, PT_OUT_X]) {
      b.box([x, (top + PT_DECK_BOTTOM) / 2, z], [0.3, PT_DECK_BOTTOM - top, 0.3], s.column, { rest: 'slab', role: 'column' })
    }
  }
}

const PORTAL: Canopy = {
  build: portalCanopy,
  far: portalFar,
  // Lamps and boards stay; the LED strip runs under the front fascia.
  anchors: () => ({ ledStrip: [PT_EAVE_IN + 0.1, PT_FASCIA_BOTTOM - 0.03, 0] }),
  clock: [8.5, 5.45, 3.5, PT_PURLIN_BOTTOM],
}

// ════════════════════════════════════════════════════════════════
// Under every canopy: the family's platform furniture
// ════════════════════════════════════════════════════════════════

/**
 * Benches, the clock, a wayfinding totem, a glazed waiting room (待合室) lit
 * warm from inside, and the rear railing — open where the station building
 * meets the platform (`opening`, a z range).
 */
function platformFurniture(b: KitBuilder, p: StationKitParams, s: CanopyStyle, clock: ClockSpot, opening: readonly [number, number]) {
  const top = p.geom.top
  // The bench was the "orange wedge" of the blind test (D2-4): a warm brown
  // seat and back on dark legs that vanish into the slab's shadow, so from
  // the platform camera, 8 u away, it read as a loose orange shape lying on
  // the platform. Classified before touching it (Haruto): passenger
  // furniture, no railway function, not a leftover — so it stays where it
  // is and is repainted the way a terminal's steel bench is: a slate-blue
  // seat (a step lighter since the revision, so its edge still parts from
  // the slab under Himeji's butterfly roof and at night) on legs in the
  // column's light steel, which stand out from the slab. `?terminalfix=legacy` restores the brown on dark legs.
  const seat = GFX.terminalFix ? FURNITURE.benchSeat : FURNITURE.bench
  const legs = GFX.terminalFix ? s.column : s.steel
  addBench(b, p, 10.6, -14, seat, legs)
  addBench(b, p, 10.6, 13, seat, legs)
  addClock(b, clock[0], clock[1], clock[2], clock[3], FURNITURE.clockFace, s.steel)
  // Wayfinding totem, behind the platform camera.
  b.box([11.6, top + 1.0, -30], [0.12, 2.0, 1.4], FURNITURE.totem, { rest: 'slab' })

  const [wx0, wx1, wz0, wz1] = [10.2, 12.4, 2.5, 8.5]
  for (const x of [wx0, wx1]) {
    for (const z of [wz0, wz1]) b.box([x, top + 1.275, z], [0.1, 2.55, 0.1], FURNITURE.fence, { rest: 'slab' })
  }
  b.box([(wx0 + wx1) / 2, top + 2.62, (wz0 + wz1) / 2], [wx1 - wx0 + 0.3, 0.14, wz1 - wz0 + 0.3], FURNITURE.slate, { snow: true })
  b.box([(wx0 + wx1) / 2, top + 1.25, (wz0 + wz1) / 2], [wx1 - wx0 - 0.1, 2.45, wz1 - wz0 - 0.1], FURNITURE.roomGlass, { glass: true })
  b.box([(wx0 + wx1) / 2, top + 2.5, (wz0 + wz1) / 2], [1.4, 0.05, 0.3], FURNITURE.soffitLight, { glow: true })

  const fenceX = p.geom.outer - 0.15
  const runs: [number, number][] = [
    [-34.8, opening[0]],
    [opening[1], 34.8],
  ]
  for (const [z0, z1] of runs) {
    if (z1 - z0 < 1) continue
    for (const y of [top + 0.55, top + 1.1]) b.box([fenceX, y, (z0 + z1) / 2], [0.05, 0.06, z1 - z0], FURNITURE.fence)
    const posts = Math.max(1, Math.round((z1 - z0) / 7.5))
    for (let i = 0; i <= posts; i++) {
      b.box([fenceX, top + 0.575, z0 + ((z1 - z0) * i) / posts], [0.08, 1.15, 0.08], FURNITURE.fence, { rest: 'slab' })
    }
  }
}

// ════════════════════════════════════════════════════════════════
// Shared pieces of buildings and vignettes
// ════════════════════════════════════════════════════════════════

/** The ground under a building that spans x0–x1, sunk a little so no corner floats. */
function footAt(p: StationKitParams, x0: number, x1: number) {
  return Math.min(p.ground(x0), p.ground(x1)) - 0.12
}

/**
 * The door from the platform into the station building: lit glazing, a small
 * canopy over it, and the step that bridges the gap between slab and wall.
 */
function platformDoor(b: KitBuilder, p: StationKitParams, x0: number, z: number, width: number, glow: number, canopy: number) {
  const top = p.geom.top
  b.box([x0 - 0.03, top + 1.2, z], [0.08, 2.4, width], glow, { glow: true })
  b.box([x0 - 0.65, top + 2.75, z], [1.4, 0.14, width + 1.0], canopy, { snow: true })
  b.box([x0 - 0.3, top - 0.1, z], [0.7, 0.2, width + 0.4], FURNITURE.granite)
}

/**
 * A pitched roof with its ridge along Z over a building x0–x1, z0–z1, and the
 * two gable triangles filled in the wall's colour. The fills are two boxes
 * hung under the slopes, as thick as the triangle is deep at its middle: for
 * a pitch up to 45° they stay inside the triangle and the wall below.
 */
function gableRoof(
  b: KitBuilder,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  eaveY: number,
  pitch: number,
  overhang: number,
  roof: number,
  wall: number,
) {
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const half = (x1 - x0) / 2
  const h = half * Math.tan(pitch)
  const out = half + overhang
  for (const s of [-1, 1] as const) {
    // The slope: its top surface runs from the eave line, `overhang` past the wall, to the ridge.
    const mx = cx + (s * out) / 2
    const my = eaveY - overhang * Math.tan(pitch) + (out * Math.tan(pitch)) / 2 + 0.11 / Math.cos(pitch)
    b.box([mx, my - 0.11 / Math.cos(pitch), cz], [out / Math.cos(pitch), 0.22, len + 0.6], roof, { rot: [0, 0, -s * pitch], snow: true })
    // The gable fill under it, wall to ridge.
    const d = half * Math.sin(pitch)
    const fx = cx + (s * half) / 2 - s * (d / 2) * Math.sin(pitch)
    const fy = eaveY + h / 2 - (d / 2) * Math.cos(pitch)
    b.box([fx, fy, cz], [half / Math.cos(pitch), d, len - 0.02], wall, { rot: [0, 0, -s * pitch] })
  }
  b.box([cx, eaveY + h + 0.06, cz], [0.36, 0.2, len + 0.7], roof, { snow: true })
}

/** The platform-end railing and its four posts: every station of the family ends the same way. */
function endRailing(b: KitBuilder, p: StationKitParams, color: number) {
  const top = p.geom.top
  const endZ = p.geom.len / 2 - 0.15
  for (const y of [top + 0.55, top + 1.1]) b.box([8.95, y, endZ], [9.7, 0.06, 0.05], color)
  for (const x of [4.2, 7.6, 11.0, 13.8]) b.box([x, top + 0.575, endZ], [0.08, 1.15, 0.08], color, { rest: 'slab' })
}

/** Three concrete steps down to the cess, for staff. */
function staffSteps(b: KitBuilder, p: StationKitParams, color: number) {
  const g = p.ground(13)
  ;[0.78, 0.36, -0.06].forEach((stepTop, i) => {
    const foot = g - 0.12
    b.box([13.0, (stepTop + foot) / 2, 35.4 + i * 0.8], [1.2, stepTop - foot, 0.8], color, { rest: 'ground' })
  })
}

/** A box standing on the ground: centre x/z, size, its foot at the lower of the two ground heights under it. */
function standing(b: KitBuilder, p: StationKitParams, x: number, z: number, size: readonly [number, number, number], color: number, lift = 0, snow = false) {
  const foot = footAt(p, x - size[0] / 2, x + size[0] / 2)
  b.box([x, foot + lift + size[1] / 2, z], size, color, { rest: lift === 0 ? 'ground' : undefined, snow })
  return foot
}

/**
 * A street tree: trunk and a stack of crowns. `crowns` = [diameter, height,
 * centre height over the foot, taper]. Each crown is a frustum: `taper` is its
 * top's diameter over its base's (KitBuilder.cone); a NEGATIVE taper turns it
 * upside down — narrow at the bottom, the way a zelkova's crown opens like a
 * vase. Stacked straight cylinders read as a toy's discs from the cab; the
 * same triangles as frustums give a crown a silhouette.
 */
function tree(
  b: KitBuilder,
  p: StationKitParams,
  x: number,
  z: number,
  trunk: number,
  trunkH: number,
  leaf: number,
  crowns: readonly (readonly [number, number, number, number])[],
) {
  const foot = p.ground(x) - 0.1
  b.cylinder([x, foot + trunkH / 2, z], [0.34, trunkH, 0.34], trunk, { rest: 'ground', sides: 6 })
  for (const [d, h, y, taper] of crowns) {
    b.cone([x, foot + y, z], [d, h, d], leaf, { snow: true, top: Math.abs(taper), rot: taper < 0 ? [Math.PI, 0, 0] : undefined })
  }
}

// ════════════════════════════════════════════════════════════════
// The stations
// ════════════════════════════════════════════════════════════════

/** What makes one station of the family itself. */
interface TerminalStation {
  canopy: Canopy
  style: CanopyStyle
  /** The z range where the rear railing opens onto the station building. */
  opening: readonly [number, number]
  /** The station building behind the platform. */
  house: (b: KitBuilder, p: StationKitParams) => void
  /** Past the platform end, where the driver looks for the whole dwell. No lit signal (C16). */
  vignette: (b: KitBuilder, p: StationKitParams) => void
  /** The building and vignette from 300 u: a few blocks, after the canopy's own far shape. */
  far: (b: KitBuilder, p: StationKitParams) => void
}

function terminalRecipe(t: TerminalStation): StationKitRecipe {
  return {
    anchors: t.canopy.anchors,
    lod0: (b, p) => {
      t.canopy.build(b, p, t.style)
      platformFurniture(b, p, t.style, t.canopy.clock, t.opening)
      t.house(b, p)
      t.vignette(b, p)
    },
    lod1: (b, p) => {
      t.canopy.far(b, p, t.style)
      t.far(b, p)
    },
  }
}

// ——— Tokyo · truss-gable ———
// Behind it, a small red-brick station building with white stone bands — the
// only place Tokyo's own building is quoted.

const TOKYO = {
  canopy: { column: 0x8a9096, steel: 0x60676d, sheet: 0x474c51 },
  brick: 0x8b3d2b,
  stone: 0xd8d0c0,
  granite: 0x6f6b66,
  slate: 0x3a3e43,
  window: 0xffcf8f,
  fence: 0x5d6368,
  hut: 0x9a958a,
} as const

/** The station building: brick, white stone bands, slate roof — Tokyo quoted small, behind the platform. */
function tokyoHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = [14.6, 22.6, 12, 30]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  const h = 7.2
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, z1 - z0], TOKYO.brick, { rest: 'ground' })
  b.box([cx, foot + 0.75, cz], [x1 - x0 + 0.25, 1.5, z1 - z0 + 0.25], TOKYO.granite, { rest: 'ground' })
  for (const y of [3.0, 6.2]) b.box([cx, y, cz], [x1 - x0 + 0.12, 0.22, z1 - z0 + 0.12], TOKYO.stone)
  const eave = foot + h + 0.16
  b.box([cx, eave, cz], [x1 - x0 + 0.4, 0.32, z1 - z0 + 0.4], TOKYO.stone, { snow: true })
  const half = (x1 - x0) / 2 + 0.2
  const pitch = 0.3
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * half) / 2, eave + 0.16 + (Math.tan(pitch) * half) / 2, cz], [half / Math.cos(pitch), 0.22, z1 - z0 + 0.6], TOKYO.slate, {
      rot: [0, 0, -s * pitch],
      snow: true,
    })
  }
  // Windows on the platform side, lit at night; the door sits where the railing opens.
  for (const y of [2.2, 5.0]) {
    for (const z of [14.2, 17.4, 24.6, 27.8]) {
      b.box([x0 - 0.03, y, z], [0.08, 1.5, 1.0], TOKYO.window, { glow: true })
      b.box([x0 - 0.05, y + 0.84, z], [0.1, 0.16, 1.24], TOKYO.stone)
    }
  }
  platformDoor(b, p, x0, cz, 2.0, TOKYO.window, TOKYO.slate)
}

/** End railing, staff steps, a relay hut beside the line. */
function tokyoVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, TOKYO.fence)
  staffSteps(b, p, TOKYO.granite)
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.2, 47], [3.4, 2.4, 4.0], TOKYO.hut, { rest: 'ground' })
  b.box([10.7, hg + 2.48, 47], [3.8, 0.18, 4.4], TOKYO.slate, { rot: [0, 0, 0.06], snow: true })
  b.box([8.98, hg + 0.85, 47], [0.06, 1.7, 0.9], TOKYO.slate, { rest: 'ground' })
}

function tokyoFar(b: KitBuilder, p: StationKitParams) {
  const foot = Math.min(p.ground(14.6), p.ground(22.6)) - 0.12
  b.box([18.6, foot + 3.6, 21], [8, 7.2, 18], TOKYO.brick, { rest: 'ground' })
  b.box([18.6, foot + 7.2 + 0.85, 21], [8.4, 1.4, 18.6], TOKYO.slate, { snow: true })
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.25, 47], [3.4, 2.5, 4.0], TOKYO.hut, { rest: 'ground' })
}

const tokyo = terminalRecipe({
  canopy: TRUSS,
  style: TOKYO.canopy,
  opening: [11.4, 30.6],
  house: tokyoHouse,
  vignette: tokyoVignette,
  far: tokyoFar,
})

// ——— Otaru · truss-gable ———
// The same 1900s truss as Tokyo — Otaru's line is as old — but painted the
// dark green-grey of a northern port, and behind it a canal warehouse of grey
// stone (木骨石造倉庫) with iron-shuttered windows and a steep dark roof.
// Past the end, a short canal wall and three of Otaru's glass gas lamps.

const OTARU = {
  canopy: { column: 0x56625c, steel: 0x3f4844, sheet: 0x3c4245 },
  stone: 0x8f8b81,
  stoneDark: 0x6d6860,
  roof: 0x33363a,
  shutter: 0x2c2e2d,
  window: 0xffc786,
  iron: 0x262829,
  lamp: 0xffd38c,
  fence: 0x4c5450,
} as const

function otaruHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = [14.6, 22.6, 9, 29]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = footAt(p, x0, x1)
  const h = 6.2
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, z1 - z0], OTARU.stone, { rest: 'ground' })
  b.box([cx, foot + 0.7, cz], [x1 - x0 + 0.2, 1.4, z1 - z0 + 0.2], OTARU.stoneDark, { rest: 'ground' })
  b.box([cx, foot + 3.5, cz], [x1 - x0 + 0.1, 0.2, z1 - z0 + 0.1], OTARU.stoneDark)
  b.box([cx, foot + h + 0.1, cz], [x1 - x0 + 0.24, 0.2, z1 - z0 + 0.24], OTARU.stoneDark, { snow: true })
  gableRoof(b, x0, x1, z0, z1, foot + h + 0.2, 0.62, 0.45, OTARU.roof, OTARU.stone)
  // Platform face: the lower windows are a café now and glow; the upper ones keep their iron shutters.
  for (const z of [11.6, 14.8, 23.2, 26.4]) {
    b.box([x0 - 0.04, foot + 2.65, z], [0.1, 1.5, 1.1], OTARU.window, { glow: true })
    b.box([x0 - 0.05, foot + 5.0, z], [0.12, 1.2, 0.9], OTARU.shutter)
    b.box([x0 - 0.07, foot + 3.25, z], [0.14, 0.14, 1.4], OTARU.stoneDark)
  }
  // The end the cab sees on the run in: one shuttered loading door, a lit window in the gable.
  b.box([cx, foot + 1.6, z0 - 0.05], [2.4, 3.2, 0.12], OTARU.shutter, { rest: 'ground' })
  b.box([cx, foot + h + 1.0, z0 - 0.05], [0.9, 0.9, 0.12], OTARU.window, { glow: true })
  platformDoor(b, p, x0, cz, 2.2, OTARU.window, OTARU.roof)
}

function otaruVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, OTARU.fence)
  staffSteps(b, p, OTARU.stoneDark)
  // The canal wall: dressed stone, coping on top.
  const f = standing(b, p, 14.6, 53, [1.0, 1.9, 24], OTARU.stoneDark)
  b.box([14.6, f + 1.97, 53], [1.3, 0.14, 24.4], OTARU.stone, { snow: true })
  // Three gas lamps in front of it — cast-iron posts, glass lanterns lit at dusk.
  for (const z of [44, 51, 58]) {
    const foot = p.ground(12.6) - 0.1
    b.box([12.6, foot + 0.2, z], [0.4, 0.4, 0.4], OTARU.iron, { rest: 'ground' })
    b.cylinder([12.6, foot + 1.7, z], [0.14, 3.4, 0.14], OTARU.iron, { rest: 'ground', sides: 6 })
    b.box([12.6, foot + 3.68, z], [0.42, 0.56, 0.42], OTARU.lamp, { glow: true })
    b.box([12.6, foot + 4.02, z], [0.58, 0.12, 0.58], OTARU.iron, { snow: true })
  }
  // A second, smaller warehouse at the canal's end.
  const [wx0, wx1, wz0, wz1] = [16.6, 21.0, 56, 64]
  const wf = footAt(p, wx0, wx1)
  b.box([(wx0 + wx1) / 2, wf + 2.2, (wz0 + wz1) / 2], [wx1 - wx0, 4.4, wz1 - wz0], OTARU.stone, { rest: 'ground' })
  gableRoof(b, wx0, wx1, wz0, wz1, wf + 4.4, 0.62, 0.3, OTARU.roof, OTARU.stone)
  b.box([(wx0 + wx1) / 2, wf + 1.3, wz0 - 0.05], [2.0, 2.6, 0.12], OTARU.shutter, { rest: 'ground' })
}

function otaruFar(b: KitBuilder, p: StationKitParams) {
  const foot = footAt(p, 14.6, 22.6)
  b.box([18.6, foot + 3.1, 19], [8, 6.2, 20], OTARU.stone, { rest: 'ground' })
  b.box([18.6, foot + 6.2 + 1.1, 19], [6.4, 2.2, 20.4], OTARU.roof, { snow: true })
  standing(b, p, 18.8, 60, [4.4, 5.6, 8], OTARU.stone)
}

// Where a station building may stand. The CCTV at z = −22 looks towards +z
// over the back of the platform: a building between z ≈ −26 and +6 fills
// the side of its frame (Sendai's first pavilion did, a third of the
// picture). So the houses stand either at the departure end (z ≥ 6, seen
// from the cab during the dwell) or at the run-in end, behind the camera and
// past the platform start (z ≤ −26, seen on the approach).

// ——— Sendai · butterfly ———
// The city of trees: a low glass-and-panel pavilion with a thin white roof
// and a sign pylon (no name, no brand), and past the end a row of zelkovas
// (ケヤキ) like Jōzenji-dōri's.

const SENDAI = {
  canopy: { column: 0xb7bcbf, steel: 0x6a7176, sheet: 0x50565b },
  panel: 0xbfc3c3,
  plinth: 0x9a9890,
  roof: 0xdcdedb,
  mullion: 0x4f565a,
  interior: 0xfff0d4,
  glass: 0xb9cdd6,
  trunk: 0x4a3c30,
  leaf: 0x5a7444,
  fence: 0x5d6368,
} as const

const SENDAI_HOUSE = [14.6, 22.2, 8, 27] as const

function sendaiHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = SENDAI_HOUSE
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const h = 4.7
  b.box([(x0 + x1) / 2, foot + 0.35, cz], [x1 - x0 + 0.2, 0.7, len + 0.2], SENDAI.plinth, { rest: 'ground' })
  // The solid core at the back, the glazed hall in front of it, the ceiling light seen through the glass.
  b.box([19.6, foot + h / 2, cz], [5.2, h, len], SENDAI.panel, { rest: 'ground' })
  b.box([(x0 + 17.0) / 2, foot + h / 2, cz], [17.0 - x0, h, len - 0.2], SENDAI.glass, { glass: true, rest: 'ground' })
  b.box([15.8, foot + h - 0.25, cz], [2.0, 0.1, len - 1.2], SENDAI.interior, { glow: true })
  for (let i = 0; i <= 6; i++) b.box([x0 - 0.02, foot + h / 2, z0 + 0.1 + ((len - 0.2) * i) / 6], [0.1, h, 0.12], SENDAI.mullion, { rest: 'ground' })
  // The thin roof slab, well out over the glass.
  b.box([(x0 + x1) / 2 - 0.4, foot + h + 0.12, cz], [x1 - x0 + 1.4, 0.24, len + 1.6], SENDAI.roof, { snow: true })
  // The sign pylon at the run-in end, where the approaching cab sees it: a panel blade with a lit box at its head.
  b.box([x0 + 1.6, foot + 3.6, z0 - 1.6], [0.5, 7.2, 1.6], SENDAI.panel, { rest: 'ground' })
  b.box([x0 + 1.6, foot + 6.4, z0 - 1.6], [0.6, 1.0, 1.7], SENDAI.interior, { glow: true })
  platformDoor(b, p, x0, cz, 2.6, SENDAI.interior, SENDAI.roof)
}

function sendaiVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, SENDAI.fence)
  staffSteps(b, p, FURNITURE.granite)
  // Zelkovas: a tall trunk and a broad, layered crown, staggered along the street.
  for (const [x, z] of [
    [11.4, 46],
    [15.0, 53],
    [11.8, 60],
  ] as const) {
    // The lower crown opens upwards (a vase), the upper one closes it in a dome.
    tree(b, p, x, z, SENDAI.trunk, 3.6, SENDAI.leaf, [
      [4.6, 2.4, 4.6, -0.5],
      [4.0, 1.6, 6.5, 0.55],
    ])
  }
  // A low hedge along the street.
  standing(b, p, 8.6, 54, [0.9, 0.8, 16], SENDAI.leaf, 0, true)
}

function sendaiFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = SENDAI_HOUSE
  const foot = footAt(p, x0, x1)
  b.box([(x0 + x1) / 2, foot + 2.45, (z0 + z1) / 2], [x1 - x0, 4.9, z1 - z0], SENDAI.panel, { rest: 'ground', snow: true })
  b.box([x0 + 1.6, foot + 3.6, z0 - 1.6], [0.5, 7.2, 1.6], SENDAI.panel, { rest: 'ground' })
  b.box([13.2, p.ground(13.2) + 4.6, 53], [5.4, 3.0, 17], SENDAI.leaf, { snow: true })
}

// ——— Kawasaki · butterfly ———
// The works town: an industrial shed in ribbed sheet metal with a lit
// clerestory, roller doors and an outside steel stair, at the run-in end.
// Past the far end, a pipe rack on two portal frames and a squat tank.

const KAWASAKI = {
  canopy: { column: 0x7e8a86, steel: 0x58615f, sheet: 0x4a5052 },
  clad: 0x7f878a,
  rib: 0x666e71,
  plinth: 0x8a8780,
  roof: 0x4c5256,
  door: 0x4b5155,
  window: 0xf6eccc,
  stair: 0x5a6266,
  pipeA: 0x8d9497,
  pipeB: 0x86604a,
  tank: 0xa2a7a8,
  fence: 0x5d6368,
} as const

const KAWASAKI_HOUSE = [14.6, 23.8, -52, -27] as const

function kawasakiHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = KAWASAKI_HOUSE
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const h = 8.4
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, len], KAWASAKI.clad, { rest: 'ground' })
  b.box([cx, foot + 0.45, cz], [x1 - x0 + 0.16, 0.9, len + 0.16], KAWASAKI.plinth, { rest: 'ground' })
  // Ribs of the cladding on the track face, and the lit clerestory band under the eaves.
  for (let i = 0; i <= 8; i++) {
    b.box([x0 - 0.05, foot + (h - 0.1) / 2, z0 + 0.3 + ((len - 0.6) * i) / 8], [0.12, h - 0.1, 0.2], KAWASAKI.rib, { rest: 'ground' })
  }
  b.box([x0 - 0.06, foot + h - 1.0, cz], [0.1, 0.9, len - 1.2], KAWASAKI.window, { glow: true })
  // A low-pitched sheet roof.
  const pitch = 0.12
  const half = (x1 - x0) / 2 + 0.35
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * half) / 2, foot + h + 0.1 + (Math.tan(pitch) * half) / 2, cz], [half / Math.cos(pitch), 0.18, len + 0.5], KAWASAKI.roof, {
      rot: [0, 0, -s * pitch],
      snow: true,
    })
  }
  // Roller doors along the track face.
  for (const z of [-48, -40.5]) b.box([x0 - 0.07, foot + 1.8, z], [0.1, 3.6, 3.4], KAWASAKI.door, { rest: 'ground' })
  // The end the cab runs in towards: an outside stair to the office floor, its lit window.
  const sz = z0 - 0.6
  member(b, 21.9, foot - 0.05, 17.4, foot + 4.2, sz, 0.18, 1.0, KAWASAKI.stair, 'ground')
  b.box([16.6, foot + 4.2, sz], [1.8, 0.14, 1.1], KAWASAKI.stair)
  b.box([16.0, foot + 2.1, sz], [0.12, 4.2, 0.12], KAWASAKI.stair, { rest: 'ground' })
  b.box([16.6, foot + 5.2, z0 - 0.05], [1.1, 1.9, 0.1], KAWASAKI.window, { glow: true })
  b.box([20.4, foot + 6.4, z0 - 0.05], [3.4, 0.9, 0.1], KAWASAKI.window, { glow: true })
  platformDoor(b, p, x0, -30.5, 1.8, KAWASAKI.window, KAWASAKI.roof)
}

function kawasakiVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, KAWASAKI.fence)
  staffSteps(b, p, FURNITURE.granite)
  // The pipe rack: two portal frames, three pipes along the line.
  const rackY = 5.0
  const [px0, px1] = [8.8, 15.2]
  const f = Math.min(p.ground(px0), p.ground(px1)) - 0.1
  for (const z of [46, 58]) {
    for (const x of [px0, px1]) b.box([x, f + rackY / 2, z], [0.3, rackY, 0.3], KAWASAKI.stair, { rest: 'ground' })
    b.box([(px0 + px1) / 2, f + rackY + 0.15, z], [px1 - px0 + 0.4, 0.3, 0.3], KAWASAKI.stair)
  }
  ;[
    [9.8, 0.6, KAWASAKI.pipeA],
    [11.2, 0.45, KAWASAKI.pipeB],
    [13.4, 0.7, KAWASAKI.pipeA],
  ].forEach(([x, d, c]) => {
    b.cylinder([x, f + rackY + 0.3 + d / 2, 52], [d, 19, d], c, { rot: [Math.PI / 2, 0, 0] })
  })
  // A squat storage tank behind the rack.
  const tf = p.ground(19.5) - 0.1
  b.cylinder([19.5, tf + 2.3, 62], [5.2, 4.6, 5.2], KAWASAKI.tank, { rest: 'ground' })
  b.cylinder([19.5, tf + 4.7, 62], [4.6, 0.25, 4.6], KAWASAKI.clad, { snow: true })
}

function kawasakiFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = KAWASAKI_HOUSE
  const foot = footAt(p, x0, x1)
  b.box([(x0 + x1) / 2, foot + 4.4, (z0 + z1) / 2], [x1 - x0, 8.8, z1 - z0], KAWASAKI.clad, { rest: 'ground', snow: true })
  const f = Math.min(p.ground(8.8), p.ground(15.2)) - 0.1
  b.box([12, f + 2.8, 52], [6.8, 5.6, 14], KAWASAKI.stair, { rest: 'ground' })
  const tf = p.ground(19.5) - 0.1
  b.box([19.5, tf + 2.3, 62], [4.6, 4.6, 4.6], KAWASAKI.tank, { rest: 'ground' })
}

// ——— Himeji · butterfly ———
// The white heron's town, said soberly: white plaster walls on a dark stone
// base, a pent roof (庇) wrapped round the first floor and a dark tiled gable
// above — the castle's materials, no castle. Past the end, a tile-capped
// plaster wall (築地塀) and one pine.

const HIMEJI = {
  canopy: { column: 0x5f6568, steel: 0x474d51, sheet: 0x3e4347 },
  plaster: 0xe8e5dc,
  base: 0x57534e,
  tile: 0x3a3d42,
  timber: 0x33302c,
  window: 0xffcb8a,
  trunk: 0x4d3c2f,
  pine: 0x3d5a3b,
  fence: 0x5a5f63,
} as const

const HIMEJI_HOUSE = [14.6, 21.8, 7, 29] as const

function himejiHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = HIMEJI_HOUSE
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const h = 6.4
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, len], HIMEJI.plaster, { rest: 'ground' })
  b.box([cx, foot + 0.6, cz], [x1 - x0 + 0.3, 1.2, len + 0.3], HIMEJI.base, { rest: 'ground' })
  // The pent roof round the first floor, on the platform face and the run-in end.
  // Both fall AWAY from the wall: on the platform face the outside is −x, so a
  // positive z-rotation lifts the wall edge (a negative one tipped the rain into the wall).
  const pentY = foot + 3.5
  b.box([x0 - 0.55, pentY, cz], [1.2, 0.16, len + 1.2], HIMEJI.tile, { rot: [0, 0, 0.42], snow: true })
  b.box([cx, pentY, z0 - 0.55], [x1 - x0 + 1.2, 0.16, 1.2], HIMEJI.tile, { rot: [0.42, 0, 0], snow: true })
  b.box([x0 - 0.04, pentY - 0.45, cz], [0.1, 0.22, len], HIMEJI.timber)
  gableRoof(b, x0, x1, z0, z1, foot + h, 0.5, 0.7, HIMEJI.tile, HIMEJI.plaster)
  // Lattice windows: lit panes behind a dark timber bar.
  for (const z of [z0 + 4, z0 + 9, z0 + 17]) {
    for (const y of [2.4, 5.0]) {
      b.box([x0 - 0.03, foot + y, z], [0.08, 1.1, 1.8], HIMEJI.window, { glow: true })
      b.box([x0 - 0.06, foot + y, z], [0.06, 1.1, 0.1], HIMEJI.timber)
    }
  }
  // Two windows on the end the cab runs in towards.
  for (const x of [16.6, 19.8]) b.box([x, foot + 5.0, z0 - 0.03], [1.4, 1.0, 0.08], HIMEJI.window, { glow: true })
  platformDoor(b, p, x0, z0 + 13, 2.2, HIMEJI.window, HIMEJI.tile)
}

function himejiVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, HIMEJI.fence)
  staffSteps(b, p, HIMEJI.base)
  // The tile-capped plaster wall, on its stone footing.
  const wx = 14.2
  const f = standing(b, p, wx, 53, [0.62, 0.5, 20], HIMEJI.base)
  standing(b, p, wx, 53, [0.46, 2.3, 20], HIMEJI.plaster)
  for (const s of [-1, 1] as const) {
    b.box([wx + s * 0.32, f + 2.42, 53], [0.72, 0.12, 20.4], HIMEJI.tile, { rot: [0, 0, -s * 0.45], snow: true })
  }
  // One pine, its crowns in flat tiers.
  const px = 10.4
  const pz = 56
  const foot = p.ground(px) - 0.1
  b.cylinder([px, foot + 1.7, pz], [0.36, 3.4, 0.36], HIMEJI.trunk, { rest: 'ground', sides: 6 })
  for (const [dx, y, d] of [
    [-0.5, 3.2, 3.0],
    [0.4, 4.1, 2.4],
    [-0.1, 4.9, 1.6],
  ] as const) {
    // Cushion pads, wider at the base (a trained pine), not flat discs.
    b.cone([px + dx, foot + y, pz], [d, 0.6, d * 0.85], HIMEJI.pine, { snow: true, top: 0.6 })
  }
}

function himejiFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = HIMEJI_HOUSE
  const foot = footAt(p, x0, x1)
  b.box([(x0 + x1) / 2, foot + 3.2, (z0 + z1) / 2], [x1 - x0, 6.4, z1 - z0], HIMEJI.plaster, { rest: 'ground' })
  b.box([(x0 + x1) / 2, foot + 6.4 + 0.9, (z0 + z1) / 2], [x1 - x0 + 0.4, 1.8, z1 - z0 + 0.6], HIMEJI.tile, { snow: true })
  standing(b, p, 14.2, 53, [0.6, 2.5, 20], HIMEJI.plaster)
}

// ——— Ginza · butterfly ———
// A sober stone-clad office front of the 1930s kind: granite base, beige
// stone, a regular grid of tall windows and a heavy cornice — and no clock
// tower. It stands at the run-in end, so the approach reads "the capital".
// Past the far end, two of Ginza's willows in granite planters and one
// cast-iron street lamp.

const GINZA = {
  canopy: { column: 0xd4d3cd, steel: 0x6c7276, sheet: 0x4d5357 },
  stone: 0xcabfa7,
  stoneLight: 0xddd4c0,
  granite: 0x585550,
  window: 0xffe2b0,
  mullion: 0x4e4b46,
  willow: 0x8aa762,
  trunk: 0x4f4034,
  iron: 0x2b2d2f,
  lamp: 0xffe0a6,
  fence: 0x5d6368,
} as const

const GINZA_HOUSE = [14.6, 23.2, -50, -27] as const

function ginzaHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = GINZA_HOUSE
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const h = 11.2
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, len], GINZA.stone, { rest: 'ground' })
  b.box([cx, foot + 1.0, cz], [x1 - x0 + 0.2, 2.0, len + 0.2], GINZA.granite, { rest: 'ground' })
  b.box([cx, foot + h - 0.6, cz], [x1 - x0 + 0.2, 0.18, len + 0.2], GINZA.stoneLight)
  b.box([cx, foot + h + 0.2, cz], [x1 - x0 + 0.7, 0.4, len + 0.7], GINZA.stoneLight, { snow: true })
  // The window grid on the track face: three floors of six bays, a stone sill under each floor.
  for (const y of [4.0, 6.6, 9.0]) {
    b.box([x0 - 0.05, foot + y - 0.95, cz], [0.12, 0.12, len - 1.0], GINZA.stoneLight)
    for (let i = 0; i < 6; i++) {
      const z = z0 + 2.2 + ((len - 4.4) * i) / 5
      b.box([x0 - 0.03, foot + y, z], [0.08, 1.7, 1.3], GINZA.window, { glow: true })
    }
  }
  // The end the cab runs in towards: two tall windows over a granite door case.
  for (const x of [17.4, 20.4]) b.box([x, foot + 6.6, z0 - 0.03], [1.3, 5.6, 0.08], GINZA.window, { glow: true })
  b.box([18.9, foot + 1.5, z0 - 0.06], [2.6, 3.0, 0.12], GINZA.mullion, { rest: 'ground' })
  platformDoor(b, p, x0, -30.5, 2.4, GINZA.window, GINZA.granite)
}

function ginzaVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, GINZA.fence)
  staffSteps(b, p, GINZA.granite)
  for (const z of [47, 59]) {
    const x = 11.6
    standing(b, p, x, z, [1.6, 0.6, 1.6], GINZA.granite)
    // A willow: a slim trunk, and a crown that widens as it falls (three tiers, the skirt lowest).
    tree(b, p, x, z, GINZA.trunk, 3.4, GINZA.willow, [
      [3.1, 1.8, 3.0, 0.75],
      [2.5, 1.6, 4.6, 0.7],
      [1.6, 1.2, 5.8, 0.4],
    ])
  }
  const lx = 14.2
  const lf = p.ground(lx) - 0.1
  b.box([lx, lf + 0.25, 53], [0.5, 0.5, 0.5], GINZA.iron, { rest: 'ground' })
  b.cylinder([lx, lf + 2.3, 53], [0.16, 4.6, 0.16], GINZA.iron, { rest: 'ground', sides: 6 })
  b.box([lx, lf + 4.78, 53], [0.5, 0.4, 0.5], GINZA.lamp, { glow: true })
  b.box([lx, lf + 5.04, 53], [0.64, 0.12, 0.64], GINZA.iron, { snow: true })
}

function ginzaFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = GINZA_HOUSE
  const foot = footAt(p, x0, x1)
  b.box([(x0 + x1) / 2, foot + 5.7, (z0 + z1) / 2], [x1 - x0, 11.4, z1 - z0], GINZA.stone, { rest: 'ground', snow: true })
  for (const z of [47, 59]) b.box([11.6, p.ground(11.6) - 0.1 + 4.4, z], [2.6, 3.8, 2.6], GINZA.willow, { snow: true })
}

// ——— Yokohama · flat-portal ———
// The harbour: a lower storey in the red brick of the port warehouses and a
// white modern upper storey with a long ribbon window, under a thin flat
// roof, at the run-in end. Past the far end, stacked shipping containers and
// a stretch of brick quay wall.

const YOKOHAMA = {
  canopy: { column: 0xc9cdcf, steel: 0x6b7378, sheet: 0x555b60 },
  brick: 0x9a4b33,
  white: 0xdedcd5,
  stone: 0xe9e5db,
  granite: 0x6f6b66,
  window: 0xffdcaa,
  containerA: 0x8a4c3c,
  containerB: 0x4f6478,
  containerC: 0x66705a,
  bar: 0x2f3337,
  fence: 0x5d6368,
} as const

const YOKOHAMA_HOUSE = [14.6, 23.4, -54, -27] as const

function yokohamaHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = YOKOHAMA_HOUSE
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const brickH = 4.0
  const h = 7.8
  b.box([cx, foot + brickH / 2, cz], [x1 - x0, brickH, len], YOKOHAMA.brick, { rest: 'ground' })
  b.box([cx, foot + 0.5, cz], [x1 - x0 + 0.2, 1.0, len + 0.2], YOKOHAMA.granite, { rest: 'ground' })
  b.box([cx, foot + brickH + 0.12, cz], [x1 - x0 + 0.2, 0.24, len + 0.2], YOKOHAMA.stone)
  b.box([cx + 0.3, foot + (brickH + h) / 2 + 0.12, cz], [x1 - x0 - 0.6, h - brickH - 0.24, len - 0.6], YOKOHAMA.white)
  b.box([cx, foot + h + 0.12, cz], [x1 - x0 + 0.9, 0.24, len + 0.9], YOKOHAMA.stone, { snow: true })
  // The white storey's ribbon window, and tall brick windows below (lintels in white stone).
  b.box([x0 + 0.22, foot + 6.0, cz], [0.1, 1.2, len - 2.6], YOKOHAMA.window, { glow: true })
  for (let i = 0; i < 7; i++) {
    const z = z0 + 2 + ((len - 4) * i) / 6
    b.box([x0 - 0.03, foot + 2.85, z], [0.08, 1.8, 1.0], YOKOHAMA.window, { glow: true })
    b.box([x0 - 0.05, foot + 3.86, z], [0.1, 0.22, 1.3], YOKOHAMA.stone)
  }
  // The end the cab runs in towards: the ribbon window turns the corner; brick arcade below.
  b.box([cx + 0.3, foot + 6.0, z0 + 0.27], [x1 - x0 - 2.0, 1.2, 0.1], YOKOHAMA.window, { glow: true })
  for (const x of [17.0, 21.0]) b.box([x, foot + 2.85, z0 - 0.03], [1.6, 1.8, 0.08], YOKOHAMA.window, { glow: true })
  // A plant room on the roof, set back.
  b.box([cx + 2.4, foot + h + 1.0, cz + 4], [3.2, 1.6, 5.0], YOKOHAMA.white, { snow: true })
  platformDoor(b, p, x0, -30.5, 2.6, YOKOHAMA.window, YOKOHAMA.granite)
}

function yokohamaVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, YOKOHAMA.fence)
  staffSteps(b, p, YOKOHAMA.granite)
  // Two containers side by side and a third across them, doors towards the cab.
  const size = [2.44, 2.6, 6.1] as const
  const fA = standing(b, p, 10.4, 52, size, YOKOHAMA.containerA)
  const fB = standing(b, p, 13.0, 52.6, size, YOKOHAMA.containerB)
  const upper = Math.max(fA, fB) + 2.6
  b.box([11.7, upper + 1.3, 52.3], size, YOKOHAMA.containerC, { snow: true })
  for (const [x, f, z] of [
    [10.4, fA, 52],
    [13.0, fB, 52.6],
    [11.7, upper, 52.3],
  ] as const) {
    for (const dx of [-0.35, 0.35]) b.box([x + dx, f + 1.25, z - 3.08], [0.08, 2.5, 0.08], YOKOHAMA.bar, { rest: f === upper ? undefined : 'ground' })
  }
  // The quay wall, in the same brick as the building, with a white coping.
  const qf = standing(b, p, 17.2, 58, [0.8, 2.2, 16], YOKOHAMA.brick)
  b.box([17.2, qf + 2.28, 58], [1.0, 0.16, 16.2], YOKOHAMA.stone, { snow: true })
}

function yokohamaFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = YOKOHAMA_HOUSE
  const foot = footAt(p, x0, x1)
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  b.box([cx, foot + 2.0, cz], [x1 - x0, 4.0, z1 - z0], YOKOHAMA.brick, { rest: 'ground' })
  b.box([cx + 0.3, foot + 5.95, cz], [x1 - x0 - 0.6, 3.9, z1 - z0 - 0.6], YOKOHAMA.white, { snow: true })
  standing(b, p, 11.7, 52.3, [5.2, 5.2, 6.4], YOKOHAMA.containerB, 0, true)
}

// ——— Shizuoka · flat-portal ———
// Tea country under Fuji: a contemporary two-storey hall in pale concrete
// panel with deep vertical fins over its glazing. Past the end, rows of
// clipped tea hedges (茶畑) and a frost fan on its pole (防霜ファン).

const SHIZUOKA = {
  canopy: { column: 0xbdc2c2, steel: 0x6a7175, sheet: 0x53595d },
  panel: 0xc6c5bf,
  fin: 0xa9aaa4,
  plinth: 0x8e8c86,
  window: 0xfff0d2,
  tea: 0x46663a,
  teaTop: 0x5d8146,
  pole: 0x8a8f92,
  fan: 0x55595c,
  fence: 0x5d6368,
} as const

const SHIZUOKA_HOUSE = [14.6, 22.4, 12, 32] as const

function shizuokaHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = SHIZUOKA_HOUSE
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const h = 7.6
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, len], SHIZUOKA.panel, { rest: 'ground' })
  b.box([cx, foot + 0.4, cz], [x1 - x0 + 0.16, 0.8, len + 0.16], SHIZUOKA.plinth, { rest: 'ground' })
  b.box([cx, foot + h + 0.15, cz], [x1 - x0 + 0.5, 0.3, len + 0.5], SHIZUOKA.panel, { snow: true })
  // Two storeys of glazing behind a rank of deep fins.
  for (const [y, wh] of [
    [2.65, 1.5],
    [5.5, 1.9],
  ] as const) {
    b.box([x0 - 0.03, foot + y, cz], [0.08, wh, len - 1.6], SHIZUOKA.window, { glow: true })
  }
  for (let i = 0; i <= 9; i++) b.box([x0 - 0.3, foot + 3.7, z0 + 0.8 + ((len - 1.6) * i) / 9], [0.6, 7.4, 0.14], SHIZUOKA.fin, { rest: 'ground' })
  // The end the cab sees: one tall glazed slot.
  b.box([cx, foot + 4.6, z0 - 0.03], [1.6, 5.4, 0.08], SHIZUOKA.window, { glow: true })
  platformDoor(b, p, x0, cz, 2.4, SHIZUOKA.window, SHIZUOKA.fin)
}

function shizuokaVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, SHIZUOKA.fence)
  staffSteps(b, p, FURNITURE.granite)
  // The tea rows: clipped hedges along the line, rounded by a narrower top course.
  for (const x of [9.2, 11.0, 15.6, 17.4, 19.2]) {
    standing(b, p, x, 51, [1.3, 0.8, 18], SHIZUOKA.tea)
    standing(b, p, x, 51, [0.9, 1.0, 17.6], SHIZUOKA.teaTop, 0, true)
  }
  // The frost fan.
  const fx = 13.3
  const ff = p.ground(fx) - 0.1
  b.cylinder([fx, ff + 3.2, 54], [0.16, 6.4, 0.16], SHIZUOKA.pole, { rest: 'ground', sides: 6 })
  b.box([fx, ff + 6.5, 54], [0.4, 0.4, 0.9], SHIZUOKA.fan)
  b.cylinder([fx, ff + 6.5, 53.5], [1.5, 0.06, 1.5], SHIZUOKA.fan, { rot: [Math.PI / 2 - 0.35, 0, 0] })
}

function shizuokaFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = SHIZUOKA_HOUSE
  const foot = footAt(p, x0, x1)
  b.box([(x0 + x1) / 2, foot + 3.9, (z0 + z1) / 2], [x1 - x0, 7.8, z1 - z0], SHIZUOKA.panel, { rest: 'ground', snow: true })
  standing(b, p, 14.2, 51, [11.4, 1.0, 18], SHIZUOKA.tea, 0, true)
}

// ——— Shinsekai · flat-portal ———
// Old Osaka's Shōwa-era retro: a two-storey cream-tiled block whose ground
// floor is three little shops on the concourse — faded awnings, lit fascia
// sign boxes with no name on them — and no tower. Past the end, a string of
// red paper lanterns (提灯) over an alley stall.

const SHINSEKAI = {
  canopy: { column: 0x9aa1a4, steel: 0x5e656a, sheet: 0x4c5256 },
  tile: 0xd6cbb1,
  plinth: 0x7b6f60,
  cornice: 0xc0b498,
  awnings: [0x9a4b3e, 0xa8873f, 0x46706a],
  sign: 0xfff0c4,
  window: 0xffd79a,
  lantern: 0xcf5a3e,
  post: 0x3b3936,
  stall: 0xb9a888,
  fence: 0x5d6368,
} as const

const SHINSEKAI_HOUSE = [14.6, 21.2, 7, 27] as const

function shinsekaiHouse(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = SHINSEKAI_HOUSE
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const foot = footAt(p, x0, x1)
  const h = 7.0
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, len], SHINSEKAI.tile, { rest: 'ground' })
  b.box([cx, foot + 0.4, cz], [x1 - x0 + 0.16, 0.8, len + 0.16], SHINSEKAI.plinth, { rest: 'ground' })
  // A stepped parapet, the Shōwa-modern way, and a cornice line.
  b.box([cx, foot + h + 0.2, cz], [x1 - x0 + 0.3, 0.4, len + 0.3], SHINSEKAI.cornice, { snow: true })
  b.box([x0 + 1.2, foot + h + 0.9, z0 + 6], [0.3, 1.0, 7.0], SHINSEKAI.cornice, { snow: true })
  // Three shops: lit window under a faded awning, a lit sign box above it.
  // The awnings rise towards the wall (outside is −x), like the Himeji pent.
  ;[z0 + 4, z0 + 10, z0 + 16].forEach((z, i) => {
    b.box([x0 - 0.03, foot + 2.85, z], [0.08, 1.8, 4.4], SHINSEKAI.window, { glow: true })
    b.box([x0 - 0.5, foot + 4.0, z], [1.1, 0.1, 4.8], SHINSEKAI.awnings[i], { rot: [0, 0, 0.38], snow: true })
    b.box([x0 - 0.16, foot + 4.85, z], [0.3, 0.8, 4.6], SHINSEKAI.sign, { glow: true })
  })
  // Upper floor windows, and a lit sign box on the end the cab runs in towards.
  for (let i = 0; i < 6; i++) b.box([x0 - 0.03, foot + 6.15, z0 + 2 + ((len - 4) * i) / 5], [0.08, 0.9, 1.4], SHINSEKAI.window, { glow: true })
  b.box([cx, foot + 4.85, z0 - 0.16], [4.4, 0.8, 0.3], SHINSEKAI.sign, { glow: true })
  platformDoor(b, p, x0, z0 + 13, 1.8, SHINSEKAI.window, SHINSEKAI.plinth)
}

function shinsekaiVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, SHINSEKAI.fence)
  staffSteps(b, p, FURNITURE.granite)
  // Two posts and the wire between them, five lanterns hung along it.
  const x = 11.6
  const f = p.ground(x) - 0.1
  for (const z of [45, 59]) b.cylinder([x, f + 1.9, z], [0.16, 3.8, 0.16], SHINSEKAI.post, { rest: 'ground', sides: 6 })
  b.box([x, f + 3.66, 52], [0.05, 0.05, 14], SHINSEKAI.post)
  for (let i = 0; i < 5; i++) b.cylinder([x, f + 3.18, 47 + i * 2.5], [0.62, 0.86, 0.62], SHINSEKAI.lantern, { glow: true })
  // The alley stall: a cream booth under a short awning, its window lit.
  const sx = 15.4
  const sf = standing(b, p, sx, 52, [2.6, 3.0, 3.2], SHINSEKAI.stall)
  b.box([sx, sf + 3.1, 52], [3.0, 0.16, 3.6], SHINSEKAI.awnings[0], { snow: true })
  b.box([sx - 1.32, sf + 2.25, 52], [0.06, 0.7, 2.2], SHINSEKAI.window, { glow: true })
  // Its lit sign box over the counter, on the face the cab looks at — no name on it.
  b.box([sx, sf + 2.6, 50.3], [2.4, 0.6, 0.2], SHINSEKAI.sign, { glow: true })
  b.cylinder([sx - 0.9, sf + 2.25, 50.2], [0.5, 0.7, 0.5], SHINSEKAI.lantern, { glow: true })
  b.cylinder([sx + 0.9, sf + 2.25, 50.2], [0.5, 0.7, 0.5], SHINSEKAI.lantern, { glow: true })
}

function shinsekaiFar(b: KitBuilder, p: StationKitParams) {
  const [x0, x1, z0, z1] = SHINSEKAI_HOUSE
  const foot = footAt(p, x0, x1)
  b.box([(x0 + x1) / 2, foot + 3.6, (z0 + z1) / 2], [x1 - x0, 7.2, z1 - z0], SHINSEKAI.tile, { rest: 'ground', snow: true })
  standing(b, p, 15.4, 52, [3.0, 3.2, 3.6], SHINSEKAI.stall)
}

/** The rear railing opens along a building's platform face (nothing to open for one past the platform start). */
const openingFor = (house: readonly [number, number, number, number]) => [house[2] - 0.6, house[3] + 0.6] as const

// Keep the physical roof and all its fixture anchors. Only the buildings,
// windows and street beyond the end of the platform follow the sign.
const localScenes = {
  himeji: { style: HIMEJI.canopy, opening: openingFor(HIMEJI_HOUSE), house: himejiHouse, vignette: himejiVignette, far: himejiFar },
  yokohama: { style: YOKOHAMA.canopy, opening: openingFor(YOKOHAMA_HOUSE), house: yokohamaHouse, vignette: yokohamaVignette, far: yokohamaFar },
  otaru: { style: OTARU.canopy, opening: [8.4, 29.6], house: otaruHouse, vignette: otaruVignette, far: otaruFar },
  shinsekai: { style: SHINSEKAI.canopy, opening: openingFor(SHINSEKAI_HOUSE), house: shinsekaiHouse, vignette: shinsekaiVignette, far: shinsekaiFar },
} as const

function localTerminal(canopy: Canopy, site: keyof typeof localScenes) {
  const identity = STATIONS.find(s => s.id === site)?.placeId
  const scene = GFX.places && identity && Object.hasOwn(localScenes, identity)
    ? localScenes[identity as keyof typeof localScenes] : localScenes[site]
  return terminalRecipe({ canopy, ...scene })
}

const buildings = {
  tokyo,
  yokohama: localTerminal(PORTAL, 'yokohama'),
  sendai: terminalRecipe({
    canopy: BUTTERFLY,
    style: SENDAI.canopy,
    opening: openingFor(SENDAI_HOUSE),
    house: sendaiHouse,
    vignette: sendaiVignette,
    far: sendaiFar,
  }),
  otaru: localTerminal(TRUSS, 'otaru'),
  shizuoka: terminalRecipe({
    canopy: PORTAL,
    style: SHIZUOKA.canopy,
    opening: openingFor(SHIZUOKA_HOUSE),
    house: shizuokaHouse,
    vignette: shizuokaVignette,
    far: shizuokaFar,
  }),
  kawasaki: terminalRecipe({
    canopy: BUTTERFLY,
    style: KAWASAKI.canopy,
    opening: openingFor(KAWASAKI_HOUSE),
    house: kawasakiHouse,
    vignette: kawasakiVignette,
    far: kawasakiFar,
  }),
  himeji: localTerminal(BUTTERFLY, 'himeji'),
  shinsekai: localTerminal(PORTAL, 'shinsekai'),
  ginza: terminalRecipe({
    canopy: BUTTERFLY,
    style: GINZA.canopy,
    opening: openingFor(GINZA_HOUSE),
    house: ginzaHouse,
    vignette: ginzaVignette,
    far: ginzaFar,
  }),
}

export const family: StationKitFamilyModule = {
  family: 'terminal',
  recipes: {
    ...buildings,
    'mito': buildings.otaru,
    'morioka': buildings.sendai,
    'tottori': buildings.shinsekai,
  },
}
