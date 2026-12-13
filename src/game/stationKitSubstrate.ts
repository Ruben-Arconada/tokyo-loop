import {
  HANGING_SIGN,
  addBench,
  addClock,
  addLampHousings,
  addLanternPosts,
  addNameBoardMount,
  type FixtureAnchors,
  type KitBuilder,
  type StationKitParams,
  type StationKitSubstrate,
  type Vec3,
} from './stationKitRecipe.ts'

// ————————————————————————————————————————————————————————————————
// SUBSTRATE for the three AUTHORED stations (Susukino, Nishiki: ArtPass021;
// Nara: ArtPass023).
//
// Their roofs, columns and beams are authored and stay exactly as certified.
// Until now they were stacked on the whole 0.2.3 platform kit: the flat
// legacy canopy (a second roof under the authored one), its columns, struts,
// beams, bench, clock, totem and sign frame. The substrate retires those
// sixteen pools here too, and puts back ONLY what the ArtPass does not
// provide: the name board's frame and hangers, a housing over each kept lamp,
// hangers for the のりば boards, the LED strip's rail (urban) or the lantern
// posts (quiet), a bench, a clock and a wayfinding totem. Plus, from the core,
// the common railway layer every kit station gets.
//
// With this, no station of the ring needs the sixteen legacy pools once the
// last family file lands, and City stops building them.
//
// Pure (node-testable). The heights below are READ from ArtPass021/023 — the
// authored geometry is not in the kit's recorded pieces, so the hangers are
// cut to meet it by number. If an ArtPass moves a beam, move it here too; the
// captures in cab, exterior and CCTV are the check (docs/STATIONKIT.md).
// Coordinates are the kit's unsigned frame (x from the track towards the
// platform); the ArtPass rotations already mirror, so a slope written as
// `+angle` rises towards the platform's outer edge at both doors.
// ————————————————————————————————————————————————————————————————

/** Underside of an authored roof plane at unsigned x: centre x/y, pitch (rad) and thickness, from the ArtPass call. */
function roofUnderside(cx: number, cy: number, pitch: number, thick: number) {
  return (x: number) => cy + (x - cx) * Math.tan(pitch) - thick / 2 / Math.cos(pitch)
}

/** Two rods from each のりば board up to an authored underside that may slope across them. */
function hangingSignRodsTo(b: KitBuilder, p: StationKitParams, under: (x: number) => number, color: number) {
  for (const [x, y, z] of p.anchors.hangingSigns) {
    const top = y + HANGING_SIGN.height / 2
    for (const dx of [-0.6, 0.6]) {
      // 3 cm into the plane, so no sliver of sky shows at the joint.
      const len = under(x + dx) + 0.03 - top
      if (len > 0.02) b.box([x + dx, top + len / 2, z], [0.04, len, 0.04], color)
    }
  }
}

/** The furniture every authored platform gets back: bench between the first doors, totem behind the CCTV. */
function benchAndTotem(b: KitBuilder, p: StationKitParams, seat: number, frame: number) {
  addBench(b, p, 10.6, -10, seat, frame)
  b.box([11.6, p.geom.top + 1.0, -30], [0.12, 2.0, 1.4], 0xeceadf, { rest: 'slab' })
}

/** Lanterns (quiet tier) step out of the door-24 queue they stood in since 0.2.3, behind it. */
const QUIET_LANTERNS = (legacy: FixtureAnchors): Partial<FixtureAnchors> => ({
  lanterns: legacy.lanterns.map(([x, y, z]) => [x, y, Math.sign(z) * 26.6] as Vec3),
})

// ——— Susukino (urban, doors left) · ArtPass021 addSusukinoStation ———
const SUSUKINO = {
  /** Folded canopy, track-side plane: [5.1, 6.62] 7.0 wide, 0.22 thick, +0.065. */
  under: roofUnderside(5.1, 6.62, 0.065, 0.22),
  /** Cross beam at every bay centre (z = 0, ±14, ±28, where the lamps hang): y 6.28, 0.24 deep. */
  beamUnderside: 6.28 - 0.12,
  /** The LED strip moves from 0.2.3's x = 1.4 (it hung off the legacy canopy's lip, over the train) to the platform edge. */
  ledX: 3.2,
  ledY: 6.15,
  dark: 0x1b2026,
  steel: 0x354047,
} as const

