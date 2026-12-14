import { GFX } from '../gfxFlags.ts'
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
// BAY family (the coast arc: Kamakura, Enoshima, Kobe).
//
// Written against the template in terminal.ts; the rules are the same and
// the contract test checks them at these three real stations.
//
// What is particular to the coast:
//   · All three stops have their doors on the right and their platform on
//     the LANDWARD side of the line: measured on the real track, the unsigned
//     +x of every one of them points within 25° of the loop's centre, so the
//     sea (Scenery.buildCoast, ~95 u outward) lies across the track. The
//     canopy is therefore kept open towards the track — nothing on the sea
//     side, no fascia boards hanging low over the edge — and the low-shed roof
//     RISES towards the sea, so the view from under it opens on the water
//     instead of shutting it out.
//   · The bay is not one of the saturated districts (FAMILY_SATURATED_ACCENT):
//     its theme accent is a bright cyan, so the canopy wears it muted towards
//     the salt-grey of the rest of the palette (`seaAccent`). One accent per
//     canopy: the gutters, nothing else.
//   · Palette: weathered white, pale teal-grey steel, salt-bleached timber.
//   · Siblings are told apart by the station building and the departure
//     vignette (Kamakura's white-and-timber station with its clock gable and
//     wind fence; Kobe's brick harbour shed with bollards on a quay; Enoshima's
//     round pavilion and surfboard rack) and by the colourway of the canopy —
//     never by the roof shape, which belongs to the subvariant.
// ————————————————————————————————————————————————————————————————

const ROOF_LEN = 71

const SEA = {
  white: 0xe4e0d5,
  timber: 0xb6a88f,
  timberDark: 0x8c7e68,
  steel: 0x93a6a6,
  steelDark: 0x6c7c7d,
  concrete: 0xaaa79f,
  slateBlue: 0x56636c,
  glass: 0xbcd5d9,
  /** Translucent roofing panel, drawn solid. A step lighter than the sheet (0x6f7c7b) and no more: at 0xd6e0dd, and still at 0xaab4b2, the panels read as a zebra crossing painted on the roof from the exterior orbit. */
  panel: 0x8c9897,
  window: 0xffd6a0,
  coolWindow: 0xe6f0f2,
  bench: 0x8d7a60,
  clockFace: 0xf3efe4,
  hut: 0xcfccc2,
  brick: 0x87493a,
  bollard: 0x2e3235,
} as const

/**
 * The district accent, pulled 55 % towards the salt grey of the palette.
 * Haruto's rule: only downtown and youth wear a saturated accent; the bay's
 * theme cyan (0x5ad1e0) would read as a youth colour on a canopy.
 */
function seaAccent(accent: number) {
  const grey = [0x8c, 0x96, 0x96]
  const k = 0.55
  let out = 0
  for (let i = 0; i < 3; i++) {
    const c = (accent >> (16 - 8 * i)) & 0xff
    out = (out << 8) | Math.round(c * (1 - k) + grey[i] * k)
  }
  return out
}

/** A straight member between two points in the x–y plane at depth z (rafters, braces). */
function member(b: KitBuilder, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d: number, color: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, z], [len, t, d], color, { rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] })
}

/** The rail across the platform end, and its posts. Shared by all three: it is railway, not identity. */
function endRailing(b: KitBuilder, p: StationKitParams, color: number) {
  const top = p.geom.top
  const endZ = p.geom.len / 2 - 0.15
  for (const y of [top + 0.55, top + 1.1]) b.box([8.95, y, endZ], [9.7, 0.06, 0.05], color)
  for (const x of [4.2, 7.6, 11.0, 13.8]) b.box([x, top + 0.575, endZ], [0.08, 1.15, 0.08], color, { rest: 'slab' })
}

/** A relay hut beside the line past the platform end (no signal on it: C16). */
function relayHut(b: KitBuilder, p: StationKitParams, z: number, body: number, roof: number) {
  const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
  b.box([10.7, hg + 1.2, z], [3.4, 2.4, 4.0], body, { rest: 'ground' })
  b.box([10.7, hg + 2.48, z], [3.8, 0.18, 4.4], roof, { rot: [0, 0, 0.06], snow: true })
  b.box([8.98, hg + 0.85, z], [0.06, 1.7, 0.9], roof, { rest: 'ground' })
}

// ————————————————————————————————————————————————————————————————
// Subvariant 1 · 'low-shed' (Kamakura, Kobe)
//
// The small seaside canopy of the Shōnan and Hanshin lines: ONE row of
// slender posts down the middle of the platform, a single corrugated slope
// carried on light rafters, high on the track side and dropping to a gutter
// at the back. Low on purpose (≈ 6 at the back, 7.1 at the front): from the
// cab it reads as a thin wedge tipped towards the sea, unlike any gable on
// the ring.
// ————————————————————————————————————————————————————————————————

