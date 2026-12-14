import test from 'node:test'
import { quietJourneyReserved } from '../src/game/quietJourneyLayout.ts'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { mulberry32, worldStream } from '../src/game/Rng.ts'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { CAB_EYE_Y } from '../src/game/stopDiamond.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { PLATFORM_CLEAR_END, PLATFORM_CLEAR_SIDE } from '../src/game/tracksideClearance.ts'
import { CORRIDOR, CROSSING_GAP_HALF, TRENCH_APPROACH, TRENCH_DEPTH_GAP } from '../src/game/corridorLayout.ts'
import { CCTV_BACK, CCTV_LATERAL } from '../src/game/cctvMount.ts'
import { GROVE_RULES } from '../src/game/groveLayout.ts'
import { UTILITY_POLES, platformStops, poleFootXZ, utilityPoles } from '../src/game/poleLayout.ts'
import { SIGNAL_COLOURS } from '../src/game/facadeLayout.ts'
import { planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'
import type { FabricLot } from '../src/game/cityFabricTypes.ts'
import {
  FABRIC_COAST,
  FABRIC_ORBIT,
  ORBIT_VIEWS,
  fabricCrossingT,
  fabricSightLines,
  fabricSightTargets,
  orbitEye,
  houseSlotKeepOuts,
  obstaclesOverlap,
  orbitBlocks,
  orbitFront,
  segmentHitsSolid,
  tangentYaw,
  zoneAt,
  type FabricObstacle,
} from '../src/game/cityFabricLayout.ts'
import {
  FENCE_LATERAL,
  KINDS_BY_TIER,
  NEAR_ROW,
  NEAR_ROW_BUDGET,
  NEAR_ROW_SHORE_MIN,
  NEAR_ROW_SHADES,
  NEAR_ROW_NIGHT,
  NEAR_ROW_PALETTE,
  nearRowNightScalar,
  NEAR_ROW_HOUSE_PALETTE,
  NOT_ON_SIGN_SIDE,
  NEAR_ROW_HOUSE_GLASS,
  NEAR_ROW_SIGHT,
  ORBIT_FRONT,
  PART_TRIANGLES,
  TrackTable,
  assertNearRowBudget,
  boxesOverlap,
  draftSkirtFits,
  enforceNearRowBudget,
  fabricObstacles,
  hitsSolid,
  lumaOf,
  partSolidsInto,
  partTop,
  shade,
  silhouetteCeiling,
  skirtAt,
  nearRowColours,
  nearRowHouseColour,
  nearRowPlan,
  nearRowReportOf,
  nearRowRhythmFaults,
  nearRowSightLines,
  partSolids,
  quietShare,
  partTriangles,
  type NearRowPiece,
  type NearRowPlan,
  type NearRowWorld,
} from '../src/game/nearRowLayout.ts'

// ————————————————————————————————————————————————————————————————
// The lineside strip of design meeting 4 (D4-4), checked on the plan the
// layout deals on the REAL Track under node: the real 'near-row' stream, the
// real station shells, mountain road, crossing, utility line and Scenery's
// house rows (as the bound of their own formula, houseSlotKeepOuts — the
// game asks the houses as built). The fabric's lots are a SIMULATED plan
// that carries D4-2's shop podium from 9 u (the acta: test it with one that
// does), so the day D4-2 lands the pieces retire from under it on their own.
//
// Every acta condition that node can measure is measured here, on every
// piece, by an independent computation where one exists (the fabric's own
// orbitBlocks, the spline instead of the table, the ground recomputed at
// each corner). The game re-runs the rhythm count on the plan it built (dev
// throws) and the budget through the same `enforceNearRowBudget`.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const src = (...p: string[]) => readFileSync(join(here, '..', 'src', ...p), 'utf8')

const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  if (mod.family) modules.push(mod.family)
}
// As in Game, street objects stay at grade while the railway climbs the viaduct.
const railway = new Track()
const track = new Track(railway)
const L = railway.getLength()
const N = STATIONS.length
const shells = ShellClearance.fromRecords(railway, recordStationKit(railway, planStationKit(modules, STATION_KIT_SUBSTRATES)))
const road = mountainRoadPath(track)
const crossingT = fabricCrossingT(railway)
const groundAt: NearRowWorld['groundAt'] = (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral)
const poleFeet = utilityPoles(track, platformStops(track), undefined, shells).map((p) => poleFootXZ(track, p))

/** World XZ of a point `lat` off the track at arc s (driver's right positive), on the spline. */
function worldAt(s: number, lat: number) {
  const t = (((s / L) % 1) + 1) % 1
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const fn = Math.hypot(f.x, f.z)
  return { x: p.x + (-f.z / fn) * lat, z: p.z + (f.x / fn) * lat, y: p.y, tx: f.x / fn, tz: f.z / fn }
}

/** Scenery's house slots as discs that hold any house the slot can deal (centre range 16.5–32.5, reach 11.6). */
const houseDiscs = houseSlotKeepOuts(track).map((h) => ({ ...worldAt(h.s, h.side * 24.5), reach: 8 + 11.6 }))

/**
 * A simulated D4-2 plan: a lot every 34 u on both sides of every urban and
 * mid stretch, a tower set back to 15 u, and its shop podium from 9 u to
 * 15 u — the worst the acta allows («un bajo "podium" desde 9 u»).
 */
