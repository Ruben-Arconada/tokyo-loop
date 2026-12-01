import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { DEFAULT_WORLD_SEED, worldStream } from '../src/game/Rng.ts'
import {
  FABRIC,
  FABRIC_COAST,
  FABRIC_SIGHT,
  FABRIC_TALL,
  ICON_TOWER,
  LANDMARK_SIGHT_SKIP,
  ORBIT_FRAME,
  ORBIT_TRAIN,
  ORBIT_VIEWS,
  ORBIT_VIEWS_START,
  boxCorners,
  fabricCrossingT,
  fabricBalconies,
  balconyOrbitVerdict,
  fabricBoxes,
  fabricLots,
  fabricNeonSpots,
  fabricRhythmFaults,
  fabricSightLines,
  fabricSightTargets,
  iconTowerBase,
  landmarkSightLines,
  lotBox,
  neonSightLines,
  orbitBlocks,
  orbitBlocksTrain,
  orbitEye,
  orbitForegroundShare,
  poolOfZone,
  rowBand,
  segmentAt,
  segmentHitsBox,
  zoneAt,
  type FabricObstacle,
  type FabricWorld,
} from '../src/game/cityFabricLayout.ts'
import { fabricBlocks, fabricPodiumBox, getFabricLots, type FabricLot } from '../src/game/cityFabricTypes.ts'
import { buildCityFabric } from '../src/game/cityFabric.ts'
import { NEON_DESIGNS, placeNeonSigns } from '../src/game/neonAtlas.ts'
import {
  D2_RING_TRIANGLES,
  FABRIC_BUDGET,
  FABRIC_NIGHT_ENERGY_D2,
  FABRIC_NIGHT_ENERGY_TALL,
  FABRIC_NIGHT_SPREAD,
  FABRIC_ROW_PLANE,
  FABRIC_ROW_SHADE,
  assertFabricBudget,
  enforceFabricBudget,
  fabricEnergyFaults,
  fabricInstanceColor,
  fabricNightEnergy,
  fabricReportOf,
} from '../src/game/fabricContract.ts'
import { BALCONY_DEPTH, FLOOR_H } from '../src/game/facadeLayout.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { CORRIDOR, CROSSING_GAP_HALF } from '../src/game/corridorLayout.ts'
import { insidePlatformKeepOut } from '../src/game/tracksideClearance.ts'
import { ART021_STATIONS } from '../src/game/art021Contract.ts'
import { ART023_STATIONS } from '../src/game/art023Contract.ts'
import { CAR_COUNT, CAR_OFFSETS, CAR_LEN, HALF_W, ROOF_Y } from '../src/game/TrainConsist.ts'
import { UTILITY_POLES, platformStops, utilityPoles } from '../src/game/poleLayout.ts'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'

// ————————————————————————————————————————————————————————————————
// The tall street front of design meeting 4 (D4-2), on the REAL track and
// the real 'city-fabric' stream, with `tall` on and off. The game's plan is
// a different deal (City's towers and landmark props refuse lots, and the
// stream is consumed lot by lot), so — as in cityFabric.test.ts — the rules
// that hold for ANY deal are proven here on this plan and enforced lot by
// lot in the layout; the sequence rules are counted by fabricRhythmFaults,
// here and on the game's plan at load (cityFabric.auditFabric throws).
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const gameSource = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')
const scenerySource = readFileSync(join(here, '..', 'src', 'game', 'Scenery.ts'), 'utf8')
const builderSource = readFileSync(join(here, '..', 'src', 'game', 'cityFabric.ts'), 'utf8')
const shaderSource = readFileSync(join(here, '..', 'src', 'game', 'facadeShader.ts'), 'utf8')

const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  if (mod.family) modules.push(mod.family)
}
const track = new Track()
const L = track.getLength()
const N = STATIONS.length
const shells = ShellClearance.fromRecords(track, recordStationKit(track, planStationKit(modules, STATION_KIT_SUBSTRATES)))
const crossingT = fabricCrossingT(track)
const groundAt: FabricWorld['groundAt'] = (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral)
const world: FabricWorld = { shells, road: mountainRoadPath(track), crossingT, coast: FABRIC_COAST, groundAt, poles: utilityPoles(track, platformStops(track), undefined, shells) }
const d2 = fabricLots(track, world, worldStream('city-fabric'))
// The game's tall plan reads Scenery's neon pylons (the signage stream, replayed).
const neonSpots = fabricNeonSpots(track, DEFAULT_WORLD_SEED)
const plan = fabricLots(track, { ...world, tall: true, neonSpots }, worldStream('city-fabric'))
const lots = plan.lots
/** Every box the builder draws as a lot-shaped record (a podium wears its lot's frame, at its own offset and height). */
const boxes = fabricBoxes(lots, track, groundAt).map((b) => ({ ...b, index: b.lot.index, t: b.lot.t, side: b.lot.side, row: b.lot.row }))
const podiums = lots.filter((l) => l.podium)
const markerS = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
const arc = (a: number, b: number) => {
  let d = (a - b) % L
  if (d > L / 2) d -= L
  if (d < -L / 2) d += L
  return d
}
function frameOf(lot: FabricLot) {
  const p = track.pointAt(lot.t)
  const f = track.tangentAt(lot.t)
  const fn = Math.hypot(f.x, f.z)
  return {
    p,
    along: (x: number, z: number) => (x - p.x) * (f.x / fn) + (z - p.z) * (f.z / fn),
    lateral: (x: number, z: number) => (x - p.x) * (-f.z / fn) + (z - p.z) * (f.x / fn),
  }
}
const polyline: { x: number; z: number }[] = []
for (let i = 0; i < 25000; i++) {
  const p = track.pointAt(i / 25000)
  polyline.push({ x: p.x, z: p.z })
}
function distToTrack(x: number, z: number, nearT: number): number {
  let best = Infinity
  const i0 = Math.round(nearT * polyline.length)
  for (let k = -400; k <= 400; k++) {
    const a = polyline[(((i0 + k) % polyline.length) + polyline.length) % polyline.length]
    const b = polyline[(((i0 + k + 1) % polyline.length) + polyline.length) % polyline.length]
    const abx = b.x - a.x
    const abz = b.z - a.z
    const h = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)))
    best = Math.min(best, Math.hypot(x - a.x - abx * h, z - a.z - abz * h))
  }
  return best
}

