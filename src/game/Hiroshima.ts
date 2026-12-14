import * as THREE from 'three'
import { artSeedTable, makeArtKitSolidMaterial } from './ArtKit'
import { tramPosition, tramTrack } from './hiroshimaLayout'
import { riverside } from './hiroshimaRiver'
import { street, streetcar, streetPrints } from './hiroshimaTram'
import { focalPixels } from './projectedSize'
import type { Track } from './Track'
import type { Season } from './Seasons'
import { registerWarmupObject } from './warmup'
import { tagGroup } from './worldHash'

export class Hiroshima {
  private readonly ground: { mesh: THREE.Mesh; coarse: number; reach: number }[] = []
  private readonly avenue: THREE.Mesh
  private readonly car: THREE.Mesh
  private readonly rail: ReturnType<typeof tramTrack>
  readonly setSeason: (s: Season) => void

  constructor(root: THREE.Group, track: Track) {
    this.rail = tramTrack(track)
    const { frame, rails, length } = this.rail
    const material = makeArtKitSolidMaterial()
    const transit = makeArtKitSolidMaterial()
    transit.map = streetPrints()
    const plot = (id: string, geo: THREE.BufferGeometry, coarse: number, reach: number) => {
      const mesh = tagGroup(new THREE.Mesh(geo, id === 'riverside' ? material : transit), 'hiroshima-' + id)
      mesh.userData.seedTable = artSeedTable(geo)
      mesh.visible = false
      registerWarmupObject(mesh)
      root.add(mesh)
      if (reach) this.ground.push({ mesh, coarse, reach })
      return mesh
    }
    const bank = riverside(frame)
    this.setSeason = bank.season
    plot('riverside', bank.geo, bank.coarse, 525)
    const line = street(frame, rails, length)
    this.avenue = plot('avenue', line.geo, line.coarse, 358)
    this.car = plot('tram', streetcar(), 0, 0)
    this.car.userData.dynamic = true
    this.car.quaternion.setFromRotationMatrix(rails)
  }

  beforeRender(camera: THREE.Camera, height: number, time: number) {
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    for (const { mesh, coarse, reach } of this.ground) {
      const d = camera.position.distanceTo(mesh.geometry.boundingSphere!.center)
      mesh.visible = d < reach
      if (mesh.visible) mesh.geometry.setDrawRange(0, d < Math.min(196, Math.max(100, focal / 5)) ? Infinity : coarse)
    }
    this.car.visible = this.avenue.visible
    if (!this.car.visible) return
    const { rails, length } = this.rail
    this.car.position.set(0, 0, tramPosition(time + 7, length)).applyMatrix4(rails)
    this.car.updateMatrixWorld()
  }
}