function simulatedLots(): FabricLot[] {
  const lots: FabricLot[] = []
  for (let s = 0; s < L; s += 34) {
    const t = s / L
    const seg = STATIONS.findLastIndex((_, i) => track.markerFor(i).tFraction <= t)
    const tier = STATIONS[seg < 0 ? N - 1 : seg].theme.tier
    if (tier === 'quiet') continue
    for (const side of [1, -1] as const) {
      const offset = 22
      const w = worldAt(s, side * offset)
      lots.push({
        index: lots.length,
        t,
        side,
        row: 1,
        offset,
        width: 20,
        depth: 14,
        floors: 8,
        height: 27.2,
        x: w.x,
        z: w.z,
        groundY: 0,
        yaw: tangentYaw(w.tx, w.tz),
        district: 'business',
        tier,
        zone: zoneAt(track, t),
        block: 0,
        gapBefore: 0,
        podium: { front: 9, depth: 6, floors: 1 },
      })
    }
  }
  return lots
}

const baseWorld: NearRowWorld = { shells, road, crossingT, coast: FABRIC_COAST, groundAt, houses: houseDiscs, poles: poleFeet }
// The test plan in the game's own terms where node can: the fabric and the houses are the bounds above.
let draws = 0
const stream = worldStream('near-row')
const plan: NearRowPlan = nearRowPlan(track, baseWorld, () => (draws++, stream()))
const pieces = plan.pieces

/** A piece's own frame: along and lateral (driver's right positive) of any world point, on the spline. */
function frameOf(p: NearRowPiece) {
  const w = worldAt(p.s, 0)
  return {
    along: (x: number, z: number) => (x - w.x) * w.tx + (z - w.z) * w.tz,
    lateral: (x: number, z: number) => (x - w.x) * -w.tz + (z - w.z) * w.tx,
  }
}
/** The four plan corners of a piece's footprint. */
function cornersOf(p: NearRowPiece): [number, number][] {
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
    const lx = (a * p.depth) / 2
    const lz = (b * p.length) / 2
    return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]
  })
}
const boxOf = (p: NearRowPiece): FabricObstacle => ({ x: p.x, z: p.z, w: p.depth, d: p.length, yaw: p.yaw })
const arc = (a: number, b: number) => {
  let d = (a - b) % L
  if (d > L / 2) d -= L
  if (d < -L / 2) d += L
  return d
}

test('franja: hay franja, en sus tres tiers, y es determinista y de su propio flujo', () => {
  assert.ok(pieces.length >= 800, `${pieces.length} piezas`)
  for (const p of pieces) assert.ok(!quietJourneyReserved(track, p.t, p.front, p.length / 2), `pieza ${p.index} en el bosque`)
  for (const tier of ['urban', 'mid', 'quiet'] as const) assert.ok(pieces.some((p) => p.tier === tier), `ninguna pieza en ${tier}`)
  assert.ok(draws > pieces.length, 'cada pieza tira sus dados del flujo near-row')
  let n = 0
  const replay = nearRowPlan(track, baseWorld, (() => {
    const s = mulberry32(5)
    return () => (n++, s())
  })())
  const again = nearRowPlan(track, baseWorld, mulberry32(5))
  assert.deepEqual(replay.pieces, again.pieces, 'el mismo flujo da el mismo plan')
  assert.notDeepEqual(again.pieces.map((p) => p.s), pieces.map((p) => p.s), 'otro flujo, otro plan')
  pieces.forEach((p, i) => assert.equal(p.index, i))
  // Nada de Math.random en el mundo estático (AGENTS): ni el plan ni sus mallas.
  for (const f of ['nearRowLayout.ts', 'nearRow.ts']) assert.doesNotMatch(src('game', f), /Math\.random/, f)
  // The stream is the one Rng.ts registers for this package, asked once by the builder.
  assert.match(src('game', 'Rng.ts'), /\| 'near-row'/)
  assert.equal((src('game', 'nearRow.ts').match(/worldStream\('near-row'\)/g) ?? []).length, 1)
})

