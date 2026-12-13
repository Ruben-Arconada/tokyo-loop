import * as THREE from 'three'
import { hashString, mulberry32, WORLD_SEED } from './Rng.ts'
import type { Season } from './Seasons.ts'

// Looking right from the train. d increases away from the track, z along it.
// The garden ends short of the house fences at z = -21.7 and +65.6.
export interface BarnFootprint {
  back: number
  start: number
  end: number
}

const paints = {
  bark:    [0x634736, 0x564135, 0x624736, 0x554544],
  sugi:    [0x326247, 0x244e40, 0x405e44, 0x4d635e],
  hinoki:  [0x557848, 0x37603c, 0x536438, 0x66766d],
  keyaki:  [0x83a75a, 0x588349, 0xd09440, 0x9a9892],
  maple:   [0x619c52, 0x487a43, 0xbc522a, 0x907c6c],
  azalea:  [0x9bad50, 0x66904b, 0xad6931, 0x7d8470],
  sasa:    [0x537239, 0x3e6136, 0x6e7738, 0x677162],
  moss:    [0x566338, 0x445431, 0x736036, 0x77766b],
}
type Paint = keyof typeof paints
const seasonIndex: Record<Season, number> = { spring: 0, summer: 1, autumn: 2, winter: 3 }

/** Around two projected pixels per metre, with room for a camera bob
 * on both sides of the station. No work on the rest of the ring. */
export function takayamaDetail(previous: number, distance: number, focal: number): 0 | 1 | 2 {
  if (distance > (previous ? 930 : 900)) return 0
  const near = THREE.MathUtils.clamp(focal * 0.41, 136, 270)
  return distance < near + (previous === 2 ? 16 : 0) ? 2 : 1
}

/** Tile of overlapping brush marks, baked once. The last mips converge
 * on a neutral tone so leaves don't sparkle as the train passes. */
