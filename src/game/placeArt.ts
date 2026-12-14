import { TOWN_SCENES } from './townScenes.ts'
import type { Place } from './placePlots.ts'
import { KitRecorder } from './stationKitContract.ts'
import type { Vec3 } from './stationKitRecipe.ts'

export const LETTERING = {
  udon: '讃岐うどん',
  bath: '道後温泉',
  snow: 'すすきの',
  market: '錦市場',
  tea: '茶屋',
  cart: '高山祭',
  noodles: '博多ラーメン',
  gate: '中華街',
  tower: '別府',
  dock: '千葉港',
  warehouse: '倉敷',
  clock: '',
  bay: '新潟',
  omiya: '大宮',
  road: '那覇',
  teaField: '嬉野茶',
  gateTea: '静岡茶',
  factory: '四日市',
} as const
export type Print = keyof typeof LETTERING
const timber = 0x593429,
  roof = 0x344047,
  cream = 0xf1dfbc,
  lamp = 0xffc478
const dark = 0x283236,
  stone = 0x787675,
  red = 0xb0392a,
  gold = 0xe9aa40
type Panel = { print: Print; pos: Vec3; size: [number, number]; yaw: number }

/** A street scene is built in a local yard, looking down +Z on approach.
 * Solids precede the little finishing touches in the index buffer. */
export class Yard {
  readonly kit = new KitRecorder()
  readonly prints: Panel[] = []
  prefix = 0
  summer = false
  trim() {
    this.prefix = this.kit.pieces.length
  }

  block(x: number, y: number, z: number, w: number, h: number, d: number, c: number, roll = 0, glow = false, snow = false) {
    this.kit.box([x, y, z], [w, h, d], c, { rot: [0, 0, roll], glow, snow })
  }
  rod(x: number, y: number, z: number, w: number, h: number, c: number, glow = false) {
    this.kit.cylinder([x, y, z], [w, h, w], c, { sides: 6, glow })
  }
  taper(x: number, y: number, z: number, w: number, h: number, d: number, top: number, c: number) {
    this.kit.cone([x, y, z], [w, h, d], c, { sides: 8, top, snow: true })
  }
  beam(x: number, y: number, u: number, v: number, z: number, r: number, c: number) {
    this.block((x + u) / 2, (y + v) / 2, z, Math.hypot(u - x, v - y), r, r, c, Math.atan2(v - y, u - x))
  }
  truss(x: number, y: number, z: number, u: number, v: number, t: number, r: number, c: number) {
    // Rotate the long X edge onto the two real joints, including their depth.
    const dx = u - x,
      dy = v - y,
      dz = t - z
    this.kit.box([(x + u) / 2, (y + v) / 2, (z + t) / 2], [Math.hypot(dx, dy, dz) + 0.14, r, r], c, {
      rot: [0, -Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz))],
    })
  }
  print(print: Print, x: number, y: number, z: number, w: number, h: number, yaw = Math.PI) {
    this.prints.push({ print, pos: [x, y, z], size: [w, h], yaw })
  }
  pine(x: number, z: number, h: number) {
    this.rod(x, h * 0.32, z, h * 0.083, h * 0.72, 0x684433)
    for (let i = 0; i < 3; i++)
      this.taper(
        x + (i - 1) * 0.35,
        h * (0.56 + 0.16 * i),
        z,
        h * (0.82 - 0.18 * i),
        h * 0.29,
        h * (0.66 - 0.1 * i),
        0.32,
        [0x294638, 0x365a3e, 0x487258][i],
      )
  }
  lantern(x: number, y: number, z: number, size = 1) {
    this.rod(x, y, z, 0.77 * size, size, 0xef5a30, true)
    for (const sign of [-1, 1]) this.block(x, y + sign * 0.53 * size, z, 0.53 * size, 0.1 * size, 0.53 * size, dark)
  }
  post(x: number, z: number, height = 4) {
    this.rod(x, height * 0.44, z, 0.18, height * 0.94, dark)
    this.block(x, height - 0.24, z, 0.54, 0.75, 0.54, lamp, 0, true)
    this.taper(x, height + 0.25, z, 1, 0.32, 1, 0.16, dark)
  }
  gable(x: number, y: number, z: number, w: number, rise: number, d: number, c = roof) {
    for (const s of [-1, 1])
      this.block(x + (s * w) / 4, y + rise / 2, z, Math.hypot(w / 2, rise) + 0.14, 0.42, d, c, -s * Math.atan2(rise, w / 2), false, true)
    this.block(x, y + rise + 0.12, z, 0.54, 0.42, d + 0.45, c)
  }
  canal(w: number, d: number, back: number) {
    this.block(0, 0.01, back, w, 0.28, d, 0x497678)
    for (const s of [-1, 1]) this.block((s * w) / 2, 0.27, back, 0.45, 0.8, d, stone, 0, false, true)
    for (let i = 0; i < 10; i++)
      this.block(Math.sin(7 * i) * w * 0.28, 0.165, back + (((i * 3) % 11) - 5) * d * 0.08, w * 0.26, 0.018, 0.1, 0x82a8a2)
  }
}

