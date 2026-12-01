import { PLATFORM_GEOM } from './platformGeom.ts'

// ————————————————————————————————————————————————————————————————
// The platform attendant: where he stands and what he does, as plain numbers
// and pure functions, so node can pin both.
//
// He used to stand two units ahead of the stopped cab and 4.7 to its side —
// 67° off the driver's axis, far outside a windscreen that sees 37° — and his
// departure gesture only began once the train was already MOVING. So the one
// person on the platform who is there for the driver saluted a train that
// could no longer see him. Rubén, driving it: "the staff's salute comes at a
// moment when you no longer see him from the cab, leaving the stations".
//
// Two changes, both here:
//  · he stands at the DEPARTURE END of the platform, under the driver's own
//    name board, inside the windscreen's cone of a train stopped on its mark
//    (stationKitRecipe.WINDSCREEN_CONE; the test checks both lateral offsets
//    of the eye the kit already allows for);
//  · the ritual is finished BEFORE the train moves: the arm goes up for the
//    all-clear as the doors close and the bow follows at once, while he is
//    still in the glass. A second bow sees the train off as it starts, for
//    the passengers and the outside cameras.
// ————————————————————————————————————————————————————————————————

/** Where the attendant stands, in the unsigned station frame (x from the track's centre line on the door side, z along travel). */
export const STAFF_STAND = Object.freeze({
  /** Behind the tactile strip (its outer edge is at inner + 1.15). */
  x: PLATFORM_GEOM.inner + 1.3,
  /** 6.6 u ahead of the stopped driver's eye (z = 27.5), short of the driver's board (34.55) and the end fence. */
  z: 34.1,
  /** Half the width of his body on the sprite, for the cone check. */
  halfBody: 0.22,
})

/** Frames of the attendant's row on the sprite sheet (Passengers.ts draws them). */
export const STAFF_POSE = Object.freeze({ stand: 0, point: 2, bow: 3, pointUp: 4 })

export const STAFF_TIMING = Object.freeze({
  /** He points at the arriving train from this far out. */
  approachUnits: 165,
  /** The bow that greets the driver at a stand. */
  arrivalBow: 2.4,
  /** Doors closing: the arm stays up this long (the all-clear), … */
  allClear: 2.4,
  /** … then the salute, held this long, before he stands easy. */
  salute: 2.4,
  /** The bow that sees the train off once it moves. */
  farewell: 2.4,
})

/**
 * What the attendant is in the middle of.
 *  far        nothing in sight
 *  approach   the train is coming in: point and call
 *  stand      the train is at a stand, doors open or about to be
 *  allClear   the doors are closing or shut and the train has not moved yet
 *  farewell   the train has started
 */
export type StaffSituation = 'far' | 'approach' | 'stand' | 'allClear' | 'farewell'

export interface StaffTargetInput {
  /** The train is dwelling at this station (stopped, doors open or closing). */
  stopped: boolean
  doorsOpen: number
  /** The doors are on their way shut. */
  doorsClosing: boolean
  distanceToTarget: number
}

/** The attendant of the station the train is approaching or standing at. */
export function targetSituation(i: StaffTargetInput): StaffSituation {
  if (i.doorsClosing) return 'allClear'
  if (i.doorsOpen > 0.05 || i.stopped) return 'stand'
  if (i.distanceToTarget < STAFF_TIMING.approachUnits) return 'approach'
  return 'far'
}

/**
 * The attendant of the station the train has just been released from: doors
 * shut, target moved on. `moved` is whether the train has turned a wheel
 * since — NOT how far it is from the marker, which reads a whole lap when the
 * stop fell short of it.
 */
export function departedSituation(moved: boolean): StaffSituation {
  return moved ? 'farewell' : 'allClear'
}

/** The frame he shows, `held` seconds into `situation`. Gestures decay to standing; stances do not. */
export function staffFrame(situation: StaffSituation, held: number): number {
  const P = STAFF_POSE
  const T = STAFF_TIMING
  switch (situation) {
    case 'approach':
      return P.point
    case 'stand':
      return held < T.arrivalBow ? P.bow : P.stand
    case 'allClear':
      return held < T.allClear ? P.pointUp : held < T.allClear + T.salute ? P.bow : P.stand
    case 'farewell':
      return held < T.farewell ? P.bow : P.stand
    default:
      return P.stand
  }
}
