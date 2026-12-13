import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { OccupiedWindows } from './occupiedWindows.ts'

// One trim sheet for the three-car set. The windows are recessed illustrations
// (including a view through to the far side of the car), never transparent
// layers competing with the rolling stock or passengers at the platform.
const SIZE = 512
type Cell = readonly [number, number, number, number]
const CAB: Cell = [0, 0, 512, 192]
const ROLL: Cell = [0, 200, 384, 64]
const NUMBER: Cell = [392, 200, 112, 64]
const SALOON: Cell = [0, 272, 192, 160]
const LEAF: Cell = [200, 272, 80, 160]
const SIDE: Cell = [288, 272, 160, 160]
const WAIST: Cell = [456, 272, 56, 160]
const ROOF: Cell = [0, 444, 192, 64]
const VENT: Cell = [196, 444, 64, 64]
const WINGS: Cell = [264, 444, 96, 64]
const RUBBER: Cell = [371, 456, 0, 0]
const ALLOY: Cell = [405, 456, 0, 0]
const STEEL: Cell = [445, 456, 0, 0]
const APRON: Cell = [476, 440, 36, 36]
const RED: Cell = [371, 494, 0, 0]
const IVORY: Cell = [405, 494, 0, 0]
const BLACK: Cell = [445, 494, 0, 0]

export const ENAMEL = '#318464'
export const PLUM = '#963941'
export const ROLL_UV = new THREE.Vector4(
  ROLL[0] / SIZE, 1 - (ROLL[1] + ROLL[3]) / SIZE, (ROLL[0] + ROLL[2]) / SIZE, 1 - ROLL[1] / SIZE,
)

// Reuse the body paint sheet. The broad left swatch retains the existing
// hairline scratches, the bottom strip is the solebar and the right column
// is the moving door (a separate finish, including its polished kick plate).
export function finishEnamel(texture: THREE.CanvasTexture, shell: THREE.BufferGeometry,
  nose: THREE.BufferGeometry, doors: THREE.BufferGeometry, floor: number, sister = false) {
  const c = (texture.image as HTMLCanvasElement).getContext('2d')!
  const rect = (paint: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = paint
    c.fillRect(x, y, w, h)
  }
  const shade = (x: number, w: number, y: number, end: number, colors: string[]) => {
    const grad = c.createLinearGradient(0, y, 0, end)
    colors.forEach((color, i) => grad.addColorStop(i / (colors.length - 1), color))
    c.fillStyle = grad
    c.fillRect(x, y, w, end - y)
  }
  rect((sister ? PLUM : ENAMEL) + 'a4', 0, 0, 170, 206)
  shade(0, 170, 161, 206, ['#49342800', '#68503615', '#392b284f'])
  shade(0, 170, 206, 256, ['#1f3334', '#364749', '#514e45', '#454542'])
  for (const x of [6, 25, 54, 84, 113, 141, 161]) {
    rect('#1b242753', x, 207, 2, 45)
    rect('#c4b59838', x + 2, 210, 1, 38)
  }
  rect(sister ? '#a34045' : '#398d71', 170, 0, 86, 256)
  shade(170, 86, 162, 256, ['#69482200', '#a1865320', '#43372962'])
  for (const x of [175, 249]) {
    rect(sister ? '#62212a' : '#235b4d', x, 0, 2, 250)
    rect(sister ? '#c78773' : '#75aa8f', x + 2, 0, 1, 248)
  }
  shade(170, 86, 232, 256, ['#263d3d', '#a6a99b', '#847f70', '#3e4641', '#1d3034'])
  // Fine, irregular rubs kept low, clear of the cream line and windows.
  for (let i = 0; i < 69; i++) {
    const x = 179 + (i * 43) % 62
    const y = 232 - (i * i * 7) % 37
    rect(i % 3 ? '#e5cda742' : '#1f292978', x, y, 2 + i % 6, 1)
  }
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
  // The second unit shares the first unit's already-unwrapped geometry.
  if (sister) return
  for (const geometry of [shell, nose, doors]) {
    // Merged, unindexed boxes. Select whole triangles, including both
    // endpoints where the overhanging wall meets the underframe.
    const { position, uv } = geometry.attributes
    for (let i = 0; i < uv.count; i += 3) {
      const skirt = geometry === shell && Math.min(position.getY(i), position.getY(i + 1), position.getY(i + 2)) < floor - 0.01
      const [x, y, w, h] = geometry === doors ? [174, 4, 78, 248] : skirt ? [5, 211, 160, 40] : [5, 5, 160, 196]
      for (let j = i; j < i + 3; j++) {
        uv.setXY(j, (x + w * uv.getX(j)) / 256, 1 - (y + h * (1 - uv.getY(j))) / 256)
      }
    }
  }
}

