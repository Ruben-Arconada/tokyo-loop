// Explicit `.ts` on the runtime imports: test/shellClearance.test.ts loads
// this module under node's own runner. No three here — City builds the
// meshes from these numbers.
import { PLATFORM_GEOM } from './platformGeom.ts'

// ————————————————————————————————————————————————————————————————
// Where the landmark props stand, as plain numbers (City.addLandmarkProps).
//
// The props are hand-placed in each station group's frame, which is City's:
// local +X is the driver's LEFT, +Z the direction of travel, origin on the
// marker. They were placed before the StationKit existed, against a 70 × 11
// slab, and two acta rules now bind them:
//
//   · nothing of the world stands inside a station shell (stationShells.ts),
//     and
//   · «0 símbolos religiosos a < 20 u del borde de andén» — no torii, shrine
//     or temple gate within 20 units of the platform, measured from its
//     OUTER edge (the street side, where a landmark can stand).
//
// The plan rectangles here are what the test checks those rules against, and
// City reads its positions from the same constants, so the two cannot drift.
// ————————————————————————————————————————————————————————————————

/** One prop's plan rectangle in the station group's frame (signed local x, z), axis-aligned. */
export interface LandmarkPlan {
  station: string
  name: string
  /** Centre and half extents, signed station-local units. */
  x: number
  z: number
  halfX: number
  halfZ: number
  /** A religious symbol, which the acta keeps 20 u clear of the platform edge. */
  religious: boolean
}

/** How far a religious symbol keeps from the platform's outer edge (acta, "Sin parque temático"). */
export const RELIGIOUS_CLEARANCE = 20

/**
 * Fushimi Inari's grand torii and the four pines that flank it. It used to
 * stand at x = 24, z = 50: its kasagi reached x 11…37, three units from the
 * platform's outer edge and over the kit station's vignette. It now stands
 * where its nearest member (the kasagi's tip, 12.9 out from the centre)
 * clears the platform edge by the acta's 20 units — x = 48 puts that tip at
 * 35.1, against 14 + 20 — and well behind the kit building (x ≤ 22.3). It
 * keeps z = 50: past the departure end, framed by the cab on the way out.
 * The pines keep their places RELATIVE to the gate, so the ensemble reads
 * as it did. No dice are drawn for any of it (City's stream does not move).
 */
export const FUSHIMI_TORII = Object.freeze({
  x: 48,
  z: 50,
  /** The kasagi (22 long) plus its upturned tips (2.6 wide, centred 11.6 out, tilted 0.3): 12.9 from the centre. */
  halfSpan: 12.9,
  /** The thickest member (kasagi 1.6, tips 1.6) along z. */
  halfDepth: 0.8,
  /** Pines flanking the gate, as offsets from its centre (they stood at x 11/36/13/38 round x = 24). */
  pines: Object.freeze([
    [-13, -4],
    [12, 4],
    [-11, 7],
    [14, -6],
  ] as const),
  /** Pine foliage radius (ConeGeometry 2.4). */
  pineRadius: 2.4,
})

/** Station side as City's frame sees it: +1 when the platform is on local +X (doors left). */
export type PlatformSign = 1 | -1

/** Separate plots across the tracks. Local -Z of a building faces the
 * approach, with yaw towards the rails. Kiyomizu needs a deep hillside
 * foundation, the other three stand on nearly level ground. */
export const PRECINCTS = [
  { station: 'koyasan', name: 'hall', x: 32, z: -6, halfX: 14.5, halfZ: 15, yaw: .93 },
  { station: 'kiyomizu', name: 'pagoda', x: 29, z: 42, halfX: 11.6, halfZ: 12, yaw: .48 },
  { station: 'fushimi-inari', name: 'gates', x: -27, z: -35, halfX: 9.5, halfZ: 16, yaw: -.38 },
  { station: 'yoshino', name: 'shrine', x: 30, z: 45, halfX: 12.5, halfZ: 14, yaw: .72 },
] as const
export type Precinct = (typeof PRECINCTS)[number]

/**
 * Every hand-placed landmark prop that stands on a platform's side within
 * reach of a shell, and the sacred sites across the line, as plan rectangles.
 */
export function landmarkPlans(): LandmarkPlan[] {
  const t = FUSHIMI_TORII
  const out: LandmarkPlan[] = [
    { station: 'fushimi-inari', name: 'torii', x: t.x, z: t.z, halfX: t.halfSpan, halfZ: t.halfDepth, religious: true },
    ...PRECINCTS.map(p => ({ ...p, religious: true })),
  ]
  t.pines.forEach(([dx, dz], i) => {
    out.push({ station: 'fushimi-inari', name: `torii-pine-${i}`, x: t.x + dx, z: t.z + dz, halfX: t.pineRadius, halfZ: t.pineRadius, religious: false })
  })
  return out
}

/**
 * Lateral distance from a prop's nearest member to the platform's band
 * (inner…outer edge), 0 when they overlap. Lateral only, on purpose: a prop
 * beyond the slab's END but beside it is still "next to the platform" for a
 * passenger on it, so the along-track distance buys nothing.
 */
export function religiousClearance(plan: LandmarkPlan, sign: PlatformSign): number {
  // Unsigned lateral (positive towards the platform side) of the prop's two edges.
  const u0 = sign * plan.x - plan.halfX
  const u1 = sign * plan.x + plan.halfX
  if (u0 >= PLATFORM_GEOM.outer) return u0 - PLATFORM_GEOM.outer
  if (u1 <= PLATFORM_GEOM.inner) return PLATFORM_GEOM.inner - u1
  return 0
}
