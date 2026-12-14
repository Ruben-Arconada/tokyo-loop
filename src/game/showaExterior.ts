import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DOOR_LIGHT, SASH, type Opening } from './saloon.ts'
import type { OccupiedWindows } from './occupiedWindows.ts'

// One shared sheet for the saloon fittings, mechanical blinds, enamel
// and cast headmarks. The sister set carries its own painted variant.
const SIZE = 512
type Cell = readonly [number, number, number, number]
const CAB: Cell = [0, 0, 312, 192]
const FUJI: Cell = [320, 0, 192, 192]
const BRASS: Cell = [330, 16, 0, 0]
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

export const ENAMEL = '#116453'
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
  // The ivory window band meets the strip carried by the sliding doors.
  // Map it by carriage height below, so openings don't stretch the livery.
  shade(0, 170, 28, 147, ['#d3b88c', '#f7e4ba', '#f9ebce', '#e3cc9d'])
  rect('#c19050', 0, 20, 170, 3)
  rect('#f1d59c', 0, 23, 170, 4)
  rect(sister ? '#a34045' : '#196b5c', 170, 0, 86, 256)
  shade(170, 86, 0, 171, ['#f3dbb1', '#fff0d3', '#e3cc9d'])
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
        const v = geometry === doors || skirt ? uv.getY(j) : THREE.MathUtils.clamp((position.getY(j) - floor) / 3.45, 0, 1)
        uv.setXY(j, (x + w * uv.getX(j)) / 256, 1 - (y + h * (1 - v)) / 256)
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
  // The driver is projected in car space. No painted second set of windows.
  const windscreen = c.createLinearGradient(0, 0, 0, 192)
  windscreen.addColorStop(0, '#112333')
  windscreen.addColorStop(.32, '#3f6370')
  windscreen.addColorStop(.72, '#162d39')
  windscreen.addColorStop(.84, '#0f202c')
  windscreen.addColorStop(1, '#061019')
  c.fillStyle = windscreen
  c.fillRect(...CAB)
  rect('#0b222a', 0, 0, 312, 12)
  rect('#0b1c21', 0, 157, 312, 35)
  rect('#45535b', 0, 155, 312, 3)
  rect('#cc9044', 318, 0, 30, 32)

  // A single rising sun, a loop of gold and Fuji's snow line. The same
  // die is struck on both noses, on the coaches and on the app favicon.
  function headmark(cx: number, cy: number, scale: number) {
    c.save()
    c.translate(cx, cy)
    c.scale(scale, scale)
    function disk(r: number, color: string) {
      c.beginPath()
      c.arc(0, 0, r, 0, 2 * Math.PI)
      c.fillStyle = color
      c.fill()
    }
    disk(96, '#162523')
    disk(93, '#eab95f')
    disk(88, '#562915')
    disk(84, '#fff2ca')
    disk(80, '#12463e')
    disk(71, '#ffefc2')
    disk(63, sister ? '#9a253a' : '#dd3822')
    c.beginPath()
    c.arc(0, 0, 71, 0, 2 * Math.PI)
    c.clip()
    c.fillStyle = '#fff3ce'
    c.beginPath()
    c.moveTo(-77, 29)
    c.quadraticCurveTo(-40, 15, -13, -19)
    c.lineTo(13, -19)
    c.quadraticCurveTo(39, 13, 77, 29)
    c.lineTo(77, 75)
    c.lineTo(-77, 75)
    c.fill()
    c.fillStyle = '#103f3b'
    c.beginPath()
    c.moveTo(-75, 38)
    for (const [x, y] of [[-21, 6], [-26, 17], [-6, 3], [-9, 17], [9, 5], [30, 18], [24, 9], [75, 38], [75, 75], [-75, 75]]) c.lineTo(x, y)
    c.fill()
    rect('#fbdb89', -64, 36, 128, 5)
    rect('#fbdb89', -32, 48, 64, 4)
    rect('#fbdb89', -13, 59, 26, 3)
    c.restore()
  }
  headmark(416, 96, 1)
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

  // The pierced saloon side uses swatches, not pictures of an interior.
  rect('#233539', ...SALOON)
  rect('#781e32', 0, 272, 64, 56)
  rect('#a44750', 0, 273, 64, 5)
  rect('#521928', 0, 316, 64, 12)
  for (let x = 8; x < 64; x += 16) rect('#662131', x, 279, 2, 36)
  rect('#ae4953', 68, 272, 56, 56)
  rect('#716957', 0, 336, 64, 40)
  rect('#dccda6', 68, 336, 56, 40)
  rect('#fcf3ce', 0, 380, 64, 50)
  rect('#484044', 68, 380, 56, 50)
  // Each handle hangs in the aisle on a separate cutout.
  c.clearRect(128, 272, 64, 160)
  rect('#976e43', 154, 276, 12, 100)
  rect('#e2c99a', 156, 276, 6, 96)
  c.beginPath()
  c.arc(160, 394, 21, 0, 2 * Math.PI)
  c.strokeStyle = '#fff3cf'
  c.lineWidth = 9
  c.stroke()
  // Blank UVs for the rider cutouts. The shader fills occupied seats only.
  c.clearRect(...LEAF)

  // A sliding cab light, with a slim brushed mullion.
  rect('#102225', ...SIDE)
  rect('#b9bead', 292, 276, 152, 152)
  rect('#1a2c30', 296, 280, 144, 144)
  const reflection = c.createLinearGradient(0, 284, 0, 422)
  reflection.addColorStop(0, '#52717b')
  reflection.addColorStop(.42, '#294859')
  reflection.addColorStop(1, '#132a30')
  c.fillStyle = reflection
  c.fillRect(300, 284, 136, 136)
  rect('#142731', 361, 281, 13, 142)
  rect('#b1b8ae', 363, 281, 5, 142)
  rect('#fce9be', ...WAIST)
  rect('#c88039', 456, 281, 56, 9)
  rect('#fff4d5', 456, 294, 56, 20)
  rect(sister ? '#572339' : '#d43d21', 456, 339, 56, 55)
  rect('#bc7130', 456, 414, 56, 11)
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
  rect('#ebcc8d', ...WINGS)
  rect(sister ? PLUM : ENAMEL, 266, 446, 92, 60)
  for (let i = 0; i < 3; i++) {
    rect('#ffebbe', 270 + i * 4, 463 + i * 9, 25 - i * 4, 5)
    rect('#ffebbe', 329, 463 + i * 9, 25 - i * 4, 5)
  }
  headmark(312, 476, .3)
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