test('alto: con el fusible apagado el plan es el de la reunión 2, lote a lote; encendido es otro', () => {
  const again = fabricLots(track, { ...world, tall: false }, worldStream('city-fabric'))
  assert.deepEqual(again.lots, d2.lots, 'tall: false es exactamente el plan sin el campo')
  assert.deepEqual(again.refused, d2.refused)
  const tallAgain = fabricLots(track, { ...world, tall: true, neonSpots }, worldStream('city-fabric'))
  assert.deepEqual(tallAgain.lots, lots, 'el plan alto es determinista')
  assert.deepEqual(tallAgain.night, plan.night)
  assert.equal(d2.night, undefined, 'apagado: ninguna tirada nocturna')
  assert.equal(d2.podiumRefused, undefined)
  assert.notDeepEqual(lots.map((l) => l.floors), d2.lots.map((l) => l.floors))
  // Off: the second meeting's bands, exactly.
  for (const l of d2.lots) {
    const band = rowBand(track, l.t, l.row)!
    assert.ok(l.floors >= band.floors[0] && l.floors <= band.floors[1])
  }
  assert.ok(lots.length >= 300 && lots.length <= FABRIC.maxLots, `${lots.length} lotes`)
  // Off: no podium. On: podiums, only on the camera flank's row 1 outside Kyoto, as the acta draws them.
  assert.ok(d2.lots.every((l) => l.podium === undefined))
  assert.ok(podiums.length >= 20, `${podiums.length} bajos`)
  const P = FABRIC_TALL.podium
  for (const l of podiums) {
    const pod = l.podium!
    assert.ok(l.row === 1 && l.side === FABRIC_TALL.cameraSide && !rowBand(track, l.t, 1, true)!.historic, `bajo ${l.index} fuera de su sitio`)
    assert.ok(pod.floors >= P.floors[0] && pod.floors <= P.floors[1] && Number.isInteger(pod.floors))
    assert.ok(pod.depth >= P.depth[0] && pod.depth <= P.depth[1], `bajo ${l.index}: fondo ${pod.depth}`)
    assert.ok(pod.front >= P.inner + FABRIC.yawAir - 1e-9, `bajo ${l.index}: cara a ${pod.front}`)
    // ≥ 0.3 u between the podium's back and its tower's front (no z-fight).
    assert.ok(l.offset - l.depth / 2 - (pod.front + pod.depth) >= P.gap - 1e-9, `bajo ${l.index}: ${l.offset - l.depth / 2 - (pod.front + pod.depth)} u a su torre`)
  }
  // The podium's box is the lot's frame slid across: same yaw and frontage, its face `front` out.
  for (const l of podiums.slice(0, 20)) {
    const pb = fabricPodiumBox(l)!
    assert.equal(pb.yaw, l.yaw)
    assert.equal(pb.width, l.width)
    const near = Math.min(...boxCorners(pb.x, pb.z, pb.depth, pb.width, pb.yaw).map(([x, z]) => distToTrack(x, z, l.t)))
    assert.ok(Math.abs(near - l.podium!.front) < FABRIC.yawAir, `bajo ${l.index}: cara a ${near.toFixed(2)} (pedida ${l.podium!.front})`)
  }
})

