import * as THREE from 'three'
import { mulberry32 } from './Rng.ts'

type Ink = string | CanvasGradient
type Ctx = CanvasRenderingContext2D

/** The top half of the existing two-bay sheet is the soffit, the bottom
 * half the wall (four pixels of gutter). Stay in the original 512×256 grid. */
export function paintLining(ctx: Ctx) {
  const rnd = mulberry32(0xd070)
  const rect = (x: number, y: number, w: number, h: number, ink: Ink) => {
    ctx.fillStyle = ink
    ctx.fillRect(x, y, w, h)
  }
  ctx.save()
  const tone = ctx.createLinearGradient(0, 0, 0, 256)
  for (const [stop, ink] of [
    [0, '#0c1a21cc'], [.24, '#28363b88'], [.48, '#0c1a21cc'],
    [.51, '#141c21bd'], [.62, '#33434624'], [.81, '#56696130'], [1, '#162628ef'],
  ] as const) tone.addColorStop(stop, ink)
  rect(0, 0, 512, 256, tone)
  // Bolted shutters and the formwork scars on the ceiling.
  for (let x = 0; x < 512; x += 64) {
    for (const y of [27, 56, 73, 101, 156, 179, 197]) {
      for (const k of [6, 58]) {
        rect(x + k, y + .8, 1.65, 1.8, '#b7bda59c')
        rect(x + k, y, 1.65, 1.8, '#192127b3')
      }
    }
    rect(x, 0, 2, 128, '#15202688')
    rect(x, 140, 2, 80, '#1b26296c')
  }
  for (const y of [35, 91]) {
    rect(0, y, 512, 4, '#0912146a')
    rect(0, y, 512, 1.2, '#c6b79655')
  }
  // Old glazed wainscot. Deliberately leave some replacement tiles, lime
  // bleeding out of the joints, and a narrow unbroken ochre border.
  rect(0, 199, 512, 57, '#162527')
  for (let row = 0; row < 7; row++) {
    for (let x = 0; x < 512; x += 8) {
      const y = 201 + 6 * row
      rect(x, y, 7.65, 5.65, row === 0 ? '#c09762' : row === 1 ? '#c9bea0' : rnd() < .08 ? '#507879' : '#2c605f')
      rect(x, y, 7.65, 5.65, 'rgba(0,17,21,' + (.05 + rnd() * .24) + ')')
      rect(x, y, 7.65, .6, '#eaffea30')
    }
  }
  for (let i = 0; i < 44; i++) {
    const x = rnd() * 512, y = 147 + rnd() * 50
    const stain = ctx.createLinearGradient(0, y, 0, y + 34)
    stain.addColorStop(0, i % 4 ? '#15202152' : '#d7d3b624')
    stain.addColorStop(1, '#11232600')
    rect(x, y, 1 + rnd() * 4, 42, stain)
  }
  // Conduit shadows and a slightly damp footing next to the walkway.
  rect(0, 158, 512, 6, '#0d192050')
  rect(0, 171, 512, 3, '#0d19205a')
  rect(0, 232, 512, 24, '#07151aa1')
  for (const x of [0, 256, 512]) {
    const shade = ctx.createLinearGradient(x - 20, 0, x + 20, 0)
    shade.addColorStop(0, '#000b1600')
    shade.addColorStop(.5, '#000b1670')
    shade.addColorStop(1, '#000b1600')
    rect(x - 20, 0, 40, 256, shade)
  }
  ctx.restore()
}

// Every unprinted face samples the white swatch in the top right corner.
export type Print = readonly [number, number, number, number]
export const WHITE: Print = [988, 30, 0, 0]
export const MOSAIC: Print = [8, 8, 864, 216]
export const PHONE: Print = [8, 240, 136, 260]
export const DOOR: Print = [160, 240, 156, 260]
export const WALK: Print = [336, 240, 416, 88]
export const HATCH: Print = [336, 344, 416, 52]
export const SODIUM: Print = [336, 408, 416, 88]
export const CHEVRON: Print = [892, 8, 52, 216]
export function distancePlate(i: number): Print {
  return [768 + (i % 3) * 84, 236 + Math.floor(i / 3) * 90, 72, 76]
}

/** Small painted details of one particular underpass. All signs are artwork
 * on the fittings, already oriented to the face a driver or worker sees. */
