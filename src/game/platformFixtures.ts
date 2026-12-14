import * as THREE from 'three'
import { LED_STRIP } from './stationKitRecipe.ts'

/** Reuse the canopy's single anchored box. Each 3.2 m of conduit carries a
 * 1.2 m fluorescent tube, two ceramic sockets and a folded metal reflector. */
export function canopyLighting(showa: boolean) {
  const { width, height, length } = LED_STRIP
  const geometry = new THREE.BoxGeometry(width, height, length)
  if (!showa) {
    const material = new THREE.MeshStandardMaterial({ color: 0xdff2ff, emissive: 0xbfe8ff, emissiveIntensity: 0.1, roughness: 0.5 })
    return { geometry, material }
  }

  // 5 cm per texel along the platform. Keep the gaps dark in both maps.
  const data = new Uint8Array(64 * 2 * 4)
  for (let x = 0; x < 64; x++) {
    const d = Math.abs(x - 31.5)
    const tube = d < 12 ? 0xfffdef : d < 13 ? 0x64645b : d < 15 ? 0xbcb9a7 : 0x292f31
    const shade = d < 15 ? 0x858678 : 0x292f31
    for (const [row, color] of [tube, shade].entries()) {
      data.set([color >> 16, (color >> 8) & 255, color & 255, 255], (row * 64 + x) * 4)
    }
  }
  const map = new THREE.DataTexture(data, 64, 2)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  // Both sides and the underside meet at the same socket, even on a
  // mirrored platform. The top of the housing stays in shadow.
  const { position, uv } = geometry.attributes
  const repeats = Math.round(length / 3.2)
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (position.getZ(i) / length + 0.5) * repeats, position.getY(i) > 0 ? 0.75 : 0)
  }
  const material = new THREE.MeshStandardMaterial({
    map, emissiveMap: map, emissive: 0xfff9ea, emissiveIntensity: 0.1, roughness: 0.55,
  })
  return { geometry, material }
}

