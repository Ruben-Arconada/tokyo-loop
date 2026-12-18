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
// URBAN family (the downtown district): Fukuoka and Nagoya.
//
// Susukino already wears this family's roof, authored in ArtPass021: a dark
// steel folded plate (折板屋根) on two rows of steel columns, the plate
// broken at a shallow fold so the inner sheet rises from the track and the
// outer one falls to the back of the platform. The kit copies its section —
// the same two pitches (0.065 / 0.045), the fold a little past mid-platform,
// the same near-black steel and dark green-grey sheet — so the three downtown
// stops read as one family from the cab. What changes is what Haruto allows
// to change: the gálibo (the authored inner eave hangs at x 1.6; the kit's
// stops at 2.4), the column rhythm (Susukino's bays put columns in the door
// queues; here they stand in the gaps between doors), the accent colour on
// the fascia, the station building and the departure vignette.
//
// Downtown is one of the two districts allowed a SATURATED accent
// (FAMILY_SATURATED_ACCENT): one colour per canopy, on the fascia bands only.
// Fukuoka keeps the district's magenta; Nagoya takes a gold amber so the two
// siblings never share a colourway.
//
// Night: downtown must look bright at 22:00 with no real light. The kit lamp
// faces, soffit light troughs, glazing and the sign boxes are `glow` pieces —
// the shared uKitGlow uniform lights them all.
// ————————————————————————————————————————————————————————————————

// ——— Subvariant 1 · 'folded' ———

/** The two column rows (Susukino: inner + 2.1 and outer − 0.75). */
const ROW_IN = 5.1
const ROW_OUT = 13.25
/**
 * Frame lines along the platform. Each sits in the gap between two doors
 * (DOOR_ZS ±23.6, ±14.4, ±4.6), so no column stands in a queue; the end
 * frames hold the plate 2 u short of the slab ends.
 */
const FRAME_ZS = [-33, -19, -9.5, 0, 9.5, 19, 33]
/** The plate: track-side eave, the fold, back eave (unsigned x). */
const EAVE_IN = 2.4
const FOLD_X = 8.5
const EAVE_OUT = 14.6
/** Top of the sheet at the fold, and the two pitches — Susukino's (0.065 rising, 0.045 falling). */
const FOLD_Y = 6.95
const PITCH_IN = 0.065
const PITCH_OUT = 0.045
const SHEET_T = 0.12
const ROOF_LEN = 71
/** Rafters run under the sheet; columns stop at their underside (≈ 6.31 at both rows). */
const RAFTER_D = 0.3
const COLUMN_TOP = 6.32
/** The ridge girder under the fold: the lamps and the clock hang from it. */
const RIDGE_H = 0.4
/** The track-side fascia: deep, dark, with the accent band at its foot; the LED strip runs under it. */
const FASCIA_H = 0.5
const BAND_H = 0.16
/**
 * The spine's sign boxes: between the lamps (0, ±14, ±28), clear of the
 * clock (z 4.2) and of the のりば boards' rods (x 7.25 ± 0.6, z ±18).
 */
const SPINE_SIGN_ZS = [-31.5, -21, -7, 10, 21, 31.5]
const SPINE_SIGN = { len: 1.8, h: 0.42, t: 0.2 } as const

const STEEL = {
  structure: 0x1b2026, // ArtPass021 URBAN.structure
  structure2: 0x354047, // URBAN.structure2
  sheet: 0x243b34, // URBAN.roof
  flashing: 0x6c767c, // the fold's capping strip, a shade lighter so the fold line carries
  soffitLight: 0xfff0d2,
  fence: 0x4a5258,
  hut: 0x8d918f,
  granite: 0x6a6866,
  bench: 0x5b6670,
  clockFace: 0xf3efe4,
  signLight: 0xf4f1e6,
} as const

/** The relay hut, past each station's own vignette. */
const HUT_Z = 62
/** Where the stopped driver looks: the vignette's centre (left of the track, ahead of the cab at z 27.5). */
const VIGNETTE = { x: 11.4, z: 47 } as const

