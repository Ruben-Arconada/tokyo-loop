import * as THREE from 'three'
import { DEFAULT_WORLD_SEED, WORLD_SEED } from './Rng.ts'
import { groundHeightAt, type Track } from './Track.ts'

/** In world space. +lane is to the left of the forward tangent (-right). */
export interface Street {
  id: string
  geometry: THREE.BufferGeometry
  path: THREE.Vector3[]
  lane: number
}

type Style = 'avenue' | 'market' | 'lane' | 'bay'
type Site = readonly [id: string, start: number, end: number, right: number, style: Style]

/**
 * Surveyed in the shipped world. Chainage in simulation units, offset in
 * TrackOffsetCurve's convention. Flat stretches only. Keep both verges
 * clear of the street crowd's walkways, not just the building footprints.
 * The hill road beyond Takayama and the crossing have their own reservations.
 */
const SITES: readonly Site[] = [
  ['nagoya', 7, 79, 25.5, 'market'],
  ['himeji-west', 271, 381, -31, 'avenue'],
  ['himeji', 379, 478, 24, 'market'],
  ['susukino', 598, 856, 38, 'avenue'],
  ['nishiki', 901, 1209, 38, 'market'],
  ['arashiyama', 4308, 4371, -17, 'lane'],
  ['hiroshima', 5866, 5984, 23, 'avenue'],
  ['chukagai', 6010, 6194, -23, 'market'],
  ['tokyo', 6240, 6407, 24, 'avenue'],
  ['sendai', 6839, 6968, -22, 'avenue'],
  ['dotonbori', 7617, 7705, -23, 'market'],
  ['shinsekai', 8390, 8537, -22, 'avenue'],
  ['yoshino', 8668, 8785, 16, 'lane'],
  ['shizuoka', 9290, 9423, 25, 'market'],
  ['kobe', 10446, 10521, -16, 'bay'],
  ['enoshima', 10632, 10826, -23, 'bay'],
  ['otaru', 10902, 11116, -32, 'bay'],
  ['kamakura', 11765, 11832, -20, 'lane'],
  ['ginza', 12336, 12465, -22, 'avenue'],
  ['nagoya-west', 34, 125, -23.25, 'avenue'],
]

