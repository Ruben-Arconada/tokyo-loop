import {
  addBench,
  addClock,
  addHangingSignRods,
  addLampHousings,
  addNameBoardMount,
  type KitBuilder,
  type StationKitFamilyModule,
  type StationKitParams,
  type StationKitRecipe,
} from '../stationKitRecipe.ts'
import { GFX } from '../gfxFlags.ts'

// ————————————————————————————————————————————————————————————————
// YOUTH family (the young, loud districts): Hiroshima, Fushimi Inari,
// Chūkagai, Dōtonbori. Written against stationkit/terminal.ts — same rules,
// same frame (unsigned x towards the platform, y over the rail head, +z the
// departure end). Read that file first; this one only explains what differs.
//
// Two canopies, chosen so they can never be mistaken for each other or for a
// business gable, from the cab at 300 u or in the grey CCTV:
//   1 'sawtooth' — two north-light teeth on a TWO-row steel portal, running
//     the length of the platform: end-on, as the driver meets it, |\|\.
//     The glazed risers face the track and glow softly at night. Hiroshima
//     and Fushimi Inari.
//   2 'blade'    — ONE row of round columns, each with a pair of raking arms,
//     carrying a single flat plate barely thicker than its edge band. No
//     ridge, no fall, nothing above it: a line drawn across the town.
//     Chūkagai and Dōtonbori.
//
// Youth is one of the two districts allowed a SATURATED accent
// (FAMILY_SATURATED_ACCENT), and each station gets its own — one colour per
// canopy, on its edge bands and nowhere else on the roof. The district's
// shared pink would make the four stops one stop. What tells siblings apart
// beyond that is the station building and the departure vignette (Haruto):
//   · Hiroshima: cream concrete block with the city tram's green band.
//   · Fushimi Inari: white plaster and grey tile, vermilion only as the
//     building's trim. NO torii, no gate, no shrine anything within 20 u of
//     the platform edge — the town's allegory is a colour, behind the platform.
//   · Chūkagai: a patterned-tile station front (jade and cream). No dragon,
//     no paifang, nothing on the canopy.
//   · Dōtonbori: a dark block hung with abstract lit sign boxes. No brand, no
//     mascot, no lettering; and none of that light past the platform end,
//     where the driver looks for signals (C16).
// No dice are rolled: every stop is authored, so there is nothing for
// `p.rng` to decide that a rail fan would not notice.
// ————————————————————————————————————————————————————————————————

/** Track-side edge of both canopies (gálibo is 2.2; the platform edge is 3). */
const EAVE_IN = 4.05
const ROOF_LEN = 70
const ROOF_Z0 = -ROOF_LEN / 2

const STEEL = {
  column: 0xd9dbd8,
  frame: 0x8c9196,
  dark: 0x4f555b,
  sheet: 0x9aa1a6,
  /** Under the sawtooth's sheets (kitReading): dark, so the glazing is the bright band. */
  lining: 0x3a4046,
  soffit: 0xe8e6df,
  glass: 0xbfd6e0,
  /** The lit strip under each north light: warm, low, a lamp seen through frosted glass. */
  glazingGlow: 0xffe2b0,
  bench: 0x5e6670,
  clockFace: 0xf3efe4,
  fence: 0x5d6368,
  concrete: 0xb0aca2,
  granite: 0x6f6b66,
  hut: 0x9a958a,
  slate: 0x3a3e43,
  window: 0xffd79a,
} as const

// ——— Subvariant 1 · 'sawtooth' ———
// Two north-light teeth side by side across the platform, running its whole
// length: seen end-on — which is how the driver meets a station — the canopy
// is the factory roof every child draws, |\|\. A first version ran the teeth
// across the platform instead, repeating along it; from the exterior camera
// it was a perfect saw, but from the cab at 120 u it foreshortened into a
// flat block, and the cab is where a station is recognised.
//
// Each tooth rises at its track-side edge in a glazed riser and falls away
// from the track. So the glass faces the arriving train at a raking angle,
// and the lit strip at the foot of each riser draws two long soft lines at
// night. Two column rows (the blade has one): the valley gutter between the
// teeth carries row A, the lamps and the のりば boards; row B stands near the
// back edge.

/** The teeth: track-side eave, the valley between them, the back eave. */
const SAW_IN = 4.1
const SAW_VALLEY_X = 8.55
const SAW_OUT = 13.0
/** Row A under the valley; row B near the back. Overhang from them: 4.45 to the track side. */
const SAW_ROW_A = SAW_VALLEY_X
const SAW_ROW_B = 12.6
/**
 * Off the lamps (z = 0, ±14, ±28, x 8.5 — they hang between row A's columns
 * from the gutter) and off the CCTV's sight lines to the door queues, which
 * cross row A shallowly (≈ 4 u of z per u of x, so a 0.3 column shades over
 * a metre of them). Nothing between z −23 and −10: a row-B column there
 * stands right in front of the lens (x 12.2, z −22) and alone hid 14 % of
 * its view. Hence the uneven, symmetric rhythm 8.5 · 15 · 19 · 15 · 8.5.
 */
