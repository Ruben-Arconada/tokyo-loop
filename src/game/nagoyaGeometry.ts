import * as THREE from 'three'
import { SHOPS } from './nagoyaLayout.ts'
import { hysteresis, projectedPixels } from './projectedSize.ts'
import type { Vec3 } from './stationKitRecipe.ts'

type Tile = readonly [number, number, number, number]
const blank: Tile = [978, 419, 1001, 489]
const wood: Tile = [821, 269, 1019, 391]
const tiles: Tile = [486, 406, 644, 506]
const cooler: Tile = [5, 78, 308, 256]
const kitchen: Tile = [317, 78, 539, 256]
const magazines: Tile = [548, 79, 740, 256]
const meal: Tile = [421, 269, 611, 391]
const signs: Record<string, Tile> = {
  store: [5, 4, 395, 68],
  press: [828, 4, 1020, 68],
  kishi: [404, 4, 620, 68],
  bento: [628, 4, 820, 68],
}
const white = 0xffffff,
  aluminium = 0x9ca8a7,
  shadow = 0x344047,
  cream = 0xf5ebce
const cyan = 0x147c76,
  honey = 0xe6a24f,
  walnut = 0x754533

export function shopDetail(previous: number, distance: number, focal: number) {
  if (distance > (previous ? 260 : 232)) return 0
  const pixels = projectedPixels(1, distance, focal)
  if (distance < (previous === 2 ? 89 : 78) || hysteresis(previous === 2, pixels, 6.8, 5.6)) return 2
  return hysteresis(previous > 0, pixels, 2.1, 1.8) ? 1 : 0
}

/** All bays use the same local coordinates. u runs to the driver's right
 * looking into a shop, d is distance behind the lip of its canopy. */