const susukino: StationKitSubstrate = {
  anchors: () => ({ ledStrip: [SUSUKINO.ledX, SUSUKINO.ledY, 0] }),
  lod0: (b, p) => {
    const S = SUSUKINO
    addLampHousings(b, p, S.beamUnderside, S.dark)
    addNameBoardMount(b, p, S.under(p.board.x) + 0.03, S.dark, S.steel)
    hangingSignRodsTo(b, p, S.under, S.steel)
    // A rail along the canopy's edge for the LED strip, up into the roof plane.
    const railBottom = S.ledY + 0.03
    const railTop = S.under(S.ledX) + 0.03
    b.box([S.ledX, (railBottom + railTop) / 2, 0], [0.08, railTop - railBottom, 64.4], S.dark)
    addClock(b, 10.8, 5.3, 14, S.beamUnderside, 0xf3efe4, S.dark)
    benchAndTotem(b, p, 0x2f3a40, S.dark)
  },
}

// ——— Nishiki (market, doors right) · ArtPass021 addNishikiStation ———
const NISHIKI = {
  /** Kirizuma, track-side plane: [5.2, 6.72] 7.2 wide, 0.25 thick, 0.12. */
  under: roofUnderside(5.2, 6.72, 0.12, 0.25),
  /** Rafters at every bay centre ±0, ±2.6, ±5.2: y 6.0, 0.13 deep — the lowest member over the lamps. */
  rafterUnderside: 6.0 - 0.065,
  /** 0.2.3's lamps (y 5.75) reached into those rafters; they drop under them. */
  lampY: 5.45,
  dark: 0x30261f,
  timber: 0x5c4432,
} as const

const nishiki: StationKitSubstrate = {
  anchors: (legacy) => ({
    ...QUIET_LANTERNS(legacy),
    lamps: legacy.lamps.map(([x, , z]) => [x, NISHIKI.lampY, z] as Vec3),
  }),
  lod0: (b, p) => {
    const S = NISHIKI
    addLampHousings(b, p, S.rafterUnderside, S.dark)
    addNameBoardMount(b, p, S.under(p.board.x) + 0.03, S.dark, S.dark)
    hangingSignRodsTo(b, p, S.under, S.dark)
    addLanternPosts(b, p, S.dark)
    addClock(b, 10.8, 5.2, 14, S.rafterUnderside, 0xf3efe4, S.dark)
    benchAndTotem(b, p, S.timber, S.dark)
  },
}

// ——— Nara (green, doors left) · ArtPass023 addNaraStation ———
const NARA = {
  /** Kawara, track-side plane: [5.0, 7.64] 8.4 wide, 0.28 thick, 0.22. */
  under: roofUnderside(5.0, 7.64, 0.22, 0.28),
  /** Tie under the main beam at every bay centre: y 5.82, 0.16 deep. */
  tieUnderside: 5.82 - 0.08,
  /** 0.2.3's lamps (y 5.75) sat half inside that tie; they drop under it. */
  lampY: 5.3,
  timber: 0x3b2b20,
  warm: 0x634633,
} as const

const nara: StationKitSubstrate = {
  anchors: (legacy) => ({
    ...QUIET_LANTERNS(legacy),
    lamps: legacy.lamps.map(([x, , z]) => [x, NARA.lampY, z] as Vec3),
  }),
  lod0: (b, p) => {
    const S = NARA
    addLampHousings(b, p, S.tieUnderside, S.timber)
    addNameBoardMount(b, p, S.under(p.board.x) + 0.03, S.timber, S.timber)
    hangingSignRodsTo(b, p, S.under, S.timber)
    addLanternPosts(b, p, S.timber)
    // At z = −14: the waiting pavilion's roof covers the bay at +14.
    addClock(b, 10.8, 5.1, -14, S.tieUnderside, 0xf3efe4, S.timber)
    benchAndTotem(b, p, S.warm, S.timber)
  },
}

/** Station id → substrate. Exactly the stations whose STATION_ART shell is 'authored' (the test pins it). */
export const STATION_KIT_SUBSTRATES: Readonly<Record<string, StationKitSubstrate>> = { susukino, nishiki, nara }
