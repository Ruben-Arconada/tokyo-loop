import {
  addBench,
  addClock,
  addHangingSignRods,
  addLampHousings,
  addNameBoardMount,
  LANTERN_RADIUS,
  type FixtureAnchors,
  type KitBuilder,
  type KitPieceOptions,
  type StationKitFamilyModule,
  type StationKitParams,
  type StationKitRecipe,
  type Vec3,
} from '../stationKitRecipe.ts'

// ————————————————————————————————————————————————————————————————
// MARKET family (the shitamachi district): Takayama, Shirakawa-gō, Kōyasan,
// Uji, Kanazawa, Arashiyama. Nishiki — authored in ArtPass021 — is the
// sixth sibling and the one these have to sit beside without looking out of
// family: dark stained timber, kawara-grey roofs, warm plaster, one muted
// accent, a warm lamp at the eaves.
//
// The ring runs Kōyasan → Kanazawa → Takayama → Uji, four shitamachi stops in
// a row, so the family needs THREE canopy silhouettes and each of them must
// read as a different roof from the cab at 300 u and in the monochrome CCTV:
//
//   1 · kirizuma          (Takayama, Shirakawa-gō) — a timber gable on two
//       column rows, king-post trusses, purlins on principal rafters: the
//       ordinary 木造上屋 of a country line, the same family as Nishiki's.
//   2 · katanagare        (Kōyasan, Uji) — a single slope, HIGH at the track
//       and draining to the back, carried on one row of posts with arms
//       (腕木) and raking struts: the lean-to of small rural halts.
//   3 · clerestory-gable  (Kanazawa, Arashiyama) — the kirizuma's two rows
//       with a raised second gable (越屋根) over a glazed clerestory band:
//       the stepped profile reads even as a silhouette.
//
// Siblings that share a roof are told apart by what the panel allows to
// carry identity (Haruto): the station building behind the platform, the
// departure vignette past its end, and the building's colourway — never the
// canopy. Shirakawa-gō's gasshō thatch is its STATION BUILDING, not the
// platform roof (acta C17). No temple gates, no religious symbols anywhere
// near the platform; Kōyasan says "mountain monastery town" with cedar logs,
// not with a gate.
//
// Every number here is either a contract clearance (gálibo 2.2/7.2, the door
// queues at x 4.75–6.3, the CCTV mount at x 12.2, y 5.15, z −22, the name
// board at x 4.2, z 10) or a carpentry dimension; the comments say which.
// ————————————————————————————————————————————————————————————————

/** Station-local slab top (platformGeom.top): every 'slab' piece stands here. */
const TOP = 1.2

/** Shared carpentry: the same timber, tile and plaster as Nishiki (ArtPass021 MARKET), so the family reads as one. */
const WOOD = {
  post: 0x3b2c21, // dark stained cedar, Nishiki's structure2 family
  beam: 0x30261f, // Nishiki's structure
  soffit: 0x4a3828, // underside boards: a step lighter so the rafters read under the eave
  stone: 0x7a756b, // 礎石 column bases
  tile: 0x353b3f, // kawara, a hair lighter than Nishiki's 0x31383c so it does not go black at 300 u
  tileEdge: 0x24292c, // eave tile course (軒瓦): the dark line that says "tiled" at a distance
  sheet: 0x4c4640, // painted sheet roof of the katanagare (トタン), warm grey
  fence: 0x4f3d2e,
  bench: 0x6b4a32,
  clockFace: 0xf3efe4,
  glass: 0xc9d4d0,
  lamp: 0xffc76c, // Nishiki's warm
  window: 0xffcf8f,
  crate: 0x8a6a46,
  bamboo: 0x9aa265,
  bambooDry: 0xb7a46a,
  tea: 0x3f5a2e,
  log: 0x7a5236,
  logEnd: 0xb48a5e,
  iron: 0x3a3d40,
} as const

/**
 * One muted accent per canopy (FAMILY_SATURATED_ACCENT.market = false): the
 * district's 0xd98f4a is a sign colour, far too loud for stained timber, so
 * the family speaks in its three earth tones instead — rust (bengara), indigo
 * (aizome) and moss — painted ONLY on the eave fascia and bargeboards.
 */
const ACCENT = {
  rust: 0x8a4a33,
  indigo: 0x3c4c6b,
  moss: 0x5f6c45,
} as const

type BuildingKind = 'hida' | 'gassho' | 'shukubo' | 'chaya' | 'bengara' | 'randen'
type VignetteKind = 'crates' | 'bamboo' | 'cedar' | 'tea' | 'bicycles' | 'grove'

interface MarketStation {
  accent: number
  building: BuildingKind
  /** The building's long side along the platform: [z0, z1]. Kept clear of the CCTV and the vending machine. */
  buildingZ: readonly [number, number]
  /** Plaster and timber of the building: the sibling's colourway. */
  wall: number
  trim: number
  vignette: VignetteKind
}

// ————————————————————————————————————————————————————————————————
// Small geometry helpers
// ————————————————————————————————————————————————————————————————

/**
 * A plank whose TOP surface runs from (x0, y0) to (x1, y1) in the x–y plane,
 * `thick` deep below that line and `len` long along Z. Roof sheets and
 * rafters are defined by their top line so the stack (sheet on purlin on
 * rafter on beam) closes without gaps whatever the pitch.
 */
function plank(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, thick: number, len: number, color: number, o: KitPieceOptions = {}) {
  // The offset below is the right-hand normal of the drawing direction, which
  // is "down" only when the line runs toward +x. Drawn the other way (every
  // far-side slope: `cx + half → cx`) the thickness went ABOVE the line, so a
  // building's 3 u attic slab stood out through its own roof as a plaster
  // plane. Normalise the direction instead of trusting every caller.
  if (x1 < x0) [x0, y0, x1, y1] = [x1, y1, x0, y0]
  const a = Math.atan2(y1 - y0, x1 - x0)
  const l = Math.hypot(x1 - x0, y1 - y0)
  const cx = (x0 + x1) / 2 + (Math.sin(a) * thick) / 2
  const cy = (y0 + y1) / 2 - (Math.cos(a) * thick) / 2
  b.box([cx, cy, z], [l, thick, len], color, { ...o, rot: [0, 0, a] })
}

/** A straight member between two points in the x–y plane at depth z (braces, struts). */
function member(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d: number, color: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, t, d], color, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] })
}

/** The foot of something standing on the ground between x0 and x1: just under the lowest point it spans. */
function footUnder(p: StationKitParams, x0: number, x1: number) {
  return Math.min(p.ground(x0), p.ground((x0 + x1) / 2), p.ground(x1)) - 0.1
}

