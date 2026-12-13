import * as THREE from 'three'
import { DriverGestures, type DriverInput } from './driverGestures.ts'
import type { CabDoorControl } from './CabDoorControl.ts'

/** Handle measurements come from the rotating parts of the real desk. */
export interface Grip {
  pivot: THREE.Object3D
  spindle: number
  arm: number
}

// Each cross section runs through the centre of the cotton, with the two
// following radii measured across and through the hand respectively.
type Section = [x: number, y: number, z: number, width: number, height: number]
type Part = 'sleeve' | 'palm' | 'thumb' | 'tuck' | number // finger index
const cotton = 0xeeede6
const seam = 0xb7c4c6
const navy = 0x273c55
const wool = 0x16293e
const braid = 0xd8ad61
const SCALE = 0.84
// Mirrored into the left glove below. Both the loft and contact solver
// reference the same fingertip, including the scale of the hand.
const indexTip = new THREE.Vector3(-0.0895, 0.10, -0.224)
const leftTip = indexTip.clone().multiply(new THREE.Vector3(-SCALE, SCALE, SCALE))
const pressAngle = new THREE.Euler(0.18, -0.59, 0.11, 'YXZ')
const pressOffset = leftTip.clone().applyEuler(pressAngle)

/** One opaque vertex-coloured mesh per hand, including cuff and sleeve.
 * Sections follow the skeleton in the direction from the wrist to the tips.
 * Knuckles curl around the knob, with an opposing thumb on its inner side. */
