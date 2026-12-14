import * as THREE from 'three'
import { GeometryBatch, artSeedTable, makeArtKitSolidMaterial } from './ArtKit'
import { CUT, EXPRESS_PATH, FLYOVER, PIERS, junctionFrame } from './junctionLayout'
import { drawDistance } from './drawDistance'
import { tagGroup } from './worldHash'
import { groundHeightAt, type Track } from './Track'
import { JA_FONT_STACK } from './signage'

const concrete = 0xb9b5a4, sill = 0x9a998d, web = 0x427876, edge = 0x86b6a3
const dark = 0x283e42, paint = 0xf3edcf, gold = 0xf8ac36
const path = EXPRESS_PATH
const headings = path.map((_, i) => {
  const d = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(0, i - 1)])
  return Math.atan2(d.x, d.z)
})
const normal = headings.map(a => new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)))

// Sweep one face along the same equally spaced samples used by the wheels.
// Independent strips keep the rim, underside and steel web sharply creased.
function face(a: number, h: number, b: number, k: number) {
  const xyz: number[] = [], indices: number[] = []
  path.forEach((p, i) => {
    const n = normal[i]
    xyz.push(p.x + n.x * a, h, p.z + n.z * a, p.x + n.x * b, k, p.z + n.z * b)
    const j = i * 2
    if (i) indices.push(j - 2, j, j - 1, j - 1, j, j + 1)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function lettering() {
  const canvas = document.createElement('canvas')
  canvas.lang = 'ja'
  canvas.width = 512
  canvas.height = 256
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 512, 256)
  c.fillStyle = '#085c4b'
  c.fillRect(0, 0, 512, 158)
  c.strokeStyle = c.fillStyle = '#fffae1'
  c.lineWidth = 5
  c.strokeRect(7, 7, 498, 144)
  c.textAlign = 'center'
  c.font = 'bold 61px ' + JA_FONT_STACK
  c.fillText('上野', 158, 85)
  c.fillText('銀座', 390, 85)
  c.font = 'bold 32px sans-serif'
  c.fillText('Ueno', 158, 125)
  c.fillText('Ginza', 390, 125)
  for (const x of [51, 284]) {
    c.fillRect(x - 5, 65, 10, 55)
    c.beginPath()
    c.moveTo(x, 35)
    c.lineTo(x - 22, 72)
    c.lineTo(x + 22, 72)
    c.fill()
  }
  c.fillStyle = '#173742'
  c.fillRect(0, 165, 341, 88)
  c.strokeRect(7, 171, 327, 76)
  c.fillStyle = '#fff5cb'
  c.font = 'bold 47px ' + JA_FONT_STACK
  c.fillText('桜 橋 高 架 橋', 170, 226, 300)
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'tokyo-junction-enamel'
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

/** One draw for the three levels, including the lettering, the seams in
 * the pier formwork and the lights. Local Y is measured from the rail. */
export function buildJunction(root: THREE.Group, track: Track) {
  const frame = junctionFrame(track)
  const batch = new GeometryBatch({ finish: 'baked' })
  const identity = new THREE.Matrix4()
  const at = (i: number) => new THREE.Matrix4().makeRotationY(headings[i]).setPosition(path[i])
  const box = (m: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number,
    colour: number, glow = false) => batch.box(m, [x, y, z], [w, h, d], colour, undefined, { glow })
  const uv: number[] = []
  const panel = new THREE.PlaneGeometry()
  function sign(m: THREE.Matrix4, y: number, z: number, w: number, h: number, large: boolean) {
    batch.add(panel, m, new THREE.Vector3(0, y, z), new THREE.Vector3(w, h, 1), 0xffffff,
      new THREE.Euler(0, Math.PI, 0))
    const [u0, v0, u1, v1] = large ? [1, 1, 511, 157] : [1, 166, 340, 252]
    for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) uv.push(u / 512, 1 - v / 256)
  }

  // The driver sees the bridge's name plate. Route directions are for
  // motorists and face the two lanes that actually lead to each sign.
  const west = at(27), east = at(85).multiply(new THREE.Matrix4().makeRotationY(Math.PI))
  const span = at(path.findIndex(p => p.x >= -4))
  const plaque = span.clone().multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2))
  const half = FLYOVER.half
  for (const gantry of [west, east]) sign(gantry, 5.55, -.13, 6.84, 2.1, true)
  sign(plaque, -.84, -half - .14, 4.65, 1.18, false)
  box(plaque, 0, -.84, -half + .32, 4.8, 1.28, .87, dark)
  for (const gantry of [west, east]) {
    for (const side of [-1, 1]) box(gantry, side * (half - .31), 2.75, 0, .18, 5.5, .18, dark)
    box(gantry, 0, 5.4, 0, half * 2 - .3, .25, .2, dark)
    box(gantry, 0, 5.55, 0, 6.94, 2.2, .22, dark)
    box(gantry, 0, 6.63, -.14, 6.3, .07, .11, 0xffe6aa, true)
  }

  const road = new THREE.Vector3(0, FLYOVER.level, 0)
  const unit = new THREE.Vector3(1, 1, 1)
  function ribbon(x: number, y: number, u: number, v: number, color: number) {
    batch.add(face(x, y, u, v), identity, road, unit, color)
  }
  const depth = FLYOVER.girderDepth
  ribbon(-half, 0, half, 0, 0x585559)
  ribbon(half - .28, -depth, -half + .28, -depth, dark)
  ribbon(-.13, .15, .13, .15, sill)
  for (const s of [-1, 1]) {
    // Cross-section traced from the centre out, with a folded steel
    // girder, concrete kerb, open rail and reflected stripe under the lip.
    const profile = [
      [.13, 0, .13, .15, dark], [.22, .016, .32, .016, gold], [5.02, .016, 5.16, .016, paint],
      [5.35, 0, 5.35, .43, sill], [5.35, .43, half, .43, concrete],
      [half, .43, half, -.24, concrete], [half, -.24, half - .28, -.24, dark],
      [half - .28, -.24, half - .28, -depth, web],
      [half - .22, -.26, half - .22, -.39, edge],
      [half - .18, -depth + .12, half - .18, -depth, edge],
      [5.65, .83, 5.65, .7, paint], [5.53, .7, 5.53, .83, sill], [5.53, .83, 5.65, .83, paint],
    ]
    for (const [a, h, b, k, color] of profile) {
      if (s > 0) ribbon(a, h, b, k, color)
      else ribbon(-b, k, -a, h, color)
    }
  }
  for (let i = 0; i < path.length; i++) {
    const m = at(i)
    for (const s of [-1, 1]) {
      box(m, s * 5.59, .58, 0, .12, .43, .14, sill)
      if (i % 3 === 1) box(m, s * 2.72, .019, 0, .13, .018, 2.9, paint)
      if (i % 2 === 0) box(m, s * 5.61, -.95, 0, .21, 1.34, .15, edge)
    }
    if (i % 3 === 1) box(m, 0, -depth, 0, 11.12, .16, .27, 0x385d58)
    if (i > 4 && i < path.length - 5 && i % 8 === 1) {
      const s = i % 16 === 1 ? 1 : -1
      box(m, s * 5.6, 3.13, 0, .105, 5.6, .105, 0x596262)
      batch.box(m, [s * 4.92, 6.15, 0], [1.58, .094, .094], 0x596262, [0, 0, -s * .39])
      box(m, s * 3.99, 6.42, 0, .84, .17, .32, dark)
      box(m, s * 3.99, 6.33, 0, .75, .11, .33, 0xffc675, true)
    }
  }
  for (const point of PIERS) {
    const m = at(path.indexOf(point))
    const y = groundHeightAt(0, point.x) - FLYOVER.level - .17
    box(m, 0, y + .33, 0, 3.8, .66, 3.85, sill)
    box(m, 0, (y - 2.48) / 2, 0, 2.5, -2.48 - y, 2.8, concrete)
    box(m, 0, -2.35, 0, 10.96, 1.16, 3.35, concrete)
    for (const s of [-1, 1]) {
      box(m, s * 3.64, -1.72, 0, 1.54, .29, 2.8, dark)
      batch.box(m, [s * 2.53, -3.2, 0], [3.89, .78, 2.9], sill, [0, 0, s * .36])
      box(m, s * 1.19, (y - 2.85) / 2, 1.43, .14, -2.85 - y, .14, 0x616d68)
      for (const h of [y + 1, y + 1.54]) box(m, s * 1.265, h, 0, .06, .25, 2.82, gold)
    }
  }
  // Hooded ends hide both the end faces and the cars' return point.
  for (const s of [1, -1]) {
    const m = at(s > 0 ? 1 : path.length - 2)
    box(m, 0, 2.05, -s * 2.3, 11.86, 5.56, .28, dark)
    box(m, 0, 4.69, s * 2.8, 12.22, .57, 10.7, sill)
    for (const side of [-1, 1]) box(m, side * 5.66, 2.18, s * 2.8, .62, 4.46, 10.48, concrete)
  }

  // Lower road under the railway. Beyond the sunken plaza the road runs
  // into portals, never through an exposed strip at ground level.
  const { floor, centre, railHalf, halfLength, halfWidth } = CUT
  const local = new THREE.Matrix4().makeTranslation(0, floor, centre)
  const floorH = -.48 - floor
  box(local, 0, -.2, 0, 80, .4, halfLength * 2, 0x565152)
  box(local, 0, .14, 0, 80, .28, .42, sill)
  for (const s of [-1, 1]) {
    box(local, 0, .11, s * 9.18, 80, .22, 2.62, concrete)
    box(local, 0, .013, s * 7.42, 79, .024, .17, paint)
    box(local, 0, .013, s * .45, 79, .024, .13, gold)
    for (let x = -36; x <= 36; x += 6) box(local, x, .018, s * 3.94, 2.55, .025, .14, paint)
    box(local, 0, floorH / 2, s * halfLength, 80, floorH, .65, sill)
    // Keep the entire railway deck clear, including the opposite track.
    for (const side of [-1, 1]) {
      const centreX = side * (halfWidth + railHalf) / 2
      box(local, centreX, floorH, s * halfLength, halfWidth - railHalf, .32, .79, concrete)
      box(local, centreX, floorH + .48, s * halfLength, halfWidth - railHalf, .8, .22, concrete)
    }
    box(local, s * (halfWidth + 5.6), floorH - .5, 0, 11.62, 1, 2 * halfLength, sill)
    box(local, s * 39, floorH / 2, 0, .65, floorH, 2 * halfLength, 0x1d2123)
    box(local, s * halfWidth, floorH + .25, 0, .56, .8, 2 * halfLength, concrete)
    for (let x = -27; x <= 27; x += 6) {
      box(local, x, floorH / 2, s * 10.04, .5, floorH, .48, concrete)
      box(local, x, 4.38, s * 9.72, 1.8, .14, .2, 0xffc171, true)
    }
    box(local, s * railHalf, floorH - .61, 0, .26, 1.5, 2 * halfLength + 1, web)
    box(local, s * railHalf, floorH + .08, 0, .42, .16, 2 * halfLength + 1, edge)
    for (let z = -10; z <= 10; z += 2) box(local, s * (railHalf + .16), floorH - .63, z, .13, 1.37, .1, edge)
  }
  box(local, 0, floorH - .52, 0, railHalf * 2, 1.08, 2 * halfLength + 1, 0x797470)
  const geometry = batch.finish()!
  const coords = new Float32Array(2 * geometry.getAttribute('position').count)
  for (let i = uv.length; i < coords.length; i += 2) {
    coords[i] = .84
    coords[i + 1] = .19
  }
  coords.set(uv)
  geometry.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
  const material = makeArtKitSolidMaterial()
  material.map = lettering()
  const mesh = tagGroup(new THREE.Mesh(geometry, material), 'tokyo-junction')
  mesh.applyMatrix4(frame)
  mesh.userData.seedTable = artSeedTable(geometry)
  mesh.receiveShadow = true
  const group = new THREE.Group()
  group.add(mesh)
  root.add(group)
  group.updateMatrixWorld(true)
  const bounds = geometry.boundingSphere!
  drawDistance.add(group, bounds.center.clone().applyMatrix4(frame), bounds.radius)
}
