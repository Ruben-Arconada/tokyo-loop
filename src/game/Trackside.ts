import * as THREE from 'three'
import type { Track } from './Track'
import { fenceShift, type PassingLine } from './passingLine'
import { groundHeightAt, HILL_STATION_ID } from './Track'
import { STATIONS } from '../data/stations'
import { worldStream } from './Rng'
import { tagGroup } from './worldHash'
import { makeArtMaterial } from './ArtKit'
import { COAST_SPAN, HILL_WALLS, levelCrossingT, zoneTierAt } from './Scenery'
import type { Season } from './Seasons'
import { visibleThroughFog } from './drawDistance'
import { distanceForPixels, focalPixels } from './projectedSize'
import {
  CORRIDOR,
  chunksInViewBound,
  corridorGaps,
  shellCorridorSpans,
  digitSegments,
  elementRuns,
  fencePosts,
  hectometrePosts,
  corridorScore,
  trimCorridorView,
  worstChunkSum,
  type CorridorElement,
  type CorridorSide,
  type HectoPost,
} from './corridorLayout'
import { enforceVegCorridorBudget, type VegCorridorReport } from './vegContract'
import { ShellClearance } from './stationShells'

// ————————————————————————————————————————————————————————————————
// The railway corridor (0.2.4, WP-V · VEG-1 opaque).
//
// Fence on both sides (metal in town, concrete-and-timber in the quiet
// stretches, none toward the sea), a concrete cable trough on the right, a
// drainage ditch and the white hectometre posts on the left. WHERE each
// piece goes is corridorLayout.ts; this file only turns those numbers into
// geometry and decides, per frame, which of the chunks are worth drawing.
//
// Rules this module keeps, and why:
//   · OPAQUE GEOMETRY ONLY, vertex-coloured, on the kit's own material
//     (ArtKit.makeArtMaterial('opaque')): no texture, no alphaTest, no new
//     lit material — a material with new parameters links new programs when
//     the headlight or the shadows come on (acta C7). Same parameters as
//     ArtPass023's park edge, so the same program.
//   · ONE fused mesh per equal-length chunk of track,
//     so a chunk off screen or past the cut costs
//     nothing. castShadow off: posts 0.15 across are under one shadow texel.
//   · Every Y asks the ground (groundHeightAt) at its own lateral offset.
//   · Thin things are drawn as ridges and prisms, closed toward every camera
//     the game has, never as one-sided cards: the CCTV and the outside orbit
//     look at the near fence from behind.
//   · Built LAST among the static world, so the structural fingerprint keeps
//     every existing key and the semantic one gains `veg-corridor` only.
// ————————————————————————————————————————————————————————————————

/** Calibration, in one place — what to touch live, and what each number does. */
export const CORRIDOR_TUNING = Object.freeze({
  /** Feature that decides the projected-size cut: the fence's height. */
  cutFeature: 1.2,
  /** A chunk whose nearest sample would show the fence smaller than this many device pixels is not drawn. */
  cutPixels: 1.0,
  /** Cap on the cut, whatever the screen: it is what keeps "in view" at three chunks on a 4K desktop. */
  cutMax: 700,
  /** Hysteresis on the cut, as a fraction: a chunk on the threshold must not blink. */
  cutHysteresis: 0.06,
  /**
   * Radius granted to every visibility sample: the widest lateral reach
   * (7.0) and height (1.4) of the corridor plus half the sample spacing
   * (10), so a segment between two samples cannot be in view while both
   * sample spheres are out of it.
   */
  samplePad: 18,
  /** Spacing of the visibility samples along a chunk. */
  sampleStep: 20,
  /** Winter: how far toward snow white a fully snow-masked vertex goes. */
  snowAmount: 0.88,
})

/** Palette (sRGB). Muted on purpose: the corridor frames the picture, it does not compete with it. */
const P = {
  curb: 0x8e8b83,
  metalPost: 0x5b6660,
  metalRail: 0x707b75,
  concretePost: 0xb3afa4,
  timberRail: 0x6c4b33,
  troughSide: 0x86837b,
  troughLid: 0xa9a69d,
  ditchLip: 0xa9a69c,
  ditchFloor: 0x3c3b36,
  hectoWhite: 0xf1f1ec,
  hectoInk: 0x1c1e21,
  snow: 0xedf1f3,
} as const

