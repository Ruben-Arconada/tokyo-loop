import { GFX } from './gfxFlags.ts'
// ————————————————————————————————————————————————————————————————
// The urban fabric's plan, as numbers (design meeting 2 of 0.2.4, D2-2).
//
// The blind test put 0.2.4 at 1.8 times and the judges said why: between the
// corridor fence and the first tower there was nothing but flat ground — "an
// empty plain", "a model railway". This module deals the low blocks that
// stand there: street fronts aligned with the track, a taller second row
// behind them, and cross streets that are only the gaps between blocks.
//
// Pure on purpose — no three, no DOM — so test/cityFabric.test.ts runs it on
// the REAL Track under node and checks every rule against the lots it
// actually deals. cityFabric.ts wraps the plan in meshes and publishes it
// (cityFabricTypes.ts) for the streets of D2-5, which must never roll the
// 'city-fabric' stream a second time.
//
// Convention (the builders' own): `normal = (−tangent.z, 0, tangent.x)` is
// the driver's RIGHT, `side = +1` stands that way. A box turned by
// `rotation.y = θ` has its local +z along (sin θ, cos θ) and its local +x
// along (cos θ, −sin θ); with θ = atan2(tangent.x, tangent.z) local +z runs
// along the track and local +x points to the driver's LEFT (−normal), so a
// lot's ±x faces are the ones that face the rails — the faces the facade
// shader sizes by the instance's z scale (the frontage).
// ————————————————————————————————————————————————————————————————

import { STATIONS, type ZoneTier } from '../data/stations.ts'
import { quietJourneyBackdrop } from './quietJourneyLayout.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { PLATFORM_CLEAR_END, insidePlatformKeepOut } from './tracksideClearance.ts'
import { CROSSING_GAP_HALF, TRENCH_APPROACH, TRENCH_DEPTH_GAP } from './corridorLayout.ts'
import { ART021_STATIONS } from './art021Contract.ts'
import { ART023_STATIONS } from './art023Contract.ts'
import { BALCONY_DEPTH, BALCONY_MIN_FACE, BALCONY_SHARE, BALCONY_SPAN, FLOOR_H, KANBAN_APPROACH_BOX, kanbanNightMultiplier } from './facadeLayout.ts'
import { UTILITY_POLES, type PolePlacement } from './poleLayout.ts'
import { fabricPodiumBox, type FabricLot } from './cityFabricTypes.ts'
import { placeNeonSigns } from './neonAtlas.ts'
import { hashString, mulberry32 } from './Rng.ts'
import type { Track } from './Track.ts'

/** Half-width of the tower grid's spread, radians: ±0.14 rad ≈ ±8° off the tangent. */
export const TOWER_GRID_SPREAD = 0.28

/** `rotation.y` that lays a box's local +z along the track at a tangent (x, z). */
export function tangentYaw(tx: number, tz: number): number {
  return Math.atan2(tx, tz)
}

/**
 * The turn of one background tower. ONE die either way — the same
 * `rngCity()` the release candidate drew for its free turn — so the city
 * stream is consumed exactly as before and every tower, landmark and shade
 * after this one is the one it was. `grid` (the default, `?towergrid=legacy`
 * turns it off) keeps the tower within ±8° of the track's tangent so a row
 * of towers reads as a block, not as a hand of cards.
 */
export function towerYaw(trackYaw: number, die: number, grid: boolean): number {
  return grid ? trackYaw + (die - 0.5) * TOWER_GRID_SPREAD : die * Math.PI
}

/** The four plan corners of a w × d box (w along local x, d along local z) at (x, z) turned by `yaw`. */
export function boxCorners(x: number, z: number, w: number, d: number, yaw: number): [number, number][] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const out: [number, number][] = []
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const lx = (a * w) / 2
    const lz = (b * d) / 2
    // three's Y rotation: x' = x·cos + z·sin, z' = −x·sin + z·cos.
    out.push([x + lx * c + lz * s, z - lx * s + lz * c])
  }
  return out
}

/**
 * t of THE level crossing — Scenery.levelCrossingT's formula (0.55 into the
 * Uji→Kiyomizu stretch), restated because City is built before Scenery and
 * cannot import it without a cycle. The test pins it to Scenery's source.
 */
export function fabricCrossingT(track: Pick<FabricTrack, 'markerFor'>): number {
  const idx = STATIONS.findIndex((s) => s.id === 'uji')
  const a = track.markerFor(idx).tFraction
  const b = track.markerFor((idx + 1) % STATIONS.length).tFraction
  return a + (((b - a + 1) % 1) || 0.02) * 0.55
}

/** The coast follows the physical stops as the loop grows. */
export { COAST_SPAN as FABRIC_COAST } from '../data/stations.ts'

// ── The plan's numbers ──────────────────────────────────────────────────────

/** Rows by tier: the lateral band each row's boxes stand in (near face ≥ inner, back face ≤ outer). */
export interface FabricRowBand {
  inner: number
  outer: number
  /** Storeys, inclusive. */
  floors: readonly [number, number]
}

export const FABRIC = Object.freeze({
  /** Frontage along the track, whole units, before the distance growth. */
  front: { min: 14, max: 24 },
  /** Depth across the track. */
  depth: { min: 12, max: 24 },
  /** A cross street: a gap this wide… */
  street: { min: 6, max: 10 },
  /** …after this many lots. */
  blockLots: { min: 2, max: 5 },
  rows: {
    /**
     * Urban: the street front from the corridor's edge (14, the acta's floor
     * over the 7.0 fence) to 45, the taller row from 55 to 110.
     */
    urban: { 1: { inner: 14, outer: 45, floors: [3, 6] }, 2: { inner: 55, outer: 110, floors: [4, 8] } },
    /**
     * Mid: the same bands at mid heights. The acta kept everything under 60
     * clear of Scenery's house rows; that clearance is now the rows' own
     * slots (`houseSlotKeepOuts`, the bound of their formula over every
     * seed): measured, a blanket 60 leaves 92 % of the ground between the
     * fence and the towers bare by geometry alone, and the gate could not
     * move (docs/SISTEMAS-0.2.4.md, D2-2).
     */
    mid: { 1: { inner: 14, outer: 45, floors: [2, 4] }, 2: { inner: 55, outer: 110, floors: [3, 4] } },
  } satisfies Record<'urban' | 'mid', Record<1 | 2, FabricRowBand>>,
  /**
   * Kyoto's low townscape (Haruto, D2-2 d): around these stations the street
   * front stays at 2–4 storeys and the row behind at 3–5, whatever the tier.
   */
  historic: { ids: ['kiyomizu', 'fushimi-inari', 'uji', 'arashiyama', 'nishiki'], floors: { 1: [2, 4], 2: [3, 5] } },
  /** Each block's front line steps back up to this much from the row's inner edge. */
  setback: 1.6,
  /** A box turned ±0.05 rad swings its front corners up to 0.85 u (half of a 34 u frontage × sin 0.05) toward the rails: the front line starts this far behind the band's inner edge, so no corner comes inside it. */
  yawAir: 1,
  /** ±radians off the tangent. */
  yawJitter: 0.05,
  /** Every box's base is sunk this far under the lowest ground of its footprint. */
  sink: 0.5,
  /** A footprint whose ground varies more than this is not built (it would float on one side). */
  maxGroundStep: 1.2,
  /** Lot size grows with the row's distance so nothing far is under a pixel: × this per unit past the row-1 inner edge, capped. */
  grow: { perUnit: 0.004, max: 1.4 },
  /** The station neon (placeNeonSigns in neonAtlas.ts, called by Scenery): −60…+130 along from the marker, 10–40 out, either side. */
  neon: { from: -60, to: 130, inner: 10, outer: 40 },
  /** Past the level crossing's own gap, the road's approach. */
  crossingApproach: 30,
  /** Air around a tower or a landmark footprint. */
  obstacleAir: 1.5,
  /** The road's half-width plus air, as City's own check. */
  roadAir: 6,
  /** Ring cap (acta: ≤ 6.000 lots × 10 tri). */
  maxLots: 6000,
  /** Windows the rhythm rules are measured over (Aiko, Yui). */
  heightWindow: 10,
  heightsPerWindow: 3,
  pairWindow: 6,
})

/**
 * The tall street front (design meeting 4 of 0.2.4, D4-2), behind
 * `?fabrictall=off`. The integrator's prototype showed where the lever is:
 * the same blocks ×2.4 taller and ×1.3 wider turned "a plain with boxes at
 * the back" into a street, and Dōtonbori at night into a lit canyon. This is
 * that, by rules:
 *
 *   · the camera flank (the side the outside view starts on, the driver's
 *     right): the street front climbs to 7–14 storeys (urban) and 4–8 (mid),
 *     as far back as `orbitFront` puts it — the orbit holds by construction,
 *     no height is lowered — and checked against the WHOLE train and the
 *     starting view's frame (`orbitBlocksTrain`, `orbitForegroundShare`);
 *   · the other flank (the driver's left, which the starting view never
 *     looks across): the street front is a WALL of 4–8 storeys at 11.5–12 u
 *     — its face 10.5 u out at the worst yaw, clear of the utility line's
 *     crossarm (poleLayout: −9 ± 1.1);
 *   · row 2 climbs to 8–16 storeys (urban) and 5–9 (mid);
 *   · storeys lean up each band (√u), two neighbours never share a storey
 *     count, frontages are ×1.3;
 *   · in front of each camera-flank tower, a PODIUM: the lot's 商業ビル base,
 *     1–2 storeys of shopfront at the fence (face 10–11.6 u out, 5–8 deep),
 *     in the same pool and the same colour as its tower. It is checked as
 *     every box is (sightlines, platforms, the station, the neon, the
 *     utility line, houses, ground) and against the whole train from the
 *     starting view: two storeys where the eye's line to the bogies passes
 *     over them, one where only one does, none where neither does. Its
 *     share of the starting frame in front of the train may reach
 *     `podium.foreground` (a shop roof at the bottom of the frame, the train
 *     whole above it); the integrator's Enoshima block was a quarter of the
 *     frame and hid the landscape, and the towers keep ORBIT_FRAME's 5 %;
 *   · around the stations, the street front reads the station precisely
 *     instead of the neon's whole window (−60…+130, 10–40 out, both sides):
 *     the station's own 70 m stays clear on both sides as before (platform,
 *     CCTV mount and view), each of Scenery's neon pylons keeps its ground
 *     and the cab's line to it (`fabricNeonSpots`, `neonSightLines`), and
 *     the rest of the window is street. Every pose of the test stands 300 u
 *     short of a station with another one 296 u behind: the window was two
 *     thirds of what the cab sees;
 *   · Kyoto (FABRIC.historic) and the quiet stretches do not change, except
 *     the second half of Fushimi → Dōtonbori, which is Osaka.
 *
 * Off, the plan is the second meeting's, lot for lot.
 */
export const FABRIC_TALL = Object.freeze({
  rows: {
    urban: { 1: { inner: 14, outer: 45, floors: [7, 14] }, 2: { inner: 55, outer: 110, floors: [8, 16] } },
    mid: { 1: { inner: 14, outer: 45, floors: [4, 8] }, 2: { inner: 55, outer: 110, floors: [5, 9] } },
  } satisfies Record<'urban' | 'mid', Record<1 | 2, FabricRowBand>>,
  /** The wall flank: storeys, the nearest face (after the yaw's swing) and the most a block's front steps back from it. */
  wall: { floors: [4, 8] as const, inner: 10.5, setback: 0.5 },
  /** The side the outside view starts on (Game.EXT_DEFAULT_YAW: behind-right), in `frameAt`'s convention. */
  cameraSide: 1 as const,
  /**
   * Frontage × this (the integrator's prototype: ×1.3 of plan): a street
   * front reads as a wall of buildings, not a row of boxes. Same die.
   */
  frontScale: 1.3,
  /**
   * A station landmark's base stays in view from the cab in its arrivals:
   * the approach pose (basePoses: 300 u short, the harness's default) and
   * stopped at the marker — the integrator's Kamakura defect, in the 4:3 cab
   * at 300 and in sheet E's "stopped" cell. Every approach eye would wipe
   * the street front across Nagoya's four landmark towers (measured: 221
   * refusals, the near street front from −215 to −34 gone).
   */
  landmarkSight: { arrivals: [300, 0] as const, air: 1, iconReach: 1600, iconCone: 0.9 },
  /**
   * The stretches whose second half is read as Kyoto by ZONE only (D4-2):
   * Fushimi → Dōtonbori, so Dōtonbori's own approach is Osaka and climbs.
   * Every other stretch leaving a Kyoto station stays low end to end, as on
   * the second meeting's plan ("Kioto no cambia").
   */
  historicByZone: ['fushimi-inari'] as readonly string[],
  /**
   * A street front stepped back behind a station (to the neon's outer edge)
   * steps a further 0…`stepBack` with its block's set-back: the blocks of a
   * station front stand at visibly different depths, not on one line.
   */
  stepBack: 3,
  /**
   * The acta's podium (D4-2 §2): 1–2 storeys, 5–8 deep, from 9 u — plus the
   * yaw's air and the block's set-back (the deeper the set-back, the deeper
   * the podium: no die). `gap` is the least air between its back face and
   * its tower's front (no z-fight); `foreground` its cap on the starting
   * frame, below the Enoshima block's quarter.
   */
  podium: { floors: [1, 2] as const, depth: [5, 8] as const, inner: 9, gap: 0.3, foreground: 0.22 },
  /**
   * The station's surroundings, read precisely (with `FabricWorld.neonSpots`):
   * the cab's eye on the centre line `neonEyes` units short of each pylon
   * keeps its line to it (the sign is read on the approach), and the
   * station's own 70 m — platform, CCTV, the old window's lateral band — keeps
   * clear on BOTH sides, `stationAir` past the platform's ends.
   */
  neonEyes: { from: 10, to: 150, step: 10 },
  stationAir: PLATFORM_CLEAR_END + 2,
})

