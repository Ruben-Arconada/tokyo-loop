import * as THREE from 'three'
import type { Track } from './Track.ts'
import { groundHeightAt, mountainRoadPath, terrainRelief } from './Track.ts'
import { DEFAULT_WORLD_SEED, WORLD_SEED, worldStream } from './Rng.ts'
import { junctionReserve } from './junctionLayout.ts'
import { GFX, OPAQUE_ORDER } from './gfxFlags.ts'
import { tagGroup } from './worldHash.ts'
import type { ShellClearance } from './stationShells.ts'
import { publishFabricLots, type FabricLot } from './cityFabricTypes.ts'
import {
  FABRIC,
  fabricSightLines,
  fabricSightTargets,
  memoFabricLots,
  FABRIC_POOLS,
  fabricRhythmFaults,
  poolOfZone,
  segmentHitsBox,
  fabricBoxes,
  fabricBalconies,
  fabricNeonSpots,
  type FabricBox,
  type FabricObstacle,
  type FabricPlan,
  type FabricWorld,
} from './cityFabricLayout.ts'
import {
  D2_RING_TRIANGLES,
  enforceFabricBudget,
  fabricEnergyFaults,
  fabricReportOf,
  fabricInstanceColor,
  fabricNightEnergy,
  FABRIC_NIGHT_ENERGY_D2,
  FABRIC_NIGHT_ENERGY_TALL,
  FABRIC_NIGHT_SPREAD,
  FABRIC_ROW_PLANE,
  FABRIC_ROW_SHADE,
  type FabricReport,
} from './fabricContract.ts'

// The energy channel's contract lives in fabricContract.ts (pure, tested in node); re-exported for whoever reads it here.
export { fabricInstanceColor, fabricNightEnergy, FABRIC_NIGHT_ENERGY_D2, FABRIC_NIGHT_ENERGY_TALL, FABRIC_NIGHT_SPREAD, FABRIC_ROW_PLANE, FABRIC_ROW_SHADE }
import { platformStops, utilityPoles } from './poleLayout.ts'
import { BALCONY_MARK } from './facadeLayout.ts'
import { yoshinoRoofline } from './mountainWoods.ts'

// ————————————————————————————————————————————————————————————————
// The urban fabric, built (design meeting 2 of 0.2.4, D2-2).
//
// cityFabricLayout.ts deals the lots; this turns them into two InstancedMesh
// pools (FABRIC_POOLS: the warm run Fukuoka→Dōtonbori, the cool run
// Otaru→Yokohama — one per zone put up to 13 in view, measured), each wearing
// the VERY material object of a district's tower pool (City.themeGroups) —
// the metric facade, so the blocks get the towers' storeys, shopfronts and
// night switch-on rule, and no program is new. A unit box with no floor (10 triangles), no shadow cast: the shadow
// pass draws an instanced pool whole, and 2.000 boxes would have been
// thousands of triangles there for blocks whose shadow falls on a plain the
// towers already shade. Drawn right after the cab (OPAQUE_ORDER.fabric), so
// they lay depth over the middle distance before the terrain shades it.
//
// `?fabric=off` builds nothing and publishes an empty plan: its own stream
// is never drawn, so the rest of the world is the candidate's.
// ————————————————————————————————————————————————————————————————

/** What City hands over: the district materials and what already stands. */
export interface FabricSite {
  scene: THREE.Scene
  track: Track
  shells: ShellClearance
  /** district → the tower pool's material (City.themeGroups). */
  districtMaterial(district: string): THREE.Material | undefined
  /** The tower footprints City reserved, including those replaced by the junction. */
  towers: readonly FabricObstacle[]
  /** t of the level crossing (Scenery.levelCrossingT — same formula, City cannot import Scenery). */
  crossingT: number
  /** Scenery.COAST_SPAN. */
  coast: { from: number; to: number }
  /** The tall front (D4-2); defaults to `GFX.fabricTall`. The node test builds both. */
  tall?: boolean
}

