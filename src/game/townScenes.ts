import type { Yard } from './placeArt.ts'
import type { StationDef } from '../data/stations.ts'

// Small local landmarks across from the platform. Coordinates are relative
// to the same reserved parcel used by the scenery clearance pass.
// The silhouette is batched first, then the close details, in one draw.
const wood = 0x613b29, roof = 0x283c48, warm = 0xffc46a, white = 0xf6edd9, red = 0xb83a26
const granite = 0x716c62, ochre = 0xe9bb76, green = 0x427044

function porch(b: Yard, w: number, z: number, ink = wood) {
  b.block(0, .35, z, w, .75, 6, granite)
  b.block(0, 3, z, w, 4.7, 5, ink)
  b.gable(0, 5.3, z, w + 1.4, 2, 6.4)
  for (const x of [-.35, 0, .35])
    b.block(x * w, 3.1, z - 2.54, w * .23, 2.6, .16, warm, 0, true)
}

function tub(b: Yard, z: number) {
  b.taper(0, .72, z, 9.2, 1.5, 6, 1.08, wood)
  b.taper(0, 1.47, z, 8.6, .11, 5.5, 1, 0x86c7c0)
  for (const y of [.29, 1.13]) b.taper(0, y, z, 9.3 + .8 * y, .15, 6.3 + .4 * y, 1, granite)
  b.post(-6, z, 3.2)
}

function palm(b: Yard, x: number, z: number, h: number) {
  b.rod(x, h / 2, z, .65, h, 0x8c6343)
  for (let i = 0; i < 7; i++) {
    const a = i * 2 * Math.PI / 7
    const u = Math.cos(a), v = Math.sin(a)
    const y = h + .45 + (i % 3) * .5
    b.truss(x, h, z, x + u * 2, y, z + v * 2, .53, green)
    b.truss(x + u * 2, y, z + v * 2, x + u * 3.85, y - 1.9, z + v * 3.85, .72, i % 2 ? 0x6a913b : green)
  }
}

function sail(b: Yard) {
  b.canal(16, 15, 0)
  b.taper(0, 1, 0, 10, 1.55, 4.5, 1.3, 0xebdfc4)
  b.rod(-.5, 6, 0, .25, 10, wood)
  b.beam(-.5, 10.4, 4.8, 2.6, 0, .19, wood)
  for (let i = 0; i < 9; i++) {
    const w = .58 * (9 - i)
    b.block(-.4 + w / 2, 3 + .84 * i, 0, w, .86, .21, i === 2 ? red : white)
  }
  b.block(-1.6, 10.6, 0, 2.2, 1, .2, red)
}