const SAW_COLUMN_ZS = [-33, -24.5, -9.5, 9.5, 24.5, 33]
/** Column heads = underside of the gutters and tie beams. */
const SAW_COLUMN_TOP = 6.1
/** Top of the gutters: where every sheet lands and every riser starts. */
const SAW_LOW = 6.4
/** Ridge: 2.0 over the gutters (≈ 24°; a shallow tooth reads as a slab from 120 u). */
const SAW_HIGH = 8.4
/** Valley gutter width: wide enough to carry the lamps and both rods of each のりば board. */
const SAW_GUTTER_W = 1.35
/** The accent band on the track-side eave; the LED strip and the name board hang from it. */
const SAW_FASCIA_BOT = 5.95

/** A straight member between two points in the x–y plane at depth z. */
function member(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d: number, color: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, t, d], color, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] })
}

/**
 * Sheets stop 0.02 short of each roof end. Their low edge dips into the
 * gutter (and the back eave band) and their high edge into the ridge rail,
 * and those run the full ROOF_LEN: at equal lengths the overlapping end faces
 * shared a plane and z-fought on the |\|\ end the driver looks at.
 */
const SAW_SHEET_LEN = ROOF_LEN - 0.04

/**
 * One tooth's sheet, from its ridge at x0 down to the gutter at x1, thickness
 * under the line. `below` sinks it that much further along the normal: the
 * lining under a sheet is a second, thinner one hung just beneath it.
 */
function sawSheet(b: KitBuilder, x0: number, x1: number, thick: number, color: number, below = 0, trim = 0) {
  const run = x1 - x0
  const fall = SAW_HIGH - SAW_LOW
  const n = Math.hypot(run, fall)
  // `trim` shortens it from the ridge end along the same line (so a lining
  // stops short of the glazed riser instead of poking through it).
  const f0 = trim / run
  const mx = x0 + run * (f0 + 1) / 2
  const my = SAW_HIGH - fall * (f0 + 1) / 2
  // Offset the box half its thickness along the sheet's normal, so its top face is the roof line.
  const off = below + thick / 2
  const cx = mx - (off * fall) / n
  const cy = my - (off * run) / n
  b.box([cx, cy, 0], [n * (1 - f0), thick, SAW_SHEET_LEN], color, { rot: [0, 0, -Math.atan2(fall, run)], snow: below === 0, role: 'roof' })
}

function sawtoothCanopy(b: KitBuilder, p: StationKitParams, accent: number) {
  const top = p.geom.top
  const rise = SAW_HIGH - SAW_LOW

  for (const x of [SAW_ROW_A, SAW_ROW_B]) {
    for (const z of SAW_COLUMN_ZS) {
      b.box([x, (top + SAW_COLUMN_TOP) / 2, z], [0.3, SAW_COLUMN_TOP - top, 0.3], STEEL.column, { rest: 'slab', role: 'column' })
      b.box([x, top + 0.03, z], [0.56, 0.06, 0.56], STEEL.frame, { rest: 'slab' })
    }
  }

  // Gutters along the run: the valley one (lamps and boards hang from it) and the back one.
  b.box([SAW_VALLEY_X, (SAW_COLUMN_TOP + SAW_LOW) / 2, 0], [SAW_GUTTER_W, SAW_LOW - SAW_COLUMN_TOP, ROOF_LEN], STEEL.frame, { role: 'roof' })
  b.box([SAW_OUT - 0.2, (SAW_FASCIA_BOT + SAW_LOW) / 2, 0], [0.4, SAW_LOW - SAW_FASCIA_BOT, ROOF_LEN], accent, { snow: true, role: 'roof' })
  // The accent on the track side: the band the driver reads the station's colour from.
  b.box([SAW_IN + 0.17, (SAW_FASCIA_BOT + SAW_LOW) / 2, 0], [0.34, SAW_LOW - SAW_FASCIA_BOT, ROOF_LEN], accent, { snow: true, role: 'roof' })

  // The two teeth: glazed riser, ridge rail, sheet; a lit strip at the foot of each riser.
  for (const [x0, x1] of [
    [SAW_IN, SAW_VALLEY_X],
    [SAW_VALLEY_X, SAW_OUT],
  ] as const) {
    const xr = x0 + 0.12
    b.box([xr, (SAW_LOW + SAW_HIGH) / 2 + 0.02, 0], [0.05, rise - 0.16, ROOF_LEN - 0.4], STEEL.glass, { glass: true })
    // 0.4 tall: a thinner strip hid behind the 0.45 eave band from the cab's eye height.
    b.box([xr + 0.12, SAW_LOW + 0.22, 0], [0.12, 0.4, ROOF_LEN - 1], STEEL.glazingGlow, { glow: true })
    b.box([xr, SAW_HIGH - 0.02, 0], [0.2, 0.16, ROOF_LEN], STEEL.dark, { snow: true, role: 'roof' })
    sawSheet(b, x0 + 0.02, x1, 0.12, STEEL.sheet)
    // A dark lining under each sheet. From below — the platform camera, in
    // monochrome — the pale sheets and the glazing were one grey, and the
    // sawtooth read as the blade or the folded plate (blind test). Lined,
    // the teeth are what a north-light roof is from underneath: dark
    // slopes, each ending in a bright band of glazing.
    if (GFX.kitReading) sawSheet(b, x0 + 0.02, x1, 0.05, STEEL.lining, 0.12, 0.3)
    // Riser mullions every 7 u: the glass reads as a glazed wall, not a gap.
    for (let k = 0; k <= 10; k++) {
      const z = ROOF_Z0 + 0.2 + k * ((ROOF_LEN - 0.4) / 10)
      b.box([xr, (SAW_LOW + SAW_HIGH) / 2, z], [0.09, rise, 0.09], STEEL.dark)
    }
  }

  // A portal frame over every column pair, and at both ends of the roof: the
  // tie beam, and a rafter under each sheet. These draw the |\|\ end-on.
  for (const z of [ROOF_Z0 + 0.25, ...SAW_COLUMN_ZS, -ROOF_Z0 - 0.25]) {
    b.box([(SAW_IN + SAW_OUT) / 2, SAW_COLUMN_TOP + 0.1, z], [SAW_OUT - SAW_IN - 0.3, 0.2, 0.18], STEEL.frame)
    member(b, SAW_IN + 0.2, SAW_HIGH - 0.22, SAW_VALLEY_X - 0.5, SAW_LOW + 0.02, z, 0.18, 0.18, STEEL.frame)
    member(b, SAW_VALLEY_X + 0.2, SAW_HIGH - 0.22, SAW_OUT - 0.45, SAW_LOW + 0.02, z, 0.18, 0.18, STEEL.frame)
  }

  addLampHousings(b, p, SAW_COLUMN_TOP, STEEL.dark)
  addHangingSignRods(b, p, SAW_COLUMN_TOP, STEEL.dark)
  addNameBoardMount(b, p, SAW_FASCIA_BOT, STEEL.dark, STEEL.dark)
  addClock(b, SAW_ROW_A, 5.15, 3.5, SAW_COLUMN_TOP, STEEL.clockFace, STEEL.dark)
}