/**
 * How far back from the rail a station building may reach: 22.6, the depth
 * the authored halls stop at (PLATFORM_CLEAR_SIDE_AUTHORED's reason) and
 * Tokyo's building with them. Past it the core plants things of its own —
 * a utility pole displaced from an authored platform stands at 24 with its
 * arms in to 22.9 — so a deeper block would meet them inside its walls.
 */
const BUILDING_BACK = 22.6

/** Nagoya's single canopy accent. Fukuoka wears the district's own (stations.ts downtown, 0xe0559a). */
const NAGOYA_ACCENT = 0xf0a818

/** Top of the folded plate at unsigned x. */
function sheetTop(x: number) {
  return x <= FOLD_X ? FOLD_Y - (FOLD_X - x) * PITCH_IN : FOLD_Y - (x - FOLD_X) * PITCH_OUT
}

/** A straight member between two points in the x–y plane at depth z. */
function member(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d: number, color: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, t, d], color, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] })
}

/** A straight member between two points in the z–y plane at lateral x (cross bracing between columns). */
function brace(b: KitBuilder, x: number, z0: number, y0: number, z1: number, y1: number, t: number, color: number) {
  const len = Math.hypot(z1 - z0, y1 - y0)
  b.box([x, (y0 + y1) / 2, (z0 + z1) / 2], [t, t, len], color, { rot: [-Math.atan2(y1 - y0, z1 - z0), 0, 0] })
}

/** The two sheets of the plate, the fold cap, both fascias with their accent band. Shared by LOD0 and (thicker) LOD1. */
function plate(b: KitBuilder, accent: number | null, thickness: number) {
  // Three end planes: the folded sheets sit behind the cap and the fascia.
  // Never paint a second end face over the same steel when approaching head-on.
  const sheet = (x0: number, x1: number, pitch: number, rise: 1 | -1) => {
    const cx = (x0 + x1) / 2
    const a = Math.atan(pitch)
    b.box([cx, sheetTop(cx) - thickness / 2, 0], [(x1 - x0) / Math.cos(a), thickness, ROOF_LEN - 0.12], STEEL.sheet, {
      rot: [0, 0, rise * a],
      snow: true,
      role: 'roof',
    })
  }
  sheet(EAVE_IN, FOLD_X, PITCH_IN, 1)
  sheet(FOLD_X, EAVE_OUT, PITCH_OUT, -1)
  // The fold itself, capped: the line that makes the plate read as folded, not flat.
  b.box([FOLD_X, FOLD_Y + 0.02, 0], [0.5, 0.1, ROOF_LEN - 0.06], STEEL.flashing, { snow: true, role: 'roof' })
  if (accent === null) return
  for (const [x, edgeTop] of [
    [EAVE_IN + 0.1, sheetTop(EAVE_IN) + 0.02],
    [EAVE_OUT - 0.1, sheetTop(EAVE_OUT) + 0.02],
  ] as const) {
    // Butt joint. The band alone owns the underside; the LED stays in place.
    const web = FASCIA_H - BAND_H
    b.box([x, edgeTop - web / 2, 0], [0.16, web, ROOF_LEN], STEEL.structure, { snow: true, role: 'roof' })
    b.box([x, edgeTop - FASCIA_H + BAND_H / 2, 0], [0.2, BAND_H, ROOF_LEN], accent, { role: 'roof' })
  }
}

