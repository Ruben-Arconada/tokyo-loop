import * as THREE from 'three'
import { drawTraveller } from './travellerArt'
import type { SikaShape } from './deerShape'

/** One 256² cutout sheet. The keeper is drawn by the same hand as our
 * travellers. Its sleeve and biscuit pivot as one little card at the elbow. */
export function senbeiSheet() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  const rect = (x: number, y: number, w: number, h: number, ink: string) => {
    c.fillStyle = ink
    c.fillRect(x, y, w, h)
  }
  const dot = (x: number, y: number, r: number, ink: string) => {
    c.fillStyle = ink
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const cream = '#fff4d8',
    rouge = '#c03a29',
    gold = '#f9c066'
  rect(166, 165, 90, 91, 'white')
  rect(4, 4, 248, 52, rouge)
  rect(4, 5, 248, 2, gold)
  rect(4, 50, 248, 2, gold)
  c.fillStyle = cream
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '900 41px "Hiragino Kaku Gothic ProN", sans-serif'
  c.fillText('鹿せんべい', 128, 30, 218)
  c.save()
  c.translate(-6, 52)
  drawTraveller(c, 12, 0, false)
  c.restore()
  // A small shop crest, repeated on the vendor’s indigo apron.
  const indigo = '#293c52'
  rect(184, 71, 68, 72, indigo)
  dot(218, 105, 24, cream)
  c.fillStyle = indigo
  c.font = '900 38px "Hiragino Kaku Gothic ProN", sans-serif'
  c.fillText('鹿', 218, 106, 38)
  // Apron, rolled hachimaki and crop at the elbow of the arm that moves.
  rect(48, 111, 3, 17, cream)
  rect(65, 111, 3, 17, cream)
  rect(45, 122, 26, 38, indigo)
  dot(58, 135, 8, cream)
  dot(58, 135, 5, rouge)
  rect(48, 87, 20, 3, cream)
  c.clearRect(17, 135, 25, 54)
  c.clearRect(0, 164, 108, 92)
  // Folded sleeve, palm, toasted rice cracker, fingers pinching the edge.
  const skin = '#f8c393'
  for (let i = 0; i < 18; i++) dot(167 - i, 136 - i * 0.73, 8 - i * 0.11, '#437268')
  for (let i = 0; i < 9; i++) dot(151 - i, 123 - i * 0.85, 5.5, cream)
  dot(142, 112, 8, skin)
  dot(134, 100, 16, '#a65026')
  dot(134, 99, 15, gold)
  for (const [x, y] of [
    [124, 99],
    [128, 93],
    [134, 101],
    [130, 106],
    [139, 94],
    [142, 103],
  ])
    dot(x, y, 1.8, '#ce7634')
  dot(143, 108, 5, skin)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

/** A grassy rise behind the railway fence. The furthest edge lies inside
 * Nara's pedestrian exclusion, so no rerouting of the street crowd. */
export function senbeiStand(m: SikaShape) {
  m.bone = 9
  m.snow = true
  m.loft(true, 20, 0x809747, [
    [0, -0.18, 0, 3.16, 1.81],
    [0, 0.12, 0, 3.15, 1.78],
    [0, 0.45, 0, 3.06, 1.55],
    [0, 0.61, 0, 2.97, 1.42],
  ])
  m.snow = false
  for (const x of [-0.69, 0.69]) m.box([x, 1.98, -0.84], [0.085, 2.88, 0.085], 0x713b27)
  m.box([0, 1.13, -0.65], [1.48, 1.05, 0.78], 0x894327)
  m.box([0, 1.618, -0.65], [1.61, 0.12, 0.95], 0xe9ac68)
  m.snow = true
  m.box([0, 3.456, -0.72], [2.04, 0.132, 1.35], 0x542e2b)
  m.snow = false
  m.box([0, 3.204, -0.122], [1.89, 0.43, 0.037], 0xc03a29)
  m.panel([-0.94, 2.99, -0.1], 1.88, 0.425, 5, 5, 246, 50)
  m.panel([-0.55, 1.52, -0.65], 1.3, 1.46, 6, 63, 104, 101)
  for (const x of [-0.48, 0.41]) {
    for (let j = 0; j < 4; j++)
      m.loft(true, 9, j % 2 ? 0xefaa47 : 0xffd989, [
        [x, 1.685 + j * 0.053, -0.398, 0.162, 0.162],
        [x, 1.736 + j * 0.053, -0.398, 0.162, 0.162],
      ])
  }
  m.detail(true)
  for (let i = -4; i <= 4; i++) m.box([i * 0.16, 1.088, -0.244], [0.144, 0.816, 0.041], i % 2 ? 0x9b5431 : 0xaa5b36)
  m.box([0, 1.085, -0.196], [0.62, 0.655, 0.058], 0x324359)
  m.box([0, 1.384, -0.16], [0.58, 0.018, 0.02], 0xffe6bf)
  m.box([0, 0.792, -0.16], [0.58, 0.018, 0.02], 0xffe6bf)
  m.panel([-0.276, 0.825, -0.16], 0.552, 0.525, 185, 72, 66, 70)
  // Mossy stones, wild daisies. Keep the centre open for the hooves.
  for (let i = 0; i < 14; i++) {
    const a = i * 0.45 + 0.19,
      x = 2.84 * Math.cos(a),
      z = 1.38 * Math.sin(a)
    const r = 0.18 + 0.115 * Math.sin(2.56 * i)
    m.facet([x, 0.464, z], [r + 0.04, 0.13, r], i % 3 ? 0x817767 : 0x958675, 6)
    if (i % 2 === 0) continue
    for (let j = 0; j < 3; j++) {
      const dx = x * 0.92 + 0.095 * j,
        dy = 0.63 + j * 0.036,
        dz = z * 0.94
      m.facet([dx, dy, dz], [0.117, 0.18, 0.09], j % 2 ? 0xa9be54 : 0x618940, 5)
      m.facet([dx, dy + 0.157, dz], [0.066, 0.054, 0.072], j % 2 ? 0xffdb53 : 0xfff9df, 5)
    }
  }
  m.detail(false)
  park(m)
  m.bone = 8
  m.panel([-0.795, 1.8, -0.53], 0.825, 1.04, 109, 66, 73, 90)
}

// A pruned black pine, with a leaning trunk and asymmetrical shelves of
// needles. The low shrubs are behind the animals, not on the walking lane.
function park(m: SikaShape) {
  const bark = 0x5d4533
  m.loft(true, 7, bark, [
    [3.87, -0.19, -0.28, 0.35, 0.32],
    [3.91, 0.73, -0.28, 0.24, 0.21],
    [4.12, 1.66, -0.3, 0.197, 0.18],
    [3.77, 2.7, -0.43, 0.166, 0.14],
    [3.6, 3.53, -0.52, 0.13, 0.115],
    [3.75, 4.23, -0.52, 0.091, 0.102],
    [3.49, 5.23, -0.52, 0.069, 0.078],
  ])
  for (const [x, y, from, start] of [
    [4.12, 1.66, 5.35, 2.62],
    [3.78, 2.62, 2.38, 3.4],
    [3.63, 3.58, 4.81, 4.14],
    [3.74, 4.17, 2.81, 4.58],
  ]) {
    m.loft(true, 5, bark, [
      [x, y, -0.44, 0.168, 0.13],
      [(x + from) * 0.5, (y + start) * 0.5 + 0.15, -0.54, 0.102, 0.083],
      [from, start, -0.64, 0.054, 0.06],
    ])
  }
  m.snow = true
  for (const [x, y, z, w, h, d, c] of [
    [5.36, 2.63, -0.61, 1.5, 0.51, 0.91, 0x366348],
    [5.91, 2.86, -0.45, 0.83, 0.47, 0.72, 0x537a45],
    [2.4, 3.44, -0.61, 1.5, 0.48, 0.87, 0x34604a],
    [2.67, 3.64, -0.52, 1.03, 0.54, 0.79, 0x527943],
    [4.8, 4.17, -0.6, 1.51, 0.59, 0.95, 0x3c6b47],
    [4.94, 4.39, -0.56, 0.87, 0.49, 0.8, 0x648845],
    [2.64, 4.61, -0.58, 1.27, 0.52, 0.79, 0x406d4a],
    [3.47, 5.1, -0.58, 1.4, 0.61, 0.8, 0x598749],
    [3.6, 5.43, -0.54, 0.75, 0.44, 0.74, 0x759849],
    [3.5, 0.44, -0.21, 0.86, 0.75, 0.89, 0x557638],
    [4.68, 0.56, 0.16, 1.22, 0.96, 1.01, 0x789040],
    [5.57, 0.32, 0.38, 0.69, 0.56, 0.67, 0x4c6a37],
    [2.5, 0.53, -1.03, 0.83, 0.95, 0.62, 0x789737],
    [-1.87, 0.55, -1.03, 0.98, 0.84, 0.54, 0x568040],
    [-1.28, 0.5, -1.18, 0.78, 0.62, 0.47, 0x85a542],
  ]) {
    m.loft(true, 7, c, [
      [x, y - h * 0.74, z, w * 0.51, d * 0.54],
      [x, y, z, w, d],
      [x + 0.07, y + h * 0.68, z, w * 0.68, d * 0.7],
      [x + 0.09, y + h, z, w * 0.25, d * 0.26],
    ])
  }
  m.snow = false
  for (const [x, y, z, w, h, d] of [
    [3.5, 0.32, 0.71, 0.64, 0.65, 0.62],
    [4.21, 0.15, 0.93, 0.53, 0.45, 0.5],
    [5.13, 0.14, 1.01, 0.71, 0.36, 0.48],
  ]) {
    m.loft(true, 6, 0x837d68, [
      [x, -0.15, z, w, d],
      [x + 0.08, y, z, 0.94 * w, d],
      [x + 0.12, h, z, 0.56 * w, 0.62 * d],
    ])
  }
}