/** A box standing on the ground: `h` above the foot under its own footprint. */
function onGround(b: KitBuilder, p: StationKitParams, cx: number, cz: number, sx: number, h: number, sz: number, color: number, o: KitPieceOptions = {}) {
  const foot = footUnder(p, cx - sx / 2, cx + sx / 2)
  b.box([cx, foot + h / 2, cz], [sx, h, sz], color, { ...o, rest: 'ground' })
  return foot
}

/** A column on a stone base, standing on the slab. */
function column(b: KitBuilder, x: number, z: number, topY: number, w = 0.28) {
  b.box([x, TOP + 0.11, z], [0.5, 0.22, 0.5], WOOD.stone, { rest: 'slab' })
  // The shaft stands on the base, not on the slab: only the base says 'slab'.
  b.box([x, (TOP + 0.22 + topY) / 2, z], [w, topY - TOP - 0.22, w], WOOD.post, { role: 'column' })
}

// ————————————————————————————————————————————————————————————————
// The gabled canopies (subvariants 1 and 3)
// ————————————————————————————————————————————————————————————————

/** Roof build-up, top down: sheet/boards, purlin, principal rafter. */
const ROOF_T = 0.12
const PURLIN_H = 0.16
const RAFTER_H = 0.2

interface Gable {
  /** The two column rows, both clear of the door queues (x ≥ 6.3) and the CCTV mount (x 11.4–13.0 only away from z −22). */
  rowIn: number
  rowOut: number
  ridgeX: number
  ridgeY: number
  /** Rise per unit run of the main slopes. */
  pitch: number
  eaveIn: number
  eaveOut: number
  /** Columns along Z: between the lamps, out of every CCTV sight line, never at the camera's z. */
  zs: readonly number[]
  len: number
}

/**
 * Both gabled canopies stand on bays of 9.5 (half a car, so the rhythm
 * repeats the train's), three each side of the middle. The rows are 6.6 and
 * 11.6 across; at those x the CCTV's lines to the door queues ahead cross
 * z ≈ −15.6, −7.5, 0.2, 8.4, 16.1 (inner row) and z −22…−16.7 (outer row),
 * and ±4.75 / ±14.25 / ±23.75 is the regular rhythm that misses all of them.
 * The canopy is shorter than the 70 u platform, as on most country lines:
 * the ends stay open and the cab, stopped at z 27.5, sees the gable end.
 */
const GABLE_ZS = [-23.75, -14.25, -4.75, 4.75, 14.25, 23.75] as const

/**
 * Subvariant 1. Rows at 6.6 / 11.6 put the ridge at 9.1; the track-side
 * eave stops at 3.5 (3.1 out from its row, well inside 4.5) and 5.8 up, high
 * enough that the name board (top at 5.6, x 4.2) hangs UNDER the eave, not
 * through it. Pitch 0.32 (≈ 18°), a kawara roof's usual.
 */
const KIRIZUMA: Gable = {
  rowIn: 6.6,
  rowOut: 11.6,
  ridgeX: 9.1,
  ridgeY: 7.6,
  pitch: 0.32,
  eaveIn: 3.5,
  eaveOut: 14.5,
  zs: GABLE_ZS,
  len: 58,
}

/**
 * Subvariant 3. The same rows; the lower slopes stop 1.3 short of the ridge
 * line and a 0.9-high glazed band lifts a second, steeper gable (越屋根)
 * above them. Its column rhythm is deliberately not the kirizuma's.
 */
const CLERESTORY: Gable & { lowTopX: number; lowTopY: number; upperEave: number; upperPitch: number; bandTop: number } = {
  rowIn: 6.6,
  rowOut: 11.6,
  ridgeX: 9.1,
  ridgeY: 0, // set below from the upper gable
  pitch: 0.28,
  eaveIn: 3.4,
  eaveOut: 14.6,
  zs: GABLE_ZS,
  len: 60,
  /** Where the lower slopes end, either side of the ridge line, and their top there. */
  lowTopX: 1.3,
  lowTopY: 6.95,
  /** The upper gable: its eaves overhang the band by 0.4, pitch 0.45 (≈ 24°). */
  upperEave: 1.7,
  upperPitch: 0.45,
  bandTop: 7.8,
}
CLERESTORY.ridgeY = CLERESTORY.bandTop + CLERESTORY.upperEave * CLERESTORY.upperPitch

/** Top of the (lower) roof at unsigned x. */
function gableTop(g: Gable, x: number) {
  if (g === CLERESTORY) {
    const c = CLERESTORY
    return c.lowTopY - Math.max(0, Math.abs(x - g.ridgeX) - c.lowTopX) * g.pitch
  }
  return g.ridgeY - Math.abs(x - g.ridgeX) * g.pitch
}

/** Depth below the roof top of a layer `d` thick, measured vertically on the slope. */
function under(g: Gable, x: number, d: number) {
  return gableTop(g, x) - d * Math.sqrt(1 + g.pitch * g.pitch)
}