/**
 * The outside view's orbit (Game.ts: EXT_DISTANCE, EXT_FOCUS_Y, the starting
 * `extPitch` and EXT_DEFAULT_YAW; restated because Game is not importable
 * under node — the test pins every number to Game's source). The camera
 * circles the train at 36 u, aimed 2.8 u above the rail: a street front
 * standing between the eye and the train is a roof filling the frame
 * (Sendai, Enoshima and Kobe in the first review). The plan keeps every lot
 * under the eye → train line of the two starting flanks (behind-left and
 * behind-right, ±(π − 0.55)) at the starting pitch and above: a taller block
 * steps back from the fence instead (`orbitFront`), as Japanese street
 * fronts do, and every lot is checked in 3D against the real camera
 * (`orbitBlocks`). Below the starting pitch the eye drops toward the train's
 * height and a block between the two is a block in the way, as on any street
 * — measured and declared, not guaranteed (docs/SISTEMAS-0.2.4.md §10).
 */
export const FABRIC_ORBIT = Object.freeze({
  distance: 36,
  focusY: 2.8,
  pitch: 0.42,
  pitchMax: 0.95,
  /** |yaw| of the starting flanks: −(π − 0.55) is behind-right; its mirror, −0.55, behind-left. */
  flank: 0.55,
  /** Air between a lot and the line of sight, all ways. */
  air: 0.6,
  /** Train positions sampled every this many units along the lot's reach. */
  step: 2,
})

/** Lateral reach of the eye at the starting pitch on a flank: the line rises `rise` per unit of lateral distance until it reaches it. */
function orbitFlank(pitch = FABRIC_ORBIT.pitch) {
  const dist = FABRIC_ORBIT.distance * Math.cos(pitch)
  const lateral = dist * Math.cos(FABRIC_ORBIT.flank)
  return { lateral, rise: (FABRIC_ORBIT.distance * Math.sin(pitch)) / lateral }
}

/**
 * The nearest face offset a street-front block of `height` (above the rail)
 * may stand at so the flank camera's line to the train passes over it:
 * height ≤ focusY + rise · offset − air, or past the eye's lateral reach.
 */
export function orbitFront(height: number): number {
  const { lateral, rise } = orbitFlank()
  const need = (height - FABRIC_ORBIT.focusY + FABRIC_ORBIT.air) / rise
  return Math.min(Math.max(0, need), lateral + FABRIC_ORBIT.air)
}

/** A box in 3D: the plan box plus its vertical extent. */
export interface FabricSolid extends FabricObstacle {
  y0: number
  y1: number
}

/** Does the 3D segment a→b pass through the box (grown by `air`)? Slab test in the box's own frame. */
export function segmentHitsSolid(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, box: FabricSolid, air = 0): boolean {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  const lx = (x: number, z: number) => (x - box.x) * c - (z - box.z) * s
  const lz = (x: number, z: number) => (x - box.x) * s + (z - box.z) * c
  const p0 = [lx(a.x, a.z), a.y, lz(a.x, a.z)]
  const p1 = [lx(b.x, b.z), b.y, lz(b.x, b.z)]
  const lo = [-box.w / 2 - air, box.y0 - air, -box.d / 2 - air]
  const hi = [box.w / 2 + air, box.y1 + air, box.d / 2 + air]
  let t0 = 0
  let t1 = 1
  for (let k = 0; k < 3; k++) {
    const d = p1[k] - p0[k]
    if (Math.abs(d) < 1e-12) {
      if (p0[k] < lo[k] || p0[k] > hi[k]) return false
      continue
    }
    let ta = (lo[k] - p0[k]) / d
    let tb = (hi[k] - p0[k]) / d
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return false
  }
  return true
}

/** The orbit camera exactly as Game.ts places it: train at arc length `s`, the given yaw and pitch. */
export function orbitEye(track: FabricTrack, s: number, yaw: number, pitch: number): { eye: { x: number; y: number; z: number }; focus: { x: number; y: number; z: number } } {
  return orbitFrom(orbitPose(track, s), yaw, pitch)
}

// Both pitches share a track evaluation. The cam and the five car samples
// also meet again every seven steps. Reuse only exact arc lengths.
function orbitPose(track: FabricTrack, s: number) {
  const t = wrap01(s / track.getLength())
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const nl = Math.hypot(f.z, f.x) || 1
  return { p, f, nx: f.z / nl, nz: -f.x / nl }
}

function orbitFrom({ p, f, nx, nz }: ReturnType<typeof orbitPose>, yaw: number, pitch: number) {
  const dist = FABRIC_ORBIT.distance * Math.cos(pitch)
  const focus = { x: p.x, y: p.y + FABRIC_ORBIT.focusY, z: p.z }
  const eye = {
    x: focus.x + nx * Math.cos(yaw) * dist + f.x * Math.sin(yaw) * dist,
    y: focus.y + f.y * Math.sin(yaw) * dist + FABRIC_ORBIT.distance * Math.sin(pitch),
    z: focus.z + nz * Math.cos(yaw) * dist + f.z * Math.sin(yaw) * dist,
  }
  return { eye, focus }
}

/** The starting flanks (behind-right, behind-left) at the starting pitch and at the top of the range. */
export const ORBIT_VIEWS: readonly { yaw: number; pitch: number }[] = Object.freeze(
  [-(Math.PI - FABRIC_ORBIT.flank), -FABRIC_ORBIT.flank].flatMap((yaw) => [FABRIC_ORBIT.pitch, FABRIC_ORBIT.pitchMax].map((pitch) => ({ yaw, pitch }))),
)

/**
 * The tall front checks the STARTING view only (D4-2): yaw −(π − 0.55) at the
 * starting pitch and at the top of the range. Its mirror (−0.55) is measured
 * and declared, as the pitches under 0.42 already were.
 */
export const ORBIT_VIEWS_START: readonly { yaw: number; pitch: number }[] = Object.freeze(
  [FABRIC_ORBIT.pitch, FABRIC_ORBIT.pitchMax].map((pitch) => ({ yaw: -(Math.PI - FABRIC_ORBIT.flank), pitch })),
)

/**
 * The whole train, not only the point the orbit aims at (D4-2: "the train is
 * seen whole"). TrainConsist: three cars of 18.4 with 0.6 gaps, centred on
 * the train's position (CAR_OFFSETS), sides at ±2.15, floor 1.2, roof 4.35;
 * points along the near side from the bogies to the roof. Pinned by the test.
 */
export const ORBIT_TRAIN = Object.freeze({
  alongs: [-28, -14, 0, 14, 28],
  halfW: 2.15,
  heights: [0.6, 4.35],
})

/**
 * The frame of the starting view (D4-2, the integrator's Enoshima defect: a
 * street-front block beside the orbit camera filled a quarter of the frame).
 * Game's lens (framing.fovY 68) at the widest window the game is played in
 * (844×390) and at 4:3. A box standing between the eye and the train may
 * cover at most `foreground` of that frame, in any train position. Measured
 * (orbitForegroundShare, 20 u frontage): the second meeting's plan reached
 * 40 % (Enoshima's block, ~25 % in its pose); a 1–2 storey podium at the
 * fence 14–21 %; a tall block at 30 u — beside the eye, a sliver at the
 * frame's edge — 3.9 %; at 34 u 1.25 %; at 40 u nothing.
 */
export const ORBIT_FRAME = Object.freeze({
  fovY: 68,
  aspects: [844 / 390, 4 / 3],
  near: 0.1,
  foreground: 0.05,
})

/** Does the box hide any point of the train's near side from the orbit camera, for any train position along its reach, in any of `views`? */
export function orbitBlocksTrain(track: FabricTrack, sCenter: number, box: FabricSolid, views: readonly { yaw: number; pitch: number }[] = ORBIT_VIEWS_START): boolean {
  const reach = FABRIC_ORBIT.distance + Math.hypot(box.w, box.d) / 2 + FABRIC_ORBIT.step + 30
  const frames = new Map<number, ReturnType<typeof orbitPose>>()
  const at = (arc: number) => {
    let pose = frames.get(arc)
    if (!pose) {
      pose = orbitPose(track, arc)
      frames.set(arc, pose)
    }
    return pose
  }
  const co = Math.cos(box.yaw), sn = Math.sin(box.yaw)
  const w = box.w / 2 + FABRIC_ORBIT.air, d = box.d / 2 + FABRIC_ORBIT.air
  const sideMask = (x: number, z: number) => {
    const u = (x - box.x) * co - (z - box.z) * sn
    const v = (x - box.x) * sn + (z - box.z) * co
    return (u < -w ? 1 : u > w ? 2 : 0) | (v < -d ? 4 : v > d ? 8 : 0)
  }
  for (let s = sCenter - reach; s <= sCenter + reach; s += FABRIC_ORBIT.step) {
    const pose = at(s)
    for (const v of views) {
      const { eye } = orbitFrom(pose, v.yaw, v.pitch)
      const eyeMask = sideMask(eye.x, eye.z)
      const near = Math.cos(v.yaw) < 0 ? ORBIT_TRAIN.halfW : -ORBIT_TRAIN.halfW
      for (const a of ORBIT_TRAIN.alongs) {
        const { p, nx, nz } = at(s + a)
        const x = p.x - nx * near, z = p.z - nz * near
        // Both endpoints outside the same vertical slab: neither the roof
        // nor the skirt can be hidden behind this face of the building.
        if (eyeMask & sideMask(x, z)) continue
        for (const h of ORBIT_TRAIN.heights) {
          if (segmentHitsSolid(eye, { x, y: p.y + h, z }, box, FABRIC_ORBIT.air)) return true
        }
      }
    }
  }
  return false
}

/**
 * The largest share of the starting view's frame the box covers while it
 * stands nearer to the eye than the train (0 when it never does), over every
 * train position along its reach, both views and both aspects. Exact for a
 * box: the projection of a convex solid clipped by the near plane is the hull
 * of its projected vertices, clipped to the screen.
 */