export function buildNagoyaShops() {
  const pos: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    night: number[] = [],
    indices: number[] = []
  const tint = new THREE.Color()
  let coarse = 0
  function build(i: number, fine: boolean) {
    const {
      id,
      bounds: { min, max },
    } = SHOPS[i]
    const w = max[2] - min[2],
      d = max[0] - min[0],
      h = max[1] - min[1]
    const store = id === 'store',
      news = id === 'press',
      noodle = id === 'kishi'
    const point = (u: number, z: number, y: number): Vec3 => [min[0] + z, min[1] + y, min[2] + u]
    function quad(a: Vec3, b: Vec3, c: Vec3, e: Vec3, t: Tile, paint: number, light: number, motion = 0) {
      const n = pos.length / 3
      pos.push(...a, ...b, ...c, ...e)
      indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
      const l = t[0] / 1024,
        r = t[2] / 1024,
        top = 1 - t[1] / 512,
        low = 1 - t[3] / 512
      uv.push(l, top, r, top, r, low, l, low)
      tint.setHex(paint)
      for (let k = 0; k < 4; k++) {
        color.push(tint.r, tint.g, tint.b)
        night.push(
          tint.r * light,
          tint.g * light * (store ? 0.98 : 0.87),
          tint.b * light * (store ? 0.95 : 0.72),
          k < 2 ? motion : 0,
        )
      }
    }
    function front(
      a: number,
      b: number,
      y: number,
      H: number,
      z: number,
      t: Tile = blank,
      paint = white,
      light = 0.25,
      motion = 0,
    ) {
      quad(point(a, z, H), point(b, z, H), point(b, z, y), point(a, z, y), t, paint, light, motion)
    }
    function side(u: number, a: number, b: number, y: number, H: number, t: Tile = blank, paint = white, light = 0.22) {
      quad(point(u, b, H), point(u, a, H), point(u, a, y), point(u, b, y), t, paint, light)
    }
    function shelf(a: number, b: number, y: number, z: number, Z: number, t: Tile = blank, paint = white, light = 0.32) {
      quad(point(a, Z, y), point(b, Z, y), point(b, z, y), point(a, z, y), t, paint, light)
    }
    if (id === 'soda') {
      for (let k = 0; k < 2; k++) {
        const a = (k * w) / 2 + 0.036,
          b = a + w / 2 - 0.072,
          x = 744 + k * 140
        if (!fine) {
          front(a, b, 0, h, 0.06, [x + 3, 77, x + 137, 259], white, 0.88)
          side(a, 0.06, d, 0, h, blank, k ? 0xa73b32 : aluminium)
          side(a - 0.01, 0.23, d - 0.13, 0.83, 1.85, [100, 404, 188, 508], white, 0.76)
          side(b, 0.06, d, 0, h, blank, k ? 0x812823 : aluminium)
          shelf(a, b, h, 0.06, d, blank, k ? 0xcb4738 : cream)
          front(a, b, 0, h, d, blank, shadow)
        } else {
          shelf(a + 0.05, b - 0.05, 0.79, 0, 0.07, blank, shadow)
          front(a + 0.05, b - 0.05, 0.74, 0.79, 0, blank, aluminium)
          for (let m = 0; m < 8; m++)
            for (let t = 0; t < 3; t++) {
              const l = a + 0.115 + m * 0.141,
                y = 1.46 - t * 0.395
              shelf(l, l + 0.1, y, 0.025, 0.066, blank, aluminium, 0.8)
            }
          for (const y of [0.19, 1.95]) front(a + 0.1, b - 0.1, y, y + 0.035, 0.04, blank, cream, 1.6)
        }
      }
      return
    }

    const lintel = h - (store ? 0.84 : 0.76)
    const panel = store ? tiles : wood
    const stripe = store ? cyan : news ? 0x2d4863 : noodle ? 0x304659 : 0x9d302a
    const trim = store ? aluminium : walnut
    const sign = signs[id]
    if (!fine) {
      // A solid recessed volume. Return windows retain the interior at an acute angle.
      if (store || news) {
        const split = store ? 3 : 2
        for (let j = 0; j < split; j++) {
          const a = 0.02 + (j * (w - 0.04)) / split,
            b = 0.02 + ((j + 1) * (w - 0.04)) / split
          front(a, b, 0, lintel + 0.04, d - 0.025, store ? cooler : magazines, 0xb7ac9f, 0.8)
        }
      } else {
        front(0.02, w - 0.02, 0, lintel + 0.04, d - 0.025, kitchen, 0xe3ccac, 0.86)
      }
      front(0.02, w - 0.02, lintel, h, d - 0.025, blank, shadow)
      shelf(0.02, w - 0.02, 0.012, 0.22, d - 0.025, panel, 0xa18b76)
      shelf(0, w, h - 0.015, 0, d, blank, 0x54636a)
      shelf(0, w, lintel, 0, d, blank, 0xdac6a0, 0.68)
      front(0, w, lintel, h, 0.014, sign, white, 1.09)
      for (const u of [0.012, w - 0.012]) {
        side(u, u < w / 2 ? 0 : d, u < w / 2 ? d : 0, lintel, h, sign, white, 0.88)
        side(u, 0.23, d - 0.025, 0, store ? 0.45 : 0.92, panel)
        side(u, store ? 1.96 : 1.55, d - 0.025, store ? 0.45 : 0.92, lintel, panel)
        front(u - 0.01, u + 0.095 * (u < w / 2 ? 1 : -1), 0, lintel, 0.23, blank, trim)
      }
      for (const [a, b] of store
        ? [
            [0.015, 2.1],
            [4.32, w - 0.015],
          ]
        : [[0.015, w - 0.015]]) {
        front(a, b, 0, store ? 0.42 : 0.94, 0.23, panel, white, 0.5)
        shelf(a, b, store ? 0.42 : 0.94, 0.23, 1.12, blank, cream, 0.81)
      }
      return
    }

    // Canopy rebates, illuminated soffit, reveal and sill cast painted contact shadows.
    front(0, w, h - 0.055, h, 0.001, blank, shadow)
    for (const z of [0.08, d - 0.08]) {
      shelf(0.05, w - 0.05, h, z - 0.046, z + 0.046, blank, shadow)
    }
    for (const u of [0.05, w - 0.05, w * 0.5]) {
      shelf(u - 0.022, u + 0.022, h - 0.001, 0.12, d - 0.12, blank, aluminium)
    }
    front(0.02, w - 0.02, lintel - 0.08, lintel, 0, blank, stripe, 0.68)
    shelf(0.07, w - 0.07, lintel - 0.045, 0.16, 0.51, blank, 0xfff8ce, 1.65)
    front(0.04, w - 0.04, 0.012, 0.105, 0.214, blank, shadow)
    if (!store) front(0.035, w - 0.035, 0.89, 0.96, 0.21, blank, trim, 0.56)
    else
      for (const [a, b] of [
        [0.035, 2.1],
        [4.32, w - 0.035],
      ])
        front(a, b, 0.39, 0.46, 0.21, blank, trim, 0.56)
    for (const u of [0.09, w - 0.09]) {
      front(u - 0.065, u + 0.065, 0, lintel, 0.2, blank, trim)
      side(u, 0.22, 0.37, 0, lintel, blank, shadow)
      front(u - 0.013, u + 0.013, 0.1, lintel, 0.195, blank, cream, 0.57)
    }
    const clerk = store ? 5.7 : news ? w * 0.68 : noodle ? w * 0.5 : w * 0.33
    const cx = (store ? 0 : news ? 1 : noodle ? 3 : 2) * 104
    front(clerk - 0.47, clerk + 0.47, 0.77, 2.06, store ? 0.92 : 1.22, [cx + 6, 267, cx + 98, 394], white, 0.93, i + 1)
    if (store) {
      // Display cases flanking a sliding glazed entrance, with independent rear shelving.
      for (const [a, b, t] of [
        [0.16, 2.1, magazines],
        [4.34, 6.01, tiles],
        [6.02, w - 0.16, cooler],
      ] as const) {
        front(a, b, 0.46, 1.23, 0.56, t, white, 0.95)
        for (const y of [1.32, 2.08]) {
          shelf(a, b, y, 1.72, d - 0.03, blank, 0xe5cfb6, 0.65)
          front(a, b, y - 0.055, y, 1.72, blank, 0x967454, 0.65)
          front(a, b, y - 0.09, y - 0.055, 1.75, blank, cream, 1.36)
        }
        shelf(a, b, 1.23, 0.56, 1.12, blank, cream, 0.84)
        front(a, b, 1.23, 1.28, 0.56, blank, aluminium)
        const stripeY = t === tiles ? 1.09 : 1.82
        front(a, b, stripeY, stripeY + 0.06, 0.18, blank, cyan, 0.76)
        front(a, b, stripeY + 0.06, stripeY + 0.09, 0.18, blank, honey, 0.88)
      }
      for (const u of [0.16, 2.12, 3.21, 4.3, 5.99, w - 0.16]) {
        front(u - 0.045, u + 0.045, 0.1, lintel, 0.17, blank, aluminium, 0.58)
        side(u - 0.045, 0.17, 0.27, 0.11, lintel, blank, shadow)
        front(u + 0.005, u + 0.027, 0.14, lintel, 0.16, blank, cream, 0.7)
      }
      front(2.16, 4.26, 0.105, 0.22, 0.2, blank, shadow)
      shelf(2.12, 4.3, 0.055, 0.15, 1.64, blank, 0x40525a)
      for (const u of [3.05, 3.37]) {
        front(u - 0.027, u + 0.027, 0.83, 1.48, 0.1, blank, shadow)
        front(u - 0.008, u + 0.011, 0.84, 1.47, 0.098, blank, cream, 0.84)
      }
      // A low register and receipt display next to the till.
      front(4.64, 5.07, 1.27, 1.54, 0.48, blank, shadow, 0.46)
      shelf(4.64, 5.07, 1.54, 0.48, 0.77, blank, aluminium)
      side(4.64, 0.48, 0.77, 1.27, 1.54, blank, aluminium)
      front(4.67, 5.04, 1.37, 1.48, 0.47, blank, 0x86bba7, 0.92)
      for (const u of [4.86, 4.93, 5.0]) front(u - 0.016, u + 0.016, 1.39, 1.46, 0.465, blank, shadow)
      front(2.17, 4.25, 1.04, 1.15, 0.16, blank, cyan, 0.76)
      front(2.17, 4.25, 1.15, 1.19, 0.16, blank, honey, 0.9)
      front(2.16, 4.26, 2.18, 2.4, 0.155, blank, shadow)
      front(2.42, 4, 2.23, 2.32, 0.15, blank, cream, 1.2)
      front(6.33, 7.16, 1.17, 2.05, 0.15, [654, 404, 782, 508], white, 1.1)
      front(0.36, 1.1, 1.35, 2.17, 0.155, [3, 403, 93, 509], white, 0.97)
      side(0.055, 0.43, 1.9, 0.45, 1.29, magazines, white, 0.81)
      side(0.035, 1.99, 2.83, 1.19, 2.26, [654, 404, 782, 508], white, 1.1)
    } else {
      const px = i * 96
      front(w - 0.88, w - 0.22, 1.03, 1.95, 0.19, [px + 3, 403, px + 93, 509], white, 0.91)
      side(0.005, 1.62, 2.55, 1.05, 2.25, [px + 3, 403, px + 93, 509], white, 0.88)
      if (news) {
        for (let k = 0; k < 3; k++) {
          const a = 0.14 + (k * (w - 0.28)) / 3,
            b = a + (w - 0.28) / 3
          front(a, b, 0.13, 0.86, 0.205, k === 2 ? [548, 77, 740, 190] : magazines, white, 0.87)
          front(a, a + 0.025, 0.11, 0.89, 0.19, blank, walnut)
        }
        front(0.2, 2.0, 0.95, 1.84, 0.49, magazines, white, 0.9)
        shelf(0.2, 2.0, 1.84, 0.49, 0.79, blank, trim)
        side(0.007, 0.28, 1.45, 0.14, 0.81, magazines, white, 0.85)
      } else {
        if (noodle) {
          front(0.17, w - 0.17, 1.93, lintel, 0.17, [618, 268, 812, 380], white, 0.81)
          for (const u of [1.35, 2.55, 3.75]) front(u, u + 0.06, 1.94, lintel, 0.16, blank, 0x142739)
        }
        for (let j = 0; j < (noodle ? 3 : 2); j++) {
          const a = 0.2 + j * (noodle ? 1.3 : 1.12),
            b = a + (noodle ? 1.19 : 1.04)
          shelf(a, b, 1.045, 0.045, 0.84, noodle ? wood : meal, white, 0.91)
          front(a, b, 0.95, 1.045, 0.045, blank, walnut, 0.65)
          if (noodle && j === 1) {
            // Opening for service. A chopstick pot and a brass tea spout.
            front(a + 0.13, a + 0.28, 1.05, 1.3, 0.31, wood, white, 0.82)
            for (let k = 0; k < 4; k++)
              front(a + 0.14 + k * 0.035, a + 0.163 + k * 0.035, 1.29, 1.46 + k * 0.017, 0.32, blank, cream, 0.88)
            front(b - 0.16, b - 0.09, 1.05, 1.37, 0.46, blank, aluminium)
            front(b - 0.31, b - 0.09, 1.32, 1.38, 0.45, blank, honey, 0.76)
          } else {
            front(
              a,
              b,
              noodle ? 0.98 : 1.045,
              noodle ? 1.42 : 1.35,
              0.32,
              noodle ? [789, 433, 957, 501] : [421, 269, 611, 328],
              white,
              0.96,
            )
            front(a + 0.24, b - 0.24, 0.68, 0.91, 0.18, [px + 7, 483, px + 89, 505], white, 0.71)
          }
          for (const u of [a, b]) side(u, 0.045, 0.84, 0.95, 1.045, blank, trim)
        }
      }
    }
  }
  for (const fine of [false, true]) {
    SHOPS.forEach((_, i) => build(i, fine))
    if (!fine) coarse = indices.length / 3
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  for (const [key, data, size] of [
    ['position', pos, 3],
    ['uv', uv, 2],
    ['color', color, 3],
    ['aNight', night, 4],
  ] as const)
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(data, size))
  return { geometry, coarse, triangles: indices.length / 3 }
}

