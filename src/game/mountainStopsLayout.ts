import { STATIONS } from '../data/stations.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { hysteresis, projectedPixels } from './projectedSize.ts'
import { KitRecorder, type Aabb } from './stationKitContract.ts'
import type { Vec3 } from './stationKitRecipe.ts'

type Place = 'koyasan' | 'shirakawa-go' | 'karuizawa'
type Print = 'poster' | 'fascia' | 'postal'
interface Panel {
  center: Vec3
  width: number
  height: number
  face: 'train' | 'arrival'
  print: Print
}

const top = PLATFORM_GEOM.top

/** Measured from the track axis in StationKit coordinates. A roof post
 * at +33 on JL14 moves the little lodge towards the arriving train. */
function site(place: Place, z: number) {
  const index = STATIONS.findIndex(s => s.id === place && s.placeId === place)
  const cabin: Aabb = { min: [8.98, top, z - 3.76], max: [13.66, top + 3.95, z + 3.76] }
  const board: Aabb = { min: [10.47, top, -11.59], max: [13.57, top + 2.85, -8.97] }
  const entrance: Aabb = { min: [7.39, top, -30.29], max: [11.08, top + 3.1, -29.28] }
  const garden: Aabb = { min: [7.03, top, place === 'karuizawa' ? 31.6 : 32.39], max: [9.89, top + 2.97, 34.54] }
  return { place, index, z, cabin, board, entrance, garden }
}
export const MOUNTAIN_STOPS = [
  site('koyasan', 30.32),
  site('shirakawa-go', 30.34),
  site('karuizawa', 28.82),
].filter(s => s.index >= 0)

export function mountainObstacles() {
  return MOUNTAIN_STOPS.map(({ index, cabin, board, entrance, garden }) => ({ index, boxes: [cabin, board, entrance, garden], avoidOnExit: true }))
}

export function mountainDetail(level: number, distance: number, focal: number) {
  if (distance > (level ? 225 : 201)) return 0
  if (distance <= (level === 2 ? 80 : 68) || hysteresis(level === 2, projectedPixels(1, distance, focal), 7.5, 6)) return 2
  return 1
}

/** The tea window, the drying rack and the little waiting room are under
 * existing roofs. The same unsigned coordinates drive the mesh on either
 * side of the track, the passengers' keep-outs and the camera tests. */
