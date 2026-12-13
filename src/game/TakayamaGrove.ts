import * as THREE from 'three'
import { artSeedTable, artStationFrame } from './ArtKit'
import { withAtmosphere } from './atmosphere'
import { TAKAYAMA } from './matsuriLayout'
import type { NearRowPiece } from './nearRowLayout'
import { focalPixels } from './projectedSize'
import type { Season } from './Seasons'
import { leafTile, takayamaDetail, takayamaTrees } from './takayamaTrees'
import { groundHeightAt, terrainRelief, type Track } from './Track'
import { registerWarmupObject } from './warmup'
import { tagGroup } from './worldHash'

/** JL08's shelter belt. World lighting and fog, no new shadow pass. */
export class TakayamaGrove {
  private readonly mesh: THREE.Mesh
  private readonly center: THREE.Vector3
  readonly report: { triangles: number; coarse: number }
  readonly setSeason: (season: Season) => void
  private level = 0

  constructor(root: THREE.Group, track: Track, barns: readonly NearRowPiece[]) {
    const frame = artStationFrame(track, TAKAYAMA)
    const inverse = frame.clone().invert()
    const origin = track.markerFor(TAKAYAMA).tFraction
    const length = track.getLength()
    const point = new THREE.Vector3()
    // Project the whole footprint into the station frame, including yaw.
    const lots = barns.map(p => {
      point.set(p.x, p.baseY, p.z).applyMatrix4(inverse)
      const yaw = p.yaw - Math.atan2(frame.elements[8], frame.elements[10])
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw))
      const half = (c * p.length + s * p.depth) / 2
      return { back: -point.x + (c * p.depth + s * p.length) / 2, start: point.z - half, end: point.z + half }
    })
    const { geometry, full, coarse, setSeason } = takayamaTrees(lots, (d, z) => {
      point.set(-d, 0, z).applyMatrix4(frame)
      return groundHeightAt(track.pointAt(origin + z / length).y, d) + terrainRelief(point.x, point.z, d) - frame.elements[13]
    })
    this.setSeason = setSeason
    this.report = { triangles: full / 3, coarse: coarse / 3 }
    geometry.applyMatrix4(frame)
    geometry.computeBoundingSphere()
    this.center = geometry.boundingSphere!.center
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTile() })
    withAtmosphere(material as unknown as Parameters<typeof withAtmosphere>[0])
    this.mesh = tagGroup(new THREE.Mesh(geometry, material), 'takayama-grove')
    this.mesh.userData.seedTable = artSeedTable(geometry)
    this.mesh.visible = false
    this.mesh.name = 'takayama-grove'
    registerWarmupObject(this.mesh)
    root.add(this.mesh)
  }

  beforeRender(camera: THREE.Camera, height: number, _time: number) {
    const distance = this.center.distanceTo(camera.position)
    const level = takayamaDetail(this.level, distance, focalPixels(camera.projectionMatrix.elements[5], height))
    if (level === this.level) return
    this.level = level
    this.mesh.visible = level > 0
    const full = 3 * this.report.triangles
    this.mesh.geometry.setDrawRange(level === 1 ? full : 0, level === 1 ? 3 * this.report.coarse : full)
  }
}