export interface CityFabric {
  plan: FabricPlan
  /** Original lots now occupied by the junction. Their sign draws are still consumed. */
  roadLots: ReadonlySet<FabricLot>
  pools: THREE.InstancedMesh[]
  report: FabricReport
}

/** The night energy table in force: the tall front's, or the second meeting's under `?fabrictall=off`. */
export const FABRIC_NIGHT_ENERGY = GFX.fabricTall ? FABRIC_NIGHT_ENERGY_TALL : FABRIC_NIGHT_ENERGY_D2

/** A unit box without its bottom face: 10 triangles. Shared by every pool. */
function floorlessBox(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1)
  const geo = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'uv']) geo.setAttribute(name, box.getAttribute(name))
  const src = box.getIndex()!
  const index: number[] = []
  // BoxGeometry's groups: +x, −x, +y, −y, +z, −z; the fourth is the floor.
  box.groups.forEach((g, i) => {
    if (i === 3) return
    for (let k = g.start; k < g.start + g.count; k++) index.push(src.getX(k))
  })
  geo.setIndex(index)
  // A name of its own for the structural fingerprint (houseWall does the same).
  Object.assign(geo, { type: 'FabricBoxGeometry', parameters: { floorless: true } })
  return geo
}

/** World boxes of the landmark props City planted (named 'landmark-props'), so no block stands in Tokyo's brick hall. */
function landmarkObstacles(scene: THREE.Scene): FabricObstacle[] {
  const out: FabricObstacle[] = []
  const box = new THREE.Box3()
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (o.name !== 'landmark-props') return
    o.traverse((m) => {
      if (!(m as THREE.Mesh).isMesh) return
      box.setFromObject(m)
      if (box.isEmpty()) return
      out.push({ x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, w: box.max.x - box.min.x, d: box.max.z - box.min.z, yaw: 0 })
    })
  })
  return out
}

