import {
  addBench,
  addClock,
  addHangingSignRods,
  addLampHousings,
  addNameBoardMount,
  LANTERN_RADIUS,
  type KitBuilder,
  type KitPieceOptions,
  type StationKitFamilyModule,
  type StationKitParams,
  type StationKitRecipe,
  type Vec3,
} from '../stationKitRecipe.ts'

// ————————————————————————————————————————————————————————————————
// GREEN family (the quiet, wooded district): Kiyomizu, Karuizawa, Yoshino.
//
// ONE silhouette, 'irimoya' — the same typology as Nara's authored roof
// (ArtPass023): timber posts on stone bases in two rows, a low hipped skirt
// all the way round, and a short gable roof rising out of it with a
// triangular gable at each end. Palette and proportions are Nara's (kawara
// grey, dark timber, warm beams), so the four green stops read as one line
// of country stations. What tells the three apart is NOT the roof (Haruto:
// allegory never goes on the canopy) but the station building behind the
// platform and the vignette past its end, where the driver looks during the
// whole dwell:
//   · Kiyomizu — a dark-timber ekisha with white plaster panels and a hipped
//     kawara roof, a stone step at its door; past the end, a stone
//     stair climbing the slope between pines and a bamboo fence.
//   · Karuizawa — a highland timber chalet with a steep snow roof and a stone
//     chimney; past the end, a log pile and larches behind a rail fence.
//   · Yoshino — a cedar-board station with a silver gable roof and a lean-to
//     porch; past the end, a small woodshed with its stack, and cedars,
//     behind a cherry-wood fence.
// No torii, no pagoda, no stone lantern, nothing religious anywhere near the
// platform (none at all in this file). These are 'quiet' stops: the two
// paper lanterns hang from brackets on the track-side posts instead of an
// LED strip, and the only night light is the lanterns, the lamps and the
// station building's own windows.
//
// The single canopy accent is the eave fascia, the district green muted
// down to moss (FAMILY_SATURATED_ACCENT.green is false: never vermilion).
// ————————————————————————————————————————————————————————————————

// ——— The canopy, in the unsigned station frame (x from the track centre) ———

/** Post rows. The track-side row stays short of the door queues (x ≥ 4.75) with its stone base. */
const ROW_IN = 4.3
const ROW_OUT = 13.4
/** The ridge sits halfway between the rows, so both skirts are the same. */
const RIDGE_X = (ROW_IN + ROW_OUT) / 2
/** Eaves 1.85 past each row (≤ 4.5), the track-side one well clear of the gálibo at 2.2. */
const EAVE_RUN_OUT = 1.85
const EAVE_IN = ROW_IN - EAVE_RUN_OUT
const EAVE_OUT = ROW_OUT + EAVE_RUN_OUT
/** The skirt's run from the eave to the break where the gable roof rises out of it. */
const SKIRT_RUN = 3.05
const BREAK_IN = EAVE_IN + SKIRT_RUN
const BREAK_OUT = EAVE_OUT - SKIRT_RUN
/** Skirt ≈ 23°, gable roof ≈ 32°: low and wide like Nara's, but the gable still reads at 300 u. */
const SKIRT_PITCH = 0.42
const GABLE_PITCH = 0.62
const SKIRT_SLOPE = Math.atan(SKIRT_PITCH)
const GABLE_SLOPE = Math.atan(GABLE_PITCH)
/** Post tops = underside of the longitudinal eave beams (keta) and the tie beams. */
const POST_TOP = 6.0
const BEAM_H = 0.3
const KETA_TOP = POST_TOP + BEAM_H
/** Roof sheet thickness (kawara over boarding). */
const SHEET = 0.16
/**
 * The roof rides this far above the beams (rafter depth): with the sheet laid
 * straight on the keta, the beam edges and the tie-beam ends broke through the
 * skirt as brown studs on the roof (seen from the outside orbit).
 */
const ROOF_LIFT = 0.14
/** The central purlin the lamps and のりば boards hang from, laid on the tie beams. */
const PURLIN_X = 8.5
const PURLIN_BOTTOM = KETA_TOP
/**
 * Post stations along the platform. Chosen around the fixed furniture:
 * nothing at z 6.3–13.7 in the track-side row (the name board hangs there),
 * nothing near −22 in the rear row (the CCTV mount), and a post at ±33 so the
 * hipped ends are carried.
 */
const POST_ZS = [-33, -19.5, -5.5, 5.5, 19.5, 33]
/** The two posts that carry a paper-lantern bracket. */
const LANTERN_ZS = [-19.5, 19.5]
const LANTERN_ANCHOR_X = 3.75
const LANTERN_ANCHOR_Y = 3.55
/** Skirt eave at the ends of the run; the hipped end skirts fall from ±(HALF_LEN − SKIRT_RUN). */
const HALF_LEN = 35.5
const END_BREAK = HALF_LEN - SKIRT_RUN
/** The gable roof overhangs its gable face by this much. */
const GABLE_OVER = 0.6

/**
 * Nara's palette (ArtPass023), shared by the three canopies. The kawara is a
 * step lighter than Nara's (ibushi silver rather than near-black): seen from
 * the outside orbit a 13 u-wide roof in Nara's tone read as one flat slab,
 * and the lighter grey lets the sun separate the skirt from the gable roof.
 */
const P = {
  timber: 0x3b2b20,
  timberWarm: 0x634633,
  stone: 0x77766e,
  stoneDark: 0x535952,
  kawara: 0x3e4a4b,
  kawaraRidge: 0x2b3536,
  gable: 0x2a211b,
  bench: 0x6e5238,
  clockFace: 0xf1ecdf,
  window: 0xffc77a,
  signBox: 0xf4ead2,
  pine: 0x2c4a32,
  pineLight: 0x3d5e3a,
  cedar: 0x2a4630,
  cedarLight: 0x355a38,
  larch: 0x4a6a3a,
  larchLight: 0x5d7d44,
  bark: 0x4a3626,
  logEnd: 0xb08a5c,
} as const

