import * as THREE from 'three'
import type { Track } from './Track'
import { groundHeightAt, mountainRoadPath, terrainRelief } from './Track'
import { WORLD_SEED, worldStream } from './Rng'
import { GFX, OPAQUE_ORDER } from './gfxFlags'
import { STATIONS } from '../data/stations'
import { tagGroup } from './worldHash'
import type { ShellClearance } from './stationShells'
import { publishFabricLots, type FabricLot } from './cityFabricTypes'
import {
  FABRIC,
  fabricSightLines,
  fabricSightTargets,
  memoFabricLots,
  FABRIC_POOLS,
  fabricRhythmFaults,
  segmentAt,
  poolOfZone,
  segmentHitsBox,
  type FabricObstacle,
  type FabricPlan,
} from './cityFabricLayout.ts'
import { enforceFabricBudget, fabricReportOf, type FabricReport } from './fabricContract.ts'
import { platformStops, utilityPoles } from './poleLayout'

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
  /** The towers City built, turned as built. */
  towers: readonly FabricObstacle[]
  /** t of the level crossing (Scenery.levelCrossingT — same formula, City cannot import Scenery). */
  crossingT: number
  /** Scenery.COAST_SPAN. */
  coast: { from: number; to: number }
}

export interface CityFabric {
  plan: FabricPlan
  pools: THREE.InstancedMesh[]
  report: FabricReport
}

/**
 * Night energy of the fabric's windows and shopfronts, as a share of the
 * towers' (read by the facade shader from the instance colour's red–blue
 * split, which is 0 on every grey tower tint). The blocks are lower and
 * nearer than the towers and fill a plain that was dark: at full energy
 * Nagoya's windscreen rose +6.8 % at 21:30 — on a gate that already failed
 * (noche intacta, +13 % over 0.2.3) and may not rise at all (acta D2-2,
 * Yui c). Calibrated BY URL against `?fabric=off&towergrid=legacy` (hiding
 * the pools inside one frame gave another number): dotonbori-cab-night
 * 57.35 → 59.19, nagoya-cab-night 66.68 → 66.38.
 */
export const FABRIC_NIGHT_ENERGY = Object.freeze({
  /**
   * Around the youth stations (Hiroshima, Chūkagai, Fushimi, Dōtonbori) the
   * street is what lights the district: Yui (c) lets the night go down
   * elsewhere only "without lowering Dōtonbori more than 3 %", measured by
   * URL against `?fabric=off&towergrid=legacy`.
   */
  youth: 0.9,
  /** Everywhere else — Nagoya's downtown above all — held down so the windscreen does not rise (Yui c). */
  other: 0.22,
})

/**
 * A lot's night energy: the youth street only where the lot stands in a youth
 * station's zone AND the line ahead of it runs into a youth station — so the
 * approach to Nagoya (the second half of Chūkagai's zone) is held down with
 * Nagoya, and the run from Fushimi into Dōtonbori is lit.
 */
export function fabricNightEnergy(lot: Pick<FabricLot, 'zone' | 't'>, track: Parameters<typeof segmentAt>[0]): number {
  const next = (segmentAt(track, lot.t) + 1) % STATIONS.length
  const youth = STATIONS[lot.zone].theme.district === 'youth' && STATIONS[next].theme.district === 'youth'
  return youth ? FABRIC_NIGHT_ENERGY.youth : FABRIC_NIGHT_ENERGY.other
}

/** Instance shade by row (the facade clamps it to 0.92…1.08 on the wall): the street front a touch lighter, the row behind a touch darker, the towers in between — three planes, not one wall. */
export const FABRIC_ROW_SHADE = { 1: 1.08, 2: 0.92 } as const

/**
 * …and the value plane past that clamp (facadeShader: green over the
 * red–blue mean, fabric instances only). Measured on tokyo-cab-day-4x3: with
 * the shade alone the row behind read 1.3/255 from the street front — fog
 * lightens what the shade darkens. Yui (b) asks ≥ 8 between the three planes.
 */
