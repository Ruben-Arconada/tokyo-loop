import * as THREE from 'three'
import { artFrameAt, artSeedTable, GeometryBatch, makeArtKitSolidMaterial, type ArtPieceFx } from './ArtKit.ts'
import { withAtmosphere } from './atmosphere.ts'
import { focalPixels, hysteresis, projectedPixels } from './projectedSize.ts'
import { QUIET_JOURNEY as STRIP, quietJourneyAt, type JourneyKind } from './quietJourneyLayout.ts'
import { hashString, mulberry32, WORLD_SEED } from './Rng.ts'
import type { Season } from './Seasons.ts'
import { groundHeightAt, type Track } from './Track.ts'
import { registerWarmupObject } from './warmup.ts'
import { tagGroup } from './worldHash.ts'

const seasons: Record<Season, number> = { spring: 0, summer: 1, autumn: 2, winter: 3 }
// Deep banks behind the trunks, then successively warmer planes towards
// the line. Bamboo keeps its colour even after the maples turn.
const palette = [
  [0x254942, 0x1e4038, 0x304033, 0x546061], // shade
  [0x426b4a, 0x28583f, 0x616635, 0x738b86], // understory
  [0x537a3c, 0x446930, 0x86813e, 0xabbcab], // fern
  [0x789641, 0x527831, 0x899143, 0x718567], // green culm
  [0xacb65b, 0x829e47, 0xc3b65a, 0x9ca16c], // sunlit culm
  [0x92ba55, 0x699740, 0xb59848, 0xb1c3ba], // bamboo leaves
  [0x2a544c, 0x1e493e, 0x30503d, 0x537371], // cedar
  [0x447256, 0x345f50, 0x5d7349, 0x78918c], // cypress
  [0x735142, 0x543a2d, 0x6a4834, 0x57453f], // bark
  [0xb4bf58, 0x679945, 0xcf4921, 0xbdb6b4], // maple
] as const

/** One culm internode. Alternating chalk, dark crease and a little
 * reflected light under the raised joint. The mip chain averages the bands
 * before they shrink to subpixel stripes. The other column is plain white. */
