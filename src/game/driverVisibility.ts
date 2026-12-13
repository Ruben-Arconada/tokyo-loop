import { Box3, Matrix4, Vector3, type Camera, type Mesh } from 'three'

// One box around the seat reaches from the top of the backrest to the
// tips of the shoes. Its empty front corner is in the windscreen view.
// Bound three sections on diagonal axes (y-z, y+z). This fits the slope
// of the seated figure from feet to knees to backrest, even in portrait.
function bodyBands(mesh: Mesh): Box3[] {
  const position = mesh.geometry.getAttribute('position')
  let min = Infinity, max = -Infinity
  for (let i = 0; i < position.count; i++) {
    const depth = position.getY(i) + position.getZ(i)
    min = Math.min(min, depth)
    max = Math.max(max, depth)
  }
  const bands = [new Box3(), new Box3(), new Box3()]
  const scale = bands.length / (max - min || 1)
  const point = new Vector3()
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), z = position.getZ(i)
    point.set(position.getX(i), y - z, y + z)
    const band = Math.min(bands.length - 1, Math.floor((point.z - min) * scale))
    bands[band].expandByPoint(point)
  }
  return bands.filter(box => !box.isEmpty())
}

/** Only the fixed shapes of this cab's seated figure. The jacket moves
 * with the waist, but its vertices are rigid in local coordinates. */
export class DriverVisibility {
  private readonly lower: Mesh
  private readonly jacket: Mesh
  private readonly lowerBands: Box3[]
  private readonly jacketBands: Box3[]
  private readonly viewProjection = new Matrix4()
  private readonly clip = new Matrix4()

  constructor(driver: { lowerBody: Mesh; jacket: Mesh }) {
    this.lower = driver.lowerBody
    this.jacket = driver.jacket
    this.lowerBands = bodyBands(this.lower)
    this.jacketBands = bodyBands(this.jacket)
  }

  /** Scene.onBeforeRender runs after camera and world matrices are current.
   * Other cameras keep three's own frustum test, including while paused. */
  beforeRender(camera: Camera | null) {
    if (camera) this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.lower.visible = !camera || this.inView(this.lower, this.lowerBands)
    this.jacket.visible = !camera || this.inView(this.jacket, this.jacketBands)
  }

  private inView(mesh: Mesh, bands: Box3[]): boolean {
    // Clip-space y + w >= 0 is the bottom edge of the actual lens, even
    // when shifted. Reject only if ALL bands miss that SAME half-space:
    // triangles spanning two bands cannot cross it either.
    const e = this.clip.multiplyMatrices(this.viewProjection, mesh.matrixWorld).elements
    // Apply the inverse change of coordinates to the plane coefficients.
    const x = e[1] + e[3], localY = e[5] + e[7], localZ = e[9] + e[11]
    const y = (localY - localZ) * 0.5, z = (localY + localZ) * 0.5
    const d = e[13] + e[15] + 0.01 // conservative margin for GPU rounding
    for (let i = 0; i < bands.length; i++) {
      const { min, max } = bands[i]
      if (x * (x < 0 ? min.x : max.x)
        + y * (y < 0 ? min.y : max.y)
        + z * (z < 0 ? min.z : max.z) + d >= 0) return true
    }
    return false
  }
}