function gabledCanopy(b: KitBuilder, p: StationKitParams, g: Gable, accent: number) {
  const clerestory = g === CLERESTORY
  const c = CLERESTORY
  const zEnd = g.len / 2
  const stack = ROOF_T + PURLIN_H + RAFTER_H
  // 桁 (eave beams) on the column rows; the tie beam (梁) at the same level.
  const ketaTop = under(g, g.rowIn, stack)
  const ketaH = 0.26
  const colTop = ketaTop - ketaH
  for (const x of [g.rowIn, g.rowOut]) {
    for (const z of g.zs) column(b, x, z, colTop)
    b.box([x, ketaTop - ketaH / 2, 0], [0.28, ketaH, g.len - 1.2], WOOD.beam)
  }

  // Ridge beam (棟木) — or, under the clerestory, the two band sills.
  const ridgeUnder = clerestory ? c.lowTopY : g.ridgeY - ROOF_T * Math.sqrt(1 + g.pitch * g.pitch)
  if (!clerestory) b.box([g.ridgeX, ridgeUnder - 0.13, 0], [0.26, 0.26, g.len - 0.6], WOOD.beam)

  // One truss per column pair: tie beam, king post (or the band posts),
  // two principal rafters and a knee brace inside each column.
  const rafterIn0 = g.eaveIn + 0.35
  const rafterOut0 = g.eaveOut - 0.35
  const rafterTopIn = clerestory ? g.ridgeX - c.lowTopX : g.ridgeX
  const rafterTopOut = clerestory ? g.ridgeX + c.lowTopX : g.ridgeX
  for (const z of g.zs) {
    b.box([g.ridgeX, ketaTop - 0.15, z], [g.rowOut - g.rowIn + 0.5, 0.3, 0.24], WOOD.beam)
    if (clerestory) {
      for (const x of [g.ridgeX - c.lowTopX, g.ridgeX + c.lowTopX]) {
        b.box([x, (ketaTop + c.bandTop) / 2, z], [0.18, c.bandTop - ketaTop, 0.18], WOOD.post)
      }
    } else {
      b.box([g.ridgeX, (ketaTop + ridgeUnder - 0.26) / 2, z], [0.2, ridgeUnder - 0.26 - ketaTop, 0.2], WOOD.post)
    }
    const d = (ROOF_T + PURLIN_H) * Math.sqrt(1 + g.pitch * g.pitch)
    plank(b, rafterIn0, gableTop(g, rafterIn0) - d, rafterTopIn, gableTop(g, rafterTopIn) - d, z, RAFTER_H, 0.18, WOOD.beam)
    plank(b, rafterTopOut, gableTop(g, rafterTopOut) - d, rafterOut0, gableTop(g, rafterOut0) - d, z, RAFTER_H, 0.18, WOOD.beam)
    member(b, g.rowIn, colTop - 0.9, g.rowIn + 1.1, ketaTop - 0.3, z, 0.13, 0.14, WOOD.beam)
    member(b, g.rowOut, colTop - 0.9, g.rowOut - 1.1, ketaTop - 0.3, z, 0.13, 0.14, WOOD.beam)
  }

  // Purlins (母屋) along the run. 7.25 carries the のりば boards, 8.5 the lamps.
  const purlinXs = clerestory ? [4.4, 6.2, 7.25, 10.95, 12.6, 13.9] : [4.4, 6.0, 7.25, 8.5, 9.7, 11.4, 12.9, 14.0]
  for (const x of purlinXs) {
    const top = under(g, x, ROOF_T)
    b.box([x, top - PURLIN_H / 2, 0], [0.12, PURLIN_H, g.len - 0.4], WOOD.beam)
  }

  // The roof. Two sheets, the eave tile course, the ridge, the accent boards.
  const sheetIn0 = g.eaveIn
  const sheetOut1 = g.eaveOut
  const lowIn1 = clerestory ? g.ridgeX - c.lowTopX : g.ridgeX
  const lowOut0 = clerestory ? g.ridgeX + c.lowTopX : g.ridgeX
  const roof = { snow: true, role: 'roof' } as const
  // Each slope is laid in two strips, split at 6.0 / 12.2: one long sloped
  // box has an axis-aligned envelope that reaches down to the eave, and the
  // lamps and boards hanging under the ridge would read as "inside" it.
  const inSplit = 6.0
  const outSplit = 12.2
  const lap = clerestory ? 0.1 : 0.06
  plank(b, sheetIn0, gableTop(g, sheetIn0), inSplit, gableTop(g, inSplit), 0, ROOF_T, g.len, WOOD.tile, roof)
  plank(b, inSplit, gableTop(g, inSplit), lowIn1 + lap, gableTop(g, lowIn1) + (clerestory ? 0 : 0.02), 0, ROOF_T, g.len, WOOD.tile, roof)
  plank(b, lowOut0 - lap, gableTop(g, lowOut0) + (clerestory ? 0 : 0.02), outSplit, gableTop(g, outSplit), 0, ROOF_T, g.len, WOOD.tile, roof)
  plank(b, outSplit, gableTop(g, outSplit), sheetOut1, gableTop(g, sheetOut1), 0, ROOF_T, g.len, WOOD.tile, roof)
  for (const [x, s] of [
    [g.eaveIn, 1],
    [g.eaveOut, -1],
  ] as const) {
    // 軒瓦: a dark round course at the eave, and the accent fascia (鼻隠し) below it.
    b.box([x + s * 0.12, gableTop(g, x) + 0.02, 0], [0.3, 0.16, g.len + 0.1], WOOD.tileEdge, roof)
    b.box([x + s * 0.05, gableTop(g, x) - 0.2, 0], [0.08, 0.26, g.len], accent, { role: 'roof' })
  }
  if (clerestory) {
    // The band: glazing between the posts, a sill below it, the upper gable on top.
    for (const x of [g.ridgeX - c.lowTopX, g.ridgeX + c.lowTopX]) {
      b.box([x, (c.lowTopY + c.bandTop) / 2, 0], [0.05, c.bandTop - c.lowTopY - 0.08, g.len - 1], WOOD.glass, { glass: true })
      b.box([x, c.bandTop - 0.08, 0], [0.22, 0.16, g.len - 0.4], WOOD.beam)
    }
    const ue0 = g.ridgeX - c.upperEave
    const ue1 = g.ridgeX + c.upperEave
    plank(b, ue0, c.bandTop + 0.1, g.ridgeX + 0.05, g.ridgeY + 0.12, 0, ROOF_T, g.len - 1, WOOD.tile, roof)
    plank(b, g.ridgeX - 0.05, g.ridgeY + 0.12, ue1, c.bandTop + 0.1, 0, ROOF_T, g.len - 1, WOOD.tile, roof)
    b.box([g.ridgeX, g.ridgeY + 0.16, 0], [0.34, 0.2, g.len - 0.8], WOOD.tileEdge, roof)
    for (const [x, s] of [
      [ue0, 1],
      [ue1, -1],
    ] as const) {
      b.box([x + s * 0.05, c.bandTop - 0.04, 0], [0.08, 0.22, g.len - 1], accent, { role: 'roof' })
    }
  } else {
    b.box([g.ridgeX, g.ridgeY + 0.08, 0], [0.4, 0.24, g.len + 0.2], WOOD.tileEdge, roof)
  }
  // Bargeboards (破風) at both gable ends, in the accent.
  for (const z of [-zEnd - 0.05, zEnd + 0.05]) {
    if (clerestory) {
      plank(b, g.eaveIn - 0.1, gableTop(g, g.eaveIn) + 0.1, g.ridgeX - c.lowTopX, c.lowTopY + 0.1, z, 0.28, 0.08, accent)
      plank(b, g.ridgeX + c.lowTopX, c.lowTopY + 0.1, g.eaveOut + 0.1, gableTop(g, g.eaveOut) + 0.1, z, 0.28, 0.08, accent)
    } else {
      plank(b, g.eaveIn - 0.1, gableTop(g, g.eaveIn) + 0.1, g.ridgeX, g.ridgeY + 0.1, z, 0.3, 0.08, accent)
      plank(b, g.ridgeX, g.ridgeY + 0.1, g.eaveOut + 0.1, gableTop(g, g.eaveOut) + 0.1, z, 0.3, 0.08, accent)
    }
  }

  // The kept fixtures. Lamps hang from the 8.5 purlin (or, under the
  // clerestory, from the band's sill rail), boards from the 7.25 purlin.
  const lampTo = clerestory ? ketaTop - 0.3 : under(g, 8.5, ROOF_T + PURLIN_H)
  if (clerestory) b.box([8.5, ketaTop - 0.15, 0], [0.14, 0.3, g.len - 1.2], WOOD.beam)
  addLampHousings(b, p, lampTo, WOOD.beam)
  addHangingSignRods(b, p, under(g, 7.25, ROOF_T + PURLIN_H), WOOD.beam)
  addNameBoardMount(b, p, under(g, 4.4, ROOF_T + PURLIN_H), WOOD.beam, WOOD.beam)
  addLanternCords(b, p, (x) => under(g, x, ROOF_T + PURLIN_H))
  addClock(b, 8.5, 5.25, 3.5, lampTo, WOOD.clockFace, WOOD.beam)
}