test('franja: el fusible apagado no construye nada ni tira el flujo', () => {
  const nr = src('game', 'nearRow.ts')
  assert.match(nr, /if \(!GFX\.nearRow\) return null/)
  // …and the off branch comes before the stream is asked.
  assert.ok(nr.indexOf('if (!GFX.nearRow) return null') < nr.indexOf("worldStream('near-row')"))
  // Scenery calls it once, after the groves (everything it keeps clear of is built).
  const sc = src('game', 'Scenery.ts')
  assert.equal((sc.match(/buildNearRow\(/g) ?? []).length, 1)
  assert.ok(sc.indexOf('buildNearRow(') > sc.indexOf("timeBuild('groves'"))
})

test('banda: entre 8,5 u y 14 u (18 u en quiet), con aire a la valla, cada esquina', () => {
  assert.equal(NEAR_ROW.inner, 8.5)
  assert.deepEqual(NEAR_ROW.outer, { urban: 14, mid: 14, quiet: 18 })
  assert.ok(NEAR_ROW.inner - Math.max(FENCE_LATERAL.left, FENCE_LATERAL.right) >= NEAR_ROW.fenceAir)
  assert.ok(NEAR_ROW.fenceAir >= 0.3)
  assert.equal(FENCE_LATERAL.right, CORRIDOR.fence.right)
  for (const p of pieces) {
    const fr = frameOf(p)
    for (const [x, z] of cornersOf(p)) {
      const lat = fr.lateral(x, z) * p.side
      assert.ok(lat >= NEAR_ROW.inner - 0.02, `pieza ${p.index} (${p.kind}) a ${lat.toFixed(2)} u del eje`)
      assert.ok(lat <= NEAR_ROW.outer[p.tier] + 0.02, `pieza ${p.index} (${p.kind}) llega a ${lat.toFixed(2)} u en ${p.tier}`)
    }
    // Every part of the piece inside its footprint, roofs and eaves included.
    for (const part of p.parts) {
      assert.ok(part.out0 >= -1e-9 && part.out1 <= p.depth + 1e-9, `pieza ${p.index}: una parte sale de la huella hacia la vía`)
      assert.ok(part.along0 >= -p.length / 2 - 1e-9 && part.along1 <= p.length / 2 + 1e-9, `pieza ${p.index}: una parte sale de la huella`)
    }
  }
  // The rural pieces only on quiet stretches, the town ones only on urban/mid.
  for (const p of pieces) assert.ok(KINDS_BY_TIER[p.tier].includes(p.kind), `${p.kind} en ${p.tier}`)
})

test('estación y CCTV, paso a nivel y trinchera: 0 piezas dentro', () => {
  const markers = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
  let stations = 0
  for (const p of pieces) {
    for (let i = 0; i < N; i++) {
      const along = arc(p.s, markers[i])
      if (Math.abs(along) > 200) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      if (p.side !== platformSide) continue
      // The 70 m footprint and its end clearance, and the CCTV mount (CCTV_BACK behind the marker, CCTV_LATERAL out), whole.
      const lo = -Math.max(PLATFORM_GEOM.len / 2, CCTV_BACK) - PLATFORM_CLEAR_END
      const hi = PLATFORM_GEOM.len / 2 + PLATFORM_CLEAR_END
      const overlaps = along + p.length / 2 > lo && along - p.length / 2 < hi
      assert.ok(!overlaps, `pieza ${p.index} (${p.kind}) en el andén o el CCTV de ${STATIONS[i].id} (a ${along.toFixed(1)} u)`)
      stations++
    }
    const cross = Math.abs(arc(p.s, crossingT * L))
    assert.ok(cross >= p.length / 2 + CROSSING_GAP_HALF + 30, `pieza ${p.index} a ${cross.toFixed(1)} u del paso a nivel`)
    for (let s = p.s - p.length / 2 - TRENCH_APPROACH; s <= p.s + p.length / 2 + TRENCH_APPROACH; s += 1) {
      assert.ok(track.trenchDepthAt((((s / L) % 1) + 1) % 1) <= TRENCH_DEPTH_GAP, `pieza ${p.index} en la trinchera`)
    }
    assert.ok(!shells.propBlocked(p.x, p.z, Math.hypot(p.depth, p.length) / 2), `pieza ${p.index} en una carcasa de estación`)
  }
  assert.ok(stations > 0, 'el test vio piezas cerca de una estación, en su lado de andén')
  assert.ok(CCTV_LATERAL < PLATFORM_GEOM.outer + PLATFORM_CLEAR_SIDE)
})

test('visión (piezas como sólidos): 0 cortes en los objetivos del tejido', () => {
  // Every sightline of the fabric's targets (fabricSightTargets: platforms, crossing, portals, boards,
  // hectometre posts), lifted to 3D — the spline's own, unfiltered — against every solid of every piece.
  const lines = nearRowSightLines(railway, baseWorld, new TrackTable(railway, 0.5))
  assert.ok(lines.length > 10_000, `${lines.length} visuales`)
  const solids = pieces.map((p) => ({ p, solids: p.parts.flatMap((part) => partSolids(p, part)), r: Math.hypot(p.depth, p.length) / 2 + 1 }))
  let cuts = 0
  let checked = 0
  for (const line of lines) {
    const minX = Math.min(line.ax, line.bx)
    const maxX = Math.max(line.ax, line.bx)
    const minZ = Math.min(line.az, line.bz)
    const maxZ = Math.max(line.az, line.bz)
    for (const { p, solids: ss, r } of solids) {
      if (p.x < minX - r || p.x > maxX + r || p.z < minZ - r || p.z > maxZ + r) continue
      checked++
      for (const b of ss) {
        if (segmentHitsSolid({ x: line.ax, y: line.ay, z: line.az }, { x: line.bx, y: line.by, z: line.bz }, b, NEAR_ROW_SIGHT.air)) {
          cuts++
          assert.fail(`pieza ${p.index} (${p.kind}) corta ${line.label}`)
        }
      }
    }
  }
  assert.equal(cuts, 0)
  assert.ok(checked > 1000, 'el test cruzó visuales con piezas de verdad')
  assert.equal(NEAR_ROW_SIGHT.eye, CAB_EYE_Y)
  assert.match(src('game', 'Game.ts'), /eye\.y \+= CAB_EYE_Y/)
})

test('órbita: ninguna pieza entre la cámara exterior de arranque y el tren (orbitBlocks del tejido)', () => {
  let tall = 0
  for (const p of pieces) {
    const sol = p.parts.flatMap((part) => partSolids(p, part))
    for (const b of sol) assert.ok(!orbitBlocks(railway, p.s, b, ORBIT_VIEWS), `pieza ${p.index} (${p.kind}, ${p.height.toFixed(1)} u) tapa el tren`)
    if (p.height > 4) tall++
  }
  assert.ok(tall > 50, `${tall} piezas altas: el test tiene algo que medir`)
  // The layout's prefilter is the fabric's orbitFront, as a line.
  for (const h of [0, 2.5, 4, 6.2, 9, 15, 40]) assert.ok(Math.abs(ORBIT_FRONT.at(h) - orbitFront(h)) < 1e-9, `orbitFront(${h})`)
})

test('apoyo: base a −0,1 u bajo la esquina más baja, escalón ≤ 0,8 u, recalculado esquina a esquina', () => {
  for (const p of pieces) {
    const fr = frameOf(p)
    const w = worldAt(p.s, 0)
    const gs = cornersOf(p).map(([x, z]) => groundAt(w.y, fr.lateral(x, z), x, z))
    const gMin = Math.min(...gs)
    const gMax = Math.max(...gs)
    assert.ok(gMax - gMin <= NEAR_ROW.maxStep + 0.02, `pieza ${p.index}: escalón ${(gMax - gMin).toFixed(2)}`)
    for (const g of gs) assert.ok(p.baseY <= g + 1e-6, `pieza ${p.index}: la base flota ${(p.baseY - g).toFixed(3)} sobre una esquina`)
    assert.ok(Math.abs(p.baseY - (gMin - NEAR_ROW.sink)) < 0.02, `pieza ${p.index}: base ${p.baseY.toFixed(3)} frente a ${(gMin - 0.1).toFixed(3)}`)
  }
  assert.equal(NEAR_ROW.sink, 0.1)
  assert.equal(NEAR_ROW.maxStep, 0.8)
})

test('solapes: 0 con casas, postes, carcasas y entre piezas (0,3 u de aire)', () => {
  for (const p of pieces) {
    for (const h of houseDiscs) {
      if (Math.hypot(h.x - p.x, h.z - p.z) > h.reach + 20) continue
      // The disc against the box, grown by the air.
      const c = Math.cos(p.yaw)
      const s = Math.sin(p.yaw)
      const dx = h.x - p.x
      const dz = h.z - p.z
      const u = Math.max(0, Math.abs(dx * c - dz * s) - p.depth / 2)
      const v = Math.max(0, Math.abs(dx * s + dz * c) - p.length / 2)
      assert.ok(Math.hypot(u, v) >= h.reach + NEAR_ROW.air - 1e-6, `pieza ${p.index} en el patio de una casa`)
    }
    for (const f of poleFeet) {
      if (Math.hypot(f.x - p.x, f.z - p.z) > 20) continue
      // The shaft as a disc of its reach, grown by the air, against the box.
      const c = Math.cos(p.yaw)
      const s = Math.sin(p.yaw)
      const u = Math.max(0, Math.abs((f.x - p.x) * c - (f.z - p.z) * s) - p.depth / 2)
      const v = Math.max(0, Math.abs((f.x - p.x) * s + (f.z - p.z) * c) - p.length / 2)
      assert.ok(Math.hypot(u, v) >= UTILITY_POLES.shaftReach + NEAR_ROW.air - 1e-6, `pieza ${p.index} en un poste`)
    }
  }
  // Pieces never overlap one another (the cursor never goes back).
  for (const side of [1, -1] as const) {
    const run = pieces.filter((p) => p.side === side)
    for (let i = 1; i < run.length; i++) assert.ok(!obstaclesOverlap(boxOf(run[i - 1]), boxOf(run[i]), 0), `piezas ${run[i - 1].index} y ${run[i].index} se pisan`)
  }
  // The groves never come into the band (their crowns keep 42 u from the line).
  assert.ok(GROVE_RULES.crownMinOff > Math.max(...Object.values(NEAR_ROW.outer)) + 10)
  // The coast's shore stays past the band (Scenery.buildCoast's formula, pinned).
  assert.match(src('game', 'Scenery.ts'), /const shoreAt = \(t: number\) => 95 \+ 18 \* Math\.sin\(t \* 197\.3\) \+ 9 \* Math\.sin\(t \* 463\.7 \+ 2\.0\)/)
  assert.ok(NEAR_ROW_SHORE_MIN - 20 > Math.max(...Object.values(NEAR_ROW.outer)))
})

test('bajo de D4-2: con un plan que lleva podium desde 9 u, las piezas se retiran de él', () => {
  const lots = simulatedLots()
  assert.ok(lots.length > 100 && lots.every((l) => l.podium), 'el plan simulado lleva bajo')
  const withPodium = nearRowPlan(track, { ...baseWorld, lots }, mulberry32(11))
  const without = nearRowPlan(track, baseWorld, mulberry32(11))
  const obstacles = fabricObstacles(lots)
  assert.equal(obstacles.length, 2 * lots.length, 'cada lote da su torre y su bajo')
  // The podium box is where the acta says: from 9 u, 6 deep.
  const lot = lots[0]
  const pod = obstacles[1]
  const fr = worldAt(lot.t * L, 0)
  const lat = (pod.x - fr.x) * -fr.tz + (pod.z - fr.z) * fr.tx
  assert.ok(Math.abs(Math.abs(lat) - 12) < 0.05, `el bajo está a ${lat.toFixed(2)} u (centro esperado 12)`)
  for (const p of withPodium.pieces) for (const o of obstacles) {
    if (Math.hypot(o.x - p.x, o.z - p.z) > 40) continue
    assert.ok(!obstaclesOverlap(boxOf(p), o, NEAR_ROW.air), `pieza ${p.index} (${p.kind}) en un lote o su bajo`)
  }
  const urbanMid = (pl: NearRowPlan) => pl.pieces.filter((p) => p.tier !== 'quiet').length
  assert.ok(urbanMid(withPodium) < urbanMid(without) * 0.5, `${urbanMid(withPodium)} piezas urbanas con bajo frente a ${urbanMid(without)} sin él`)
  assert.ok(withPodium.refused.fabric > 0)
})

test('ritmo: en 8 piezas seguidas por lado ≥ 3 tipos, y ningún tipo+tamaño 3 veces seguidas', () => {
  assert.deepEqual(nearRowRhythmFaults(pieces), { kinds: 0, repeats: 0 })
  // The counter does see a fault when there is one.
  const fake = pieces.filter((p) => p.side === 1).slice(0, 8).map((p) => ({ ...p, kind: 'wall' as const, sizeKey: 'wall:9' }))
  const faults = nearRowRhythmFaults(fake)
  assert.ok(faults.kinds > 0 && faults.repeats > 0)
})

// ——— Accessibility: no signal, no livery, no light ———

/** sRGB hex → linear RGB. */
function linRGB(hex: number): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return [lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)]
}
function labOfLinear([r, g, b]: [number, number, number]): [number, number, number] {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}
/** CIEDE2000 (Sharma, Wu & Dalal 2005) between two CIELAB colours. */
function deltaE2000([L1, a1, b1]: number[], [L2, a2, b2]: number[]): number {
  const rad = Math.PI / 180
  const C1 = Math.hypot(a1, b1)
  const C2 = Math.hypot(a2, b2)
  const Cm = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
  const a1p = (1 + G) * a1
  const a2p = (1 + G) * a2
  const C1p = Math.hypot(a1p, b1)
  const C2p = Math.hypot(a2p, b2)
  const hp = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360)
  const h1p = hp(a1p, b1)
  const h2p = hp(a2p, b2)
  const dLp = L2 - L1
  const dCp = C2p - C1p
  let dhp = 0
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p
    if (dhp > 180) dhp -= 360
    else if (dhp < -180) dhp += 360
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad)
  const Lm = (L1 + L2) / 2
  const Cmp = (C1p + C2p) / 2
  let hm = h1p + h2p
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2
    else hm = (h1p + h2p) / 2
  }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7))
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const Sc = 1 + 0.045 * Cmp
  const Sh = 1 + 0.015 * Cmp * T
  const Rt = -Math.sin(2 * dTheta * rad) * Rc
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))
}
/** Machado, Oliveira & Fernandes (2009), severity 1, on linear RGB. */
const MACHADO = {
  none: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
} as const
function seen(hex: number, m: readonly number[]): [number, number, number] {
  const [r, g, b] = linRGB(hex)
  const c = (v: number) => Math.min(1, Math.max(0, v))
  return labOfLinear([c(m[0] * r + m[1] * g + m[2] * b), c(m[3] * r + m[4] * g + m[5] * b), c(m[6] * r + m[7] * g + m[8] * b)])
}

