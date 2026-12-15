import * as THREE from 'three'
import type { Track } from './Track'
import { applyFootHaze, ATMO_UNIFORMS, HAZE_BASE_Y, HAZE_GROUND_LAYER } from './atmosphere'
import { groundHeightAt, HILL_STATION_ID, mountainRoadPath, trenchPortalOffset, terrainRelief, BASE_GROUND_Y } from './Track'
import type { DayNightCycle } from './DayNightCycle'
import { quietJourneyReserved } from './quietJourneyLayout'
import { STATIONS, COAST_SPAN, spanKm, type ZoneTier } from '../data/stations'
import { makeCloudTexture, makeCumulusAtlas, makeNeonSignTexture, makeWindowGridTexture, makeRoofTileTexture, applyProgressiveWindows } from './signage'
import { registerPool, applySeasonToPool, type Season, type SeasonalPool, type Weather } from './Seasons'
import { SakuraCanopyCloud, PetalCarpet, makeLumpySphereGeometry, type CarpetSpot } from './SakuraCanopy'
import { worldStream, mulberry32 } from './Rng'
import { streetCableRoute, utilityPoles, enforcePoleClearance, platformStops, poleClearanceReport, POLE_CLEARANCE } from './poleLayout'
import { tagGroup } from './worldHash'
import { GeometryBatch } from './ArtKit'
import { addStreetWireRun, streetWireRuns } from './streetWires'
import { GFX } from './gfxFlags'
import { fujiFolds, makeFuji } from './fuji.ts'
import { buildStopDiamonds } from './stopDiamond.ts'
import { paintApproachPlate, type ApproachDistance } from './approachPlate'
import { CLOUD_COUNT_BASE, CLOUD_COUNT_MAX, cloudLook } from './seasonLook'
import { AmbienceTrack } from './zoneAmbience'
import { QUALITY } from './quality'
import { buildHouseWallArrays, HOUSE_STYLE, HOUSE_STYLE_ATTRIBUTE, HOUSE_WALL_CHAMFER, HOUSE_WALL_FLAT_U0, HOUSE_WALL_FLAT_U1, HOUSE_WALL_RECORD } from './houseWall'
import { HOUSE_SPREAD_ATTRIBUTE, makeHouseWallMaterial } from './houseWallMaterial'
import { onAuthoredGround } from './tracksideClearance'
import { SHELL_CLEARANCE, ShellClearance } from './stationShells'
import { fabricBlocks } from './cityFabricTypes'
import { drawDistance } from './drawDistance'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { makeFacadeMaterial, setFacadeAllBoards, setFacadeBoards } from './facadeShader'
import { HOUSE_ROWS, ICON_TOWER, loudBehindBoard, towerLeg } from './cityFabricLayout.ts'
import { SKYLINE_PALETTE, LEGACY_SKYLINE_EMISSIVE } from './facadeLayout.ts'
import { timeBuild } from './buildTimes.ts'
import { LEGACY_PEAKS_MAX, makeRidgeGeometry, rangeInstances, FUJI, RIDGE_TEX_ROWS, RidgePainter, type RidgeFootprint } from './ridgeLayout.ts'
import { CROWN_TOP, GROVE_CROWN_TRIANGLES, GROVE_RULES, crownSize, groveBaseRing, groveCrownArrays, layoutGroves, type GroveHouse, type GroveWorld, type SightTarget } from './groveLayout.ts'
import { chunkSpheres, enforceGroveBudget, floatingCrowns, inViewBound, sightOcclusions, yashikiOffSide, type GroveReport } from './groveContract.ts'
import { NEON_BANNER_H, NEON_BANNER_W, NEON_PER_DESIGN, fuseNeonBanners, neonRecords, paintNeonAtlasLevels, placeNeonSigns } from './neonAtlas.ts'
import { buildNearRow } from './nearRow.ts'
import type { NearRowPiece } from './nearRowLayout.ts'
import { TAKAYAMA } from './matsuriLayout.ts'
import { Fumikiri } from './fumikiri.ts'
import { cherryWalk, HANAMI_STOPS, type Cherry } from './hanamiLayout'
import { BlossomBreeze, cherryBoughs } from './hanami'
import { paintLining, tunnelPrints } from './tunnelArt'
import { trenchPanels, tunnelKit } from './tunnelKit'

const N = STATIONS.length

/** Floats per crown in the grove cull table: x, y, z, reach, top, size. */
const GROVE_CULL_STRIDE = 6

/**
 * The zone tier of the stretch a loop fraction falls in — the tier of the
 * station it departs from (markers are sorted ascending, so the last one at
 * or before `t` owns it). Exported so the trackside corridor (Trackside.ts)
 * dresses each stretch by the same rule the scatter uses, without a copy.
 */
export function zoneTierAt(track: Track, t: number): ZoneTier {
  const tt = ((t % 1) + 1) % 1
  for (let s = N - 1; s >= 0; s--) {
    if (tt >= track.markerFor(s).tFraction) return STATIONS[s].theme.tier
  }
  return STATIONS[N - 1].theme.tier
}

/** t of THE level crossing (0.55 into the Ureshino→Yasugi stretch). Shared by the crossing, the hill walls' gap and the corridor's gap. */
export function levelCrossingT(track: Track): number {
  const idx = STATIONS.findIndex((s) => s.id === 'uji')
  const markerA = track.markerFor(idx).tFraction
  const markerB = track.markerFor((idx + 1) % N).tFraction
  return markerA + (((markerB - markerA + 1) % 1) || 0.02) * 0.55
}

/** Loop fractions of the Kamakura shoreline (buildCoast). The corridor leaves the sea side open here. */
export { COAST_SPAN }

/**
 * The hill's retaining walls (buildHillDressing), as the rule that places
 * them: within `window` of the hill station, only where the track rides at
 * least `minTrackY` up, never within `crossingClear` of the level crossing or
 * `stationClear` of the hill station. The corridor's fence stops where they
 * stand — a railway fence in front of an ishigaki would be a second wall.
 */
export const HILL_WALLS = { window: spanKm(2.04), minTrackY: 3.2, crossingClear: 15, stationClear: 46, segment: 7.2 } as const

// Vertical neon sign copy — generic Japanese shop-sign words (izakaya, karaoke,
// ramen, pachinko, sushi, coffee), not real brands. Exported because the night
// halos (glowCards.ts) tint each design's glow with its own tube colour.
export const NEON_SIGNS: { text: string; bg: string; fg: string }[] = [
  { text: '居酒屋', bg: '#8a1f24', fg: '#ffd9a0' },
  { text: 'カラオケ', bg: '#182a66', fg: '#7de0ff' },
  { text: 'ラーメン', bg: '#a33f14', fg: '#fff2c8' },
  { text: 'パチンコ', bg: '#5c1660', fg: '#ff9df2' },
  { text: '寿司', bg: '#0f3d33', fg: '#a5ffd8' },
  { text: '喫茶', bg: '#3d2a14', fg: '#ffcf8a' },
]

const CLOUD_COUNT = 26
/**
 * The volume clouds' ring (WP-31). Each billboard stays under the same width
 * cap (radius × 0.28 / 0.4), so no single quad eats more fill than before;
 * there are simply more of them, because 26 left the cab's strip of sky with
 * two clouds in it. Still one instanced draw.
 */
const CLOUD_COUNT_VOLUME = CLOUD_COUNT_BASE
/**
 * The flat 0.2.3 clouds: the `?sky=lite` fuse, and what the 'low' quality level
 * takes (quality.ts promises every lite variant; this one was declared there
 * and read nowhere, so 'low' kept the 36 lit cumulus).
 */
const SKY_LITE = GFX.skyLite || QUALITY.skyLite
/** `?seasons=legacy`: the 0.2.4 cloud ring in every season. */
const SEASONS_LEGACY = GFX.seasons === 'legacy'
const PETALS_PER_CLUSTER = 40

/**
 * Who still draws into the sun's shadow map.
 *
 * Every pool here spans the whole ring, so its bounding sphere always touches
 * the shadow box and the pass draws it IN FULL, every frame the sun is up —
 * while a shadow texel is a quarter of a unit across at best (shadowRig.ts).
 * Whatever is thinner than that pays triangles for a shadow that cannot
 * exist; whatever sits inside another caster's shadow pays for one nobody can
 * tell apart. `castShadow` is not world data: none of this moves a hash.
 *
 * `?shadow=legacy` puts all four back for the A/B.
 */
const SHADOW_DIET = {
  /** Gate posts (0.22 wide), engawa posts (r 0.055), neon pylons (r ≤ 0.12), utility poles (r ≤ 0.16): at or under one texel. The neon BANNERS keep casting — that is what plants a pylon. */
  thinPosts: GFX.shadowLegacy,
  /** Ridge caps (0.2 proud of a roof that already casts) and engawa decks (0.2 thick, under their own awning). */
  houseTrim: GFX.shadowLegacy,
  /**
   * Tree trunks. Under a high sun the crown's shadow swallows the trunk's,
   * which is why the agreed plan drops them — but a pine's cone starts 2.6
   * units up, so once the light is at 33° its shadow lands 2.4 units from
   * the foot with nothing joining the two. `?shadow=trunks` is the A/B for
   * that; four draws and ~8k triangles is the price.
   */
  trunks: GFX.shadowLegacy || GFX.shadowTrunks,
  /** House fences: 0.14 thick but up to a unit tall, so they DO resolve along their length. Kept until an A/B capture says otherwise (`?shadow=nofences`). */
  fences: GFX.shadowLegacy || GFX.shadowFences,
} as const

/**
 * A house's entrance is turned up to ±0.12 rad off square to the track. Over
 * the six-odd units from its centre to a yard corner that swings the corner
 * by about this much, so the footprint tested against authored ground is
 * padded by it on every side.
 */
const HOUSE_YAW_SLACK = 0.7

/**
 * Radius of the 20-triangle icosahedron that stands in for a tree crown in
 * the shadow pass. 1.09 rather than 1: a convex body's mean shadow is a
 * quarter of its surface, and an icosahedron inscribed in the unit sphere
 * has 17 % less surface than the 80- and 70-triangle spheres it replaces —
 * at 1.09 the crowns throw the same patch of shade they did (within 1.5 %).
 */
const SHADOW_PROXY_RADIUS = 1.09

/**
 * A planted thing drafted in full before any of it is written. A station
 * shell (stationShells.ts) may refuse it only AFTER every one of its dice is
 * spent — skipping the rolls would hand them to the next tree and reshuffle
 * every one after it — so a builder records each part's matrix and the solid
 * it stands for here, asks the shells once, and then writes or drops all of
 * it together. One draft is reused for the whole load: nothing allocated per
 * tree past the first few matrices.
 */
class PlantDraft {
  private readonly mats: THREE.Matrix4[] = []
  /** Per part: x, z, plan radius, lowest y, highest y (world). */
  private readonly solids: number[] = []
  private n = 0

  begin(): this {
    this.n = 0
    this.solids.length = 0
    return this
  }

  /** The dummy's current matrix as the next part, standing for a solid of plan radius `r` between `yLo` and `yHi`. */
  part(dummy: THREE.Object3D, r: number, yLo: number, yHi: number) {
    if (!this.mats[this.n]) this.mats[this.n] = new THREE.Matrix4()
    this.mats[this.n].copy(dummy.matrix)
    this.solids.push(dummy.position.x, dummy.position.z, r, yLo, yHi)
    this.n++
  }

  matrix(k: number): THREE.Matrix4 {
    return this.mats[k]
  }

  /** True if any part reaches into a station shell (plus the prop air). */
  refusedBy(shells: ShellClearance): boolean {
    const s = this.solids
    for (let k = 0; k < s.length; k += 5) {
      if (shells.blocks(s[k], s[k + 1], s[k + 2] + SHELL_CLEARANCE.prop, s[k + 3], s[k + 4])) return true
    }
    return false
  }
}

// Billboarded cloud quads in one InstancedMesh: the vertex shader re-derives
// each instance's center + scale and re-expands the quad along the camera's
// right/up axes, so all clouds face the cab from anywhere on the loop in a
// single draw call.
const CLOUD_VERTEX = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 center = instanceMatrix[3].xyz;
  // Perpetual slow drift: the whole ring of clouds orbits the loop center
  // (~30 min per lap), so the sky is never the same picture twice.
  float a = uTime * 0.0035;
  float ca = cos(a);
  float sa = sin(a);
  center.xz = mat2(ca, -sa, sa, ca) * center.xz;
  float sx = length(instanceMatrix[0].xyz);
  float sy = length(instanceMatrix[1].xyz);
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = center + camRight * position.x * sx + camUp * position.y * sy;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`
const CLOUD_FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform vec3 tint;
uniform float opacity;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(map, vUv);
  gl_FragColor = vec4(tex.rgb * tint, tex.a * opacity);
}
`

// ————————————————————————————————————————————————————————————————
// Volume clouds (WP-31). The same billboards in the same single draw, but the
// texture is the cumulus atlas of signage.ts — normals, a soft blob and an
// eroded alpha — and the fragment lights it with the sky's own sun. `tint` is still
// what update() makes of the horizon colour, so a cloud keeps sitting in its
// sky; the shading only redistributes that colour between a lit top and a
// shaded belly. Nothing here can exceed `tint × CUMULUS_LIGHT.lit` (the
// silver lining is clamped to it), which is how a white noon cloud stays off
// the clip: the brightest texel is exactly the flat cloud of 0.2.3.
//
// Calibration, all in one place for whoever tunes it live:
//   shadow     what the side turned away from the sun keeps (0..1 of tint)
//   shadowTint cool cast of that shade — skylight, not sunlight, fills it
//   skyFill    share of the light that comes from straight above (the sky),
//              the rest from the sun's direction
//   belly      how much darker the flat base reads than the side above it
//   silver     extra light on thin rims when the sun stands behind the cloud
//   lit        the lit top's level, ≤ 1 so it never outshines today's flat white
const CUMULUS_LIGHT = {
  shadow: 0.68,
  shadowTint: [0.86, 0.9, 1.0],
  skyFill: 0.3,
  belly: 0.3,
  silver: 0.35,
  lit: 1.0,
} as const
const glslFloat = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v))

const CUMULUS_VERTEX = /* glsl */ `
uniform float uTime;
uniform vec3 sunDir;
varying vec2 vUv;
varying float vLocalY;
varying float vFlip;
varying vec3 vSun;
varying float vBehind;
void main() {
  vec3 center = instanceMatrix[3].xyz;
  // Which of the four variants, and mirrored or not: read off the seeded
  // position, so it costs no attribute and no draw from the 'clouds' stream.
  float pick = fract(center.x * 0.0137 + center.z * 0.0291);
  float variant = floor(pick * 4.0);
  vFlip = fract(pick * 7.0) > 0.5 ? -1.0 : 1.0;
  vec2 local = vec2(vFlip < 0.0 ? 1.0 - uv.x : uv.x, uv.y);
  vUv = (vec2(mod(variant, 2.0), floor(variant * 0.5)) + local) * 0.5;
  vLocalY = uv.y;
  float a = uTime * 0.0035;
  float ca = cos(a);
  float sa = sin(a);
  center.xz = mat2(ca, -sa, sa, ca) * center.xz;
  float sx = length(instanceMatrix[0].xyz);
  float sy = length(instanceMatrix[1].xyz);
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camBack = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  // The sun in the billboard's own frame — the frame the atlas normals live in.
  vSun = vec3(dot(sunDir, camRight), dot(sunDir, camUp), dot(sunDir, camBack));
  // Sun behind the cloud (looking towards it): thin rims glow.
  vec3 toCloud = normalize(center - cameraPosition);
  vBehind = pow(max(dot(toCloud, sunDir), 0.0), 6.0);
  vec3 wp = center + camRight * position.x * sx + camUp * position.y * sy;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`
