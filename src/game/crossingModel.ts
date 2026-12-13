import * as THREE from 'three'
import { GATE_X } from './fumikiri.ts'
import { RAIL_OFFSET, BALLAST_SECTION } from './trackBed.ts'
import { groundHeightAt } from './Track.ts'

// +X is the driver's left, +Z follows the train. The tilted parent frame
// follows the railway grade. Across it the deck ramps down off the ballast.
const deck = 0.074
const shoulder = BALLAST_SECTION.crownHalf
export function roadHeight(x: number) {
  const edge = groundHeightAt(1, 7) - 1 + 0.055
  return deck + (edge - deck) * THREE.MathUtils.clamp((Math.abs(x) - shoulder) / 3.2, 0, 1)
}

export const HINGE_Z = 3.78
export const HINGE_Y = roadHeight(GATE_X) + 1.09
export function crossingModel() {
  const vertices: number[] = [],
    colors: number[] = [],
    lamps: number[] = [],
    joints: number[] = [],
    indices: number[] = []
  const tint = new THREE.Color()
  const yellow = 0xffc42b,
    rubber = 0x252731,
    white = 0xf0eacb
  // Local axes of a rectangular piece. All hardware and paint, including
  // the two movable arms (1, 2), share a single indexed buffer.
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    paint: number,
    lamp = 0,
    joint = 0,
    rx = 0,
    ry = 0,
    slope = 0,
  ) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ'))
    const corners: number[][] = []
    for (let k = 0; k < 8; k++) {
      const v = new THREE.Vector3(k & 1 ? w / 2 : -w / 2, k & 2 ? h / 2 : -h / 2, k & 4 ? l / 2 : -l / 2)
      v.applyMatrix4(m)
      corners.push([x + v.x, y + v.y + slope * v.x, z + v.z])
    }
    tint.setHex(paint)
    function face(a: number, b: number, c: number, d: number, f: number) {
      const i = lamps.length
      for (const id of [a, b, c, d]) {
        vertices.push(...corners[id])
        colors.push(tint.r * f, tint.g * f, tint.b * f)
        lamps.push(lamp)
        joints.push(joint)
      }
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    face(2, 6, 7, 3, 1)
    if (h < 0.021) return
    face(0, 1, 5, 4, 0.46)
    face(0, 4, 6, 2, 0.75)
    face(1, 3, 7, 5, 0.88)
    face(0, 2, 3, 1, 0.91)
    face(4, 5, 7, 6, 0.69)
  }
  function strip(a: number, b: number, z: number, width: number, c: number, raised = 0, h = 0.014) {
    const y0 = roadHeight(a),
      y1 = roadHeight(b)
    block((a + b) / 2, (y0 + y1 - h) / 2 + raised, z, Math.abs(b - a), h, width, c, 0, 0, 0, 0, (y1 - y0) / (b - a))
  }
  // Grooved rubber panels round the rails leave both polished heads visible.
  const inside = RAIL_OFFSET - 0.105,
    outside = RAIL_OFFSET + 0.105
  strip(-inside, inside, 0, 7.6, 0x514f4a, 0, 0.115)
  for (const s of [-1, 1]) {
    strip(s * outside, s * shoulder, 0, 7.6, 0x66635e, 0, 0.115)
    for (let k = 0; k < 11; ++k) {
      const z = (k - 5) * 0.696
      strip(s * outside, s * shoulder, z, 0.035, 0x363539, 0.006)
      if (s === 1) strip(-inside, inside, z, 0.035, 0x302f2a, 0.006)
    }
    strip(s * shoulder, s * 6.2, 0, 7.6, 0x57595b, 0, 0.12)
    strip(s * 6.2, s * 24, 0, 7.6, 0x555861, 0, 0.1)
    for (const edge of [-3.23, 3.23]) {
      strip(s * shoulder, s * 6.2, edge, 0.13, white, 0.014)
      strip(s * 6.2, s * 19.7, edge, 0.13, white, 0.014)
      strip(s * 7.5, s * 24, edge * 1.14, 0.28, 0xaca99f, 0.105, 0.17)
      for (let k = 0; k < 5; k++) {
        const z = edge * 1.14
        block(s * (8.8 + 2.36 * k), roadHeight(9) + 0.43, z, 0.115, 0.85, 0.115, 0xe3ded3)
        block(s * (8.8 + 2.36 * k), roadHeight(9) + 0.76, z, 0.15, 0.104, 0.135, 0xff9a22, 4)
        if (k < 4) block(s * (9.98 + 2.36 * k), roadHeight(9) + 0.55, z, 2.4, 0.225, 0.084, 0xd4d7ce)
      }
    }
    strip(s * 6.2, s * 19.6, 0, 0.14, 0xf0ad44, 0.013)
    strip(s * 7.03, s * 7.45, 1.63 * s, 3.08, white, 0.017)

    // Short, shaded covered lanes at the crest. Vehicle recycling is
    // inside these approaches, behind the fascia and away from the stop.
    const curb = roadHeight(12)
    for (const edge of [-1, 1]) {
      block(21.85 * s, curb + 1.53, edge * 3.59, 4.28, 3.06, 0.49, 0x797872)
      block(19.62 * s, curb + 1.56, edge * 3.54, 0.34, 3.12, 0.64, 0xa9a397)
      for (let j = 0; j < 5; j++)
        block(19.44 * s, curb + 0.14 + j * 0.245, edge * 3.54, 0.05, 0.245, 0.35, j % 2 ? rubber : yellow)
    }
    block(s * 21.75, curb + 3.16, 0, 4.52, 0.38, 7.96, 0x8e8d85)
    block(s * 19.43, curb + 3.07, 0, 0.31, 0.43, 8.05, 0xb4afa2)
    block(s * 19.2, curb + 3.31, 0, 0.16, 0.12, 8.22, 0x403f40)
    block(s * 23.99, curb + 1.48, 0, 0.06, 3.04, 7.26, 0x161924)
    strip(s * 19.69, s * 24, 0, 7, 0x272a31, 0.021)

    // A tea warehouse and a tiled passage on opposite sides of the
    // railway. The overhanging beams put the change of lane in shade.
    const timber = 0x594236,
      tile = 0x36434a
    if (s === 1) {
      block(21.75, curb + 4.23, 0, 4.52, 1.96, 7.88, 0xe2d6b8)
      block(19.44, curb + 4.22, 0, 0.113, 1.08, 6.65, timber)
      for (let j = -3; j <= 3; j++) {
        block(
          19.37,
          curb + 4.22,
          j * 0.9,
          0.05,
          0.79,
          0.78,
          j === 1 || j === 2 ? 0xc99f68 : 0x293639,
          j === 1 || j === 2 ? 4 : 0,
        )
        block(19.3, curb + 4.22, j * 0.9, 0.05, 0.86, 0.046, timber)
      }
      for (const z of [-3.61, 3.61]) block(19.42, curb + 4.12, z, 0.17, 2.1, 0.14, timber)
      block(19.27, curb + 3.33, 0, 0.69, 0.15, 8.35, timber)
      block(21.7, curb + 5.23, 0, 5.55, 0.18, 8.42, tile)
      block(21.7, curb + 5.39, 0, 4.93, 0.19, 7.98, 0x546061)
    } else {
      block(-21.7, curb + 3.64, 0, 4.48, 0.9, 7.75, 0x6a4635)
      block(-21.7, curb + 4.11, 0, 5.6, 0.18, 8.6, tile)
      block(-21.7, curb + 4.27, 0, 4.93, 0.18, 8.04, 0x566270)
      for (let j = -5; j <= 5; j++) block(-19.42, curb + 3.64, j * 0.68, 0.18, 0.84, 0.13, 0xa5724c)
    }
    block(19.58 * s, curb + 2.873, 0, 0.25, 0.08, 2.15, 0xffdb94, 4)
    for (const k of [-1, 1]) {
      block(s * 19.3, curb + 1.94, k * 3.54, 0.17, 0.7, 0.25, 0xf6ce88, 4)
      block(s * 19.3, curb + 2.32, k * 3.54, 0.3, 0.08, 0.37, timber)
    }

    // Japanese black-tipped saltire, striped staff and alternating red lenses.
    // Turn the lamp cluster slightly towards the arriving driver.
    const x = s * 6.39,
      z = s * 3.88
    const yaw = s * 0.85
    block(x, curb + 0.14, z, 0.58, 0.28, 0.59, 0x777569)
    for (let j = 0; j < 14; j++) block(x, curb + 0.34 + j * 0.253, z, 0.147, 0.26, 0.147, j % 2 ? rubber : yellow)
    const head = (u: number, y: number, v: number, w: number, h: number, l: number, c: number, fx = 0, tilt = 0) =>
      block(
        x + s * Math.cos(yaw) * u + Math.sin(yaw) * v,
        curb + y,
        z - s * Math.sin(yaw) * u + Math.cos(yaw) * v,
        w,
        h,
        l,
        c,
        fx,
        0,
        tilt,
        yaw,
      )
    for (const k of [-1, 1]) {
      head(0.12, 3.43, 0, 0.118, 0.218, 1.86, yellow, 4, 0.75 * k)
      for (const t of [-1, 1]) head(0.12, 3.43 - 0.548 * k * t, 0.588 * t, 0.135, 0.223, 0.275, rubber, 0, 0.75 * k)
      head(0.14, 2.47, 0.42 * k, 0.32, 0.5, 0.5, rubber)
      head(0.332, 2.47, 0.42 * k, 0.19, 0.367, 0.38, 0x951d16, k === 1 ? 5 : 6)
      head(0.31, 2.73, 0.42 * k, 0.54, 0.056, 0.55, rubber)
    }
    head(0.08, 2.49, 0, 0.15, 0.137, 1.47, rubber)
    const joint = s === 1 ? 1 : 2
    block(s * GATE_X, curb + 0.19, s * HINGE_Z, 0.69, 0.38, 0.72, 0x83827a)
    block(s * GATE_X, curb + 0.78, s * HINGE_Z, 0.54, 0.96, 0.53, yellow)
    block(s * GATE_X, HINGE_Y, s * HINGE_Z, 0.64, 0.41, 0.61, rubber)
    block(s * GATE_X, HINGE_Y, s * HINGE_Z - 0.317, 0.24, 0.21, 0.035, 0xa42a24, 7)
    // Arms are in pivot space. A small rake towards the road keeps the
    // alternating bands legible from the cab as well as from the pavement.
    for (let i = 0; i < 12; i++)
      block(0, 0, -s * (i + 0.5) * 0.313, 0.171, 0.172, 0.315, i % 2 ? rubber : yellow, i % 2 ? 0 : 4, joint)
    for (const a of [1.035, 2.3, 3.59]) {
      block(0, -0.045, -s * a, 0.205, 0.211, 0.167, 0xe34525, 7, joint)
      block(0, -0.285, -s * a, 0.06, 0.327, 0.072, 0xe8c95e, 4, joint)
    }
    block(0, 0, s * 0.38, 0.246, 0.25, 0.77, 0x474846, 0, joint)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('lamp', new THREE.Float32BufferAttribute(lamps, 1))
  geo.setAttribute('joint', new THREE.Float32BufferAttribute(joints, 1))
  geo.setIndex(indices)
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 26)
  return geo
}