function keep(b: Yard) {
  // The white heron. Three receding plaster tiers, dark tiled gables and
  // a stone curtain wall. The two flanking roofs keep it asymmetrical.
  b.taper(0, 3.8, 1, 39, 8, 36, 0.75, 0x686763)
  for (let i = 0; i < 3; i++) {
    const w = 19 - i * 4,
      h = 7 + i * 5.2
    b.block(0, h + 3, 0, w, 6, w * 0.8, 0xfffcf0)
    b.block(0, h + 5.9, 0, w + 3, 0.52, w * 0.8 + 3, roof, 0, false, true)
    b.gable(0, h + 6, 0, w + 3, 3.1, w * 0.8 + 3.1)
    for (const s of [-1, 1]) {
      b.beam(s * (w / 2 + 0.5), h + 6.5, s * (w / 2 + 2.6), h + 7, -w * 0.4 - 1.6, 0.47, roof)
      b.block(s * (w / 2 + 0.09), h + 3, 0, 0.2, 1.3, w * 0.65, dark)
    }
  }
  for (const s of [-1, 1]) {
    const h = s > 0 ? 11 : 9
    b.block(s * 13, h / 2, -7, 7, h, 9, 0xf5ecd7)
    b.gable(s * 13, h, -7, 9, 2, 11)
  }
  b.block(0, 2.4, -15, 33, 5, 1.6, 0xf6efda)
  b.block(0, 5, -15, 34, 0.5, 2.7, roof, 0, false, true)
  b.trim()
  for (let i = 0; i < 3; i++) {
    const w = 19 - i * 4
    for (let j = -2; j <= 2; j++) b.block(j * w * 0.165, 10.3 + i * 5.2, -w * 0.4 - 0.1, 0.85, 1.6, 0.22, dark)
    b.gable(-1, 11 + i * 5.2, -w * 0.4 - 1.3, 6, 2.2, 2.8)
  }
  for (let i = -4; i <= 4; i++) b.block(i * 3.4, 3.5, -15.86, 0.52, 0.85, 0.2, dark)
  for (const x of [-14, -8, 6, 13]) b.pine(x, -19, 6 + Math.abs(x) * 0.28)
}

function lattice(b: Yard, osaka: boolean) {
  const size = osaka ? 8 : 12,
    neck = osaka ? 20 : 27,
    top = osaka ? 34 : 52,
    c = osaka ? 0x879a91 : 0xc3482a
  for (const side of [-1, 1])
    for (const k of [-1, 1]) {
      b.truss(side * size, -0.16, k * size, side * size * 0.28, neck, k * size * 0.28, 1, c)
    }
  b.block(0, neck, 0, 12, 2, 12, cream)
  b.block(0, neck + 0.5, 0, 12.1, 0.65, 12.1, lamp, 0, true)
  b.taper(0, (neck + top) / 2, 0, 8, top - neck, 8, osaka ? 0.95 : 0.33, c)
  const w = osaka ? 14 : 7
  b.block(0, top, 0, w, 4, w, c)
  b.block(0, top, 0, w + 0.2, 1.65, w + 0.2, osaka ? 0xbde2cd : lamp, 0, true)
  b.block(0, top + 2.4, 0, w + 1, 0.8, w + 1, cream)
  const spire = osaka ? 6 : 17
  for (let i = 0; i < 4; i++) b.rod(0, top + 2.8 + ((i + 0.5) * spire) / 4, 0, 1.6 - 0.35 * i, spire / 4, i % 2 ? cream : c)
  b.trim()
  for (let i = 0; i < 3; i++) {
    const w = size * (1 - 0.24 * i),
      u = w - size * 0.24
    for (const s of [-1, 1]) {
      const lo = (neck * i) / 3,
        hi = (neck * (i + 1)) / 3
      for (const dir of [-1, 1]) {
        b.truss(dir * w, lo, s * w, -dir * u, hi, s * u, 0.32, c)
        b.truss(s * w, lo, dir * w, s * u, hi, -dir * u, 0.32, c)
      }
      b.block(0, lo + 0.19, s * w, 2 * w, 0.4, 0.4, c)
      b.block(s * w, lo + 0.19, 0, 0.4, 0.4, 2 * w, c)
    }
  }
  if (osaka) {
    b.print('tower', 0, 27, -4.05, 5, 8)
    b.print('tower', -4.05, 27, 0, 5, 8, -Math.PI / 2)
  }
}