type FenceStyle = 'metal' | 'quiet'

/** Codes for the seed table, so the hash reads every emplacement as numbers. */
const SEED = { run: 1, post: 2, hecto: 3 } as const
const ELEMENT_CODE: Record<CorridorElement, number> = { fence: 1, trough: 2, ditch: 3, hecto: 4 }

/** Vertex soup for one chunk. Plain arrays: this runs once, at build. */
class ChunkBuilder {
  readonly positions: number[] = []
  readonly colors: number[] = []
  readonly snow: number[] = []
  readonly indices: number[] = []
  private readonly c = new THREE.Color()
  private readonly e1 = new THREE.Vector3()
  private readonly e2 = new THREE.Vector3()
  private readonly nrm = new THREE.Vector3()

  vertex(p: THREE.Vector3, color: number, shade: number, snow: number): number {
    this.c.set(color).multiplyScalar(shade)
    this.positions.push(p.x, p.y, p.z)
    this.colors.push(this.c.r, this.c.g, this.c.b)
    this.snow.push(snow)
    return this.positions.length / 3 - 1
  }

  /** Whether triangle (a, b, c) faces along `hint`. */
  private faces(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, hint: THREE.Vector3): boolean {
    this.e1.subVectors(b, a)
    this.e2.subVectors(c, a)
    this.nrm.crossVectors(this.e1, this.e2)
    return this.nrm.dot(hint) >= 0
  }

  /**
   * One face swept along a run: `edge0[j]`→`edge1[j]` is the face's profile
   * edge at sample j. Wound so its front faces `hint` (checked on the first
   * quad; a profile face does not turn over along a run).
   */
  sweep(edge0: THREE.Vector3[], edge1: THREE.Vector3[], c0: number, c1: number, snow0: number, snow1: number, hint: THREE.Vector3, shade = 1) {
    const n = edge0.length
    if (n < 2) return
    const base = this.positions.length / 3
    for (let j = 0; j < n; j++) {
      this.vertex(edge0[j], c0, shade, snow0)
      this.vertex(edge1[j], c1, shade, snow1)
    }
    const flip = !this.faces(edge0[0], edge1[0], edge0[1], hint)
    for (let j = 0; j < n - 1; j++) {
      const a = base + j * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      if (flip) this.indices.push(a, c, b, b, c, d)
      else this.indices.push(a, b, c, b, d, c)
    }
  }

  /** A quad a→b→c→d (in loop order), wound to face `hint`. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: number, shade: number, snowLow: number, snowHigh: number, hint: THREE.Vector3) {
    const i0 = this.vertex(a, color, shade, snowLow)
    const i1 = this.vertex(b, color, shade, snowLow)
    const i2 = this.vertex(c, color, shade, snowHigh)
    const i3 = this.vertex(d, color, shade, snowHigh)
    if (this.faces(a, b, c, hint)) this.indices.push(i0, i1, i2, i0, i2, i3)
    else this.indices.push(i0, i2, i1, i0, i3, i2)
  }

  get triangles() {
    return this.indices.length / 3
  }
}

/** A frame on the track at arc length `s`: centreline, horizontal tangent and normal (+ = driver's right). */
interface Frame {
  p: THREE.Vector3
  u: THREE.Vector3
  n: THREE.Vector3
  widening?: number
}

interface Chunk {
  mesh: THREE.Mesh
  /** Visibility samples along the centreline, xyz packed. */
  samples: Float32Array
  sphere: THREE.Sphere
  triangles: number
  colors: THREE.BufferAttribute
  base: Float32Array
  snow: Float32Array
}

export class Trackside {
  readonly report: VegCorridorReport
  private readonly chunks: Chunk[] = []
  private readonly length: number
  private readonly track: Track
  private readonly rng = worldStream('veg-corridor')
  private readonly passing?: PassingLine

  // Per-frame scratch: the pass allocates nothing.
  private readonly scores = new Float64Array(CORRIDOR.chunks)
  private readonly frustum = new THREE.Frustum()
  private readonly projScreen = new THREE.Matrix4()
  private readonly probe = new THREE.Sphere()
  /** Live counters from the last pass, and the worst seen since load — what a probe reads to check the design bound. */
  liveDraws = 0
  liveTriangles = 0
  peakDraws = 0
  peakTriangles = 0

