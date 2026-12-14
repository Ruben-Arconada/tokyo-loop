import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { groundHeightAt, type Track } from './Track.ts'
import { CAB_OFFSET, CONSIST_LEN, NOSE_LEN } from './TrainConsist.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { BALLAST_SECTION } from './trackBed.ts'
import { tagGroup } from './worldHash.ts'
import { CAB_FIT } from './cabDimensions.ts'

/** Same seated eye as Game. Only the two half-boards move relative to one
 * another, by parallax. No trigger, camera-dependent mesh or HUD animation. */
export const CAB_EYE_Y = CAB_FIT.eyeHeight
const SIGHT = { near: 13.25, far: 19.8, bearing: .228, drop: .043, radius: .033 } as const

/** Solve in the driver's frame at the actual scoring point. Two independent
 * offsets from the curve would disagree on bends. Both posts stand beyond
 * the platform on the door side, clear of the parallel track. */
export function stopSight(track: Track, station: number) {
  const marker = track.markerFor(station).tFraction
  const t = marker + CAB_OFFSET / track.getLength()
  const eye = track.pointAt(t)
  eye.y += CAB_EYE_Y
  const tangent = track.tangentAt(t)
  const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
  const side = STATIONS[station].doorSide === 'left' ? -1 : 1
  const direction = tangent.clone().addScaledVector(right, side * SIGHT.bearing)
  direction.y -= SIGHT.drop
  const post = (depth: number) => {
    const centre = eye.clone().addScaledVector(direction, depth)
    const p = track.pointAt(t + depth / track.getLength())
    const lateral = centre.clone().sub(p).dot(right)
    return { centre, lateral, ground: groundHeightAt(p.y, lateral), radius: SIGHT.radius * depth }
  }
  return { near: post(SIGHT.near), far: post(SIGHT.far), right, tangent, side }
}

const INK = 0, IVORY = 1, VERMILION = 2, STEEL = 3, AMBER = 4

/** Four swatches on the lower quarter, the small 30 m enamel on the rest.
 * Keeping both in one texture lets its post share the split diamond's draw.
 * Texture coordinates use the driver's left-to-right, bottom-to-top basis. */
function stopAtlas() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4)
  const colours = [
    [26, 31, 34, 255], [255, 244, 204, 255], [237, 97, 56, 255], [80, 84, 83, 255],
    [242, 181, 51, 255],
  ]
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < size; x++) pixels.set(colours[x >> 4], (y * size + x) * 4)
  }
  // Coordinates from the top left of the 64 × 48 plate. Stick to solid
  // strokes so 30 remains legible as the face shrinks to a handful of pixels.
  const rect = (x: number, y: number, w: number, h: number, colour: number) => {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) pixels.set(colours[colour], ((63 - j) * size + i) * 4)
    }
  }
  rect(0, 0, 64, 48, INK)
  rect(2, 2, 60, 33, IVORY)
  rect(2, 35, 60, 11, AMBER)
  // 3 and 0, clipped shoulders.
  for (const x of [6, 27]) {
    rect(x + 2, 5, 14, 5, INK)
    rect(x + 2, 27, 14, 5, INK)
    rect(x + 12, 7, 6, 23, INK)
  }
  rect(6, 7, 4, 3, INK)
  rect(6, 27, 4, 3, INK)
  rect(8, 16, 14, 5, INK)
  rect(22, 17, 2, 3, IVORY)
  rect(27, 7, 6, 23, INK)
  rect(48, 23, 10, 3, INK)
  for (const x of [48, 52, 56]) rect(x, 24, 3, 8, INK)
  for (let j = -4; j <= 4; j++) rect(27 + Math.abs(j), 40 + j, 10 - 2 * Math.abs(j), 1, INK)
  for (const x of [6, 56]) rect(x, 40, 2, 2, STEEL)
  const atlas = new THREE.DataTexture(pixels, size, size)
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.generateMipmaps = true
  atlas.magFilter = THREE.LinearFilter
  atlas.minFilter = THREE.LinearMipmapLinearFilter
  atlas.needsUpdate = true
  return atlas
}

/** The last board belongs to the platform, not the distant left-side boards.
 * Its datum is the cab at rest. Opposite the doors keeps passengers and the
 * split diamond in full view, even on a right-hand platform. */
export function finalBoard(track: Track, station: number) {
  const t = track.markerFor(station).tFraction + (CAB_OFFSET - 30) / track.getLength()
  const tangent = track.tangentAt(t)
  const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
  const lateral = STATIONS[station].doorSide === 'left' ? 2.8 : -2.8
  const centre = track.pointAt(t).addScaledVector(right, lateral)
  const ground = groundHeightAt(centre.y, lateral)
  centre.y += 2.55
  return { centre, right, tangent, t, lateral, ground, width: .8 }
}

/** A pair of split diamond enamel plates, two stems and exterior marks
 * beside the leading nose for either orbit. One small opaque submission per
 * visible station. Strips share edges, no stacked decals fighting in depth. */
