import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { GFX } from './gfxFlags.ts'

interface Survey {
  markerFor(index: number): { tFraction: number }
  pointAt(t: number): { x: number; z: number }
  tangentAt(t: number): { x: number; z: number }
}

// Local +X is the driver's left, +Z follows the line. The sunken arterial
// runs under the railway. The elevated road spans both without an island.
export const CUT = { halfWidth: 28, centre: -1.5, halfLength: 10.5, floor: -6.7, railHalf: 7.3 } as const
export const FLYOVER = { level: 11.6, half: 5.85, girderDepth: 1.65 } as const
const tokyo = STATIONS.findIndex(s => s.placeId === 'tokyo')
export function junctionT(track: Survey) {
  return (track.markerFor(tokyo).tFraction + track.markerFor(tokyo + 1).tFraction) / 2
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
  [-104, -101], [-75, -93], [-55, -70], [-30, -25], [0, 0], [39, 16], [70, 15], [105, 4],
].map(([x, z]) => new THREE.Vector3(x, FLYOVER.level, z)))
export const EXPRESS_PATH = alignment.getSpacedPoints(104)
export const PIERS = [-96, -71, -50, -26, 27, 48, 73, 98].map(x =>
  EXPRESS_PATH.reduce((a, b) => Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b))

export function junctionReserve(track: Survey) {
  if (!GFX.junction) return () => false
  const e = junctionFrame(track).elements
  return (x: number, z: number, radius: number, bottom: number, top: number) => {
    const dx = x - e[12], dz = z - e[14]
    if (Math.abs(dx) > 160 + radius || Math.abs(dz) > 160 + radius) return false
    const u = dx * e[0] + dz * e[2], v = dx * e[8] + dz * e[10]
    if (Math.abs(u) < CUT.halfWidth + radius + .8 && Math.abs(v - CUT.centre) < CUT.halfLength + radius + .8) return true
    if (PIERS.some(p => (p.x - u) ** 2 + (p.z - v) ** 2 < (radius + 3) ** 2)) return true
    if (top < FLYOVER.level - FLYOVER.girderDepth - .4 || bottom > FLYOVER.level + 7) return false
    return EXPRESS_PATH.some(p => (p.x - u) ** 2 + (p.z - v) ** 2 < (FLYOVER.half + 1.6 + radius) ** 2)
  }
}

// Each packet packs two motorists in each direction. Matching speeds and
// 1/4-period offsets on the longer road prevent successive packs overtaking
// each other in one lane. Entries and exits are under concrete roofs.
export function junctionTraffic(track: Survey) {
  const frame = junctionFrame(track)
  const upper = EXPRESS_PATH.map(p => p.clone().applyMatrix4(frame))
  const lower = [-37, 37].map(x => new THREE.Vector3(x, CUT.floor, CUT.centre).applyMatrix4(frame))
  return [
    { path: upper, lane: 1.49, speed: 14.2, phase: .04 },
    { path: upper, lane: 1.49, speed: 14.2, phase: .29 },
    { path: upper, lane: 4.02, speed: 11.6, phase: .185 },
    { path: upper, lane: 4.02, speed: 11.6, phase: .435 },
    { path: lower, lane: 2.12, speed: 9.2, phase: .08 },
    { path: lower, lane: 5.65, speed: 7.9, phase: .27 },
  ]
}
