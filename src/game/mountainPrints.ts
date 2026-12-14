import * as THREE from 'three'
import type { MOUNTAIN_STOPS, mountainRecipe } from './mountainStopsLayout'

type Place = typeof MOUNTAIN_STOPS[number]['place']
type Print = ReturnType<typeof mountainRecipe>['panels'][number]['print']
const row = { koyasan: 0, 'shirakawa-go': 1, karuizawa: 2 }
const size = 512

// 4 px of printed bleed around each plate. The unprinted wood samples
// the white reserve at the bottom right, including at the first mip levels.
function tile(place: Place, print: Print) {
  const y = row[place] * 168
  if (print === 'postal') return [272, 351, 86, 100]
  if (print === 'fascia') return [272, 12 + row[place] * 64, 230, 41]
  return [6, y + 6, 250, 146]
}

export function printUV(place: Place, print: Print, u: number, v: number) {
  const [x, y, w, h] = tile(place, print)
  return [(x + u * w) / size, 1 - (y + (1 - v) * h) / size]
}

/** Small rail travel prints, drawn directly on a single press sheet. The
 * large shapes survive the approach. At a stop the second colour, the
 * folds of the mountains and the windows in the village become readable. */
export function mountainPrints() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  const cream = '#fff2ca'
  const ink = '#253338'
  const vermilion = '#c74623'
  function rect(x: number, y: number, w: number, h: number, col: string) {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  function shape(col: string, ...xy: number[]) {
    c.fillStyle = col
    c.beginPath()
    for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
    c.fill()
  }
  function text(s: string, size: number, x: number, y: number, w: number, color: string) {
    c.fillStyle = color
    c.font = 'bold ' + size + 'px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(s, x, y, w)
  }
  rect(0, 0, size, size, 'white')
  for (const place of Object.keys(row) as Place[]) {
    const i = row[place]
    const [x, y, w, h] = tile(place, 'poster')
    const dark = ['#19443b', '#2f4055', '#245051'][i]
    const gold = ['#dc7734', '#b44330', '#d09034'][i]
    c.save()
    c.translate(x, y)
    rect(-4, -4, w + 8, h + 8, cream)
    rect(5, 5, 240, 136, ['#efbb7f', '#93bdcf', '#91ced3'][i])
    c.beginPath()
    c.rect(5, 5, 240, 136)
    c.clip()
    c.fillStyle = i === 1 ? cream : '#ce4d2a'
    c.beginPath()
    c.arc(143, 31, 17, 0, 2 * Math.PI)
    c.fill()
    shape('#719990', 0, 95, 29, 68, 61, 93, 128, 41, 154, 60, 201, 22, 251, 74, 251, 150, 0, 150)
    shape('#406c6b', 0, 124, 76, 80, 119, 68, 191, 91, 254, 53, 254, 147, 0, 147)
    shape(i === 1 ? '#f3e8ce' : '#cda05e', 0, 98, 102, 122, 224, 89, 251, 86, 251, 152, 0, 152)
    for (const [px, ph] of [[231, 110], [208, 83], [219, 94], [81, 49], [68, 34]]) {
      const t = 125 - ph
      rect(px - 1.5, t, 3, ph, dark)
      shape(dark, px, t, px - 14, 111, px + 13, 105)
    }
    if (i === 1) {
      for (const [a, b] of [[91, 76], [142, 64]]) {
        rect(a - 19, b + 30, 52, 24, '#8e5435')
        shape(ink, a, b - 12, a + 27, b - 14, a + 42, b + 33, a - 22, b + 34)
        shape('#cc8b52', a, b - 4, a + 17, b + 31, a - 17, b + 31)
        shape(cream, a, b - 12, a + 25, b - 14, a + 42, b + 26, a + 37, b + 21, a + 24, b + 24, a + 12, b + 18)
        for (let k = -1; k < 2; k++) rect(a + k * 12 - 2, b + 37, 7, 12, '#ffc366')
      }
    } else if (i === 0) {
      shape(cream, 25, 150, 145, 84, 139, 107, 124, 112, 120, 144)
      for (const px of [84, 98, 166, 189, 201]) {
        rect(px - 3, 5, 7, 121 - px % 18, '#58362a')
        shape(dark, px, -10, px - 25, 70, px + 27, 62)
      }
    } else {
      shape('#63929c', 34, 121, 93, 109, 156, 118, 251, 101, 251, 147, 0, 147)
      for (let k = 0; k < 5; k++) rect(115 + k * 13, 119 + k * 4, 33, 2, cream)
      rect(127, 79, 45, 28, cream)
      shape(vermilion, 121, 83, 142, 58, 161, 58, 181, 83)
      for (let k = 0; k < 3; k++) rect(132 + k * 13, 87, 8, 15, dark)
    }
    rect(16, 5, 41, 110, cream)
    const name = ['高野山', '五箇山', '軽井沢'][i]
    for (let j = 0; j < 3; j++) text(name[j], 31, 37, 25 + j * 33, 34, dark)
    rect(25, 115, 22, 22, gold)
    text('旅', 17, 36, 126, 19, cream)
    c.restore()
    const [fx, fy, fw, fh] = tile(place, 'fascia')
    rect(fx - 4, fy - 4, fw + 8, fh + 8, dark)
    rect(fx, fy, fw, fh, cream)
    for (const margin of [7, fw - 10]) rect(fx + margin, fy + 5, 3, fh - 10, gold)
    text(['山 の 茶 屋', '五 平 餅', '待 合 室'][i], 34, fx + fw / 2, fy + fh / 2, fw - 36, dark)
  }
  const [x, y, w, h] = tile('karuizawa', 'postal')
  rect(x - 4, y - 4, w + 8, h + 8, cream)
  text('〒', 58, x + 43, y + 35, w - 9, vermilion)
  for (let j = 0; j < 3; j++) rect(x + 11, y + 68 + 8 * j, 63, 3, ink)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