// ————————————————————————————————————————————————————————————————
// The katanagare (subvariant 2)
// ————————————————————————————————————————————————————————————————

/**
 * One post row at 8.6 (behind the queues, in front of the vending machine);
 * the slope is HIGH at the track (6.95 at x 4.2, so the board and the cab's
 * view keep the full height) and drains to a gutter over the back fence at
 * 12.6 (5.9: still half a unit above the CCTV mount's clearance box). Front
 * overhang 4.4, the most the contract allows; back 4.0. Posts every 10 u at
 * ±5/±15/±25: clear of the lamps (0, ±14, ±28, hung from the 8.5 purlin) and
 * of the CCTV's lines to the queues, which cross x 8.6 at z ≈ −17.9, −12.7,
 * −7.7, −2.5 and +2.5.
 */
const LEAN = {
  postX: 8.6,
  eaveIn: 4.2,
  eaveOut: 12.6,
  highY: 6.95,
  pitch: 0.13,
  zs: [-25, -15, -5, 5, 15, 25],
  len: 60,
} as const

function leanTop(x: number) {
  return LEAN.highY - (x - LEAN.eaveIn) * LEAN.pitch
}
function leanUnder(x: number, d: number) {
  return leanTop(x) - d * Math.sqrt(1 + LEAN.pitch * LEAN.pitch)
}

function katanagareCanopy(b: KitBuilder, p: StationKitParams, accent: number) {
  const L = LEAN
  const armH = 0.26
  const armTopAt = (x: number) => leanUnder(x, ROOF_T + PURLIN_H)
  const postTop = armTopAt(L.postX) - armH
  for (const z of L.zs) {
    column(b, L.postX, z, postTop, 0.3)
    // The arm (腕木), front to back under the purlins, and two raking struts.
    plank(b, L.eaveIn + 0.25, armTopAt(L.eaveIn + 0.25), L.eaveOut - 0.25, armTopAt(L.eaveOut - 0.25), z, armH, 0.2, WOOD.beam)
    member(b, L.postX, postTop - 1.5, L.postX - 2.6, armTopAt(L.postX - 2.6) - armH + 0.02, z, 0.14, 0.16, WOOD.beam)
    member(b, L.postX, postTop - 1.2, L.postX + 2.2, armTopAt(L.postX + 2.2) - armH + 0.02, z, 0.14, 0.16, WOOD.beam)
  }
  for (const x of [4.45, 6.0, 7.25, 8.5, 10.0, 11.4, 12.35]) {
    b.box([x, leanUnder(x, ROOF_T) - PURLIN_H / 2, 0], [0.12, PURLIN_H, L.len - 0.4], WOOD.beam)
  }
  const roof = { snow: true, role: 'roof' } as const
  plank(b, L.eaveIn, leanTop(L.eaveIn), L.eaveOut, leanTop(L.eaveOut), 0, ROOF_T, L.len, WOOD.sheet, roof)
  // Front: a deep accent fascia (the face the driver sees all the way in).
  b.box([L.eaveIn + 0.04, leanTop(L.eaveIn) - 0.2, 0], [0.08, 0.36, L.len], accent, { role: 'roof' })
  // Back: the gutter, and the gutter's downpipes are the back fence's posts.
  b.box([L.eaveOut - 0.05, leanTop(L.eaveOut) - 0.12, 0], [0.22, 0.2, L.len], WOOD.tileEdge, { snow: true, role: 'roof' })
  // End boards at both ends, accent: the lean-to's profile from the cab.
  for (const z of [-L.len / 2 - 0.04, L.len / 2 + 0.04]) {
    plank(b, L.eaveIn, leanTop(L.eaveIn) + 0.06, L.eaveOut, leanTop(L.eaveOut) + 0.06, z, 0.34, 0.08, accent)
  }

  addLampHousings(b, p, leanUnder(8.5, ROOF_T + PURLIN_H), WOOD.beam)
  addHangingSignRods(b, p, leanUnder(7.25, ROOF_T + PURLIN_H), WOOD.beam)
  addNameBoardMount(b, p, leanUnder(4.45, ROOF_T + PURLIN_H), WOOD.beam, WOOD.beam)
  addLanternCords(b, p, (x) => leanUnder(x, ROOF_T + PURLIN_H))
  addClock(b, 8.5, 5.4, 3.5, leanUnder(8.5, ROOF_T + PURLIN_H), WOOD.clockFace, WOOD.beam)

  // A timber waiting shelter (待合所) against the back fence, glazed toward
  // the platform and lit inside: the katanagare's own furniture, and the
  // lit box that keeps the canopy from going black at 22:00.
  const [x0, x1, z0, z1] = [11.2, 13.7, 9, 15]
  for (const x of [x0, x1]) for (const z of [z0, z1]) b.box([x, TOP + 1.25, z], [0.14, 2.5, 0.14], WOOD.post, { rest: 'slab' })
  b.box([(x0 + x1) / 2, TOP + 2.57, (z0 + z1) / 2], [x1 - x0 + 0.4, 0.14, z1 - z0 + 0.4], WOOD.sheet, { snow: true })
  b.box([x1 - 0.05, TOP + 1.25, (z0 + z1) / 2], [0.08, 2.5, z1 - z0 - 0.1], WOOD.soffit, { rest: 'slab' })
  b.box([(x0 + x1) / 2, TOP + 0.45, (z0 + z1) / 2], [x1 - x0 - 0.1, 0.9, z1 - z0 - 0.1], WOOD.soffit, { rest: 'slab' })
  b.box([x0, TOP + 1.65, (z0 + z1) / 2], [0.05, 1.5, z1 - z0 - 0.2], WOOD.glass, { glass: true })
  b.box([(x0 + x1) / 2, TOP + 2.44, (z0 + z1) / 2], [1.2, 0.05, 0.3], WOOD.lamp, { glow: true })
}

// ————————————————————————————————————————————————————————————————
// Fixtures and furniture common to the family
// ————————————————————————————————————————————————————————————————

/**
 * Where the two kept paper lanterns hang. Their 0.2.3 spot (x 5.2, z ±24, on
 * posts) is inside the door queue at z ±23.6 — fine for a ghost pool, not for
 * a kit that the queues are measured against — so here they hang from the
 * track-side eave purlin at the two canopy ends, where the driver sees one
 * at every stop (z +27.8: beside the cab when it stops at 27.5).
 */
const LANTERNS: readonly Vec3[] = [
  [4.45, 4.95, -27.8],
  [4.45, 4.95, 27.8],
]

