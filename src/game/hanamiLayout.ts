import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { EMBANKMENT, groundHeightAt, type Track } from './Track.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { DEFAULT_WORLD_SEED, WORLD_SEED, hashString, mulberry32 } from './Rng.ts'
import type { Season } from './Seasons.ts'

export interface Cherry {
  x: number
  y: number
  z: number
  scale: number
  t: number
  evergreen: boolean
}

export interface PetalBank {
  x: number
  y: number
  z: number
  radius: number
  t?: number
  authored?: boolean
  evergreen: boolean
  // Only for the narrow windrows along the slab.
  alongRadius?: number
  yaw?: number
}

export const HANAMI_STOPS = ['yoshino', 'kiyomizu'] as const
type Stop = typeof HANAMI_STOPS[number]

/** Authored in the shipped layout. [right, forward, size] relative to the stop.
 * Leave a window onto the shrine at Yoshino and another onto the pagoda.
 * The street on the right of the approach ends before the platform. */
const ORCHARD: Record<Stop, readonly [number, number, number][]> = {
  yoshino: [
    [-16, -80, 1.56], [-21, -74, 1.97], [-14.7, -69, 1.25],
    [-17.2, -46, 1.46], [-25, -43, 2.09], [-29.5, -36, 1.74],
    [-20.3, -34, 1.58], [-25.7, -27, 2.34], [-32, -20, 1.96],
    [-20.8, -20, 1.25], [-29, -9, 1.46], [-20, -1.7, 1.23],
    [-48.4, 28, 1.92], [-51, 35, 2.45], [-52, 44, 2.1], [-14, 23, 1.11],
    [-14.9, 65, 1.54], [-20.8, 70, 1.82], [-13, 75.5, 1.23], [-17, 83, 1.32],
    [23.9, -72, 1.23], [23.3, -62, 1.64], [24.7, -51, 1.53],
    [23.6, -42, 1.44], [21.8, -18.5, 1.34], [23, -10.5, 1.65],
    [20.8, -3, 1.21], [23.2, 4.2, 1.59],
    [20.9, 34, 1.25], [18.4, 42, 1.46], [22.8, 48, 1.64],
    [15, 55.8, 1.33], [18.1, 64.8, 1.78], [13.9, 72.5, 1.26],
  ],
  kiyomizu: [
    [-13.7, -86, 1.42], [-11.9, -64, 1.1],
    [-11.8, -34.4, .94],
    [-12.9, 62.3, 1.14], [-19.4, 67, 1.37], [-12.1, 75, 1.05],
    [11.7, -74, 1.19], [16.4, -59, 1.4], [19, -46, 1.29],
    [20.3, -34.5, 1.28], [20.1, -17.9, 1.16], [20.6, -1.6, 1.21],
    [18.8, 33.2, 1.17], [14.2, 59, 1.15], [20.3, 68, 1.42],
  ],
}

export function flowering(season: Season) {
  // The hill garden still blooms and sheds year-round. The blossom is
  // cooler in the snow, deeper against autumn maples.
  switch (season) {
    case 'spring': return { petals: 1, hue: 0xfff5f8 }
    case 'summer': return { petals: .38, hue: 0xffeee8 }
    case 'autumn': return { petals: .52, hue: 0xffd5de }
    case 'winter': return { petals: .27, hue: 0xf2eeff }
  }
}

/** A small tangent plane on the same grade and crossfall as the ground.
 * A disc centred on the steep side of the hill cannot bridge onto the
 * level crest. Narrow it at that crease rather than let the disc float. */
export function carpetPlane(track: Track, x: number, z: number, t: number, radius: number) {
  const len = track.getLength()
  const p = track.pointAt(t)
  const d = track.tangentAt(t)
  const along = (x - p.x) * d.x + (z - p.z) * d.z
  const u = t + along / len
  track.pointAt(u, p)
  track.tangentAt(u, d)
  const across = new THREE.Vector3(-d.z, 0, d.x).normalize()
  const offset = (x - p.x) * across.x + (z - p.z) * across.z
  const y = groundHeightAt(p.y, offset)
  across.y = (groundHeightAt(p.y, offset + .15) - groundHeightAt(p.y, offset - .15)) / .3
  const forward = d.clone().setY(0).normalize()
  forward.y = groundHeightAt(track.pointAt(u + .5 / len).y, offset) - groundHeightAt(track.pointAt(u - .5 / len).y, offset)
  const normal = new THREE.Vector3().crossVectors(across, forward).normalize()
  const right = across.normalize()
  const rot = new THREE.Matrix4().makeBasis(right, new THREE.Vector3().crossVectors(normal, right), normal)
  const delta = Math.abs(Math.abs(offset) - EMBANKMENT.crown)
  const size = p.y > 1 ? Math.min(radius, Math.max(.18, delta)) : radius
  return { y, rot, size }
}

export function cherryWalk(track: Track, stop: Stop, blocked: (x: number, z: number, r: number) => boolean) {
  const idx = STATIONS.findIndex(s => s.id === stop)
  const t = track.markerFor(idx).tFraction
  const centre = track.pointAt(t)
  const forward = track.tangentAt(t)
  const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize()
  const trees: Cherry[] = []
  // A different seed deals different houses. The authored tree slots
  // belong to the same surveyed layout as the neighbourhood roads.
  if (WORLD_SEED === DEFAULT_WORLD_SEED) {
    for (const [x, z, scale] of ORCHARD[stop]) {
      const u = t + z / track.getLength()
      const p = track.pointAt(u)
      const dir = track.tangentAt(u)
      p.addScaledVector(new THREE.Vector3(-dir.z, 0, dir.x).normalize(), x)
      if (blocked(p.x, p.z, 3.2 * scale + .45)) continue
      trees.push({ x: p.x, y: groundHeightAt(p.y, x), z: p.z, scale, t: u, evergreen: false })
    }
  }

  // The slab is rigid in the station frame. Never project these through
  // the sloping track or over the tactile / safety strips.
  const beds: PetalBank[] = []
  const rand = mulberry32(hashString(WORLD_SEED + '/blossom/' + stop))
  const side = STATIONS[idx].doorSide === 'left' ? -1 : 1
  const { top, len, inner, outer } = PLATFORM_GEOM
  const yaw = Math.atan2(forward.x, forward.z)
  const evergreen = stop === 'kiyomizu'
  for (let i = 0; i < 54; i++) {
    // Whorls along the inner columns, little drifts at the windward
    // ends. Leave the centre swept clean where passengers walk.
    const end = i < 18
    const radius = .32 + rand() * (end ? .66 : .45)
    const alongRadius = .58 + rand() * .94
    const edge = len * .5 - alongRadius - .15
    const z = end ? (i % 2 ? 1 : -1) * (edge - rand() * 6) : (rand() * 2 - 1) * edge
    const x = inner + 1.22 + radius + rand() ** 2 * (end ? outer - inner - 1.6 - 2 * radius : 1.47)
    const p = centre.clone().addScaledVector(right, side * x).addScaledVector(forward, z)
    beds.push({ x: p.x, y: p.y + top, z: p.z, radius, alongRadius, yaw, evergreen })
  }
  return { trees, beds, centre, forward, right, side, evergreen, t }
}
