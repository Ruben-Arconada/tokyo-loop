// ————————————————————————————————————————————————————————————————
// When the line diagram's stop grades are wiped: at the start of a new lap.
//
// UI.setStationResult paints each stop's grade on its dot and promises it
// lasts «for the rest of the loop», but nothing ever cleared them: on the
// second lap the stations ahead already wore last lap's green or red.
//
// A lap closes at Tokyo (station 0) and the next one starts when the train
// LEAVES it. Not when it stops there: Tokyo's grade is painted on arrival and
// stays on screen the whole dwell, then goes with the rest as the doors shut
// and the train departs (Train's onDepartAnnounce, from 0 to 1). The game's
// first departure from Tokyo fires nothing (the train starts 'running' at the
// platform, with no stop), and there is nothing to clear then anyway.
// Rolling through Tokyo is a lap start too, with no departure event: there
// the others are cleared BEFORE Tokyo's red is painted, so the miss stays
// visible (until Tokyo is reached again) instead of vanishing as it lands.
// A jump with «Ir a una estación» (Train.jumpToApproach) fires neither event
// and clears nothing — that is Rubén's call, not this rule's.
//
// Pure so it is tested under node against the real Train; Game.ts and UI.ts
// cannot be.
// ————————————————————————————————————————————————————————————————

export type LapEvent =
  /** Train's onDepartAnnounce: the doors shut at `from` and the train left it. */
  | { kind: 'departed'; from: number }
  /** Train's onMissed: the train rolled through `station` without stopping. */
  | { kind: 'missed'; station: number }

/** The station a lap starts and ends at. */
export const LAP_ORIGIN = 0

/** True when this event starts a new lap, so the grades on the line diagram are cleared. */
export function startsNewLap(e: LapEvent): boolean {
  return (e.kind === 'departed' ? e.from : e.station) === LAP_ORIGIN
}
