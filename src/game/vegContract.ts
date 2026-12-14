/**
 * Pure, Node-testable budget for the 0.2.4 railway corridor (WP-V, VEG-1
 * opaque). The acta's §2.4 row: ≤ 4 draws and ≤ 3.5k triangles in view,
 * nothing in the shadow pass, no alphaTest. C7 adds the material rule: the
 * kit's own vertex-colour material and nothing else — no texture, no new lit
 * material, no cut-out.
 *
 * "In view" is a DESIGN bound, not a sample of one frame: the maximum
 * number of chunks the visibility test can keep at once (see
 * `chunksInViewBound`), summed over the heaviest such set on the ring.
 * The live counters Trackside keeps (`peak*`) are reported beside it so a
 * probe can confirm the bound holds in practice.
 */

export const VEG_CORRIDOR_BUDGET = {
  drawsInView: 4,
  trianglesInView: 3_500,
  shadowCasters: 0,
  textures: 0,
  lights: 0,
  alphaTest: 0,
  /** One shared material: the kit's opaque vertex-colour Standard, same program as ArtPass023's edge. */
  materials: 1,
} as const

export interface VegCorridorReport {
  chunks: number
  meshes: number
  /** Whole ring, all chunks. */
  triangles: number
  trianglesPerChunkMax: number
  /** Most chunks the visibility test can keep at once. */
  drawsInViewMax: number
  /** Heaviest set of `drawsInViewMax` chunks, even when nonadjacent. */
  trianglesInViewMax: number
  /** Meshes with castShadow on. */
  shadowCasters: number
  textures: number
  lights: number
  /** Materials with alphaTest > 0, alphaToCoverage or transparency. */
  alphaTest: number
  materials: number
  hectometrePosts: number
  /** Farthest a chunk is kept, world units (projected-size cut, capped). */
  cutMax: number
}

export function assertVegCorridorBudget(report: VegCorridorReport) {
  const b = VEG_CORRIDOR_BUDGET
  if (report.drawsInViewMax > b.drawsInView) {
    throw new Error(`VegCorridor: ${report.drawsInViewMax} draws en vista > ${b.drawsInView}`)
  }
  if (report.trianglesInViewMax > b.trianglesInView) {
    throw new Error(`VegCorridor: ${report.trianglesInViewMax} triángulos en vista > ${b.trianglesInView}`)
  }
  if (report.shadowCasters !== b.shadowCasters) {
    throw new Error(`VegCorridor: ${report.shadowCasters} mallas en el pase de sombra != ${b.shadowCasters}`)
  }
  if (report.textures !== b.textures) {
    throw new Error(`VegCorridor: ${report.textures} texturas != ${b.textures}`)
  }
  if (report.lights !== b.lights) {
    throw new Error(`VegCorridor: ${report.lights} luces reales != ${b.lights}`)
  }
  if (report.alphaTest !== b.alphaTest) {
    throw new Error(`VegCorridor: ${report.alphaTest} materiales con recorte o mezcla != ${b.alphaTest}`)
  }
  if (report.materials > b.materials) {
    throw new Error(`VegCorridor: ${report.materials} materiales > ${b.materials}`)
  }
  if (report.meshes !== report.chunks) {
    throw new Error(`VegCorridor: ${report.meshes} mallas para ${report.chunks} tramos: una malla fusionada por tramo`)
  }
}

export function enforceVegCorridorBudget(
  report: VegCorridorReport,
  crashOnViolation: boolean,
  reportViolation: (message: string) => void = console.error,
) {
  try {
    assertVegCorridorBudget(report)
    return true
  } catch (error) {
    if (crashOnViolation) throw error
    reportViolation(error instanceof Error ? error.message : String(error))
    return false
  }
}
