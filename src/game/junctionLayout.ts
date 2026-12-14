import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { GFX } from './gfxFlags.ts'

interface Survey {
  markerFor(index: number): { tFraction: number }
  pointAt(t: number): { x: number; z: number }
  tangentAt(t: number): { x: number; z: number }
}

// Local +X is the driver's left, +Z follows the line. The Y supports
// straddle the railway, on the wide centre divider of the boulevard.
export const CUT = { halfWidth: 42, centre: 0, halfLength: 13, floor: -1.2, railHalf: 7.72, median: 4.25 } as const
export const VIADUCT = { height: 9.2, halfSpan: 166, summit: 24, transition: 30 } as const
export const FLYOVER = { level: 20.8, half: 5.85, girderDepth: 1.65 } as const

// A constant grade with parabolic transitions at both ends. Integrating
// the two half-rate transitions costs one transition length. This keeps
// the steepest grade below .083, so P1 can start anywhere on the climb.
const run = VIADUCT.halfSpan - VIADUCT.summit
const slope = VIADUCT.height / (run - VIADUCT.transition)
export function viaductHeight(distance: number) {
  const d = VIADUCT.halfSpan - Math.abs(distance)
  if (d <= 0) return 0
  if (d >= run) return VIADUCT.height
  const w = VIADUCT.transition
  if (d < w) return slope * d * d / (2 * w)
  if (d > run - w) return VIADUCT.height - slope * (run - d) ** 2 / (2 * w)
  return slope * (d - w / 2)
}

export function viaductGrade(distance: number) {
  const d = VIADUCT.halfSpan - Math.abs(distance)
  if (d <= 0 || d >= run) return 0
  return -Math.sign(distance) * slope * Math.min(1, d / VIADUCT.transition, (run - d) / VIADUCT.transition)
}

const tokyo = STATIONS.findIndex(s => s.placeId === 'tokyo')
export function junctionT(track: Survey) {
  return (track.markerFor(tokyo).tFraction + track.markerFor(tokyo + 1).tFraction) / 2
}

// A twelve-metre chord can bury the rail head in the sleepers at the
// summit. Subdivide only the rings that cross a parabolic transition.
// The bed and both rail splines have slightly different arc tables.
export function refineRailRings(rings: number[], track: Survey & { getLength(): number }) {
  if (!GFX.junction) return rings
  const centre = junctionT(track), length = track.getLength()
  const out = [rings[0]]
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1], b = rings[i]
    const d = Math.abs(((a + b) / 2 - centre) * length)
    const margin = (b - a) * length / 2
    if ((d >= VIADUCT.summit - margin && d <= VIADUCT.summit + VIADUCT.transition + margin) ||
        (d >= VIADUCT.halfSpan - VIADUCT.transition - margin && d <= VIADUCT.halfSpan + margin)) {
      for (let j = 1; j < 3; j++) out.push(a + (b - a) * j / 3)
    }
    out.push(b)
  }
  return out
}

// At walking height the driver is visible but the two roads cannot be
// seen together. Lift the automatic view before its eye reaches the deck,
// hold while crossing, then be back down before the platform approach.
export function junctionLift(distance: number) {
  return 1 - THREE.MathUtils.smoothstep(Math.abs(distance + 29), 22, 126)
}

export function junctionFrame(track: Survey) {
  const t = junctionT(track)
  const p = track.pointAt(t), dir = track.tangentAt(t)
  const frame = new THREE.Matrix4().makeRotationY(Math.atan2(dir.x, dir.z))
  return frame.setPosition(p.x, 0, p.z)
}

// One centreline for mesh, road markings, column heads and vehicle motion.
const alignment = new THREE.CatmullRomCurve3([
  [-104, -93], [-77, -95], [-49, -74], [-36, -26], [-26, -4],
  [-16, 0], [0, 0], [16, 0], [25, 1], [51, 24], [77, 22], [105, -4],
].map(([x, z]) => new THREE.Vector3(x, FLYOVER.level, z)))
export const EXPRESS_PATH = alignment.getSpacedPoints(84)
export const PIERS = [-96, -71, -50, -34, -16, 16, 47, 74, 98].map(x =>
  EXPRESS_PATH.reduce((a, b) => Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b))

export function junctionReserve(track: Survey) {
  if (!GFX.junction) return () => false
  const e = junctionFrame(track).elements
  return (x: number, z: number, radius: number, bottom: number, top: number) => {
    const dx = x - e[12], dz = z - e[14]
    if (Math.abs(dx) > 160 + radius || Math.abs(dz) > 160 + radius) return false
    const u = dx * e[0] + dz * e[2], v = dx * e[8] + dz * e[10]
    if (Math.abs(u) < CUT.halfWidth + radius + .8 && Math.abs(v - CUT.centre) < CUT.halfLength + radius + .8) return true
    // Continuous shopfronts and their own pedestrian corridors.
    if (Math.abs(u) < 23.2 + radius && Math.abs(v) < 65 + radius) return true
    if (PIERS.some(p => (p.x - u) ** 2 + (p.z - v) ** 2 < (radius + (top > 10 ? 6.2 : 3.9)) ** 2)) return true
    if (top < FLYOVER.level - FLYOVER.girderDepth - .4 || bottom > FLYOVER.level + 7) return false
    return EXPRESS_PATH.some(p => (p.x - u) ** 2 + (p.z - v) ** 2 < (FLYOVER.half + 1.6 + radius) ** 2)
  }
}

// Each fleet has two drivers per direction, half a cycle apart.
// Interleave fleets in the same lane at equal speed and even intervals.
export function junctionTraffic(track: Survey) {
  const frame = junctionFrame(track)
  const upper = EXPRESS_PATH.map(p => p.clone().applyMatrix4(frame))
  const lower = [-41, 41].map(x => new THREE.Vector3(x, CUT.floor, CUT.centre).applyMatrix4(frame))
  const lane = (path: THREE.Vector3[], lane: number, speed: number, phase: number, fleets: number) =>
    Array.from({ length: fleets }, (_, i) => ({ path, lane, speed, phase: phase + i / (2 * fleets) }))
  return [
    ...lane(upper, 1.49, 14.2, .04, 3),
    ...lane(upper, 4.02, 11.6, .13, 3),
    ...lane(lower, 6.44, 9.2, .08, 2),
    ...lane(lower, 10.02, 7.9, .23, 2),
  ]
}
