import * as THREE from 'three'
import { DAY_TINT_UNIFORM } from './DayNightCycle'
import { tagGroup } from './worldHash'
import { mulberry32 } from './Rng'
import { groundHeightAt, type Track } from './Track'
import { flowering, type cherryWalk, type Cherry } from './hanamiLayout'
import type { Season } from './Seasons'
import { PLATFORM_GEOM } from './platformGeom'

/** One indexed piece per stop. Each limb forks at a shared collar. The
 * alternating sunlit and cool faces give the bark some relief even at dusk. */
export function cherryBoughs(scene: THREE.Scene, orchard: Cherry[], established: Cherry[]) {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = []
  const rand = mulberry32(0x651e89)
  const bark = [0x533e3e, 0x654b41, 0x735545, 0x614947, 0x4d3836].map(h => new THREE.Color(h))
  const limb = (a: THREE.Vector3, b: THREE.Vector3, foot: number, tip: number, sides = 4) => {
    const axis = b.clone().sub(a).normalize()
    const u = new THREE.Vector3(-axis.y, axis.x, 0).normalize()
    const v = new THREE.Vector3().crossVectors(axis, u)
    const start = pos.length / 3
    for (let j = 0; j < sides; j++) {
      const t = j * Math.PI * 2 / sides
      const d = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t))
      const c = bark[Math.floor(rand() * bark.length)]
      pos.push(...a.clone().addScaledVector(d, foot).toArray(), ...b.clone().addScaledVector(d, tip).toArray())
      rgb.push(c.r * .75, c.g * .75, c.b * .75, c.r, c.g, c.b)
      const l = start + j * 2, r = start + (j + 1) % sides * 2
      indices.push(l, r, r + 1, l, r + 1, l + 1)
    }
  }
  for (const tree of [...orchard, ...established]) {
    const s = tree.scale
    const base = new THREE.Vector3(tree.x, tree.y, tree.z)
    const theta = rand() * 6.28
    const at = (a: number, h: number, r: number) => base.clone().addScaledVector(new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r), s)
    const join = at(theta, 1.86, .16)
    const planted = orchard.includes(tree)
    if (planted) {
      const knee = at(theta + .64, .75, .19)
      limb(at(theta, -.25, 0), knee, .46 * s, .31 * s, 6)
      limb(at(theta + .64, .66, .18), join, .33 * s, .24 * s, 6)
    } else {
      // The old cylindrical trunks finish at 3.1 times their scale.
      limb(at(theta, 2.95, 0), at(theta + .8, 4.18, .69), .29 * s, .055 * s)
    }
    for (let i = 0; i < (planted ? 4 : 3); i++) {
      const a = theta + i * 2.4
      const reach = 1.25 + .96 * rand()
      const fork = at(a, 2.51 + rand() * .7, reach * .55)
      limb(join, fork, .167 * s, .087 * s)
      limb(fork, at(a + .24, 3.92 + rand() * .39, reach), .093 * s, .02 * s)
      limb(fork, at(a - .45, 3.74, reach * .72), .079 * s, .018 * s, 3)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))
  scene.add(tagGroup(mesh, 'hanami-branches'))
  return mesh
}

/** One draw replaces the old square points. Particle seeds and landing
 * sites are static. Only the clock, light and weather go to the GPU. */