export function orbitForegroundShare(track: FabricTrack, sCenter: number, box: FabricSolid, views: readonly { yaw: number; pitch: number }[] = ORBIT_VIEWS_START): number {
  const reach = FABRIC_ORBIT.distance + Math.hypot(box.w, box.d) / 2 + FABRIC_ORBIT.step + 40
  const corners = boxCorners(box.x, box.z, box.w, box.d, box.yaw)
  const pts: [number, number, number][] = []
  for (const y of [box.y0, box.y1]) for (const [x, z] of corners) pts.push([x, y, z])
  // The 12 edges of the box, by corner index.
  const edges: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]
  const tanY = Math.tan((ORBIT_FRAME.fovY * Math.PI) / 360)
  // Reuse projection buffers for the whole sweep. A clipping plane adds
  // at most one vertex per edge.
  const cam = pts.map(() => [0, 0, 0] as [number, number, number])
  const front: [number, number, number][] = []
  const ndc: [number, number][] = []
  let worst = 0
  for (let s = sCenter - reach; s <= sCenter + reach; s += FABRIC_ORBIT.step) {
    const pose = orbitPose(track, s)
    const nx = -pose.nx, nz = -pose.nz
    for (const v of views) {
      const { eye, focus } = orbitFrom(pose, v.yaw, v.pitch)
      // Only a corner on the eye's side and a corner nearer than the train
      // can make this foreground. Test the four footprints before projecting.
      const eyeSide = Math.sign((eye.x - focus.x) * nx + (eye.z - focus.z) * nz)
      const hl = Math.hypot(focus.x - eye.x, focus.z - eye.z) || 1
      const hx = (focus.x - eye.x) / hl, hz = (focus.z - eye.z) / hl
      let same = false, close = false
      for (const [x, z] of corners) {
        if (Math.sign((x - focus.x) * nx + (z - focus.z) * nz) === eyeSide) same = true
        if ((x - eye.x) * hx + (z - eye.z) * hz < hl) close = true
      }
      if (!same || !close) continue
      let fx = focus.x - eye.x
      let fy = focus.y - eye.y
      let fz = focus.z - eye.z
      const fl = Math.hypot(fx, fy, fz)
      fx /= fl
      fy /= fl
      fz /= fl
      // right = forward × up, up' = right × forward (three's lookAt).
      let rx = -fz
      let rz = fx
      const rl = Math.hypot(rx, rz) || 1
      rx /= rl
      rz /= rl
      const ux = -rz * fy
      const uy = rz * fx - rx * fz
      const uz = rx * fy
      front.length = 0
      for (let i = 0; i < pts.length; i++) {
        const dx = pts[i][0] - eye.x
        const dy = pts[i][1] - eye.y
        const dz = pts[i][2] - eye.z
        const c = cam[i]
        c[0] = dx * rx + dz * rz
        c[1] = dx * ux + dy * uy + dz * uz
        c[2] = dx * fx + dy * fy + dz * fz
        if (c[2] > ORBIT_FRAME.near) front.push(c)
      }
      if (!front.length) continue
      if (front.length < cam.length) {
        for (const [i, j] of edges) {
          const a = cam[i]
          const b = cam[j]
          if (a[2] > ORBIT_FRAME.near !== b[2] > ORBIT_FRAME.near) {
            const k = (ORBIT_FRAME.near - a[2]) / (b[2] - a[2])
            front.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, ORBIT_FRAME.near])
          }
        }
      }
      for (const aspect of ORBIT_FRAME.aspects) {
        const tanX = tanY * aspect
        let minX = 1, minY = 1, maxX = -1, maxY = -1
        ndc.length = front.length
        for (let i = 0; i < front.length; i++) {
          const c = front[i]
          const q = ndc[i] ??= [0, 0]
          q[0] = c[0] / c[2] / tanX
          q[1] = c[1] / c[2] / tanY
          minX = Math.min(minX, q[0])
          minY = Math.min(minY, q[1])
          maxX = Math.max(maxX, q[0])
          maxY = Math.max(maxY, q[1])
        }
        // The clipped axis-aligned rectangle bounds the clipped hull.
        // Leave a margin for roundoff on almost edge-on projections.
        if (maxX < minX || maxY < minY || (maxX - minX) * (maxY - minY) + 1e-10 < 4 * worst) continue
        worst = Math.max(worst, polygonArea(clipToSquare(convexHull(ndc))) / 4)
      }
    }
  }
  return worst
}

function convexHull(points: [number, number][]): [number, number][] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop()
    lower.push(q)
  }
  const upper: [number, number][] = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop()
    upper.push(q)
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1))
}

/** Sutherland–Hodgman against the NDC square [−1, 1]². */
function clipToSquare(poly: [number, number][]): [number, number][] {
  let out = poly
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    if (!out.length) break
    const input = out
    out = []
    const inside = (q: [number, number]) => q[axis] * sign <= 1
    for (let i = 0; i < input.length; i++) {
      const a = input[i]
      const b = input[(i + 1) % input.length]
      const ia = inside(a)
      const ib = inside(b)
      if (ia) out.push(a)
      if (ia !== ib) {
        const k = (sign - a[axis]) / (b[axis] - a[axis])
        out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k])
      }
    }
  }
  return out
}

function polygonArea(poly: [number, number][]): number {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]
    const [x1, y1] = poly[(i + 1) % poly.length]
    a += x0 * y1 - x1 * y0
  }
  return Math.abs(a) / 2
}

/** Does the box stand between the orbit camera and the train for any train position along its reach, in any of `views`? */
export function orbitBlocks(track: FabricTrack, sCenter: number, box: FabricSolid, views: readonly { yaw: number; pitch: number }[] = ORBIT_VIEWS): boolean {
  const reach = FABRIC_ORBIT.distance + Math.hypot(box.w, box.d) / 2 + FABRIC_ORBIT.step
  for (let s = sCenter - reach; s <= sCenter + reach; s += FABRIC_ORBIT.step) {
    for (const v of views) {
      const { eye, focus } = orbitEye(track, s, v.yaw, v.pitch)
      if (segmentHitsSolid(eye, focus, box, FABRIC_ORBIT.air)) return true
    }
  }
  return false
}

// ── The utility line behind the platforms ───────────────────────────────────

/**
 * Where the utility line leaves its street at −9 (poleLayout.utilityPoles:
 * behind a left-door platform, around a shell) it walks out, 1.5 u a step,
 * until its shaft, arms and wires stand on free ground — asking Scenery's
 * occupancy, which counts the fabric's blocks as standing (they are built
 * first). So the fabric leaves it room to stand: from the pole before each
 * displaced run to the pole after it, on the run's side, a strip out to
 * `POLE_STRIP_STEPS` candidates plus the crossarm and air — and the whole
 * reach of the walk where a house slot shares the stretch (a house sends the
 * pole past its yard). The street front steps back behind the strip, as it
 * does behind the station neon. The run is the layout's own (pure).
 */
export const POLE_STRIP_STEPS = 8
export interface PoleKeepOut {
  s0: number
  s1: number
  side: -1 | 1
  /** Lateral reach, from the centreline out. */
  out: number
  /**
   * A housed foot: the reach peaks at `peakOut` there and falls linearly to
   * `out` at s0 and s1 (its two wires, straight to the poles either side).
   */
  peakS?: number
  peakOut?: number
}

/** The lateral a lot spanning arc sA…sB must keep clear of on the keep-out's side (0 = untouched). */
export function poleReach(po: PoleKeepOut, sA: number, sB: number, L: number): number {
  // Arc from s0, in (−L/2, L/2]: the keep-out is [0, span] in it.
  const rel = (s: number) => {
    let d = (((s - po.s0) % L) + L) % L
    if (d > L / 2) d -= L
    return d
  }
  const span = po.s1 - po.s0
  const a = rel(sA)
  const b = a + (sB - sA)
  if (!(b > 0 && a < span)) return 0
  if (po.peakS === undefined || po.peakOut === undefined) return po.out
  const p = rel(po.peakS)
  // The lot's nearest arc to the peak, and the reach there.
  const near = p < a ? a : p > b ? b : p
  const half = near <= p ? p : span - p
  const k = Math.min(1, Math.abs(near - p) / Math.max(1, half))
  return po.peakOut - (po.peakOut - po.out) * k
}

export function poleKeepOuts(track: FabricTrack, poles: readonly Pick<PolePlacement, 't' | 'offset' | 'relocated'>[], houses: readonly HouseKeepOut[] = houseSlotKeepOuts(track)): PoleKeepOut[] {
  const L = track.getLength()
  const n = poles.length
  const out: PoleKeepOut[] = []
  for (let i = 0; i < n; i++) {
    if (!poles[i].relocated || poles[(i - 1 + n) % n].relocated) continue
    let far = 0
    let side: -1 | 1 = poles[i].offset < 0 ? -1 : 1
    const housedFeet: number[] = []
    let k = i
    for (let c = 0; c < n && poles[k % n].relocated; c++, k++) {
      const pole = poles[k % n]
      far = Math.max(far, Math.abs(pole.offset))
      side = pole.offset < 0 ? -1 : 1
      // A house slot at this foot (its reach along, plus the crossarm) sends the pole past its yard.
      const foot = pole.t * L
      if (houses.some((h) => h.side === side && Math.abs(((((h.s - foot) % L) + L * 1.5) % L) - L / 2) < HOUSE_ROWS.along + UTILITY_POLES.armReach + 1)) housedFeet.push(k % n)
    }
    const before = poles[(i - 1 + n) % n].t * L
    let after = poles[k % n].t * L
    if (after < before) after += L
    const reach = (steps: number) => far + steps * UTILITY_POLES.dodgeStep + UTILITY_POLES.armReach + 1.5
    out.push({ s0: before, s1: after, side, out: reach(POLE_STRIP_STEPS) })
    // …and the whole walk around a housed foot, peaking at the foot and
    // falling along its two wires to the poles either side.
    for (const j of housedFeet) {
      const a = poles[(j - 1 + n) % n].t * L
      let b = poles[(j + 1) % n].t * L
      if (b < a) b += L
      let peak = poles[j].t * L
      if (peak < a) peak += L
      out.push({ s0: a, s1: b, side, out: reach(POLE_STRIP_STEPS), peakS: peak, peakOut: reach(UTILITY_POLES.dodgeSteps) })
    }
  }
  return out
}

/** The two sightline reaches (Diego, Haruto, Yui): what the driver must see, and from how far. */
export const FABRIC_SIGHT = Object.freeze({
  station: 300,
  crossing: 260,
  portal: 150,
  board: 300,
  hecto: 300,
  /** Eye positions every this many units along the approach. */
  step: 10,
  /** Air around a lot that a sightline may not enter. */
  air: 1,
})

// ── Inputs ──────────────────────────────────────────────────────────────────

/** What the plan needs from a Track — structural, so the test hands in the real one and this file stays free of three. */
export interface FabricTrack {
  getLength(): number
  pointAt(t: number): { x: number; y: number; z: number }
  tangentAt(t: number): { x: number; y: number; z: number }
  markerFor(stationIndex: number): { tFraction: number }
  trenchDepthAt(t: number): number
}

/** A box in plan: centre, size along its local x and z, and `rotation.y`. */
export interface FabricObstacle {
  x: number
  z: number
  /** Extent along local x. */
  w: number
  /** Extent along local z. */
  d: number
  yaw: number
}

/** What the plan needs from the world that only the builders know. */
export interface FabricWorld {
  /** Station shells (stationShells.ts): the prop rule. */
  shells?: { propBlocked(x: number, z: number, radius: number): boolean }
  /** The mountain road's centreline samples (Track.mountainRoadPath). */
  road?: readonly { x: number; z: number }[]
  /** The towers City built (their real, turned footprints). */
  towers?: readonly FabricObstacle[]
  /** Landmark props, as world-aligned boxes. */
  landmarks?: readonly FabricObstacle[]
  /** t of the level crossing (Scenery.levelCrossingT). */
  crossingT: number
  /** Loop fractions of the coast (Scenery.COAST_SPAN): no block on its sea side. */
  coast: { from: number; to: number }
  /** Ground height a box at world (x, z), `lateral` off a track point of height `trackY`, stands on. */
  groundAt(trackY: number, lateral: number, x: number, z: number): number
  /** The utility line as poleLayout lays it (Scenery plants it after the fabric): its displaced runs are kept clear. */
  poles?: readonly Pick<PolePlacement, 't' | 'offset' | 'relocated'>[]
  /** The tall street front (D4-2, `GFX.fabricTall`). Absent or false: the second meeting's plan, exactly. */
  tall?: boolean
  /**
   * Where Scenery's station neon pylons stand (`fabricNeonSpots`: the
   * signage stream's own dice, replayed). Given, the tall front keeps clear
   * of each pylon and of the cab's line to it, and of the station's 70 m,
   * instead of the neon's whole window; absent, the window holds.
   */
  neonSpots?: readonly { x: number; z: number }[]
}

// ── Small geometry ──────────────────────────────────────────────────────────

/** Separating-axis test of two turned rectangles, each grown by `air`. */
export function obstaclesOverlap(a: FabricObstacle, b: FabricObstacle, air = 0): boolean {
  const axes: [number, number][] = []
  for (const o of [a, b]) {
    const c = Math.cos(o.yaw)
    const s = Math.sin(o.yaw)
    axes.push([c, -s], [s, c])
  }
  const ca = boxCorners(a.x, a.z, a.w + 2 * air, a.d + 2 * air, a.yaw)
  const cb = boxCorners(b.x, b.z, b.w, b.d, b.yaw)
  for (const [ax, az] of axes) {
    let minA = Infinity
    let maxA = -Infinity
    let minB = Infinity
    let maxB = -Infinity
    for (const [x, z] of ca) {
      const p = x * ax + z * az
      minA = Math.min(minA, p)
      maxA = Math.max(maxA, p)
    }
    for (const [x, z] of cb) {
      const p = x * ax + z * az
      minB = Math.min(minB, p)
      maxB = Math.max(maxB, p)
    }
    if (maxA < minB || maxB < minA) return false
  }
  return true
}

