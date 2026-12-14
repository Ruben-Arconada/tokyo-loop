import * as THREE from 'three'
import type { Track } from './Track'
import { groundHeightAt, mountainRoadPath, terrainRelief } from './Track'
import { worldStream } from './Rng'
import { junctionReserve } from './junctionLayout.ts'
import { GFX, OPAQUE_ORDER } from './gfxFlags'
import { tagGroup } from './worldHash'
import { withAtmosphere } from './atmosphere'
import { makeArtMaterial } from './ArtKit'
import { makeFacadeMaterial } from './facadeShader'
import { registerPool, type SeasonalPool } from './Seasons'
import { getFabricReservations } from './cityFabricTypes'
import { FABRIC_NIGHT_ENERGY, FABRIC_ROW_PLANE } from './cityFabric'
import { LEGACY_EMISSIVE } from './facadeLayout'
import { parcelAt } from './terrainArt'
import { AmbienceTrack } from './zoneAmbience'
import { STATIONS } from '../data/stations'
import { AUTHORED_ROWS, onAuthoredGround } from './tracksideClearance'
import type { ShellClearance } from './stationShells'
import { fabricCrossingT, FABRIC_COAST, type FabricObstacle } from './cityFabricLayout'
import {
  NEAR_ROW_FLOOR_H,
  NEAR_ROW_HOUSE_PALETTE,
  NEAR_ROW_HOUSE_GLASS,
  NEAR_ROW_HOUSE_SHADE,
  NEAR_ROW_HOUSE_PALETTE_LIFE,
  NEAR_ROW_LIFE,
  nearRowHouseColourLife,
  nearRowCarAudit,
  boxesOverlap,
  enforceNearRowBudget,
  nearRowHouseColour,
  nearRowNightScalar,
  nearRowWallNightScalar,
  nearRowPlan,
  nearRowReportOf,
  nearRowAudit,
  nearRowRhythmFaults,
  quietShare,
  type NearRowPart,
  type NearRowPiece,
  type NearRowLifeInput,
  type NearRowPlan,
  type NearRowReport,
  type NearRowWorld,
  type NearRowSeason,
  type NearRowSink,
  NEAR_ROW_SEASONS,
  emitNearRowPart,
  floorlessIndex,
  partSeasonTriangles,
} from './nearRowLayout.ts'

// ————————————————————————————————————————————————————————————————
// The lineside strip, built (design meeting 4 of 0.2.4, D4-4).
//
// nearRowLayout.ts deals the pieces; this turns them into TWO draws:
//
//   · the house walls — an InstancedMesh of floorless unit boxes (10 tri)
//     wearing ITS OWN instance of the metric facade, with instanceColor set:
//     the same program key as the fabric's pools ('metric-facade-v1'), so the
//     storeys and windows are the towers' rule and no program is new. A
//     residential palette, no signs, and no night light (uFacEmis 0): no
//     piece of the strip emits in this package. The instance colour keeps
//     the fabric's contract (D4-2): mean = shade, red − blue = 1 − the
//     'other' energy, green = the row-1 plane;
//   · everything else — roofs, walls, hedges, sheds, vending machines,
//     shelters, cars, 蔵, barns, garden fences and crops — ONE fused mesh,
//     vertex-coloured, on the kit's own opaque material
//     (ArtKit.makeArtMaterial('opaque'), the corridor's program) with its
//     floor glow turned off (emissive black: a uniform, same program).
//
// Neither casts a shadow (the shadow pass is already at 19/20 draws). The
// fused mesh is in world space with no transform: the fingerprint reads its
// seed table (every piece's kind, frame and size), like the corridor's.
//
// `?nearrow=off` builds nothing and never draws the 'near-row' stream.
// ————————————————————————————————————————————————————————————————

/** What Scenery hands over: what it planted, read only. */
export interface NearRowSite {
  scene: THREE.Scene
  track: Track
  shells: ShellClearance
}

