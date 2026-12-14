import * as THREE from 'three'

/** Shoulder centres in the moving waist frame. The sleeves supply the deltoids. */
export const DRIVER_SHOULDER = Object.freeze({ x: 0.326, y: 0.696, z: 0 })

const HIP_Y = -1.10
const HIP_Z = 0.04
// Top of the floor lining in the driver's eye frame.
const FLOOR = -1.95 + 0.11 / 2

export const SEATED = { hipY: HIP_Y, hipZ: HIP_Z, floor: FLOOR }

type Cut = [y: number, z: number, width: number, depth: number, color: number, bend?: number, x?: number]
type Point = [x: number, y: number, z: number]

// Each section runs across a garment. Rotating its depth axis through
// the knee lets the pressed front crease go from shin to thigh seamlessly.
const pressed = [0, 0.16, 0.67, 1.23, 1.9, 2.53, Math.PI, 3.75, 4.38, 5.05, 5.61, 6.12]
const shape = (t: number, power: number) => Math.sign(t) * Math.pow(Math.abs(t), power)

class Tailor {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly indices: number[] = []
  private readonly shade = new THREE.Color()

  get vertexCount() { return this.positions.length / 3 }

  private vertex(x: number, y: number, z: number, hex: number, gain = 1) {
    this.shade.setHex(hex).multiplyScalar(gain)
    this.colors.push(this.shade.r, this.shade.g, this.shade.b)
    return this.positions.push(x, y, z) / 3 - 1
  }

  loft(cuts: Cut[], sides: number, power = 1, crease = false) {
    const start = this.positions.length / 3
    for (const [k, [y, z, w, d, color, angle = 0, x = 0]] of cuts.entries()) {
      const along = Math.sin(angle), across = Math.cos(angle)
      for (let i = 0; i < sides; i++) {
        const a = crease ? pressed[i] : 2 * Math.PI * i / sides
        const u = Math.sin(a), v = Math.cos(a)
        const ridge = crease && i === 0 ? 1.01 + 0.015 * Math.abs(Math.cos(angle * 2)) : 1
        const r = d * shape(v, power) * ridge
        // Front window, sky and a weaker fill from the left. Baked on
        // construction. The cab's hour multiplier is shared by all parts.
        const skylight = 0.61 + 0.39 * v + 0.14 * v * along - 0.14 * u
        const exposure = crease && i === 1 ? 0.84 : crease && !i ? 1.23 : 1
        this.vertex(x + w * shape(u, power), y + r * along, z - r * across, color,
          Math.max(0.23, skylight) * exposure)
        if (!k) continue
        const a0 = start + sides * (k - 1) + i
        const a1 = start + sides * (k - 1) + (i + 1) % sides
        this.indices.push(a0, a0 + sides, a1 + sides, a0, a1 + sides, a1)
      }
    }
    const last = start + sides * (cuts.length - 1)
    for (let i = 1; i < sides - 1; i++) {
      this.indices.push(start, start + i, start + i + 1, last, last + i + 1, last + i)
    }
  }

  // A convex panel facing forward. Winding follows the visible side of
  // the cloth, even on mirrored lapels and the brim of the cap.
  panel(color: number, ...points: Point[]) {
    const area = points.reduce((sum, [x, y], i) => {
      const next = points[(i + 1) % points.length]
      return sum + x * next[1] - y * next[0]
    }, 0)
    if (area > 0) points.reverse()
    const first = this.positions.length / 3
    for (const p of points) this.vertex(...p, color)
    for (let i = 2; i < points.length; i++) this.indices.push(first, first + i - 1, first + i)
  }

  stud(x: number, y: number, z: number, w: number, h: number, color: number) {
    const centre = this.vertex(x, y, z - w * 0.5, color, 1.18)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      this.vertex(x + w * Math.sin(a), y + h * Math.cos(a), z, color, 0.63 + 0.36 * Math.cos(a))
      this.indices.push(centre, centre + i + 1, centre + (i + 1) % 8 + 1)
    }
  }

  mesh(name: string, material: THREE.MeshBasicMaterial, order: number) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.renderOrder = order
    return mesh
  }
}

