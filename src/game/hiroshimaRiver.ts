import * as THREE from 'three'
import { GeometryBatch } from './ArtKit'
import type { Season } from './Seasons'

/** Inset behind the tree line, looking diagonally up the incoming track.
 * Keep the open window bays, bare drum and silhouetted ribs against the sky.
 * No baked-in light or lettering on this side of the tracks. */
function riversideHall(batch: GeometryBatch, bank: THREE.Matrix4) {
  const hall = bank.clone().multiply(new THREE.Matrix4().makeRotationY(.73).setPosition(47.6, .39, -36))
  const wall = 0xb3a38e, brick = 0x906f5d, ash = 0x83786c, stone = 0xb7af9c, iron = 0x2d3030
  const body = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) =>
    batch.box(hall, [x, y + h / 2, z], [w, h, d], c, undefined, { snow: true })
  body(0, -.09, 0, 25.3, .61, 10.1, ash)
  // Two low wings with an irregular brick edge. Leave daylight through
  // the top storey even when seen from the reverse orbit.
  for (const sign of [-1, 1]) {
    const x = sign * 7.8
    for (const z of [-4.3, 4.3]) {
      body(x, .45, z, 9.1, 1.2, .88, ash)
      body(x, 3.78, z, 9.1, 1.02, .88, brick)
      body(x, 4.21, z, 9.4, .24, 1.09, stone)
      body(x, 6.9, z, 9.08, .68, .87, wall)
      for (let j = 0; j < 4; j++) {
        const height = 7.45 + [1.71, .48, .96, .07][sign > 0 ? j : 3 - j]
        body(sign * (3.75 + j * 2.67), 1.57, z, 1.11, height - 1.57, .81, j % 2 ? wall : brick)
      }
    }
    const edge = sign * 11.91
    body(edge, .46, 0, .8, 1.32, 8.15, wall)
    body(edge, 3.67, 0, .78, 1.15, 8.18, wall)
    for (const z of [-2.4, 0, 2.4]) body(edge, 1.71, z, .77, 4.4 + z * sign * .72, .9, brick)
    body(sign * 4.62, .5, 0, 1.14, 8.88, 8.4, brick)
    body(sign * 3.71, 7.06, 0, 1.56, 4.46, 9.58, wall)
  }
  body(0, .44, 4.24, 7.5, 7.6, .69, ash)
  body(0, 7.92, 4.24, 7.5, 1.67, .69, brick)
  const drum = (y: number, w: number, h: number, color: number) =>
    batch.cylinder(hall, [0, y + h / 2, -3.48], [w, h, w], color, 8, [0, Math.PI / 8, 0], { snow: true })
  drum(-.06, 9.8, 1.16, ash)
  drum(1.09, 8.32, 9.81, 0x353330)
  drum(4, 9.54, .73, wall)
  drum(8.06, 9.72, .91, stone)
  drum(10.43, 9.6, .73, wall)
  drum(11.13, 9.96, .44, ash)
  drum(13.71, 9.6, .58, brick)
  drum(14.24, 9.92, .35, ash)
  for (let j = 0; j < 8; j++) {
    const angle = j * Math.PI / 4 + Math.PI / 8
    const a = Math.sin(angle), b = Math.cos(angle)
    batch.box(hall, [4.23 * a, 5.79, 4.23 * b - 3.48], [1.75, 9.66, 1.01], j % 2 ? wall : stone, [0, angle, 0])
    batch.box(hall, [4.37 * a, 12.64, 4.37 * b - 3.48], [1.69, 2.22, .76], j % 2 ? brick : wall, [0, angle, 0])
  }

  // Twelve curved radial ribs and the surviving horizontal hoops. Four
  // sides per section give the thin ribs a daylight edge in both directions.
  const centre = new THREE.Vector3(0, 14.56, -3.48)
  const arch = new THREE.TorusGeometry(.5, .012, 4, 12, Math.PI)
  for (let i = 0; i < 6; i++)
    batch.add(arch, hall, centre, new THREE.Vector3(8.95, 10.24, 8.95), iron, new THREE.Euler(0, i * Math.PI / 6, 0))
  const ring = new THREE.TorusGeometry(.5, .012, 4, 16)
  for (const a of [.43, .9, 1.29]) {
    const d = 8.95 * Math.cos(a)
    batch.add(ring, hall, new THREE.Vector3(0, 14.56 + 5.12 * Math.sin(a), -3.48), new THREE.Vector3(d, d, 8), iron,
      new THREE.Euler(Math.PI / 2, 0, 0))
  }
  drum(19.62, .69, .38, iron)
  arch.dispose()
  ring.dispose()
}

/** One draw including the short reach of the delta, the low embankment and
 * the trees. The city surface here is level; the banks rise above the water. */