/** Top of the canopy roof surface at unsigned x (either side, skirt or gable roof). */
function roofTop(x: number) {
  const d = Math.min(x - EAVE_IN, EAVE_OUT - x)
  const skirtTopAtRow = KETA_TOP + ROOF_LIFT + SHEET
  if (d <= SKIRT_RUN) return skirtTopAtRow + (d - EAVE_RUN_OUT) * SKIRT_PITCH
  return skirtTopAtRow + (SKIRT_RUN - EAVE_RUN_OUT) * SKIRT_PITCH + (d - SKIRT_RUN) * GABLE_PITCH
}
const BREAK_Y = roofTop(BREAK_IN)
const RIDGE_Y = roofTop(RIDGE_X)
const EAVE_Y = roofTop(EAVE_IN)

/** The district accent, muted to moss: one colour per canopy, never saturated in green (Haruto). */
function mutedAccent(accent: number) {
  const r = ((accent >> 16) & 255) / 255
  const g = ((accent >> 8) & 255) / 255
  const b = (accent & 255) / 255
  const l = 0.3 * r + 0.59 * g + 0.11 * b
  const mix = (c: number) => Math.round(Math.min(1, (c * 0.35 + l * 0.65) * 0.62) * 255)
  return (mix(r) << 16) | (mix(g) << 8) | mix(b)
}

/** A straight member between two points, any direction (hip rafters, bargeboards, braces). */
function member(b: KitBuilder, a: Vec3, c: Vec3, t: number, d: number, color: number, o: KitPieceOptions = {}) {
  const dx = c[0] - a[0]
  const dy = c[1] - a[1]
  const dz = c[2] - a[2]
  const len = Math.hypot(dx, dy, dz)
  // Euler XYZ with x = 0: local X goes to (cos rz·cos ry, sin rz, −cos rz·sin ry).
  const rz = Math.asin(dy / len)
  const ry = Math.atan2(-dz, dx)
  b.box([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], [len, t, d], color, { ...o, rot: [0, ry, rz] })
}

/** A roof sheet across x (ridge along z), top surface on the canopy's own `roofTop`. */
function sheetX(b: KitBuilder, x0: number, x1: number, len: number, rise: 1 | -1, slope: number, color: number, o: KitPieceOptions) {
  const cx = (x0 + x1) / 2
  const top = roofTop(cx)
  b.box([cx, top - (SHEET / 2) / Math.cos(slope), 0], [(x1 - x0) / Math.cos(slope), SHEET, len], color, { ...o, rot: [0, 0, rise * slope] })
}

