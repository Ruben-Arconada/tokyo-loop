import * as THREE from 'three'
import type { Track } from './Track'
import { STATIONS } from '../data/stations'
import {
  ART_KIT_UNIFORMS,
  GeometryBatch,
  artSeedTable,
  artStationFrame,
  artTrianglesOf,
  makeArtKitSolidMaterial,
  makeArtMaterial,
} from './ArtKit'
import { tagGroup } from './worldHash'
import { drawDistance } from './drawDistance'
import { registerWarmupObject } from './warmup'
import { focalPixels } from './projectedSize'
import { CAB_OFFSET, DOOR_ZS } from './TrainConsist'
import { GFX } from './gfxFlags'
import type { Season } from './Seasons'
import { STATION_KIT_SUBSTRATES } from './stationKitSubstrate'
import { STOPPED_EYE, planStationKit, type StationKitFamilyModule, type StationKitPlanEntry } from './stationKitRecipe'
import type { RecordedKitStation } from './stationShells'
import {
  CONTRACT_DOOR_ZS,
  checkStationKitStation,
  enforceStationKit,
  lodCost,
  stationKitLod0,
  type KitPiece,
  type StationKitReport,
  type StationKitStationReport,
} from './stationKitContract'

// ————————————————————————————————————————————————————————————————
// StationKit — the assembly half of the RC2 station shells.
//
// A family is ONE file in ./stationkit/ exporting `family` (see
// stationKitRecipe.ts for the API and stationkit/terminal.ts for the template).
// This module finds those files by itself (Vite's import.meta.glob), so six
// families can be written in parallel without touching a shared line; with
// none of them present nothing here builds anything and nothing in City is
// retired — the world is byte-for-byte 0.2.3's.
//
// Per station with a recipe:
//   1. The recipe runs ONCE through the recording builder — in Game, before
//      anything else is planted (stationShells.ts `recordStationKit`), since
//      the pole lines, the scatter and the corridor keep clear of the same
//      pieces. The contract checks run on those pieces (gálibo, overhang,
//      CCTV, door lanes, ground, fixtures, budget) — the same function the
//      node test runs.
//   2. The same pieces go into baked GeometryBatches (EST-3 finish): LOD0 is
//      one solid draw (opaque + night glow + winter snow, via `aFx`) plus one
//      glass draw if the shell has glass; LOD1 one solid draw.
//   3. The meshes hang under one group per station, switched off past the fog
//      by drawDistance; LOD0/LOD1 are switched by projected size before every
//      render (stationKitLod0). Both stay in the graph — only `visible` moves,
//      which neither fingerprint reads — so the warm-up links their programs
//      at load and the first swap never compiles.
//   4. Each mesh carries `userData.seedTable` (artSeedTable): a fused mesh is
//      otherwise invisible to `__checkWorld()` beyond its identity matrix.
//
// recordStation lays the COMMON RAILWAY LAYER after every recipe (edge line,
// boarding marks, end fences, the stopped driver's name board: see
// addSlabReading), so it is fused into the same solid draw and checked by the
// same contract. The three authored stations (ArtPass021/023) get a plan
// entry too, of kind 'substrate' (stationKitSubstrate.ts): their platform
// furniture and the common layer, no roof and no LOD1.
// ————————————————————————————————————————————————————————————————

/**
 * The kit's cones and frustums (KitBuilder.cone): unit geometries along Y,
 * base diameter 1, height 1 — the box/cylinder convention, so
 * GeometryBatch.add places them like any other primitive. ArtKit owns the
 * box and cylinder; a cone is only the kit's, so it lives here. One geometry
 * per (sides, snapped top), made on first use and shared by every station.
 */
const UNIT_CONES = new Map<string, THREE.BufferGeometry>()
function unitCone(sides: 6 | 8, top: number): THREE.BufferGeometry {
  const key = `${sides}:${top}`
  let g = UNIT_CONES.get(key)
  if (!g) {
    g = top > 0 ? new THREE.CylinderGeometry(0.5 * top, 0.5, 1, sides) : new THREE.ConeGeometry(0.5, 1, sides)
    UNIT_CONES.set(key, g)
  }
  return g
}

/**
 * The canopy bounce (see StationKit.update). Day: gain over the hemisphere's
 * ground term — the open-field bounce the world already gets — for the pale
 * slab a soffit hangs over. Night: the lamps' warm pool on the slab, as
 * irradiance. Tuned in the monochrome platform camera and from the cab, day
 * and 22:00, on the four dark families (Karuizawa, Takayama, Kiyomizu,
 * Nagoya): enough to read a rafter against its sheet, not enough to make a
 * soffit brighter than the sunlit slab under it.
 */
const KIT_BOUNCE_DAY = 1.2
const KIT_BOUNCE_LAMP = new THREE.Color(0xffd7a8).multiplyScalar(0.3)