  constructor(scene: THREE.Scene, track: Track, shells: ShellClearance = ShellClearance.none, passing?: PassingLine) {
    this.passing = passing
    this.track = track
    this.length = track.getLength()
    const L = this.length
    const hillIdx = STATIONS.findIndex((s) => s.id === HILL_STATION_ID)
    const gaps = corridorGaps(track, {
      crossingT: levelCrossingT(track),
      coast: { from: COAST_SPAN.from, to: COAST_SPAN.to, seaSide: this.seaSide((COAST_SPAN.from + COAST_SPAN.to) / 2) },
      hill: { center: track.markerFor(Math.max(0, hillIdx)).tFraction, ...HILL_WALLS },
      shells: shellCorridorSpans(track, shells),
    })
    const posts = hectometrePosts(track, gaps)
    // Station markers split runs, so a fence never changes style mid-run.
    const markers = STATIONS.map((_, i) => track.markerFor(i).tFraction * L).sort((a, b) => a - b)

    const material = makeArtMaterial('opaque')
    const chunkLength = L / CORRIDOR.chunks
    let triangles = 0
    let perChunkMax = 0
    const perChunk: number[] = []

    for (let c = 0; c < CORRIDOR.chunks; c++) {
      const s0 = c * chunkLength
      const s1 = c === CORRIDOR.chunks - 1 ? L : (c + 1) * chunkLength
      const b = new ChunkBuilder()
      const seeds: number[] = [c]

      // Pieces of this chunk between station markers: one tier each.
      const cuts = [s0, ...markers.filter((m) => m > s0 && m < s1), s1]
      for (let k = 0; k < cuts.length - 1; k++) {
        const a = cuts[k]
        const z = cuts[k + 1]
        const tier = zoneTierAt(track, (a + z) / 2 / L)
        const style: FenceStyle = tier === 'quiet' ? 'quiet' : 'metal'
        for (const side of [1, -1] as const) {
          for (const [ra, rb] of elementRuns(gaps, 'fence', side, a, z)) {
            this.buildFence(b, ra, rb, side, style, seeds)
            seeds.push(SEED.run, ELEMENT_CODE.fence * 10 + (side > 0 ? 1 : 2), ra, rb, style === 'quiet' ? 1 : 2)
          }
        }
        for (const [ra, rb] of elementRuns(gaps, 'trough', 1, a, z)) {
          this.buildTrough(b, ra, rb)
          seeds.push(SEED.run, ELEMENT_CODE.trough * 10 + 1, ra, rb, 0)
        }
        for (const [ra, rb] of elementRuns(gaps, 'ditch', -1, a, z)) {
          this.buildDitch(b, ra, rb)
          seeds.push(SEED.run, ELEMENT_CODE.ditch * 10 + 2, ra, rb, 0)
        }
      }
      for (const post of posts) {
        if (post.s < s0 || post.s >= s1) continue
        this.buildHecto(b, post)
        seeds.push(SEED.hecto, post.s, post.index)
      }

      const chunk = this.finishChunk(c, s0, s1, b, material, seeds)
      scene.add(chunk.mesh)
      this.chunks.push(chunk)
      triangles += chunk.triangles
      perChunkMax = Math.max(perChunkMax, chunk.triangles)
      perChunk.push(chunk.triangles)
    }

    const cutMax = CORRIDOR_TUNING.cutMax * (1 + CORRIDOR_TUNING.cutHysteresis)
    const inView = chunksInViewBound(cutMax, CORRIDOR_TUNING.samplePad, chunkLength)
    this.report = {
      chunks: CORRIDOR.chunks,
      meshes: this.chunks.length,
      triangles,
      trianglesPerChunkMax: perChunkMax,
      drawsInViewMax: inView,
      trianglesInViewMax: worstChunkSum(perChunk, inView),
      shadowCasters: this.chunks.filter((ch) => ch.mesh.castShadow).length,
      textures: 0,
      lights: 0,
      alphaTest: material.alphaTest > 0 || material.alphaToCoverage || material.transparent ? 1 : 0,
      materials: 1,
      hectometrePosts: posts.length,
      cutMax: Math.round(cutMax),
    }
    enforceVegCorridorBudget(
      this.report,
      import.meta.env.DEV,
      (message) => console.error(`[Trackside] PRESUPUESTO EXCEDIDO; producción continúa: ${message}`),
    )
    if (import.meta.env?.DEV) console.info(`[Trackside] ${JSON.stringify(this.report)}`)
  }

