import * as THREE from 'three'
import { ART_KIT_UNIFORMS, artSeedTable, artStationFrame } from './ArtKit'
import { tagGroup } from './worldHash'
import { registerWarmupObject } from './warmup'
import { TAKAYAMA } from './matsuriLayout'
import { matsuriAtlas } from './matsuriAtlas'
import { buildMatsuri, matsuriDetail } from './matsuriGeometry'
import { focalPixels } from './projectedSize'
import { groundHeightAt, terrainRelief, type Track } from './Track'
import type { NearRowPiece } from './nearRowLayout'
import type { Neighbour } from './Passengers'
import { festivalStreet } from './matsuriStreet'
import type { FestivalGlow } from './glowCards'

/** One cutout draw. Lamp dimming is a vertex operation shared with the station clock. */
export class Matsuri {
  private readonly mesh: THREE.Mesh
  private readonly center: THREE.Vector3
  readonly glows: FestivalGlow[]
  readonly neighbours: Neighbour[]
  readonly report: { triangles: number; coarse: number }
  private level = 0

  constructor(root: THREE.Group, track: Track, barns: readonly NearRowPiece[]) {
    const frame = artStationFrame(track, TAKAYAMA)
    const markerS = track.markerFor(TAKAYAMA).tFraction * track.getLength()
    const street = festivalStreet(
      barns,
      frame,
      markerS,
      (piece, x, z, d) => groundHeightAt(track.pointAt(piece.t).y, d) + terrainRelief(x, z, d),
    )
    this.neighbours = street.neighbours
    const { geometry, glows, full, coarse } = buildMatsuri(street.fronts)
    geometry.applyMatrix4(frame)
    geometry.computeBoundingSphere()
    this.center = geometry.boundingSphere!.center
    this.report = { triangles: full / 3, coarse: coarse / 3 }
    this.glows = glows.map((g) => {
      const { x, y, z } = new THREE.Vector3(g.x, g.y, g.z).applyMatrix4(frame)
      return { ...g, x, y, z, ceiling: y + g.ceiling - g.y }
    })
    const mat = new THREE.MeshBasicMaterial({
      map: matsuriAtlas(),
      vertexColors: true,
      alphaTest: 0.39,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uMatsuri = ART_KIT_UNIFORMS.uKitGlow
      shader.vertexShader =
        'uniform float uMatsuri;\nattribute vec3 aNight;\n' +
        shader.vertexShader.replace(
          '#include <color_vertex>',
          '#include <color_vertex>\n vColor.rgb = mix(vColor.rgb, aNight, clamp((uMatsuri - 0.12) / 0.9, 0.0, 1.0));',
        )
    }
    mat.customProgramCacheKey = () => 'takayama-matsuri'
    this.mesh = tagGroup(new THREE.Mesh(geometry, mat), 'station-matsuri')
    this.mesh.userData.seedTable = artSeedTable(geometry)
    this.mesh.visible = false
    registerWarmupObject(this.mesh)
    root.add(this.mesh)
  }

  /** Only the close range needs the extra halos. */
  beforeRender(camera: THREE.Camera, height: number): boolean {
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    const level = matsuriDetail(this.level, this.center.distanceTo(camera.position), focal)
    if (level !== this.level) {
      this.level = level
      this.mesh.visible = level > 0
      const full = this.report.triangles * 3
      this.mesh.geometry.setDrawRange(level === 1 ? full : 0, level === 1 ? this.report.coarse * 3 : full)
    }
    return level === 2
  }
}