test('alto: bandas de la acta — urbano 7–14 / 8–16, mid 4–8 / 5–9, pared 4–8, Kioto y quiet sin cambio', () => {
  const tally = { urban1: 0, urban2: 0, mid1: 0, mid2: 0, wall: 0, historic: 0 }
  for (const l of lots) {
    const band = rowBand(track, l.t, l.row, true)!
    assert.ok(band, `lote ${l.index} sin banda`)
    if (band.historic) {
      tally.historic++
      const h = FABRIC.historic.floors[l.row]
      assert.ok(l.floors >= h[0] && l.floors <= h[1], `lote ${l.index} en Kioto con ${l.floors} plantas`)
      continue
    }
    const near = l.offset - l.depth / 2
    if (l.row === 1 && l.side !== FABRIC_TALL.cameraSide && near < 13) {
      tally.wall++
      assert.ok(l.floors >= FABRIC_TALL.wall.floors[0] && l.floors <= FABRIC_TALL.wall.floors[1], `pared ${l.index}: ${l.floors}`)
      continue
    }
    const [lo, hi] = FABRIC_TALL.rows[l.tier][l.row].floors
    // A wall lot the utility line's strip pushed back keeps the wall's storeys.
    const wallFloors = l.row === 1 && l.side !== FABRIC_TALL.cameraSide
    assert.ok((l.floors >= lo && l.floors <= hi) || (wallFloors && l.floors >= 4 && l.floors <= 8), `lote ${l.index} ${l.tier}/${l.row}: ${l.floors}`)
    tally[`${l.tier}${l.row}` as 'urban1']++
  }
  assert.ok(tally.wall > 20 && tally.urban1 > 50 && tally.urban2 > 50 && tally.mid2 > 20, JSON.stringify(tally))
  // Kyoto is its zones: no lot of a Kyoto zone above the second meeting's heights…
  const kyoto = new Set(FABRIC.historic.ids)
  for (const l of lots) if (kyoto.has(STATIONS[zoneAt(track, l.t)].id)) assert.ok(l.floors <= FABRIC.historic.floors[l.row][1])
  // …and every stretch leaving a Kyoto station stays as low as it was, end to end, except Fushimi → Dōtonbori.
  assert.deepEqual([...FABRIC_TALL.historicByZone], ['fushimi-inari'])
  for (const l of lots) {
    const seg = STATIONS[segmentAt(track, l.t)].id
    if (kyoto.has(seg) && seg !== 'fushimi-inari') assert.ok(rowBand(track, l.t, l.row, true)!.historic && l.floors <= FABRIC.historic.floors[l.row][1], `lote ${l.index} en el tramo de ${seg}: ${l.floors}`)
  }
  for (let t = 0; t < 1; t += 0.0005) {
    const seg = STATIONS[segmentAt(track, t)].id
    if (!kyoto.has(seg) || seg === 'fushimi-inari') continue
    for (const row of [1, 2] as const) {
      const a = rowBand(track, t, row, false)
      const b = rowBand(track, t, row, true)
      if (a) assert.equal(b!.historic, a.historic, `t ${t}: Kioto cambia de extensión`)
    }
  }
  // Quiet stays empty.
  for (const l of lots) assert.notEqual(STATIONS[segmentAt(track, l.t)].theme.tier, 'quiet')
  // Dōtonbori's own approach is no longer a Kyoto street: it climbs.
  const doto = STATIONS.findIndex((s) => s.id === 'dotonbori')
  assert.ok(lots.some((l) => l.zone === doto && l.row === 1 && l.floors >= 7), 'Dōtonbori sube')
})

test('alto: apoyo y patrón — escalón ≤ 1,2, base 0,5 bajo el suelo, plantas enteras, ritmo 0', () => {
  for (const l of lots) {
    const fr = frameOf(l)
    let gMin = Infinity
    let gMax = -Infinity
    for (const [cx, cz] of [...boxCorners(l.x, l.z, l.depth, l.width, l.yaw), [l.x, l.z] as [number, number]]) {
      const g = groundAt(fr.p.y, fr.lateral(cx, cz), cx, cz)
      gMin = Math.min(gMin, g)
      gMax = Math.max(gMax, g)
    }
    assert.ok(Math.abs(l.groundY - gMin) < 1e-9, `lote ${l.index}`)
    assert.ok(gMax - gMin <= FABRIC.maxGroundStep, `lote ${l.index}: escalón ${gMax - gMin}`)
    assert.equal(l.height, l.floors * FLOOR_H)
    assert.equal(Math.round(l.floors), l.floors)
    assert.equal(Math.round(l.width), l.width)
  }
  assert.equal(FABRIC.sink, 0.5)
  assert.deepEqual(fabricRhythmFaults(lots, L), { heights: 0, pairs: 0, sequences: 0, blocks: 0, facing: 0 })
})