function trousers(t: Tailor) {
  for (const side of [-1, 1]) {
    const foot = 0.26 * side
    const knee = 0.238 * side
    const dz = side * 0.034
    // Black lace-ups with rounded toe, welt, instep and a narrow ankle.
    t.loft([
      [FLOOR, -0.73 + dz, 0.103, 0.204, 0x12141a, 0, foot],
      [FLOOR + 0.032, -0.73 + dz, 0.111, 0.209, 0x383435, 0, foot],
      [FLOOR + 0.055, -0.73 + dz, 0.106, 0.206, 0x141820, 0, foot],
      [FLOOR + 0.106, -0.732 + dz, 0.096, 0.195, 0x343b47, 0, foot],
      [FLOOR + 0.169, -0.668 + dz, 0.088, 0.115, 0x222836, 0, foot],
      [FLOOR + 0.209, -0.65 + dz, 0.076, 0.093, 0x141924, 0, foot],
    ], 8, 0.74)

    for (let lace = 0; lace < 3; lace++) {
      const y = FLOOR + 0.123 + lace * 0.014
      const z = -0.893 + dz + lace * 0.029
      t.panel(0x44434a, [foot-0.047,y,z], [foot+0.047,y,z],
        [foot+0.047,y+0.004,z+0.01], [foot-0.047,y+0.004,z+0.01])
    }
    // One foot rests a little farther forward. Folds gather at the
    // ankle and run obliquely off the knee towards the outside seam.
    t.loft([
      [-1.718, -0.66 + dz, 0.121, 0.132, 0x142034, 0, foot],
      [-1.697, -0.661 + dz, 0.126, 0.133, 0x2a405a, 0.04, foot],
      [-1.645, -0.663 + dz, 0.114, 0.117, 0x1d2b40, -0.045, foot],
      [-1.42, -0.677 + dz, 0.129, 0.125, 0x24364e, 0, knee],
      [-1.294, -0.692 + dz, 0.124, 0.121, 0x1b2b42, -0.03, knee],
      [-1.236, -0.71 + dz, 0.139, 0.128, 0x2d455f, 0.12, knee],
      [-1.141, -0.686 + dz, 0.148, 0.136, 0x344c66, 0.57, knee],
      [-1.073, -0.619 + dz, 0.154, 0.134, 0x354e6b, 1.08, knee],
      [-1.048, -0.538 + dz, 0.155, 0.132, 0x273b54, 1.51, knee],
      [-1.058, -0.477 + dz, 0.158, 0.145, 0x304863, 1.64, side * 0.227],
      [-1.069, -0.436 + dz, 0.155, 0.132, 0x263953, 1.65, side * 0.221],
      [-1.084, -0.29 + dz, 0.164, 0.151, 0x2d435e, 1.54, side * 0.199],
      [-1.092, -0.182 + dz, 0.171, 0.154, 0x1f3146, 1.52, side * 0.178],
      [HIP_Y, HIP_Z + 0.106, 0.165, 0.152, 0x121f32, Math.PI / 2, side * 0.147],
    ], pressed.length, 0.92, true)
  }
}

function seat(t: Tailor) {
  // Cast foot, adjustable steel pedestal and a moss-green moquette
  // cushion. The pale piping turns around the edge below the thighs.
  t.loft([
    [FLOOR, 0, 0.315, 0.28, 0x19282b],
    [FLOOR + 0.043, 0, 0.31, 0.275, 0x52605c],
    [FLOOR + 0.08, 0, 0.115, 0.115, 0x2e4144],
    [-1.52, 0, 0.103, 0.103, 0x697471],
    [-1.4, 0, 0.09, 0.09, 0x283739],
  ], 6)
  t.loft([
    [-1.43, -0.063, 0.389, 0.344, 0x192f32],
    [-1.392, -0.063, 0.428, 0.36, 0x284745],
    [-1.31, -0.063, 0.436, 0.367, 0x3e615b],
    [-1.292, -0.063, 0.44, 0.369, 0x799081],
    [-1.245, -0.063, 0.4, 0.341, 0x37534c],
  ], 12, 0.38)
  t.loft([
    [-1.36, 0.271, 0.373, 0.082, 0x1e3636],
    [-0.88, 0.3, 0.405, 0.102, 0x30504c],
    [-0.52, 0.344, 0.378, 0.094, 0x476761],
    [-0.482, 0.344, 0.365, 0.095, 0x6a8377],
    [-0.45, 0.344, 0.322, 0.077, 0x455b52],
  ], 8, 0.45)
}

