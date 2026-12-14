import * as THREE from 'three'
import type { Track } from './Track.ts'
import { TRENCH_APPROACH } from './corridorLayout.ts'
import { CHEVRON, distancePlate, DOOR, HATCH, MOSAIC, PHONE, SODIUM, WALK, WHITE, type Print } from './tunnelArt.ts'

/** Retaining walls at the two portals. Leave the driver's left clear for
 * the installed approach boards, including the 100 m plate at Shinsekai. */
export function trenchPanels(track: Track, entry: number, exit: number, boards: readonly { t: number }[], material: THREE.Material) {
  const length = track.getLength()
  const pitch = 7, panelLength = pitch + .3
  const keepClear = panelLength / 2 + .3 // post, setback and lean
  // From the board back towards the portal. The cab is still climbing
  // here, so both of the nearest panels need to clear the lower corners.
  const heights = [.85, .95, 1.65, 2.35]
  const panels = new THREE.InstancedMesh(
    new THREE.BoxGeometry(.5, 3, panelLength), material, 4 * Math.ceil(TRENCH_APPROACH / pitch),
  )
  panels.receiveShadow = true
  const dummy = new THREE.Object3D()
  let count = 0
  for (const from of [entry - TRENCH_APPROACH / length, exit]) {
    for (let d = 0; d < TRENCH_APPROACH; d += pitch) {
      const t = from + d / length
      const p = track.pointAt(t)
      const tangent = track.tangentAt(t)
      const inv = 1 / Math.hypot(tangent.x, tangent.z)
      let leftHeight = 3
      for (const board of boards) {
        const gap = (board.t - t) * length
        if (gap < -keepClear) continue
        const bay = Math.floor((gap - keepClear) / pitch)
        if (bay < heights.length) leftHeight = Math.min(leftHeight, bay < 0 ? 0 : heights[bay])
      }
      for (const side of [1, -1]) {
        const height = side < 0 ? leftHeight : 3
        if (!height) continue
        dummy.position.set(p.x - tangent.z * inv * side * 7.3, p.y - .6 + height / 2, p.z + tangent.x * inv * side * 7.3)
        dummy.scale.y = height / 3
        dummy.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0)
        dummy.rotateZ(-side * .06)
        dummy.updateMatrix()
        panels.setMatrixAt(count++, dummy.matrix)
      }
    }
  }
  panels.count = count
  panels.instanceMatrix.needsUpdate = true
  return panels
}

/** x is to the driver's right and s runs from the first portal, in track
 * units. The welded lining is authoritative, even at the bottom of the dip. */
type Point = [x: number, y: number, s: number]
type End = [x: number, y: number]
interface Bore {
  start: number
  length: number
  bays: number
  width: number
  height: number
  lampOffset: number
}

/** One opaque draw, including all the lettering and reflected light. No
 * transparent cards, moving lights or per-frame updates under the river. */