function bambooTile() {
  const size = 32
  const data = new Uint8Array(size * size * 4).fill(255)
  for (let j = 0; j < size; j++) {
    const k = [250, 255, 88, 123, 167, 193, 205][j] ?? 213 + j
    for (let i = 0; i < size / 2; i++) {
      const o = 4 * (j * size + i)
      data[o] = data[o + 1] = k
      data[o + 2] = j < 2 ? 255 : k * .91
    }
  }
  const tile = new THREE.DataTexture(data, size, size)
  tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

type Part = {
  geometry: THREE.BufferGeometry
  full: number
  far: number
  start: number
  season?: (s: Season) => void
}

function grove(track: Track, origin: number, kind: JourneyKind): Part {
  const bamboo = kind === 'bamboo'
  const rand = mulberry32(hashString(WORLD_SEED + '/quiet/' + kind))
  const length = track.getLength()
  const positions: number[] = [], uv: number[] = [], inks: number[] = [], shades: number[] = []
  const faces: number[] = [], far: number[] = []
  const root = new THREE.Vector3(), right = new THREE.Vector3()
  function plant(s: number, lateral: number) {
    const t = origin + s / length
    track.pointAt(t, root)
    track.tangentAt(t, right)
    right.set(-right.z, 0, right.x).normalize()
    root.addScaledVector(right, lateral)
    root.y = groundHeightAt(root.y, lateral)
  }
  // Coordinates relative to this root, across/up/along. Right × up points
  // backwards, so the top of a fan faces out in increasing angular order.
  function v(x: number, y: number, z: number, ink: number, shade: number, joint?: number) {
    positions.push(root.x + right.x * x + right.z * z, root.y + y, root.z + right.z * x - right.x * z)
    if (bamboo) uv.push(joint == null ? .75 : .25, joint ?? .5)
    shades.push(Math.min(255, Math.round(shade * 128)))
    return inks.push(ink) - 1
  }
  // A shaded ridge, a tier of a cedar, or a flattened spray of
  // bamboo. A second fan closes the tall canopies when seen from below.
  function fan(x: number, z: number, y: number, h: number, r: number, ink: number, light: number, close: boolean, distant: boolean) {
    const phase = rand() * 6.28
    const spray = bamboo && close
    const top = v(x, y + h, z, ink, light * 1.28)
    const bottom = close ? v(x, y - .23 * r, z, ink, light * .38) : -1
    const rim = inks.length
    for (let j = 0; j < 7; j++) {
      const a = phase + 2 * Math.PI * j / 7
      // A ragged, hanging edge on the bamboo crown catches slivers of sky.
      const w = r * (.72 + rand() * .28) * (spray && j % 2 ? .54 : 1)
      const hem = spray ? (j % 2 ? .19 : -.23) * r : 0
      v(x + Math.cos(a) * w, y + hem + rand() * .18 * r, z + Math.sin(a) * w, ink, light * (.54 + rand() * .42))
      const a0 = rim + j, a1 = rim + ((j + 1) % 7)
      faces.push(top, a0, a1)
      if (close) faces.push(bottom, a1, a0)
      if (distant && !close) far.push(top, a0, a1)
      if (distant && close && j % 2 === 0) {
        far.push(top, a0, rim + (j === 6 ? 0 : j + 2))
      }
    }
  }

  // A short, irregular ridge across a five-sided skirt: seven triangles
  // as for a conical layer, with a rounder outline close to the window.
  const fern = mulberry32(hashString(WORLD_SEED + '/fern/' + kind))
  function brush() {
    const ink = fern() < .38 ? 2 : 1
    const r = 2.35 + fern() * .88, h = .46 + fern() * 1.55
    const a = v((fern() - .5) * 1.2, h, r * .38, ink, 1.3)
    const b = v((fern() - .5) * 1.2, h * (.55 + fern() * .56), -r * .34, ink, .95)
    const first = inks.length
    for (let j = 0; j < 5; j++) {
      const t = (j + fern() * .27) * Math.PI * .4
      v(Math.cos(t) * r * .83, -.28, Math.sin(t) * r * 1.11, ink, .36 + fern() * .28)
      faces.push(j < 2 ? a : b, first + j, first + (j + 1) % 5)
    }
    faces.push(a, first + 2, b, a, b, first)
    far.push(a, first, first + 1, a, first + 1, first + 2, a, first + 2, first + 4, a, first + 4, first)
  }

  function cane(side: number, near: boolean) {
    const h = near ? 14 + rand() * 10 : 18 + rand() * 13
    const r = .14 + rand() * .145
    const ink = rand() < .4 ? 4 : 3
    const light = (.83 + rand() * .46) * (near ? 1 : .65)
    const offset = rand()
    const drift = (rand() - .5) * 2.8
    const tilt = side * (rand() * 1.8 - .9)
    // The stems bow inwards only above the poles. Upper sprays frame
    // the sky, but there is a clear slot over the conductor and lamps.
    const tip = tilt - side * (near ? 2 + rand() * 4.7 : rand() * 4)
    const first = inks.length
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2 + offset
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      const value = light * (j % 2 ? 1.3 : .91)
      v(x, -.6, z, ink, value * .6, offset)
      v(tilt + x * .87, 10.8, drift * .55 + z * .87, ink, value, offset + 11)
      v(tip + x * .52, h, drift + z * .52, ink, value * .8, offset + 11 + (h - 10.8) * .85)
      const p = first + j * 3, q = first + ((j + 1) % 4) * 3
      faces.push(p, q, p + 1, p + 1, q, q + 1, p + 1, q + 1, p + 2, p + 2, q + 1, q + 2)
      if (j % 2 === 0) far.push(p, q, p + 2, p + 2, q, q + 2)
    }
    const leaf = rand() < .4 ? 5 : 2
    fan(tip, drift, h - .64, 1.6 + rand() * 1.6, near ? 3.3 : 4.6, leaf, light, true, true)
    if (!near) return
    // Slender, pointed leaves in a fan, sprouting just off a node. Their
    // folds face both the approaching and departing train.
    const knot = 4 + Math.floor(6 * rand())
    const y = -.6 + knot * 11.4 / 11
    const x = tilt * knot / 11, z = drift * .55 * knot / 11
    const start = v(x, y, z, leaf, .45)
    const direction = rand() < .5 ? 1 : -1
    for (let j = -2; j <= 2; j++) {
      const wide = .14 + rand() * .26
      const high = wide + Math.cos(j * 1.35 + drift) * .45
      const extent = 1.45 + rand() * .9
      const dx = extent * Math.cos(j * .66) * direction, dz = Math.sin(j * .66) * extent
      const a = v(x + dx * .42 - dz * .1, y + high + .17, z + dz * .42 + dx * .1, 5, 1.76)
      const b = v(x + dx * .42 + dz * .1, y + high - .14, z + dz * .42 - dx * .1, leaf, .92)
      const end = v(x + dx, y + high * .46 + rand() * .78 - .98, z + dz, leaf, .86)
      faces.push(start, b, a, end, a, b, start, a, end, end, b, start)
    }
  }

  function cedar(h: number, w: number) {
    const ink = rand() < .54 ? 6 : 7
    const light = .81 + rand() * .46
    const tip = v(0, .68 * h, 0, 8, 1.3)
    const base = inks.length
    for (let j = 0; j < 5; j++) {
      const a = 2 * Math.PI * j / 5
      v(.026 * h * Math.cos(a), -1.5, .026 * h * Math.sin(a), 8, .54)
      faces.push(tip, base + j, base + (j + 1) % 5)
      far.push(tip, base + j, base + (j + 1) % 5)
    }
    const maple = rand() < .15
    const first = inks.length
    if (maple) {
      fan(0, 0, h * .37, h * .49, w, 9, light, true, true)
      fan(-.38 * w, .29 * w, h * .46, h * .25, w * .77, 9, light * .92, true, false)
    } else {
      for (let j = 0; j < 3; j++) {
        fan(0, 0, h * (.19 + .21 * j), h * .4, w * (1 - .19 * j), ink, (.77 + j * .18) * light, j === 0, false)
      }
      // Share all three tiers' silhouette at distance with a single crown.
      const peak = inks.length - 8
      for (let j = 0; j < 7; j++) far.push(peak, first + 2 + j, first + 2 + (j + 1) % 7)
    }
  }

  for (const side of [-1, 1]) {
    // Overlap an undulating dark ridge behind the individual trunks. The
    // inn opens to a small clearing on the right, with a much deeper view
    // than the rest of the wood, so it reads even at cruising speed.
    for (let s = STRIP.start + 12; s < STRIP.end - 10; s += 5 + rand() * 3) {
      plant(s, side * (40 + rand() * 4))
      const rise = Math.sin((s - STRIP.start) / (STRIP.end - STRIP.start) * Math.PI)
      fan(0, 0, -3, (bamboo ? 14 : 21) + rise * 11 + rand() * 6, 10, rand() < .54 ? 0 : 1, .9, false, true)
    }
    if (bamboo) {
      for (let s = STRIP.start + 9; s < STRIP.end - 9; s += 2.5 + rand() * 2) {
        plant(s, side * (21 + rand() * 12))
        cane(side, false)
      }
      for (let s = STRIP.start + 7; s < STRIP.end - 7; s += 1.08 + rand() * 1.6) {
        plant(s, side * (13.7 + rand() * 6))
        cane(side, true)
      }
    } else {
      for (let s = STRIP.start + 10; s < STRIP.end - 10; s += 3.5 + rand() * 3) {
        const clearing = side > 0 && s > STRIP.inn - 44 && s < STRIP.inn + 28
        plant(s, side * (clearing ? 41 : 26 + rand() * 12))
        cedar(24 + rand() * 19, 6 + rand() * 3)
      }
      for (let s = STRIP.start + 8; s < STRIP.end - 8; s += 3.8 + rand() * 3) {
        if (side > 0 && s > STRIP.inn - 94 && s < STRIP.inn + 29) continue
        plant(s, side * (17.9 + rand() * 5))
        cedar(14 + rand() * 14, 4.6 + rand() * 2)
      }
    }
    for (let s = STRIP.start + 5; s < STRIP.end - 5; s += 2.25 + fern() * 2) {
      if (!bamboo && side > 0 && Math.abs(s - STRIP.inn) < 23) continue
      plant(s, side * (13.9 + fern() * 3.7))
      brush()
    }
  }

  // Compute normals on the full surface alone, then reuse their packed
  // bytes with both sets of indices. No duplicate vertex store for LOD.
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  if (bamboo) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  const normals = geo.getAttribute('normal')
  geo.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(normals.array, n => Math.round(n * 127)), 3, true))
  geo.setIndex(faces.concat(far))
  geo.computeBoundingSphere()
  const color = new THREE.BufferAttribute(new Uint8Array(positions.length), 3, true)
  geo.setAttribute('color', color)
  const season = leafPainter(color, Uint8Array.from(inks), Uint8Array.from(shades))
  season('spring')
  return { geometry: geo, full: faces.length, far: far.length, start: faces.length, season }
}

