import * as THREE from 'three'
import { DriverGestures, type DriverInput } from './driverGestures.ts'

/** Handle measurements come from the rotating parts of the real desk. */
export interface Grip {
  pivot: THREE.Object3D
  spindle: number
  arm: number
}

// Each cross section runs through the centre of the cotton, with the two
// following radii measured across and through the hand respectively.
type Section = [x: number, y: number, z: number, width: number, height: number]
const cotton = 0xf3f1e8
const seam = 0xc3cdd0
const navy = 0x253951
const wool = 0x16293e
const braid = 0xe9bf72

/** One opaque vertex-coloured mesh per hand, including cuff and sleeve.
 * Sections follow the skeleton in the direction from the wrist to the tips.
 * Knuckles curl around the knob, with an opposing thumb on its inner side. */
function glove(right: boolean, point: boolean) {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = []
  const side = right ? 1 : -1
  const forward = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3()
  const light = new THREE.Vector3(-0.4, 0.81, -0.43).normalize()
  const shade = new THREE.Color()

  function loft(rows: Section[], tints: number | number[], n = 8, thumb = false) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], a = rows[Math.max(i - 1, 0)], b = rows[Math.min(i + 1, rows.length - 1)]
      forward.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      // The thumb lies diagonally across the grip. A separate reference
      // direction keeps its cross sections from turning inside out.
      if (thumb) across.set(0, 0, 1)
      else across.set(1, 0, 0)
      up.crossVectors(across, forward).normalize()
      across.crossVectors(forward, up).normalize()
      shade.setHex(typeof tints === 'number' ? tints : tints[i])
      const offset = pos.length / 3
      for (let j = 0; j < n; ++j) {
        const angle = j * Math.PI * 2 / n
        const c = Math.cos(angle), s = Math.sin(angle)
        const x = c * row[3], y = s * row[4]
        pos.push(side * (row[0] + across.x * x + up.x * y), row[1] + across.y * x + up.y * y,
          row[2] + across.z * x + up.z * y)
        const nd = side * (c * across.x + s * up.x) * light.x +
          (c * across.y + s * up.y) * light.y + (c * across.z + s * up.z) * light.z
        const k = 0.38 + 0.63 * Math.max(0, nd) + 0.07 * s
        rgb.push(shade.r * k, shade.g * k + 0.002, shade.b * k + (1 - k) * 0.019)
        if (i > 0) {
          const p = offset + j, q = offset + (j + 1) % n
          if (right) indices.push(p - n, p, q, p - n, q, q - n)
          else indices.push(p - n, q, p, p - n, q - n, q)
        }
      }
    }
  }

  // Wool sleeve, a narrow braid over the cuff and an ivory shirt showing.
  loft([
    [0.09,-0.20,0.89,0.155,0.145], [0.05,-0.04,0.58,0.138,0.118],
    [0.03,0.018,0.43,0.126,0.113], [0.022,0.042,0.388,0.113,0.102],
    [0.018,0.046,0.352,0.123,0.108], [0.014,0.053,0.316,0.115,0.101],
    [0.013,0.055,0.313,0.116,0.102], [0.011,0.057,0.297,0.115,0.101],
    [0.01,0.058,0.295,0.113,0.10], [0.008,0.06,0.259,0.111,0.096],
    [0.008,0.06,0.252,0.107,0.092], [0.007,0.061,0.251,0.082,0.076],
    [0.006,0.062,0.25,0.082,0.076], [0.004,0.063,0.218,0.078,0.071],
    [0.003,0.064,0.215,0.06,0.055],
  ], [wool,navy,navy,wool,navy,navy,braid,braid,navy,navy,wool,wool,seam,0xdbe4ec,0x82919c], 10)

  // Palm and rolled hem. The last rows taper into the finger roots.
  loft([
    [0,0.066,0.235,0.069,0.06], [0,0.067,0.204,0.073,0.061],
    [0,0.069,0.195,0.078,0.064], [0,0.07,0.187,0.073,0.06],
    [0,0.075,0.155,0.073,0.057], [0,0.078,0.107,0.093,0.061],
    [0,0.087,0.047,0.103,0.06], [0,0.084,-0.006,0.10,0.054],
    [-0.003,0.079,-0.036,0.093,0.045], [0,0.073,-0.052,0.065,0.026],
    [0,0.07,-0.058,0.001,0.001],
  ], [cotton,seam,cotton,seam,cotton,cotton,cotton,cotton,0xe1e4df,seam,seam], 10)
  // Three raised stitched tucks on the back of the glove.
  for (const k of [-1,0,1]) {
    const lift = k === 0 ? 0 : -0.004
    loft([
      [k*0.018,0.13+lift,0.147,0.001,0.001], [k*0.023,0.139+lift,0.11,0.0037,0.003],
      [k*0.031,0.147+lift,0.051,0.0036,0.003], [k*0.032,0.142+lift,0.021,0.001,0.001],
    ], 0xe1e5e3, 4)
  }

  for (let i=0;i<4;i++) {
    const x = (i - 1.5) * 0.047
    const radius = [0.026,0.027,0.025,0.021][i]
    const y = [0.094,0.097,0.089,0.075][i]
    const z = [-0.007,-0.013,-0.006,0.008][i]
    const spread = x * 1.06
    const extended = point && i === 0
    const rows: Section[] = [
      [x,y,0.042,radius*0.9,radius*1.1],
      [x,y+0.006,z,radius*1.07,radius*1.25],
    ]
    if (extended) {
      rows.push(
        [x-0.004,0.106,-0.074,0.026,0.028], [x-0.008,0.113,-0.098,0.026,0.027],
        [x-0.012,0.115,-0.123,0.023,0.024], [x-0.017,0.111,-0.173,0.022,0.023],
        [x-0.019,0.105,-0.201,0.021,0.022], [x-0.019,0.102,-0.217,0.015,0.016],
        [x-0.019,0.100,-0.224,0.001,0.001])
    } else {
      const dz = z + (point ? 0.02 : 0)
      rows.push(
        [spread,y-0.003,dz-0.049,radius,radius*1.10],
        [spread,y-0.018,dz-0.076,radius,radius*1.05],
        [spread,y-0.047,dz-0.088,radius*0.95,radius],
        [x,y-0.083,dz-0.083,radius*0.94,radius],
        [x*0.92,y-0.108,dz-0.056,radius*0.9,radius*0.94],
        [x*0.86,y-0.115,dz-0.038,radius*0.75,radius*0.8],
        [x*0.83,y-0.118,dz-0.026,0.001,0.001])
    }
    loft(rows, [seam,cotton,cotton,0xfaf8f1,0xe3e6e1,cotton,seam,seam,seam])
  }

  loft([
    [-0.04,0.066,0.128,0.036,0.044], [-0.074,0.05,0.088,0.045,0.043],
    [-0.096,0.03,0.052,0.04,0.039], [-0.104,0.022,0.02,0.034,0.034],
    [-0.099,0.023,-0.014,0.031,0.033], [-0.086,0.029,-0.042,0.029,0.03],
    [-0.073,0.032,-0.054,0.02,0.021], [-0.062,0.032,-0.062,0.001,0.001]
  ], cotton, 8, true)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3))
  geo.setIndex(indices)
  return geo
}