export interface NearRowBuilt {
  plan: NearRowPlan
  report: NearRowReport
  pools: SeasonalPool[]
}

/**
 * Groups of built instances that stand on the ground where a piece could
 * meet them. Ground-hugging pools (paths, tufts, scrub, shadows, petals) are
 * left out — a hedge may stand over a tuft of grass, not in a pine.
 */
const STANDING =
  /^(house-(walls|gables|hips|awnings|decks|deck-posts|fences|gate-posts|ridge-caps)|pine-(trunks|foliage)|sakura-trunks|hill-(walls|trunks|pines)|coast-pine-|coast-rocks|city-buildings-|city-fabric-|skyline-towers|platform-|approach-|neon-sign-poles|tunnel-portal-boxes|trench-panels|station-landmarks|level-crossings)/
/** Tree crowns: met in 3D (a shed may stand under a crown's skirt, not through it). */
const CROWNS = /^(hill-shadow|sakura-shadow)$/
const IDENTITY = new THREE.Matrix4()
/** The neon pylons light their own surroundings at night: a piece keeps this much more air to them (their halo is not a wall's). */
const NEON_AIR = 4.2

interface Standing extends FabricObstacle {
  /** Only for crowns: the vertical extent the piece must not enter. */
  y0?: number
  y1?: number
}

/**
 * What already stands, as plan boxes on a grid: every instance of a standing
 * group, each its own turned box (its geometry's box under its matrix), and
 * the small non-instanced meshes as world boxes — and Scenery's houses as
 * built, for the quiet stretches' «not in front of a house» rule.
 */
