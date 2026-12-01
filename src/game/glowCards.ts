import * as THREE from 'three'
import { NEON_RECORD } from './neonAtlas.ts'

/**
 * Night halos — the Cloudpunk trick at Cloudpunk's real price, which is not a
 * bloom pass. Every lit fixture that already exists (neon columns, platform
 * lamps, paper lanterns) gets one soft additive billboard, all of them in ONE
 * instanced draw call that only exists after dusk.
 *
 * This is a POST-PASS over the built scene: it reads instance positions back
 * from the tagged pools and never rolls the world's dice, so the deterministic
 * world is byte-identical with or without it. The mesh itself is marked
 * `dynamic` — it is atmosphere, not the world, and the fingerprints and the
 * sectorizer both ignore it (same standing as the clouds).
 */

interface GlowSource {
  /** Regex over `userData.semanticGroup` of the pools to read. */
  match: RegExp
  /** Halo colour; null = per-design colour passed by the caller. */
  color: THREE.Color | null
  size: number
  /** Neon instances come as front/back pairs at one spot — take every 2nd. */
  stride: number
  yLift: number
  /** Platform fixtures hang under a roof: clip their halo at its underside (see `ceilingAbove`). */
  roofed: boolean
}

const SOURCES: GlowSource[] = [
  { match: /^neon-signs-(\d+)$/, color: null, size: 7.2, stride: 2, yLift: 0, roofed: false },
  { match: /^platform-lamp-bodies$/, color: new THREE.Color(0xfff2c0), size: 3.4, stride: 1, yLift: 0.05, roofed: true },
  { match: /^platform-lanterns$/, color: new THREE.Color(0xffb64a), size: 2.3, stride: 1, yLift: 0, roofed: true },
]

// ————————————————————————————————————————————————————————————————
// Halos under a roof.
//
// A halo is a camera-facing card ±1.7 u around a lamp hung at ~5.75 u, so it
// reaches ~7.5 u — higher than most canopy sheets (5.4–6.5 u in the station
// kit). From the cab that is invisible (the card is behind the roof's
// underside, which is what you look at), but from any camera ABOVE the roof
// the top half of the card is in front of the roof sheet and the depth test
// lets it through: fans of lamplight lying on top of the canopies.
//
// The fix keeps the card's size (the glow under the roof is the point) and
// clips it at the ceiling instead: once, at build time, a few short rays go
// up from around each lamp into the platform structure — every station kit
// shell, the authored ArtPasses and the legacy canopy pools — and the lowest
// hit is that halo's ceiling. The shader fades the card out over the last
// CEILING_FADE below it, so from below the light pools softly against the
// soffit and from above nothing pokes through. Same draw, same program: one
// more float per instance.
// ————————————————————————————————————————————————————————————————

/** Groups whose meshes can be a roof over a platform fixture. */
const CEILING_GROUPS = /^(stationkit-|art021-|art023-|platform-(roof|fascia|ridges|beams)$)/
/**
 * Where the rays start, around the fixture: off its axis, so a ray never runs
 * up the lamp's own housing and rod (0.5 u wide), and wide enough to catch a
 * sloping sheet or an eave beside the lamp, which the card also reaches.
 */
const CEILING_PROBE = 1.0
/** The card fades to nothing over this distance below its ceiling (a soft edge, not a cut). */
const CEILING_FADE = 0.35
/** No ceiling: past anything a halo could reach. */
const NO_CEILING = 1e5

/** Soft round glow, drawn once — artwork with a fixed shape, not a die roll. */
function makeHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31)
  g.addColorStop(0, 'rgba(255,255,255,0.6)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.22)')
  g.addColorStop(0.7, 'rgba(255,255,255,0.06)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.NoColorSpace
  return tex
}

const GLOW_VERTEX = /* glsl */ `
  attribute vec3 aPos;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aCeil;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFade;
  varying float vY;
  varying float vCeil;
  void main() {
    vUv = uv;
    vColor = aColor;
    vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
    vec3 up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
    vec3 world = aPos + (right * position.x + up * position.y) * aSize;
    // World height is linear across the card, so interpolating it is exact.
    vY = world.y;
    vCeil = aCeil;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    // Far clusters of halos would sum into a wall of light — fade them out
    // before they can gang up.
    vFade = 1.0 - smoothstep(550.0, 1300.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`

const GLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uGlow;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFade;
  varying float vY;
  varying float vCeil;
  void main() {
    // Nothing of a roofed halo above its roof's underside (see CEILING_GROUPS).
    float a = texture2D(uMap, vUv).a * (1.0 - smoothstep(vCeil - ${CEILING_FADE.toFixed(2)}, vCeil, vY));
    if (vFade <= 0.001 || a <= 0.003) discard;
    gl_FragColor = vec4(vColor * (a * uGlow * vFade), 1.0);
  }
