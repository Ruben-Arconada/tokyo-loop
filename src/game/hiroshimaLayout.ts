import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { groundHeightAt, type Track } from './Track.ts'

/** JL15. +X is left of the driver, +Z the direction of travel. */
export const HIROSHIMA_INDEX = STATIONS.findIndex(s => s.placeId === 'hiroshima')

/** Short terminal line in its own reservation INSIDE the avenue.
 * Direction stays constant: the double-ended tram changes cab at each end. */
export const TRAM = {
  x: -16.7, z: 39, dx: -7.3, dz: 110,
  length: 11.6, width: 2.42, contact: 4.65,
  lengthOfTurn: 18, dwell: 4,
} as const

export function tramTrack(track: Track) {
  const marker = track.markerFor(HIROSHIMA_INDEX)
  const p = track.pointAt(marker.tFraction)
  const f = track.tangentAt(marker.tFraction)
  const frame = new THREE.Matrix4().makeBasis(new THREE.Vector3(f.z, 0, -f.x), new THREE.Vector3(0, 1, 0), f)
  const ground = groundHeightAt(p.y, TRAM.x)
  frame.setPosition(p.x, ground, p.z)
  const rails = frame.clone().multiply(new THREE.Matrix4().makeRotationY(Math.atan2(TRAM.dx, TRAM.dz))
    .setPosition(TRAM.x, 0, TRAM.z))
  return { frame, rails, length: Math.hypot(TRAM.dx, TRAM.dz) }
}

/** Four seconds at the terminus, then a short acceleration, constant
 * speed and symmetrical braking. No teleport even if the driver waits. */
export function tramPosition(seconds: number, length: number) {
  const turn = TRAM.lengthOfTurn
  const p = seconds % (2 * turn)
  const span = turn - TRAM.dwell
  const t = THREE.MathUtils.clamp((p < turn ? p : 2 * turn - p) - TRAM.dwell * .5, 0, span)
  const ramp = 3
  const offset = t < ramp ? t * t / (2 * ramp)
    : t > span - ramp ? span - ramp - (span - t) ** 2 / (2 * ramp)
    : t - ramp * .5
  const margin = TRAM.length / 2 + 2.4
  return margin + (length - 2 * margin) * offset / (span - ramp)
}