function foldedCanopy(b: KitBuilder, p: StationKitParams, accent: number) {
  const top = p.geom.top

  // Columns (H-steel proportions) with their base plates, and one rafter pair
  // per frame following the fold from eave to eave.
  for (const z of FRAME_ZS) {
    for (const x of [ROW_IN, ROW_OUT]) {
      b.box([x, (top + COLUMN_TOP) / 2, z], [0.42, COLUMN_TOP - top, 0.5], STEEL.structure, { rest: 'slab', role: 'column' })
      b.box([x, top + 0.03, z], [0.7, 0.06, 0.78], STEEL.structure2, { rest: 'slab' })
    }
    const under = SHEET_T + RAFTER_D / 2
    member(b, EAVE_IN + 0.3, sheetTop(EAVE_IN + 0.3) - under, FOLD_X, sheetTop(FOLD_X) - under, z, RAFTER_D, 0.22, STEEL.structure)
    member(b, FOLD_X, sheetTop(FOLD_X) - under, EAVE_OUT - 0.3, sheetTop(EAVE_OUT - 0.3) - under, z, RAFTER_D, 0.22, STEEL.structure)
  }

  // The ridge girder under the fold, and three purlins: 4.2 carries the name
  // board, 7.25 the のりば boards, 11.6 the exit sign box.
  const ridgeBottom = FOLD_Y - SHEET_T - RIDGE_H
  b.box([FOLD_X, ridgeBottom + RIDGE_H / 2, 0], [0.3, RIDGE_H, ROOF_LEN - 1], STEEL.structure)
  const purlinBottom = (x: number) => sheetTop(x) - SHEET_T - 0.14
  for (const x of [4.2, 7.25, 11.6]) b.box([x, purlinBottom(x) + 0.07, 0], [0.12, 0.14, ROOF_LEN - 1], STEEL.structure2)

  plate(b, accent, SHEET_T)

  // Light troughs set into the soffit, one pair per bay: the platform's own
  // light at night (Susukino has the same warm strips).
  for (let i = 0; i + 1 < FRAME_ZS.length; i++) {
    const z0 = FRAME_ZS[i] + 0.8
    const z1 = FRAME_ZS[i + 1] - 0.8
    for (const x of [6.4, 10.6]) {
      b.box([x, sheetTop(x) - SHEET_T - 0.04, (z0 + z1) / 2], [0.3, 0.08, z1 - z0], STEEL.soffitLight, { glow: true })
    }
  }

  // A row of lit sign boxes hung straight off the ridge girder, between the
  // lamps. From under the canopy — the platform camera, in monochrome —
  // four of seven blind judges took this plate for the youth sawtooth or
  // blade once the accent colour was gone: three canopies of long parallel
  // lines. A downtown platform's ceiling is a dark continuous plate carrying
  // a line of lit boxes down its spine; neither youth canopy carries one.
  // Abstract and pale, like the exit box: wayfinding, no lettering, no brand.
  // Hung ACROSS the spine, faces up and down the platform, as real hanging
  // signs are: run along it, a 0.3 u edge was all the platform camera (and
  // the cab) ever saw, and only the nearest box registered at all in review.
  if (GFX.kitReading) {
    for (const z of SPINE_SIGN_ZS) {
      const y = ridgeBottom - SPINE_SIGN.h / 2
      b.box([FOLD_X, y, z], [SPINE_SIGN.len + 0.1, SPINE_SIGN.h + 0.08, SPINE_SIGN.t + 0.06], STEEL.structure)
      b.box([FOLD_X, y - 0.02, z], [SPINE_SIGN.len - 0.08, SPINE_SIGN.h - 0.06, SPINE_SIGN.t + 0.1], STEEL.signLight, { glow: true })
    }
  }

  // X bracing in the back row, in two bays clear of the vending machine (z −8)
  // and of the way in from the station building's door (z 17–21). The camera
  // mount (x ≤ 13.0) stays in front of the braced plane.
  for (const [z0, z1] of [
    [-33, -19],
    [0, 9.5],
  ] as const) {
    brace(b, ROW_OUT, z0 + 0.3, top + 0.5, z1 - 0.3, COLUMN_TOP - 0.35, 0.1, STEEL.structure2)
    brace(b, ROW_OUT, z0 + 0.3, COLUMN_TOP - 0.35, z1 - 0.3, top + 0.5, 0.1, STEEL.structure2)
  }

  // The kept fixtures, hung from the structure above them.
  addLampHousings(b, p, ridgeBottom, STEEL.structure)
  addHangingSignRods(b, p, purlinBottom(7.25), STEEL.structure)
  addNameBoardMount(b, p, purlinBottom(4.2), STEEL.structure, STEEL.structure)
}