function wheel(b: Yard) {
  const n = 28,
    y = 22,
    r = 20
  for (const s of [-1, 1]) b.beam(s * 10, 0, 0, y, -0.6, 1.3, 0x447378)
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n,
      x = r * Math.cos(a),
      v = r * Math.sin(a)
    b.block(x, y + v, 0, 4.64, 0.58, 0.72, cream, a + Math.PI / 2, true)
    if (i % 2 === 0) b.beam(0, y, x, y + v, 0.2, 0.17, 0xc0caca)
    b.block(x, y + v - 1.28, -0.4, 1.85, 1.92, 1.7, [0xbe4838, 0x357a75, 0xc59230, 0x405e8a][i % 4])
  }
  b.trim()
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n
    b.block(r * Math.cos(a), y + r * Math.sin(a) - 1, -1.3, 1.36, 0.8, 0.14, lamp, 0, true)
  }
  b.kit.cylinder([0, y, 0], [4.4, 4, 4.4], 0xe9a767, { rot: [Math.PI / 2, 0, 0], glow: true })
}

function shop(b: Yard, kind: 'tea' | 'noodles') {
  const tea = kind === 'tea'
  const w = tea ? 14 : 10,
    h = tea ? 7 : 3.1,
    d = 8
  b.block(0, h / 2, 0, w, h, d, tea ? 0x864335 : 0x5e4430)
  b.gable(0, h, 0, w + 1.6, 1.75, d + 1.5)
  b.block(0, 2.1, -d / 2, w - 0.9, 1.9, 0.2, 0xffcb81, 0, true)
  b.block(w / 2, 2.1, 0, 0.2, 1.9, d - 0.8, 0xffce96, 0, true)
  b.block(0, 3.3, -d / 2, w + 1, 0.24, 2.2, roof, 0, false, true)
  if (tea) {
    for (let i = -2; i <= 2; i++) b.block(i * w * 0.18, h - 1.35, -d / 2, 1.34, 1.62, 0.28, 0xf5ba78, 0, tea)
  }
  b.trim()
  for (let j = 0; j <= 12; j++) b.block((j / 12 - 0.5) * (w - 0.72), 1.65, -d / 2 - 0.16, 0.16, 3.45, 0.17, timber)
  for (let i = -3; i <= 3; i++) b.block(w / 2 + 0.11, 1.6, (i * (d - 1)) / 6, 0.2, 3.4, 0.15, timber)
  b.print(kind, 0, 2.55, -d / 2 - 0.3, tea ? 5 : 7, 1.34)
  for (const s of [-1, 1]) {
    b.lantern(s * w * 0.42, 2.38, -5, 1.33)
  }
  if (tea) b.block(0, h - 0.2, -d / 2 - 0.1, w, 0.24, 0.3, gold)
  if (!tea) for (let i = -2; i <= 2; i++) b.rod(i * 1.6, 0.44, -5.7, 0.76, 1, 0xa34227)
}