export function showaAtlas(sister = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  canvas.lang = 'ja'
  const c = canvas.getContext('2d')!
  const rect = (fill: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }
  const label = (fill: string, text: string, x: number, y: number, size: number, width: number) => {
    c.fillStyle = fill
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'bold ' + size + 'px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif'
    c.fillText(text, x, y, width)
  }
  rect('#25333a', 0, 0, SIZE, SIZE)
  // Cab rear wall, bulkhead door, side lights and instrument hood. The
  // driver's portrait is projected between this backdrop and the wipers.
  rect('#475f64', 6, 6, 500, 180)
  rect('#344650', 182, 0, 148, 166)
  rect('#192c39', 194, 19, 124, 99)
  rect('#456170', 201, 26, 110, 85)
  for (const x of [18, 351]) {
    rect('#223337', x, 20, 143, 102)
    rect('#70909a', x + 5, 25, 133, 92)
    rect('#a6b8af', x + 5, 28, 133, 31)
    rect('#4c6a6d', x + 5, 85, 133, 32)
    rect('#293f44', x + 5, 62, 133, 7)
    rect('#31464b', x + 61, 25, 7, 92)
    rect('#283c44', x + 4, 10, 136, 15)
    rect('#c2b59b', x + 4, 25, 136, 4)
    rect('#77928d', x + 9, 133, 116, 10)
  }
  rect('#1a2e3b', 0, 0, 512, 13)
  rect('#21333a', 0, 150, 512, 42)
  rect('#829294', 0, 150, 512, 4)
  for (const x of [38, 365]) {
    rect('#11232d', x, 132, 108, 38)
    rect('#617780', x + 1, 132, 106, 5)
    rect('#415c64', x + 8, 142, 92, 26)
  }
  // Mechanical destination blind. This service loops, so it displays its
  // service class + line and never promises the next stop as a terminus.
  rect('#151f22', ...ROLL)
  rect('#e7dec4', 9, 204, 366, 56)
  rect('#a73522', 13, 207, 114, 50)
  label('#fff4d8', '普通', 70, 234, 40, 100)
  label('#152527', '環 状 線', 249, 234, 47, 219)
  rect('#1d302d', ...NUMBER)
  rect('#cfbe88', 396, 204, 104, 56)
  rect(sister ? '#56222a' : '#184b40', 400, 208, 96, 48)
  label('#fff1cc', sister ? 'JL 302' : 'JL 301', 448, 234, 29, 88)

  // Two-piece sash windows, putty, brushed aluminium and straps.
  for (const cell of [SALOON, LEAF, SIDE]) {
    const [x, y, w, h] = cell
    c.save()
    c.translate(x, y)
    rect('#172629', 0, 0, w, h)
    rect('#b4bdb7', 5, 5, w - 10, h - 10)
    rect('#273942', 9, 9, w - 18, h - 18)
    rect('#678187', 13, 13, w - 26, 134)
    rect('#a3b4ad', 13, 21, w - 26, 12)
    rect('#49656c', 13, 115, w - 26, 32)
    rect('#2d464c', 13, 131, w - 26, 16)
    if (cell === SALOON) {
      rect('#547175', 17, 41, w - 34, 69)
      rect('#7997a0', 26, 65, 60, 42)
      rect('#7997a0', 105, 65, 60, 42)
      for (const sx of [39, 93, 147]) {
        rect('#c0c6b6', sx - 2, 23, 4, 47)
        c.strokeStyle = '#d6d5bd'
        c.lineWidth = 4
        c.beginPath()
        c.arc(sx, 78, 8, 0, 2 * Math.PI)
        c.stroke()
      }
      rect('#223a44', 9, 44, w - 18, 13)
      rect('#b1bdb9', 9, 46, w - 18, 5)
    } else if (cell === SIDE) {
      rect('#29434d', w / 2 - 7, 9, 14, h - 18)
      rect('#aab7b2', w / 2 - 4, 9, 6, h - 18)
    }
    c.fillStyle = 'rgba(201,238,238,0.19)'
    c.beginPath()
    c.moveTo(12, 12)
    c.lineTo(w - 12, 12)
    c.lineTo(w - 12, 32)
    c.lineTo(12, 104)
    c.fill()
    c.restore()
  }
  rect('#f6e8be', ...WAIST)
  rect('#be853b', 456, 395, 56, 22)
  rect('#fff3cf', 456, 272, 56, 10)
  // Standing seams and compressor grilles on the existing roof skin.
  rect('#5c6066', 0, 440, 194, 72)
  for (const x of [12, 32, 48, 144, 160, 180]) {
    rect('#383e44', x, 440, 4, 72)
    rect('#808589', x, 440, 2, 72)
  }
  rect('#666f74', ...VENT)
  rect('#333d45', 200, 448, 56, 56)
  for (let y = 450; y <= 500; y += 6) rect('#828b8e', 202, y, 52, 3)
  rect('#8f999c', 225, 448, 5, 56)
  rect(sister ? PLUM : ENAMEL, ...WINGS)
  for (let i = 0; i < 3; i++) {
    rect('#fbdeb3', 267 + i * 4, 462 + i * 8, 24 - i * 4, 4)
    rect('#fbdeb3', 333, 462 + i * 8, 24 - i * 4, 4)
  }
  c.strokeStyle = '#fbdeb3'
  c.lineWidth = 3
  c.beginPath()
  c.arc(312, 474, 23, 0, Math.PI * 2)
  c.stroke()
  label('#fbdeb3', 'JL', 312, 476, 25, 30)
  const paints = ['#1c2a2e', '#c5c6b9', '#697c80', '#3c484f', '#71141a', '#f6e8be', '#0d171c', '#5c6066']
  paints.forEach((paint, i) => rect(paint, 362 + (i % 4) * 38, i < 4 ? 440 : 476, 38, 36))
  // The front apron is shaded by the nose. A low dust line and two
  // inspection covers give a reference for scale under each lamp.
  rect('#29363a', 476, 440, 36, 8)
  rect('#4d5659', 476, 448, 36, 2)
  rect('#494d4a', 476, 462, 36, 10)
  rect('#574f41', 476, 469, 36, 4)
  for (const x of [481, 501]) {
    rect('#273238', x, 452, 6, 12)
    rect('#444f51', x + 1, 453, 4, 10)
    rect('#778081', x + 1, 455, 2, 2)
  }
  // The spare swatch below APRON carries the cast side frame, streaks
  // of brake dust and a pair of steel axle boxes. The wheel tread samples
  // the exposed metal separately from the dark disc.
  rect('#29363a', 476, 476, 36, 36)
  rect('#62696b', 476, 482, 36, 15)
  rect('#736957', 476, 497, 36, 9)
  rect('#464745', 476, 506, 36, 6)
  for (const x of [483, 505]) {
    rect('#23282a', x - 3, 482, 6, 23)
    rect('#998568', x - 2, 486, 4, 15)
    rect('#5a5f5c', x - 1, 490, 2, 10)
  }
  rect('#807c72', 491, 487, 6, 4)
  const atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.name = 'Japan Loop • rolling stock'
  return atlas
}

