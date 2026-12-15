import * as THREE from 'three'
import { GeometryBatch, artSeedTable, makeArtKitSolidMaterial } from './ArtKit'
import { CUT, EXPRESS_PATH, FLYOVER, PIERS, VIADUCT, junctionFrame, junctionT } from './junctionLayout'
import { drawDistance } from './drawDistance'
import { tagGroup } from './worldHash'
import { groundHeightAt, type Track } from './Track'
import { GFX } from './gfxFlags'
import { deckUv, lightJunction, paintJunctionLight, pierUv, streetUv } from './junctionLight'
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
function face(a: number, h: number, b: number, k: number, points = path, axes = normal) {
  const xyz: number[] = [], indices: number[] = []
  points.forEach((p, i) => {
    const n = axes[i], y = p.y - points[0].y
    xyz.push(p.x + n.x * a, h + y, p.z + n.z * a, p.x + n.x * b, k + y, p.z + n.z * b)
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
  if (GFX.polish) paintJunctionLight(c)
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'tokyo-junction-enamel'
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

/** One draw for the three levels, including the lettering, the seams in
 * the pier formwork and the lights. Local Y is measured from street grade. */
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
  const gantryAt = (fraction: number) => at(Math.round((path.length - 1) * fraction))
  const west = gantryAt(.26), east = gantryAt(.82).multiply(new THREE.Matrix4().makeRotationY(Math.PI))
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
  const deckStart = batch.bakedVertexCount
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
  // One continuous casting, mirrored across the shaft. The open fork
  // carries two independent bearing seats, with daylight between them.
  const arm = [[1.77, 0], [1.77, 6.55], [1.98, 7.6], [5.06, 16], [5.06, 18],
    [2.94, 18], [.5, 10.8], [.22, 10.5]]
  const section = arm.concat(arm.slice().reverse().map(([x, y]) => [-x, y]))
  const pier = new THREE.ExtrudeGeometry(new THREE.Shape(section.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth: 3.84, bevelSize: .18, bevelThickness: .2, bevelSegments: 1,
  })
  // The batch bakes a contact gradient from local y = -.5 to +.5.
  pier.center().scale(1, 1 / (18 + 2 * .18), 1)
  const supports: { start: number, foot: number, length: number }[] = []
  for (const point of PIERS) {
    const m = at(path.indexOf(point))
    const island = Math.abs(point.z - CUT.centre) < CUT.median && Math.abs(point.x) < CUT.halfWidth
    // Along the median the forks open parallel to the highway. Each
    // arm takes a transverse beam instead of sharing one crosshead.
    if (island) {
      m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))
      for (const s of [-1, 1]) box(m, s * 4, -depth - .18, 0, 2.38, .42, 11.06, 0x345d5f)
    }
    const ground = (island ? CUT.floor + .25 : groundHeightAt(0, point.x)) - FLYOVER.level
    const foot = ground + .5, top = -depth - 1.06
    supports.push({ start: batch.bakedVertexCount, foot: foot + FLYOVER.level, length: top - foot })
    batch.add(pier, m, new THREE.Vector3(0, (foot + top) / 2, 0), new THREE.Vector3(1, top - foot, 1), concrete)
    box(m, 0, ground + .29, 0, 5.48, .94, 5.1, sill)
    for (const h of [3.5, 6.45]) box(m, 0, ground + h, 0, 3.94, .08, 4.28, sill)
    for (const s of [-1, 1]) {
      box(m, s * 4, -depth - .81, 0, 2.94, .64, 4.5, sill)
      box(m, s * 4, -depth - .25, 0, 2.21, .53, 3.54, dark)
      box(m, s * 5.49, -depth - .81, 0, .12, .18, 1.88, 0xffc56a, true)
    }
    // Road-level impact collar with diagonal amber reflectors on all sides.
    box(m, 0, ground + 1.5, 0, 4.44, 1.52, 4.44, 0x353c3b)
    for (let side = 0; side < 4; side++) {
      const wall = m.clone().multiply(new THREE.Matrix4().makeRotationY(side * Math.PI / 2))
      for (const x of [-1.56, -.52, .52, 1.56]) {
        batch.add(panel, wall, new THREE.Vector3(x, ground + 1.5, 2.25), new THREE.Vector3(.43, 1.42, 1),
          gold, new THREE.Euler(0, 0, -.54))
      }
    }
  }
  // Hooded ends hide both the end faces and the cars' return point.
  for (const s of [1, -1]) {
    const m = at(s > 0 ? 1 : path.length - 2)
    box(m, 0, 2.05, -s * 2.3, 11.86, 5.56, .28, dark)
    box(m, 0, 4.69, s * 2.8, 12.22, .57, 10.7, sill)
    for (const side of [-1, 1]) box(m, side * 5.66, 2.18, s * 2.8, .62, 4.46, 10.48, concrete)
  }

  // The train itself climbs. Follow the actual centreline and ease the
  // ends of the deck into the ground beyond the two abutments.
  const { floor, centre, railHalf, halfLength, halfWidth, median } = CUT
  const toLocal = frame.clone().invert()
  const originT = junctionT(track)
  const station = (d: number) => originT + d / track.getLength()
  const railPoint = (d: number) => track.pointAt(station(d)).applyMatrix4(toLocal)
  const across = (d: number) => {
    const t = track.tangentAt(station(d)).transformDirection(toLocal)
    return new THREE.Vector3(t.z, 0, -t.x).normalize()
  }
  const offsets = Array.from({ length: 65 }, (_, i) => (i - 32) * VIADUCT.halfSpan / 32)
  const line = offsets.map(railPoint), axes = offsets.map(across)
  // GeometryBatch bakes colour on normalized primitives. Keep the deck
  // coordinates in that range and restore the span when adding the sheet.
  const centreY = VIADUCT.height / 2 - 1
  const scaleY = VIADUCT.height + 2.4
  const railOrigin = new THREE.Vector3(0, centreY, 0)
  const railScale = new THREE.Vector3(1, scaleY, 1)
  const sheet = (x: number, y: number, u: number, v: number, colour: number) => {
    const g = face(x, y, u, v, line, axes)
    g.translate(0, -centreY, 0).scale(1, 1 / scaleY, 1)
    batch.add(g, identity, railOrigin, railScale, colour)
  }
  sheet(-railHalf, -.46, railHalf, -.46, 0x757373)
  sheet(railHalf, -2, -railHalf, -2, dark)
  for (const s of [-1, 1]) {
    const rim = (y: number, v: number, x: number, colour: number) =>
      sheet(x * s, s > 0 ? y : v, x * s, s > 0 ? v : y, colour)
    rim(-.46, -2, railHalf, 0x335d60)
    rim(-.46, -.77, railHalf + .03, concrete)
    rim(-1.78, -2, railHalf + .03, edge)
    rim(-.79, -.91, railHalf + .03, gold)
  }

  // Twin-column portal bents keep the boulevard clear. The central
  // girder spans both directions, with a second support at each ramp.
  for (const s of [-1, 1]) {
    for (const d of [17, 43, 69, 94, 114, 132]) {
      const o = railPoint(d * s), n = across(d * s)
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-n.z, n.x)).setPosition(o)
      const h = o.y + .5
      if (d >= 114) {
        // Follow the deck slope so the abutments stay buried at both ends.
        const dy = railPoint(d * s + 10).y - railPoint(d * s - 10).y
        m.multiply(new THREE.Matrix4().makeRotationX(-Math.atan(dy / 20)))
        box(m, 0, -h / 2 - 1.26, 0, 14.76, h - .52, 21, sill)
        continue
      }
      box(m, 0, -2.37, 0, 14.9, 1.12, 3.18, concrete)
      for (const side of [-1, 1]) {
        box(m, side * 4.86, (-h - 2.77) / 2, 0, 2.13, h - 2.55, 2.55, concrete)
        box(m, side * 4.86, -h + .28, 0, 3.15, .95, 3.33, sill)
        box(m, side * 7.77, -1.32, 0, .23, 1.31, .76, edge)
      }
    }
  }

  // Four traffic lanes pass under the railway. Shops open onto raised
  // pavements along each side, with a crossing across the central island.
  const streetSections: [number, number][] = []
  let groundStart = batch.bakedVertexCount
  const local = new THREE.Matrix4().makeTranslation(0, floor, centre)
  const pavement = -.32 - floor
  box(local, 0, -.2, 0, halfWidth * 2 + 1, .4, halfLength * 2, 0x47474e)
  box(local, 0, .11, 0, halfWidth * 2, .22, median * 2, sill)
  box(local, 0, .23, 0, halfWidth * 2, .04, 6.7, 0x5d7060)
  for (const s of [-1, 1]) {
    box(local, 0, .013, s * 11.74, 83, .024, .17, paint)
    box(local, 0, .013, s * (median + .28), 83, .024, .13, gold)
    box(local, 0, pavement / 2, s * (halfLength - .26), 85, pavement, 1.38, concrete)
    for (let x = -39; x <= 39; x += 6) box(local, x, .018, s * 8.21, 2.55, .025, .14, paint)
    for (const side of [-1, 1]) {
      // Pave the service lanes behind the shops and the approaches. Leave
      // the public road markings and the raised pavements above this apron.
      const grade = groundHeightAt(0, 25) - floor
      box(local, side * 31, grade - .081, s * 55, 48, .19, 84, 0x73787b)
      box(local, side * 14, grade - .081, s * 116, 14, .19, 38, 0x88847b)
      // Painted loading bays along the back of each shopping street.
      const stripe = (x: number, z: number, w: number, d: number, color: number, height = .052) =>
        batch.add(panel, local, new THREE.Vector3(side * x, grade + height, s * z),
          new THREE.Vector3(w, d, 1), color, new THREE.Euler(-Math.PI / 2, 0, 0))
      stripe(26.9, 39, 8.45, 50, 0x535659, .033)
      stripe(23.4, 39, .14, 49.5, concrete)
      stripe(30.42, 39, .14, 49.5, concrete)
      stripe(16.1, 81, .21, 31.7, sill)
      stripe(12.1, 81, 7.6, 31.7, 0x565861, .032)
      for (let k = 0; k < 10; k++) {
        stripe(26.9, 16.4 + k * 5, .15, 2.32, gold)
        stripe(12.52, 67 + k * 3.08, 6.31, .12, paint)
      }
      const x = side * 10.4
      for (let i = 0; i < 9; i++) box(local, x, .025, s * (4.92 + i * .79), 2.85, .022, .36, paint)
      box(local, x + s * 2.56, .023, s * 8.15, .34, .018, 6.97, paint)
      // Broad pavement, real feet at y = -.32. Amber lamps hang from
      // the rail deck. The outer parapet stops short of the walkway.
      box(local, side * 11.8, pavement - .13, s * 39, 9.72, .26, 52, 0xb3a99b)
      box(local, side * 13.95, pavement + .012, s * 39, .36, .024, 51.8, 0xdfb654)
      box(local, side * 24, pavement + .33, s * 12.63, 23.62, .68, .25, concrete)
      box(local, side * 6.82, VIADUCT.height - floor - 2.08, s * 7.56, .31, .17, 2.74, 0xffc475, true)
    }
    streetSections.push([groundStart, batch.bakedVertexCount])
    // Raised portals hide the turnarounds at both ends of the avenue.
    box(local, s * 36.1, 4.91, 0, 12.4, .94, 26.65, sill)
    box(local, s * (halfWidth - .18), 2.26, 0, .37, 4.54, 25.9, 0x272d32)
    for (const lane of [-1, 0, 1]) box(local, s * 36.1, 2.25, lane * 12.46, 12.4, 4.5, 1.08, concrete)
    box(local, s * 29.83, 4.63, 0, .15, .3, 26.25, gold)
    for (const side of [-1, 1]) {
      box(local, s * 31.2, 4.34, side * 8, 2.45, .22, .45, 0xffc475, true)
      box(local, s * 29.8, 4.22, side * 8, .26, .28, 1.6, dark)
      box(local, s * 29.63, 4.22, side * 8, .12, .17, 1.3, 0xffc475, true)
    }
    groundStart = batch.bakedVertexCount
  }
  const geometry = batch.finish()!
  const coords = new Float32Array(2 * geometry.getAttribute('position').count)
  for (let i = uv.length; i < coords.length; i += 2) {
    coords[i] = GFX.polish ? .98 : .84
    coords[i + 1] = .19
  }
  if (GFX.polish) {
    const pos = geometry.getAttribute('position')
    deckUv(coords, deckStart)
    for (const { start, foot, length } of supports) {
      for (let i = start; i < start + pier.getAttribute('position').count; i++) {
        pierUv(coords, i, (pos.getY(i) - foot) / length)
      }
    }
    // Including paint and kerbs. Project whole pieces, even their vertical
    // faces: interpolating across a tile boundary would smear the signs.
    for (const [start, end] of streetSections) {
      for (let i = start; i < end; i++) streetUv(coords, i, pos.getX(i), pos.getZ(i))
    }
  }
  coords.set(uv)
  geometry.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
  const material = makeArtKitSolidMaterial()
  material.map = lettering()
  if (GFX.polish) lightJunction(material)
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
