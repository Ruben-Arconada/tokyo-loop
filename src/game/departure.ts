import { LEGACY_STAMPS, STATIONS } from '../data/stations.ts'
import { readPref, writePref } from '../storage.ts'

const DEPARTURE_KEY = 'yamanote-departure'

// A saved name from the 30-stop route returns to the same physical platform.
function placeIndex(place: string | null | undefined) {
  const active = STATIONS.findIndex(s => s.placeId === place)
  return active >= 0 ? active : LEGACY_STAMPS.find(s => s.placeId === place)?.index ?? -1
}

/** Use the name on the signs. The internal site called tokyo is actually Nagoya. */
export function departureIndex(search: string): number {
  const place = new URLSearchParams(search).get('from')?.trim().toLowerCase()
  const linked = placeIndex(place)
  if (linked >= 0) return linked
  const saved = readPref(DEPARTURE_KEY)
  return Math.max(0, placeIndex(saved))
}

export function rememberDeparture(index: number) {
  const stop = STATIONS[index]
  if (stop) writePref(DEPARTURE_KEY, stop.placeId)
}

/** Grid focus only. A trip is committed separately by Enter or a click. */
export function departureFocus(index: number, columns: number, key: string): number | null {
  const end = STATIONS.length - 1
  if (key === 'Home') return 0
  if (key === 'End') return end
  if (key === 'ArrowLeft') return Math.max(0, index - 1)
  if (key === 'ArrowRight') return Math.min(end, index + 1)
  if (key === 'ArrowUp') return index < columns ? index : index - columns
  if (key === 'ArrowDown') {
    const nextRow = index - index % columns + columns
    return nextRow > end ? index : Math.min(end, index + columns)
  }
  return null
}