function irimoyaCanopy(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const accent = mutedAccent(p.accent)

  // Posts on stone bases, two rows. The bases are the Nara signature and the
  // first thing the platform camera reads as "country station".
  for (const z of POST_ZS) {
    for (const x of [ROW_IN, ROW_OUT]) {
      b.box([x, top + 0.2, z], [0.68, 0.4, 0.7], P.stone, { rest: 'slab' })
      b.box([x, (top + 0.4 + POST_TOP) / 2, z], [0.34, POST_TOP - top - 0.4, 0.36], P.timber, { role: 'column' })
    }
    // Tie beam across both rows, ending flush with the keta: anything past the
    // rows at this height would break through the falling skirt.
    b.box([RIDGE_X, POST_TOP + BEAM_H / 2, z], [ROW_OUT - ROW_IN + 0.3, BEAM_H, 0.3], P.timberWarm)
    // King post up to the ridge: the open truss you see from the platform.
    b.box([RIDGE_X, (KETA_TOP + RIDGE_Y - 0.25) / 2, z], [0.2, RIDGE_Y - 0.25 - KETA_TOP, 0.2], P.timber)
    // Braces (方杖) from each post out to the eave purlin.
    member(b, [ROW_IN - 0.12, POST_TOP - 1.0, z], [ROW_IN - 0.75, POST_TOP + 0.02, z], 0.14, 0.14, P.timber)
    member(b, [ROW_OUT + 0.12, POST_TOP - 1.0, z], [ROW_OUT + 0.75, POST_TOP + 0.02, z], 0.14, 0.14, P.timber)
  }
  // Keta along both rows, the eave purlins (出桁) the braces carry, and the
  // purlin down the middle for the lamps.
  for (const x of [ROW_IN, ROW_OUT]) b.box([x, POST_TOP + BEAM_H / 2, 0], [0.3, BEAM_H, HALF_LEN * 2 - 1.2], P.timberWarm)
  for (const x of [ROW_IN - 0.8, ROW_OUT + 0.8]) b.box([x, POST_TOP - 0.03, 0], [0.18, 0.18, HALF_LEN * 2 - 2.4], P.timber)
  b.box([PURLIN_X, PURLIN_BOTTOM + 0.13, 0], [0.26, 0.26, HALF_LEN * 2 - 2.4], P.timberWarm)

  // ——— The roof: hipped skirt all round, gable roof out of it ———
  const roofOpts: KitPieceOptions = { snow: true, role: 'roof' }
  // Long skirts stop half a run short of the ends; the hip rafters hide the seam.
  const skirtLen = 2 * (HALF_LEN - SKIRT_RUN / 2)
  sheetX(b, EAVE_IN, BREAK_IN + 0.12, skirtLen, 1, SKIRT_SLOPE, P.kawara, roofOpts)
  sheetX(b, BREAK_OUT - 0.12, EAVE_OUT, skirtLen, -1, SKIRT_SLOPE, P.kawara, roofOpts)
  // End skirts (the hips), falling outward along z.
  const endW = EAVE_OUT - EAVE_IN - SKIRT_RUN
  const endLen = SKIRT_RUN / Math.cos(SKIRT_SLOPE)
  for (const s of [-1, 1] as const) {
    const zc = s * (END_BREAK + SKIRT_RUN / 2)
    const yc = (BREAK_Y + EAVE_Y) / 2 - (SHEET / 2) / Math.cos(SKIRT_SLOPE)
    b.box([RIDGE_X, yc, zc], [endW, SHEET, endLen + 0.1], P.kawara, { ...roofOpts, rot: [s * SKIRT_SLOPE, 0, 0] })
  }
  // Hip rafters (隅棟) from each eave corner up to the break.
  for (const s of [-1, 1] as const) {
    for (const [xe, xb] of [
      [EAVE_IN, BREAK_IN],
      [EAVE_OUT, BREAK_OUT],
    ] as const) {
      member(b, [xe, EAVE_Y + 0.1, s * HALF_LEN], [xb, BREAK_Y + 0.12, s * END_BREAK], 0.3, 0.34, P.kawaraRidge, roofOpts)
    }
  }
  // The gable roof: two planes from the break to the ridge, a ridge, two ends.
  const gableLen = 2 * (END_BREAK + GABLE_OVER)
  sheetX(b, BREAK_IN - 0.15, RIDGE_X + 0.02, gableLen, 1, GABLE_SLOPE, P.kawara, roofOpts)
  sheetX(b, RIDGE_X - 0.02, BREAK_OUT + 0.15, gableLen, -1, GABLE_SLOPE, P.kawara, roofOpts)
  b.box([RIDGE_X, RIDGE_Y + 0.1, 0], [0.5, 0.36, gableLen + 0.5], P.kawaraRidge, roofOpts)
  for (const s of [-1, 1] as const) {
    // Onigawara blocks at the ridge ends.
    b.box([RIDGE_X, RIDGE_Y + 0.22, s * (gableLen / 2 + 0.25)], [0.7, 0.62, 0.3], P.kawaraRidge, roofOpts)
    // The triangular gable (妻), set back under its own roof, built as four
    // stacked boards inscribed in the triangle; the bargeboards in front of
    // its sloped edges cover the steps.
    const zf = s * (END_BREAK + 0.05)
    const bands = 4
    const h = (RIDGE_Y - BREAK_Y) / bands
    for (let i = 0; i < bands; i++) {
      const y1 = BREAK_Y + (i + 1) * h
      const half = Math.max(0.3, (RIDGE_Y - y1) / GABLE_PITCH)
      b.box([RIDGE_X, BREAK_Y + (i + 0.5) * h, zf], [half * 2, h + 0.01, 0.14], P.gable)
    }
    // Bargeboards (破風) along the gable's two sloped edges.
    const zb = s * (END_BREAK + GABLE_OVER - 0.08)
    member(b, [BREAK_IN - 0.15, BREAK_Y - 0.14, zb], [RIDGE_X, RIDGE_Y - 0.14, zb], 0.4, 0.14, P.timberWarm)
    member(b, [BREAK_OUT + 0.15, BREAK_Y - 0.14, zb], [RIDGE_X, RIDGE_Y - 0.14, zb], 0.4, 0.14, P.timberWarm)
  }
  // The accent: fascia boards (鼻隠し) all round the skirt's eave.
  for (const x of [EAVE_IN + 0.06, EAVE_OUT - 0.06]) {
    b.box([x, EAVE_Y - 0.2, 0], [0.12, 0.3, skirtLen], accent, { snow: true, role: 'roof' })
  }
  for (const s of [-1, 1] as const) {
    b.box([RIDGE_X, EAVE_Y - 0.2, s * (HALF_LEN - 0.06)], [endW, 0.3, 0.12], accent, { snow: true })
  }

  // ——— The kept fixtures, hung from the structure ———
  addLampHousings(b, p, PURLIN_BOTTOM, P.timber)
  // のりば boards: a short hanger bar under the purlin carries each pair of rods.
  for (const [, , z] of p.anchors.hangingSigns) {
    b.box([7.55, PURLIN_BOTTOM - 0.04, z], [2.1, 0.08, 0.1], P.timber)
  }
  addHangingSignRods(b, p, PURLIN_BOTTOM - 0.08, P.timber)
  addNameBoardMount(b, p, POST_TOP, P.timber, P.timber)
  // Paper lanterns on iron brackets off the two track-side posts.
  for (const [x, y, z] of p.anchors.lanterns) {
    const armY = y + LANTERN_RADIUS + 0.05
    b.box([(x + ROW_IN) / 2 - 0.05, armY, z], [ROW_IN - x + 0.1, 0.07, 0.07], P.timber)
  }
}

function platformFurniture(b: KitBuilder, p: StationKitParams) {
  addBench(b, p, 11.3, -13, P.bench, P.timber)
  addBench(b, p, 11.3, 12.5, P.bench, P.timber)
  addClock(b, PURLIN_X, 5.3, 7.5, PURLIN_BOTTOM, P.clockFace, P.timber)
}

// ——— Shared pieces for the buildings and vignettes ———

