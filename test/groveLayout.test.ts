import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief, trenchPortalOffset } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { worldStream } from '../src/game/Rng.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'
import {
  CROWN_TOP,
  GROVE_CROWN_TRIANGLES,
  GROVE_RULES,
  MIN_CROWN_R,
  MIN_CROWN_RY,
  crownPixels,
  emergentHeight,
  inPoseView,
  poseViews,
  groveArcOpen,
  groveBaseRing,
  groveCrownArrays,
  inNaraCone,
  layoutGroves,
  northWestOf,

  sightSegments,
  type GroveHouse,
  type GroveLayout,
  type GroveWorld,
  type SightTarget,
} from '../src/game/groveLayout.ts'
import {
  GROVE_BUDGET,
  assertGroveBudget,
  chunkSpheres,
  enforceGroveBudget,
  floatingCrowns,
  inViewBound,
  sightOcclusions,
  yashikiOffSide,
  type GroveReport,
} from '../src/game/groveContract.ts'

// ————————————————————————————————————————————————————————————————
// The groves on the REAL ring: the real track, the real station shells
// (every StationKit family recipe, recorded the way the game does), the
// mountain road, and the driver's sight targets built the way Scenery
// builds them. Scenery cannot load under node, so the houses — which only
// its builder can place — are stood in by a row per quiet stretch at the
// house rows' own offsets; in the game the builder runs the same rules on
// the real houses and the contract (groveContract.ts) refuses a windbreak
// off the north-west.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  modules.push(mod.family!)
}

const track = new Track()
const L = track.getLength()
const N = STATIONS.length
const shells = ShellClearance.fromRecords(track, recordStationKit(track, planStationKit(modules, STATION_KIT_SUBSTRATES)))
const road = mountainRoadPath(track).map((s) => ({ x: s.x, z: s.z }))
const markers = STATIONS.map((_, i) => track.markerFor(i).tFraction)
const wrap = (t: number) => ((t % 1) + 1) % 1
const at = (t: number, off: number) => {
  const p = track.pointAt(wrap(t))
  const f = track.tangentAt(wrap(t))
  const l = Math.hypot(f.x, f.z)
  return { x: p.x - (f.z / l) * off, y: p.y, z: p.z + (f.x / l) * off }
}

/**
 * The driver's sight targets, as Scenery.buildGroves builds them. The boards
 * and the crossing are copies (Scenery cannot load under node, and
 * levelCrossingT lives there): in the game the builder counts occlusions
 * against the boards as built and the real crossing, and its contract
 * (enforceGroveBudget, occlusions: 0) is what holds the real world.
 */
function sightTargets(): SightTarget[] {
  const out: SightTarget[] = []
  for (let s = 0; s < N; s++) {
    const m = markers[s]
    const pts = [-PLATFORM_GEOM.len / 2, 0, PLATFORM_GEOM.len / 2].map((d) => {
      const p = at(m + d / L, 0)
      return { x: p.x, y: p.y + 2, z: p.z }
    })
    out.push({ kind: 'station', t: m, points: pts, reach: 300, both: true })
    // The approach boards (Scenery.buildApproachBoards: 500/250/100 before, 7.5 on the left).
    for (const d of [500, 250, 100]) {
      const p = at(m - d / L, -7.5)
      out.push({ kind: 'board', t: m - d / L, points: [{ x: p.x, y: p.y + 2.15, z: p.z }], reach: 300, both: false })
    }
  }
  const uji = STATIONS.findIndex((s) => s.id === 'uji')
  const span = wrap(markers[(uji + 1) % N] - markers[uji]) || 0.02
  const crossT = markers[uji] + span * 0.55
  out.push({ kind: 'crossing', t: crossT, points: [-6, 0, 6].map((o) => ({ ...at(crossT, o), y: at(crossT, o).y + 1.5 })), reach: 260, both: true })
  const c = track.trenchCenterFraction
  for (const tp of [c - trenchPortalOffset(), c + trenchPortalOffset()]) {
    out.push({ kind: 'portal', t: tp, points: [{ ...at(tp, 0), y: at(tp, 0).y + 3 }], reach: 150, both: true })
  }
  return out
}

/** Stand-in houses: one every 40 u on the quiet stretches, alternate sides, at the house rows' 16.5…32.5 out. */
function standInHouses(): GroveHouse[] {
  const out: GroveHouse[] = []
  let k = 0
  for (let t = 0; t < 1; t += 40 / L, k++) {
    const side = k % 2 === 0 ? 1 : -1
    const off = side * (16.5 + ((k * 7) % 16))
    const p = at(t, off)
    out.push({ x: p.x, z: p.z, reach: 6.5, t, off })
  }
  return out.filter((h) => groveArcOpen(world, h.t))
}