// Faces are double-sided and opaque. No sorted glass layers, even at the
// opposite window. Keep the centre of every aperture completely clear.
function sideSheet(cell: Cell, x: number, y: number, z: number, width: number, height: number) {
  return finish(new THREE.PlaneGeometry(width, height).rotateY(Math.PI / 2).translate(x, y, z), cell)
}

function sash(parts: THREE.BufferGeometry[], x: number, z: number, width: number, light: typeof SASH) {
  const { y, height, lip } = light
  // Concentric rubber and aluminium lips meet edge to edge, including
  // on the mirrored sliding leaves. No coplanar highlight over the seal.
  const metal = .046
  for (const sign of [-1, 1]) {
    const seal = lip - metal
    parts.push(sideSheet(RUBBER, x, y, z + sign * (width - seal) / 2, seal, height))
    parts.push(sideSheet(RUBBER, x, y + sign * (height - seal) / 2, z, width - 2 * seal, seal))
    const bright = x + Math.sign(x) * .012
    parts.push(sideSheet(ALLOY, bright, y, z + sign * (width - 2 * lip + metal) / 2, metal, height - 2 * seal))
    parts.push(sideSheet(ALLOY, bright, y + sign * (height - 2 * lip + metal) / 2, z, width - 2 * lip, metal))
  }
}

export function showaLeaf(width: number, lightWidth: number) {
  const parts: THREE.BufferGeometry[] = []
  sash(parts, 0, 0, lightWidth, DOOR_LIGHT)
  for (const s of [-1, 1]) parts.push(sideSheet(RUBBER, 0, 2.41, s * (width / 2 - .012), .022, 2.38))
  return mergeGeometries(parts)!
}

