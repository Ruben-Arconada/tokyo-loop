import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { hashString, mulberry32, WORLD_SEED } from './Rng.ts'
import { groundHeightAt, terrainRelief, type Track } from './Track.ts'
import type { FabricObstacle } from './cityFabricLayout.ts'
import { fabricBlocks } from './cityFabricTypes.ts'
import type { Season } from './Seasons.ts'

// Distances are measured across the track, not along a tangent plane.
// The wooded hills begin beyond the last ordinary building lot. A few
// nearer stands fill gaps between buildings, outside the orbit camera.
export const WOODS = ['koyasan', 'shirakawa-go', 'karuizawa', 'yoshino'] as const
type Place = (typeof WOODS)[number]
const palette = {
  ground: [0x537444, 0x42633c, 0x83683b, 0x9ca7a4],
  cedar: [0x265345, 0x1e4a3e, 0x294538, 0x405554],
  fir: [0x497040, 0x315639, 0x51583c, 0x637b77],
  maple: [0x89ae56, 0x52863f, 0xc35528, 0x9b9590],
  cherry: [0xe8a9b5, 0x619343, 0xcb7730, 0x9c9088],
  grove: [0xcea4b2, 0x63805b, 0xb87246, 0x909699],
  pine: [0x3e615b, 0x355449, 0x43514c, 0x536768],
  sugi: [0x66805c, 0x577052, 0x6c6541, 0x7d8c86],
  bark: [0x544035, 0x453526, 0x543a2e, 0x484041],
}
type Paint = keyof typeof palette
const seasons: Record<Season, number> = { spring: 0, summer: 1, autumn: 2, winter: 3 }

// Shinsekai's office blocks used to keep their full height right up to the
// cherry walk. Step the roofs down over the last part of the approach. Keep
// all footprints, plinths, setback checks and the layout's random stream.
export function yoshinoRoofline(track: Track) {
  const index = STATIONS.findIndex(s => s.placeId === 'yoshino')
  const stop = track.markerFor(index).tFraction
  const length = track.getLength()
  return (t: number, height: number) => {
    const along = (t - stop) * length
    if (along <= -196 || along >= 260) return height
    const blend = along < 0
      ? THREE.MathUtils.smoothstep(-along, 112, 196)
      : THREE.MathUtils.smoothstep(along, 198, 260)
    return THREE.MathUtils.lerp(Math.min(height, 6.1 + height * .08), height, blend)
  }
}

