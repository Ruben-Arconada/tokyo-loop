/**
 * Pure, node-testable budget of the urban fabric (design meeting 2 of 0.2.4,
 * D2-2). The acta's hard caps, per pose:
 *
 *   · ≤ +3 draws in view at noon and ≤ +2 at night;
 *   · ≤ 40k triangles in view and ≤ 60k on the ring (≤ 6.000 lots × 10 tri);
 *   · 0 in the shadow pass, 0 textures, 0 programs: the pools wear the very
 *     material object of `themeGroups` (the same program as the towers);
 *   · ≤ 0.5 MB of instance matrices.
 *
 * "In view" is a DESIGN bound here, as in vegContract.ts. The fabric is two
 * pools (cityFabricLayout.FABRIC_POOLS: one pool per zone put up to 13 of
 * them inside the fog at once), so the worst a camera can have in view is
 * both pools, whole: draws = pools, triangles = the ring's. That bound is
 * what the builder refuses to build past (rule 8: the builder calls it, the
 * test exercises the same function — dev throws, production reports and
 * keeps going); `__table()` in the 66 poses is what confirms the live count.
 */

import { STATIONS } from '../data/stations.ts'
import { segmentAt } from './cityFabricLayout.ts'
import type { FabricLot } from './cityFabricTypes.ts'

/**
 * Night energy of the fabric's windows and shopfronts, as a share of the
 * towers' (read by the facade shader from the instance colour's red–blue
 * split, which is 0 on every grey tower tint). The blocks are lower and
 * nearer than the towers and fill a plain that was dark: at full energy
 * Nagoya's windscreen rose +6.8 % at 21:30 — on a gate that already failed
 * (noche intacta, +13 % over 0.2.3) and may not rise at all (acta D2-2,
 * Yui c). Calibrated BY URL against `?fabric=off&towergrid=legacy` (hiding
 * the pools inside one frame gave another number): dotonbori-cab-night
 * 57.35 → 59.19, nagoya-cab-night 66.68 → 66.38.
 */
export const FABRIC_NIGHT_ENERGY_D2 = Object.freeze({
  /**
   * Around the youth stations (Hiroshima, Chūkagai, Fushimi, Dōtonbori) the
   * street is what lights the district: Yui (c) lets the night go down
   * elsewhere only "without lowering Dōtonbori more than 3 %", measured by
   * URL against `?fabric=off&towergrid=legacy`.
   */
  youth: 0.9,
  /** Everywhere else — Nagoya's downtown above all — held down so the windscreen does not rise (Yui c). */
  other: 0.22,
})

/**
 * The tall front's night (design meeting 4, D4-2): the fabric outside youth
 * goes from 0.22 to 0.6 of the towers' energy, so Nagoya reads as a lit
 * avenue and Dōtonbori as a lit canyon. The "intact night ≤ +10 %" it was
 * held to was a neutrality gate and is gone; what replaces it is harm with a
 * threshold (instruments and HUD ≥ 4.5:1, ≤ 1 % burnt white in the frame).
 * Youth stops at 0.96, NOT 1.0: with energy 1 the red–blue split is 0 and the
 * facade shader would no longer recognise the lot as fabric (see the
 * contract on fabricInstanceColor).
 */
export const FABRIC_NIGHT_ENERGY_TALL = Object.freeze({ youth: 0.96, other: 0.6 })

/**
 * …spread per lot (the plan's `night` die), so a street at night is blocks
 * lit more and less, not one white grid (review of D4-2, Yui): outside youth
 * 0.6 ± 0.18 (mean 0.6, the acta's), youth from 0.96 down by up to 0.12 —
 * never above 0.96, so r − b never drops under 0.04.
 */
export const FABRIC_NIGHT_SPREAD = Object.freeze({ youth: 0.12, other: 0.18 })


/**
 * A lot's night energy: the youth street only where the lot stands in a youth
 * station's zone AND the line ahead of it runs into a youth station — so the
 * approach to Nagoya (the second half of Chūkagai's zone) is held down with
 * Nagoya, and the run from Fushimi into Dōtonbori is lit.
 */
export function fabricNightEnergy(lot: Pick<FabricLot, 'zone' | 't'>, track: Parameters<typeof segmentAt>[0], table: { readonly youth: number; readonly other: number }, die?: number): number {
  const next = (segmentAt(track, lot.t) + 1) % STATIONS.length
  const youth = STATIONS[lot.zone].theme.district === 'youth' && STATIONS[next].theme.district === 'youth'
  if (die === undefined) return youth ? table.youth : table.other
  return youth ? table.youth - die * FABRIC_NIGHT_SPREAD.youth : table.other + (die - 0.5) * 2 * FABRIC_NIGHT_SPREAD.other
}