const LS = {
  /** The post row. */
  postX: 8.6,
  /** Sheet edges: front (track/sea side, high) and back (low). Both within 4.5 of the posts. */
  front: 4.15,
  back: 13.0,
  /** Top of the sheet at the front and at the back. */
  frontY: 7.1,
  backY: 6.0,
  /**
   * Posts between the kept lamps (z = 0, ±14, ±28) and off the CCTV's lines
   * to the door queues (at x = 8.6 those cross z ≈ −17.9, −12.7, −7.7, −2.5
   * and +2.5).
   */
  postZs: [-34, -25, -15, -5, 5, 15, 25, 34],
  /** Skylight panels: one per bay, midway between posts, and how long each is along z. */
  skylightZs: [-29.5, -20, -10, 0, 10, 20, 29.5],
  skylight: 1.6,
} as const
const LS_PITCH = (LS.frontY - LS.backY) / (LS.back - LS.front)
const LS_SLOPE = Math.atan(LS_PITCH)
/** Underside of the girder on the post heads — where the lamps hang. */
const LS_POST_TOP = 6.0

/** Top of the low-shed sheet at unsigned x. */
function shedTop(x: number) {
  return LS.backY + (LS.back - x) * LS_PITCH
}

interface ShedPalette {
  post: number
  frame: number
  sheet: number
  fascia: number
  /** Kobe's steel posts stand on base plates; Kamakura's on concrete footings. */
  foot: number
}

function lowShedCanopy(b: KitBuilder, p: StationKitParams, c: ShedPalette) {
  const top = p.geom.top
  const accent = seaAccent(p.accent)
  for (const z of LS.postZs) {
    b.box([LS.postX, (top + LS_POST_TOP) / 2, z], [0.18, LS_POST_TOP - top, 0.18], c.post, { rest: 'slab', role: 'column' })
    b.box([LS.postX, top + 0.08, z], [0.4, 0.16, 0.4], c.foot, { rest: 'slab' })
    // The rafter, under the sheet from gutter to fascia, and two knee braces
    // from the post: the Y every passenger reads as "a canopy, not a shelter".
    member(b, LS.front + 0.15, shedTop(LS.front + 0.15) - 0.2, LS.back - 0.15, shedTop(LS.back - 0.15) - 0.2, z, 0.2, 0.12, c.frame)
    member(b, LS.postX, 5.05, LS.postX - 1.6, shedTop(LS.postX - 1.6) - 0.28, z, 0.1, 0.1, c.frame)
    member(b, LS.postX, 5.05, LS.postX + 1.6, shedTop(LS.postX + 1.6) - 0.28, z, 0.1, 0.1, c.frame)
  }
  // The girder on the post heads, and purlins under the sheet. The one at
  // 7.25 carries the のりば boards.
  b.box([LS.postX, LS_POST_TOP + 0.12, 0], [0.2, 0.24, ROOF_LEN], c.frame)
  for (const x of [5.6, 7.25, 9.95, 11.6]) b.box([x, shedTop(x) - 0.17, 0], [0.1, 0.14, ROOF_LEN], c.frame)

  // The sheet, in one length per post with a pale translucent panel (the
  // 採光 polycarbonate strip of a coastal canopy) in every bay between them.
  // From the outside orbit they give the long roof its bay rhythm. They are
  // SOLID, not the glass draw: real glass at 0.36 opacity read as holes in
  // the roof from every camera. Each sheet length straddles its own post, so
  // every roof piece has a column under it (the overhang rule measures per
  // piece).
  const cx = (LS.front + LS.back) / 2
  const sheetW = (LS.back - LS.front) / Math.cos(LS_SLOPE)
  const edges = [-ROOF_LEN / 2, ...LS.skylightZs.flatMap((z) => [z - LS.skylight / 2, z + LS.skylight / 2]), ROOF_LEN / 2]
  for (let i = 0; i < edges.length; i += 2) {
    b.box([cx, shedTop(cx) - 0.05, (edges[i] + edges[i + 1]) / 2], [sheetW, 0.1, edges[i + 1] - edges[i]], c.sheet, {
      rot: [0, 0, -LS_SLOPE],
      snow: true,
      role: 'roof',
    })
  }
  for (const z of LS.skylightZs) {
    b.box([cx, shedTop(cx) - 0.05, z], [sheetW, 0.08, LS.skylight + 0.1], SEA.panel, { rot: [0, 0, -LS_SLOPE], snow: true })
  }
  // The fascia along the high, sea-side edge wears the canopy's one accent —
  // it is the edge the cab and the platform camera both see; the gutter at
  // the low edge is plain.
  b.box([LS.front + 0.07, LS.frontY - 0.15, 0], [0.14, 0.4, ROOF_LEN], accent, { snow: true, role: 'roof' })
  b.box([LS.back - 0.1, LS.backY - 0.12, 0], [0.28, 0.22, ROOF_LEN], c.fascia, { snow: true, role: 'roof' })

  // The kept fixtures.
  addLampHousings(b, p, LS_POST_TOP, c.frame)
  addHangingSignRods(b, p, shedTop(7.25) - 0.24, c.frame)
  addNameBoardMount(b, p, LS.frontY - 0.35, c.frame, c.frame)
  addClock(b, LS.postX, 5.35, -10, LS_POST_TOP, SEA.clockFace, c.frame)
  addBench(b, p, 10.6, -12, SEA.bench, c.frame)
  addBench(b, p, 10.6, 11, SEA.bench, c.frame)
}