// Only the selected plane(s) take the art. Returns, bezels etc. sample a
// constant trim colour. Inset the UVs to keep adjacent cells out at distance.
function finish(g: THREE.BufferGeometry, cell: Cell, face?: 'x' | 'z', edge = RUBBER) {
  const { uv, normal } = g.attributes
  for (let i = 0; i < uv.count; i++) {
    const onFace = !face || (face === 'x' ? Math.abs(normal.getX(i)) > 0.99 : normal.getZ(i) > 0.99)
    const [x, y, w, h] = onFace ? cell : edge
    const u = w ? 2 + uv.getX(i) * (w - 4) : 0
    const v = h ? 2 + (1 - uv.getY(i)) * (h - 4) : 0
    uv.setXY(i, (x + u) / SIZE, 1 - (y + v) / SIZE)
  }
  return g
}

const panel = (cell: Cell, w: number, h: number, d: number, x: number, y: number, z: number, face?: 'x' | 'z', edge?: Cell) =>
  finish(new THREE.BoxGeometry(w, h, d).translate(x, y, z), cell, face, edge)

// The bogie instances also carry the roof halves, in their own local frame.
// Preserve every vertex and the shadow silhouette. Map only the horizontal
// crown and unit lids; the running gear stays dark even in full sunlight.
export function finishRoof(g: THREE.BufferGeometry, top: number, halfWidth: number, span: { z0: number; z1: number }) {
  const { position, uv, normal } = g.attributes
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    if (y > top + 0.01 && normal.getY(i) > 0.99) {
      uv.setXY(i, (VENT[0] + uv.getX(i) * VENT[2]) / SIZE, 1 - (VENT[1] + uv.getY(i) * VENT[3]) / SIZE)
    } else if (y > top - 0.5) {
      const along = (position.getZ(i) - span.z0) / (span.z1 - span.z0)
      const u = THREE.MathUtils.clamp(0.5 + 0.5 * position.getX(i) / halfWidth, 0, 1)
      uv.setXY(i, (ROOF[0] + ROOF[2] * u) / SIZE, 1 - (ROOF[1] + ROOF[3] * along) / SIZE)
    } else if (Math.abs(position.getX(i)) > 1) {
      uv.setXY(i, (479 + uv.getX(i) * 30) / SIZE, 1 - (479 + (1 - uv.getY(i)) * 30) / SIZE)
    } else {
      const tread = Math.abs(normal.getX(i)) < 0.5
      uv.setXY(i, 494 / SIZE, 1 - (tread ? 489 : 508) / SIZE)
    }
  }
  return g
}