export function buildCityFabric(site: FabricSite): CityFabric | null {
  if (!GFX.fabric) {
    publishFabricLots([])
    return null
  }
  const { track } = site
  const roofline = GFX.mountainstops && GFX.stationKit ? yoshinoRoofline(track) : null
  const tall = site.tall ?? GFX.fabricTall
  const energyTable = tall ? FABRIC_NIGHT_ENERGY_TALL : FABRIC_NIGHT_ENERGY_D2
  const road = mountainRoadPath(track)
  const groundAt: FabricWorld['groundAt'] = (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral)
  const rolled = memoFabricLots(WORLD_SEED, track, {
    shells: site.shells,
    road,
    towers: site.towers,
    landmarks: landmarkObstacles(site.scene),
    crossingT: site.crossingT,
    coast: site.coast,
    tall,
    // The station neon's pylons, precisely (D4-2): only the tall front reads them.
    neonSpots: tall ? fabricNeonSpots(track, WORLD_SEED) : undefined,
    groundAt,
    // The utility line exactly as Scenery will lay it (same stops, same
    // shells, same `?poles=legacy` switch); its displaced runs stay clear.
    poles: utilityPoles(track, GFX.poleClearance ? platformStops(track) : [], undefined, GFX.poleClearance ? site.shells : undefined),
  }, worldStream('city-fabric'))
  // The fabric rolls lot by lot. Clear complete buildings (including podiums) only after
  // the last roll, without mutating the memo or renumbering each facade's night draw.
  const reserved = junctionReserve(track)
  const parcels = fabricBoxes(rolled.lots, track, groundAt)
  const removed = new Set<FabricLot>()
  if (GFX.junction) {
    for (const b of parcels) {
      if (reserved(b.x, b.z, Math.hypot(b.depth, b.width) / 2, b.groundY - FABRIC.sink, b.groundY + b.height)) removed.add(b.lot)
    }
  }
  const plan = removed.size ? {
    ...rolled,
    lots: rolled.lots.filter(lot => !removed.has(lot)),
    refused: { ...rolled.refused, road: rolled.refused.road + removed.size },
  } : rolled
  // The footprint remains occupied for subsequent scenery, including the near row.
  publishFabricLots(plan.lots, rolled.lots)

  const geo = floorlessBox()
  // D5-2 (`?facdepth=off`: none): the street front's balconies, boxes of the
  // same pool and geometry, kept off every sight line of the driver's.
  const balconies = GFX.facadeDepth && !GFX.facadeLegacy
    ? fabricBalconies(plan.lots, track, fabricSightLines(track, fabricSightTargets(track, site.crossingT)), GFX.facadeFamilies, tall)
    : []
  const balconiesOf = new Map<FabricLot, (typeof balconies)[number]>(balconies.map((b) => [b.lot, b]))
  const byPool = new Map<string, FabricBox[]>()
  for (const box of parcels) {
    if (removed.has(box.lot)) continue
    const key = poolOfZone(box.lot.zone).name
    let list = byPool.get(key)
    if (!list) byPool.set(key, (list = []))
    list.push(box)
  }
  const dummy = new THREE.Object3D()
  const shade = new THREE.Color()
  const pools: THREE.InstancedMesh[] = []
  let foreign = 0
  let boxCount = 0
  let balconyCount = 0
  for (const pool of FABRIC_POOLS) {
    const boxes = byPool.get(pool.name)
    if (!boxes?.length) continue
    const district = pool.district
    const material = site.districtMaterial(district)
    if (!material) {
      foreign++
      continue
    }
    // One instance per box: every lot, then its podium where it has one
    // (D4-2) — the same pool, material, colour and tag as its tower.
    const poolBalconies = boxes.map(b => b.podium ? undefined : balconiesOf.get(b.lot)).filter(b => b !== undefined)
    boxCount += boxes.length
    balconyCount += poolBalconies.length
    const total = boxes.length + poolBalconies.length
    const mesh = new THREE.InstancedMesh(geo, material, total)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
    boxes.forEach((box, i) => {
      const h = (!box.podium && roofline ? roofline(box.lot.t, box.height) : box.height) + FABRIC.sink
      dummy.position.set(box.x, box.groundY - FABRIC.sink + h / 2, box.z)
      dummy.rotation.set(0, box.yaw, 0)
      // Local x across the track (depth), local z along it (frontage): the faces that look at the rails are ±x, sized by the frontage.
      dummy.scale.set(box.depth, h, box.width)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      // The energy channel's contract (fabricContract.fabricInstanceColor): the podium wears its lot's.
      const [r, g, b] = fabricInstanceColor(box.lot.row, fabricNightEnergy(box.lot, track, energyTable, plan.night?.[box.lot.index]), GFX.facadeLegacy)
      mesh.setColorAt(i, shade.setRGB(r, g, b))
    })
    // After every box of the pool, so the boxes keep their indices; each in its lot's colour, green marked.
    poolBalconies.forEach((bal, k) => {
      const height = roofline ? bal.height - (bal.lot.height - roofline(bal.lot.t, bal.lot.height)) : bal.height
      dummy.position.set(bal.x, bal.y0 + height / 2, bal.z)
      dummy.rotation.set(0, bal.yaw, 0)
      dummy.scale.set(bal.depth, height, bal.width)
      dummy.updateMatrix()
      mesh.setMatrixAt(boxes.length + k, dummy.matrix)
      const [r, g, b] = fabricInstanceColor(bal.lot.row, fabricNightEnergy(bal.lot, track, energyTable, plan.night?.[bal.lot.index]), false)
      mesh.setColorAt(boxes.length + k, shade.setRGB(r, g - BALCONY_MARK, b))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
    // A local bounding sphere, so the frustum can drop the zones out of view.
    mesh.computeBoundingSphere()
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.renderOrder = OPAQUE_ORDER.fabric
    mesh.name = `city-fabric-${pool.name}`
    site.scene.add(tagGroup(mesh, `city-fabric-${district}`))
    pools.push(mesh)
  }

  const report: FabricReport = {
    ...fabricReportOf(new Array<unknown>(boxCount), {
      // Read from the geometry the pools draw, not assumed (D5-2).
      trianglesPerBox: (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3,
      balconies: balconyCount,
      pools: pools.length,
      shadowCasters: pools.filter((p) => p.castShadow).length,
      textures: 0,
      foreignMaterials: foreign,
    }),
    // The tall front's triangles against the second meeting's ring — known on the default world only.
    ...(tall && WORLD_SEED === DEFAULT_WORLD_SEED ? { baselineTriangles: D2_RING_TRIANGLES } : {}),
  }
  // Rule 8: the builder calls the contract; dev throws, production reports.
  const dev = !!import.meta.env?.DEV
  enforceFabricBudget(report, dev)
  if (dev) auditFabric(site, rolled, plan, report, pools)
  return { plan, roadLots: removed, pools, report }
}

/**
 * Dev, once: what the built fabric and the turned towers leave in view.
 * The lots are refused on a blocked sightline by construction (the layout
 * test proves it); the towers are City's and are only checked here — Diego's
 * condition is that no tower hides a level crossing or a tunnel portal
 * either, with the grid turn. Written to `data-fabric`.
 */
function auditFabric(site: FabricSite, plan: FabricPlan, built: FabricPlan, report: FabricReport, pools: readonly THREE.InstancedMesh[]) {
  const L = site.track.getLength()
  const lines = fabricSightLines(site.track, fabricSightTargets(site.track, site.crossingT))
  const towerHits: Record<string, number> = {}
  for (const line of lines) {
    for (const t of site.towers) {
      // Cheap reject: the tower must be near the segment's box.
      const r = Math.hypot(t.w, t.d) / 2 + 2
      if (t.x < Math.min(line.ax, line.bx) - r || t.x > Math.max(line.ax, line.bx) + r || t.z < Math.min(line.az, line.bz) - r || t.z > Math.max(line.az, line.bz) + r) continue
      if (segmentHitsBox(line.ax, line.az, line.bx, line.bz, t, 0)) {
        const kind = line.label.split(':')[0].split('@')[0]
        towerHits[kind] = (towerHits[kind] ?? 0) + 1
        break
      }
    }
  }
  const rows = { 1: 0, 2: 0 }
  for (const l of built.lots) rows[l.row]++
  // Yui (a), Aiko and the cross streets, on the plan the game BUILT (the
  // node test runs the plan without towers and landmarks, which is a
  // different plan: the stream is consumed lot by lot, so a refusal moves
  // every lot after it).
  // A road interrupts a run. Keep its reserved lots in the rhythm window, so buildings
  // on opposite sides of a flyover do not suddenly count as consecutive neighbours.
  const rhythm = fabricRhythmFaults(plan.lots, L)
  // The energy channel on the pools as built (Diego, Sam): every instance r − b ≥ 0.01, energy ≤ 0.96.
  const energyFaults = GFX.facadeLegacy ? 0 : pools.reduce((n, p) => n + fabricEnergyFaults(p.instanceColor!.array), 0)
  const podiums = built.lots.filter((l) => l.podium).length
  const summary = { ...report, rows, podiums, refused: built.refused, podiumRefused: built.podiumRefused, energyFaults, towerSightHits: towerHits, rhythm, ringLength: Math.round(L) }
  document.documentElement.dataset.fabric = JSON.stringify(summary)
  if (energyFaults) throw new Error(`Fabric: ${energyFaults} instancias fuera del contrato de energía (r − b ≥ 0,01, energía ≤ 0,96)`)
  const broken = Object.entries(rhythm).filter(([, n]) => n > 0)
  if (broken.length) throw new Error(`Fabric: ritmo del plan real incumplido: ${broken.map(([k, n]) => `${k} ${n}`).join(', ')}`)
  // Diego (D2-2): a tower that hides the crossing or a portal is a failure; the
  // platforms and boards are reported (towers stood there before this package).
  const fatal = (towerHits.crossing ?? 0) + (towerHits.portal ?? 0)
  if (fatal) throw new Error(`Fabric: ${fatal} visuales de paso a nivel/portal tapadas por una torre`)
}