function standingQuery(scene: THREE.Scene, track: Track): { occupied: (box: FabricObstacle, air: number, y0: number, y1: number) => boolean; houseFronts: { x: number; z: number; r: number }[] } {
  const CELL = 16
  const grid = new Map<number, Standing[]>()
  const houseFronts: { x: number; z: number; r: number }[] = []
  const inst = new THREE.Matrix4()
  const m = new THREE.Matrix4()
  const c = new THREE.Vector3()
  const wbox = new THREE.Box3()
  const add = (o: Standing) => {
    const r = Math.sqrt(o.w * o.w + o.d * o.d) / 2
    for (let cx = Math.floor((o.x - r) / CELL); cx <= Math.floor((o.x + r) / CELL); cx++) {
      for (let cz = Math.floor((o.z - r) / CELL); cz <= Math.floor((o.z + r) / CELL); cz++) {
        const key = cx * 65536 + cz
        const list = grid.get(key)
        if (list) list.push(o)
        else grid.set(key, [o])
      }
    }
  }
  // Only what stands within reach of the band (a ring of the track's polyline, coarse).
  const L = track.getLength()
  const nearTrack = new Set<number>()
  const COARSE = 32
  for (let s = 0; s < L; s += COARSE / 2) {
    const p = track.pointAt(s / L)
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) nearTrack.add((Math.floor(p.x / COARSE) + dx) * 65536 + Math.floor(p.z / COARSE) + dz)
  }
  const near = (x: number, z: number) => nearTrack.has(Math.floor(x / COARSE) * 65536 + Math.floor(z / COARSE))
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || o.userData?.dynamic) return
    let name: unknown
    for (let p: THREE.Object3D | null = o; p && name === undefined; p = p.parent) name = p.userData?.semanticGroup
    if (typeof name !== 'string') return
    const crown = CROWNS.test(name)
    if (!crown && !STANDING.test(name)) return
    const grow = name.startsWith('neon-sign-poles') ? 2 * NEON_AIR : 0
    const walls = name === 'house-walls'
    const geo = mesh.geometry
    if (!geo.boundingBox) geo.computeBoundingBox()
    const bb = geo.boundingBox!
    const im = o as THREE.InstancedMesh
    if (!im.isInstancedMesh) {
      wbox.copy(bb).applyMatrix4(mesh.matrixWorld)
      const w = wbox.max.x - wbox.min.x
      const d = wbox.max.z - wbox.min.z
      if (w > 250 || d > 250) return
      const x = (wbox.min.x + wbox.max.x) / 2
      const z = (wbox.min.z + wbox.max.z) / 2
      if (near(x, z)) add({ x, z, w: w + grow, d: d + grow, yaw: 0, ...(crown ? { y0: wbox.min.y, y1: wbox.max.y } : {}) })
      return
    }
    bb.getCenter(c)
    const hx = (bb.max.x - bb.min.x) / 2
    const hy = (bb.max.y - bb.min.y) / 2
    const hz = (bb.max.z - bb.min.z) / 2
    // Most pools stand in world space (no transform of their own): their instance matrices are already world matrices.
    const identity = mesh.matrixWorld.equals(IDENTITY)
    const arr = im.instanceMatrix.array as Float32Array
    for (let i = 0; i < im.count; i++) {
      let e: ArrayLike<number>
      if (identity) e = arr.subarray(i * 16, i * 16 + 16)
      else {
        im.getMatrixAt(i, inst)
        m.multiplyMatrices(mesh.matrixWorld, inst)
        e = m.elements
      }
      const x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12]
      const z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14]
      if (!near(x, z)) continue
      const sx = Math.sqrt(e[0] * e[0] + e[2] * e[2]) || 1e-6
      const sz = Math.sqrt(e[8] * e[8] + e[10] * e[10])
      // Local x in plan is (cos yaw, −sin yaw) (cityFabricLayout.boxCorners).
      const w = 2 * hx * sx
      const d = 2 * hz * Math.max(sz, 1e-6)
      const o: Standing = { x, z, w: w + grow, d: d + grow, yaw: Math.atan2(-e[2], e[0]) }
      if (crown) {
        const y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13]
        const sy = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6])
        o.y0 = y - hy * sy
        o.y1 = y + hy * sy
      }
      add(o)
      if (walls) houseFronts.push({ x, z, r: Math.max(w, d) / 2 })
    }
  })
  const occupied = (box: FabricObstacle, air: number, y0: number, y1: number) => {
    const r = Math.sqrt(box.w * box.w + box.d * box.d) / 2 + air
    for (let cx = Math.floor((box.x - r) / CELL); cx <= Math.floor((box.x + r) / CELL); cx++) {
      for (let cz = Math.floor((box.z - r) / CELL); cz <= Math.floor((box.z + r) / CELL); cz++) {
        for (const o of grid.get(cx * 65536 + cz) ?? []) {
          // Discs first: the separating-axis test only where the two can touch.
          const rr = r + Math.sqrt(o.w * o.w + o.d * o.d) / 2
          if ((o.x - box.x) ** 2 + (o.z - box.z) ** 2 > rr * rr) continue
          // A crown only where it comes down to the piece.
          if (o.y0 !== undefined && (o.y0 - air >= y1 || o.y1! + air <= y0)) continue
          if (boxesOverlap(box, o, air)) return true
        }
      }
    }
    return false
  }
  return { occupied, houseFronts }
}

/** Utility-pole feet as built (the 'utility-poles' instances): the line Scenery laid with its own occupancy. */
function poleFeet(scene: THREE.Scene): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []
  const inst = new THREE.Matrix4()
  scene.traverse((o) => {
    const im = o as THREE.InstancedMesh
    if (!im.isInstancedMesh || o.userData?.semanticGroup !== 'utility-poles') return
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, inst)
      out.push({ x: inst.elements[12], z: inst.elements[14] })
    }
  })
  return out
}

/** A unit box without its bottom face: 10 triangles (cityFabric's own shape, so the program and the facade's face rule are the same). */
function floorlessBox(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1)
  const geo = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'uv']) geo.setAttribute(name, box.getAttribute(name))
  geo.setIndex(floorlessIndex(box.groups, box.getIndex()!))
  Object.assign(geo, { type: 'NearRowHouseGeometry', parameters: { floorless: true } })
  return geo
}

