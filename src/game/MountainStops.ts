import * as THREE from 'three'
import { GeometryBatch, artSeedTable, artStationFrame, artStationSide, makeArtKitSolidMaterial } from './ArtKit'
import { MOUNTAIN_STOPS, mountainDetail, mountainRecipe } from './mountainStopsLayout'
import { mountainPrints, printUV } from './mountainPrints'
import { focalPixels } from './projectedSize'
import type { Track } from './Track'
import { registerWarmupObject } from './warmup'
import { tagGroup } from './worldHash'
import { WOODS, hillsAt } from './mountainWoods'
import { leafTile } from './takayamaTrees'
import type { FabricObstacle } from './cityFabricLayout'
import type { Season } from './Seasons'

export { mountainObstacles } from './mountainStopsLayout'

export class MountainStops {
  private readonly plots: { mesh: THREE.Mesh; start: number; count: number; level: number }[] = []

  private readonly woods: { mesh: THREE.Mesh; stand: ReturnType<typeof hillsAt>; level: number }[] = []

  constructor(root: THREE.Group, track: Track, buildings: readonly FabricObstacle[]) {
    const material = makeArtKitSolidMaterial()
    material.map = mountainPrints()
    const plane = new THREE.PlaneGeometry()
    for (const stop of MOUNTAIN_STOPS) {
      const frame = artStationFrame(track, stop.index)
      const side = artStationSide(stop.index)
      const batch = new GeometryBatch({ finish: 'baked' })
      const recipe = mountainRecipe(stop)
      // Front faces read left to right from the track on either platform.
      // Keep near-only prints before the shared ones. The middle range then
      // draws just the permanent prints and bodies, never a floating placard.
      const start = (recipe.panels.length - recipe.coarsePanels) * plane.index!.count
      const sheet = plane.getAttribute('uv')
      const printed: number[] = []
      for (const { center: [x, y, z], width, height, face, print } of recipe.panels.reverse()) {
        const yaw = face === 'train' ? -side * Math.PI / 2 : Math.PI
        batch.add(plane, frame, new THREE.Vector3(side * x, y, z), new THREE.Vector3(width, height, 1), 0xffffff,
          new THREE.Euler(0, yaw, 0))
        for (let k = 0; k < sheet.count; k++) printed.push(...printUV(stop.place, print, sheet.getX(k), sheet.getY(k)))
      }
      let coarse = 0
      for (const [i, p] of recipe.pieces.entries()) {
        const pos: [number, number, number] = [side * p.center[0], p.center[1], p.center[2]]
        const rot: [number, number, number] = [p.rot[0], side * p.rot[1], side * p.rot[2]]
        if (p.shape === 'cylinder') batch.cylinder(frame, pos, p.size, p.color, p.sides, rot, p)
        else batch.box(frame, pos, p.size, p.color, rot, p)
        if (i + 1 === recipe.coarse) coarse = batch.bakedIndexCount
      }
      const geometry = batch.finish()!
      const uv = new Float32Array(2 * geometry.getAttribute('position').count)
      for (let i = printed.length; i < uv.length; i += 2) {
        uv[i] = .86
        uv[i + 1] = .25
      }
      uv.set(printed)
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      const mesh = tagGroup(new THREE.Mesh(geometry, material), 'station-mountain-' + stop.place)
      mesh.userData.seedTable = artSeedTable(geometry)
      mesh.visible = false
      registerWarmupObject(mesh)
      root.add(mesh)
      this.plots.push({ mesh, start, count: coarse - start, level: 0 })
    }
    plane.dispose()
    const woodland = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTile() })
    for (const place of WOODS) {
      const stand = hillsAt(track, place, buildings)
      const mesh = tagGroup(new THREE.Mesh(stand.geo, woodland), 'woodland-' + place)
      mesh.userData.seedTable = artSeedTable(stand.geo)
      mesh.visible = false
      registerWarmupObject(mesh)
      root.add(mesh)
      this.woods.push({ mesh, stand, level: 0 })
    }
  }

  setSeason(season: Season) {
    for (const w of this.woods) w.stand.season(season)
  }

  beforeRender(camera: THREE.Camera, height: number) {
    for (const w of this.woods) {
      const d = w.stand.geo.boundingSphere!.center.distanceTo(camera.position)
      const level = d > (w.level ? 1380 : 1320) ? 0 : d < (w.level === 2 ? 570 : 515) ? 2 : 1
      if (level === w.level) continue
      w.level = level
      w.mesh.visible = level > 0
      w.stand.geo.setDrawRange(level === 2 ? 0 : w.stand.near, level === 2 ? w.stand.near : w.stand.far)
    }
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    for (const plot of this.plots) {
      const d = plot.mesh.geometry.boundingSphere!.center.distanceTo(camera.position)
      const level = mountainDetail(plot.level, d, focal)
      if (level === plot.level) continue
      plot.level = level
      plot.mesh.visible = level > 0
      plot.mesh.geometry.setDrawRange(level === 2 ? 0 : plot.start, level === 2 ? Infinity : plot.count)
    }
  }
}