export function leafTile() {
  const size = 128
  const data = new Uint8Array(size * size * 4).fill(255)
  const random = mulberry32(0xa7351b8c)
  for (let i = 0; i < 2500; i++) {
    const r = i < 300 ? 4 + random() * 6 : 1 + random() * 2.8
    const dy = 0.3 + random() * 0.52, tilt = random() - 0.5
    const x = Math.floor(random() * size), y = Math.floor(random() * size)
    const value = 75 + Math.floor(180 * random())
    for (let u = -Math.floor(r); u <= r; u++) {
      const span = Math.sqrt(r * r - u * u) * dy
      for (let v = -Math.floor(span); v <= span; v++) {
        const px = (x + u + size) % size, py = (y + Math.round(tilt * u) + v + size) % size
        const j = (py * size + px) * 4
        data[j] = data[j + 1] = data[j + 2] = (2 * data[j] + 3 * value) / 5
      }
    }
  }
  const map = new THREE.DataTexture(data, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.minFilter = THREE.LinearMipMapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

/** A single indexed mesh. Close and distant index lists share all their
 * vertices. The far stand keeps the same summits, edge trees and trunks. */
export function takayamaTrees(
  barns: readonly BarnFootprint[],
  ground: (d: number, z: number) => number,
  seed = WORLD_SEED,
) {
  const rand = mulberry32(hashString(seed + '::takayama-grove'))
  const range = (lo: number, hi: number) => lo + (hi - lo) * rand()
  const positions: number[] = [], uv: number[] = [], shade: number[] = [], paint: Paint[] = []
  const close: number[] = [], far: number[] = []
  const tau = Math.PI * 2
  function vertex(d: number, y: number, z: number, tint: Paint, light: number) {
    positions.push(-d, y, z)
    uv.push((z - 0.72 * d) / 4.65, (y + 0.3 * d) / 4.65)
    shade.push(light)
    return paint.push(tint) - 1
  }

  // A fork can lean independently of its foot. All lower rings sink into
  // the ground or into the parent stem. End caps are buried in the leaves.
  function stem(d: number, y: number, z: number, x: number, top: number, w: number, r: number, distant = true) {
    const b = paint.length
    for (let i = 0; i < 5; i++) {
      const t = i * tau / 5
      const dx = Math.cos(t) * r, dz = Math.sin(t) * r
      vertex(d - dx, y, z + dz, 'bark', 0.39)
      vertex(x - dx * 0.42, top, w + dz * 0.42, 'bark', 0.92)
      const j = b + 2 * i, k = b + 2 * ((i + 1) % 5)
      close.push(j, j + 1, k, k, j + 1, k + 1)
      if (distant) far.push(j, j + 1, k, k, j + 1, k + 1)
    }
  }

  // Broken, overlapping skirts of drooping branches. The core stays dark
  // under the next tier. Each tree has its own pitch, lean and crown width.
  function cedar(d: number, z: number, h: number, r: number) {
    const y = ground(d, z)
    const lean = range(-0.74, 0.74), sun = range(0.74, 1.12)
    const tint = rand() < 0.68 ? 'sugi' : 'hinoki'
    stem(d, y - 0.18, z, d, y + h * 0.49, z + lean * 0.35, h * 0.016)
    const start = range(0.13, 0.28)
    const layers = 5, sides = 12
    for (let i = 0; i < layers; i++) {
      const u = i / layers
      const cy = y + h * (start + u * (1 - start) * 0.88)
      const cz = z + lean * u
      const tip = vertex(d, i === layers - 1 ? y + h : cy + h * 0.32, cz + lean / layers, tint, sun * (0.63 + u))
      const base = vertex(d, cy + 0.09 * h, cz, tint, 0.3)
      const phase = tau * rand()
      for (let j = 0; j < sides; j++) {
        const a = phase + j * tau / sides
        const reach = r * (1 - 0.64 * u) * (j % 2 ? range(0.58, 0.78) : range(0.85, 1.06))
        const lift = (j % 2 ? 0.047 : 0) + range(-0.024, 0.024)
        const p = vertex(d - reach * Math.cos(a), cy + h * lift, cz + reach * Math.sin(a), tint, sun * (0.53 + 0.53 * u) * range(0.7, 1.26))
        const q = base + 1 + (j + 1) % sides
        close.push(tip, q, p, base, p, q)
        // Retain every tier at distance so the silhouette stays connected.
        if (!(j % 2)) {
          const s = base + 1 + (j + 2) % sides
          far.push(tip, s, p, base, p, s)
        }
      }
    }
  }

  // Two offset rings, with deeper shade toward the base. Small clumps
  // keep uneven edges around the silhouette without alpha-tested cards.
  function clump(d: number, y: number, z: number, r: number, h: number, tint: Paint, light: number, distant: boolean) {
    const phase = tau * rand()
    const base = vertex(d, y - h, z, tint, light * 0.27)
    const tip = vertex(d + range(-0.37, 0.37) * r, y + h, z + range(-0.37, 0.37) * r, tint, light * 1.16)
    for (let i = 0; i < 6; i++) {
      const a = phase + i * tau / 6
      const radius = r * range(0.7, 1.12)
      const p = vertex(d - radius * Math.cos(a), y - range(0.05, 0.69) * h, z + radius * Math.sin(a), tint, light * range(0.58, 0.96))
      vertex(d - 0.82 * radius * Math.cos(a + 0.3), y + range(0.21, 0.84) * h, z + 0.82 * radius * Math.sin(a + 0.3), tint, light * range(0.76, 1.2))
      const q = tip + 1 + (i + 1) % 6 * 2
      close.push(base, p, q, p, p + 1, q, q, p + 1, q + 1, tip, q + 1, p + 1)
      if (distant) far.push(base, p, q, tip, q, p)
    }
  }

  function deciduous(d: number, z: number, h: number, r: number, tint: Paint) {
    const y = ground(d, z), light = range(0.72, 1.12)
    stem(d, y - 0.18, z, d, y + h * 0.65, z, h * 0.022)
    clump(d, y + h * 0.73, z, r * 0.96, h * 0.26, tint, light, true)
    const phase = tau * rand()
    for (let j = 0; j < 5; j++) {
      const angle = j * 2.4 + phase
      const x = d + r * Math.cos(angle) * 0.72, w = z + r * Math.sin(angle) * 0.72
      const cy = y + h * (0.44 + j * 0.08 + rand() * 0.09)
      stem(d, cy - h * 0.23, z, x, cy, w, h * 0.01, false)
      clump(x, cy, w, r * range(0.54, 0.69), h * range(0.115, 0.2), tint, light * (0.7 + 0.1 * j), false)
    }
  }

  // Keep the taller species behind the outside camera's 36 m orbit.
  // Within it, cap the crowns below the lowest eye-to-car sightline.
  for (const [d, z, h] of [
    [38, -15, 13], [34, -11, 18], [41, -9, 21], [31, -5, 15], [37, -2, 17],
    [33, 3, 11], [43, 6, 15], [37, 10, 12], [33, 15, 13], [36, 18, 19],
    [42, 21, 22], [31, 23, 16], [36, 26, 18], [40, 30, 13], [30, 33, 12],
    [35, 37, 14], [43, 41, 18], [33, 45, 16], [37, 48, 21], [30, 50, 15],
    [42, 53, 17], [34, 56, 12], [39, 59, 15],
  ]) cedar(d + 11, z, h * range(1.11, 1.28), range(3.2, 4.25))

  for (const [z, h] of [[-15, 8], [-9, 11], [-2, 9], [5, 8], [11, 12], [17, 7], [23, 9], [30, 11], [37, 8], [44, 10], [50, 8], [56, 11], [60, 7]]) {
    deciduous(range(23.8, 27.1), z, 3.82 + h * 0.25, range(3.2, 4), rand() > 0.46 ? 'keyaki' : 'maple')
  }
  for (const [d, z, h] of [[17, -13, 6.8], [18, 17, 6], [16.4, 24.7, 7.3], [18, 55, 6.6]]) {
    if (!barns.some(b => b.start < z + 4.5 && b.end > z - 4.5)) deciduous(d, z, h * 0.75, 2.8, 'maple')
  }
  // Shaded bamboo beyond the maples. The rail-level line of sight
  // passes below the crowns, especially through the gap in the middle.
  for (let z = -16; z < 60; z += 3.8) {
    const d = range(28, 31)
    clump(d, ground(d, z) + 1.6, z, range(3.2, 4), range(2.35, 3.3), 'sasa', range(0.54, 0.85), true)
  }
  for (let z = -17; z < 62; z += range(1.45, 2.34)) {
    const back = Math.max(12.6, ...barns.filter(b => b.start < z + 2.7 && b.end > z - 2.7).map(b => b.back + 0.8))
    const d = back + range(1.9, 3.15)
    const y = ground(d, z), h = range(0.5, 1.4)
    clump(d, y - 0.1, z, 1.9, 0.51, 'moss', 0.75, false)
    clump(d, y + h * 0.51, z, 1.6, h, rand() > 0.3 ? 'sasa' : 'azalea', range(0.75, 1.15), true)
    clump(d - 1.05, y + 0.25, z + range(-0.66, 0.66), 0.85, h * 0.58, 'sasa', range(0.8, 1.25), false)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(close)
  geometry.computeVertexNormals()
  geometry.setIndex(close.concat(far))
  const color = new THREE.BufferAttribute(new Float32Array(positions.length), 3)
  geometry.setAttribute('color', color)
  const palette = new THREE.Color()
  function setSeason(season: Season) {
    for (let i = 0; i < paint.length; i++) {
      const tint = paint[i]
      palette.setHex(paints[tint][seasonIndex[season]]).multiplyScalar(shade[i])
      if (season === 'winter' && shade[i] > 0.79 && tint !== 'bark')
        palette.lerp(snow, Math.min(0.94, (shade[i] - 0.79) * 1.7))
      color.setXYZ(i, palette.r * 1.42, palette.g * 1.42, palette.b * 1.42)
    }
    color.needsUpdate = true
  }
  const snow = new THREE.Color(0xe4eaec)
  setSeason('spring')
  return { geometry, setSeason, full: close.length, coarse: far.length }
}