/**
 * The instance colour of a fabric box — THE CONTRACT of the energy channel
 * (D4-2; the facade shader reads it, and D4-3 and D4-4 read it without
 * changing it):
 *
 *   · mean (r + b) / 2 = the row's shade, FABRIC_ROW_SHADE (the wall's value);
 *   · r − b = 1 − night energy, always ≥ 0.02 on the fabric (youth 0.96 at
 *     most): the shader reads fNight = 1 − (r − b), and r > b IS the marker
 *     that says "this instance is fabric" (facadeShader: `vColor.r > vColor.b`);
 *   · g − (r + b) / 2 = (plane − 1) / 2: the row's value plane, FABRIC_ROW_PLANE;
 *   · the grey towers carry r = b (fNight = 1, no plane): no fabric instance
 *     may fall there.
 *
 * Today (`?fabrictall=off`) youth 0.9 → r − b 0.1, other 0.22 → 0.78; the tall
 * front youth 0.96 → 0.04, other 0.6 → 0.4. Every box of a lot carries the
 * colour of its lot: the same energy and the same plane. Under
 * `?facade=legacy` the colour multiplies the old material's albedo and there
 * is no night switch to read: a plain grey.
 */
export function fabricInstanceColor(row: 1 | 2, energy: number, legacy = false): [number, number, number] {
  const v = FABRIC_ROW_SHADE[row]
  if (legacy) return [v, v, v]
  const split = (1 - energy) / 2
  return [v + split, v + (FABRIC_ROW_PLANE[row] - 1) / 2, v - split]
}

/** Instance shade by row (the facade clamps it to 0.92…1.08 on the wall): the street front a touch lighter, the row behind a touch darker, the towers in between — three planes, not one wall. */
export const FABRIC_ROW_SHADE = { 1: 1.08, 2: 0.92 } as const

/**
 * …and the value plane past that clamp (facadeShader: green over the
 * red–blue mean, fabric instances only). Measured on tokyo-cab-day-4x3: with
 * the shade alone the row behind read 1.3/255 from the street front — fog
 * lightens what the shade darkens. Yui (b) asks ≥ 8 between the three planes.
 */
export const FABRIC_ROW_PLANE = { 1: 1, 2: 0.66 } as const


/**
 * The second meeting's ring with the DEFAULT seed, as built (`data-fabric`
 * under `?fabrictall=off`: 638 lots × 10). Another seed deals another ring,
 * so the builder only hands this baseline over on the default world; the
 * gate itself is the delta `__table()` measures in the 66 poses.
 */
export const D2_RING_TRIANGLES = 6_380

/**
 * The energy channel, read back from a pool's real instanceColor (D4-2,
 * Diego and Sam): the instances that break the contract — r − b under 0.01
 * (the shader would read a grey tower) or an energy over 0.96. Legacy
 * facades carry no channel (r = b on purpose) and are not asked.
 */
export function fabricEnergyFaults(colors: ArrayLike<number>): number {
  let faults = 0
  for (let i = 0; i + 2 < colors.length; i += 3) {
    const split = colors[i] - colors[i + 2]
    if (split < 0.01 || 1 - split > 0.96 + 1e-6) faults++
  }
  return faults
}

export const FABRIC_BUDGET = {
  lots: 6000,
  trianglesPerLot: 10,
  trianglesRing: 60_000,
  trianglesInView: 40_000,
  drawsInViewNoon: 3,
  /** The tighter of the two caps binds the design: a pose at night is the same camera as at noon. */
  drawsInViewNight: 2,
  shadowCasters: 0,
  textures: 0,
  /** Every pool's material must be one of the district materials the towers already use. */
  foreignMaterials: 0,
  matrixBytes: 512 * 1024,
  /**
   * The tall front (D4-2) may add at most +6.5k triangles drawn over the
   * second meeting's plan (the acta's cap, measured as the delta of
   * renderer.info in the worst of the 66 poses): the pools are drawn whole,
   * so the ring's count is what a frame draws. The builder checks it against
   * `D2_RING_TRIANGLES`, the second meeting's ring with the default seed,
   * when the report carries it (`baselineTriangles`: default seed only).
   */
  tallTrianglesDelta: 6_500,
  /**
   * The street front's balconies (design meeting 5, D5-2): at most +12k
   * triangles over the fabric they stand on, one box of the pool's own
   * geometry per residential lot. Counted apart from the tall front's delta.
   */
  balconyTriangles: 12_000,
} as const

