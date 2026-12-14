import { TOWN_SCENES } from './townScenes.ts'
import type { StationDef } from '../data/stations.ts'
import { STATIONS } from '../data/stations.ts'
import { placeShell, ShellClearance, type ShellTrack } from './stationShells.ts'

/** In each station's frame. +X is the driver's left, +Z is forward.
 * Surveyed lots, keyed to the city on the sign, independent of door side. */
export type Place = StationDef['placeId']
export type Parcel = readonly [leftMin: number, leftMax: number, back: number, front: number, height: number]
export const PLOTS: Partial<Record<Place, readonly Parcel[]>> = {
  nagoya: [[24, 56, -60, -50, 23]],
  himeji: [
    [-68, -29, -33, 23, 36],
    [-52, -10, -110, -24, 24],
  ],
  susukino: [[-35, -19, -25, -7, 22]],
  nishiki: [[13, 32, -35, -13, 12]],
  koyasan: [[15, 21, -40, -10, 5]],
  kanazawa: [[-34, -15, -24, 0, 10]],
  takayama: [[-30, -17, -26, -13, 15]],
  ureshino: [[-23, -12, -81, -49, 7]],
  gokayama: [
    [-24, -10, -35, -5, 17],
    [-22, -10, -55, -35, 7],
  ],
  kochi: [
    [11, 38, -27, -2, 16],
    [12, 30, -65, -24, 12],
  ],
  fukuoka: [[-30, -14, -18, 3, 7]],
  karuizawa: [[14, 22, -39, -6, 16]],
  hiroshima: [
    [10, 62, -102, -4, 23],
    [62, 80, -6, 26, 23],
    [-23, -15, 38, 100, 6],
    [-27, -19, 100, 151, 6],
    [-35, -23, -29, 1, 4.5],
  ],
  nagasaki: [
    [-35, -13, -23, 0, 15],
    [-35, -8, -72, -23, 12],
  ],
  tokyo: [[-56, -28, 35, 67, 72]],
  sendai: [[10, 17, -37, -11, 11]],
  beppu: [
    [27, 50, 2, 29, 45],
    [8, 43, -104, 2, 26],
  ],
  shizuoka: [
    [-24, -12, -30, 2, 10],
    [-25, -9, -60, -24, 8],
  ],
  yokkaichi: [
    [-32, -15, -25, -3, 25],
    [-25, -9, -60, -24, 8],
  ],
  chiba: [
    [13, 34, -27, 1, 16],
    [10, 27, -66, -20, 8],
  ],
  naha: [
    [12, 22, -22, -9, 10],
    [10, 27, -66, -20, 8],
  ],
  kurashiki: [
    [-34, -13, -40, 4, 10],
    [-28, -9, -90, -38, 12],
  ],
  kamakura: [[14, 25, -31, 1, 15]],
  niigata: [
    [25, 70, -20, -2, 48],
    [12, 56, -109, -21, 28],
  ],
  omiya: [
    [28, 47, -11, 9, 28],
    [7, 46, -111, -10, 24],
  ],
}

// Small town scenes face the opposite side to the platform. Keep them
// clear of the train, its CCTV and the first view of the boarding ramp.
for (const s of STATIONS) {
  if (Object.hasOwn(TOWN_SCENES, s.placeId)) {
    PLOTS[s.placeId] = [s.doorSide === 'left' ? [-33, -14, -43, -22, 18] : [14, 33, -43, -22, 18]]
  }
}

export function reservePlaces(track: ShellTrack, kit: ShellClearance) {
  const plots = []
  for (const [i, s] of STATIONS.entries()) {
    const cells = PLOTS[s.placeId]
    if (!cells || s.placeId === 'nagoya') continue // Mounted on the existing roof.
    // StationKit's frame always points towards the platform.
    const left = s.doorSide === 'left'
    plots.push(
      placeShell(
        track,
        i,
        cells.map(([a, b, z0, z1, y1]) => ({
          x0: left ? a : -b,
          x1: left ? b : -a,
          z0,
          z1,
          y0: -2,
          y1,
        })),
      ),
    )
  }
  // A parcel includes open ground and sightlines. Keep scatter and
  // pedestrians out, without treating that open air as a station roof
  // or diverting the existing utility line over the new surroundings.
  const reserves = new ShellClearance(plots)
  class CityLots extends ShellClearance {
    override propBlocked(x: number, z: number, radius: number) {
      return super.propBlocked(x, z, radius) || reserves.propBlocked(x, z, radius)
    }
  }
  return new CityLots(kit.shells)
}
