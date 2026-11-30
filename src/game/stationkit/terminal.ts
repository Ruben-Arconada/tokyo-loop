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
// ————————————————————————————————————————————————————————————————

// ——— Subvariant 1 · 'truss-gable' ———
// A Japanese side-platform canopy of the 1900s–1930s kind still standing at
// the big Tokyo-area stations: ONE row of riveted steel columns down the
// middle of the platform, a shallow steel truss cantilevered to both sides,
// a corrugated roof with a gutter at each eave, and a raised monitor along
// the ridge glazed at both sides (the 明かり取り that lets daylight down onto
// the platform). Behind it, a small red-brick station building with white
// stone bands — the only place Tokyo's own building is quoted.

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
const ROOF_LEN = 71
/** The glazed ridge monitor: from the two sheet edges up to its cap. */
const MONITOR_IN = 7.55
const MONITOR_OUT = 9.25
const MONITOR_CAP_Y = 7.78

const TOKYO = {
  column: 0x8a9096,
  truss: 0x60676d,
  sheet: 0x474c51,
  soffitLight: 0xfff0d2,
  brick: 0x8b3d2b,
  stone: 0xd8d0c0,
  granite: 0x6f6b66,
  slate: 0x3a3e43,
  window: 0xffcf8f,
  fence: 0x5d6368,
  hut: 0x9a958a,
  bench: 0x6b4a32,
  clockFace: 0xf3efe4,
} as const

/** Top of the roof sheet at unsigned x (either slope). */
function sheetTop(x: number) {
  return x <= ROW_X ? EAVE_Y + (x - EAVE_IN) * PITCH : EAVE_Y + (EAVE_OUT - x) * PITCH
}

/** A straight member between two points in the x–y plane at depth z (trusses, braces). */
function member(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d: number, color: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, t, d], color, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] })
}

function trussCanopy(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const girderY = COLUMN_TOP + GIRDER_H / 2

  // Columns, base plates and the girder the lamps hang from.
  for (const z of COLUMN_ZS) {
    b.box([ROW_X, (top + COLUMN_TOP) / 2, z], [0.34, COLUMN_TOP - top, 0.26], TOKYO.column, { rest: 'slab', role: 'column' })
    b.box([ROW_X, top + 0.03, z], [0.62, 0.06, 0.5], TOKYO.truss, { rest: 'slab' })
  }
  b.box([ROW_X, girderY, 0], [0.3, GIRDER_H, ROOF_LEN], TOKYO.truss)

  // One truss per column: bottom chord, two top chords under the sheet, knee
  // braces back to the column (the Y every passenger reads as "station"), and
  // the two posts that carry the ridge monitor.
  for (const z of COLUMN_ZS) {
    b.box([ROW_X, COLUMN_TOP + 0.02, z], [EAVE_OUT - EAVE_IN - 0.5, 0.12, 0.16], TOKYO.truss)
    member(b, EAVE_IN + 0.25, sheetTop(EAVE_IN + 0.25) - 0.17, ROW_X, sheetTop(ROW_X) - 0.17, z, 0.14, 0.16, TOKYO.truss)
    member(b, ROW_X, sheetTop(ROW_X) - 0.17, EAVE_OUT - 0.25, sheetTop(EAVE_OUT - 0.25) - 0.17, z, 0.14, 0.16, TOKYO.truss)
    member(b, ROW_X, 5.5, ROW_X - 1.5, COLUMN_TOP - 0.04, z, 0.12, 0.14, TOKYO.truss)
    member(b, ROW_X, 5.5, ROW_X + 1.5, COLUMN_TOP - 0.04, z, 0.12, 0.14, TOKYO.truss)
    for (const x of [MONITOR_IN - 0.1, MONITOR_OUT + 0.1]) {
      const y0 = sheetTop(x)
      b.box([x, (y0 + MONITOR_CAP_Y) / 2, z], [0.08, MONITOR_CAP_Y - y0, 0.08], TOKYO.truss)
    }
  }

  // Purlins along the run, under the sheets. The one at 7.25 carries the のりば boards.
  for (const x of [5.6, 7.25, 9.55, 11.2]) {
    b.box([x, sheetTop(x) - 0.17, 0], [0.1, 0.14, ROOF_LEN], TOKYO.truss)
  }

  // The roof: two sheets, the monitor cap, two gutters in the district's accent.
  const sheet = (x0: number, x1: number, rise: 1 | -1) => {
    const cx = (x0 + x1) / 2
    b.box([cx, sheetTop(cx) - 0.05, 0], [(x1 - x0) / Math.cos(SLOPE), 0.1, ROOF_LEN], TOKYO.sheet, {
      rot: [0, 0, rise * SLOPE],
      snow: true,
      role: 'roof',
    })
  }
  sheet(EAVE_IN + 0.2, MONITOR_IN, 1)
  sheet(MONITOR_OUT, EAVE_OUT - 0.2, -1)
  b.box([ROW_X, MONITOR_CAP_Y, 0], [2.1, 0.1, ROOF_LEN], TOKYO.sheet, { snow: true, role: 'roof' })
  for (const x of [MONITOR_IN - 0.1, MONITOR_OUT + 0.1]) {
    const y0 = sheetTop(x)
    b.box([x, (y0 + MONITOR_CAP_Y) / 2 + 0.02, 0], [0.05, MONITOR_CAP_Y - y0 - 0.1, ROOF_LEN - 1], 0xb9cdd6, { glass: true })
  }
  b.box([EAVE_IN + 0.17, 6.62, 0], [0.34, 0.24, ROOF_LEN], p.accent, { snow: true, role: 'roof' })
  b.box([EAVE_OUT - 0.17, 6.62, 0], [0.34, 0.24, ROOF_LEN], p.accent, { snow: true, role: 'roof' })

  // The kept fixtures, hung from the structure above them.
  addLampHousings(b, p, COLUMN_TOP - 0.01, TOKYO.truss)
  addHangingSignRods(b, p, sheetTop(7.25) - 0.24, TOKYO.truss)
  addNameBoardMount(b, p, 6.5, TOKYO.truss, TOKYO.truss)
}