/** Anchors of the low-shed: the LED strip runs under the sea-side fascia (its 0.2.3 place, x = 1.4, hung from nothing here). */
const lowShedAnchors: StationKitRecipe['anchors'] = () => ({ ledStrip: [LS.front + 0.1, LS.frontY - 0.35 - 0.035, 0] })

/** The low-shed silhouette past 300 u: the sheet, the post row, the building, the hut. */
function lowShedLod1(b: KitBuilder, p: StationKitParams, c: ShedPalette) {
  const top = p.geom.top
  const cx = (LS.front + LS.back) / 2
  b.box([cx, shedTop(cx) - 0.12, 0], [(LS.back - LS.front) / Math.cos(LS_SLOPE), 0.25, ROOF_LEN], c.sheet, {
    rot: [0, 0, -LS_SLOPE],
    snow: true,
    role: 'roof',
  })
  for (const z of LS.postZs) b.box([LS.postX, (top + LS_POST_TOP) / 2, z], [0.18, LS_POST_TOP - top, 0.18], c.post, { rest: 'slab', role: 'column' })
}

// ——— Kamakura: a low white-and-timber seaside station with a wind fence ———

const KAMAKURA_SHED: ShedPalette = { post: SEA.white, frame: SEA.timber, sheet: 0x6f7c7b, fascia: SEA.timber, foot: SEA.concrete }

/** Timber wind fence along the back of the platform: four wide boards with narrow gaps, open where the building meets it. */
function windFence(b: KitBuilder, p: StationKitParams, runs: readonly (readonly [number, number])[]) {
  const top = p.geom.top
  const x = p.geom.outer - 0.18
  for (const [z0, z1] of runs) {
    for (const y of [top + 0.4, top + 0.86, top + 1.32, top + 1.78]) {
      // A board or two weathered a shade differently: the station's own dice.
      const tone = p.rng() < 0.3 ? SEA.timberDark : SEA.timber
      b.box([x, y, (z0 + z1) / 2], [0.06, 0.38, z1 - z0], tone)
    }
    const posts = Math.max(1, Math.round((z1 - z0) / 6))
    for (let i = 0; i <= posts; i++) b.box([x + 0.08, top + 1.0, z0 + ((z1 - z0) * i) / posts], [0.1, 2.0, 0.1], SEA.timberDark, { rest: 'slab' })
  }
}

/**
 * Kamakura's station: one storey of white render on a timber base, a
 * blue-grey gable roof, and the small clock gable over the entrance that the
 * old Kamakura station is remembered by — quoted here, behind the platform.
 */
function kamakuraBuilding(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const [x0, x1, z0, z1] = [15.0, 22.0, 13, 27]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  const h = 4.2
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, z1 - z0], SEA.white, { rest: 'ground' })
  b.box([cx, foot + 0.5, cz], [x1 - x0 + 0.2, 1.0, z1 - z0 + 0.2], SEA.timberDark, { rest: 'ground' })
  b.box([cx, foot + h - 0.2, cz], [x1 - x0 + 0.12, 0.26, z1 - z0 + 0.12], SEA.timber)
  // Exposed timber posts at the corners and between the windows of the platform face.
  for (const z of [z0 + 0.1, 17.6, 22.4, z1 - 0.1]) b.box([x0 - 0.06, foot + h / 2, z], [0.14, h, 0.24], SEA.timber, { rest: 'ground' })
  // Gable roof, ridge along the platform.
  const half = (x1 - x0) / 2 + 0.6
  const pitch = 0.42
  const eave = foot + h
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * half) / 2, eave + 0.12 + (Math.tan(pitch) * half) / 2, cz], [half / Math.cos(pitch), 0.2, z1 - z0 + 1.2], SEA.slateBlue, {
      rot: [0, 0, -s * pitch],
      snow: true,
    })
  }
  // Windows, warm at night.
  for (const z of [14.6, 16.2, 23.8, 25.4]) {
    // Sills above the platform's walking level: nothing off the slab sits low without asking the ground.
    b.box([x0 - 0.03, foot + 2.75, z], [0.08, 1.3, 1.1], SEA.window, { glow: true })
    // The town side too: the outside orbit looks at the building from there.
    b.box([x1 + 0.03, foot + 2.75, z], [0.08, 1.3, 1.1], SEA.window, { glow: true })
    b.box([x0 - 0.07, foot + 2.05, z], [0.14, 0.1, 1.3], SEA.timber)
  }
  // The entrance porch towards the platform, under its clock gable.
  const [pz0, pz1] = [18.2, 21.8]
  const pcz = (pz0 + pz1) / 2
  const px = 14.55
  b.box([px, foot + 3.0, pcz], [0.9, 6.0, pz1 - pz0], SEA.white, { rest: 'ground' })
  b.box([px - 0.47, top + 1.15, pcz], [0.06, 2.3, 1.8], SEA.window, { glow: true })
  // The gable: a square turned 45° about the porch's own axis, half sunk in it, under two roof slopes.
  const gy = foot + 6.0
  const gs = (pz1 - pz0) / Math.SQRT2
  b.box([px, gy, pcz], [0.86, gs, gs], SEA.white, { rot: [Math.PI / 4, 0, 0] })
  for (const s of [-1, 1] as const) {
    // Along the gable's 45° edge (y = gy + 1.8 − |dz|), lifted by half the slate's thickness.
    const run = (pz1 - pz0) / 2 + 0.35
    b.box([px, gy + (pz1 - pz0) / 2 - run / 2 + 0.11, pcz + (s * run) / 2], [1.2, 0.16, run * Math.SQRT2], SEA.slateBlue, {
      rot: [s * (Math.PI / 4), 0, 0],
      snow: true,
    })
  }
  b.cylinder([px - 0.47, gy + 0.65, pcz], [1.0, 0.08, 1.0], SEA.clockFace, { rot: [0, 0, Math.PI / 2] })
}

function kamakuraVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, SEA.timberDark)
  // Timber steps down to the cess, for staff.
  const g = p.ground(13)
  ;[0.78, 0.36, -0.06].forEach((stepTop, i) => {
    const foot = g - 0.12
    b.box([13.0, (stepTop + foot) / 2, 35.4 + i * 0.8], [1.2, stepTop - foot, 0.8], SEA.timberDark, { rest: 'ground' })
  })
  // The wind fence carries on beside the line past the platform as a close-
  // boarded run standing on the ground (a slatted one would hang its lowest
  // boards in the air — the contract asks everything low to touch the ground).
  const fg = p.ground(14.2)
  b.box([14.2, fg + 0.9, 44], [0.06, 1.8, 14], SEA.timber, { rest: 'ground' })
  for (const z of [37, 44, 51]) b.box([14.28, fg + 1.0, z], [0.1, 2.0, 0.1], SEA.timberDark, { rest: 'ground' })
  relayHut(b, p, 47, SEA.white, SEA.slateBlue)
}

const kamakura: StationKitRecipe = {
  anchors: lowShedAnchors,
  lod0: (b, p) => {
    lowShedCanopy(b, p, KAMAKURA_SHED)
    windFence(b, p, [
      [-34.8, 12.0],
      [28.0, 34.8],
    ])
    kamakuraBuilding(b, p)
    kamakuraVignette(b, p)
  },
  lod1: (b, p) => {
    lowShedLod1(b, p, KAMAKURA_SHED)
    const foot = Math.min(p.ground(15), p.ground(22)) - 0.12
    b.box([18.5, foot + 2.1, 20], [7, 4.2, 14], SEA.white, { rest: 'ground' })
    b.box([18.5, foot + 4.2 + 0.8, 20], [8.2, 1.6, 15.2], SEA.slateBlue, { snow: true })
    const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
    b.box([10.7, hg + 1.25, 47], [3.4, 2.5, 4.0], SEA.white, { rest: 'ground' })
  },
}

// ——— Kobe: a harbour station — brick shed under a steel roof, bollards on a quay ———

const KOBE_SHED: ShedPalette = { post: SEA.steel, frame: SEA.steelDark, sheet: 0x5f6a6c, fascia: SEA.white, foot: SEA.steelDark }

/** Plain steel railing at the back of the platform, open where the building meets it. */
function steelRailing(b: KitBuilder, p: StationKitParams, runs: readonly (readonly [number, number])[]) {
  const top = p.geom.top
  const x = p.geom.outer - 0.15
  for (const [z0, z1] of runs) {
    for (const y of [top + 0.55, top + 1.1]) b.box([x, y, (z0 + z1) / 2], [0.05, 0.06, z1 - z0], SEA.steelDark)
    const posts = Math.max(1, Math.round((z1 - z0) / 7.5))
    for (let i = 0; i <= posts; i++) b.box([x, top + 0.575, z0 + ((z1 - z0) * i) / posts], [0.08, 1.15, 0.08], SEA.steelDark, { rest: 'slab' })
  }
}

/**
 * Kobe's station: a red-brick harbour shed with stone dressings, under a
 * shallow steel roof with a glazed lantern along its ridge — the warehouse
 * architecture of the old port, quoted small.
 */
