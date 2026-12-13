import * as THREE from 'three'

type V = [number, number, number]
type Rib = [number, number, number, number, number] // centreline + radii
const white = 0xead6b7,
  ink = 0x24171b,
  hoof = 0x422c2a

/** One indexed skin. The little sections follow the spine, hock or muzzle, rather
 * than scaling a family of spheres. Bind positions stay fixed in the buffer. */
export class SikaShape {
  private p: number[] = []
  private c: number[] = []
  private b: number[] = []
  private coarse: number[] = []
  private fine: number[] = []
  private i = this.coarse
  private uv: number[] = []
  detail(enable: boolean) {
    this.i = enable ? this.fine : this.coarse
  }
  bone = 0
  snow = false
  private powder: number[] = []
  spill = 0
  private light: number[] = []
  private color = new THREE.Color()

  private vertex(x: number, y: number, z: number, col: number, k: number, snowRatio = 1) {
    this.p.push(x, y, z)
    this.color.setHex(col).multiplyScalar(k)
    this.c.push(this.color.r, this.color.g, this.color.b)
    this.b.push(this.bone)
    this.light.push(Math.round(255 * this.spill))
    this.powder.push(this.snow ? Math.round(255 * snowRatio) : 0)
    this.uv.push(0.82, 0.19)
  }

  // Ordered tail → muzzle or foot → crown. Ring zero lies along +Z.
  loft(up: boolean, n: number, col: number, ribs: Rib[], underside = col) {
    for (let j = 0; j < ribs.length; j++) {
      const [x, y, z, a, b] = ribs[j]
      const start = this.b.length
      for (let k = 0; k < n; k++) {
        const angle = (k * 2 * Math.PI) / n
        const s = Math.sin(angle),
          t = Math.cos(angle)
        const light = (up ? 0.57 + (j / ribs.length) * 0.53 : 0.86 - 0.315 * s) + 0.1 * t
        this.vertex(
          up ? x + a * s : x,
          up ? y : y - a * s,
          z + b * t,
          (up ? s > 0.62 : s > 0.5) ? underside : col,
          light,
          j / (ribs.length - 1),
        )
        if (j) {
          const u = start + k,
            v = start + ((k + 1) % n)
          this.i.push(u - n, v - n, u, v - n, v, u)
        }
      }
      if (!j || j === ribs.length - 1)
        for (let k = 1; k < n - 1; k++) {
          if (j) this.i.push(start, start + k, start + k + 1)
          else this.i.push(start, start + k + 1, start + k)
        }
    }
  }

  // Flat contact, rather than a hidden second shell below each hoof.
  contact(x: number, y: number, z: number, rx: number, rz: number, c: number, n: number) {
    const start = this.b.length
    for (let i = 0; i < n; i++) {
      const t = (2 * Math.PI * i) / n
      this.vertex(x + rx * Math.sin(t), y, z + rz * Math.cos(t), c, 1, 0.29)
      if (i >= 2) this.i.push(start, start + i - 1, start + i)
    }
  }

  bead([x, y, z]: V, [a, b, c]: V, col: number, n = 6) {
    this.loft(true, n, col, [
      [x, y - b, z, 0.4 * a, 0.4 * c],
      [x, y, z, a, c],
      [x, y + b, z, 0.4 * a, 0.4 * c],
    ])
  }

  // Two fans for subpixel spots, leaves and petals. No hidden caps.
  facet([x, y, z]: V, [a, b, c]: V, col: number, sides = 5) {
    const start = this.b.length
    this.vertex(x, y, z + c, col, 1)
    this.vertex(x, y, z - c, col, 0.78)
    for (let k = 0; k < sides; k++) {
      const t = (k * 2 * Math.PI) / sides
      this.vertex(x + a * Math.cos(t), y + b * Math.sin(t), z, col, 0.84 + 0.24 * Math.sin(t))
      const u = start + 2 + k,
        v = start + 2 + ((k + 1) % sides)
      this.i.push(start, u, v, start + 1, v, u)
    }
  }