export const TOWN_SCENES = {
  mito(b) {
    // Red and white plum trees growing around a garden lantern.
    b.post(0, -4, 3.7)
    for (const side of [-1, 1]) {
      const x = side * 4.4
      b.rod(x, 2.1, 0, .72, 4.3, wood)
      for (let i = 0; i < 4; i++) {
        const u = x + (i - 1.5) * 1.5, y = 5 + i % 3, z = (i % 2) * 2.4 - 1.2
        b.truss(x, 2, 0, u, y, z, .32, wood)
        b.taper(u, y + .3, z, 4.5, 2.6, 4.8, .68, side === 1 ? 0xc9516d : 0xf7dac9)
      }
    }
  },
  utsunomiya(b) {
    for (let i = -4; i <= 4; i++) {
      const h = 2.2 + 5.6 * Math.cos(i * .6) ** 2
      b.rod(i * 1.53, h / 2, Math.abs(i), 1.06, h, 0x556e32)
      b.rod(i * 1.53, h - .6, Math.abs(i), 1.12, .8, warm, true)
    }
    b.trim()
    for (let i = -4; i <= 4; i++) b.lantern(i * 1.53, 1.25, Math.abs(i) - .61, .8)
  },
  kusatsu(b) {
    tub(b, -3)
    b.gable(0, 6, -3, 14, 2.7, 8)
    for (const x of [-6.4, 6.4]) for (const z of [-6.4, .4]) b.rod(x, 3, z, .54, 6.2, wood)
    b.trim()
    for (const x of [-4, -2, 2, 4]) b.beam(x, 1.5, x + .8, 4.4, -3, .32, ochre)
  },
  aizu(b) {
    // A red akabeko at the toy maker's. The bobbing head of the
    // traditional toy sits forward of a broad, spotted body.
    b.block(0, .68, 0, 14, 1.4, 6, granite)
    for (const x of [-3.6, 1.6]) for (const z of [-1.4, 1.4]) b.block(x, 2.45, z, 1.25, 2.2, 1.3, red)
    b.block(-1, 5, 0, 8.6, 4, 4.6, red)
    b.block(4.1, 4.8, 0, 3.8, 3.2, 4.2, red, -.12)
    b.block(5.5, 4, 0, 2.65, 1.6, 4.25, 0xe9bd99)
    b.trim()
    for (const s of [-1, 1]) {
      b.block(-1.7, 5.6, s * 2.32, 3, 1.65, .12, roof)
      b.block(4.75, 5.36, s * 2.15, .95, .88, .21, white)
      b.block(4.9, 5.35, s * 2.27, .45, .54, .12, roof)
      b.beam(3.2, 6, 2.45, 7.5, s * 1.4, .8, roof)
    }
  },
  'ginzan-onsen'(b) {
    tub(b, 0)
    b.pine(-5, 5, 10)
    b.pine(5, 6, 13)
    b.post(6, -2, 5.2)
    b.trim()
    for (const x of [-4, -2, 0, 2, 4]) b.block(x, .35, -4, 1.9, .68, 1.2, 0xb79669)
  },
  morioka(b) {
    // Cast-iron wind bells, each with a paper strip.
    for (const x of [-7, 7]) b.rod(x, 5.1, 0, .5, 10.2, wood)
    b.block(0, 10.25, 0, 15.4, .62, 1, wood)
    for (let i = -1; i <= 1; i++) {
      const x = i * 4.45, y = i ? 6.3 : 7.7
      b.rod(x, 8.5, 0, .12, 3, wood)
      b.taper(x, y, 0, 3.95, 2.4, 3.95, .41, 0x27645f)
      b.rod(x, y - 1.25, 0, 4.1, .25, ochre)
      b.block(x, y - 2.72, 0, .85, 2.85, .2, i ? white : red, .14)
    }
  },
  akita(b) {
    // Tiered lanterns of the Kanto festival.
    b.rod(0, 8, 0, .33, 16, wood)
    for (let row = 0; row < 6; row++) {
      const y = 14.8 - row * 1.76
      b.block(0, y + .76, 0, 3 + row * 1.55, .14, .14, wood)
      for (let j = 0; j < 2 + row; j++) b.rod((j - .5 * (1 + row)) * 1.6, y, 0, 1.28, 1.37, warm, true)
    }
    b.trim()
    b.post(5.4, -3, 3.5)
    b.post(-5.4, -3, 3.5)
  },
  fukui(b) {
    // The dinosaur sculpture above a little stone podium.
    b.block(0, .56, 0, 16, 1.15, 5, granite)
    const jade = 0x428078
    for (const x of [-2, 1]) b.beam(x, 1, x + .8, 4.2, 0, 1.15, jade)
    b.beam(-7.3, 2, -2, 5, 0, 1.24, jade)
    b.block(-.55, 5.18, 0, 7, 3, 3.1, jade, .23)
    b.beam(2, 5.6, 3.71, 8.8, 0, 2, jade)
    b.block(5, 9.3, 0, 4.8, 2.1, 2.8, jade)
    b.block(5, 8, 0, 3.4, .45, 1.9, jade, -.2)
    b.trim()
    for (const s of [-1, 1]) b.block(4.4, 9.66, s * 1.44, .53, .58, .12, warm, 0, true)
    for (let i = 0; i < 5; i++) b.taper(i - 3.5, 6.5 + .24 * i, 0, 1.3, 1.45, 1.7, .05, ochre)
  },
  kofu(b) {
    for (const x of [-6, 6]) for (const z of [-4, 4]) b.rod(x, 2.85, z, .37, 5.7, wood)
    b.block(0, 5.68, 0, 14, .98, 10, green)
    for (let i = -2; i <= 2; i++) {
      b.block(i * 2.97, 5.06, 0, .29, .45, 11, wood)
      b.taper(i * 2.73, 4.04, -4, .65, 1.93, .69, 2.5, 0x673f7c)
    }
    b.trim()
    for (const x of [-4, -1, 2]) b.block(x, .7, -6, 2.6, 1.4, 2.1, ochre)
  },
  otsu: sail,
  tottori(b) {
    for (let i = 0; i < 4; i++) {
      const h = [4, 6.7, 5, 2.4][i]
      b.taper((i - 1.5) * 3.9, h / 2, 0, 6, h, 14, .42, [0xd6a763, 0xe6bc7e, 0xf2ce8b, 0xe4b970][i])
    }
    b.trim()
    b.post(-5, -7, 4)
    b.post(5, -7, 4)
  },
  takamatsu(b) {
    porch(b, 12, 0)
    b.print('udon', 0, 5.6, -3.4, 6, 1.8)
    for (const x of [-4, 4]) b.lantern(x, 3, -3.5, 1.9)
    b.trim()
    for (let i = -2; i <= 2; i++) b.block(i * 1.3, 3.6, -3.4, 1.21, 1.35, .15, 0x244d57)
    b.block(0, .35, -5, 8, .68, 1.25, red)
  },
  naruto(b) {
    b.canal(17, 15, 0)
    b.block(0, 5.3, 0, 18, .64, 3.25, 0x819694)
    for (const x of [-5, 5]) {
      b.block(x, 5.5, 0, 1.28, 11, 1.5, white)
      for (const d of [-1, 1]) b.beam(x, 10.5, x + d * 4, 5.5, 0, .2, red)
    }
    b.trim()
    for (let i = 0; i < 18; i++) {
      const a = i * .63, r = 3.5 - i * .15
      b.block(r * Math.cos(a), .19, -4 + r * Math.sin(a), .7, .09, .3, white)
    }
  },
  matsuyama(b) {
    porch(b, 15, 0)
    b.block(0, 8.1, 0, 5.3, 4.4, 4.6, white)
    b.block(0, 10.5, 0, 6.9, .61, 6, roof)
    b.gable(0, 10.76, 0, 6.7, 1.73, 5.8)
    b.print('bath', 0, 8.8, -2.52, 4, 1.5)
    b.trim()
    for (let i = -3; i <= 3; i++) b.lantern(2 * i, 4.3, -3.21, 1.1)
  },
  kumamoto(b) {
    b.taper(0, 2, 0, 15.2, 4, 12.5, .76, granite)
    for (let i = 0; i < 3; i++) {
      const w = 11.6 - i * 2.5, y = 5.6 + i * 3.1
      b.block(0, y, 0, w, 3.3, w * .71, roof)
      b.block(0, y + 1.3, 0, w + 2.2, .46, w * .71 + 2, white)
      b.gable(0, y + 1.6, 0, w + 2.5, 1.85, w * .71 + 2.2)
    }
    b.trim()
    for (let i = 0; i < 3; i++) for (const x of [-1,0,1])
      b.block(x * (3.4 - i * .74), 5.57 + i * 3.1, -4.13 + i * .8875, 1.1, 1.4, .14, warm, 0, true)
  },
  miyazaki(b) {
    palm(b, -4.5, 1, 10)
    palm(b, 4.3, 3, 13)
    b.trim()
    b.post(0, -3, 4)
    for (const x of [-3, 3]) b.block(x, .46, -3, 4.8, .9, 1.2, wood)
  },
  kagoshima(b) {
    // A view of Sakurajima framed in a miniature harbour garden.
    b.canal(17, 14, 0)
    b.taper(0, 2.25, 1, 17.5, 4.3, 12, .55, green)
    b.taper(0, 6.32, 1, 10, 4.2, 7, .37, 0x715658)
    b.trim()
    b.post(-6, -6, 5.3)
    b.post(6, -6, 5.3)
  },
} satisfies Partial<Record<StationDef['placeId'], (yard: Yard) => void>>
