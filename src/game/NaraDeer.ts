import * as THREE from 'three'
import { ART_KIT_UNIFORMS, artFrameAt, artSeedTable } from './ArtKit'
import { ART_STATION } from './artStations'
import { ELBOW, SOD, senbeiSheet, senbeiStand } from './deerSenbei'
import type { Track } from './Track'
import { tagGroup } from './worldHash'
import { registerWarmupObject } from './warmup'
import { focalPixels } from './projectedSize'
import { SikaShape, sika } from './deerShape'

const smooth = THREE.MathUtils.smoothstep
function nod(t: number, when: number, length: number) {
  const x = (t - when) / length
  return smooth(x, 0, 0.4) * (1 - smooth(x, 0.48, 1))
}

/** The keeper offers a cracker. First the stag bows, then the fawn
 * copies him twice, with a much faster return the second time. */
export function requestSenbei(t: number) {
  const time = t % 6.3
  return smooth(time, 0, 0.56) * (1 - smooth(time, 4.35, 5.06))
}

export class NaraDeer {
  private readonly mesh: THREE.Mesh
  private readonly center: THREE.Vector3
  private readonly bones = Array.from({ length: 10 }, () => new THREE.Matrix4())
  private readonly turn = new THREE.Matrix4()
  private readonly move = new THREE.Matrix4()
  private last = -Infinity
  private detailed = false
  readonly report: { triangles: number; coarse: number }