const world: GroveWorld = {
  length: L,
  pointAt: (t) => track.pointAt(wrap(t)),
  tangentAt: (t) => track.tangentAt(wrap(t)),
  trenchDepthAt: (t) => track.trenchDepthAt(wrap(t)),
  markers,
  tiers: STATIONS.map((s) => s.theme.tier),
  bay: STATIONS.map((s) => s.theme.district === 'bay'),
  doorLeft: STATIONS.map((s) => s.doorSide === 'left'),
  groundAt: (t, off, x, z) => groundHeightAt(track.pointAt(wrap(t)).y, off) + terrainRelief(x, z, Math.abs(off)),
  propBlocked: (x, z, r) => shells.propBlocked(x, z, r),
  nearRoad: (x, z, r) => road.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < r * r),
  houses: [],
  sights: sightTargets(),
  hillCenter: markers[STATIONS.findIndex((s) => s.id === 'kiyomizu')],
  naraIndex: STATIONS.findIndex((s) => s.id === 'nara'),
}
;(world as unknown as { houses: GroveHouse[] }).houses = standInHouses()

const layout: GroveLayout = layoutGroves(world, worldStream('groves'))
const crowns = layout.chunks.flatMap((c) => c.groves.flatMap((g) => g.crowns.map((k) => ({ ...k, kind: g.kind, t: g.t }))))
/** Ground under a plan point as the line sees it: nearest line point, its signed offset. */
function groundAtXZ(x: number, z: number): number {
  let best = 0
  let bd = Infinity
  for (let i = 0; i < 4000; i++) {
    const p = track.pointAt(i / 4000)
    const d = (p.x - x) ** 2 + (p.z - z) ** 2
    if (d < bd) {
      bd = d
      best = i / 4000
    }
  }
  const p = track.pointAt(best)
  const f = track.tangentAt(best)
  const l = Math.hypot(f.x, f.z)
  const off = (x - p.x) * (-f.z / l) + (z - p.z) * (f.x / l)
  return groundHeightAt(p.y, off) + terrainRelief(x, z, Math.abs(off))
}

function report(): GroveReport {
  const spheres = chunkSpheres(layout)
  const bound = inViewBound(world, spheres)
  return {
    chunks: layout.chunks.length,
    meshes: layout.chunks.length,
    crowns: crowns.length,
    triangles: crowns.length * GROVE_CROWN_TRIANGLES,
    trianglesPerChunkMax: Math.max(...spheres.map((s) => s.triangles)),
    drawsInViewMax: bound.draws,
    trianglesInViewMax: bound.triangles,
    shadowCasters: 0,
    alphaTest: 0,
    textures: 0,
    materials: 1,
    floating: floatingCrowns(layout, groveBaseRing(), groundAtXZ),
    yashikiOffSide: yashikiOffSide(layout),
    occlusions: sightOcclusions(world, layout),
    groves: layout.chunks.reduce((a, c) => a + c.groves.length, 0),
    yashikiCrowns: crowns.filter((k) => k.kind === 'yashiki').length,
  }
}
const real = report()

test('hay bosquetes, y el contrato del builder pasa con la disposición real', () => {
  assert.ok(real.crowns > 150, `${real.crowns} copas`)
  assert.ok(layout.chunks.some((c) => c.groves.some((g) => g.kind === 'yashiki')), 'algún 屋敷林')
  assert.doesNotThrow(() => assertGroveBudget(real), JSON.stringify(real))
  assert.ok(real.drawsInViewMax <= 2 && real.trianglesInViewMax <= 18_000 && real.triangles <= 80_000, JSON.stringify(real))
})

test('cada eje del contrato se vigila por separado (lanza en desarrollo, registra en producción)', () => {
  for (const patch of [
    { drawsInViewMax: 3 },
    { trianglesInViewMax: 18_001 },
    { triangles: 80_001 },
    { shadowCasters: 1 },
    { alphaTest: 1 },
    { textures: 1 },
    { materials: 2 },
    { meshes: real.chunks + 1 },
    { floating: 1 },
    { yashikiOffSide: 1 },
    { occlusions: 1 },
  ]) {
    assert.throws(() => assertGroveBudget({ ...real, ...patch }), JSON.stringify(patch))
    const logged: string[] = []
    assert.equal(enforceGroveBudget({ ...real, ...patch }, false, (m) => logged.push(m)), false)
    assert.equal(logged.length, 1)
  }
  assert.equal(GROVE_BUDGET.drawsInView, 2)
})