export function riverside(bank: THREE.Matrix4) {
  const batch = new GeometryBatch({ finish: 'baked' })
  const slab = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, snow = false) =>
    batch.box(bank, [x, y, z], [w, h, d], c, undefined, { snow })
  slab(43, .13, -53, 37, .52, 94, 0x728451, true)
  slab(39, .393, -36, 28, .024, 21, 0x948679, true)
  slab(19.2, .035, -53, 10.6, .08, 94, 0x467c84)
  slab(12.32, .045, -53, 3.16, .29, 94, 0xb1a990, true)
  slab(24.83, .195, -53, 1.24, .52, 94, 0x6a6e65)
  slab(24.83, .46, -53, 1.39, .13, 94, 0xaeaa9c, true)
  slab(27.5, .43, -53, 4, .12, 94, 0xb3aa94, true)
  for (const z of [-96, -10]) {
    slab(19.2, .74, z, 11.31, .56, 4.12, 0x85857c, true)
    for (const side of [-1, 1]) {
      slab(19.2, 1.47, z + 1.98 * side, 11.38, .82, .17, 0xa2a093, true)
      slab(19.2, 1.9, z + 1.98 * side, 11.42, .11, .26, 0x705349)
      slab(19.2 + 5.32 * side, .27, z, .72, .83, 4.22, 0x68665c)
      batch.box(bank, [19.2 + 7.03 * side, .39, z], [3.04, .65, 4.12], 0x9e9d8b, [0, 0, -side * .19], { snow: true })
    }
  }
  riversideHall(batch, bank)

  const crown = new THREE.IcosahedronGeometry(.5, 0)
  const greens: [number, number, number][] = []
  const v = new THREE.Vector3()
  for (const [i, [x, z, h]] of [
    [30,-86,5.1], [34,-80,6], [30,-74,5.2], [33,-68,4.9], [30,-60,3.8],
    [31,-36,3.7], [33,-27,5.5], [30,-20,4.6], [37,-15,6],
    [55,-15,8.2], [47,-21,8.1], [57,-29,7.3], [49,-79,6.6], [56,-70,8.4], [58,-86,7.4],
  ].entries()) {
    slab(x, .28 + h * .31, z, .45, h * .62, .46, 0x594738)
    const first = batch.bakedIndexCount
    for (const j of [-1, 0, 1]) {
      const w = j ? .58 : .84
      v.set(x + j * h * .24, .23 + (j ? .63 : .75) * h, z + j * h * .22)
      batch.add(crown, bank, v, new THREE.Vector3(w * h, .67 * h, .86 * w * h), 0xffffff,
        new THREE.Euler(j * .17, i * 1.4, j * .34), { snow: true })
    }
    greens.push([first, batch.bakedIndexCount, i % 3])
  }
  crown.dispose()
  const coarse = batch.bakedIndexCount
  // Thin ripples break the reflection, kept out of the distant draw range.
  for (let i = 0; i < 37; i++)
    slab(14.6 + (i * 3.71) % 8.6, .084, -90 + (i * 7.7) % 74, .11, .01, 1.37 + (i * 3.8) % 4,
      [0x73a09e, 0x376c78, 0x5f949d][i % 3])
  for (let i = 0; i < 25; i++) slab(25.15, .95, -91 + i * 3.2, .09, .92, .09, 0x4b514c)
  for (const y of [.91, 1.39]) slab(25.15, y, -52.6, .09, .082, 76.8, 0x48524e)
  const geo = batch.finish()!
  const color = geo.getAttribute('color')
  // Only the foliage changes. Cache one shade per white vertex, keeping
  // the baked gradients without retaining a second copy of the whole bank.
  const shade = new Float32Array(greens.reduce((sum, [from, to]) => sum + to - from, 0))
  let k = 0
  for (const [from, to] of greens) {
    for (let i = from; i < to; i++) shade[k++] = color.getX(geo.index!.getX(i))
  }
  const shades: Record<Season, number[]> = {
    spring: [0x799a58, 0x567d50, 0x97a45b],
    summer: [0x467547, 0x446847, 0x788b4d],
    autumn: [0xa76c32, 0x9e502e, 0x718445],
    winter: [0x657366, 0x435b51, 0x63705c],
  }
  const c = new THREE.Color()
  function season(s: Season) {
    let j = 0
    for (const [from, to, ink] of greens) {
      c.setHex(shades[s][ink])
      for (let i = from; i < to; i++) {
        const k = geo.index!.getX(i)
        const a = shade[j++]
        color.setXYZ(k, c.r * a, c.g * a, c.b * a)
      }
    }
    color.needsUpdate = true
  }
  season('spring')
  return { geo, coarse, season }
}