const CUMULUS_FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform vec3 tint;
uniform float opacity;
uniform float shade;
uniform float lid;
${GFX.polish ? 'uniform float lowSun;' : ''}
varying vec2 vUv;
varying float vLocalY;
varying float vFlip;
varying vec3 vSun;
varying float vBehind;
void main() {
  vec4 tex = texture2D(map, vUv);
  if (max(tex.a, tex.b) < 0.004) discard;
  vec2 nxy = vec2((tex.r * 2.0 - 1.0) * vFlip, tex.g * 2.0 - 1.0);
  vec3 n = vec3(nxy, sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
  // Wrapped Lambert: cumulus scatter light deep into their shaded side.
  float sun = clamp(dot(n, vSun) * 0.6 + 0.4, 0.0, 1.0);
  float sky = n.y * 0.5 + 0.5;
  float lit = mix(sun, sky, ${glslFloat(CUMULUS_LIGHT.skyFill)});
  vec3 shadowCol = vec3(${CUMULUS_LIGHT.shadowTint.map(glslFloat).join(', ')}) * ${glslFloat(CUMULUS_LIGHT.shadow)};
  vec3 light = mix(shadowCol, vec3(${glslFloat(CUMULUS_LIGHT.lit)}), lit);
  // The flat base: the lowest part of every variant is in its own shadow.
  light *= 1.0 - ${glslFloat(CUMULUS_LIGHT.belly)} * (1.0 - smoothstep(0.18, 0.42, vLocalY));
  light += ${glslFloat(CUMULUS_LIGHT.silver)} * vBehind * (1.0 - tex.b) * (1.0 - tex.b);
  // Never past the lit top: the rim may catch up with it, not outshine it.
  light = min(light, vec3(${glslFloat(CUMULUS_LIGHT.lit)}));
  // shade = 0 is the flat 0.2.3 colour (night, a lightning flash); a closed
  // lid takes part of the modelling away, not all of it.
  // Under a closing lid the heaped cauliflower outline melts into the soft
  // blob of channel B: a storm's nimbus is a dark mass, and a charcoal
  // cumulus silhouette reads as smoke.
  float a = mix(tex.a, smoothstep(0.2, 0.85, tex.b), lid);
  vec3 body = tint * mix(vec3(1.0), light, shade);
  ${GFX.polish ? `
  // Skylight in the shaded folds, transmitted light on the thin sunward
  // edges. Use the existing atlas normal and density, including its mips.
  float thin = (1.0 - tex.b) * (0.32 + 0.68 * vBehind);
  float crest = clamp(0.85 * sun + 0.66 * thin + 0.45 * n.y, 0.0, 1.0);
  vec3 twilight = mix(vec3(0.38, 0.32, 0.53), vec3(1.0, 0.76, 0.46), crest);
  body = mix(body, twilight, lowSun * shade);
  ` : ''}
  gl_FragColor = vec4(body, a * opacity);
}
`

interface CrossingLights {
  a: THREE.MeshStandardMaterial
  b: THREE.MeshStandardMaterial
}

/**
 * Everything that says "Japan" beyond the platforms themselves: horizon
 * landmarks (Fuji, the port tower and TV relay), sakura and pines, shitamachi house
 * rows, utility poles with sagging wires, vertical neon signs, level
 * crossings, and drifting clouds. All heavy repetition is instanced; the
 * only per-frame CPU work is a handful of material color/intensity updates.
 */
export class Scenery {
  private scene: THREE.Scene
  private track: Track
  private time = 0

  private fujiBodyMat!: THREE.MeshBasicMaterial
  private fujiSnowMat!: THREE.MeshBasicMaterial
  private towerGlowMat!: THREE.MeshStandardMaterial
  private relaySteelMat!: THREE.MeshStandardMaterial
  private relaySignalMat!: THREE.MeshStandardMaterial
  private neonMats: THREE.MeshStandardMaterial[] = []
  private houseWindowMat!: THREE.MeshStandardMaterial
  private skylineMat!: THREE.MeshStandardMaterial
  private bridgeGlowMat!: THREE.MeshStandardMaterial
  private bridgeCableMat!: THREE.LineBasicMaterial
  private cloudMat!: THREE.ShaderMaterial
  private crossingLights: CrossingLights[] = []
  private crossingT = -1
  readonly crossing = GFX.traffic ? new Fumikiri() : null
  /** XZ samples of the mountain road's centerline — houses/trees/scrub use these to keep off the asphalt. */
  private roadSamples: { x: number; z: number }[] = []
  /**
   * `always` marks clusters that bloom (and shed petals) in every season — the Komagome garden.
   * `t` is the mean loop fraction of the cluster's trees: the track frame the
   * petals read the ground from (x/z alone cannot tell how high the hill is).
   */
  private sakuraClusters: { x: number; z: number; t: number; always: boolean }[] = []
  private petalsMesh: THREE.Points | null = null
  private petalSeeds!: Float32Array
  /** Ground height under each petal — kept OUT of petalSeeds, whose contents and stride are the fingerprint's seed table. */
  private petalGroundY!: Float32Array
  private sakuraCloud = new SakuraCanopyCloud()
  private readonly cherries: Cherry[] = []
  private readonly boughs: THREE.Mesh[] = []
  private readonly stopDiamonds: THREE.Mesh[]
  private breeze?: BlossomBreeze
  private petalCarpet = new PetalCarpet()
  /** Card-cloud pool ranges + carpet spots, collected by every tree builder and consumed by finalizeCanopies(). */
  private canopyCardPools: { kind: 'sakura' | 'sakuraEver' | 'broadleaf'; start: number; count: number }[] = []
  private carpetSpots: CarpetSpot[] = []
  /** Everything that changes color with the season, registered at build time. */
  private seasonalPools: SeasonalPool[] = []
  private season: Season = 'spring'
  private fuji!: ReturnType<typeof makeFuji>
  private cloudsMesh!: THREE.InstancedMesh
  private weatherLook: Weather = 'clear'
  /** Sea surface texture, scrolled slowly in update() so the bay is never a still photograph. */
  private seaTexture: THREE.CanvasTexture | null = null
  private foamMat: THREE.MeshBasicMaterial | null = null
  /** True while the twin red lamps are lit (train nearby) — Game reads flips to drive the kan-kan bell. */
  crossingBellActive = false
  crossingBlinkPhase = false

  // One draw sequence per SYSTEM, all derived from the world seed. Separate
  // streams are the whole point: adding a random call to the vegetation can
  // no longer shift where a house or a neon sign lands. Field initializers
  // run before the constructor body, so the builders below already have them.
  private rngTerrain = worldStream('terrain')
  private rngSkyline = worldStream('skyline')
  private rngHouses = worldStream('houses')
  private rngVeg = worldStream('vegetation')
  private rngPetals = worldStream('petals')
  private rngSignage = worldStream('signage')
  // No 'trackside' field: poles, distance boards and crossings are placed
  // purely from track geometry — not a single random draw between them.
  private rngCoast = worldStream('coast')
  private rngTunnel = worldStream('tunnel')
  private rngClouds = worldStream('clouds')
  /** What the groves (D2-3) are placed against, collected as the builders run — no dice of their own. */
  private scrubMat: THREE.MeshStandardMaterial | null = null
  private readonly groveHouses: GroveHouse[] = []
  private readonly lineBoards: { station: number; distance: ApproachDistance; t: number; x: number; y: number; z: number }[] = []

  /** Use the installed sign, including omissions in trenches and shifts at crossings. */
  approachBoard(station: number, distance: ApproachDistance) {
    return this.lineBoards.find(b => b.station === station && b.distance === distance)
  }
  /** The far range (D2-3 ridge): its unlit material, tinted by the sky every frame, and its per-ridge colours; null under `?ridge=legacy`. */
  private ridge: { colours: THREE.BufferAttribute; texels: THREE.DataTexture; painter: RidgePainter } | null = null
  /** The sky dome's material (DayNightCycle), whose uniforms tint the far range. */
  private dome: THREE.ShaderMaterial | null = null
  /** Scratch for the grove cull (no allocation per frame). */
  private readonly groveFrustum = new THREE.Frustum()
  private readonly groveProj = new THREE.Matrix4()
  private readonly groveSphere = new THREE.Sphere()
  /** The grove meshes and their crowns as the cull reads them: GROVE_CULL_STRIDE floats per crown. */
  private readonly groveCull: { mesh: THREE.InstancedMesh; crowns: Float32Array }[] = []

  /** What the station shells occupy (stationShells.ts): trees, houses, pylons and poles keep out of it. */
  private readonly shells: ShellClearance
  private readonly draft = new PlantDraft()
  /** Instances each builder rolled and then did not plant because a shell stands there, by semantic group (dev report). */
  readonly shellRefusals: Record<string, number> = {}
  readonly festivalBarns: readonly NearRowPiece[] = []

  private refuse(group: string) {
    this.shellRefusals[group] = (this.shellRefusals[group] ?? 0) + 1
  }

  constructor(scene: THREE.Scene, track: Track, shells: ShellClearance = ShellClearance.none, railway: Track = track) {
    this.scene = scene
    this.track = track
    this.shells = shells
    this.buildHorizonLandmarks()
    this.buildHarbourBridge()
    this.buildMountainRoad() // FIRST among the randomized builders: skyline ring, houses and vegetation all keep off the asphalt
    this.buildSkylineRing()
    // The far range and the groves are timed for the PerfLog header (buildTimes.ts), in every build.
    timeBuild('ridge', () => this.buildDistantRanges())
    this.buildVegetation()
    if (!GFX.hanami) this.buildSakuraPetals()
    this.buildHouseRows()
    this.buildHillDressing()
    this.buildApproachBoards(railway)
    this.stopDiamonds = GFX.analog ? buildStopDiamonds(this.scene, this.track) : []
    this.buildUtilityPoles()
    this.buildNeonSigns()
    this.buildCrossings()
    this.buildTunnel()
    this.buildCoast()
    timeBuild('groves', () => this.buildGroves())
    // D4-4: the lineside strip, after everything it must keep clear of. Timed only when it is built: with
    // `?nearrow=off` the log has to say «not built» (null), not «built in 0 ms».
    if (GFX.nearRow) {
      const strip = timeBuild('nearRow', () => buildNearRow({ scene: this.scene, track: this.track, shells: this.shells }))
      if (strip) {
        this.seasonalPools.push(...strip.pools)
        if (GFX.matsuri && GFX.stationKit && GFX.neighbours) {
          this.festivalBarns = strip.plan.pieces.filter(p => p.kind === 'barn' && p.zone === TAKAYAMA && p.side === 1)
        }
      }
    }
    this.buildClouds()
    // LAST: every tree builder above has fed the card cloud by now — one
    // instanced mesh for all crowns on the ring, pools registered over its
    // tint attribute (which only exists after finalize).
    this.finalizeCanopies()
  }

  private finalizeCanopies() {
    if (GFX.hanami) {
      // Append after the original canopy stream, so the scatter, poles,
      // one-off gardens and broadleaf cards still get exactly their dice.
      const walks = HANAMI_STOPS.map(stop => cherryWalk(this.track, stop, (x, z, r) => this.shells.blocks(x, z, r)))
      const start = this.sakuraCloud.cardCount
      for (const walk of walks) {
        const established = this.cherries.filter(c => Math.hypot(c.x - walk.centre.x, c.z - walk.centre.z) < 100)
        this.boughs.push(cherryBoughs(this.scene, walk.trees, established))
        for (const tree of walk.trees) {
          this.sakuraCloud.addOrchardTree(tree)
          this.cherries.push(tree)
          this.carpetSpots.push({ ...tree, authored: true, radius: 2.4 * tree.scale })
        }
        this.carpetSpots.push(...walk.beds)
      }
      this.canopyCardPools.push({ kind: 'sakura', start, count: this.sakuraCloud.cardCount - start })
      this.breeze = new BlossomBreeze(this.scene, this.track, this.cherries, walks, this.rngPetals)
      this.cherries.length = 0
    }
    this.sakuraCloud.finalize(this.scene)
    for (const p of this.canopyCardPools) {
      this.seasonalPools.push(registerPool(p.kind, this.sakuraCloud.colorAttr!, p.start, p.count))
    }
    this.petalCarpet.build(this.scene, this.carpetSpots, this.track)
  }

  /** Naha's fictional harbour crossing, at the original Enoshima site. */
  private buildHarbourBridge() {
    // 620 → 950: with the coast in (shoreline ~95 out), both ends of the
    // span fade out over open water instead of hanging over sand.
    const base = this.outwardFrom('enoshima', 950)
    const g = new THREE.Group()
    g.position.copy(base)
    g.position.y = -0.58 // tower feet buried under the ground plane
    // Face the bridge roughly along the shoreline (perpendicular to outward).
    g.rotation.y = Math.atan2(base.x, base.z) + Math.PI / 2

    const towerMat = new THREE.MeshStandardMaterial({ color: GFX.showa ? 0xb9c4b8 : 0xe8ecf0, roughness: 0.5, fog: false })
    this.bridgeGlowMat = new THREE.MeshStandardMaterial({
      color: GFX.showa ? 0x879895 : 0xdfe6ee, emissive: GFX.showa ? 0xffae57 : 0xffffff,
      emissiveIntensity: 0, roughness: 0.5, fog: false,
    })
    const span = 460
    const towerH = 120
    for (const tx of [-span / 2, span / 2]) {
      for (const tz of [-9, 9]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(7, towerH, 6), towerMat)
        leg.position.set(tx, towerH / 2, tz)
        g.add(leg)
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 30), towerMat)
      cap.position.set(tx, towerH + 3, 0)
      g.add(cap)
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span * 2.1, 5, 24), this.bridgeGlowMat)
    deck.position.y = 46
    g.add(deck)
    // Anchorages: the deck dives into a concrete block at each end instead
    // of stopping dead in mid-air (it read as a broken structure once the
    // coast put real water under it — Yui, round 1).
    for (const ax of [-span * 1.05, span * 1.05]) {
      const anchor = new THREE.Mesh(new THREE.BoxGeometry(34, 54, 30), towerMat)
      anchor.position.set(ax, 26, 0)
      g.add(anchor)
    }
    // Main cables: catenary polylines between tower tops, sagging to deck mid-span.
    const cablePts: number[] = []
    const SEG = 14
    for (const tz of [-10, 10]) {
      for (let s = 0; s < SEG; s++) {
        const f0 = s / SEG
        const f1 = (s + 1) / SEG
        const xAt = (f: number) => -span / 2 + span * f
        const yAt = (f: number) => towerH + 4 - Math.sin(f * Math.PI) * (towerH - 58)
        cablePts.push(xAt(f0), yAt(f0), tz, xAt(f1), yAt(f1), tz)
      }
    }
    const cableGeo = new THREE.BufferGeometry()
    cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3))
    this.bridgeCableMat = new THREE.LineBasicMaterial({ color: BRIDGE_CABLE, fog: false })
    const cables = new THREE.LineSegments(cableGeo, this.bridgeCableMat)
    g.add(cables)
    this.scene.add(tagGroup(g, 'rainbow-bridge'))
  }

  /**
   * A light drift of sakura petals around each green-station tree cluster —
   * one Points cloud, positions nudged on the CPU (a few hundred verts, cheap)
   * so the trees get their 1% of life.
   */
  private buildSakuraPetals() {
    const total = this.sakuraClusters.length * PETALS_PER_CLUSTER
    if (!total) return
    const positions = new Float32Array(total * 3)
    this.petalSeeds = new Float32Array(total * 4) // cx offset, cz offset, phase, fall speed
    this.petalGroundY = new Float32Array(total)
    const len = this.track.getLength()
    const origin = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    const under = new THREE.Vector3()
    let i = 0
    for (const c of this.sakuraClusters) {
      // The cluster's own stretch of track, as a flat frame to locate each
      // petal against: how far along, how far out.
      this.track.pointAt(c.t, origin)
      this.track.tangentAt(c.t, tangent)
      const flat = Math.hypot(tangent.x, tangent.z) || 1
      const ax = tangent.x / flat
      const az = tangent.z / flat
      for (let k = 0; k < PETALS_PER_CLUSTER; k++) {
        const ox = (this.rngPetals() - 0.5) * 26
        const oz = (this.rngPetals() - 0.5) * 26
        // Petals fall onto the ground that is actually under them. They used
        // to fall between ABSOLUTE heights 0.2 and 8.2 — fine on the plain,
        // sixty units inside the hill at Kiyomizu, the one garden that sheds
        // all year. And one height per cluster would not do either: the hill
        // flank drops more than a unit per unit, so each petal asks for its
        // own spot (track height where it is, then the embankment profile).
        const dx = c.x + ox - origin.x
        const dz = c.z + oz - origin.z
        const along = dx * ax + dz * az
        const across = dz * ax - dx * az
        const groundY = groundHeightAt(this.track.pointAt(c.t + along / len, under).y, across)
        this.petalGroundY[i] = groundY
        positions[i * 3] = c.x + ox
        positions[i * 3 + 1] = groundY + 1 + this.rngPetals() * 7
        positions[i * 3 + 2] = c.z + oz
        this.petalSeeds[i * 4] = c.x + ox
        this.petalSeeds[i * 4 + 1] = c.z + oz
        this.petalSeeds[i * 4 + 2] = this.rngPetals() * Math.PI * 2
        this.petalSeeds[i * 4 + 3] = 0.55 + this.rngPetals() * 0.7
        i++
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.petalsMesh = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xf9cede, size: 0.22, sizeAttenuation: true, transparent: true, opacity: 0.9 }),
    )
    this.petalsMesh.frustumCulled = false
    // update() rewrites every position each frame, so the live buffer says
    // nothing about determinism — hand the fingerprint the seed table that
    // the animation reads from instead (see worldHash.ts).
    this.petalsMesh.userData.seedTable = this.petalSeeds
    this.scene.add(tagGroup(this.petalsMesh, 'petal-drift'))
  }

  /**
   * A belt of distant tower blocks outside (and a few inside) the loop, so
   * looking away from the track still reads as endless Tokyo instead of an
   * empty plain. Far enough that fog does the atmospheric-perspective work.
   */
  private buildSkylineRing() {
    const outerCount = 170
    const innerCount = 60
    const count = outerCount + innerCount
    if (GFX.facadeLegacy) {
      const tex = makeWindowGridTexture(10, 16, { glass: '#4a5361', facade: '#565d68', litChance: 0.45 })
      this.skylineMat = new THREE.MeshStandardMaterial({
        color: 0x8b93a0,
        map: tex.map,
        emissive: 0xffffff,
        emissiveMap: tex.emissiveMap,
        emissiveIntensity: 1.2,
        roughness: 0.85,
      })
      applyProgressiveWindows(this.skylineMat)
    } else {
      // The metric facade's far style: ribbon bands only, low contrast, a
      // real wall (≈0.45) so the belt reads as buildings through the fog
      // rather than black cut-outs. The tints below average ≈0.38 linear;
      // tintGain brings them back to a ±15 % variation of that wall.
      this.skylineMat = makeFacadeMaterial({ palette: SKYLINE_PALETTE, glass: 0x4a5361, archetype: 0, contrast: 0.55, tintGain: 2.6, legacyEmissive: LEGACY_SKYLINE_EMISSIVE })
    }
    const ring = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.skylineMat, count)
    ring.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
    const dummy = new THREE.Object3D()
    const tint = new THREE.Color()
    const dir = new THREE.Vector3()
    // The line folds back on itself. Radial distance to the source point
    // alone cannot protect a different reach of track or a rural view.
    const survey = Array.from({ length: 512 }, (_, i) => this.track.pointAt(i / 512))
    const forest = this.track.stationMarkers.find(m => m.id === 'forest-inn')
    const valley = forest && GFX.quietJourney ? this.track.pointAt(forest.tFraction) : null
    // Keep the gap between the hills dark behind the inn, without removing
    // the whole skyline of the next town.
    const backdrop = valley && forest
      ? valley.clone().addScaledVector(this.track.tangentAt(forest.tFraction - 300 / this.track.getLength()), 950)
      : null
    let used = 0
    for (let i = 0; i < count; i++) {
      // Anchored to the track itself (outward band, plus a thinner inward
      // band), so the belt hugs the loop's shape at any LOOP_SCALE instead
      // of relying on hand-tuned ellipse radii.
      const outer = i < outerCount
      const h = 45 + this.rngSkyline() * 130
      const w = 30 + this.rngSkyline() * 45
      const d = 30 + this.rngSkyline() * 45
      // Resample-not-skip (identity matrices render at the origin): the road's
      // veer crosses this outer band for its last ~400 units, and these towers
      // get random yaw — clearance must cover the rotated half-diagonal.
      let x = 0
      let z = 0
      const clearance = 6 + Math.hypot(w, d) / 2
      let y = h / 2 - 2
      for (let attempt = 0; attempt < 6; attempt++) {
        const t = (outer ? i / outerCount : (i - outerCount) / innerCount) + this.rngSkyline() * 0.004
        const tt = ((t % 1) + 1) % 1
        const p = this.track.pointAt(t)
        dir.set(p.x, 0, p.z).normalize()
        // Outward towers on the bay arc would stand IN the sea — push them
        // across the water instead: the industrial far shore of the bay.
        const bayArc = outer && tt > COAST_SPAN.from - spanKm(0.58) && tt < COAST_SPAN.to + spanKm(0.2)
        const off = bayArc
          ? 3000 + this.rngSkyline() * 700
          : (outer ? 1 : -1) * (260 + this.rngSkyline() * (outer ? 950 : 700))
        x = p.x + dir.x * off + (this.rngSkyline() - 0.5) * 200
        z = p.z + dir.z * off + (this.rngSkyline() - 0.5) * 200
        // Terrain 2.0: the far plain rolls, so far towers ride the same
        // relief the ground plane does (the bay's far shore stays flat —
        // the plane's relief is masked there too).
        y = h / 2 - 2 + (bayArc ? 0 : terrainRelief(x, z, off))
        if (!this.isNearRoad(x, z, clearance)) break
      }
      dummy.position.set(x, y, z)
      dummy.scale.set(w, h, d)
      dummy.rotation.set(0, this.rngSkyline() * Math.PI, 0)
      dummy.updateMatrix()
      tint.setHSL(0.6, 0.04 + this.rngSkyline() * 0.05, 0.55 + this.rngSkyline() * 0.2)
      if (valley && (x - valley.x) ** 2 + (z - valley.z) ** 2 < 780 ** 2) continue
      if (backdrop && (x - backdrop.x) ** 2 + (z - backdrop.z) ** 2 < 650 ** 2) continue
      const minDistSq = (clearance + 125) ** 2
      if (survey.some(q => (x - q.x) ** 2 + (z - q.z) ** 2 < minDistSq)) continue
      ring.setMatrixAt(used, dummy.matrix)
      ring.setColorAt(used++, tint)
    }
    ring.count = used
    ring.instanceMatrix.needsUpdate = true
    if (ring.instanceColor) ring.instanceColor.needsUpdate = true
    this.scene.add(tagGroup(ring, 'skyline-towers'))
  }

  /**
   * Distant mountain ranges past the skyline belt — procedural, fog-hazed,
   * clustered ridges instead of a flat empty horizon. Deliberately procedural
   * rather than a painted backdrop: a static image only matches ONE hour of
   * the day/night cycle, while real geometry inherits fog and light for free.
   * Two arcs stay clear: the bay stretch (future sea) and the hill stretch
   * (its own range already stands there, tied to the mountain road).
   */
  private buildDistantRanges() {
    // The candidate's cones are rolled in BOTH modes: with the ridge on they
    // are discarded, but their terrain dice are spent exactly as before, so
    // the road grit, the hill dressing and the vegetation sampler that draw
    // from 'terrain' after this are the draws they were (ridgeLayout.ts).
    const { placed, ridge } = rangeInstances(this.track, this.rngTerrain, GFX.ridge ? worldStream('ridge') : null)
    if (ridge) {
      this.buildRidgeMesh(placed, ridge.footprints)
      return
    }
    // `?ridge=legacy`: the candidate's lit, flat-shaded cones, to the byte.
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true })
    const peaks = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9), mat, LEGACY_PEAKS_MAX)
    peaks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(LEGACY_PEAKS_MAX * 3), 3)
    placed.forEach((inst, i) => {
      peaks.setMatrixAt(i, inst.matrix)
      peaks.setColorAt(i, inst.color)
    })
    peaks.count = placed.length
    peaks.instanceMatrix.needsUpdate = true
    if (peaks.instanceColor) peaks.instanceColor.needsUpdate = true
    peaks.castShadow = false
    this.scene.add(tagGroup(peaks, 'horizon-peaks'))
    // The horizon votes with the season too: ochre koyo ridges in autumn,
    // deep summer green, snowed-in winter (the panel caught spring peaks
    // photobombing the autumn postcard).
    this.seasonalPools.push(registerPool('mountain', peaks.instanceColor!))
  }

  /**
   * The far range (D2-3): drawn UNLIT and UNFOGGED in the sky's own colour
   * (ridgeLayout.ts, ridgeShade/ridgeTexel): each crest is its layer's
   * fraction of the darkest sky that can stand above it, and each foot
   * melts into the haze band, repainted from the sky as it moves. Lit, the near layer was
   * black facets at noon and paler than the navy sky at night; fogged, the
   * far layer took the band's colour, paler than the sky just above it.
   *
   * One draw and NO new program: an unlit instanced material with instance
   * colours would have been a program of its own (measured: +1). So the
   * ridges are merged into one plain mesh, and each one's colours are a
   * column of a small texture its vertices point at — the unlit, textured,
   * untoned, unfogged program the game already has. The seasonal repaint
   * still runs on a colour per ridge ('mountain' pool) and the texture
   * follows it (beforeRender). Tone mapping is off because it lifts
   * mid-tones past the sky.
   */
  private buildRidgeMesh(placed: readonly { matrix: THREE.Matrix4; color: THREE.Color }[], footprints: readonly RidgeFootprint[]) {
    const unit = makeRidgeGeometry()
    const up = unit.getAttribute('position')
    const uidx = unit.getIndex()!
    const n = placed.length
    const pos = new Float32Array(n * up.count * 3)
    const uv = new Float32Array(n * up.count * 2)
    const index = new Uint16Array(n * uidx.count)
    const v = new THREE.Vector3()
    placed.forEach((inst, i) => {
      for (let k = 0; k < up.count; k++) {
        v.fromBufferAttribute(up, k).applyMatrix4(inst.matrix)
        pos.set([v.x, v.y, v.z], (i * up.count + k) * 3)
        // u: this ridge's column; v: its height fraction, onto the rows' centres.
        uv.set([(i + 0.5) / n, (0.5 + up.getY(k) * (RIDGE_TEX_ROWS - 1)) / RIDGE_TEX_ROWS], (i * up.count + k) * 2)
      }
      for (let k = 0; k < uidx.count; k++) index[i * uidx.count + k] = uidx.getX(k) + i * up.count
    })
    unit.dispose()
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setIndex(new THREE.BufferAttribute(index, 1))
    // Unlit, so they shade nothing — but a geometry with normals is what the
    // game's other unlit textured meshes are, and the program key says so.
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    // One colour per ridge: the seasonal pool repaints this, the texture copies it.
    const colours = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    placed.forEach((inst, i) => colours.setXYZ(i, inst.color.r, inst.color.g, inst.color.b))
    // A column per ridge, a row per step of its foot fade: the colours as
    // they come out on screen (sRGB bytes; the material is white, unlit,
    // untoned and unfogged), rewritten when the sky or the season moves.
    const texels = new THREE.DataTexture(new Uint8Array(n * RIDGE_TEX_ROWS * 4), n, RIDGE_TEX_ROWS, THREE.RGBAFormat)
    texels.colorSpace = THREE.SRGBColorSpace
    texels.magFilter = THREE.LinearFilter
    texels.minFilter = THREE.LinearFilter
    texels.generateMipmaps = false
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: texels, toneMapped: false, fog: false })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = false
    // Ridges per layer, nearest first (planted in that order).
    mesh.userData.ridgeLayers = [0, 1, 2].map((l) => footprints.filter((f) => f.layer === l).length)
    this.scene.add(tagGroup(mesh, 'horizon-peaks'))
    this.seasonalPools.push(registerPool('mountain', colours))
    this.ridge = { colours, texels, painter: new RidgePainter(footprints.map((f, i) => ({ layer: f.layer, matrix: placed[i].matrix }))) }
  }

  /** Loop-center-relative outward placement: from a station's track point, step away from the loop center. */
  private outwardFrom(stationId: string, distance: number, y = 0): THREE.Vector3 {
    const idx = STATIONS.findIndex((s) => s.id === stationId)
    const marker = this.track.markerFor(Math.max(0, idx))
    const p = this.track.pointAt(marker.tFraction)
    const out = new THREE.Vector3(p.x, 0, p.z).normalize()
    return new THREE.Vector3(p.x + out.x * distance, y, p.z + out.z * distance)
  }

  /** Which station's segment a loop fraction falls in — station markers are sorted ascending, so the last one at or before `t` owns it. */
  private tierAtT(t: number): ZoneTier {
    return zoneTierAt(this.track, t)
  }

  /**
   * Whether the ground at loop fraction `t` reads as paving: the same
   * district ground tone the terrain is painted with (the AmbienceTrack Game
   * builds, sampled the same way), mineral pull stronger than organic. With
   * `?groundtone=off` the ground is grass everywhere, so nothing is mineral.
   */
  private mineralGroundAt(t: number): boolean {
    if (GFX.scrubOnMineral || !GFX.groundTone) return false
    this.groundAmbience ??= new AmbienceTrack(
      this.track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })),
    )
    const z = this.groundAmbience.sample(t)
    return z.groundMineral.w > z.groundOrganic.w
  }
  private groundAmbience: AmbienceTrack | null = null

  /**
   * Loop-fraction sampler biased toward quiet-tier stretches — vegetation
   * placement's half of the rural/mid/urban contrast (the other half is
   * density tables in buildHouseRows/buildNeonSigns). A few rejection
   * attempts at init time are free; this never runs per-frame.
   */
  private sampleTierWeightedT(): number {
    const TIER_VEG_WEIGHT: Record<ZoneTier, number> = { quiet: 1, mid: 0.35, urban: 0.05 }
    for (let attempt = 0; attempt < 8; attempt++) {
      const t = this.rngTerrain()
      if (this.rngTerrain() < TIER_VEG_WEIGHT[this.tierAtT(t)]) return t
    }
    return this.rngTerrain()
  }

  private buildHorizonLandmarks() {
    // ——— Mount Fuji, far to the southwest, drawn fog-free like a distant
    // backdrop; its color is retinted every frame to sit against the sky.
    // Static folds in the flanks take their light from the horizon tint.
    const map = fujiFolds()
    this.fujiBodyMat = new THREE.MeshBasicMaterial({ map, color: 0x5a6b8a, fog: false, vertexColors: true })
    this.fujiSnowMat = new THREE.MeshBasicMaterial({ map, color: 0xe8edf5, fog: false, vertexColors: true })
    // The snow and rock meet at one edge. Both use the same height-based
    // blending into the horizon and the same shader program.
    applyFootHaze(this.fujiBodyMat, FUJI.h, 'fuji-foot-haze')
    applyFootHaze(this.fujiSnowMat, FUJI.h, 'fuji-foot-haze')
    this.fuji = makeFuji(this.fujiBodyMat, this.fujiSnowMat)
    this.scene.add(this.fuji.body, this.fuji.cap, this.fuji.winterCap)

    // ——— The red port tower by the Kobe stop: a lattice silhouette in the
    // Tokyo Tower / Kobe Port Tower family. NEGATIVE outward distance =
    // inland, INSIDE the loop, so it rises behind the city, not in the sea.
    // Landmark materials ignore fog — real towers pierce the haze and stay
    // visible as icons; update() fakes atmospheric fading by day instead.
    this.towerGlowMat = new THREE.MeshStandardMaterial({ color: 0xd8442a, emissive: 0xff5514, emissiveIntensity: 0, roughness: 0.6, fog: false })
    const towerBase = this.outwardFrom(ICON_TOWER.station, ICON_TOWER.outward)
    const tower = new THREE.Group()
    tower.position.copy(towerBase)
    // The rolling relief moves ±11.5 at this distance — a flat-earth −0.58
    // left the feet floating or drowned depending on the seed's noise
    // (grounding audit, 2026-07-30). Read the actual terrain and sink in.
    tower.position.y = BASE_GROUND_Y + terrainRelief(towerBase.x, towerBase.z, 420) - 1.6
    // The feet splay out. Inclining them the other way left all four
    // shoulders outside the shaft, visible through the gaps at sunset.
    const legGeo = new THREE.CylinderGeometry(2.2, 4.5, 120, 6)
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(legGeo, this.towerGlowMat)
      if (GFX.showa) {
        const { bottom, top } = towerLeg(lx, lz)
        const axis = new THREE.Vector3().subVectors(top, bottom)
        leg.scale.y = axis.length() / legGeo.parameters.height
        leg.position.lerpVectors(bottom, top, .5)
        leg.quaternion.setFromUnitVectors(leg.up, axis.normalize())
      } else {
        leg.position.set(lx * 21, 60, lz * 21)
        leg.rotation.z = -lx * .16
        leg.rotation.x = lz * .16
      }
      tower.add(leg)
    }
    const mid = new THREE.Mesh(new THREE.CylinderGeometry(10, 26, 130, 8), this.towerGlowMat)
    mid.position.y = 175
    tower.add(mid)
    // A projecting gallery uses the same visibility as the shaft.
    const galleryRadius = GFX.showa ? ICON_TOWER.galleryRadius : 16
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(galleryRadius, galleryRadius, ICON_TOWER.galleryHeight, 10),
      new THREE.MeshStandardMaterial({ color: 0xf2f0e8, roughness: 0.5, fog: !GFX.showa }),
    )
    deck.position.y = ICON_TOWER.galleryY
    tower.add(deck)
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 6, 90, 6), this.towerGlowMat)
    spire.position.y = 285
    tower.add(spire)
    this.scene.add(tagGroup(tower, 'kobe-tower'))

    // ——— A TV relay with one service platform and a banded aerial. The
    // single pale shaft distinguishes it from Kobe's four-legged red tower.
    this.relaySteelMat = new THREE.MeshStandardMaterial({ color: RELAY_STEEL, roughness: 0.45, metalness: 0.3, fog: false })
    this.relaySignalMat = new THREE.MeshStandardMaterial({
      color: GFX.showa ? RELAY_RED : RELAY_STEEL, emissive: GFX.showa ? 0xff451e : 0x9fd8ff,
      emissiveIntensity: 0, roughness: 0.45, fog: false,
    })
    // Biased toward -z (game east), rising far behind the old-town rooftops.
    const relay = new THREE.Group()
    relay.position.copy(this.outwardFrom('kanazawa', 950)).add(new THREE.Vector3(-300, 0, -700))
    // Same story as the port tower: out here the relief swings the full ±14.
    // (600 = far enough that the relief ramp is saturated, like the ground
    // plane's own vertices at this distance.)
    relay.position.y = BASE_GROUND_Y + terrainRelief(relay.position.x, relay.position.z, 600) - 2
    const section = (bottom: number, top: number, rBottom: number, rTop: number, sides: number, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, top - bottom, sides), mat)
      mesh.position.y = (bottom + top) / 2
      relay.add(mesh)
    }
    if (GFX.showa) {
      section(0, 172, 14, 7, 8, this.relaySteelMat)
      section(172, 184, 12, 17, 10, this.relaySteelMat)
      section(184, 224, 6, 5, 8, this.relaySignalMat)
      section(224, 264, 5, 4, 10, this.relaySteelMat)
      section(264, 304, 4, 2, 6, this.relaySignalMat)
    } else {
      section(0, 260, 22, 9, 8, this.relaySignalMat)
      section(230, 240, 15, 15, 10, this.relaySteelMat)
      section(260, 370, 9, 5, 8, this.relaySignalMat)
      section(351, 359, 9, 9, 10, this.relaySteelMat)
      section(370, 460, 3, 0.8, 6, this.relaySignalMat)
    }
    this.scene.add(tagGroup(relay, 'kanazawa-spire'))
  }

  private buildVegetation() {
    const dummy = new THREE.Object3D()
    const tint = new THREE.Color()

    // ——— Sakura: clustered near green-district stations, plus a dedicated
    // GROVE hugging the hill station's platform — Komagome's garden blooms
    // in every season (Rubén's one non-negotiable), so the autumn hill gets
    // momiji slopes AND cherry blossom over the platform at once.
    const greenStations = STATIONS.map((s, i) => ({ s, i })).filter(({ s }) => s.theme.district === 'green')
    const sakuraPerStation = 14
    const GROVE_TREES = 12
    const sakuraCount = greenStations.length * sakuraPerStation + GROVE_TREES
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3527, roughness: 0.95 })
    const sakuraTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6), trunkMat, sakuraCount)
    // The old sphere blobs live on ONLY as shadow proxies: invisible in the
    // color pass (colorWrite off, and no depth writes so they can't punch
    // holes in the cards drawn around them) but still shadow-casting, so
    // the billboard crowns keep grounded shadows for free.
    // Nothing of them ever reaches the screen, so they are as cheap as a
    // caster can be: a 20-triangle icosahedron where an 80-triangle sphere
    // stood, and an unlit material that compiles to almost nothing (they
    // still pass through the colour pass; three has no shadow-only switch).
    const blossomMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    const sakuraCanopies = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(SHADOW_PROXY_RADIUS, 0), blossomMat, sakuraCount * 3)
    sakuraTrunks.castShadow = SHADOW_DIET.trunks
    sakuraCanopies.castShadow = true

    let ti = 0
    let ci = 0
    for (const { s: stationDef, i } of greenStations) {
      const marker = this.track.markerFor(i)
      const isHill = stationDef.id === HILL_STATION_ID
      const clusterCardStart = this.sakuraCloud.cardCount
      let sumX = 0
      let sumZ = 0
      let sumT = 0
      for (let k = 0; k < sakuraPerStation; k++) {
        // Spread along the approach to the station, on the side opposite the platform.
        const t = marker.tFraction + (this.rngVeg() - 0.35) * spanKm(0.46)
        sumT += t
        const p = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        // `normal` here points to the driver's RIGHT, so the platform side
        // (where the park behind the station lives) is -normal for 'left'.
        const side = STATIONS[i].doorSide === 'left' ? -1 : 1
        const off = 17 + this.rngVeg() * 24
        const pos = p.clone().addScaledVector(normal, side * off)
        const scale = 0.8 + this.rngVeg() * 0.7
        sumX += pos.x
        sumZ += pos.z

        const groundY = groundHeightAt(p.y, side * off)

        // Drafted whole, then planted or dropped whole (PlantDraft): a
        // cherry whose trunk or crown would stand in a station shell is not
        // planted, and its dice are spent all the same. The cluster centre
        // above keeps counting it, so the petals fall where they always did.
        const draft = this.draft.begin()
        dummy.position.set(pos.x, groundY + 1.6 * scale - 0.1, pos.z)
        dummy.scale.setScalar(scale)
        dummy.rotation.set(0, this.rngVeg() * Math.PI, 0)
        dummy.updateMatrix()
        draft.part(dummy, 0.42 * scale, groundY, groundY + 3.2 * scale)

        for (let b = 0; b < 3; b++) {
          // ×1.2 over the visible-era size: the card crowns grew, and the
          // shadow should keep pace with the fluff it grounds.
          const br = (2.4 + this.rngVeg() * 1.4) * scale
          dummy.position.set(
            pos.x + (this.rngVeg() - 0.5) * 2.4 * scale,
            groundY + (3.8 + this.rngVeg() * 1.4) * scale,
            pos.z + (this.rngVeg() - 0.5) * 2.4 * scale,
          )
          dummy.scale.set(br, br * 0.8, br)
          dummy.rotation.set(0, 0, 0)
          dummy.updateMatrix()
          const r = br * SHADOW_PROXY_RADIUS
          draft.part(dummy, r, dummy.position.y - r * 0.8, dummy.position.y + r * 0.8)
        }
        const refused = draft.refusedBy(this.shells)
        if (refused) this.refuse('sakura-trunks')
        else {
          if (GFX.hanami) this.cherries.push({ x: pos.x, y: groundY, z: pos.z, scale, t, evergreen: isHill })
          sakuraTrunks.setMatrixAt(ti++, draft.matrix(0))
          for (let b = 0; b < 3; b++) sakuraCanopies.setMatrixAt(ci++, draft.matrix(1 + b))
        }
        this.sakuraCloud.addTree(pos.x, groundY, pos.z, scale, 'sakura', isHill, undefined, refused)
        const carpetRadius = (1.7 + this.rngVeg()) * scale
        if (!refused) this.carpetSpots.push({ x: pos.x, y: groundY, z: pos.z, t, radius: carpetRadius, evergreen: isHill })
      }
      this.sakuraClusters.push({ x: sumX / sakuraPerStation, z: sumZ / sakuraPerStation, t: sumT / sakuraPerStation, always: isHill })
      // The hill garden's cluster blooms all year; the rest follow spring.
      this.canopyCardPools.push({ kind: isHill ? 'sakuraEver' : 'sakura', start: clusterCardStart, count: this.sakuraCloud.cardCount - clusterCardStart })
    }

    // ——— The Komagome platform grove: a ring of big cherries wrapping the
    // hill station itself — over the canopy behind the platform, framing the
    // opposite side the cab looks out on, and closing both platform ends.
    {
      const hillIdx = STATIONS.findIndex((s) => s.id === HILL_STATION_ID)
      const marker = this.track.markerFor(Math.max(0, hillIdx))
      const platformSide = STATIONS[Math.max(0, hillIdx)].doorSide === 'left' ? -1 : 1 // sign against `normal` (driver's right)
      const groveCardStart = this.sakuraCloud.cardCount
      // [along-track, lateral (platform-side positive), scale] — kept clear
      // of the rail corridor (canopies stop ~5 units short of the track).
      const groveSpots: [number, number, number][] = [
        [-26, 19, 1.35], [-9, 22, 1.5], [8, 20, 1.45], [25, 21, 1.3],
        [-20, -12, 1.2], [-2, -14, 1.35], [16, -12, 1.25],
        [-48, 11, 1.2], [-45, -11, 1.15], [45, 11, 1.2], [49, -11, 1.15], [56, 12, 1.1],
      ]
      let sumX = 0
      let sumZ = 0
      let sumT = 0
      const len = this.track.getLength()
      for (const [along, lat, scale] of groveSpots) {
        const t = marker.tFraction + along / len
        sumT += t
        const p = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        // The cluster centre (for the petals) stays on the spot as written.
        sumX += p.x + normal.x * platformSide * lat
        sumZ += p.z + normal.z * platformSide * lat
        // The station's kit shell (its building and its vignette) now stands
        // where four of these cherries were written. The grove is Rubén's one
        // non-negotiable, so a spot the shell claims is not dropped: it steps
        // straight out, a unit at a time, until the whole crown clears — the
        // crown is the drafted proxies below, bounded here before any die is
        // rolled (jitter 1.3·√2 + radius 3.6·1.09, per unit of scale).
        let l = lat
        const crownReach = 5.8 * scale
        for (let step = 0; step < 30; step++) {
          const o = platformSide * l
          if (!this.shells.blocks(p.x + normal.x * o, p.z + normal.z * o, crownReach + SHELL_CLEARANCE.prop)) break
          l += Math.sign(lat)
        }
        const off = platformSide * l
        const pos = p.clone().addScaledVector(normal, off)
        const groundY = groundHeightAt(p.y, off)

        const draft = this.draft.begin()
        dummy.position.set(pos.x, groundY + 1.6 * scale - 0.1, pos.z)
        dummy.scale.setScalar(scale)
        dummy.rotation.set(0, this.rngVeg() * Math.PI, 0)
        dummy.updateMatrix()
        draft.part(dummy, 0.42 * scale, groundY, groundY + 3.2 * scale)
        for (let b = 0; b < 3; b++) {
          const br = (2.3 + this.rngVeg() * 1.3) * scale
          dummy.position.set(
            pos.x + (this.rngVeg() - 0.5) * 2.6 * scale,
            groundY + (3.6 + this.rngVeg() * 1.5) * scale,
            pos.z + (this.rngVeg() - 0.5) * 2.6 * scale,
          )
          dummy.scale.set(br, br * 0.78, br)
          dummy.rotation.set(0, 0, 0)
          dummy.updateMatrix()
          const r = br * SHADOW_PROXY_RADIUS
          draft.part(dummy, r, dummy.position.y - r * 0.78, dummy.position.y + r * 0.78)
        }
        const refused = draft.refusedBy(this.shells)
        if (refused) this.refuse('sakura-trunks')
        else {
          if (GFX.hanami) this.cherries.push({ x: pos.x, y: groundY, z: pos.z, scale, t, evergreen: true })
          sakuraTrunks.setMatrixAt(ti++, draft.matrix(0))
          for (let b = 0; b < 3; b++) sakuraCanopies.setMatrixAt(ci++, draft.matrix(1 + b))
        }
        this.sakuraCloud.addTree(pos.x, groundY, pos.z, scale, 'sakura', true, undefined, refused)
        // The grove sheds heavier than anyone: a disc under the crown and a
        // second one thrown toward the platform, so the drift reads as
        // covering the station and not just ringing the trunks.
        const under = (1.9 + this.rngVeg()) * scale
        const thrown = {
          x: pos.x + (this.rngVeg() - 0.5) * 7,
          y: groundY,
          z: pos.z + (this.rngVeg() - 0.5) * 7,
          t,
          radius: 1.3 + this.rngVeg() * 1.2,
          evergreen: true,
        }
        if (!refused) this.carpetSpots.push({ x: pos.x, y: groundY, z: pos.z, t, radius: under, evergreen: true }, thrown)
      }
      this.sakuraClusters.push({ x: sumX / groveSpots.length, z: sumZ / groveSpots.length, t: sumT / groveSpots.length, always: true })
      this.canopyCardPools.push({ kind: 'sakuraEver', start: groveCardStart, count: this.sakuraCloud.cardCount - groveCardStart })
    }
    sakuraTrunks.count = ti
    sakuraCanopies.count = ci
    sakuraTrunks.instanceMatrix.needsUpdate = true
    sakuraCanopies.instanceMatrix.needsUpdate = true
        tagGroup(sakuraTrunks, 'sakura-trunks')
    tagGroup(sakuraCanopies, 'sakura-shadow')
    this.scene.add(sakuraTrunks, sakuraCanopies)

    // ——— Pines: dark conifers dotted along the loop, weighted HEAVILY toward
    // quiet-tier stretches (real rail-side tree lines) and nearly absent in
    // urban cores — part of the same structural zone contrast as the houses.
    const pineCount = 160
    const pineTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.32, 2.6, 5), trunkMat, pineCount)
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2e4a2e, roughness: 0.95 })
    const pineFoliage = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 4.4, 7), pineMat, pineCount)
    pineFoliage.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(pineCount * 3), 3)
    pineTrunks.castShadow = SHADOW_DIET.trunks
    pineFoliage.castShadow = true
    let pines = 0
    for (let k = 0; k < pineCount; k++) {
      // Resample (never skip: a skipped instance would be an identity matrix
      // at the world origin) until the pine is off the mountain road.
      let p = this.track.pointAt(0)
      let side = 1
      let off = 14
      let pos = p.clone()
      for (let attempt = 0; attempt < 6; attempt++) {
        const t = this.sampleTierWeightedT()
        p = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        side = this.rngVeg() < 0.5 ? 1 : -1
        off = 14 + this.rngVeg() * 55
        pos = p.clone().addScaledVector(normal, side * off)
        // The hole is centred on the CHORD, not the track: with the curve
        // 16.61 units off the chord, a plant at track-offset 30 could still
        // sit inside the ±26 opening. 44 − 16.61 = 27.4 > 26 clears it.
        if (GFX.quietJourney && quietJourneyReserved(this.track, t, off, 5)) continue
        if (this.track.trenchDepthAt(t) > 0.25 && off < 44) continue // over the trench hole
        if (!this.isNearRoad(pos.x, pos.z, 6.5)) break
      }
      const scale = 0.7 + this.rngVeg() * 0.9

      const groundY = groundHeightAt(p.y, side * off)

      // Drafted, then planted at the next free slot or dropped (a pine in a
      // station shell: Kawasaki's pipe rack had one). Its tint dice are rolled
      // either way; the pool is packed, so a dropped pine leaves no hole.
      const draft = this.draft.begin()
      dummy.position.set(pos.x, groundY + 1.3 * scale - 0.1, pos.z)
      dummy.scale.setScalar(scale)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      draft.part(dummy, 0.32 * scale, groundY, groundY + 2.6 * scale)

      // The cone's base used to sit ON the trunk's top (2.6 up, the trunk's
      // own top at 2.5): a dark cone hovering on a hairline trunk, which the
      // platform camera read as floating (cctv-11, Fukuoka). With the D2-3
      // crown fix the cone comes down over the trunk to 1.4: the trunk runs
      // up into it, and 1.4 of it shows.
      const coneBase = GFX.crowns ? 1.4 : 2.6
      dummy.position.set(pos.x, groundY + (coneBase + 2.2) * scale, pos.z)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      draft.part(dummy, 1.6 * scale, groundY + coneBase * scale, groundY + (coneBase + 4.4) * scale)
      tint.setHSL(0.32 + this.rngVeg() * 0.05, 0.32, 0.2 + this.rngVeg() * 0.1)
      if (draft.refusedBy(this.shells)) {
        this.refuse('pine-trunks')
        continue
      }
      // …nor through a block of the urban fabric (D2-2), built before us: its
      // crown may not cross a wall. Dropped after every die, like the shells.
      if (fabricBlocks(pos.x, pos.z, 1.6 * scale)) continue
      pineTrunks.setMatrixAt(pines, draft.matrix(0))
      pineFoliage.setMatrixAt(pines, draft.matrix(1))
      pineFoliage.setColorAt(pines, tint)
      pines++
    }
    pineTrunks.count = pines
    pineFoliage.count = pines
    pineTrunks.instanceMatrix.needsUpdate = true
    pineFoliage.instanceMatrix.needsUpdate = true
    if (pineFoliage.instanceColor) pineFoliage.instanceColor.needsUpdate = true
        tagGroup(pineTrunks, 'pine-trunks')
    tagGroup(pineFoliage, 'pine-foliage')
    this.scene.add(pineTrunks, pineFoliage)
    this.seasonalPools.push(registerPool('pine', pineFoliage.instanceColor!))

    // ——— Low scrub: flattened bushes scattered in the band beyond the worn
    // corridor — filler texture that keeps the mid-ground from reading as
    // bare billiard felt, weighted toward quiet zones like the pines.
    const scrubCount = 520
    const scrubMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 })
    this.scrubMat = scrubMat
    // Lumpy, not spherical: perfect balls showed their intersection seams
    // wherever two bushes overlapped; noised lumps melt into one mass.
    const scrub = new THREE.InstancedMesh(makeLumpySphereGeometry(1, 6, 5), scrubMat, scrubCount)
    scrub.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(scrubCount * 3), 3)
    let bushes = 0
    for (let k = 0; k < scrubCount; k++) {
      // Same resample-not-skip rule as the pines (see above).
      let p = this.track.pointAt(0)
      let side = 1
      let off = 12
      let pos = p.clone()
      let bushT = 0
      for (let attempt = 0; attempt < 6; attempt++) {
        const t = this.sampleTierWeightedT()
        bushT = t
        p = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        side = this.rngVeg() < 0.5 ? 1 : -1
        // Bias density toward the track: sqrt pushes samples inward.
        off = 12 + Math.sqrt(this.rngVeg()) * 55
        pos = p.clone().addScaledVector(normal, side * off)
        if (GFX.quietJourney && quietJourneyReserved(this.track, t, off, 5)) continue
        if (this.track.trenchDepthAt(t) > 0.25 && off < 44) continue // over the trench hole (chord-measured, see Game.ts)
        if (!this.isNearRoad(pos.x, pos.z, 5.5)) break
      }
      const scrubY = groundHeightAt(p.y, side * off) + 0.1
      dummy.position.set(pos.x, scrubY, pos.z)
      dummy.scale.set(0.5 + this.rngVeg() * 0.9, 0.2 + this.rngVeg() * 0.3, 0.5 + this.rngVeg() * 0.9)
      dummy.rotation.set(0, this.rngVeg() * Math.PI, 0)
      dummy.updateMatrix()
      tint.setHSL(0.22 + this.rngVeg() * 0.13, 0.3 + this.rngVeg() * 0.18, 0.18 + this.rngVeg() * 0.14)
      // Same packing as the pines: a bush in a station shell is rolled and dropped.
      const draft = this.draft.begin()
      draft.part(dummy, Math.max(dummy.scale.x, dummy.scale.z), scrubY - dummy.scale.y, scrubY + dummy.scale.y)
      if (draft.refusedBy(this.shells)) {
        this.refuse('scrub')
        continue
      }
      // A bush whose root is inside a fabric block (D2-2) is a bush in a shop.
      if (fabricBlocks(pos.x, pos.z, 0)) continue
      // A bush is a plant: on a mineral district's paving it is no longer
      // scrub, it is a pale flattened lump with no contact shadow, and the
      // grey platform camera read it as a spindle floating over the ground
      // (blind test, Fukuoka; seven judges of seven). Dropped AFTER every die
      // of this instance is rolled, so the vegetation stream — and every bush
      // after it — is the same as before.
      if (this.mineralGroundAt(bushT)) continue
      scrub.setMatrixAt(bushes, dummy.matrix)
      scrub.setColorAt(bushes, tint)
      bushes++
    }
    scrub.count = bushes
    scrub.instanceMatrix.needsUpdate = true
    if (scrub.instanceColor) scrub.instanceColor.needsUpdate = true
        tagGroup(scrub, 'scrub')
    this.scene.add(scrub)
    this.seasonalPools.push(registerPool('scrub', scrub.instanceColor!))
  }

  /**
   * Shitamachi house rows, rebuilt "japonés a tope": every house is composed
   * from shared instanced pools — chamfered wall blocks (no more perfect
   * boxes), three roof silhouettes (kirizuma gable, yosemune hip, and their
   * irimoya stack), ridge caps, low block-wall fences with a gated entry
   * (mini roof over the gate), engawa porches with posts on the garden
   * archetypes, L-plans and two-story volumes. Entrances face the track so
   * the cab actually sees gates and porches. Still ~a dozen draw calls for
   * all 500 houses.
   */
  private buildHouseRows() {
    const dummy = new THREE.Object3D()
    dummy.rotation.order = 'YXZ' // yaw first, then the awning pitch
    const tint = new THREE.Color()
    const houseCount = STATIONS.reduce((n, st) => n + HOUSE_ROWS.perTier[st.theme.tier], 0)

    // ——— Unit geometries ———
    // Chamfered wall block: 22 triangles — vertical edges bevelled, a lid,
    // no floor. BoxGeometry-style per-face UVs keep the window texture flat.
    // (houseWall.ts has what the 108-triangle rounded box it replaces was
    // spending the other 86 on.)
    const wallArrays = buildHouseWallArrays()
    const wallGeo = new THREE.BufferGeometry()
    // A name and parameters the way three's own geometries carry them: the
    // semantic fingerprint keys each record on `type(parameters)`, and a
    // bare 'BufferGeometry' would let the block's shape change unnoticed.
    Object.assign(wallGeo, {
      type: 'HouseWallGeometry',
      parameters: { chamfer: HOUSE_WALL_CHAMFER, flatU0: HOUSE_WALL_FLAT_U0, flatU1: HOUSE_WALL_FLAT_U1 },
    })
    wallGeo.setAttribute('position', new THREE.BufferAttribute(wallArrays.position, 3))
    wallGeo.setAttribute('normal', new THREE.BufferAttribute(wallArrays.normal, 3))
    wallGeo.setAttribute('uv', new THREE.BufferAttribute(wallArrays.uv, 2))
    wallGeo.setIndex(new THREE.BufferAttribute(wallArrays.index, 1))
    // One style per wall block, filled in as the houses are placed.
    const wallStyle = new Float32Array(houseCount * 2)
    // And how far each block reaches below its house's ground (the slope spread).
    const wallSpread = new Float32Array(houseCount * 2)

    // Kirizuma gable prism (unit, scaled per instance), CLOSED underneath —
    // the open soffit let you see straight through the eaves into backfaces.
    const gableGeo = new THREE.BufferGeometry()
    const hw = 0.62 // slight eave overhang beyond the unit wall
    const gableVerts = new Float32Array([
      // front gable triangle
      -hw, 0, 0.62, hw, 0, 0.62, 0, 0.5, 0.62,
      // back gable triangle
      hw, 0, -0.62, -hw, 0, -0.62, 0, 0.5, -0.62,
      // left slope
      -hw, 0, 0.62, 0, 0.5, 0.62, 0, 0.5, -0.62, -hw, 0, 0.62, 0, 0.5, -0.62, -hw, 0, -0.62,
      // right slope
      hw, 0, 0.62, hw, 0, -0.62, 0, 0.5, -0.62, hw, 0, 0.62, 0, 0.5, -0.62, 0, 0.5, 0.62,
      // soffit (underside, facing down)
      -hw, 0, 0.62, -hw, 0, -0.62, hw, 0, -0.62, -hw, 0, 0.62, hw, 0, -0.62, hw, 0, 0.62,
    ])
    const gableUvs = new Float32Array([
      0, 0, 0.25, 0, 0.125, 0.2,
      0, 0, 0.25, 0, 0.125, 0.2,
      0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0,
      0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
      0, 0, 0, 0.1, 0.1, 0.1, 0, 0, 0.1, 0.1, 0.1, 0,
    ])
    gableGeo.setAttribute('position', new THREE.BufferAttribute(gableVerts, 3))
    gableGeo.setAttribute('uv', new THREE.BufferAttribute(gableUvs, 2))
    gableGeo.computeVertexNormals()

    // Yosemune hip roof: four slopes meeting a short ridge — same winding
    // and eave conventions as the gable so both read as one tile family.
    const hipGeo = (() => {
      const hx = 0.66
      const hz = 0.66
      const rz = 0.26 // half-length of the top ridge
      const h = 0.5
      const v = new Float32Array([
        // front hip triangle (+z)
        -hx, 0, hz, hx, 0, hz, 0, h, rz,
        // back hip triangle (-z)
        hx, 0, -hz, -hx, 0, -hz, 0, h, -rz,
        // left slope
        -hx, 0, hz, 0, h, rz, 0, h, -rz, -hx, 0, hz, 0, h, -rz, -hx, 0, -hz,
        // right slope
        hx, 0, hz, hx, 0, -hz, 0, h, -rz, hx, 0, hz, 0, h, -rz, 0, h, rz,
        // soffit
        -hx, 0, hz, -hx, 0, -hz, hx, 0, -hz, -hx, 0, hz, hx, 0, -hz, hx, 0, hz,
      ])
      const uv = new Float32Array([
        0, 0, 1, 0, 0.5, 0.8,
        0, 0, 1, 0, 0.5, 0.8,
        0, 0, 0.3, 1, 0.7, 1, 0, 0, 0.7, 1, 1, 0,
        0, 0, 1, 0, 0.7, 1, 0, 0, 0.7, 1, 0.3, 1,
        0, 0, 0, 0.1, 0.1, 0.1, 0, 0, 0.1, 0.1, 0.1, 0,
      ])
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(v, 3))
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      g.computeVertexNormals()
      return g
    })()

    const windowTex = (() => {
      // Tiny warm-window texture; alpha in the emissive map is each window's
      // personal dusk switch-on threshold (see applyProgressiveWindows).
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      const ctx = canvas.getContext('2d')!
      // Light base: the map multiplies against per-instance wall tones AND
      // scene light, so a mid-gray here turned every shaded facade to mud.
      ctx.fillStyle = '#c7bfb2'
      ctx.fillRect(0, 0, 64, 64)
      const em = document.createElement('canvas')
      em.width = em.height = 64
      const emCtx = em.getContext('2d')!
      emCtx.clearRect(0, 0, 64, 64)
      for (const [x, y] of [[10, 22], [38, 22]]) {
        ctx.fillStyle = '#3a3f46'
        ctx.fillRect(x, y, 16, 20)
        if (this.rngHouses() < 0.75) {
          emCtx.fillStyle = `rgba(255,223,158,${(0.08 + this.rngHouses() * 0.9).toFixed(3)})`
          emCtx.fillRect(x, y, 16, 20)
        }
      }
      const map = new THREE.CanvasTexture(canvas)
      map.colorSpace = THREE.SRGBColorSpace
      const emissiveMap = new THREE.CanvasTexture(em)
      emissiveMap.colorSpace = THREE.SRGBColorSpace
      emissiveMap.generateMipmaps = false
      emissiveMap.minFilter = THREE.LinearFilter
      return { map, emissiveMap }
    })()

    // The 0.2.3 tile above is still painted under the EDI-03 walls, on
    // purpose: it draws three or four `rngHouses` dice (the second only for a
    // lit window) BEFORE the first house is placed, and dropping them would
    // reshuffle all ~470 houses. Painting it costs two 64² canvases; unused,
    // they are never uploaded. `?houses=legacy` wears it again.
    if (GFX.houseArt) {
      this.houseWindowMat = makeHouseWallMaterial()
    } else {
      this.houseWindowMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: windowTex.map,
        emissive: 0xffffff,
        emissiveMap: windowTex.emissiveMap,
        emissiveIntensity: 1.1,
        roughness: 0.9,
      })
      applyProgressiveWindows(this.houseWindowMat)
    }

    // ——— Instanced pools (capacities cover the worst-case archetype mix) ———
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, colored = true, shadows = true) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap)
      if (colored) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
      if (shadows) mesh.castShadow = true
      return mesh
    }
    const walls = mk(wallGeo, this.houseWindowMat, houseCount * 2)
    walls.receiveShadow = true
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeRoofTileTexture(), roughness: 0.8 })
    const gables = mk(gableGeo, roofMat, houseCount * 3)
    const hips = mk(hipGeo, roofMat, houseCount)
    const ridgeCapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 })
    const ridgeCaps = mk(new THREE.BoxGeometry(1, 1, 1), ridgeCapMat, houseCount, true, SHADOW_DIET.houseTrim)
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x2e2622, roughness: 0.8 })
    const doors = mk(new THREE.PlaneGeometry(0.95, 1.9), doorMat, houseCount, false, false)
    // Block-wall fences (some wooden), the gated entrance's posts, and the
    // engawa porch: deck, posts and a lean-to awning.
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })
    const fences = mk(new THREE.BoxGeometry(1, 1, 1), fenceMat, houseCount * 4, true, SHADOW_DIET.fences)
    const gatePosts = mk(new THREE.BoxGeometry(0.22, 1.15, 0.22), fenceMat, houseCount * 2, true, SHADOW_DIET.thinPosts)
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.85 })
    const decks = mk(new THREE.BoxGeometry(1, 0.2, 1.1), woodMat, houseCount, false, SHADOW_DIET.houseTrim)
    const deckPosts = mk(new THREE.CylinderGeometry(0.055, 0.055, 1, 5), woodMat, houseCount * 3, false, SHADOW_DIET.thinPosts)
    const awningMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
    // A 7 cm slab under an eave that already casts: its shadow lands on the wall it hangs from, inside the eave's own.
    const awnings = mk(new THREE.BoxGeometry(1, 0.07, 1), awningMat, houseCount, true, SHADOW_DIET.houseTrim)
    // Packed-earth path from the gate to the front door — the one stroke
    // that says somebody walks in and out of here every day (Aiko).
    const pathGeo = new THREE.PlaneGeometry(1, 1)
    pathGeo.rotateX(-Math.PI / 2)
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xb5a284, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    const paths = mk(pathGeo, pathMat, houseCount, false, false)
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 })
    const TUFTS_PER_HOUSE = 4
    // 5×3 sphere: a grass blob needs no more — halves the pool's triangles.
    const tufts = mk(new THREE.SphereGeometry(1, 5, 3), tuftMat, houseCount * TUFTS_PER_HOUSE, true, false)

    const wallTones = [0xcfc4b0, 0xbfb6a6, 0xd8d2c4, 0xa89c8a, 0xc4b8b0, 0xb0a898, 0xd6cbb2]
    const roofTones = [0x3a4453, 0x46424a, 0x54423a, 0x3d4a42, 0x424b58, 0x5a3a30, 0x2e3a4e]
    const fenceTones = [0xb3ac9c, 0xa8a294, 0xbfb8a9]
    const woodFence = 0x6b4a33

    // Pool cursors.
    let iWall = 0
    let iGable = 0
    let iHip = 0
    let iRidge = 0
    let iDoor = 0
    let iFence = 0
    let iGatePost = 0
    let iDeck = 0
    let iDeckPost = 0
    let iAwning = 0
    let iPath = 0
    let houseIdx = 0

    for (let s = 0; s < N; s++) {
      const station = STATIONS[s]
      const here = HOUSE_ROWS.perTier[station.theme.tier]
      if (here <= 0) continue
      const markerA = this.track.markerFor(s).tFraction
      const markerB = this.track.markerFor((s + 1) % N).tFraction
      const span = ((markerB - markerA + 1) % 1) || 0.02
      for (let k = 0; k < here; k++) {
        // Keep clear of the platform zone at the segment's start.
        const t = markerA + span * (0.18 + 0.72 * ((k + 0.5) / here))
        const p = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        const side = k % 2 === 0 ? 1 : -1
        const off = 16.5 + this.rngHouses() * 16
        const pos = p.clone().addScaledVector(normal, side * off)
        if (this.isNearRoad(pos.x, pos.z, 10)) continue
        // Where every pool stood before this house: if the plot turns out
        // to be authored ground (decided at the bottom, once the whole
        // footprint is known) the house is taken back by rewinding to here.
        const mWall = iWall, mGable = iGable, mHip = iHip, mRidge = iRidge, mDoor = iDoor, mFence = iFence
        const mGatePost = iGatePost, mDeck = iDeck, mDeckPost = iDeckPost, mAwning = iAwning, mPath = iPath
        const w = 5 + this.rngHouses() * 3.5
        const d = 5 + this.rngHouses() * 3.5
        // Most entrances FACE THE TRACK (local +Z toward the rails) — the
        // fences, gates and engawa exist to be seen from the cab — but ~30%
        // turn their backs, because from a real Tokyo train you mostly see
        // rears and laundry lines, not a parade of front doors (Haruto).
        const backTurned = this.rngHouses() < 0.3
        const yaw = Math.atan2(-side * normal.x, -side * normal.z) + (this.rngHouses() - 0.5) * 0.24 + (backTurned ? Math.PI : 0)
        const sinY = Math.sin(yaw)
        const cosY = Math.cos(yaw)
        // On the hill flanks a footprint this size spans real height: probe
        // the terrain under the edges too, and let the DOWNHILL spread grow
        // the volumes underground — a half-buried uphill wall looks like a
        // cut, a floating downhill corner just looks broken (Rubén's call).
        const gCenter = groundHeightAt(p.y, side * off)
        const half = Math.max(w, d) * 0.5 + 1
        const tHalfFrac = half / this.track.getLength()
        const gMin = Math.min(
          gCenter,
          groundHeightAt(p.y, side * off - half),
          groundHeightAt(p.y, side * off + half),
          groundHeightAt(this.track.pointAt(t + tHalfFrac).y, side * off),
          groundHeightAt(this.track.pointAt(t - tHalfFrac).y, side * off),
        )
        const spread = THREE.MathUtils.clamp(gCenter - gMin, 0, 4)
        const GROUND_Y = gCenter - 0.06

        // Local-frame placement helper: rotates (lx,lz) by the house yaw.
        const put = (
          mesh: THREE.InstancedMesh, index: number,
          lx: number, ly: number, lz: number,
          sx: number, sy: number, sz: number,
          ry = 0, rx = 0,
        ) => {
          dummy.position.set(pos.x + lx * cosY + lz * sinY, GROUND_Y + ly, pos.z - lx * sinY + lz * cosY)
          dummy.scale.set(sx, sy, sz)
          dummy.rotation.set(rx, yaw + ry, 0)
          dummy.updateMatrix()
          if (import.meta.env.DEV && index >= mesh.instanceMatrix.count) throw new Error(`Scenery: casa ${houseIdx}, instancia ${index} sin espacio`)
          mesh.setMatrixAt(index, dummy.matrix)
        }

        const wallTone = wallTones[Math.floor(this.rngHouses() * wallTones.length)]
        const roofTone = roofTones[Math.floor(this.rngHouses() * roofTones.length)]
        // Which wall variant this house wears: read off the zone it stands
        // in, never rolled — a die here would shift every house after it.
        const wallStyleHere = HOUSE_STYLE[this.tierAtT(t)]
        const setRoofTint = (mesh: THREE.InstancedMesh, i: number, mul = 1.7) => {
          mesh.setColorAt(i, tint.setHex(roofTone).multiplyScalar(mul))
        }

        // ——— Archetype mix ———
        const archRoll = this.rngHouses()
        const arch = archRoll < 0.42 ? 'gable' : archRoll < 0.62 ? 'lplan' : archRoll < 0.78 ? 'nikai' : 'engawa'
        const twoStory = arch === 'nikai'
        const h = (3.1 + this.rngHouses() * 1.0) * (twoStory ? 1.72 : 1)
        const mainW = arch === 'nikai' ? w * 0.86 : w
        const mainD = arch === 'nikai' ? d * 0.86 : d

        // Main volume, stretched down by the slope spread so its downhill
        // face reaches the ground. Tones lifted ~20%: the entrance facades
        // face the track (away from the southern sun much of the day) and
        // unlifted they all sat in murk.
        const hEff = h + spread
        put(walls, iWall, 0, h - hEff / 2, 0, mainW, hEff, mainD)
        walls.setColorAt(iWall, tint.setHex(wallTone).multiplyScalar(1.2))
        wallStyle[iWall] = wallStyleHere
        wallSpread[iWall] = spread
        iWall++

        // Roof + ridge for the main volume.
        const roofScaleY = (twoStory ? h * 0.3 : h * 0.55) * (0.9 + this.rngHouses() * 0.2)
        if (arch === 'gable' || arch === 'lplan') {
          put(gables, iGable, 0, h - 0.12, 0, mainW, roofScaleY, mainD)
          setRoofTint(gables, iGable)
          iGable++
          put(ridgeCaps, iRidge, 0, h - 0.12 + roofScaleY * 0.5, 0, 0.5, 0.22, mainD * 1.27)
          ridgeCaps.setColorAt(iRidge, tint.setHex(roofTone).multiplyScalar(0.85))
          iRidge++
        } else {
          // Yosemune hip; the two-story version stacks a small gable on top
          // of it — the irimoya silhouette.
          put(hips, iHip, 0, h - 0.12, 0, mainW, roofScaleY, mainD)
          setRoofTint(hips, iHip)
          iHip++
          if (twoStory) {
            put(gables, iGable, 0, h - 0.12 + roofScaleY * 0.55, 0, mainW * 0.5, roofScaleY * 0.75, mainD * 0.62)
            setRoofTint(gables, iGable)
            iGable++
            put(ridgeCaps, iRidge, 0, h - 0.12 + roofScaleY * 0.55 + roofScaleY * 0.75 * 0.5, 0, 0.4, 0.18, mainD * 0.62 * 1.27)
            ridgeCaps.setColorAt(iRidge, tint.setHex(roofTone).multiplyScalar(0.85))
            iRidge++
          }
        }

        // L-plan wing: a lower volume to one flank, ridge turned 90°.
        let wingReach = 0 // signed, along the house's own X: how far the wing's outer wall is from the centre
        if (arch === 'lplan') {
          const wingSide = this.rngHouses() < 0.5 ? 1 : -1
          const wingW = mainW * 0.55
          wingReach = wingSide * (mainW / 2 + wingW - 0.35)
          const wingH = h * 0.74
          const wingD = mainD * 0.62
          const wingX = wingSide * (mainW / 2 + wingW / 2 - 0.35)
          const wingZ = mainD * 0.12
          const wingHEff = wingH + spread
          put(walls, iWall, wingX, wingH - wingHEff / 2, wingZ, wingW, wingHEff, wingD)
          walls.setColorAt(iWall, tint.setHex(wallTone).multiplyScalar(1.14))
          wallStyle[iWall] = wallStyleHere
          wallSpread[iWall] = spread
          iWall++
          put(gables, iGable, wingX, wingH - 0.1, wingZ, wingD, wingH * 0.5, wingW, Math.PI / 2)
          setRoofTint(gables, iGable)
          iGable++
        }

        // Engawa porch: raised wooden deck along the front, posts, and a
        // lean-to awning hanging off the wall above it.
        if (arch === 'engawa' || (arch === 'nikai' && this.rngHouses() < 0.5)) {
          const deckW = mainW * 0.86
          const deckZ = mainD / 2 + 0.62
          put(decks, iDeck, 0, 0.42, deckZ, deckW, 1, 1)
          iDeck++
          for (let dp = 0; dp < 3; dp++) {
            put(deckPosts, iDeckPost, (dp - 1) * deckW * 0.44, 0.9 - spread / 2, deckZ + 0.42, 1, 1.8 + spread, 1)
            iDeckPost++
          }
          put(awnings, iAwning, 0, Math.min(h - 0.5, 2.5), deckZ - 0.1, deckW + 0.5, 1, 1.6, 0, 0.34)
          awnings.setColorAt(iAwning, tint.setHex(roofTone).multiplyScalar(1.1))
          iAwning++
        }

        // Front door, centered on the entrance face.
        put(doors, iDoor, 0, 0.95, mainD / 2 + 0.03, 1, 1, 1)
        iDoor++

        // Gate→door path, only where the yard sits on near-flat ground (a
        // rigid quad across a slope would hover or knife in).
        if (spread < 0.4) {
          const pathLen = 2.2 // wall face → gate line (1.9) plus a lip under the door
          put(paths, iPath, 0, 0.05, mainD / 2 + pathLen / 2 - 0.3, 1.15, 1, pathLen)
          iPath++
        }

        // ——— The yard: block wall + gate, the detail Rubén asked for by
        // name. Front fence flanks a gate gap in front of the door; short
        // returns run down both sides.
        const fx = mainW / 2 + 1.7
        const fz = mainD / 2 + 1.9
        const gateHalf = 0.85
        const frontLen = fx - gateHalf
        const fenceTone = this.rngHouses() < 0.25 ? woodFence : fenceTones[Math.floor(this.rngHouses() * fenceTones.length)]
        const fenceH = 0.75 + this.rngHouses() * 0.25
        const fenceHEff = fenceH + spread // walls of the yard follow the house underground
        // Front-left / front-right of the gate.
        put(fences, iFence, -(gateHalf + frontLen / 2), fenceH - fenceHEff / 2, fz, frontLen, fenceHEff, 0.14)
        fences.setColorAt(iFence, tint.setHex(fenceTone))
        iFence++
        put(fences, iFence, gateHalf + frontLen / 2, fenceH - fenceHEff / 2, fz, frontLen, fenceHEff, 0.14)
        fences.setColorAt(iFence, tint.setHex(fenceTone))
        iFence++
        // Side returns.
        for (const sideX of [-fx, fx]) {
          put(fences, iFence, sideX, fenceH - fenceHEff / 2, fz - fz * 0.55, 0.14, fenceHEff, fz * 1.1)
          fences.setColorAt(iFence, tint.setHex(fenceTone).multiplyScalar(0.94))
          iFence++
        }
        // Gate posts + the little kirizuma roof over the gate.
        for (const gp of [-gateHalf, gateHalf]) {
          put(gatePosts, iGatePost, gp, 0.58 - spread / 2, fz, 1, 1 + spread / 1.15, 1)
          gatePosts.setColorAt(iGatePost, tint.setHex(fenceTone).multiplyScalar(0.85))
          iGatePost++
        }
        put(gables, iGable, 0, 1.2, fz, 2.3, 0.5, 0.8)
        setRoofTint(gables, iGable, 1.5)
        iGable++

        // Scruffy grass ring at the foundation.
        for (let g = 0; g < TUFTS_PER_HOUSE; g++) {
          const ti2 = houseIdx * TUFTS_PER_HOUSE + g
          const ang = this.rngHouses() * Math.PI * 2
          put(
            tufts, ti2,
            (mainW / 2 + 0.35) * Math.cos(ang), 0.12, (mainD / 2 + 0.35) * Math.sin(ang),
            0.3 + this.rngHouses() * 0.35, 0.14 + this.rngHouses() * 0.16, 0.3 + this.rngHouses() * 0.35,
            this.rngHouses() * Math.PI,
          )
          tint.setHSL(0.25 + this.rngHouses() * 0.09, 0.32 + this.rngHouses() * 0.15, 0.2 + this.rngHouses() * 0.12)
          tufts.setColorAt(ti2, tint)
        }

        // Authored ground (tracksideClearance.ts): the 0.2.1 and 0.2.3 art
        // passes built their own edge of town on part of this band, and a
        // house dealt onto it stands INSIDE their geometry. Such a house is
        // un-built — but only now, after every one of its dice has been
        // rolled exactly as before: skipping the rolls instead would hand
        // them to the next house and reshuffle every row after this one.
        // Rewinding the cursors (and not counting the house, which is what
        // indexes its tufts) lets the next house overwrite what was written.
        //
        // The footprint is the yard — fence to fence, plus the wing where
        // there is one — laid along the track. The house's own +X runs
        // against the direction of travel on the right-hand side and with it
        // on the left; a back-turned house is the same thing rotated half a
        // turn, which also swings its front yard to the far side.
        const toAhead = (backTurned ? 1 : -1) * side
        const yardFront = fz + HOUSE_YAW_SLACK
        const yardBack = mainD * 0.62 + HOUSE_YAW_SLACK // the eave overhang
        // The StationKit shells are authored ground too (stationShells.ts):
        // a building or vignette past the slab's ends. Asked with the disc
        // that holds the whole yard in any yaw — same rewind as above.
        const houseReach = Math.hypot(Math.max(fx, Math.abs(wingReach)) + HOUSE_YAW_SLACK, Math.max(yardFront, yardBack))
        const inShell = this.shells.propBlocked(pos.x, pos.z, houseReach)
        if (inShell) this.refuse('house-walls')
        if (
          inShell ||
          (GFX.quietJourney && quietJourneyReserved(this.track, t, off, houseReach)) ||
          onAuthoredGround({
            segment: s,
            segmentLength: span * this.track.getLength(),
            fraction: 0.18 + 0.72 * ((k + 0.5) / here),
            side: side as 1 | -1,
            alongAhead: Math.max(fx, wingReach * toAhead) + HOUSE_YAW_SLACK,
            alongBack: Math.max(fx, -wingReach * toAhead) + HOUSE_YAW_SLACK,
            near: off - (backTurned ? yardBack : yardFront),
            far: off + (backTurned ? yardFront : yardBack),
          })
        ) {
          iWall = mWall
          iGable = mGable
          iHip = mHip
          iRidge = mRidge
          iDoor = mDoor
          iFence = mFence
          iGatePost = mGatePost
          iDeck = mDeck
          iDeckPost = mDeckPost
          iAwning = mAwning
          iPath = mPath
          continue
        }
        houseIdx++
        // For the windbreaks (groveLayout.ts): where the house and its yard stand. No dice.
        this.groveHouses.push({ x: pos.x, z: pos.z, reach: houseReach, t, off: side * off })
      }
    }

    walls.count = iWall
    gables.count = iGable
    hips.count = iHip
    ridgeCaps.count = iRidge
    doors.count = iDoor
    fences.count = iFence
    gatePosts.count = iGatePost
    decks.count = iDeck
    deckPosts.count = iDeckPost
    awnings.count = iAwning
    paths.count = iPath
    tufts.count = houseIdx * TUFTS_PER_HOUSE
    // The style rides with the wall as a per-instance attribute — on the
    // geometry, since an InstancedMesh only owns a matrix and a colour (the
    // sectoriser re-packs it along with them). And because the fingerprint
    // reads neither a material nor a custom attribute, the walls hand it
    // their whole per-instance record as a seed table: matrix and colour
    // exactly as the instance buffers hold them, plus the style.
    wallGeo.setAttribute(HOUSE_STYLE_ATTRIBUTE, new THREE.InstancedBufferAttribute(wallStyle.slice(0, iWall), 1))
    wallGeo.setAttribute(HOUSE_SPREAD_ATTRIBUTE, new THREE.InstancedBufferAttribute(wallSpread.slice(0, iWall), 1))
    const wallRecords = new Float32Array(iWall * HOUSE_WALL_RECORD)
    for (let i = 0; i < iWall; i++) {
      const o = i * HOUSE_WALL_RECORD
      wallRecords.set((walls.instanceMatrix.array as Float32Array).subarray(i * 16, i * 16 + 16), o)
      wallRecords.set((walls.instanceColor!.array as Float32Array).subarray(i * 3, i * 3 + 3), o + 16)
      wallRecords[o + 19] = wallStyle[i]
    }
    walls.userData.seedTable = wallRecords
    // Named one by one rather than as a bare list: these twelve are the pools
    // the ring sectorisation will split, and the name is the contract that
    // keeps the semantic hash steady across the split.
    const pools: [THREE.InstancedMesh, string][] = [
      [walls, 'house-walls'],
      [gables, 'house-gables'],
      [hips, 'house-hips'],
      [ridgeCaps, 'house-ridge-caps'],
      [doors, 'house-doors'],
      [fences, 'house-fences'],
      [gatePosts, 'house-gate-posts'],
      [decks, 'house-decks'],
      [deckPosts, 'house-deck-posts'],
      [awnings, 'house-awnings'],
      [paths, 'house-paths'],
      [tufts, 'house-tufts'],
    ]
    for (const [mesh, group] of pools) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      this.scene.add(tagGroup(mesh, group))
    }
    // Winter snow-caps every roof surface; the foundation tufts dry with the fields.
    this.seasonalPools.push(registerPool('roof', gables.instanceColor!))
    this.seasonalPools.push(registerPool('roof', hips.instanceColor!))
    this.seasonalPools.push(registerPool('roof', ridgeCaps.instanceColor!))
    this.seasonalPools.push(registerPool('roof', awnings.instanceColor!))
    this.seasonalPools.push(registerPool('scrub', tufts.instanceColor!))
  }

  /**
   * Utility poles with crossarms and gently sagging wires on the inner side
   * of the loop — the signature clutter of every Tokyo street. Wires are one
   * LineSegments batch; poles/arms are instanced.
   */
  private buildUtilityPoles() {
    // Where each pole stands (inner side at -9, opposite the catenary masts
    // at +5.6) is decided in poleLayout.ts: the platform clearance test
    // measures that same list, so it cannot drift from this.
    // The poles that stood in a left-door platform step back behind it, with
    // the neighbours whose wires would otherwise cut across its canopy
    // (WP-P); `?poles=legacy` keeps 0.2.3's line.
    // …and clear of the station shells, which reach further back than the
    // slab (a kit building stands out to x 21–24.5, where `outer + 4` put
    // the displaced poles): see stationShells.ts.
    const stops = GFX.poleClearance ? platformStops(this.track) : []
    const shells = GFX.poleClearance ? this.shells : undefined
    const occupied = GFX.poleClearance ? this.occupiedQuery() : undefined
    const layout = utilityPoles(this.track, stops, occupied, shells)
    if (GFX.poleClearance) {
      streetCableRoute(layout, t => GFX.quietJourney && quietJourneyReserved(this.track, t, 9, 22))
      const report = poleClearanceReport('utility', this.track, layout, stops, shells)
      enforcePoleClearance(report, import.meta.env.DEV)
      if (import.meta.env.DEV) document.documentElement.dataset.polesUtility = JSON.stringify(report)
    }
    const count = layout.length
    const poleH = 8.4

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5c554c, roughness: 0.9 })
    // Long enough that the feet sink just below the ground plane (-0.58).
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, poleH + 0.58, 6), poleMat, count)
    const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.09, 0.09), poleMat, count * 2)
    poles.castShadow = SHADOW_DIET.thinPosts

    const dummy = new THREE.Object3D()
    const tops: THREE.Vector3[] = []
    let visible = 0
    for (let i = 0; i < count; i++) {
      if (layout[i].buried) continue
      const t = layout[i].t
      const p = this.track.pointAt(t)
      const tangent = this.track.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      // Where the track dives into the trench the pole line jogs OUTWARD
      // around the cutting (the ground plane has a hole there now — a pole
      // planted at -9 would float over the open cut) and stays up at street
      // level: the wires visibly skirting the trench is exactly what a
      // Tokyo rail cutting looks like from above. (The -32 is the layout's.)
      const base = p.clone().addScaledVector(normal, layout[i].offset)
      base.y = Math.max(base.y, -0.02)
      // A pole moved behind a platform stands on the ground there, sunk the
      // same 0.1 under it that the old rule gave on the platform crown
      // (base − 0.58 with ground = track − 0.48). The wires hang from `tops`
      // below, so they follow it.
      if (layout[i].relocated) base.y = groundHeightAt(p.y, layout[i].offset) - POLE_CLEARANCE.footSink + 0.58
      dummy.position.set(base.x, base.y + (poleH - 0.58) / 2, base.z)
      dummy.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0)
      dummy.updateMatrix()
      poles.setMatrixAt(visible, dummy.matrix)

      for (let a = 0; a < 2; a++) {
        dummy.position.set(base.x, base.y + poleH - 0.5 - a * 0.7, base.z)
        dummy.updateMatrix()
        arms.setMatrixAt(visible * 2 + a, dummy.matrix)
      }
      tops[i] = new THREE.Vector3(base.x, base.y + poleH - 0.55, base.z)
      visible++
    }
    poles.count = visible
    arms.count = visible * 2
    poles.instanceMatrix.needsUpdate = true
    arms.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(poles, 'utility-poles'), tagGroup(arms, 'utility-arms'))

    // The existing pair runs through every district, even outside the short local feeders.
    const wirePts: number[] = []
    const SEGS = 5
    for (let i = 0; i < count; i++) {
      const a = tops[i]
      const b = tops[(i + 1) % count]
      if (!a || !b) continue
      for (let wire = 0; wire < 2; wire++) {
        const dy = -0.05 - wire * 0.65
        for (let sgm = 0; sgm < SEGS; sgm++) {
          const f0 = sgm / SEGS
          const f1 = (sgm + 1) / SEGS
          const sag0 = Math.sin(f0 * Math.PI) * 0.9
          const sag1 = Math.sin(f1 * Math.PI) * 0.9
          wirePts.push(
            THREE.MathUtils.lerp(a.x, b.x, f0), THREE.MathUtils.lerp(a.y, b.y, f0) - sag0 + dy, THREE.MathUtils.lerp(a.z, b.z, f0),
            THREE.MathUtils.lerp(a.x, b.x, f1), THREE.MathUtils.lerp(a.y, b.y, f1) - sag1 + dy, THREE.MathUtils.lerp(a.z, b.z, f1),
          )
        }
      }
    }
    if (GFX.showa && occupied) {
      const batch = new GeometryBatch({ finish: 'baked' })
      const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .84 })
      for (const run of streetWireRuns(this.track, layout, occupied, shells)) {
        addStreetWireRun(batch, this.track, layout, run, tops, wirePts)
        const geo = batch.finish()!
        const fittings = new THREE.Mesh(geo, metal)
        this.scene.add(tagGroup(fittings, 'utility-fittings'))
        const bounds = geo.boundingSphere!
        drawDistance.add(fittings, bounds.center, bounds.radius)
      }
    }
    const wireGeo = new THREE.BufferGeometry()
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3))
    const wires = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x14161a }))
    this.scene.add(tagGroup(wires, 'utility-wires'))
  }

  /**
   * What already stands on the ground when the utility line is laid — the
   * question poleLayout asks before it plants a pole displaced from a
   * platform (WP-P). Houses, trees, City's blocks and the platforms
   * themselves are all built before this line, so their instances ARE the
   * answer; nothing is re-derived from their dice.
   *
   * Each instance is its own oriented box; the query asks about the plan
   * and about how high the box reaches, because a wire may pass over a low
   * roof but not through a gable. Load time only, read-only: the scatter it
   * reads is not touched.
   */
  private occupiedQuery(): (x: number, z: number, radius: number, minTop: number) => boolean {
    // The ground-hugging pools (paths, tufts, petals, shadows) are left out:
    // a pole may stand on a garden path, not in a house — nor in a block of
    // the urban fabric (D2-2), which leaves the line a strip to stand in.
    const STANDING = /^(house-(walls|gables|hips|awnings|decks|deck-posts|fences|gate-posts|doors|ridge-caps)|pine-|sakura-trunks|canopy-cards|hill-(pines|trunks|walls)|coast-pine-|city-buildings-|city-fabric-|skyline-towers|platform-|approach-|level-crossings)/
    const CELL = 16
    const grid = new Map<string, { inv: THREE.Matrix4; m: THREE.Matrix4; box: THREE.Box3; top: number }[]>()
    const inst = new THREE.Matrix4()
    const world = new THREE.Box3()
    this.scene.updateMatrixWorld(true)
    this.scene.traverse((o) => {
      const mesh = o as THREE.InstancedMesh
      if (!mesh.isInstancedMesh) return
      let name: unknown
      for (let p: THREE.Object3D | null = mesh; p && name === undefined; p = p.parent) name = p.userData?.semanticGroup
      if (typeof name !== 'string' || !STANDING.test(name)) return
      const geo = mesh.geometry
      if (!geo.boundingBox) geo.computeBoundingBox()
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, inst)
        const m = inst.clone().premultiply(mesh.matrixWorld)
        world.copy(geo.boundingBox!).applyMatrix4(m)
        const entry = { inv: m.clone().invert(), m, box: geo.boundingBox!, top: world.max.y }
        for (let cx = Math.floor(world.min.x / CELL); cx <= Math.floor(world.max.x / CELL); cx++) {
          for (let cz = Math.floor(world.min.z / CELL); cz <= Math.floor(world.max.z / CELL); cz++) {
            const key = cx + ',' + cz
            const list = grid.get(key)
            if (list) list.push(entry)
            else grid.set(key, [entry])
          }
        }
      }
    })
    const local = new THREE.Vector3()
    const near = new THREE.Vector3()
    return (x, z, radius, minTop) => {
      for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx++) {
        for (let cz = Math.floor((z - radius) / CELL); cz <= Math.floor((z + radius) / CELL); cz++) {
          for (const e of grid.get(cx + ',' + cz) ?? []) {
            if (e.top <= minTop) continue
            // Closest point of the instance's own box to the query, height
            // set to the box's middle so only the plan distance counts.
            local.set(x, 0, z).applyMatrix4(e.inv)
            local.y = (e.box.min.y + e.box.max.y) / 2
            near.copy(local).clamp(e.box.min, e.box.max).applyMatrix4(e.m)
            if (Math.hypot(near.x - x, near.z - z) <= radius) return true
          }
        }
      }
      return false
    }
  }

  /**
   * Vertical neon signs clustered around downtown/youth/business stations —
   * pylon-mounted billboard columns that blaze at night. Where they go is
   * placeNeonSigns (neonAtlas.ts), which rolls the signage dice exactly as
   * this method always did. Since D2-3 they draw as ONE mesh over a six-cell
   * atlas; `?neonatlas=off` draws the six instanced pools of the candidate.
   */
  private buildNeonSigns() {
    // Each sign is a front/back pair of instances (rotated π) rather than a
    // DoubleSide plane, so the kanji never renders mirrored from behind.
    const placed = placeNeonSigns(this.track, this.shells, this.rngSignage, NEON_SIGNS.length)
    for (let r = 0; r < placed.shellRefusals; r++) this.refuse('neon-sign-poles')
    // The pylon the comment above always promised. The signs used to hang at
    // an ABSOLUTE height with nothing under them — dark planes nobody read by
    // day, until the night halos lit them up as a swarm of levitating lights
    // (Rubén, first lap after the ambience build). Centre-mounted pole,
    // double-faced banner: the standard Japanese pylon sign.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.85 })
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 1, 6), poleMat, (NEON_PER_DESIGN * NEON_SIGNS.length) / 2)
    placed.poles.forEach((m, i) => poles.setMatrixAt(i, m))
    const textures = NEON_SIGNS.map((design) => makeNeonSignTexture(design.text, design.bg, design.fg))
    const bannerGeometry = new THREE.PlaneGeometry(NEON_BANNER_W, NEON_BANNER_H)
    const neonMaterial = (map: THREE.Texture) => {
      const mat = new THREE.MeshStandardMaterial({
        map,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: 0.08,
        roughness: 0.6,
      })
      this.neonMats.push(mat)
      return mat
    }

    if (GFX.neonAtlas) {
      // One mesh, one material, one draw. The six pictures go into the atlas
      // (neonAtlas.ts: gutters of their own background, five levels built
      // cell by cell, so no level mixes two designs), and the six canvases
      // that painted them are never uploaded.
      const levels = paintNeonAtlasLevels(
        textures.map((t) => t.image as HTMLCanvasElement),
        NEON_SIGNS.map((d) => d.bg),
        (w, h) => {
          const c = document.createElement('canvas')
          c.width = w
          c.height = h
          return c
        },
      )
      for (const t of textures) t.dispose()
      const atlas = new THREE.CanvasTexture(levels[0] as HTMLCanvasElement)
      atlas.mipmaps = levels as unknown as HTMLCanvasElement[]
      atlas.generateMipmaps = false
      atlas.colorSpace = THREE.SRGBColorSpace
      atlas.needsUpdate = true
      const banners = new THREE.Mesh(fuseNeonBanners(placed.banners), neonMaterial(atlas))
      // What the fingerprint digests and the night halos read back: a plain
      // mesh would otherwise only hand them its identity transform.
      banners.userData.seedTable = neonRecords(placed.banners)
      banners.castShadow = GFX.shadowLegacy
      this.scene.add(tagGroup(banners, 'neon-signs'))
    } else {
      placed.banners.forEach((list, i) => {
        const mesh = new THREE.InstancedMesh(bannerGeometry, neonMaterial(textures[i]), NEON_PER_DESIGN)
        list.forEach((m, k) => mesh.setMatrixAt(k, m))
        mesh.count = list.length
        mesh.instanceMatrix.needsUpdate = true
        // Grounded things throw shadows — that anchor is half of what makes
        // the pylons read as planted rather than parked (Rubén's audit ask).
        // Since 0.2.4 ONE proxy casts for all six designs (below): each design
        // pool spans the ring, so each was a draw in every shadow pass.
        mesh.castShadow = GFX.shadowLegacy
        // One group per DESIGN, not one for all the neon: the designs share a
        // geometry and differ only by texture, so a single name would let an
        // instance move between designs without the hash noticing.
        this.scene.add(tagGroup(mesh, `neon-signs-${i}`))
      })
    }
    // The banners' shadow, in one draw instead of six. The designs share a
    // geometry and differ only by texture, which a shadow map never reads;
    // and a banner is two planes back to back, so the proxy takes one of each
    // pair and casts from both faces. Invisible in the colour pass (colour
    // and depth writes off), like the cherry crowns' proxies. Identical with
    // or without the atlas.
    const bannerTotal = placed.banners.reduce((a, b) => a + b.length, 0)
    if (!GFX.shadowLegacy && bannerTotal > 0) {
      const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
      const proxy = new THREE.InstancedMesh(bannerGeometry, proxyMat, bannerTotal / 2)
      let n = 0
      // Pairs were written consecutively (flip 0, then π): keep the first of each.
      for (const list of placed.banners) for (let k = 0; k < list.length; k += 2) proxy.setMatrixAt(n++, list[k])
      proxy.count = n
      proxy.instanceMatrix.needsUpdate = true
      proxy.castShadow = true
      this.scene.add(tagGroup(proxy, 'neon-sign-shadow'))
    }
    poles.count = placed.poles.length
    poles.instanceMatrix.needsUpdate = true
    // The banner above casts; a 0.2-wide pole under it adds nothing a texel
    // can hold.
    poles.castShadow = SHADOW_DIET.thinPosts
    this.scene.add(tagGroup(poles, 'neon-sign-poles'))
  }

  /** t of THE level crossing (0.55 into the Tabata→Komagome stretch) — shared by the crossing itself and the hill walls' gap. */
  private crossingTFraction(): number {
    return levelCrossingT(this.track)
  }

  private isNearRoad(x: number, z: number, radius: number): boolean {
    const r2 = radius * radius
    for (const s of this.roadSamples) {
      const dx = s.x - x
      const dz = s.z - z
      if (dx * dx + dz * dz < r2) return true
    }
    return false
  }

  /**
   * A country road on the approach to the hill: it rides beside the tracks for
   * a while (driver's left), then bends away toward a small mountain range off
   * to the west and is gone — a one-glance story of "somewhere else" that the
   * quiet zone needed. The mountains anchor the road's vanishing point.
   */
  private buildMountainRoad() {
    // Centerline comes from Track so City's background buildings (built from
    // the same path) can never randomize themselves onto the asphalt.
    const samples = mountainRoadPath(this.track)
    const SAMPLES = samples.length - 1
    const pts: THREE.Vector3[] = []
    for (const s of samples) {
      // A clear 10cm over the terrain: a few centimetres proud lost the
      // z-buffer duel against the ground plane at distance and vanished.
      // terrainRelief keeps the far end of the road glued to the rolling
      // plain (zero anywhere near the tracks by construction).
      pts.push(new THREE.Vector3(s.x, groundHeightAt(s.trackY, s.off) + terrainRelief(s.x, s.z, s.off) + 0.1, s.z))
      this.roadSamples.push({ x: s.x, z: s.z })
    }

    // ——— Asphalt ribbon with a dashed centerline, one dash cycle per texture tile.
    const asphaltTex = (() => {
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 128
      const ctx = canvas.getContext('2d')!
      // Lighter than the trackside earth on purpose: same-value asphalt
      // disappeared into the ground entirely from the cab.
      ctx.fillStyle = '#5b5e63'
      ctx.fillRect(0, 0, 64, 128)
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = this.rngTerrain() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)'
        ctx.fillRect(this.rngTerrain() * 64, this.rngTerrain() * 128, 1.5, 1.5)
      }
      // Japanese country road markings: solid white edge lines, dashed center.
      ctx.fillStyle = '#e8e6da'
      ctx.fillRect(3, 0, 3, 128)
      ctx.fillRect(58, 0, 3, 128)
      ctx.fillRect(30, 8, 4, 52) // dash; rest of the cycle is gap
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      return tex
    })()
    const HALF_W = 2.8
    const roadPositions: number[] = []
    const roadUvs: number[] = []
    const roadIndices: number[] = []
    let dist = 0
    for (let i = 0; i <= SAMPLES; i++) {
      const prev = pts[Math.max(0, i - 1)]
      const next = pts[Math.min(SAMPLES, i + 1)]
      const dir = new THREE.Vector3().subVectors(next, prev)
      dir.y = 0
      dir.normalize()
      const side = new THREE.Vector3(-dir.z, 0, dir.x)
      if (i > 0) dist += pts[i].distanceTo(pts[i - 1])
      const c = pts[i]
      // Taper the first few metres from nothing: a full-width square cut edge
      // simply popped into existence beside the tracks.
      const hw = HALF_W * Math.min(1, i / 10)
      roadPositions.push(
        c.x + side.x * hw, c.y, c.z + side.z * hw,
        c.x - side.x * hw, c.y, c.z - side.z * hw,
      )
      const v = dist / 11 // one dash cycle every ~11 units
      roadUvs.push(0, v, 1, v)
      if (i < SAMPLES) {
        // Vertex 0 of each pair is the RIGHT edge (opposite of the embankment
        // ribbon), so the winding flips too — the other order faced the road
        // at the dirt and backface culling erased it from above.
        const a = i * 2, b = i * 2 + 1, c2 = (i + 1) * 2, d = (i + 1) * 2 + 1
        roadIndices.push(a, c2, b, b, c2, d)
      }
    }
    const roadGeo = new THREE.BufferGeometry()
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3))
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2))
    roadGeo.setIndex(roadIndices)
    roadGeo.computeVertexNormals()
    const road = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 1,
      // Depth-bias toward the camera so the ribbon never loses to the ground
      // plane at far z-buffer distances.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }))
    road.receiveShadow = true
    this.scene.add(tagGroup(road, 'mountain-road'))

    // ——— The little mountain range the road runs off to: a handful of low-poly
    // cones past the plain, hazed by distance fog like the rest of the world.
    const end = pts[SAMPLES]
    const endDir = new THREE.Vector3().subVectors(pts[SAMPLES], pts[SAMPLES - 4])
    endDir.y = 0
    endDir.normalize()
    const perp = new THREE.Vector3(-endDir.z, 0, endDir.x)
    const mountainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true })
    const mountains = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9), mountainMat, 4)
    mountains.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(4 * 3), 3)
    // Past the skyline ring on purpose: closer in, its towers sliced straight
    // through the peaks. Back here the ring reads as a city skyline WITH
    // mountains behind it, and the extra distance earns the size bump.
    const specs = [
      { fwd: 950, side: 60, r: 520, h: 330 },
      { fwd: 830, side: -420, r: 380, h: 235 },
      { fwd: 890, side: 400, r: 430, h: 265 },
      { fwd: 1150, side: -140, r: 470, h: 205 },
    ]
    const mDummy = new THREE.Object3D()
    const mTint = new THREE.Color()
    specs.forEach((m, i) => {
      const base = end.clone().addScaledVector(endDir, m.fwd).addScaledVector(perp, m.side)
      mDummy.position.set(base.x, m.h * 0.5 - 15, base.z)
      mDummy.scale.set(m.r, m.h, m.r)
      mDummy.rotation.set(0, this.rngTerrain() * Math.PI, 0)
      mDummy.updateMatrix()
      mountains.setMatrixAt(i, mDummy.matrix)
      // Dark cool forest-green — distant wooded ranges, not pastel paper.
      mTint.setHSL(0.39 + this.rngTerrain() * 0.03, 0.22, 0.16 + i * 0.02)
      mountains.setColorAt(i, mTint)
    })
    mountains.instanceMatrix.needsUpdate = true
    if (mountains.instanceColor) mountains.instanceColor.needsUpdate = true
    this.scene.add(tagGroup(mountains, 'road-mountains'))
    this.seasonalPools.push(registerPool('mountain', mountains.instanceColor!))
  }

  /**
   * Dressing for the Komagome climb: ishigaki-style stone retaining walls
   * hugging the track where the embankment is tall, and a loose garden wood
   * (pines, broadleaf greens, a few maples) on the flanks — the hill should
   * read as the gardens the station blurb promises, not a bare mound.
   */
  private buildHillDressing() {
    const hillIdx = STATIONS.findIndex((s) => s.id === HILL_STATION_ID)
    const center = this.track.markerFor(Math.max(0, hillIdx)).tFraction
    const len = this.track.getLength()
    const crossT = this.crossingTFraction()

    // ——— Stone texture shared by every wall segment.
    const stoneTex = (() => {
      const canvas = document.createElement('canvas')
      canvas.width = 128
      canvas.height = 64
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#4a453d'
      ctx.fillRect(0, 0, 128, 64)
      const rows = 4
      for (let r = 0; r < rows; r++) {
        const y = (r * 64) / rows
        const shift = (r % 2) * 14
        for (let x = -1; x < 6; x++) {
          const w = 20 + ((x * 7 + r * 13) % 9)
          const px = x * 24 + shift
          const g = 118 + ((x * 31 + r * 17) % 28)
          ctx.fillStyle = `rgb(${g},${g - 6},${g - 16})`
          ctx.fillRect(px + 1, y + 1, w, 64 / rows - 2)
          if ((x + r) % 5 === 0) {
            ctx.fillStyle = 'rgba(95,107,70,0.35)' // moss
            ctx.fillRect(px + 3, y + 64 / rows - 5, w * 0.5, 3)
          }
        }
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.RepeatWrapping
      tex.repeat.set(3, 1)
      return tex
    })()

    const wallMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95 })
    const SEG = HILL_WALLS.segment
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 1.5, SEG + 0.35), wallMat, 360)
    walls.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(360 * 3), 3)
    walls.castShadow = true
    walls.receiveShadow = true
    const dummy = new THREE.Object3D()
    const tint = new THREE.Color()
    let wi = 0
    let wallsRolled = 0
    const dtStep = SEG / len
    for (let t = center - HILL_WALLS.window; t <= center + HILL_WALLS.window; t += dtStep) {
      const p = this.track.pointAt(t)
      if (p.y < HILL_WALLS.minTrackY) continue // walls only where the embankment is tall enough to retain
      const arcToCross = Math.abs(t - crossT) * len
      const arcToStation = Math.abs(t - center) * len
      if (arcToCross < HILL_WALLS.crossingClear) continue // leave the level crossing's road open
      if (arcToStation < HILL_WALLS.stationClear) continue // the platform zone has its own furniture
      const tangent = this.track.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      for (const side of [1, -1]) {
        // The cap counts walls ROLLED, not walls built: a wall a shell turns
        // away below must not let one more through at the far end.
        if (wallsRolled >= 360) break
        wallsRolled++
        // 8.35, not deeper out: at 8.6 the wall's outer face passed 3-9cm
        // through the utility-pole line at lateral 9.
        const pos = p.clone().addScaledVector(normal, side * 8.35)
        pos.y = p.y - 0.48 + 0.66 // base on the crown, slightly sunk
        dummy.position.copy(pos)
        dummy.lookAt(pos.x + tangent.x, pos.y + tangent.y, pos.z + tangent.z)
        // Ishigaki batter tips the top TOWARD the fill it retains (trackward).
        // After lookAt, local X points at -normal, so the trackward tilt needs
        // the negative sign — the positive one leaned every wall outward, into
        // the pole line.
        dummy.rotateZ(-side * 0.08)
        dummy.updateMatrix()
        const shade = 0.88 + this.rngVeg() * 0.18
        // A segment is 7.55 long along the track: three discs along it ask
        // the station shells. The hill station's vignette runs past the 46
        // units of `stationClear` on the platform side, and the window also
        // takes in Shirakawa-gō, whose slab `stationClear` never knew about:
        // a wall stood on that platform, 0.5 above its surface. The height
        // band is the segment's own plus what the grade (up to ~0.1 over
        // half its length) and the batter add.
        let inShell = false
        const reachY = 0.75 + Math.abs(tangent.y) * 3.8 + 0.1
        for (const a of [-2.5, 0, 2.5]) {
          inShell ||= this.shells.blocks(pos.x + tangent.x * a, pos.z + tangent.z * a, 1.3 + SHELL_CLEARANCE.prop, pos.y - reachY, pos.y + reachY)
        }
        if (inShell) {
          this.refuse('hill-walls')
          continue
        }
        walls.setMatrixAt(wi, dummy.matrix)
        walls.setColorAt(wi, tint.setRGB(shade, shade, shade))
        wi++
      }
    }
    walls.count = wi
    walls.instanceMatrix.needsUpdate = true
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true
    this.scene.add(tagGroup(walls, 'hill-walls'))

    // ——— Garden wood on the flanks: trunks + layered canopies, some pines,
    // a few maples for warmth. Everything stands on the shared terrain profile.
    const TREES = 150
    /** Hand-placed maples framing the station approach — the momiji witnesses that share the autumn frame with the evergreen sakura. */
    const APPROACH_MAPLES: [number, number, number][] = [
      [-30, -17, 1.5], [-44, -22, 1.7], [-58, -18, 1.6], [-74, -24, 1.45], [-36, 17, 1.4],
    ]
    const CAP = TREES + APPROACH_MAPLES.length
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3527, roughness: 0.95 })
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.36, 2.4, 6), trunkMat, CAP)
    // Sphere canopies demoted to invisible shadow proxies (same deal as the
    // cherries): the visible crowns are billboard cards with the broadleaf's
    // own atlas rows — Rubén's "cada árbol con su peculiaridad".
    const canopyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    const canopies = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(SHADOW_PROXY_RADIUS, 0), canopyMat, CAP * 2)
    const hillPineMat = new THREE.MeshStandardMaterial({ color: 0x2e4a2e, roughness: 0.95 })
    const hillPines = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 4.6, 7), hillPineMat, Math.ceil(TREES * 0.4))
    hillPines.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(TREES * 0.4) * 3), 3)
    trunks.castShadow = SHADOW_DIET.trunks
    canopies.castShadow = hillPines.castShadow = true
    const broadleafCardStart = this.sakuraCloud.cardCount
    let ti = 0
    let ci = 0
    let pi = 0
    let pinesRolled = 0
    const pineCap = hillPines.count
    for (let k = 0; k < TREES; k++) {
      let placed: { pos: THREE.Vector3; groundY: number } | null = null
      for (let attempt = 0; attempt < 6 && !placed; attempt++) {
        const t = center + (this.rngVeg() * 2 - 1) * spanKm(2)
        const p = this.track.pointAt(t)
        const tangent = this.track.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        const side = this.rngVeg() < 0.5 ? 1 : -1
        const off = 12 + this.rngVeg() * 50
        const arcToStation = Math.abs(t - center) * len
        const arcToCross = Math.abs(t - crossT) * len
        if (arcToStation < 44 && off < 18) continue // platform zone
        if (arcToCross < 13 && off < 15) continue // crossing road corridor
        const pos = p.clone().addScaledVector(normal, side * off)
        if (this.isNearRoad(pos.x, pos.z, 7)) continue
        placed = { pos, groundY: groundHeightAt(p.y, side * off) }
      }
      if (!placed) continue
      const { pos, groundY } = placed
      const scale = 0.75 + this.rngVeg() * 0.8
      const kind = this.rngVeg()
      // Pine or broadleaf, each drafted whole and planted or dropped whole
      // (PlantDraft) against the hill station's shell. The pine cap counts
      // pines ROLLED, so a dropped pine does not turn a later broadleaf into
      // one.
      const draft = this.draft.begin()
      if (kind < 0.3 && pinesRolled < pineCap) {
        pinesRolled++
        // Pine: reuse the trackside pine silhouette, denser green.
        dummy.position.set(pos.x, groundY + 2.3 * scale - 0.1, pos.z)
        dummy.scale.setScalar(scale)
        dummy.rotation.set(0, this.rngVeg() * Math.PI, 0)
        dummy.updateMatrix()
        draft.part(dummy, 1.6 * scale, groundY, groundY + 4.6 * scale)
        tint.setHSL(0.33 + this.rngVeg() * 0.04, 0.35, 0.18 + this.rngVeg() * 0.09)
        if (draft.refusedBy(this.shells)) {
          this.refuse('hill-pines')
          continue
        }
        hillPines.setMatrixAt(pi, draft.matrix(0))
        hillPines.setColorAt(pi, tint)
        pi++
        continue
      }
      dummy.position.set(pos.x, groundY + 1.2 * scale - 0.1, pos.z)
      dummy.scale.setScalar(scale)
      dummy.rotation.set(0, this.rngVeg() * Math.PI, 0)
      dummy.updateMatrix()
      draft.part(dummy, 0.36 * scale, groundY, groundY + 2.4 * scale)
      for (let b = 0; b < 2; b++) {
        const br = (1.7 + this.rngVeg() * 1.1) * scale
        dummy.position.set(
          pos.x + (this.rngVeg() - 0.5) * 1.6 * scale,
          groundY + (2.6 + b * 1.1 + this.rngVeg() * 0.5) * scale,
          pos.z + (this.rngVeg() - 0.5) * 1.6 * scale,
        )
        dummy.scale.set(br, br * 0.78, br)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        const r = br * SHADOW_PROXY_RADIUS
        draft.part(dummy, r, dummy.position.y - r * 0.78, dummy.position.y + r * 0.78)
      }
      // All summer-green as built: the SEASON turns the hillside — these
      // are the maples/broadleafs that go full momiji in autumn. Lightness
      // ×1.2 over the sphere era: the cards are unlit, and the sun used
      // to do that part of the brightening (×1.35 read minty).
      tint.setHSL(0.27 + this.rngVeg() * 0.09, 0.42, (0.26 + this.rngVeg() * 0.1) * 1.2)
      const refused = draft.refusedBy(this.shells)
      if (refused) this.refuse('hill-trunks')
      else {
        trunks.setMatrixAt(ti++, draft.matrix(0))
        for (let b = 0; b < 2; b++) canopies.setMatrixAt(ci++, draft.matrix(1 + b))
      }
      this.sakuraCloud.addTree(pos.x, groundY, pos.z, scale, 'broadleaf', false, tint, refused)
    }
    // The momiji witnesses: guaranteed broadleafs framing the last ~80 units
    // into the hill station, so the autumn arrival shows blazing maples and
    // the platform's blooming sakura in one glance (the panel's ask).
    for (const [along, lat, scale] of APPROACH_MAPLES) {
      const t = center + along / len
      const p = this.track.pointAt(t)
      const tangent = this.track.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const pos = p.clone().addScaledVector(normal, lat)
      const groundY = groundHeightAt(p.y, lat)
      const draft = this.draft.begin()
      dummy.position.set(pos.x, groundY + 1.2 * scale - 0.1, pos.z)
      dummy.scale.setScalar(scale)
      dummy.rotation.set(0, this.rngVeg() * Math.PI, 0)
      dummy.updateMatrix()
      draft.part(dummy, 0.36 * scale, groundY, groundY + 2.4 * scale)
      for (let b = 0; b < 2; b++) {
        const br = (1.9 + this.rngVeg() * 1.0) * scale
        dummy.position.set(
          pos.x + (this.rngVeg() - 0.5) * 1.6 * scale,
          groundY + (2.6 + b * 1.1 + this.rngVeg() * 0.5) * scale,
          pos.z + (this.rngVeg() - 0.5) * 1.6 * scale,
        )
        dummy.scale.set(br, br * 0.78, br)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        const r = br * SHADOW_PROXY_RADIUS
        draft.part(dummy, r, dummy.position.y - r * 0.78, dummy.position.y + r * 0.78)
      }
      tint.setHSL(0.26 + this.rngVeg() * 0.06, 0.45, (0.3 + this.rngVeg() * 0.08) * 1.2)
      const refused = draft.refusedBy(this.shells)
      if (refused) this.refuse('hill-trunks')
      else {
        trunks.setMatrixAt(ti++, draft.matrix(0))
        for (let b = 0; b < 2; b++) canopies.setMatrixAt(ci++, draft.matrix(1 + b))
      }
      this.sakuraCloud.addTree(pos.x, groundY, pos.z, scale, 'broadleaf', false, tint, refused)
    }
    trunks.count = ti
    canopies.count = ci
    hillPines.count = pi
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    hillPines.instanceMatrix.needsUpdate = true
    if (hillPines.instanceColor) hillPines.instanceColor.needsUpdate = true
        tagGroup(trunks, 'hill-trunks')
    tagGroup(canopies, 'hill-shadow')
    tagGroup(hillPines, 'hill-pines')
    this.scene.add(trunks, canopies, hillPines)
    this.canopyCardPools.push({ kind: 'broadleaf', start: broadleafCardStart, count: this.sakuraCloud.cardCount - broadleafCardStart })
    this.seasonalPools.push(registerPool('pine', hillPines.instanceColor!))
  }

  /**
   * Trackside distance boards on the approach to every station — 500m, 250m
   * and 100m on the driver's left, with three, two or one bar. They give the
   * braking point a visual language: the PA already calls the arrival at
   * ~260 units, but nothing on the TRACK warned the eye before the platform
   * ambushed you around a curve.
   */
  private buildApproachBoards(railway: Track) {
    const len = this.track.getLength()
    const crossT = this.crossingTFraction()
    const DISTANCES = [500, 250, 100] as const

    const makeBoardTexture = (distance: ApproachDistance) => {
      const canvas = document.createElement('canvas')
      canvas.width = 128
      canvas.height = 96
      const ctx = canvas.getContext('2d')!
      if (GFX.analog) paintApproachPlate(ctx, distance)
      else {
        ctx.fillStyle = '#1a1a1a'
        ctx.fillRect(0, 0, 128, 96)
        ctx.fillStyle = '#f2c937'
        ctx.fillRect(5, 5, 118, 86)
        ctx.fillStyle = '#141414'
        ctx.textAlign = 'center'
        ctx.font = '800 44px system-ui, sans-serif'
        ctx.fillText(String(distance), 64, 52)
        ctx.font = '700 24px system-ui, sans-serif'
        ctx.fillText('m', 64, 80)
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.7, metalness: 0.3 })
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 6), poleMat, N * DISTANCES.length)
    const boardMeshes = DISTANCES.map((d) => {
      const tex = makeBoardTexture(d)
      // A whisper of emissive so the board stays readable at dusk without
      // needing its own light.
      const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.06, roughness: 0.75 })
      return new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.25), mat, N)
    })
    const dummy = new THREE.Object3D()
    let pi = 0
    const boardCounts = DISTANCES.map(() => 0)

    for (let s = 0; s < N; s++) {
      const marker = this.track.markerFor(s).tFraction
      const prev = this.track.markerFor((s - 1 + N) % N).tFraction
      const gapUnits = (((marker - prev) % 1) + 1) % 1 * len
      for (let di = 0; di < DISTANCES.length; di++) {
        const d = DISTANCES[di]
        // Short stretches drop the boards that wouldn't fit: a "500m" sign
        // popping up before the PREVIOUS platform would read as nonsense.
        if (d > gapUnits - 70) continue
        let t = marker - d / len
        // Keep clear of the level-crossing corridor (nudge the board earlier).
        if (Math.abs(((t - crossT) % 1 + 1.5) % 1 - 0.5) * len < 14) t -= 18 / len
        // A board inside the tunnel would stand on the street ABOVE the
        // tracks (groundHeightAt clamps to the plain) — drop it instead,
        // same rule as boards that don't fit a short stretch.
        if (this.track.trenchDepthAt(t) > 0.5) continue
        const p = railway.pointAt(t)
        const tangent = railway.tangentAt(t)
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
        const pos = p.clone().addScaledVector(normal, -7.5) // driver's left
        const groundY = groundHeightAt(p.y, -7.5)

        // Pole tucked BEHIND the board plane (a step along the travel
        // direction): centered on it, the cylinder's belly poked through
        // the sign face right where the approaching cab reads it.
        dummy.position.set(pos.x + tangent.x * 0.18, groundY + 1.2, pos.z + tangent.z * 0.18)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        poles.setMatrixAt(pi++, dummy.matrix)

        dummy.position.set(pos.x, groundY + 2.15, pos.z)
        this.lineBoards.push({ station: s, distance: d, t, x: pos.x, y: groundY + 2.15, z: pos.z })
        // Face the oncoming cab: plane +Z looks back down the travel direction.
        dummy.rotation.set(0, Math.atan2(-tangent.x, -tangent.z), 0)
        dummy.updateMatrix()
        boardMeshes[di].setMatrixAt(boardCounts[di]++, dummy.matrix)
      }
    }
    poles.count = pi
    poles.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(poles, 'approach-poles'))
    // The boards a loud facade material can stand behind go to the facade
    // shader: no shop sign may light behind one (facadeLayout,
    // KANBAN_APPROACH_BOX; cityFabricLayout.loudBehindBoard says which, by
    // the material's three sources, not by the board's own station). Read
    // from what was actually placed, so the crossing nudge and the dropped
    // boards are the same ones.
    const boardFrame = (b: { t: number }) => {
      const p = railway.pointAt(b.t)
      const tg = railway.tangentAt(b.t)
      const l = Math.hypot(tg.x, tg.z) || 1
      return { x: p.x, z: p.z, tx: tg.x / l, tz: tg.z / l }
    }
    setFacadeBoards(this.lineBoards.filter((b) => loudBehindBoard(this.track, b.t)).map(boardFrame))
    // Every board, loud backdrop or not (D5-2): no awning and no lit shop
    // window stands behind any of them. Only the per-building answer reads
    // this list, on the CPU, so it has no cap.
    setFacadeAllBoards(this.lineBoards.map(boardFrame))
    boardMeshes.forEach((mesh, di) => {
      mesh.count = boardCounts[di]
      mesh.instanceMatrix.needsUpdate = true
      // By distance, not by index: the three boards share a geometry and the
      // name should survive someone reordering DISTANCES.
      this.scene.add(tagGroup(mesh, `approach-boards-${DISTANCES[di]}m`))
    })
  }

  /**
   * THE level crossing — the ring keeps exactly one, on the country stretch
   * between Uji's tea fields and the Kiyomizu climb (an homage to circular
   * lines that keep a single surviving fumikiri). Yellow/black striped
   * poles, the Japanese yellow crossbuck, and twin red lamps that
   * alternate-blink (with a kan-kan bell fed by the Game) only while the
   * train approaches.
   */
  private buildCrossings() {
    // The working crossing batches both posts, booms and road into one
    // draw after the corridor. Keep the old poles for the development A/B.
    if (this.crossing) {
      this.crossingT = this.crossingTFraction()
      return
    }
    const stripeTex = (() => {
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 8
      const ctx = canvas.getContext('2d')!
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#e8c020' : '#1a1a1a'
        ctx.fillRect(i * 8, 0, 8, 8)
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    })()
    const poleMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.7 })
    // Japanese crossbuck: yellow blades with black tips (not the cream US style).
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe8c020, roughness: 0.7 })
    const bladeTipMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 })
    // One pair of lamp materials shared by both sides — all lamps blink in sync anyway.
    const lights: CrossingLights = {
      a: new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2222, emissiveIntensity: 0 }),
      b: new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2222, emissiveIntensity: 0 }),
    }
    this.crossingLights.push(lights)

    const t = this.crossingTFraction()
    this.crossingT = t
    const p = this.track.pointAt(t)
    const tangent = this.track.tangentAt(t)
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()

    for (const side of [1, -1]) {
      const base = p.clone().addScaledVector(normal, side * 6.5)
      const g = new THREE.Group()
      g.position.copy(base)
      g.position.y -= 0.42 // feet on the worn trackside band, not floating at rail height
      g.rotation.y = Math.atan2(normal.x, normal.z) + (side < 0 ? Math.PI : 0)

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.4, 6), poleMat)
      pole.position.y = 1.7
      g.add(pole)
      // Crossbuck X — yellow blades, black tips
      for (const rot of [0.7, -0.7]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.04), bladeMat)
        blade.position.y = 3.1
        blade.rotation.z = rot
        g.add(blade)
        for (const end of [-0.62, 0.62]) {
          const tip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.045), bladeTipMat)
          tip.position.set(end * Math.cos(rot), 3.1 + end * Math.sin(rot), 0)
          tip.rotation.z = rot
          g.add(tip)
        }
      }
      // Twin alternating lamps
      const lampBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.1), bladeTipMat)
      lampBar.position.y = 2.55
      g.add(lampBar)
      const lampL = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), lights.a)
      lampL.position.set(-0.45, 2.55, 0.08)
      g.add(lampL)
      const lampR = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), lights.b)
      lampR.position.set(0.45, 2.55, 0.08)
      g.add(lampR)
      this.scene.add(tagGroup(g, 'level-crossings'))
      // Off past the fog (drawDistance.ts) — but never within 260 units nor
      // while the bell rings, whatever a blizzard does to the fog (Diego,
      // C15). Sphere: the 3.4-tall pole and its 1.5-wide crossbuck.
      drawDistance.add(g, g.position.clone().setY(g.position.y + 1.7), 2.4, { keepWithin: 260, keepWhile: () => this.crossingBellActive })
    }
  }

  /**
   * The Dōtonbori tunnel (H4): where the trench (Track's negative hill) dips
   * below grade, a concrete lining box takes over — walls, ceiling, sodium
   * lights — emerging above ground at both ends as portal hoods, the way a
   * real urban rail portal does. The approaches get low retaining walls so
   * the dive reads as a cutting, not a glitch. Everything here is static:
   * three ribbon meshes, one instanced light row, a handful of portal boxes.
   */
  private buildTunnel() {
    const center = this.track.trenchCenterFraction
    const portalOff = trenchPortalOffset()
    const len = this.track.getLength()
    const t0 = center - portalOff
    const t1 = center + portalOff
    const spanUnits = (t1 - t0) * len
    const RINGS = Math.max(24, Math.ceil(spanUnits / 6))

    // Concrete: matte panels with seams and water-stain grime, a whisper of
    // self-illumination so the interior never collapses to pure black
    // between the sodium lamps.
    const concreteTex = (() => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 128
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#7e8287'
      ctx.fillRect(0, 0, 256, 128)
      // Panel seams every 64px, a thin dark joint with a lit top edge.
      for (let x = 0; x < 256; x += 64) {
        ctx.fillStyle = 'rgba(20,22,25,0.55)'
        ctx.fillRect(x, 0, 3, 128)
        ctx.fillStyle = 'rgba(255,255,255,0.10)'
        ctx.fillRect(x + 3, 0, 2, 128)
      }
      ctx.fillStyle = 'rgba(20,22,25,0.4)'
      ctx.fillRect(0, 60, 256, 2)
      // The old gradient hit the *bottom* of the wall after CanvasTexture's
      // vertical flip and tinted the portal too. Keep it only for comparison.
      if (!GFX.tunnelWash) {
        const sodium = ctx.createLinearGradient(0, 128, 0, 46)
        sodium.addColorStop(0, 'rgba(255,166,80,0.30)')
        sodium.addColorStop(1, 'rgba(255,166,80,0)')
        ctx.fillStyle = sodium
        ctx.fillRect(0, 0, 256, 128)
      }
      // Water stains bleeding down from the joints.
      for (let i = 0; i < 34; i++) {
        const x = this.rngTunnel() * 256
        const w = 3 + this.rngTunnel() * 10
        const h = 24 + this.rngTunnel() * 80
        const grad = ctx.createLinearGradient(0, 0, 0, h)
        grad.addColorStop(0, 'rgba(38,40,36,0.34)')
        grad.addColorStop(1, 'rgba(38,40,36,0)')
        ctx.save()
        ctx.translate(x, 0)
        ctx.fillStyle = grad
        ctx.fillRect(-w / 2, 0, w, h)
        ctx.restore()
      }
      // Speckle.
      for (let i = 0; i < 500; i++) {
        const shade = this.rngTunnel() < 0.5 ? 0 : 255
        ctx.fillStyle = `rgba(${shade},${shade},${shade},${(0.03 + this.rngTunnel() * 0.05).toFixed(3)})`
        ctx.fillRect(this.rngTunnel() * 256, this.rngTunnel() * 128, 1.5, 1.5)
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    })()
    const WALL_X = 6.0
    const CLEAR_H = 6.9
    const LAMP_SPACING = 13
    const lampCount = Math.floor(spanUnits / LAMP_SPACING)
    const lampOffset = 2.4
    // Keep the atlas seam out of the bilinear footprint even at mip 3.
    const inset = 4
    // Two bays repeat together. Project the fittings onto the concrete once,
    // keeping their actual spacing and side even through a bend. Left and
    // right walls share the lower strip with a half-period shift. The portals
    // keep the original concrete, with no light painted on the outside.
    const liningTex = (() => {
      if (!GFX.tunnelWash) return concreteTex
      const canvas = document.createElement('canvas')
      const density = GFX.bore ? 2 : 1
      canvas.width = 512 * density
      canvas.height = 256 * density
      const ctx = canvas.getContext('2d')!
      ctx.scale(density, density)
      for (const x of [0, 256]) for (const y of [0, 128]) ctx.drawImage(concreteTex.image, x, y)
      // Start the lining a little cooler and darker between fittings. The
      // rail, sleepers and the eye's adaptation remain unchanged.
      ctx.fillStyle = 'rgba(24,31,43,0.19)'
      ctx.fillRect(0, 0, 512, 256)
      if (GFX.bore) paintLining(ctx)
      const wash = (x: number, y: number, rx: number, ry: number, power: number) => {
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(rx, ry)
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        g.addColorStop(0, `rgba(255,172,78,${power})`)
        g.addColorStop(0.35, `rgba(255,156,62,${power * 0.6})`)
        g.addColorStop(0.72, `rgba(243,139,56,${power * 0.14})`)
        g.addColorStop(1, 'rgba(243,139,56,0)')
        ctx.fillStyle = g
        ctx.fillRect(-1, -1, 2, 2)
        ctx.restore()
      }
      ctx.globalCompositeOperation = 'lighter'
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, 512, 128)
      ctx.clip()
      for (const side of [1, -1]) {
        const x = side > 0 ? 128 : 384
        const y = 64 + side * (64 - inset) * lampOffset / WALL_X
        wash(x, y, 122, 76, 0.42)
        wash(x, y, 39, 15, 0.29)
      }
      ctx.restore()
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 128, 512, 128)
      ctx.clip()
      wash(128, 125, 125, 99, 0.34)
      wash(384, 125, 125, 73, 0.07)
      if (GFX.bore) {
        wash(128, 157, 111, 95, .38)
        wash(128, 182, 63, 47, .12)
      }
      ctx.restore()
      const tex = new THREE.CanvasTexture(canvas)
      tex.wrapS = THREE.RepeatWrapping
      tex.colorSpace = THREE.SRGBColorSpace
      if (GFX.bore) tex.anisotropy = 4
      return tex
    })()
    const concrete = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: liningTex,
      roughness: 0.92,
      emissive: 0x2b2823,
      emissiveIntensity: 0.34,
      side: THREE.DoubleSide,
    })

    // The corner is WELDED: the ceiling's edge vertices are the exact same
    // numbers as the wall tops, ring by ring. Every other arrangement lost:
    // ceiling and walls at the same height but wider overlapped along the
    // edge (v1, shimmered), and a ceiling stepped below the wall tops still
    // CROSSED the wall plane, which at grazing angles down a 400-unit bore
    // shimmers just the same (v2, Rubén saw it survive). Two strips sharing
    // a bitwise-identical edge are watertight and have nothing to fight.
    const wallL: number[] = []
    const wallR: number[] = []
    const ceil: number[] = []
    const p = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    for (let i = 0; i <= RINGS; i++) {
      const t = t0 + ((t1 - t0) * i) / RINGS
      this.track.pointAt(t, p)
      this.track.tangentAt(t, tangent)
      const nx = -tangent.z
      const nz = tangent.x
      const inv = 1 / Math.hypot(nx, nz)
      const floorY = p.y - 0.5
      const topY = p.y + CLEAR_H
      const xL = p.x + nx * inv * WALL_X
      const zL = p.z + nz * inv * WALL_X
      const xR = p.x - nx * inv * WALL_X
      const zR = p.z - nz * inv * WALL_X
      // Left wall: bottom then top.
      wallL.push(xL, floorY, zL, xL, topY, zL)
      wallR.push(xR, floorY, zR, xR, topY, zR)
      ceil.push(xL, topY, zL, xR, topY, zR)
    }
    const strip = (positions: number[], group: string) => {
      const stripUvs: number[] = []
      const v = positions === ceil ? 0.5 : 0
      const pad = inset / 256
      for (let i = 0; i <= RINGS; i++) {
        if (!GFX.tunnelWash) {
          const u = (i * (spanUnits / RINGS)) / 14
          stripUvs.push(u, 0, u, 1)
          continue
        }
        const u = (i * lampCount) / (2 * RINGS) + (positions === wallR ? 0.5 : 0)
        stripUvs.push(u, v + pad, u, v + 0.5 - pad)
      }
      const idx: number[] = []
      for (let i = 0; i < RINGS; i++) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1
        idx.push(a, b, c, b, d, c)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(stripUvs, 2))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      const mesh = new THREE.Mesh(geo, concrete)
      // No castShadow: the tunnel's darkness comes from the per-frame light
      // override in Game (cheaper and weather-proof), so paying the shadow
      // pass for 400 units of lining would buy nothing (Marco's budget).
      mesh.receiveShadow = true
      this.scene.add(tagGroup(mesh, group))
      return mesh
    }
    strip(wallL, 'tunnel-wall-left')
    strip(wallR, 'tunnel-wall-right')
    strip(ceil, 'tunnel-ceiling')

    if (GFX.bore) {
      const kit = new THREE.Mesh(
        tunnelKit(this.track, { start: t0, length: spanUnits, bays: lampCount, width: WALL_X, height: CLEAR_H, lampOffset }),
        new THREE.MeshBasicMaterial({ map: tunnelPrints(), vertexColors: true, side: THREE.DoubleSide }),
      )
      this.scene.add(tagGroup(kit, 'tunnel-gallery'))
      const bounds = kit.geometry.boundingSphere!
      drawDistance.add(kit, bounds.center, bounds.radius, { keepWithin: 390 })
    }

    // Sodium lamps along the ceiling: MeshBasicMaterial ignores lighting, so
    // they stay lit inside without costing a single real light source.
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffb060 }) // true sodium orange, not cream (round 1)
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.1, 0.95), lampMat, Math.max(1, lampCount))
    const dummy = new THREE.Object3D()
    for (let i = 0; i < lampCount; i++) {
      const t = t0 + ((i + 0.5) / lampCount) * (t1 - t0)
      this.track.pointAt(t, p)
      this.track.tangentAt(t, tangent)
      const nx = -tangent.z
      const nz = tangent.x
      const inv = 1 / Math.hypot(nx, nz)
      const side = i % 2 === 0 ? lampOffset : -lampOffset // staggered rows, like a real bore
      dummy.position.set(p.x + nx * inv * side, p.y + CLEAR_H - 0.12, p.z + nz * inv * side)
      dummy.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0)
      dummy.updateMatrix()
      lamps.setMatrixAt(i, dummy.matrix)
    }
    lamps.count = lampCount
    lamps.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(lamps, 'tunnel-lamps'))

    // Portals: header beam over the opening, flanking pillars, splayed wing
    // walls, and a small 隧道 name plate — the concrete face that makes the
    // hole in the ground read as infrastructure and not as a missing tile.
    // Same material story as the lining: bare hormigón with joints and
    // grime, not smooth plastic (Yui, round 1). Box UVs give each face a
    // full texture tile — reads as shuttering panels.
    const portalMat = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, map: concreteTex, roughness: 0.85 })
    // Every concrete box of both portals rides ONE InstancedMesh (a unit
    // cube scaled per instance): 10 boxes, 1 draw call.
    const portalBoxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), portalMat, 10)
    let pbI = 0
    const portalDummy = new THREE.Object3D()
    const signTex = (() => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 64
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#3a3f45'
      ctx.fillRect(0, 0, 256, 64)
      if (GFX.bore) {
        ctx.fillStyle = '#183639'
        ctx.fillRect(0, 0, 256, 64)
        ctx.strokeStyle = '#d1b276'
        ctx.lineWidth = 2
        ctx.strokeRect(4, 4, 248, 56)
        for (const x of [11, 245]) for (const y of [11, 53]) {
          ctx.fillStyle = '#94876c'
          ctx.fillRect(x - 2, y - 2, 4, 4)
        }
      }
      ctx.fillStyle = '#e8e6da'
      ctx.font = '700 40px "Hiragino Sans", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('道頓堀隧道', 128, 46)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    })()
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.12, roughness: 0.7 })
    for (const tPortal of [t0, t1]) {
      this.track.pointAt(tPortal, p)
      this.track.tangentAt(tPortal, tangent)
      const g = new THREE.Group()
      g.position.set(p.x, p.y, p.z)
      // Face down the track, opening toward the approaching train.
      // +Z is the printed side. On entry the driver looks along +tangent.
      const facing = (tPortal === t0 ? 1 : -1) * (GFX.bore ? -1 : 1)
      g.rotation.y = Math.atan2(tangent.x * facing, tangent.z * facing)
      g.updateMatrixWorld(true)
      const putBox = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, ry = 0) => {
        portalDummy.position.set(lx, ly, lz).applyMatrix4(g.matrixWorld)
        portalDummy.quaternion.copy(g.quaternion)
        if (ry) portalDummy.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, ry))
        portalDummy.scale.set(sx, sy, sz)
        portalDummy.updateMatrix()
        portalBoxes.setMatrixAt(pbI++, portalDummy.matrix)
      }
      // Header beam: wide enough to bury the pillar tops, deep enough to
      // seal over the ceiling, and 0.3 DEEPER than the pillars — at the
      // same 1.4 depth their front/back faces were exactly coplanar over
      // the whole overlap rectangle, and that patch shimmered (Rubén's
      // red-circle screenshot, round 3). No box shares a plane with any
      // other: that is the portal's one law now.
      // Keep the lintel above the 6.6-unit rigid wire, including its joints.
      putBox(0, CLEAR_H + (GFX.bore ? 1.025 : .825), 0, 16.0, GFX.bore ? 2.15 : 2.55, 1.7)
      for (const sx of [-1, 1]) {
        // Inner pillar face at WALL_X + 0.2, NOT at WALL_X: flush with the
        // lining wall the two coplanar surfaces z-fought all over the
        // entrance flanks (the other half of Rubén's corner shimmer), and
        // 0.1 was still within depth-buffer noise at approach distances.
        putBox(sx * (WALL_X + 1.0), (CLEAR_H + 2.2) / 2 - 0.5, 0, 1.6, CLEAR_H + 2.2, 1.4) // pillar
        putBox(sx * (WALL_X + 4.2), 1.2, 2.6, 7.5, 3.4, 0.8, sx * 0.5) // wing wall
      }
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), signMat)
      // 0.15 proud of the (deepened) beam face — at 0.04 the plate sat
      // inside depth-buffer noise at approach distances and could blink.
      plate.position.set(0, CLEAR_H + 1.0, 1.0)
      g.add(plate)
      this.scene.add(tagGroup(g, 'tunnel-portals'))
    }
    portalBoxes.count = pbI
    portalBoxes.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(portalBoxes, 'tunnel-portal-boxes'))

    const panels = trenchPanels(this.track, t0, t1, this.lineBoards, portalMat)
    this.scene.add(tagGroup(panels, 'trench-panels'))
  }

  /**
   * The Kamakura coast (H5): along the bay arc the plain gives way to a real
   * shoreline — sand, a sea that runs out into the fog, foam at the
   * waterline, wind-bent coastal pines, an Enoshima-like island with its
   * lighthouse. The sea sits a hair ABOVE the ground plane and the sand
   * ribbon overlaps both, so no seam can ever open between the three.
   */
  private buildCoast() {
    const T0 = COAST_SPAN.from
    const T1 = COAST_SPAN.to
    const CHUNKS = 4
    const SAMPLES = 96
    // Close enough that the water is a real presence from the cab (the eye
    // sits barely 3.6 units up, so a far shoreline collapses the sea into a
    // sliver at the horizon), far enough to keep the beach out of the
    // trackside corridor.
    const offshore = (t: number, out: THREE.Vector2) =>
      out.set(-1, .2 - .46 * (t - T0) / (T1 - T0)).normalize()
    const shoreAt = (t: number) => 95 + 18 * Math.sin(t * 197.3) + 9 * Math.sin(t * 463.7 + 2.0)

    const p = new THREE.Vector3()
    const out = new THREE.Vector2()
    // Per-chunk vertex lists: chunk c covers samples [c*24 .. (c+1)*24].
    const sandPos: number[][] = Array.from({ length: CHUNKS }, () => [])
    const sandUv: number[][] = Array.from({ length: CHUNKS }, () => [])
    const seaPos: number[][] = Array.from({ length: CHUNKS }, () => [])
    const seaUv: number[][] = Array.from({ length: CHUNKS }, () => [])
    const foamPos: number[][] = Array.from({ length: CHUNKS }, () => [])
    const perChunk = SAMPLES / CHUNKS
    for (let c = 0; c < CHUNKS; c++) {
      for (let k = 0; k <= perChunk; k++) {
        const i = c * perChunk + k
        const t = T0 + ((T1 - T0) * i) / SAMPLES
        this.track.pointAt(t, p)
        offshore(t, out)
        const S = shoreAt(t)
        const v = i / SAMPLES
        // Sand: from inland edge (just above the plain) down under the water.
        sandPos[c].push(
          p.x + out.x * (S - 42), -0.41, p.z + out.y * (S - 42),
          p.x + out.x * (S + 8), -0.5, p.z + out.y * (S + 8),
        )
        sandUv[c].push(0, v * 40, 1, v * 40)
        // Sea: flat sheet from the waterline out into the fog.
        seaPos[c].push(
          p.x + out.x * (S + 2), -0.455, p.z + out.y * (S + 2),
          p.x + out.x * (S + 2600), -0.455, p.z + out.y * (S + 2600),
        )
        seaUv[c].push(0, v * 26, 9, v * 26)
        foamPos[c].push(
          p.x + out.x * (S - 2), -0.447, p.z + out.y * (S - 2),
          p.x + out.x * (S + 7), -0.449, p.z + out.y * (S + 7),
        )
      }
    }
    const stripIndices = (() => {
      const idx: number[] = []
      for (let i = 0; i < perChunk; i++) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1
        // Winding chosen so the surface faces the sky (see the embankment note).
        idx.push(a, c, b, b, c, d)
      }
      return idx
    })()

    // The group name is required, not optional: a raw BufferGeometry has no
    // parameters to derive a fallback name from, so sea and foam would both
    // land in one `untagged:BufferGeometry` bucket together with every other
    // hand-built mesh in the world.
    const ribbon = (positions: number[], uvs: number[] | null, mat: THREE.Material, group: string) => {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      if (uvs) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      geo.setIndex(stripIndices)
      geo.computeVertexNormals()
      const mesh = new THREE.Mesh(geo, mat)
      mesh.receiveShadow = true
      this.scene.add(tagGroup(mesh, group))
      return mesh
    }

    this.seaTexture = makeSeaTexture()
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.seaTexture,
      // Low metalness on purpose: at the grazing angle the cab sees the bay,
      // a metallic surface reflected mostly environment map and the water
      // washed out to sky-gray. Matte-ish keeps the teal.
      roughness: 0.5,
      metalness: 0.06,
    })
    this.foamMat = new THREE.MeshBasicMaterial({ color: 0xf4f8fa, transparent: true, opacity: 0.42, depthWrite: false })
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe4d4a6, roughness: 1, vertexColors: true })
    for (let c = 0; c < CHUNKS; c++) {
      // Sand carries vertex colors registered as its own kind: winter frosts
      // the beach along with the fields, but spring no longer greens it.
      const sandGeo = new THREE.BufferGeometry()
      sandGeo.setAttribute('position', new THREE.Float32BufferAttribute(sandPos[c], 3))
      sandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sandUv[c], 2))
      const sandColors = new Float32Array((sandPos[c].length / 3) * 3).fill(1)
      sandGeo.setAttribute('color', new THREE.BufferAttribute(sandColors, 3))
      sandGeo.setIndex(stripIndices)
      sandGeo.computeVertexNormals()
      const sand = new THREE.Mesh(sandGeo, sandMat)
      sand.receiveShadow = true
      this.scene.add(tagGroup(sand, 'beach-sand'))
      this.seasonalPools.push(registerPool('sand', sandGeo.getAttribute('color') as THREE.BufferAttribute))
      ribbon(seaPos[c], seaUv[c], seaMat, 'sea')
      ribbon(foamPos[c], null, this.foamMat, 'sea-foam')
    }

    // ——— Enoshima on the horizon: a wooded hump and its little lighthouse.
    const islandT = (T0 + T1) / 2
    this.track.pointAt(islandT, p)
    offshore(islandT, out)
    const islandBase = new THREE.Vector3(p.x + out.x * (shoreAt(islandT) + 820), -0.45, p.z + out.y * (shoreAt(islandT) + 820))
    const island = new THREE.Mesh(
      new THREE.SphereGeometry(260, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0x2e4433, roughness: 1, flatShading: true }),
    )
    island.scale.set(1, 0.32, 0.8)
    island.position.copy(islandBase)
    this.scene.add(tagGroup(island, 'enoshima-island'))
    const lighthouse = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 6, 42, 8),
      new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.6 }),
    )
    lighthouse.position.set(islandBase.x, 82, islandBase.z)
    this.scene.add(tagGroup(lighthouse, 'enoshima-lighthouse'))

    // ——— Rocks at the waterline: half-drowned. A weathered grey, not the near-black they were built
    // with: from the exterior camera a low dark dome on pale sand has no facets to read, and a
    // blind panel called it, fifteen times over, «a black stain», «a boat's shadow», «a hole in
    // the beach». The matrices are untouched (the world's fingerprint does not move).
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x73777a, roughness: 1, flatShading: true })
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMat, 14)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < 14; i++) {
      const t = T0 + 0.015 + this.rngCoast() * (T1 - T0 - 0.03)
      this.track.pointAt(t, p)
      offshore(t, out)
      const S = shoreAt(t)
      const off = S + (this.rngCoast() - 0.3) * 16
      dummy.position.set(p.x + out.x * off, -0.5 + this.rngCoast() * 0.5, p.z + out.y * off)
      dummy.scale.set(2 + this.rngCoast() * 4, 1.2 + this.rngCoast() * 2.4, 2 + this.rngCoast() * 3.5)
      dummy.rotation.set(0, this.rngCoast() * Math.PI, 0)
      dummy.updateMatrix()
      rocks.setMatrixAt(i, dummy.matrix)
    }
    rocks.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(rocks, 'coast-rocks'))

    // ——— Sailboats: white sails scattered over the near water. Nothing
    // says "this is the sea" faster, and seven quads cost nothing.
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.7, side: THREE.DoubleSide })
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x39404a, roughness: 0.8 })
    const sails = new THREE.InstancedMesh(makeSailGeometry(), sailMat, 7)
    const hulls = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.5, 3.4), hullMat, 7)
    for (let i = 0; i < 7; i++) {
      const t = T0 + 0.02 + this.rngCoast() * (T1 - T0 - 0.04)
      this.track.pointAt(t, p)
      offshore(t, out)
      const off = shoreAt(t) + 90 + this.rngCoast() * 420
      const x = p.x + out.x * off
      const z = p.z + out.y * off
      const scale = 1.6 + this.rngCoast() * 1.6
      dummy.position.set(x, -0.45, z)
      dummy.rotation.set(0, this.rngCoast() * Math.PI * 2, 0)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      sails.setMatrixAt(i, dummy.matrix)
      hulls.setMatrixAt(i, dummy.matrix)
    }
    sails.instanceMatrix.needsUpdate = true
    hulls.instanceMatrix.needsUpdate = true
    this.scene.add(tagGroup(sails, 'boat-sails'), tagGroup(hulls, 'boat-hulls'))

    // ——— Coastal pines: the Shonan signature — leaning inland, shaped by
    // the sea wind, strung loosely along the top of the beach.
    const PINES = 44
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3527, roughness: 0.95 })
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 3.4, 5), trunkMat, PINES)
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2e4a2e, roughness: 0.95 })
    const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(2.0, 3.6, 7), pineMat, PINES)
    crowns.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PINES * 3), 3)
    trunks.castShadow = SHADOW_DIET.trunks
    crowns.castShadow = true
    const tint = new THREE.Color()
    for (let i = 0; i < PINES; i++) {
      const t = T0 + ((i + 0.5) / PINES) * (T1 - T0) + (this.rngCoast() - 0.5) * 0.004
      this.track.pointAt(t, p)
      offshore(t, out)
      const off = shoreAt(t) - 28 - this.rngCoast() * 18
      const x = p.x + out.x * off
      const z = p.z + out.y * off
      const scale = 0.85 + this.rngCoast() * 0.75
      const lean = 0.14 + this.rngCoast() * 0.2 // tops pushed inland by the onshore wind
      // Lean axis: tilt around the shoreline direction, away from the sea.
      const yaw = Math.atan2(out.x, out.y)
      dummy.position.set(x, BASE_GROUND_Y + 1.6 * scale, z)
      dummy.rotation.set(0, yaw, 0)
      // Negative: the sea wind pushes the APEX inland (風衝樹形) — the
      // positive sign leaned the trunks toward the water (Haruto, round 1).
      dummy.rotateX(-lean)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      trunks.setMatrixAt(i, dummy.matrix)
      dummy.position.set(x - out.x * lean * 4.4 * scale, BASE_GROUND_Y + (3.4 + 1.7) * scale, z - out.y * lean * 4.4 * scale)
      dummy.updateMatrix()
      crowns.setMatrixAt(i, dummy.matrix)
      tint.setHSL(0.33 + this.rngCoast() * 0.05, 0.34, 0.19 + this.rngCoast() * 0.09)
      crowns.setColorAt(i, tint)
    }
    trunks.instanceMatrix.needsUpdate = true
    crowns.instanceMatrix.needsUpdate = true
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
    this.scene.add(tagGroup(trunks, 'coast-pine-trunks'), tagGroup(crowns, 'coast-pine-crowns'))
    this.seasonalPools.push(registerPool('pine', crowns.instanceColor!))
  }

  /**
   * The groves (D2-3): 雑木林 masses and 屋敷林 windbreaks on the quiet
   * stretches. Where they go is groveLayout.ts, on its own 'groves' stream,
   * against everything the builders above have already placed (houses,
   * boards, the road, the shells); what they may cost is groveContract.ts,
   * enforced here with the same function the test runs. One mesh per open
   * run of the ring, in the scrub's own material (same program), no shadow,
   * no cut-out, no texture; switched off past the fog by the draw-distance
   * pass. `?groves=off` builds none and rolls none of their dice.
   */
  private buildGroves() {
    if (!GFX.groves || !this.scrubMat) return
    const track = this.track
    const len = track.getLength()
    const markers = STATIONS.map((_, i) => track.markerFor(i).tFraction)
    const wrap = (t: number) => ((t % 1) + 1) % 1
    const at = (t: number, off: number) => {
      const p = track.pointAt(wrap(t))
      const f = track.tangentAt(wrap(t))
      const l = Math.hypot(f.x, f.z)
      return { x: p.x - (f.z / l) * off, y: p.y, z: p.z + (f.x / l) * off }
    }
    // The driver's sight targets: every station (300 u, both ways), its
    // approach boards as built (300 u), the level crossing (260 u each way)
    // and the tunnel portals (150 u each way).
    const sights: SightTarget[] = []
    for (let s = 0; s < N; s++) {
      const pts = [-PLATFORM_GEOM.len / 2, 0, PLATFORM_GEOM.len / 2].map((d) => {
        const p = at(markers[s] + d / len, 0)
        return { x: p.x, y: p.y + 2, z: p.z }
      })
      sights.push({ kind: 'station', t: markers[s], points: pts, reach: 300, both: true })
    }
    for (const b of this.lineBoards) sights.push({ kind: 'board', t: b.t, points: [{ x: b.x, y: b.y, z: b.z }], reach: 300, both: false })
    const crossT = this.crossingTFraction()
    sights.push({ kind: 'crossing', t: crossT, points: [-6, 0, 6].map((o) => ({ ...at(crossT, o), y: at(crossT, o).y + 1.5 })), reach: 260, both: true })
    const center = track.trenchCenterFraction
    for (const tp of [center - trenchPortalOffset(), center + trenchPortalOffset()]) {
      sights.push({ kind: 'portal', t: tp, points: [{ ...at(tp, 0), y: at(tp, 0).y + 3 }], reach: 150, both: true })
    }
    const world: GroveWorld = {
      length: len,
      pointAt: (t) => track.pointAt(wrap(t)),
      tangentAt: (t) => track.tangentAt(wrap(t)),
      trenchDepthAt: (t) => track.trenchDepthAt(wrap(t)),
      markers,
      tiers: STATIONS.map((st) => st.theme.tier),
      bay: STATIONS.map((st) => st.theme.district === 'bay'),
      doorLeft: STATIONS.map((st) => st.doorSide === 'left'),
      groundAt: (t, off, x, z) => groundHeightAt(track.pointAt(wrap(t)).y, off) + terrainRelief(x, z, Math.abs(off)),
      propBlocked: (x, z, r) => this.shells.propBlocked(x, z, r),
      nearRoad: (x, z, r) => this.isNearRoad(x, z, r),
      houses: this.groveHouses,
      sights,
      hillCenter: markers[STATIONS.findIndex((st) => st.id === HILL_STATION_ID)],
      naraIndex: STATIONS.findIndex((st) => st.id === 'nara'),
    }
    const layout = layoutGroves(world, worldStream('groves'))

    // The unit crown: a once-subdivided icosphere, shared vertices so it
    // shades round — its underside turns from the sun and darkens on its own
    // (no vertex colours) — with the buried faces of its base left out.
    const arrays = groveCrownArrays()
    const geo = new THREE.BufferGeometry()
    Object.assign(geo, { type: 'GroveCrownGeometry', parameters: { baseRing: GROVE_RULES.baseRing } })
    geo.setAttribute('position', new THREE.BufferAttribute(arrays.position, 3))
    geo.setIndex(new THREE.BufferAttribute(arrays.index, 1))
    geo.computeVertexNormals()
    const dummy = new THREE.Object3D()
    const tint = new THREE.Color()
    const meshes: THREE.InstancedMesh[] = []
    for (const chunk of layout.chunks) {
      // Windbreaks after the coppice, so each kind is one range of the tint
      // attribute: maples redden, the evergreens stay (registerPool ranges).
      const zoki = chunk.groves.filter((g) => g.kind === 'zoki').flatMap((g) => g.crowns)
      const yashiki = chunk.groves.filter((g) => g.kind === 'yashiki').flatMap((g) => g.crowns)
      const crowns = [...zoki, ...yashiki]
      if (crowns.length === 0) continue
      const mesh = new THREE.InstancedMesh(geo, this.scrubMat, crowns.length)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(crowns.length * 3), 3)
      crowns.forEach((k, i) => {
        dummy.position.set(k.x, k.y, k.z)
        dummy.rotation.set(0, k.yaw, 0)
        dummy.scale.set(k.rx, k.ry, k.rz)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        mesh.setColorAt(i, tint.setHSL(k.h, k.s, k.l))
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
      mesh.castShadow = false
      mesh.computeBoundingSphere()
      this.scene.add(tagGroup(mesh, 'grove-crowns'))
      // What beforeRender's fog and size tests read: each crown's centre, reach, top and largest size.
      const cull = new Float32Array(crowns.length * GROVE_CULL_STRIDE)
      crowns.forEach((k, i) => cull.set([k.x, k.y, k.z, Math.max(k.rx, k.ry, k.rz), k.y + CROWN_TOP * k.ry, crownSize(k.rx, k.ry, k.rz)], i * GROVE_CULL_STRIDE))
      this.groveCull.push({ mesh, crowns: cull })
      if (zoki.length) this.seasonalPools.push(registerPool('broadleaf', mesh.instanceColor, 0, zoki.length))
      if (yashiki.length) this.seasonalPools.push(registerPool('pine', mesh.instanceColor, zoki.length, yashiki.length))
      meshes.push(mesh)
    }

    // The contract, from what was actually built (groveContract.ts).
    const ring: { x: number; z: number; y: number }[] = []
    for (let i = 0; i < 2000; i++) ring.push(track.pointAt(i / 2000))
    const groundAtXZ = (x: number, z: number) => {
      let best = 0
      let bd = Infinity
      for (let i = 0; i < ring.length; i++) {
        const d = (ring[i].x - x) ** 2 + (ring[i].z - z) ** 2
        if (d < bd) {
          bd = d
          best = i
        }
      }
      const t = best / ring.length
      const p = track.pointAt(t)
      const f = track.tangentAt(t)
      const l = Math.hypot(f.x, f.z)
      const off = (x - p.x) * (-f.z / l) + (z - p.z) * (f.x / l)
      return groundHeightAt(p.y, off) + terrainRelief(x, z, Math.abs(off))
    }
    const spheres = chunkSpheres(layout)
    const bound = inViewBound(world, spheres)
    const crownsTotal = meshes.reduce((a, m) => a + m.count, 0)
    const mats = new Set(meshes.map((m) => m.material as THREE.MeshStandardMaterial))
    const report: GroveReport = {
      chunks: layout.chunks.length,
      meshes: meshes.length,
      crowns: crownsTotal,
      triangles: crownsTotal * GROVE_CROWN_TRIANGLES,
      trianglesPerChunkMax: Math.max(0, ...meshes.map((m) => m.count * GROVE_CROWN_TRIANGLES)),
      drawsInViewMax: bound.draws,
      trianglesInViewMax: bound.triangles,
      shadowCasters: meshes.filter((m) => m.castShadow).length,
      alphaTest: [...mats].filter((m) => m.alphaTest > 0 || m.transparent || m.alphaToCoverage).length,
      textures: [...mats].filter((m) => m.map || m.emissiveMap || m.normalMap || m.roughnessMap || m.alphaMap).length,
      materials: mats.size,
      floating: floatingCrowns(layout, groveBaseRing(), groundAtXZ),
      yashikiOffSide: yashikiOffSide(layout),
      occlusions: sightOcclusions(world, layout),
      groves: layout.chunks.reduce((a, c) => a + c.groves.length, 0),
      yashikiCrowns: layout.chunks.reduce((a, c) => a + c.groves.filter((g) => g.kind === 'yashiki').reduce((b, g) => b + g.crowns.length, 0), 0),
    }
    enforceGroveBudget(report, import.meta.env.DEV)
    if (import.meta.env.DEV) {
      // Where the windbreaks stand (station ahead and distance to it), for a camera to go and look.
      const yashiki = layout.chunks.flatMap((c) => c.groves.filter((g) => g.kind === 'yashiki')).map((g) => {
        const ahead = markers.findIndex((m) => m > wrap(g.t))
        const s = ahead < 0 ? 0 : ahead
        return { station: STATIONS[s].id, distance: Math.round(wrap(markers[s] - g.t) * len), crowns: g.crowns.length }
      })
      document.documentElement.dataset.groves = JSON.stringify({ ...report, refused: layout.refused, yashiki })
    }
  }

  /**
   * Called for every frame three is about to draw, with the camera that will
   * draw it (Game's scene.onBeforeRender).
   *
   * The far range takes the colour of the sky above it (ridgeLayout.ts, ridgeShade).
   *
   * A grove mesh is switched off when EVERY one of its crowns is outside the
   * lens, past the point where the fog has taken all of its colour, or under
   * GROVE_RULES.minDrawPx tall on screen. The fog factor is
   * smoothstep(near, far, depth × haze) and the haze multiplier
   * (atmosphere.ts) is read off this frame's own uniforms at each crown's
   * top, where it is smallest: past that, a crown is drawn in the exact fog
   * colour of the meadow behind it, so switching it off changes no pixel.
   * The size cut is for the wide lenses: fog goes by depth along the view,
   * so at the edge of the platform camera's 134° a crown across the ring
   * keeps its colour while shrinking to a speck — a whole draw for it. The
   * generic draw-distance pass (drawDistance.ts) tests one sphere on depth
   * alone, which kept whole groves drawn that were nothing but fog.
   */
  beforeRender(camera: THREE.Camera) {
    const fog = this.scene.fog
    if (this.ridge) {
      // Before the first update (a frame drawn straight after the build), find the dome in the scene.
      if (!this.dome) {
        this.scene.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined
          if (!this.dome && m?.isShaderMaterial && m.uniforms?.uHorizonBand && m.uniforms.bottomColor) this.dome = m
        })
      }
      if (this.dome) this.paintRidge(this.ridge, this.dome, camera)
    }
    // The boards are at most a couple of pixels across beyond here. Never
    // submit multiple stations down the line just because the weather is clear.
    for (const sign of this.stopDiamonds) {
      const bound = sign.geometry.boundingSphere!
      sign.visible = camera.position.distanceToSquared(bound.center) < (bound.radius + 215) ** 2
    }
    for (const wood of this.boughs) {
      const bound = wood.geometry.boundingSphere!
      wood.visible = camera.position.distanceToSquared(bound.center) < (bound.radius + 320) ** 2
    }
    if (this.groveCull.length === 0) return
    if (!(fog instanceof THREE.Fog)) {
      for (const g of this.groveCull) g.mesh.visible = true
      return
    }
    const a = ATMO_UNIFORMS.uAtmo.value
    const e = camera.matrixWorld.elements
    // The camera looks down its −Z.
    const fx = -e[8]
    const fy = -e[9]
    const fz = -e[10]
    const px = e[12]
    const py = e[13]
    const pz = e[14]
    // Pixels per unit of size at unit distance, on the screen's CSS height (the 370 px of the rule).
    const lens = camera as THREE.PerspectiveCamera
    const screenPx = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : GROVE_RULES.screenPx
    const focal = lens.isPerspectiveCamera ? (screenPx * lens.zoom) / (2 * Math.tan(THREE.MathUtils.degToRad(lens.fov) / 2)) : Infinity
    // The frustum, per crown: the mesh's own sphere spans a whole stretch,
    // so three keeps it whenever ANY of it is in the lens — and a crown
    // behind the camera has a negative depth, which the fog test below
    // would read as "nearer than the fog starts".
    const frustum = this.groveFrustum.setFromProjectionMatrix(this.groveProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const sphere = this.groveSphere
    const S = GROVE_CULL_STRIDE
    for (const g of this.groveCull) {
      const c = g.crowns
      let visible = false
      for (let i = 0; i < c.length && !visible; i += S) {
        sphere.center.set(c[i], c[i + 1], c[i + 2])
        sphere.radius = c[i + 3] * 1.1
        if (!frustum.intersectsSphere(sphere)) continue
        const dx = c[i] - px
        const dy = c[i + 1] - py
        const dz = c[i + 2] - pz
        const dist = Math.hypot(dx, dy, dz) - c[i + 3]
        if (dist > 0 && (c[i + 5] / dist) * focal < GROVE_RULES.minDrawPx) continue
        const depth = dx * fx + dy * fy + dz * fz - c[i + 3]
        if (depth <= fog.near) {
          visible = true
          break
        }
        const h = Math.max(c[i + 4] - HAZE_BASE_Y, 0)
        const x1 = h * a.x
        const x2 = h / HAZE_GROUND_LAYER
        const g1 = x1 < 1e-3 ? 1 - 0.5 * x1 : (1 - Math.exp(-x1)) / x1
        const g2 = x2 < 1e-3 ? 1 - 0.5 * x2 : (1 - Math.exp(-x2)) / x2
        const mult = 1 + (g1 + a.w * g2 - 1) * a.y
        visible = depth * mult < fog.far
      }
      g.mesh.visible = visible
    }
  }

  /**
   * The far range's colours for this frame (ridgeLayout.ts, RidgePainter),
   * from the dome's own uniforms, the haze band and the sun's height, read
   * where the sky shader reads them, and from where the eye is (each crest
   * against the sky up to the elevation it stands at from there). The painter returns before any work
   * when those floats and the eye have not moved, and rewrites the 120 × 8 texels
   * (3.8 KB) only when the sky moved by a quarter of a step of the 8-bit
   * output or the season repainted the ridges. Nothing here allocates: the
   * uniforms go in as they are.
   */
  private paintRidge(r: NonNullable<Scenery['ridge']>, dome: THREE.ShaderMaterial, camera: THREE.Camera) {
    const u = dome.uniforms
    const e = camera.matrixWorld.elements
    const repainted = r.painter.update(
      u.bottomColor.value,
      u.midColor.value,
      u.topColor.value,
      ATMO_UNIFORMS.uAtmoHorizon.value,
      ATMO_UNIFORMS.uAtmoSunTint.value,
      u.uHorizonBand.value as number,
      (u.sunDir.value as THREE.Vector3).y,
      e[12],
      e[13],
      e[14],
      r.colours.array as Float32Array,
      r.colours.version,
      r.texels.image.data as Uint8Array,
    )
    if (repainted) r.texels.needsUpdate = true
  }

  private buildClouds() {
    // `?sky=lite` is 0.2.3 to the byte: flat blob, flat shader. Otherwise the
    // cumulus atlas with its own lighting — `sunDir` and `shade` are simply
    // unused by the lite program.
    const lite = SKY_LITE
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: lite ? makeCloudTexture() : makeCumulusAtlas() },
        tint: { value: new THREE.Color(0xffffff) },
        opacity: { value: 0.85 },
        uTime: { value: 0 },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        shade: { value: 1 },
        lowSun: { value: 0 },
        lid: { value: 0 },
      },
      vertexShader: lite ? CLOUD_VERTEX : CUMULUS_VERTEX,
      fragmentShader: lite ? CLOUD_FRAGMENT : CUMULUS_FRAGMENT,
      transparent: true,
      depthWrite: false,
    })
    // Allocated for the fullest season's ring (summer's, seasonLook.ts); the
    // live `count` is set by seedClouds. Still one instanced draw.
    this.cloudsMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.cloudMat, SKY_LITE ? CLOUD_COUNT : Math.max(CLOUD_COUNT_VOLUME, CLOUD_COUNT_MAX))
    this.cloudsMesh.frustumCulled = false
    // NOT part of the static world, however much it looks like scenery: the
    // ring is reseeded on every weather change, and the draws come off the
    // 'clouds' stream in the order the weather happened to change — so going
    // to storm and back to clear does NOT restore the previous sky. That is
    // correct behaviour (the director asked for it: "rain can't be the same
    // clouds as fair weather") and it is also exactly why they cannot sit in
    // a hash whose whole job is "same seed, same number". They still show up
    // under dynamicParts, so the day they need pinning it is visible there.
    this.cloudsMesh.userData.dynamic = true
    // Drawn after the stars (which sit at the camera's own position and so
    // sort "nearest"): otherwise star points paint straight over cloud
    // bodies at dawn/dusk, reading as speckly noise on the clouds.
    this.cloudsMesh.renderOrder = 2
    this.scene.add(this.cloudsMesh)
    this.seedClouds()
  }

  /**
   * (Re)places the cloud ring for the current weather — fresh shapes every
   * time the weather changes, so the sky is never "always the same clouds"
   * (Rubén's note). Clear: sparse fair-weather puffs, high and far. Cloudy:
   * fuller and lower. Rain/snow: a heavy lid — big, low, stretched slabs.
   */
  private seedClouds() {
    const heavy = this.weatherLook === 'rain' || this.weatherLook === 'storm'
    const mid = this.weatherLook === 'cloudy'
    const vol = !SKY_LITE
    // Fair-weather volume clouds dress for the season (seasonLook.ts): spring
    // fewer and smaller under its haze, summer more, bigger and lower in the
    // cab's window. Autumn, winter, every other weather and `?sky=lite` keep
    // the 0.2.4 ring: 36 (or 26) billboards, the same draws from the stream.
    const look = vol && !heavy && !mid ? cloudLook(this.season, SEASONS_LEGACY) : null
    this.cloudsMesh.count = look ? look.count : vol ? CLOUD_COUNT_VOLUME : CLOUD_COUNT
    const size = look ? look.size : 1
    const lift = look ? look.lift : 1
    const dummy = new THREE.Object3D()
    const count = this.cloudsMesh.count
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.rngClouds() * 0.4
      // Kept far out, with width capped relative to distance, so no single
      // transparent quad ever eats a huge slice of mobile fill rate.
      const radius = heavy ? 1100 + this.rngClouds() * 1900 : mid ? 1300 + this.rngClouds() * 2100 : 1500 + this.rngClouds() * 2400
      const w =
        size *
        Math.min(
          heavy ? 520 + this.rngClouds() * 520 : mid ? 400 + this.rngClouds() * 500 : 320 + this.rngClouds() * 480,
          radius * (heavy ? 0.4 : 0.28),
        )
      // Volume clouds ride lower in fair weather: the cab's window of sky is
      // a strip a dozen degrees tall, and the old 300–680 band parked half
      // the ring above it. Same draws from the stream either way.
      const y = heavy ? 200 + this.rngClouds() * 220 : mid ? 250 + this.rngClouds() * 300 : vol ? (CLEAR_CLOUD_Y[0] + this.rngClouds() * CLEAR_CLOUD_Y[1]) * lift : 300 + this.rngClouds() * 380
      dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      // Storm slabs flatten out; fair-weather puffs stay rounder. A volume
      // cloud keeps its atlas tile's own 2:1, or the spheres turn to eggs.
      dummy.scale.set(w, w * (heavy ? (vol ? 0.36 : 0.3) : vol ? 0.5 : 0.42), 1)
      dummy.updateMatrix()
      this.cloudsMesh.setMatrixAt(i, dummy.matrix)
    }
    this.cloudsMesh.instanceMatrix.needsUpdate = true
  }

  /** The sky dresses for the weather: reseeds the cloud ring and drives the storm-vs-snow tint in update(). */
  setWeather(weather: Weather) {
    if (weather === this.weatherLook) return
    this.weatherLook = weather
    this.seedClouds()
  }

  /**
   * `trainT` is the train's current progress fraction — used to gate the
   * level-crossing blink/bell to actual approaches. No allocations in here:
   * all colors are module constants or reused scratch objects (Marco's rule).
   */
  update(dt: number, dayNight: DayNightCycle, trainT: number, speedKmh = 0) {
    this.time += dt
    this.dome ??= dayNight.skyMesh.material as THREE.ShaderMaterial
    const night = dayNight.nightFactor
    const horizon = dayNight.horizonColor
    // Blossom cards: sway clock + the night dimmer their unlit shader needs.
    this.sakuraCloud.tick(this.time, night)
    this.breeze?.tick(this.time, night, this.weatherLook === 'storm' || this.weatherLook === 'rain')

    // Fuji sits against the sky: tint toward the horizon color by day, nearly
    // silhouette-black at night, warm at dawn/dusk automatically because the
    // horizon color itself warms.
    // 0.62 → 0.74 body / 0.35 → 0.48 snow-toward-horizon: at the old weights
    // the whole mountain washed out into a pale ghost by day.
    this.fujiBodyMat.color.copy(horizon).lerp(FUJI_TINT, 0.74).multiplyScalar(1 - night * 0.55)
    this.fujiSnowMat.color.copy(SNOW_TINT).lerp(horizon, 0.48).multiplyScalar(1 - night * 0.5)

    // Landmark illumination fades in with dusk; by day their base color leans
    // toward the horizon so the fog-free materials still feel distant.
    this.towerGlowMat.emissiveIntensity = night * 0.85
    this.towerGlowMat.color.copy(TOWER_RED).lerp(horizon, (1 - night) * 0.45)
    this.relaySteelMat.color.copy(RELAY_STEEL).lerp(horizon, (1 - night) * 0.5)
    this.relaySignalMat.emissiveIntensity = night * (GFX.showa ? 0.55 : 1.1)
    this.bridgeGlowMat.emissiveIntensity = night * (GFX.showa ? 0.34 : 0.55)
    if (GFX.showa) {
      this.relaySignalMat.color.copy(RELAY_RED).lerp(horizon, (1 - night) * 0.32)
    } else {
      // Legacy comparison only: Skytree's two hues and the rainbow deck.
      this.relaySignalMat.color.copy(this.relaySteelMat.color)
      const miyabi = 0.5 + 0.5 * Math.sin(this.time * 0.045)
      this.relaySignalMat.emissive.copy(SKYTREE_IKI).lerp(SKYTREE_MIYABI, miyabi)
      this.bridgeGlowMat.emissive.setHSL((this.time * 0.012) % 1, 0.55, 0.6)
    }
    // The main cables are an unlit line: at a constant pale grey they stayed
    // full white all night, fog-free, and from across the ring — where the
    // towers and the deck sink below the skyline — they hung alone in the
    // sky as a white streak (blind test, Dōtonbori 21:30). They take the
    // light the towers take instead: toward the horizon by day like every
    // fog-free landmark, near the night sky after dark.
    if (!GFX.bridgeCableLegacy) {
      this.bridgeCableMat.color.copy(BRIDGE_CABLE_COLOR).lerp(horizon, 0.35).multiplyScalar(1 - night * 0.85)
    }
    for (const mat of this.neonMats) {
      mat.emissiveIntensity = THREE.MathUtils.lerp(0.08, 2.4, night)
    }
    // House/skyline windows switch on per-window via the progressive shader.

    // The fumikiri only comes alive when the train is actually bearing down
    // on it (or just past it) — light and bell gate together.
    const trackLen = this.track.getLength()
    const remaining = (((this.crossingT - trainT + 1.5) % 1) - 0.5) * trackLen
    this.crossing?.update(dt, remaining, speedKmh)
    this.crossingBellActive = this.crossing?.alarm ?? (Math.abs(remaining) < 260)
    this.crossingBlinkPhase = this.crossing?.blink ?? (this.crossingBellActive && Math.sin(this.time * Math.PI * 2.8) > 0)
    for (const lights of this.crossingLights) {
      lights.a.emissiveIntensity = this.crossingBlinkPhase ? 2.2 : 0.05
      lights.b.emissiveIntensity = !this.crossingBellActive || this.crossingBlinkPhase ? 0.05 : 2.2
    }

    // Sakura petals drift and fall on a gentle sinusoidal breeze. Outside
    // spring only the evergreen (hill garden) clusters keep shedding; the
    // rest park their petals under the world.
    if (this.petalsMesh) {
      const attr = this.petalsMesh.geometry.getAttribute('position') as THREE.BufferAttribute
      const arr = attr.array as Float32Array
      const n = arr.length / 3
      const springActive = this.season === 'spring'
      for (let i = 0; i < n; i++) {
        const cluster = this.sakuraClusters[(i / PETALS_PER_CLUSTER) | 0]
        if (!springActive && !cluster.always) {
          arr[i * 3 + 1] = -120
          continue
        }
        const cx = this.petalSeeds[i * 4]
        const cz = this.petalSeeds[i * 4 + 1]
        const phase = this.petalSeeds[i * 4 + 2]
        const fall = this.petalSeeds[i * 4 + 3]
        const local = (this.time * fall + phase) % 8 // loops each petal from canopy height back to the top
        arr[i * 3] = cx + Math.sin(this.time * 0.7 + phase) * 1.6
        arr[i * 3 + 1] = this.petalGroundY[i] + 8.2 - local
        arr[i * 3 + 2] = cz + Math.cos(this.time * 0.5 + phase * 1.7) * 1.6
      }
      attr.needsUpdate = true
    }

    // Clouds: white by day, dusk-tinted, near-invisible dark at night — and
    // dressed for the weather as the overcast closes in: RAIN brings true
    // dark nimbus (Rubén: "tiene que haber nubes oscuras en lluvia"), while
    // a snowfall keeps the light ash lid that reads as snow-laden, and
    // plain cloudy sits in between.
    const o = dayNight.overcast
    const storm = this.weatherLook === 'storm'
    const raining = this.weatherLook === 'rain' || storm
    const snowing = raining && this.season === 'winter'
    // A blizzard keeps snow's light lid but drops it a stop darker; a rain
    // storm gets the darkest nimbus in the wardrobe.
    const overcastTintTarget = snowing ? (storm ? MID_CLOUD : OVERCAST_CLOUD) : raining ? STORM_CLOUD : MID_CLOUD
    const tint = this.cloudMat.uniforms.tint.value as THREE.Color
    // The cloud shaders write display-referred colour (no output conversion),
    // which is the space every tint below was tuned in. The sky dome DOES
    // convert since the air pass (atmosphere.ts), so the horizon colour is
    // taken to display space first — otherwise a cloud is tinted with the
    // linear number of a sky that is shown as its sRGB one, and floats dark
    // and grey against it.
    tint.copy(horizon).convertLinearToSRGB().lerp(WHITE, 0.55).multiplyScalar(1 - night * 0.82)
    if (o > 0.001) tint.lerp(overcastTintTarget, (raining && !snowing ? 0.85 : 0.7) * o)
    this.cloudMat.uniforms.opacity.value = (0.85 - night * 0.55) * (1 + (raining ? 0.3 : 0.18) * o) * (SKY_LITE ? 1 : 1 - CLOUD_VOLUME_LID_SHEER * o)
    this.cloudMat.uniforms.uTime.value = this.time
    // Volume shading fades to the flat colour where there is no sun to model
    // it: at night, under a closing lid (diffuse light has no direction), and
    // in a lightning flash — the lid lights up from inside, evenly, exactly as
    // bright as the flat clouds did.
    ;(this.cloudMat.uniforms.sunDir.value as THREE.Vector3).copy(dayNight.sunDirection)
    // The flat blobs let the flashing sky show through their thin bodies;
    // the solid volumes hide it, so they take the flash on themselves — the
    // lid lit from within, as bright on screen as the see-through blobs were.
    if (!SKY_LITE && dayNight.flash > 0.001) tint.lerp(CLOUD_FLASH, Math.min(1, dayNight.flash) * CLOUD_FLASH_LIFT)
    this.cloudMat.uniforms.lid.value = o
    if (GFX.polish && !SKY_LITE) {
      this.cloudMat.uniforms.lowSun.value = (1 - o) * (1 - THREE.MathUtils.smoothstep(Math.abs(dayNight.sunDirection.y), 0.06, 0.44)) * 0.84
    }
    this.cloudMat.uniforms.shade.value = (1 - night) * (1 - CLOUD_SHADE_OVERCAST * o) * (1 - Math.min(1, dayNight.flash))

    // The sea breathes: streak texture creeping shoreward, foam pulsing on
    // the ~9-second rhythm of real surf. Two uniform-ish writes per frame.
    if (this.seaTexture) {
      this.seaTexture.offset.y = (this.time * 0.006) % 1
      this.seaTexture.offset.x = Math.sin(this.time * 0.05) * 0.02
    }
    if (this.foamMat) this.foamMat.opacity = 0.3 + 0.18 * (0.5 + 0.5 * Math.sin(this.time * 0.7))
  }

  /**
   * One-off seasonal repaint: every registered pool remaps its as-built
   * colors, Fuji swaps snowlines, and the petal gate flips. Costs a few
   * thousand HSL conversions on the frame the player changes season — zero
   * every other frame.
   */
  setSeason(season: Season) {
    const changed = season !== this.season
    this.season = season
    // A fresh fair-weather ring for the new season; other weathers' rings do
    // not depend on it (seedClouds), so they are not reshuffled for nothing.
    if (changed && this.weatherLook === 'clear' && !SKY_LITE && !SEASONS_LEGACY) this.seedClouds()
    for (const pool of this.seasonalPools) applySeasonToPool(pool, season)
    // The card crowns change SHAPE with the season (bloom/leaf/amber/bare),
    // not just tint; the fallen-petal carpet follows the same spring gate
    // as the drifting petals.
    this.sakuraCloud.setSeason(season)
    this.breeze?.season(season)
    this.petalCarpet.setSeason(season)
    this.fuji.setWinter(season === 'winter')
  }
}

/** A little sloop: triangular main + a hint of jib, one BufferGeometry. */
function makeSailGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  const v = new Float32Array([
    // main sail
    0, 0.4, -0.2, 0, 5.2, -0.2, 0, 0.4, 2.1,
    // jib, slightly forward
    0.06, 0.4, -0.4, 0.06, 3.6, -0.35, 0.06, 0.4, -1.9,
  ])
  g.setAttribute('position', new THREE.BufferAttribute(v, 3))
  g.computeVertexNormals()
  return g
}

/**
 * The sea surface: deep teal with faint wave streaks running shore-parallel,
 * scrolled slowly by Scenery.update(). Streaks, not ripples — from a train
 * the bay reads as long horizontal bands of light, and a tiled ripple
 * pattern would moiré at the grazing angle the cab sees it from.
 */
function makeSeaTexture(): THREE.CanvasTexture {
  // Fixed seed, not a world stream: the sea's streaks are ARTWORK, and the
  // texture should look the same in every world — only its layout is seeded.
  const rnd = mulberry32(0x5ea7)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const base = ctx.createLinearGradient(0, 0, 0, size)
  base.addColorStop(0, '#175066')
  base.addColorStop(1, '#1b5a72')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  // Wave streaks: soft bright bands with darker troughs between them.
  for (let i = 0; i < 46; i++) {
    const y = rnd() * size
    const w = 30 + rnd() * 110
    const x = rnd() * size
    const bright = rnd() < 0.6
    ctx.fillStyle = bright ? 'rgba(180,220,235,0.10)' : 'rgba(8,24,34,0.14)'
    ctx.fillRect(x - w / 2, y, w, 1.5 + rnd() * 2)
  }
  // A scatter of sun glints.
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(210,235,245,${(0.04 + rnd() * 0.08).toFixed(3)})`
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const UP = new THREE.Vector3(0, 1, 0)

// Fixed palette used by update() every frame — hoisted so the per-frame path
// allocates nothing.
const FUJI_TINT = new THREE.Color(0x3d4a63)
const SNOW_TINT = new THREE.Color(0xeef2f8)
const TOWER_RED = new THREE.Color(0xd8442a)
const RELAY_STEEL = new THREE.Color(GFX.showa ? 0xe5e2d4 : 0xb8c4cc)
const RELAY_RED = new THREE.Color(0xc03c27)
/** The harbour bridge's main cables and a scratch-free Color for update(). */
const BRIDGE_CABLE = 0xcdd6e0
const BRIDGE_CABLE_COLOR = new THREE.Color(BRIDGE_CABLE)
const SKYTREE_IKI = new THREE.Color(0x9fd8ff)
const SKYTREE_MIYABI = new THREE.Color(0xc9a0e8)
const WHITE = new THREE.Color(0xffffff)
// Three overcast wardrobes: light ash for snowfall (a charcoal snow sky
// read as smoke plumes — panel ronda 1), a middle gray for plain cloudy,
// and a genuinely dark nimbus for rain (director's note: rain clouds must
// be DARK, and never the same clouds as fair weather).
/** Fair-weather band of the volume clouds: base height and spread (world units). */
const CLEAR_CLOUD_Y = [210, 330] as const
/** How much of the volume shading a full overcast takes away (the rest keeps storm bellies dark). */
const CLOUD_SHADE_OVERCAST = 0.55
/**
 * The flat blobs were never more than 85 % opaque, and the dark nimbus of a
 * storm got its softness from the sky showing through. The atlas is solid at
 * the core, so under a lid it is thinned by this much to keep that softness.
 */
const CLOUD_VOLUME_LID_SHEER = 0.3
/** Sheet-lightning white (DayNightCycle's FLASH_COLOR) and how far a full flash carries a volume cloud towards it. */
const CLOUD_FLASH = new THREE.Color(0xdfe8ff)
const CLOUD_FLASH_LIFT = 0.18
const OVERCAST_CLOUD = new THREE.Color(0x99a1ab)
const MID_CLOUD = new THREE.Color(0x848d98)
const STORM_CLOUD = new THREE.Color(0x424a55)