function steamStreet(b: Yard) {
  for (const s of [-1, 1]) {
    b.rod(s * 6, 5, 0, 1.22, 10.5, red)
    b.rod(s * 6, 0.62, 0, 1.94, 1.5, stone)
    b.rod(s * 6, 9, 0, 1.6, 0.58, gold)
    b.block(s * 8.15, 7, 0, 4.8, 1, 2, red)
    b.rod(s * 8.15, 6.26, 0, 0.14, 0.67, dark)
    b.lantern(s * 8.15, 5.25, 0, 1.6)
  }
  b.block(0, 9, 0, 15, 2.6, 1.64, red)
  b.block(0, 7.6, 0, 15, 0.34, 1.85, gold)
  for (let i = 0; i < 2; i++) {
    const w = 18 - i * 5,
      y = 10.4 + i * 2
    b.taper(0, y + 0.87, 0, w, 1.9, 6, 0.58, 0x287266)
    b.block(0, y, 0, w, 0.29, 5.8, gold)
    for (const s of [-1, 1]) b.beam(s * (w / 2 - 1), y, s * (w / 2 + 1), y + 0.96, -1, 0.49, 0x306657)
  }
  b.trim()
  b.print('gate', 0, 9, -0.85, 6, 2.15)
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++) {
      b.rod(s * 7, 6.5, 4 + i * 1.54, 0.085, 0.33, dark)
      b.lantern(s * 7, 5.9, 4 + i * 1.54)
    }
  for (const s of [-1, 1]) {
    b.rod(s * 7, 3.25, 10, 0.34, 6.7, red)
    b.block(s * 7, 6.6, 5.1, 0.18, 0.18, 10.42, red)
  }
}

function clockHouse(b: Yard, neon: boolean) {
  const h = neon ? 14 : 16,
    color = neon ? 0x434456 : 0xe4d8c0
  b.block(0, h / 2, 0, 14, h, 13, color)
  for (const s of [-1, 1]) {
    b.block(s * 7, h * 0.52, 0, 0.2, h * 0.95, 12, neon ? 0x364058 : 0xa99c80)
    for (let i = 1; i <= 4; i++) b.block(s * 7.14, (h * i) / 5, 0, 0.14, 1.56, 11.6, neon ? 0xd4e3f6 : lamp, 0, i % 3 !== 0)
  }
  b.block(0, h, 0, 15, 0.55, 14, roof, 0, false, true)
  b.block(0, h + 2.7, -2, 7.7, 5.5, 8, color)
  b.taper(0, h + 6.46, -2, 11, 2.2, 11, 0.48, neon ? 0x724468 : 0x42796c)
  for (let i = 1; i <= 4; i++) b.block(0, (h * i) / 5, -6.6, 12.7, 1.62, 0.26, neon ? 0x7dc7cb : lamp, 0, i % 3 !== 0)
  b.trim()
  const face = neon ? 'snow' : 'clock'
  b.print(face, 0, h + 2.95, -6.03, 5.2, 5.2)
  b.print(face, neon ? 3.9 : -3.9, h + 2.95, -2, 5.2, 5.2, neon ? Math.PI / 2 : -Math.PI / 2)
  for (let i = -3; i <= 3; i++) b.block(i * 1.94, h / 2, -6.81, 0.26, h, 0.34, color)
  if (neon) {
    for (const x of [-6.6, 6.6]) b.block(x, h * 0.6, -6.91, 0.54, h * 0.84, 0.44, 0xff549a, 0, true)
    b.block(4, h * 0.58, -7.22, 2.9, h * 0.88, 1.5, 0x651e32)
    b.print('snow', 4, h * 0.58, -8, 2.85, h * 0.86)
  } else {
    b.block(0, 4.4, -7.26, 14.7, 0.32, 2.4, gold)
    b.print('omiya', 0, 5.22, -7.02, 6.65, 1.49)
  }
}