test('accesibilidad: ningún color de pieza a ΔE2000 < 15 de una señal, también deutan y protan', () => {
  // Sharma's own pairs, as a check of the formula.
  assert.ok(Math.abs(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]) - 2.0425) < 1e-3)
  assert.ok(Math.abs(deltaE2000([50, -1.3802, -84.2814], [50, 0, -82.7485]) - 1.0) < 1e-3)
  // Every vertex colour the mesh can write: each part's colour and top as the plan dealt them, and the
  // shades nearRow.ts derives (a box's foot, a slab's underside, a gable's soffit and far slope) — plus the
  // whole palette, and the houses' facade family at the ends of its instance shade.
  // The mesh's faces are written by the layout's own emitNearRowPart (A5-B moved it there, so node counts them),
  // which derives its shades with the layout's `shade`: the test reads the same function.
  assert.match(src('game', 'nearRow.ts'), /emitNearRowPart\(fused, piece, part\)/)
  assert.match(src('game', 'nearRowLayout.ts'), /const foot = part\.foot \? shade\(side, NEAR_ROW_SHADES\.foot\) : side/)
  assert.doesNotMatch(src('game', 'nearRow.ts'), /const dim = /)
  assert.doesNotMatch(src('game', 'nearRowLayout.ts'), /const dim = /)
  const shaded = shade
  const colours = new Set<number>()
  for (const p of pieces) for (const part of p.parts) if (!part.facade) {
    colours.add(part.colour)
    if (part.top !== undefined) colours.add(part.top)
    if (part.foot) colours.add(shaded(part.colour, NEAR_ROW_SHADES.foot))
    if (part.floor) colours.add(shaded(part.colour, NEAR_ROW_SHADES.under))
    if (part.shape === 'mono' && part.top === undefined) colours.add(shaded(part.colour, NEAR_ROW_SHADES.under))
    if (part.shape === 'gable' || part.shape === 'hip') {
      colours.add(shaded(part.colour, NEAR_ROW_SHADES.soffit))
      colours.add(shaded(part.colour, NEAR_ROW_SHADES.farSlope))
      if (part.shape === 'gable' && part.top === undefined) colours.add(shaded(part.colour, 1.6))
    }
  }
  for (const c of nearRowColours()) colours.add(c)
  for (const c of [NEAR_ROW_HOUSE_PALETTE.wallA, NEAR_ROW_HOUSE_PALETTE.wallB, NEAR_ROW_HOUSE_PALETTE.plinth, NEAR_ROW_HOUSE_GLASS]) for (const k of [0.92, 1, 1.08]) colours.add(shaded(c, k))
  let worst = Infinity
  for (const [vision, m] of Object.entries(MACHADO)) {
    for (const c of colours) {
      for (const sig of SIGNAL_COLOURS) {
        const de = deltaE2000(seen(c, m), seen(sig, m))
        worst = Math.min(worst, de)
        assert.ok(de >= 15, `#${c.toString(16).padStart(6, '0')} a ΔE ${de.toFixed(1)} de la señal #${sig.toString(16)} (${vision})`)
      }
    }
  }
  assert.ok(worst >= 15)
})

