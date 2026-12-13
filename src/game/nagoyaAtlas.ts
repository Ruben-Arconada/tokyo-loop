import * as THREE from 'three'
import { drawTraveller } from './travellerArt.ts'
import { SHOPS } from './nagoyaLayout.ts'

const paper = '#fff3d3',
  ink = '#242331',
  navy = '#193953',
  mint = '#137e79'
const red = '#a13529',
  gold = '#efac3d'
const pigments = [red, mint, '#da8131', '#44658e', '#e3b848', '#a8ab78', '#d5523c', '#458497']
const gothic = '"Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP",sans-serif'
const mincho = '"Hiragino Mincho ProN","Yu Mincho",serif'

/** One shared print sheet. Leave a bleed around each illuminated panel. */
export function nagoyaAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const c = canvas.getContext('2d')!
  const rect = (x: number, y: number, w: number, h: number, color: string | CanvasGradient) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function shade(x: number, y: number, w: number, h: number, a: string, b: string) {
    const grad = c.createLinearGradient(x, y, x, y + h)
    grad.addColorStop(0, a)
    grad.addColorStop(1, b)
    rect(x, y, w, h, grad)
  }
  function dot(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
    c.fill()
  }
  function text(s: string, x: number, y: number, size: number, width: number, color: string, font = gothic) {
    c.fillStyle = color
    c.font = '900 ' + size + 'px ' + font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(s, x, y, width)
  }
  function logo(x: number, y: number) {
    dot(x, y, 24, 24, mint)
    dot(x + 6, y - 7, 9, 9, '#ffc64c')
    c.fillStyle = '#fffef3'
    c.beginPath()
    c.moveTo(x - 23, y + 1)
    c.quadraticCurveTo(x - 6, y - 5, x + 1, y + 4)
    c.quadraticCurveTo(x + 7, y, x + 22, y - 3)
    c.lineTo(x + 3, y + 14)
    c.closePath()
    c.fill()
  }

  // The mark repeats on the return fascia facing inbound drivers.
  shade(0, 0, 400, 72, '#fffefa', '#e5f4e3')
  rect(0, 0, 400, 10, mint)
  rect(0, 63, 400, 10, mint)
  rect(0, 57, 400, 5, gold)
  logo(42, 34)
  text('朝 つ ば め', 181, 35, 44, 203, navy)
  rect(305, 10, 78, 47, mint)
  text('24h', 344, 36, 36, 69, '#fffaf1')
  for (const [x, w, base, fg, title, seal] of [
    [400, 224, '#fff0c8', ink, 'きしめん', '名駅'],
    [624, 200, red, paper, '名古屋 駅弁', '味'],
    [824, 200, '#283f65', '#fff5dc', '新聞・雑誌', '駅売'],
  ] as const) {
    shade(x, 0, w, 72, base, base)
    for (const y of [5, 64]) rect(x, y, w, 3, gold)
    rect(x + 12, 15, 37, 42, fg === ink ? red : paper)
    text(seal, x + 30, 36, 23, 32, fg === ink ? paper : red, mincho)
    text(title, x + w / 2 + 21, 37, 39, w - 67, fg, x === 824 ? gothic : mincho)
  }

  function drinks(x: number, y: number, count: number, seed: number) {
    for (let i = 0; i < count; i++) {
      const px = x + i * 15
      const col = pigments[(Math.floor(i / 2) + seed) % 8]
      const bottle = (i + seed) % 3 === 1
      if (bottle) {
        rect(px + 3, y - 4, 5, 6, col)
        rect(px + 1, y, 9, 3, paper)
      }
      rect(px, y + 2, 11, 19, col)
      rect(px + 9, y + 2, 2, 18, '#21152e50')
      rect(px + 1, y + 3, 2, 16, '#fff5cf88')
      rect(px, y + 19, 11, 2, '#432b2488')
      rect(px + 1, y + 6, 9, 8, paper)
      text(['茶', '水', '梅', '缶', '桃'][Math.floor(i / 2) % 5], px + 5.4, y + 10, 7, 8, col)
    }
  }
  // Alternate ranks of chilled bottles and packaged foods. Each row catches a fluorescent strip.
  shade(0, 74, 312, 188, '#accacb', '#38374a')
  for (let j = 0; j < 5; j++) {
    const y = 85 + 34 * j
    rect(0, y - 8, 312, 3, '#fffce4')
    drinks(6, y, 20, j * 3)
    rect(0, y + 22, 312, 5, '#ece8d1')
    for (let k = 0; k < 10; k++) rect(8 + 30 * k, y + 22, 14, 4, k % 3 ? gold : red)
  }
  for (const x of [3, 104, 207, 306]) {
    rect(x, 74, 5, 188, '#334444')
    rect(x, 74, 1, 188, '#c7e9ed')
  }
  shade(0, 74, 312, 51, '#263039af', '#26303900')
  shade(0, 217, 312, 45, '#221d2700', '#221d27aa')
  // Kitchen tiles, a chalkboard and rows of porcelain bowls.
  shade(312, 74, 232, 188, '#c88a50', '#452b2a')
  for (let i = 0; i < 12; i++) rect(312 + i * 20, 74, 1, 188, '#37212a80')
  for (let i = 0; i < 10; i++) rect(312, 76 + 20 * i, 232, 1, '#37212a80')
  rect(335, 84, 185, 69, '#332121')
  for (let k = 0; k < 8; k++) {
    const x = 339 + k * 22
    rect(x, 88, 19, 59, paper)
    const word = ['海老天', 'かけ', 'きつね', 'たまご', 'みそ', '山菜', 'わかめ', '特製'][k]
    ;[...word].forEach((ch, i) => text(ch, x + 10, 96 + i * 15, 14, 16, ink, mincho))
    text(String([650, 480, 520, 530, 600, 620, 510, 720][k]), x + 10, 139, 9, 18, red)
  }
  for (let j = 0; j < 8; j++) {
    for (let k = 0; k < 4; k++) dot(329 + j * 28, 196 - k * 6, 12, 5, k % 2 ? '#ffebc1' : '#dac8a3')
  }
  rect(314, 201, 228, 9, ink)
  shade(312, 78, 232, 31, '#32191c8d', '#30171d00')
  // Newspaper columns and illustrated covers on a sloping magazine rack.
  rect(544, 74, 200, 188, '#302833')
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 5; i++) {
      const x = 548 + i * 39,
        y = 79 + j * 59 + ((i * j) % 3)
      const col = pigments[(i + j * 3) % 8]
      rect(x, y, 36, 55, j ? col : '#f1e7d2')
      text(
        [
          ['中部日報', '朝の便', '東都', '名駅新報', '夕刊'],
          ['旅', '釣・川', '週刊', '花', '鉄道'],
          ['山と海', '食卓', 'SPORT', '音楽', '旅路'],
        ][j][i],
        x + 18,
        y + 11,
        15,
        34,
        j ? paper : ink,
      )
      if (!j) {
        for (let k = 0; k < 8; k++) for (let n = 0; n < 6; n++) rect(x + 3 + k * 4, y + 22 + n * 5, 1.8, 4, ink)
        rect(x + 12, y + 23, 21, 17, col)
      } else {
        if ((i + j) % 3 === 0) {
          dot(x + 22, y + 26, 6, 6, gold)
          for (let k = 1; k < 35; k++) {
            const peak = 29 + Math.abs(k - 13) * 0.75
            rect(x + k, y + peak, 1, 55 - peak, navy)
            if (peak < 34) rect(x + k, y + peak, 1, 4, paper)
          }
        } else {
          dot(x + 16, y + 29, 9, 10, '#f8cea1')
          dot(x + 15, y + 25, 10, 5, ink)
          rect(x + 7, y + 39, 19, 14, navy)
          for (const x0 of [x + 13, x + 19]) dot(x0, y + 31, 1, 1, ink)
        }
        for (const yy of [26, 31, 37, 42]) rect(x + 2, y + yy, 5, 2, paper)
        rect(x + 26, y + 22, 6, 25, gold)
      }
    }
    rect(544, 130 + j * 59, 200, 6, '#a08762')
    rect(544, 130 + j * 59, 200, 1, paper)
  }
  for (const x of [744, 884]) {
    const alt = x === 884
    shade(x, 74, 140, 188, alt ? '#cf4034' : '#e6efee', alt ? '#8f292b' : '#9db2b6')
    rect(x + 6, 82, 128, 109, navy)
    for (let j = 0; j < 3; j++) {
      const y = 86 + j * 35
      shade(x + 9, y, 122, 25, '#fefffa', '#c9dee0')
      drinks(x + 11, y + 2, 8, j + (alt ? 4 : 0))
      for (let k = 0; k < 8; k++) dot(x + 16 + k * 15, y + 29, 4, 2, k < 5 ? '#86def7' : '#ffa25a')
    }
    text(alt ? '朝の珈琲' : '名水日和', x + 45, 209, 17, 75, alt ? paper : navy)
    rect(x + 86, 196, 42, 27, ink)
    rect(x + 89, 199, 22, 6, '#b3d590')
    dot(x + 117, 213, 6, 6, '#cfb575')
    rect(x + 18, 229, 105, 19, navy)
    rect(x + 22, 231, 96, 7, '#3f505b')
    rect(x + 6, 253, 127, 7, ink)
  }
  for (const [i, row] of [11, 5, 12, 13].entries()) {
    const x = 52 + 104 * i
    c.save()
    c.beginPath()
    c.rect(x - 48, 266, 96, 130)
    c.clip()
    c.translate(x - 64, 253)
    drawTraveller(c, row, 0, false)
    c.restore()
    const base = [mint, navy, red, navy][i]
    const y = [321, 317, 317, 328][i]
    for (const a of [-10, 8]) rect(x + a, y, 3, 17, paper)
    rect(x - 12, y + 9, 24, 64, base)
    rect(x + 1, y + 13, 10, 5, paper)
    if (i === 2) rect(x - 11, y - 32, 22, 3, paper)
  }

  // Bentō in lacquer trays, with rice, plum, sesame and cutlet.
  rect(416, 264, 200, 132, '#60262a')
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 3; i++) {
      const x = 420 + 66 * i,
        y = 268 + 64 * j
      rect(x, y, 60, 58, ink)
      rect(x + 3, y + 3, 24, 51, '#fff2d6')
      for (let n = 0; n < 17; n++) dot(x + 6 + ((n * 7) % 19), y + 6 + ((n * 11) % 44), 1, 0.6, '#775f47')
      dot(x + 15, y + 26, 6, 6, '#ac342e')
      rect(x + 29, y + 3, 28, 51, '#6a8a43')
      for (let n = 0; n < 4; n++) {
        dot(x + 41, y + 8 + n * 9, 13, 6, '#a45025')
        dot(x + 41, y + 6 + n * 9, 12, 3, '#ed9f4b')
      }
      dot(x + 38, y + 46, 6, 6, gold)
      dot(x + 49, y + 46, 5, 5, red)
    }
  for (let i = 0; i < 4; i++) {
    const x = 618 + i * 49
    shade(x, 264, 47, 114, '#16263d', '#344f64')
    rect(x + 6, 264, 5, 114, '#11233665')
    c.save()
    c.translate(x + 24, 323)
    c.scale(0.82, 1.9)
    text('きしめん'[i], 0, 0, 45, 46, paper, mincho)
    c.restore()
    rect(x, 365, 47, 3, '#bcac88')
  }
  shade(816, 264, 208, 132, '#764736', '#3e2e30')
  for (let i = 0; i < 17; i++) {
    rect(816 + i * 12, 264, 3, 132, '#c28a574f')
    rect(825 + i * 12, 264, 2, 132, '#24192580')
  }
  for (const [i, s] of SHOPS.entries()) {
    const x = i * 96
    const base = [mint, navy, navy, red, red][i]
    rect(x, 400, 96, 112, base)
    rect(x + 5, 405, 86, 102, paper)
    text(s.label, x + 48, 422, 21, 81, ink, mincho)
    dot(x + 48, 458, 36, 21, base)
    dot(x + 48, 455, 30, 15, '#f5e1b4')
    if (s.id === 'store') {
      dot(x + 48, 458, 28, 21, mint)
      for (let j = 0; j < 28; j++) rect(x + 45 - j * 0.65, 443 + j, 7 + j * 1.3, 1, paper)
      rect(x + 40, 455, 16, 16, ink)
    } else if (s.id === 'press') {
      rect(x + 26, 440, 44, 33, ink)
      rect(x + 29, 443, 38, 28, paper)
      text('中部日報', x + 48, 449, 9, 36, ink)
      for (let i = 0; i < 8; i++) rect(x + 32 + i * 4, 455, 2, 12, ink)
      rect(x + 34, 456, 12, 8, navy)
    } else if (s.id === 'soda') {
      dot(x + 48, 458, 29, 17, mint)
      drinks(x + 27, 449, 3, 1)
    } else if (s.id === 'bento') {
      for (let j = 0; j < 4; j++) rect(x + 27 + 11 * j, 446, 9, 20, '#a65c29')
    } else {
      for (let j = 0; j < 5; j++) dot(x + 32 + j * 8, 458 - (j % 2) * 6, 5, 4, j % 2 ? '#64824c' : '#d58537')
    }
    text(s.price + '円', x + 48, 494, 21, 76, red)
  }
  shade(480, 400, 170, 112, '#aecfd1', '#526669')
  for (let x = 484; x < 647; x += 33) rect(x, 400, 2, 112, '#788585')
  for (let y = 403; y < 512; y += 27) rect(480, y, 170, 2, '#788585')
  rect(650, 400, 136, 112, paper)
  logo(718, 436)
  text('24h', 718, 485, 41, 103, mint)
  // Three little bowls seen just above counter height, with spring onions.
  for (let j = 0; j < 3; j++) {
    const x = 815 + j * 55
    dot(x, 471, 21, 22, '#72503c')
    dot(x, 466, 23, 19, '#ddd3b7')
    dot(x, 466, 22, 13, '#324463')
    dot(x, 461, 24, 13, '#fff1c4')
    dot(x, 456, 24, 10, '#974d2e')
    for (let i = 0; i < 4; i++) dot(x - 13 + i * 5, 455 + (i % 2) * 4, 5, 3, i % 2 ? '#759751' : '#f3c06e')
    dot(x + 9, 456, 8, 6, '#ffe7c0')
    dot(x + 10, 455, 4, 4, '#ed923c')
  }
  rect(960, 400, 64, 112, '#ffffff')
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 2
  map.name = 'nagoya-shops'
  return map
}
