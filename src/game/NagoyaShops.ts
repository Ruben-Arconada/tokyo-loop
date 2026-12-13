import * as THREE from 'three'
import { ART_KIT_UNIFORMS, artSeedTable, artStationFrame } from './ArtKit'
import { registerWarmupObject } from './warmup'
import { tagGroup } from './worldHash'
import { focalPixels } from './projectedSize'
import { NAGOYA } from './nagoyaLayout'
import { nagoyaAtlas } from './nagoyaAtlas'
import { buildNagoyaShops, buildShopGlass, shopDetail } from './nagoyaGeometry'
import type { Track } from './Track'

export class NagoyaShops {
  private readonly mesh: THREE.Mesh
  private readonly glass: THREE.Mesh
  private readonly clock = { value: 0 }
  readonly report: { triangles: number; coarse: number; glass: number }
  private level = 0

  constructor(root: THREE.Group, track: Track) {
    const { geometry, coarse, triangles } = buildNagoyaShops()
    const frame = artStationFrame(track, NAGOYA)
    geometry.applyMatrix4(frame)
    geometry.computeBoundingSphere()
    const glass = buildShopGlass().applyMatrix4(frame)
    this.report = { triangles, coarse, glass: glass.index!.count / 3 }
    const mat = new THREE.MeshBasicMaterial({
      map: nagoyaAtlas(),
      vertexColors: true,
      alphaTest: 0.39,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uShopGlow = ART_KIT_UNIFORMS.uKitGlow
      shader.uniforms.uShopClock = this.clock
      shader.vertexShader =
        'uniform float uShopGlow, uShopClock;\nattribute vec4 aNight;\n' +
        shader.vertexShader
          .replace(
            '#include <color_vertex>',
            '#include <color_vertex>\n vColor.rgb = mix(vColor.rgb, aNight.rgb, clamp((uShopGlow - 0.12) / 0.9, 0.0, 1.0));',
          )
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n if (aNight.w > 0.0) transformed.y -= 0.045 * (1.0 + sin(1.7 * uShopClock + aNight.w * 2.4));',
          )
    }
    mat.customProgramCacheKey = () => 'nagoya-shops'
    this.mesh = tagGroup(new THREE.Mesh(geometry, mat), 'station-nagoya-shops')
    this.mesh.userData.seedTable = artSeedTable(geometry)
    this.mesh.visible = false
    registerWarmupObject(this.mesh)
    const clear = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })
    this.glass = tagGroup(new THREE.Mesh(glass, clear), 'station-nagoya-glass')
    this.glass.userData.seedTable = artSeedTable(glass)
    this.glass.visible = false
    registerWarmupObject(this.glass)
    root.add(this.mesh, this.glass)
  }

  beforeRender(camera: THREE.Camera, height: number, time: number) {
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    const geometry = this.mesh.geometry
    const level = shopDetail(this.level, geometry.boundingSphere!.center.distanceTo(camera.position), focal)
    if (level === 2) this.clock.value = time
    if (level === this.level) return
    this.level = level
    this.mesh.visible = level > 0
    this.glass.visible = level === 2
    geometry.setDrawRange(0, 3 * (level === 2 ? this.report.triangles : this.report.coarse))
  }
}