test('accesibilidad: ninguna pieza emite salvo las ventanas de las casas (D5-1, con su fusible) y el 自販機 no lleva librea', () => {
  const nr = src('game', 'nearRow.ts')
  // The fused mesh: the kit's opaque material with its floor glow at black (a uniform: the same program).
  assert.match(nr, /makeArtMaterial\('opaque'\)/)
  assert.match(nr, /material\.emissive\.setRGB\(0, 0, 0\)/)
  // The houses: their own facade; window light only with D5-1's dress and its night fuse (the veto lifted for
  // the houses' windows alone, signed by the seven) — fuses off, no window, shopfront or sign light, as before.
  assert.match(nr, /legacyEmissive: GFX\.rowLife && GFX\.rowNightLit \? LEGACY_EMISSIVE : 0,/)
  assert.doesNotMatch(nr, /kanban/i)
  // No 'light' or 'glass' kit material anywhere in the strip.
  assert.doesNotMatch(nr, /makeArtMaterial\('(light|glass)'/)
  // Vending machines: white, cream, silver or slate bodies, a dark panel; none of them red, none corporate blue — the palette itself.
  for (const v of NEAR_ROW_PALETTE.vendingBody) {
    const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255]
    assert.ok(!(r > g + 40 && r > b + 40), 'ningún cuerpo rojo')
    assert.ok(!(b > r + 60 && b > g + 30), 'ningún azul corporativo saturado')
  }
})

