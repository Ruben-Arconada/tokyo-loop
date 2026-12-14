import * as THREE from 'three'
import type { Track } from './Track.ts'
import { junctionFrame } from './junctionLayout.ts'
import { rushFactor } from './PassengerFlow.ts'
import { facingColumn, stridePose, travellerRow } from './travellerPoses.ts'

// Four separate pavements, one on each side of the road and railway.
// Distances along a closed walk. Stagger the pairs, keeping the first seven
// places on each pavement spread out even on the last train of the night.
const STARTS = [0, 14, 25, 39, 50, 59, 76, 5, 33, 78, 16, 54]
const SPEED = [1.32, 1.12, 1.47, 1.23]
const COUNT = STARTS.length * 4
const RADIUS = 1.14
const STRAIGHT = 41 // |z| 18 to 59, with room for the turn clear of both kerbs
const HALF = STRAIGHT + Math.PI * RADIUS
const REACH = 205

/** One local draw reusing the passenger quad, shader, clock and wet/dry
 * sheet. No entries in StreetLife or its simulation / upload ranges. */
export class JunctionCrowd {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly basis: THREE.Matrix4['elements']
  private readonly bounds: THREE.Sphere
  private readonly offset = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly misc = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2)
  private readonly drawing?: THREE.InstancedBufferAttribute

  constructor(track: Track, source: JunctionCrowd['mesh'], walkMode: number) {
    const e = this.basis = junctionFrame(track).elements
    this.bounds = new THREE.Sphere(new THREE.Vector3(e[12], .5, e[14]), 64)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = source.geometry.index
    geo.setAttribute('position', source.geometry.attributes.position)
    geo.setAttribute('uv', source.geometry.attributes.uv)
    geo.setAttribute('aOffset', this.offset)
    geo.setAttribute('aMisc', this.misc)
    const data = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3)
    geo.setAttribute('aData', data)
    geo.setAttribute('aModel', new THREE.InstancedBufferAttribute(new Uint8Array(COUNT), 1))
    if (source.geometry.hasAttribute('aDrawing')) {
      this.drawing = new THREE.InstancedBufferAttribute(new Int8Array(COUNT * 2), 2).setUsage(THREE.DynamicDrawUsage)
      geo.setAttribute('aDrawing', this.drawing)
    } else this.misc.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < COUNT; i++) {
      const row = (i * 3 + (i >> 2) * 5) & 7
      data.setXYZ(i, row, walkMode, (i * .618) % 1)
      this.misc.setXY(i, .91 + (i * 7 % 17) * .01, 1)
      this.drawing?.setXY(i, 0, travellerRow(row, i, SPEED[i & 3]))
    }
    geo.instanceCount = 0
    geo.boundingSphere = this.bounds
    this.mesh = new THREE.Mesh(geo, source.material)
    this.mesh.name = 'tokyo-junction-pedestrians'
    this.mesh.userData.dynamic = true
    this.mesh.visible = false
  }

  update(time: number, hour: number, eye: THREE.Vector3, frustum: THREE.Frustum) {
    const geo = this.mesh.geometry
    if (eye.distanceToSquared(this.bounds.center) > REACH * REACH) {
      this.mesh.visible = false
      geo.instanceCount = 0
      return
    }
    // Sample the arrival curve only on entry: no pedestrians appear or
    // vanish in a shot when the clock crosses an hour or the eye turns.
    if (!geo.instanceCount) geo.instanceCount = 28 + Math.floor(20 * rushFactor(hour))
    this.mesh.visible = frustum.intersectsSphere(this.bounds)
    if (!this.mesh.visible) return

    const e = this.basis
    const drawing = this.drawing
    for (let i = 0; i < geo.instanceCount; i++) {
      const side = i & 3
      const sx = side & 1 ? -1 : 1, sz = side & 2 ? -1 : 1
      // Same speed within each loop keeps gaps constant, including through
      // the turns. Fit every lane inside |x| 10.3–13.8 and |z| 16–61.
      const distance = time * SPEED[side] + STARTS[i >> 2] + side * 19.7
      const s = distance % HALF
      const direction = distance % (2 * HALF) < HALF ? 1 : -1
      const angle = Math.max(0, s - STRAIGHT) / RADIUS
      const sin = Math.sin(angle), cos = Math.cos(angle)
      const x = sx * (12.05 + (i * 11 % 9 - 4) * .045 + direction * RADIUS * cos)
      const z = sz * (38.5 + direction * (Math.min(s, STRAIGHT) - STRAIGHT / 2 + RADIUS * sin))
      const wx = e[12] + e[0] * x + e[8] * z
      const wz = e[14] + e[2] * x + e[10] * z
      this.offset.setXYZ(i, wx, -.32, wz)

      const dx = -sx * direction * sin, dz = sz * direction * cos
      const bearing = facingColumn(e[0] * dx + e[8] * dz, e[2] * dx + e[10] * dz,
        eye.x - wx, eye.z - wz, drawing?.getX(i) ?? 0)
      if (drawing) drawing.setX(i, stridePose(bearing, distance * 5.2))
      else this.misc.setY(i, bearing < 0 ? -1 : 1)
    }
    this.offset.needsUpdate = true
    const pose = drawing ?? this.misc
    pose.needsUpdate = true
  }
}