function glove(right: boolean, point: boolean, crafted: boolean) {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = []
  const side = right ? 1 : -1
  const forward = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3()
  const light = new THREE.Vector3(-0.4, 0.81, -0.43).normalize()
  const shade = new THREE.Color()

  function loft(rows: Section[], tints: number | number[], part: Part, n = 8) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], a = rows[Math.max(i - 1, 0)], b = rows[Math.min(i + 1, rows.length - 1)]
      forward.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      // The thumb lies diagonally across the grip. A separate reference
      // direction keeps its cross sections from turning inside out.
      if (part === 'thumb') across.set(0, 0, 1)
      else across.set(1, 0, 0)
      up.crossVectors(across, forward).normalize()
      across.crossVectors(forward, up).normalize()
      shade.setHex(typeof tints === 'number' ? tints : tints[i])
      const offset = pos.length / 3
      for (let j = 0; j < n; ++j) {
        const angle = j * Math.PI * 2 / n
        const c = Math.cos(angle), s = Math.sin(angle)
        // The elbow pulls the folds on a slight bias. The braid and
        // starched shirt below it keep their own straight edges.
        const fold = crafted && part === 'sleeve' && i >= 2 && i <= 5
        const stretch = fold ? (i === 3 ? 0.012 : -0.006) * c : 0
        const x = c * row[3], y = s * row[4]
        pos.push(side * (row[0] + across.x * x + up.x * y), row[1] + across.y * x + up.y * y,
          row[2] + across.z * x + up.z * y + stretch)
        const nd = side * (c * across.x + s * up.x) * light.x +
          (c * across.y + s * up.y) * light.y + (c * across.z + s * up.z) * light.z
        // A little cool bounce beneath the fingers. Keep the seams and
        // thumb readable in ivory without blowing out the top of the fist.
        if (crafted) {
          // Soft skylight wraps the white cotton. Shade the narrow spaces
          // between fingers, the thumb crotch and the underside of the
          // grip. The raised index no longer shades the middle finger.
          const cottonBounce = part !== 'sleeve'
          let exposure = 1
          if (typeof part === 'number') {
            const raised = point && part === 0
            const neighbour = c < 0 ? part > 0 && !(point && part === 1) : part < 3 && !raised
            if (neighbour) exposure -= 0.44 * c ** 4
            if (!raised && i >= 5) exposure *= 0.69
            if (i === 3 || i === 6) exposure *= 0.88
          } else if (part === 'thumb') {
            exposure = i < 2 ? 0.68 : i >= 5 ? 0.58 : 0.91
          } else if (part === 'palm') {
            if (i > 7) exposure = 0.71
            if (i >= 4 && i <= 6 && c < 0) exposure -= 0.32 * c ** 4
          } else if (part === 'sleeve' && j === 5) exposure = 0.74
          // Blend the root into the back of the hand. The first hoop of
          // each digit is inside the palm, where a new lighting direction
          // would leave a hard-edged patch as the finger uncurls.
          let lightDot = nd
          if ((typeof part === 'number' || part === 'thumb') && i < 2) {
            const base = palm[part === 'thumb' ? 5 : 7]
            const palmX = (row[0] + across.x * x + up.x * y) / base[3]
            const palmY = (row[1] + across.y * x + up.y * y - base[1]) / base[4]
            const blend = i === 0 ? 1 : 0.62
            lightDot += (side * palmX * light.x + palmY * light.y - nd) * blend
            exposure += (1 - exposure) * blend
          }
          const diffuse = 0.16 + 0.84 * THREE.MathUtils.clamp((lightDot + 0.22) / 1.22, 0, 1)
          const k = exposure * diffuse
          const bounce = (1 - diffuse) * exposure
          rgb.push(shade.r * k, shade.g * k + bounce * (cottonBounce ? 0.035 : 0.003),
            shade.b * k + bounce * (cottonBounce ? 0.092 : 0.013))
        } else {
          const k = 0.28 + 0.68 * Math.max(0, nd) + 0.065 * s
          rgb.push(shade.r * k, shade.g * k + 0.002, shade.b * k + (1 - k) * 0.019)
        }
        if (i > 0) {
          const p = offset + j, q = offset + (j + 1) % n
          if (right) indices.push(p - n, p, q, p - n, q, q - n)
          else indices.push(p - n, q, p, p - n, q - n, q)
        }
      }
    }
  }

  // Wool sleeve, a narrow braid over the cuff and an ivory shirt showing.
  const sleeve: Section[] = [
    [0.09,-0.32,1.22,0.167,0.157], [0.05,-0.04,0.58,0.138,0.118],
    [0.03,0.018,0.43,0.126,0.113], [0.022,0.042,0.388,0.113,0.102],
    [0.018,0.046,0.352,0.123,0.108], [0.014,0.053,0.316,0.115,0.101],
    [0.013,0.055,0.313,0.116,0.102], [0.011,0.057,0.297,0.115,0.101],
    [0.01,0.058,0.295,0.113,0.10], [0.008,0.06,0.259,0.111,0.096],
    [0.008,0.06,0.252,0.107,0.092], [0.007,0.061,0.251,0.082,0.076],
    [0.006,0.062,0.25,0.082,0.076], [0.004,0.063,0.218,0.078,0.071],
    [0.003,0.064,0.215,0.06,0.055],
  ]
  const uniform = crafted
    ? [0x122135,0x293f5a,0x314866,0x1e3048,0x0d1d32,0x344964,
        0x14293e,0xb27c38,0xf1cc86,0xe0b363,0x976829,0x142539,
        0x304562,0x12243a,0x0d1828,0x8c9fae,0xf6f5ee,0x788b96]
    : [wool,navy,navy,wool,navy,navy,braid,braid,navy,navy,wool,wool,seam,0xdbe4ec,0x82919c]
  if (crafted) {
    // The gold braid is sewn on top of the wool. The thread turns
    // across each edge, and the sleeve casts a shadow on the shirt.
    sleeve.splice(7, 0, [0.012,0.055,0.31,0.117,0.103], [0.011,0.057,0.301,0.116,0.102])
    sleeve.splice(3, 0, [0.025,0.036,0.406,0.121,0.107])
  }
  // Palm and rolled hem. The last rows taper into the finger roots.
  const palm: Section[] = [
    [0,0.066,0.235,0.069,0.06], [0,0.067,0.204,0.073,0.061],
    [0,0.069,0.195,0.078,0.064], [0,0.07,0.187,0.073,0.06],
    [0,0.075,0.155,0.073,0.057], [0,0.078,0.107,0.093,0.061],
    [0,0.087,0.047,0.103,0.06], [0,0.084,-0.006,0.10,0.054],
    [-0.003,0.079,-0.036,0.093,0.045], [0,0.073,-0.052,0.065,0.026],
    [0,0.07,-0.058,0.001,0.001],
  ]
  const cloth = crafted ? 0xfbf9ef : cotton
  loft(sleeve, uniform, 'sleeve', 10)
  const palmStart = pos.length
  loft(palm, [cloth,crafted ? 0x84949f : seam,cloth,seam,cloth,cloth,cloth,cloth,0xe1e4df,seam,seam], 'palm', 10)
  // Three raised stitched tucks on the back of the glove.
  for (const k of [-1,0,1]) {
    if (crafted) {
      // The top of the ten-sided section is flat between vertices 2
      // and 3. Seat the folds on that chord rather than floating a
      // round thread over it. The hidden half pays for the cuff detail.
      for (let i = 4; i <= 7; i++) {
        const top = palmStart + (i * 10 + 2) * 3
        const end = i === 4 || i === 7
        const center = palm[i][0] + k * palm[i][3] * 0.246
        const height = pos[top + 1]
        const offset = pos.length / 3
        for (const j of [-1,0,1]) {
          pos.push(side * (center + j * (end ? 0.001 : 0.006)), height + (j ? -0.0004 : end ? 0.001 : 0.004), pos[top + 2])
          shade.setHex(j === 0 ? 0xfffef7 : j * side < 0 ? 0xb0bab9 : 0x748990)
          rgb.push(shade.r, shade.g, shade.b)
        }
        if (i > 4) for (let p = offset; p < offset + 2; p++) {
          if (right) indices.push(p - 3, p - 2, p, p, p - 2, p + 1)
          else indices.push(p - 3, p, p - 2, p, p + 1, p - 2)
        }
      }
      continue
    }
    const lift = k === 0 ? 0 : -0.004
    loft([
      [k*0.018,0.13+lift,0.147,0.001,0.001], [k*0.023,0.139+lift,0.11,0.0037,0.003],
      [k*0.031,0.147+lift,0.051,0.0036,0.003], [k*0.032,0.142+lift,0.021,0.001,0.001],
    ], 0xe1e5e3, 'tuck', 4)
  }

  for (let i=0;i<4;i++) {
    const x = (i - 1.5) * 0.047
    const radius = [0.026,0.027,0.025,0.021][i]
    const y = [0.094,0.097,0.089,0.075][i]
    const z = [-0.007,-0.013,-0.006,0.008][i]
    const spread = x * 1.06
    const extended = point && i === 0
    const rows: Section[] = [
      [x*(crafted ? 0.78 : 1),y,0.042,radius*0.9,radius*1.1],
      [x,y+0.006,z,radius*1.07,radius*1.25],
    ]
    if (extended) {
      rows.push(
        [x-0.004,0.106,-0.074,0.026,0.028], [x-0.008,0.113,-0.098,0.026,0.027],
        [x-0.012,0.115,-0.123,0.023,0.024], [x-0.017,0.111,-0.173,0.022,0.023],
        [x-0.019,0.105,-0.201,0.021,0.022], [x-0.019,0.102,-0.217,0.015,0.016],
        [indexTip.x,indexTip.y,indexTip.z,0.001,0.001])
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
    loft(rows, [crafted ? cloth : seam,cloth,cloth,0xfaf8f1,0xe3e6e1,cloth,seam,seam,seam], i)
  }

  loft([
    [-0.04,0.066,0.128,0.036,0.044], [crafted ? -0.062 : -0.074,0.05,0.088,0.045,0.043],
    [crafted ? -0.09 : -0.096,0.03,0.052,0.04,0.039], [-0.104,0.022,0.02,0.034,0.034],
    [-0.099,0.023,-0.014,0.031,0.033], [-0.086,0.029,-0.042,0.029,0.03],
    [-0.073,0.032,-0.054,0.02,0.021], [-0.062,0.032,-0.062,0.001,0.001]
  ], cloth, 'thumb')
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3))
  geo.setIndex(indices)
  return geo
}