export function mountainRecipe(stop: typeof MOUNTAIN_STOPS[number]) {
  const b = new KitRecorder()
  const panels: Panel[] = []
  const { z, place } = stop
  const tea = place === 'koyasan'
  const hida = place === 'shirakawa-go'
  const lodge = place === 'karuizawa'
  const beam = tea ? 0x593224 : hida ? 0x472d22 : 0x42322b
  const wood = tea ? 0x9a6034 : hida ? 0x895135 : 0x885538
  const accent = tea ? 0x813428 : hida ? 0x263e57 : 0x265347
  const roof = tea ? 0x424844 : hida ? 0x95623b : 0x265348
  const ivory = 0xffdfae
  const joinery = lodge ? 0xd6c6a9 : beam
  const lamp = tea ? 0xffaf50 : hida ? 0xffc270 : 0xffdb9c

  // Heights here start at the actual slab, including the small plinths.
  function box(x: number, y: number, along: number, w: number, h: number, d: number, color: number, glow = false, slope = 0) {
    b.box([x, top + y, along], [w, h, d], color, {
      glow, rot: [0, 0, slope], rest: Math.abs(y - h / 2) < .001 ? 'slab' : undefined,
    })
  }
  function round(x: number, y: number, along: number, w: number, h: number, color: number, glow = false) {
    b.cylinder([x, top + y, along], [w, h, w], color, { sides: 6, glow, rest: y === h / 2 ? 'slab' : undefined })
  }
  function panel(x: number, y: number, along: number, width: number, height: number, face: Panel['face'], print: Print) {
    panels.push({ center: [x, top + y, along], width, height, face, print })
  }

  // At the arrival end a lit rail travel print faces the approaching train.
  const entrance = -29.8
  const posterX = 9.23
  box(posterX, 1.87, entrance, 3.18, 1.92, .21, beam)
  for (const s of [-1, 1]) box(posterX + s * 1.23, .48, entrance, .17, .96, .18, beam)
  box(posterX, 2.92, entrance, 3.52, .2, .78, roof)
  box(posterX, 2.8, entrance - .22, 2.52, .075, .14, ivory, true)
  panel(posterX, 1.87, entrance - .12, 3, 1.74, 'arrival', 'poster')

  // A low waiting bench in view of the station lens. A framed print hangs
  // on the windbreak behind it. The vending machine is farther up the line.
  const seatZ = -10.26
  box(12.32, 1.38, seatZ + .63, 2.37, 2.27, .16, beam)
  box(12.32, 2.57, seatZ + .63, 2.49, .14, .6, roof)
  box(12.32, 1.64, seatZ + .534, 2.1, 1.5, .04, 0xc98e59)
  panel(12.32, 1.64, seatZ + .50, 2.03, 1.24, 'arrival', 'poster')
  for (const s of [-1, 1]) box(12.32 + s * .89, .225, seatZ + .29, .15, .45, .94, beam)
  box(12.32, .5, seatZ, 2.26, .12, .59, wood)
  box(12.32, .81, seatZ + .31, 2.26, .34, .1, wood)

  // The kiosk faces the driver's side window at a precise stop. Leave a
  // deep recess for the joinery and wrap the window onto the inbound face.
  const front = 10.37
  const stationSign = hida ? z - .63 : z + 1.36
  box(11.9, .1, z, 3.23, .2, 6.62, 0x625648)
  box(11.98, 1.36, z, 3.15, 2.4, 6.42, wood)
  box(front, 1.53, z, .13, 1.62, 5.96, lamp, true)
  box(11.97, 1.51, z - 3.24, 2.37, 1.37, .1, lamp, true)
  box(11.9, 2.6, z, 3.34, .28, 6.7, beam)
  box(11.98, 2.96, z, 3.19, .48, 6.45, lodge ? ivory : wood)
  box(10.21, 2.61, stationSign, .25, .6, 3.24, accent)
  panel(10.07, 2.61, stationSign, 3.1, .52, 'train', 'fascia')
  box(10.18, .73, z, .44, .1, 6.56, beam)
  for (const s of [-1, 1]) box(10.27, 1.4, z + s * 3.13, .22, 2.6, .29, beam)
  if (lodge) {
    // A timber chalet with a white bargeboard and a fir-green ridge.
    for (const s of [-1, 1]) {
      box(11.49 + s, 3.27, z, 2.2, .22, 7.12, roof, false, -s * .39)
      box(11.49 + s, 3.21, z - 3.58, 2.2, .2, .1, ivory, false, -s * .39)
    }
    box(11.49, 3.72, z, .26, .18, 7.29, roof)
    box(11.49, 3.29, z, 1.93, .2, 6.42, wood)
    box(11.49, 3.47, z, .97, .18, 6.4, beam)
  } else {
    // A tiled eave on the tea window, thick straw on the Hida stall.
    box(11.53, 3.26, z, 4.13, hida ? .39 : .21, 7.21, roof, false, hida ? .18 : .1)
    box(9.49, 2.98, z, .17, .15, 7.24, hida ? 0xb7864f : 0x656663)
    box(9.79, 2.92, z, .15, .12, 6.89, beam)
    box(12.88, 3.28, z, 1.35, .2, 6.37, beam)
  }
  box(10.34, .41, z, .24, .45, 6.16, accent)

  // The coarse prefix already has the window, fascia and complete roof.
  const coarse = b.pieces.length
  const coarsePanels = panels.length

  function planter(x: number, along: number, shade: number) {
    box(x, .18, along, .66, .36, 1.42, 0x88442b)
    box(x, .34, along, .7, .07, 1.5, 0xb96541)
    box(x, .385, along, .58, .04, 1.35, 0x392d23)
    for (let i = -1; i < 2; i++) {
      const px = x + .08 * i
      const pz = along + i * .44
      const h = i === 0 ? .43 : .33
      for (const dir of [-1, 1]) {
        box(px + .08 * dir, .38 + h * .38, pz, .24, h, .33, dir === 1 ? 0x547338 : 0x3e6136, false, -dir * .62)
        round(px + .14 * dir, .35 + h * .83 + dir * .07, pz + dir * .08, .19, .13, i === dir ? 0xffdaa4 : shade)
      }
    }
  }
  planter(10.89, seatZ, tea ? 0xb8514e : hida ? 0xeb9d44 : 0x9463a7)
  planter(8.76, 33.56, tea ? 0xf0b14f : hida ? 0xbc4831 : 0xee7381)
  box(12.32, 2.46, seatZ + .41, 1.96, .08, .11, ivory, true)
  // Slender muntins. The lower halves pick up the colour of the counter.
  for (let i = -3; i <= 3; i++) box(10.27, 1.52, z + i * .75, .12, 1.62, i % 2 === 0 ? .07 : .12, joinery)
  for (const y of [1.01, 1.87, 2.28]) box(10.24, y, z, .085, .065, 6.06, joinery)
  for (let i = -1; i <= 1; i++) box(11.97 + .57 * i, 1.52, z - 3.31, .088, 1.43, .074, joinery)
  box(11.97, 1.61, z - 3.31, 2.5, .082, .075, joinery)
  box(11.97, .81, z - 3.31, 2.64, .1, .22, beam)
  for (const s of [-1, 1]) {
    box(11.97 + 1.27 * s, 1.39, z - 3.25, .16, 2.6, .16, beam)
    box(10.18, 2.61, stationSign + 1.64 * s, .28, .67, .065, beam)
  }
  box(10.1, 2.92, stationSign, .28, .06, 3.35, joinery)

  if (!lodge) {
    // A timber-and-paper path light on the platform end, framed in the
    // side window even when the cab pillar hides the main counter.
    const x = 7.59, u = 33.94
    box(x, .12, u, .79, .24, .79, 0x635749)
    box(x, .73, u, .36, 1.03, .36, wood)
    box(x, 1.27, u, .82, .13, .82, beam)
    box(x, 1.77, u, .66, .89, .66, tea ? 0xffbc5b : 0xf7de95, true)
    for (const i of [-1, 1]) for (const j of [-1, 1]) box(x + i * .33, 1.77, u + j * .33, .07, .91, .07, beam)
    box(x, 1.76, u, .71, .05, .71, beam)
    box(x, 2.27, u, .95, .15, .95, roof)
    box(x, 2.37, u, .73, .1, .74, roof)
  }
  if (tea) {
    // A pair of ribbed chōchin and a short indigo noren.
    for (const off of [-2.64, 2.42]) {
      round(9.82, 2.77, z + off, .055, .39, beam)
      round(9.82, 2.22, z + off, .56, .75, 0xff9a41, true)
      for (const end of [-1, 1]) {
        round(9.82, 2.22 + .39 * end, z + off, .38, .08, beam)
        round(9.82, 2.22 + .27 * end, z + off, .58, .03, accent)
      }
    }
    box(9.99, 2.25, z - .44, .09, .09, 3.95, 0xc58a44)
    for (let i = -2; i <= 2; i++) {
      const zs = z - .44 + i * .71
      box(9.98, 2.02, zs, .055, .47 + .035 * (i % 2), .68, 0x2d4750)
      box(9.94, 1.89, zs, .035, .044, .68, ivory)
    }
    box(9.97, .86, z - .43, .74, .13, 4.69, 0xb46838)
    round(9.9, 1.1, z - 1.36, .51, .38, 0x293535)
    round(9.9, 1.3, z - 1.36, .32, .07, 0x47473d)
    for (let i = 0; i < 3; i++) round(9.79, 1.02, z - .51 + i * .4, .19, .21, ivory)
  } else if (hida) {
    // Hida's drying rack. Amber fruit hang at uneven intervals from the
    // straw eave. The stall's warm light is behind them.
    for (let i = 0; i < 5; i++) {
      const zs = z + 1.32 + i * .36
      box(9.78, 2.08, zs, .032, 1.67, .032, 0xd4a265)
      for (let j = 0; j < 4; j++) {
        round(9.78, 1.32 + j * .39 + .06 * (i % 2), zs, .24, .24, (i + j) % 3 ? 0xe2762c : 0xc34820)
      }
    }
    box(9.92, .84, z - .9, .91, .21, 4.09, beam)
    for (let j = 0; j < 3; j++) {
      box(9.85, 1.06, z - 2.15 + j * 1.27, .64, .23, 1.18, 0xc08950)
      box(9.85, 1.2, z - 2.15 + j * 1.27, .54, .12, 1.01, [0x964332, 0xd98543, 0x829041][j])
    }
  } else {
    // Cast-iron pillar box, enamel collection plate, bench and travel case.
    const post = 33.65
    // A second enamel frame on the side of the windbreak, seen above the
    // letter box through the narrow right-hand cab window on this curve.
    box(9.61, 1.41, 33.13, .16, 2.82, 2.58, beam)
    box(9.55, 2.84, 33.09, .57, .13, 2.84, roof)
    box(9.42, 2.74, 33.09, .12, .09, 2.24, ivory, true)
    panel(9.515, 1.84, 33.09, 2.43, 1.47, 'train', 'poster')
    round(7.53, .1, post, .83, .2, 0x514b44)
    round(7.53, .78, post, .58, 1.23, 0xb7281d)
    round(7.53, 1.34, post, .73, .14, 0xe03824)
    round(7.53, 1.46, post, .5, .13, 0xb72d1e)
    box(7.22, 1.1, post, .055, .104, .39, 0x231e21)
    box(7.23, .76, post, .055, .33, .29, ivory)
    panel(7.193, .76, post, .27, .31, 'train', 'postal')
    for (const s of [-1, 1]) box(9.69, .25, z + s * 1.34, .55, .5, .14, beam)
    box(9.69, .54, z, .67, .12, 3.16, 0xbe8a52)
    box(9.69, .88, z + .87, .4, .56, .9, 0x8c4231)
    for (const s of [-1, 1]) box(9.69, .88, z + .87 + s * .28, .422, .58, .056, 0xbc9263)
    box(9.69, 1.18, z + .87, .14, .08, .26, beam)
  }
  return { pieces: b.pieces, panels, coarse, coarsePanels }
}
