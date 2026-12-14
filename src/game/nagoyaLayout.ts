import { STATIONS } from '../data/stations.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import type { Aabb } from './stationKitContract.ts'
import type { Vec3 } from './stationKitRecipe.ts'

// JL01 is the brick terminal. Its internal recipe name predates the public route.
export const NAGOYA = STATIONS.findIndex((s) => s.id === 'tokyo' && s.placeId === 'nagoya' && s.doorSide === 'left')

export interface NagoyaShop {
  id: 'store' | 'soda' | 'press' | 'kishi' | 'bento'
  label: string
  price: number
  bounds: Aabb
  servicePoint: Vec3
  facing: [-1, 0]
}

function bay(
  id: NagoyaShop['id'],
  label: string,
  price: number,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  counter = 0,
): NagoyaShop {
  const y = PLATFORM_GEOM.top
  return {
    id,
    label,
    price,
    facing: [-1, 0],
    bounds: { min: [x, y, z - width / 2], max: [x + depth, y + height, z + width / 2] },
    servicePoint: [x - 1.05, y, z + counter],
  }
}

export const SHOPS: readonly NagoyaShop[] = [
  // Fictional prices printed on the station shop cards.
  // Inboard of the staff staircase, with the entrance between two columns.
  bay('store', 'おにぎり', 120, 9.16, 30.45, 7.72, 2.92, 3.4, -0.75),
  bay('soda', '緑茶', 100, 10.64, 24.7, 2.86, 1.14, 2.14),
  bay('press', '朝刊', 100, 10.76, -0.73, 4.86, 2.83, 3.15),
  bay('bento', 'みそかつ弁当', 750, 10.76, -5.2, 3.42, 2.83, 3.08),
  bay('kishi', 'きしめん', 300, 10.5, -26.42, 5.38, 3.12, 3.25),
]

export function shopAt(station: number, onFoot: boolean, x: number, z: number) {
  if (!onFoot || station < 0 || station !== NAGOYA) return
  return SHOPS.find((s) => x < s.bounds.min[0] && (s.servicePoint[0] - x) ** 2 + (s.servicePoint[2] - z) ** 2 <= 1.2 ** 2)
}