export function showaWaist(thickness: number, height: number, y: number) {
  return panel(WAIST, thickness, height, 1, 0, y, 0, 'x', IVORY)
}

export function showaLeaf(thickness: number, width: number) {
  // The door glazing moves with the leaf. Its edge carries a rubber seam
  // that disappears into the wall pocket with it.
  const parts = [panel(LEAF, thickness, 1.07, width - 0.17, 0, 2.92, 0, 'x')]
  for (const s of [-1, 1]) {
    const seam = new THREE.PlaneGeometry(0.022, 2.38).rotateY(Math.PI / 2)
    seam.translate(0.012, 2.41, s * (width / 2 - 0.012))
    parts.push(finish(seam, RUBBER), finish(seam.clone().rotateY(Math.PI), RUBBER))
  }
  return mergeGeometries(parts)!
}

// Only the two upper rows of the side glass atlas are lit. The enamel
// insignia, door rubbers and wall behind the open leaves stay unlit. Reuse
// the diffuse sample rather than reading the same atlas twice per fragment.
export function lightSaloon(mat: THREE.MeshStandardMaterial, riders?: OccupiedWindows) {
  mat.emissiveMap = null
  mat.customProgramCacheKey = () => riders ? 'showa-saloon-riders' : 'showa-saloon'
  mat.onBeforeCompile = shader => {
    riders?.patch(shader, SIZE, SALOON[1])
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      totalEmissiveRadiance *= diffuseColor.rgb * step(${1 - (SALOON[1] + SALOON[3]) / SIZE}, vMapUv.y);
    `)
  }
}

export function showaSaloon(inside: THREE.BufferGeometry, segs: [number, number][], x: number, y: number, height: number, riders?: OccupiedWindows) {
  const parts = [finish(inside, STEEL)]
  riders?.tag(inside)
  for (const side of [-1, 1]) {
    let bay = 0
    const end = segs[segs.length - 1][1]
    const badge = panel(WINGS, 0.04, 0.76, 1.15, side * x, y, end + 1.1, 'x', RUBBER)
    riders?.tag(badge)
    parts.push(badge)
    for (const [a, b] of segs) {
      const count = Math.max(1, Math.round((b - a) / 1.7))
      const pitch = (b - a) / count
      for (let i = 0; i < count; i++) {
        const pane = panel(SALOON, 0.07, height, pitch - 0.13, side * x, y, a + pitch * (i + 0.5), 'x')
        riders?.tag(pane, side, bay++)
        parts.push(pane)
      }
    }
  }
  return mergeGeometries(parts)!
}

export const HEAD = { x: 1.48, y: 4.04, r: 0.155 }
export const TAIL = { x: 1.49, y: 1.82, r: 0.1 }

interface CabEnd {
  halfWidth: number
  length: number
  floor: number
  glass: { paneW: number; paneH: number; centreY: number; z: number; bottom: number }
  side: { z0: number; z1: number; y0: number; y1: number }
  board: { w: number; h: number; y: number }
  band: { x: number; y: number; h: number }
}

export function showaFace({ halfWidth, length, floor, glass, side, board, band }: CabEnd) {
  const z = glass.z + 0.05
  const screen = panel(CAB, glass.paneW, glass.paneH, 0.1, 0, glass.centreY, glass.z, 'z')
  const parts = [screen]
  const add = (...args: Parameters<typeof panel>) => parts.push(panel(...args))
  // Two lips proud of the enamel, with the pane proud of both.
  add(ALLOY, glass.paneW + 0.18, glass.paneH + 0.15, 0.048, 0, glass.centreY, length)
  add(RUBBER, glass.paneW + 0.11, glass.paneH + 0.1, 0.045, 0, glass.centreY, length + 0.021)
  add(ROLL, board.w, board.h, 0.16, 0, board.y, z + 0.014, 'z', STEEL)
  add(STEEL, board.w + 0.06, 0.052, 0.2, 0, board.y + board.h / 2, z)
  add(APRON, 2 * halfWidth - 0.26, 0.74, length * 0.91, 0, floor - 0.34, length * 0.45)
  add(RUBBER, 2 * halfWidth - 0.25, 0.12, 0.12, 0, floor - 0.01, length * 0.89)
  add(BLACK, 1.07, 0.44, 0.14, 0, floor - 0.44, length * 0.9)
  add(STEEL, 0.32, 0.23, 0.62, 0, floor - 0.41, length + 0.12)
  add(RUBBER, 0.44, 0.29, 0.17, 0, floor - 0.41, length + 0.42)
  add(STEEL, 0.18, 0.26, 0.15, 0.14, floor - 0.38, length + 0.48)
  add(NUMBER, 0.83, 0.44, 0.095, 0, band.y, z + 0.07, 'z', STEEL)

  // The belt follows the shoulder, then flares to join the wider side wall.
  const path = [[band.x, -0.07], [halfWidth + 0.055, 0.27]]
  const turn = 0.34
  for (let i = 0; i <= 5; i++) {
    const a = i / 5 * Math.PI / 2
    path.push([halfWidth - turn + (turn + 0.054) * Math.cos(a), length - turn + (turn + 0.054) * Math.sin(a)])
  }
  path.push([0, length + 0.054])
  for (const sign of [-1, 1]) {
    for (let i = 1; i < path.length; i++) {
      const [x0, z0] = path[i - 1]
      const [x1, z1] = path[i]
      const span = Math.hypot(x1 - x0, z1 - z0)
      const strip = panel(WAIST, span + 0.006, band.h, 0.04, 0, 0, 0, 'z', IVORY)
      strip.rotateY(sign * Math.atan2(z1 - z0, x0 - x1)).translate(sign * (x0 + x1) / 2, band.y, (z0 + z1) / 2)
      parts.push(strip)
    }
    // Sliding side light; rain gutter and paired parked wipers.
    add(SIDE, 0.07, side.y1 - side.y0, side.z1 - side.z0, sign * (halfWidth + 0.02), (side.y0 + side.y1) / 2, (side.z0 + side.z1) / 2, 'x')
    add(STEEL, 0.08, 0.06, side.z1 - side.z0 + 0.08, sign * (halfWidth + 0.04), side.y1 + 0.12, (side.z0 + side.z1) / 2)
    const arm = panel(BLACK, 0.032, 0.76, 0.044, 0, 0, 0)
    parts.push(arm.rotateZ(-sign * 0.79).translate(sign * 1.08, glass.bottom + 0.19, z + 0.042))
    const blade = panel(RUBBER, 0.051, 0.93, 0.035, 0, 0, 0)
    parts.push(blade.rotateZ(-sign * 0.33).translate(sign * 1.36, glass.bottom + 0.49, z + 0.067))
    add(STEEL, 0.15, 0.09, 0.11, sign * 0.8, glass.bottom - 0.08, z)
    add(ALLOY, 0.59, 0.048, 0.078, sign * 1.31, glass.bottom - 0.25, z)
    for (const dx of [-0.26, 0.26]) add(STEEL, 0.05, 0.09, 0.11, sign * (1.31 + dx), glass.bottom - 0.27, z - 0.015)
    for (const lamp of [HEAD, TAIL]) {
      // Two nested bevels and one disc. Closed cylinders would add
      // sixteen hidden end caps to the two cab ends.
      const rim = (cell: Cell, outer: number, inner: number, from: number, to: number) => {
        const g = new THREE.CylinderGeometry(inner, outer, to - from, 14, 1, true).rotateX(Math.PI / 2)
        parts.push(finish(g.translate(sign * lamp.x, lamp.y, z + (from + to) / 2), cell))
      }
      rim(RUBBER, lamp.r + 0.082, lamp.r + 0.045, -0.084, 0.074)
      rim(ALLOY, lamp.r + 0.045, lamp.r, 0.074, 0.142)
      const lens = new THREE.CircleGeometry(lamp.r, 14).translate(sign * lamp.x, lamp.y, z + 0.142)
      parts.push(finish(lens, lamp === TAIL ? RED : BLACK))
    }
  }
  const geometry = mergeGeometries(parts)!
  const mask = new Uint8Array(geometry.getAttribute('position').count)
  const normals = screen.getAttribute('normal')
  for (let i = 0; i < normals.count; i++) if (normals.getZ(i) > 0) mask[i] = 1
  geometry.setAttribute('driverPane', new THREE.BufferAttribute(mask, 1))
  return geometry
}
