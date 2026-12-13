import * as THREE from 'three'
import { TAKAYAMA } from './matsuriLayout.ts'
import type { NearRowPiece } from './nearRowLayout.ts'
import type { Vec3 } from './stationKitRecipe.ts'
import type { Neighbour } from './Passengers.ts'

/** In front of a barn, +u is the viewer's right, +d is towards the railway.
 * Place everything on the actual timber front, never on a nominal lot centre. */
export interface FestivalFront {
  half: number
  eave: number
  porch: number
  window: { u: number; bottom: number; top: number; half: number }
  door: { u: number; top: number; half: number }
  shop: 'potatoes' | 'amazake' | null
  point: (u: number, d: number, h: number) => Vec3
}

export const NEIGHBOUR_LIMIT = 8
export const DECK_HEIGHT = 0.025

/** The approach has two pairs of timber buildings opposite JL08. This is
 * inside the station gap in the street plan. Elsewhere the paths own the ground. */
export function festivalStreet(
  pieces: readonly NearRowPiece[],
  station: THREE.Matrix4,
  markerS: number,
  groundAt: (piece: NearRowPiece, x: number, z: number, lateral: number) => number,
) {
  const fronts: FestivalFront[] = []
  const neighbours: Neighbour[] = []
  const inverse = station.clone().invert()
  const candidates = pieces
    .filter((p) => p.kind === 'barn' && p.zone === TAKAYAMA && p.side === 1 && p.s - markerS > -9 && p.s - markerS < 47)
    .sort((a, b) => a.s - b.s)
  for (const p of candidates) {
    const wall = p.parts.find((a) => a.shape === 'box' && a.y0 > 0)
    const door = p.parts.find((a) => a.shape === 'face' && a.y0 < 0.5)
    const pane = p.parts.find((a) => a.shape === 'face' && a.y0 > 1)
    if (!wall || !door || !pane || wall.along1 < 3.3 || p.groundMax - p.groundMin > 0.06) continue
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw)
    const ox = p.x + c * (p.depth / 2 - wall.out0),
      oz = p.z - s * (p.depth / 2 - wall.out0)
    const lateral = p.front + wall.out0
    const ground = groundAt(p, ox, oz, lateral)
    const sunk = ground - p.baseY
    const v = new THREE.Vector3()
    const point = (u: number, d: number, h: number): Vec3 => {
      v.set(ox - s * u + c * d, ground + h, oz - c * u - s * d).applyMatrix4(inverse)
      return [v.x, v.y, v.z]
    }
    const opening = (a: typeof door) => ({
      u: -(a.along0 + a.along1) * 0.5,
      half: (a.along1 - a.along0) * 0.5,
      top: a.y1 - sunk,
    })
    const window = { ...opening(pane), bottom: pane.y0 - sunk }
    const doorFrame = opening(door)
    const delta = p.s - markerS
    // Keep counters on the window side and a clear strip across the sliding doors.
    const room = lateral - 2.85 > 8.5 && doorFrame.u - doorFrame.half - window.u > 1.3
    const shop = room && delta < 3 ? 'potatoes' : room && delta > 26 && delta < 40 ? 'amazake' : null
    // The front strip starts 8.5 units from the track. Keep a margin for
    // the slight yaw of each building relative to the rails.
    const porch = Math.min(shop ? 2.99 : 2.22, lateral - 8.72)
    if (porch < 1.46) continue
    fronts.push({ half: wall.along1, eave: wall.y1 - sunk, door: doorFrame, window, point, shop, porch })
    const neighbour = (u: number, d: number, row: number, scale: number, pose: Neighbour['pose'], flip = false) => {
      if (neighbours.length >= NEIGHBOUR_LIMIT || d > porch - 0.16 || Math.abs(delta - u) > 47) return
      const x = ox - s * u + c * d,
        z = oz - c * u - s * d
      const y = groundAt(p, x, z, lateral - d)
      if (Math.abs(y - ground) > 0.05) return
      neighbours.push({ x, y: ground + DECK_HEIGHT, z, row, scale, pose, flip })
    }
    if (shop) {
      const first = shop === 'potatoes'
      neighbour(window.u + 0.19, 0.68, first ? 3 : 5, first ? 1.06 : 1, 'rest', !first)
      neighbour(window.u - 0.5, 2.52, first ? 18 : 7, first ? 0.965 : 1.04, 'back', first)
      if (first) neighbour(doorFrame.u + 0.84, 1.31, 6, 0.99, 'rest', true)
    } else if (delta < 20) {
      neighbour(-0.78, 1.58, 4, 1.035, 'talk')
      neighbour(0.97, 1.39, 13, 1.005, 'talk', true)
    } else {
      neighbour(doorFrame.u - 0.24, 1.22, 15, 0.968, 'rest', true)
    }
  }
  return { fronts, neighbours }
}