function jacket(t: Tailor) {
  // Waist-local coordinates. The coat is closed over the belt and
  // broadens under the arms before turning in towards the shirt collar.
  t.loft([
    [-0.047, 0, 0.293, 0.207, 0x111f31],
    [0.07, -0.024, 0.326, 0.225, 0x1e3048],
    [0.145, -0.037, 0.332, 0.235, 0x2d455f],
    [0.171, -0.034, 0.319, 0.213, 0x16293e],
    [0.213, -0.031, 0.325, 0.219, 0x2a405a],
    [0.32, -0.018, 0.304, 0.19, 0x263953],
    [0.54, 0.007, 0.342, 0.2, 0x293f5a],
    [0.7, 0.021, 0.364, 0.176, 0x314866],
    [0.791, 0.019, 0.303, 0.133, 0x334c68],
    [0.82, 0.035, 0.173, 0.115, 0x25394f],
  ], 12, 0.74)

  // The shirt and tie follow the arch of the chest in short panels.
  // A single face would cut through the coat as the driver leans over.
  const rows = [
    // y, z, shirt half-width, tie half-width
    [0.813, -0.104, 0.106, 0.04],
    [0.758, -0.145, 0.092, 0.022],
    [0.652, -0.18, 0.075, 0.029],
    [0.538, -0.203, 0.048, 0.036],
    [0.43, -0.212, 0.008, 0.005],
  ]
  for (let i = 1; i < rows.length; i++) {
    const [y0, z0, a0, b0] = rows[i - 1]
    const [y1, z1, a1, b1] = rows[i]
    t.panel(0xebece5, [-a0,y0,z0], [a0,y0,z0], [a1,y1,z1], [-a1,y1,z1])
    const knot = i === 1 ? 0.018 : 0.006
    t.panel(i === 1 ? 0xb14743 : 0x923036, [-b0,y0,z0 - knot], [b0,y0,z0 - knot],
      [b1,y1,z1 - knot], [-b1,y1,z1 - knot])
  }
  for (const side of [-1, 1]) {
    const p = (x: number, y: number, z: number): Point => [x * side, y, z]
    t.panel(0xfffcf4, p(0.117,0.815,-0.112), p(0.068,0.717,-0.172), p(0.031,0.807,-0.126))
    t.panel(0x425a79, p(0.116,0.815,-0.109), p(0.229,0.739,-0.137),
      p(0.163,0.69,-0.155), p(0.071,0.64,-0.201))
    t.panel(0x354e6d, p(0.089,0.679,-0.189), p(0.216,0.665,-0.151),
      p(0.015,0.412,-0.218), p(0,0.43,-0.221))
    t.panel(0x162739, p(0.216,0.665,-0.151), p(0.219,0.641,-0.154),
      p(0.021,0.391,-0.214), p(0.015,0.412,-0.218))
    // Pocket flaps.
    t.panel(0x324961, p(0.127,0.301,-0.218), p(0.264,0.31,-0.152),
      p(0.264,0.264,-0.163), p(0.125,0.251,-0.234))
  }
  // Shallow rounded buttons set into the coat. From the eye the rim
  // is seen almost edge-on, so a flat disc would float off the wool.
  for (const [y,z] of [[0.38,-0.205], [0.27,-0.227], [0.145,-0.27]]) {
    t.loft([
      [y,z - 0.007,0.017,0.017,0xe7be72,Math.PI / 2],
      [y,z + 0.014,0.019,0.019,0x966933,Math.PI / 2],
    ], 8)
  }
  // Domed brass service pin on the left lapel, with an enamel centre.
  t.loft([
    [0.606,-0.196,0.008,0.008,0x195953,Math.PI / 2,-0.123],
    [0.606,-0.193,0.019,0.019,0xf2c376,Math.PI / 2,-0.123],
    [0.606,-0.172,0.019,0.019,0x825c31,Math.PI / 2,-0.123],
  ], 6)
}