  /** Which side of the track the sea is on at loop fraction `t`: the coast lies outward from the ring's centre. */
  private seaSide(t: number): CorridorSide {
    const p = this.track.pointAt(t)
    const u = this.track.tangentAt(t)
    const nx = -u.z
    const nz = u.x
    return nx * p.x + nz * p.z >= 0 ? 1 : -1
  }

  private frameAt(s: number, out: Frame): Frame {
    const t = s / this.length
    this.track.pointAt(t, out.p)
    this.track.tangentAt(t, out.u)
    out.u.y = 0
    out.u.normalize()
    out.n.set(-out.u.z, 0, out.u.x)
    out.widening = this.passing?.offset(t)
    return out
  }

  /** World point at lateral `lat`, `up` above the ground there. */
  private at(f: Frame, lat: number, up: number, along = 0, out = new THREE.Vector3()): THREE.Vector3 {
    // Keep the right fence outside the return train. The concrete trough
    // stays buried beneath the double formation, as on a through platform.
    if (f.widening && lat > CORRIDOR.trough.outer) lat += fenceShift(f.widening)
    return out.set(
      f.p.x + f.n.x * lat + f.u.x * along,
      groundHeightAt(f.p.y, lat) + up,
      f.p.z + f.n.z * lat + f.u.z * along,
    )
  }

  /** Arc-length samples of a run, no segment longer than CORRIDOR.segmentMax. */
  private runSamples(a: number, b: number): number[] {
    const n = Math.max(1, Math.ceil((b - a) / CORRIDOR.segmentMax))
    const out: number[] = []
    for (let j = 0; j <= n; j++) out.push(a + ((b - a) * j) / n)
    return out
  }

  /**
   * Sweeps a polyline profile along a run. `profile` points are (lateral,
   * height) pairs; face k joins point k to k+1 and faces `hints[k]` given as
   * (lateral, up) — lateral in the normal convention.
   */
  private sweepProfile(
    b: ChunkBuilder,
    samples: number[],
    profile: [number, number][],
    colors: number[],
    snow: number[],
    hints: [number, number][],
  ) {
    const f: Frame = { p: new THREE.Vector3(), u: new THREE.Vector3(), n: new THREE.Vector3() }
    const cols: THREE.Vector3[][] = profile.map(() => [])
    for (const s of samples) {
      this.frameAt(s, f)
      profile.forEach(([lat, up], k) => cols[k].push(this.at(f, lat, up)))
    }
    this.frameAt(samples[0], f)
    for (let k = 0; k < profile.length - 1; k++) {
      const hint = new THREE.Vector3().copy(f.n).multiplyScalar(hints[k][0]).add(new THREE.Vector3(0, hints[k][1], 0))
      b.sweep(cols[k], cols[k + 1], colors[k], colors[k + 1], snow[k], snow[k + 1], hint)
    }
  }