export function stopDiamondGeometry(track: Track, station: number) {
  const pos: number[] = [], uv: number[] = []
  const { near, far, right, tangent, side } = stopSight(track, station)
  const vertex = (p: THREE.Vector3, colour: number) => {
    pos.push(p.x, p.y, p.z)
    uv.push((colour + .5) / 4, .125)
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, colour: number) => {
    for (const p of [a, b, c, a, c, d]) vertex(p, colour)
  }
  const stem = (at: THREE.Vector3, bottom: number, top: number, width: number, colour: number, cap = true) => {
    const f = new THREE.Vector3(-right.z, 0, right.x)
    const corner = (x: number, z: number) =>
      at.clone().addScaledVector(right, x * width).addScaledVector(f, z * width).setY(bottom)
    const foot = [corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)]
    const head = foot.map(p => p.clone().setY(top))
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      quad(foot[i], foot[j], head[j], head[i], colour)
    }
    if (cap) quad(head[0], head[1], head[2], head[3], colour)
  }
  for (const plate of [near, far]) {
    const { centre, ground, radius } = plate
    const sign = plate === near ? -1 : 1
    const p = (x: number, y: number) =>
      centre.clone().addScaledVector(right, x * radius).setY(centre.y + sign * y * radius)
    stem(centre.clone().addScaledVector(tangent, .056), ground - .1, centre.y + sign * radius * .44, .047, STEEL, plate === far)
    for (const s of [-1, 1]) {
      const rim = (r: number, inner: number, colour: number) =>
        quad(p(s * r, 0), p(0, r), p(0, inner), p(s * inner, 0), colour)
      rim(1, .91, INK)
      rim(.91, .71, IVORY)
      for (const v of [p(s * .71, 0), p(s * .1, .61), p(s * .1, 0)]) vertex(v, INK)
    }
    for (const v of [p(-.1, .61), p(0, .71), p(.1, .61)]) vertex(v, INK)
    quad(p(-.1, 0), p(-.1, .61), p(.1, .61), p(.1, 0), VERMILION)
  }

  // Two views of the same nose datum. On the non-door side the short stake
  // is clear of passing trains. On the door side use flush paint instead:
  // a late stop can put the first open door directly beside this mark.
  const marker = track.markerFor(station).tFraction
  const noseAhead = CONSIST_LEN / 2 + NOSE_LEN
  const noseT = marker + noseAhead / track.getLength()
  const nose = track.pointAt(noseT)
  const heading = track.tangentAt(noseT)
  const normal = new THREE.Vector3(-heading.z, 0, heading.x).normalize()
  const peg = nose.clone().addScaledVector(normal, -side * (PLATFORM_GEOM.inner - .3))
  const y = peg.y + PLATFORM_GEOM.top
  stem(peg, peg.y + BALLAST_SECTION.crownDrop - .1, y + .14, .09, INK, false)
  stem(peg, y + .14, y + .34, .09, IVORY, false)
  stem(peg, y + .34, y + .68, .09, VERMILION)

  // City's platform is a single straight slab pitched to the track at its
  // centre. Its paint must follow that frame even where the rails bend away.
  const origin = track.pointAt(marker)
  const forward = track.tangentAt(marker)
  const across = new THREE.Vector3(-forward.z, 0, forward.x).normalize()
  const up = across.clone().cross(forward)
  const edge = (along: number, height: number) =>
    origin.clone().addScaledVector(forward, noseAhead + along)
      .addScaledVector(across, side * (PLATFORM_GEOM.inner - .035))
      .addScaledVector(up, PLATFORM_GEOM.top + height)
  const stripe = (lo: number, hi: number, colour: number) => {
    quad(edge(lo, -.95), edge(lo, .02), edge(hi, .02), edge(hi, -.95), colour)
    const inset = (x: number) => edge(x, .02).addScaledVector(across, side * .12)
    quad(edge(lo, .02), inset(lo), inset(hi), edge(hi, .02), colour)
  }
  stripe(-.36, -.20, IVORY)
  stripe(-.20, .20, VERMILION)
  stripe(.20, .36, IVORY)

  // Final enamel on a cruciform stem. Hide the reversed numerals from
  // the exterior camera with a steel back, tucked behind the painted face.
  const board = finalBoard(track, station)
  const rail = board.tangent.clone().setY(0).normalize()
  const post = board.centre.clone().addScaledVector(rail, .055)
  for (const axis of [board.right, rail]) {
    const corner = (x: number, y: number) => post.clone().addScaledVector(axis, x).setY(y)
    quad(corner(-.04, board.ground - .1), corner(.04, board.ground - .1),
      corner(.04, board.centre.y), corner(-.04, board.centre.y), STEEL)
  }
  const at = (x: number, y: number, depth: number) => board.centre.clone()
    .addScaledVector(board.right, (x - .5) * board.width).addScaledVector(rail, depth)
    .setY(board.centre.y + (y - .5) * board.width * .75)
  quad(at(0, 0, .012), at(0, 1, .012), at(1, 1, .012), at(1, 0, .012), STEEL)
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
    const p = at(x, y, 0)
    pos.push(p.x, p.y, p.z)
    uv.push(x, .25 + .75 * y)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

export function buildStopDiamonds(scene: THREE.Scene, track: Track) {
  const palette = stopAtlas()
  const material = new THREE.MeshLambertMaterial({
    map: palette, emissive: 0xffffff, emissiveMap: palette, emissiveIntensity: .34, side: THREE.DoubleSide,
  })
  return track.stationMarkers.map(({ index }) => {
    const geometry = stopDiamondGeometry(track, index)
    const sign = tagGroup(new THREE.Mesh(geometry, material), 'stop-diamond')
    scene.add(sign)
    return sign
  })
}
