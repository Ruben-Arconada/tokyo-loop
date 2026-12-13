import { STATIONS } from '../data/stations.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import type { Aabb } from './stationKitContract.ts'
import type { Vec3 } from './stationKitRecipe.ts'

// The public name can move to another physical station. This layout fits
// only Takayama's market canopy and its left-hand platform.
export const TAKAYAMA = STATIONS.findIndex(s => s.placeId === 'takayama' && s.id === 'takayama')

export interface MatsuriStall {
  id: 'hida' | 'dango' | 'soba' | 'tai'
  label: string
  price: number
  /** Station-local footprint centre. Width runs along the counter. */
  x: number
  z: number
  width: number
  depth: number
  end: boolean
  bounds: Aabb
  servicePoint: Vec3
  /** Outward horizontal normal of the counter, in X,Z order. */
  facing: [number, number]
}

function stall(spec: Omit<MatsuriStall, 'bounds' | 'servicePoint' | 'facing'>): MatsuriStall {
  const { x, z, width, depth, end } = spec
  const rx = (end ? width : depth) / 2
  const rz = (end ? depth : width) / 2
  const facing: [number, number] = end ? [0, -1] : [-1, 0]
  const reach = depth / 2 + 1.1
  const y = PLATFORM_GEOM.top
  return {
    ...spec,
    bounds: { min: [x - rx, y, z - rz], max: [x + rx, y + 3.32, z + rz] },
    facing,
    servicePoint: [x + facing[0] * reach, y, z + facing[1] * reach],
  }
}

export const STALLS: readonly MatsuriStall[] = [
  // The bay before this one is directly under the platform camera.
  stall({ id: 'hida', label: '飛騨牛串', price: 600, x: 12.16, z: -11.6, width: 4.1, depth: 2.64, end: false }),
  stall({ id: 'dango', label: 'みたらし', price: 120, x: 12.16, z: -1.99, width: 3.68, depth: 2.64, end: false }),
  stall({ id: 'soba', label: '焼きそば', price: 500, x: 12.16, z: 9.5, width: 4.1, depth: 2.64, end: false }),
  stall({ id: 'tai', label: 'たい焼き', price: 200, x: 9.6, z: 33.24, width: 4.6, depth: 1.94, end: true }),
]

/** A future walker can reach a counter from its public side only. */
export function stallAt(station: number, onFoot: boolean, x: number, z: number): MatsuriStall | undefined {
  if (!onFoot || station < 0 || station !== TAKAYAMA) return
  for (const s of STALLS) {
    if ((x - s.x) * s.facing[0] + (z - s.z) * s.facing[1] <= s.depth / 2) continue
    const dx = x - s.servicePoint[0]
    const dz = z - s.servicePoint[2]
    if (dx * dx + dz * dz <= 1.2 ** 2) return s
  }
}