  constructor(root: THREE.Group, track: Track) {
    // Beyond the stopping mark on the park side. Nara is level here, so the
    // artFrameAt ground sample holds for the whole rise (tests check the rim).
    const t = track.markerFor(ART_STATION.nara).tFraction + 44.65 / track.getLength()
    const frame = artFrameAt(track, t, 10.43, Math.PI - 0.39)
    this.center = new THREE.Vector3().setFromMatrixPosition(frame)
    const shape = new SikaShape()
    sika(shape, 0, false)
    sika(shape, 4, true)
    senbeiStand(shape)
    const { geometry, full, coarse } = shape.build()
    geometry.setDrawRange(0, coarse)
    // Includes both poses, the offer and the pine. A GPU joint never
    // mutates a vertex buffer or the world signature of the bind pose.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(1.75, 2.8, 0), 6.2)
    // Use the same directional and hemisphere lights as the park. A small
    // painted spill under the eaves keeps the vendor readable at closing time.
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: senbeiSheet(), alphaTest: 0.39 })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnow = ART_KIT_UNIFORMS.uKitSnow
      shader.uniforms.uSnowColor = ART_KIT_UNIFORMS.uKitSnowColor
      shader.uniforms.uDusk = ART_KIT_UNIFORMS.uKitGlow
      shader.uniforms.uDeer = { value: this.bones }
      shader.vertexShader =
        /* glsl */ `
        attribute float powder, joint, stallLight;
        uniform float uSnow, uDusk;
        uniform vec3 uSnowColor;
        uniform mat4 uDeer[10];
        varying vec4 vStall;
      ` +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            /* glsl */ `
          mat4 pose = uDeer[int(joint)];
          vec3 objectNormal = mat3(pose) * normal;
        `,
          )
          .replace('#include <begin_vertex>', 'vec3 transformed = (pose * vec4(position,1.)).xyz;')
          .replace(
            '#include <color_vertex>',
            /* glsl */ `
          #include <color_vertex>
          vColor.rgb = mix(vColor.rgb, uSnowColor, powder * uSnow * .86);
          float evening = clamp((uDusk-.12)/.9,0.,1.);
          vStall.rgb = mix(vec3(.105,.103,.1),vec3(.008,.010,.016),evening)
                 + stallLight * mix(vec3(.15),vec3(.095,.064,.038),evening);
          // The train beam is tuned for dark ballast. Keep the side of
          // the park in the penumbra as it sweeps across the stop.
          vStall.a = 1. - evening * .81;
        `,
          )
      shader.fragmentShader =
        'varying vec4 vStall;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance = diffuseColor.rgb * vStall.rgb;',
        ).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= vStall.a;')
    }
    mat.customProgramCacheKey = () => 'nara-sika-lit'
    this.mesh = tagGroup(new THREE.Mesh(geometry, mat), 'nara-sika')
    this.mesh.userData.seedTable = artSeedTable(geometry)
    this.mesh.applyMatrix4(frame)
    this.mesh.visible = false
    registerWarmupObject(this.mesh)
    root.add(this.mesh)
    this.report = { triangles: full / 3, coarse: coarse / 3 }
    // 0.86 and 0.57 u to the shoulder, against the keeper's 1.42 u.
    this.bones[0].makeScale(0.49, 0.49, 0.49).setPosition(-1.255, SOD, 0.125)
    this.bones[4]
      .makeRotationY(Math.PI + 0.23)
      .scale(new THREE.Vector3(0.33, 0.33, 0.33))
      .setPosition(1.028, SOD, 0.19)
  }

  private pose(j: number, bow: number, time: number, offer: number) {
    const b = this.bones,
      t = time + j
    const lift = 0.022 * Math.sin(t * 2.35) + 0.12 * offer
    b[j + 1]
      .copy(b[j])
      .multiply(this.move.makeTranslation(0.5, 1.45, 0))
      .multiply(this.turn.makeRotationZ(lift - 0.86 * bow))
      .multiply(this.move.makeTranslation(-0.5, -1.45, 0))
    b[j + 2]
      .copy(b[j + 1])
      .multiply(this.move.makeTranslation(0.79, 2.19, 0))
      .multiply(this.turn.makeRotationY((j ? 1 : -1) * (0.51 - 0.56 * offer + 0.09 * Math.sin(t * 2.25))))
      .multiply(this.turn.makeRotationZ(0.13 * offer - 0.53 * bow - 0.065 * Math.sin(t * 2.1)))
      .multiply(this.move.makeTranslation(-0.79, -2.19, 0))
    b[j + 3]
      .copy(b[j + 2])
      .multiply(this.move.makeTranslation(0.725, 2.365, 0))
      .multiply(this.turn.makeRotationZ(0.14 * Math.sin(t * 7.7) + 0.21 * bow))
      .multiply(this.move.makeTranslation(-0.725, -2.365, 0))
  }

  beforeRender(camera: THREE.Camera, height: number, time: number) {
    const d2 = this.center.distanceToSquared(camera.position)
    const visible = d2 < 260 * 260
    this.mesh.visible = visible
    if (!visible) return
    // Eight pixels per unit to show the spots, hysteresis for a rolling stop.
    // The test happens before the animation throttle: two views can share time.
    const focal = focalPixels(camera.projectionMatrix.elements[5], height)
    const close = d2 < (focal / (this.detailed ? 7.4 : 8)) ** 2
    if (close !== this.detailed) {
      this.mesh.geometry.setDrawRange(0, 3 * (close ? this.report.triangles : this.report.coarse))
      this.detailed = close
    }
    if (time === this.last || (!close && Math.abs(time - this.last) < 0.125)) return
    const t = time % 6.3,
      offer = requestSenbei(t)
    this.bones[8]
      .makeTranslation(ELBOW[0], ELBOW[1], 0)
      .multiply(this.turn.makeRotationZ(1.05 - 1.01 * offer))
      .multiply(this.move.makeTranslation(-ELBOW[0], -ELBOW[1], 0))
    this.pose(0, nod(t, 0.62, 1.65) + 0.72 * nod(t, 2.94, 1.26), time, offer)
    this.pose(4, 0.9 * nod(t, 1.28, 1.24) + nod(t, 2.65, 0.81) + 0.7 * nod(t, 3.58, 0.86), time, offer)
    this.last = time
  }
}
