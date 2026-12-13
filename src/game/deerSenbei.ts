import * as THREE from 'three'
import { drawTraveller } from './travellerArt'
import type { SikaShape } from './deerShape'
import { TRAVELLER_SHEET } from './travellerPoses'

// Same design pixel as the 128 × 192 standing travellers. The painted row
// starts 52px down the sheet, with its feet behind the wooden counter.
export const SOD = 0.28
const pixel = 1.72 / 192
const feet = 52 + TRAVELLER_SHEET.feet
const handX = (35 - 58) * pixel
const handY = SOD + (feet - 136) * pixel
export const ELBOW = [handX, handY] as const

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
    rouge = '#a34531',
    gold = '#dfae69'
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
  dot(134, 100, 12, '#a65026')
  dot(134, 99, 11, gold)
  for (const [x, y] of [
    [127, 99],
    [128, 93],
    [134, 101],
    [130, 106],
    [139, 94],
    [142, 103],
  ])
    dot(x, y, 1.8, '#ce7634')
  dot(142, 106, 5, skin)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

/** A grassy rise behind the railway fence. The furthest edge lies inside
 * Nara's pedestrian exclusion, so no rerouting of the street crowd. */
export function senbeiStand(m: SikaShape) {
  m.bone = 9
  m.snow = true
  m.loft(true, 20, 0x6a824f, [
    [0, -0.18, 0, 3.14, 1.81],
    [0, 0.04, 0, 2.96, 1.68],
    [0, 0.166, 0, 2.55, 1.42],
    [0, SOD, 0, 2.27, 1.2],
  ])
  m.snow = false
  const y = SOD
  m.snow = true
  m.contact(0, y + 0.006, -0.42, 0.84, 0.559, 0x39452d, 10)
  m.snow = false
  m.spill = 0.32
  for (const x of [-0.545, 0.545]) m.box([x, y + 0.959, -0.64], [0.071, 1.94, 0.075], 0x68442d)
  m.box([0, y + 0.327, -0.417], [1.146, 0.669, 0.557], 0x72442f)
  // Indigo back cloth keeps the shopkeeper clear of the walkers behind her.
  m.box([0, y + 1.251, -0.683], [1.098, 1.326, 0.048], 0x2d3f4a)
  m.spill = 0.53
  m.box([0, y + 0.665, -0.417], [1.258, 0.085, 0.67], 0xbf905d)
  m.snow = true
  m.spill = 0.03
  m.box([0, y + 1.958, -0.481], [1.63, 0.092, 1.025], 0x472d28)
  m.snow = false
  m.spill = 0.65
  m.box([0, y + 1.778, -0.066], [1.478, 0.328, 0.04], 0x953b29)
  m.panel([-0.734, y + 1.622, -0.041], 1.468, 0.307, 5, 5, 246, 50)
  m.spill = 1
  m.panel([-52 * pixel, y + (feet - 164) * pixel, -0.448], 104 * pixel, 101 * pixel, 6, 63, 104, 101)
  m.spill = 0.69
  for (const x of [-0.369, 0.343]) {
    for (let j = 0; j < 4; j++)
      m.loft(true, 8, j % 2 ? 0xb67e3e : 0xdea95d, [
        [x, y + 0.708 + j * 0.029, -0.242, 0.105, 0.105],
        [x, y + 0.737 + j * 0.029, -0.242, 0.105, 0.105],
      ])
  }
  m.detail(true)
  m.spill = 0.48
  m.box([0, y + 1.59, -0.615], [1.174, 0.05, 0.078], 0xa37044)
  m.box([0, y + 1.904, -0.421], [1.533, 0.051, 0.906], 0x8c5e40)
  m.spill = 0.93
  m.box([0, y + 1.55, -0.532], [0.764, 0.033, 0.091], 0xffdea6)
  m.spill = 0.27
  for (let i = -4; i <= 4; i++)
    m.box([i * 0.121, y + 0.319, -0.13], [0.114, 0.528, 0.032], i % 2 ? 0x804d35 : 0x895637)
  m.box([0, y + 0.311, -0.093], [0.458, 0.453, 0.053], 0x2d3e51)
  for (const z of [0.118, 0.504]) m.box([0, y + z, -0.058], [0.41, 0.016, 0.018], 0xe8cda3)
  m.panel([-0.189, y + 0.127, -0.058], 0.378, 0.366, 185, 72, 66, 70)
  // Mossy stones, wild daisies. Keep the centre open for the hooves.
  m.spill = 0
  for (let i = 0; i < 14; i++) {
    const a = i * 0.45 + 0.19,
      x = 2.44 * Math.cos(a),
      z = 1.3 * Math.sin(a)
    const r = 0.155 + 0.082 * Math.sin(2.56 * i)
    m.facet([x, 0.189, z], [r + 0.04, 0.099, r], i % 3 ? 0x817767 : 0x958675, 6)
    if (i % 2 === 0) continue
    for (let j = 0; j < 3; j++) {
      const dx = x * 0.92 + 0.067 * j,
        dy = y - 0.03 + j * 0.021,
        dz = z * 0.91
      m.facet([dx, dy, dz], [0.086, 0.12, 0.064], j % 2 ? 0x97ab5b : 0x628050, 5)
      m.facet([dx, dy + 0.106, dz], [0.045, 0.036, 0.048], j % 2 ? 0xe7bd51 : 0xf9eedf, 5)
    }
  }
  m.detail(false)
  park(m)
  m.bone = 8
  m.spill = 1
  m.panel([handX - 58 * pixel, handY - 20 * pixel, -0.411], 73 * pixel, 90 * pixel, 109, 66, 73, 90)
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
    [3.5, 0.44, -0.21, 0.86, 0.75, 0.89, 0x526d3e],
    [4.68, 0.56, 0.16, 1.22, 0.96, 1.01, 0x728448],
    [5.57, 0.32, 0.38, 0.69, 0.56, 0.67, 0x4c6a37],
    [2.5, 0.53, -1.03, 0.83, 0.95, 0.62, 0x698043],
    [-1.87, 0.55, -1.03, 0.98, 0.84, 0.54, 0x527346],
    [-1.28, 0.5, -1.18, 0.78, 0.62, 0.47, 0x77904f],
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