test('alto: gálibo, estación y paso a nivel — nada a < 9 u ni pasada la valla, 0 en andén, 0 en el paso + 30 u', () => {
  let gauge = 0
  let platform = 0
  let shell = 0
  let crossing = 0
  let crossarm = 0
  let nearest = Infinity
  let nearestPodium = Infinity
  for (const l of boxes) {
    const corners = boxCorners(l.x, l.z, l.depth, l.width, l.yaw)
    for (const [cx, cz] of corners) {
      const d = distToTrack(cx, cz, l.t)
      if (l.podium) nearestPodium = Math.min(nearestPodium, d)
      else nearest = Math.min(nearest, d)
      if (d < 9 || d < CORRIDOR.fence.right + 2) gauge++
      // The utility line's crossarm (−9 ± 1.1) and air: no wall face inside 10.3 on the left.
      if (l.side === -1 && d < -UTILITY_POLES.offset + UTILITY_POLES.armReach) crossarm++
    }
    const fr = frameOf(l as unknown as FabricLot)
    for (let i = 0; i < N; i++) {
      const along0 = arc(l.t * L, markerS[i])
      if (Math.abs(along0) > 200) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      for (const [cx, cz] of corners) {
        const a = along0 + fr.along(cx, cz)
        const lat = fr.lateral(cx, cz)
        if (insidePlatformKeepOut(a, Math.sign(lat) === platformSide, Math.abs(lat), PLATFORM_GEOM, (ART021_STATIONS as readonly number[]).includes(i) || (ART023_STATIONS as readonly number[]).includes(i))) platform++
      }
    }
    if (shells.blocks(l.x, l.z, Math.hypot(l.width, l.depth) / 2)) shell++
    if (Math.abs(arc(l.t * L, crossingT * L)) < l.width / 2 + CROSSING_GAP_HALF + FABRIC.crossingApproach) crossing++
  }
  assert.deepEqual({ gauge, platform, shell, crossing, crossarm }, { gauge: 0, platform: 0, shell: 0, crossing: 0, crossarm: 0 })
  assert.ok(nearest >= 10.3 && nearest < 11.5, `la cara más cercana a ${nearest.toFixed(2)} u (pared a 11,5–12, giro ±0,05)`)
  assert.ok(nearestPodium >= 9 && nearestPodium < 11, `el bajo más cercano a ${nearestPodium.toFixed(2)} u`)
  // The station's own 70 m — platform, CCTV mount and view, the old window's band — on BOTH sides: no box inside.
  let station = 0
  for (const l of boxes) {
    const fr = frameOf(l as unknown as FabricLot)
    const corners = boxCorners(l.x, l.z, l.depth, l.width, l.yaw)
    for (let i = 0; i < N; i++) {
      if (STATIONS[i].theme.tier === 'quiet') continue
      const along0 = arc(l.t * L, markerS[i])
      if (Math.abs(along0) > 250) continue
      const as = corners.map(([x, z]) => along0 + fr.along(x, z))
      const ls = corners.map(([x, z]) => Math.abs(fr.lateral(x, z)))
      const half = PLATFORM_GEOM.len / 2 + FABRIC_TALL.stationAir - 1
      if (Math.max(...as) > -half && Math.min(...as) < half && Math.min(...ls) < FABRIC.neon.outer - FABRIC.yawAir && Math.max(...ls) > FABRIC.neon.inner) station++
    }
  }
  assert.equal(station, 0)
  // The CCTV mount (cctvMount: 12.2 out on the door side, 22 back, under the canopy) is inside that band.
  assert.ok(22 < PLATFORM_GEOM.len / 2 + FABRIC_TALL.stationAir && 12.2 > FABRIC.neon.inner && 12.2 < FABRIC.neon.outer)
  // The neon pylons Scenery plants: no box on one, none between the approaching cab and one.
  const nLines = neonSightLines(track, neonSpots)
  let onSign = 0
  let hidesSign = 0
  for (const l of boxes) {
    const box = { x: l.x, z: l.z, w: l.depth, d: l.width, yaw: l.yaw }
    for (const sp of neonSpots) if (segmentHitsBox(sp.x, sp.z, sp.x + 1e-3, sp.z, box, 0.8)) onSign++
    for (const line of nLines) if (segmentHitsBox(line.ax, line.az, line.bx, line.bz, box, 0)) hidesSign++
  }
  assert.ok(neonSpots.length > 80, `${neonSpots.length} postes de neón`)
  assert.deepEqual({ onSign, hidesSign }, { onSign: 0, hidesSign: 0 })
})