function platformFurniture(b: KitBuilder, p: StationKitParams, doorZ: number) {
  const top = p.geom.top
  addBench(b, p, 10.6, -14, STEEL.bench, STEEL.structure)
  addBench(b, p, 10.6, 14, STEEL.bench, STEEL.structure)
  addClock(b, FOLD_X, 5.3, 4.2, FOLD_Y - SHEET_T - RIDGE_H, STEEL.clockFace, STEEL.structure)

  // An exit sign box (出口) over the way to the station building, lit from inside.
  const sy = 5.35
  const hang = sheetTop(11.6) - SHEET_T - 0.14
  b.box([11.6, sy, doorZ], [0.22, 0.5, 1.8], STEEL.structure)
  b.box([11.6, sy, doorZ], [0.26, 0.38, 1.66], STEEL.signLight, { glow: true })
  for (const dz of [-0.7, 0.7]) b.box([11.6, (sy + 0.25 + hang) / 2, doorZ + dz], [0.04, hang - sy - 0.25, 0.04], STEEL.structure)

  // A glazed waiting room (待合室) between two back-row frames, lit from inside.
  const [wx0, wx1, wz0, wz1] = [10.2, 12.4, 2.0, 8.0]
  for (const x of [wx0, wx1]) {
    for (const z of [wz0, wz1]) b.box([x, top + 1.275, z], [0.1, 2.55, 0.1], STEEL.structure, { rest: 'slab' })
  }
  b.box([(wx0 + wx1) / 2, top + 2.62, (wz0 + wz1) / 2], [wx1 - wx0 + 0.3, 0.14, wz1 - wz0 + 0.3], STEEL.structure2, { snow: true })
  b.box([(wx0 + wx1) / 2, top + 1.25, (wz0 + wz1) / 2], [wx1 - wx0 - 0.1, 2.45, wz1 - wz0 - 0.1], 0xb3cdd6, { glass: true })
  b.box([(wx0 + wx1) / 2, top + 2.5, (wz0 + wz1) / 2], [1.4, 0.05, 0.3], STEEL.soffitLight, { glow: true })

  // Rear railing along the back edge, open where the station building's door is.
  const fenceX = p.geom.outer - 0.15
  const runs: [number, number][] = [
    [-34.8, doorZ - 2.2],
    [doorZ + 2.2, 34.8],
  ]
  for (const [z0, z1] of runs) {
    for (const y of [top + 0.55, top + 1.1]) b.box([fenceX, y, (z0 + z1) / 2], [0.05, 0.06, z1 - z0], STEEL.fence)
    const posts = Math.max(1, Math.round((z1 - z0) / 8))
    for (let i = 0; i <= posts; i++) {
      b.box([fenceX, top + 0.575, z0 + ((z1 - z0) * i) / posts], [0.08, 1.15, 0.08], STEEL.fence, { rest: 'slab' })
    }
  }
}

/**
 * Past the platform end: end railing, staff steps, a relay hut. No signal.
 * The hut stands further out than Tokyo's (z 62, not 47): the spot the
 * stopped driver actually sees, 20–35° left of the track at z 44–50, belongs
 * to each station's own vignette.
 */
function endOfPlatform(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const endZ = p.geom.len / 2 - 0.15
  for (const y of [top + 0.55, top + 1.1]) b.box([8.95, y, endZ], [9.7, 0.06, 0.05], STEEL.fence)
  for (const x of [4.2, 7.6, 11.0, 13.8]) b.box([x, top + 0.575, endZ], [0.08, 1.15, 0.08], STEEL.fence, { rest: 'slab' })
  const g = p.ground(13)
  ;[0.78, 0.36, -0.06].forEach((stepTop, i) => {
    const foot = g - 0.12
    b.box([13.0, (stepTop + foot) / 2, 35.4 + i * 0.8], [1.2, stepTop - foot, 0.8], STEEL.granite, { rest: 'ground' })
  })
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.2, HUT_Z], [3.4, 2.4, 4.0], STEEL.hut, { rest: 'ground' })
  b.box([10.7, hg + 2.48, HUT_Z], [3.8, 0.18, 4.4], STEEL.structure2, { rot: [0, 0, 0.06], snow: true })
  b.box([8.98, hg + 0.85, HUT_Z], [0.06, 1.7, 0.9], STEEL.structure2, { rest: 'ground' })
}