// A small monument needs a clear apron whichever side faces the approach.
// Preserve the full oriented footprint for long halls and their platforms.
function blocksLandmark(box: FabricObstacle, landmark: FabricObstacle): boolean {
  if (obstaclesOverlap(box, landmark, FABRIC.obstacleAir)) return true
  const { x, z, w, d } = landmark
  if (!GFX.places || Math.max(w, d) > 1.5 * Math.min(w, d)) return false
  return segmentHitsBox(x, z, x, z, box, Math.hypot(w, d) / 2 + FABRIC.obstacleAir)
}

/** Does the plan segment a→b pass through the box (grown by `air`)? Slab test in the box's own frame. */
export function segmentHitsBox(ax: number, az: number, bx: number, bz: number, box: FabricObstacle, air = 0): boolean {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  // World → local: the inverse of boxCorners' turn.
  const toLocal = (x: number, z: number): [number, number] => {
    const dx = x - box.x
    const dz = z - box.z
    return [dx * c - dz * s, dx * s + dz * c]
  }
  const [x0, z0] = toLocal(ax, az)
  const [x1, z1] = toLocal(bx, bz)
  const hx = box.w / 2 + air
  const hz = box.d / 2 + air
  let t0 = 0
  let t1 = 1
  for (const [p, d, h] of [[x0, x1 - x0, hx], [z0, z1 - z0, hz]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (p < -h || p > h) return false
      continue
    }
    let ta = (-h - p) / d
    let tb = (h - p) / d
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return false
  }
  return true
}

/** A lot as the box it is. */
export function lotBox(lot: Pick<FabricLot, 'x' | 'z' | 'depth' | 'width' | 'yaw'>): FabricObstacle {
  return { x: lot.x, z: lot.z, w: lot.depth, d: lot.width, yaw: lot.yaw }
}

// ── The ring's structure ────────────────────────────────────────────────────

const N = STATIONS.length
const wrap01 = (t: number) => ((t % 1) + 1) % 1

/** The stretch (departing station) a loop fraction falls in. */
export function segmentAt(track: FabricTrack, t: number): number {
  const tt = wrap01(t)
  for (let s = N - 1; s >= 0; s--) if (tt >= track.markerFor(s).tFraction) return s
  return N - 1
}

