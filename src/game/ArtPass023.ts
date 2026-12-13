import * as THREE from 'three'
import type { Track } from './Track'
import { addNaraStation, ART_STATION, NARA_PALETTE } from './artStations'
import { GFX } from './gfxFlags'
import { worldStream } from './Rng'
import type { Season } from './Seasons'
import { tagGroup } from './worldHash'
import {
  artFrameAt,
  artStationFrame,
  artSink,
  artStationSide,
  artSeedTable,
  artTrianglesOf,
  GeometryBatch,
  makeArtMaterial,
  type ArtBatchKind,
} from './ArtKit'
import { enforceArt023Budget, type Art023Report } from './art023Contract'

/**
 * 0.2.3 green vertical slice: Nishiki's close market opens into Nara.
 *
 * It replaces Nara's twenty loose legacy tree meshes with four fused batches:
 * the essential station shell, a non-shadow-casting park edge, amber practicals
 * and a winter overlay. Nothing here allocates or rebuilds during update().
 */

const NISHIKI = ART_STATION.nishiki
const NARA = ART_STATION.nara
const SIDE = artStationSide(NARA)
const P = NARA_PALETTE

function addStoneLantern(batch: GeometryBatch, frame: THREE.Matrix4, z: number, scale = 1) {
  batch.box(frame, [0, 0.22 * scale, z], [0.9 * scale, 0.44 * scale, 0.9 * scale], P.stoneDark)
  batch.cylinder(frame, [0, 1.05 * scale, z], [0.38 * scale, 1.45 * scale, 0.38 * scale], P.stone, 8)
  batch.box(frame, [0, 1.78 * scale, z], [1.18 * scale, 0.22 * scale, 1.18 * scale], P.stone)
  batch.box(frame, [0, 2.18 * scale, z], [0.76 * scale, 0.65 * scale, 0.76 * scale], P.stoneDark)
  batch.box(frame, [0, 2.58 * scale, z], [1.28 * scale, 0.18 * scale, 1.28 * scale], P.stone)
  batch.box(frame, [0, 2.79 * scale, z], [0.28 * scale, 0.28 * scale, 0.28 * scale], P.stoneDark)
}

function addDeer(batch: GeometryBatch, frame: THREE.Matrix4, z: number, flip: 1 | -1, scale = 1) {
  batch.box(frame, [0, 1.32 * scale, z], [1.65 * scale, 0.82 * scale, 0.68 * scale], P.deer)
  batch.box(frame, [flip * 0.68 * scale, 1.82 * scale, z], [0.42 * scale, 1.15 * scale, 0.42 * scale], P.deer, [0, 0, -flip * 0.28])
  batch.box(frame, [flip * 0.98 * scale, 2.35 * scale, z], [0.7 * scale, 0.48 * scale, 0.48 * scale], P.deer)
  for (const x of [-0.55, 0.5]) {
    batch.cylinder(frame, [x * scale, 0.65 * scale, z - 0.2 * scale], [0.13 * scale, 1.25 * scale, 0.13 * scale], P.deerDark, 6)
    batch.cylinder(frame, [x * scale, 0.65 * scale, z + 0.2 * scale], [0.13 * scale, 1.25 * scale, 0.13 * scale], P.deerDark, 6)
  }
  batch.box(frame, [-flip * 0.9 * scale, 1.55 * scale, z], [0.52 * scale, 0.18 * scale, 0.22 * scale], P.deerDark, [0, 0, flip * 0.45])
}

// The distant herd is still part of the park batch. Fit its softer profile
// into the original ±1.35 u enclosure, with no joints or extra material.
function addDistantSika(batch: GeometryBatch, frame: THREE.Matrix4, unit: THREE.BufferGeometry, flip: number, scale: number) {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, tilt = 0, ear = 0) => {
    batch.add(unit, frame, new THREE.Vector3(x * flip, y, z).multiplyScalar(scale),
      new THREE.Vector3(w, h, d).multiplyScalar(scale), color, new THREE.Euler(ear, 0, tilt * flip))
  }
  const coat = 0xab7149
  part(0, 1.28, 0, 1.79, 0.96, .77, coat)
  part(.62, 1.76, 0, .51, 1.23, .47, coat, -.30)
  part(.93, 2.26, 0, .77, .52, .54, coat, -.2)
  part(1.28, 2.18, 0, .139, .144, .19, 0x271c1d)
  part(-.84, 1.42, 0, .41, .18, .24, 0xffe6bf, .8)
  for (const side of [-1, 1]) {
    part(.78, 2.56, .26 * side, .205, .45, .19, coat, .49, .85 * side)
    part(1.01, 2.30, .208 * side, .12, .13, .09, 0x281b1e)
    for (const x of [-.54, .51]) {
      batch.cylinder(frame, [(x + side * .054) * flip * scale, .615 * scale, .18 * side * scale],
        [.128 * scale, 1.23 * scale, .128 * scale], P.deerDark, 6)
    }
  }
}