function addLanternCords(b: KitBuilder, p: StationKitParams, underAt: (x: number) => number) {
  for (const [x, y, z] of p.anchors.lanterns) {
    const top = y + LANTERN_RADIUS
    // A small wooden hood over the lantern, and the cord up to the purlin.
    b.box([x, top + 0.04, z], [0.3, 0.08, 0.3], WOOD.beam)
    const to = underAt(x)
    const len = to - (top + 0.08)
    if (len > 0.02) b.box([x, top + 0.08 + len / 2, z], [0.03, len, 0.03], WOOD.iron)
  }
}

/**
 * The wooden back fence (板塀) along the rear edge, open where the station
 * building meets the platform, and the end railing at the departure end.
 */
function platformEdges(b: KitBuilder, p: StationKitParams, s: MarketStation) {
  const fx = p.geom.outer - 0.12
  const half = p.geom.len / 2 - 0.2
  const gate = (s.buildingZ[0] + s.buildingZ[1]) / 2
  const runs: [number, number][] = [
    [-half, gate - 1.6],
    [gate + 1.6, half],
  ]
  for (const [z0, z1] of runs) {
    if (z1 - z0 < 1) continue
    b.box([fx, TOP + 0.6, (z0 + z1) / 2], [0.06, 0.9, z1 - z0], s.trim)
    b.box([fx, TOP + 1.12, (z0 + z1) / 2], [0.12, 0.08, z1 - z0 + 0.1], WOOD.beam)
    const posts = Math.max(1, Math.round((z1 - z0) / 9))
    for (let i = 0; i <= posts; i++) b.box([fx, TOP + 0.6, z0 + ((z1 - z0) * i) / posts], [0.14, 1.2, 0.14], WOOD.post, { rest: 'slab' })
  }
  // Departure end: timber railing across the slab.
  const endZ = p.geom.len / 2 - 0.15
  for (const y of [TOP + 0.55, TOP + 1.05]) b.box([8.8, y, endZ], [9.6, 0.08, 0.06], WOOD.fence)
  for (const x of [4.2, 7.4, 10.4, 13.6]) b.box([x, TOP + 0.55, endZ], [0.1, 1.1, 0.1], WOOD.post, { rest: 'slab' })

  addBench(b, p, 10.4, -14, WOOD.bench, WOOD.beam)
  addBench(b, p, 10.4, 1.5, WOOD.bench, WOOD.beam)
}

// ————————————————————————————————————————————————————————————————
// The station buildings (駅舎) — where each sibling becomes itself
// ————————————————————————————————————————————————————————————————

/** Building footprint across the track: the back fence is at 13.9, the building starts 1 u behind it. */
const BLD_X0 = 15.0

/**
 * The stone plinth every building stands on, from the slab's back edge to
 * the building's far wall: the floor is level with the platform (a step
 * 0.02 proud, so the two tops never share a plane) wherever the ground
 * behind the embankment falls away, and nothing is left hanging over the
 * gap between the back fence and the wall. Returns the floor height.
 */
function plinth(b: KitBuilder, p: StationKitParams, x1: number, z0: number, z1: number) {
  const x0 = p.geom.outer + 0.02
  const foot = footUnder(p, x0, x1 + 0.15)
  const floor = Math.max(TOP + 0.02, foot + 0.3)
  b.box([(x0 + x1 + 0.15) / 2, (foot + floor) / 2, (z0 + z1) / 2], [x1 + 0.15 - x0, floor - foot, z1 - z0 + 0.3], WOOD.stone, { rest: 'ground' })
  return floor
}

/**
 * A single-storey timber station building: plaster walls over a dark
 * wainscot, corner posts, a kawara gable along the platform, a plain open
 * entrance facing the platform with a small ticket window that glows at
 * night. `kind` adds the one feature that names the town.
 */
function ekisha(b: KitBuilder, p: StationKitParams, s: MarketStation) {
  const [z0, z1] = s.buildingZ
  const depth = s.building === 'shukubo' ? 7.5 : 6.4
  const x0 = BLD_X0
  const x1 = x0 + depth
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const floor = plinth(b, p, x1, z0, z1)
  const wallH = 3.3
  const eave = floor + wallH
  b.box([cx, floor + wallH / 2, cz], [depth, wallH, len], s.wall)
  b.box([cx, floor + 0.5, cz], [depth + 0.08, 1.0, len + 0.08], s.trim)
  // Corner and mid posts, the long beam (長押) under the eave.
  for (const x of [x0, x1]) {
    for (const z of [z0, cz, z1]) b.box([x, floor + wallH / 2, z], [0.22, wallH, 0.22], WOOD.post)
  }
  b.box([cx, eave - 0.15, cz], [depth + 0.12, 0.22, len + 0.12], WOOD.beam)

  // Roof: a kawara gable along the platform, deep eaves (0.9).
  const overhang = 0.9
  const half = depth / 2 + overhang
  const pitch = s.building === 'shukubo' ? 0.5 : 0.42
  const ridge = eave + 0.15 + (half - overhang * 0.2) * pitch
  const eaveY = eave + 0.15 - overhang * pitch * 0.8
  const k = (ridge - eaveY) / half
  const sec = Math.sqrt(1 + k * k)
  for (const sgn of [-1, 1] as const) {
    plank(b, cx + sgn * half, eaveY, cx, ridge, cz, 0.16, len + 1.4, WOOD.tile, { snow: true })
    // The attic: a plaster slab under each slope, from the wall line up to
    // the ridge, deep enough to reach below the eave beam — it closes the
    // gable triangle at both ends (otherwise the cab looks straight through
    // the roof) and its lower part hides inside the walls. 0.02 short of the
    // wall ends so the two plaster faces never share a plane.
    const xw = cx + sgn * (depth / 2 - 0.03)
    plank(b, xw, eaveY + (half - depth / 2 + 0.03) * k - 0.16 * sec, cx, ridge - 0.16 * sec, cz, ridge - eave + 0.1, len - 0.04, s.wall)
  }
  b.box([cx, ridge + 0.05, cz], [0.36, 0.22, len + 1.5], WOOD.tileEdge, { snow: true })

  // Platform face: open entrance, ticket window, two windows.
  const fx = x0 - 0.04
  b.box([fx, floor + 1.15, cz], [0.06, 2.3, 2.4], 0x2a2420)
  b.box([fx - 0.02, floor + 1.1, cz], [0.04, 1.9, 2.0], WOOD.window, { glow: true })
  b.box([fx - 0.6, floor + 2.55, cz], [1.3, 0.1, 3.2], WOOD.tile, { snow: true })
  b.box([fx, floor + 1.35, cz + 2.4], [0.06, 0.6, 0.9], WOOD.window, { glow: true })
  b.box([fx - 0.12, floor + 1.02, cz + 2.4], [0.2, 0.06, 1.1], WOOD.beam)
  const winZ = [z0 + len * 0.2, z1 - len * 0.2]
  for (const z of winZ) {
    b.box([fx, floor + 1.7, z], [0.06, 1.0, 1.6], WOOD.window, { glow: true })
    b.box([fx - 0.05, floor + 1.7, z], [0.05, 1.04, 0.08], WOOD.beam)
  }

  // The town, quoted once.
  if (s.building === 'hida') {
    // Hida-Takayama: dark lattice (出格子) over the platform-side windows and
    // a deep eave board — the old merchant street, in one strip.
    for (const z of winZ) for (let k = -2; k <= 2; k++) b.box([fx - 0.14, floor + 1.7, z + k * 0.34], [0.06, 1.2, 0.07], s.trim)
    b.box([fx - 0.25, floor + 2.3, cz], [0.12, 0.12, len], s.trim)
  } else if (s.building === 'bengara') {
    // Kanazawa's chaya streets: a bengara lattice the whole length of the face.
    for (let z = z0 + 0.8; z < z1 - 0.6; z += 1.0) {
      if (Math.abs(z - cz) < 1.4 || Math.abs(z - (cz + 2.4)) < 0.6) continue
      b.box([fx - 0.1, floor + 1.55, z], [0.06, 2.1, 0.08], s.trim)
    }
  } else if (s.building === 'shukubo') {
    // Kōyasan's lodging-house look: a deep entrance porch on two posts, plain plaster.
    b.box([fx - 1.0, floor + 2.75, cz], [2.2, 0.14, 3.6], WOOD.tile, { snow: true })
    for (const dz of [-1.5, 1.5]) b.box([fx - 1.9, (TOP + floor + 2.68) / 2, cz + dz], [0.16, floor + 2.68 - TOP, 0.16], WOOD.post, { rest: 'slab' })
  } else if (s.building === 'chaya') {
    // Uji: a tea-house bench (縁台) beside the entrance, under the eave.
    b.box([fx - 0.6, floor + 0.45, cz - 2.6], [0.9, 0.08, 2.2], s.trim)
    for (const dz of [-0.9, 0.9]) b.box([fx - 0.6, floor + 0.205, cz - 2.6 + dz], [0.7, 0.41, 0.08], WOOD.post)
  } else if (s.building === 'randen') {
    // Arashiyama: a low earth-plaster wall with a tiled coping, along the face.
    for (const z of [z0 + 1.2, z1 - 1.2]) {
      b.box([fx - 0.5, floor + 0.55, z], [0.3, 1.1, 1.6], s.wall)
      b.box([fx - 0.5, floor + 1.16, z], [0.5, 0.12, 1.8], WOOD.tile, { snow: true })
    }
  }
}