function kobeBuilding(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const [x0, x1, z0, z1] = [15.0, 23.0, 11, 30]
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const foot = Math.min(p.ground(x0), p.ground(x1)) - 0.12
  const h = 5.0
  b.box([cx, foot + h / 2, cz], [x1 - x0, h, z1 - z0], SEA.brick, { rest: 'ground' })
  b.box([cx, foot + 0.6, cz], [x1 - x0 + 0.24, 1.2, z1 - z0 + 0.24], SEA.concrete, { rest: 'ground' })
  b.box([cx, foot + h - 0.15, cz], [x1 - x0 + 0.2, 0.3, z1 - z0 + 0.2], SEA.white)
  // Steel pilasters on the platform face: the frame of the shed showing through the brick.
  for (const z of [z0 + 0.15, 17.3, 23.7, z1 - 0.15]) b.box([x0 - 0.08, foot + h / 2, z], [0.16, h, 0.3], SEA.steelDark, { rest: 'ground' })
  // Tall windows with stone heads, lit at night. On the platform face the
  // pair either side of the door is left out: they shared its plane and
  // overlapped its lit leaf by half a unit each side, so at night the door
  // and two windows fused into one flickering glow (z-fighting). The door
  // bay gets a stone surround instead (below); the back face keeps all six.
  const doorZ = cz
  const doorHalf = 1.1
  for (const z of [13.0, 15.3, 19.4, 21.6, 25.8, 28.0]) {
    b.box([x1 + 0.03, foot + 3.05, z], [0.08, 2.2, 1.0], SEA.window, { glow: true })
    if (Math.abs(z - doorZ) < doorHalf + 0.5 + 0.3) continue
    b.box([x0 - 0.03, foot + 3.05, z], [0.08, 2.2, 1.0], SEA.window, { glow: true })
    b.box([x0 - 0.06, foot + 4.3, z], [0.12, 0.22, 1.3], SEA.white)
  }
  // The steel roof: two shallow sheets and the glazed lantern on the ridge, glowing cool at night.
  const eave = foot + h
  const half = (x1 - x0) / 2 + 0.4
  const pitch = 0.2
  for (const s of [-1, 1] as const) {
    b.box([cx + (s * (half + 0.9)) / 2, eave + 0.1 + (Math.tan(pitch) * (half - 0.9)) / 2, cz], [(half - 0.9) / Math.cos(pitch), 0.16, z1 - z0 + 0.8], SEA.steel, {
      rot: [0, 0, -s * pitch],
      snow: true,
    })
  }
  const ridge = eave + 0.1 + Math.tan(pitch) * (half - 0.9)
  b.box([cx, ridge + 0.3, cz], [1.9, 0.6, z1 - z0 - 1], SEA.coolWindow, { glow: true })
  b.box([cx, ridge + 0.66, cz], [2.3, 0.12, z1 - z0 - 0.6], SEA.steel, { snow: true })
  // A steel canopy over the door to the platform.
  // Its foot a hair above the walking level: off the slab, "at" 1.2 would count as low.
  b.box([x0 - 0.05, top + 1.17, doorZ], [0.08, 2.3, 2 * doorHalf], SEA.window, { glow: true })
  // Its stone surround (jambs and lintel), set back 2 cm behind the leaf: the
  // door reads as a framed opening in the brick, never as a fourth window.
  b.box([x0 - 0.02, top + 1.25, doorZ], [0.06, 2.5, 2 * doorHalf + 0.5], SEA.white)
  b.box([x0 - 0.06, top + 2.5, doorZ], [0.12, 0.26, 2 * doorHalf + 0.7], SEA.white)
  b.box([x0 - 0.75, top + 2.75, doorZ], [1.5, 0.12, 3.2], SEA.steel, { snow: true })
}

function kobeVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, SEA.steelDark)
  // A strip of quay beyond the platform end — concrete apron, its mooring
  // bollards along the edge that faces the water (the track side: the sea
  // lies across the line here) — and the relay hut beyond it. On that edge
  // they also stand inside the cab's view for the whole dwell.
  const g = Math.min(p.ground(8.2), p.ground(14))
  const apronTop = g + 0.25
  b.box([11.1, (apronTop + g - 0.1) / 2, 42], [5.8, apronTop - g + 0.1, 9], SEA.concrete, { rest: 'ground', snow: true })
  // Each bollard is one post from the ground up through the apron: a cap
  // would be a low piece standing on nothing the contract can ask.
  const bg = p.ground(8.8) - 0.05
  for (const z of [38.6, 41.4, 44.2]) {
    b.cylinder([8.8, (bg + apronTop + 0.7) / 2, z], [0.5, apronTop + 0.7 - bg, 0.5], SEA.bollard, { sides: 6, rest: 'ground', snow: true })
  }
  relayHut(b, p, 52, SEA.brick, SEA.steelDark)
}

const kobe: StationKitRecipe = {
  anchors: lowShedAnchors,
  lod0: (b, p) => {
    lowShedCanopy(b, p, KOBE_SHED)
    steelRailing(b, p, [
      [-34.8, 11.0],
      [30.0, 34.8],
    ])
    kobeBuilding(b, p)
    kobeVignette(b, p)
  },
  lod1: (b, p) => {
    lowShedLod1(b, p, KOBE_SHED)
    const foot = Math.min(p.ground(15), p.ground(23)) - 0.12
    b.box([19, foot + 2.5, 20.5], [8, 5.0, 19], SEA.brick, { rest: 'ground' })
    b.box([19, foot + 5.0 + 0.5, 20.5], [8.8, 1.0, 19.8], SEA.steel, { snow: true })
    const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
    b.box([10.7, hg + 1.25, 52], [3.4, 2.5, 4.0], SEA.brick, { rest: 'ground' })
  },
}

