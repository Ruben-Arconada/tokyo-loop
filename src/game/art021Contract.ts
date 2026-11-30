/**
 * Pure, Node-testable contract for the 0.2.1 visual slice.
 *
 * The builders call these guards with their REAL post-merge reports. Keeping
 * the thresholds here lets the native test runner mutate pass/fail cases
 * without importing Three, Track or a browser scene.
 */

export const ART021_STATIONS = [2, 3] as const
export const ART021_MODEL_LOD_DISTANCE = 108

/**
 * The 3D-figure cut as a PROJECTED size rather than a distance.
 *
 * 108 u was tuned on the 0.2.3 lens (68° vertical) on the certified phone
 * (852×393 CSS at the shipped pixel-ratio cap of 2 → a 786 px drawing
 * buffer). There a 1.7 u figure covers ~9.2 device px at 108 u, and that is
 * the size at which it now changes representation, whatever the lens: the
 * fitted landscape framing magnifies the world ~1.3× and the cut moves out
 * with it (to ~139 u on that phone), instead of a sprite swapping for a
 * model in plain view, larger than it was tuned at.
 *
 * Clamped: never nearer than the 0.2.3 cut (a desktop at 1× must not lose the
 * figures it was verified with), and never past twice it (a big 2× monitor
 * would otherwise keep both stations in 3D from across the district; the
 * hybrid budget is fixed, but the switch exists to save those draws).
 */
export const ART021_MODEL_LOD = {
  /** The feature that has to read: a standing figure, in world units. */
  figureHeight: 1.7,
  /** Device px it covers at the cut: 1.7 × focal(68°, 786 px) / 108. */
  pixels: (1.7 * (786 / 2) / Math.tan((34 * Math.PI) / 180)) / ART021_MODEL_LOD_DISTANCE,
  minDistance: ART021_MODEL_LOD_DISTANCE,
  maxDistance: ART021_MODEL_LOD_DISTANCE * 2,
} as const

/** The cut distance for a lens whose focal length is `focalPx` device px (projectedSize.focalPixels). */
export function art021ModelLodDistance(focalPx: number) {
  if (!(focalPx > 0) || !Number.isFinite(focalPx)) return ART021_MODEL_LOD_DISTANCE
  const d = (ART021_MODEL_LOD.figureHeight * focalPx) / ART021_MODEL_LOD.pixels
  return Math.min(ART021_MODEL_LOD.maxDistance, Math.max(ART021_MODEL_LOD.minDistance, d))
}

export const ART021_BUDGET = {
  staticDrawsDay: 10,
  staticDrawsWinter: 12,
  staticTriangles: 50_000,
  hybridDraws: 6,
  hybridTriangles: 10_000,
  hybridFigures: 26,
} as const

export interface Art021StaticReport {
  stations: readonly string[]
  meshes: number
  triangles: number
  designDrawsDay: number
  designDrawsWinter: number
}

export interface Art021HybridReport {
  figures: number
  draws: number
  triangles: number
  stations: readonly number[]
  /** Close-range figures keep the wet-day wardrobe when their sprite disappears. */
  wetUmbrellas: boolean
}

/** Pure twin of the runtime LOD decision, kept here so the mobile contract can mutate it in Node. */
export function art021ModelMask(distance0Squared: number, distance1Squared: number, lodDistance: number = ART021_MODEL_LOD_DISTANCE) {
  const limit = lodDistance * lodDistance
  let mask = 0
  if (distance0Squared <= limit) mask |= 1
  if (distance1Squared <= limit) mask |= 2
  return mask
}

export function assertStaticArtBudget(report: Art021StaticReport) {
  if (report.designDrawsDay > ART021_BUDGET.staticDrawsDay) {
    throw new Error(`ArtPass021: ${report.designDrawsDay} draws de día > ${ART021_BUDGET.staticDrawsDay}`)
  }
  if (report.designDrawsWinter > ART021_BUDGET.staticDrawsWinter) {
    throw new Error(`ArtPass021: ${report.designDrawsWinter} draws en invierno > ${ART021_BUDGET.staticDrawsWinter}`)
  }
  if (report.triangles > ART021_BUDGET.staticTriangles) {
    throw new Error(`ArtPass021: ${report.triangles} triángulos > ${ART021_BUDGET.staticTriangles}`)
  }
}

export function assertHybridArtBudget(report: Art021HybridReport) {
  if (!report.wetUmbrellas) {
    throw new Error('HybridPassengers021: el LOD 3D pierde los paraguas de día mojado')
  }
  if (report.figures !== ART021_BUDGET.hybridFigures) {
    throw new Error(`HybridPassengers021: ${report.figures} figuras != ${ART021_BUDGET.hybridFigures}`)
  }
  if (report.draws > ART021_BUDGET.hybridDraws) {
    throw new Error(`HybridPassengers021: ${report.draws} draws > ${ART021_BUDGET.hybridDraws}`)
  }
  if (report.triangles > ART021_BUDGET.hybridTriangles) {
    throw new Error(`HybridPassengers021: ${report.triangles} triángulos > ${ART021_BUDGET.hybridTriangles}`)
  }
}

/**
 * Runtime builders know their REAL post-merge cost; unit tests do not. Keep
 * that valuable check without turning an art-budget regression into a blank
 * production screen: development fails loudly, production reports and keeps
 * the last playable scene alive.
 */
function enforceArtBudget(
  assertion: () => void,
  crashOnViolation: boolean,
  reportViolation: (message: string) => void = console.error,
) {
  try {
    assertion()
    return true
  } catch (error) {
    if (crashOnViolation) throw error
    const message = error instanceof Error ? error.message : String(error)
    reportViolation(message)
    return false
  }
}

export function enforceStaticArtBudget(
  report: Art021StaticReport,
  crashOnViolation: boolean,
  reportViolation?: (message: string) => void,
) {
  return enforceArtBudget(() => assertStaticArtBudget(report), crashOnViolation, reportViolation)
}

export function enforceHybridArtBudget(
  report: Art021HybridReport,
  crashOnViolation: boolean,
  reportViolation?: (message: string) => void,
) {
  return enforceArtBudget(() => assertHybridArtBudget(report), crashOnViolation, reportViolation)
}