export function tunnelKit(track: Pick<Track, 'getLength' | 'pointAt' | 'tangentAt'>, bore: Bore) {
  const { start, length, bays, width, height, lampOffset } = bore
  const bay = length / bays
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  const frames = new Map<number, { p: THREE.Vector3; nx: number; nz: number }>()
  function vertex([x, y, s]: Point, level: number, u: number, v: number) {
    let frame = frames.get(s)
    if (!frame) {
      const t = start + s / track.getLength()
      const a = track.tangentAt(t).setY(0).normalize()
      frame = { p: track.pointAt(t), nx: -a.z, nz: a.x }
      frames.set(s, frame)
    }
    const { p, nx, nz } = frame
    positions.push(p.x + nx * x, p.y + y, p.z + nz * x)
    colors.push(color.r * level, color.g * level, color.b * level)
    uvs.push(u / 1024, 1 - v / 512)
  }

  function quad(a: Point, b: Point, c: Point, d: Point, ink: number, tile = WHITE, near = 1, far = near) {
    const n = positions.length / 3
    const [u, v, w, h] = tile
    color.setHex(ink)
    vertex(a, near, u, v); vertex(b, far, u + w, v)
    vertex(c, far, u + w, v + h); vertex(d, near, u, v + h)
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  // A pair of lit, folded faces makes a stringer or pipe. The underside is
  // in shade. No backs buried behind the wall and no cap at internal joins.
  function run(a: End, b: End, z: number, end: number, ink: number, tile = WHITE, lo = 1, hi = lo) {
    quad([...a, z], [...a, end], [...b, end], [...b, z], ink, tile, lo, hi)
  }
  function facing(s: number, x: number, y: number, w: number, h: number, ink: number, tile = WHITE) {
    quad([x - w / 2, y + h, s], [x + w / 2, y + h, s], [x + w / 2, y, s], [x - w / 2, y, s], ink, tile)
  }
  function sidePrint(side: number, s: number, x: number, y: number, w: number, h: number, tile: Print, ink: number) {
    run([x * side, y + h], [x * side, y], s + side * w / 2, s - side * w / 2, ink, tile)
  }
  function rim(side: number, z: number, a: End, b: End, c: End, d: End) {
    // Chamfer the haunches, leaving the rigid contact wire unobstructed.
    const at = (p: End, depth: number): Point => [side * p[0], p[1], depth]
    quad(at(d, z), at(c, z), at(c, z + .36), at(d, z + .36), 0x252c2c)
    quad(at(a, z + .36), at(b, z + .36), at(c, z + .36), at(d, z + .36), 0x343b3c)
    const inner: End = [d[0] * .86 + a[0] * .14, d[1] * .86 + a[1] * .14]
    const outer: End = [c[0] * .86 + b[0] * .14, c[1] * .86 + b[1] * .14]
    quad(at(a, z), at(b, z), at(outer, z), at(inner, z), 0x505751)
    quad(at(inner, z), at(outer, z), at(c, z), at(d, z), 0x948972)
  }

  for (const side of [-1, 1]) {
    const wall = side * width
    const edge = side * 3.64
    // Gutter, kerb, inspection walk, two cable trays, copper return and
    // handrail. Sample in half bays so the sodium pools really alternate.
    for (let j = 0; j < 2 * bays; j++) {
      const a = j * bay / 2, b = (j + 1) * bay / 2
      const light = (k: number) => k % 2 === 0 ? .25 : k % 4 === (side > 0 ? 1 : 3) ? .98 : .47
      const strip = (x1: number, y1: number, x2: number, y2: number, ink: number, tile = WHITE) =>
        run([side * x1, y1], [side * x2, y2], a, b, ink, tile, light(j), light(j + 1))
      strip(3.14, -.133, 3.7, -.133, 0x262b29)
      strip(3.64, .405, 3.64, -.32, 0x535751)
      strip(width, .48, 3.64, .48, 0xffe6bf, WALK)
      strip(3.64, .48, 3.64, .405, 0xb9a57a)
      strip(5.83, 1.48, 5.69, 1.48, 0xb6a483)
      strip(5.69, 1.48, 5.69, 1.40, 0x786952)
      strip(5.76, 4.08, 5.76, 3.92, 0x81796a)
      strip(5.76, 3.92, 5.96, 3.88, 0x282c29)
      strip(5.73, 4.88, 5.73, 4.49, 0x484d4e)
      for (const y of [4.57, 4.75]) {
        strip(5.65, y + .09, 5.58, y + .045, 0x909088)
        strip(5.58, y + .045, 5.63, y - .06, 0x252e36)
      }
      strip(5.58, 4.48, width, 4.42, 0x292a28)
      strip(1.69, height - .14, 1.91, height - .14, 0x676863)
      strip(1.69, height - .14, 1.69, height + .02, 0x262c2b)
    }
    for (let j = 0; j <= bays; j++) {
      const z = THREE.MathUtils.clamp(j * bay, 1.1, length - 1.55)
      rim(side, z, [width, .48], [width, 5.22], [5.4, 5.05], [5.4, .48])
      rim(side, z, [width, 5.22], [4.32, height], [4.17, height - .5], [5.4, 5.05])
      rim(side, z, [4.32, height], [1.32, height], [1.32, height - .5], [4.17, height - .5])
      facing(z - .10, side * 5.69, .54, .38, 1.12, 0x99978c, CHEVRON)
      if (j % 4 === 0) {
        facing(z - .09, side * 5.58, 2.15, .95, 1.0, 0x302d28)
        facing(z - .18, side * 5.58, 2.19, .87, .92, 0xf3ddad, distancePlate(j / 4))
      }
      if (j === bays) break
      const mid = (j + .5) * bay
      const lit = (side === 1) === (j % 2 === 0)
      if (lit) {
        // Contact shadow and protective cage below the existing lamp.
        const x = side * lampOffset
        run([x - .36, height - .055], [x + .36, height - .055], mid - 1.2, mid + 1.2, 0x302e29)
        run([x - .265, height - .20], [x + .265, height - .20], mid - 1.1, mid + 1.1, 0xffffff, SODIUM)
        facing(mid - 1.1, x, height - .20, .53, .14, 0xe7a254)
        facing(mid - .05, edge + side * .06, .48, .13, .10, 0xffc478)
      }
      const centre = Math.floor(bays / 2)
      if (Math.abs(j - centre) <= 1) {
        // A single, three-bay mural per side at the low point. The outer
        // panels carry just the waves, leaving the name unique to the centre.
        const x = side * 5.63
        const centrepiece = j === centre
        const top = centrepiece ? 3.87 : 2.44
        const wave: Print = [MOSAIC[0], MOSAIC[1] + 147, MOSAIC[2], 67]
        sidePrint(side, mid, 5.79, 1.61, 9.16, top - 1.61, WHITE, 0x283335)
        sidePrint(side, mid, 5.68, 1.66, 8.88, top - 1.7, centrepiece ? MOSAIC : wave, centrepiece ? 0xe8f7f6 : 0x9ca99e)
        run([x, top], [x, top + .07], mid - 4.55, mid + 4.55, centrepiece ? 0xa2dfd6 : 0x7d8f81)
        run([x, top + .07], [wall, top + .07], mid - 4.58, mid + 4.58, 0x193136)
      } else if (j % 6 === (side === 1 ? 2 : 5)) {
        // A service bay, seen in profile and then in the side window.
        sidePrint(side, mid, 5.46, .48, 1.75, 2.94, DOOR, 0xeee1c6)
        sidePrint(side, mid - 1.66, 5.40, 1.08, .92, 1.76, PHONE, 0xffd5aa)
        facing(mid - 2.12, side * 5.66, 1.08, .51, 1.76, 0x63251d)
        facing(mid - 2.14, side * 5.66, 2.61, .38, .11, 0xff7c4a)
        run([side * 5.35, 3.52], [side * 5.35, 3.6], mid - .81, mid + .81, 0xb8ddd2)
        run([side * 5.35, 3.6], [wall, 3.6], mid - .88, mid + .88, 0x353c3b)
      } else if (j % 3 === 0) {
        sidePrint(side, mid, 5.87, 2.48, 5.2, .65, HATCH, 0xd8d1bb)
      }
    }
    // A black and yellow gauge on each portal jamb, flanked by old iron
    // capping. Both directions see the lettering on the outside of the beam.
    for (const end of [0, length]) {
      const out = end === 0 ? -1 : 1
      // The walk drops down to grade outside the hood. This covers the
      // seasonal verge right up to the first / last dry sleeper.
      run([wall, .48], [edge, .48], end, end + 1.2 * out, 0x686966, WALK)
      run([edge, .48], [edge, -.32], end, end + 1.2 * out, 0x343b38)
      for (let k = 0; k < 3; k++) {
        const a = end + out * (1.2 + k * .44)
        const y = .48 - k * .22
        facing(a, side * (width + 3.64) / 2, y - .22, width - 3.64, .22, 0x454947)
        if (k < 2) {
          run([wall, y - .22], [edge, y - .22], a, a + out * .44, 0x767466)
          run([edge, y - .22], [edge, -.32], a, a + out * .44, 0x343b38)
        }
      }
      for (let k = 0; k < 7; k++) {
        const a = end + out * k * 6.5
        const b = a + out * 6.5
        run([side * 7.24, -.18], [side * 3.43, -.18], a, b, 0xafafa5, WALK)
        run([side * 3.43, -.18], [side * 3.43, -.51], a, b, 0x363835)
      }
      facing(end + out * .89, side * 6.63, .22, .58, 3.45, 0xdbcca1, CHEVRON)
      facing(end + out * .91, side * 6.63, 3.82, .57, .15, 0xffcb78)
      facing(end + out * .92, side * 5.08, height + .39, 5.74, .11, 0x292f2f)
      facing(end + out * .92, side * 5.08, height + .50, 5.74, .08, 0xb0955c)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}