  /**
   * Fence: a concrete curb ridge (the line that reads from the cab at any
   * distance), a top rail ridge and posts. Ridges, not slabs: two faces show
   * it from the track AND from behind, for half the triangles of a box.
   */
  private buildFence(b: ChunkBuilder, a: number, z: number, side: CorridorSide, style: FenceStyle, seeds: number[]) {
    const lat = side > 0 ? CORRIDOR.fence.right : CORRIDOR.fence.left
    const samples = this.runSamples(a, z)
    const toTrack = -side
    const out = side
    const rail = style === 'quiet' ? P.timberRail : P.metalRail
    const post = style === 'quiet' ? P.concretePost : P.metalPost
    const H = CORRIDOR.fence.height
    // Curb: 0.26 proud, 0.26 across, sunk 8 cm so a grade change never lifts it off the earth.
    this.sweepProfile(
      b,
      samples,
      [[lat + toTrack * 0.13, -0.08], [lat, 0.26], [lat + out * 0.13, -0.08]],
      [P.curb, P.curb, P.curb],
      [0.15, 1, 0.15],
      [[toTrack, 0.6], [out, 0.6]],
    )
    // Top rail: a narrow ridge, 0.12 tall.
    this.sweepProfile(
      b,
      samples,
      [[lat + toTrack * 0.045, H - 0.12], [lat, H], [lat + out * 0.045, H - 0.12]],
      [rail, rail, rail],
      [0.2, 1, 0.2],
      [[toTrack, 0.3], [out, 0.3]],
    )
    // Posts: triangular prisms, one face square to the oncoming train.
    const f: Frame = { p: new THREE.Vector3(), u: new THREE.Vector3(), n: new THREE.Vector3() }
    const r = style === 'quiet' ? 0.11 : 0.08
    const plan: [number, number][] = [
      [-r / 2, (-r * Math.sqrt(3)) / 2],
      [-r / 2, (r * Math.sqrt(3)) / 2],
      [r, 0],
    ]
    const lo = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const hi = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (const s of fencePosts(a, z)) {
      this.frameAt(s, f)
      const shade = 0.9 + this.rng() * 0.16
      seeds.push(SEED.post, s, shade)
      if (side > 0 && f.widening) seeds.push(fenceShift(f.widening))
      plan.forEach(([du, dv], k) => {
        this.at(f, lat + dv, -0.1, du, lo[k])
        this.at(f, lat + dv, H + 0.06, du, hi[k])
      })
      for (let k = 0; k < 3; k++) {
        const m = (k + 1) % 3
        const hint = new THREE.Vector3()
          .addScaledVector(f.u, (plan[k][0] + plan[m][0]) / 2)
          .addScaledVector(f.n, (plan[k][1] + plan[m][1]) / 2)
        b.quad(lo[k], lo[m], hi[m], hi[k], post, shade, 0.05, 0.7, hint)
      }
    }
  }

  /** Cable trough: the face toward the ballast and the lid on top. */
  private buildTrough(b: ChunkBuilder, a: number, z: number) {
    const { inner, outer, top } = CORRIDOR.trough
    this.sweepProfile(
      b,
      this.runSamples(a, z),
      [[inner, -0.06], [inner, top], [outer, top]],
      [P.troughSide, P.troughLid, P.troughLid],
      [0.1, 1, 1],
      [[-1, 0], [0, 1]],
    )
  }

  /** Ditch: inner lip's face toward the track, dark floor, outer lip's face back toward the track. */
  private buildDitch(b: ChunkBuilder, a: number, z: number) {
    const { inner, outer, lip, floor } = CORRIDOR.ditch
    const samples = this.runSamples(a, z)
    this.sweepProfile(b, samples, [[inner, -0.04], [inner, lip]], [P.ditchLip, P.ditchLip], [0.1, 0.8], [[1, 0]])
    this.sweepProfile(b, samples, [[inner - 0.1, floor], [outer + 0.08, floor]], [P.ditchFloor, P.ditchFloor], [1, 1], [[0, 1]])
    this.sweepProfile(b, samples, [[outer + 0.08, floor - 0.02], [outer + 0.08, lip + 0.02]], [P.ditchLip, P.ditchLip], [0.3, 0.8], [[1, 0]])
  }