// Retain two bytes per vertex for the seasonal repaint, no JS mesh recipe.
function leafPainter(color: THREE.BufferAttribute, inks: Uint8Array, shades: Uint8Array) {
  const paints = palette.map(row => row.map(c => new THREE.Color(c)))
  return (s: Season) => {
    const k = seasons[s]
    for (let i = 0; i < inks.length; i++) {
      const c = paints[inks[i]][k]
      const f = shades[i] / 128
      const snow = s === 'winter' && inks[i] !== 8 ? Math.max(0, f - .96) * .85 : 0
      color.setXYZ(i, Math.min(1, c.r * f + snow), Math.min(1, c.g * f + snow), Math.min(1, c.b * f + snow))
    }
    color.needsUpdate = true
  }
}

/** One low timber inn above the bend. Its front (+X in this local frame)
 * turns towards the arriving cab. Both long and end walls have paper
 * screens, so the first glimmer in the trees is also a window. */
function ryokan(track: Track, origin: number): Part {
  const frame = artFrameAt(track, origin + STRIP.inn / track.getLength(), 24.7, .23)
  const batch = new GeometryBatch({ finish: 'baked' })
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, fx?: ArtPieceFx) =>
    batch.box(frame, [x, y, z], [w, h, d], color, undefined, fx)
  const snow = { snow: true }, lamp = { glow: true }
  const cedar = 0x713b29, timber = 0x412a22, plaster = 0xcbb592, slate = 0x344452
  const windows = [0xffb452, 0xffdc94, 0xf68b3a, 0x957554, 0xffca71]
  // Squash the top of a box along the ridge to get one continuous hip
  // roof. No overlapping tile cards on the slopes in the long shot.
  const hip = new THREE.BoxGeometry()
  const position = hip.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0) position.setXYZ(i, position.getX(i) * .052, .5, position.getZ(i) * .62)
  }
  hip.computeVertexNormals()
  function roof(x: number, y: number, z: number, w: number, h: number, d: number) {
    box(x, y - .17, z, w, .36, d, 0x252a32)
    batch.add(hip, frame, new THREE.Vector3(x, y + h / 2, z), new THREE.Vector3(w, h, d), slate, undefined, snow)
    box(x, y + h + .09, z, w * .066, .28, d * .68, 0x202c33, snow)
  }

  box(0, .04, 0, 12, 1.64, 28, 0x625e58)
  box(0, 2.71, 0, 11, 3.74, 26, cedar)
  box(0, 6.05, 0, 10.2, 3.2, 25.6, plaster)
  roof(0, 7.72, 0, 14.5, 3.58, 30)
  roof(0, 4.23, 0, 14.9, 1.74, 30.5)
  roof(7, 3.74, 0, 6.6, 1.65, 7.5)
  hip.dispose()
  box(6.6, .58, 0, 2.8, .66, 27, timber)
  box(7.37, 3.92, 0, .48, .38, 27, timber)
  for (const sign of [-1, 1]) {
    box(8.9, 1.85, sign * 2.49, .31, 4.12, .31, cedar)
    box(7.42, 1.8, sign * 11.55, .22, 4.12, .22, cedar)
  }
  for (let i = 0; i < 7; i++) {
    const z = (i - 3) * 3.56
    box(5.52, 2.47, z, .13, 2.48, 3.18, windows[i % 5], lamp)
    box(5.14, 6.33, z, .14, 1.77, 3.18, windows[(i + 2) % 5], lamp)
  }
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const x = (j - 1) * 3.2
      box(x, 2.5, sign * 13.04, 2.75, 2.38, .14, windows[j], lamp)
      box(x, 6.33, sign * 12.84, 2.75, 1.77, .14, windows[4 - j], lamp)
    }
  }
  // The cut never switches off a window, lantern or its support.
  for (const z of [-2.5, 2.5]) {
    batch.cylinder(frame, [9.25, 2.72, z], [.84, 1.12, .84], 0xff6327, 8, undefined, lamp)
    box(9.25, 3.46, z, .21, .46, .21, timber)
  }
  for (const z of [-13.6, -8, -4.1, 4.1, 8, 13.6]) {
    box(10.47, .51, z, .31, 1.68, .31, timber)
    box(10.47, 1.55, z, .62, .83, .62, 0xffad39, lamp)
    box(10.47, 2.03, z, .89, .16, .89, slate, snow)
  }
  const far = batch.bakedIndexCount

  // Narrow shoji mullions above a continuous sill; open veranda and
  // banisters underneath, broken in the middle for the indigo noren.
  for (const y of [2.28, 3.34, 6.31]) box(y < 4 ? 5.63 : 5.26, y, 0, .12, .09, 25, timber)
  for (let i = -10; i <= 10; i++) {
    const z = i * (3.56 / 3)
    box(5.64, 2.48, z, .16, 2.64, .077, timber)
    box(5.26, 6.33, z, .11, 1.91, .073, timber)
  }
  for (const sign of [-1, 1]) {
    for (const y of [2.25, 3.37, 6.33]) box(0, y, sign * (y < 4 ? 13.14 : 12.94), 9.65, .097, .12, timber)
    for (let j = -4; j <= 4; j++) {
      const x = j * (3.2 / 3)
      box(x, 2.45, sign * 13.15, .12, 2.58, .13, cedar)
      box(x, 6.34, sign * 12.95, .12, 1.88, .13, cedar)
    }
    box(7.84, 1.98, 8 * sign, .25, .17, 10.5, cedar)
    for (let i = 0; i < 13; i++) box(7.84, 1.39, (2.9 + .85 * i) * sign, .14, 1.12, .14, timber)
    for (let i = 0; i < 2; i++) box(7.42, 2.29, (4.72 + 3.56 * i) * sign, .23, 3.02, .23, cedar)
    for (const y of [2.14, 3.3]) box(9.25, y, 2.5 * sign, .58, .12, .58, timber)
    box(9.49, 2.88, .62 * sign, .085, 1.41, 1.17, 0x20395a)
    batch.cylinder(frame, [9.54, 2.96, .62 * sign], [.52, .035, .52], 0xf9dfaa, 8, [0, 0, Math.PI / 2])
  }
  for (let j = 0; j < 4; j++) box(8.38 + .82 * j, .17 - j * .1, 0, .83, 1.22 - j * .2, 4.35, 0x887567, snow)
  for (let j = 0; j < 2; j++) box(12 + 1.3 * j, -.23, .23 * Math.sin(j * 3.7), 1.12, .66, 2.65, 0x978a78, snow)
  const geometry = batch.finish()!
  return { geometry, full: geometry.index!.count, start: 0, far }
}