/** A rear fence along the platform's back edge, open in front of the building door. */
function rearFence(b: KitBuilder, p: StationKitParams, gap: readonly [number, number], color: number, railYs: readonly number[]) {
  const top = p.geom.top
  const x = p.geom.outer - 0.15
  const runs: [number, number][] = [
    [-34.8, gap[0]],
    [gap[1], 34.8],
  ]
  for (const [z0, z1] of runs) {
    for (const y of railYs) b.box([x, top + y, (z0 + z1) / 2], [0.07, 0.08, z1 - z0], color)
    const posts = Math.max(1, Math.round((z1 - z0) / 6))
    const h = railYs[railYs.length - 1] + 0.1
    for (let i = 0; i <= posts; i++) b.box([x, top + h / 2, z0 + ((z1 - z0) * i) / posts], [0.1, h, 0.1], color, { rest: 'slab' })
  }
}

/** Staff steps from the platform end down to the cess: plain railway kit. */
function staffSteps(b: KitBuilder, p: StationKitParams, color: number) {
  const g = p.ground(12.6)
  ;[0.78, 0.36].forEach((stepTop, i) => {
    const foot = g - 0.12
    b.box([12.6, (stepTop + foot) / 2, 35.5 + i * 0.8], [1.2, stepTop - foot, 0.8], color, { rest: 'ground' })
  })
}

/**
 * A spire conifer (larch, cedar): a tapering trunk and three overlapping
 * pointed cones, narrowing upwards. These were stacked cylinders — flat tops
 * and vertical flanks read as a toy's stacked discs from the cab; the cone's
 * sloped flank and point are what make a conifer at 100 u. Cheaper, too:
 * 68 triangles a tree where the cylinders cost 112. The flanks are steeper
 * than the snow threshold, so in winter they stay dark — as a cedar sheds.
 */
function spire(b: KitBuilder, p: StationKitParams, x: number, z: number, h: number, w: number, dark: number, light: number) {
  const g = p.ground(x)
  b.cone([x, g + h * 0.3 - 0.1, z], [0.4, h * 0.6, 0.4], P.bark, { rest: 'ground', sides: 6, top: 0.5 })
  b.cone([x, g + h * 0.5, z], [w, h * 0.42, w], dark, { snow: true })
  b.cone([x, g + h * 0.7, z], [w * 0.72, h * 0.36, w * 0.72], light, { snow: true })
  b.cone([x, g + h * 0.86, z], [w * 0.44, h * 0.28, w * 0.44], light, { sides: 6, snow: true })
}

/**
 * A Japanese black pine (黒松) as the old town trims it: a tapering trunk and
 * three flat, cushion-shaped pads (frustums, wider at the base), each a
 * little off the axis the way a trained pine grows sideways. The pads' shallow
 * flanks take snow. The offsets are fixed, not rolled: no new dice.
 */
function pine(b: KitBuilder, p: StationKitParams, x: number, z: number, h: number, w: number, dark: number, light: number) {
  const g = p.ground(x)
  // The trunk runs up through all three pads: thin pads with air between them must not float.
  b.cone([x, g + h * 0.43 - 0.1, z], [0.44, h * 0.86, 0.44], P.bark, { rest: 'ground', sides: 6, top: 0.45 })
  b.cone([x - 0.6, g + h * 0.52, z + 0.4], [w, h * 0.11, w * 0.85], dark, { snow: true, top: 0.7 })
  b.cone([x + 0.55, g + h * 0.7, z - 0.35], [w * 0.72, h * 0.1, w * 0.64], light, { snow: true, top: 0.7 })
  b.cone([x - 0.15, g + h * 0.86, z + 0.15], [w * 0.46, h * 0.1, w * 0.42], light, { sides: 6, snow: true, top: 0.6 })
}

/** A box whose foot sits on the lower of the ground under its two x edges. */
function grounded(b: KitBuilder, p: StationKitParams, x0: number, x1: number, z: number, d: number, topY: number, color: number, o: KitPieceOptions = {}) {
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.1
  b.box([(x0 + x1) / 2, (foot + topY) / 2, z], [x1 - x0, topY - foot, d], color, { ...o, rest: 'ground' })
}

/** Ground level a building stands on: the lowest point under its footprint, so no corner floats. */
function footOf(p: StationKitParams, x0: number, x1: number) {
  return Math.min(p.ground(x0), p.ground(x1), p.ground((x0 + x1) / 2)) - 0.1
}

/**
 * The station building's floor: at platform level, as at most country
 * stations (you walk straight off the platform into the waiting room), on a
 * stone plinth down to the ground. Everything off the slab and below the
 * walking surface has to stand on the ground (the contract's support rule),
 * so the building's walls start here, never lower.
 */
function floorOf(p: StationKitParams, x0: number, x1: number) {
  return Math.max(p.geom.top + 0.02, Math.max(p.ground(x0), p.ground(x1)) + 0.3)
}

/**
 * Lit windows on the road side of a station building. Without them the
 * outside orbit, which mostly looks at the building from behind, saw a black
 * block at 22:00 however warm the platform face was.
 */
function backWindows(b: KitBuilder, x1: number, y: number, zs: readonly number[], h: number, w: number) {
  for (const z of zs) b.box([x1 + 0.04, y, z], [0.08, h, w], P.window, { glow: true })
}

/** Stone paving from the platform's back edge to the building door, at walking level. */
function forecourt(b: KitBuilder, p: StationKitParams, x0: number, z: number, width: number, color: number) {
  grounded(b, p, p.geom.outer, x0 + 0.1, z, width, p.geom.top, color)
}

// ——— Kiyomizu: dark timber and plaster, hipped kawara, a stone step ———

const KIYOMIZU = {
  plaster: 0xe3dccb,
  timber: 0x2b211b,
  stone: 0x8a8678,
  kawara: 0x343d3f,
  fence: 0xa48a55,
  /** The shadowed joints between the canes, and the bound battens over them. */
  fenceJoint: 0x4f3f22,
  fenceBatten: 0x6f5a32,
  path: 0x9b9586,
} as const