// ── The fused mesh ──────────────────────────────────────────────────────────

type Season = NearRowSeason
const SEASONS = NEAR_ROW_SEASONS

class Fused implements NearRowSink {
  /** One buffer each, every season its own run in the order of SEASONS (sized from the plan's own triangle count). */
  readonly pos: Float32Array
  readonly col: Float32Array
  readonly nrm: Float32Array
  /** Float offset where each season's run starts, and the write head inside it. */
  readonly start: Record<Season, number> = { roof: 0, pine: 0, scrub: 0, none: 0 }
  private readonly at: Record<Season, number> = { roof: 0, pine: 0, scrub: 0, none: 0 }
  private readonly tmp = new THREE.Color()
  /** sRGB hex → linear, once per colour (the palette is a few dozen). */
  private readonly lin = new Map<number, [number, number, number]>()
  triangles = 0

  constructor(tris: Record<Season, number>) {
    let o = 0
    for (const k of SEASONS) {
      this.start[k] = this.at[k] = o
      o += tris[k] * 9
    }
    this.pos = new Float32Array(o)
    this.col = new Float32Array(o)
    this.nrm = new Float32Array(o)
  }

  /** Floats written so far in a season's run. */
  used(season: Season): number {
    return this.at[season] - this.start[season]
  }

  /** One flat quad (a, b, c, d counter-clockwise seen from its front). */
  quad(season: Season, a: Float64Array, b: Float64Array, c: Float64Array, d: Float64Array, ca: number, cb = ca, cc = cb, cd = ca) {
    this.tri(season, a, b, c, ca, cb, cc)
    this.tri(season, a, c, d, ca, cc, cd)
  }

  private lastHex = -1
  private lastLin: [number, number, number] = [0, 0, 0]
  private linear(h: number): [number, number, number] {
    if (h === this.lastHex) return this.lastLin
    let l = this.lin.get(h)
    if (!l) {
      // Vertex colours are linear in three: the palette is sRGB.
      this.tmp.setHex(h)
      this.lin.set(h, (l = [this.tmp.r, this.tmp.g, this.tmp.b]))
    }
    this.lastHex = h
    this.lastLin = l
    return l
  }

  tri(season: Season, a: Float64Array, b: Float64Array, c: Float64Array, ca: number, cb = ca, cc = cb) {
    const p = this.pos
    const q = this.col
    const n = this.nrm
    const o = this.at[season]
    // Flat normal of the face (each face has its own vertices: computeVertexNormals' answer, without the pass).
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    nx /= nl
    ny /= nl
    nz /= nl
    p[o] = a[0]; p[o + 1] = a[1]; p[o + 2] = a[2]
    p[o + 3] = b[0]; p[o + 4] = b[1]; p[o + 5] = b[2]
    p[o + 6] = c[0]; p[o + 7] = c[1]; p[o + 8] = c[2]
    n[o] = nx; n[o + 1] = ny; n[o + 2] = nz
    n[o + 3] = nx; n[o + 4] = ny; n[o + 5] = nz
    n[o + 6] = nx; n[o + 7] = ny; n[o + 8] = nz
    const la = this.linear(ca)
    const lb = cb === ca ? la : this.linear(cb)
    const lc = cc === ca ? la : cc === cb ? lb : this.linear(cc)
    q[o] = la[0]; q[o + 1] = la[1]; q[o + 2] = la[2]
    q[o + 3] = lb[0]; q[o + 4] = lb[1]; q[o + 5] = lb[2]
    q[o + 6] = lc[0]; q[o + 7] = lc[1]; q[o + 8] = lc[2]
    this.at[season] = o + 9
    this.triangles++
  }
}