// ——— Fukuoka ———
// A smooth-skinned modern block, pale and seamless like the tower it answers
// (C9: «piel lisa con una única banda de mirador»): ONE band of glazing,
// lifted above the canopy line so the cab sees it over the roof on the
// approach, wrapping the end the train arrives from. At the departure end,
// down on the street past the platform, a yatai (屋台) — Fukuoka's ramen carts
// are its night — with a lit counter and a paper lantern.

const FUKUOKA = {
  skin: 0xd3d4d0,
  plinth: 0x8e8d88,
  band: 0xf2e8d8,
  mullion: 0x2a3036,
  cap: 0xb9bbb8,
  door: 0xffe2b4,
  cart: 0x6b4a32,
  cartRoof: 0x2b3e5c,
  noren: 0x26324a,
  lantern: 0xffc46a,
  /** The yatai's name board: warm red-orange, lit, so it never reads as a second lantern. */
  board: 0xff7a4a,
} as const
const FUKUOKA_DOOR_Z = 17

function fukuokaBuilding(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const [x0, x1, z0, z1] = [15.2, BUILDING_BACK, 4, 30]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  const roof = 10.2
  b.box([cx, (foot + roof) / 2, cz], [x1 - x0, roof - foot, z1 - z0], FUKUOKA.skin, { rest: 'ground' })
  b.box([cx, foot + 0.6, cz], [x1 - x0 + 0.2, 1.2, z1 - z0 + 0.2], FUKUOKA.plinth, { rest: 'ground' })
  b.box([cx, roof + 0.12, cz], [x1 - x0 + 0.1, 0.24, z1 - z0 + 0.1], FUKUOKA.cap, { snow: true })
  // The one band: platform face and the arrival end, with a few slim mullions.
  const [by0, by1] = [7.4, 8.8]
  const by = (by0 + by1) / 2
  b.box([x0 - 0.04, by, cz], [0.1, by1 - by0, z1 - z0 - 0.6], FUKUOKA.band, { glow: true })
  b.box([cx, by, z0 - 0.04], [x1 - x0 - 0.6, by1 - by0, 0.1], FUKUOKA.band, { glow: true })
  for (let i = 1; i < 6; i++) b.box([x0 - 0.08, by, z0 + ((z1 - z0) * i) / 6], [0.06, by1 - by0, 0.12], FUKUOKA.mullion)
  // The door to the platform, its little canopy, and a lit name box over it.
  b.box([x0 - 0.04, top + 1.25, FUKUOKA_DOOR_Z], [0.1, 2.5, 3.0], FUKUOKA.door, { glow: true })
  b.box([x0 - 0.7, top + 2.85, FUKUOKA_DOOR_Z], [1.4, 0.14, 4.0], FUKUOKA.mullion, { snow: true })
  b.box([x0 - 0.08, top + 3.7, FUKUOKA_DOOR_Z], [0.14, 0.7, 4.6], FUKUOKA.mullion)
  b.box([x0 - 0.16, top + 3.7, FUKUOKA_DOOR_Z], [0.06, 0.5, 4.3], STEEL.signLight, { glow: true })
  b.box([(p.geom.outer - 0.05 + x0) / 2, top - 0.1, FUKUOKA_DOOR_Z], [x0 - p.geom.outer + 0.05, 0.2, 2.6], FUKUOKA.plinth)
}