function kiyomizuBuilding(b: KitBuilder, p: StationKitParams) {
  const C = KIYOMIZU
  const [x0, x1, z0, z1] = [16.0, 23.6, 11, 27]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = footOf(p, x0, x1)
  const floor = floorOf(p, x0, x1)
  const wallTop = floor + 3.6
  b.box([cx, (foot + floor) / 2, cz], [x1 - x0 + 0.3, floor - foot, z1 - z0 + 0.3], C.stone, { rest: 'ground' })
  b.box([cx, (floor + wallTop) / 2, cz], [x1 - x0, wallTop - floor, z1 - z0], C.plaster)
  // Dark timber frame on the plaster: corner and bay posts, sill and head beams.
  for (const z of [z0, z0 + 4, z0 + 8, z0 + 12, z1]) {
    b.box([x0 - 0.06, (floor + wallTop) / 2, z], [0.2, wallTop - floor, 0.26], C.timber)
  }
  for (const z of [z0, z1]) b.box([x1 + 0.06, (floor + wallTop) / 2, z], [0.2, wallTop - floor, 0.26], C.timber)
  for (const y of [floor + 0.12, floor + 2.75, wallTop - 0.12]) {
    b.box([cx, y, cz], [x1 - x0 + 0.14, 0.22, z1 - z0 + 0.14], C.timber)
  }
  // Lattice windows (lit at night) in two bays, the door bay open and lit.
  for (const z of [z0 + 2, z1 - 2]) {
    b.box([x0 - 0.04, floor + 1.55, z], [0.08, 1.3, 2.4], P.window, { glow: true })
    for (const dz of [-0.6, 0, 0.6]) b.box([x0 - 0.1, floor + 1.55, z + dz], [0.06, 1.3, 0.06], C.timber)
  }
  b.box([x0 - 0.04, floor + 1.15, cz], [0.08, 2.3, 2.6], P.window, { glow: true })
  // The station's name box over the door, a soft lit panel (no brand, no symbol).
  b.box([x0 - 0.16, floor + 3.0, cz], [0.16, 0.5, 3.4], P.signBox, { glow: true })
  backWindows(b, x1, floor + 1.55, [z0 + 4, cz, z1 - 4], 1.3, 2.0)
  // Hipped kawara roof (寄棟): two long planes, two hip ends, a ridge.
  const eave = wallTop + 0.05
  const over = 0.9
  const half = (x1 - x0) / 2 + over
  const rise = half * 0.5
  const a = Math.atan(rise / half)
  const w = half / Math.cos(a)
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * half) / 2, eave + rise / 2, cz], [w, 0.2, z1 - z0 + 2 * over - 2.2], C.kawara, { rot: [0, 0, -s * a], snow: true })
    b.box([cx, eave + rise / 2, cz + s * ((z1 - z0) / 2 + over - half / 2)], [x1 - x0 + 2 * over - 2.2, 0.2, w], C.kawara, {
      rot: [s * a, 0, 0],
      snow: true,
    })
  }
  b.box([cx, eave + rise + 0.05, cz], [0.42, 0.3, z1 - z0 + 2 * over - 2 * half + 0.6], P.kawaraRidge, { snow: true })
  // Stone paving off the platform, and the stone step (沓脱石) at the door.
  forecourt(b, p, x0, cz, 3.4, C.path)
  b.box([x0 - 0.55, p.geom.top + 0.11, cz], [0.9, 0.22, 2.2], C.stone)
}

function kiyomizuVignette(b: KitBuilder, p: StationKitParams) {
  const C = KIYOMIZU
  staffSteps(b, p, C.stone)
  // Everything sits 6–15 u off the track and 6–25 u past the platform end:
  // inside the stopped driver's windscreen, which is where it earns its keep.
  // A stone stair climbing the slope ahead (the 坂 of the old town), walled in.
  for (let i = 0; i < 5; i++) {
    const z = 41 + i * 1.6
    grounded(b, p, 9.0, 11.6, z, 1.6, p.ground(10.3) + 0.3 + i * 0.36, C.path)
  }
  grounded(b, p, 11.8, 12.5, 46.5, 12, p.ground(12) + 2.1, C.stone)
  // A bamboo screen (竹垣) between the line and the stair: a solid woven panel
  // between posts, the kind that edges old Kyoto lanes.
  const fx = 7.4
  const g = p.ground(fx)
  grounded(b, p, fx - 0.05, fx + 0.05, 42.5, 9, g + 1.45, C.fence)
  for (const z of [38, 41, 44, 47]) b.box([fx, g + 0.75, z], [0.16, 1.7, 0.16], KIYOMIZU.timber, { rest: 'ground' })
  b.box([fx, g + 1.5, 42.5], [0.2, 0.1, 9.2], KIYOMIZU.timber)
  // Its weave, on the face the line sees (建仁寺垣): from the stopped cab the
  // panel was one flat tan board. Dark joints between the split canes and a
  // bound bamboo batten (押縁) across them, over a dark kickboard, are what
  // make it read as bamboo. Everything here is low and off the walking
  // surface, so (support rule) everything stands on the ground: the batten is
  // not a floating rail but the visible band of a batten-coloured layer that
  // a slightly prouder cane-coloured layer covers up to just under it. Each
  // layer is 12 mm proud of the one behind (enough depth to never fight at
  // this range); 14 boxes, 168 triangles.
  const face = fx - 0.05
  const layer = (dx: number, topY: number, color: number) => grounded(b, p, face - dx - 0.012, face - dx, 42.5, 9, topY, color)
  layer(0, g + 0.84, C.fenceBatten)
  layer(0.012, g + 0.74, C.fence)
  layer(0.024, g + 0.24, C.fenceJoint)
  for (let i = 1; i < 12; i++) {
    const z = 38 + i * 0.75
    const foot = p.ground(face) - 0.1
    b.box([face - 0.05, (foot + g + 1.42) / 2, z], [0.02, g + 1.42 - foot, 0.05], C.fenceJoint, { rest: 'ground' })
  }
  // Two black pines, flat-crowned: one at the stair head, one behind the wall.
  const h0 = 6.6 + p.rng() * 1.2
  pine(b, p, 10.3, 54.5, h0, 4.6, P.pine, P.pineLight)
  pine(b, p, 14.8, 43, h0 + 1.4, 3.8, P.pine, P.pineLight)
}