export function buildNearRow(site: NearRowSite): NearRowBuilt | null {
  if (!GFX.nearRow) return null
  const t0 = performance.now()
  const { track, scene } = site
  const L = track.getLength()
  const poles = poleFeet(scene)
  const { occupied, houseFronts } = standingQuery(scene, track)
  const tQuery = performance.now()
  const world: NearRowWorld = {
      shells: site.shells,
      road: mountainRoadPath(track),
      crossingT: fabricCrossingT(track),
      coast: FABRIC_COAST,
      groundAt: (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral),
      lots: getFabricReservations(),
      // Scenery's houses are asked as what they are — walls, roofs, fences, gate posts, decks — through the
      // built instances (standingQuery); the yard disc of every house would forbid the hedge at its fence.
      houses: [],
      poles,
      occupied,
      houseFronts,
      authoredSegments: AUTHORED_ROWS.map((r) => r.segment),
      authored: (segment, segmentLength, fraction, side, alongBack, alongAhead, near, far) =>
        onAuthoredGround({ segment, segmentLength, fraction, side, alongBack, alongAhead, near, far }),
  }
  const rowLife = nearRowLife(track)
  const plan = nearRowPlan(track, world, worldStream('near-row'), undefined, rowLife)
  // The junction breaks the row. Preserve all original slots for the rhythm window
  // and triangle allocation. Only the surviving pieces are built and audited for clearance.
  const rowSlots = plan.pieces
  if (GFX.junction) {
    const reserved = junctionReserve(track)
    const clear = (p: NearRowPiece) => !reserved(p.x, p.z, Math.hypot(p.length, p.depth) / 2, p.baseY, p.baseY + p.height)
    plan.pieces = rowSlots.filter(clear)
    plan.refused.road += rowSlots.length - plan.pieces.length
    plan.cars = plan.cars.filter(clear)
  }
  const tPlan = performance.now()

  // ── The houses' walls: the facade ──
  const houses: { piece: NearRowPiece; part: NearRowPart }[] = []
  for (const piece of plan.pieces) for (const part of piece.parts) if (part.facade) houses.push({ piece, part })
  const pools: SeasonalPool[] = []
  /** The meshes this builds: the report counts them as they are, not as they were meant to be. */
  const built: THREE.Mesh[] = []
  if (houses.length) {
    const material = makeFacadeMaterial({
      palette: GFX.rowLife ? NEAR_ROW_HOUSE_PALETTE_LIFE : NEAR_ROW_HOUSE_PALETTE,
      // The published pane on the published light walls (A5-B): already darker than every wall it sits in.
      glass: NEAR_ROW_HOUSE_GLASS,
      // 'punched': a house's windows, not an office's ribbon.
      archetype: 1,
      floorH: NEAR_ROW_FLOOR_H,
      // D5-1 lifts «no piece of the strip emits» for the houses' windows only
      // (signed by the seven): the fabric's own window energy, gated per house
      // by its instance colour (red − blue = 1 − energy: a house the lit-sight
      // rules keep dark carries 0). Fuses off: no light at all, as before.
      legacyEmissive: GFX.rowLife && GFX.rowNightLit ? LEGACY_EMISSIVE : 0,
    })
    material.name = 'near-row-facade'
    withAtmosphere(material as unknown as Parameters<typeof withAtmosphere>[0])
    // B2: the dressed walls fall in value with the lamps (setNearRowLamp writes these two uniforms).
    if (GFX.rowLife && GFX.rowNightLit) {
      const u = material.userData.facadeUniforms as { uFacWallA: { value: THREE.Color }; uFacWallB: { value: THREE.Color } }
      rowNight.walls = { a: u.uFacWallA.value, b: u.uFacWallB.value, a0: u.uFacWallA.value.clone(), b0: u.uFacWallB.value.clone() }
      rowNight.shown = -1
    }
    const mesh = new THREE.InstancedMesh(floorlessBox(), material, houses.length)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(houses.length * 3), 3)
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    houses.forEach(({ piece, part }, i) => {
      const depth = part.out1 - part.out0
      const length = part.along1 - part.along0
      const oc = (part.out0 + part.out1) / 2 - piece.depth / 2
      const ac = (part.along0 + part.along1) / 2
      const c = Math.cos(piece.yaw)
      const s = Math.sin(piece.yaw)
      const lx = -piece.side * oc
      dummy.position.set(piece.x + lx * c + ac * s, piece.baseY + (part.y0 + part.y1) / 2, piece.z - lx * s + ac * c)
      dummy.rotation.set(0, piece.yaw, 0)
      // Local x across the track (depth), local z along it (frontage), as the fabric's boxes.
      dummy.scale.set(depth, part.y1 - part.y0, length)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      const life = piece.house
      const [r, g, b] = life
        ? nearRowHouseColourLife(life.value, life.lit && !part.unlit ? FABRIC_NIGHT_ENERGY.other : 0)
        : // A house the dress could not touch keeps today's colour — and, when the material emits (the dress on),
          // no light: it never passed the lit-sight rules (energy 0: red − blue = 1, the facade's fNight = 0).
          nearRowHouseColour(NEAR_ROW_HOUSE_SHADE[piece.index % NEAR_ROW_HOUSE_SHADE.length], GFX.rowLife ? 0 : FABRIC_NIGHT_ENERGY.other, FABRIC_ROW_PLANE[1])
      mesh.setColorAt(i, col.setRGB(r, g, b))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.renderOrder = OPAQUE_ORDER.fabric
    mesh.name = 'near-row-houses'
    scene.add(tagGroup(mesh, 'near-row-houses'))
    built.push(mesh)
  }

  // ── Everything else: one fused mesh ──
  const tris: Record<Season, number> = { roof: 0, pine: 0, scrub: 0, none: 0 }
  // The strip's pieces and, beyond the band, the parked cars (D5-1): one mesh, one draw.
  const fusedPieces = plan.cars.length ? [...plan.pieces, ...plan.cars] : plan.pieces
  for (const piece of fusedPieces) for (const part of piece.parts) if (!part.facade) {
    const n = partSeasonTriangles(part)
    for (const k of SEASONS) tris[k] += n[k]
  }
  const fused = new Fused(tris)
  for (const piece of fusedPieces) for (const part of piece.parts) if (!part.facade) emitNearRowPart(fused, piece, part)
  if (fused.triangles) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(fused.pos, 3))
    const colourAttr = new THREE.BufferAttribute(fused.col, 3)
    geo.setAttribute('color', colourAttr)
    geo.setAttribute('normal', new THREE.BufferAttribute(fused.nrm, 3))
    // The bound from the pieces (their centres, footprints and tops), not a pass over every vertex.
    {
      const box = new THREE.Box3()
      const v = new THREE.Vector3()
      for (const p of fusedPieces) {
        const r = Math.sqrt(p.depth * p.depth + p.length * p.length) / 2
        box.expandByPoint(v.set(p.x - r, p.baseY, p.z - r))
        box.expandByPoint(v.set(p.x + r, p.baseY + p.height, p.z + r))
      }
      geo.boundingBox = box
      geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    }
    const material = makeArtMaterial('opaque')
    // The kit's tiny baked floor glow off: nothing in the strip emits (a uniform, the same program).
    material.emissive.setRGB(0, 0, 0)
    material.name = 'near-row-opaque'
    rowNight.material = material
    rowNight.shown = -1
    withAtmosphere(material as unknown as Parameters<typeof withAtmosphere>[0])
    const mesh = new THREE.Mesh(geo, material)
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.name = 'near-row-pieces'
    // The fused mesh only hands the fingerprint its matrix: the seed table carries every piece.
    const seeds: number[] = []
    for (const p of fusedPieces) seeds.push(KIND_CODE[p.kind], p.side, p.s, p.front, p.depth, p.length, p.height, p.baseY, p.yaw)
    mesh.userData.seedTable = new Float32Array(seeds)
    scene.add(tagGroup(mesh, 'near-row-pieces'))
    built.push(mesh)
    for (const k of ['roof', 'pine', 'scrub'] as const) {
      const n = fused.used(k) / 3
      if (n > 0) pools.push(registerPool(k, colourAttr, fused.start[k] / 3, n))
    }
  }

  // Counted from the meshes as built (index.count / 3 of each, every instance, the cars included), not from the plan.
  const report = nearRowReportOf(plan, measureNearRowMeshes(built))
  // The construction ends here (the acta's ≤ 40 ms): what follows is the dev audit.
  const tBuilt = performance.now()
  // Rule 8: the builder calls the contract; dev throws, production reports and keeps going.
  enforceNearRowBudget(report, import.meta.env.DEV)
  if (import.meta.env.DEV) {
    ;(window as unknown as Record<string, unknown>).__nearRow = plan
    ;(window as unknown as Record<string, unknown>).__nearRowWorld = world
    const rhythm = nearRowRhythmFaults(rowSlots)
    const byKind: Record<string, number> = {}
    for (const p of plan.pieces) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1
    document.documentElement.dataset.nearRow = JSON.stringify({ ...report, byKind, refused: plan.refused, rhythm, quiet: Math.round(quietShare(track, plan.pieces) * 1000) / 10, ms: Math.round((tBuilt - t0) * 10) / 10, msQuery: Math.round((tQuery - t0) * 10) / 10, msPlan: Math.round((tPlan - tQuery) * 10) / 10, msParts: plan.ms, msLife: plan.life?.ms, cars: plan.cars.length, msMesh: Math.round((tBuilt - tPlan) * 10) / 10, ringLength: Math.round(L) })
    // The acta's rules, re-checked piece by piece on the plan the game built (the test does its own in node).
    // The cars too (they stand past the band, so the strip's audit never sees them): the 踏切 and their lot.
    const audit = { ...nearRowAudit(track, world, plan.pieces, { icon: GFX.rowLife }), ...prefixed('car-', nearRowCarAudit(track, plan.cars, rowLife?.parcel)) }
    document.documentElement.dataset.nearRowAudit = JSON.stringify(audit)
    const broken = [...Object.entries(rhythm), ...Object.entries(audit)].filter(([, n]) => n > 0)
    if (broken.length) throw new Error(`NearRow: reglas incumplidas: ${broken.map(([k, n]) => `${k} ${n}`).join(', ')}`)
  }
  return { plan, report, pools }
}

