import * as THREE from 'three'
import { quietJourneyBackdrop } from './quietJourneyLayout'
import type { Track } from './Track'
import { groundHeightAt, mountainRoadPath } from './Track'
import { PAYPHONE, payphones } from './payphoneLayout'
import { makePayphone } from './Payphone'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { STATIONS, prevStationIndex, nextStationIndex, type ZoneTier } from '../data/stations'
import { DEFAULT_WORLD_SEED, WORLD_SEED, worldStream } from './Rng'
import { ShellClearance } from './stationShells'
import { FUSHIMI_TORII } from './landmarkLayout'
import { takoyakiNeon } from './takoyakiNeon'
import { makeStationSignTexture, makeStationSignPlaceholderTexture, type StationSignOptions, makePlatformTileTexture, makeTactilePavingTexture, makeWindowGridTexture, applyProgressiveWindows, LOOP_LINE_COLOR } from './signage'
import { registerPool, applySeasonToPool, type Season, type SeasonalPool } from './Seasons'
import { tagGroup } from './worldHash'
import { drawDistance } from './drawDistance'
import { SignUploadWindow, dwellFillOrder, signWanted, SignCatchUp, catchUpOrder, firstMissing } from './signResidency'
import { perfMark } from './PerfLog'
import { DRIVER_BOARD, LEGACY_FIXTURES, LEGACY_LAMP_ZS, NAME_BOARD, RETIRED_LEGACY_POOLS, STOPPED_EYE, VENDING, legacyPoolCounts, type StationKitPlanEntry } from './stationKitRecipe'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { junctionReserve } from './junctionLayout.ts'
import { GFX } from './gfxFlags'
import { canopyLighting, platformFixtures } from './platformFixtures'
import { FACADE_STOPS_UNIFORM, FACADE_STOP_COUNT, FACADE_TOKYO_UNIFORM, FACADE_TRACK_UNIFORM, makeFacadeMaterial, bakeFacadeAttributes, setFacadeSeason } from './facadeShader'
import { FABRIC, FABRIC_COAST, fabricCrossingT, tangentYaw, towerYaw, type FabricObstacle } from './cityFabricLayout.ts'
import { buildCityFabric, type CityFabric } from './cityFabric'
import { yoshinoRoofline } from './mountainWoods'
import { timeBuild } from './buildTimes.ts'
import { FAMILY_GLASS, FAMILY_MASKS, LANDMARK_PALETTES, NAGOYA_TOWER_SEED, TOKYO_FLOOR_H, districtPalette, familyAt, familyTrackPolyline, kanbanNightMultiplier, takesFamily, type FamilySite } from './facadeLayout.ts'
import type { FabricLot } from './cityFabricTypes'

/**
 * One shadow for several casters. A landmark built of separate meshes is a
 * separate draw each in the sun's pass whenever it stands inside the shadow
 * box: Nagoya's six towers alone took the platform camera there over the
 * agreed twenty, and Fushimi's gate and pines, seen from Dōtonbori, were
 * eight more. Their shadows merge into one invisible proxy (colour and depth
 * writes off, positions only) in the same group and the same local frame;
 * the meshes themselves stop casting. `?shadow=legacy` keeps each one casting.
 * The proxy is still one draw in the colour pass while it is in view (no
 * colour, no depth: next to free) — the measured tables already count it.
 */
const SHADOW_PROXY_MATERIAL = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
function castAsOne(group: THREE.Group, casters: readonly THREE.Mesh[]) {
  if (GFX.shadowLegacy || casters.length < 2) {
    for (const mesh of casters) mesh.castShadow = true
    return
  }
  const parts = casters.map((mesh) => {
    mesh.updateMatrix()
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry
    const part = new THREE.BufferGeometry()
    part.setAttribute('position', source.getAttribute('position').clone())
    part.applyMatrix4(mesh.matrix)
    if (source !== mesh.geometry) source.dispose()
    return part
  })
  const proxy = new THREE.Mesh(mergeGeometries(parts), SHADOW_PROXY_MATERIAL)
  for (const part of parts) part.dispose()
  proxy.name = 'shadow-proxy'
  proxy.castShadow = true
  group.add(proxy)
}

const THEME_GROUPS = ['business', 'downtown', 'shitamachi', 'green', 'youth', 'bay'] as const

/**
 * Structural skyline contrast by zone tier — density and height, not
 * lighting, so a quiet stretch reads as quiet at noon just as much as at
 * midnight. Shared with Scenery.ts (houses/vegetation/neon) for one
 * consistent rural → mid → urban gradient around the loop.
 */
export const TIER_PARAMS: Record<ZoneTier, { density: number; minH: number; maxH: number }> = {
  quiet: { density: 0.45, minH: 8, maxH: 22 },
  mid: { density: 1.0, minH: 14, maxH: 55 },
  urban: { density: 2.2, minH: 24, maxH: 130 },
}
const N = STATIONS.length

/** A district's old `buildingColor`, which the metric facade uses for its glass. */
function districtGlass(district: (typeof THEME_GROUPS)[number]): number {
  return STATIONS.find((st) => st.theme.district === district)?.theme.buildingColor ?? 0x445064
}

const PLATFORM_TOP = PLATFORM_GEOM.top
const COLUMN_HEIGHT = 5.0
const COLUMN_Y = PLATFORM_TOP + COLUMN_HEIGHT / 2
const COLUMN_TOP = PLATFORM_TOP + COLUMN_HEIGHT
const ROOF_THICK = 0.5
const ROOF_Y = COLUMN_TOP + ROOF_THICK / 2
// The board's place and size live with the StationKit recipe API, which has
// to hang a frame behind it; same numbers, one copy.
const SIGN_Y = NAME_BOARD.y
const SIGN_W = NAME_BOARD.width
const SIGN_H = NAME_BOARD.height
/** Bounding sphere of a station's two name boards and the gap between them, for the draw-distance pass. */
const SIGN_BOARD_RADIUS = Math.hypot(SIGN_W / 2, SIGN_H / 2) + 0.2
const FRAME_W = SIGN_W + 0.4
const FRAME_H = SIGN_H + 0.28
const ROD_Y = (SIGN_Y + FRAME_H / 2 + (COLUMN_TOP + 0.05)) / 2
const ROD_LEN = COLUMN_TOP + 0.05 - (SIGN_Y + FRAME_H / 2)
// The platform runs ALONGSIDE the track (long in Z, the direction of
// travel) and sits entirely to one side of it (offset in X) — like a real
// boarding platform — rather than straddling the rails. Which side depends
// on the station's `doorSide`, so the announced door side actually matches
// what's on screen.
const TRACK_CLEARANCE = PLATFORM_GEOM.inner
const PLATFORM_DEPTH = PLATFORM_GEOM.outer - PLATFORM_GEOM.inner
const PLATFORM_INNER = TRACK_CLEARANCE
const PLATFORM_OUTER = TRACK_CLEARANCE + PLATFORM_DEPTH
const PLATFORM_MID = (PLATFORM_INNER + PLATFORM_OUTER) / 2
const PLATFORM_LEN = PLATFORM_GEOM.len
const ROOF_INNER = PLATFORM_INNER - 2
const ROOF_OUTER = PLATFORM_OUTER + 1.5
const ROOF_MID = (ROOF_INNER + ROOF_OUTER) / 2
const ROOF_WIDTH = ROOF_OUTER - ROOF_INNER
const COLUMN_ZS = [-28, -14, 0, 14, 28]
const LAMP_ZS = LEGACY_LAMP_ZS

/**
 * Single platform footprint for procedural stations, authored 0.2.1 canopies
 * and both passenger LODs. Changing the slab must move all three.
 *
 * The numbers live in platformGeom.ts so a node test can read them without
 * importing the world. Every constant above derives from that object, so
 * this re-export and the slab that gets built cannot disagree.
 */
export { PLATFORM_GEOM }

interface ThemeGroup {
  instanced: THREE.InstancedMesh
  material: THREE.MeshStandardMaterial
}

interface SignEntry {
  index: number
  material: THREE.MeshStandardMaterial
  /** What to paint, kept so the board can be painted again after it was let go. */
  paint: StationSignOptions
  /** The real board while resident (signResidency.ts); null while it wears the shared stand-in. */
  texture: THREE.CanvasTexture | null
}

/** The part of the renderer the board uploads need — passed in, not imported, to keep City off the render loop. */
interface TextureUploader {
  initTexture(texture: THREE.Texture): void
}
/** The part of the train the upload window reads. */
interface DoorState {
  readonly state: string
}

/** The train's own first target (Train.targetStationIndex): the set painted at load, before anything has run. */
const FIRST_SIGN_TARGET = 1

/**
 * Procedural city dressing scattered along the track: generic buildings
 * (grouped by district "theme" so their window-glow can be animated in bulk),
 * platforms + signage at every station built from a shared library of
 * InstancedMesh props (one draw call per prop type regardless of station
 * count — see Marco's perf guardrail), and a handful of bespoke props at the
 * busiest landmark stations.
 */
