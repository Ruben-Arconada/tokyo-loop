import * as THREE from 'three'
import { STALLS, type MatsuriStall } from './matsuriLayout.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { projectedPixels, hysteresis } from './projectedSize.ts'
import type { Vec3 } from './stationKitRecipe.ts'
import type { FestivalGlow } from './glowCards.ts'
import { DECK_HEIGHT, type FestivalFront } from './matsuriStreet.ts'

type Tile = readonly [number, number, number, number] // pixel edges in one yatai strip
const plain: Tile = [8, 480, 14, 490]
const timber: Tile = [25, 467, 41, 509]
const roof: Tile = [47, 466, 105, 509]
const apron: Tile = [3, 190, 253, 262]
const top = PLATFORM_GEOM.top
const day: Vec3 = [1, 1, 1]
const lamp: Vec3 = [1.65, 1.18, 0.82]
const shade: Vec3 = [0.22, 0.19, 0.2]
const evening: Vec3 = [0.64, 0.49, 0.38]
const bright: Vec3 = [1.35, 1.05, 0.81]

/** Keep the full set along the platform even on a low-resolution display.
 * Beyond it, use the actual lens and resolution. A bulb is 0.15 units wide. */
export function matsuriDetail(previous: number, distance: number, focal: number): 0 | 1 | 2 {
  if (distance > (previous ? 300 : 270)) return 0
  const scale = projectedPixels(1, distance, focal)
  if (distance <= (previous === 2 ? 85 : 75) || hysteresis(previous === 2, scale, 6, 5)) return 2
  return hysteresis(previous > 0, scale, 2, 1.65) ? 1 : 0
}