/** One draw per grove, one for the inn. No extra light, transparent
 * surface or shadow caster. Distant views refer to the same vertex data. */
export class QuietJourney {
  private readonly plots: { part: Part; mesh: THREE.Mesh; level: number; inn: boolean }[] = []

  constructor(root: THREE.Group, track: Track) {
    for (const station of track.stationMarkers) {
      const reach = quietJourneyAt(track, station.index)
      if (!reach) continue
      const { kind, origin } = reach
      const map = kind === 'bamboo' ? bambooTile() : null
      this.add(root, kind, grove(track, origin, kind), new THREE.MeshLambertMaterial({ vertexColors: true, map }))
      if (kind === 'forest-inn') this.add(root, 'ryokan', ryokan(track, origin), makeArtKitSolidMaterial())
    }
  }

  private add(root: THREE.Group, name: string, part: Part, material: THREE.Material) {
    withAtmosphere(material as unknown as Parameters<typeof withAtmosphere>[0])
    const mesh = tagGroup(new THREE.Mesh(part.geometry, material), 'quiet-' + name)
    mesh.userData.seedTable = artSeedTable(part.geometry)
    mesh.name = 'quiet-' + name
    mesh.visible = false
    registerWarmupObject(mesh)
    root.add(mesh)
    this.plots.push({ part, mesh, level: 0, inn: name === 'ryokan' })
  }

  setSeason(season: Season) {
    for (const { part } of this.plots) part.season?.(season)
  }

  beforeRender(camera: THREE.Camera, height: number, lamps: number) {
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    for (const p of this.plots) {
      const sphere = p.part.geometry.boundingSphere!
      const distance2 = sphere.center.distanceToSquared(camera.position)
      // Keep the lit facade a little farther into the blue hour.
      const limit = sphere.radius + (p.inn ? 670 + 260 * lamps : 1160) + (p.level ? 60 : 0)
      if (!p.level && distance2 > limit * limit) continue
      const near = Math.sqrt(distance2) - sphere.radius
      const detail = hysteresis(p.level === 2, projectedPixels(1, near, focal), 2.7, 2.2)
      const level = distance2 > limit * limit ? 0 : detail ? 2 : 1
      if (level === p.level) continue
      p.level = level
      p.mesh.visible = level > 0
      p.part.geometry.setDrawRange(level === 2 ? 0 : p.part.start, level === 2 ? p.part.full : p.part.far)
    }
  }
}