export function lightSaloon(mat: THREE.MeshStandardMaterial, riders?: OccupiedWindows) {
  mat.emissiveMap = null
  mat.side = THREE.DoubleSide
  mat.alphaTest = .38
  mat.customProgramCacheKey = () => riders ? 'showa-saloon-riders' : 'showa-saloon'
  mat.onBeforeCompile = shader => {
    riders?.patch(shader, SIZE, LEAF)
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      // Ceiling tubes retain their enamel-white core even at midday.
      float tube = (1. - step(64. / ${SIZE}., vMapUv.x)) * (1. - step(1. - 380. / ${SIZE}., vMapUv.y));
      totalEmissiveRadiance *= diffuseColor.rgb * step(${1 - (SALOON[1] + SALOON[3]) / SIZE}, vMapUv.y);
      totalEmissiveRadiance += vec3(.83,.74,.57) * tube;
    `)
  }
}

export function showaSaloon(rows: Opening[][], x: number, halfLen: number, floor: number, roof: number, riders?: OccupiedWindows) {
  const parts: THREE.BufferGeometry[] = []
  const seat: Cell = [0,272,64,56], cushion: Cell = [96,300,0,0]
  const wood: Cell = [32,356,0,0], liner: Cell = [96,356,0,0], lamp: Cell = [32,402,0,0]
  const base: Cell = [95,402,0,0], strap: Cell = [128,272,64,160]
  const flat = (cell: Cell, x: number, y: number, z: number, width: number, length: number) =>
    parts.push(finish(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(x, y, z), cell))

  flat(wood, 0, floor + .012, 0, 2 * x - .24, 2 * halfLen - .16)
  flat(liner, 0, roof - .28, 0, 2 * x - .36, 2 * halfLen - .18)
  const windows = rows.flat()
  const bayEnd = windows[windows.length - 1]
  const end = bayEnd.z + (bayEnd.width + .13) / 2
  for (const side of [-1, 1]) {
    parts.push(panel(WINGS, .04, .76, 1.15, side * x, SASH.y, end + 1.1, 'x', RUBBER))
    flat(lamp, side * .81, roof - .34, 0, .25, 2 * halfLen - .6)
    parts.push(sideSheet(lamp, side * .935, roof - .31, 0, 2 * halfLen - .6, .06))
    parts.push(sideSheet(STEEL, side * 1.14, roof - .43, 0, 2 * halfLen - .5, .052))
    for (const row of rows) {
      const first = row[0], last = row[row.length - 1]
      const a = first.z - first.width / 2, b = last.z + last.width / 2
      const centre = (a + b) / 2
      // Burgundy longitudinal benches with a recessed plinth and end dividers.
      parts.push(sideSheet(seat, side * 1.88, floor + .83, centre, b - a, .75))
      parts.push(sideSheet(base, side * 1.38, floor + .23, centre, b - a, .46))
      flat(cushion, side * 1.63, floor + .46, centre, .53, b - a)
      for (const z of [a, b]) {
        parts.push(finish(new THREE.PlaneGeometry(.63, 1.11).translate(side * 1.65, floor + .56, z), liner))
        parts.push(finish(new THREE.CylinderGeometry(.026,.026,roof - floor - .4,4,1,true)
          .translate(side * 1.32, (roof + floor - .4) / 2, z), ALLOY))
      }
      for (const w of row) {
        sash(parts, side * x, w.z, w.width, SASH)
        const span = w.width - 2 * SASH.lip
        const lip = side * (x - .018)
        flat(STEEL, side * (x - .105), SASH.y - SASH.height / 2 + SASH.lip + .009, w.z, .23, span)
        parts.push(sideSheet(ALLOY, lip, SASH.y + .31, w.z, span, .063))
        parts.push(sideSheet(RUBBER, lip, SASH.y + .26, w.z, span, .037))
        parts.push(sideSheet(STEEL, lip, SASH.y + .52, w.z, .048, .36))
        for (const sign of [-1, 1]) {
          parts.push(sideSheet(strap, side * 1.14, roof - .82, w.z + sign * .25 * w.width, .262, .8))
        }
      }
    }
  }
  for (const part of parts) riders?.tag(part)
  // Independent rows on each bench and in the aisle. Walking along the
  // platform changes their alignment with the straps and the opposite sash.
  windows.forEach((w, i) => {
    for (const row of [0, 1, 2]) {
      const standing = row === 2
      const h = standing ? 1.97 : 1.1
      const side = (i + row) % 2 ? -1 : 1
      const sprite = sideSheet(LEAF, standing ? .12 * side : 1.61 * side, floor + (standing ? .01 : .46) + h / 2,
        w.z + (standing ? .27 : -.14) * side, .76, h)
      riders?.tag(sprite, side, i, row)
      parts.push(sprite)
    }
  })
  return mergeGeometries(parts)!
}

export const HEAD = { x: 1.49, y: 4.105, r: 0.192 }
export const TAIL = { x: 1.5, y: 1.84, r: 0.11 }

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
  // A metal visor and raised housings shade the old roller blind.
  add(RUBBER, board.w + .1, board.h + .09, .12, 0, board.y, z - .02)
  add(IVORY, board.w + .13, .065, .29, 0, board.y + board.h / 2 + .038, z + .018)
  add(BRASS, board.w + .13, .024, .305, 0, board.y + board.h / 2, z + .018)
  // Deep-set skirt and a dark lip below the glass pick up the sunset.
  add(RUBBER, 2 * halfWidth - .57, .086, .11, 0, floor - .68, length - .148)
  add(STEEL, glass.paneW - .02, .055, .074, 0, glass.bottom + .02, z + .011)
  add(NUMBER, .78, .35, .096, -.96, floor - .36, length - .12, 'z', RUBBER)
  add(STEEL, .12, .36, .12, .97, floor - .348, length - .094)
  add(RED, .185, .174, .124, .97, floor - .33, length - .02)

  // A cast circular headmark with a bevel, proud of the two converging wings.
  const radius = .495
  const centre = band.y + .025
  const rim = new THREE.CylinderGeometry(radius, radius + .032, .155, 32, 1, true).rotateX(Math.PI / 2)
  parts.push(finish(rim.translate(0, centre, z + .09), BRASS))
  const seal = new THREE.CircleGeometry(radius, 32).translate(0, centre, z + .168)
  parts.push(finish(seal, FUJI))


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
      // Continuous front ribbon. Two faces per span instead of a chain
      // of overlapping closed boxes. The two sides dip into the badge.
      const strip = new THREE.PlaneGeometry(1, 1)
      const pos = strip.getAttribute('position')
      for (let j = 0; j < 4; j++) {
        const far = (j % 2 === 0) === (sign > 0)
        const x = far ? x1 : x0, depth = far ? z1 : z0
        const rise = .32 * Math.max(0, 1 - x / (halfWidth - turn))
        pos.setXYZ(j, sign * x, band.y + (j < 2 ? 1 : -1) * band.h / 2 - rise, depth)
      }
      strip.computeVertexNormals()
      parts.push(finish(strip, WAIST))
    }
    for (let i = 0; i < 3; i++) {
      const w = .82 - .13 * i
      const wing = panel(i === 0 ? IVORY : BRASS, w, .054, .05, 0, 0, 0)
      wing.rotateZ(sign * .23).translate(sign * (.38 + w / 2), 2.084 - i * .095, z + .048)
      parts.push(wing)
    }
    // Sliding side light; rain gutter and paired parked wipers.
    add(ALLOY, .065, .065, side.z1 - side.z0, sign * (halfWidth + .04), side.y0, (side.z0 + side.z1) / 2)
    add(SIDE, 0.07, side.y1 - side.y0, side.z1 - side.z0, sign * (halfWidth + 0.02), (side.y0 + side.y1) / 2, (side.z0 + side.z1) / 2, 'x')
    add(STEEL, 0.08, 0.06, side.z1 - side.z0 + 0.08, sign * (halfWidth + 0.04), side.y1 + 0.12, (side.z0 + side.z1) / 2)
    const arm = panel(BLACK, 0.032, 0.76, 0.044, 0, 0, 0)
    parts.push(arm.rotateZ(-sign * 0.79).translate(sign * 1.08, glass.bottom + 0.19, z + 0.042))
    const blade = panel(RUBBER, 0.051, 0.93, 0.035, 0, 0, 0)
    parts.push(blade.rotateZ(-sign * 0.33).translate(sign * 1.36, glass.bottom + 0.49, z + 0.067))
    add(STEEL, 0.15, 0.09, 0.11, sign * 0.8, glass.bottom - 0.08, z)
    add(ALLOY, 0.59, 0.048, 0.078, sign * 1.31, glass.bottom - 0.17, z)
    for (const dx of [-0.26, 0.26]) add(STEEL, 0.05, 0.09, 0.11, sign * (1.31 + dx), glass.bottom - 0.19, z - 0.015)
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