function fukuokaVignette(b: KitBuilder, p: StationKitParams) {
  // The yatai, on the street below the end of the platform, its open side
  // and counter turned towards the stopped train so the driver looks straight
  // into its lit inside: body with the counter, two side boards standing on
  // the street, roof, noren, a warm back wall and a paper lantern. Off the
  // slab anything low must stand on the ground, so the boards reach down to
  // it and the cloth and the lights hang from the roof.
  //
  // Scaled up by half from the first cut: at 2.8 u wide, 20 u ahead and 30°
  // off the axis it was a brown speck in the windscreen corner. A real yatai
  // is barely bigger than that, but the cab reads it at phone resolution, so
  // it gets the size of the bigger carts (with their side wings), a lit name
  // board on the roof edge facing the cab, a lantern at each front corner and
  // three stools out front — what says "street food" at a glance.
  // 1.2 u nearer the line than the shared vignette spot: at 11.4 its outer
  // half fell behind the windscreen's edge (the cone is ~37° off axis).
  const x = VIGNETTE.x - 1.2
  const z = VIGNETTE.z
  const W = 4.2
  const D = 3.0
  const g = Math.min(p.ground(x - W / 2 - 0.4), p.ground(x + W / 2 + 0.4))
  const deck = g + 1.05
  const roof = deck + 1.7
  b.box([x, (g + deck) / 2, z + 0.15], [W, deck - g, D], FUKUOKA.cart, { rest: 'ground' })
  for (const dx of [-W / 2, W / 2]) b.box([x + dx, (g + roof) / 2, z], [0.1, roof - g, D - 0.2], FUKUOKA.cart, { rest: 'ground' })
  b.box([x, roof, z], [W + 0.7, 0.14, D + 0.6], FUKUOKA.cartRoof, { snow: true })
  b.box([x, roof - 0.38, z - D / 2 + 0.05], [W - 0.1, 0.62, 0.04], FUKUOKA.noren)
  const lit0 = Math.max(deck, p.geom.top - 0.3)
  b.box([x, (lit0 + roof - 0.07) / 2, z + D / 2 - 0.15], [W - 0.3, roof - 0.07 - lit0, 0.08], FUKUOKA.lantern, { glow: true })
  // The name board on the roof edge, square to the cab, on two short posts.
  b.box([x, roof + 0.42, z - D / 2 - 0.15], [W - 0.6, 0.56, 0.08], FUKUOKA.board, { glow: true })
  for (const dx of [-(W - 0.8) / 2, (W - 0.8) / 2]) b.box([x + dx, roof + 0.12, z - D / 2 - 0.1], [0.08, 0.3, 0.08], FUKUOKA.cart)
  for (const dx of [-W / 2 - 0.3, W / 2 + 0.3]) {
    b.cylinder([x + dx, roof - 0.45, z - D / 2 - 0.2], [0.55, 0.75, 0.55], FUKUOKA.lantern, { glow: true, sides: 6 })
  }
  for (const dx of [-1.2, 0, 1.2]) b.box([x + dx, g + 0.28, z - D / 2 - 0.55], [0.4, 0.56, 0.4], FUKUOKA.cart, { rest: 'ground' })
}

// ——— Nagoya ———
// A low glass-and-panel front: two storeys of curtain wall in a silver grid,
// cool white when lit — the glass towers over the line stay the landmark (C9)
// and this answers them at platform height. At the departure end of the
// platform, a stand-up kishimen counter (立ち食いきしめん), the noodle stand
// Nagoya's own platforms are known for, lit behind its noren; past it, where
// the driver looks, the glass lift tower of a pedestrian deck (自由通路) that
// strides off over the street towards the towers.

const NAGOYA = {
  glass: 0x2e4152,
  lit: 0xc8deec,
  panel: 0xb7bec4,
  plinth: 0x5c6166,
  stand: 0xe6e0d0,
  standRoof: 0x2a3036,
  counter: 0xffd9a6,
  noren: 0x27305a,
} as const
const NAGOYA_DOOR_Z = 21