function orchard(b: Yard, fan: boolean) {
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 1.6
    b.block(x, 0.29 + i * 0.11, 0, 1.42, 0.84 + i * 0.22, 29, 0x526035)
    b.block(x, 0.86 + i * 0.22, 0, 1.56, 0.54, 29.3, i % 2 ? 0x72943f : 0x8ba955, 0, false, true)
  }
  if (fan) {
    b.rod(2, 3.8, 2, 0.19, 8, stone)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3
      b.block(2 + Math.cos(a) * 0.95, 7.8 + Math.sin(a) * 0.95, 1.8, 2.1, 0.37, 0.14, 0xcac1ab, a)
    }
  }
  b.trim()
  for (let i = 0; i < 5; i++) b.block(-3.2 + i * 1.6, 1 + i * 0.22, 0, 0.3, 0.28, 28.9, 0x44633b)
  for (const x of [-2, 2]) b.block(x, 1.55, -15, 0.2, 3.4, 0.22, timber)
  b.block(0, 3, -15, 4.8, 1.6, 0.19, 0x2d594c)
  b.print(fan ? 'gateTea' : 'teaField', 0, 3, -15.11, 4.72, 1.55)
}

function hinoki(b: Yard) {
  b.canal(23, 18, 0)
  for (const x of [-10, -5, 0, 5, 10]) {
    for (const z of [-2, 2]) b.block(x, 2, z, 0.33, 4, 0.34, timber)
    b.block(x, 2.56, 0, 0.63, 0.4, 5.14, 0x826040)
  }
  b.block(0, 2.97, 0, 26, 0.42, 5, 0xb17b4c)
  for (const z of [-2, 2]) b.block(0, 4, z, 26, 0.23, 0.26, timber)
  for (let i = 0; i < 15; i++) {
    const x = (i % 2 ? 1 : -1) * (8 + (i % 5)),
      z = 5 + i * 0.44,
      h = 7 + Math.sin(i * 12) * 2 + i * 0.45
    b.rod(x, h / 2, z, 0.37, h, i % 2 ? 0x57894c : 0x72873e)
    b.taper(x, h - 0.16, z, 2.8, 4, 3.7, 0.12, 0x427a3b)
  }
  b.trim()
  for (let i = -8; i <= 8; i++) b.block(i * 1.5, 3.62, -2, 0.12, 1.1, 0.13, timber)
}

function village(b: Yard) {
  for (const i of [0, 1]) {
    const x = i ? 1 : -1,
      z = i ? 7 : -7,
      h = i ? 10 : 7
    b.block(x, 2.18, z, 9, 4.6, 9, 0x835434)
    b.gable(x, 3.56, z, 11, h, 10, 0x806349)
    for (let j = 0; j < 8; j++) b.block(x, 3.56 + (h * (j + 0.5)) / 8, z, (8 - j) * 1.25, h * 0.125 + 0.015, 8.85, 0x5d4331)
    for (const s of [-1, 1]) b.beam(x + s * 5.25, 3.6, x, 3.56 + h, z - 4.48, 0.5, 0xa67644)
    b.block(x, 3.56 + h * 0.49, z - 4.51, 0.18, h * 0.98, 0.22, timber)
    b.block(x, 2.32, z - 4.58, 6, 1.6, 0.27, lamp, 0, true)
    b.block(x, h * 0.62 + 3, z - 4.48, 1.84, 1.22, 0.14, lamp, 0, true)
  }
  b.trim()
  for (let i = -3; i <= 3; i++) b.block(i - 1, 2.2, -11.78, 0.14, 2, 0.18, timber)
}

function carousel(b: Yard) {
  b.block(0, 2, 0, 7, 4.2, 7, timber)
  for (const x of [-2.7, 2.7]) for (const z of [-2.7, 2.7]) b.block(x, 6, z, 0.43, 11, 0.43, red)
  b.block(0, 4.25, 0, 8.7, 0.52, 8.7, gold)
  b.block(0, 6.74, 0, 5.54, 4.34, 5.5, 0xa12420)
  b.block(0, 8.44, 0, 8, 0.35, 8, timber)
  b.gable(0, 11.35, 0, 9, 2, 9)
  b.block(0, 13.8, 0, 0.74, 0.72, 9.42, gold)
  b.trim()
  b.print('cart', 0, 6.56, -2.81, 5.25, 2.35)
  for (const s of [-1, 1]) {
    b.block(0, 10.96, s * 3.1, 8.4, 0.15, 0.16, gold)
    for (let i = -2; i <= 2; i++) b.lantern(i * 1.52, 10.14, s * 3.1, 1.37)
    b.block(s * 3, 5.79, 0, 0.3, 2.58, 7.5, gold)
  }
}