const found = import.meta.glob<{ family: StationKitFamilyModule }>('./stationkit/*.ts', { eager: true })

/** Every family module present, in file order (the order is irrelevant: one family per file). */
export const STATION_KIT_MODULES: readonly StationKitFamilyModule[] = Object.keys(found)
  .sort()
  .map((path) => {
    const mod = found[path].family
    if (!mod) throw new Error(`StationKit: ${path} no exporta 'family'`)
    return mod
  })

/**
 * Which stations get a shell — and, under the three authored ArtPasses, a
 * substrate — in this build. `?stationkit=legacy` answers "none".
 */
export function stationKitPlan(): (StationKitPlanEntry | null)[] {
  return GFX.stationKit ? planStationKit(STATION_KIT_MODULES, STATION_KIT_SUBSTRATES) : planStationKit([])
}

interface KitStation {
  lod0: THREE.Mesh[]
  /** null for a substrate: past LOD0 range furniture is not a silhouette. */
  lod1: THREE.Mesh | null
  /** World-space centre the LOD distance is measured to. */
  cx: number
  cy: number
  cz: number
  lod0On: boolean
}

export class StationKit {
  readonly report: StationKitReport
  private readonly stations: KitStation[] = []
  private readonly solid = makeArtKitSolidMaterial()
  private readonly glass = makeArtMaterial('glass')

  /**
   * `records` is the plan already run through the recorder (stationShells.ts
   * `recordStationKit`): Game records every recipe ONCE, before Scenery and
   * City scatter anything, because the same pieces are what the rest of the
   * world must keep clear of. Each station's dice are a stateful stream, so
   * recording again here would build different pieces from the ones the
   * world was cleared for.
   */
  constructor(scene: THREE.Scene, track: Track, records: readonly RecordedKitStation[], retired: Record<string, number>) {
    const reports: StationKitStationReport[] = []
    let meshes = 0
    let triangles = 0
    if (records.length > 0 && import.meta.env.DEV) {
      // The contract keeps its own copy of the door positions (TrainConsist
      // cannot load under node). Here both exist: they must agree.
      if (DOOR_ZS.length !== CONTRACT_DOOR_ZS.length || DOOR_ZS.some((z, i) => Math.abs(z - CONTRACT_DOOR_ZS[i]) > 1e-6)) {
        throw new Error(`StationKit: CONTRACT_DOOR_ZS (${CONTRACT_DOOR_ZS}) no coincide con TrainConsist.DOOR_ZS (${DOOR_ZS})`)
      }
      // Same for the stopped driver's eye the 駅名標 is placed for (Game's CAB_EYE_Y is 3.15).
      if (Math.abs(CAB_OFFSET - STOPPED_EYE.z) > 0.05) {
        throw new Error(`StationKit: STOPPED_EYE.z (${STOPPED_EYE.z}) no es TrainConsist.CAB_OFFSET (${CAB_OFFSET})`)
      }
    }
    for (const { entry, params, rec } of records) {
      const i = entry.index
      const station = STATIONS[i]
      const side = station.doorSide === 'left' ? 1 : -1
      const frame = artStationFrame(track, i)
      const group = entry.kind === 'substrate' ? 'stationkit-substrate' : `stationkit-${entry.site.art.family}`

      const build = (pieces: readonly KitPiece[], glass: boolean) => {
        const batch = new GeometryBatch({ finish: 'baked' })
        const at = new THREE.Vector3()
        const scale = new THREE.Vector3()
        const euler = new THREE.Euler()
        for (const p of pieces) {
          if (p.glass !== glass) continue
          const center: [number, number, number] = [side * p.center[0], p.center[1], p.center[2]]
          const rot: [number, number, number] = [p.rot[0], side * p.rot[1], side * p.rot[2]]
          const fx = { glow: p.glow, snow: p.snow }
          if (p.shape === 'box') batch.box(frame, center, p.size, p.color, rot, fx)
          else if (p.shape === 'cylinder') batch.cylinder(frame, center, p.size, p.color, p.sides, rot, fx)
          else {
            at.set(center[0], center[1], center[2])
            scale.set(p.size[0], p.size[1], p.size[2])
            euler.set(rot[0], rot[1], rot[2])
            batch.add(unitCone(p.sides, p.top), frame, at, scale, p.color, euler, fx)
          }
        }
        return batch.finish()
      }
      const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string) => {
        const m = tagGroup(new THREE.Mesh(geometry, material), group)
        m.name = `stationkit-${station.id}-${name}`
        m.userData.seedTable = artSeedTable(geometry)
        m.receiveShadow = true
        meshes++
        triangles += artTrianglesOf(geometry)
        return m
      }

      const root = new THREE.Group()
      root.name = `stationkit-${station.id}`
      const lod0: THREE.Mesh[] = []
      const solid0 = build(rec.lod0, false)
      if (solid0) {
        const m = mesh(solid0, this.solid, 'lod0')
        // Only the station's solid shell casts (the 0.2.1/0.2.3 rule): glass
        // and the distant silhouette never enter the shadow pass.
        m.castShadow = true
        lod0.push(m)
      }
      const glass0 = build(rec.lod0, true)
      if (glass0) lod0.push(mesh(glass0, this.glass, 'lod0-glass'))
      const solid1 = build(rec.lod1, false)
      if (!solid1 && entry.kind === 'shell') throw new Error(`StationKit: ${station.id} no tiene LOD1`)
      const lod1 = solid1 ? mesh(solid1, this.solid, 'lod1') : null
      if (lod1) lod1.visible = false
      for (const m of lod0) root.add(m)
      if (lod1) root.add(lod1)
      scene.add(root)
      // In the graph from the start, so warm-up finds them anyway; registered
      // as the contract for LOD meshes asks, in case a later train detaches them.
      registerWarmupObject(root)

      const sphere = (solid0 ?? solid1)!.boundingSphere!
      drawDistance.add(root, sphere.center, sphere.radius)
      this.stations.push({ lod0, lod1, cx: sphere.center.x, cy: sphere.center.y, cz: sphere.center.z, lod0On: true })

      let lights = 0
      let textures = 0
      root.traverse((o) => {
        if ((o as THREE.Light).isLight) lights++
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (mat && (mat.map || mat.emissiveMap || mat.normalMap || mat.roughnessMap)) textures++
      })
      reports.push({
        id: station.id,
        family: entry.site.art.family,
        subvariant: entry.site.art.subvariant,
        kind: entry.kind,
        lod0Draws: lod0.length,
        lod0Triangles: lod0.reduce((n, m) => n + artTrianglesOf(m.geometry), 0),
        commonTriangles: lodCost(rec.common).triangles,
        lod1Draws: lod1 ? 1 : 0,
        lod1Triangles: lod1 ? artTrianglesOf(lod1.geometry) : 0,
        textures,
        lights,
        violations: checkStationKitStation(rec, params),
      })
    }

