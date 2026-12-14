import { InstancedMesh, type Material, MathUtils, Mesh, Plane, Vector3, type Object3D } from 'three'
import { PLATFORM_GEOM } from './platformGeom.ts'

/**
 * A moving cutaway, not a second camera. Local planes clip only station shells
 * between the player's eye and the cars. The slab, the far side of the tracks
 * and the real shadow casters stay intact. All planes face out of the volume
 * (three cuts their negative intersection). No raycast or geometry changes.
 */
export class PlatformCutaway {
  private readonly planes = [new Plane(), new Plane(), new Plane(), new Plane()]
  private readonly across = new Vector3()
  private readonly along = new Vector3()
  private readonly offset = new Vector3()
  private readonly hosts = new Map<Material, Mesh>()
  readonly haloPlanes = new Float32Array(16)
  private enabled = false

  constructor(root: Object3D) {
    // Includes both LODs, the station glass and the three authored platforms.
    root.traverse(o => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return
      const group = o.userData.semanticGroup ?? ''
      if (!o.material.userData.platformBoard && !/^(stationkit-|platform-(lamp-|hanging-|led-|lantern|payphones)|art021-(susukino|nishiki)-station-|art023-nara-(station-opaque|light|snow)$)/.test(group)) return
      this.hosts.set(o.material, o)
    })
  }

  /** Warm the second program layout too. Share geometry, including the baked
   * attributes, without adding anything to the rendered scene. The thirty
   * dynamic texture boards all use the same shader. */
  warm(register: (host: Object3D) => void) {
    let board = false
    for (const [m, mesh] of this.hosts) {
      if (m.userData.platformBoard) {
        if (board) continue
        board = true
      }
      const variant = m.clone()
      variant.onBeforeCompile = m.onBeforeCompile
      variant.customProgramCacheKey = m.customProgramCacheKey
      variant.clipIntersection = !this.enabled
      variant.clippingPlanes = this.enabled ? null : this.planes
      register(mesh instanceof InstancedMesh
        ? new InstancedMesh(mesh.geometry, variant, 0)
        : new Mesh(mesh.geometry, variant))
    }
  }

  update(rail: Vector3, tangent: Vector3, eye: Vector3, length: number) {
    const z = this.along.set(tangent.x, 0, tangent.z).normalize()
    const x = this.across.set(z.z, 0, -z.x)
    const offset = this.offset.subVectors(eye, rail)
    if (offset.dot(x) < 0) x.negate()
    const side = offset.dot(x)
    const depth = offset.dot(z)
    const reach = length / 2 + 5
    const edge = PLATFORM_GEOM.inner - 1
    // A vertical opening keeps a column together with its soffit. Low arcs
    // can put the eye inside the station hall (roof at 10.44 in Fukuoka).
    // From higher up the cabin clears the hall, leaving only the eaves to cut.
    const clearance = 7.5 + 5 * (1 - MathUtils.smoothstep(offset.y, 9.5, 12.5))
    const far = side * Math.min(1.4, clearance / Math.max(1, offset.y - PLATFORM_GEOM.top))
    this.planes[0].set(x, -x.dot(rail) - edge).negate()
    this.planes[1].set(x, -x.dot(rail) - far)
    this.planes[2].set(z, -z.dot(rail) - Math.max(reach, depth + 2))
    this.planes[3].set(z, -z.dot(rail) + Math.max(reach, -depth + 2)).negate()
  }

  beforeRender(exterior: boolean) {
    // The billboards use a custom shader. Clip their centres rather than
    // leaving a point of light in mid-air where a lamp used to hang.
    if (exterior) {
      for (let i = 0; i < this.planes.length; i++) {
        const p = this.planes[i]
        p.normal.toArray(this.haloPlanes, 4 * i)
        this.haloPlanes[4 * i + 3] = p.constant
      }
    } else if (this.enabled) this.haloPlanes.fill(0)
    if (exterior === this.enabled) return
    this.enabled = exterior
    for (const m of this.hosts.keys()) {
      m.clipIntersection = exterior
      m.clippingPlanes = exterior ? this.planes : null
    }
  }
}
