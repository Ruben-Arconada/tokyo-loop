import { STATIONS, type StationDef } from '../data/stations.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import type { Aabb } from './stationKitContract.ts'

// Use the public stop identity. Several physical sites kept their old IDs
// when the line was extended to all 47 prefectures.
const stops = new Set<StationDef['placeId']>([
  'nagoya', 'himeji', 'kanazawa', 'kochi', 'fukuoka', 'hiroshima', 'tokyo',
  'sendai', 'shizuoka', 'naha', 'omiya', 'mito', 'akita', 'takamatsu', 'kumamoto',
])

// Same reserve on both sides, behind the queues and clear of the guard.
// A turn towards arriving trains keeps the keypad in sight from the side window.
export const PAYPHONE = { x: 6.9, z: 32, tilt: .51, radius: .55, height: 2.26 } as const

export function payphones() {
  const { x, z, radius: r, height } = PAYPHONE
  const y = PLATFORM_GEOM.top
  const bounds: Aabb = { min: [x - r, y, z - r], max: [x + r, y + height, z + r] }
  return STATIONS.flatMap(({ placeId }, index) =>
    stops.has(placeId) ? [{ index, boxes: [bounds], avoidOnExit: true }] : [])
}
