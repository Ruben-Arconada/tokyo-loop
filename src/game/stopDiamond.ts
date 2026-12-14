import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { groundHeightAt, type Track } from './Track.ts'
import { CAB_OFFSET, CONSIST_LEN, NOSE_LEN } from './TrainConsist.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { BALLAST_SECTION } from './trackBed.ts'
import { tagGroup } from './worldHash.ts'

/** Same seated eye as Game. Only the two half-boards move relative to one
 * another, by parallax. No trigger, camera-dependent mesh or HUD animation. */
export const CAB_EYE_Y = 3.15
const SIGHT = { near: 13.25, far: 19.8, bearing: .228, drop: .043, radius: .031 } as const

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

const INK = 0, IVORY = 1, VERMILION = 2, STEEL = 3

/** A pair of split diamond enamel plates, two stems and exterior marks
 * beside the leading nose for either orbit. One small opaque submission per
 * visible station. Strips share edges, no stacked decals fighting in depth. */
export function stopDiamondGeometry(track: Track, station: number) {
  const pos: number[] = [], uv: number[] = []
  const { near, far, right, tangent, side } = stopSight(track, station)
  const vertex = (p: THREE.Vector3, colour: number) => {
    pos.push(p.x, p.y, p.z)
    uv.push((colour + .5) / 4, .5)
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, colour: number) => {
    for (const p of [a, b, c, a, c, d]) vertex(p, colour)
  }
  const stem = (at: THREE.Vector3, bottom: number, top: number, width: number, colour: number) => {
    const f = new THREE.Vector3(-right.z, 0, right.x)
    const corner = (x: number, z: number) =>
      at.clone().addScaledVector(right, x * width).addScaledVector(f, z * width).setY(bottom)
    const foot = [corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)]
    const head = foot.map(p => p.clone().setY(top))
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      quad(foot[i], foot[j], head[j], head[i], colour)
    }
    quad(head[0], head[1], head[2], head[3], colour)
  }
  for (const plate of [near, far]) {
    const { centre, ground, radius } = plate
    const sign = plate === near ? -1 : 1
    const p = (x: number, y: number) =>
      centre.clone().addScaledVector(right, x * radius).setY(centre.y + sign * y * radius)
    stem(centre.clone().addScaledVector(tangent, .056), ground - .1, centre.y + sign * radius * .44, .047, STEEL)
    for (const s of [-1, 1]) {
      const rim = (r: number, inner: number, colour: number) =>
        quad(p(s * r, 0), p(0, r), p(0, inner), p(s * inner, 0), colour)
      rim(1, .91, INK)
      rim(.91, .76, IVORY)
      for (const v of [p(s * .76, 0), p(s * .1, .66), p(s * .1, 0)]) vertex(v, INK)
    }
    for (const v of [p(-.1, .66), p(0, .76), p(.1, .66)]) vertex(v, INK)
    quad(p(-.1, 0), p(-.1, .66), p(.1, .66), p(.1, 0), VERMILION)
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
  stem(peg, peg.y + BALLAST_SECTION.crownDrop - .1, y + .14, .09, INK)
  stem(peg, y + .14, y + .34, .09, IVORY)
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

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

export function buildStopDiamonds(scene: THREE.Scene, track: Track) {
  // A single four-texel swatch gives the cream and red paint a retroreflective
  // floor at night without turning the iron posts or shadows grey.
  const palette = new THREE.DataTexture(new Uint8Array([
    26, 31, 34, 255,  255, 244, 204, 255,  237, 97, 56, 255,  80, 84, 83, 255,
  ]), 4, 1)
  palette.colorSpace = THREE.SRGBColorSpace
  palette.needsUpdate = true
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