function harbour(b: Yard) {
  b.block(0, 0.35, 0, 20, 0.96, 24, stone)
  for (let i = -2; i <= 2; i++) {
    b.block(i * 3.81, 2.52, 4, 3.72, 3.4, 11, i % 2 ? 0x336975 : 0x9b4838)
    b.block(i * 3.81, 2.52, -1.56, 0.2, 3.31, 0.16, 0x444444)
  }
  for (const s of [-1, 1]) {
    b.beam(-6, 0.36, -3, 10, s * 5, 0.87, red)
    b.beam(4, 0.36, 1, 10, s * 5, 0.87, red)
    b.beam(-8, 10, 9, 10, s * 5, 0.93, red)
    b.beam(-6, 10, 2, 14, s * 5, 0.26, timber)
    b.beam(2, 14, 8, 10, s * 5, 0.26, timber)
  }
  b.block(2, 14, 0, 0.44, 0.47, 10.5, red)
  b.block(-2, 9.18, 0, 3.6, 2.31, 11, red)
  b.trim()
  b.print('dock', -2, 9.15, -5.54, 3.51, 1.9)
  for (let i = -2; i <= 2; i++) b.rod(i * 4, 1.35, -10, 0.83, 1.2, dark)
}

function festival(b: Yard) {
  for (let i = -1; i <= 1; i++) {
    const z = i * 8
    b.rod(0, 3.79, z, 0.29, 8.18, 0x6a573c)
    b.block(0, 7.9, z, 5.7, 0.22, 0.21, timber)
    b.taper(0.2 * i, 9, z, 5.9, 3.6, 6, 0.35, 0x436d3c)
    for (const s of [-1, 1]) b.taper(s * 1.3, 8.34 + s * 0.44, z + s * 1.5, 3.4, 2.3, 3.44, 0.52, s === 1 ? 0x5a804b : 0x537543)
    b.taper(0, 10.24, z, 4.3, 1.87, 4, 0.28, 0x66823c)
  }
  b.trim()
  b.summer = true
  for (let i = -1; i <= 1; i++)
    for (const s of [-1, 1]) {
      const x = s * 2.15,
        z = i * 8,
        c = [0xff8375, 0xf5c766, 0x5ca6bf][i + 1]
      b.taper(x, 7.1, z, 1.92, 1.45, 1.92, 0.34, c)
      for (let j = -2; j <= 2; j++) {
        const h = 2.8 + Math.cos(i + 2 * j * s) * 0.56
        b.block(x + j * 0.33, 6.38 - h / 2, z, 0.25, h, 0.23, j % 2 ? cream : c, 0.04 * j)
      }
    }
}

function paperMarket(b: Yard) {
  for (const s of [-1, 1]) {
    b.block(s * 6.92, 4, 0, 3.4, 8.19, 19, 0x8c6440)
    b.block(s * 5.22, 3, 0, 0.35, 2.66, 18, lamp, 0, true)
    b.block(s * 4.8, 4.7, 0, 1.36, 0.32, 18, red)
    b.block(s * 8.64, 3.35, 0, 0.24, 2.52, 17, lamp, 0, true)
    b.block(s * 8.99, 4.86, 0, 1.26, 0.32, 18, roof, 0, false, true)
    for (let i = -4; i <= 4; i++) b.block(s * 8.86, 2.43, i * 2, 0.24, 4.9, 0.26, timber)
    for (let i = 0; i < 12; i++) {
      const c = [0xc0ad66, 0x49826d, 0xc24c3b, 0xead8a6][i % 4]
      b.block(s * 3, 8.67, i * 1.6 - 8.8, 6.9, 0.45, 1.59, c, -s * 0.44, false, true)
    }
  }
  b.block(0, 7, -9.6, 13, 2.26, 0.42, red)
  b.trim()
  b.print('market', 0, 7, -9.84, 10.16, 2.16)
  for (let i = -3; i <= 3; i++) {
    b.block(i * 1.5, 5.38, -9.64, 1.44, 1.27, 0.1, i % 2 ? 0x344c6c : 0x43635d)
    b.block(4.44, 0.65, i * 2.43, 1.36, 1.35, 2.38, timber)
    b.block(4.44, 1.49, i * 2.43, 1.23, 0.43, 2.16, i % 2 ? gold : 0x7b9031)
  }
}