test('alto: el neón de Scenery, repetido — la misma secuencia del flujo signage, su único consumidor', () => {
  // Scenery draws its 'signage' stream ONLY in buildNeonSigns, through placeNeonSigns with the six designs.
  const uses = scenerySource.match(/this\.rngSignage/g) ?? []
  assert.equal(uses.length, 1, 'un solo uso del flujo signage en Scenery')
  assert.match(scenerySource, /placeNeonSigns\(this\.track, this\.shells, this\.rngSignage, NEON_SIGNS\.length\)/)
  assert.equal((scenerySource.match(/^  \{ text: '/gm) ?? []).length, NEON_DESIGNS)
  // The replay is the stream itself: the same pylons, in the same order (a shell only takes some away).
  const real = placeNeonSigns(track, { propBlocked: () => false }, worldStream('signage'))
  assert.deepEqual(neonSpots, real.poles.map((m) => ({ x: m.elements[12], z: m.elements[14] })))
  const withShells = placeNeonSigns(track, shells, worldStream('signage'))
  const key = (m: THREE.Matrix4) => `${m.elements[12].toFixed(4)},${m.elements[14].toFixed(4)}`
  const all = new Set(real.poles.map(key))
  for (const m of withShells.poles) assert.ok(all.has(key(m)), 'el conjunto con carcasas está dentro')
})

test('alto: líneas de visión — 0 oclusiones (estaciones 300 u, carteles, cada 踏切 260 u, portales 150 u) y la base de los hitos', () => {
  const targets = fabricSightTargets(track, crossingT)
  const lines = fabricSightLines(track, targets)
  let blocked = 0
  for (const line of lines) {
    for (const l of boxes) {
      const r = Math.hypot(l.width, l.depth) / 2 + 2
      if (l.x < Math.min(line.ax, line.bx) - r || l.x > Math.max(line.ax, line.bx) + r || l.z < Math.min(line.az, line.bz) - r || l.z > Math.max(line.az, line.bz) + r) continue
      if (segmentHitsBox(line.ax, line.az, line.bx, line.bz, lotBox(l), 0)) {
        blocked++
        break
      }
    }
  }
  assert.ok(lines.length > 4000)
  assert.equal(blocked, 0, `${blocked} visuales tapadas`)
  assert.equal(FABRIC_SIGHT.station, 300)
  assert.equal(FABRIC_SIGHT.crossing, 260)
  assert.equal(FABRIC_SIGHT.portal, 150)
  // The icon tower's feet from every arrival that has it ahead (Kamakura's above all).
  const icon = landmarkSightLines(track, [])
  const kamakura = icon.filter((l) => l.label === 'icon:kamakura')
  assert.equal(kamakura.length, 2 * 5, 'Kamakura: llegada a 300 u y parado, cinco pies cada una')
  let iconBlocked = 0
  for (const line of icon) for (const l of boxes) if (segmentHitsBox(line.ax, line.az, line.bx, line.bz, lotBox(l), 0)) iconBlocked++
  assert.equal(iconBlocked, 0, 'ningún lote tapa la base de la torre roja desde una llegada')
  // A planted landmark: no lot in front of its base from its station's arrivals, and the skip list holds.
  const tokyo = STATIONS.findIndex((s) => s.id === 'tokyo')
  const p = track.pointAt(track.markerFor(tokyo).tFraction + 60 / L)
  const lm: FabricObstacle = { x: p.x + 80, z: p.z + 80, w: 10, d: 10, yaw: 0 }
  const lmLines = landmarkSightLines(track, [lm], false)
  assert.ok(lmLines.length > 0)
  // The tall plan holds the icon only: a City landmark keeps its own footprint and air (the second
  // meeting's 'landmark' rule), not every line to its base (review of D4-2: 231 refusals, aviso (b) asked the tower).
  const withLm = fabricLots(track, { ...world, tall: true, neonSpots, landmarks: [lm] }, worldStream('city-fabric'))
  for (const l of withLm.lots) assert.ok(!segmentHitsBox(lm.x, lm.z, lm.x + 1e-3, lm.z, lotBox(l), Math.hypot(lm.w, lm.d) / 2 + FABRIC.obstacleAir - 1), `lote ${l.index} sobre el hito`)
  assert.ok(lmLines.length > 0 && [...LANDMARK_SIGHT_SKIP].includes('nagoya'))
})

test('alto: vista exterior de arranque — el tren entero, nada grande en primer plano; el espejo, medido y declarado', () => {
  // Pinned to Game and TrainConsist.
  assert.match(gameSource, /const EXT_DEFAULT_YAW = -\(Math\.PI - 0\.55\)\n/)
  assert.match(gameSource, /private framing: Framing = \{ fovY: 68,/)
  assert.deepEqual(ORBIT_VIEWS_START.map((v) => [+v.yaw.toFixed(6), v.pitch]), [[+(-(Math.PI - 0.55)).toFixed(6), 0.42], [+(-(Math.PI - 0.55)).toFixed(6), 0.95]])
  assert.equal(ORBIT_FRAME.fovY, 68)
  assert.equal(CAR_COUNT, 3)
  assert.ok(Math.abs(Math.max(...CAR_OFFSETS) + CAR_LEN / 2 - Math.max(...ORBIT_TRAIN.alongs)) < 1, 'el tren llega a ±28')
  assert.equal(ORBIT_TRAIN.halfW, HALF_W)
  assert.equal(Math.max(...ORBIT_TRAIN.heights), ROOF_Y)
  // The starting view stands on the camera flank: cos(yaw) < 0 is the driver's right (side +1).
  assert.ok(Math.cos(ORBIT_VIEWS_START[0].yaw) < 0 && FABRIC_TALL.cameraSide === 1)
  // Independent walk: every eye → train point, half a unit at a time, against every lot's solid.
  const insideSolid = (l: (typeof boxes)[number], x: number, y: number, z: number) => {
    if (y > l.groundY + l.height || y < l.groundY - FABRIC.sink) return false
    const c = Math.cos(l.yaw)
    const s = Math.sin(l.yaw)
    return Math.abs((x - l.x) * c - (z - l.z) * s) <= l.depth / 2 && Math.abs((x - l.x) * s + (z - l.z) * c) <= l.width / 2
  }
  const hits: string[] = []
  let frames = 0
  for (let s = 0; s < L; s += 4) {
    const p = track.pointAt(s / L)
    const cand = boxes.filter((l) => Math.hypot(l.x - p.x, l.z - p.z) < 90)
    for (const v of ORBIT_VIEWS_START) {
      frames++
      if (!cand.length) continue
      const { eye } = orbitEye(track, s, v.yaw, v.pitch)
      for (const a of ORBIT_TRAIN.alongs) {
        const q = track.pointAt((((s + a) / L) % 1 + 1) % 1)
        const f = track.tangentAt((((s + a) / L) % 1 + 1) % 1)
        const fn = Math.hypot(f.x, f.z)
        for (const h of ORBIT_TRAIN.heights) {
          const tx = q.x + (-f.z / fn) * ORBIT_TRAIN.halfW
          const tz = q.z + (f.x / fn) * ORBIT_TRAIN.halfW
          const ty = q.y + h
          const len = Math.hypot(eye.x - tx, eye.y - ty, eye.z - tz)
          for (let k = 0; k <= len; k += 0.5) {
            const x = tx + ((eye.x - tx) * k) / len
            const y = ty + ((eye.y - ty) * k) / len
            const z = tz + ((eye.z - tz) * k) / len
            const hit = cand.find((l) => insideSolid(l, x, y, z))
            if (hit) {
              hits.push(`s ${s} pitch ${v.pitch}: lote ${hit.index}`)
              break
            }
          }
        }
      }
    }
  }
  assert.ok(frames > 6000)
  assert.deepEqual(hits.slice(0, 5), [], `${hits.length} trenes tapados`)
  // The frame: no tower nearer than the train over the starting view's foreground cap, on any flank;
  // a podium (a shop roof at the bottom of the frame, the train whole above it) up to its own cap.
  let worst = 0
  let worstPodium = 0
  for (const l of boxes) {
    if (Math.abs(distToTrack(l.x, l.z, l.t)) - l.depth / 2 > 75) continue
    const solid = { ...lotBox(l), y0: l.groundY - FABRIC.sink, y1: l.groundY + l.height }
    const share = orbitForegroundShare(track, l.t * L, solid)
    if (l.podium) worstPodium = Math.max(worstPodium, share)
    else worst = Math.max(worst, share)
  }
  assert.ok(worst <= ORBIT_FRAME.foreground, `un lote cubre ${(worst * 100).toFixed(2)} % del cuadro`)
  assert.ok(worstPodium <= FABRIC_TALL.podium.foreground, `un bajo cubre ${(worstPodium * 100).toFixed(2)} % del cuadro`)
  assert.ok(FABRIC_TALL.podium.foreground < 0.25, 'por debajo del cuarto del bloque de Enoshima')
  console.log(`# primer plano de arranque: peor torre ${(worst * 100).toFixed(2)} %, peor bajo ${(worstPodium * 100).toFixed(2)} % (${podiums.length} bajos)`)
  // The rule bites: the second meeting's plan had street fronts filling the frame (Enoshima).
  let d2Worst = 0
  for (const l of d2.lots) {
    if (l.side !== 1 || l.row !== 1) continue
    d2Worst = Math.max(d2Worst, orbitForegroundShare(track, l.t * L, { ...lotBox(l), y0: l.groundY - FABRIC.sink, y1: l.groundY + l.height }))
  }
  assert.ok(d2Worst > 0.2, `la reunión 2 llegaba a ${(d2Worst * 100).toFixed(1)} %`)
  // The mirror flank (−0.55) and the second meeting's two flanks: measured and declared.
  const mirror = ORBIT_VIEWS.filter((v) => v.yaw > -Math.PI / 2)
  const mirrorBlocking = lots.filter((l) => l.row === 1 && orbitBlocks(track, l.t * L, { ...lotBox(l), y0: l.groundY - FABRIC.sink, y1: l.groundY + l.height }, mirror)).length
  console.log(`# flanco espejo (yaw −0,55): ${mirrorBlocking} de ${lots.filter((l) => l.row === 1).length} lotes de fila 1 tapan la línea cámara→tren (declarado); primer plano de arranque, peor lote ${(worst * 100).toFixed(2)} % (reunión 2: ${(d2Worst * 100).toFixed(1)} %)`)
  // And the layout's own test agrees with a planted hit.
  const l0 = lots.find((l) => l.side === 1 && l.row === 1)!
  const planted = { ...lotBox(l0), x: track.pointAt(l0.t).x, z: track.pointAt(l0.t).z, y0: -5, y1: 50 }
  assert.ok(orbitBlocksTrain(track, l0.t * L, planted))
  assert.ok(orbitForegroundShare(track, l0.t * L, { ...planted, w: 12, d: 20 }) > 0)
})

test('alto: contrato del canal de energía — r − b ≥ 0,01, youth ≤ 0,96, plano y media, en el instanceColor de los pools construidos', () => {
  assert.deepEqual({ ...FABRIC_NIGHT_ENERGY_D2 }, { youth: 0.9, other: 0.22 })
  assert.deepEqual({ ...FABRIC_NIGHT_ENERGY_TALL }, { youth: 0.96, other: 0.6 })
  assert.deepEqual({ ...FABRIC_NIGHT_SPREAD }, { youth: 0.12, other: 0.18 })
  // The shader's reading (facadeShader: fabric iff r > b; fNight = 1 − (r − b)), pinned.
  assert.match(shaderSource, /iCol\.r > iCol\.b/)
  // (iCol: the instance colour with a balcony's BALCONY_MARK taken back off its green, D5-2.)
  assert.match(shaderSource, /vec3 iCol = vColor\.rgb \+ vec3\(0\.0, balc \? \$\{f5\(BALCONY_MARK\)\} : 0\.0, 0\.0\);/)
  // The REAL builder, on and off, on a bare scene: its own pools, read back.
  const materials = new Map<string, THREE.Material>()
  for (const d of ['youth', 'business']) materials.set(d, new THREE.MeshBasicMaterial())
  for (const [name, tall, table] of [['off', false, FABRIC_NIGHT_ENERGY_D2], ['on', true, FABRIC_NIGHT_ENERGY_TALL]] as const) {
    const built = buildCityFabric({ scene: new THREE.Scene(), track, shells, districtMaterial: (d) => materials.get(d), towers: [], crossingT, coast: FABRIC_COAST, tall })!
    const p = built.plan.lots
    assert.deepEqual(getFabricLots(), p, `${name}: el plan publicado es el construido`)
    assert.equal(built.pools.length, 2)
    const n = built.pools.reduce((k, m) => k + m.count, 0)
    // One instance per lot, one per podium, and one per balcony stack (D5-2), after the boxes of its pool.
    assert.equal(n, p.length + p.filter((l) => l.podium).length + built.report.balconies, `${name}: una instancia por lote, una por bajo y una por balcón`)
    assert.equal(built.report.triangles, n * 10)
    let youth = 0
    let seen = 0
    for (const mesh of built.pools) {
      assert.equal(mesh.castShadow, false)
      const arr = mesh.instanceColor!.array as Float32Array
      assert.equal(fabricEnergyFaults(arr), 0, `${name}: instancias fuera del contrato`)
      // Walk the pool in the builder's order (fabricBoxes over the pool's lots) and check each against its lot.
      const poolLots = p.filter((l) => mesh.name === `city-fabric-${poolOfZone(l.zone).name}`)
      const order = fabricBoxes(poolLots, track, groundAt)
      assert.ok(order.length <= mesh.count)
      // The balconies: the energy of their lot (r − b), the green marked under −1 (the shader takes BALCONY_MARK back).
      for (let i = order.length; i < mesh.count; i++) {
        const [r, g, b] = [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]]
        assert.ok(r - b >= 0.01 && 1 - (r - b) <= 0.96 + 1e-6, `${name}: balcón ${i}`)
        assert.ok(g < -1, `${name}: balcón ${i} sin marca`)
        seen++
      }
      order.forEach((box, i) => {
        const [r, g, b] = [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]]
        const lot = box.lot
        assert.ok(r - b >= 0.01, `${name} ${i}: r − b ${r - b}`)
        const energy = 1 - (r - b)
        assert.ok(energy <= 0.96 + 1e-6, `${name} ${i}: energía ${energy}`)
        assert.ok(Math.abs((r + b) / 2 - FABRIC_ROW_SHADE[lot.row]) < 1e-6, 'media = sombra de fila')
        assert.ok(Math.abs(g - (r + b) / 2 - (FABRIC_ROW_PLANE[lot.row] - 1) / 2) < 1e-6, 'g = plano de fila')
        // A podium wears its tower's colour exactly: same energy, same plane.
        if (box.podium) {
          const j = order.findIndex((o) => o.lot === lot && !o.podium)
          assert.deepEqual([arr[j * 3], arr[j * 3 + 1], arr[j * 3 + 2]], [r, g, b], `${name}: el bajo ${lot.index} y su torre`)
        }
        const expected = fabricNightEnergy(lot, track, table, built.plan.night?.[lot.index])
        assert.ok(Math.abs(energy - expected) < 1e-5, `${name} ${i}: ${energy} ≠ ${expected}`)
        if (tall) assert.ok(energy >= table.other - FABRIC_NIGHT_SPREAD.other - 1e-6)
        else assert.ok(Math.abs(energy - table.youth) < 1e-6 || Math.abs(energy - table.other) < 1e-6, `off: la tabla de hoy, exacta`)
        if (energy > 0.8) youth++
        seen++
      })
    }
    assert.equal(seen, n)
    assert.ok(youth > 0, `${name}: hay lotes youth`)
    if (tall) {
      // The night die spreads 'other' around the acta's 0.6 (mean within 0.03).
      const others = p.filter((l) => fabricNightEnergy(l, track, table) === table.other).map((l) => fabricNightEnergy(l, track, table, built.plan.night![l.index]))
      const mean = others.reduce((a, b) => a + b, 0) / others.length
      assert.ok(Math.abs(mean - 0.6) < 0.03, `media ${mean}`)
    }
  }
  // What is planted after the fabric (Scenery's pines and scrub) keeps clear of the podiums too.
  const published = getFabricLots().filter((l) => l.podium)
  assert.ok(published.length > 0)
  for (const l of published.slice(0, 10)) {
    const pb = fabricPodiumBox(l)!
    assert.ok(fabricBlocks(pb.x, pb.z, 0), `bajo ${l.index}: un pino podría crecer dentro`)
  }
  // The builder's line and the contract's function, the same.
  assert.match(builderSource, /fabricInstanceColor\(box\.lot\.row, fabricNightEnergy\(box\.lot, track, energyTable, plan\.night\?\.\[box\.lot\.index\]\), GFX\.facadeLegacy\)/)
  assert.match(builderSource, /fabricEnergyFaults\(p\.instanceColor!\.array\)/)
  assert.deepEqual(fabricInstanceColor(1, 0.96).map((v) => +v.toFixed(6)), [1.1, 1.08, 1.06])
  assert.deepEqual(fabricInstanceColor(2, 0.22, true), [0.92, 0.92, 0.92])
  assert.equal(fabricEnergyFaults([1.1, 1.08, 1.06, 1.0, 1.0, 1.0]), 1, 'una torre gris (r = b) es una falta')
})

test('alto: presupuesto — lotes ≤ 6.000, +6,5k triángulos sobre la reunión 2, 0 sombra, 0 texturas; lo ejerce el builder', () => {
  const report = { ...fabricReportOf(boxes, { pools: 2, shadowCasters: 0, textures: 0, foreignMaterials: 0 }), baselineTriangles: D2_RING_TRIANGLES }
  assert.doesNotThrow(() => assertFabricBudget(report))
  assert.ok(report.lots <= 6000)
  assert.ok(report.triangles - D2_RING_TRIANGLES <= FABRIC_BUDGET.tallTrianglesDelta)
  assert.equal(D2_RING_TRIANGLES, 638 * 10, 'el anillo de la reunión 2 con la semilla por defecto (data-fabric)')
  const big = fabricReportOf({ length: (D2_RING_TRIANGLES + 6_510) / 10 } as unknown[], { pools: 2, shadowCasters: 0, textures: 0, foreignMaterials: 0 })
  // Without a baseline (another seed) the delta is not asked; with the default seed's, it binds.
  assert.doesNotThrow(() => assertFabricBudget(big))
  const over = { ...big, baselineTriangles: D2_RING_TRIANGLES }
  assert.throws(() => assertFabricBudget(over))
  assert.match(builderSource, /tall && WORLD_SEED === DEFAULT_WORLD_SEED \? \{ baselineTriangles: D2_RING_TRIANGLES \}/)
  const said: string[] = []
  assert.equal(enforceFabricBudget(over, false, (m) => said.push(m)), false)
  assert.equal(said.length, 1)
  assert.match(builderSource, /enforceFabricBudget\(report, dev\)/)
  assert.match(builderSource, /const tall = site\.tall \?\? GFX\.fabricTall/)
})

test('alto: la torre roja es la de Scenery', () => {
  assert.match(scenerySource, /const towerBase = this\.outwardFrom\('kobe', -420\)/)
  assert.match(scenerySource, /const legSpread = 42\n/)
  assert.match(scenerySource, /leg\.position\.set\(lx \* legSpread \* 0\.5, 60, lz \* legSpread \* 0\.5\)/)
  assert.match(scenerySource, /leg\.rotation\.z = -lx \* 0\.16/)
  assert.equal(ICON_TOWER.outward, -420)
  const c = iconTowerBase(track)
  const p = track.pointAt(track.markerFor(STATIONS.findIndex((s) => s.id === 'kobe')).tFraction)
  assert.ok(Math.abs(Math.hypot(c.x - p.x, c.z - p.z) - 420) < 1e-6)
  assert.ok(Math.hypot(c.x, c.z) < Math.hypot(p.x, p.z), 'tierra adentro, dentro del anillo')
})

test('A5-F6 · balcones del plan alto real: ninguno entre la cámara orbital y el tren, el mismo control que pasó su lote (y en el plan de la reunión 2, orbitBlocks)', () => {
  const lines = fabricSightLines(track, fabricSightTargets(track, crossingT))
  const bal = fabricBalconies(lots, track, lines, true, true)
  assert.ok(bal.length >= 60, `${bal.length} balcones`)
  const solidOf = (b: (typeof bal)[number]) => ({ x: b.x, z: b.z, w: b.depth, d: b.width, yaw: b.yaw, y0: b.y0, y1: b.y0 + b.height })
  // Every balcony, gate or not: the starting view sees the whole train past it.
  for (const b of bal) assert.equal(orbitBlocksTrain(track, b.lot.t * L, solidOf(b)), false, `el balcón del lote ${b.lot.index} tapa el tren`)
  // On the camera flank the lot with its balcony keeps the frame's cap: one of
  // the two upper bounds of their union (the sum of the shares, or the lot
  // grown by BALCONY_DEPTH as one box) is under it.
  for (const b of bal) {
    const l = b.lot
    if (l.side !== FABRIC_TALL.cameraSide) continue
    const toward = (track.pointAt(l.t).x - l.x) * Math.cos(l.yaw) + (track.pointAt(l.t).z - l.z) * -Math.sin(l.yaw) >= 0 ? 1 : -1
    const k = (toward * BALCONY_DEPTH) / 2
    const grown = { x: l.x + Math.cos(l.yaw) * k, z: l.z - Math.sin(l.yaw) * k, w: l.depth + BALCONY_DEPTH, d: l.width, yaw: l.yaw, y0: l.groundY - FABRIC.sink, y1: l.groundY + l.height }
    const lotSolid = { x: l.x, z: l.z, w: l.depth, d: l.width, yaw: l.yaw, y0: l.groundY - FABRIC.sink, y1: l.groundY + l.height }
    const sum = orbitForegroundShare(track, l.t * L, lotSolid) + orbitForegroundShare(track, l.t * L, solidOf(b))
    assert.ok(Math.min(sum, orbitForegroundShare(track, l.t * L, grown)) <= ORBIT_FRAME.foreground, `lote ${l.index} con su balcón`)
  }
  // Without the gate (the same lots, the same dice): exactly the four the
  // review found are refused — lots 41, 44, 45 of zone 17 and 158 of
  // Yokohama, whose balconies hide the train from the starting view. Their
  // lots stand. Lot 35 (its lot 0.0451 of the frame, its balcony 0.0000)
  // keeps its balcony: the union is under the cap.
  const ungated = fabricBalconies(lots, track, lines, true, true, false)
  const kept = new Set(bal.map((b) => b.lot.index))
  assert.deepEqual(ungated.filter((b) => !kept.has(b.lot.index)).map((b) => b.lot.index), [41, 44, 45, 158])
  for (const i of [41, 44, 45, 158]) {
    const lot = lots.find((l) => l.index === i)
    assert.ok(lot && lot.row === 1, `el lote ${i} sigue en pie`)
    const b = ungated.find((u) => u.lot.index === i)
    assert.ok(b, `el lote ${i} tendría balcón sin el control`)
    assert.equal(orbitBlocksTrain(track, lot!.t * L, solidOf(b!)), true, `el balcón del lote ${i} tapa el tren`)
    // ...and the gate refuses it for that, place's own orbitBlocksTrain, not for the frame's share.
    assert.equal(balconyOrbitVerdict(b!, track, true), 'orbit', `lote ${i}`)
  }
  assert.ok(kept.has(35), 'el lote 35 conserva su balcón')
  // The second meeting's front (`?fabrictall=off`): the outside view's test of its lots, orbitBlocks.
  const d2bal = fabricBalconies(d2.lots, track, lines, true, false)
  for (const b of d2bal) assert.equal(orbitBlocks(track, b.lot.t * L, solidOf(b)), false, `reunión 2: balcón del lote ${b.lot.index}`)
  // Deterministic, and the builder hands it the plan's front.
  assert.deepEqual(fabricBalconies(lots, track, lines, true, true), bal)
  assert.match(builderSource, /fabricBalconies\(plan\.lots, track, fabricSightLines\(track, fabricSightTargets\(track, site\.crossingT\)\), GFX\.facadeFamilies, tall\)/)
})