// ——— Karuizawa: highland timber chalet, steep snow roof, log pile ———

const KARUIZAWA = {
  log: 0x8a5d36,
  logDark: 0x5b3b22,
  stone: 0x6f6d66,
  roof: 0x3b4a3e,
  trim: 0xd8cfb8,
  fence: 0x4c3524,
} as const

function karuizawaBuilding(b: KitBuilder, p: StationKitParams) {
  const C = KARUIZAWA
  const [x0, x1, z0, z1] = [16.2, 23.0, 10, 26]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const door = z1 - 6.5
  const foot = footOf(p, x0, x1)
  const floor = floorOf(p, x0, x1)
  const wallTop = floor + 3.2
  b.box([cx, (foot + floor) / 2, cz], [x1 - x0 + 0.3, floor - foot, z1 - z0 + 0.3], C.stone, { rest: 'ground' })
  b.box([cx, (floor + wallTop) / 2, cz], [x1 - x0, wallTop - floor, z1 - z0], C.log)
  // Log courses read as dark lines on the platform face.
  for (const y of [floor + 0.7, floor + 1.5, floor + 2.3, floor + 3.05]) {
    b.box([x0 - 0.04, y, cz], [0.08, 0.1, z1 - z0], C.logDark)
  }
  // Corner log ends crossing past the walls.
  for (const z of [z0, z1]) b.box([x0 + 0.1, (floor + wallTop) / 2, z], [0.5, wallTop - floor, 0.5], C.logDark)
  // Tall windows with white trim, lit at night.
  for (const z of [z0 + 2.5, z0 + 5.5, z1 - 2.5]) {
    b.box([x0 - 0.05, floor + 1.7, z], [0.08, 1.7, 1.2], P.window, { glow: true })
    b.box([x0 - 0.09, floor + 2.65, z], [0.08, 0.14, 1.5], C.trim)
  }
  b.box([x0 - 0.05, floor + 1.15, door], [0.08, 2.3, 2.2], P.window, { glow: true })
  // Steep 45° gable roof, ridge along the line, so the snow slides off. The
  // gable fill is a square prism turned 45°: at this pitch its two upper faces
  // lie exactly under the roof planes, a true triangle at both ends.
  const half = (x1 - x0) / 2
  const apex = wallTop + half
  // Raised and shrunk by the same amount the apex and both upper faces stay
  // put, while its lower point clears the walking level (the support rule).
  const lift = 0.5
  const diag = (half - lift) * Math.SQRT2
  b.box([cx, wallTop + lift, cz], [diag, diag, z1 - z0], C.log, { rot: [0, 0, Math.PI / 4] })
  const over = 0.8
  const planeW = (half + over) * Math.SQRT2
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * (half + over)) / 2, apex - (half + over) / 2 + 0.17, cz], [planeW, 0.22, z1 - z0 + 1.6], C.roof, {
      rot: [0, 0, -s * (Math.PI / 4)],
      snow: true,
    })
  }
  b.box([cx, apex + 0.28, cz], [0.36, 0.2, z1 - z0 + 1.7], C.logDark, { snow: true })
  // Stone chimney through the rear slope.
  const chx = cx + half * 0.5
  b.box([chx, (wallTop + apex + 1.2) / 2, z0 + 3.5], [0.9, apex + 1.2 - wallTop, 0.9], C.stone, { snow: true })
  // A bracketed porch roof over the door, the name box under it, the paving to it.
  b.box([x0 - 0.9, wallTop - 0.25, door], [1.9, 0.16, 3.6], C.roof, { rot: [0, 0, 0.35], snow: true })
  b.box([x0 - 0.12, wallTop - 0.85, door], [0.16, 0.45, 2.8], P.signBox, { glow: true })
  backWindows(b, x1, floor + 1.7, [z0 + 4, z1 - 4], 1.2, 1.6)
  forecourt(b, p, x0, door, 3.0, C.stone)
}

function karuizawaVignette(b: KitBuilder, p: StationKitParams) {
  const C = KARUIZAWA
  staffSteps(b, p, C.stone)
  // The log pile: a stack of cut larch along the line, its sawn ends towards
  // the cab. Built as ground-standing blocks plus a front row of whole logs,
  // because nothing below the platform may hang in the air (support rule).
  const lx = 9.8
  grounded(b, p, lx - 1.2, lx + 1.2, 43, 5.0, p.ground(lx) + 1.5, C.logDark, { snow: true })
  for (const s of [-1, 1] as const) grounded(b, p, lx - 1.15, lx + 1.15, 43 + s * 2.52, 0.06, p.ground(lx) + 1.45, P.logEnd)
  const r = 0.34
  for (const dx of [-1.55, -2.25]) {
    b.cylinder([lx + dx, p.ground(lx + dx) + r - 0.04, 43], [r * 2, 5.4, r * 2], C.log, { rot: [Math.PI / 2, 0, 0], sides: 6, rest: 'ground', snow: true })
  }
  // A split-log rail fence between the line and the pile: posts and one high rail.
  const fx = 6.4
  const fg = p.ground(fx)
  for (const z of [37.5, 42, 46.5, 51]) b.box([fx, fg + 0.75, z], [0.18, 1.7, 0.18], C.fence, { rest: 'ground' })
  b.box([fx, fg + 1.45, 44.25], [0.14, 0.16, 13.6], C.fence)
  // Larches: taller and lighter than Kiyomizu's pines.
  const h0 = 9 + p.rng() * 2
  spire(b, p, 13.0, 40, h0, 3.2, P.larch, P.larchLight)
  spire(b, p, 14.6, 51, h0 + 1.6, 3.4, P.larch, P.larchLight)
  spire(b, p, 10.0, 56.5, h0 - 1.2, 3.0, P.larch, P.larchLight)
}