/**
 * Shirakawa-gō: the station building IS a gasshō-zukuri house (acta C17) —
 * the steep thatch, the gable toward the line, the small lit windows in the
 * gable. The platform canopy beside it stays a plain kirizuma.
 */
function gasshoHouse(b: KitBuilder, p: StationKitParams, s: MarketStation) {
  const [z0, z1] = s.buildingZ
  const x0 = BLD_X0
  const x1 = x0 + 8
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = z1 - z0
  const floor = plinth(b, p, x1, z0, z1)
  const wallH = 2.4
  b.box([cx, floor + wallH / 2, cz], [8, wallH, len], s.trim)
  // The thatch: two slopes at ≈ 57°, a full unit thick, overhanging the walls.
  const thatch = 0x8c7a5c
  const half = 4.9
  const angle = 0.99
  const rise = Math.tan(angle) * half
  const base = floor + wallH - 0.3
  for (const sgn of [-1, 1] as const) {
    plank(b, cx + sgn * half, base, cx, base + rise, cz, 0.7, len + 1.6, thatch, { snow: true })
  }
  // Ridge: the timber saddle (棟) with its cross-pieces.
  b.box([cx, base + rise + 0.05, cz], [0.7, 0.4, len + 1.8], WOOD.beam, { snow: true })
  for (const dz of [-len * 0.35, 0, len * 0.35]) b.box([cx, base + rise + 0.1, cz + dz], [1.4, 0.16, 0.18], WOOD.beam)
  // The gable ends: stepped boarding with two rows of small lit windows.
  for (const [z, sgn] of [
    [z0 - 0.02, -1],
    [z1 + 0.02, 1],
  ] as const) {
    for (const [w, y0, h] of [
      [6.8, base, rise * 0.34],
      [4.4, base + rise * 0.34, rise * 0.3],
      [2.2, base + rise * 0.64, rise * 0.24],
    ] as const) {
      b.box([cx, y0 + h / 2, z], [w, h, 0.1], 0x6a5642)
    }
    b.box([cx, base + rise * 0.18, z + sgn * 0.05], [2.4, 0.6, 0.04], WOOD.window, { glow: true })
    b.box([cx, base + rise * 0.48, z + sgn * 0.05], [1.2, 0.5, 0.04], WOOD.window, { glow: true })
  }
  // Platform face: entrance and ticket window, lit at night, a shingled hood.
  const fx = x0 - 0.04
  b.box([fx, floor + 1.1, cz], [0.06, 2.0, 2.2], WOOD.window, { glow: true })
  b.box([fx - 0.6, floor + 2.3, cz], [1.3, 0.1, 3.0], thatch, { snow: true })
  b.box([fx, floor + 1.3, cz + 2.6], [0.06, 0.6, 0.9], WOOD.window, { glow: true })
  for (const z of [z0 + len * 0.18, z1 - len * 0.18]) b.box([fx, floor + 1.5, z], [0.06, 0.9, 2.0], WOOD.window, { glow: true })
}

// ————————————————————————————————————————————————————————————————
// Departure vignettes: past the slab end, where the driver looks all dwell
// ————————————————————————————————————————————————————————————————