/** The station zone (midpoint to midpoint between markers) a loop fraction falls in. */
export function zoneAt(track: FabricTrack, t: number): number {
  const tt = wrap01(t)
  let best = 0
  let bestD = Infinity
  for (let s = 0; s < N; s++) {
    let d = Math.abs(tt - track.markerFor(s).tFraction)
    d = Math.min(d, 1 - d)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

const ART_STATIONS = new Set<number>([...ART021_STATIONS, ...ART023_STATIONS])
const YOKOHAMA = STATIONS.findIndex((s) => s.id === 'yokohama')
/** Yokohama→Susukino from this fraction on is ArtPass021's urban edge (corridorLayout.AUTHORED_FENCE_GAPS starts at 0.26). */
const AUTHORED_EDGE_FROM = 0.25

/** Is this fraction of the ring authored ground the fabric must not touch (art021, art023 and the Yokohama edge)? */
export function onArtGround(track: FabricTrack, t: number): boolean {
  if (ART_STATIONS.has(zoneAt(track, t))) return true
  const seg = segmentAt(track, t)
  if (ART_STATIONS.has(seg)) return true
  if (seg === YOKOHAMA) {
    const a = track.markerFor(seg).tFraction
    const b = track.markerFor((seg + 1) % N).tFraction
    const span = wrap01(b - a) || 1
    if (wrap01(t - a) / span >= AUTHORED_EDGE_FROM) return true
  }
  return false
}

const HISTORIC = new Set(FABRIC.historic.ids.map((id) => STATIONS.findIndex((s) => s.id === id)).filter((i) => i >= 0))

/** The row band a lot at `t` gets, or null where the fabric does not grow (quiet tier). */
export function rowBand(track: FabricTrack, t: number, row: 1 | 2, tall = false): (FabricRowBand & { tier: 'urban' | 'mid'; historic: boolean }) | null {
  const seg = segmentAt(track, t)
  const tier: ZoneTier = STATIONS[seg].theme.tier
  if (tier === 'quiet') return null
  const band = (tall ? FABRIC_TALL.rows : FABRIC.rows)[tier][row]
  // Kyoto is its stations' zones. The second meeting also held low the whole
  // stretch departing a Kyoto station — which made Dōtonbori's own approach
  // (the second half of Fushimi → Dōtonbori, Osaka) a Kyoto street; on that
  // one stretch the tall front reads the zone alone (D4-2: "Dōtonbori se lee
  // como un cañón"), everywhere else Kyoto stays as it was.
  const byZone = tall && FABRIC_TALL.historicByZone.includes(STATIONS[seg].id)
  const historic = byZone ? HISTORIC.has(zoneAt(track, t)) : HISTORIC.has(seg) || HISTORIC.has(zoneAt(track, t))
  // Kyoto's low row 1 is 2–4 whatever the tier (Haruto); row 2 never above its tier's own cap.
  const h = FABRIC.historic.floors[row]
  const floors: readonly [number, number] = historic ? (row === 1 ? [h[0], h[1]] : [h[0], Math.min(h[1], band.floors[1])]) : band.floors
  return { ...band, floors, tier, historic }
}

// ── Pools ───────────────────────────────────────────────────────────────────

/**
 * Which pool — and so which district material — a station zone's lots go
 * in. Measured (`__table()`, 66 poses), one pool per zone put up to 13 zones
 * inside the frustum at once (the far plane is 9.000 u — the whole ring — so
 * a zone's sphere culls only by direction; Nagoya's platform camera looks
 * down a ring of 300–700 u zones): +13 draws against a cap of +3 at noon and
 * +2 at night. Merged, as the acta orders before touching the cap, into two:
 * the warm, colourful run from Fukuoka to Dōtonbori (downtown and youth: the
 * youth facade) and the cool one, Sendai and Otaru round to Yokohama
 * (business and bay: the business facade). Zones outside both have no lots
 * (quiet, art021/023).
 */
// Classify every new stop from its district. Karuizawa keeps the warm
// front of the adjacent entertainment quarter, as in the original plan.
const warmZone = STATIONS.map(s => s.theme.tier === 'urban' || s.id === 'karuizawa')
const zonesFor = (warm: boolean) => warmZone.flatMap((on, i) => on === warm ? [i] : [])
export const FABRIC_POOLS = Object.freeze([
  { name: 'warm', district: 'youth', zones: zonesFor(true) },
  { name: 'cool', district: 'business', zones: zonesFor(false) },
] as const)

/** The pool a zone's lots are built in. */
export function poolOfZone(zone: number): (typeof FABRIC_POOLS)[number] {
  return FABRIC_POOLS.find((p) => (p.zones as readonly number[]).includes(zone)) ?? FABRIC_POOLS[1]
}

/**
 * Whether a LOUD facade material (KANBAN_NIGHT_BOOST) can stand behind an
 * approach board at loop fraction `t` — what decides if the facade shader has
 * to know the board (facadeShader.setFacadeBoards, KANBAN_APPROACH_BOX).
 *
 * A building is loud by the MATERIAL it wears, and three things hand that
 * out, none of them by the board's own station: City's towers wear the
 * district of the stretch's DEPARTING station (segmentAt), the fabric's lots
 * wear their POOL's (zone 13 is green Karuizawa, and its lots are built in
 * the warm pool on the youth facade), and the authored blocks their zone's.
 * The first version asked only for the zone of the nearest marker and left
 * three boards unknown to the shader with loud buildings behind them —
 * Karuizawa's, Sendai's and Otaru's 100 (found by the review, with the real
 * track). Asked at the board and at the far end of its box: a board near a
 * boundary has the next stretch behind it. One board too many costs a loop
 * iteration; one too few is a shop sign behind a board.
 */
export function loudBehindBoard(track: FabricTrack, t: number, familiesOn = true): boolean {
  const loud = (district: string) => kanbanNightMultiplier(district, familiesOn) > 1
  const reach = KANBAN_APPROACH_BOX.ahead / track.getLength()
  for (const tt of [t, t + reach]) {
    const zone = zoneAt(track, tt)
    if (loud(STATIONS[zone].theme.district) || loud(poolOfZone(zone).district)) return true
    if (loud(STATIONS[segmentAt(track, tt)].theme.district)) return true
  }
  return false
}

// ── Scenery's house rows, as the bound of their own formula ──────────────────

/**
 * Scenery.buildHouseRows, restated as a keep-out (the test pins the formula
 * to Scenery's source). Each stretch deals `HOUSES_PER_TIER` slots at
 * fraction 0.18 + 0.72·(k + ½)/n, on alternating sides (k even = the
 * driver's right), 16.5…32.5 out; a house with its yard, wing and the yaw
 * slack reaches at most 11.6 u from its centre (hypot(8.6 + 0.7, 6.2 + 0.7):
 * w, d ≤ 8.5; the L wing 8.6; the front yard 6.2; HOUSE_YAW_SLACK 0.7;
 * Scenery's own `houseReach`). The slots are deterministic — only the offset and size are rolled,
 * and those are bounded here — so this is the rows' footprint over EVERY
 * seed, not a reading of the built world (the same contract as
 * tracksideClearance.AUTHORED_ROWS). The renderer sizes its arrays from this
 * same quota so even the last district always has room.
 */
export const HOUSE_ROWS = Object.freeze({
  // 468 slots across 47 stops, evenly split by flank. The earlier, shorter
  // ring drew up to 470 houses. A sparse rural lot leaves trees in view.
  perTier: { quiet: 18, mid: 6, urban: 0 } as Record<ZoneTier, number>,
  from: 0.18,
  span: 0.72,
  /** Centre offset range plus the farthest reach of a house and its yard, plus air. */
  reach: 11.6,
  near: 16.5 - 11.6 - 1,
  far: 32.5 + 11.6 + 2,
  /** Along the track, either way from the slot's centre (reach 11.6 + air). */
  along: 13,
})

export interface HouseKeepOut {
  s: number
  side: -1 | 1
}

export function houseSlotKeepOuts(track: FabricTrack): HouseKeepOut[] {
  const L = track.getLength()
  const out: HouseKeepOut[] = []
  for (let s = 0; s < N; s++) {
    const n = HOUSE_ROWS.perTier[STATIONS[s].theme.tier]
    if (n <= 0) continue
    const a = track.markerFor(s).tFraction
    const b = track.markerFor((s + 1) % N).tFraction
    const span = ((b - a + 1) % 1) || 0.02
    for (let k = 0; k < n; k++) {
      const t = a + span * (HOUSE_ROWS.from + HOUSE_ROWS.span * ((k + 0.5) / n))
      out.push({ s: wrap01(t) * L, side: k % 2 === 0 ? 1 : -1 })
    }
  }
  return out
}

// ── Sightlines ──────────────────────────────────────────────────────────────

/** One thing the driver must see, from `reach` units before it: eye on the track centreline, target where it stands. */
export interface SightTarget {
  kind: 'station' | 'crossing' | 'portal' | 'board' | 'hecto'
  /** Arc length of the target along the track. */
  s: number
  /** Signed lateral offsets of the target's points (the driver's right positive). */
  laterals: readonly number[]
  /** Arc-length offsets of the target's points from `s` (a platform is 70 long). */
  alongs: readonly number[]
  reach: number
  label: string
}

/** A sightline in plan, with the stretch of arc length it spans (for bucketing). */
export interface SightLine {
  ax: number
  az: number
  bx: number
  bz: number
  s0: number
  s1: number
  label: string
}

/** Where the tunnel's covered bore begins (depth 0.3, Track.TUNNEL_COVER_DEPTH) on the way in, by scan. */
function portalS(track: FabricTrack): number[] {
  const L = track.getLength()
  const out: number[] = []
  let prev = track.trenchDepthAt(0)
  for (let s = 1; s < L; s += 1) {
    const d = track.trenchDepthAt(s / L)
    if (prev < 0.3 && d >= 0.3) out.push(s)
    prev = d
  }
  return out
}

/**
 * Everything the fabric must leave in view (D2-2 votes: Diego, Haruto, Yui):
 * each station's platform (both ends, the middle and the name board), each
 * level crossing, each tunnel portal, every approach board (the 500/250/100
 * boards of Scenery.buildApproachBoards, same placement rule) and every
 * hectometre post.
 */
export function fabricSightTargets(track: FabricTrack, crossingT: number): SightTarget[] {
  const L = track.getLength()
  const out: SightTarget[] = []
  for (let i = 0; i < N; i++) {
    const s = track.markerFor(i).tFraction * L
    const side = STATIONS[i].doorSide === 'left' ? -1 : 1
    out.push({
      kind: 'station',
      s,
      laterals: [side * PLATFORM_GEOM.inner, side * PLATFORM_GEOM.outer],
      alongs: [-PLATFORM_GEOM.len / 2, 0, 10, PLATFORM_GEOM.len / 2],
      reach: FABRIC_SIGHT.station,
      label: `station:${STATIONS[i].id}`,
    })
  }
  out.push({ kind: 'crossing', s: crossingT * L, laterals: [-5, 5], alongs: [0], reach: FABRIC_SIGHT.crossing, label: 'crossing' })
  for (const s of portalS(track)) out.push({ kind: 'portal', s, laterals: [-4, 4], alongs: [0], reach: FABRIC_SIGHT.portal, label: `portal@${Math.round(s)}` })
  // Approach boards: Scenery.buildApproachBoards' own rule.
  for (let i = 0; i < N; i++) {
    const marker = track.markerFor(i).tFraction
    const prev = track.markerFor((i - 1 + N) % N).tFraction
    const gap = wrap01(marker - prev) * L
    for (const d of [500, 250, 100]) {
      if (d > gap - 70) continue
      let t = marker - d / L
      if (Math.abs(wrap01(t - crossingT + 0.5) - 0.5) * L < 14) t -= 18 / L
      if (track.trenchDepthAt(t) > 0.5) continue
      out.push({ kind: 'board', s: wrap01(t) * L, laterals: [-7.5], alongs: [0], reach: FABRIC_SIGHT.board, label: `board:${STATIONS[i].id}:${d}` })
    }
  }
  for (let k = 1; k * 100 < L - 1; k++) out.push({ kind: 'hecto', s: k * 100, laterals: [-5.98], alongs: [0], reach: FABRIC_SIGHT.hecto, label: `hecto:${k}` })
  return out
}

/** World XZ of the point `lateral` off the track at arc length `s`. */
function worldAt(track: FabricTrack, s: number, lateral: number): { x: number; z: number; y: number } {
  const L = track.getLength()
  const t = wrap01(s / L)
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const fn = Math.hypot(f.x, f.z) || 1
  return { x: p.x + (-f.z / fn) * lateral, z: p.z + (f.x / fn) * lateral, y: p.y }
}

/** Every eye → target segment of every target, an eye every `FABRIC_SIGHT.step` units of the approach. */
export function fabricSightLines(track: FabricTrack, targets: readonly SightTarget[]): SightLine[] {
  const out: SightLine[] = []
  for (const tg of targets) {
    for (let d = FABRIC_SIGHT.step; d <= tg.reach; d += FABRIC_SIGHT.step) {
      const eyeS = tg.s - d
      const eye = worldAt(track, eyeS, 0)
      for (const along of tg.alongs) {
        // A point of the target the eye has already passed is not a sightline.
        if (along <= -d) continue
        for (const lat of tg.laterals) {
          const p = worldAt(track, tg.s + along, lat)
          out.push({ ax: eye.x, az: eye.z, bx: p.x, bz: p.z, s0: eyeS, s1: tg.s + along, label: tg.label })
        }
      }
    }
  }
  return out
}

/** Sightlines bucketed by arc length, so a lot only meets the ones that pass near it. */
class SightIndex {
  private readonly buckets = new Map<number, SightLine[]>()
  private readonly size = 50
  private readonly L: number
  constructor(lines: readonly SightLine[], L: number) {
    this.L = L
    for (const line of lines) {
      for (let s = Math.floor(line.s0 / this.size); s <= Math.floor(line.s1 / this.size); s++) {
        const key = ((s % this.bucketCount()) + this.bucketCount()) % this.bucketCount()
        let list = this.buckets.get(key)
        if (!list) this.buckets.set(key, (list = []))
        list.push(line)
      }
    }
  }
  private bucketCount() {
    return Math.ceil(this.L / this.size)
  }
  /** The first sightline the box blocks, among those spanning arc length s0…s1 (± one bucket). */
  blocked(box: FabricObstacle, s0: number, s1: number): SightLine | null {
    const n = this.bucketCount()
    for (let s = Math.floor(s0 / this.size) - 1; s <= Math.floor(s1 / this.size) + 1; s++) {
      const list = this.buckets.get(((s % n) + n) % n)
      if (!list) continue
      for (const line of list) if (segmentHitsBox(line.ax, line.az, line.bx, line.bz, box, FABRIC_SIGHT.air)) return line
    }
    return null
  }
}

// ── The plan ────────────────────────────────────────────────────────────────

/** Why a candidate lot was not built, counted (dev report and tests). */
export type FabricRefusal =
  | 'art'
  | 'tier'
  | 'seaward'
  | 'platform'
  | 'neon'
  | 'house'
  | 'trench'
  | 'crossing'
  | 'road'
  | 'shell'
  | 'tower'
  | 'landmark'
  | 'ground'
  | 'sight'
  | 'pole'
  | 'orbit'
  | 'foreground'
  | 'landmarkSight'
  | 'station'
  | 'cap'

export interface FabricPlan {
  lots: FabricLot[]
  refused: Record<FabricRefusal, number>
  /** The tall front's podiums that could not stand, by reason (absent on the second meeting's plan). */
  podiumRefused?: Record<FabricRefusal, number>
  /** The tall front's night die per lot, by index, 0…1 (absent on the second meeting's plan: every lot at its table's energy). */
  night?: readonly number[]
}

/** A box the builder draws: a lot, or a lot's podium (which wears its lot's colour). */
export interface FabricBox {
  lot: FabricLot
  /** The lot's podium (D4-2), not the lot itself. */
  podium: boolean
  x: number
  z: number
  width: number
  depth: number
  yaw: number
  height: number
  groundY: number
}

/**
 * Every box of a plan, in plan order: each lot, then its podium where it
 * has one (D4-2). The podium stands on the lowest ground of its own
 * footprint, asked as the layout asked it.
 */
export function fabricBoxes(lots: readonly FabricLot[], track: FabricTrack, groundAt: FabricWorld['groundAt']): FabricBox[] {
  const out: FabricBox[] = []
  for (const lot of lots) {
    out.push({ lot, podium: false, x: lot.x, z: lot.z, width: lot.width, depth: lot.depth, yaw: lot.yaw, height: lot.height, groundY: lot.groundY })
    const pb = fabricPodiumBox(lot)
    if (!pb) continue
    const g = podiumGround(track, lot, { x: pb.x, z: pb.z, w: pb.depth, d: pb.width, yaw: pb.yaw }, groundAt)
    out.push({ lot, podium: true, ...pb, height: lot.podium!.floors * FLOOR_H, groundY: g.min })
  }
  return out
}

/**
 * The street front's balconies (design meeting 5, D5-2): one box per
 * residential lot of row 1, standing out BALCONY_DEPTH from the face that
 * looks at the line, from the second storey to just under the roof, along
 * BALCONY_SPAN of the frontage. The builder draws it in the lot's own pool,
 * with the lot's geometry and colour (green moved by BALCONY_MARK, the
 * shader's marker).
 *
 * Which lots: the street front (row 1), two storeys of flats or more, no podium in
 * front (it would cut through it), not on a historic street, the face at
 * least BALCONY_MIN_FACE + the depth from the centre line (no pole, no wall
 * flank, no sight line of the driver's: the lines are checked too), and a
 * fixed hash of the lot's index under BALCONY_SHARE — no die of any stream
 * is drawn, so nothing else of the world moves.
 */
export interface FabricBalcony {
  lot: FabricLot
  x: number
  z: number
  yaw: number
  /** Across the face (local x), along it (local z), and the box's height. */
  depth: number
  width: number
  height: number
  /** Bottom of the box (world y). */
  y0: number
}

/** The lot's fixed die for balconies (integer hash of its index; Rng's streams are never asked). */
export function balconyDie(index: number): number {
  let x = (index * 0x9e3779b1 + 0x632be5ab) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

/**
 * On a loud street (D4-3's youth and downtown) the lower storeys are the
 * signs' — a column reaches ~4.5 storeys, a band of panels up to the
 * seventh — so the balconies start above them: the 下駄履きマンション, shops
 * and signs below, flats above. Elsewhere from the second storey.
 */
export const BALCONY_LOUD_FROM = 7
/**
 * `tall`: the plan's front (world.tall). The balcony brings the face
 * BALCONY_DEPTH nearer the line, so it passes again the outside view's test
 * its lot passed in `place` (the integrator's Enoshima rule: never between
 * the orbit camera and the train) — the same functions, on its own solid; on
 * the tall front's camera flank, the lot and its balcony together keep
 * ORBIT_FRAME's share. A balcony that fails is simply not built: no die.
 * `orbitGate` false skips that test (only for the tests to see what it refuses).
 */
export function fabricBalconies(lots: readonly FabricLot[], track: FabricTrack, lines: readonly SightLine[] = [], familiesOn = true, tall = false, orbitGate = true): FabricBalcony[] {
  const out: FabricBalcony[] = []
  for (const lot of lots) {
    const from = kanbanNightMultiplier(lot.district, familiesOn) > 1 ? BALCONY_LOUD_FROM : 1
    if (lot.row !== 1 || lot.podium || lot.floors < from + 2) continue
    if (FABRIC.historic.ids.includes(STATIONS[lot.zone]?.id)) continue
    if (lot.offset - lot.depth / 2 - BALCONY_DEPTH < BALCONY_MIN_FACE) continue
    if (balconyDie(lot.index) >= BALCONY_SHARE) continue
    // Local x of the box (rotation.y = yaw) and the side the line is on.
    const ax = Math.cos(lot.yaw)
    const az = -Math.sin(lot.yaw)
    const p = track.pointAt(lot.t)
    const toward = (p.x - lot.x) * ax + (p.z - lot.z) * az >= 0 ? 1 : -1
    // 0.05 u into the wall: no seam between the two boxes.
    const k = toward * (lot.depth / 2 + BALCONY_DEPTH / 2 - 0.05)
    const b: FabricBalcony = {
      lot,
      x: lot.x + ax * k,
      z: lot.z + az * k,
      yaw: lot.yaw,
      depth: BALCONY_DEPTH + 0.05,
      width: lot.width * BALCONY_SPAN,
      height: lot.height - from * FLOOR_H - 0.2,
      y0: lot.groundY + from * FLOOR_H,
    }
    if (lines.some((l) => segmentHitsBox(l.ax, l.az, l.bx, l.bz, { x: b.x, z: b.z, w: b.depth, d: b.width, yaw: b.yaw }, 0))) continue
    if (orbitGate && balconyOrbitVerdict(b, track, tall)) continue
    out.push(b)
  }
  return out
}

/**
 * `place`'s outside-view test, asked again of the balcony's solid (and, on
 * the tall camera flank, of the lot and its balcony together): what it
 * fails, as `place` names it ('orbit' between the camera and the train,
 * 'foreground' over the frame's share), or null when it passes.
 */
export function balconyOrbitVerdict(b: FabricBalcony, track: FabricTrack, tall: boolean): 'orbit' | 'foreground' | null {
  const lot = b.lot
  const L = track.getLength()
  const flank = orbitFlank().lateral
  // The nearest face, as `place` measures `draft.front`: the lot's face, BALCONY_DEPTH nearer.
  const front = lot.offset - lot.depth / 2 - BALCONY_DEPTH
  const sCenter = lot.t * L
  const solid: FabricSolid = { x: b.x, z: b.z, w: b.depth, d: b.width, yaw: b.yaw, y0: b.y0, y1: b.y0 + b.height }
  if (!tall) return front - FABRIC.yawAir < flank + FABRIC_ORBIT.air + 2 && orbitBlocks(track, sCenter, solid) ? 'orbit' : null
  if (front - FABRIC.yawAir < flank + FABRIC_ORBIT.air + 2 && orbitBlocksTrain(track, sCenter, solid)) return 'orbit'
  if (lot.side === FABRIC_TALL.cameraSide && front - FABRIC.yawAir < flank + 40) {
    // Two upper bounds of what the lot and its balcony cover together, and the
    // balcony goes only when BOTH pass ORBIT_FRAME's share: the sum of the
    // two shares (a union never covers more than its parts), and the lot
    // grown BALCONY_DEPTH toward the line as ONE box (it holds the balcony,
    // and more: the whole width and height, which the sum does not count
    // twice). Either alone refuses balconies whose real union passes.
    const lotSolid: FabricSolid = { x: lot.x, z: lot.z, w: lot.depth, d: lot.width, yaw: lot.yaw, y0: lot.groundY - FABRIC.sink, y1: lot.groundY + lot.height }
    const sum = orbitForegroundShare(track, sCenter, lotSolid) + orbitForegroundShare(track, sCenter, solid)
    if (sum <= ORBIT_FRAME.foreground) return null
    // The side the line is on, as fabricBalconies stands the balcony.
    const p = track.pointAt(lot.t)
    const toward = (p.x - lot.x) * Math.cos(lot.yaw) - (p.z - lot.z) * Math.sin(lot.yaw) >= 0 ? 1 : -1
    const k = (toward * BALCONY_DEPTH) / 2
    const grown: FabricSolid = {
      x: lot.x + Math.cos(lot.yaw) * k,
      z: lot.z - Math.sin(lot.yaw) * k,
      w: lot.depth + BALCONY_DEPTH,
      d: lot.width,
      yaw: lot.yaw,
      y0: lot.groundY - FABRIC.sink,
      y1: lot.groundY + lot.height,
    }
    if (orbitForegroundShare(track, sCenter, grown) > ORBIT_FRAME.foreground) return 'foreground'
  }
  return null
}

/**
 * The ground under a podium's corners and centre, as the layout asks it
 * (the builder stands the box on `min`, sunk by FABRIC.sink, like a lot).
 */
export function podiumGround(track: FabricTrack, lot: Pick<FabricLot, 't'>, box: FabricObstacle, groundAt: FabricWorld['groundAt']): { min: number; max: number } {
  const p = track.pointAt(lot.t)
  const f = track.tangentAt(lot.t)
  const fn = Math.hypot(f.x, f.z) || 1
  const nx = -f.z / fn
  const nz = f.x / fn
  let min = Infinity
  let max = -Infinity
  for (const [cx, cz] of [...boxCorners(box.x, box.z, box.w, box.d, box.yaw), [box.x, box.z] as [number, number]]) {
    const g = groundAt(p.y, (cx - p.x) * nx + (cz - p.z) * nz, cx, cz)
    min = Math.min(min, g)
    max = Math.max(max, g)
  }
  return { min, max }
}

const REFUSALS = ['art', 'tier', 'seaward', 'platform', 'neon', 'house', 'trench', 'crossing', 'road', 'shell', 'tower', 'landmark', 'ground', 'sight', 'pole', 'orbit', 'foreground', 'landmarkSight', 'station', 'cap'] as const

/** Shared by Scenery and the arrival sight lines. Feet are the four
 * corners of the square at local y=0. Extend the steel a little below
 * that plane so the toes disappear into the sloping terrain. */
export const ICON_TOWER = Object.freeze({
  station: 'kobe', outward: -420, feet: 21 + Math.tan(.16) * 60,
  galleryY: 122, galleryRadius: 29, galleryHeight: 12, shoulder: 11,
})

/** Lower and upper centre of a column, in the red tower's frame. */
export function towerLeg(lx: number, lz: number) {
  const { feet, shoulder, galleryY } = ICON_TOWER
  const toe = feet + (feet - shoulder) * 3 / galleryY
  return {
    bottom: { x: lx * toe, y: -3, z: lz * toe },
    top: { x: lx * shoulder, y: galleryY, z: lz * shoulder },
  }
}

/** Where the icon tower stands (Scenery.outwardFrom, restated). */
export function iconTowerBase(track: FabricTrack): { x: number; z: number } {
  const idx = Math.max(0, STATIONS.findIndex((s) => s.id === ICON_TOWER.station))
  const p = track.pointAt(track.markerFor(idx).tFraction)
  const n = Math.hypot(p.x, p.z) || 1
  return { x: p.x + (p.x / n) * ICON_TOWER.outward, z: p.z + (p.z / n) * ICON_TOWER.outward }
}

/**
 * Nagoya's landmark is a cluster of plain office towers either side of the
 * line (City.addLandmarkProps): the fabric's own kind. Should a caller hand
 * `landmarkSightLines` the City landmarks, Nagoya's are skipped (holding
 * their bases clear wiped the Nagoya approach: 221 refusals). The tall
 * front's plan hands it none (icon only, see fabricLots).
 */
export const LANDMARK_SIGHT_SKIP: readonly string[] = ['nagoya']

/**
 * The lines from the cab to the base of the station landmarks (D4-2: in the
 * arrival at Kamakura a second-row lot hid the legs of the red tower). The
 * eye on the centre line at each of `landmarkSight.arrivals` units short of
 * a station; the targets the four corners and the centre of each City
 * landmark's footprint (from its own station's arrivals), and the feet and
 * centre of the icon tower (from every arrival that has it ahead, within
 * `iconReach` and `iconCone` of the line).
 */
export function landmarkSightLines(track: FabricTrack, landmarks: readonly FabricObstacle[], icon = true): SightLine[] {
  const L = track.getLength()
  const out: SightLine[] = []
  const ls = FABRIC_TALL.landmarkSight
  // The track, sampled once, to put each landmark on it.
  const samples: { x: number; z: number; s: number }[] = []
  for (let s = 0; s < L; s += 4) {
    const p = track.pointAt(s / L)
    samples.push({ x: p.x, z: p.z, s })
  }
  const push = (eyeS: number, targetS: number, points: readonly [number, number][], label: string) => {
    const eye = worldAt(track, eyeS, 0)
    for (const [x, z] of points) out.push({ ax: eye.x, az: eye.z, bx: x, bz: z, s0: eyeS, s1: eyeS + Math.max(1, targetS), label })
  }
  for (const lm of landmarks) {
    let best = samples[0]
    let bestD = Infinity
    for (const q of samples) {
      const d = (q.x - lm.x) ** 2 + (q.z - lm.z) ** 2
      if (d < bestD) {
        bestD = d
        best = q
      }
    }
    const zone = zoneAt(track, best.s / L)
    if (LANDMARK_SIGHT_SKIP.includes(STATIONS[zone].id)) continue
    const markerS = track.markerFor(zone).tFraction * L
    const points: [number, number][] = [...boxCorners(lm.x, lm.z, lm.w, lm.d, lm.yaw), [lm.x, lm.z]]
    for (const d of ls.arrivals) {
      const eyeS = markerS - d
      // Only what is still ahead of the eye.
      let ahead = (best.s - eyeS) % L
      if (ahead < -L / 2) ahead += L
      if (ahead > L / 2) ahead -= L
      if (ahead <= 0) continue
      push(eyeS, ahead, points, `landmark:${STATIONS[zone].id}`)
    }
  }
  if (icon) {
    const c = iconTowerBase(track)
    const f = ICON_TOWER.feet
    const feet: [number, number][] = [[c.x, c.z], [c.x - f, c.z - f], [c.x + f, c.z - f], [c.x - f, c.z + f], [c.x + f, c.z + f]]
    for (let i = 0; i < N; i++) {
      for (const d of ls.arrivals) {
        const eyeS = track.markerFor(i).tFraction * L - d
        const e = worldAt(track, eyeS, 0)
        const tg = track.tangentAt(wrap01(eyeS / L))
        const dx = c.x - e.x
        const dz = c.z - e.z
        const dist = Math.hypot(dx, dz)
        if (dist > ls.iconReach) continue
        const cos = (dx * tg.x + dz * tg.z) / (dist * (Math.hypot(tg.x, tg.z) || 1))
        if (cos < Math.cos(ls.iconCone)) continue
        // Bucketed over the arc the line runs beside (its projection on the track, ahead).
        push(eyeS, dist * Math.max(cos, 0.2), feet, `icon:${STATIONS[i].id}`)
      }
    }
  }
  return out
}

/**
 * Where Scenery's station neon pylons will stand. Scenery plants them with
 * the FIRST draws of its 'signage' stream (Scenery.buildNeonSigns →
 * neonAtlas.placeNeonSigns, the stream's only consumer — pinned by the
 * test), so the same sequence, replayed here without claiming the stream,
 * says where each one goes: no die of the fabric's, and nothing Scenery
 * draws moves. Every rolled pylon counts, even one a station shell will
 * turn away (that only removes it), so this is the set or a superset.
 */
export function fabricNeonSpots(track: Track, seed: string): { x: number; z: number }[] {
  const replay = mulberry32(hashString(`${seed}::signage`))
  const placed = placeNeonSigns(track, { propBlocked: () => false }, replay)
  return placed.poles.map((m) => ({ x: m.elements[12], z: m.elements[14] }))
}

/**
 * The cab's lines to the station neon (D4-2, with `FabricWorld.neonSpots`):
 * from the centre line `neonEyes` short of each pylon, to the pylon. A box
 * that meets one stands between the driver and the sign, or on it.
 */
export function neonSightLines(track: FabricTrack, spots: readonly { x: number; z: number }[]): SightLine[] {
  const L = track.getLength()
  const samples: { x: number; z: number; s: number }[] = []
  for (let s = 0; s < L; s += 2) {
    const p = track.pointAt(s / L)
    samples.push({ x: p.x, z: p.z, s })
  }
  const e = FABRIC_TALL.neonEyes
  const out: SightLine[] = []
  for (const spot of spots) {
    let best = samples[0]
    let bestD = Infinity
    for (const q of samples) {
      const d = (q.x - spot.x) ** 2 + (q.z - spot.z) ** 2
      if (d < bestD) {
        bestD = d
        best = q
      }
    }
    for (let d = e.from; d <= e.to; d += e.step) {
      const eye = worldAt(track, best.s - d, 0)
      out.push({ ax: eye.x, az: eye.z, bx: spot.x, bz: spot.z, s0: best.s - d, s1: best.s + 2, label: 'neon' })
    }
  }
  return out
}

interface LotDraft {
  sCenter: number
  width: number
  depth: number
  front: number
  floors: number
  /** The tall front's wall (its storeys are the wall's). */
  wall?: boolean
}

/**
 * The plan. `rand` is `worldStream('city-fabric')` — drawn here and nowhere
 * else. Order: side +1 row 1, side −1 row 1, side +1 row 2, side −1 row 2,
 * each once round the ring from Nishiki (authored ground, so the seam falls
 * where nothing is built).
 */
export function fabricLots(track: FabricTrack, world: FabricWorld, rand: () => number): FabricPlan {
  const L = track.getLength()
  const tall = !!world.tall
  const refused = Object.fromEntries(REFUSALS.map((k) => [k, 0])) as Record<FabricRefusal, number>
  const lots: FabricLot[] = []
  const sight = new SightIndex(fabricSightLines(track, fabricSightTargets(track, world.crossingT)), L)
  // The red port tower's feet from every arrival that has it ahead — the
  // integrator's notice (b), the Kamakura arrival — and nothing else: the
  // City landmarks keep their own footprint and air ('landmark'), as on the
  // second meeting's plan (holding every landmark's base in view cost the
  // street front 231 refusals, Dōtonbori's canyon among them; review of D4-2).
  const landmarkSight = tall ? new SightIndex(landmarkSightLines(track, []), L) : null
  // The station's surroundings, precisely (D4-2): the pylons and their lines instead of the neon's whole window.
  const neonSight = tall && world.neonSpots ? new SightIndex(neonSightLines(track, world.neonSpots), L) : null
  const startS = track.markerFor(STATIONS.findIndex((s) => s.id === 'nishiki')).tFraction * L
  const markersS = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
  const houses = houseSlotKeepOuts(track)
  const poleOuts = world.poles ? poleKeepOuts(track, world.poles, houses) : []
  const roll = (min: number, max: number) => min + rand() * (max - min)
  const rollInt = (min: number, max: number) => Math.min(max, Math.floor(min + rand() * (max - min + 1)))
  /** Signed shortest arc distance a − b round the ring. */
  const arc = (a: number, b: number) => {
    let d = (a - b) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    return d
  }
  // Street gaps of row 1, per side, as arc intervals: the other side keeps
  // clear of them (a street must never look as if it crossed the line), and
  // row 2 of the same side continues them.
  const streets: Record<string, [number, number][]> = { '1': [], '-1': [] }

  /** Offset-curve length per unit of track arc at s, `lateral` out (curves bunch the inside row up). */
  const stretch = (s: number, lateral: number) => {
    const a = worldAt(track, s - 1, lateral)
    const b = worldAt(track, s + 1, lateral)
    return Math.max(0.2, Math.hypot(b.x - a.x, b.z - a.z) / 2)
  }

  /** The storeys a lot may have at a band: the wall's on the tall front's wall flank, the band's otherwise. */
  const floorsOf = (b: NonNullable<ReturnType<typeof rowBand>>, wall: boolean): readonly [number, number] => (wall && !b.historic ? FABRIC_TALL.wall.floors : b.floors)
  /**
   * Is a lot starting at `s` in a station's window (the neon's −60…+130, which
   * holds the platform's keep-out too), where a street front steps back to
   * 41? The tall front's wall comes to the fence only outside it; inside, the
   * flank is an ordinary set-back front with its band's storeys. With the
   * pylons known (`neonSpots`) there is no window: the wall runs on, and
   * what it may not cover refuses it lot by lot.
   */
  const inStationWindow = (s: number) => {
    if (neonSight) return false
    const n = FABRIC.neon
    for (let i = 0; i < N; i++) {
      const a = arc(s, markersS[i])
      if (a + 46 > n.from - 1 && a < n.to + 1) return true
    }
    return false
  }

  /** The reason a drafted lot cannot stand, or null. Also returns the built lot. */
  const place = (side: -1 | 1, row: 1 | 2, draft: LotDraft, band: NonNullable<ReturnType<typeof rowBand>>): { lot?: FabricLot; why?: FabricRefusal; stepTo?: number } => {
    const t = wrap01(draft.sCenter / L)
    const offset = draft.front + draft.depth / 2
    if (GFX.quietJourney && quietJourneyBackdrop(track, t, offset, Math.hypot(draft.width, draft.depth) / 2)) return { why: 'art' }
    const p = track.pointAt(t)
    const f = track.tangentAt(t)
    const fn = Math.hypot(f.x, f.z) || 1
    const nx = -f.z / fn
    const nz = f.x / fn
    const x = p.x + nx * side * offset
    const z = p.z + nz * side * offset
    const k = stretch(draft.sCenter, side * offset)
    const halfAlong = draft.width / 2 / k
    const sA = draft.sCenter - halfAlong
    const sB = draft.sCenter + halfAlong

    if (onArtGround(track, t) || onArtGround(track, sA / L) || onArtGround(track, sB / L)) return { why: 'art' }
    // The whole lot in a stretch that grows fabric (the cursor's band was read
    // at the lot's start), and its storeys within the band at its centre and
    // its far end too (Kyoto's low townscape begins mid-stretch).
    for (const b of [rowBand(track, t, row, tall), rowBand(track, sB / L, row, tall)]) {
      if (!b) return { why: 'tier' }
      const fl = floorsOf(b, !!draft.wall)
      if (draft.floors < fl[0] || draft.floors > fl[1]) return { why: 'tier' }
    }
    // The sea side of the bay districts and of the whole coast (City's own seaward rule).
    const seg = segmentAt(track, t)
    const seaward = (nx * p.x + nz * p.z) * side > 0
    if (seaward && (STATIONS[seg].theme.district === 'bay' || (t >= world.coast.from && t <= world.coast.to))) return { why: 'seaward' }
    // Platforms, and the station neon's window, measured from the nearest marker.
    for (let i = 0; i < N; i++) {
      const along = arc(draft.sCenter, markersS[i])
      if (Math.abs(along) > 300) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      const authored = ART_STATIONS.has(i)
      for (const a of [along - halfAlong, along, along + halfAlong]) {
        if (insidePlatformKeepOut(a, side === platformSide, draft.front, PLATFORM_GEOM, authored)) return { why: 'platform' }
      }
      const n = FABRIC.neon
      // A metre of air along (a curve bends the corners off the centre's arc) and the yaw's swing across.
      if (along + halfAlong > n.from - 1 && along - halfAlong < n.to + 1 && draft.front - FABRIC.yawAir < n.outer && draft.front + draft.depth > n.inner) {
        if (!neonSight) return { why: 'neon' }
        // Precisely: the station's own 70 m stays clear on both sides, as the window kept it.
        if (Math.abs(along) - halfAlong < PLATFORM_GEOM.len / 2 + FABRIC_TALL.stationAir) return { why: 'station' }
      }
    }
    // Scenery's house rows (their slots, bounded over every seed).
    if (draft.front < HOUSE_ROWS.far && draft.front + draft.depth > HOUSE_ROWS.near) {
      for (const h of houses) {
        if (h.side !== side) continue
        const d = arc(draft.sCenter, h.s)
        if (Math.abs(d) < halfAlong + HOUSE_ROWS.along) return { why: 'house' }
      }
    }
    // The trench, its hole and its portal hoods, plus the approach.
    for (let s = sA - TRENCH_APPROACH - 2; s <= sB + TRENCH_APPROACH + 2; s += 1) {
      if (track.trenchDepthAt(s / L) > TRENCH_DEPTH_GAP) return { why: 'trench' }
    }
    const cross = arc(draft.sCenter, world.crossingT * L)
    if (Math.abs(cross) < halfAlong + CROSSING_GAP_HALF + FABRIC.crossingApproach) return { why: 'crossing' }
    // The utility line's displaced runs (it is planted after us).
    for (const po of poleOuts) {
      if (po.side !== side) continue
      const need = poleReach(po, sA, sB, L)
      if (draft.front < need) return { why: 'pole', stepTo: need + FABRIC.yawAir }
    }
    const yaw = tangentYaw(f.x, f.z) + (rand() - 0.5) * 2 * FABRIC.yawJitter
    const box: FabricObstacle = { x, z, w: draft.depth, d: draft.width, yaw }
    const halfDiag = Math.hypot(draft.width, draft.depth) / 2
    if (world.road) {
      const r = FABRIC.roadAir + halfDiag
      for (const q of world.road) if ((q.x - x) ** 2 + (q.z - z) ** 2 < r * r) return { why: 'road' }
    }
    if (world.shells?.propBlocked(x, z, halfDiag)) return { why: 'shell' }
    if (world.towers?.some((o) => obstaclesOverlap(box, o, FABRIC.obstacleAir))) return { why: 'tower' }
    if (world.landmarks?.some((o) => blocksLandmark(box, o))) return { why: 'landmark' }
    // The ground under every corner and the centre: the base goes under the lowest.
    let gMin = Infinity
    let gMax = -Infinity
    for (const [cx, cz] of [...boxCorners(x, z, draft.depth, draft.width, yaw), [x, z] as [number, number]]) {
      // Lateral of each corner: its distance along the normal from the track point (straight enough over a lot).
      const lat = (cx - p.x) * nx + (cz - p.z) * nz
      const g = world.groundAt(p.y, lat, cx, cz)
      gMin = Math.min(gMin, g)
      gMax = Math.max(gMax, g)
    }
    if (gMax - gMin > FABRIC.maxGroundStep) return { why: 'ground' }
    if (sight.blocked(box, sA - 20, sB + 20)) return { why: 'sight' }
    if (landmarkSight?.blocked(box, sA - 20, sB + 20)) return { why: 'landmarkSight' }
    if (neonSight?.blocked(box, sA - 20, sB + 20)) return { why: 'neon' }
    const solid: FabricSolid = { ...box, y0: gMin - FABRIC.sink, y1: gMin + draft.floors * FLOOR_H }
    if (!tall) {
      // The outside view: never between the orbit camera and the train.
      if (draft.front - FABRIC.yawAir < orbitFlank().lateral + FABRIC_ORBIT.air + 2) {
        if (orbitBlocks(track, draft.sCenter, solid)) return { why: 'orbit' }
      }
    } else {
      // The tall front: the starting view sees the whole train, and nothing
      // new stands big in front of it (ORBIT_FRAME).
      if (draft.front - FABRIC.yawAir < orbitFlank().lateral + FABRIC_ORBIT.air + 2 && orbitBlocksTrain(track, draft.sCenter, solid)) return { why: 'orbit' }
      if (side === FABRIC_TALL.cameraSide && draft.front - FABRIC.yawAir < orbitFlank().lateral + 40) {
        if (orbitForegroundShare(track, draft.sCenter, solid) > ORBIT_FRAME.foreground) return { why: 'foreground' }
      }
    }
    const zone = zoneAt(track, t)
    const lot: FabricLot = {
      index: lots.length,
      t,
      side,
      row,
      offset,
      width: draft.width,
      depth: draft.depth,
      floors: draft.floors,
      height: draft.floors * FLOOR_H,
      x,
      z,
      groundY: gMin,
      yaw,
      district: poolOfZone(zone).district,
      tier: band.tier,
      zone,
      block: 0,
      gapBefore: 0,
    }
    return { lot }
  }

  /**
   * The podium in front of a camera-flank tower (D4-2), or the reason it
   * cannot stand. No die: its depth follows the block's set-back, its
   * storeys are the most the starting view allows (2, then 1).
   */
  const podiumRefused = Object.fromEntries(REFUSALS.map((k) => [k, 0])) as Record<FabricRefusal, number>
  const placePodium = (lot: FabricLot, setback: number): FabricLot['podium'] => {
    const P = FABRIC_TALL.podium
    const towerFront = lot.offset - lot.depth / 2
    const front = P.inner + FABRIC.yawAir + setback
    const depth = Math.min(P.depth[0] + Math.round((setback / FABRIC.setback) * (P.depth[1] - P.depth[0])), Math.floor(towerFront - P.gap - front))
    if (depth < P.depth[0]) return undefined
    const sCenter = lot.t * L
    const offset = front + depth / 2
    const k = stretch(sCenter, lot.side * offset)
    const halfAlong = lot.width / 2 / k
    const sA = sCenter - halfAlong
    const sB = sCenter + halfAlong
    const refuse = (why: FabricRefusal) => {
      podiumRefused[why]++
      return undefined
    }
    for (let i = 0; i < N; i++) {
      const along = arc(sCenter, markersS[i])
      if (Math.abs(along) > 300) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      for (const a of [along - halfAlong, along, along + halfAlong]) {
        if (insidePlatformKeepOut(a, lot.side === platformSide, front, PLATFORM_GEOM, ART_STATIONS.has(i))) return refuse('platform')
      }
      const n = FABRIC.neon
      if (along + halfAlong > n.from - 1 && along - halfAlong < n.to + 1 && front - FABRIC.yawAir < n.outer && front + depth > n.inner) {
        if (!neonSight) return refuse('neon')
        if (Math.abs(along) - halfAlong < PLATFORM_GEOM.len / 2 + FABRIC_TALL.stationAir) return refuse('station')
      }
    }
    if (front < HOUSE_ROWS.far && front + depth > HOUSE_ROWS.near) {
      for (const h of houses) if (h.side === lot.side && Math.abs(arc(sCenter, h.s)) < halfAlong + HOUSE_ROWS.along) return refuse('house')
    }
    for (let s = sA - TRENCH_APPROACH - 2; s <= sB + TRENCH_APPROACH + 2; s += 1) {
      if (track.trenchDepthAt(s / L) > TRENCH_DEPTH_GAP) return refuse('trench')
    }
    if (Math.abs(arc(sCenter, world.crossingT * L)) < halfAlong + CROSSING_GAP_HALF + FABRIC.crossingApproach) return refuse('crossing')
    for (const po of poleOuts) if (po.side === lot.side && front < poleReach(po, sA, sB, L)) return refuse('pole')
    const pb = fabricPodiumBox({ ...lot, podium: { front, depth, floors: 1 } })!
    const box: FabricObstacle = { x: pb.x, z: pb.z, w: pb.depth, d: pb.width, yaw: pb.yaw }
    const halfDiag = Math.hypot(pb.width, pb.depth) / 2
    if (world.road) {
      const r = FABRIC.roadAir + halfDiag
      for (const q of world.road) if ((q.x - pb.x) ** 2 + (q.z - pb.z) ** 2 < r * r) return refuse('road')
    }
    if (world.shells?.propBlocked(pb.x, pb.z, halfDiag)) return refuse('shell')
    if (world.towers?.some((o) => obstaclesOverlap(box, o, FABRIC.obstacleAir))) return refuse('tower')
    if (world.landmarks?.some((o) => blocksLandmark(box, o))) return refuse('landmark')
    const g = podiumGround(track, lot, box, world.groundAt)
    if (g.max - g.min > FABRIC.maxGroundStep) return refuse('ground')
    if (sight.blocked(box, sA - 20, sB + 20)) return refuse('sight')
    if (landmarkSight?.blocked(box, sA - 20, sB + 20)) return refuse('landmarkSight')
    if (neonSight?.blocked(box, sA - 20, sB + 20)) return refuse('neon')
    for (let floors = P.floors[1]; floors >= P.floors[0]; floors--) {
      const solid: FabricSolid = { ...box, y0: g.min - FABRIC.sink, y1: g.min + floors * FLOOR_H }
      if (orbitBlocksTrain(track, sCenter, solid)) continue
      if (orbitForegroundShare(track, sCenter, solid) > P.foreground) continue
      return { front, depth, floors }
    }
    return refuse('orbit')
  }

  let blockId = 0
  for (const row of [1, 2] as const) {
    for (const side of [1, -1] as const) {
      const mine: FabricLot[] = []
      const myStreets = streets[String(side)]
      const otherStreets = streets[String(-side)]
      const rowStreets = streets[String(side)].slice()
      let cursor = startS
      const end = startS + L
      let inBlock = 0
      let blockLen = rollInt(FABRIC.blockLots.min, FABRIC.blockLots.max)
      let lastEnd = -Infinity
      let setback = roll(0, FABRIC.setback)
      blockId++
      const newBlock = () => {
        blockId++
        inBlock = 0
        blockLen = rollInt(FABRIC.blockLots.min, FABRIC.blockLots.max)
        setback = roll(0, FABRIC.setback)
      }
      while (cursor < end && lots.length < FABRIC.maxLots) {
        const t = wrap01(cursor / L)
        const band = rowBand(track, t, row, tall)
        if (!band) {
          cursor += 10
          if (inBlock) newBlock()
          continue
        }
        // Size: frontage and depth grow with the row's distance; whole units, so the rhythm rule can compare them.
        const grow = Math.min(FABRIC.grow.max, 1 + Math.max(0, band.inner - FABRIC.rows.urban[1].inner) * FABRIC.grow.perUnit)
        const recent = mine.slice(-(FABRIC.pairWindow - 1))
        const wallFlank = tall && row === 1 && !band.historic && side !== FABRIC_TALL.cameraSide && !inStationWindow(cursor)
        const range = floorsOf(band, wallFlank)
        let width = 0
        let floors = 0
        // Yui: no (frontage, storeys) pair twice within six consecutive lots — re-roll the frontage if it would.
        for (let tries = 0; tries < 12; tries++) {
          width = Math.round(roll(FABRIC.front.min, FABRIC.front.max) * grow * (tall ? FABRIC_TALL.frontScale : 1))
          // The tall front leans up its band (one die, √u: two thirds of the way up
          // on average) without piling onto the top storey — a cube put 58 % of
          // the mid lots on it and the station fronts read as one slab (review).
          floors = tall ? Math.min(range[1], Math.floor(range[0] + Math.sqrt(rand()) * (range[1] - range[0] + 1))) : rollInt(range[0], range[1])
          // …and two neighbours never share a storey count (no die: two storeys over, or under at the top).
          const prev = mine[mine.length - 1]
          if (tall && inBlock && prev?.floors === floors) floors = floors + 2 <= range[1] ? floors + 2 : Math.max(range[0], floors - 2)
          if (!recent.some((l) => l.width === width && l.floors === floors)) break
        }
        // Aiko: at least three storey counts in every ten consecutive lots of a row.
        const windowLots = mine.slice(-(FABRIC.heightWindow - 1))
        if (windowLots.length === FABRIC.heightWindow - 1) {
          const seen = new Set(windowLots.map((l) => l.floors))
          seen.add(floors)
          if (seen.size < FABRIC.heightsPerWindow) {
            const options: number[] = []
            for (let f = range[0]; f <= range[1]; f++) if (!seen.has(f)) options.push(f)
            if (options.length) floors = options[Math.min(options.length - 1, Math.floor(rand() * options.length))]
          }
        }
        // A taller street-front block steps back from the fence until the
        // outside view's line to the train passes over it (FABRIC_ORBIT): low
        // shops at the fence, the taller ones set back — no die, the draft
        // only moves. Its depth keeps the acta's minimum; past the orbit's
        // reach the back face may run up to 2 u beyond the row's band.
        //
        // The tall front's wall flank (D4-2) is the side the starting view
        // never looks across: its street front comes to the fence's air,
        // whatever its height.
        const front = wallFlank
          ? FABRIC_TALL.wall.inner + FABRIC.yawAir + (setback * FABRIC_TALL.wall.setback) / FABRIC.setback
          : Math.max(band.inner + FABRIC.yawAir + setback, row === 1 ? orbitFront(floors * FLOOR_H) + FABRIC.yawAir + setback : 0)
        const depth = Math.max(Math.min(FABRIC.depth.min, band.outer + 2 - front), Math.min(band.outer - front, Math.round(roll(FABRIC.depth.min, FABRIC.depth.max) * grow)))
        const k = stretch(cursor, side * (front + depth / 2))
        const along = width / k
        // Row 2 continues row 1's streets: a lot never straddles one.
        if (row === 2) {
          const hit = rowStreets.find(([a, b]) => arc(cursor + along, a) > 0 && arc(cursor, b) < 0)
          if (hit) {
            cursor = cursor + Math.max(1, arc(hit[1], cursor))
            if (inBlock) newBlock()
            continue
          }
        }
        const draft: LotDraft = { sCenter: cursor + along / 2, width, depth, front, floors, wall: wallFlank }
        let res = place(side, row, draft, band)
        // The street front steps back behind the station's neon and its
        // platform (both end 40 out at most) and behind the utility line's
        // strip: the same lot, set back, short of row 2. No die: the draft
        // only moves. At most twice (the strip, then the neon).
        for (let k = 0; k < 2 && !res.lot && row === 1; k++) {
          const behindStation = res.why === 'neon' || res.why === 'platform' || res.why === 'station'
          const to = behindStation ? FABRIC.neon.outer + 1 + (tall ? (setback / FABRIC.setback) * FABRIC_TALL.stepBack : 0) : res.why === 'pole' ? res.stepTo! : 0
          const front2 = Math.max(draft.front, to)
          const depth2 = Math.min(draft.depth, FABRIC.rows.urban[2].inner - 1 - front2)
          if (front2 <= draft.front || depth2 < FABRIC.depth.min - 2) break
          res = place(side, row, { ...draft, front: front2, depth: depth2 }, band)
        }
        if (!res.lot) {
          refused[res.why!]++
          cursor += 2
          if (inBlock) newBlock()
          continue
        }
        const lot = res.lot
        if (tall && row === 1 && side === FABRIC_TALL.cameraSide && !band.historic) {
          const podium = placePodium(lot, setback)
          if (podium) (lot as { podium?: FabricLot['podium'] }).podium = podium
        }
        ;(lot as { block: number }).block = blockId
        ;(lot as { gapBefore: number }).gapBefore = inBlock ? 0 : Number.isFinite(lastEnd) ? Math.max(0, cursor - lastEnd) : 0
        lots.push(lot)
        mine.push(lot)
        cursor += along
        lastEnd = cursor
        inBlock++
        if (inBlock >= blockLen) {
          // A cross street — unless it would face one across the tracks, in
          // which case the block runs one lot longer (Haruto: a street that
          // seems to cross the line where there is no crossing).
          const gap = roll(FABRIC.street.min, FABRIC.street.max)
          const facing = row === 1 && otherStreets.some(([a, b]) => arc(cursor + gap + 3, a) > 0 && arc(cursor - 3, b) < 0)
          if (!facing) {
            if (row === 1) myStreets.push([cursor, cursor + gap])
            cursor += gap
            newBlock()
          } else if (inBlock > FABRIC.blockLots.max) {
            // A second clash on this side would grow a seventh lot.
            // End the block at a garden wider than a side street.
            cursor += FABRIC.street.max + 4
            newBlock()
          }
        }
      }
      if (lots.length >= FABRIC.maxLots) refused.cap++
    }
  }
  // Index in plan order (the published contract), now that every lot is in.
  lots.forEach((l, i) => ((l as { index: number }).index = i))
  if (!tall) return { lots, refused }
  // The tall front's night (D4-2): one die per lot, drawn after the whole
  // plan so no lot moves — each block lit a little more or less than its
  // neighbours (fabricContract.fabricNightEnergy), the podium with its tower.
  const night = lots.map(() => rand())
  return { lots, refused, podiumRefused, night }
}

// ── The rhythm rules, counted ───────────────────────────────────────────────

/**
 * The plan's own rules, counted on any list of lots — the node test runs
 * them on its plan and the game's dev audit on the plan it built (which is
 * NOT the test's: the towers and landmark props refuse lots, and the stream
 * is consumed lot by lot, so the game's plan is a different deal, not a
 * subset). Every count must be 0:
 *   heights   — a window of 10 consecutive row-1 lots with < 3 storey counts (Aiko);
 *   pairs     — a (frontage, storeys) pair twice within 6 consecutive lots (Yui a);
 *   sequences — a run of 6 pairs that appears twice on the ring (Yui a: no period);
 *   blocks    — a block of more than `blockLots.max + 1` lots;
 *   facing    — more than 2 row-1 cross streets facing one across the line (Haruto b).
 */
export function fabricRhythmFaults(lots: readonly FabricLot[], ringLength?: number): { heights: number; pairs: number; sequences: number; blocks: number; facing: number } {
  const out = { heights: 0, pairs: 0, sequences: 0, blocks: 0, facing: 0 }
  const runs: FabricLot[][] = []
  for (const row of [1, 2] as const) for (const side of [1, -1] as const) runs.push(lots.filter((l) => l.side === side && l.row === row))
  for (const run of runs) {
    const row = run[0]?.row
    for (let i = 0; row === 1 && i + FABRIC.heightWindow <= run.length; i++) {
      if (new Set(run.slice(i, i + FABRIC.heightWindow).map((l) => l.floors)).size < FABRIC.heightsPerWindow) out.heights++
    }
    for (let i = 0; i + FABRIC.pairWindow <= run.length; i++) {
      if (new Set(run.slice(i, i + FABRIC.pairWindow).map((l) => `${l.width}x${l.floors}`)).size < FABRIC.pairWindow) out.pairs++
    }
    const seen = new Set<string>()
    for (let i = 0; i + 6 <= run.length; i++) {
      const key = run.slice(i, i + 6).map((l) => `${l.width}x${l.floors}`).join('|')
      if (seen.has(key)) out.sequences++
      seen.add(key)
    }
    let len = 1
    for (let i = 1; i <= run.length; i++) {
      if (i < run.length && run[i].block === run[i - 1].block) len++
      else {
        if (len > FABRIC.blockLots.max + 1) out.blocks++
        len = 1
      }
    }
  }
  if (ringLength) {
    const L = ringLength
    const arcOf = (a: number, b: number) => {
      let d = (a - b) % L
      if (d > L / 2) d -= L
      if (d < -L / 2) d += L
      return d
    }
    const streets = (side: 1 | -1) => {
      const res: [number, number][] = []
      const run = lots.filter((l) => l.row === 1 && l.side === side)
      for (let i = 1; i < run.length; i++) {
        const g = run[i].gapBefore
        if (run[i].block !== run[i - 1].block && g >= FABRIC.street.min - 0.01 && g <= FABRIC.street.max + 0.01) {
          const end = run[i].t * L - run[i].width / 2
          res.push([end - g, end])
        }
      }
      return res
    }
    let facing = 0
    for (const [a0, a1] of streets(1)) for (const [b0, b1] of streets(-1)) if (arcOf(a1, b0) > 0 && arcOf(b1, a0) > 0) facing++
    out.facing = Math.max(0, facing - 2)
  }
  return out
}

// ── The memo the streets read ───────────────────────────────────────────────

let memo: { key: string; plan: FabricPlan } | null = null

/**
 * The plan for (seed, track), built once. The builder calls this with the
 * stream; anyone later gets the same object — the stream is never asked
 * twice (Rng.ts refuses a second consumer anyway).
 */
export function memoFabricLots(seed: string, track: FabricTrack, world: FabricWorld, rand: () => number): FabricPlan {
  const key = `${seed}|${track.getLength().toFixed(6)}|${world.tall ? 'tall' : 'd2'}`
  if (memo && memo.key === key) return memo.plan
  memo = { key, plan: fabricLots(track, world, rand) }
  return memo.plan
}
