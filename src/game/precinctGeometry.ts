import * as THREE from 'three'
import { GeometryBatch, type ArtPieceFx } from './ArtKit.ts'
import { GFX } from './gfxFlags.ts'
import type { Precinct } from './landmarkLayout.ts'

const copper = 0x455158,
  rim = 0x27323b,
  gold = 0xe9b45c,
  stone = 0x87847a
const post = 0xb63821,
  lacquer = 0xe05126,
  wood = 0x693826,
  dark = 0x382323
const snow: ArtPieceFx = { snow: true },
  lamp: ArtPieceFx = { glow: true }
type V = [number, number, number]

/** A hipped roof in four continuous sweeps. The corner rise is strongest
 * at the eaves. Vertical coordinates stay in the kit's unit shading range. */
function roofPanels(ridge: number, fascia: boolean) {
  const pos: number[] = []
  const ring = (w: number, d: number, y: number, lift: number) => {
    const points: V[] = []
    const corners = [
      [-w, -d],
      [w, -d],
      [w, d],
      [-w, d],
    ]
    for (let i = 0; i < 4; i++) {
      const [x, z] = corners[i],
        [u, v] = corners[(i + 1) % 4]
      for (const t of [0, 0.18, 0.5, 0.82]) {
        points.push([x + (u - x) * t, y + lift * (2 * t - 1) ** 4, z + (v - z) * t])
      }
    }
    return points
  }
  const strip = (a: V[], b: V[]) => {
    for (let k = 0; k < a.length; k++) {
      const j = (k + 1) % a.length
      pos.push(...a[k], ...b[k], ...b[j], ...a[k], ...b[j], ...a[j])
    }
  }
  const edge = ring(1, 1, -0.395, 0.205)
  if (fascia) {
    const lip = ring(1, 1, -0.49, 0.205)
    strip(lip, edge)
    strip(ring(0.45, 0.45, -0.45, 0), lip)
  } else {
    const bend = ring(0.56 + 0.44 * ridge, 0.57, -0.17, 0.055)
    strip(edge, bend)
    strip(bend, ring(ridge, 0.02, 0.47, 0))
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  shape.computeVertexNormals()
  return shape
}

const hip = roofPanels(0.58, false)
const spire = roofPanels(0.055, false)
const trim = roofPanels(0, true)
const crown = new THREE.ConeGeometry(0.5, 1, 7)
const bush = new THREE.IcosahedronGeometry(0.5, 0)
const round = new THREE.SphereGeometry(0.5, 8, 5)

/** Draw in the local courtyard, looking towards the back (+Z).
 * The kit fuses the pieces, bakes the shading, and shares the platform's
 * lamp and snow uniforms. Only the index range changes with distance. */
export function precinctGeometry(p: Precinct, frame: THREE.Matrix4) {
  const batch = new GeometryBatch({ finish: 'baked' })
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    fx?: ArtPieceFx,
    angle = 0,
  ) => batch.box(frame, [x, y, z], [w, h, d], colour, angle ? [0, 0, angle] : undefined, fx)
  const pole = (x: number, y: number, z: number, diameter: number, h: number, colour: number, fx?: ArtPieceFx) =>
    batch.cylinder(frame, [x, y, z], [diameter, h, diameter], colour, 8, undefined, fx)
  const solid = (
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    fx?: ArtPieceFx,
  ) => batch.add(geo, frame, new THREE.Vector3(x, y, z), new THREE.Vector3(w, h, d), colour, undefined, fx)

  function roof(x: number, y: number, z: number, w: number, d: number, rise: number, pointed = false) {
    const at = y + 0.42 * rise
    solid(pointed ? spire : hip, x, at, z, w, rise, d, copper, snow)
    solid(trim, x, at, z, w, rise, d, rim)
    box(x, y + 0.91 * rise, z, (pointed ? 0.15 : 1.21) * w, 0.145 * rise, 0.12 * d, rim, snow)
    if (!pointed)
      for (const s of [-1, 1]) {
        box(x + s * w * 0.59, y + rise, z, 0.13 * w, 0.18 * rise, 0.15 * d, copper, snow, s * 0.45)
      }
  }

  function pine(x: number, z: number, h: number, w: number, y = 0) {
    pole(x, y + 0.26 * h - 0.25, z, 0.44, h * 0.54 + 0.6, 0x584536)
    for (let k = 0; k < 3; k++) {
      const span = w * (1 - 0.21 * k)
      solid(crown, x + 0.13 * k, y + h * (0.42 + 0.18 * k), z, span, h * 0.51, span, [0x1e4940, 0x275547, 0x396852][k], snow)
    }
  }

  function light(x: number, y: number, z: number, h: number) {
    box(x, y + 0.1 * h, z, 0.48 * h, 0.2 * h, 0.48 * h, stone)
    box(x, y + 0.4 * h, z, 0.16 * h, 0.48 * h, 0.16 * h, 0x716f65)
    box(x, y + 0.63 * h, z, 0.44 * h, 0.09 * h, 0.44 * h, 0x99978c)
    box(x, y + 0.78 * h, z, 0.29 * h, 0.22 * h, 0.29 * h, 0xffb358, lamp)
    box(x, y + 0.92 * h, z, 0.53 * h, 0.08 * h, 0.53 * h, 0x495551, snow)
    solid(crown, x, y + 1.02 * h, z, 0.55 * h, 0.2 * h, 0.55 * h, 0x616d66, snow)
  }

  function azaleas(x: number, y: number, z: number, scale: number) {
    for (let k = 0; k < 5; k++) {
      const offset = (k - 2) * 0.74 * scale
      const span = (k === 2 ? 2.45 : k % 2 ? 1.98 : 1.75) * scale
      solid(
        bush,
        x + offset,
        y + 0.13 * span,
        z + Math.sin(k * 4) * scale * 0.38,
        span,
        0.63 * span,
        0.84 * span,
        [0x335439, 0x597038, 0x375837, 0x637b3e, 0x304934][k],
        snow,
      )
    }
  }

  // Stone steps have overlapping foundations so a view from either side
  // sees risers as well as treads.
  function stairs(y: number, z: number, w: number, h: number, d: number, steps: number) {
    for (let i = 0; i < steps; i++) {
      const high = h * (1 - i / steps)
      box(0, y + high / 2 - 0.24, z - ((i + 0.5) * d) / steps, w, high + 0.48, d / steps, i % 2 ? 0x9d9584 : 0xaca28f, snow)
    }
  }

  function gate(z: number, base: number, h: number, fine: boolean) {
    const bar = (x: number, y: number, w: number, dy: number, d: number, c: number, tilt = 0) =>
      box(x * h, base + y * h, z, w * h, dy * h, d * h, c, undefined, tilt)
    if (!fine) {
      for (const s of [-1, 1]) {
        bar(s * 0.416, 0.45, 0.096, 0.93, 0.108, lacquer, s * 0.045)
        bar(s * 0.432, 0.094, 0.113, 0.21, 0.122, rim, s * 0.045)
        bar(s * 0.64, 1, 0.21, 0.069, 0.15, 0x262525, s * 0.26)
      }
      bar(0, 0.962, 1.14, 0.074, 0.15, 0x29272b)
      bar(0, 0.894, 1.15, 0.079, 0.12, post)
      bar(0, 0.694, 1.1, 0.062, 0.083, lacquer)
    } else {
      bar(0, 0.793, 0.129, 0.215, 0.12, gold)
      bar(0, 0.793, 0.113, 0.2, 0.127, dark)
      // The first plaque hides the tiny gold lettering on the five behind it.
      if (!GFX.places || p.name !== 'gates' || z < -9)
        for (const t of [0.75, 0.8, 0.85]) box(0, base + t * h, z - 0.064 * h, 0.03 * h, 0.027 * h, 0.013 * h, gold)
      for (const s of [-1, 1]) {
        bar(s * 0.436, 0.029, 0.151, 0.059, 0.155, stone)
        bar(s * 0.4, 0.858, 0.139, 0.047, 0.145, 0x442622)
        bar(s * 0.617, 0.935, 0.124, 0.053, 0.125, post, s * 0.23)
      }
    }
  }

  // Buddhist halls use timber or cinnabar posts and paper screens.
  // The tiered tower has open balconies under each projecting eave.
  function hall(z: number, y: number, w: number, d: number, h: number, fine: boolean, tower = false) {
    const accent = tower ? lacquer : p.name === 'hall' ? 0x843d2d : post
    if (!fine) {
      box(0, y, z, w * 1.23, 0.44, d * 1.28, wood)
      box(0, y + h * 0.45, z, w, h * 0.9, d, 0x5b3025)
      box(0, y + h * 0.52, z, w + 0.05, 0.51 * h, d + 0.05, tower ? 0xffcb75 : 0xf6ce88, lamp)
      box(0, y + h * 0.84, z, w * 1.14, 0.14 * h, d * 1.16, accent)
      box(0, y + h * 0.97, z, w * 1.23, 0.15 * h, d * 1.29, dark)
      for (const side of [-1, 1]) {
        for (const x of [-0.5, -0.17, 0.17, 0.5])
          box(x * w, y + h * 0.49, z + side * d * 0.515, 0.052 * w, h, 0.056 * w, accent)
        box(side * w * 0.513, y + h * 0.49, z, 0.05 * w, h, 0.06 * w, accent)
      }
      roof(0, y + h, z, w * 0.81, d * 0.91, h * (tower ? 0.8 : 0.83), tower)
      return
    }
    for (const s of [-1, 1]) {
      for (const x of [-0.5, -0.17, 0.17, 0.5]) {
        box(x * w, y + h * 0.895, z + s * d * 0.55, 0.125 * w, 0.092 * h, 0.14 * w, accent)
        box(x * w, y + h * 0.842, z + s * d * 0.56, 0.08 * w, 0.035 * h, 0.11 * w, gold)
      }
      for (const t of [-0.365, 0, 0.365]) {
        for (const k of [-1, 1])
          box((t + k * 0.05) * w, y + 0.51 * h, z + s * (d * 0.5 + 0.047), 0.079, h * 0.56, 0.09, dark)
      }
      box(0, y + h * 0.498, z + s * (d * 0.5 + 0.05), w, 0.11, 0.08, wood)
      if (!tower && s < 0) {
        for (const k of [-1, 1]) box(k * 0.462 * w, y + 0.89, z + s * 0.618 * d, w * 0.323, 0.134, 0.14, accent)
      } else box(0, y + 0.89, z + s * 0.618 * d, w * 1.25, 0.134, 0.14, accent)
      box(s * 0.599 * w, y + 0.89, z, 0.14, 0.134, d * 1.24, accent)
      for (const x of [-0.59, -0.3, 0, 0.3, 0.59]) {
        if (x === 0 && s < 0 && !tower) continue
        box(x * w, y + 0.56, z + s * 0.618 * d, 0.105, 0.95, 0.105, post)
      }
    }
  }

  function sanctuary(z: number, y: number, fine: boolean) {
    hall(z, y, 5, 3.8, 3.4, fine)
    if (!fine) return
    // An offering box, braided bell pull and three folded white streamers.
    box(0, y + 0.5, z - 2.59, 2, 0.85, 0.85, wood)
    box(0, y + 0.96, z - 2.59, 2.14, 0.14, 0.95, gold)
    pole(0, y + 1.93, z - 2.45, 0.11, 1.83, 0xc79959)
    for (const s of [-1, 1]) box(s * 0.98, y + 2.56, z - 2.45, 2, 0.113, 0.14, 0xc79959, undefined, s * 0.15)
    for (const x of [-1.4, -0.54, 0.78, 1.5]) box(x, y + 2.31, z - 2.5, 0.19, 0.55, 0.09, 0xffead1, undefined, 0.31)
  }

  function build(fine: boolean) {
    if (p.name === 'hall') {
      if (!fine) {
        box(0, 0.02, 0, 18, 1.52, 18, 0x756d5e)
        box(0, 0.85, 0, 18.16, 0.22, 18.16, 0x958e77, snow)
        box(0, 1.26, 1, 14.7, 0.67, 10, stone)
        stairs(0, -8.96, 5.4, 0.98, 2.6, 6)
        stairs(0.96, -3.96, 4.7, 0.78, 2, 4)
        pine(-7, 6, 14, 4.7, 0.96)
        pine(7, 6.6, 16, 5.5, 0.96)
        pine(7.7, -2.8, 9, 3.3, 0.96)
        pine(-7.9, 1.8, 11, 3.8, 0.96)
        for (const s of [-1, 1]) azaleas(s * 6.02, 0.16, -9.27, 1.1)
      } else {
        for (const s of [-1, 1]) light(s * 3.6, 0.96, -7.7, 2.35)
        // The small open wall altar is recessed in the front bay.
        box(0, 4.15, -3.14, 3.54, 4.82, 0.38, 0x33231f)
        box(0, 2.25, -3.48, 2.54, 0.72, 1.18, 0xa43e21)
        // A seated figure, with the gilded halo behind the head. Light only
        // the candlesticks: a luminous head reads as a third lantern at dusk.
        solid(round, 0, 4.65, -3.39, 2.4, 2.4, 0.15, 0xc58a38)
        pole(0, 2.85, -3.65, 2.06, 0.46, 0x925723)
        solid(round, 0, 3.31, -3.7, 2.08, 0.72, 1.12, 0xe3aa54)
        solid(round, 0, 4.03, -3.66, 1.28, 1.85, 0.94, 0xdea34a)
        solid(round, 0, 5.03, -3.78, 0.86, 0.98, 0.79, 0xffc973)
        solid(round, 0, 5.32, -3.71, 0.89, 0.73, 0.92, 0x784520)
        solid(round, 0, 5.68, -3.68, 0.43, 0.38, 0.43, 0xbb803b)
        solid(round, 0, 3.71, -4.08, 0.86, 0.28, 0.46, 0xffcc79)
        for (const s of [-1, 1]) {
          solid(round, 0.56 * s, 4.04, -3.75, 0.41, 1.16, 0.65, 0xb5772e)
          box(s * 0.174, 5.02, -4.154, 0.128, 0.045, 0.04, 0x61351a)
          pole(1.38 * s, 3.27, -3.6, 0.13, 1.38, gold)
          solid(round, 1.38 * s, 4.03, -3.6, 0.19, 0.36, 0.19, 0xffd671, lamp)
          pole(4.35 * s, 5.18, -3.65, 0.85, 1.34, 0xff9949, lamp)
          for (const y of [4.5, 5.88]) pole(4.35 * s, y, -3.65, 0.67, 0.13, dark)
        }
        for (const s of [-1, 1]) azaleas(s * 6.16, 0.96, -5.64, 0.82)
      }
      hall(1, 1.74, 11.8, 7.85, 5.45, fine)
    } else if (p.name === 'pagoda') {
      if (!fine) {
        // This terrace is on the steep, falling side of the Kiyomizu hill.
        // Piles go down through the embankment, including at the far corner.
        box(0, 0.13, 0, 14.2, 1.05, 14.2, 0x6a4834)
        for (const x of [-6, -2, 2, 6]) for (const z of [-6, -2, 2, 6]) box(x, -10.25, z, 0.58, 20.7, 0.58, wood)
        box(0, 1.12, 0, 10.6, 1.05, 10.6, stone)
        stairs(0.68, -5.27, 4.1, 1.02, 1.86, 5)
        pole(0, 20.92, 0, 0.27, 5.75, 0x896936)
        solid(round, 0, 23.72, 0, 0.63, 0.94, 0.63, gold)
      } else {
        for (let k = 0; k < 8; k++) pole(0, 19.74 + k * 0.36, 0, 1.49 - 0.107 * k, 0.145, gold)
        for (const s of [-1, 1]) light(s * 5.96, 0.68, -5.81, 2.1)
        for (const y of [-3.1, -6.5, -9.9])
          for (const s of [-1, 1]) {
            box(0, y, s * 6, 13, 0.4, 0.46, dark)
            box(s * 6, y, 0, 0.46, 0.4, 13, dark)
          }
      }
      for (let i = 0; i < 3; i++) hall(0, 1.79 + i * 5.71, 8.35 - i * 0.86, 7.71 - i * 0.77, 4.2 - i * 0.31, fine, true)
    } else if (p.name === 'gates') {
      if (!fine) {
        stairs(0.02, 5.3, 6.48, 3.35, 17, 17)
        box(0, 1.3, 8.95, 7.26, 4.1, 7.5, stone)
        pine(-2.87, 10.6, 9, 2.61, 3.36)
        pine(2.94, 10.9, 10, 3.06, 3.36)
      }
      for (let i = 0; i < 6; i++) gate(-10 + i * 2.52, 0.38 + i * 0.49, 7.44 - i * 0.28, fine)
      if (fine)
        for (const s of [-1, 1]) {
          light(s * 3.08, 0.22, -11.27, 2.33)
          if (GFX.places) {
            // Inari's seated stone messengers, wearing red bibs.
            const x = s * 2.1
            box(x, 0.48, -12.14, 1, 0.68, 1.24, stone, snow)
            box(x, 1.27, -12.14, 0.54, 1, 0.62, 0xb4afa0)
            box(x, 1.49, -12.44, 0.52, 0.46, 0.1, lacquer)
            box(x, 1.95, -12.26, 0.68, 0.54, 0.64, 0xbab5a8, snow)
            box(x, 1.86, -12.63, 0.37, 0.22, 0.35, 0xaaa79c)
            for (const ear of [-1, 1]) solid(crown, x + ear * 0.23, 2.31, -12.29, 0.28, 0.44, 0.31, stone)
            box(x + s * 0.37, 1.19, -11.93, 0.24, 0.89, 0.38, stone, undefined, -s * 0.5)
          }
          azaleas(s * 3.79, 0, -6.14, 0.86)
          for (let i = 0; i < 3; i++) {
            const x = s * 2.34,
              z = -10 + 5.04 * i
            const y = 0.38 + 0.98 * i + 0.663 * (7.44 - i * 0.56) - 0.78
            box(x, y + 0.61, z, 0.064, 0.39, 0.064, dark)
            pole(x, y, z, 0.51, 0.84, 0xffac51, lamp)
            for (const k of [-1, 1]) box(x, y + k * 0.44, z, 0.42, 0.09, 0.42, dark)
          }
        }
      sanctuary(8.65, 3.54, fine)
    } else {
      if (!fine) {
        box(0, 0.28, 0, 13, 1.93, 16, 0x716c5f)
        box(0, 1.28, 0, 13.3, 0.2, 16.3, 0x959582, snow)
        stairs(0, -8.1, 4, 1.39, 3.6, 7)
        for (const s of [-1, 1]) pine(s * 5.12, 5, 10 + s * 2, 3.86, 1.38)
        pine(4.86, -1.3, 7, 3.09, 1.38)
        for (const s of [-1, 1]) azaleas(s * 4.74, 0.34, -8.33, 1.06)
      }
      gate(-5.4, 1.38, 7.51, fine)
      sanctuary(3.34, 1.55, fine)
      if (fine) for (const s of [-1, 1]) light(s * 3.55, 1.38, -2.66, 2.02)
    }
  }
  build(false)
  const coarse = batch.bakedIndexCount
  build(true)
  return { geometry: batch.finish()!, coarse }
}