/**
 * What the built meshes actually are, for the budget report: how many,
 * how many cast a shadow, how many textures their materials sample and how
 * many can emit — the kit's emissive colour, or the facade's window, shop
 * and sign light (its uFacEmis uniform).
 */
export function measureNearRowMeshes(meshes: readonly THREE.Mesh[]): { meshes: number; shadowCasters: number; textures: number; emissiveMaterials: number; triangles: number; houseTriangles: number } {
  let shadowCasters = 0
  let textures = 0
  let emissiveMaterials = 0
  let triangles = 0
  let houseTriangles = 0
  for (const mesh of meshes) {
    // What the GPU is handed: the index (or the vertices) over 3, times the instances.
    const geo = mesh.geometry
    const perCopy = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3
    const inst = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1
    triangles += perCopy * inst
    if (inst > 1 || (mesh as THREE.InstancedMesh).isInstancedMesh) houseTriangles += perCopy * inst
    if (mesh.castShadow) shadowCasters++
    const mat = mesh.material as THREE.Material & Record<string, unknown>
    for (const key of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap', 'envMap', 'displacementMap']) if (mat[key]) textures++
    // The facade carries its window, shop and sign light in the emissive slot and gates it with uFacEmis: that gate is what emits.
    const facade = mat.userData?.facadeUniforms as { uFacEmis?: { value: number } } | undefined
    const emissive = mat.emissive as THREE.Color | undefined
    const intensity = typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 1
    if (facade ? (facade.uFacEmis?.value ?? 0) > 0 : !!emissive && emissive.getHex() !== 0 && intensity > 0) emissiveMaterials++
  }
  return { meshes: meshes.length, shadowCasters, textures, emissiveMaterials, triangles, houseTriangles }
}

/**
 * The D5-1 pass's inputs (nearRowLayout.NearRowLifeInput): the three fuses,
 * the package's two streams — each asked only when its fuse is on, so with
 * the fuses off neither is ever drawn — and the terrain's parcel at a world
 * point on the ribbon, asked LIVE from terrainArt.parcelAt with the mineral
 * weight the ground is painted with (the AmbienceTrack Game tones it by, as
 * Scenery.mineralGroundAt samples it). Whatever the terrain calls asphalt —
 * under D5-3's fuse or not — is where a car parks.
 */
function prefixed(prefix: string, o: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(o)) out[prefix + k] = v
  return out
}