/** One near-only pass for the layer of glass over the interior, the deep
 * shade inside the cornice and the soft wash on the platform. No lights or
 * transparent textures, and no depth writes over the moving passengers. */
export function buildShopGlass() {
  const pos: number[] = [],
    color: number[] = [],
    indices: number[] = []
  const tint = new THREE.Color()
  function wash(a: Vec3, b: Vec3, c: Vec3, d: Vec3, paint: number, top: number, bottom: number) {
    const n = pos.length / 3
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
    pos.push(...a, ...b, ...c, ...d)
    tint.setHex(paint)
    for (const alpha of [top, top, bottom, bottom]) color.push(tint.r, tint.g, tint.b, alpha)
  }
  for (const s of SHOPS) {
    const [x, y, z] = s.bounds.min
    const [X, Y, Z] = s.bounds.max
    const w = Z - z
    const floor = (u: number, d: number): Vec3 => [x + d, y + 0.009, z + u]
    // Gentle falloff beyond the floor-standing plinth. The wash is paint only.
    const lip = s.id === 'soda' ? 0.065 : 0.214
    wash(floor(0, lip), floor(w, lip), floor(w + 0.16, lip - 0.38), floor(-0.16, lip - 0.38), 0x1e171b, 0.55, 0)
    wash(
      floor(0.12, lip - 0.38),
      floor(w - 0.12, lip - 0.38),
      floor(w + 0.14, lip - 1.11),
      floor(-0.14, lip - 1.11),
      0xffcf86,
      0.082,
      0,
    )
    for (const u of [0, w]) {
      const f = u === 0 ? -0.2 : 0.2
      wash(floor(u, lip), floor(u, X - x), floor(u + f, X - x), floor(u + f, lip - 0.29), 0x221923, 0.38, 0)
    }
    const front = (u: number, h: number, d = 0.19): Vec3 => [x + d, y + h, z + u]
    if (s.id === 'soda') {
      for (const u of [0.11, w / 2 + 0.11]) {
        wash(
          front(u, 1.98, 0.05),
          front(u + 1.18, 1.98, 0.05),
          front(u + 1.18, 0.79, 0.05),
          front(u, 0.79, 0.05),
          0xc4f3fc,
          0.16,
          0,
        )
      }
      continue
    }
    const lintel = Y - y - (s.id === 'store' ? 0.84 : 0.76)
    wash(
      front(0.1, lintel),
      front(w - 0.1, lintel),
      front(w - 0.1, lintel - 0.66),
      front(0.1, lintel - 0.66),
      0x292026,
      0.52,
      0,
    )
    if (s.id === 'store') {
      for (const [a, b] of [
        [0.14, 2.1],
        [2.16, 3.18],
        [3.25, 4.27],
        [4.34, 5.94],
        [6.02, w - 0.14],
      ]) {
        const base = a > 2 && a < 4 ? 0.22 : 0.46
        wash(front(a, lintel), front(b, lintel), front(b, base), front(a, base), 0x9adde4, 0.22, 0.075)
        for (const [left, right] of [
          [0.42, 0.57],
          [0.62, 0.65],
        ]) {
          const u = a + (b - a) * left,
            v = a + (b - a) * right,
            shift = 0.27 * (b - a)
          wash(
            front(u, lintel - 0.06),
            front(v, lintel - 0.06),
            front(v - shift, base),
            front(u - shift, base),
            0xdeffff,
            0.17,
            0,
          )
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  return geometry
}
