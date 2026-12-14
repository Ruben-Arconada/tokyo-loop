import * as THREE from 'three'
import { GeometryBatch } from './ArtKit'
import { TRAM } from './hiroshimaLayout'

/** One roll sign, fleet number and shop front. No downloaded artwork.
 * The white lower corner is for the unprinted parts of both batches. */
export function streetPrints() {
  const tile = document.createElement('canvas')
  tile.width = 512
  tile.height = 256
  const p = tile.getContext('2d')!
  p.fillStyle = '#fff'
  p.fillRect(0, 0, tile.width, tile.height)
  p.fillStyle = '#a54023'
  p.fillRect(0, 0, 512, 96)
  p.fillStyle = '#f6dfb4'
  p.fillRect(4, 6, 504, 84)
  p.textBaseline = 'middle'
  p.textAlign = 'center'
  p.fillStyle = '#7d281c'
  p.font = 'bold 68px "Hiragino Mincho ProN",serif'
  p.fillText('お好み焼', 256, 51)
  for (const x of [57, 455]) {
    p.beginPath()
    p.arc(x, 48, 30, 0, Math.PI * 2)
    p.fill()
    p.beginPath()
    p.strokeStyle = '#f6dfb4'
    p.lineWidth = 3
    for (let j = -1; j <= 1; j++) {
      p.moveTo(x + j * 10, 64)
      p.bezierCurveTo(x + 11 + j * 10, 54, x - 11 + j * 10, 42, x + j * 10, 32)
    }
    p.stroke()
  }
  p.fillStyle = '#19241f'
  p.fillRect(0, 112, 288, 80)
  p.fillStyle = '#9b361e'
  p.fillRect(6, 118, 63, 68)
  p.fillStyle = '#fff3cb'
  p.font = 'bold 59px "Hiragino Kaku Gothic ProN",sans-serif'
  p.fillText('2', 38, 156)
  p.fillText('広島駅', 177, 154)
  p.fillStyle = '#174932'
  p.fillRect(0, 208, 192, 48)
  p.fillStyle = '#f5dd9b'
  p.font = 'bold 36px serif'
  p.fillText('６５１', 96, 234)
  const texture = new THREE.CanvasTexture(tile)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const paint = { snow: true }
const lamp = { glow: true }
const steel = 0x4a4b46, dark = 0x282e2e, cream = 0xebe0c2, green = 0x275f48
const panel = new THREE.PlaneGeometry()

/** Printed faces are the leading vertices of a single indexed batch. */
function finish(b: GeometryBatch, prints: number[][]) {
  const geo = b.finish()!
  const uv = new Float32Array(geo.getAttribute('position').count * 2)
  for (let i = 0; i < uv.length; i += 2) {
    uv[i] = .94
    uv[i + 1] = .24
  }
  let k = 0
  for (const [x, y, w, h] of prints) {
    const src = panel.getAttribute('uv')
    for (let i = 0; i < src.count; i++) {
      uv[k++] = (x + src.getX(i) * w) / 512
      uv[k++] = 1 - (y + (1 - src.getY(i)) * h) / 256
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geo
}

/** The double-ended local. Geometry stays still in the car frame, so
 * the animation is a single Object3D transform with no buffer uploads. */
export function streetcar() {
  const b = new GeometryBatch({ finish: 'baked' })
  const frame = new THREE.Matrix4()
  const front = TRAM.length / 2, side = TRAM.width / 2
  const prints: number[][] = []
  for (const end of [-1, 1]) {
    const normal = new THREE.Euler(0, end === -1 ? Math.PI : 0, 0)
    b.add(panel, frame, new THREE.Vector3(0, 2.96, end * (front + .018)), new THREE.Vector3(1.48, .37, 1), 0xffffff, normal)
    b.add(panel, frame, new THREE.Vector3(0, 1.21, end * (front + .018)), new THREE.Vector3(.82, .205, 1), 0xffffff, normal)
    prints.push([2,114,284,76], [2,210,188,44])
  }
  b.box(frame, [0, .48, 0], [1.95, .53, 10.96], dark)
  b.box(frame, [0, 1.05, 0], [TRAM.width, .93, TRAM.length], green)
  b.box(frame, [0, 2.33, 0], [TRAM.width, 1.64, TRAM.length], cream)
  b.box(frame, [0, 3.19, 0], [2.54, .12, 11.74], steel, undefined, paint)
  b.box(frame, [0, 3.31, 0], [2.28, .13, 11.41], 0x747775, undefined, paint)
  b.box(frame, [0, 1.42, 0], [2.44, .078, 11.62], 0xd7b879)
  b.box(frame, [0, 2.71, 0], [2.445, .065, 11.62], green)
  b.box(frame, [0, 3.43, -1.6], [1.37, .16, 1.7], steel)
  // Contact bow tracks the overhead wire through the entire turn.
  for (const sign of [-1, 1]) {
    b.box(frame, [0, 2.11, sign * (front + .022)], [2.35, 1.12, .049], dark)
    b.box(frame, [0, 2.11, sign * (front + .052)], [2.24, 1.03, .057], 0x415964)
    for (const x of [-.42, .42]) b.box(frame, [x, 2.12, sign * (front + .105)], [.072, 1.06, .048], cream)
    b.box(frame, [0, .68, sign * front], [2.42, .16, .32], dark)
    b.cylinder(frame, [0, .9, sign * (front + .09)], [.29, .18, .29], 0xffe6b4, 8, [Math.PI / 2, 0, 0], lamp)
    b.box(frame, [sign * (side + .009), 2.1, 0], [.05, 1.08, 10.95], 0x343e3e)
    for (let i = 0; i < 8; i++) {
      const along = (i - 3.5) * 1.03
      b.box(frame, [sign * (side + .043), 2.11, along], [.05, .96, .945], 0x60818b)
      b.box(frame, [sign * (side + .077), 2.36, along], [.042, .055, .95], cream)
    }
    for (const end of [-1, 1]) {
      const door = end * 4.77
      b.box(frame, [sign * (side + .05), 1.65, door], [.05, 2.2, 1.21], 0xbfb599)
      b.box(frame, [sign * (side + .08), 2.08, door], [.04, .94, 1], 0x445861)
      b.box(frame, [sign * (side + .11), 1.63, door], [.04, 2.12, .067], dark)
      b.box(frame, [sign * .87, .44, end * 3.16], [.53, .42, 2.55], dark)
      for (const z of [-.81, .81])
        b.cylinder(frame, [sign * .79, .44, end * 3.16 + z], [.48, .22, .48], 0x323535, 8, [0, 0, Math.PI / 2])
      for (const half of [-1, 1]) b.box(frame, [sign * .38, 4.04 + half * .28, -1.6 + end * .49],
        [.067, .071, 1.165], dark, [end * half * .52, 0, 0])
    }
  }
  b.box(frame, [0, 4.62, -1.6], [1.5, .06, .13], steel)
  for (let i = 0; i < 3; i++) b.box(frame, [0, 3.52, 1.24 + i * 1.52], [.77, .31, .62], 0x8e8f82, undefined, paint)
  return finish(b, prints)
}

/** Tracks, termini and the small griddle shop across the platforms
 * share a single batch. The sleeper detail drops out at a distance. */
export function street(frame: THREE.Matrix4, rails: THREE.Matrix4, length: number) {
  const b = new GeometryBatch({ finish: 'baked' })
  const shop = frame.clone().multiply(new THREE.Matrix4().makeRotationY(-.74).setPosition(-29, 0, -17))
  b.add(panel, shop, new THREE.Vector3(0, 3.48, -2.02), new THREE.Vector3(6, 1.06, 1), 0xffffff, new THREE.Euler(0, Math.PI, 0))
  b.box(shop, [0, 1.63, 0], [7, 3.44, 3.84], 0x57382b)
  b.box(shop, [0, 3.94, 0], [7.71, .29, 4.31], dark, undefined, paint)
  b.box(shop, [0, 3.5, -1.89], [6.24, 1.16, .21], dark)
  b.box(shop, [0, 2.85, -2.52], [7.76, .23, 1.84], 0x964025, [.17, 0, 0], paint)
  b.box(shop, [0, 1.92, -1.96], [5.82, 1.78, .08], 0xeda35b, undefined, lamp)
  b.box(shop, [0, 1.19, -2.44], [5.83, .14, .99], 0x453731)
  b.box(shop, [0, .02, -2.42], [7.02, .22, 3.1], 0x8c8676, undefined, paint)
  for (const side of [-1, 1]) {
    b.box(shop, [side * 3.33, 1.44, -3.09], [.11, 2.8, .11], 0x432d24)
    b.cylinder(shop, [side * 2.82, 2.22, -3.14], [.54, .9, .54], 0xe94e24, 8, undefined, lamp)
  }
  for (let i = -2; i <= 2; i++) {
    b.box(shop, [i * .95, 2.31, -2.27], [.91, .88, .1], 0x283e51)
    b.cylinder(shop, [i * .95, 1.3, -2.56], [.47, .08, .47], 0xe4ad61)
    b.box(shop, [i * .95, .51, -3.36], [.41, .83, .4], 0x9e4735)
  }
  b.box(rails, [0, 0, length / 2], [3.04, .21, length], 0x838071, undefined, paint)
  for (const sign of [-1, 1]) {
    b.box(rails, [sign * .8, .146, length / 2], [.085, .083, length], 0x3c3933)
    b.box(rails, [sign * .8, .19, length / 2], [.072, .023, length], 0xb9b8ad)
    const s = sign === -1 ? 1 : length - 1
    b.box(rails, [0, .58, s], [2.04, .28, .35], 0xd5c49e)
    for (const x of [-.7, .7]) b.box(rails, [x, .4, s], [.19, .54, .19], dark)
  }
  // The poles stay on the street side, away from the cab sightline.
  b.box(rails, [0, TRAM.contact, length / 2], [.044, .044, length], dark)
  for (let i = 0; i <= 5; i++) {
    const z = .21 + i * (length - .42) / 5
    b.box(rails, [-1.56, 2.35, z], [.15, 4.92, .15], steel)
    b.box(rails, [-.66, 4.69, z], [2.12, .08, .08], dark)
  }
  const coarse = b.bakedIndexCount
  // Low crossing slabs and narrow stripes between the rails.
  for (let i = 0; i < 43; i++) b.box(rails, [0, .11, 1.8 + i * 2.52], [1.94, .036, .17], 0x625e56)
  return { geo: finish(b, [[2,2,508,92]]), coarse }
}
