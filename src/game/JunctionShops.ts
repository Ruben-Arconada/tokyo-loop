import * as THREE from 'three'
import { GeometryBatch, artSeedTable, makeArtKitSolidMaterial } from './ArtKit'
import { BASE_GROUND_Y, type Track } from './Track'
import { junctionFrame } from './junctionLayout'
import { drawDistance } from './drawDistance'
import { JA_FONT_STACK } from './signage'
import { tagGroup } from './worldHash'

// Blade, fascia, painted enamel and lettering. These shops belong to the
// street, so the lettering stays Japanese in every language of the HUD.
const shops = [
  ['純喫茶', '喫茶 すばる', 0xbb4025, '#fff3b2'],
  ['写真館', 'サクラ写真館', 0x184978, '#fff5e0'],
  ['寿司', '寿し 松の家', 0x942432, '#ffeabc'],
  ['電器店', 'ひかり電器', 0xffc33e, '#99241a'],
  ['薬局', 'あおば薬局', 0x006a55, '#fffde1'],
  ['中華そば', '中華そば 高架下', 0xd83922, '#fff2b7'],
  ['洋品店', '婦人服 すみれ', 0x6a3b87, '#ffeacf'],
  ['居酒屋', 'やきとり 千鳥', 0xffe6a4, '#a02a20'],
  ['書店', '旭 書 店', 0x165866, '#ffe08c'],
  ['楽器店', 'あかね楽器', 0xaa2c4a, '#fff4cc'],
  ['洋食', 'キッチン月光', 0x1d7091, '#fff9cc'],
  ['映画館', '銀星劇場', 0xe45429, '#fffad3'],
] as const

const atlasW = 1024, atlasH = 512
function cell(id: number, blade: boolean) {
  return blade ? [id * 85, 0, 85, 320] : [id % 4 * 256, 320 + Math.floor(id / 4) * 64, 256, 64]
}