/** Fixtures under the sawtooth: lamps stay at 0.2.3's x (under the valley gutter); boards move onto its axis; LED under the eave band. */
const sawtoothAnchors = () => ({
  ledStrip: [SAW_IN + 0.17, SAW_FASCIA_BOT - 0.035, 0] as const,
  hangingSigns: [-18, 18].map((z) => [SAW_VALLEY_X, 5.45, z] as const),
})

function sawtoothLod1(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  sawSheet(b, SAW_IN, SAW_VALLEY_X, 0.24, STEEL.sheet)
  sawSheet(b, SAW_VALLEY_X, SAW_OUT, 0.24, STEEL.sheet)
  // Risers solid here (LOD1 has no glass): pale, the colour the glazing reads at distance.
  for (const x0 of [SAW_IN, SAW_VALLEY_X]) {
    b.box([x0 + 0.12, (SAW_LOW + SAW_HIGH) / 2, 0], [0.12, SAW_HIGH - SAW_LOW, ROOF_LEN], STEEL.glass, { role: 'roof' })
  }
  for (const x of [SAW_ROW_A, SAW_ROW_B]) {
    for (const z of [-9.5, 9.5]) b.box([x, (top + SAW_LOW) / 2, z], [0.3, SAW_LOW - top, 0.3], STEEL.column, { rest: 'slab', role: 'column' })
  }
}

// ——— Subvariant 2 · 'blade' ———

const BLADE_ROW = 8.5
/**
 * Four columns, 20 apart: between the lamps (0, ±14, ±28), off the CCTV's
 * sight lines to the doors, and none level with the camera — a shaft and its
 * two arms at z ≈ −20 alone hid 11 % of the CCTV view. The long bays are the
 * point of a blade anyway: a deep spine and a thin plate, few supports.
 */
const BLADE_COLUMN_ZS = [-30, -10, 10, 30]
/** 4.45 either side of the row: the contract's 4.5, kept. */
const BLADE_EAVE_OUT = BLADE_ROW + (BLADE_ROW - EAVE_IN)
const BLADE_COLUMN_TOP = 6.15
const BLADE_SPINE_BOT = 6.15
const BLADE_BOT = 6.5
const BLADE_TOP = 6.68
/** Edge band: deeper than the plate, so the plate itself reads as a knife edge behind it. */
const BLADE_BAND_H = 0.32