// ————————————————————————————————————————————————————————————————
// Subvariant 2 · 'barrel' (Enoshima)
//
// A shallow barrel vault on two rows of slim steel posts — the arched
// canopy of a small resort terminus. Eight flat facets across the span, so
// the curve reads round from the cab and in the grey CCTV frame, carried on
// an arched rib (eight segments, the same chords) over every pair of posts.
// The inner row stands 1.5 in from the edge, outside the door queues; the
// outer one beyond the CCTV's lines, which run from x = 12.2 towards the
// queues at 5.5 and so never cross either row.
// ————————————————————————————————————————————————————————————————

const BV = {
  inX: 4.5,
  outX: 12.6,
  /** Springing points of the vault (top surface), and its crown. */
  spring0: 4.3,
  spring1: 12.8,
  springY: 5.9,
  crownY: 7.35,
  facets: 8,
  thickness: 0.1,
  ribDepth: 0.18,
  /** Posts off the lamps and the name board (z 6.3–13.7 at x 4.2), clear of the CCTV mount (z −22). */
  postZs: [-34, -25, -15, -5, 5, 15, 25, 34],
  /** Underside of the eave beams the posts carry. */
  postTop: 5.7,
} as const
const BV_HALF = (BV.spring1 - BV.spring0) / 2
const BV_XC = (BV.spring0 + BV.spring1) / 2
const BV_RISE = BV.crownY - BV.springY
const BV_R = (BV_HALF * BV_HALF + BV_RISE * BV_RISE) / (2 * BV_RISE)
const BV_YC = BV.crownY - BV_R
const BV_THETA = Math.asin(BV_HALF / BV_R)

/** Height of the vault's top surface at unsigned x (between the springings). */
function vaultTop(x: number) {
  const dx = x - BV_XC
  return BV_YC + Math.sqrt(BV_R * BV_R - dx * dx)
}

/**
 * One ring of chords around the vault at radius `r` (from the circle's
 * centre), each `t` thick, `d` deep along z. `crownGlass` turns the two
 * facets either side of the crown into glazing (the sheet's lantern).
 */
function vaultRing(b: KitBuilder, r: number, t: number, z: number, d: number, color: number, roof: boolean, crownGlass = false) {
  const step = (2 * BV_THETA) / BV.facets
  for (let i = 0; i < BV.facets; i++) {
    const phi = -BV_THETA + step * (i + 0.5)
    const chord = 2 * r * Math.sin(step / 2)
    const rc = r * Math.cos(step / 2) - t / 2
    const center = [BV_XC + rc * Math.sin(phi), BV_YC + rc * Math.cos(phi), z] as const
    if (crownGlass && (i === BV.facets / 2 - 1 || i === BV.facets / 2)) {
      b.box(center, [chord + 0.02, t * 0.6, d], SEA.glass, { rot: [0, 0, -phi], glass: true })
      continue
    }
    b.box(center, [chord + 0.02, t, d], color, { rot: [0, 0, -phi], snow: roof, role: roof ? 'roof' : undefined })
  }
}

const ENOSHIMA = {
  post: SEA.white,
  frame: SEA.steel,
  sheet: 0x7d8c8c,
} as const

function barrelCanopy(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const accent = seaAccent(p.accent)
  for (const z of BV.postZs) {
    for (const x of [BV.inX, BV.outX]) {
      b.box([x, (top + BV.postTop) / 2, z], [0.16, BV.postTop - top, 0.16], ENOSHIMA.post, { rest: 'slab', role: 'column' })
    }
    // The arched rib over the pair, tucked under the sheet.
    vaultRing(b, BV_R - BV.thickness, BV.ribDepth, z, 0.12, ENOSHIMA.frame, false)
  }
  // Eave beams on the post heads (the inner one carries the name board), the sheet, two gutters.
  for (const x of [BV.inX, BV.outX]) b.box([x, BV.postTop + 0.12, 0], [0.24, 0.24, ROOF_LEN], ENOSHIMA.frame)
  // The sheet, glazed along its crown: from the outside orbit a lighter
  // stripe down the vault (the low-shed's skylights run across instead), and
  // under it a line of sun along the middle of the platform.
  vaultRing(b, BV_R, BV.thickness, 0, ROOF_LEN, ENOSHIMA.sheet, true, true)
  b.box([BV.spring0 - 0.25, BV.springY - 0.05, 0], [0.26, 0.2, ROOF_LEN], accent, { snow: true, role: 'roof' })
  b.box([BV.spring1 + 0.15, BV.springY - 0.05, 0], [0.26, 0.2, ROOF_LEN], accent, { snow: true, role: 'roof' })
  // Purlins under the vault: the crown one carries the lamps, the two beside it the のりば boards.
  const crownPurlin = vaultTop(8.5) - BV.thickness - 0.08 - 0.06
  b.box([8.5, crownPurlin, 0], [0.16, 0.12, ROOF_LEN], ENOSHIMA.frame)
  const signPurlin = vaultTop(7.25) - BV.thickness - 0.07 - 0.08
  for (const x of [7.25, 2 * BV_XC - 7.25]) b.box([x, signPurlin, 0], [0.12, 0.14, ROOF_LEN], ENOSHIMA.frame)

  addLampHousings(b, p, crownPurlin - 0.06, ENOSHIMA.frame)
  addHangingSignRods(b, p, signPurlin - 0.07, ENOSHIMA.frame)
  addNameBoardMount(b, p, BV.postTop, ENOSHIMA.frame, ENOSHIMA.frame)
  addClock(b, 8.5, 5.6, -10, crownPurlin - 0.06, SEA.clockFace, ENOSHIMA.frame)
  addBench(b, p, 10.6, -12, SEA.bench, ENOSHIMA.frame)
}