test('contrato de color de D4-2 en las casas: media = tono, r − b = 1 − energía «other», g = plano de fila 1', () => {
  for (const energy of [0.22, 0.6, 0.9]) {
    for (const v of [0.92, 1, 1.08]) {
      const [r, g, b] = nearRowHouseColour(v, energy, 1)
      assert.ok(Math.abs((r + b) / 2 - v) < 1e-12)
      assert.ok(Math.abs(r - b - (1 - energy)) < 1e-12)
      assert.ok(r - b >= 0.01, 'el sombreador la lee como tejido (rojo sobre azul)')
      assert.ok(Math.abs(g - v) < 1e-12, 'plano de fila 1')
    }
  }
  // Even a fabric that lit the 'other' streets fully would keep the marker.
  const [r, , b] = nearRowHouseColour(1, 1, 1)
  assert.ok(r - b >= 0.01 - 1e-12)
  // The builder passes the fabric's live numbers, not a copy.
  assert.match(src('game', 'nearRow.ts'), /nearRowHouseColour\([^)]*FABRIC_NIGHT_ENERGY\.other, FABRIC_ROW_PLANE\[1\]\)/)
})

test('presupuesto: ≤ 46k tri en el anillo (casas ≤ 15k), 2 draws, 0 sombra, 0 texturas, ≤ 1 emisión (las ventanas de las casas, D5-1) — la misma función que el builder', () => {
  let facade = 0
  let fused = 0
  for (const p of pieces) for (const part of p.parts) (part.facade ? (facade += partTriangles(part)) : (fused += partTriangles(part)))
  assert.deepEqual(plan.triangles, { facade, fused })
  const report = nearRowReportOf(plan, { meshes: 2, shadowCasters: 0, textures: 0, emissiveMaterials: 0, triangles: facade + fused, houseTriangles: facade })
  assertNearRowBudget(report)
  // The walk alone stays where it was (the dress and the cars are D5-1's, test/nearRowLife.test.ts).
  assert.ok(report.triangles <= 40_000 && report.houseTriangles <= 15_000)
  assert.equal(NEAR_ROW_BUDGET.draws, 2)
  // The contract does throw.
  assert.throws(() => assertNearRowBudget({ ...report, triangles: 46_001 }))
  assert.throws(() => assertNearRowBudget({ ...report, houseTriangles: 15_001 }))
  assert.throws(() => assertNearRowBudget({ ...report, meshes: 3 }))
  assert.throws(() => assertNearRowBudget({ ...report, shadowCasters: 1 }))
  assert.throws(() => assertNearRowBudget({ ...report, emissiveMaterials: 2 }))
  // Dev throws, production reports and keeps going (rule 8).
  assert.throws(() => enforceNearRowBudget({ ...report, triangles: 50_000 }, true))
  let told = ''
  enforceNearRowBudget({ ...report, triangles: 50_000 }, false, (m) => (told = m))
  assert.match(told, /PRESUPUESTO EXCEDIDO/)
  // The builder calls exactly this.
  assert.match(src('game', 'nearRow.ts'), /enforceNearRowBudget\(report, import\.meta\.env\.DEV\)/)
  // The triangle table is what the mesh writes (a box without floor, a gable or hip with soffit, a sheet top and underside, a quad, a balcony's underside).
  assert.deepEqual({ ...PART_TRIANGLES }, { box: 10, gable: 8, hip: 8, mono: 4, face: 2, facade: 10, floor: 2 })
  // The report counts the meshes as built (castShadow, maps, the facade's uFacEmis gate, the triangles), not constants.
  const nr = src('game', 'nearRow.ts')
  assert.match(nr, /nearRowReportOf\(plan, measureNearRowMeshes\(built\)\)/)
  assert.match(nr, /mesh\.castShadow\) shadowCasters\+\+/)
  assert.match(nr, /facadeUniforms/)
  assert.doesNotMatch(nr, /textures: 0/)
})

test('la tabla de la vía es la spline (≤ 1 cm) y la quiet tiene su 30–40 %', () => {
  const tab = new TrackTable(track)
  for (let s = 0.37; s < L; s += 97.3) {
    const a = tab.frame(s)
    const t = s / L
    const p = track.pointAt(t)
    assert.ok(Math.hypot(a.p.x - p.x, a.p.z - p.z) < 0.01, `s=${s.toFixed(1)}: ${Math.hypot(a.p.x - p.x, a.p.z - p.z).toFixed(4)}`)
  }
  // Quiet coverage: the share of the quiet band's run (both sides) that pieces take — the acta's 30–40 %, at most.
  let quietRun = 0
  for (let i = 0; i < N; i++) {
    if (STATIONS[i].theme.tier !== 'quiet') continue
    const a = track.markerFor(i).tFraction
    const b = track.markerFor((i + 1) % N).tFraction
    quietRun += 2 * ((((b - a) % 1) + 1) % 1) * L
  }
  const quietBuilt = pieces.filter((p) => p.tier === 'quiet').reduce((n, p) => n + p.length, 0)
  assert.ok(quietBuilt / quietRun <= 0.4, `quiet ${((100 * quietBuilt) / quietRun).toFixed(1)} %`)
  assert.ok(Math.abs(quietShare(track, pieces) - quietBuilt / quietRun) < 1e-12)
  // The floor is read without the slot discs (they hold every yard a house row could deal, far wider than
  // Scenery's built houses, which the game asks as built): the game prints its own share in data-near-row.
  for (const seed of [1, 2, 3]) {
    const share = quietShare(track, nearRowPlan(track, { ...baseWorld, houses: [] }, mulberry32(seed)).pieces)
    assert.ok(share >= 0.3 && share <= 0.4, `quiet ${(100 * share).toFixed(1)} % (semilla ${seed}): the acta asks 30–40 %`)
  }
  assert.match(src('game', 'nearRow.ts'), /quiet: Math\.round\(quietShare\(track, plan\.pieces\) \* 1000\) \/ 10/)
})