function bladeCanopy(b: KitBuilder, p: StationKitParams, accent: number) {
  const top = p.geom.top
  const span = BLADE_EAVE_OUT - EAVE_IN
  const cx = (EAVE_IN + BLADE_EAVE_OUT) / 2
  // From below, the blade's arms and spine were pale on a pale soffit: the
  // plate read as a flat white ceiling on poles, the sawtooth's or the
  // folded plate's twin in the grey camera (blind test). Dark, they draw
  // the one thing only the blade has: a single spine with a Y at each column.
  const arm = GFX.kitReading ? STEEL.dark : STEEL.column
  const spine = GFX.kitReading ? STEEL.dark : STEEL.frame

  for (const z of BLADE_COLUMN_ZS) {
    b.cylinder([BLADE_ROW, (top + BLADE_COLUMN_TOP) / 2, z], [0.42, BLADE_COLUMN_TOP - top, 0.42], STEEL.column, { rest: 'slab', role: 'column' })
    b.box([BLADE_ROW, top + 0.03, z], [0.6, 0.06, 0.6], STEEL.frame, { rest: 'slab' })
    // Two raking arms from the shaft out under the plate: the V that makes
    // one row of columns read as a structure and not as a row of poles.
    for (const s of [-1, 1] as const) {
      const x0 = BLADE_ROW
      const y0 = 5.25
      const x1 = BLADE_ROW + s * 3.2
      const y1 = BLADE_BOT - 0.08
      const len = Math.hypot(x1 - x0, y1 - y0)
      b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, 0.16, 0.2], arm, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] })
    }
  }
  // Spine along the row (the lamps hang from it), the plate, its two edge bands.
  b.box([BLADE_ROW, (BLADE_SPINE_BOT + BLADE_BOT) / 2, 0], [0.5, BLADE_BOT - BLADE_SPINE_BOT, ROOF_LEN], spine)
  // Two layers so the plate has two faces: a pale soffit the lamps light from
  // below (it is what the CCTV and the waiting passenger see), a grey membrane on top.
  const mid = BLADE_BOT + 0.1
  b.box([cx, (BLADE_BOT + mid) / 2, 0], [span - 0.3, mid - BLADE_BOT, ROOF_LEN], STEEL.soffit, { role: 'roof' })
  b.box([cx, (mid + BLADE_TOP) / 2, 0], [span - 0.3, BLADE_TOP - mid, ROOF_LEN], STEEL.sheet, { snow: true, role: 'roof' })
  for (const x of [EAVE_IN + 0.08, BLADE_EAVE_OUT - 0.08]) {
    b.box([x, BLADE_TOP - BLADE_BAND_H / 2 + 0.04, 0], [0.16, BLADE_BAND_H, ROOF_LEN], accent, { snow: true, role: 'roof' })
  }
  // Plate ends, so the blade has a face when seen end-on from the cab. They
  // stand 0.02 proud of the plate: flush, the band's outer face and the
  // plate's end face shared a plane and the accent z-fought the soffit.
  for (const z of [ROOF_Z0 + 0.06, -ROOF_Z0 - 0.06]) {
    b.box([cx, BLADE_TOP - BLADE_BAND_H / 2 + 0.04, z], [span - 0.3, BLADE_BAND_H, 0.16], accent, { snow: true })
  }

  addLampHousings(b, p, BLADE_SPINE_BOT, STEEL.dark)
  addHangingSignRods(b, p, BLADE_BOT, STEEL.dark)
  addNameBoardMount(b, p, BLADE_BOT, STEEL.dark, STEEL.dark)
  addClock(b, BLADE_ROW, 5.3, 3.5, BLADE_SPINE_BOT, STEEL.clockFace, STEEL.dark)
}

function bladeLod1(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const cx = (EAVE_IN + BLADE_EAVE_OUT) / 2
  b.box([cx, (BLADE_BOT + BLADE_TOP) / 2 + 0.02, 0], [BLADE_EAVE_OUT - EAVE_IN, BLADE_TOP - BLADE_BOT + 0.15, ROOF_LEN], STEEL.soffit, { snow: true, role: 'roof' })
  for (const z of BLADE_COLUMN_ZS) b.box([BLADE_ROW, (top + BLADE_BOT) / 2, z], [0.42, BLADE_BOT - top, 0.42], STEEL.column, { rest: 'slab', role: 'column' })
}

// ——— What every youth stop shares under its canopy ———

/** Benches, a wayfinding totem behind the platform camera, the rear railing with its gap at the building door. */
function platformFurniture(b: KitBuilder, p: StationKitParams, doorZ: number, totem: number) {
  const top = p.geom.top
  addBench(b, p, 10.6, -14.8, STEEL.bench, STEEL.frame)
  addBench(b, p, 10.6, 11.5, STEEL.bench, STEEL.frame)
  b.box([11.0, top + 1.0, -30], [0.12, 2.0, 1.4], totem, { rest: 'slab' })
  const fenceX = p.geom.outer - 0.15
  const runs: [number, number][] = [
    [-34.8, doorZ - 2.4],
    [doorZ + 2.4, 34.8],
  ]
  for (const [z0, z1] of runs) {
    if (z1 - z0 < 1) continue
    for (const y of [top + 0.55, top + 1.1]) b.box([fenceX, y, (z0 + z1) / 2], [0.05, 0.06, z1 - z0], STEEL.fence)
    const posts = Math.max(1, Math.round((z1 - z0) / 7.5))
    for (let i = 0; i <= posts; i++) b.box([fenceX, top + 0.575, z0 + ((z1 - z0) * i) / posts], [0.08, 1.15, 0.08], STEEL.fence, { rest: 'slab' })
  }
}

/** The station building's box on the ground behind the platform; returns its foot. */
function buildingBody(b: KitBuilder, p: StationKitParams, x0: number, x1: number, z0: number, z1: number, h: number, color: number) {
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  b.box([(x0 + x1) / 2, foot + h / 2, (z0 + z1) / 2], [x1 - x0, h, z1 - z0], color, { rest: 'ground' })
  return foot
}

