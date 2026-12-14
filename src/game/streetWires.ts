import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import type { GeometryBatch } from './ArtKit'
import { poleFootXZ, SHELL_POLES, UTILITY_POLES, type OccupiedQuery, type PolePlacement, type ShellQuery } from './poleLayout.ts'
import type { Track } from './Track.ts'

// Short local feeders on the left verge of inhabited streets. Avoid the
// Fuji approaches, the forest, and the long, open sections of coastline.
const STREETS = new Set<typeof STATIONS[number]['placeId']>(['nagoya', 'susukino', 'chiba', 'kamakura', 'niigata', 'akita', 'kumamoto'])

/** Each run is a contiguous list of indices in the EXISTING pole line. */
export function streetWireRuns(track: Track, layout: PolePlacement[], occupied: OccupiedQuery, shells?: ShellQuery) {
  const runs: number[][] = []
  const length = track.getLength()
  for (const [index, station] of STATIONS.entries()) {
    if (!STREETS.has(station.placeId)) continue
    const start = track.markerFor(index).tFraction
    const end = track.markerFor((index + 1) % STATIONS.length).tFraction
    const span = (end - start + 1) % 1 * length
    let run: number[] = []
    for (let i = 0; i < layout.length; i++) {
      const p = layout[i]
      const along = (p.t - start + 1) % 1 * length
      if (along < 85 || along > span - 85 || p.buried || p.blocked || p.relocated || p.offset !== UTILITY_POLES.offset) continue
      if (run.at(-1) !== i - 1 || !clearVerge(track, layout[i - 1], p, occupied, shells)) {
        run = [i]
      } else {
        run.push(i)
        if (run.length === 2) runs.push(run)
      }
    }
  }
  return runs
}

// Sweep a full arm's width over the chord, including the fittings at its
// ends. A metre between samples leaves air around the outer conductors.
function clearVerge(track: Track, a: PolePlacement, b: PolePlacement, occupied: OccupiedQuery, shells?: ShellQuery) {
  const u = poleFootXZ(track, a), v = poleFootXZ(track, b)
  const steps = Math.ceil(Math.hypot(v.x - u.x, v.z - u.z))
  const low = Math.min(track.pointAt(a.t).y, track.pointAt(b.t).y) + 5.3
  const pad = UTILITY_POLES.armReach
  for (let j = 0; j <= steps; j++) {
    const x = THREE.MathUtils.lerp(u.x, v.x, j / steps), z = THREE.MathUtils.lerp(u.z, v.z, j / steps)
    if (occupied(x, z, pad, low) || shells?.hit(x, z, pad + SHELL_POLES.utilityPad, low)) return false
  }
  return true
}

const PORCELAIN = 0xd3ddc8, STEEL = 0x484944
const PIN = 0.88, HEIGHT = 0.36

/** Local +X points away from the train. Origin is the legacy wire datum,
 * 5 cm under the top arm. The line and fittings share exactly these pins. */
export function addStreetWireRun(batch: Pick<GeometryBatch, 'box' | 'cylinder'>, track: Track, layout: PolePlacement[], run: number[], tops: THREE.Vector3[], wires: number[]) {
  const frames = run.map(i => {
    const dir = track.tangentAt(layout[i].t)
    return new THREE.Matrix4().makeRotationY(Math.atan2(dir.x, dir.z)).setPosition(tops[i])
  })
  for (const [j, frame] of frames.entries()) {
    for (const x of [-PIN, PIN]) {
      batch.cylinder(frame, [x, .22, 0], [.13, .28, .13], PORCELAIN, 6)
      batch.cylinder(frame, [x, .25, 0], [.24, .085, .24], PORCELAIN, 6)
      if (!j) continue
      const a = new THREE.Vector3(x, HEIGHT, 0).applyMatrix4(frames[j - 1])
      const b = new THREE.Vector3(x, HEIGHT, 0).applyMatrix4(frame)
      const point = new THREE.Vector3()
      for (let k = 0; k <= 8; k++) {
        const f = k / 8
        point.lerpVectors(a, b, f)
        point.y -= 4 * f * (1 - f) * 1.16
        wires.push(point.x, point.y, point.z)
        if (k > 0 && k < 8) wires.push(point.x, point.y, point.z)
      }
    }
  }

  const frame = frames[Math.floor(frames.length / 2)]
  // A black sleeve with alternating ochre faces marks just this post at
  // street level. Even the raised paint sits inside the shaft clearance.
  batch.cylinder(frame, [0, -7.45, 0], [.38, 1.36, .38], 0x343338)
  for (let k = 0; k < 4; k++) {
    const yaw = k * Math.PI / 2 + Math.PI / 8
    batch.box(frame, [.177 * Math.sin(yaw), -7.45, .177 * Math.cos(yaw)], [.13, 1.24, .012], 0xe9b657, [0, yaw, 0])
  }

  // One grey-green can per neighbourhood, on a steel shelf below the
  // second arm. Jumpers curve around the arm into the porcelain bushings.
  batch.box(frame, [-.42, -2.13, 0], [1.06, .12, .29], STEEL)
  batch.box(frame, [-.38, -2.34, 0], [.75, .085, .085], STEEL, [0, 0, -.49])
  batch.cylinder(frame, [-.57, -1.62, 0], [.72, .9, .72], 0x87938b)
  batch.cylinder(frame, [-.57, -1.18, 0], [.79, .1, .79], 0x5e6762)
  batch.cylinder(frame, [-.57, -2.02, 0], [.75, .085, .75], 0x626e68)
  for (const side of [-1, 1]) {
    const z = side * .17
    batch.cylinder(frame, [-.57, -1.04, z], [.14, .2, .14], PORCELAIN, 6)
    const points = [
      [side * PIN, HEIGHT, 0], [side * PIN, .26, z * 2], [side * PIN, -.36, z * 2.4],
      [-.4, -.79, z * 2], [-.57, -.82, z], [-.57, -.95, z],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(frame))
    for (let i = 1; i < points.length; i++) wires.push(...points[i - 1].toArray(), ...points[i].toArray())
  }
}