function platformFurniture(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  addBench(b, p, 10.6, -14, TOKYO.bench, TOKYO.truss)
  addBench(b, p, 10.6, 13, TOKYO.bench, TOKYO.truss)
  addClock(b, ROW_X, 5.3, 3.5, COLUMN_TOP - 0.01, TOKYO.clockFace, TOKYO.truss)
  // Wayfinding totem, behind the platform camera.
  b.box([11.6, top + 1.0, -30], [0.12, 2.0, 1.4], 0xeceadf, { rest: 'slab' })

  // A glazed waiting room (待合室) between two columns, lit warm from inside.
  const [wx0, wx1, wz0, wz1] = [10.2, 12.4, 2.5, 8.5]
  for (const x of [wx0, wx1]) {
    for (const z of [wz0, wz1]) b.box([x, top + 1.275, z], [0.1, 2.55, 0.1], TOKYO.fence, { rest: 'slab' })
  }
  b.box([(wx0 + wx1) / 2, top + 2.62, (wz0 + wz1) / 2], [wx1 - wx0 + 0.3, 0.14, wz1 - wz0 + 0.3], TOKYO.slate, { snow: true })
  b.box([(wx0 + wx1) / 2, top + 1.25, (wz0 + wz1) / 2], [wx1 - wx0 - 0.1, 2.45, wz1 - wz0 - 0.1], 0xc6d8de, { glass: true })
  b.box([(wx0 + wx1) / 2, top + 2.5, (wz0 + wz1) / 2], [1.4, 0.05, 0.3], TOKYO.soffitLight, { glow: true })

  // Rear railing along the back edge, open where the building meets the platform.
  const fenceX = p.geom.outer - 0.15
  const runs: [number, number][] = [
    [-34.8, 11.4],
    [30.6, 34.8],
  ]
  for (const [z0, z1] of runs) {
    for (const y of [top + 0.55, top + 1.1]) b.box([fenceX, y, (z0 + z1) / 2], [0.05, 0.06, z1 - z0], TOKYO.fence)
    const posts = Math.max(1, Math.round((z1 - z0) / 7.5))
    for (let i = 0; i <= posts; i++) {
      b.box([fenceX, top + 0.575, z0 + ((z1 - z0) * i) / posts], [0.08, 1.15, 0.08], TOKYO.fence, { rest: 'slab' })
    }
  }
}

