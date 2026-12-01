// Pure, node-testable budget for the groves (D2-3, third commit). Explicit
// `.ts` imports: test/groveLayout.test.ts loads it under node's own runner.
import { GROVE_DRAWS_IN_VIEW, GROVE_TRIANGLES_IN_VIEW, type GroveLayout, northWestOf } from './groveLayout.ts'
// Moved to groveLayout.ts (the layout merges chunks against the same bound); re-exported for the builder and the test.
export { chunkSpheres, inViewBound, sightOcclusions, GROVE_VIEW_CUT, type ChunkSphere } from './groveLayout.ts'

/**
 * The acta's row for the groves (VEG-2 lifted only with this): ≤ 2 draws and
 * ≤ 18k triangles in view, ≤ 80k on the whole ring, nothing in the shadow
 * pass, no cut-out, no texture. Plus the two placement rules a mesh count
 * cannot see: every crown sunk below the ground, and every windbreak crown
 * on the north-west of its house.
 *
 * "In view" is a DESIGN bound, not one frame: from every 25 u of the line,
 * the chunks whose bounding sphere comes within the fog cut (the furthest
 * the draw-distance pass keeps anything, `DRAW_DISTANCE.hideBeyondFog` × the
 * longest open-air fog of the day), in any direction — so it holds for the
 * cab, the outside orbit and the platform camera alike.
 */
export const GROVE_BUDGET = {
  drawsInView: GROVE_DRAWS_IN_VIEW,
  trianglesInView: GROVE_TRIANGLES_IN_VIEW,
  trianglesRing: 80_000,
  shadowCasters: 0,
  alphaTest: 0,
  textures: 0,
  /** One material, shared with an existing pool: no new program. */
  materials: 1,
  /** Crowns whose base ring stands above the ground under it. */
  floating: 0,
  /** Windbreak crowns outside their house's north-west quadrant. */
  yashikiOffSide: 0,
  /** Crowns across a driver's sight line, real targets and the generic sweep (sightOcclusions). */
  occlusions: 0,
} as const

export interface GroveReport {
  chunks: number
  meshes: number
  crowns: number
  triangles: number
  trianglesPerChunkMax: number
  drawsInViewMax: number
  trianglesInViewMax: number
  shadowCasters: number
  alphaTest: number
  textures: number
  materials: number
  floating: number
  yashikiOffSide: number
  occlusions: number
  /** Groves planted, and the windbreak crowns among the crowns (dev report: is there any 屋敷林 at all?). */
  groves: number
  yashikiCrowns: number
}

/** The unit crown's base ring, in the crown's own frame (x, y, z) per vertex: what the vertex test sinks. */
export type BaseRing = readonly (readonly [number, number, number])[]

/** Crowns of a layout whose base ring is above the ground at any of its vertices. */
export function floatingCrowns(layout: GroveLayout, baseRing: BaseRing, groundAt: (x: number, z: number) => number): number {
  let floating = 0
  for (const c of layout.chunks) {
    for (const g of c.groves) {
      for (const k of g.crowns) {
        const cos = Math.cos(k.yaw)
        const sin = Math.sin(k.yaw)
        for (const [vx, vy, vz] of baseRing) {
          // three's rotation.y: x' = x cos + z sin, z' = −x sin + z cos.
          const lx = vx * k.rx
          const lz = vz * k.rz
          const x = k.x + lx * cos + lz * sin
          const z = k.z - lx * sin + lz * cos
          const y = k.y + vy * k.ry
          if (y > groundAt(x, z) - 1e-3) {
            floating++
            break
          }
        }
      }
    }
  }
  return floating
}

/** Windbreak crowns that are not on their house's north or west side. */
export function yashikiOffSide(layout: GroveLayout): number {
  let n = 0
  for (const c of layout.chunks) for (const g of c.groves) if (g.kind === 'yashiki' && g.house) for (const k of g.crowns) if (!northWestOf(g.house, k)) n++
  return n
}

export function assertGroveBudget(r: GroveReport) {
  const b = GROVE_BUDGET
  if (r.drawsInViewMax > b.drawsInView) throw new Error(`Groves: ${r.drawsInViewMax} draws en vista > ${b.drawsInView}`)
  if (r.trianglesInViewMax > b.trianglesInView) throw new Error(`Groves: ${r.trianglesInViewMax} triángulos en vista > ${b.trianglesInView}`)
  if (r.triangles > b.trianglesRing) throw new Error(`Groves: ${r.triangles} triángulos en el anillo > ${b.trianglesRing}`)
  if (r.shadowCasters !== b.shadowCasters) throw new Error(`Groves: ${r.shadowCasters} mallas en el pase de sombra != 0`)
  if (r.alphaTest !== b.alphaTest) throw new Error(`Groves: ${r.alphaTest} materiales con recorte != 0`)
  if (r.textures !== b.textures) throw new Error(`Groves: ${r.textures} texturas != 0`)
  if (r.materials > b.materials) throw new Error(`Groves: ${r.materials} materiales > ${b.materials}`)
  if (r.meshes !== r.chunks) throw new Error(`Groves: ${r.meshes} mallas para ${r.chunks} tramos: una por tramo`)
  if (r.floating !== b.floating) throw new Error(`Groves: ${r.floating} copas con la base sobre el suelo`)
  if (r.yashikiOffSide !== b.yashikiOffSide) throw new Error(`Groves: ${r.yashikiOffSide} copas de 屋敷林 fuera del lado norte/oeste`)
  if (r.occlusions !== b.occlusions) throw new Error(`Groves: ${r.occlusions} copas en una línea de visión del maquinista`)
}

/** The builder's call: in development it throws (the budget is a hard gate); in production it logs and the world goes on. */
export function enforceGroveBudget(report: GroveReport, crashOnViolation: boolean, reportViolation: (message: string) => void = console.error): boolean {
  try {
    assertGroveBudget(report)
    return true
  } catch (error) {
    if (crashOnViolation) throw error
    reportViolation(error instanceof Error ? error.message : String(error))
    return false
  }
}
