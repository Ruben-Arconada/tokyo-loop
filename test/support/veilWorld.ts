// A test world WITH an obstacle grid (ObstacleGrid), for the veil (StreetSpots.veil, kidLo/kidHi): the plan finds the
// grid behind the world's `blocked` (ObstacleGrid.asked) and asks it one box at a time (lowAcrossBoth), as the game's
// does — a world of walls answered by columns never reaches that path. Pieces stand along the line past a station on
// the driver's right (side +1), from the ground the plan stands its spots on (groundHeightAt).
import * as THREE from 'three'
import { groundHeightAt, type Track } from '../../src/game/Track.ts'
import { STATIONS } from '../../src/data/stations.ts'
import { ObstacleGrid, type StreetWorld } from '../../src/game/streetLife.ts'

/** One kind of piece down a stretch [from, to] u past the station's marker, `lat` out on side +1. */
export interface VeilPiece {
  from: number
  to: number
  lat: number
  /** Over the ground: its bottom and top (a box: solid; a plate: only its vertical faces, e.g. a fence's rail). */
  bottom: number
  top: number
  /** 'wall' a box 0.26 thick in 2 u lengths; 'plate' a vertical plane; 'post' a 0.2 u square post every `every` u. */
  kind: 'wall' | 'plate' | 'post'
  every?: number
}

export function veilMeshes(track: Track, station: string, pieces: readonly VeilPiece[]): THREE.Mesh[] {
  const L = track.getLength()
  const m0 = track.markerFor(STATIONS.findIndex((s) => s.id === station)).tFraction
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const out: THREE.Mesh[] = []
  for (const piece of pieces) {
    const step = piece.kind === 'post' ? (piece.every ?? 10) : 2
    for (let d = piece.from; d < piece.to; d += step) {
      const t = m0 + (d + step / 2) / L
      track.pointAt(t, p)
      track.tangentAt(t, tg)
      tg.y = 0
      tg.normalize()
      const h = piece.top - piece.bottom
      const g = groundHeightAt(p.y, piece.lat)
      const geo =
        piece.kind === 'plate'
          ? new THREE.PlaneGeometry(step + 0.05, h).rotateY(Math.PI / 2)
          : piece.kind === 'post'
            ? new THREE.BoxGeometry(0.2, h, 0.2)
            : new THREE.BoxGeometry(0.26, h, step + 0.05)
      const mesh = new THREE.Mesh(geo)
      mesh.position.set(p.x - tg.z * piece.lat, g + piece.bottom + h / 2, p.z + tg.x * piece.lat)
      mesh.rotation.y = Math.atan2(tg.x, tg.z)
      out.push(mesh)
    }
  }
  return out
}

/** The world the plan is handed: the grid's own `blocked` (so the plan finds the grid), nothing else solid. */
export function veilWorld(track: Track, station: string, pieces: readonly VeilPiece[], rest: Omit<StreetWorld, 'blocked' | 'boards'>): { grid: ObstacleGrid; world: StreetWorld } {
  const grid = new ObstacleGrid(veilMeshes(track, station, pieces), () => true)
  return { grid, world: { ...rest, boards: [], blocked: (x: number, z: number, y: number, r: number) => grid.blocked(x, z, y, r) } }
}