/** The entrance on the platform side: a lit doorway under a small hood, and a step up from the slab. */
function platformEntrance(b: KitBuilder, p: StationKitParams, x0: number, z: number, hood: number) {
  const top = p.geom.top
  b.box([x0 - 0.03, top + 1.2, z], [0.08, 2.4, 2.2], STEEL.window, { glow: true })
  b.box([x0 - 0.6, top + 2.75, z], [1.3, 0.14, 3.0], hood, { snow: true })
  b.box([x0 - 0.3, top - 0.1, z], [0.7, 0.2, 2.4], STEEL.granite)
}

/** End railing and staff steps: the part of every departure vignette that is pure railway. */
function platformEnd(b: KitBuilder, p: StationKitParams, stepsX: number) {
  const top = p.geom.top
  const endZ = p.geom.len / 2 - 0.15
  for (const y of [top + 0.55, top + 1.1]) b.box([8.95, y, endZ], [9.7, 0.06, 0.05], STEEL.fence)
  for (const x of [4.2, 7.6, 11.0, 13.8]) b.box([x, top + 0.575, endZ], [0.08, 1.15, 0.08], STEEL.fence, { rest: 'slab' })
  const g = p.ground(stepsX)
  ;[0.78, 0.36, -0.06].forEach((stepTop, i) => {
    const foot = g - 0.12
    b.box([stepsX, (stepTop + foot) / 2, 35.4 + i * 0.8], [1.2, stepTop - foot, 0.8], STEEL.granite, { rest: 'ground' })
  })
}

/**
 * How a station's relay hut is built. The four youth stations used to share
 * one hut, differing only by a grey; seen from the stopped cab (it stands in
 * the windscreen, end-on, 19 u ahead) they read as one copy-pasted box. Real
 * relay huts differ by line and decade, so each station gets its own height,
 * length, roof form and door — all boxes, no new dice.
 *
 *   'lean-to-in'  a single pitch falling towards the line (eave over the door)
 *   'lean-to-out' a single pitch falling away from it, with a deep front eave
 *   'parapet'     a flat roof behind a tiled parapet band (a newer cabin)
 *   'vented'      tall and flat-roofed, with a louvred vent box on top
 */
type HutForm = 'lean-to-in' | 'lean-to-out' | 'parapet' | 'vented'

interface HutStyle {
  form: HutForm
  /** Wall height over its foot, and length along the line. */
  height: number
  length: number
  body: number
  roof: number
  door: number
}

/** A relay hut beside the line past the platform end, in the station's own style. No signal, nothing lit. */
function relayHut(b: KitBuilder, p: StationKitParams, z: number, h: HutStyle) {
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  const top = hg + h.height
  b.box([10.7, hg + h.height / 2, z], [3.4, h.height, h.length], h.body, { rest: 'ground' })
  b.box([8.98, hg + 0.85, z], [0.06, 1.7, 0.9], h.door, { rest: 'ground' })
  switch (h.form) {
    case 'lean-to-in':
    case 'lean-to-out': {
      // Pitch 0.16 rad: the old 0.06 was flat from any distance.
      const s = h.form === 'lean-to-in' ? 1 : -1
      const pitch = s * 0.16
      b.box([10.7, top + 0.2, z], [3.9, 0.18, h.length + 0.4], h.roof, { rot: [0, 0, pitch], snow: true })
      // The wedge between the flat wall top and the pitched sheet, in the
      // body's colour: without it the high side of the roof floats 0.38 u
      // over the wall and the sky shows through the gable (reviewer capture,
      // end-on from the line). A box with the roof's pitch, hung just under
      // the sheet and deep enough to bury its low edge in the wall; a hair
      // shorter than the walls so its gable faces never fight theirs.
      const drop = 0.09 + 0.25
      b.box([10.7 + Math.sin(pitch) * drop, top + 0.2 - Math.cos(pitch) * drop, z], [3.3, 0.5, h.length - 0.02], h.body, { rot: [0, 0, pitch] })
      if (h.form === 'lean-to-out') {
        // A hood over the door: the low side is away from the line, so the door needs its own.
        b.box([8.7, hg + 2.0, z], [0.7, 0.1, 1.5], h.roof, { snow: true })
      }
      break
    }
    case 'parapet':
      // One solid block: anything inside it (an earlier "roof deck") is never seen.
      b.box([10.7, top + 0.22, z], [3.6, 0.44, h.length + 0.2], h.roof, { snow: true })
      break
    case 'vented':
      b.box([10.7, top + 0.08, z], [3.6, 0.16, h.length + 0.2], h.roof, { snow: true })
      b.box([10.9, top + 0.5, z], [1.4, 0.7, 1.4], h.body)
      b.box([10.9, top + 0.9, z], [1.7, 0.1, 1.7], h.roof, { snow: true })
      for (const dy of [0.32, 0.5, 0.68]) b.box([10.18, top + dy, z], [0.04, 0.06, 1.3], STEEL.slate)
      break
  }
}

// ——— The four stations ———