function nagoyaBuilding(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const [x0, x1, z0, z1] = [15.2, BUILDING_BACK, 6, 30]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  const roof = 8.6
  b.box([cx, (foot + roof) / 2, cz], [x1 - x0, roof - foot, z1 - z0], NAGOYA.glass, { rest: 'ground' })
  b.box([cx, foot + 0.45, cz], [x1 - x0 + 0.2, 0.9, z1 - z0 + 0.2], NAGOYA.plinth, { rest: 'ground' })
  // Two storeys of lit curtain wall on the platform face and the arrival end.
  for (const [y0, y1] of [
    [top + 0.3, 4.4],
    [4.9, 8.0],
  ] as const) {
    b.box([x0 - 0.04, (y0 + y1) / 2, cz], [0.1, y1 - y0, z1 - z0 - 0.4], NAGOYA.lit, { glow: true })
    b.box([cx, (y0 + y1) / 2, z0 - 0.04], [x1 - x0 - 0.4, y1 - y0, 0.1], NAGOYA.lit, { glow: true })
  }
  // The silver grid: spandrel at the floor line, parapet band, vertical fins.
  b.box([x0 - 0.1, 4.65, cz], [0.14, 0.5, z1 - z0 + 0.1], NAGOYA.panel)
  b.box([cx, roof + 0.1, cz], [x1 - x0, 0.2, z1 - z0], NAGOYA.plinth, { snow: true })
  b.box([x0 - 0.1, roof + 0.1, cz], [0.3, 0.6, z1 - z0 + 0.2], NAGOYA.panel, { snow: true })
  for (let i = 0; i <= 8; i++) b.box([x0 - 0.12, (foot + roof - 0.3) / 2, z0 + ((z1 - z0) * i) / 8], [0.18, roof - 0.3 - foot, 0.16], NAGOYA.panel, { rest: 'ground' })
  b.box([cx, 4.65, z0 - 0.1], [x1 - x0 + 0.1, 0.5, 0.14], NAGOYA.panel)
  // The door's lit name box, carried on two fins.
  b.box([x0 - 0.2, top + 3.0, NAGOYA_DOOR_Z], [0.2, 0.55, 4.0], NAGOYA.panel)
  b.box([x0 - 0.32, top + 3.0, NAGOYA_DOOR_Z], [0.06, 0.4, 3.7], STEEL.signLight, { glow: true })
}

function nagoyaVignette(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  // The kishimen stand at the departure end of the platform, its counter
  // facing the track side so the driver sees it lit through the whole dwell.
  const [x0, x1, z0, z1] = [9.6, 12.8, 30.6, 34.0]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  b.box([cx, top + 1.3, cz], [x1 - x0, 2.6, z1 - z0], NAGOYA.stand, { rest: 'slab' })
  b.box([cx - 0.3, top + 2.72, cz], [x1 - x0 + 0.9, 0.16, z1 - z0 + 0.5], NAGOYA.standRoof, { snow: true })
  b.box([x0 - 0.04, top + 1.55, cz], [0.1, 0.9, z1 - z0 - 0.6], NAGOYA.counter, { glow: true })
  b.box([x0 - 0.3, top + 1.05, cz], [0.5, 0.06, z1 - z0 - 0.4], NAGOYA.standRoof)
  b.box([x0 - 0.08, top + 2.25, cz], [0.04, 0.5, z1 - z0 - 0.4], NAGOYA.noren)
  b.box([cx, top + 3.05, cz], [0.2, 0.5, z1 - z0 - 0.8], STEEL.signLight, { glow: true })

  // The lift tower and the first span of the deck, lit cool like the building.
  const { x, z } = VIGNETTE
  const g = Math.min(p.ground(x - 1.6), p.ground(x + 1.6)) - 0.1
  const towerTop = 9.4
  const mid = (g + towerTop) / 2
  b.box([x, mid, z], [2.6, towerTop - g, 2.6], NAGOYA.glass, { rest: 'ground' })
  for (const dx of [-1.35, 1.35]) {
    for (const dz of [-1.35, 1.35]) b.box([x + dx, mid, z + dz], [0.2, towerTop - g, 0.2], NAGOYA.panel, { rest: 'ground' })
  }
  // Glazing on the two faces the driver sees, banded by the silver floor plates.
  const [gl0, gl1] = [Math.max(g + 0.4, p.geom.top - 0.3), towerTop - 0.5]
  b.box([x - 1.32, (gl0 + gl1) / 2, z], [0.06, gl1 - gl0, 2.1], NAGOYA.lit, { glow: true })
  b.box([x, (gl0 + gl1) / 2, z - 1.32], [2.1, gl1 - gl0, 0.06], NAGOYA.lit, { glow: true })
  for (const y of [3.2, 6.4]) b.box([x, y, z], [2.8, 0.22, 2.8], NAGOYA.panel)
  b.box([x, towerTop + 0.2, z], [3.1, 0.4, 3.1], NAGOYA.panel, { snow: true })
  const [d0, d1, dy] = [x + 1.45, x + 9.5, 7.6]
  b.box([(d0 + d1) / 2, dy, z], [d1 - d0, 1.0, 2.8], NAGOYA.panel, { snow: true })
  b.box([(d0 + d1) / 2, dy + 0.95, z], [d1 - d0, 0.9, 2.5], NAGOYA.lit, { glow: true })
  const pg = p.ground(d1 - 0.5) - 0.1
  b.box([d1 - 0.5, (pg + dy - 0.5) / 2, z], [0.6, dy - 0.5 - pg, 0.6], NAGOYA.panel, { rest: 'ground' })
}

