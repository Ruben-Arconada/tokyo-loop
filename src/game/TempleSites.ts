import * as THREE from 'three'
import { STATIONS } from '../data/stations'
import { artSeedTable, artStationFrame, makeArtKitSolidMaterial } from './ArtKit'
import { PRECINCTS } from './landmarkLayout'
import { precinctGeometry } from './precinctGeometry'
import { focalPixels, hysteresis, projectedPixels } from './projectedSize'
import { groundHeightAt, type Track } from './Track'
import { registerWarmupObject } from './warmup'
import { tagGroup } from './worldHash'

/** One indexed mesh per site, no shadow casters, textures or local lights. */
export class TempleSites {
  private readonly plots: { mesh: THREE.Mesh; center: THREE.Vector3; coarse: number; level: number }[] = []

  constructor(root: THREE.Group, track: Track) {
    const material = makeArtKitSolidMaterial()
    for (const p of PRECINCTS) {
      const index = STATIONS.findIndex((s) => s.id === p.station && s.placeId === p.station)
      if (index < 0) continue
      const frame = artStationFrame(track, index)
      const height = frame.elements[13]
      // The pagoda's terrace meets the crown at its uphill edge. Its outer
      // columns run down the slope. Other courtyards sit on level ground.
      const ground = groundHeightAt(height, p.name === 'pagoda' ? 0 : p.x)
      frame.multiply(new THREE.Matrix4().makeTranslation(p.x, ground - height, p.z))
      frame.multiply(new THREE.Matrix4().makeRotationY(p.yaw))
      const { geometry, coarse } = precinctGeometry(p, frame)
      const mesh = tagGroup(new THREE.Mesh(geometry, material), 'precinct-' + p.station)
      mesh.userData.seedTable = artSeedTable(geometry)
      mesh.visible = false
      registerWarmupObject(mesh)
      root.add(mesh)
      this.plots.push({ mesh, center: geometry.boundingSphere!.center, coarse, level: 0 })
    }
  }

  beforeRender(camera: THREE.Camera, height: number) {
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    for (const plot of this.plots) {
      const d2 = plot.center.distanceToSquared(camera.position)
      if (!plot.level && d2 > 440 * 440) continue
      const level = d2 > 480 * 480 ? 0 : hysteresis(plot.level === 2, projectedPixels(1, Math.sqrt(d2), focal), 5, 4) ? 2 : 1
      if (level === plot.level) continue
      plot.level = level
      plot.mesh.visible = level > 0
      plot.mesh.geometry.setDrawRange(0, level === 2 ? Infinity : plot.coarse)
    }
  }
}