/** Station coordinates. Near and distant elements share one vertex buffer and one draw. */
export function buildMatsuri(fronts: readonly FestivalFront[] = []) {
  const pos: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    night: number[] = [],
    index: number[] = []
  const glows: FestivalGlow[] = []
  const shades: { center: Vec3; radius: number; red: boolean }[] = []
  function quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, i: number, tile: Tile, light: Vec3, tint: Vec3 = day) {
    const n = pos.length / 3
    pos.push(...a, ...b, ...c, ...d)
    index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    const u = (i * 256 + tile[0]) / 1024,
      v = 1 - tile[1] / 512,
      s = (i * 256 + tile[2]) / 1024,
      t = 1 - tile[3] / 512
    uv.push(u, v, s, v, s, t, u, t)
    for (let k = 0; k < 4; k++) {
      colors.push(...tint)
      night.push(light[0] * tint[0], light[1] * tint[1], light[2] * tint[2])
    }
  }

  function lantern([x, y, z]: Vec3, r: number, red: boolean) {
    const strip = red ? 0 : 1
    // Narrow caps, bowed sides, ribbed paper. Map one continuous print round the circumference.
    const rings = [
      [1.45, 0.52, 330],
      [0.9, 0.94, 346],
      [-0.9, 0.94, 440],
      [-1.45, 0.52, 456],
    ]
    function p(k: number, j: number): Vec3 {
      const a = -Math.PI / 2 - (k * Math.PI) / 4
      return [x + r * rings[j][1] * Math.cos(a), y + r * rings[j][0], z + r * rings[j][1] * Math.sin(a)]
    }
    for (let k = 0; k < 8; k++)
      for (let j = 0; j < 3; j++) {
        const left = 57 + 8.75 * k
        const sun = 0.81 + 0.18 * Math.cos((Math.PI * k) / 4)
        quad(
          p(k, j),
          p(k + 1, j),
          p(k + 1, j + 1),
          p(k, j + 1),
          strip,
          [left, rings[j][2], left + 8.75, rings[j + 1][2]],
          lamp,
          [sun, sun, sun],
        )
      }
    // Close the two end caps. In the cab the lower ring is seen from below.
    for (const j of [0, 3])
      for (let k = 1; k < 7; k += 2) {
        quad(p(0, j), p(k, j), p(k + 1, j), p(k + 2, j), 0, plain, evening, [0.042, 0.016, 0.018])
      }
    glows.push({ x, y, z, size: 4.7 * r, flat: false, color: red ? 0xd15824 : 0xd59946, ceiling: y + r * 2.15 })
  }

  function stall(s: MatsuriStall, i: number, fine: boolean) {
    const point = (u: number, d: number, h: number): Vec3 =>
      s.end ? [s.x - u, top + h, s.z + d] : [s.x + d, top + h, s.z + u]
    const w = s.width / 2,
      d = s.depth / 2,
      f = -d
    function front(u: number, v: number, a: number, b: number, depth: number, tile: Tile, light: Vec3, tint = day) {
      quad(point(u, depth, b), point(v, depth, b), point(v, depth, a), point(u, depth, a), i, tile, light, tint)
    }
    function side(u: number, a: number, b: number, near: number, far: number, tile: Tile, light: Vec3) {
      quad(point(u, near, b), point(u, far, b), point(u, far, a), point(u, near, a), i, tile, light)
    }
    function board(u: number, v: number, a: number, b: number, h: number, tile: Tile, light: Vec3) {
      quad(point(u, b, h), point(v, b, h), point(v, a, h), point(u, a, h), i, tile, light)
    }
    if (!fine) {
      quad(
        point(-w + 0.12, d - 0.09, 2.77),
        point(w - 0.12, d - 0.09, 2.77),
        point(w - 0.12, d - 0.09, 0),
        point(-w + 0.12, d - 0.09, 0),
        i % 2,
        [2, 69, 254, 182],
        bright,
      )
      front(-w + 0.06, w - 0.06, 0, 0.98, f + 0.12, apron, evening)
      board(-w + 0.02, w - 0.02, f + 0.04, f + 0.69, 1.01, timber, bright)
      front(-w + 0.02, w - 0.02, 0.93, 1.01, f + 0.04, timber, bright)
      for (const sign of [-1, 1]) {
        const u = (w - 0.08) * sign
        side(u, 0, 1.0, f + 0.12, d - 0.09, apron, evening)
        side(u, 1, 2.76, 0.14, d - 0.09, roof, evening)
        side(u, 2.09, 2.75, f + 0.01, d - 0.03, roof, bright)
        quad(point(-w, sign * d, 2.76), point(w, sign * d, 2.76), point(w, 0, 3.32), point(-w, 0, 3.32), i, roof, shade)
        quad(
          point(sign * w, 0, 3.32),
          point(sign * w, sign * d, 2.76),
          point(sign * w, sign * d, 2.73),
          point(sign * w, 0, 2.73),
          i,
          roof,
          shade,
        )
        front(u - 0.05, u + 0.05, 0, 2.76, f + 0.2, timber, evening)
        side(u, 0, 2.76, f + 0.2, f + 0.31, timber, evening)
      }
      front(-w, w, 2.06, 2.73, f, [2, 2, 254, 62], lamp)
      front(-w, w, 2.73, 2.79, f, plain, bright, [0.93, 0.48, 0.12])
      front(-w, w, 2.07, 2.77, d, roof, shade)
      const [x, y, z] = point(0, f - 0.64, 0.035)
      glows.push({ x, y, z, flat: true, size: 2.42, color: 0xb2753d, ceiling: y + 2.55 })
      return
    }
    // A cook, a menu, real shelf depth, two trays and a lamp inside the opening.
    const cook = i % 2 ? -0.33 : 0.31
    front(cook - 0.4, cook + 0.4, 0.86, 2.24, f + 0.81, [133, 330, 203, 456], bright)
    front(w - 0.76, w - 0.37, 1.035, 1.91, f + 0.07, [210, 329, 255, 457], bright)
    front(-w + 0.17, w - 0.17, 2.19, 2.26, f + 0.51, plain, lamp, [1, 0.83, 0.43])
    for (const u of [-0.79, 0.23]) {
      board(u - 0.4, u + 0.4, f + 0.1, f + 0.59, 1.09, [5, 271, 251, 321], lamp)
      front(u - 0.38, u + 0.38, 1.085, i < 2 ? 1.39 : 1.32, f + 0.32, [165, 464, 255, 511], bright)
      front(u - 0.4, u + 0.4, 1.01, 1.09, f + 0.1, timber, evening)
      for (const k of [-0.4, 0.4]) side(u + k, 1.01, 1.09, f + 0.1, f + 0.59, timber, evening)
    }
    front(-w + 0.32, -w + 0.36, 2.07, 2.78, f + 0.28, plain, evening, wire)
    lantern(point(-w + 0.34, f + 0.28, 1.76), 0.233, i % 2 === 1)
    for (const sign of [-1, 1]) {
      const u = sign * (w - 0.12)
      front(u - 0.06, u + 0.06, 0, 2.77, d - 0.05, timber, evening)
      side(u, 0.96, 1.028, f + 0.06, d - 0.06, timber, evening)
      side(sign * (w - 0.065), 0.24, 2.58, 0.22, d - 0.06, sign < 0 ? [50, 330, 2, 456] : [2, 330, 50, 456], bright)
    }
    board(-w, w, -0.07, 0.07, 3.32, timber, shade)
    front(-w, w, 0.02, 0.1, f + 0.105, timber, shade)
  }

  const wire: Vec3 = [0.048, 0.026, 0.023]
  function garland(x: number, z: number, dx: number, dz: number, height: number, sag: number, count: number, radius = 0) {
    const t = (k: number) => k / count
    const h = (k: number) => height - 4 * sag * t(k) * (1 - t(k))
    const pt = (k: number, drop = 0): Vec3 => [x + dx * t(k), h(k) - drop, z + dz * t(k)]
    for (let k = 1; k <= count; k++) {
      quad(pt(k - 1), pt(k), pt(k, 0.028), pt(k - 1, 0.028), 0, plain, evening, wire)
      if (k === count) continue
      if (radius && k % 2 === 1) {
        const center = pt(k, radius * 1.45)
        const red = k % 4 === 1
        lantern(center, radius, red)
        shades.push({ center, radius, red })
      } else {
        const [u, v, w] = pt(k)
        const r = radius ? 0.093 : 0.112
        // Crossed cards keep the glass round even looking down the string.
        for (const a of [0, 1]) {
          const dx = r * a,
            dz = r * (1 - a)
          quad(
            [u - dx, v, w - dz],
            [u + dx, v, w + dz],
            [u + dx, v - 2 * r, w + dz],
            [u - dx, v - 2 * r, w - dz],
            0,
            [110, 464, 148, 504],
            lamp,
          )
        }
        if (!radius && k % 2)
          glows.push({ x: u, y: v - r, z: w, size: 0.62, color: 0xc5873e, flat: false, ceiling: v + 0.41 })
      }
    }
  }

  STALLS.forEach((s, i) => stall(s, i, false))
  const stallCount = index.length
  // Skip the bay with the nameboard. Nothing hangs in the sightline to the stopping mark.
  // Smaller paper shades and less droop in the approach bay above のりば.
  garland(3.69, -27.9, 0, 8.4, 5.66, 0.15, 8, 0.198)
  for (const [a, b] of [
    [-19.5, -11],
    [-11, -2.5],
    [-2.5, 5.75],
    [14.4, 21.4],
    [21.4, 28],
  ]) {
    garland(3.69, a, 0, b - a, 5.62, 0.45, 8, 0.276)
  }
  STALLS.forEach((s, i) => stall(s, i, true))
  for (const z of [-26, -11, 1.4, 14.4, 26.8]) {
    garland(3.69, z, 9.21, 0, 5.62, 0.7, 16)
    quad([12.88, 6.12, z], [12.92, 6.12, z], [12.92, 5.61, z], [12.88, 5.61, z], 0, plain, evening, wire)
  }
  // Two cloth standards, lashed to the outer posts at the entrance and exit.
  for (const z of [-23.75, 23.75]) {
    const x = 6.6,
      y = top + 4.02
    quad(
      [x + 0.18, y, z],
      [x + 0.89, y, z],
      [x + 0.89, y - 1.81, z],
      [x + 0.18, y - 1.81, z],
      0,
      [50, 330, 2, 456],
      bright,
    )
    quad([x, y + 0.055, z], [x + 0.95, y + 0.055, z], [x + 0.95, y, z], [x, y, z], 0, timber, evening)
  }
  // Cloth hung on the two exposed sections of the existing timber fence.
  // Clear of both the gate and the stair landing, with no new floor footprint.
  const rail = PLATFORM_GEOM.outer - 0.2
  for (const start of [-33.9, 20.25]) {
    for (let k = 0; k < 4; k++) {
      const a = start + 3.08 * k,
        b = a + 3.02
      quad(
        [rail, top + 1, a],
        [rail, top + 1, b],
        [rail, top + 0.25, b],
        [rail, top + 0.25, a],
        k === 1 ? 0 : 1,
        k === 1 ? [3, 190, 253, 262] : [78, 224, 177, 249],
        evening,
      )
    }
  }
  // On the far side of the rails only two families serve food. The quieter
  // fronts borrow their sliding doors, paper panes and a single flower pot.
  const distantWindows: number[] = []
  function dressFront(home: FestivalFront, number: number) {
    const { point, window: win, door, half, eave, shop } = home
    const awning = shop === 'potatoes' ? 0 : 1
    const dye = awning === 0 ? 0 : 3
    function face(
      u: number,
      width: number,
      low: number,
      high: number,
      d: number,
      i: number,
      tile: Tile,
      light: Vec3,
      tint = day,
    ) {
      const l = u - width / 2,
        r = u + width / 2
      quad(point(l, d, high), point(r, d, high), point(r, d, low), point(l, d, low), i, tile, light, tint)
    }
    function surface(
      u: number,
      width: number,
      back: number,
      front: number,
      h: number,
      i: number,
      tile: Tile,
      light: Vec3,
      fall = 0,
      tint = day,
    ) {
      const l = u - width / 2,
        r = u + width / 2
      quad(
        point(l, back, h),
        point(r, back, h),
        point(r, front, h - fall),
        point(l, front, h - fall),
        i,
        tile,
        light,
        tint,
      )
    }
    function side(
      u: number,
      back: number,
      front: number,
      low: number,
      high: number,
      i: number,
      tile: Tile,
      light: Vec3,
      tint = day,
    ) {
      quad(point(u, front, high), point(u, back, high), point(u, back, low), point(u, front, low), i, tile, light, tint)
    }
    const bark: Vec3 = [0.48, 0.41, 0.38]
    const doorTint: Vec3 = shop ? [0.55, 0.47, 0.42] : [0.34, 0.32, 0.3]
    const opening = index.length
    face(door.u, door.half * 2 + 0.09, 0.018, door.top + 0.03, 0.087, 2, [130, 70, 254, 182], doorTint)
    face(
      win.u,
      win.half * 2 + 0.12,
      win.bottom - 0.04,
      win.top + 0.03,
      0.047,
      2,
      [2, 70, 122, 181],
      shop ? bright : evening,
      [0.9, 0.84, 0.72],
    )
    // Keep lit panes and the two awnings at a distance. A whole street
    // turning on at the near threshold would look like a power cut.
    distantWindows.push(...index.slice(opening))
    surface(win.u, win.half * 2 + 0.18, 0.035, 0.23, win.bottom - 0.04, 0, timber, evening)
    // Keep the original plaster between the old beam ends and the waist boards.
    face(0, half * 2, 0, 1.19, 0.052, 3, [112, 465, 158, 510], shade)
    face(0, half * 2, eave - 0.15, eave, 0.048, 0, timber, shade, bark)
    for (const u of [-half + 0.055, half - 0.055]) {
      face(u, 0.12, 0.02, eave, 0.07, 0, timber, shade, bark)
      side(u, -0.04, 0.074, 0.02, eave, 0, timber, shade, bark)
    }
    // A timber threshold across the patch of earth in front of this family.
    const porch = home.porch
    const deckTint: Vec3 = [0.77, 0.82, 0.83]
    for (const dir of [-1, 1]) {
      surface(
        (dir * half) / 2,
        half,
        0.03,
        porch,
        DECK_HEIGHT,
        1 + (number % 2),
        dir < 0 ? [112, 465, 158, 510] : [158, 465, 112, 510],
        shade,
        0,
        deckTint,
      )
    }
    face(0, half * 2, 0, DECK_HEIGHT, porch, 0, timber, shade, bark)
    const potU = (number === 1 ? -1 : 1) * (half - 0.39)
    if (number !== 3) {
      face(potU, 0.61, 0.025, 0.97, 0.45, 2, [57, 329, 127, 456], evening)
      side(potU, 0.17, 0.73, 0.025, 0.97, 2, [57, 329, 127, 456], evening)
    } else {
      face(potU - 0.05, 0.68, 0.025, 0.5, 0.53, 3, [130, 126, 254, 182], evening)
    }
    // A decoration on the gable end is also visible head-on during approach.
    if (shop) side(half + 0.037, -1.7, -0.7, 1.33, 2.78, 3, [57, 329, 127, 456], evening)
    const amber: Vec3 = [1.05, 0.86, 0.61]
    const lampU = shop ? win.u + 0.93 : door.u + door.half + 0.28
    const height = shop ? 1.82 : 2.26
    const reach = shop ? 1.36 : 0.32
    if (!shop) {
      surface(door.u, door.half * 2 + 0.3, 0.01, 0.58, door.top + 0.31, 1, roof, shade, 0.17)
      face(door.u, door.half * 2 + 0.3, door.top + 0.08, door.top + 0.16, 0.58, 0, timber, evening, bark)
      face(lampU, 0.034, height + 0.17, door.top + 0.22, 0.32, 0, plain, shade, wire)
      if (number === 1) face(door.u, door.half * 1.94, 1.88, 2.49, 0.18, 1, [75, 223, 181, 250], evening)
    } else {
      const u = win.u
      face(lampU, 0.026, height + 0.24, 2.77, reach, 0, plain, shade, wire)
      // An awning bolted into the eave rather than a second freestanding kiosk.
      const ridge = Math.min(2.94, eave - 0.16)
      const canopy = index.length
      surface(u, 2.82, 0.012, 1.74, ridge, dye, roof, evening, ridge - 2.67)
      face(u, 2.79, 2.11, 2.67, 1.74, 3, [awning * 128 + 2, 69, awning * 128 + 126, 122], bright)
      distantWindows.push(...index.slice(canopy))
      face(u, 2.85, 2.65, 2.72, 1.745, 0, timber, amber)
      face(u, 2.26, 0.04, 0.95, 1.62, 0, [4, 191, 70, 258], evening)
      face(u, 1.24, 0.2, 0.9, 1.64, dye, [75, 194, 181, 249], amber)
      surface(u, 2.43, 1, 1.71, 0.98, 0, timber, bright)
      face(u, 2.43, 0.89, 0.98, 1.71, 0, timber, amber)
      face(u - 0.22, 1.53, 0.975, 1.35, 1.48, 3, [awning * 128 + 1, 126, awning * 128 + 127, 182], bright)
      for (const sign of [-1, 1]) {
        const post = u + sign * 1.25
        face(post, 0.075, 0.02, 2.65, 1.56, 0, timber, evening)
        side(post, 1.49, 1.57, 0.02, 2.65, 0, timber, evening)
        side(u + sign * 1.13, 1.02, 1.62, 0.02, 0.95, 0, [4, 193, 70, 258], evening)
        side(u + sign * 1.33, 0.02, 1.72, 2.21, 2.67, dye, roof, amber)
      }
      // A low string, supported by the awning and the corner beam.
      const cord = (k: number) =>
        point(
          u + 1.37 + ((half - 0.11 - u - 1.37) * k) / 8,
          1.68 - (1.61 * k) / 8,
          2.67 + (0.26 * k) / 8 - 0.41 * Math.sin((k * Math.PI) / 8),
        )
      for (let k = 1; k <= 8; k++) {
        const a = cord(k - 1),
          b = cord(k)
        quad(a, b, [b[0], b[1] - 0.023, b[2]], [a[0], a[1] - 0.023, a[2]], 0, plain, shade, wire)
        if (k === 8) continue
        const [x, y, z] = b
        const r = 0.092
        for (const f of [0, 1]) {
          const dx = f * r,
            dz = (1 - f) * r
          quad(
            [x - dx, y, z - dz],
            [x + dx, y, z + dz],
            [x + dx, y - r * 2, z + dz],
            [x - dx, y - r * 2, z - dz],
            0,
            [110, 464, 148, 504],
            lamp,
          )
        }
        if (k % 2 === 0) glows.push({ x, y: y - r, z, size: 0.56, flat: false, color: 0xbb7e3b, ceiling: y + 0.3 })
      }
    }
    lantern(point(lampU, reach, height), shop ? 0.213 : 0.164, shop === 'potatoes' || number === 3)
    const [x, y, z] = point(shop ? win.u : door.u, shop ? 1.93 : 0.98, 0.044)
    glows.push({ x, y, z, size: shop ? 2.05 : 1.55, flat: true, color: shop ? 0xaf7139 : 0x815329, ceiling: y + 2.55 })
  }
  fronts.forEach(dressFront)

  // The far range reuses the actual stalls. Two crossed faces replace each
  // sixty-triangle lantern when it is only a few pixels wide.
  const full = index.length
  index.push(...index.slice(0, stallCount), ...distantWindows)
  for (const {
    center: [x, y, z],
    radius: r,
    red,
  } of shades) {
    const h = r * 1.45
    for (const a of [0, 1]) {
      const dx = r * a,
        dz = r * (1 - a)
      quad(
        [x - dx, y + h, z - dz],
        [x + dx, y + h, z + dz],
        [x + dx, y - h, z + dz],
        [x - dx, y - h, z - dz],
        red ? 0 : 1,
        [57, 330, 92, 456],
        lamp,
      )
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aNight', new THREE.Float32BufferAttribute(night, 3))
  geometry.setIndex(index)
  return { geometry, glows, coarse: index.length - full, full }
}