test('solo en tramos quiet, lejos de toda estación (y por tanto ≥ 20 u de cualquier andén)', () => {
  for (const k of crowns) {
    assert.ok(groveArcOpen(world, k.t), `bosquete en t=${k.t}`)
    for (let s = 0; s < N; s++) {
      const p = track.pointAt(markers[s])
      const d = Math.hypot(p.x - k.x, p.z - k.z) - Math.max(k.rx, k.rz)
      // The platform is ±35 along and 3…14 out: its far corner is < 37 from the marker.
      assert.ok(d - 37 >= 20, `copa a ${(d - 37).toFixed(1)} u del andén de ${STATIONS[s].id}`)
    }
    assert.ok(!shells.propBlocked(k.x, k.z, Math.max(k.rx, k.rz)), 'en una carcasa')
  }
  // Only on quiet stretches.
  for (const k of crowns) {
    const s = STATIONS.findIndex((_, i) => i === N - 1 || (markers[i] <= wrap(k.t) && wrap(k.t) < markers[i + 1]))
    assert.equal(STATIONS[s].theme.tier, 'quiet')
  }
})

test('0 copas en las poses de las estaciones urban y bay: cabina, órbita y cámara de andén, hasta la niebla', () => {
  const views = poseViews(world)
  // Every urban or bay station: cab and orbit at each pose distance, and its platform camera.
  const others = STATIONS.filter((s) => s.theme.tier === 'urban' || s.theme.district === 'bay').length
  assert.equal(views.length, others * (2 * GROVE_RULES.poseDistances.length + 1))
  for (const k of crowns) assert.ok(!inPoseView(world, k.x, k.z, Math.max(k.rx, k.rz)), `copa a la vista de una pose (${k.x.toFixed(0)}, ${k.z.toFixed(0)})`)
  // The rule bites: straight down the line from Susukino's cab, 800 u out, is in view; behind its cab, 50 u off its far side, too (the orbit looks back).
  const su = STATIONS.findIndex((s) => s.id === 'susukino')
  const eye = at(markers[su] - 300 / L, 0)
  const ahead = at(markers[su] - 300 / L + 800 / L, 0)
  assert.ok(inPoseView(world, ahead.x, ahead.z, 6))
  // …and the fog ends it: 2000 u away from every non-quiet camera nothing is in view.
  assert.ok(!inPoseView(world, eye.x + 1e5, eye.z, 6))
  // Groves on more than one stretch now (the first cut, a 1,500 u circle round every urban camera, left only Takayama→Uji).
  const stretches = new Set(crowns.map((k) => STATIONS[STATIONS.findIndex((_, i) => i === N - 1 || (markers[i] <= wrap(k.t) && wrap(k.t) < markers[i + 1]))].id))
  assert.ok(stretches.size >= 4, `tramos con bosquetes: ${[...stretches].join(', ')}`)
})

test('0 oclusiones: estaciones (300 u), paso a nivel (260 u), portales (150 u), carteles (300 u) y cualquier cartel de vía', () => {
  // The same count the builder's contract demands 0 of (sightOcclusions), on this layout.
  assert.equal(real.occlusions, 0)
  let segments = 0
  for (const target of world.sights) segments += sightSegments(world, target).length
  assert.ok(segments > 5000, `${segments} líneas de visión`)
  // The count bites: a crown put on a sight line is caught.
  const target = world.sights.find((s) => s.kind === 'crossing')!
  const [a, b] = sightSegments(world, target)[3]
  const k0 = crowns[0]
  const planted: GroveLayout = { chunks: [{ t0: 0, t1: 1, groves: [{ kind: 'zoki', t: target.t, crowns: [{ ...k0, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }] }] }], refused: {} }
  assert.equal(sightOcclusions(world, planted), 1)
})

test('Nara: ninguna copa en el cono central de su aproximación (nara-cab-day igual con y sin bosquetes)', () => {
  for (const k of crowns) assert.ok(!inNaraCone(world, k.x, k.z, Math.max(k.rx, k.rz)))
})