/** The station building: brick, white stone bands, slate roof — Tokyo quoted small, behind the platform. */
function headhouse(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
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
  b.box([x0 - 0.03, top + 1.2, cz], [0.08, 2.4, 2.0], TOKYO.window, { glow: true })
  b.box([x0 - 0.65, top + 2.75, cz], [1.4, 0.14, 3.0], TOKYO.slate, { snow: true })
  b.box([x0 - 0.3, top - 0.1, cz], [0.7, 0.2, 2.4], TOKYO.granite)
}

/** Past the platform end, where the driver looks for the whole dwell: end railing, staff steps, a relay hut. No signal. */
function departureVignette(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const endZ = p.geom.len / 2 - 0.15
  for (const y of [top + 0.55, top + 1.1]) b.box([8.95, y, endZ], [9.7, 0.06, 0.05], TOKYO.fence)
  for (const x of [4.2, 7.6, 11.0, 13.8]) b.box([x, top + 0.575, endZ], [0.08, 1.15, 0.08], TOKYO.fence, { rest: 'slab' })
  // Three concrete steps down to the cess, for staff.
  const g = p.ground(13)
  ;[0.78, 0.36, -0.06].forEach((stepTop, i) => {
    const foot = g - 0.12
    b.box([13.0, (stepTop + foot) / 2, 35.4 + i * 0.8], [1.2, stepTop - foot, 0.8], TOKYO.granite, { rest: 'ground' })
  })
  // Relay hut beside the line.
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.2, 47], [3.4, 2.4, 4.0], TOKYO.hut, { rest: 'ground' })
  b.box([10.7, hg + 2.48, 47], [3.8, 0.18, 4.4], TOKYO.slate, { rot: [0, 0, 0.06], snow: true })
  b.box([8.98, hg + 0.85, 47], [0.06, 1.7, 0.9], TOKYO.slate, { rest: 'ground' })
}

/** The silhouette from 300 u on: two sheets and the monitor, the columns, the building, the hut. */
function lod1(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const cxIn = (EAVE_IN + ROW_X) / 2
  const cxOut = (ROW_X + EAVE_OUT) / 2
  const w = (ROW_X - EAVE_IN) / Math.cos(SLOPE)
  b.box([cxIn, sheetTop(cxIn) - 0.1, 0], [w, 0.2, ROOF_LEN], TOKYO.sheet, { rot: [0, 0, SLOPE], snow: true, role: 'roof' })
  b.box([cxOut, sheetTop(cxOut) - 0.1, 0], [w, 0.2, ROOF_LEN], TOKYO.sheet, { rot: [0, 0, -SLOPE], snow: true, role: 'roof' })
  b.box([ROW_X, MONITOR_CAP_Y - 0.1, 0], [2.1, 0.3, ROOF_LEN], TOKYO.sheet, { snow: true, role: 'roof' })
  for (const z of COLUMN_ZS) b.box([ROW_X, (top + COLUMN_TOP) / 2, z], [0.34, COLUMN_TOP - top, 0.26], TOKYO.column, { rest: 'slab', role: 'column' })
  const foot = Math.min(p.ground(14.6), p.ground(22.6)) - 0.12
  b.box([18.6, foot + 3.6, 21], [8, 7.2, 18], TOKYO.brick, { rest: 'ground' })
  b.box([18.6, foot + 7.2 + 0.85, 21], [8.4, 1.4, 18.6], TOKYO.slate, { snow: true })
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.25, 47], [3.4, 2.5, 4.0], TOKYO.hut, { rest: 'ground' })
}

const tokyo: StationKitRecipe = {
  // Lamps and のりば boards stay exactly where 0.2.3 hung them — the columns
  // were placed around them. Only the LED strip moves: its old place (1 u
  // from the rail axis) hung from a canopy edge this kit no longer has; it
  // now runs under the track-side gutter.
  anchors: () => ({ ledStrip: [EAVE_IN + 0.17, 6.5 - 0.035, 0] }),
  lod0: (b, p) => {
    trussCanopy(b, p)
    platformFurniture(b, p)
    headhouse(b, p)
    departureVignette(b, p)
  },
  lod1,
}

export const family: StationKitFamilyModule = {
  family: 'terminal',
  recipes: {
    tokyo,
  },
}
