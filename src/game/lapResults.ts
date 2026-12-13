// ————————————————————————————————————————————————————————————————
// When the line diagram's stop grades are wiped: at the start of a new lap.
//
// UI.setStationResult paints each stop's grade on its dot and promises it
// lasts «for the rest of the loop», but nothing ever cleared them: on the
// second lap the stations ahead already wore last lap's green or red.
//
// A lap closes at the chosen departure station. Keep its grade visible
// through the dwell and clear the board when the doors close. If the driver
// skips the station, clear before painting its red dot. The initial start
// and developer jumps fire neither event.
//
// Pure so it is tested under node against the real Train; Game.ts and UI.ts
// cannot be.
// ————————————————————————————————————————————————————————————————

export type LapEvent =
  /** Train's onDepartAnnounce: the doors shut at `from` and the train left it. */
  | { kind: 'departed'; from: number }
  /** Train's onMissed: the train rolled through `station` without stopping. */
  | { kind: 'missed'; station: number }

/** Default departure station (Nagoya). */
export const LAP_ORIGIN = 0

/** True when this event starts a new lap, so the grades on the line diagram are cleared. */
export function startsNewLap(e: LapEvent, origin = LAP_ORIGIN): boolean {
  return (e.kind === 'departed' ? e.from : e.station) === origin
}