function nearRowLife(track: Track): NearRowLifeInput | undefined {
  if (!GFX.rowLife && !GFX.rowCars) return undefined
  const L = track.getLength()
  let ambience: AmbienceTrack | null = null
  const mineralCache = new Map<number, number>()
  const mineralAt = (s: number) => {
    if (!GFX.groundTone) return 0
    const bin = Math.floor(s / 4)
    let m = mineralCache.get(bin)
    if (m === undefined) {
      const t = ((((bin + 0.5) * 4) / L) % 1 + 1) % 1
      if (track.trenchDepthAt(t) > 0.4) m = 0
      else {
        ambience ??= new AmbienceTrack(track.stationMarkers.map((mk) => ({ tFraction: mk.tFraction, district: STATIONS[mk.index].theme.district, id: STATIONS[mk.index].id })))
        m = ambience.sample(t).groundMineral.w
      }
      mineralCache.set(bin, m)
    }
    return m
  }
  return {
    life: GFX.rowLife,
    cars: GFX.rowCars,
    night: GFX.rowNightLit,
    dress: GFX.rowLife ? worldStream('near-row-dress') : () => 0,
    carRand: GFX.rowCars ? worldStream('near-row-cars') : () => 0,
    // `?parcels=off` (a rung of the C2 ladder) paints no lot: then no car either, or they stand on the grass.
    // A car stands only where the lot is painted at nearly full weight (NEAR_ROW_LIFE.carMineral), asked with
    // a margin (carLotMargin) so a lot the ground only half paints, or a vertex's lower weight, never holds one.
    parcel: GFX.parcels ? (x, z, lateral, s) => parcelAt(x, z, mineralAt(s) * NEAR_ROW_LIFE.carLotMargin, lateral, ((s % L) + L) % L) : undefined,
    lotsPossible: (s) => GFX.parcels && mineralAt(s) >= NEAR_ROW_LIFE.carMineral,
  }
}

