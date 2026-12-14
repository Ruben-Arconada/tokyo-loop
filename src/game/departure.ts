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