function plant(b: Yard) {
  b.rod(-3, 4, 1, 9, 8.2, 0x889397)
  for (const x of [-6, 0, 6]) {
    const h = 23 - Math.abs(x)
    b.rod(x, h / 2, 5, 2.61, h + 0.25, 0xd1cbbf)
    for (let i = 0; i < 3; i++) b.rod(x, h - 1 - i * 4, 5, 2.69, 1.83, red)
    b.rod(x, h + 0.1, 5, 2.74, 0.35, lamp, true)
    b.rod(x, 5, -4, 0.56, 10.24, stone)
    b.rod(x, 10, -4, 0.83, 0.62, lamp, true)
  }
  for (let i = 0; i < 3; i++) b.block(0, i * 1.69 + 5, -4, 14, 0.62, 0.65, i % 2 ? 0x935834 : 0xbcbeb4)
  b.trim()
  b.block(0, 2.38, -5, 9, 4.95, 4, 0x6a6e6b)
  b.print('factory', 0, 3.16, -7.1, 4.64, 1.66)
  for (let i = -2; i <= 2; i++) b.block(i * 1.45, 1.47, -7, 0.88, 0.68, 0.19, lamp, 0, true)
}

function canalFront(b: Yard) {
  // A second stone shed reflected on the approach side of the water.
  b.canal(14, 39, 0)
  for (const z of [-17, -9, -1, 7, 15]) b.post(8.9, z, 4.35)
  b.block(8.88, 0.18, 0, 3.54, 0.48, 40, 0x897e70)
  b.block(-8.72, 0.24, 0, 3.68, 0.7, 40, stone)
  for (let i = 0; i < 5; i++) {
    const z = i * 7.5 - 15
    b.block(-8.64, 3.4, z, 3.44, 7, 7.44, 0x9b8a7a)
    b.gable(-8.64, 6.9, z, 4.35, 1.56, 7.5)
    for (const dy of [2, 5]) b.block(-6.86, dy, z, 0.18, 1.4, 4.14, dy === 2 ? lamp : dark, 0, dy === 2)
  }
  b.trim()
  b.print('warehouse', -6.69, 5.25, -7.5, 6.62, 1.85, Math.PI / 2)
  for (let i = 0; i < 12; i++) {
    const z = i * 3 - 16
    b.block(5.5, 0.165, z, 1.64, 0.025, 0.17, lamp, 0, true)
    b.block(-5, 0.169, z + 1, 2.4, 0.02, 0.21, 0xc49666)
  }
}

function birches(b: Yard) {
  for (let i = 0; i < 8; i++) {
    const h = 7 + (i % 3) * 2.7,
      x = i % 2 ? 1.5 : -1.5,
      z = i * 4 - 14
    b.rod(x, h * 0.41, z, 0.52, h * 0.87, 0xeee7d3)
    b.taper(x, h * 0.86, z, 5.1, h * 0.52, 5.55, 0.37, i % 2 ? 0x599353 : 0x507e47)
  }
  b.trim()
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) b.rod(i % 2 ? 1.5 : -1.5, 1.2 + j * 1.35, i * 4 - 14, 0.536, 0.18, 0x483e33)
}

function avenue(b: Yard) {
  b.block(0, 0.01, 0, 2.45, 0.29, 29, stone)
  for (const z of [-12, -6, 0, 6, 12]) {
    b.rod(1.9, 0.26, z, 0.95, 0.67, stone)
    b.rod(1.9, 1.13, z, 0.44, 1.8, stone)
    b.block(1.9, 2, z, 1.22, 0.24, 1.22, stone)
    b.block(1.9, 2.5, z, 0.82, 0.79, 0.82, lamp, 0, true)
    b.taper(1.9, 3.08, z, 1.91, 0.54, 1.91, 0.28, stone)
    b.rod(1.9, 3.47, z, 0.29, 0.4, stone)
  }
}