const HIROSHIMA = {
  /** Tram green: the colour the city's streetcars have worn for decades, not a club's. */
  accent: 0x10a37a,
  cream: 0xe8e0cb,
  band: 0x2e7a50,
  roof: 0x5b6166,
} as const

/** Hiroshima: a cream concrete block with a green band and a ribbon of lit windows. */
function hiroshimaBuilding(b: KitBuilder, p: StationKitParams) {
  const H = HIROSHIMA
  const [x0, x1, z0, z1] = [14.6, 22.8, 6, 30]
  const cz = (z0 + z1) / 2
  const foot = buildingBody(b, p, x0, x1, z0, z1, 7.6, H.cream)
  const cx = (x0 + x1) / 2
  b.box([cx, foot + 7.75, cz], [x1 - x0 + 0.3, 0.3, z1 - z0 + 0.3], H.roof, { snow: true })
  b.box([cx, foot + 7.35, cz], [x1 - x0 + 0.1, 0.22, z1 - z0 + 0.1], H.band)
  b.box([cx, foot + 3.3, cz], [x1 - x0 + 0.1, 0.35, z1 - z0 + 0.1], H.band)
  // Ribbon windows: one long lit band per floor on the platform face.
  b.box([x0 - 0.03, foot + 5.4, cz + 1.5], [0.08, 1.2, z1 - z0 - 5], STEEL.window, { glow: true })
  b.box([x0 - 0.05, foot + 6.1, cz + 1.5], [0.12, 0.12, z1 - z0 - 4.6], H.band)
  b.box([x0 - 0.03, p.geom.top + 1.4, 24.5], [0.08, 1.4, 7], STEEL.window, { glow: true })
  platformEntrance(b, p, x0, 12.5, H.band)
}

function hiroshimaVignette(b: KitBuilder, p: StationKitParams) {
  platformEnd(b, p, 13.0)
  relayHut(b, p, 46, { form: 'lean-to-in', height: 2.8, length: 3.6, body: 0xd4cdb6, roof: HIROSHIMA.roof, door: HIROSHIMA.band })
  // A bicycle shelter beyond the hut, green-roofed: the town's everyday. Far
  // enough down the line (z 59–66) to sit inside the windscreen while the
  // train stands; everything in the vignette closer than that and further
  // out than x ≈ 13 is behind the cab pillar.
  const g = Math.min(p.ground(10.6), p.ground(15.4)) - 0.08
  for (const x of [10.8, 15.2]) {
    for (const z of [59.4, 65.6]) b.box([x, g + 1.1, z], [0.12, 2.2, 0.12], STEEL.frame, { rest: 'ground' })
  }
  b.box([13, g + 2.25, 62.5], [5.0, 0.12, 7.2], HIROSHIMA.band, { rot: [0, 0, 0.06], snow: true })
  b.box([13, g + 0.06, 62.5], [4.6, 0.16, 6.6], STEEL.concrete, { rest: 'ground' })
  for (let i = 0; i < 5; i++) b.box([13, g + 0.5, 60 + i * 1.25], [1.8, 0.9, 0.06], STEEL.dark, { rest: 'ground' })
}

const hiroshima: StationKitRecipe = {
  anchors: sawtoothAnchors,
  lod0: (b, p) => {
    sawtoothCanopy(b, p, HIROSHIMA.accent)
    platformFurniture(b, p, 12.5, 0xeceadf)
    hiroshimaBuilding(b, p)
    hiroshimaVignette(b, p)
  },
  lod1: (b, p) => {
    sawtoothLod1(b, p)
    const foot = Math.min(p.ground(14.6), p.ground(22.8)) - 0.12
    b.box([18.7, foot + 3.9, 18], [8.2, 7.8, 24], HIROSHIMA.cream, { rest: 'ground' })
  },
}

const FUSHIMI = {
  /** Saffron, not vermilion: the canopy stays railway; the shrine's red lives only on the building. */
  accent: 0xf2b81d,
  plaster: 0xf0ece2,
  /** Vermilion trim: the town's colour, behind the platform, on the building only. */
  trim: 0xc8442a,
  tile: 0x4a4d52,
  base: 0x7a746c,
} as const

/** Fushimi Inari: white plaster under a grey tile hip, banded and framed in vermilion — trim, never a gate. */
function fushimiBuilding(b: KitBuilder, p: StationKitParams) {
  const F = FUSHIMI
  const [x0, x1, z0, z1] = [14.6, 21.4, -4, 16]
  const cz = (z0 + z1) / 2
  const cx = (x0 + x1) / 2
  const foot = buildingBody(b, p, x0, x1, z0, z1, 5.4, F.plaster)
  b.box([cx, foot + 0.6, cz], [x1 - x0 + 0.2, 1.2, z1 - z0 + 0.2], F.base, { rest: 'ground' })
  b.box([cx, foot + 5.25, cz], [x1 - x0 + 0.14, 0.3, z1 - z0 + 0.14], F.trim)
  // Low tile roof: two long slopes with deep eaves, the ends left as plain gables.
  const eave = foot + 5.4
  const half = (x1 - x0) / 2 + 0.9
  const pitch = 0.42
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * half) / 2, eave + (Math.tan(pitch) * half) / 2, cz], [half / Math.cos(pitch), 0.2, z1 - z0 + 1.8], F.tile, {
      rot: [0, 0, -s * pitch],
      snow: true,
    })
  }
  // Windows in vermilion frames on the platform face, lit at night.
  for (const z of [-1.2, 2.6, 9.4, 13.2]) {
    b.box([x0 - 0.03, foot + 3.0, z], [0.08, 1.5, 1.6], STEEL.window, { glow: true })
    b.box([x0 - 0.06, foot + 3.85, z], [0.12, 0.14, 1.9], F.trim)
    b.box([x0 - 0.06, foot + 2.15, z], [0.12, 0.14, 1.9], F.trim)
  }
  platformEntrance(b, p, x0, 6, F.trim)
}