// ——— Yoshino: cedar boards, silver gable roof, lean-to porch, woodshed ———

const YOSHINO = {
  cedar: 0x70503a,
  cedarDark: 0x5e3a26,
  stone: 0x7a786e,
  roof: 0x7c8488,
  roofDark: 0x5c6468,
  cherry: 0x7b3f32,
  firewood: 0x7a5a3a,
} as const

function yoshinoBuilding(b: KitBuilder, p: StationKitParams) {
  const C = YOSHINO
  const [x0, x1, z0, z1] = [16.4, 22.4, 12, 26]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = footOf(p, x0, x1)
  const floor = floorOf(p, x0, x1)
  const wallTop = floor + 3.3
  b.box([cx, (foot + floor) / 2, cz], [x1 - x0 + 0.3, floor - foot, z1 - z0 + 0.3], C.stone, { rest: 'ground' })
  b.box([cx, (floor + wallTop) / 2, cz], [x1 - x0, wallTop - floor, z1 - z0], C.cedar)
  // Battens over the cedar boards (read from the cab as vertical stripes).
  for (const z of [z0 + 0.6, z0 + 3, z0 + 5.4, z1 - 5.4, z1 - 3, z1 - 0.6]) {
    b.box([x0 - 0.05, (floor + wallTop) / 2, z], [0.08, wallTop - floor, 0.12], C.cedarDark)
  }
  for (const z of [z0 + 4.2, z1 - 4.2]) b.box([x0 - 0.04, floor + 1.75, z], [0.08, 1.2, 1.6], P.window, { glow: true })
  // Waiting room glazing behind the porch, lit warm.
  b.box([x0 - 0.04, floor + 1.2, cz], [0.08, 2.2, 3.0], P.window, { glow: true })
  // Gable roof along the line, ≈ 29°, galvanised silver; gables at both ends.
  const half = (x1 - x0) / 2
  const over = 0.7
  const pitch = 0.55
  const a = Math.atan(pitch)
  const rise = half * pitch
  const apex = wallTop + rise
  const planeW = (half + over) / Math.cos(a)
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * (half + over)) / 2, apex - ((half + over) * pitch) / 2 + 0.1, cz], [planeW, 0.18, z1 - z0 + 1.4], C.roof, {
      rot: [0, 0, -s * a],
      snow: true,
    })
  }
  b.box([cx, apex + 0.12, cz], [0.3, 0.16, z1 - z0 + 1.5], C.roofDark, { snow: true })
  for (const s of [-1, 1] as const) {
    const z = cz + s * ((z1 - z0) / 2)
    const bands = 3
    for (let i = 0; i < bands; i++) {
      const y1 = wallTop + ((i + 1) * rise) / bands
      const bw = Math.max(0.3, ((apex - y1) / pitch) * 2)
      b.box([cx, wallTop + ((i + 0.5) * rise) / bands, z], [bw, rise / bands + 0.01, 0.12], C.cedar)
    }
  }
  // The lean-to porch (庇) over the platform side on two posts, the name box
  // on its fascia, the paving under it.
  const porchX = x0 - 1.6
  for (const z of [cz - 2.4, cz + 2.4]) {
    const g = p.ground(porchX) - 0.1
    b.box([porchX, (g + wallTop - 0.3) / 2, z], [0.18, wallTop - 0.3 - g, 0.18], C.cedarDark, { rest: 'ground' })
  }
  b.box([x0 - 0.75, wallTop - 0.15, cz], [2.1, 0.14, 6.2], C.roof, { rot: [0, 0, 0.25], snow: true })
  b.box([porchX - 0.05, wallTop - 0.62, cz], [0.14, 0.42, 3.0], P.signBox, { glow: true })
  backWindows(b, x1, floor + 1.7, [z0 + 3.5, z1 - 3.5], 1.2, 1.5)
  forecourt(b, p, x0, cz, 4.4, C.stone)
}