  box([x, y, z]: V, [w, h, d]: V, c: number) {
    const start = this.b.length
    for (const j of [-1, 1])
      for (const [a, b] of [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ])
        this.vertex(x + a * w * 0.5, y + j * h * 0.5, z + b * d * 0.5, c, j === 1 ? 1 : 0.66, j === 1 ? 1 : 0)
    this.i.push(
      start,
      start + 2,
      start + 1,
      start,
      start + 3,
      start + 2,
      start + 4,
      start + 5,
      start + 6,
      start + 4,
      start + 6,
      start + 7,
    )
    for (let k = 0; k < 4; k++) {
      const u = start + k,
        v = start + ((k + 1) % 4)
      this.i.push(u, v, u + 4, v, v + 4, u + 4)
    }
  }

  panel([x, y, z]: V, width: number, height: number, u: number, v: number, w: number, h: number) {
    const a = this.b.length
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      this.vertex(x + width * i, y + height * j, z, 0xffffff, 1)
      this.uv[this.uv.length - 2] = (u + i * w) / 256
      this.uv[this.uv.length - 1] = 1 - (v + (1 - j) * h) / 256
    }
    this.i.push(a, a + 1, a + 2, a, a + 2, a + 3)
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('joint', new THREE.Uint8BufferAttribute(this.b, 1))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('powder', new THREE.Uint8BufferAttribute(this.powder, 1, true))
    g.setAttribute('stallLight', new THREE.Uint8BufferAttribute(this.light, 1, true))
    g.setIndex(this.coarse.concat(this.fine))
    // Skin in bind space. Smooth normals only once, then store signed bytes
    // alongside the packed joints. Articulated parts rotate them on the GPU.
    g.computeVertexNormals()
    const n = g.getAttribute('normal')
    const packed = new Int8Array(n.count * 3)
    for (let i = 0; i < packed.length; i++) packed[i] = Math.round(n.array[i] * 127)
    g.setAttribute('normal', new THREE.Int8BufferAttribute(packed, 3, true))
    return { geometry: g, coarse: this.coarse.length, full: g.index!.count }
  }
}