function vignette(b: KitBuilder, p: StationKitParams, s: MarketStation) {
  // Past the slab end everything low has to stand on the ground itself
  // (AGENTS.md rule 1, checked corner by corner), so nothing here is
  // "stacked": a pile is one block from the ground up, a rack is posts from
  // the ground and members above slab height. Every vignette starts with
  // the staff stair down the ramp end, so the platform end reads as railway.
  ;[0.8, 0.4, 0.0].forEach((stepTop, i) => {
    const foot = footUnder(p, 11.8, 13.4)
    if (stepTop - foot < 0.1) return
    b.box([12.6, (stepTop + foot) / 2, 35.4 + i * 0.7], [1.6, stepTop - foot, 0.7], WOOD.stone, { rest: 'ground' })
  })

  switch (s.vignette) {
    case 'crates': {
      // Takayama: a goods shed with market crates piled at its door.
      shed(b, p, 11.4, 44, 3.6, 4.2)
      ;[
        [8.2, 40.4, 3],
        [9.1, 40.5, 2],
        [8.3, 41.3, 1],
        [9.0, 41.4, 2],
      ].forEach(([x, z, k], i) => onGround(b, p, x, z, 0.8, 0.6 * k + 0.1, 0.8, i % 2 ? WOOD.crate : 0x7a5c3c, { snow: true }))
      break
    }
    case 'bamboo': {
      // Shirakawa-gō: a bamboo screen along the line and a roofed woodpile.
      fenceOfBamboo(b, p, 7.0, 37, 51)
      const f = onGround(b, p, 11.5, 44, 2.0, 1.6, 4.0, WOOD.log)
      onGround(b, p, 11.5, 44, 1.6, 1.62, 3.6, WOOD.logEnd)
      if (f + 2.0 > TOP + 0.3) plank(b, 10.2, f + 2.1, 12.8, f + 1.85, 44, 0.1, 4.6, WOOD.sheet, { snow: true })
      for (const z of [42.2, 45.8]) for (const x of [10.6, 12.4]) onGround(b, p, x, z, 0.12, 1.95, 0.12, WOOD.post)
      shed(b, p, 11.8, 49.5, 2.6, 3.0)
      break
    }
    case 'cedar': {
      // Kōyasan: cedar poles leant on a drying rail (はさ) and two stumps by
      // the line — the mountain's forestry, nothing sacred.
      const f = footUnder(p, 8.0, 14.0)
      for (const z of [38.5, 45.5]) onGround(b, p, 12.0, z, 0.2, 3.0, 0.2, WOOD.post)
      if (f + 2.8 > TOP + 0.3) b.box([12.0, f + 2.85, 42], [0.16, 0.16, 7.6], WOOD.beam)
      const lean = 0.2
      const len = 3.1 / Math.cos(lean)
      for (let i = 0; i < 9; i++) {
        const z = 39 + i * 0.75 + (p.rng() - 0.5) * 0.2
        const xBase = 11.82 - Math.sin(lean) * len
        // Base on the ground at x ≈ 10.8, top resting on the rail.
        b.box([xBase + (Math.sin(lean) * len) / 2, f + 0.03 + (Math.cos(lean) * len) / 2, z], [0.2, len, 0.2], i % 3 ? WOOD.log : 0x6e4a30, {
          rot: [0, 0, -lean],
          rest: 'ground',
        })
      }
      for (const [x, z, h] of [
        [7.6, 47, 0.9],
        [8.9, 49.4, 0.6],
        [7.4, 50.6, 0.75],
      ] as const) {
        const sf = footUnder(p, x - 0.5, x + 0.5)
        b.cylinder([x, sf + h / 2, z], [1.0, h, 1.0], WOOD.logEnd, { sides: 6, rest: 'ground', snow: true })
      }
      shed(b, p, 14.6, 47, 2.6, 5.0)
      break
    }
    case 'tea': {
      // Uji: the edge of a tea field — clipped rows (茶畝) running away from
      // the platform end, and a frost fan on its pole at the corner.
      for (const x of [7.6, 9.4, 11.2, 13.0, 14.8]) {
        onGround(b, p, x, 46, 1.3, 0.85, 16, WOOD.tea, { snow: true })
        onGround(b, p, x, 46, 0.8, 1.0, 15.6, 0x55753a, { snow: true })
      }
      const pf = onGround(b, p, 16.4, 39, 0.14, 6.0, 0.14, WOOD.iron)
      b.box([16.4, pf + 5.8, 38.75], [0.5, 0.5, 0.3], WOOD.iron)
      b.box([16.4, pf + 5.8, 38.55], [1.4, 0.18, 0.04], 0x8a8d8f)
      break
    }
    case 'bicycles': {
      // Kanazawa: a covered bicycle rack (駐輪場) with three bicycles in it.
      const f = footUnder(p, 8.0, 14.0)
      for (const x of [8.4, 13.6]) for (const z of [39, 47]) onGround(b, p, x, z, 0.12, 2.4, 0.12, WOOD.iron)
      if (f + 2.2 > TOP + 0.3) plank(b, 8.0, f + 2.55, 14.0, f + 2.25, 43, 0.1, 9, WOOD.sheet, { snow: true })
      onGround(b, p, 12.2, 43, 0.08, 0.75, 7.0, WOOD.iron)
      for (const z of [40.5, 42.5, 44.5]) {
        for (const dx of [-0.55, 0.55]) {
          b.cylinder([11 + dx, f + 0.36, z], [0.66, 0.05, 0.66], WOOD.iron, { rot: [Math.PI / 2, 0, 0], sides: 6, rest: 'ground' })
        }
      }
      shed(b, p, 15.6, 43, 2.4, 3.2)
      break
    }
    case 'grove': {
      // Arashiyama: a bamboo grove behind a bamboo screen.
      fenceOfBamboo(b, p, 7.4, 37, 50)
      for (let i = 0; i < 9; i++) {
        const x = 9.2 + (i % 3) * 1.6 + p.rng() * 0.8
        const z = 39 + Math.floor(i / 3) * 4 + p.rng() * 1.5
        const h = 7 + p.rng() * 3
        const f = onGround(b, p, x, z, 0.14, h, 0.14, 0x6f8a46)
        // Feathery tops: a slim leaf mass leaning off the culm at its own
        // angle, so the grove reads as many plumes rather than a row of paddles.
        const turn = p.rng() * Math.PI
        b.box([x, f + h - 1.4, z], [0.45, 3.0, 0.45], 0x4d6a34, { rot: [0, turn, -0.16], snow: true })
      }
      break
    }
  }
}

/** A small timber shed on the ground with a sheet lean-to roof (relay hut, goods or tool shed). */
function shed(b: KitBuilder, p: StationKitParams, cx: number, cz: number, w: number, d: number) {
  const f = onGround(b, p, cx, cz, w, 2.4, d, WOOD.soffit)
  plank(b, cx - w / 2 - 0.3, f + 2.75, cx + w / 2 + 0.3, f + 2.4, cz, 0.12, d + 0.6, WOOD.sheet, { snow: true })
  onGround(b, p, cx - w / 2 - 0.03, cz, 0.06, 1.9, 0.9, WOOD.beam)
}

/** A bamboo screen (建仁寺垣): a woven panel on the ground, posts, and a split-bamboo cap above slab height. */
function fenceOfBamboo(b: KitBuilder, p: StationKitParams, x: number, z0: number, z1: number) {
  const f = onGround(b, p, x, (z0 + z1) / 2, 0.1, 1.9, z1 - z0, WOOD.bambooDry)
  const n = Math.round((z1 - z0) / 3)
  for (let i = 0; i <= n; i++) onGround(b, p, x, z0 + ((z1 - z0) * i) / n, 0.16, 2.0, 0.16, WOOD.bamboo)
  if (f + 1.86 > TOP + 0.02) b.box([x, f + 1.92, (z0 + z1) / 2], [0.2, 0.12, z1 - z0 + 0.2], WOOD.bamboo, { snow: true })
}