export class City {
  private scene: THREE.Scene
  private track: Track
  private themeGroups = new Map<string, ThemeGroup>()
  private videoScreenMaterials: THREE.ShaderMaterial[] = []
  private nightGlowMaterials: THREE.MeshStandardMaterial[] = []
  private lampMaterials: THREE.MeshStandardMaterial[] = []
  private vendingMat!: THREE.MeshStandardMaterial
  private lanternMat!: THREE.MeshStandardMaterial
  private ledStripMat!: THREE.MeshStandardMaterial
  private signEntries: SignEntry[] = []
  /** The one stand-in all non-resident boards share (signResidency.ts). */
  private readonly signPlaceholder = makeStationSignPlaceholderTexture(GFX.showa)
  /** The target the resident set was last built around; −1 before the first. */
  private signTarget = -1
  private readonly signWindow = new SignUploadWindow()
  private readonly signFillOrder = dwellFillOrder()
  /** For the train that never dwells: one missing board at a time while it moves (signResidency.ts). */
  private readonly signCatchUp = new SignCatchUp()
  private readonly signCatchUpOrder = catchUpOrder()
  private signUploader: TextureUploader | null = null
  private signDoors: DoorState | null = null
  private signWatch: { watch(tex: THREE.Texture | null | undefined): void; forget(tex: THREE.Texture | null | undefined): void } | null = null

  /**
   * Hands the station name boards to the performance log's upload watch.
   * Each is a 1024×384 canvas; since PRE-5 only the five around the target are
   * real at any time, and each new one is announced to the watch as it is
   * painted (and forgotten as it is let go), so `texUploads` still counts
   * every board that reaches the GPU — which must now happen only standing.
   *
   * Fills a caller-owned set rather than returning an array: this used to be a
   * getter that mapped all thirty entries into a fresh array on every recorded
   * frame, which is garbage for the one instrument that must never be the
   * reason a frame is slow. Now it is called once.
   */
  collectSignTextures(into: { watch(tex: THREE.Texture | null | undefined): void; forget(tex: THREE.Texture | null | undefined): void }) {
    this.signWatch = into
    for (const entry of this.signEntries) into.watch(entry.texture)
  }

  /**
   * The doors just opened: from 1.25 s on, and only while they stay open, the
   * boards the next stretch needs are uploaded, one per 0.3 s (signResidency.ts).
   */
  armSignUploads(uploader: TextureUploader, doors: DoorState) {
    this.signUploader = uploader
    this.signDoors = doors
    this.signWindow.arm(this.time)
  }

  /**
   * Who uploads a board the moment it is painted. Given once, at start: the
   * catch-up of a train that never stops needs it before any door has opened.
   */
  useSignUploader(uploader: TextureUploader) {
    this.signUploader = uploader
  }
  private time = 0
  /** Platform canopy colors, snow-capped in winter alongside the house roofs. */
  private canopyPools: SeasonalPool[] = []
  /** The city's own draw sequence — see Rng.ts. Vegetation cannot move a tower. */
  private rngCity = worldStream('city')
  /** 0.2.1 composition overrides must not reshuffle the rest of `city`. */
  private rngArt021Backdrop = worldStream('art021-backdrop')

  /** Which stations wear a StationKit shell (StationKit.stationKitPlan), by ring index; null = the 0.2.3 platform. */
  private readonly kitPlan: readonly (StationKitPlanEntry | null)[]
  /** Legacy pool → instances it no longer holds because a kit shell replaced them (empty with no shells). */
  readonly retiredLegacy: Record<string, number> = {}

  /** What the station shells occupy (stationShells.ts): no city block or landmark prop is planted inside it. */
  private readonly shells: ShellClearance
  /** Blocks rolled and not built because a shell stands there, by semantic group (dev report). */
  readonly shellRefusals: Record<string, number> = {}
  /** Tower lots reserved for the fabric, including those subsequently cleared for the junction. */
  readonly towerFootprints: FabricObstacle[] = []
  /** Dev only (D4-3 audit): every tower built, with its station, flank, district and height. */
  private readonly towerFamilyLog: { station: number; side: number; district: string; x: number; z: number; h: number }[] = []
  /** Where the finish families are dealt (D4-3): the line, Tokyo's station, and each district's masks. */
  private readonly familySites = new Map<string, FamilySite>()
  /** The urban fabric (cityFabric.ts); null under `?fabric=off`. */
  readonly fabric: CityFabric | null

  constructor(scene: THREE.Scene, track: Track, kitPlan: readonly (StationKitPlanEntry | null)[] = [], shells: ShellClearance = ShellClearance.none) {
    this.scene = scene
    this.track = track
    this.kitPlan = kitPlan
    this.shells = shells
    this.fillFacadeSite()
    this.buildBuildings()
    this.buildPlatforms()
    // The urban fabric (D2-2) after the platforms: it keeps clear of the
    // towers just built AND of the landmark props buildPlatforms planted.
    // Own stream, so where it runs moves no other die; null under ?fabric=off.
    // Timed for the PerfLog header (buildTimes.ts), in every build.
    this.fabric = timeBuild('fabric', () =>
      buildCityFabric({
        scene,
        track,
        shells,
        districtMaterial: (district) => this.themeGroups.get(district)?.material,
        towers: this.towerFootprints,
        crossingT: fabricCrossingT(track),
        coast: FABRIC_COAST,
      }),
    )
    // The boards around the train's first stop, so the start screen does not
    // open on stand-ins. If the game starts elsewhere the first update moves
    // the set like any teleport.
    this.retargetSigns(FIRST_SIGN_TARGET)
    if (import.meta.env.DEV && GFX.facadeFamilies && !GFX.facadeLegacy) this.auditFamilies()
  }

  /**
   * The shared facade uniforms D4-3 reads in the vertex stage, filled once
   * before anything compiles (nothing per frame): the track polyline the
   * families measure «near the line» on, Tokyo's station, and per station
   * the stopped driver's eye and the line's direction there (the 駅名標
   * wedge; |direction| 2 when the board is on the driver's right).
   */
  private fillFacadeSite() {
    const poly = familyTrackPolyline(this.track)
    FACADE_TRACK_UNIFORM.value.forEach((v, i) => v.set(poly[4 * i], poly[4 * i + 1], poly[4 * i + 2], poly[4 * i + 3]))
    if (N > FACADE_STOP_COUNT) throw new Error(`City: ${N} estaciones y el sombreador de fachada guarda ${FACADE_STOP_COUNT}`)
    const p = new THREE.Vector3()
    const tg = new THREE.Vector3()
    for (let s = 0; s < N; s++) {
      const t = this.track.markerFor(s).tFraction
      this.track.pointAt(t, p)
      this.track.tangentAt(t, tg)
      tg.y = 0
      tg.normalize()
      if (s === 0) FACADE_TOKYO_UNIFORM.value.set(p.x, p.z)
      const k = STATIONS[s].doorSide === 'left' ? 1 : 2
      FACADE_STOPS_UNIFORM.value[s].set(p.x + tg.x * STOPPED_EYE.z, p.z + tg.z * STOPPED_EYE.z, tg.x * k, tg.z * k)
    }
    const tokyo = { x: FACADE_TOKYO_UNIFORM.value.x, z: FACADE_TOKYO_UNIFORM.value.y }
    for (const d of THEME_GROUPS) {
      const tier = STATIONS.find((st) => st.theme.district === d)?.theme.tier ?? 'mid'
      this.familySites.set(d, { ...FAMILY_MASKS[tier], track: poly, tokyo })
    }
  }

  /**
   * Dev, once (D4-3): the finish families on the plan the game BUILT, against
   * the acta's anti-pattern rules — at most two adjacent towers of one family
   * per station and flank, no fabric row with one family six lots running.
   * The towers are only here (City deals them); the fabric rule is also held
   * by test/facadeLayout.test.ts on the node plan. Written to
   * `data-facade-families`; a breach warns, it does not stop the game.
   */
  private auditFamilies() {
    const runOf = (fams: number[]) => {
      let max = 0
      let cur = 0
      let prev = -1
      for (const f of fams) {
        cur = f >= 0 && f === prev ? cur + 1 : f >= 0 ? 1 : 0
        prev = f
        max = Math.max(max, cur)
      }
      return max
    }
    let towerRun = 0
    const counts = [0, 0, 0, 0, 0]
    for (let s = 0; s < N; s++) {
      for (const side of [-1, 1]) {
        const fams = this.towerFamilyLog
          .filter((t) => t.station === s && t.side === side)
          .map((t) => (takesFamily(t.h) ? familyAt(t.x, t.z, this.familySites.get(t.district)!) : -1))
        for (const f of fams) if (f >= 0) counts[f]++
        towerRun = Math.max(towerRun, runOf(fams))
      }
    }
    const rows = new Map<string, FabricLot[]>()
    for (const lot of this.fabric?.plan.lots ?? []) {
      const key = `${lot.side}:${lot.row}`
      let list = rows.get(key)
      if (!list) rows.set(key, (list = []))
      list.push(lot)
    }
    let fabricRun = 0
    for (const list of rows.values()) {
      list.sort((a, b) => a.t - b.t)
      fabricRun = Math.max(fabricRun, runOf(list.map((l) => (takesFamily(l.height + FABRIC.sink) && this.familySites.has(l.district) ? familyAt(l.x, l.z, this.familySites.get(l.district)!) : -1))))
    }
    const report = { towers: this.towerFamilyLog.length, towerRun, fabricRun, counts, ok: towerRun <= 2 && fabricRun <= 5 }
    if (typeof document !== 'undefined') document.documentElement.dataset.facadeFamilies = JSON.stringify(report)
    // Like the budget reports: in dev a breach stops the build (it is a plan
    // the default world deals the same every time, so it cannot pass by luck).
    // Another seed deals another plan, and nobody tuned the rule for it: there
    // a breach is a warning — `?seed=otra` did not load in dev at all
    // (verification, 2026-12-03). Production never runs this audit.
    if (!report.ok) {
      const message = `City: las familias de acabado rompen la regla anti-patrón ${JSON.stringify(report)}`
      if (WORLD_SEED === DEFAULT_WORLD_SEED) throw new Error(message)
      console.warn(message)
    }
  }