/**
 * What the lamp darkens: the fused pieces' material colour (NEAR_ROW_NIGHT)
 * and, with the dress and its night fuse, the houses' two wall uniforms
 * (NEAR_ROW_WALL_NIGHT, from their noon values `a0`/`b0`).
 */
const rowNight: {
  material: THREE.MeshStandardMaterial | null
  walls: { a: THREE.Color; b: THREE.Color; a0: THREE.Color; b0: THREE.Color } | null
  shown: number
} = { material: null, walls: null, shown: -1 }

/** Game calls this where it writes the lamps' uniform: a few colour writes, and only when the lamp has moved. */
export function setNearRowLamp(lamp: number) {
  if (lamp === rowNight.shown) return
  rowNight.shown = lamp
  if (rowNight.material) rowNight.material.color.setScalar(nearRowNightScalar(lamp, GFX.nearRowNight))
  const w = rowNight.walls
  if (w) {
    const k = nearRowWallNightScalar(lamp, true)
    w.a.copy(w.a0).multiplyScalar(k)
    w.b.copy(w.b0).multiplyScalar(k)
  }
}

const KIND_CODE: Record<NearRowPiece['kind'], number> = { house: 1, wall: 2, hedge: 3, shed: 4, vending: 5, bikes: 6, carport: 7, kura: 8, barn: 9, garden: 10, car: 11 }