function yoshinoVignette(b: KitBuilder, p: StationKitParams) {
  const C = YOSHINO
  staffSteps(b, p, C.stone)
  // The woodshed (薪小屋): four posts, a lean-to roof, the stack inside.
  const [sx0, sx1, sz0, sz1] = [8.4, 11.2, 43, 48]
  const g = Math.min(p.ground(sx0), p.ground(sx1)) - 0.1
  for (const x of [sx0, sx1]) {
    for (const z of [sz0, sz1]) {
      const h = x === sx0 ? 2.3 : 2.9
      b.box([x, g + h / 2, z], [0.16, h, 0.16], C.cedarDark, { rest: 'ground' })
    }
  }
  b.box([(sx0 + sx1) / 2, g + 2.68, (sz0 + sz1) / 2], [sx1 - sx0 + 0.9, 0.14, sz1 - sz0 + 0.8], C.roof, {
    rot: [0, 0, Math.atan(0.6 / (sx1 - sx0))],
    snow: true,
  })
  grounded(b, p, sx0 + 0.35, sx1 - 0.3, (sz0 + sz1) / 2, sz1 - sz0 - 0.6, g + 1.7, C.firewood)
  // The stack's sawn face towards the line.
  grounded(b, p, sx0 + 0.25, sx0 + 0.35, (sz0 + sz1) / 2, sz1 - sz0 - 0.8, g + 1.6, P.logEnd)
  // Cherry-wood board fence along the line (板塀), low enough to see over.
  const fx = 6.8
  const fg = p.ground(fx)
  grounded(b, p, fx - 0.05, fx + 0.05, 44.25, 13.5, fg + 1.4, C.cherry)
  for (const z of [37.5, 42, 46.5, 51]) b.box([fx, fg + 0.75, z], [0.16, 1.7, 0.16], C.cedarDark, { rest: 'ground' })
  // Yoshino's own cedars (杉), tall and narrow.
  const h0 = 11 + p.rng() * 2
  spire(b, p, 13.4, 40.5, h0, 2.6, P.cedar, P.cedarLight)
  spire(b, p, 12.8, 53.5, h0 + 1.5, 2.8, P.cedar, P.cedarLight)
}

// ——— LOD1: the irimoya silhouette, six posts, the building block ———

/** A building's footprint for LOD1: x0, x1, z0, z1, wall height over the floor, roof pitch (rise/run). */
type Silhouette = readonly [number, number, number, number, number, number]

function lod1(b: KitBuilder, p: StationKitParams, building: Silhouette, wallColor: number, roofColor: number) {
  const top = p.geom.top
  const skirtLen = 2 * HALF_LEN
  sheetX(b, EAVE_IN, BREAK_IN + 0.12, skirtLen, 1, SKIRT_SLOPE, P.kawara, { snow: true, role: 'roof' })
  sheetX(b, BREAK_OUT - 0.12, EAVE_OUT, skirtLen, -1, SKIRT_SLOPE, P.kawara, { snow: true, role: 'roof' })
  const gableLen = 2 * (END_BREAK + GABLE_OVER)
  sheetX(b, BREAK_IN - 0.15, RIDGE_X + 0.02, gableLen, 1, GABLE_SLOPE, P.kawara, { snow: true, role: 'roof' })
  sheetX(b, RIDGE_X - 0.02, BREAK_OUT + 0.15, gableLen, -1, GABLE_SLOPE, P.kawara, { snow: true, role: 'roof' })
  for (const z of [-33, 0, 33]) {
    for (const x of [ROW_IN, ROW_OUT]) b.box([x, (top + POST_TOP) / 2, z], [0.34, POST_TOP - top, 0.36], P.timber, { rest: 'slab', role: 'column' })
  }
  // The building as a block under a two-plane roof at its own pitch (the
  // chalet's 45° is what tells Karuizawa apart even from this far).
  const [x0, x1, z0, z1, h, pitch] = building
  const foot = footOf(p, x0, x1)
  const wallTop = floorOf(p, x0, x1) + h
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  b.box([cx, (foot + wallTop) / 2, cz], [x1 - x0, wallTop - foot, z1 - z0], wallColor, { rest: 'ground' })
  const half = (x1 - x0) / 2 + 0.6
  const a = Math.atan(pitch)
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * half) / 2, wallTop + (half * pitch) / 2, cz], [half / Math.cos(a), 0.3, z1 - z0 + 1.2], roofColor, {
      rot: [0, 0, -s * a],
      snow: true,
    })
  }
}

function recipe(
  building: (b: KitBuilder, p: StationKitParams) => void,
  vignette: (b: KitBuilder, p: StationKitParams) => void,
  fence: { gap: readonly [number, number]; color: number },
  silhouette: Silhouette,
  wallColor: number,
  roofColor: number,
): StationKitRecipe {
  return {
    // Lamps and のりば boards stay where 0.2.3 hung them (the purlin runs over
    // them). The lanterns move off the door queue at z ±24 onto brackets on
    // the two track-side posts at ±19.5.
    anchors: () => ({ lanterns: LANTERN_ZS.map((z) => [LANTERN_ANCHOR_X, LANTERN_ANCHOR_Y, z] as Vec3) }),
    lod0: (b, p) => {
      irimoyaCanopy(b, p)
      platformFurniture(b, p)
      rearFence(b, p, fence.gap, fence.color, [0.5, 1.0])
      building(b, p)
      vignette(b, p)
    },
    lod1: (b, p) => lod1(b, p, silhouette, wallColor, roofColor),
  }
}

const buildings = {
  kiyomizu: recipe(kiyomizuBuilding, kiyomizuVignette, { gap: [17.3, 20.7], color: KIYOMIZU.fence }, [16.0, 23.6, 11, 27, 3.6, 0.5], KIYOMIZU.plaster, KIYOMIZU.kawara),
  karuizawa: recipe(karuizawaBuilding, karuizawaVignette, { gap: [17.5, 21.5], color: KARUIZAWA.fence }, [16.2, 23.0, 10, 26, 3.2, 1], KARUIZAWA.log, KARUIZAWA.roof),
  yoshino: recipe(yoshinoBuilding, yoshinoVignette, { gap: [16.5, 21.5], color: YOSHINO.cherry }, [16.4, 22.4, 12, 26, 3.3, 0.55], YOSHINO.cedar, YOSHINO.roof),
}

export const family: StationKitFamilyModule = {
  family: 'green',
  recipes: {
    ...buildings,
    'bamboo': buildings.kiyomizu,
    'forest-inn': buildings.karuizawa,
    'kofu': buildings.yoshino,
    'miyazaki': buildings.kiyomizu,
  },
}