export interface FabricReport {
  lots: number
  /** InstancedMeshes built. */
  pools: number
  trianglesPerLot: number
  /** Whole ring. */
  triangles: number
  /** Most triangles a camera can have in view (design bound: every pool, whole). */
  trianglesInViewMax: number
  /** Most fabric draws a camera can have in view (design bound: every pool). */
  drawsInViewMax: number
  /** Pools with castShadow on. */
  shadowCasters: number
  textures: number
  /** Pools whose material is not the very object of a district's `themeGroups` entry. */
  foreignMaterials: number
  /** Instance matrices + colours, bytes. */
  matrixBytes: number
  /** The second meeting's ring to measure the tall front against — given only on the default seed, where it is known. */
  baselineTriangles?: number
  /** Balcony boxes (D5-2) and their triangles, inside `triangles`. */
  balconies: number
  balconyTriangles: number
}

export function assertFabricBudget(report: FabricReport) {
  const b = FABRIC_BUDGET
  if (report.lots > b.lots) throw new Error(`Fabric: ${report.lots} lotes > ${b.lots}`)
  const blocks = report.triangles - report.balconyTriangles
  if (report.baselineTriangles !== undefined && blocks - report.baselineTriangles > b.tallTrianglesDelta) {
    throw new Error(`Fabric: ${blocks} triángulos de bloques = +${blocks - report.baselineTriangles} sobre el tejido de la reunión 2 > +${b.tallTrianglesDelta}`)
  }
  if (report.balconyTriangles > b.balconyTriangles) throw new Error(`Fabric: ${report.balconyTriangles} triángulos de balcón > ${b.balconyTriangles}`)
  if (report.trianglesPerLot > b.trianglesPerLot) throw new Error(`Fabric: ${report.trianglesPerLot} tri por lote > ${b.trianglesPerLot} (caja sin cara inferior)`)
  if (report.triangles > b.trianglesRing) throw new Error(`Fabric: ${report.triangles} triángulos en el anillo > ${b.trianglesRing}`)
  if (report.trianglesInViewMax > b.trianglesInView) throw new Error(`Fabric: ${report.trianglesInViewMax} triángulos en vista > ${b.trianglesInView}`)
  if (report.drawsInViewMax > b.drawsInViewNight) throw new Error(`Fabric: ${report.drawsInViewMax} draws en vista > ${b.drawsInViewNight} (tope nocturno)`)
  if (report.shadowCasters !== b.shadowCasters) throw new Error(`Fabric: ${report.shadowCasters} pools en el pase de sombra != 0`)
  if (report.textures !== b.textures) throw new Error(`Fabric: ${report.textures} texturas != 0`)
  if (report.foreignMaterials !== b.foreignMaterials) throw new Error(`Fabric: ${report.foreignMaterials} pools con material propio: el material es el de themeGroups (0 programas)`)
  if (report.matrixBytes > b.matrixBytes) throw new Error(`Fabric: ${report.matrixBytes} bytes de matrices > ${b.matrixBytes}`)
}

export function enforceFabricBudget(report: FabricReport, crashOnViolation: boolean, reportViolation: (message: string) => void = console.error) {
  try {
    assertFabricBudget(report)
    return true
  } catch (error) {
    if (crashOnViolation) throw error
    reportViolation(error instanceof Error ? error.message : String(error))
    return false
  }
}

/**
 * The report for a plan and the meshes built from it. `trianglesPerBox` is
 * READ from the geometry the pools draw (index.count / 3: the builder passes
 * it), so a geometry that grows is caught by the cap and not assumed away;
 * `balconies` are extra boxes of that same geometry (D5-2).
 */
export function fabricReportOf(
  lots: readonly unknown[],
  meshFacts: { pools: number; shadowCasters: number; textures: number; foreignMaterials: number; trianglesPerBox?: number; balconies?: number },
): FabricReport {
  const perBox = meshFacts.trianglesPerBox ?? FABRIC_BUDGET.trianglesPerLot
  const balconies = meshFacts.balconies ?? 0
  const boxes = lots.length + balconies
  const triangles = boxes * perBox
  return {
    lots: lots.length,
    pools: meshFacts.pools,
    trianglesPerLot: perBox,
    triangles,
    balconies,
    balconyTriangles: balconies * perBox,
    trianglesInViewMax: triangles,
    drawsInViewMax: meshFacts.pools,
    shadowCasters: meshFacts.shadowCasters,
    textures: meshFacts.textures,
    foreignMaterials: meshFacts.foreignMaterials,
    // 16 floats of matrix + 3 of colour, 4 bytes each.
    matrixBytes: boxes * (16 + 3) * 4,
  }
}