function face(t: Tailor) {
  // The head stays out of the first-person view. Outside, the collar
  // follows the jacket and only the face and cap turn towards the platform.
  t.loft([
    [0.787,0.047,0.086,0.084,0xc38963],
    [0.977,0.048,0.086,0.09,0xd39872],
  ], 8)
  t.loft([
    [0.771,0.019,0.31,0.149,0x293f5a],
    [0.814,0.015,0.237,0.116,0x344d68],
    [0.855,0.018,0.126,0.11,0x263753],
  ], 12, 0.8)
  t.loft([
    [0.823,0.02,0.117,0.106,0xc0c6c1],
    [0.858,0.018,0.109,0.103,0xe9ebe5],
    [0.88,0.017,0.103,0.105,0xfcf9f0],
  ], 12)
  t.panel(0xf2f2eb, [-0.057,0.868,-0.089], [0.057,0.868,-0.089],
    [0.118,0.81,-0.108], [-0.118,0.81,-0.108])
  const first = t.vertexCount
  t.loft([
    [0.936,-0.014,0.059,0.087,0xd89370],
    [0.977,0.008,0.100,0.122,0xeab28a],
    [1.052,0.017,0.136,0.139,0xeeb995],
    [1.143,0.019,0.14,0.142,0xf1c39f],
    [1.205,0.024,0.128,0.137,0xdead88],
  ], 14, 0.85)
  t.loft([
    [0.976,0.114,0.086,0.044,0x302a29],
    [1.046,0.092,0.121,0.072,0x2a272b],
    [1.161,0.049,0.15,0.125,0x201e24],
    [1.197,0.039,0.14,0.134,0x191b22],
  ], 12)
  for (const side of [-1, 1]) {
    t.loft([
      [1.021,0.02,0.012,0.015,0xc78567,0,side * 0.137],
      [1.068,0.018,0.024,0.027,0xe8a982,0,side * 0.137],
      [1.09,0.018,0.017,0.017,0xeec29c,0,side * 0.137],
    ], 8)
    // A taper in front of the ear reads as hair in profile, even through
    // the side sash.
    t.loft([
      [1.052,-.013,.007,.009,0x382a26,0,side * .134],
      [1.118,-.022,.012,.026,0x28232a,0,side * .138],
      [1.168,.016,.018,.062,0x1e1e26,0,side * .133],
    ], 4)
    t.stud(side * 0.055, 1.095, -0.12, 0.012, 0.016, 0x241d1c)
    t.stud(side * 0.055 - .004, 1.101, -0.128, 0.004, 0.005, 0xfff8ea)
    t.stud(side * 0.058, 1.13, -0.119, 0.029, 0.005, 0x382829)
  }
  t.loft([
    [1.034,-.121,.012,.009,0xb86e54],
    [1.044,-.131,.016,.019,0xe9a17c],
    [1.091,-.118,.009,.006,0xf4c59f],
  ], 4)
  for (const side of [-1, 1]) {
    t.panel(0x8c4336, [0,1.008,-0.118], [0.028 * side,1.012,-0.119],
      [0.028 * side,1.007,-0.119], [0,1.002,-0.118])
  }
  t.loft([
    [1.16,0.022,0.15,0.155,0x121f32],
    [1.195,0.022,0.161,0.169,0x1e2a44],
    [1.199,0.022,0.162,0.17,0x151f30],
    [1.201,0.022,0.163,0.171,0xe5b955],
    [1.218,0.022,0.164,0.173,0xb48335],
    [1.22,0.022,0.166,0.174,0x1e2a44],
    [1.274,0.004,0.197,0.191,0x283e59],
    [1.308,0.004,0.163,0.146,0x3e5671],
  ], 14)
  t.loft([
    [1.15,-0.106,0.149,0.134,0x101827,0.12],
    [1.168,-0.106,0.152,0.136,0x233349,0.12],
  ], 12)
  t.loft([
    [1.246,-0.184,0.025,0.025,0xe8be6f,Math.PI / 2],
    [1.246,-0.15,0.025,0.025,0xaa7937,Math.PI / 2],
  ], 12)
  // The headmark in miniature on the service cap.
  t.stud(0, 1.246, -.185, .019, .019, 0x9c3025)
  t.panel(0xffefd0, [-.016,1.239,-.196], [.002,1.256,-.196], [.016,1.239,-.196])
  t.panel(0x12263a, [-.016,1.239,-.197], [-.006,1.248,-.197], [.005,1.243,-.197], [.016,1.239,-.197])
  return first
}

export class SeatedDriver {
  readonly group = new THREE.Group()
  readonly torso = new THREE.Group()
  readonly head = new THREE.Group()
  readonly lowerBody: THREE.Mesh
  readonly jacket: THREE.Mesh
  readonly portrait: THREE.Mesh
  readonly faceStart: number
  readonly seatStart: number
  private readonly uniform = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false })

  constructor(renderOrder: number) {
    this.group.userData.dynamic = true
    this.group.name = 'Seated driver'
    this.torso.name = 'Waist'
    this.torso.position.set(0, HIP_Y, HIP_Z)
    this.group.add(this.torso)
    this.head.name = 'Head and cap'
    this.head.visible = false
    this.torso.add(this.head)
    const lower = new Tailor(), coat = new Tailor(), portrait = new Tailor()
    trousers(lower)
    this.seatStart = lower.vertexCount
    seat(lower)
    jacket(coat)
    this.faceStart = face(portrait)
    this.lowerBody = lower.mesh('Seat and legs', this.uniform, renderOrder)
    this.jacket = coat.mesh('Uniform jacket', this.uniform, renderOrder)
    this.group.add(this.lowerBody)
    this.torso.add(this.jacket)
    this.portrait = portrait.mesh('Driver portrait', this.uniform, renderOrder)
    this.head.add(this.portrait)
  }

  update(light: THREE.Color, pitch: number, roll: number, sway: number) {
    this.uniform.color.copy(light)
    // Follow part of the inertial nod, never a camera pan. Feet remain on
    // the floor and the shoulders move about the same point as the jacket.
    this.torso.rotation.set(-0.54 * pitch, 0, -0.52 * roll - 0.48 * sway, 'ZXY')
    this.head.visible = false
  }

  dispose() {
    this.group.removeFromParent()
    this.group.traverse(obj => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose()
    })
    this.uniform.dispose()
  }
}