`

/**
 * The lowest roof underside over a fixture at (x, y, z), within the card's
 * reach, or NO_CEILING. Build time only (~200 fixtures × 4 short rays against
 * the platform structure); three's mesh raycast tests each mesh's bounding
 * sphere first, so the thirty stations away from this lamp cost nothing.
 */
function ceilingAbove(
  ray: THREE.Raycaster,
  hits: THREE.Intersection[],
  meshes: THREE.Mesh[],
  x: number,
  y: number,
  z: number,
  reach: number,
): number {
  ray.far = reach + CEILING_FADE
  let lowest = NO_CEILING
  for (const [dx, dz] of [[CEILING_PROBE, 0], [-CEILING_PROBE, 0], [0, CEILING_PROBE], [0, -CEILING_PROBE]]) {
    ray.ray.origin.set(x + dx, y, z + dz)
    hits.length = 0
    ray.intersectObjects(meshes, false, hits)
    if (hits.length > 0) lowest = Math.min(lowest, hits[0].point.y)
  }
  return lowest
}

export class GlowCards {
  readonly mesh: THREE.Mesh | null
  private readonly uniforms = { uMap: { value: null as THREE.Texture | null }, uGlow: { value: 0 } }

  /**
   * @param neonColors halo colour per neon design index (the sign's tube
   * colour) — glowCards reads geometry back but should not guess art.
   */
  constructor(scene: THREE.Scene, neonColors: string[]) {
    scene.updateMatrixWorld(true)
    const pos: number[] = []
    const size: number[] = []
    const col: number[] = []
    const world = new THREE.Vector3()
    const mat = new THREE.Matrix4()
    const ceil: number[] = []
    const roofed: boolean[] = []
    const tint = new THREE.Color()
    const ceilings: THREE.Mesh[] = []
    scene.traverse((obj) => {
      const group = (obj.userData.semanticGroup as string) ?? ''
      if ((obj as THREE.Mesh).isMesh && !obj.userData.dynamic && CEILING_GROUPS.test(group)) ceilings.push(obj as THREE.Mesh)
      // The neon in one mesh (D2-3, neonAtlas.ts): its banners ride in the
      // fused mesh's record table [design, matrix…] instead of an instance
      // matrix. Same halo as a `neon-signs-<design>` pool, read the same way.
      if (group === 'neon-signs' && obj.userData.seedTable) {
        const rec = obj.userData.seedTable as Float32Array
        const src = SOURCES[0]
        for (let o = 0; o < rec.length; o += NEON_RECORD * src.stride) {
          mat.fromArray(rec, o + 1)
          world.setFromMatrixPosition(mat).applyMatrix4(obj.matrixWorld)
          pos.push(world.x, world.y + src.yLift, world.z)
          size.push(src.size * Math.max(0.6, Math.hypot(mat.elements[0], mat.elements[1], mat.elements[2])))
          tint.set(neonColors[rec[o]] ?? '#ffffff')
          col.push(tint.r, tint.g, tint.b)
          roofed.push(src.roofed)
        }
        return
      }
      const inst = obj as THREE.InstancedMesh
      if (!(inst as THREE.InstancedMesh).isInstancedMesh) return
      for (const src of SOURCES) {
        const m = group.match(src.match)
        if (!m) continue
        if (src.color) tint.copy(src.color)
        else tint.set(neonColors[Number(m[1])] ?? '#ffffff')
        for (let i = 0; i < inst.count; i += src.stride) {
          inst.getMatrixAt(i, mat)
          world.setFromMatrixPosition(mat).applyMatrix4(inst.matrixWorld)
          pos.push(world.x, world.y + src.yLift, world.z)
          // Neon halos scale with their sign (the matrix carries the scale);
          // fixed fixtures take their size as-is — reading the matrix column
          // on a ROTATED lamp inflated its halo by up to 41% (Marco, round 1).
          const s = src.color ? 1 : Math.max(0.6, Math.hypot(mat.elements[0], mat.elements[1], mat.elements[2]))
          size.push(src.size * s)
          col.push(tint.r, tint.g, tint.b)
          roofed.push(src.roofed)
        }
        break
      }
    })
    if (pos.length === 0) {
      this.mesh = null
      return
    }
    const ray = new THREE.Raycaster()
    ray.ray.direction.set(0, 1, 0)
    const hits: THREE.Intersection[] = []
    for (let i = 0; i < roofed.length; i++) {
      ceil.push(roofed[i] ? ceilingAbove(ray, hits, ceilings, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], size[i]) : NO_CEILING)
    }
    const quad = new THREE.PlaneGeometry(2, 2)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = quad.index
    geo.setAttribute('position', quad.getAttribute('position'))
    geo.setAttribute('uv', quad.getAttribute('uv'))
    geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3))
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 1))
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(col), 3))
    geo.setAttribute('aCeil', new THREE.InstancedBufferAttribute(new Float32Array(ceil), 1))
    geo.instanceCount = pos.length / 3
    this.uniforms.uMap.value = makeHaloTexture()
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: GLOW_VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, material)
    // Spans the whole ring; culling a single draw call buys nothing.
    mesh.frustumCulled = false
    // Atmosphere, not world: out of the fingerprints and the sectorizer.
    mesh.userData.dynamic = true
    mesh.renderOrder = 2
    this.mesh = mesh
    scene.add(mesh)
  }

  /** Halos live between the first window and true night, like the windows do. */
  update(nightFactor: number) {
    if (!this.mesh) return
    const g = THREE.MathUtils.smoothstep(nightFactor, 0.12, 0.8)
    this.uniforms.uGlow.value = g
    this.mesh.visible = g > 0.01
  }
}