    this.report = {
      families: STATION_KIT_MODULES.map((m) => m.family),
      stations: reports,
      retired,
      meshes,
      triangles,
    }
    enforceStationKit(
      this.report,
      import.meta.env.DEV,
      (message) => console.error(`[StationKit] CONTRATO INCUMPLIDO; producción continúa: ${message}`),
    )
    if (import.meta.env.DEV && records.length > 0) console.info(`[StationKit] ${JSON.stringify(this.report)}`)
  }

  /** Winter whitens every kit roof through one shared uniform. */
  setSeason(season: Season) {
    ART_KIT_UNIFORMS.uKitSnow.value = season === 'winter' ? 1 : 0
  }

  /** The night glow of every kit lamp face and window: one uniform, the same curve as ArtPass023. */
  update(nightFactor: number, hemisphere: THREE.HemisphereLight) {
    const lamps = THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.82)
    ART_KIT_UNIFORMS.uKitGlow.value = 0.12 + lamps * 0.9
    // The platform's bounce into its canopy (ArtKit uKitBounce). By day: what
    // the sun puts back off flat ground, which the hemisphere's ground colour
    // already carries (sun × elevation × ground albedo, snow included), times
    // the slab — pale concrete, under the roof and right beneath it. By
    // night: the platform lamps on that same slab, warm, on the glow curve.
    // Two in-place writes, nothing allocated.
    const bounce = ART_KIT_UNIFORMS.uKitBounce.value
    if (!GFX.soffitBounce) {
      bounce.setRGB(0, 0, 0)
      return
    }
    bounce.copy(hemisphere.groundColor).multiplyScalar(hemisphere.intensity * KIT_BOUNCE_DAY)
    bounce.r += KIT_BOUNCE_LAMP.r * lamps
    bounce.g += KIT_BOUNCE_LAMP.g * lamps
    bounce.b += KIT_BOUNCE_LAMP.b * lamps
  }

  /**
   * LOD0 ↔ LOD1 by projected size, for the camera about to draw. Wired to
   * `scene.onBeforeRender`, so every render — the loop, a paused frame, the
   * capture harness, a measure — sees the right shell. ≤ 27 distance tests,
   * nothing allocated.
   */
  beforeRender(camera: THREE.Camera, viewportHeightPx: number) {
    if (this.stations.length === 0) return
    const focal = focalPixels(camera.projectionMatrix.elements[5], viewportHeightPx)
    const p = camera.position
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i]
      const dx = s.cx - p.x
      const dy = s.cy - p.y
      const dz = s.cz - p.z
      const on = stationKitLod0(s.lod0On, Math.sqrt(dx * dx + dy * dy + dz * dz), focal)
      if (on === s.lod0On) continue
      s.lod0On = on
      for (let k = 0; k < s.lod0.length; k++) s.lod0[k].visible = on
      if (s.lod1) s.lod1.visible = !on
    }
  }
}
