import * as THREE from 'three'
import { STATIONS } from '../data/stations'
import { artSeedTable, artStationFrame, GeometryBatch, makeArtKitSolidMaterial } from './ArtKit'
import { type Track, groundHeightAt } from './Track'
import { LETTERING, type Print, yardAt } from './placeArt'
import { PLOTS } from './placePlots'
import { tagGroup } from './worldHash'
import { registerWarmupObject } from './warmup'
import type { Season } from './Seasons'
import { focalPixels } from './projectedSize'

const labels = Object.keys(LETTERING) as Print[]

/** Handpainted shop fascias and one enamel clock. The last row is white
 * for masonry, timber and foliage. All scenes share this one texture. */
function signSheet() {
  const sheet = document.createElement('canvas')
  sheet.width = 1024
  sheet.height = 512
  const c = sheet.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 1024, 512)
  for (const [i, name] of labels.entries()) {
    c.save()
    c.translate((i % 8) * 128 + 64, Math.floor(i / 8) * 128 + 64)
    const line = LETTERING[name]
    c.fillStyle =
      name === 'snow'
        ? '#622048'
        : ['market', 'noodles', 'cart', 'skewers'].includes(name)
          ? '#a93622'
          : ['tea', 'teaField', 'gateTea', 'warehouse'].includes(name)
            ? '#205046'
            : '#182f49'
    c.fillRect(-64, -64, 128, 128)
    c.fillStyle = '#fff3c9'
    c.strokeStyle = '#e7c475'
    c.lineWidth = 2
    if (name === 'clock') {
      c.beginPath()
      c.arc(0, 0, 58, 0, 2 * Math.PI)
      c.fill()
      c.stroke()
      c.fillStyle = '#182722'
      for (let j = 0; j < 12; j++) {
        c.fillRect(-2, -53, 4, j % 3 ? 8 : 13)
        c.rotate(Math.PI / 6)
      }
      c.rotate(0.99)
      c.fillRect(-3, -38, 6, 40)
      c.rotate(-1.97)
      c.fillRect(-3, -29, 6, 33)
    } else {
      c.strokeRect(-58, -57, 116, 114)
      const vertical = name === 'tower' || name === 'snow'
      c.font = 'bold 80px "Hiragino Kaku Gothic ProN", sans-serif'
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      if (vertical) {
        c.scale(1, 1 / line.length)
        for (let j = 0; j < line.length; j++) c.fillText(line[j], 0, (j - (line.length - 1) / 2) * 104)
      } else c.fillText(line, 0, 4, 103)
    }
    c.restore()
  }
  const map = new THREE.CanvasTexture(sheet)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

interface View {
  mesh: THREE.Mesh
  coarse: number
  summer: boolean
  level: number
  far: number
}

export class LocalViews {
  private views: View[] = []
  private summer = false

  constructor(root: THREE.Group, track: Track) {
    const material = makeArtKitSolidMaterial()
    material.map = signSheet()
    // Reuse the kit night ramp, tinting the light with the printed inks.
    const compile = material.onBeforeCompile
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace('vColor.rgb * uKitGlow', 'vColor.rgb * sampledDiffuseColor.rgb * uKitGlow')
    }
    material.customProgramCacheKey = () => 'local-view-ink-v1'
    const plane = new THREE.PlaneGeometry()
    const stamp = plane.getAttribute('uv')
    const cones = new Map<number, THREE.CylinderGeometry>()
    for (const [i, station] of STATIONS.entries()) {
      const place = station.placeId
      const lot = PLOTS[place]?.[0],
        yard = yardAt(place)
      if (!lot || !yard) continue
      const frame = artStationFrame(track, i)
      const railY = frame.elements[13]
      const [x0, x1, z0, z1, h] = lot
      const foot = place === 'nagoya' ? railY - 0.58 : Math.min(groundHeightAt(railY, x0), groundHeightAt(railY, x1)) - 0.06
      frame.multiply(new THREE.Matrix4().makeTranslation((x0 + x1) / 2, foot - railY, (z0 + z1) / 2))
      if (place === 'nagoya') frame.multiply(new THREE.Matrix4().makeRotationY(0.15))
      const batch = new GeometryBatch({ finish: 'baked' })
      const uv: number[] = []
      for (const p of yard.prints) {
        batch.add(plane, frame, new THREE.Vector3(...p.pos), new THREE.Vector3(...p.size, 1), 0xffffff, new THREE.Euler(0, p.yaw, 0), {
          glow: true,
        })
        const j = labels.indexOf(p.print)
        for (let k = 0; k < stamp.count; k++)
          uv.push(((j % 8) + 0.03 + 0.94 * stamp.getX(k)) / 8, 1 - (Math.floor(j / 8) + 0.97 - 0.94 * stamp.getY(k)) / 4)
      }
      let coarse = 0
      for (const [j, p] of yard.pieces.entries()) {
        if (p.shape === 'cone') {
          let g = cones.get(p.top)
          if (!g) {
            g = new THREE.CylinderGeometry(p.top * 0.5, 0.5, 1, 8)
            cones.set(p.top, g)
          }
          batch.add(g, frame, new THREE.Vector3(...p.center), new THREE.Vector3(...p.size), p.color, new THREE.Euler(...p.rot), p)
        } else if (p.shape === 'cylinder') batch.cylinder(frame, p.center, p.size, p.color, p.sides, p.rot, p)
        else batch.box(frame, p.center, p.size, p.color, p.rot, p)
        if (j + 1 === yard.coarse) coarse = batch.bakedIndexCount
      }
      const geo = batch.finish()!
      geo.computeBoundingSphere()
      const coords = new Float32Array(2 * geo.getAttribute('position').count)
      coords.fill(0.125)
      coords.set(uv)
      geo.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
      const mesh = tagGroup(new THREE.Mesh(geo, material), 'local-view-' + place)
      mesh.userData.seedTable = artSeedTable(geo)
      mesh.visible = false
      registerWarmupObject(mesh)
      root.add(mesh)
      this.views.push({ mesh, coarse, summer: yard.summer, level: 0, far: h >= 24 ? 740 : 450 })
    }
    plane.dispose()
    for (const g of cones.values()) g.dispose()
  }

  setSeason(season: Season) {
    this.summer = season === 'summer'
  }

  beforeRender(camera: THREE.Camera, height: number) {
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    for (const v of this.views) {
      const geo = v.mesh.geometry
      const d2 = geo.boundingSphere!.center.distanceToSquared(camera.position)
      const near = Math.max(149, Math.min(295, focal / (v.level === 2 ? 3.7 : 4.2)))
      const far = v.far + (v.level ? 25 : 0)
      const level = d2 > far * far ? 0 : (v.summer ? this.summer : d2 < near * near) ? 2 : 1
      if (level === v.level) continue
      v.level = level
      v.mesh.visible = level > 0
      geo.setDrawRange(0, level === 2 ? Infinity : v.coarse)
    }
  }
}