  private buildBuildings() {
    // 200 → 270 with LOOP_SCALE 4: same relative density over the 33% longer
    // loop, instead of silently thinning against the cap.
    const perTheme = 270
    const dummy = new THREE.Object3D()

    // 0.2.3's window grids, kept only for `?facade=legacy` and not even
    // painted otherwise: six of the seven 256² canvases the metric shader
    // replaces (the seventh is the skyline's, in Scenery). Each district had
    // its own rhythm — dense cool grids for business/bay, warm small windows
    // in shitamachi, coloured light in youth/downtown — which lives on as the
    // lit colours and chances of FACADE_PALETTES.
    const windowStyles: Record<(typeof THEME_GROUPS)[number], ReturnType<typeof makeWindowGridTexture>> | null = GFX.facadeLegacy ? {
      business: makeWindowGridTexture(12, 20, { glass: '#6d7c92', facade: '#9aa4b2', litChance: 0.42, litColors: ['#eef3ff', '#dce8ff', '#fff6da'] }),
      downtown: makeWindowGridTexture(9, 15, { glass: '#707684', facade: '#a09aa8', litChance: 0.5, litColors: ['#fff6da', '#ffe9b0', '#ffd2f0', '#c8f4ff'] }),
      shitamachi: makeWindowGridTexture(6, 10, { glass: '#7a6f60', facade: '#a89c8c', litChance: 0.55, litColors: ['#ffdf9e', '#ffe9b0', '#fff6da'] }),
      green: makeWindowGridTexture(6, 9, { glass: '#6f7c6c', facade: '#9aa694', litChance: 0.4, litColors: ['#ffe9b0', '#fff6da'] }),
      youth: makeWindowGridTexture(8, 13, { glass: '#7a7090', facade: '#a49cb4', litChance: 0.52, litColors: ['#fff6da', '#ffb8e2', '#a5e8ff', '#ffe9b0'] }),
      bay: makeWindowGridTexture(11, 18, { glass: '#6c7e8e', facade: '#98a8b6', litChance: 0.4, litColors: ['#e2f0ff', '#fff6da', '#d0e6ff'] }),
    } : null

    for (const theme of THEME_GROUPS) {
      const geo = new THREE.BoxGeometry(1, 1, 1)
      let material: THREE.MeshStandardMaterial
      if (windowStyles) {
        const windowTex = windowStyles[theme]
        material = new THREE.MeshStandardMaterial({
          color: 0x555555,
          map: windowTex.map,
          roughness: 0.85,
          metalness: 0.05,
          emissive: 0xffffff,
          emissiveMap: windowTex.emissiveMap,
          emissiveIntensity: 1.25,
        })
        applyProgressiveWindows(material)
      } else {
        // The metric facade (facadeShader.ts). The district's old
        // buildingColor is the colour of its glass now; the wall is a wall.
        // D4-3: the towers and the tall fabric blocks of every district take
        // a finish family, and the loud districts' signs outshine the windows
        // after dark — both only while `?facadefam` is on.
        material = makeFacadeMaterial({
          palette: districtPalette(theme, GFX.facadeFamilies),
          glass: districtGlass(theme),
          families: true,
          kanbanNight: kanbanNightMultiplier(theme, GFX.facadeFamilies),
          familyMask: [this.familySites.get(theme)!.far, this.familySites.get(theme)!.near],
        })
      }
      const instanced = new THREE.InstancedMesh(geo, material, perTheme)
      instanced.castShadow = true
      instanced.receiveShadow = true
      instanced.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(perTheme * 3), 3)
      // Per THEME: the themes share a box geometry and differ by texture, so
      // one blanket name would let a building drift between themes unseen.
      this.scene.add(tagGroup(instanced, `city-buildings-${theme}`))
      this.themeGroups.set(theme, { instanced, material })
    }

    const counters = new Map<string, number>(THEME_GROUPS.map((t) => [t, 0]))
    const trackLen = this.track.getLength()
    const tintColor = new THREE.Color()
    // Background buildings randomize per load — without this check, sooner or
    // later one squats on the mountain road's asphalt.
    const road = mountainRoadPath(this.track)
    const reserved = junctionReserve(this.track)
    const roofline = GFX.mountainstops && GFX.stationKit ? yoshinoRoofline(this.track) : null
    const blocksRoad = (x: number, z: number, halfSize: number) => {
      const r = 6 + halfSize
      const r2 = r * r
      for (const s of road) {
        const dx = s.x - x
        const dz = s.z - z
        if (dx * dx + dz * dz < r2) return true
      }
      return false
    }