/** A glazed windbreak (風除け) on the platform: three glass walls in a light steel frame, a bench inside, lit from its cap. */
function glassWindbreak(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  // Ahead of the camera's lines (at x ≥ 10.3 they all run at z < −9) and
  // clear of the covered way to the pavilion at z ≈ 20.
  const [x0, x1, z0, z1] = [10.3, 12.3, 0.8, 7.8]
  const h = 2.4
  for (const x of [x0, x1]) for (const z of [z0, z1]) b.box([x, top + h / 2, z], [0.08, h, 0.08], ENOSHIMA.frame, { rest: 'slab' })
  b.box([(x0 + x1) / 2, top + h + 0.06, (z0 + z1) / 2], [x1 - x0 + 0.2, 0.12, z1 - z0 + 0.2], ENOSHIMA.frame, { snow: true })
  b.box([(x0 + x1) / 2, top + h - 0.03, (z0 + z1) / 2], [0.9, 0.04, 0.3], SEA.coolWindow, { glow: true })
  b.box([x1, top + h / 2, (z0 + z1) / 2], [0.04, h - 0.1, z1 - z0 - 0.1], SEA.glass, { glass: true })
  for (const z of [z0, z1]) b.box([(x0 + x1) / 2, top + h / 2, z], [x1 - x0 - 0.1, h - 0.1, 0.04], SEA.glass, { glass: true })
  addBench(b, p, 11.5, (z0 + z1) / 2, SEA.bench, ENOSHIMA.frame)
}

/**
 * Enoshima's station: a small round pavilion — white drum, a ribbon of
 * windows, a wide flat eave and a stepped cap — the resort-pavilion idiom of
 * the island line. No dragon, no shrine: those are the island's, not the
 * railway's.
 */
function enoshimaPavilion(b: KitBuilder, p: StationKitParams) {
  const top = p.geom.top
  const [cx, cz, d] = [19.6, 20, 7.0]
  const foot = Math.min(p.ground(cx - d / 2), p.ground(cx + d / 2)) - 0.12
  const h = 4.0
  b.cylinder([cx, foot + 0.35, cz], [d + 0.4, 0.7, d + 0.4], SEA.concrete, { rest: 'ground' })
  b.cylinder([cx, foot + h / 2, cz], [d, h, d], SEA.white, { rest: 'ground' })
  b.cylinder([cx, foot + 2.5, cz], [d + 0.06, 1.0, d + 0.06], SEA.window, { glow: true })
  b.cylinder([cx, foot + h + 0.12, cz], [d + 1.8, 0.24, d + 1.8], ENOSHIMA.sheet, { snow: true })
  b.cylinder([cx, foot + h + 0.55, cz], [d - 1.6, 0.62, d - 1.6], SEA.white)
  b.cylinder([cx, foot + h + 0.95, cz], [d - 2.4, 0.18, d - 2.4], ENOSHIMA.sheet, { snow: true })
  b.cylinder([cx, foot + h + 1.3, cz], [1.2, 0.5, 1.2], ENOSHIMA.frame, { sides: 6 })
  // A short covered way from the platform's back edge to the pavilion, on a
  // solid concrete plinth that reaches the ground.
  const [wx0, wx1] = [p.geom.outer, cx - d / 2 + 0.2]
  for (const z of [cz - 1.4, cz + 1.4]) b.box([wx1 - 0.3, (foot + top + 2.6) / 2, z], [0.12, top + 2.6 - foot, 0.12], ENOSHIMA.frame, { rest: 'ground' })
  b.box([(wx0 + wx1) / 2, top + 2.68, cz], [wx1 - wx0, 0.12, 3.4], ENOSHIMA.sheet, { snow: true })
  b.box([(wx0 + wx1) / 2, (top + foot) / 2, cz], [wx1 - wx0, top - foot, 3.0], SEA.concrete, { rest: 'ground' })
}