  /**
   * A white 距離標 with its number as raised seven-segment strokes on the
   * face that meets the train. Small and white — it must never be mistaken
   * for the yellow 500/250/100 braking boards (Scenery.buildApproachBoards).
   */
  private buildHecto(b: ChunkBuilder, post: HectoPost) {
    const f: Frame = { p: new THREE.Vector3(), u: new THREE.Vector3(), n: new THREE.Vector3() }
    this.frameAt(post.s, f)
    const lat = CORRIDOR.hecto.lateral
    const w = post.km ? 0.38 : CORRIDOR.hecto.width
    const H = post.km ? CORRIDOR.hecto.kmHeight : CORRIDOR.hecto.height
    const hw = w / 2
    const v = (du: number, dv: number, up: number) => this.at(f, lat + dv, up, du)
    const corners = [
      [-hw, -hw],
      [-hw, hw],
      [hw, hw],
      [hw, -hw],
    ] as const
    // Four sides…
    for (let k = 0; k < 4; k++) {
      const [u0, v0] = corners[k]
      const [u1, v1] = corners[(k + 1) % 4]
      const hint = new THREE.Vector3().addScaledVector(f.u, (u0 + u1) / 2).addScaledVector(f.n, (v0 + v1) / 2)
      b.quad(v(u0, v0, -0.12), v(u1, v1, -0.12), v(u1, v1, H), v(u0, v0, H), P.hectoWhite, 1, 0, 0.3, hint)
    }
    // …and the top.
    b.quad(v(-hw, -hw, H), v(-hw, hw, H), v(hw, hw, H), v(hw, -hw, H), P.hectoWhite, 1, 1, 1, new THREE.Vector3(0, 1, 0))

    // The number, on the face toward the oncoming train (−u), 2 cm proud so
    // depth precision never makes it shimmer into the face behind it.
    const face = -hw - 0.02
    const hint = f.u.clone().negate()
    const dh = post.km ? 0.3 : 0.26
    const dw = post.km ? 0.15 : 0.14
    const th = 0.042
    const cy = H - 0.07 - dh / 2
    const digits = post.label.split('')
    const gap = 0.035
    const total = digits.length * dw + (digits.length - 1) * gap
    digits.forEach((digit, i) => {
      // The viewer looking along +u has +n on the right.
      const cv = -total / 2 + dw / 2 + i * (dw + gap)
      for (const seg of digitSegments(digit)) {
        let v0 = cv - dw / 2
        let v1 = cv + dw / 2
        let y0 = cy - dh / 2
        let y1 = cy + dh / 2
        if (seg === 'a') y0 = y1 - th
        else if (seg === 'd') y1 = y0 + th
        else if (seg === 'g') [y0, y1] = [cy - th / 2, cy + th / 2]
        else {
          if (seg === 'b' || seg === 'c') v0 = v1 - th
          else v1 = v0 + th
          if (seg === 'b' || seg === 'f') y0 = cy
          else y1 = cy
        }
        b.quad(v(face, v0, y0), v(face, v1, y0), v(face, v1, y1), v(face, v0, y1), P.hectoInk, 1, 0, 0, hint)
      }
    })
  }

  private finishChunk(c: number, s0: number, s1: number, b: ChunkBuilder, material: THREE.Material, seeds: number[]): Chunk {
    const geometry = new THREE.BufferGeometry()
    const positions = new Float32Array(b.positions)
    const colors = new Float32Array(b.colors)
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const colorAttr = new THREE.BufferAttribute(colors, 3)
    geometry.setAttribute('color', colorAttr)
    geometry.setIndex(positions.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.indices, 1) : new THREE.Uint16BufferAttribute(b.indices, 1))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()

    const mesh = tagGroup(new THREE.Mesh(geometry, material), 'veg-corridor')
    mesh.name = `veg-corridor-${c}`
    mesh.castShadow = false
    mesh.receiveShadow = true
    // The fused mesh only hands the fingerprint its matrix; the seed table is
    // what carries every run, post and number into both hashes.
    mesh.userData.seedTable = new Float32Array(seeds)

    const step = CORRIDOR_TUNING.sampleStep
    const n = Math.max(1, Math.ceil((s1 - s0) / step))
    const samples = new Float32Array((n + 1) * 3)
    const p = new THREE.Vector3()
    for (let j = 0; j <= n; j++) {
      this.track.pointAt((s0 + ((s1 - s0) * j) / n) / this.length, p)
      samples[j * 3] = p.x
      samples[j * 3 + 1] = p.y
      samples[j * 3 + 2] = p.z
    }
    const sphere = geometry.boundingSphere ? geometry.boundingSphere.clone() : new THREE.Sphere()
    sphere.radius += CORRIDOR_TUNING.samplePad
    return {
      mesh,
      samples,
      sphere,
      triangles: b.triangles,
      colors: colorAttr,
      base: colors.slice(),
      snow: new Float32Array(b.snow),
    }
  }

  /**
   * Winter: snow lies on what faces up (curb crests, rail tops, the trough's
   * lid, the ditch floor, post caps), by a per-vertex mask baked at build.
   * One-off on the season change; nothing per frame.
   */
  setSeason(season: Season) {
    const winter = season === 'winter'
    const snow = new THREE.Color(P.snow)
    const k = CORRIDOR_TUNING.snowAmount
    for (const ch of this.chunks) {
      const out = ch.colors.array as Float32Array
      if (!winter) out.set(ch.base)
      else {
        for (let i = 0; i < ch.snow.length; i++) {
          const m = ch.snow[i] * k
          out[i * 3] = ch.base[i * 3] + (snow.r - ch.base[i * 3]) * m
          out[i * 3 + 1] = ch.base[i * 3 + 1] + (snow.g - ch.base[i * 3 + 1]) * m
          out[i * 3 + 2] = ch.base[i * 3 + 2] + (snow.b - ch.base[i * 3 + 2]) * m
        }
      }
      ch.colors.needsUpdate = true
    }
  }