/** Only the fingers change shape. Store and upload their span, including
 * the baked highlights which rotate with the uncurled finger joints. */
class GloveFlex {
  private readonly changes: {
    attr: THREE.BufferAttribute
    offset: number
    rest: Float32Array
    open: Float32Array
  }[] = []
  private curl = -0.5

  constructor(mesh: THREE.Mesh, right: boolean, crafted: boolean) {
    const closed = mesh.geometry
    const extended = glove(right, true, crafted)
    closed.computeBoundingSphere()
    extended.computeBoundingSphere()
    closed.boundingSphere!.union(extended.boundingSphere!)
    for (const name of ['position', 'color']) {
      const attr = closed.getAttribute(name) as THREE.BufferAttribute
      attr.setUsage(THREE.DynamicDrawUsage)
      const a = attr.array, b = extended.getAttribute(name).array
      let first = 0, end = a.length
      while (first < end && a[first] === b[first]) first++
      while (end > first && a[end - 1] === b[end - 1]) end--
      if (first < end) this.changes.push({
        attr, offset: first,
        rest: new Float32Array(a.subarray(first, end)),
        open: new Float32Array(b.subarray(first, end)),
      })
    }
    this.curl = 0
    extended.dispose()
  }

  set(curl: number): void {
    if (this.curl === curl) return
    this.curl = curl
    for (const { attr, offset, rest, open } of this.changes) {
      for (let i = 0; i < rest.length; i++) attr.array[offset + i] = rest[i] + curl * (open[i] - rest[i])
      attr.clearUpdateRanges()
      attr.addUpdateRange(offset, rest.length)
      attr.needsUpdate = true
    }
  }
}