function fushimiVignette(b: KitBuilder, p: StationKitParams) {
  platformEnd(b, p, 13.0)
  relayHut(b, p, 46, { form: 'lean-to-out', height: 2.3, length: 4.4, body: 0x9a958a, roof: FUSHIMI.tile, door: FUSHIMI.trim })
  // A bamboo fence down the line, closing the yard: the hill's green, not
  // its shrine. Its top rail stays above y 1.2: anything lower off the slab
  // would have to stand on the ground itself.
  const g = Math.min(p.ground(12.4), p.ground(13.6)) - 0.06
  b.box([13, g + 1.88, 58], [0.12, 0.1, 17], 0x6b5a3a)
  for (let i = 0; i < 10; i++) b.box([13, g + 0.95, 50 + i * 1.8], [0.14, 1.9, 0.14], 0x8a9a4a, { rest: 'ground' })
}

const fushimiInari: StationKitRecipe = {
  anchors: sawtoothAnchors,
  lod0: (b, p) => {
    sawtoothCanopy(b, p, FUSHIMI.accent)
    platformFurniture(b, p, 6, 0xeceadf)
    fushimiBuilding(b, p)
    fushimiVignette(b, p)
  },
  lod1: (b, p) => {
    sawtoothLod1(b, p)
    const foot = Math.min(p.ground(14.6), p.ground(21.4)) - 0.12
    b.box([18, foot + 2.9, 6], [6.8, 5.8, 20], FUSHIMI.plaster, { rest: 'ground' })
  },
}

const CHUKAGAI = {
  /** Cobalt: saturated, and nothing to do with the gates up the street. */
  accent: 0x2b6be0,
  body: 0x8e877c,
  jade: 0x2f8a6a,
  cream: 0xece2c8,
  cornice: 0x3f4a48,
} as const

/** Chūkagai: a plain block whose platform face is a jade-and-cream tile pattern — the one place the street is quoted. */
function chukagaiBuilding(b: KitBuilder, p: StationKitParams) {
  const C = CHUKAGAI
  const [x0, x1, z0, z1] = [14.6, 22.0, 8, 30]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = buildingBody(b, p, x0, x1, z0, z1, 6.8, C.body)
  b.box([cx, foot + 6.95, cz], [x1 - x0 + 0.4, 0.3, z1 - z0 + 0.4], C.cornice, { snow: true })
  // The tiled front: a field of cream with a jade lattice of 1.6 × 1.4 tiles,
  // laid as a checker over the upper floor, between the cornice and the lit windows.
  b.box([x0 - 0.04, foot + 5.0, cz], [0.06, 3.4, z1 - z0 - 1], C.cream)
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 12; col++) {
      if ((row + col) % 2 === 1) continue
      b.box([x0 - 0.09, foot + 4.05 + row * 1.6, z0 + 1.35 + col * 1.75], [0.06, 1.4, 1.6], C.jade)
    }
  }
  for (const z of [15, 20, 25]) b.box([x0 - 0.03, p.geom.top + 1.3, z], [0.08, 1.4, 3.0], STEEL.window, { glow: true })
  platformEntrance(b, p, x0, 10.5, C.cornice)
}

function chukagaiVignette(b: KitBuilder, p: StationKitParams) {
  platformEnd(b, p, 13.0)
  relayHut(b, p, 46, { form: 'parapet', height: 2.1, length: 5.2, body: 0xb7ae9c, roof: CHUKAGAI.jade, door: CHUKAGAI.cornice })
  // A planter wall in the same jade tile down the line, three clipped shrubs
  // on it (the wall tops out above y 1.2, so they stand on it, not on air).
  const g = Math.min(p.ground(12), p.ground(13)) - 0.08
  b.box([12.5, g + 0.9, 58], [1.0, 1.8, 12], CHUKAGAI.jade, { rest: 'ground', snow: true })
  for (const z of [54, 58, 62]) b.cylinder([12.5, g + 1.8 + 0.5, z], [1.1, 1.0, 1.1], 0x4c7a3c, { snow: true })
}

const chukagai: StationKitRecipe = {
  anchors: () => ({ ledStrip: [EAVE_IN + 0.3, BLADE_BOT - 0.035, 0] }),
  lod0: (b, p) => {
    bladeCanopy(b, p, CHUKAGAI.accent)
    platformFurniture(b, p, 10.5, CHUKAGAI.cream)
    chukagaiBuilding(b, p)
    chukagaiVignette(b, p)
  },
  lod1: (b, p) => {
    bladeLod1(b, p)
    const foot = Math.min(p.ground(14.6), p.ground(22)) - 0.12
    b.box([18.3, foot + 3.5, 19], [7.4, 7.0, 22], CHUKAGAI.body, { rest: 'ground' })
  },
}