export const FABRIC_ROW_PLANE = { 1: 1, 2: 0.66 } as const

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
  const road = mountainRoadPath(track)
  const plan = memoFabricLots(WORLD_SEED, track, {
    shells: site.shells,
    road,
    towers: site.towers,
    landmarks: landmarkObstacles(site.scene),
    crossingT: site.crossingT,
    coast: site.coast,
    groundAt: (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral),
    // The utility line exactly as Scenery will lay it (same stops, same
    // shells, same `?poles=legacy` switch); its displaced runs stay clear.
    poles: utilityPoles(track, GFX.poleClearance ? platformStops(track) : [], undefined, GFX.poleClearance ? site.shells : undefined),
  }, worldStream('city-fabric'))
  publishFabricLots(plan.lots)

  const geo = floorlessBox()
  const byPool = new Map<string, FabricLot[]>()
  for (const lot of plan.lots) {
    const key = poolOfZone(lot.zone).name
    let list = byPool.get(key)
    if (!list) byPool.set(key, (list = []))
    list.push(lot)
  }
  const dummy = new THREE.Object3D()
  const shade = new THREE.Color()
  const pools: THREE.InstancedMesh[] = []
  let foreign = 0
  for (const pool of FABRIC_POOLS) {
    const lots = byPool.get(pool.name)
    if (!lots?.length) continue
    const district = pool.district
    const material = site.districtMaterial(district)
    if (!material) {
      foreign++
      continue
    }
    const mesh = new THREE.InstancedMesh(geo, material, lots.length)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(lots.length * 3), 3)
    lots.forEach((lot, i) => {
      const tall = lot.height + FABRIC.sink
      dummy.position.set(lot.x, lot.groundY - FABRIC.sink + tall / 2, lot.z)
      dummy.rotation.set(0, lot.yaw, 0)
      // Local x across the track (depth), local z along it (frontage): the faces that look at the rails are ±x, sized by the frontage.
      dummy.scale.set(lot.depth, tall, lot.width)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      // Mean = the row's shade (all the wall reads); red − blue = 1 − night energy.
      const v = FABRIC_ROW_SHADE[lot.row]
      const split = (1 - fabricNightEnergy(lot, track)) / 2
      // Under `?facade=legacy` the colour multiplies the old material's
      // albedo and there is no night switch to read it: a plain grey there.
      if (GFX.facadeLegacy) mesh.setColorAt(i, shade.setRGB(v, v, v))
      else mesh.setColorAt(i, shade.setRGB(v + split, v + (FABRIC_ROW_PLANE[lot.row] - 1) / 2, v - split))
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

  const report = fabricReportOf(plan.lots, {
    pools: pools.length,
    shadowCasters: pools.filter((p) => p.castShadow).length,
    textures: 0,
    foreignMaterials: foreign,
  })
  // Rule 8: the builder calls the contract; dev throws, production reports.
  enforceFabricBudget(report, import.meta.env.DEV)
  if (import.meta.env.DEV) auditFabric(site, plan, report)
  return { plan, pools, report }
}

/**
 * Dev, once: what the built fabric and the turned towers leave in view.
 * The lots are refused on a blocked sightline by construction (the layout
 * test proves it); the towers are City's and are only checked here — Diego's
 * condition is that no tower hides a level crossing or a tunnel portal
 * either, with the grid turn. Written to `data-fabric`.
 */
function auditFabric(site: FabricSite, plan: FabricPlan, report: FabricReport) {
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
  for (const l of plan.lots) rows[l.row]++
  // Yui (a), Aiko and the cross streets, on the plan the game BUILT (the
  // node test runs the plan without towers and landmarks, which is a
  // different plan: the stream is consumed lot by lot, so a refusal moves
  // every lot after it).
  const rhythm = fabricRhythmFaults(plan.lots, L)
  const summary = { ...report, rows, refused: plan.refused, towerSightHits: towerHits, rhythm, ringLength: Math.round(L) }
  document.documentElement.dataset.fabric = JSON.stringify(summary)
  const broken = Object.entries(rhythm).filter(([, n]) => n > 0)
  if (broken.length) throw new Error(`Fabric: ritmo del plan real incumplido: ${broken.map(([k, n]) => `${k} ${n}`).join(', ')}`)
  // Diego (D2-2): a tower that hides the crossing or a portal is a failure; the
  // platforms and boards are reported (towers stood there before this package).
  const fatal = (towerHits.crossing ?? 0) + (towerHits.portal ?? 0)
  if (fatal) throw new Error(`Fabric: ${fatal} visuales de paso a nivel/portal tapadas por una torre`)
}