test('masa que nace del suelo: base hundida vértice a vértice, altura ±30 % dentro de cada bosquete', () => {
  assert.equal(real.floating, 0)
  const ring = groveBaseRing()
  assert.ok(ring.length >= 4, 'la base es un anillo aplanado')
  for (const c of layout.chunks) {
    for (const g of c.groves.filter((x) => x.kind === 'zoki')) {
      const ry = g.crowns.map((k) => k.ry / Math.max(k.rx, 1e-6))
      const hs = g.crowns.map((k) => k.ry)
      const mean = hs.reduce((a, b) => a + b, 0) / hs.length
      assert.ok(Math.max(...hs) / mean >= 1.15 && Math.min(...hs) / mean <= 0.85, `altura ${Math.min(...hs).toFixed(1)}…${Math.max(...hs).toFixed(1)}`)
      assert.ok(ry.length >= GROVE_RULES.zokiCrowns[0])
    }
  }
  // The vertex test bites: lift one crown 2 u and it is caught.
  const lifted: GroveLayout = { ...layout, chunks: [{ ...layout.chunks[0], groves: [{ ...layout.chunks[0].groves[0], crowns: [{ ...layout.chunks[0].groves[0].crowns[0], y: layout.chunks[0].groves[0].crowns[0].y + 2 }] }] }] }
  assert.equal(floatingCrowns(lifted, ring, groundAtXZ), 1)
})

test('ninguna copa por debajo de 3 px a su distancia máxima de vista, ni de ancho ni de alto', () => {
  assert.ok(crownPixels(MIN_CROWN_R) >= 3)
  assert.ok(crownPixels(emergentHeight(MIN_CROWN_RY) / 2) >= 3 - 1e-9)
  for (const k of crowns) {
    // Across (both plan axes) and up (from the ground under it to its top).
    const size = Math.min(2 * k.rx, 2 * k.rz, emergentHeight(k.ry))
    assert.ok(crownPixels(size / 2) >= 3 - 1e-9, `${crownPixels(size / 2).toFixed(2)} px`)
    assert.ok(k.y + CROWN_TOP * k.ry - k.ground >= 2 * MIN_CROWN_R - 1e-6)
  }
})

test('屋敷林 solo pegado a casas existentes y en su lado norte/oeste', () => {
  let n = 0
  for (const c of layout.chunks) {
    for (const g of c.groves) {
      if (g.kind !== 'yashiki') continue
      assert.ok(g.house && world.houses.includes(g.house), 'una casa que existe')
      for (const k of g.crowns) {
        n++
        assert.ok(northWestOf(g.house!, k), `copa al ${Math.atan2(k.z - g.house!.z, k.x - g.house!.x).toFixed(2)} rad`)
        assert.ok(Math.hypot(k.x - g.house!.x, k.z - g.house!.z) <= g.house!.reach + k.rx * 1.2, 'pegada a la casa')
        assert.ok(Math.hypot(k.x - g.house!.x, k.z - g.house!.z) >= g.house!.reach * 0.6 + k.rx * 0.8 - 1e-6, 'sin atravesar la casa')
      }
    }
  }
  assert.ok(n > 0)
  assert.ok(northWestOf({ x: 0, z: 0 }, { x: -5, z: -5 }))
  assert.ok(!northWestOf({ x: 0, z: 0 }, { x: 5, z: 5 }), 'el sureste no')
  assert.ok(!northWestOf({ x: 0, z: 0 }, { x: 5, z: -1 }), 'el este no')
})

test('la copa: icosfera subdividida sin las caras enterradas', () => {
  const { index, position } = groveCrownArrays()
  assert.equal(index.length / 3, GROVE_CROWN_TRIANGLES)
  assert.ok(GROVE_CROWN_TRIANGLES < 80 && GROVE_CROWN_TRIANGLES >= 60, `${GROVE_CROWN_TRIANGLES} triángulos`)
  // No face lies wholly in the base ring (those are under the ground in every crown).
  const ring = (i: number) => Math.abs(position[i * 3 + 1] - GROVE_RULES.baseRing) < 1e-6
  for (let f = 0; f < index.length; f += 3) assert.ok(!(ring(index[f]) && ring(index[f + 1]) && ring(index[f + 2])))
})

test('los dados de un bosquete no dependen de si se planta: misma secuencia tras la disposición', () => {
  const a = worldStream('groves')
  let calls = 0
  layoutGroves(world, () => (calls++, a()))
  const b = worldStream('groves')
  let calls2 = 0
  // A world where nothing can stand: same number of dice.
  layoutGroves({ ...world, propBlocked: () => true }, () => (calls2++, b()))
  assert.equal(calls, calls2)
})