const DOTONBORI = {
  /** Hot magenta: the district's own pink pushed to the canal's neon. */
  accent: 0xff3f8e,
  body: 0x2e2b35,
  cornice: 0x1d1b22,
  /** Abstract sign boxes: colour and light only — no lettering, no brand, no mascot. */
  signs: [0x52e0ff, 0xffb238, 0xb8ff4f, 0xff6ad5] as const,
  parapet: 0x8f8a82,
} as const

/** Dōtonbori: a dark block hung with lit sign boxes, vertical tate-kanban and one long band. */
function dotonboriBuilding(b: KitBuilder, p: StationKitParams) {
  const D = DOTONBORI
  const [x0, x1, z0, z1] = [14.6, 22.4, 4, 30]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = buildingBody(b, p, x0, x1, z0, z1, 8.4, D.body)
  b.box([cx, foot + 8.55, cz], [x1 - x0 + 0.3, 0.3, z1 - z0 + 0.3], D.cornice, { snow: true })
  // A long lit band over the entrance floor…
  b.box([x0 - 0.1, foot + 4.3, cz], [0.16, 0.7, z1 - z0 - 3], D.signs[0], { glow: true })
  // …and vertical boxes standing off the face (not over the platform: x0 − 0.6 at most).
  D.signs.forEach((color, i) => {
    const z = 9 + i * 5.6
    b.box([x0 - 0.35, foot + 6.5, z], [0.5, 3.2, 0.9], color, { glow: true })
    b.box([x0 - 0.12, foot + 6.5, z], [0.08, 3.4, 0.2], D.cornice)
  })
  for (const z of [12, 19, 26]) b.box([x0 - 0.03, p.geom.top + 1.4, z], [0.08, 1.4, 3.6], STEEL.window, { glow: true })
  platformEntrance(b, p, x0, 7.5, D.cornice)
  // The end wall the platform camera looks straight at (and the arriving
  // driver sees first). Left blank, it was an 8-metre black box at the end
  // of the platform in the blind test. The block's own language carries
  // round the corner: the long band, one more tate-kanban, a lit window row.
  // This is the ARRIVAL end, so none of it is past the platform where the
  // driver looks for signals (C16).
  if (GFX.kitReading) {
    const ez = z0 - 0.1
    b.box([cx, foot + 4.3, ez], [x1 - x0 - 1.2, 0.7, 0.16], D.signs[0], { glow: true })
    b.box([x0 + 1.6, foot + 6.5, z0 - 0.35], [0.9, 3.2, 0.5], D.signs[1], { glow: true })
    b.box([x0 + 1.6, foot + 6.5, z0 - 0.12], [0.2, 3.4, 0.08], D.cornice)
    b.box([cx + 1.4, p.geom.top + 1.4, z0 - 0.03], [x1 - x0 - 4.2, 1.4, 0.08], STEEL.window, { glow: true })
  }
}

function dotonboriVignette(b: KitBuilder, p: StationKitParams) {
  platformEnd(b, p, 13.0)
  relayHut(b, p, 46, { form: 'vented', height: 3.0, length: 3.4, body: 0x5f5c5a, roof: DOTONBORI.cornice, door: STEEL.slate })
  // The canal's concrete parapet down the line, and its pump house: grey,
  // unlit — past the platform end the driver looks for signals, not neon.
  const g = Math.min(p.ground(12), p.ground(13)) - 0.08
  b.box([12.5, g + 0.8, 59], [0.8, 1.6, 16], DOTONBORI.parapet, { rest: 'ground', snow: true })
  const pg = Math.min(p.ground(14), p.ground(17)) - 0.08
  b.box([15.5, pg + 1.5, 62], [3.0, 3.0, 3.6], STEEL.concrete, { rest: 'ground' })
  b.box([15.5, pg + 3.1, 62], [3.4, 0.2, 4.0], DOTONBORI.cornice, { snow: true })
}

const dotonbori: StationKitRecipe = {
  anchors: () => ({ ledStrip: [EAVE_IN + 0.3, BLADE_BOT - 0.035, 0] }),
  lod0: (b, p) => {
    bladeCanopy(b, p, DOTONBORI.accent)
    platformFurniture(b, p, 7.5, 0x3a3842)
    dotonboriBuilding(b, p)
    dotonboriVignette(b, p)
  },
  lod1: (b, p) => {
    bladeLod1(b, p)
    const foot = Math.min(p.ground(14.6), p.ground(22.4)) - 0.12
    b.box([18.5, foot + 4.2, 17], [7.8, 8.4, 26], DOTONBORI.body, { rest: 'ground' })
  },
}

const buildings = {
  hiroshima,
  'fushimi-inari': fushimiInari,
  chukagai,
  dotonbori,
}

export const family: StationKitFamilyModule = {
  family: 'youth',
  recipes: {
    ...buildings,
    'akita': buildings.hiroshima,
  },
}