/** Two moving foreground meshes separate from the cab furniture. The hand
 * sockets follow the damped handles in eye space, including during free look. */
export class CabDriver {
  readonly gestures = new DriverGestures()
  readonly group = new THREE.Group()
  readonly material = new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false, fog:false })
  readonly left = new THREE.Mesh(glove(false,false),this.material)
  readonly right = new THREE.Mesh(glove(true,false),this.material)
  private readonly rest: Float32Array
  private readonly raised: Float32Array
  private lastCurl = 0
  private readonly point = new THREE.Vector3()
  private readonly pose = new THREE.Vector3()

  constructor(renderOrder: number) {
    this.group.userData.dynamic = true
    this.group.name = 'Driver'
    this.left.renderOrder = this.right.renderOrder = renderOrder
    this.left.scale.setScalar(0.91)
    this.right.scale.setScalar(0.91)
    this.group.add(this.left, this.right)
    const raised = glove(true, true)
    const position = this.right.geometry.getAttribute('position') as THREE.BufferAttribute
    position.setUsage(THREE.DynamicDrawUsage)
    this.rest = new Float32Array(position.array)
    this.raised = new Float32Array(raised.getAttribute('position').array)
    // A curled finger is closer to the wrist. Cover both endpoints when
    // the renderer culls the moving hand in a narrow portrait view.
    this.right.geometry.computeBoundingSphere()
    raised.computeBoundingSphere()
    this.right.geometry.boundingSphere!.union(raised.boundingSphere!)
    raised.dispose()
  }

  private atGrip(mesh: THREE.Mesh, grip: Grip) {
    mesh.position.set(0,grip.spindle,-grip.arm).applyQuaternion(grip.pivot.quaternion).add(grip.pivot.position)
  }

  update(dt: number, input: DriverInput, master: Grip, brake: Grip, light: THREE.Color, portrait: boolean) {
    const lift = this.gestures.update(dt,input)
    this.material.color.copy(light)
    this.atGrip(this.left,master)
    this.atGrip(this.right,brake)
    this.left.rotation.set(0.06, -0.29 - 0.15 * master.pivot.rotation.y, 0.09, 'YXZ')
    // Uncurl the index once the glove has cleared the handle, then lower
    // the wrist into the very same socket, even if the brake is moving.
    this.point.set(portrait ? 0.225 : 0.465, portrait ? -0.30 : -0.26, -1.16)
    this.pose.copy(this.right.position).lerp(this.point, lift)
    this.pose.y += Math.sin(Math.PI * lift) * 0.085
    this.pose.x += Math.sin(Math.PI * lift) * (portrait ? 0.0 : 0.075)
    this.right.position.copy(this.pose)
    this.right.rotation.set(0.06 + 0.56 * lift, 0.29 - 0.15 * brake.pivot.rotation.y + (portrait ? 0.07 : 0.50) * lift, -0.09 - 0.21 * lift, 'YXZ')
    const curl = THREE.MathUtils.smoothstep(lift,0.18,0.82)
    if (this.lastCurl !== curl) {
      const attr = this.right.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i=0; i<this.rest.length; i++) {
        if (this.rest[i] !== this.raised[i]) attr.array[i] = this.rest[i] + curl * (this.raised[i] - this.rest[i])
      }
      attr.needsUpdate = true
      this.lastCurl = curl
    }
  }

  dispose() {
    this.left.geometry.dispose()
    this.right.geometry.dispose()
    this.material.dispose()
  }
}