export class BlossomBreeze {
  private uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 }, uWind: { value: 0 },
    uSeason: { value: 1 }, uHeight: { value: 1 },
  }

  constructor(scene: THREE.Scene, track: Track, trees: Cherry[], walks: ReturnType<typeof cherryWalk>[], rand: () => number) {
    const sites: number[] = []
    const seeds: number[] = []
    const release = (x: number, y: number, z: number, h: number, permanent: boolean, drift = 1) => {
      sites.push(x, y, z)
      // The signed spread encodes the garden exception without another attribute.
      seeds.push(h, rand(), .55 + rand() * .61, drift * (permanent ? 1 : -1))
    }
    const p = new THREE.Vector3(), tangent = new THREE.Vector3()
    for (const tree of trees) {
      track.pointAt(tree.t, p)
      track.tangentAt(tree.t, tangent).setY(0).normalize()
      const offset = (tree.z - p.z) * tangent.x - (tree.x - p.x) * tangent.z
      // No petals drifting over the former site of a refused tree.
      for (let i = 0; i < 6; i++) {
        const a = rand() * Math.PI * 2
        const r = (1 + rand() * 1.4) * tree.scale
        const dx = Math.cos(a) * r, dz = Math.sin(a) * r
        const u = tree.t + (dx * tangent.x + dz * tangent.z) / track.getLength()
        const ground = groundHeightAt(track.pointAt(u, p).y, offset + dz * tangent.x - dx * tangent.z)
        const h = tree.y + (3.4 + rand() * 1.4) * tree.scale - ground
        release(tree.x + dx, ground, tree.z + dz, Math.max(h, 1.2), tree.evergreen)
      }
    }
    for (const { centre, forward, right, side, evergreen, t } of walks) {
      // Under the eaves the breeze trickles in from the two open ends
      // and the lip of the platform, below the roof. Never inside the cab.
      for (let i = 0; i < 156; i++) {
        const end = i % 3 === 0
        const z = end ? (i % 2 ? 1 : -1) * (PLATFORM_GEOM.len / 2 - 1 - rand() * 5) : (rand() - .5) * (PLATFORM_GEOM.len - 2)
        const x = PLATFORM_GEOM.inner + .55 + rand() * (end ? 7 : 1.65)
        const p = centre.clone().addScaledVector(right, side * x).addScaledVector(forward, z)
        release(p.x, p.y + PLATFORM_GEOM.top, p.z, 2.8 + rand() * 1.25, evergreen, .38)
      }
      for (let i = 0; i < 148; i++) {
        const z = (i % 2 ? -1 : 1) * (38 + rand() * 43)
        const x = (rand() < .5 ? 1 : -1) * (3.35 + rand() * 6)
        const u = t + z / track.getLength()
        const p = track.pointAt(u), d = track.tangentAt(u)
        p.addScaledVector(new THREE.Vector3(-d.z, 0, d.x).normalize(), x)
        release(p.x, groundHeightAt(p.y, x), p.z, 4.2 + rand() * 2, evergreen, .88)
      }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(sites, 3))
    geometry.setAttribute('aFlight', new THREE.Float32BufferAttribute(seeds, 4))
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uDayTint: DAY_TINT_UNIFORM, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      transparent: true, depthWrite: false, fog: true,
      vertexShader: /* glsl */ `
        attribute vec4 aFlight;
        uniform float uTime, uHeight, uNight, uSeason, uWind;
        uniform vec3 uDayTint;
        varying vec4 vPetal;
        varying vec3 vRoll;
        #include <fog_pars_vertex>
        void main() {
          float seed = aFlight.y;
          vec4 mvPosition = viewMatrix * vec4(position, 1.);
          if (dot(mvPosition.xyz,mvPosition.xyz) > 12100. || mvPosition.z > 12. ||
              (uSeason < 1. && (aFlight.w < 0. || fract(seed * 71.3) > uSeason))) {
            gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 1.; return;
          }
          float phase = fract(seed + uTime * aFlight.z / aFlight.x);
          float angle = seed * 31.4 + uTime * (2.1 + .83 * aFlight.z);
          float gust = sin(uTime * .68 + position.z * .081);
          vec3 pos = position;
          pos.y += (1. - phase) * aFlight.x + .05 * sin(angle * 2.);
          pos.xz += abs(aFlight.w) * (vec2(.84 * gust, .56 * sin(angle * .51)) * (1. + uWind) +
             vec2(sin(angle), cos(angle * 1.14)) * .28);
          mvPosition = viewMatrix * vec4(pos, 1.);
          gl_Position = projectionMatrix * mvPosition;
          float width = (.054 + seed * .037) * uHeight * projectionMatrix[1][1] / max(.3,-mvPosition.z);
          gl_PointSize = clamp(width, 1., 15.);
          float a = smoothstep(0., .1, phase) * (1. - smoothstep(.91, 1., phase)) * smoothstep(.34, 1.45, width);
          vec3 color = mix(vec3(1.,.34,.57),vec3(1.,.82,.79),seed);
          vPetal = vec4(color * uDayTint * mix(1.04,.31,uNight), a);
          vRoll = vec3(cos(angle),sin(angle), .39 + .58 * abs(cos(angle * 1.47)));
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vPetal;
        varying vec3 vRoll;
        #include <fog_pars_fragment>
        void main() {
          vec2 uv = gl_PointCoord * 2. - 1.;
          vec2 p = mat2(vRoll.x,-vRoll.y,vRoll.y,vRoll.x) * uv;
          p.x /= vRoll.z * (.83 + p.y * .21);
          float d = dot(p,p) + max(0., .24 - abs(p.x)) * max(0.,p.y) * 2.;
          gl_FragColor = vec4(vPetal.rgb * (1. + .17*p.y), vPetal.a * (1. - smoothstep(.55, 1., d)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    })
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    const size = new THREE.Vector2()
    points.onBeforeRender = renderer => { this.uniforms.uHeight.value = renderer.getDrawingBufferSize(size).y }
    points.userData.seedTable = new Float32Array([...sites, ...seeds])
    scene.add(tagGroup(points, 'petal-drift'))
  }

  season(s: Season) { this.uniforms.uSeason.value = flowering(s).petals }
  tick(time: number, night: number, windy: boolean) {
    this.uniforms.uTime.value = time
    this.uniforms.uNight.value = night
    this.uniforms.uWind.value = windy ? .48 : 0
  }
}