function shopEnamel() {
  const canvas = document.createElement('canvas')
  canvas.lang = 'ja'
  canvas.width = atlasW
  canvas.height = atlasH
  const c = canvas.getContext('2d')!
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  shops.forEach(([vertical, horizontal, paint, ink], id) => {
    for (const blade of [false, true]) {
      const [x, y, w, h] = cell(id, blade)
      const enamel = '#' + paint.toString(16).padStart(6, '0')
      c.fillStyle = enamel
      c.fillRect(x, y, w, h)
      c.lineWidth = 3
      c.strokeStyle = c.fillStyle = ink
      c.strokeRect(x + 6, y + 6, w - 12, h - 12)
      if (blade) {
        const cx = x + w / 2
        c.beginPath()
        c.arc(cx, y + 44, 27, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = enamel
        c.font = 'bold 38px ' + JA_FONT_STACK
        c.fillText(horizontal[0], cx, y + 46)
        c.fillStyle = ink
        c.font = 'bold 56px ' + JA_FONT_STACK
        for (let k = 0; k < vertical.length; k++)
          c.fillText(vertical[k], cx, y + 78 + (k + .5) * 228 / vertical.length)
      } else {
        c.font = 'bold 41px ' + JA_FONT_STACK
        c.fillText(horizontal, x + w / 2, y + 34, w - 28)
      }
    }
  })
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'tokyo-shop-enamel'
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

const paint = [0xecd7ab, 0xa26250, 0xbec5b7, 0x587776, 0xb9a893, 0xe7d2c8]
const steel = 0x3f4544, cream = 0xffebc3, glass = 0x253644
const snow = { snow: true }
const lit = { glow: true }

/** Four blocks of six narrow, deep shops. Local +Z points out of each
 * shop towards the rails. The two independent sign faces read correctly
 * from both directions without mirrored lettering or a transparent pass. */
export function buildJunctionShops(root: THREE.Group, track: Track) {
  const frame = junctionFrame(track)
  const walls = new GeometryBatch({ finish: 'baked' })
  const signs = new GeometryBatch({ finish: 'baked' })
  const uv: number[] = []
  const panel = new THREE.PlaneGeometry()
  const transform = new THREE.Matrix4()
  const point = new THREE.Vector3(), scale = new THREE.Vector3(), turn = new THREE.Euler()
  function pane(x: number, y: number, z: number, w: number, h: number, color: number, glow = false, side = 0) {
    walls.add(panel, transform, point.set(x, y, z), scale.set(w, h, 1), color, turn.set(0, side * Math.PI / 2, 0), { glow })
  }
  function letter(id: number, blade: boolean, x: number, y: number, z: number, w: number, h: number, side = 0) {
    signs.add(panel, transform, point.set(x, y, z), scale.set(w, h, 1), 0xffffff, turn.set(0, side * Math.PI / 2, 0))
    const [u, v, width, height] = cell(id, blade)
    for (const dv of [3, height - 3]) for (const du of [3, width - 3])
      uv.push((u + du) / atlasW, 1 - (v + dv) / atlasH)
  }
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    const row = (side > 0 ? 2 : 0) + (end > 0 ? 1 : 0)
    for (let i = 0; i < 6; i++) {
      const id = (i * 5 + row * 3) % shops.length
      const color = shops[id][2]
      const tint = paint[(i + 2 * row) % paint.length]
      const bays = [3, 2, 3, 1, 2, 3][(i + row) % 6]
      const height = 4.1 + bays * 3.18
      const width = 7.84
      const front = 17.76 + id % 3 * .13
      const depth = 22.42 - front
      transform.makeRotationY(-side * Math.PI / 2).setPosition(side * front, BASE_GROUND_Y, end * (19.6 + i * 8))
      walls.box(transform, [0, height / 2, -depth / 2], [width, height, depth], tint)
      walls.box(transform, [0, height, -depth / 2], [width + .1, .32, depth + .25], steel, undefined, snow)
      // Water tanks and stair bulkheads break up the roofs seen from the elevated view.
      if ((i + row) % 2) {
        walls.box(transform, [1.45, height + 1, -2.35], [3.1, 1.9, 2.85], tint, undefined, snow)
        pane(1.45, height + 1, -.9, 1.04, 1.68, steel)
      } else {
        walls.cylinder(transform, [-1.6, height + .95, -2.12], [1.66, 1.68, 1.66], 0x9a9d90, 8, undefined, snow)
        walls.cylinder(transform, [-1.6, height + 1.8, -2.12], [1.81, .13, 1.81], steel, 8, undefined, snow)
      }
      // A framed rooftop board keeps the shortest shops legible at cab height.
      if (bays === 1) {
        for (const x of [-2.7, 2.7])
          walls.box(transform, [x, height + 1.65, -.46], [.14, 3.3, .15], steel)
        walls.box(transform, [0, height + 2.17, -.21], [7, 2.48, .4], steel)
        letter(id, false, 0, height + 2.17, .01, 6.78, 2.24)
      }
      // Shop windows and recessed door. Hard silhouettes of tube sets,
      // record sleeves and books sit in the pools of window light.
      pane(0, 1.42, .025, 7.3, 2.75, steel)
      for (let j = 0; j < 5; j++) {
        const door = j === 1
        pane(-2.87 + j * 1.435, door ? 1.24 : 1.45, .058, 1.31, door ? 2.32 : 1.92,
          door ? glass : id % 3 === 0 ? 0xffbe76 : 0xffe5b3, !door)
      }
      if (id === 3 || id === 8 || id === 9) {
        for (const y of [.93, 1.63]) {
          pane(1.43, y - .3, .09, 4.23, .1, steel)
          for (let j = 0; j < 3; j++) {
            const x = j * 1.435
            if (id === 3) {
              pane(x, y, .115, 1.04, .6, steel)
              pane(x - .08, y, .134, .72, .46, 0x7ec0cd, true)
            } else {
              const count = id === 8 ? 5 : 2
              for (let k = 0; k < count; k++)
                pane(x + (k - (count - 1) / 2) * 1.2 / count, y, .115,
                  1.05 / count, .56, shops[(id + j + k * 3) % shops.length][2])
            }
          }
        }
      }
      if ([2, 5, 7].includes(id)) {
        for (const x of [-2.9, 2.9]) {
          walls.box(transform, [x, 2.3, 1.35], [.065, .66, .065], steel)
          walls.cylinder(transform, [x, 1.93, 1.35], [.44, .7, .44], 0xff4b23, 8, undefined, lit)
        }
      }
      walls.box(transform, [0, 2.74, .82], [7.6, .16, 1.82], color, [.33, 0, 0], snow)
      walls.box(transform, [0, 2.39, 1.65], [7.6, .33, .13], color)
      if (id % 3 !== 2) {
        for (let k = -4; k <= 4; k++) pane(k * .82, 2.39, 1.735, .37, .33, cream)
      } else {
        pane(0, 2.39, 1.735, 7.4, .11, cream)
      }
      walls.box(transform, [0, 3.61, .15], [7.6, 1.36, .34], steel)
      letter(id, false, 0, 3.61, .35, 7.45, 1.23)
      // Upper floors include dark offices and pools of amber and frosted light.
      for (let level = 0; level < bays; level++) {
        const y = 5.79 + 3.18 * level
        pane(0, y, .028, 6.92, 1.99, steel)
        for (let j = 0; j < 4; j++) {
          const on = (id * 7 + j * 2 + level * 3) % 9 < 4
          pane(-2.52 + j * 1.68, y, .055, 1.56, 1.7, on ? j % 3 ? 0xffda94 : 0xbfe1d9 : glass, on)
        }
        walls.box(transform, [0, y - 1.08, .11], [7.13, .2, .43], steel, undefined, snow)
      }
      // Projecting box signs at cab height on two steel brackets.
      const bladeX = -2.92, length = Math.min(7.7, height - 3.9), y = height - length / 2 - .18
      for (const s of [-1, 1]) {
        walls.box(transform, [bladeX, y + s * length * .35, .29], [.19, .23, .6], steel)
        letter(id, true, bladeX + s * .202, y, 1.205, 1.63, length - .19, s)
      }
      walls.box(transform, [bladeX, y, 1.205], [.36, length, 1.8], color)
      walls.box(transform, [bladeX, y, 2.11], [.275, length - .24, .056], cream, undefined, lit)
      // Turn the corner on the arterial with a second broad, high marquee.
      if (i === 0 || i === 5) {
        const s = side * end * (i === 0 ? -1 : 1)
        const middle = -depth / 2
        for (const y of [1.65, 5.65, 8.84]) {
          if (y + 1 > height - 2.4) break
          pane(s * 3.96, y, middle, depth - .62, 1.97, glass, false, s)
          for (const j of [-1, 1]) pane(s * 3.99, y, middle + j * .9, 1.62, 1.68, cream, true, s)
        }
        walls.box(transform, [s * 4.06, height - 1.31, middle], [.31, 2.15, depth + .1], color)
        letter(id, false, s * 4.24, height - 1.31, middle, depth - .07, 1.94, s)
      }
    }
  }
  const group = new THREE.Group()
  const g = signs.finish()!
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const map = shopEnamel()
  const enamel = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .67, roughness: .8 })
  const houses = walls.finish()!
  const pieces = [
    [houses, makeArtKitSolidMaterial(), 'tokyo-shophouses'],
    [g, enamel, 'tokyo-enamel'],
  ] as const
  for (const [geometry, material, tag] of pieces) {
    const mesh = tagGroup(new THREE.Mesh(geometry, material), tag)
    mesh.applyMatrix4(frame)
    mesh.userData.seedTable = artSeedTable(geometry)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  root.add(group)
  group.updateMatrixWorld(true)
  const sphere = houses.boundingSphere!
  drawDistance.add(group, sphere.center.clone().applyMatrix4(frame), sphere.radius)
}