/** Local +X looks at the senbei, with the fawn scaled at the root. */
export function sika(m: SikaShape, joint: number, young: boolean) {
  const fur = young ? 0xc48756 : 0xae6c40,
    flank = young ? 0xd0915a : 0xb9774c
  m.bone = joint
  m.snow = true
  m.contact(0, 0.01, 0, 0.94, 0.417, 0x414f33, 10)
  m.snow = false
  m.spill = 0.27
  m.loft(
    false,
    12,
    fur,
    [
      [-0.87, 1.37, 0, 0.13, 0.15],
      [-0.78, 1.35, 0, 0.34, 0.29],
      [-0.56, 1.32, 0, 0.455, 0.36],
      [-0.16, 1.26, 0, 0.435, 0.35],
      [0.26, 1.27, 0, 0.43, 0.34],
      [0.54, 1.32, 0, 0.42, 0.335],
      [0.71, 1.36, 0, 0.33, 0.26],
      [0.81, 1.44, 0, 0.16, 0.14],
    ],
    white,
  )
  for (const d of [-1, 1]) {
    const z = d * 0.19
    for (const hind of [true, false]) {
      const x = hind ? -0.59 - d * 0.11 : 0.54 + d * 0.105
      const k = hind ? x - 0.075 : x - 0.015,
        h = hind ? -0.55 : 0.51
      m.loft(true, 6, d === 1 ? fur : 0x89573f, [
        [x, 0.07, z, 0.057, 0.058],
        [x - 0.03, 0.19, z, 0.07, 0.07],
        [k, 0.53, z, 0.067, 0.067],
        [k + 0.018, 0.6, z, 0.08, 0.08],
        [h + (hind ? 0.07 : 0), 0.96, z, hind ? 0.15 : 0.102, 0.111],
        [h, 1.26, z, hind ? 0.24 : 0.155, 0.152],
        [h, 1.45, z, 0.13, 0.11],
      ])
      // Flattened contact around each hoof stays dark even on snow.
      m.spill = 0
      m.contact(x, 0.022, z, 0.155, 0.106, 0x30332b, 6)
      m.spill = 0.27
      m.loft(true, 5, hoof, [
        [x + 0.032, 0, z, 0.113, 0.078],
        [x + 0.026, 0.075, z, 0.1, 0.074],
        [x, 0.13, z, 0.068, 0.064],
      ])
    }
    m.detail(true)
    for (let j = 0; j < 8; j++) {
      const x = -0.68 + (j % 4) * 0.26 + (j > 3 ? 0.12 : 0)
      const y = (j > 3 ? 1.32 : 1.505) + (x < -0.32 ? 0.045 : 0) + 0.025 * Math.cos(j * 2.7)
      const r = j % 3 === 0 ? 0.054 : 0.041
      const zz = (j > 3 ? 0.335 : 0.275) - (x < -0.57 ? 0.024 : 0)
      m.facet([x, y, d * (zz + 0.022)], [r * 1.22, r, 0.029], 0xf3ddbd, 6)
    }
    m.detail(false)
  }
  m.loft(false, 7, white, [
    [-0.99, 1.3, 0, 0.044, 0.04],
    [-0.91, 1.44, 0, 0.113, 0.115],
    [-0.8, 1.54, 0, 0.087, 0.089],
  ])
  m.spill = 0.39
  m.bone = joint + 1
  m.loft(
    true,
    10,
    flank,
    [
      [0.5, 1.26, 0, 0.24, 0.21],
      [0.56, 1.52, 0, 0.298, 0.277],
      [0.64, 1.76, 0, 0.228, 0.2],
      [0.72, 2.025, 0, 0.18, 0.18],
      [0.79, 2.19, 0, 0.165, 0.159],
    ],
    white,
  )
  m.spill = 0.52
  m.bone = joint + 2
  m.loft(
    false,
    12,
    flank,
    [
      [0.567, 2.24, 0, 0.102, 0.127],
      [0.66, 2.24, 0, 0.245, 0.224],
      [0.845, 2.226, 0, 0.307, 0.277],
      [1.02, 2.202, 0, 0.246, 0.242],
      [1.115, 2.148, 0, 0.17, 0.183],
      [1.32, 2.08, 0, 0.116, 0.147],
      [1.368, 2.077, 0, 0.078, 0.115],
    ],
    white,
  )
  m.bead([1.345, 2.126, 0], [0.091, 0.072, 0.126], ink, 8)
  for (const d of [-1, 1]) {
    m.loft(true, 7, ink, [
      [0.996, 2.183, d * 0.261, 0.043, 0.023],
      [0.996, 2.223, d * 0.266, 0.078, 0.037],
      [0.996, 2.285, d * 0.267, 0.088, 0.044],
      [0.996, 2.331, d * 0.264, 0.062, 0.032],
      [0.997, 2.35, d * 0.252, 0.042, 0.022],
    ])
    m.detail(true)
    m.bead([1.027, 2.299, d * 0.299], [0.028, 0.028, 0.018], 0xffffff)
    m.bead([0.958, 2.394, d * 0.202], [0.099, 0.028, 0.034], white)
    m.detail(false)
    if (!young) {
      m.loft(true, 6, 0x68402c, [
        [0.77, 2.458, d * 0.115, 0.07, 0.065],
        [0.736, 2.607, d * 0.14, 0.046, 0.048],
        [0.675, 2.773, d * 0.205, 0.041, 0.039],
        [0.625, 2.9, d * 0.215, 0.014, 0.017],
      ])
      m.loft(true, 5, 0x89543a, [
        [0.72, 2.634, d * 0.159, 0.046, 0.039],
        [0.832, 2.78, d * 0.196, 0.012, 0.014],
      ])
    }
    m.bone = joint + 3
    m.loft(
      true,
      8,
      fur,
      [
        [0.725, 2.365, d * 0.163, 0.071, 0.062],
        [0.689, 2.51, d * 0.301, 0.117, 0.137],
        [0.637, 2.633, d * 0.423, 0.089, 0.104],
        [0.595, 2.714, d * 0.505, 0.016, 0.018],
      ],
      0xf8b891,
    )
    m.bone = joint + 2
  }
  m.spill = 0
}
