import * as THREE from 'three'
import { tagGroup } from './worldHash.ts'
import { buildBallastBed, SLEEPER_BOARD, SLEEPER_PITCH, SLEEPER_WOOD, SLEEPERS_PER_TILE, RAIL_OFFSET } from './trackBed.ts'
import { TURNOUT_END, type PassingLine } from './passingLine.ts'
import { mulberry32 } from './Rng.ts'

/** One dry/snow bed, one batch of timber and a sweep of paired steel rails
 * plus contact wire per passing loop. All three are local, lit and culled.
 * The two tongues share the main line's last sleepers and tuck under its
 * rail heads. No independent grid to shimmer over the main formation. */
export class PassingTrack {
  private readonly uv: { attr: THREE.BufferAttribute; dry: Float32Array; snow: Float32Array }[] = []
  private readonly runs: { group: THREE.Group; ends: THREE.Vector3[]; ties: THREE.InstancedMesh }[] = []

  constructor(
    root: THREE.Group,
    line: PassingLine,
    gravel: THREE.Material,
    boards: THREE.Material,
    timber: THREE.BufferGeometry,
  ) {
    const steel = new THREE.MeshStandardMaterial({ roughness: 0.48, metalness: 0.58, vertexColors: true })
    const length = line.length
    const pitch = length / Math.floor(length / SLEEPER_PITCH)
    const dummy = new THREE.Object3D()
    const shade = new THREE.Color()
    const w = SLEEPER_WOOD
    const random = mulberry32(302)
    for (const section of line.sections) {
      const group = new THREE.Group()
      const start = section.start * length - TURNOUT_END
      const end = section.start * length + section.span + TURNOUT_END
      const ties = tagGroup(new THREE.InstancedMesh(timber, boards, Math.ceil((end - start) / pitch) + 1), 'passing-sleepers')
      let index = 0
      for (let k = Math.ceil(start / pitch); k * pitch < end; k++) {
        const t = (k * pitch) / length
        if (line.offset(t) < 1.1) continue
        const p = line.pointAt(-t)
        dummy.position.copy(p)
        dummy.position.y += SLEEPER_BOARD.centreDrop - 0.012
        dummy.lookAt(p.copy(dummy.position).add(line.tangentAt(-t)))
        dummy.updateMatrix()
        ties.setMatrixAt(index, dummy.matrix)
        ties.setColorAt(
          index++,
          shade.setHSL(w.hue + random() * w.hueSpan, w.sat + random() * w.satSpan, w.light + random() * w.lightSpan),
        )
      }
      ties.count = index
      ties.receiveShadow = true
      group.add(ties)

      const samples = []
      const positions: number[] = [],
        colors: number[] = [],
        indices: number[] = []
      const web = new THREE.Color(0x724934),
        top = new THREE.Color(0xadb2b8),
        wire = new THREE.Color(0x2a2926)
      const steps = Math.ceil((end - start) / 5)
      const ends = []
      for (let i = 0; i <= steps; i++) {
        const d = start + ((end - start) * i) / steps
        const t = d / length
        const p = line.pointAt(-t)
        const f = line.tangentAt(-t).negate()
        if (i % 16 === 0 || i === steps) ends.push(p)
        samples.push({ x: p.x, y: p.y - 0.012, z: p.z, tx: f.x, ty: f.y, tz: f.z, v: d / (pitch * SLEEPERS_PER_TILE) })
        const strip = (a: number, ya: number, b: number, yb: number, tint: THREE.Color) => {
          const n = positions.length / 3
          positions.push(p.x - f.z * a, p.y + ya, p.z + f.x * a, p.x - f.z * b, p.y + yb, p.z + f.x * b)
          colors.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
          if (i > 0) indices.push(n - stride, n + 1 - stride, n, n, n + 1 - stride, n + 1)
        }
        // Unshared vertices on each face give a bright top and shaded webs.
        const stride = 2 * (2 * 3 + 3)
        const h = 0.084 - 0.028 * (1 - THREE.MathUtils.smoothstep(line.offset(t), 0, 0.35))
        for (const x of [-RAIL_OFFSET, RAIL_OFFSET]) {
          strip(x - 0.07, -0.035, x - 0.07, h, web)
          strip(x - 0.07, h, x + 0.07, h, top)
          strip(x + 0.07, h, x + 0.07, -0.035, web)
        }
        const y = line.centreY(-t) - p.y
        strip(-0.04, y, 0, y + 0.045, wire)
        strip(0, y + 0.045, 0.04, y, wire)
        strip(0.04, y, -0.04, y, wire)
      }
      const rails = new THREE.BufferGeometry()
      rails.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      rails.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      rails.setIndex(indices)
      rails.computeVertexNormals()
      const rail = tagGroup(new THREE.Mesh(rails, steel), 'passing-rails')
      rail.receiveShadow = true
      const bed = buildBallastBed(samples, () => false)
      const geo = new THREE.BufferGeometry()
      const attr = new THREE.BufferAttribute(bed.uvDry.slice(), 2)
      geo.setAttribute('position', new THREE.BufferAttribute(bed.positions, 3))
      geo.setAttribute('normal', new THREE.BufferAttribute(bed.normals, 3))
      geo.setAttribute('uv', attr)
      geo.setIndex(new THREE.BufferAttribute(bed.indices, 1))
      this.uv.push({ attr, dry: bed.uvDry, snow: bed.uvSnow })
      const ballast = tagGroup(new THREE.Mesh(geo, gravel), 'passing-bed')
      ballast.receiveShadow = true
      group.add(rail, ballast)
      root.add(group)
      this.runs.push({ group, ends, ties })
    }
  }

  setWinter(winter: boolean) {
    for (const { attr, dry, snow } of this.uv) {
      attr.set(winter ? snow : dry)
      attr.needsUpdate = true
    }
  }

  beforeRender(camera: THREE.Camera) {
    for (const run of this.runs) {
      let closest = Infinity
      for (const p of run.ends) closest = Math.min(closest, camera.position.distanceToSquared(p))
      run.group.visible = closest < 1050 ** 2
      run.ties.visible = closest < 310 ** 2
    }
  }
}