  /**
   * Which chunks are drawn, decided against the camera that is about to
   * render — wire to `scene.onBeforeRender`, so the cab, the outside orbit,
   * the platform camera, teleports and frames drawn while paused all get an
   * answer for THEIR pose, never the last frame's.
   *
   * A chunk is drawn when some sample along it (a sphere of `samplePad`)
   * is inside the frustum, nearer than the projected-size cut, and not past
   * full fog. Three things the plain frustum test on the chunk's own sphere
   * cannot do: drop the chunk BEHIND the cab (its 200-unit sphere always
   * reaches the camera), drop what is too small to be a pixel, and keep the
   * count at three chunks whatever the screen.
   */
  beforeRender(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    const T = CORRIDOR_TUNING
    const proj = camera.projectionMatrix.elements
    const bufferHeight = renderer.getContext().drawingBufferHeight
    const cutBase = Math.min(distanceForPixels(T.cutFeature, T.cutPixels, focalPixels(proj[5], bufferHeight)), T.cutMax)
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projScreen)
    const m = camera.matrixWorld.elements
    const cx = m[12]
    const cy = m[13]
    const cz = m[14]
    // The camera looks down its own −Z.
    const fx = -m[8]
    const fy = -m[9]
    const fz = -m[10]
    const fog = this.fogFar
    const pad = T.samplePad
    this.probe.radius = pad
    let candidates = 0
    const hold = (1 - T.cutHysteresis) ** 2
    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i]
      const was = ch.mesh.visible
      let best = Infinity
      // The trench chunk is empty: nothing to draw, nothing to count.
      if (ch.triangles > 0 && this.frustum.intersectsSphere(ch.sphere)) {
        const limit = cutBase * (was ? 1 + T.cutHysteresis : 1) + pad
        const limitSq = limit * limit
        const sm = ch.samples
        for (let j = 0; j < sm.length; j += 3) {
          const dx = sm[j] - cx
          const dy = sm[j + 1] - cy
          const dz = sm[j + 2] - cz
          const d2 = dx * dx + dy * dy + dz * dz
          if (d2 > limitSq) continue
          const depth = dx * fx + dy * fy + dz * fz
          const score = corridorScore(d2, depth)
          if (score >= best || !visibleThroughFog(was, depth - pad, fog)) continue
          this.probe.center.set(sm[j], sm[j + 1], sm[j + 2])
          if (this.frustum.intersectsSphere(this.probe)) best = score
        }
      }
      // Near a tie the incumbent keeps its slot. A distant parallel line
      // cannot make the foreground flicker as its samples cross a seam.
      this.scores[i] = was ? best * hold : best
      if (best < Infinity) candidates++
    }
    const bound = this.report.drawsInViewMax
    if (candidates > bound) trimCorridorView(this.scores, bound)
    let draws = 0
    let tris = 0
    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i]
      const show = this.scores[i] < Infinity
      if (ch.mesh.visible !== show) ch.mesh.visible = show
      if (show) {
        draws++
        tris += ch.triangles
      }
    }
    this.liveDraws = draws
    this.liveTriangles = tris
    if (draws > this.peakDraws) this.peakDraws = draws
    if (tris > this.peakTriangles) this.peakTriangles = tris
  }

  /**
   * The open-air fog distance, handed in by the frame loop next to the
   * draw-distance pass (the same value: BEFORE the tunnel pulls it in to
   * 260, or everything would switch off inside and pop back at the portal).
   */
  fogFar = Infinity

  /** The corridor's ground truth, live: for `__game.trackside.stats()` in a probe. */
  stats() {
    return {
      liveDraws: this.liveDraws,
      liveTriangles: this.liveTriangles,
      peakDraws: this.peakDraws,
      peakTriangles: this.peakTriangles,
      visible: this.chunks.map((ch) => (ch.mesh.visible ? 1 : 0)).join(''),
    }
  }
}