function enoshimaVignette(b: KitBuilder, p: StationKitParams) {
  endRailing(b, p, ENOSHIMA.frame)
  // A surfboard rack beside the line: two timber trestles and a rail, the
  // boards standing on their tails against it. Muted, sun-faded colours; the
  // order is the station's own dice.
  const g = p.ground(12)
  const [rx, z0, z1] = [12.0, 38.0, 44.0]
  for (const z of [z0, z1]) b.box([rx, g + 0.8, z], [0.12, 1.6, 0.12], SEA.timberDark, { rest: 'ground' })
  b.box([rx, g + 1.45, (z0 + z1) / 2], [0.1, 0.1, z1 - z0 + 0.3], SEA.timber)
  const boards = [0xd8c592, 0x8fb0ad, 0xc79a83, 0xe8e4da, 0x8597a8]
  for (let i = boards.length - 1; i > 0; i--) {
    const j = Math.floor(p.rng() * (i + 1))
    ;[boards[i], boards[j]] = [boards[j], boards[i]]
  }
  const lean = 0.18
  const len = 2.1
  // Tail on the ground on the track side of the rail, the deck touching it at rail height.
  const tailX = rx - 0.08 - 1.45 * Math.tan(lean)
  boards.forEach((color, i) => {
    const z = z0 + 0.7 + i * 1.15
    b.box([tailX + (len / 2) * Math.sin(lean), g + (len / 2) * Math.cos(lean) - 0.01, z], [0.06, len, 0.5], color, { rot: [0, 0, -lean], rest: 'ground' })
  })
  // A two-tier boat rack with a pair of upturned sea kayaks — high enough
  // that nothing on it is a low piece without a foot.
  const kg = p.ground(9)
  for (const z of [38.6, 43.4]) {
    for (const x of [8.0, 9.4]) b.box([x, kg + 1.2, z], [0.1, 2.4, 0.1], SEA.timberDark, { rest: 'ground' })
    for (const y of [1.45, 2.25]) b.box([8.7, kg + y, z], [1.6, 0.08, 0.1], SEA.timberDark)
  }
  b.box([8.7, kg + 1.6, 41], [0.55, 0.22, 5.2], 0xc9b48a, { snow: true })
  b.box([8.7, kg + 2.4, 41], [0.55, 0.22, 5.2], SEA.white, { snow: true })
  relayHut(b, p, 52, SEA.hut, ENOSHIMA.sheet)
}

const enoshima: StationKitRecipe = {
  // The LED strip under the inner (sea-side) gutter.
  anchors: () => ({ ledStrip: [BV.spring0 - 0.25, BV.springY - 0.15 - 0.035, 0] }),
  lod0: (b, p) => {
    barrelCanopy(b, p)
    glassWindbreak(b, p)
    steelRailing(b, p, [
      [-34.8, 18.2],
      [21.8, 34.8],
    ])
    enoshimaPavilion(b, p)
    enoshimaVignette(b, p)
  },
  lod1: (b, p) => {
    const top = p.geom.top
    // Four facets: enough to keep the vault round past 300 u.
    const step = (2 * BV_THETA) / 4
    for (let i = 0; i < 4; i++) {
      const phi = -BV_THETA + step * (i + 0.5)
      const rc = BV_R * Math.cos(step / 2) - 0.1
      b.box([BV_XC + rc * Math.sin(phi), BV_YC + rc * Math.cos(phi), 0], [2 * BV_R * Math.sin(step / 2), 0.2, ROOF_LEN], ENOSHIMA.sheet, {
        rot: [0, 0, -phi],
        snow: true,
        role: 'roof',
      })
    }
    for (const z of [-25, 5, 34]) {
      for (const x of [BV.inX, BV.outX]) b.box([x, (top + BV.postTop) / 2, z], [0.16, BV.postTop - top, 0.16], ENOSHIMA.post, { rest: 'slab', role: 'column' })
    }
    const foot = Math.min(p.ground(16.1), p.ground(23.1)) - 0.12
    b.cylinder([19.6, foot + 2.0, 20], [7, 4.0, 7], SEA.white, { sides: 6, rest: 'ground' })
    b.cylinder([19.6, foot + 4.2, 20], [8.8, 0.4, 8.8], ENOSHIMA.sheet, { sides: 6, snow: true })
    const hg = Math.min(p.ground(9), p.ground(12.4)) - 0.1
    b.box([10.7, hg + 1.25, 52], [3.4, 2.5, 4.0], SEA.hut, { rest: 'ground' })
  },
}

const buildings = {
  // The two low sheds share a silhouette. Only their town-facing side differs.
  kamakura: GFX.places ? kobe : kamakura,
  enoshima,
  kobe: GFX.places ? kamakura : kobe,
}

export const family: StationKitFamilyModule = {
  family: 'bay',
  recipes: {
    ...buildings,
    'otsu': buildings.enoshima,
    'naruto': buildings.kobe,
    'kagoshima': buildings.enoshima,
  },
}