// Three live pools use one page. Leave gutters around のりば for mipmaps
// and preserve its original 128 × 48 lettering. The two sides of the
// tracks see different cabinets, with a different enamel ad on each end.
export function platformFixtures(size: readonly [number, number, number], line: number, detailed: boolean) {
  const box = new THREE.BoxGeometry(...size)
  const sign = new THREE.PlaneGeometry(1.5, 0.55)
  const lantern = new THREE.SphereGeometry(0.19, 8, 8)
  const canvas = document.createElement('canvas')
  canvas.width = detailed ? 256 : 128
  canvas.height = detailed ? 256 : 48
  canvas.lang = 'ja'
  const c = canvas.getContext('2d')!
  const rect = (paint: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = paint
    c.fillRect(x, y, w, h)
  }
  const disc = (paint: string, x: number, y: number, r: number) => {
    c.fillStyle = paint
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const label = (paint: string, text: string, x: number, y: number, px: number) => {
    c.font = '700 ' + px + 'px "Hiragino Sans", sans-serif'
    c.textAlign = 'center'
    c.fillStyle = paint
    c.fillText(text, x, y)
  }
  const ivory = '#f4f2ea'
  const steel = '#303d40'
  const trim = '#939d9a'
  rect(ivory, 0, 0, canvas.width, canvas.height)
  rect('#' + line.toString(16).padStart(6, '0'), 0, 38, detailed ? 136 : 128, detailed ? 18 : 10)
  label('#222', 'のりば', 64, 26, 20)
  if (detailed) {
    // Turn the narrow strip between sign and cabinets on its side.
    // Latitude follows the bamboo hoops on the paper lanterns.
    rect('#463832', 0, 56, 128, 16)
    rect('#fff0d6', 15, 56, 98, 16)
    for (let x = 18; x < 111; x += 9) rect('#c2a387', x, 56, 2, 16)
    const ribs = lantern.attributes.uv
    for (let i = 0; i < ribs.count; i++) {
      ribs.setXY(i, (4 + 120 * ribs.getY(i)) / 256, 1 - 64 / 256)
    }

    const cans = ['#7b5444', '#b06347', '#d99956', '#458692', '#6a887d', '#a16b63']
    for (const coffee of [false, true]) {
      const enamel = coffee ? '#835442' : '#316879'
      c.save()
      c.translate(coffee ? 128 : 0, 72)
      rect(enamel, 0, 0, 128, 184)
      rect('#212e32', 0, 166, 128, 18)
      rect('#c4bca7', 7, 5, 114, 158)
      rect('#e2deca', 9, 6, 110, 154)
      rect(steel, 10, 9, 108, 86)
      // Three fluorescent shelves, mechanical push buttons, coin return,
      // price card, retrieval flap and the compressor's louvred plinth.
      for (let row = 0; row < 3; row++) {
        const y = 12 + row * 28
        rect('#d9e8dc', 13, y, 102, 20)
        rect('#fff7d9', 13, y, 102, 4)
        rect(enamel, 13, y + 20, 102, 6)
        for (let col = 0; col < 9; col++) {
          const x = 16 + col * 11
          const tall = row === 0 || (coffee && row === 2)
          const color = cans[(Math.floor(col / 2) + row * 3 + (coffee ? 0 : 2)) % cans.length]
          if (tall) rect(trim, x + 2, y + 1, 4, 4)
          rect(color, x, y + (tall ? 4 : 8), 8, tall ? 15 : 11)
          rect('#ffffff65', x + 1, y + (tall ? 4 : 8), 2, tall ? 15 : 11)
          rect(ivory, x, y + 10, 8, 3)
          rect(ivory, x + 1, y + 22, 6, 2)
        }
      }
      c.fillStyle = '#ffffff22'
      c.beginPath()
      c.moveTo(12, 12)
      c.lineTo(86, 12)
      c.lineTo(27, 93)
      c.lineTo(12, 93)
      c.fill()
      rect(enamel, 9, 97, 110, 31)
      label(ivory, coffee ? 'コーヒー' : 'ラムネ', 43, 119, 15)
      rect(steel, 79, 99, 34, 27)
      rect(trim, 81, 101, 30, 11)
      disc(steel, 104, 106, 5)
      rect(ivory, 103, 103, 2, 6)
      rect('#bf8152', 83, 115, 10, 4)
      rect('#101b1c', 96, 114, 14, 9)
      rect(steel, 17, 132, 66, 23)
      rect('#768584', 20, 134, 60, 13)
      rect('#b5beb8', 20, 145, 60, 2)
      for (let y = 134; y < 156; y += 4) rect(trim, 89, y, 22, 2)
      c.restore()
      // Paper ads on the cabinet sides. The graphics face along the
      // platform, so a standing passenger sees them before the front.
      c.save()
      c.translate(coffee ? 200 : 140, 0)
      rect(enamel, 0, 0, 56, 68)
      rect('#dbd5c3', 5, 3, 46, 60)
      rect('#bd8656', 11, 12, 34, 40)
      c.save()
      c.translate(0, 13)
      c.scale(1, 0.56)
      if (coffee) {
        disc(ivory, 39, 29, 6)
        disc('#bd8656', 39, 29, 3)
        rect(ivory, 18, 22, 19, 14)
        rect(ivory, 15, 38, 26, 2)
      } else {
        disc('#f9d494', 29, 30, 12)
        disc('#dd873f', 29, 30, 9)
        rect('#5b7061', 27, 16, 8, 4)
      }
      c.restore()
      label(steel, coffee ? '珈琲' : 'みかん', 28, 49, 9)
      c.restore()
    }
    const { uv, normal } = box.attributes
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i)
      const v = 1 - uv.getY(i)
      if (normal.getX(i)) uv.setXY(i, ((normal.getX(i) > 0 ? 3 : 131) + 122 * u) / 256, 1 - (75 + 178 * v) / 256)
      else if (normal.getZ(i)) uv.setXY(i, ((normal.getZ(i) > 0 ? 142 : 202) + 52 * u) / 256, 1 - (2 + 64 * v) / 256)
      else uv.setXY(i, 0.25, normal.getY(i) > 0 ? 0.96 : 0.03)
    }
    const board = sign.attributes.uv
    for (let i = 0; i < board.count; i++) {
      board.setXY(i, board.getX(i) / 2, 1 - (1 - board.getY(i)) * 48 / 256)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return { sign, box, lantern, map }
}