/** The silhouette from 300 u on: the folded plate, a column in each row per frame, the building, the hut. */
function lod1(b: KitBuilder, p: StationKitParams, building: [number, number, number, number, number], color: number) {
  const top = p.geom.top
  plate(b, null, 0.24)
  for (const z of [-33, -9.5, 9.5, 33]) {
    for (const x of [ROW_IN, ROW_OUT]) b.box([x, (top + COLUMN_TOP) / 2, z], [0.42, COLUMN_TOP - top, 0.5], STEEL.structure, { rest: 'slab', role: 'column' })
  }
  const [x0, x1, z0, z1, roof] = building
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  b.box([(x0 + x1) / 2, (foot + roof) / 2, (z0 + z1) / 2], [x1 - x0, roof - foot, z1 - z0], color, { rest: 'ground' })
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.25, HUT_Z], [3.4, 2.5, 4.0], STEEL.hut, { rest: 'ground' })
}

/** The LED strip runs along the foot of the track-side fascia (its 0.2.3 place, 1.4 u from the rail axis, is inside the gálibo). */
const ledStripUnderFascia = () => ({ ledStrip: [EAVE_IN + 0.2, sheetTop(EAVE_IN) + 0.02 - FASCIA_H - 0.03, 0] as const })

const fukuoka: StationKitRecipe = {
  anchors: ledStripUnderFascia,
  lod0: (b, p) => {
    foldedCanopy(b, p, p.accent)
    platformFurniture(b, p, FUKUOKA_DOOR_Z)
    fukuokaBuilding(b, p)
    endOfPlatform(b, p)
    fukuokaVignette(b, p)
  },
  lod1: (b, p) => lod1(b, p, [15.2, BUILDING_BACK, 4, 30, 10.2], FUKUOKA.skin),
}

const nagoya: StationKitRecipe = {
  anchors: ledStripUnderFascia,
  lod0: (b, p) => {
    foldedCanopy(b, p, NAGOYA_ACCENT)
    platformFurniture(b, p, NAGOYA_DOOR_Z)
    nagoyaBuilding(b, p)
    endOfPlatform(b, p)
    nagoyaVignette(b, p)
  },
  lod1: (b, p) => lod1(b, p, [15.2, BUILDING_BACK, 6, 30, 8.6], NAGOYA.glass),
}

const buildings = {
  fukuoka,
  nagoya,
}

export const family: StationKitFamilyModule = {
  family: 'urban',
  recipes: {
    ...buildings,
    'kumamoto': buildings.fukuoka,
  },
}
