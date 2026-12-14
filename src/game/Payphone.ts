import * as THREE from 'three'
import { GeometryBatch, makeArtKitSolidMaterial } from './ArtKit'
import { JA_FONT_STACK } from './signage'
import { PAYPHONE } from './payphoneLayout'

// A single sheet shared by the cream enamel header and the green cabinet.
// Plain solids sample the blank lower-right corner.
function printPhone() {
  const canvas = document.createElement('canvas')
  canvas.lang = 'ja'
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  rect('#ffffff', 0, 0, 256, 256)
  rect('#fff4d4', 0, 0, 256, 78)
  rect('#00724f', 6, 6, 67, 66)
  // Handset drawn in ink so it also reads without a Japanese emoji font.
  ctx.fillStyle = '#fff6db'
  ctx.beginPath()
  ctx.moveTo(16, 22)
  ctx.lineTo(26, 13)
  ctx.lineTo(37, 27)
  ctx.lineTo(31, 33)
  ctx.quadraticCurveTo(35, 40, 45, 46)
  ctx.lineTo(51, 40)
  ctx.lineTo(65, 51)
  ctx.lineTo(55, 62)
  ctx.quadraticCurveTo(25, 55, 16, 22)
  ctx.fill()
  ctx.fillStyle = '#124537'
  ctx.font = 'bold 42px ' + JA_FONT_STACK
  ctx.fillText('公衆電話', 79, 55, 169)

  rect('#28b761', 0, 86, 167, 170)
  rect('#0b542b', 8, 92, 40, 155)
  rect('#07613f', 57, 96, 101, 28)
  rect('#24372e', 64, 101, 44, 16)
  rect('#afbd8c', 68, 104, 35, 10)
  rect('#d2d3bb', 120, 98, 29, 24)
  rect('#142a27', 132, 100, 5, 20)
  rect('#1c4d39', 57, 130, 65, 89)
  ctx.textAlign = 'center'
  ctx.font = 'bold 13px monospace'
  for (let i = 0; i < 12; i++) {
    const x = 60 + (i % 3) * 21, y = 133 + Math.floor(i / 3) * 21
    rect('#e8e8d4', x, y, 18, 18)
    ctx.fillStyle = '#142a27'
    ctx.fillText('123456789*0#'[i], x + 9, y + 14)
  }
  rect('#fcf4de', 128, 132, 28, 62)
  for (let i = 0; i < 6; i++) rect(i === 0 ? '#b54c31' : '#71876f', 131, 135 + i * 6, 22, 3)
  ctx.fillStyle = '#d8321c'
  ctx.beginPath()
  ctx.arc(142, 183, 9, 0, Math.PI * 2)
  ctx.fill()
  rect('#bbbea2', 56, 227, 67, 18)
  rect('#122921', 59, 231, 61, 8)
  rect('#0a4929', 128, 210, 28, 35)
  rect('#063122', 130, 215, 24, 23)
  // Printed instructions on the back of the hood.
  rect('#fffae7', 171, 87, 83, 55)
  rect('#0a5f4b', 172, 88, 81, 13)
  ctx.fillStyle = '#fffae7'
  ctx.font = 'bold 10px ' + JA_FONT_STACK
  ctx.fillText('テレホンカード', 212, 98)
  rect('#1f7e82', 177, 108, 34, 22)
  rect('#80cbd1', 179, 110, 30, 8)
  rect('#f1ce7b', 181, 124, 26, 2)
  for (let i = 0; i < 5; i++) rect('#756552', 216, 108 + i * 5, i === 4 ? 17 : 30, 2)
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'platform-payphone'
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

/** One shared mesh. Local +Z faces the caller. Keep the receiver on the
 * left by rotating the whole stand, never reflecting the printed faces. */
export function makePayphone() {
  const batch = new GeometryBatch({ finish: 'baked' })
  const frame = new THREE.Matrix4()
  const plane = new THREE.PlaneGeometry()
  const ink: number[] = []
  function label(y: number, z: number, w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
    batch.add(plane, frame, new THREE.Vector3(0, y, z), new THREE.Vector3(w, h, 1), 0xffffff)
    for (const [u, v] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) ink.push(u / 256, 1 - v / 256)
  }
  const header = PAYPHONE.height - .135
  label(header, .309, .748, .225, 1, 1, 255, 77)
  label(1.325, .119, .456, .474, 1, 87, 166, 255)
  label(1.776, -.218, .34, .217, 172, 88, 253, 141)
  const cream = 0xe9ddb7, trim = 0x11684f, metal = 0x585f55
  batch.box(frame, [0, .046, 0], [.65, .092, .49], metal)
  batch.box(frame, [0, .54, -.06], [.29, .92, .21], cream)
  batch.box(frame, [0, .54, .048], [.09, .92, .01], trim)
  batch.box(frame, [0, 1.01, 0], [.78, .08, .63], metal)
  batch.box(frame, [0, 1.058, 0], [.78, .024, .63], cream)
  batch.box(frame, [0, 1.54, -.26], [.76, .96, .08], cream)
  for (const edge of [-.36, .36]) {
    batch.box(frame, [edge, 1.54, -.137], [.04, .96, .32], trim)
  }
  batch.box(frame, [0, header, 0], [.8, .27, .61], trim)
  batch.box(frame, [0, 1.983, .16], [.55, .02, .09], 0xffe6ad, undefined, { glow: true })

  batch.box(frame, [0, 1.32, -.05], [.47, .5, .33], 0x1fb25d)
  batch.box(frame, [-.155, 1.32, .195], [.069, .345, .071], 0x087537)
  for (const y of [1.162, 1.48]) {
    batch.box(frame, [-.155, y, .162], [.113, .1, .128], 0x066039)
  }
  const cord = new THREE.CatmullRomCurve3([
    [-.155, 1.115, .19], [-.194, 1.09, .32], [-.215, .816, .37],
    [-.235, .753, .366], [-.274, .744, .365], [-.305, .794, .362],
    [-.32, 1.09, .32], [-.235, 1.138, .046],
  ].map(p => new THREE.Vector3(...p)))
  batch.add(new THREE.TubeGeometry(cord, 16, .011, 4, false), frame, new THREE.Vector3(), new THREE.Vector3(1, 1, 1), 0x232e2e)
  const geometry = batch.finish()!
  const uv = new Float32Array(2 * geometry.getAttribute('position').count)
  for (let i = ink.length; i < uv.length; i += 2) {
    uv[i] = .835
    uv[i + 1] = .31
  }
  uv.set(ink)
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  const material = makeArtKitSolidMaterial()
  material.map = printPhone()
  return new THREE.Mesh(geometry, material)
}