export function tunnelPrints() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const rnd = mulberry32(0xd070b4)
  const rect = (x: number, y: number, w: number, h: number, ink: Ink) => {
    ctx.fillStyle = ink
    ctx.fillRect(x, y, w, h)
  }
  function text(label: string, x: number, y: number, size: number, ink: string) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = ink
    ctx.font = 'bold ' + size + 'px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'
    ctx.fillText(label, x, y)
  }
  function panel(tile: Print, paint: (w: number, h: number) => void) {
    const [x, y, w, h] = tile
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    paint(w, h)
    ctx.restore()
  }
  rect(0, 0, 1024, 512, '#172125')
  rect(952, 0, 72, 65, '#fff')
  // An old municipal ceramic mural under the canal. Vermilion bridge,
  // stepping roofs, reflected lanterns and overlapping seigaiha fans.
  panel(MOSAIC, (w, h) => {
    rect(0, 0, w, h, '#143b48')
    rect(0, 9, w, 3, '#c6a567')
    ctx.fillStyle = '#e2a35f'
    ctx.beginPath(); ctx.arc(677, 74, 44, 0, Math.PI * 2); ctx.fill()
    for (let x = 0; x < w; x += 32) {
      const y = 58 + rnd() * 66
      rect(x, y, 30, 156 - y, '#24555c')
      rect(x + 4, y - 5, 23, 6, '#34636a')
      for (let j = 0; j < 3; j++) if (rnd() < .55) rect(x + 5, y + 8 + j * 13, 12, 4, '#9aaf93')
    }
    for (let i = 0; i < 3; i++) {
      const x = -56 + i * 326
      ctx.lineWidth = 12
      ctx.strokeStyle = '#c36440'
      ctx.beginPath()
      ctx.moveTo(x, 145); ctx.quadraticCurveTo(x + 163, 40, x + 326, 145); ctx.stroke()
      ctx.lineWidth = 3
      ctx.strokeStyle = '#edbe76'
      ctx.beginPath()
      ctx.moveTo(x, 125); ctx.quadraticCurveTo(x + 163, 20, x + 326, 125); ctx.stroke()
      for (let j = 1; j < 14; j++) {
        const f = j / 14
        rect(x + 326 * f, 121 - 210 * f * (1 - f), 4, 27, '#dc8550')
      }
    }
    rect(0, 152, w, 64, '#145468')
    for (let y = 158; y < 254; y += 20) {
      for (let x = y % 40 === 38 ? 0 : -28; x < w + 35; x += 56) {
        for (const radius of [28, 21, 14, 7]) {
          ctx.beginPath(); ctx.arc(x, y, radius, Math.PI, 2 * Math.PI)
          ctx.fillStyle = '#186376'; ctx.fill()
          ctx.strokeStyle = '#89bdb0'; ctx.lineWidth = 2.8; ctx.stroke()
        }
      }
    }
    rect(270, 20, 324, 121, '#eed596')
    rect(273, 23, 318, 115, '#173443')
    text('道 頓 堀', 432, 68, 68, '#ffe2a6')
    text('D Ō T O N B O R I', 432, 117, 18, '#dfc088')
    for (let x = 0; x < w; x += 12) rect(x, 0, 1, h, '#08181e55')
    for (let y = 0; y < h; y += 12) rect(0, y, w, 1, '#08181e55')
    rect(0, h - 9, w, 3, '#d7b370')
  })
  panel(PHONE, (w, h) => {
    rect(0, 0, w, h, '#6d251a')
    rect(6, 7, w - 12, h - 14, '#bd482d')
    rect(12, 16, w - 24, 82, '#f2dcb2')
    text('非常', 68, 39, 32, '#552922')
    text('電話', 68, 75, 32, '#552922')
    text('☎', 68, 148, 80, '#ffe9bb')
    rect(20, 207, 54, 7, '#611f16')
    rect(99, 121, 13, 38, '#ece4ca')
    for (let i = 0; i < 5; i++) rect(22, 222 + 4 * i, 50, 2, '#541e18')
  })
  panel(DOOR, (w, h) => {
    rect(0, 0, w, h, '#142027')
    rect(6, 6, w - 12, h - 6, '#697677')
    rect(10, 11, w - 20, h - 11, '#43595a')
    rect(24, 24, w - 48, 69, '#13252b')
    for (let i = 0; i < 5; i++) rect(30, 30 + 12 * i, w - 60, 7, '#566761')
    rect(33, 110, 90, 36, '#c6bda3')
    text('機械室', 78, 129, 22, '#293231')
    rect(111, 157, 17, 47, '#212a29')
    rect(93, 164, 30, 6, '#daba84')
    for (let i = 0; i < 6; i++) rect(34, 202 + 6 * i, 88, 3, '#253638')
  })
  panel(WALK, (w, h) => {
    rect(0, 0, w, h, '#7b807b')
    for (let j = 0; j < w; j += 104) {
      rect(j, 0, 4, h, '#252928')
      rect(j + 4, 0, 2, h, '#adb0a1')
    }
    rect(0, 5, w, 15, '#1e2827')
    for (let j = 0; j < w; j += 6) rect(j, 5, 2, 15, '#687173')
    rect(0, h - 14, w, 7, '#e1cfa0')
    for (let i = 0; i < 1200; i++) rect(rnd() * w, rnd() * h, 2, 2, rnd() < .5 ? '#0f363223' : '#f7eed21f')
  })
  panel(HATCH, (w, h) => {
    rect(0, 0, w, h, '#283331')
    for (let i = 0; i < 22; i++) rect(5 + i * 19, 3, 10, h - 6, '#101719')
    rect(0, 0, w, 4, '#62746a')
  })
  panel(SODIUM, (w, h) => {
    rect(0, 0, w, h, '#413931')
    rect(8, 8, w - 16, h - 16, '#975e2c')
    for (const y of [17, 48]) {
      rect(18, y, w - 36, 24, '#ffb358')
      rect(29, y + 4, w - 58, 12, '#ffe7b0')
    }
    for (const x of [48, 368]) rect(x, 6, 6, h - 12, '#765437')
  })
  panel(CHEVRON, (w, h) => {
    rect(0, 0, w, h, '#171f21')
    for (let y = 0; y < h + 48; y += 58) {
      ctx.fillStyle = '#e1a751'
      ctx.beginPath()
      ctx.moveTo(0, y); ctx.lineTo(w, y - 35); ctx.lineTo(w, y - 7); ctx.lineTo(0, y + 28); ctx.fill()
    }
  })
  for (let i = 0; i < 9; i++) panel(distancePlate(i), (w, h) => {
    rect(0, 0, w, h, '#17252c')
    rect(3, 3, w - 6, h - 6, '#e6d9ac')
    rect(6, 7, w - 12, 15, '#18575c')
    text('J L   2 0', w / 2, 15, 11, '#fff7df')
    text(String(i + 1).padStart(2, '0'), w / 2, 49, 42, '#1b2625')
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}