// Right × forward points up. All horizontal ribbons share the same
// lateral frame as the asphalt, including across the joins of a curve.
function street(track: Track, [id, start, end, offset, style]: Site, variant: number): Street {
  const local = style === 'lane', bay = style === 'bay', market = style === 'market'
  const asphalt = local ? 0x686966 : bay ? 0x606769 : 0x555861
  const paint = 0xe7e2ca
  const kerb = local ? 0x948f7c : 0x999993
  const arc = track.getLength()
  const samples = Math.ceil((end - start) / 5)
  const line: THREE.Vector3[] = []
  for (let j = 0; j <= samples; j++) {
    const t = (start + (end - start) * j / samples) / arc
    const p = track.pointAt(t), dir = track.tangentAt(t)
    p.x -= dir.z * offset
    p.z += dir.x * offset
    p.y = groundHeightAt(p.y, offset) + 0.045
    line.push(p)
  }
  const curve = new THREE.CatmullRomCurve3(line)
  const length = curve.getLength()
  const path = curve.getSpacedPoints(Math.ceil(length / 3.75))
  const pos: number[] = [], rgb: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  const step = length / (path.length - 1)
  const rx: number[] = [], rz: number[] = []
  for (let i = 0; i < path.length; i++) {
    const d = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(0, i - 1)]).normalize()
    rx.push(-d.z)
    rz.push(d.x)
  }

  function vertex(s: number, x: number, y: number) {
    const i = Math.max(0, Math.min(path.length - 2, Math.floor(s / step)))
    const f = s / step - i
    const a = path[i], b = path[i + 1]
    pos.push(
      a.x + f * (b.x - a.x) + x * (rx[i] + f * (rx[i + 1] - rx[i])),
      a.y + f * (b.y - a.y) + y,
      a.z + f * (b.z - a.z) + x * (rz[i] + f * (rz[i + 1] - rz[i])),
    )
    rgb.push(color.r, color.g, color.b)
  }

  // Reverse a and b to face inwards on the opposite side.
  function strip(a: number, b: number, x: number, x2: number, y: number, y2: number, tint: number) {
    const k = pos.length / 3
    color.setHex(tint)
    vertex(a, x, y)
    vertex(a, x2, y2)
    vertex(b, x2, y2)
    vertex(b, x, y)
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  function face(s: number, x: number, x2: number, bottom: number, top: number, tint: number) {
    const k = pos.length / 3
    color.setHex(tint)
    vertex(s, x, bottom)
    vertex(s, x2, bottom)
    vertex(s, x2, top)
    vertex(s, x, top)
    indices.push(k, k + 2, k + 1, k, k + 3, k + 2)
  }

  const half = local ? 2.96 : 3.06
  const kerbHeight = local ? 0.055 : 0.115
  // Combine consecutive sections on straight stretches, but never let a
  // chord pull the gutter more than 3 cm out of line with the wheel paths.
  const mid = new THREE.Vector3()
  for (let j = 0; j < path.length - 1;) {
    let next = j + 1
    while (next < Math.min(path.length - 1, j + 4)) {
      mid.copy(path[j]).lerp(path[next + 1], 0.5)
      const m = (j + next + 1) / 2
      const centre = path[Math.floor(m)].clone().lerp(path[Math.ceil(m)], 0.5)
      if (mid.distanceToSquared(centre) > 0.03 ** 2) break
      next++
    }
    const a = j * step, b = next * step
    for (const sign of [-1, 1]) {
      const l = sign === 1 ? a : b, r = sign === 1 ? b : a
      strip(l, r, 0, sign * half, 0, 0, asphalt)
      // Gutter darkening is part of the tarmac. No coplanar shadow strip.
      for (let i = rgb.length - 9; i < rgb.length - 3; i++) rgb[i] *= 0.67
      strip(l, r, sign * (half - 0.26), sign * (half - 0.15), 0.015, 0.015, paint)
      strip(l, r, sign * half, sign * half, 0, kerbHeight, 0x454947)
      strip(l, r, sign * half, sign * 3.48, kerbHeight, kerbHeight, kerb)
      strip(l, r, sign * 3.48, sign * 3.48, kerbHeight, -0.16, 0x64645f)
    }
    if (local || bay) strip(a, b, -0.072, 0.072, 0.015, 0.015, 0xd89548)
    j = next
  }
  const crossing = length * (variant % 2 ? 0.41 : 0.56)
  if (!local && !bay) {
    for (let s = 9; s + 3 < length - 9; s += 7.5) {
      if (market && s < crossing + 4 && s + 3 > crossing - 4) continue
      strip(s, s + 3, -0.074, 0.074, 0.016, 0.016, paint)
    }
  }

  // Zebra crossing, stop lines on the left, and storm grates.
  if (market) {
    const c = crossing
    for (let j = -4; j <= 4; j++) {
      strip(c - 1.65, c + 1.65, j * 0.64 - 0.17, j * 0.64 + 0.17, 0.023, 0.023, paint)
    }
    strip(c - 4.5, c - 4.12, -2.86, -0.12, 0.023, 0.023, paint)
    strip(c + 4.12, c + 4.5, 0.12, 2.86, 0.023, 0.023, paint)
  }
  for (let s = 10; s < length - 10; s += 17) {
    for (const sign of [-1, 1]) {
      strip(s, s + 0.83, sign * (half - 0.08) - 0.067, sign * (half - 0.08) + 0.067, 0.014, 0.014, 0x323837)
    }
  }
  // White coastal guardrail or short orange-topped verge posts. Keep
  // them on the far shoulder so they never mask the cars from the cab.
  if (bay || local) {
    const x = Math.sign(offset) * 3.26
    for (let s = 11; s < length - 10; s += bay ? 6 : 8) {
      strip(s, s + 0.18, x, x, kerbHeight, 0.78, 0xcacbc1)
      face(s, x - 0.07, x + 0.07, kerbHeight, 0.78, 0x9e9c92)
      strip(s, s + 0.18, x - 0.01, x - 0.01, 0.61, 0.78, 0xe9a341)
      if (bay && s + 6 < length - 10) strip(s, s + 6, x - 0.04, x - 0.04, 0.41, 0.62, 0xc6c7bd)
    }
  }

  // The initial and final few metres lie under the dark service galleries.
  // This masks the circulation seam along the side, including from above.
  for (const sign of [-1, 1]) {
    const endS = sign > 0 ? 0 : length
    const inner = endS + sign * (local ? 7.4 : 8.2)
    const a = Math.min(endS, inner), b = Math.max(endS, inner)
    const arcade = !local && !bay && sign === (variant % 2 ? 1 : -1)
    const accent = local ? 0x736144 : bay ? 0x4e8189 : market ? 0xa94436 : 0x48677f
    const body = local ? 0x817361 : bay ? 0x9ca49a : 0x98938a
    const height = local ? 3.39 : market ? 3.87 : 4.22
    const cap = local ? 0x545349 : 0x5a5e60
    if (local || bay) {
      // Gabled sheds, with an infill at both ends.
      const ridge = height + (local ? 1.18 : 0.63)
      strip(a, b, -3.55, 0, height, ridge, 0x515963)
      strip(a, b, 0, 3.55, ridge, height, 0x394550)
      for (const z of [a, b]) {
        const k = pos.length / 3
        color.setHex(body)
        vertex(z, -3.48, height)
        vertex(z, 0, ridge)
        vertex(z, 3.48, height)
        indices.push(k, k + 1, k + 2)
      }
    } else {
      const top = height + (arcade ? 2.64 : 0)
      strip(a, b, -3.48, 3.48, top, top, cap)
      if (arcade) {
        face(a, -3.48, 3.48, height, top, body)
        face(b, -3.48, 3.48, height, top, body)
      }
    }
    strip(b, a, -3.42, 3.42, height - 0.58, height - 0.58, 0x222326)
    strip(a, b, -half, half, 0.029, 0.029, 0x25272a)
    for (const side of [-1, 1]) {
      const l = side > 0 ? a : b, r = side > 0 ? b : a
      strip(l, r, side * 3.09, side * 3.09, 0, height, 0x373738)
      strip(r, l, side * 3.48, side * 3.48, -0.14, height, body)
      strip(r, l, side * 3.49, side * 3.49, height - 0.65, height - 0.22, accent)
      strip(r, l, side * 3.49, side * 3.49, 0, 0.44, cap)
      if (arcade) {
        // The small upper floors above the shopping street.
        strip(r, l, side * 3.48, side * 3.48, height, height + 2.64, 0xb7af9f)
        for (let i = 0; i < 4; i++) {
          const start = a + 0.46 + 1.93 * i
          strip(start, start + 1.57, side * 3.5, side * 3.5, height + 0.61, height + 2.09, 0x37434d)
          strip(start, start + 1.57, side * 3.52, side * 3.52, height + 1.53, height + 2.06, 0x61717a)
        }
      } else {
        // A roller shutter inset in the side of the shed.
        const panel = side * 3.51
        strip(a + 0.82, b - 2.2, panel, panel, 0.19, 2.54, local ? 0x635043 : 0x696e70)
        for (let y = 0.52; y < 2.5; y += 0.44) {
          strip(a + 0.82, b - 2.2, panel + side * 0.02, panel + side * 0.02, y, y + 0.046, 0x424443)
        }
      }
      face(inner, sign * (side * 3.285 - 0.195), sign * (side * 3.285 + 0.195), -0.12, height - 0.59, body)
      for (let j = 0; j < 3; j++) {
        const lo = 0.45 + 0.54 * j
        face(inner + sign * 0.018, sign * (side * 3.28 - 0.16), sign * (side * 3.28 + 0.16), lo, lo + 0.24, 0xe2ad50)
      }
    }
    face(inner, -sign * 3.48, sign * 3.48, height - 0.59, height, cap)
    face(inner + sign * 0.02, -sign * 3.48, sign * 3.48, height - 0.47, height - 0.19, accent)
    if (!local) {
      // A parking sign above the portal. The lettering follows the outward
      // normal at both mouths. Both arms are kept within the top beam.
      const z = inner + sign * 0.05, base = height - 0.47
      const mark = (x1: number, x2: number, y1: number, y2: number) =>
        face(z + sign * 0.025, -sign * x2, -sign * x1, base + y1, base + y2, 0xf2eee3)
      face(z, -sign * 0.42, sign * 0.42, base - 0.09, base + 0.55, 0x26517e)
      mark(-0.15, -0.07, 0, 0.43)
      mark(-0.07, 0.14, 0.35, 0.43)
      mark(-0.07, 0.14, 0.16, 0.24)
      mark(0.06, 0.14, 0.24, 0.35)
    }
    face(endS + sign * 0.04, -sign * 3.48, sign * 3.48, 0, height, 0x141820)
    face(endS, sign * 3.48, -sign * 3.48, -0.16, height, body)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  geometry.setAttribute('lamp', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1))
  geometry.setIndex(indices)
  return { id, geometry, path, lane: 1.48 }
}

export function showaRoads(track: Track, _scene: THREE.Scene): Street[] {
  return WORLD_SEED === DEFAULT_WORLD_SEED ? SITES.map((s, i) => street(track, s, i)) : []
}
