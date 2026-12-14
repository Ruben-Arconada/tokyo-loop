import { Matrix4, Vector2, Vector3 } from 'three'
import type { Track } from './Track.ts'
import { CAR_LEN, CAR_OFFSETS, DOOR_ZS, FLOOR_Y, HALF_W, placeCar } from './TrainConsist.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'

export interface StoppedTrain {
  track: Track
  progress: number
}

export interface DoorPassage {
  /** Station coordinates, signed across the platform and along it. */
  edge: Vector2
  inside: Vector2
  /** Distance to the sill from the edge and height of the step on a grade. */
  run: number
  rise: number
}

/** Once per stop. Use the same curved and graded car frames as the door
 * leaves, even in the cab where the exterior meshes are not updated. */
export function stopPassages(train: StoppedTrain, platform: Matrix4, side: number) {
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
    const reach = (lane - sill.x) / normal.x
    doorMask |= 1 << index
    doors.push({
      edge: new Vector2(lane, sill.z + reach * normal.z),
      // Carry the whole billboard behind the opaque inner wall, so the wall
      // itself reveals or hides it instead of switching it off at the kerb.
      inside: new Vector2(sill.x - 0.85 * normal.x, sill.z - 0.85 * normal.z),
      run: Math.abs(lane - sill.x),
      rise: sill.y - PLATFORM_GEOM.top,
    })
  }
  // Match the row of queues as a whole. Spacing alternates between 9.2
  // and 9.8, so independent nearest matches would send pairs of queues
  // through one doorway when stopped halfway between two markers.
  if (!doors.length) return { passages: doors, doorMask }
  const gap = (DOOR_ZS.at(-1)! - DOOR_ZS[0]) / (DOOR_ZS.length - 1)
  // Half a step of tolerance keeps every door in use on a curve.
  if (doors.length === DOOR_ZS.length && doors.every((d, i) => Math.abs(d.edge.y - DOOR_ZS[i]) <= gap / 2 + 0.5)) return { passages: doors, doorMask }
  const shift = Math.round((DOOR_ZS[0] - doors[0].edge.y) / gap)
  const passages = DOOR_ZS.map((_, i) => doors[Math.max(0, Math.min(doors.length - 1, i + shift))])
  return { passages, doorMask }
}
