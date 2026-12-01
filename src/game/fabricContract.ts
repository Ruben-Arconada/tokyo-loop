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
}

export function assertFabricBudget(report: FabricReport) {
  const b = FABRIC_BUDGET
  if (report.lots > b.lots) throw new Error(`Fabric: ${report.lots} lotes > ${b.lots}`)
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

/** The report for a plan and the meshes built from it. */
export function fabricReportOf(
  lots: readonly unknown[],
  meshFacts: { pools: number; shadowCasters: number; textures: number; foreignMaterials: number },
): FabricReport {
  const triangles = lots.length * FABRIC_BUDGET.trianglesPerLot
  return {
    lots: lots.length,
    pools: meshFacts.pools,
    trianglesPerLot: FABRIC_BUDGET.trianglesPerLot,
    triangles,
    trianglesInViewMax: triangles,
    drawsInViewMax: meshFacts.pools,
    shadowCasters: meshFacts.shadowCasters,
    textures: meshFacts.textures,
    foreignMaterials: meshFacts.foreignMaterials,
    // 16 floats of matrix + 3 of colour, 4 bytes each.
    matrixBytes: lots.length * (16 + 3) * 4,
  }
}
