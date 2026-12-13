import { STATIONS } from '../data/stations.ts'
import { readPref, writePref } from '../storage.ts'

const DEPARTURE_KEY = 'yamanote-departure'

/** Use the name on the signs. The internal site called tokyo is actually Nagoya. */
export function departureIndex(search: string): number {
  const place = new URLSearchParams(search).get('from')?.trim().toLowerCase()
  const linked = STATIONS.findIndex(s => s.placeId === place)
  if (linked >= 0) return linked
  const saved = readPref(DEPARTURE_KEY)
  return Math.max(0, STATIONS.findIndex(s => s.placeId === saved))
}

export function rememberDeparture(index: number) {
  const stop = STATIONS[index]
  if (stop) writePref(DEPARTURE_KEY, stop.placeId)
}