export function hillsAt(track: Track, place: Place, buildings: readonly FabricObstacle[]) {
  const rand = mulberry32(hashString(WORLD_SEED + '/mountain/' + place))
  const origin = track.markerFor(STATIONS.findIndex((s) => s.placeId === place)).tFraction
  const length = track.getLength()
  const positions: number[] = [],
    inks: Paint[] = [],
    tones: number[] = [],
    uv: number[] = []
  const faces: number[] = [],
    distant: number[] = []
  const point = (z: number, x: number) => {
    const t = origin + z / length
    const p = track.pointAt(t),
      dir = track.tangentAt(t).setY(0).normalize()
    p.x -= dir.z * x
    p.z += dir.x * x
    p.y = groundHeightAt(p.y, x) + terrainRelief(p.x, p.z, x)
    return p
  }
  function v(p: THREE.Vector3, x: number, up: number, z: number, paint: Paint, value: number) {
    positions.push(p.x + x, p.y + up, p.z + z)
    uv.push((p.x + x + (p.z + z) * 0.63) / 9, (p.y + up + z * 0.5) / 9)
    tones.push(value)
    return inks.push(paint) - 1
  }
  function tree(p: THREE.Vector3, height: number, width: number, paint: Paint) {
    const light = 0.81 + rand() * 0.48
    const deciduous = paint === 'maple' || paint === 'cherry'
    const angle = rand() * Math.PI
    // A deeply planted tapered trunk. Its back is visible through the gaps.
    const tip = v(p, 0, height * 0.67, 0, 'bark', 0.78)
    const ring = (count: number, h: number, radius: number, color: Paint, tone: number, jagged = 0) => {
      const first = inks.length
      for (let j = 0; j < count; j++) {
        const a = angle + (j * 2 * Math.PI) / count
        const reach = radius * (1 - jagged * (j % 2) - rand() * 0.12)
        v(p, Math.cos(a) * reach, h + rand() * radius * 0.15, Math.sin(a) * reach, color, tone * (0.84 + rand() * 0.32))
      }
      return first
    }
    function fan(top: number, first: number, count: number, far: boolean) {
      for (let j = 0; j < count; j++) {
        const a = first + j,
          b = first + ((j + 1) % count)
        faces.push(top, b, a)
        if (far) distant.push(top, b, a)
      }
    }
    fan(tip, ring(4, -2, height * 0.029, 'bark', 0.46), 4, place !== 'yoshino')
    if (deciduous) {
      const bottom = ring(7, height * 0.32, width * 0.83, paint, 0.56 * light, 0)
      const mid = ring(7, height * 0.79, width * 0.9, paint, light, 0.11)
      const apex = v(p, width * 0.23 * Math.sin(angle), height, width * 0.28 * Math.cos(angle), paint, light * 1.41)
      for (let j = 0; j < 7; j++) {
        const k = (j + 1) % 7
        faces.push(bottom + j, mid + j, bottom + k, bottom + k, mid + j, mid + k)
        distant.push(apex, bottom + k, bottom + j)
      }
      fan(apex, mid, 7, false)
    } else {
      let baseRim = 0
      for (let j = 0; j < 3; j++) {
        const rim = ring(8, height * (0.12 + j * 0.209), width * (1 - 0.18 * j), paint, light * (0.63 + j * 0.16), 0.27)
        const top = v(
          p,
          width * 0.16 * Math.cos(angle),
          height * (0.57 + j * 0.215),
          width * 0.14 * Math.sin(angle),
          paint,
          light * (0.94 + j * 0.22),
        )
        fan(top, rim, 8, false)
        if (j === 0) baseRim = rim
        if (j === 2) fanFar(top, baseRim)
      }
    }
  }
  function fanFar(top: number, rim: number) {
    for (let i = 0; i < 8; i += 2) distant.push(top, rim + ((i + 2) % 8), rim + i)
  }
  // A continuous canopy on the steeper slopes. These crowns are embedded
  // straight into the hillside instead of standing on visible trunks.
  function thicket(p: THREE.Vector3, paint: Paint, far: boolean) {
    const cherry = paint === 'grove'
    const radius = 6 + 7 * rand()
    const height = cherry ? 6 + rand() * 6 : 8 + rand() * 13
    const hue = .78 + rand() * .52
    const angle = rand() * 6.28
    const tip = v(p, radius * .32 * Math.cos(angle), height, radius * .27 * Math.sin(angle), paint, 1.21 * hue)
    const rim = inks.length
    for (let i = 0; i < 6; i++) {
      const a = angle + i * Math.PI / 3
      const dx = radius * Math.cos(a), dz = radius * Math.sin(a)
      v(p, dx, -4 - rand() * 3, dz, paint, .45 * hue)
      if (cherry) v(p, dx * .74, height * (.44 + .34 * rand()), dz * .74, paint, (.79 + rand() * .36) * hue)
    }
    const step = cherry ? 2 : 1
    for (let i = 0; i < 6; i++) {
      const j = rim + i * step, k = rim + (i + 1) % 6 * step
      if (cherry) faces.push(tip, k + 1, j + 1, j, j + 1, k, k, j + 1, k + 1)
      else faces.push(tip, k, j)
      if (far && !(i % 2)) distant.push(tip, rim + (i + 2) % 6 * step, j)
    }
  }
  for (const side of [-1, 1]) {
    const phase = rand() * 6.28
    const height = place === 'shirakawa-go' ? 77 : place === 'koyasan' ? 58 : 44
    const valley = place === 'yoshino'
    const rings = valley ? 40 : 28
    let prev: number[] = []
    for (let i = 0; i <= rings; i++) {
      const z = valley ? i * 16 - 224 : i * 14 - 196
      const taper = Math.sin((i / rings) * Math.PI)
      // The line rounds a spur on departure. Fold each shoulder inwards
      // at a different point on the bend, behind the low houses. From the
      // platform these overlap the distant towers of the *next* district.
      const eased = THREE.MathUtils.smoothstep
      const fold = side < 0
        ? eased(z, 215, 307) * (1 - eased(z, 354, 416))
        : eased(z, 97, 198) * (1 - eased(z, 247, 301))
      const toe = valley ? 121 - fold * (side < 0 ? 81 : 72) : 121
      const crest = valley ? 181 - fold * (side < 0 ? 114 : 109) : 181
      const rise = valley ? 51 * taper + fold * (side < 0 ? 69 : 19) : height * taper
      const summit = rise * (0.83 + Math.sin(i * 0.47 + phase) * 0.17 + rand() * 0.09)
      const row = []
      for (const [d, ratio] of [
        [toe, 0],
        [valley ? (toe + crest) / 2 : 144, 0.47],
        [crest, 1],
        [224, 0.58],
        [259, 0],
      ]) {
        const base = point(z, side * (d + rand() * 6))
        row.push(v(base, 0, ratio ? summit * ratio : -12, 0, valley ? 'pine' : 'ground', 0.52 + ratio * 0.48))
        if (i === 0 || i === rings || d > 181 || valley) continue
        if (ratio) base.y += summit * ratio - 3
        tree(base, (14 + rand() * 15) * (0.72 + taper * 0.44), 8 + rand() * 5, rand() < 0.57 ? 'cedar' : 'fir')
      }
      if (valley && i && i < rings) {
        for (let j = 0; j <= 6; j++) {
          const r = j / 6
          const p = point(z + rand() * 12 - 6, side * (toe + r * (crest - toe) + rand() * 5))
          p.y += r * summit
          const petals = j > 0 && j < 5 && Math.sin(i * .83 + j * 1.26 + phase) > .05
          thicket(p, petals ? 'grove' : rand() < .58 ? 'sugi' : 'pine', j % 2 === 0)
        }
      }
      if (i)
        for (let j = 0; j < 4; j++) {
          const a = prev[j],
            b = prev[j + 1],
            c = row[j],
            d = row[j + 1]
          const strip = side > 0 ? [a, b, c, c, b, d] : [a, c, b, c, d, b]
          faces.push(...strip)
          distant.push(...strip)
        }
      prev = row
    }
    for (let z = -118; z < 140; z += 7 + rand() * 4) {
      const p = point(z, side * (49 + rand() * 34))
      if (valley && fabricBlocks(p.x, p.z, 5)) continue
      if (buildings.some((b) => Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(b.w, b.d) * 0.5 + 5)) continue
      const r = rand()
      const paint =
        place === 'yoshino' && r < 0.52
          ? 'cherry'
          : r < (place === 'karuizawa' ? 0.48 : 0.23)
            ? 'maple'
            : r < 0.68
              ? 'cedar'
              : 'fir'
      tree(p, 14 + rand() * 12, 4.7 + rand() * 3.5, paint)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  geo.setIndex(faces.concat(distant))
  const paint = new THREE.BufferAttribute(new Float32Array(positions.length), 3)
  geo.setAttribute('color', paint)
  const c = new THREE.Color(),
    frost = new THREE.Color(0xe4eaec)
  function season(s: Season) {
    for (let i = 0; i < inks.length; i++) {
      c.setHex(palette[inks[i]][seasons[s]]).multiplyScalar(tones[i] * 1.35)
      if (s === 'winter' && tones[i] > 0.86) c.lerp(frost, Math.min(0.9, (tones[i] - 0.86) * 2))
      paint.setXYZ(i, c.r, c.g, c.b)
    }
    paint.needsUpdate = true
  }
  season('spring')
  geo.computeBoundingSphere()
  return { geo, near: faces.length, far: distant.length, season }
}
