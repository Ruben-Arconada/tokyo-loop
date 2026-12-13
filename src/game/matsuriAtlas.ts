import * as THREE from 'three'
import { STALLS, type MatsuriStall } from './matsuriLayout.ts'
import { drawTraveller } from './travellerArt.ts'

// One strip per yatai. Inset samples leave gutters for bilinear filtering.
// The lights and the timber grain are painted once, never updated at dusk.
type Ctx = CanvasRenderingContext2D
const fabrics = ['#b52e23', '#263e60', '#ca5422', '#13706c']
const paper = '#fff2c2'
const ink = '#301e23'
const font = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif'

function strip(c: Ctx, s: MatsuriStall, i: number) {
  function box(x: number, y: number, w: number, h: number, color: string | CanvasGradient) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function dot(x: number, y: number, r: number, color: string) {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }
  function wash(x: number, y: number, w: number, h: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, y + h)
    colors.forEach((v, j) => g.addColorStop(j / (colors.length - 1), v))
    box(x, y, w, h, g)
  }
  function text(str: string, x: number, y: number, px: number, color: string, width: number) {
    c.font = '900 ' + px + 'px ' + font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = color
    c.fillText(str, x, y, width)
  }
  const cloth = fabrics[i]
  // Noren, a dyed panel per character with a selvedge and two shop crests.
  wash(0, 0, 256, 64, '#201726', cloth, cloth, cloth)
  box(0, 56, 256, 2, '#efbb7f')
  for (const x of [18, 238]) {
    dot(x, 31, 14, paper)
    dot(x, 31, 11, cloth)
    for (let j = 0; j < 5; j++) dot(x + 6 * Math.cos(1.256 * j), 31 + 6 * Math.sin(1.256 * j), 3, paper)
    dot(x, 31, 2, paper)
  }
  Array.from(s.label).forEach((ch, j) => {
    const x = 56 + 48 * j
    text(ch, x + 1, 36, 44, '#432120', 44)
    text(ch, x, 34, 44, paper, 44)
  })
  for (const x of [32, 80, 128, 176, 224]) {
    box(x - 3, 4, 4, 57, '#1b111c3b')
    c.clearRect(x - 1, 18, 2, 47)
  }
  if (i < 2) {
    // Two kitchen interiors shared in pairs. Their other two slots hold the village.
    wash(0, 68, 256, 116, '#6d311e', '#ffca72', '#b85b29', '#663225', '#311e23')
    for (let x = 2; x < 256; x += 16) {
      box(x, 68, 1, 116, '#42151f66')
      box(x + 1, 68, 1, 116, '#fff2ab40')
    }
    const menu = ['お茶', '甘酒', '本日', '名物', 'ラムネ', '冷茶', '麦茶']
    for (const [k, x] of [12, 35, 58, 81, 183, 206, 229].entries()) {
      box(x + 2, 79, 17, 45, '#57201160')
      box(x, 77, 16, 44, paper)
      Array.from(menu[k]).forEach((ch, j) => text(ch, x + 8, 85 + 13 * j, 11, ink, 13))
    }
    for (let j = 0; j < 11; j++) {
      const x = 9 + 10 * j,
        h = 12 + ((j * 7) % 11)
      const col = ['#53411d', '#763022', '#28413c'][(i + j) % 3]
      box(x, 161 - h, 8, h, col)
      box(x + 2, 154 - h, 4, 9, col)
      box(x + 1, 163 - h, 6, 6, '#efcc8b')
      box(x + 1, 153 - h, 5, 2, '#cb7752')
    }
    for (const x of [150, 199]) {
      wash(x, 139, 39, 22, '#412226', '#e6a976', '#5e3a32')
      box(x - 2, 136, 43, 3, '#f9d99c')
      box(x + 14, 132, 11, 4, ink)
    }
    box(0, 160, 256, 6, '#452126')
    box(0, 160, 256, 2, '#ef9b57')
  } else if (i === 2) {
    // Warm shoji with uneven panes, cedar lattice and the shadow of a branch.
    wash(0, 68, 124, 116, '#45221e', '#ffcc7b', '#ffe3a0', '#b86136')
    for (let k = 0; k < 8; k++) {
      box(5 + 14 * k, 76, 13, 98, k % 3 === 0 ? '#ffebc840' : '#94191415')
    }
    c.save()
    c.translate(25, 175)
    c.rotate(-0.43)
    box(0, -69, 2, 70, '#71342181')
    for (let k = 0; k < 6; k++) {
      c.save()
      c.translate(1, -k * 10 - 8)
      c.rotate(k % 2 === 0 ? 0.85 : -0.85)
      box(-1, -18, 2, 20, '#602e1c66')
      dot(1, -19, 5, '#4e281d61')
      c.restore()
    }
    c.restore()
    for (let k = 0; k <= 8; k++) box(4 + k * 14, 71, k % 4 === 0 ? 5 : 1.75, 110, '#482221')
    for (let k = 0; k < 6; k++) box(2, 73 + k * 20, 120, k % 5 === 0 ? 6 : 2, '#43221a')
    // The other half holds a pair of solid sliding doors with a glazed transom.
    wash(128, 68, 128, 116, '#321c23', '#a45a30', '#663528', '#432326')
    for (const x of [133, 193]) {
      box(x, 76, 56, 32, '#df9f60')
      box(x, 88, 56, 2, '#583021')
      for (let j = 0; j < 7; j++) {
        box(x + j * 8, 76, 3, 102, '#41231c')
        box(x + 3 + j * 8, 109, 1, 69, '#e1ab693e')
      }
      box(x, 110, 56, 4, ink)
      box(x, 163, 56, 3, ink)
      box(x, 134, 56, 3, '#56281b')
    }
    box(187, 68, 8, 116, '#281d22')
    for (const x of [181, 197]) box(x, 121, 3, 10, '#edc28a')
  } else {
    // Small family counters. The crests are stamped into the fabric.
    for (let j = 0; j < 2; j++) {
      const x = j * 128
      const dye = j === 0 ? '#993b37' : '#2b5b51'
      wash(x, 68, 128, 56, '#311e25', dye, dye, dye)
      box(x, 115, 128, 2, '#ebb976')
      text(j === 0 ? '焼きいも' : '甘 酒', x + 64, 96, 31, paper, 105)
      for (const d of [6, 34, 64, 94, 122]) {
        box(x + d, 72, 3, 47, '#140f202e')
        c.clearRect(x + d, 106, 1.3, 18)
      }
      // Produce basket and cups on a tray, visible above the counter edge.
      for (let k = 0; k < 6; k++) {
        const u = x + 14 + k * 20
        if (j === 0) {
          dot(u, 151, 10, '#762d25')
          dot(u - 3, 148, 8, '#ce6943')
          dot(u - 4, 145, 5, '#ffb749')
        } else {
          wash(u - 8, 139, 17, 21, '#fff2bd', '#d3c59e', '#9b6b4a')
          box(u - 8, 144, 17, 3, '#334d64')
          box(u - 7, 137, 15, 3, '#965033')
        }
      }
      wash(x + 1, 158, 126, 24, '#edb573', '#af6136', '#452421')
      for (let k = 0; k < 15; k++) box(x + 4 + k * 8, 161, 2, 21, '#542c22')
      box(x + 2, 170, 124, 3, '#bd7940')
    }
  }
  // Counter front, lattice and indigo or vermilion apron.
  wash(0, 188, 256, 76, '#50251e', '#ba7043', '#603122', '#321c1f')
  for (let x = 0; x < 256; x += 12) {
    box(x, 188, 2, 76, '#26191b')
    box(x + 2, 188, 1, 76, '#ffc58688')
  }
  box(0, 192, 256, 8, '#442526')
  box(0, 192, 256, 2, '#ce7240')
  box(0, 252, 256, 7, '#3e2525')
  box(74, 193, 108, 58, cloth)
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 8; k++) {
      const x = 83 + k * 13 + (j % 2) * 5
      for (const r of [6, 4, 2]) {
        c.beginPath()
        c.arc(x, 230 + j * 7, r, Math.PI, Math.PI * 2)
        c.strokeStyle = '#ffcb885c'
        c.lineWidth = 1
        c.stroke()
      }
    }
  text('飛 騨', 128, 212, 25, paper, 80)
  // Shallow trays viewed from above, with different food at every stand.
  wash(0, 268, 256, 56, '#49241b', '#b66839', '#47201f')
  for (let j = 0; j < 3; j++) {
    const x = 4 + j * 84
    box(x, 271, 79, 49, '#f8cb85')
    box(x + 2, 273, 75, 45, '#402423')
    for (let k = 0; k < 6; k++) {
      const u = x + 8 + 12 * k
      if (i < 2) box(u, 275, 2, 41, '#ffe5ae')
      for (let n = 0; n < 3; n++) {
        const y = 281 + n * 11
        if (i === 2) {
          for (let b = 0; b < 4; b++) box(u + Math.cos(b + n) * 3, y + b * 2, 8, 2, b === n ? '#fbd980' : '#d06a26')
          dot(u, y, 2, k % 2 ? '#699246' : '#e04b28')
        } else {
          dot(u, y, 5.7, ['#b74b26', '#ffdb8d', '', '#de8425'][i])
          dot(u - 1, y - 2, 2, i === 0 ? '#ed9e4c' : paper)
        }
      }
    }
  }
  // Vertical festival banner and the little wooden price board.
  wash(0, 328, 52, 130, cloth, cloth, '#331e29')
  box(4, 331, 1, 120, '#ebc184')
  box(47, 331, 1, 120, '#ebc184')
  Array.from('高山祭').forEach((ch, j) => text(ch, 26, 351 + j * 36, 33, paper, 40))
  box(209, 328, 47, 130, ink)
  wash(212, 331, 41, 123, paper, '#edb573')
  Array.from(s.label).forEach((ch, j) => text(ch, 232, 344 + j * 22, 21, ink, 36))
  text('¥' + s.price, 232, 438, 21, '#aa271c', 38)
  if (i < 2) {
    // A full wrap for an eight-sided paper chōchin. Both faces carry the seal.
    const red = i % 2 === 0
    wash(
      56,
      328,
      72,
      130,
      ...(red
        ? ['#5b161c', '#ee3422', '#ff7138', '#ed3321', '#691622']
        : ['#985032', '#ffcd75', '#fff3b7', '#ffc268', '#9c492c']),
    )
    for (let y = 336; y < 454; y += 5) box(56, y, 72, 1, '#48171b5e')
    for (const x of [56, 92]) {
      box(x, 330, 1, 122, '#6d251953')
      c.save()
      c.translate(x + 18, 394)
      c.scale(0.44, 1)
      dot(0, 0, 33, red ? '#861c21' : '#c53c24')
      text('祭', 0, 2, 54, paper, 56)
      c.restore()
    }
    for (const y of [328, 446]) box(56, y, 72, 12, '#261922')
  } else if (i === 2) {
    // Chrysanthemums in a terracotta pot. The silhouette stays cut out.
    for (let k = 0; k < 12; k++) {
      const x = 67 + 10 * (k % 6),
        y = 348 + (k % 4) * 11 + Math.sin(k * 13) * 8
      box(x, y, 2, 425 - y, '#3b5b39')
      dot(x, y + 21, 9, k % 2 ? '#465e3e' : '#788244')
      dot(x + 3, y + 13, 5, '#7d973e')
      dot(x, y, 8, k % 3 ? '#ffc869' : '#faf2d0')
      dot(x, y, 3, '#c8571b')
    }
    wash(69, 417, 46, 38, '#5b3325', '#b4653a', '#582f29')
    box(64, 414, 56, 9, '#c68153')
    box(69, 438, 46, 2, '#ecc291')
  } else {
    // A small print on the side wall, indigo ridges and a red sun.
    box(56, 328, 72, 130, '#332225')
    wash(60, 333, 64, 120, paper, '#dea973')
    dot(100, 393, 17, '#cc5030')
    for (const [x, y, t] of [
      [61, 415, '#67797e'],
      [104, 429, '#375263'],
      [71, 447, '#303a4d'],
    ] as const) {
      for (let k = 62; k <= 121; k++) {
        const at = y - 14 + Math.abs(k - x) * 0.57
        if (at < 449) box(k, at, 1.3, 449 - at, t)
      }
    }
    text('飛 騨', 92, 356, 23, ink, 52)
  }
  // Crop at the waist behind the worktop. Use exactly the cast of the line.
  c.save()
  c.beginPath()
  c.rect(132, 329, 72, 128)
  c.clip()
  c.save()
  c.translate(104, 322)
  drawTraveller(c, [11, 13, 12, 5][i], 0, false)
  c.restore()
  // Work aprons over the same silhouettes and simple folded cotton headbands.
  const bib = [386, 396, 384, 385][i]
  for (const x of [158, 176]) box(x, bib - 7, 3, 18, '#e1cfab')
  box(157, bib + 5, 23, 70, '#eee0bb')
  box(157, bib + 28, 23, 2, cloth)
  dot(168, bib + 17, 7, cloth)
  text('祭', 168, bib + 17, 11, paper, 13)
  if (i === 1) c.clearRect(132, 439, 20, 19)
  if (i > 0) box(i === 1 ? 162 : 157, bib - (i === 1 ? 25 : 29), 22, 4, '#ffeac7')
  c.restore()
  box(0, 464, 22, 48, '#ffffff')
  wash(22, 464, 22, 48, '#a25e31', '#e5ad68', '#7b422a')
  for (let y = 466; y < 510; y += 5) box(22, y, 22, 1, '#59232833')
  wash(44, 464, 64, 48, cloth, cloth, '#2d1f2c')
  for (let x = 46; x < 105; x += 9) {
    box(x, 464, 3, 48, '#160d1c30')
    box(x + 3, 464, 3, 48, '#ffffff12')
  }
  // Rounded bulbs with brass sockets, and silhouettes above the serving trays.
  c.clearRect(109, 463, 52, 49)
  if (i === 0) {
    box(125, 463, 8, 12, ink)
    box(121, 469, 16, 8, '#a86633')
    dot(129, 487, 14, '#ffc056')
    dot(129, 485, 11, '#ffec9f')
    dot(125, 481, 5, '#fffada')
  } else {
    // The bulb is shared, so the other three copies become weathered
    // planks. Fine seams survive at the door without striping from the cab.
    const timber =
      i === 1
        ? ['#8e654d', '#a17a5b', '#946950']
        : i === 2
          ? ['#a17a5e', '#b58c69', '#9e7554']
          : ['#714939', '#865740', '#824e35']
    for (let k = 0; k < 8; k++) {
      const y = 464 + k * 6
      box(110, y, 50, 6, timber[(7 * k + i) % 3])
      box(110, y, 50, 1, '#3922226b')
      box(110, y + 1, 50, 1, '#ffe7c224')
      box(112 + ((k * 7) % 25), y + 3, 14, 1, '#46212424')
      box(112 + ((k * 3) % 7), y + 4, 1, 1, '#44252680')
    }
  }
  c.clearRect(165, 463, 91, 49)
  for (let j = 0; j < 5; j++) {
    const x = 175 + j * 17
    if (i < 2) {
      box(x - 1, 466, 2, 45, '#ebc07f')
      for (let k = 0; k < 3; k++) {
        dot(x, 481 + 12 * k, 7, i === 0 ? '#ab4220' : '#ffce87')
        dot(x - 2, 479 + 12 * k, 3, i === 0 ? '#ec8d41' : paper)
      }
    } else if (i === 2) {
      dot(x, 503, 9, '#db8733')
      box(x - 7, 498, 12, 3, '#ffd678')
      dot(x, 496, 3, '#78a040')
      dot(x - 5, 500, 2, '#b7311c')
    } else if (j < 3) {
      const fish = 184 + 28 * j
      c.fillStyle = '#db7929'
      c.beginPath()
      c.moveTo(fish - 14, 481)
      c.lineTo(fish - 3, 496)
      c.lineTo(fish - 14, 509)
      c.lineTo(fish - 11, 495)
      c.fill()
      dot(fish, 497, 10, '#bc5a28')
      dot(fish, 494, 10, '#eb993d')
      for (const y of [489, 495, 501]) box(fish - 6, y, 4, 2, '#c46824')
      dot(fish + 4, 491, 2, ink)
    }
  }
}

export function matsuriAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const c = canvas.getContext('2d')!
  STALLS.forEach((s, i) => {
    c.save()
    c.translate(i * 256, 0)
    strip(c, s, i)
    c.restore()
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 2
  map.name = 'takayama-yatai'
  return map
}