/** Two moving foreground meshes separate from the cab furniture. The hand
 * sockets follow the damped handles in eye space, including during free look. */
export class CabDriver {
  readonly gestures = new DriverGestures()
  readonly group = new THREE.Group()
  readonly material = new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false, fog:false })
  readonly left: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly right: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly leftFlex: GloveFlex
  private readonly rightFlex: GloveFlex
  private readonly point = new THREE.Vector3()

  constructor(renderOrder: number, crafted = true) {
    this.left = new THREE.Mesh(glove(false, false, crafted), this.material)
    this.right = new THREE.Mesh(glove(true, false, crafted), this.material)
    this.leftFlex = new GloveFlex(this.left, false, crafted)
    this.rightFlex = new GloveFlex(this.right, true, crafted)
    this.group.userData.dynamic = true
    this.group.name = 'Driver'
    this.left.renderOrder = this.right.renderOrder = renderOrder
    this.left.scale.setScalar(SCALE)
    this.right.scale.setScalar(SCALE)
    this.group.add(this.left, this.right)
  }

  private atGrip(mesh: THREE.Mesh, grip: Grip) {
    mesh.position.set(0,grip.spindle,-grip.arm).applyQuaternion(grip.pivot.quaternion).add(grip.pivot.position)
  }

  update(dt: number, input: DriverInput, master: Grip, brake: Grip, light: THREE.Color, portrait: boolean, door?: CabDoorControl) {
    const lift = this.gestures.update(dt, input)
    if (!this.group.visible) return
    this.material.color.copy(light)
    this.atGrip(this.left, master)
    this.atGrip(this.right, brake)

    // The free hand operates the cab's spring switch while stopped. Leave
    // the right hand independent for the brake and the departure check.
    const reach = input.enabled && door ? this.gestures.doorReach : 0
    door?.update(input.enabled ? this.gestures.doorDepth : 0, this.gestures.doorCommand)
    const yaw = -0.24 - 0.20 * master.pivot.rotation.y
    this.left.rotation.set(
      THREE.MathUtils.lerp(0.06, pressAngle.x, reach),
      THREE.MathUtils.lerp(yaw, pressAngle.y, reach),
      THREE.MathUtils.lerp(0.09, pressAngle.z, reach), 'YXZ',
    )
    if (reach > 0 && door) {
      this.point.copy(door.contact).sub(pressOffset)
      this.left.position.lerp(this.point, reach)
      const clear = Math.sin(Math.PI * reach)
      this.left.position.y += clear * 0.14
      this.left.position.z += clear * 0.075
    }
    this.leftFlex.set(THREE.MathUtils.smoothstep(reach, 0.13, 0.84))

    // Uncurl the index once the glove has cleared the handle, then lower
    // the wrist into the very same socket, even if the brake is moving.
    if (portrait) this.point.set(0.174, -0.25, -1.22)
    else this.point.set(0.425, -0.20, -1.145)
    this.right.position.lerp(this.point, lift)
    const arc = Math.sin(Math.PI * lift)
    // Swing the elbow out past the route display in landscape. In portrait
    // tuck it in so the finger clears the on-screen traction slider.
    this.right.position.x += arc * (portrait ? -0.03 : 0.15)
    this.right.position.y += arc * (portrait ? 0.085 : 0.045)
    this.right.position.z += arc * (portrait ? 0 : 0.08)
    this.right.rotation.set(
      0.06 + (portrait ? 0.56 : 0.44) * lift,
      0.24 - 0.20 * brake.pivot.rotation.y + (portrait ? 0.09 : 0.615) * lift,
      -0.09 - (portrait ? 0.21 : 0.12) * lift, 'YXZ',
    )
    this.rightFlex.set(THREE.MathUtils.smoothstep(lift, 0.18, 0.82))
  }

  dispose() {
    this.left.geometry.dispose()
    this.right.geometry.dispose()
    this.material.dispose()
  }
}