function beach(b: Yard) {
  for (const z of [-11, 9]) b.pine(0, z, z > 0 ? 13 : 9)
  for (const z of [-4, 0, 4]) {
    b.block(-3, 1, z, 0.16, 2.3, 0.16, 0x8c8172)
    b.block(-3, 0.77, z, 0.12, 0.08, 4.05, stone)
    b.block(-3, 1.78, z, 0.12, 0.08, 4.05, stone)
  }
  b.trim()
  for (const z of [-1, 1]) b.block(-1, 0.31, z, 0.73, 0.77, 0.23, dark)
  for (let i = 0; i < 4; i++) b.block(-1.32 + i * 0.2, 0.75, 0, 0.18, 0.1, 3.3, 0xba784a)
  b.block(-1.41, 1.12, 0, 0.14, 0.72, 3.3, 0xaf6b3f)
}

function boat(b: Yard) {
  b.block(0, 0.43, 0, 9, 0.98, 11, 0x97795d)
  for (const x of [-3.6, 3.6]) {
    for (const z of [-3, 3]) b.rod(x, 1.71, z, 0.53, 1.77, timber)
    b.block(x, 2.64, 0, 2.26, 0.32, 9, 0xf6f0d7)
    b.block(x, 2.46, 0, 2.06, 0.22, 9, 0x328095)
    for (const s of [-1, 1]) b.block(x + s, 2.89, 0, 0.23, 0.47, 9, 0xf6f0d7)
    for (const z of [-4.3, 4.3]) b.block(x, 2.88, z, 2, 0.42, 0.3, 0x357082)
    for (const z of [-2, 0, 2]) b.block(x, 3, z, 2, 0.14, 0.44, 0x755542)
  }
  b.rod(0, 4.3, 0, 0.23, 8.9, dark)
  b.beam(0, 4.35, 3.1, 4.35, 0, 0.17, dark)
  b.print('road', 1.55, 5.65, -0.06, 3.1, 2.62)
  b.block(1.55, 5.65, 0, 3.1, 2.62, 0.08, 0xfffcf4)
}

// Paired golden shachihoko on JL01's existing brick roof, between its domes.
function guardians(b: Yard) {
  b.block(0, 16.18, 0, 24, 0.55, 2.8, roof, 0, false, true)
  for (const s of [-1, 1]) {
    const x = s * 9
    b.block(x, 16.7, 0, 4, 0.65, 2.4, 0x514b42)
    b.taper(x, 17.74, 0, 3.54, 1.54, 2.14, 0.73, gold)
    b.beam(x, 17.74, x + s * 1.51, 19.5, 0, 1.13, gold)
    b.beam(x + s * 1.51, 19.35, x + s * 1.7, 20.86, 0, 0.89, gold)
    for (const d of [-1, 1]) b.beam(x + s * 1.7, 20.74, x + s * 1.7 + d * 0.95, 21.95, 0, 0.64, gold)
    b.block(x - s * 1.25, 17.53, 0, 1.45, 0.65, 1.52, 0xffc64a)
    b.block(x - s * 0.62, 18, -0.91, 0.37, 0.31, 0.16, dark)
  }
}

export const YARDS = {
  ...TOWN_SCENES,
  nagoya: guardians,
  himeji: keep,
  susukino: (b: Yard) => clockHouse(b, true),
  nishiki: paperMarket,
  koyasan: avenue,
  kanazawa: (b: Yard) => shop(b, 'tea'),
  takayama: carousel,
  ureshino: (b: Yard) => orchard(b, false),
  gokayama: village,
  kochi: hinoki,
  fukuoka: (b: Yard) => shop(b, 'noodles'),
  karuizawa: birches,
  nagasaki: steamStreet,
  tokyo: (b: Yard) => lattice(b, false),
  sendai: festival,
  beppu: (b: Yard) => lattice(b, true),
  shizuoka: (b: Yard) => orchard(b, true),
  yokkaichi: plant,
  chiba: harbour,
  naha: boat,
  kurashiki: canalFront,
  kamakura: beach,
  niigata: wheel,
  omiya: (b: Yard) => clockHouse(b, false),
} satisfies Partial<Record<Place, (b: Yard) => void>>

export function yardAt(place: Place) {
  if (!Object.hasOwn(YARDS, place)) return null
  const b = new Yard()
  YARDS[place as keyof typeof YARDS](b)
  return { pieces: b.kit.pieces, prints: b.prints, coarse: b.prefix || b.kit.pieces.length, summer: b.summer }
}