    for (let s = 0; s < N; s++) {
      const station = STATIONS[s]
      const nextStation = STATIONS[(s + 1) % N]
      // The theme palette doubles as each district's identity, but raw it
      // multiplies down to near-black against the facade texture — lift it
      // so daylight shows actual color instead of silhouettes.
      if (GFX.facadeLegacy) {
        this.themeGroups.get(station.theme.district)!.material.color
          .setHex(station.theme.buildingColor)
          .multiplyScalar(1.75)
      }

      const zone = TIER_PARAMS[station.theme.tier]
      const markerA = this.track.markerFor(s).tFraction
      const markerB = this.track.markerFor((s + 1) % N).tFraction
      const span = ((markerB - markerA + 1) % 1) || 0.02
      const buildingsHere = Math.max(2, Math.round((span * trackLen) / 55 * zone.density))

      for (let b = 0; b < buildingsHere; b++) {
        const localT = (b + 0.5) / buildingsHere
        const t = markerA + span * localT
        // The authored 0.2.1 slice hands the skyline over from Susukino's
        // urban blocks to Nishiki's low shitamachi before the station comes
        // into view. Previously every gap inherited its departure station,
        // so 130 m towers stood almost on Nishiki's platform and erased the
        // market silhouette. Keep this hand-off explicit until the same
        // authored near/far composition is rolled around the whole loop.
        const visualStation = s === 2 && localT >= 0.46 ? nextStation : station
        const visualZone = TIER_PARAMS[visualStation.theme.tier]
        const group = this.themeGroups.get(visualStation.theme.district)!
        const point = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        const side = b % 2 === 0 ? 1 : -1
        // Bay-district blocks stay closer to the line on the SEAWARD side:
        // past ~80 that way is beach and water now (Scenery.buildCoast), and
        // a tower standing in the surf would be the first thing every eye
        // found. Seaward = the side pointing away from the loop's center.
        const seaward = station.theme.district === 'bay' && (normal.x * point.x + normal.z * point.z) * side > 0
        let offset = seaward ? 30 + this.rngCity() * 40 : 34 + this.rngCity() * 70
        // In the vertical slice generic boxes are backdrop, not the front
        // row. The authored facades own the first 30 m; moving legacy towers
        // back costs no draw calls and restores readable layers/depth.
        if (s === 1 || s === 2) offset = Math.max(offset, 54 + this.rngArt021Backdrop() * 42)
        // Over the Shibuya trench the ground plane has a HOLE out to ±26
        // measured from the CHORD, and the track bows 16.61 units off that
        // chord: a corner reaching 15.6 needs offset − 16.61 − 15.6 > 26,
        // so the front row steps back to 59 there.
        if (this.track.trenchDepthAt(t) > 0.25) offset = Math.max(offset, 59)
        // Height comes from the ZONE first (this is the structural contrast
        // that reads at any hour), with landmark stations getting an extra
        // flourish within their own tier's range rather than overriding it.
        const heightSpan = visualZone.maxH - visualZone.minH
        const rolled = visualZone.minH + this.rngCity() * heightSpan * (visualStation.landmark ? 1.25 : 1)
        const height = roofline ? roofline(t, rolled) : rolled
        const width = 10 + this.rngCity() * 12
        const depth = 10 + this.rngCity() * 12

        const pos = point.clone().add(normal.clone().multiplyScalar(side * offset))
        // Half-DIAGONAL, not half-side: buildings get a random yaw below, so a
        // rotated corner reaches hypot(w,d)/2 — max(w,d)/2 let corners clip
        // the asphalt on rare seeds.
        const radius = Math.hypot(width, depth) / 2
        if (blocksRoad(pos.x, pos.z, radius)) continue
        // Stand on the local ground: pinning the base to y=0 left buildings
        // half-swallowed by the hill (and floating a hair over the plain).
        dummy.position.set(pos.x, groundHeightAt(point.y, side * offset) + height / 2, pos.z)
        dummy.scale.set(width, height, depth)
        // The same die as ever (cityFabricLayout.ts): on the grid by default, free under `?towergrid=legacy`.
        dummy.rotation.y = towerYaw(tangentYaw(tangent.x, tangent.z), this.rngCity(), GFX.towerGrid)
        dummy.updateMatrix()

        const globalIdx = counters.get(visualStation.theme.district)!
        // A block that would reach a station shell (stationShells.ts) is not
        // built: half-diagonal, as for the road, since the yaw is random. Its
        // shade die is still rolled exactly when the slot would have rolled
        // it, so every block after it is the block it was.
        if (this.shells.propBlocked(pos.x, pos.z, radius)) {
          if (globalIdx < perTheme) this.rngCity()
          const group = `city-buildings-${visualStation.theme.district}`
          this.shellRefusals[group] = (this.shellRefusals[group] ?? 0) + 1
          continue
        }
        if (globalIdx < perTheme) {
          // Keep the shade die even where the high roof would interrupt the grove.
          const shade = 0.85 + this.rngCity() * 0.3
          if (GFX.quietJourney && quietJourneyBackdrop(this.track, t, offset, radius)) continue
          // Keep the original shade draw and footprint, so the rest of the city is dealt the same lots.
          this.towerFootprints.push({ x: pos.x, z: pos.z, w: width, d: depth, yaw: dummy.rotation.y })
          const base = dummy.position.y - height / 2
          if (reserved(pos.x, pos.z, radius, base, base + height)) continue
          group.instanced.setMatrixAt(globalIdx, dummy.matrix)
          if (import.meta.env.DEV) this.towerFamilyLog.push({ station: s, side, district: visualStation.theme.district, x: pos.x, z: pos.z, h: height })
          tintColor.setHex(0xffffff).multiplyScalar(shade)
          group.instanced.setColorAt(globalIdx, tintColor)
          counters.set(visualStation.theme.district, globalIdx + 1)
        } else if (import.meta.env.DEV) {
          console.warn(`City: hit perTheme=${perTheme} cap for district "${visualStation.theme.district}" — some background buildings were skipped.`)
        }
      }
    }
    for (const theme of THEME_GROUPS) {
      const group = this.themeGroups.get(theme)!
      group.instanced.instanceMatrix.needsUpdate = true
      if (group.instanced.instanceColor) group.instanced.instanceColor.needsUpdate = true
      group.instanced.count = counters.get(theme) || 0
    }
  }

  private buildPlatforms() {
    const dummy = new THREE.Object3D()

    // ——— StationKit (RC2): the sixteen pools a kit shell replaces ———
    // Each is built for exactly the stations still on the 0.2.3 platform
    // (legacyPoolCounts, pure and tested), and NOT built at all once no
    // station needs it: when the last family lands there is no draw, no
    // zero-count InstancedMesh in the graph and nothing for the warm-up.
    // With no shell anywhere every count is the 0.2.3 one, so the world is
    // unchanged. A pool's geometry is only made when the pool is.
    const legacyCounts = legacyPoolCounts(this.kitPlan)
    const legacyPool = (name: string, geometry: () => THREE.BufferGeometry, material: THREE.Material, tinted = false) => {
      const count = legacyCounts[name]
      if (!count) return null
      const mesh = new THREE.InstancedMesh(geometry(), material, count)
      if (tinted) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
      return mesh
    }

    // Station furniture splits into two looks via per-instance tints on
    // white-based materials: RUSTIC (shitamachi/green — wooden columns,
    // warm stone, tiled-brown canopies, timber benches) for the quieter
    // stretches, MODERN (steel, cool navy canopies) for the big-city ones.
    const platformMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: makePlatformTileTexture() })
    ;(platformMat.map as THREE.Texture).repeat.set(3, 22)
    // Cheap sharpness at grazing angles — the platform floor is always seen nearly edge-on from the cab.
    ;(platformMat.map as THREE.Texture).anisotropy = 8
    // 1.8 deep, not 1.2: the slab used to END at rail height while the
    // trackside wear band sits 0.42 lower — a ribbon of daylight under every
    // platform, visible at the ends and along the outer face (grounding
    // audit, 2026-07-30). The extra 0.6 is foundation, buried past the band.
    const platformSlab = new THREE.InstancedMesh(new THREE.BoxGeometry(PLATFORM_DEPTH, 1.8, PLATFORM_LEN), platformMat, N)
    platformSlab.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3)
    platformSlab.receiveShadow = true

    const safetyMat = new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0xffcc00, emissiveIntensity: 0, roughness: 0.6 })
    const safetyStrip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.08, PLATFORM_LEN - 2), safetyMat, N)

    const tactileMat = new THREE.MeshStandardMaterial({ map: makeTactilePavingTexture(), roughness: 0.85 })
    const tactileStrip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.06, PLATFORM_LEN - 2), tactileMat, N)

    const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.25 })
    const roof = legacyPool('platform-roof', () => new THREE.BoxGeometry(ROOF_WIDTH, ROOF_THICK, PLATFORM_LEN + 2), roofMat, true)
    if (roof) roof.castShadow = true

    const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.3 })
    const fascia = legacyPool('platform-fascia', () => new THREE.BoxGeometry(0.15, 0.5, PLATFORM_LEN + 2), fasciaMat, true)

    const columnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.35, roughness: 0.55 })
    const columns = legacyPool('platform-columns', () => new THREE.BoxGeometry(0.42, COLUMN_HEIGHT, 0.42), columnMat, true)
    if (columns) columns.castShadow = true
    const columnBandMat = new THREE.MeshStandardMaterial({ color: 0xffcc00, roughness: 0.6 })
    const columnBands = legacyPool('platform-column-bands', () => new THREE.BoxGeometry(0.46, 0.35, 0.46), columnBandMat)
    const strutMat = new THREE.MeshStandardMaterial({ color: 0x333844, metalness: 0.4, roughness: 0.5 })
    const struts = legacyPool('platform-struts', () => new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), strutMat)

    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xfff2c0, emissiveIntensity: 0 })
    const lampBody = new THREE.InstancedMesh(new THREE.SphereGeometry(0.25, 8, 8), lampMat, N * LAMP_ZS.length)
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.5, roughness: 0.4 })
    const lampHousing = legacyPool('platform-lamp-housings', () => new THREE.ConeGeometry(0.4, 0.35, 10, 1, true), housingMat)

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x505860, metalness: 0.7, roughness: 0.3 })
    const signFrame = legacyPool('platform-sign-frames', () => new THREE.BoxGeometry(0.15, FRAME_H, FRAME_W), frameMat)
    const rodMat = new THREE.MeshStandardMaterial({ color: 0xc9c9c9, metalness: 0.6, roughness: 0.4 })
    const signRods = legacyPool('platform-sign-rods', () => new THREE.CylinderGeometry(0.035, 0.035, Math.max(ROD_LEN, 0.15), 6), rodMat)

    const benchMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
    const bench = legacyPool('platform-benches', () => new THREE.BoxGeometry(0.7, 0.9, 2.4), benchMat, true)
    const { sign, box, lantern, map: fixtureMap } = platformFixtures(VENDING.size, LOOP_LINE_COLOR, GFX.showa)
    const vendingMat = new THREE.MeshStandardMaterial(GFX.showa
      ? { map: fixtureMap, emissiveMap: fixtureMap, emissive: 0xfff1d3, emissiveIntensity: 0.15, roughness: 0.48, metalness: 0.15 }
      : { color: 0xd7dde3, emissive: 0x6fb8ff, emissiveIntensity: 0.15, roughness: 0.4, metalness: 0.2 })
    const vending = new THREE.InstancedMesh(box, vendingMat, N)
    this.vendingMat = vendingMat
    const clockPoleMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.5, roughness: 0.4 })
    const clockPole = legacyPool('platform-clock-poles', () => new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), clockPoleMat)
    const clockFaceMat = new THREE.MeshStandardMaterial({ color: 0xf5f3ec, emissive: 0x111111, roughness: 0.5 })
    const clockFace = legacyPool('platform-clock-faces', () => new THREE.CylinderGeometry(0.4, 0.4, 0.06, 20), clockFaceMat)
    const mapBoardMat = new THREE.MeshStandardMaterial({ color: 0xeceadf, roughness: 0.7 })
    // Floor-standing wayfinding totem: the old 1.1-tall board hovered 0.85
    // over the slab with no leg under it (grounding audit, 2026-07-30).
    const mapBoard = legacyPool('platform-map-boards', () => new THREE.BoxGeometry(0.08, 2.3, 1.6), mapBoardMat)

    // ——— Per-style character props ———
    // Rustic: a gabled ridge riding the flat canopy (so roofs stop being
    // slabs) + paper-lantern posts with a warm night glow.
    const rusticCount = STATIONS.filter((s) => s.theme.tier === 'quiet').length
    const ridgeGeo = () => {
      const g = new THREE.BufferGeometry()
      const hw = ROOF_WIDTH / 2 + 0.3
      const ridgeH = 1.7
      const L = (PLATFORM_LEN + 2) / 2
      const verts = new Float32Array([
        -hw, 0, L, hw, 0, L, 0, ridgeH, L,
        hw, 0, -L, -hw, 0, -L, 0, ridgeH, -L,
        -hw, 0, L, 0, ridgeH, L, 0, ridgeH, -L, -hw, 0, L, 0, ridgeH, -L, -hw, 0, -L,
        hw, 0, L, hw, 0, -L, 0, ridgeH, -L, hw, 0, L, 0, ridgeH, -L, 0, ridgeH, L,
      ])
      g.setAttribute('position', new THREE.BufferAttribute(verts, 3))
      g.computeVertexNormals()
      return g
    }
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.85 })
    const ridges = legacyPool('platform-ridges', ridgeGeo, ridgeMat)
    if (ridges) ridges.castShadow = true
    const lanternPostMat = new THREE.MeshStandardMaterial({ color: 0x3d2f24, roughness: 0.8 })
    const lanternPosts = legacyPool('platform-lantern-posts', () => new THREE.CylinderGeometry(0.05, 0.06, 2.1, 6), lanternPostMat)
    const paper = GFX.showa ? fixtureMap : null
    this.lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff1d8, map: paper, emissiveMap: paper, emissive: 0xffb64a, emissiveIntensity: 0, roughness: 0.6,
    })
    const lanterns = new THREE.InstancedMesh(lantern, this.lanternMat, rusticCount * 2)

    // Busy platforms: frosted glass by the boarding edge and fluorescent
    // fixtures under the canopy lip. Keep the existing pool and anchors.
    const modernCount = N - rusticCount
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe2ee, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.38, depthWrite: false })
    const windbreaks = legacyPool('platform-windbreaks', () => new THREE.BoxGeometry(0.08, 1.5, 7), glassMat)
    const lighting = canopyLighting(GFX.showa)
    this.ledStripMat = lighting.material
    const ledStrips = new THREE.InstancedMesh(lighting.geometry, this.ledStripMat, modernCount)

    // Every station: cross-beams tying the canopy to its columns, and small
    // hanging wayfinding boards under the canopy — the roof stops being an
    // empty slab overhead.
    const beamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.6 })
    const beams = legacyPool('platform-beams', () => new THREE.BoxGeometry(ROOF_WIDTH - 1.2, 0.14, 0.2), beamMat, true)
    // Front/back instance pairs (not DoubleSide) so のりば never mirrors.
    const hangSignMat = new THREE.MeshStandardMaterial({ map: fixtureMap, emissive: 0xffffff, emissiveMap: fixtureMap, emissiveIntensity: 0.08, roughness: 0.7 })
    const hangSigns = new THREE.InstancedMesh(sign, hangSignMat, N * 4)

    // Each pool carries the name its instances answer to in the semantic
    // fingerprint. Sector pools split off these keep the SAME name — that is
    // what lets the ring be partitioned without the world's hash moving.
    const instancedPools: [THREE.InstancedMesh | null, string][] = [
      [platformSlab, 'platform-slab'],
      [safetyStrip, 'platform-safety-strip'],
      [tactileStrip, 'platform-tactile-strip'],
      [roof, 'platform-roof'],
      [fascia, 'platform-fascia'],
      [columns, 'platform-columns'],
      [columnBands, 'platform-column-bands'],
      [struts, 'platform-struts'],
      [lampBody, 'platform-lamp-bodies'],
      [lampHousing, 'platform-lamp-housings'],
      [signFrame, 'platform-sign-frames'],
      [signRods, 'platform-sign-rods'],
      [bench, 'platform-benches'],
      [vending, 'platform-vending'],
      [clockPole, 'platform-clock-poles'],
      [clockFace, 'platform-clock-faces'],
      [mapBoard, 'platform-map-boards'],
      [ridges, 'platform-ridges'],
      [lanternPosts, 'platform-lantern-posts'],
      [lanterns, 'platform-lanterns'],
      [windbreaks, 'platform-windbreaks'],
      [ledStrips, 'platform-led-strips'],
      [beams, 'platform-beams'],
      [hangSigns, 'platform-hanging-signs'],
    ]
    let rusticIdx = 0
    let modernIdx = 0

    // A station whose family has a recipe (or an authored station with its
    // substrate) gets its canopy, columns, braces, benches, clock, map board,
    // sign frame… from the kit, so these pools simply do not place an
    // instance there. Instances are written with a running counter per pool,
    // never at `s * k + i`: a skipped station leaves no gap and no identity
    // matrix (a degenerate instance at the world origin would still be drawn
    // and fingerprinted). With no shell anywhere the counter walks the exact
    // legacy indices, so the world is unchanged. The other eight pools carry
    // live wiring (City.update's emissives, the night halos that read lamp and
    // lantern positions back, the のりば boards) and are NEVER retired; a
    // shell only says where its lamps, boards, LED strip and lanterns hang
    // (FixtureAnchors).
    const retiredByName: Record<string, THREE.InstancedMesh | null> = {
      'platform-roof': roof, 'platform-fascia': fascia, 'platform-columns': columns,
      'platform-column-bands': columnBands, 'platform-struts': struts, 'platform-lamp-housings': lampHousing,
      'platform-sign-frames': signFrame, 'platform-sign-rods': signRods, 'platform-benches': bench,
      'platform-clock-poles': clockPole, 'platform-clock-faces': clockFace, 'platform-map-boards': mapBoard,
      'platform-ridges': ridges, 'platform-lantern-posts': lanternPosts, 'platform-windbreaks': windbreaks,
      'platform-beams': beams,
    }
    const retiredPools = new Map<THREE.InstancedMesh, number>()
    for (const mesh of Object.values(retiredByName)) if (mesh) retiredPools.set(mesh, 0)
    /** Next free slot of a retired pool, or −1 when this station's shell replaces it. */
    const slot = (mesh: THREE.InstancedMesh | null, shell: boolean) => {
      if (shell || !mesh) return -1
      const i = retiredPools.get(mesh)!
      retiredPools.set(mesh, i + 1)
      return i
    }

    const put = (mesh: THREE.InstancedMesh | null, index: number, group: THREE.Group, local: THREE.Vector3, yRot = 0, xRot = 0, zRot = 0) => {
      if (index < 0 || !mesh) return
      dummy.position.copy(local).applyMatrix4(group.matrixWorld)
      dummy.quaternion.copy(group.quaternion)
      if (yRot) dummy.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yRot))
      if (xRot) dummy.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), xRot))
      if (zRot) dummy.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), zRot))
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    }

    // Two furniture palettes; every tinted pool reads its station's style here.
    const STYLE = {
      rustic: { slab: 0xcbb896, roof: 0x5a4332, fascia: 0x3d2f24, column: 0x7a5b3a, bench: 0x8a6a42 },
      modern: { slab: 0xb9b3a4, roof: 0x2b3040, fascia: 0x1c2028, column: 0x4c5a4a, bench: 0x2f6b46 },
    }
    const phoneStops = new Set(GFX.showa && GFX.stationKit ? payphones().map(p => p.index) : [])
    const phone = phoneStops.size ? makePayphone() : null
    const tint = new THREE.Color()

    for (let s = 0; s < N; s++) {
      const station = STATIONS[s]
      const marker = this.track.markerFor(s)
      const point = this.track.pointAt(marker.tFraction)
      const tangent = this.track.tangentAt(marker.tFraction)

      const style = station.theme.tier === 'quiet' ? STYLE.rustic : STYLE.modern
      const shell = this.kitPlan[s] != null
      const anchors = this.kitPlan[s]?.anchors ?? LEGACY_FIXTURES
      platformSlab.setColorAt(s, tint.setHex(style.slab))
      const roofIdx = slot(roof, shell)
      const fasciaIdx = slot(fascia, shell)
      const benchIdx = slot(bench, shell)
      if (!shell) {
        // A legacy station exists, so these pools were built (legacyPoolCounts).
        roof!.setColorAt(roofIdx, tint.setHex(style.roof))
        fascia!.setColorAt(fasciaIdx, tint.setHex(style.fascia))
        bench!.setColorAt(benchIdx, tint.setHex(style.bench))
      }

      const group = new THREE.Group()
      group.position.copy(point)
      group.lookAt(point.clone().add(tangent))
      group.updateMatrixWorld(true)
      // Everything hung off this anchor — the station name boards and the
      // landmark props (torii, towers, the Dōtonbori screen) — inherits the
      // name, which is what "one group per system" means here: they are all
      // the per-station dressing, and a sector split moves them wholesale.
      this.scene.add(tagGroup(group, 'station-landmarks'))

      // The group's local +X axis points to the driver's LEFT (lookAt builds
      // X = up × forward), so 'left' means +X here. Getting this sign wrong
      // put every platform opposite the announced door side.
      const side = station.doorSide === 'left' ? 1 : -1
      const sx = (x: number) => side * x
      const faceTrackYRot = -side * (Math.PI / 2)

      put(platformSlab, s, group, new THREE.Vector3(sx(PLATFORM_MID), PLATFORM_TOP - 0.9, 0))
      put(safetyStrip, s, group, new THREE.Vector3(sx(PLATFORM_INNER + 0.3), 1.24, 0))
      put(tactileStrip, s, group, new THREE.Vector3(sx(PLATFORM_INNER + 0.9), 1.23, 0))
      put(roof, roofIdx, group, new THREE.Vector3(sx(ROOF_MID), ROOF_Y, 0))
      put(fascia, fasciaIdx, group, new THREE.Vector3(sx(ROOF_INNER + 0.1), COLUMN_TOP - 0.15, 0))

      COLUMN_ZS.forEach((cz) => {
        const columnIdx = slot(columns, shell)
        const beamIdx = slot(beams, shell)
        if (!shell) {
          columns!.setColorAt(columnIdx, tint.setHex(style.column))
          beams!.setColorAt(beamIdx, tint.setHex(style.column).multiplyScalar(0.82))
        }
        put(columns, columnIdx, group, new THREE.Vector3(sx(PLATFORM_OUTER - 0.6), COLUMN_Y, cz))
        put(columnBands, slot(columnBands, shell), group, new THREE.Vector3(sx(PLATFORM_OUTER - 0.6), PLATFORM_TOP + 0.6, cz))
        put(struts, slot(struts, shell), group, new THREE.Vector3(sx(PLATFORM_OUTER - 1.5), COLUMN_TOP - 0.05, cz), 0, 0, -side * Math.PI * 0.18)
        put(beams, beamIdx, group, new THREE.Vector3(sx(ROOF_MID), COLUMN_TOP - 0.12, cz))
      })
      // Hanging boards under the canopy near each platform end, readable both ways.
      anchors.hangingSigns.forEach(([hx, hy, hz], i) => {
        for (const flip of [0, 1]) {
          const idx = s * 4 + i * 2 + flip
          put(hangSigns, idx, group, new THREE.Vector3(sx(hx), hy, hz + (flip ? 0.02 : -0.02)), flip ? Math.PI : 0)
        }
      })

      anchors.lamps.forEach(([lx, ly, lz], i) => {
        const idx = s * LAMP_ZS.length + i
        put(lampBody, idx, group, new THREE.Vector3(sx(lx), ly, lz))
        put(lampHousing, slot(lampHousing, shell), group, new THREE.Vector3(sx(PLATFORM_MID), 5.95, lz))
      })

      put(signFrame, slot(signFrame, shell), group, new THREE.Vector3(sx(PLATFORM_INNER + 1.2), SIGN_Y, 10))
      ;[-1, 1].forEach((rodSide) => {
        put(signRods, slot(signRods, shell), group, new THREE.Vector3(sx(PLATFORM_INNER + 1.2), ROD_Y, 10 + rodSide * (FRAME_W / 2 - 0.15)))
      })

      const isRustic = station.theme.tier === 'quiet'
      if (isRustic) {
        put(ridges, slot(ridges, shell), group, new THREE.Vector3(sx(ROOF_MID), ROOF_Y + ROOF_THICK / 2, 0))
        for (let li = 0; li < 2; li++) {
          const idx = rusticIdx * 2 + li
          const [lx, ly, lz] = anchors.lanterns[li]
          put(lanternPosts, slot(lanternPosts, shell), group, new THREE.Vector3(sx(PLATFORM_INNER + 2.2), PLATFORM_TOP + 1.05, lz))
          put(lanterns, idx, group, new THREE.Vector3(sx(lx), ly, lz))
        }
        rusticIdx++
      } else {
        for (let wi = 0; wi < 2; wi++) {
          put(windbreaks, slot(windbreaks, shell), group, new THREE.Vector3(sx(PLATFORM_INNER + 1.8), PLATFORM_TOP + 0.75, wi === 0 ? -14 : 16))
        }
        const [ledX, ledY, ledZ] = anchors.ledStrip
        put(ledStrips, modernIdx, group, new THREE.Vector3(sx(ledX), ledY, ledZ))
        modernIdx++
      }

      put(bench, benchIdx, group, new THREE.Vector3(sx(PLATFORM_MID - 1.5), PLATFORM_TOP + 0.45, -20))
      put(vending, s, group, new THREE.Vector3(sx(VENDING.x), VENDING.y, VENDING.z))
      put(clockPole, slot(clockPole, shell), group, new THREE.Vector3(sx(PLATFORM_OUTER - 1.2), PLATFORM_TOP + 1.3, 22))
      put(clockFace, slot(clockFace, shell), group, new THREE.Vector3(sx(PLATFORM_OUTER - 1.2), PLATFORM_TOP + 2.65, 22), 0, 0, side * Math.PI / 2)
      put(mapBoard, slot(mapBoard, shell), group, new THREE.Vector3(sx(PLATFORM_MID - 1.5), PLATFORM_TOP + 1.15, -28))

      const prev = STATIONS[prevStationIndex(s)]
      const next = STATIONS[nextStationIndex(s)]
      // Painted on demand (signResidency.ts): the board starts on the shared
      // stand-in, and the real one is swapped in when its station comes near.
      const signMat = new THREE.MeshStandardMaterial({
        map: this.signPlaceholder,
        emissive: 0xffffff,
        emissiveMap: this.signPlaceholder,
        emissiveIntensity: 0.05,
        roughness: 0.7,
      })
      signMat.userData.platformBoard = true
      this.signEntries.push({
        index: s,
        material: signMat,
        paint: {
          nameEn: station.nameEn,
          nameJa: station.nameJa,
          nameKana: station.nameKana,
          code: `JL${String(s + 1).padStart(2, '0')}`,
          prevNameEn: prev.nameEn,
          nextNameEn: next.nameEn,
        },
        texture: null,
      })
      const frameX = sx(PLATFORM_INNER + 1.2)
      // The two faces hang off a wrapper that exists only to be switched off
      // past the fog (drawDistance.ts). It is added at the child index the
      // boards themselves used to take and carries an identity transform, so
      // the fingerprint walks the same drawables in the same order with the
      // same world matrices: no hash moves. The landmark props stay outside
      // it on purpose — the towers stand against the sky.
      const boards = new THREE.Group()
      group.add(boards)
      const sign = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new THREE.PlaneGeometry(SIGN_W, SIGN_H), signMat)
      sign.position.set(frameX - side * 0.08, SIGN_Y, 10)
      sign.rotation.y = faceTrackYRot
      boards.add(sign)
      let boardsCenter = new THREE.Vector3(frameX, SIGN_Y, 10)
      let boardsRadius = SIGN_BOARD_RADIUS
      if (this.kitPlan[s]) {
        // The STOPPED driver's board (StationKit common layer, DRIVER_BOARD):
        // a second quad of this same mesh, so it is the same material, the
        // same residency-managed canvas and the same draw. NOT hash-neutral:
        // the fingerprint keys a plain mesh by its geometry type and
        // parameters, and the merge turns this PlaneGeometry into a plain
        // BufferGeometry, so `station-landmarks` moves at every kit station
        // (declared in docs/STATIONKIT.md). The kit supplies frame and post. It faces −z, the
        // arriving cab, and a π turn keeps the lettering unmirrored at both
        // door sides.
        sign.updateMatrix()
        const d = DRIVER_BOARD
        const place = new THREE.Matrix4().compose(
          new THREE.Vector3(sx(d.x), d.y, d.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
          new THREE.Vector3(1, 1, 1),
        )
        const second = new THREE.PlaneGeometry(d.width, d.height).applyMatrix4(sign.matrix.clone().invert().multiply(place))
        const merged = mergeGeometries([sign.geometry, second])
        sign.geometry.dispose()
        second.dispose()
        sign.geometry = merged
        boardsCenter = new THREE.Vector3(sx((PLATFORM_INNER + 1.2 + d.x) / 2), SIGN_Y, (10 + d.z) / 2)
        boardsRadius = Math.hypot(sx(PLATFORM_INNER + 1.2) - boardsCenter.x, 10 - boardsCenter.z) + SIGN_BOARD_RADIUS
      }
      const signBack = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_W, SIGN_H), signMat)
      signBack.position.set(frameX + side * 0.08, SIGN_Y, 10)
      signBack.rotation.y = faceTrackYRot + Math.PI
      boards.add(signBack)
      // Share the boards' fog culling. Both the pedestal and its header
      // fall inside the existing sphere enclosing the two platform signs.
      if (shell && phone && phoneStops.has(s)) {
        const stand = tagGroup(phone.clone(), 'platform-payphones')
        stand.name = 'payphone-' + station.placeId
        stand.position.set(sx(PAYPHONE.x), PLATFORM_TOP, PAYPHONE.z)
        stand.rotation.y = faceTrackYRot - side * PAYPHONE.tilt
        boards.add(stand)
      }
      // The fingerprint reads a plain mesh's matrixWorld through its parent's
      // without walking further up, and it can run straight after this
      // constructor, before any render has refreshed the tree.
      boards.updateMatrixWorld(true)
      drawDistance.add(boards, group.localToWorld(boardsCenter), boardsRadius)

      this.addLandmarkProps(station.id, group, station.theme.accentColor)
    }

    if (import.meta.env.DEV) {
      // The contract test pins the 16 + 8 split by NAME, and the instance
      // counts by legacyPoolCounts; this is where both meet the meshes that
      // were actually filled. A pool placed short or long would leave an
      // identity instance at the world origin, or write past its end.
      if (Object.keys(retiredByName).sort().join() !== [...RETIRED_LEGACY_POOLS].sort().join()) {
        throw new Error(`City: los pools retirables (${Object.keys(retiredByName)}) no son RETIRED_LEGACY_POOLS`)
      }
      for (const [name, mesh] of Object.entries(retiredByName)) {
        const placed = mesh ? retiredPools.get(mesh)! : 0
        if (placed !== legacyCounts[name]) throw new Error(`City: ${name} colocó ${placed} instancias y legacyPoolCounts dice ${legacyCounts[name]}`)
      }
    }
    // What the kit took over, for its report: the 0.2.3 count minus what is left.
    const allLegacy = legacyPoolCounts([])
    for (const name of RETIRED_LEGACY_POOLS) {
      if (legacyCounts[name] < allLegacy[name]) this.retiredLegacy[name] = allLegacy[name] - legacyCounts[name]
    }
    for (const [mesh, group] of instancedPools) {
      if (!mesh) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      this.scene.add(tagGroup(mesh, group))
    }
    this.lampMaterials.push(lampMat)
    // Only the canopies still standing take legacy snow; a kit shell whitens
    // its own roof through a uniform (ArtKit, aFx).
    if (roof) this.canopyPools.push(registerPool('roof', roof.instanceColor!, 0, roof.count))
  }

  /**
   * Moves the resident set to `target ± reach`: boards that fell out are let
   * go at once. Stepping to the next station paints at most ONE board, the
   * new target's, and only if it is still the stand-in (a run that did not
   * stop, so no dwell painted it): that is the board the player is running
   * into. The rest of the window is the dwell's or the catch-up painter's.
   * Any other jump (the first set, a teleport) paints what is missing on the
   * spot: it is a discontinuity already, and three uploads them with the
   * frame it draws there.
   */
  private retargetSigns(target: number) {
    const count = this.signEntries.length
    if (count === 0) return
    const stepped = this.signTarget >= 0 && target === (this.signTarget + 1) % count
    this.signTarget = target
    for (const entry of this.signEntries) {
      if (entry.texture && !signWanted(entry.index, target, count)) this.releaseSign(entry)
    }
    if (stepped) {
      // The dwell before a step has normally painted everything. If it did
      // not — no dwell at all, a station picked from the menu one stop on, a
      // harness walking the ring — the board the train is about to read is
      // painted here and now; the catch-up brings the rest, one at a time.
      const next = this.signEntries[target]
      if (next && !next.texture) {
        this.signUploader?.initTexture(this.paintSign(next))
        this.signCatchUp.painted(this.time)
        perfMark('sign-step')
      }
      return
    }
    let painted = 0
    for (const entry of this.signEntries) {
      if (!entry.texture && signWanted(entry.index, target, count)) {
        this.paintSign(entry)
        painted++
      }
    }
    if (painted > 0) perfMark('signs-jump')
  }

  /** One board per call, the most needed first; the window decides when. */
  private uploadNextSign() {
    const count = this.signEntries.length
    for (const k of this.signFillOrder) {
      const entry = this.signEntries[(((this.signTarget + k) % count) + count) % count]
      if (entry.texture) continue
      const tex = this.paintSign(entry)
      // Upload NOW, standing, rather than on the frame the platform first
      // shows up in the view at speed.
      this.signUploader?.initTexture(tex)
      this.signWindow.uploaded(this.time)
      perfMark('sign-upload')
      return
    }
  }

  /**
   * The train is not dwelling and a board of its set is missing: paint the
   * nearest one — the board it is about to read first — and upload it now.
   * A dwell never leaves anything for this to do; a run of stations passed
   * without opening the doors used to leave every board on the ring blank.
   */
  private catchUpSign() {
    const count = this.signEntries.length
    if (count === 0 || this.signTarget < 0) return
    const at = (k: number) => this.signEntries[(((this.signTarget + k) % count) + count) % count]
    const k = firstMissing(this.signCatchUpOrder, (o) => !!at(o).texture)
    if (k === null) return
    const tex = this.paintSign(at(k))
    this.signUploader?.initTexture(tex)
    this.signCatchUp.painted(this.time)
    perfMark('sign-catchup')
  }

  private paintSign(entry: SignEntry): THREE.CanvasTexture {
    const tex = makeStationSignTexture(entry.paint, GFX.showa)
    // Once on the GPU the 1.5 MiB canvas has nothing left to do: hand three
    // the 64×24 stand-in as the image instead. restoreSignImages repaints
    // these boards before the first frame after a context loss.
    tex.onUpdate = () => {
      tex.image = this.signPlaceholder.image
      tex.onUpdate = null
    }
    entry.texture = tex
    entry.material.map = tex
    entry.material.emissiveMap = tex
    this.signWatch?.watch(tex)
    return tex
  }

  /** Drop the old renderer bindings, keeping the exact set of resident
   * boards, including any prefetched while the doors are open. */
  releaseSignGpuResources() {
    for (const entry of this.signEntries) entry.texture?.dispose()
  }

  restoreSignImages() {
    for (const entry of this.signEntries) {
      const tex = entry.texture
      // A board still waiting for its first upload has its full canvas.
      if (!tex || tex.image !== this.signPlaceholder.image) continue
      this.signWatch?.forget(tex)
      // Upload under the pause menu, releasing one full canvas at a time.
      const restored = this.paintSign(entry)
      this.signUploader?.initTexture(restored)
    }
  }

  private releaseSign(entry: SignEntry) {
    const tex = entry.texture
    if (!tex) return
    entry.material.map = this.signPlaceholder
    entry.material.emissiveMap = this.signPlaceholder
    entry.texture = null
    this.signWatch?.forget(tex)
    tex.dispose()
  }

  /** Winter dusts the platform canopies white; every other season restores them. */
  setSeason(season: Season) {
    for (const pool of this.canopyPools) applySeasonToPool(pool, season)
    // Facade roofs (districts, belt, landmarks) take their snow from one uniform.
    setFacadeSeason(season)
  }

  private addLandmarkProps(id: string, stationGroup: THREE.Group, accent: number) {
    // Landmark props stand on the GROUND plane (y=-0.5 world), not at track
    // height like the platforms — and slightly sunk (-0.58) so no base ever
    // shows a shadow gap. Station groups sit at track level, hence the wrapper.
    const group = new THREE.Group()
    group.position.y = -0.58
    // Named so the load-time shell audit (shellAudit.ts) can find the props
    // among the station's other dressing. Names are not hashed.
    group.name = 'landmark-props'
    stationGroup.add(group)
    switch (id) {
      case 'tokyo': {
        // Nagoya now occupies the original Tokyo site. Keep its fictional
        // red-brick terminal, with the low octagonal roofs of the period.
        const height = GFX.showa ? 2 * TOKYO_FLOOR_H : 16
        const facadeGeo = new THREE.BoxGeometry(46, height, 12)
        let facadeMat: THREE.MeshStandardMaterial
        if (GFX.facadeLegacy) facadeMat = new THREE.MeshStandardMaterial({ color: 0x7a3b2e, roughness: 0.8 })
        else {
          bakeFacadeAttributes(facadeGeo, 101)
          facadeMat = makeFacadeMaterial({ palette: LANDMARK_PALETTES.tokyo, glass: 0x3a4250, mode: 'brick', baked: true, archetype: 1, floorH: TOKYO_FLOOR_H })
        }
        const facade = new THREE.Mesh(facadeGeo, facadeMat)
        facade.position.set(40, height / 2, -55)
        facade.rotation.y = 0.15
        group.add(facade)
        const cap = GFX.showa
          ? new THREE.CylinderGeometry(1.7, 4.65, 1.8, 8)
          : new THREE.SphereGeometry(4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)
        const slate = new THREE.MeshStandardMaterial({ color: GFX.showa ? 0x3d4748 : 0x4a2a20 })
        for (const dx of [-18, 18]) {
          const roof = new THREE.Mesh(cap, slate)
          roof.position.set(40 + dx, height + (GFX.showa ? .9 : 0), -55 - dx * 0.15)
          if (GFX.showa) roof.rotation.y = facade.rotation.y + Math.PI / 8
          group.add(roof)
        }
        break
      }
      case 'nara': {
        // ArtPass023 replaces these ten trunks + ten crowns with one fused
        // park batch. Preserve the exact thirty city-stream draws (radius,
        // x, z × 10) so every landmark built after Nara keeps its 0.2.2 seed.
        for (let i = 0; i < 10; i++) {
          this.rngCity()
          this.rngCity()
          this.rngCity()
        }
        break
      }
      case 'fukuoka': {
        const towerGeo = new THREE.CylinderGeometry(9, 12, 110, 16)
        let towerMat: THREE.MeshStandardMaterial
        if (GFX.facadeLegacy) {
          towerMat = new THREE.MeshStandardMaterial({ color: 0x5a6478, emissive: accent, emissiveIntensity: 0, roughness: 0.4, metalness: 0.3 })
          this.nightGlowMaterials.push(towerMat)
        } else {
          // Smooth mirrored skin and ONE observation band, no storeys (acta
          // C9). The district accent still washes it at night, as it did.
          bakeFacadeAttributes(towerGeo, 201, accent)
          // D4-3: in the curtain-glass family, with its storeys drawn (the fuse off: the smooth skin).
          towerMat = makeFacadeMaterial({ palette: LANDMARK_PALETTES.fukuoka, glass: 0x2c3442, mode: 'skin', baked: true, archetype: 2, reflectBoost: 0.1, families: true, family: FAMILY_GLASS })
        }
        const tower = new THREE.Mesh(towerGeo, towerMat)
        tower.position.set(-70, 55, -40)
        tower.castShadow = true
        group.add(tower)
        break
      }
      case 'nagoya': {
        // Both flanks of the line, but never ON it: |x| >= 34 keeps every
        // tower (max half-width 12) well clear of the rail corridor, which
        // runs along local x≈0. The old spread (-60 + i*22) parked one
        // skyscraper straight across the tracks.
        const towerXs = [-88, -60, -34, 34, 62, 90]
        const nagoyaTowers: THREE.Mesh[] = []
        // Glass towers on one shared material (EDI-02); the six meshes and
        // their three city-stream draws each stay exactly as they were.
        const glassTowers = GFX.facadeLegacy
          ? null
          : makeFacadeMaterial({ palette: LANDMARK_PALETTES.nagoya, glass: 0x3d4658, baked: true, archetype: 2, reflectBoost: 0.45, nightTrim: 0.3, families: true })
        for (let i = 0; i < towerXs.length; i++) {
          const h = 90 + this.rngCity() * 90
          const towerGeo = new THREE.BoxGeometry(14 + this.rngCity() * 10, h, 14 + this.rngCity() * 10)
          let towerMat: THREE.MeshStandardMaterial
          if (glassTowers) {
            bakeFacadeAttributes(towerGeo, NAGOYA_TOWER_SEED + i)
            towerMat = glassTowers
          } else {
            towerMat = new THREE.MeshStandardMaterial({ color: 0x3d4658, emissive: 0x223355, emissiveIntensity: 0, metalness: 0.4, roughness: 0.35 })
            this.nightGlowMaterials.push(towerMat)
          }
          const tower = new THREE.Mesh(towerGeo, towerMat)
          tower.position.set(towerXs[i], h / 2, -60 - (i % 2) * 25)
          nagoyaTowers.push(tower)
          group.add(tower)
        }
        castAsOne(group, nagoyaTowers)
        break
      }
      case 'fushimi-inari': {
        // Grand vermilion torii flanked by pines — Fushimi Inari's calling
        // card, and the red that reads from a moving cab. Myōjin style:
        // kasagi with upturned tips + shimaki + nuki.
        // The whole gate ensemble lives beside the line — a torii straddling
        // a working railway would be nonsense, and its legs used to bracket
        // the rails. Since 0.2.4 it stands 20 units clear of the platform's
        // outer edge and behind the kit station (landmarkLayout.ts, where the
        // test reads the same numbers).
        const TORII_X = FUSHIMI_TORII.x
        const TORII_Z = FUSHIMI_TORII.z
        const vermilion = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.65 })
        const kasagi = new THREE.Mesh(new THREE.BoxGeometry(22, 1.5, 1.6), vermilion)
        kasagi.position.set(TORII_X, 13.6, TORII_Z)
        for (const end of [-1, 1]) {
          const tip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 1.6), vermilion)
          tip.position.set(TORII_X + end * 11.6, 14.15, TORII_Z)
          tip.rotation.z = -end * 0.3
          // No shadow of its own: it lies inside the kasagi's. Every one of
          // these is a separate draw in the sun's pass whenever the gate is
          // inside the shadow box — fourteen of them, seen from Dōtonbori.
          group.add(tip)
        }
        const shimaki = new THREE.Mesh(new THREE.BoxGeometry(19, 1.1, 1.4), vermilion)
        shimaki.position.set(TORII_X, 12.3, TORII_Z)
        const nuki = new THREE.Mesh(new THREE.BoxGeometry(17, 0.9, 1.1), vermilion)
        nuki.position.set(TORII_X, 9.2, TORII_Z)
        const legGeo = new THREE.CylinderGeometry(0.85, 0.95, 13, 10)
        const legL = new THREE.Mesh(legGeo, vermilion)
        legL.position.set(TORII_X - 7, 6.5, TORII_Z)
        const legR = new THREE.Mesh(legGeo, vermilion)
        legR.position.set(TORII_X + 7, 6.5, TORII_Z)
        const gateCasters: THREE.Mesh[] = [kasagi, shimaki, legL, legR]
        group.add(kasagi, shimaki, nuki, legL, legR)
        const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3527 })
        const pineMat = new THREE.MeshStandardMaterial({ color: 0x2e4a2e, roughness: 1 })
        for (const [dx, dz] of FUSHIMI_TORII.pines) {
          const px = TORII_X + dx
          const pz = TORII_Z + dz
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 3.4, 6), pineTrunkMat)
          trunk.position.set(px, 1.7, pz)
          const foliage = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6.4, 8), pineMat)
          foliage.position.set(px, 6.4, pz)
          // The crown's shadow swallows the trunk's (the rule the scenery pines follow).
          gateCasters.push(foliage)
          group.add(trunk, foliage)
        }
        castAsOne(group, gateCasters)
        // Takeshita-dori color, flanking the approach — never centered on
        // x=0, where the rails run.
        const shopXs = [-60, -38, -18, 20, 42]
        const shopColors = [0xff5da2, 0xffc857, 0x5ad1e0, 0x8fce6a]
        // One material for the five; each shop's colour rides its own geometry as the awning strip.
        const shopFacade = GFX.facadeLegacy
          ? null
          : makeFacadeMaterial({ palette: LANDMARK_PALETTES.shops, glass: 0x4a3f5c, baked: true, archetype: 1 })
        for (let i = 0; i < shopXs.length; i++) {
          const shopH = 8 + this.rngCity() * 6
          const shopGeo = new THREE.BoxGeometry(8, shopH, 8)
          let shopMat: THREE.MeshStandardMaterial
          if (shopFacade) {
            bakeFacadeAttributes(shopGeo, 401 + i, shopColors[i % 4])
            shopMat = shopFacade
          } else {
            shopMat = new THREE.MeshStandardMaterial({ color: shopColors[i % 4], emissive: 0x111111, emissiveIntensity: 0 })
            this.nightGlowMaterials.push(shopMat)
          }
          const shop = new THREE.Mesh(shopGeo, shopMat)
          shop.position.set(shopXs[i], shopH / 2, -55)
          group.add(shop)
        }
        break
      }
      case 'dotonbori': {
        const screenGeo = new THREE.PlaneGeometry(20, 12)
        const screenMat = GFX.showa ? takoyakiNeon() : new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
          fragmentShader: `
            varying vec2 vUv; uniform float uTime;
            void main(){
              vec3 c = 0.5 + 0.5*cos(uTime + vUv.xyx*6.0 + vec3(0.0,2.0,4.0));
              gl_FragColor = vec4(c, 1.0);
            }`,
        })
        this.videoScreenMaterials.push(screenMat)
        const screen = new THREE.Mesh(screenGeo, screenMat)
        screen.position.set(-30, 14, -20)
        screen.rotation.y = Math.PI * 0.15
        group.add(screen)
        break
      }
      // Shinagawa's old 200×200 water plane is gone: the whole bay arc now
      // has a real coastline (Scenery.buildCoast) and two seas at two
      // heights would z-fight where they overlapped.
    }
    // Only the two low, fully fogged ensembles. Tall landmarks and the
    // animated screen must stay visible against the sky beyond the fog.
    if (id === 'fushimi-inari' || id === 'tokyo') {
      group.updateWorldMatrix(true, true)
      const bounds = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere())
      drawDistance.add(group, bounds.center, bounds.radius)
    }
  }

  update(dt: number, nightFactor: number, targetStationIndex: number) {
    this.time += dt
    if (targetStationIndex !== this.signTarget) this.retargetSigns(targetStationIndex)
    if (this.signWindow.due(this.time, this.signDoors?.state === 'doors_open')) this.uploadNextSign()
    else if (this.signCatchUp.due(this.time, this.signWindow.isArmed)) this.catchUpSign()
    // Building windows switch on per-window via the progressive shader
    // (WINDOW_DUSK_UNIFORM, driven by Game) — no per-material fade here.
    for (const mat of this.videoScreenMaterials) {
      mat.uniforms.uTime.value = this.time
    }
    for (const mat of this.lampMaterials) {
      mat.emissiveIntensity = nightFactor * 1.6
    }
    // Vending machines hum with light around the clock, brighter after dark.
    this.vendingMat.emissiveIntensity = 0.15 + nightFactor * 0.75
    // Keep the enamel and sockets legible when the tubes come on.
    this.lanternMat.emissiveIntensity = nightFactor * 1.8
    this.ledStripMat.emissiveIntensity = 0.1 + nightFactor * (GFX.showa ? 1.1 : 1.4)
    for (const mat of this.nightGlowMaterials) {
      mat.emissiveIntensity = nightFactor * 0.9
    }
    const baseSignGlow = THREE.MathUtils.lerp(0.05, 1.1, nightFactor)
    const pulse = (Math.sin(this.time * 4) * 0.5 + 0.5) * 0.7
    for (const entry of this.signEntries) {
      entry.material.emissiveIntensity = entry.index === targetStationIndex ? baseSignGlow + pulse : baseSignGlow
    }
  }
}