test('las réplicas sin asignación son las funciones del tejido (corte de segmento, solape de cajas, visuales)', () => {
  const r = mulberry32(77)
  let hits = 0
  let overlaps = 0
  for (let i = 0; i < 4000; i++) {
    const box = { x: r() * 20 - 10, z: r() * 20 - 10, w: 0.2 + r() * 6, d: 0.2 + r() * 9, yaw: r() * 6.3, y0: r() * 3, y1: 3 + r() * 6 }
    const a = { x: r() * 40 - 20, y: r() * 10, z: r() * 40 - 20 }
    const b = { x: r() * 40 - 20, y: r() * 10, z: r() * 40 - 20 }
    const air = r() * 0.8
    const want = segmentHitsSolid(a, b, box, air)
    assert.equal(hitsSolid(a.x, a.y, a.z, b.x, b.y, b.z, box, air), want)
    if (want) hits++
    const o = { x: r() * 14 - 7, z: r() * 14 - 7, w: 0.2 + r() * 8, d: 0.2 + r() * 8, yaw: r() * 6.3 }
    const ov = obstaclesOverlap(box, o, air)
    assert.equal(boxesOverlap(box, o, air), ov)
    if (ov) overlaps++
  }
  assert.ok(hits > 200 && overlaps > 200)
  // The layout's sightlines are the fabric's, lifted: same plan ends for every target, eye and point.
  const ours = nearRowSightLines(railway, baseWorld, new TrackTable(railway, 0.5))
  const theirs = fabricSightLines(railway, fabricSightTargets(railway, crossingT))
  assert.equal(ours.length, theirs.length)
  for (let i = 0; i < theirs.length; i += 7) {
    assert.equal(ours[i].label, theirs[i].label)
    assert.ok(Math.hypot(ours[i].ax - theirs[i].ax, ours[i].az - theirs[i].az) < 0.02, `ojo ${i}`)
    assert.ok(Math.hypot(ours[i].bx - theirs[i].bx, ours[i].bz - theirs[i].bz) < 0.02, `objetivo ${i}`)
  }
})

test('vista exterior de arranque: el lado de la cámara bajo la línea a la falda del tren; el bastidor se ve', () => {
  // The classic camera (Game's EXT_DEFAULT_YAW, behind-right, pitch 0.42) is the fabric's orbitEye: its eye
  // and the line from it to the consist's lower edge (1.2 over the rail, 1.4 out) — the ceiling the layout uses.
  const start = ORBIT_VIEWS.find((v) => v.pitch === FABRIC_ORBIT.pitch && Math.cos(v.yaw) < 0)!
  assert.match(src('game', 'Game.ts'), /const EXT_DEFAULT_YAW = -\(Math\.PI - 0\.55\)/)
  for (const s of [1000, 4321, 9000]) {
    const { eye, focus } = orbitEye(railway, s, start.yaw, start.pitch)
    const f = worldAt(s, 0)
    const eyeLat = (eye.x - f.x) * -f.tz + (eye.z - f.z) * f.tx
    assert.ok(eyeLat > 20, 'la cámara de arranque está a la derecha del maquinista (lado +1)')
    // The ceiling at the eye's lateral is the eye's height over the rail; at the skirt, the skirt's.
    assert.ok(Math.abs(silhouetteCeiling(eyeLat) - (eye.y - focus.y + FABRIC_ORBIT.focusY)) < 0.25)
    assert.ok(Math.abs(silhouetteCeiling(NEAR_ROW.silhouette.skirtLat) - NEAR_ROW.silhouette.skirt) < 1e-9)
  }
  let checked = 0
  const scratch = Array.from({ length: 4 }, () => ({ x: 0, z: 0, w: 0, d: 0, yaw: 0, y0: 0, y1: 0 }))
  for (const p of pieces) {
    if (p.side !== NEAR_ROW.cameraSide) continue
    const fr = frameOf(p)
    const rail = railway.pointAt(p.s / L).y
    for (const part of p.parts) {
      const n = partSolidsInto(p, part, scratch, 0)
      for (let k = 0; k < n; k++) {
        const b = scratch[k]
        const c = Math.cos(b.yaw)
        const sn = Math.sin(b.yaw)
        let near = Infinity
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) near = Math.min(near, fr.lateral(b.x + ((u * b.w) / 2) * c + ((v * b.d) / 2) * sn, b.z - ((u * b.w) / 2) * sn + ((v * b.d) / 2) * c))
        assert.ok(b.y1 - rail + NEAR_ROW.silhouette.air <= silhouetteCeiling(near) + 0.05, `pieza ${p.index} (${p.kind}) tapa el bastidor del tren en la vista de arranque`)
        checked++
      }
    }
  }
  assert.ok(checked > 1000)
})

