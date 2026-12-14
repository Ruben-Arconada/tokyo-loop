import { Matrix4, Vector2, Vector3 } from 'three'
import type { Track } from './Track.ts'
import type { PassengerFlow } from './PassengerFlow.ts'
import { CAR_LEN, CAR_OFFSETS, DOOR_ZS, FLOOR_Y, HALF_W, placeCar } from './TrainConsist.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'

export interface StoppedTrain {
  track: Track
  progress: number
}

export interface StopTransfer {
  station: number
  alightLeft: number
  boardLeft: number
  alighted: number
  boarded: number
  phase: 'waiting' | 'alighting' | 'boarding' | 'done'
}

/** Each figure brings its whole group across the sill. A second rate
 * limit could leave part of that group behind on an interrupted close.
 * Train still owns the minimum dwell and the departure window. */
export function creditCrossings(tr: StopTransfer, flow: PassengerFlow, crossed: number) {
  if (tr.phase === 'alighting' && crossed > tr.alighted) {
    const moved = flow.alight(tr.station, crossed - tr.alighted)
    tr.alightLeft -= moved
    tr.alighted += moved
    if (tr.alightLeft <= 0 || !moved) tr.phase = tr.boardLeft > 0 ? 'boarding' : 'done'
  } else if (tr.phase === 'boarding' && crossed > tr.boarded) {
    const moved = flow.board(tr.station, crossed - tr.boarded)
    tr.boardLeft -= moved
    tr.boarded += moved
    if (tr.boardLeft <= 0 || !moved) tr.phase = 'done'
  } else return false
  return true
}

export interface DoorPassage {
  /** One identity per opening. The same bit drives both door leaves. */
  doorIndex: number
  /** Station coordinates, signed across the platform and along it. */
  edge: Vector2
  inside: Vector2
  /** Distance to the sill from the edge and height of the step on a grade. */
  run: number
  rise: number
}

/** Once per stop. Use the same curved and graded car frames as the door
 * leaves, even in the cab where the exterior meshes are not updated. */
export function stopPassages(train: StoppedTrain, platform: Matrix4, side: number, fullStep = true) {
  const toPlatform = platform.clone().invert()
  const cars = CAR_OFFSETS.map((_, i) => {
    const car = new Matrix4()
    placeCar(train.track, train.progress, i, car)
    return car.premultiply(toPlatform)
  })
  const lane = side * (PLATFORM_GEOM.inner + 0.55)
  const doors: DoorPassage[] = []
  // Indexed by physical doorway before queues are reassigned. One door
  // can serve several queues and an open door can have no waiting queue.
  let doorMask = 0
  for (const [index, z] of DOOR_ZS.entries()) {
    const i = CAR_OFFSETS.findIndex(centre => Math.abs(z - centre) < CAR_LEN / 2)
    const car = cars[i]
    const sill = new Vector3(side * HALF_W, FLOOR_Y, z - CAR_OFFSETS[i]).applyMatrix4(car)
    // At a very early or late stop a car can overhang the end of the slab.
    // Keep everyone on the platform and use only doors that open onto it.
    if (Math.abs(sill.z) > PLATFORM_GEOM.len / 2 - 1) continue
    const normal = new Vector3().setFromMatrixColumn(car, 0).multiplyScalar(side)
    if (normal.x * side < 0.9 || (lane - sill.x) * side < 0.05) continue
    // Both feet have to land on the slab. Reject a car on the far
    // track even if it happens to be level with the station in Z.
    const gap = PLATFORM_GEOM.inner - side * sill.x
    if (gap < 0 || gap > PLATFORM_GEOM.inner - HALF_W + .65 || Math.abs(sill.y - PLATFORM_GEOM.top) > .5) continue
    const reach = (lane - sill.x) / normal.x
    const edge = new Vector2(lane, sill.z + reach * normal.z)
    if (Math.abs(edge.y) > PLATFORM_GEOM.len / 2 - .55) continue
    // A stride on the vestibule floor, between the two bench ends. The
    // compact comparison still goes through the opening, just less deeply.
    const depth = fullStep ? HALF_W - .97 : .85
    doorMask |= 1 << index
    doors.push({
      doorIndex: index,
      edge,
      inside: new Vector2(sill.x - depth * normal.x, sill.z - depth * normal.z),
      run: Math.abs(lane - sill.x),
      rise: sill.y - PLATFORM_GEOM.top,
    })
  }
  // Match the row of queues as a whole. Spacing alternates between 9.2
  // and 9.8, so independent nearest matches would send pairs of queues
  // through one doorway when stopped halfway between two markers.
  if (!doors.length) return { passages: doors, doors, doorMask }
  const gap = (DOOR_ZS.at(-1)! - DOOR_ZS[0]) / (DOOR_ZS.length - 1)
  // Half a step of tolerance keeps every door in use on a curve.
  if (doors.length === DOOR_ZS.length && doors.every((d, i) => Math.abs(d.edge.y - DOOR_ZS[i]) <= gap / 2 + 0.5)) return { passages: doors, doors, doorMask }
  // An overhang leaves some files without their own door. Compare each
  // actual landing, including curves and alternating spacings.
  const passages = DOOR_ZS.map(z => doors.reduce((best, d) =>
    Math.abs(d.edge.y - z) < Math.abs(best.edge.y - z) ? d : best))
  return { passages, doors, doorMask }
}