function buildNaraEdge(opaque: GeometryBatch, lights: GeometryBatch, snow: GeometryBatch, track: Track) {
  const rng = worldStream('art023-nara-edge')
  const a = track.markerFor(NISHIKI).tFraction
  const b = track.markerFor(NARA).tFraction
  const span = ((b - a + 1) % 1) || 0.01

  // A short authored park edge occupies only the middle of the 600 m link.
  // Both station footprints and the final approach into Nara remain empty.
  for (let i = 0; i < 7; i++) {
    const t = (a + span * (0.25 + 0.34 * ((i + 0.5) / 7))) % 1
    const frame = artFrameAt(track, t, SIDE * (16.8 + (i % 2) * 0.7), (rng() - 0.5) * 0.05)
    opaque.box(frame, [0, 0.3, 0], [0.7, 0.6, 9.8], P.stoneDark)
    for (const z of [-4.35, 0, 4.35]) {
      opaque.box(frame, [0, 1.35, z], [0.28, 1.9, 0.3], P.timber)
    }
    opaque.box(frame, [0, 1.85, 0], [0.25, 0.18, 9.1], P.timberWarm)
    opaque.box(frame, [0, 1.16, 0], [0.18, 0.13, 9.1], P.timber)
  }

  // Six low-poly cedars replace the ten two-mesh legacy lollipops. Layered
  // faceted crowns hold a vertical rhythm while leaving most of the sky open.
  for (let i = 0; i < 6; i++) {
    const t = (a + span * (0.27 + 0.29 * ((i + 0.5) / 6))) % 1
    const frame = artFrameAt(track, t, SIDE * (26 + rng() * 10), (rng() - 0.5) * 0.2)
    const h = 7.5 + rng() * 3.8
    opaque.cylinder(frame, [0, h * 0.36, 0], [0.55, h * 0.72, 0.55], P.timber, 8)
    opaque.cylinder(frame, [0, h * 0.64, 0], [4.3, h * 0.34, 4.3], P.greenDark, 8)
    opaque.cylinder(frame, [0, h * 0.82, 0], [3.05, h * 0.3, 3.05], P.green, 8)
    opaque.cylinder(frame, [0, h * 0.98, 0], [1.8, h * 0.24, 1.8], P.moss, 8)
    snow.cylinder(frame, [0, h * 1.075, 0], [1.45, 0.16, 1.45], 0xe7ecec, 8)
  }

  for (let i = 0; i < 4; i++) {
    const t = (a + span * (0.3 + i * 0.075)) % 1
    const frame = artFrameAt(track, t, SIDE * 21.5)
    addStoneLantern(opaque, frame, 0, 0.82 + (i % 2) * 0.08)
    lights.box(frame, [0, 1.95, 0], [0.5, 0.38, 0.5], P.warm)
    snow.box(frame, [0, 2.42, 0], [0.92, 0.08, 0.92], 0xe9eeee)
  }

  // Deer stay behind the fence and entirely outside the railway/platform
  // footprint. Their static silhouettes cost no animation or update work.
  const unit = GFX.deer ? new THREE.SphereGeometry(.5, 6, 4) : null
  for (const [i, flip] of ([1, -1, 1] as const).entries()) {
    const t = (a + span * (0.32 + i * 0.095)) % 1
    const frame = artFrameAt(track, t, SIDE * (23.5 + (i % 2) * 1.5), (rng() - 0.5) * 0.16)
    if (unit) addDistantSika(opaque, frame, unit, flip, [0.49, 0.33, 0.465][i])
    else addDeer(opaque, frame, 0, flip, 0.86 + i * 0.06)
  }
  unit?.dispose()
}

export type ArtPass023Report = Art023Report

export class ArtPass023 {
  readonly report: ArtPass023Report
  private readonly snowMeshes: THREE.Mesh[] = []
  private readonly lightMaterials: THREE.MeshStandardMaterial[] = []

  constructor(scene: THREE.Scene, track: Track) {
    const stationOpaque = new GeometryBatch()
    const edgeOpaque = new GeometryBatch()
    const lights = new GeometryBatch()
    const snow = new GeometryBatch()

    // The station's recipe lives in artStations.ts, where the waiting crowd reads the same calls as obstacles.
    const frame = artStationFrame(track, NARA)
    addNaraStation(artSink(stationOpaque, frame), artSink(lights, frame), artSink(snow, frame))
    buildNaraEdge(edgeOpaque, lights, snow, track)

    let meshes = 0
    let triangles = 0
    const finish = (name: string, kind: ArtBatchKind, batch: GeometryBatch, castShadow: boolean) => {
      const geometry = batch.finish()
      if (!geometry) return
      const material = makeArtMaterial(kind)
      const mesh = tagGroup(new THREE.Mesh(geometry, material), `art023-nara-${name}`)
      // The new silhouettes are baked in world coordinates. An identity
      // matrix alone would hide changes to the herd from the world check.
      if (GFX.deer && name === 'edge-opaque') mesh.userData.seedTable = artSeedTable(geometry)
      mesh.castShadow = castShadow
      mesh.receiveShadow = kind === 'opaque' || kind === 'snow'
      if (kind === 'snow') {
        mesh.visible = false
        this.snowMeshes.push(mesh)
      }
      if (kind === 'light') this.lightMaterials.push(material)
      scene.add(mesh)
      meshes++
      triangles += artTrianglesOf(geometry)
    }

    finish('station-opaque', 'opaque', stationOpaque, true)
    finish('edge-opaque', 'opaque', edgeOpaque, false)
    finish('light', 'light', lights, false)
    finish('snow', 'snow', snow, false)

    this.report = {
      family: 'green',
      stations: ['nara'],
      meshes,
      triangles,
      designDrawsDay: meshes - this.snowMeshes.length,
      designDrawsWinter: meshes,
      textures: 0,
      lights: 0,
      legacyMeshesReplaced: 20,
    }
    enforceArt023Budget(
      this.report,
      import.meta.env.DEV,
      (message) => console.error(`[ArtPass023] PRESUPUESTO EXCEDIDO; producción continúa: ${message}`),
    )
    if (import.meta.env?.DEV) console.info(`[ArtPass023] ${JSON.stringify(this.report)}`)
  }

  setSeason(season: Season) {
    const winter = season === 'winter'
    for (const mesh of this.snowMeshes) mesh.visible = winter
  }

  update(nightFactor: number) {
    const glow = 0.12 + THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.82) * 0.9
    for (const material of this.lightMaterials) material.emissiveIntensity = glow
  }
}