test('carteles de aproximación y postes: la ventana del cartel queda desnuda; el pie de cada pieza del lado de los postes, en el valor del suelo', () => {
  const boards = fabricSightTargets(railway, crossingT).filter((t) => t.kind === 'board')
  assert.ok(boards.length > 40)
  for (const b of boards) {
    const side = Math.sign(b.laterals[0])
    assert.equal(side, NEAR_ROW.signSide, 'los carteles están del lado de las señales')
    for (const p of pieces) {
      if (p.side !== side) continue
      const along = arc(p.s, b.s)
      assert.ok(!(along + p.length / 2 > -NEAR_ROW.boardShadow[0] && along - p.length / 2 < NEAR_ROW.boardShadow[1]), `pieza ${p.index} (${p.kind}) en el fondo del cartel ${b.label}`)
    }
  }
  // The strip's contrast rule uses the at-grade profile to size each plinth.
  // Sight lines and the cab silhouette above use the actual elevated railway.
  assert.equal(NEAR_ROW.postHeight, CORRIDOR.hecto.height)
  assert.equal(NEAR_ROW.postLateral, -CORRIDOR.hecto.lateral)
  assert.ok(Math.abs(skirtAt(NEAR_ROW.postLateral, -0.5) - (-0.5 + 2 * CORRIDOR.hecto.height)) < 1e-9)
  assert.ok(Math.abs(skirtAt(0, -0.5) - NEAR_ROW_SIGHT.eye) < 1e-9)
  const postFootAt = (p: NearRowPiece) => {
    const w = worldAt(p.s, p.side * NEAR_ROW.postLateral)
    return groundAt(w.y, p.side * NEAR_ROW.postLateral, w.x, w.z) - w.y
  }
  let sign = 0
  for (const p of pieces) {
    if (p.side !== NEAR_ROW.signSide) continue
    assert.ok(!NOT_ON_SIGN_SIDE.has(p.kind), `${p.kind} del lado de los postes`)
    const streetY = worldAt(p.s, 0).y
    const top = skirtAt(p.front, postFootAt(p)) + streetY - p.baseY
    assert.ok(draftSkirtFits(p.parts, top), `pieza ${p.index} (${p.kind}): su pie no está en el valor del suelo`)
    for (const part of p.parts) if (!part.facade && part.y0 < top) {
      const y = lumaOf(part.colour)
      assert.ok(y >= NEAR_ROW.skirtMin && y <= NEAR_ROW.skirtY, `pieza ${p.index}: #${part.colour.toString(16)} (${y.toFixed(3)})`)
    }
    sign++
  }
  assert.ok(sign > 300)
})

test('estaciones del año: la nieve solo en lo que mira al cielo; cada cara en su piscina', () => {
  const nr = src('game', 'nearRowLayout.ts')
  // The soffit, the gable ends and a box's walls are written to 'none' when the part's season is 'roof'.
  assert.match(nr, /const wall: NearRowSeason = own === 'roof' \? 'none' : own/)
  for (const p of pieces) for (const part of p.parts) if (!part.facade && part.season === 'roof') {
    // The roofs' sky faces only: a hip's four slopes, a gable's two, a sheet's top, a crop row's top.
    assert.ok(['hip', 'gable', 'mono', 'box'].includes(part.shape))
  }
  // Every top the layout gives is above its base (a part never stands on its head).
  for (const p of pieces) for (const part of p.parts) assert.ok(partTop(part) >= part.y0 - 1e-9)
})

test('detrás del 駅名標 del maquinista (lado de puertas, pasado el andén) nada es más alto que el rayo y todo viste el traje oscuro', () => {
  const B = NEAR_ROW.driverBackdrop
  const markers = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
  const arcTo = (a: number, b: number) => {
    let d = (a - b) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    return d
  }
  let inZone = 0
  let stationsWithPieces = 0
  for (let i = 0; i < N; i++) {
    const doorSide = STATIONS[i].doorSide === 'left' ? -1 : 1
    let here = 0
    for (const p of pieces) {
      if (p.side !== doorSide) continue
      // The rule reads the cursor (the piece's near end along the line); a piece is at most ~10 u long.
      const start = arcTo(p.s - p.length / 2, markers[i])
      if (start < B.from || start > B.to) continue
      here++
      assert.ok(p.height <= B.top + 1e-9, `pieza ${p.index} (${p.kind}, ${p.height.toFixed(2)} u) detrás del cartel del maquinista de ${STATIONS[i].id}`)
      assert.ok(p.kind !== 'house' && p.kind !== 'kura' && p.kind !== 'barn', `${p.kind} detrás del cartel del maquinista de ${STATIONS[i].id}`)
      // The sign side's dress: no pale body (the ground's value range) — a shed, a wall or a car there is one of the dark set.
      for (const part of p.parts) {
        if (part.shape !== 'box' || part.y1 - part.y0 < 0.9) continue
        assert.ok(lumaOf(part.colour) <= 0.4, `pieza ${p.index} (${p.kind}) clara (${lumaOf(part.colour).toFixed(2)}) detrás del cartel de ${STATIONS[i].id}`)
      }
    }
    inZone += here
    if (here) stationsWithPieces++
  }
  // The stretch is not simply emptied: the row goes on, lower and darker.
  assert.ok(inZone >= 30, `solo ${inZone} piezas en los tramos de fondo del cartel`)
  assert.ok(stationsWithPieces >= 10, `solo ${stationsWithPieces} estaciones con fila detrás del cartel`)
})

test('de noche las piezas fundidas bajan con los farolillos: 1 de día, NEAR_ROW_NIGHT.albedo a plena lámpara, y el fusible las deja como de día', () => {
  assert.equal(nearRowNightScalar(0, true), 1)
  assert.equal(nearRowNightScalar(1, true), NEAR_ROW_NIGHT.albedo)
  assert.ok(nearRowNightScalar(0.5, true) < 1 && nearRowNightScalar(0.5, true) > NEAR_ROW_NIGHT.albedo)
  // Monotone and clamped: a lamp factor outside 0…1 never brightens or inverts a piece.
  assert.equal(nearRowNightScalar(-1, true), 1)
  assert.equal(nearRowNightScalar(2, true), NEAR_ROW_NIGHT.albedo)
  assert.equal(nearRowNightScalar(1, false), 1)
})