// ————————————————————————————————————————————————————————————————
// LOD1: the silhouette from 300 u — roof profile, a column line, the building.
// ————————————————————————————————————————————————————————————————

function lod1(b: KitBuilder, p: StationKitParams, s: MarketStation, sub: number) {
  if (sub === 2) {
    plank(b, LEAN.eaveIn, leanTop(LEAN.eaveIn), LEAN.eaveOut, leanTop(LEAN.eaveOut), 0, 0.3, LEAN.len, WOOD.sheet, { snow: true })
    for (const z of [-21, 0.5, 21]) b.box([LEAN.postX, (TOP + 5.9) / 2, z], [0.3, 5.9 - TOP, 0.3], WOOD.post, { rest: 'slab' })
  } else {
    const g = sub === 1 ? KIRIZUMA : CLERESTORY
    const lowIn1 = sub === 3 ? g.ridgeX - CLERESTORY.lowTopX : g.ridgeX
    const lowOut0 = sub === 3 ? g.ridgeX + CLERESTORY.lowTopX : g.ridgeX
    plank(b, g.eaveIn, gableTop(g, g.eaveIn), lowIn1 + 0.1, gableTop(g, lowIn1), 0, 0.3, g.len, WOOD.tile, { snow: true })
    plank(b, lowOut0 - 0.1, gableTop(g, lowOut0), g.eaveOut, gableTop(g, g.eaveOut), 0, 0.3, g.len, WOOD.tile, { snow: true })
    if (sub === 3) {
      const c = CLERESTORY
      b.box([g.ridgeX, (c.lowTopY + c.bandTop) / 2, 0], [2.6, c.bandTop - c.lowTopY, g.len - 1], WOOD.soffit)
      plank(b, g.ridgeX - c.upperEave, c.bandTop + 0.1, g.ridgeX + 0.05, g.ridgeY + 0.12, 0, 0.2, g.len - 1, WOOD.tile, { snow: true })
      plank(b, g.ridgeX - 0.05, g.ridgeY + 0.12, g.ridgeX + c.upperEave, c.bandTop + 0.1, 0, 0.2, g.len - 1, WOOD.tile, { snow: true })
    }
    for (const x of [g.rowIn, g.rowOut]) for (const z of [g.zs[0], g.zs[g.zs.length - 1]]) b.box([x, (TOP + 6.2) / 2, z], [0.3, 6.2 - TOP, 0.3], WOOD.post, { rest: 'slab' })
  }
  // The building as a block with its roof.
  const [z0, z1] = s.buildingZ
  const depth = s.building === 'gassho' ? 8 : s.building === 'shukubo' ? 7.5 : 6.4
  const cx = BLD_X0 + depth / 2
  const foot = footUnder(p, BLD_X0, BLD_X0 + depth) - 0.02
  const floor = Math.max(TOP, foot + 0.3)
  const h = floor + (s.building === 'gassho' ? 2.4 : 3.3) - foot
  b.box([cx, foot + h / 2, (z0 + z1) / 2], [depth, h, z1 - z0], s.building === 'gassho' ? s.trim : s.wall, { rest: 'ground' })
  if (s.building === 'gassho') {
    const half = 4.9
    const rise = Math.tan(0.99) * half
    const base = floor + 2.1
    for (const sgn of [-1, 1] as const) plank(b, cx + sgn * half, base, cx, base + rise, (z0 + z1) / 2, 0.7, z1 - z0 + 1.6, 0x8c7a5c, { snow: true })
  } else {
    const half = depth / 2 + 0.9
    const eave = floor + 3.3
    const ridge = eave + 0.15 + (half - 0.18) * 0.42
    for (const sgn of [-1, 1] as const) plank(b, cx + sgn * half, eave - 0.15, cx, ridge, (z0 + z1) / 2, 0.2, z1 - z0 + 1.4, WOOD.tile, { snow: true })
  }
}

// ————————————————————————————————————————————————————————————————
// The six stations
// ————————————————————————————————————————————————————————————————

const STATIONS_MARKET: Readonly<Record<string, MarketStation & { sub: 1 | 2 | 3 }>> = {
  takayama: { sub: 1, accent: ACCENT.rust, building: 'hida', buildingZ: [10, 26], wall: 0xd8cdb6, trim: 0x3a2a1f, vignette: 'crates' },
  'shirakawa-go': { sub: 1, accent: ACCENT.indigo, building: 'gassho', buildingZ: [8, 24], wall: 0xcfc4ac, trim: 0x4a3a2c, vignette: 'bamboo' },
  koyasan: { sub: 2, accent: ACCENT.indigo, building: 'shukubo', buildingZ: [-6, 10], wall: 0xe2dccd, trim: 0x34281f, vignette: 'cedar' },
  uji: { sub: 2, accent: ACCENT.moss, building: 'chaya', buildingZ: [16, 30], wall: 0xcbb98f, trim: 0x5a4330, vignette: 'tea' },
  kanazawa: { sub: 3, accent: ACCENT.rust, building: 'bengara', buildingZ: [6, 22], wall: 0xd6c9ae, trim: 0x7a3426, vignette: 'bicycles' },
  arashiyama: { sub: 3, accent: ACCENT.moss, building: 'randen', buildingZ: [-14, 2], wall: 0xb9a27c, trim: 0x3e3226, vignette: 'grove' },
}

function recipeFor(s: MarketStation & { sub: 1 | 2 | 3 }): StationKitRecipe {
  return {
    // Lamps and のりば boards stay exactly where 0.2.3 hung them (the column
    // rows were placed around them); only the lanterns move — see LANTERNS.
    anchors: (): Partial<FixtureAnchors> => ({ lanterns: LANTERNS }),
    lod0: (b, p) => {
      if (s.sub === 2) katanagareCanopy(b, p, s.accent)
      else gabledCanopy(b, p, s.sub === 1 ? KIRIZUMA : CLERESTORY, s.accent)
      platformEdges(b, p, s)
      if (s.building === 'gassho') gasshoHouse(b, p, s)
      else ekisha(b, p, s)
      vignette(b, p, s)
    },
    lod1: (b, p) => lod1(b, p, s, s.sub),
  }
}

const buildings = Object.fromEntries(Object.entries(STATIONS_MARKET).map(([id, s]) => [id, recipeFor(s)]))

export const family: StationKitFamilyModule = {
  family: 'market',
  recipes: {
    ...buildings,
    'kusatsu': buildings.takayama,
    'aizu': buildings.koyasan,
    'fukui': buildings.kanazawa,
    'takamatsu': buildings.uji,
    'matsuyama': buildings.takayama,
  },
}
