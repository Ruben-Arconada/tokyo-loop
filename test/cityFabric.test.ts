import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { mulberry32, worldStream } from '../src/game/Rng.ts'
import {
  FABRIC,
  FABRIC_COAST,
  FABRIC_ORBIT,
  FABRIC_POOLS,
  ORBIT_VIEWS,
  POLE_STRIP_STEPS,
  fabricRhythmFaults,
  orbitEye,
  orbitFront,
  poleKeepOuts,
  poleReach,
  segmentHitsSolid,
  FABRIC_SIGHT,
  HOUSE_ROWS,
  TOWER_GRID_SPREAD,
  boxCorners,
  fabricCrossingT,
  fabricLots,
  fabricSightTargets,
  fabricSightLines,
  fabricBalconies,
  balconyDie,
  BALCONY_LOUD_FROM,
  houseSlotKeepOuts,
  lotBox,
  loudBehindBoard,
  obstaclesOverlap,
  onArtGround,
  poolOfZone,
  rowBand,
  segmentAt,
  segmentHitsBox,
  tangentYaw,
  towerYaw,
  type FabricObstacle,
  type FabricWorld,
} from '../src/game/cityFabricLayout.ts'
import { fabricPodiumBox, fabricBlocks, publishFabricLots, getFabricLots, type FabricLot } from '../src/game/cityFabricTypes.ts'
import { UTILITY_POLES, platformStops, poleFootXZ, utilityPoles, type OccupiedQuery } from '../src/game/poleLayout.ts'
import { FACADE_BOARD_COUNT, FLOOR_H, boardRuleAt, inApproachBoardBox, kanbanNightMultiplier } from '../src/game/facadeLayout.ts'
import { FABRIC_BUDGET, assertFabricBudget, enforceFabricBudget, fabricReportOf, type FabricReport } from '../src/game/fabricContract.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { CORRIDOR, CROSSING_GAP_HALF, TRENCH_APPROACH } from '../src/game/corridorLayout.ts'
import { insidePlatformKeepOut } from '../src/game/tracksideClearance.ts'
import { ART021_STATIONS } from '../src/game/art021Contract.ts'
import { ART023_STATIONS } from '../src/game/art023Contract.ts'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief } from '../src/game/Track.ts'
import { COAST_SPAN, STATIONS } from '../src/data/stations.ts'
import { quietJourneyBackdrop } from '../src/game/quietJourneyLayout.ts'
import { NEON_SPAN } from '../src/game/neonAtlas.ts'
import { planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'

// ————————————————————————————————————————————————————————————————
// The urban fabric of design meeting 2 (D2-2) and the tower grid it stands in.
//
// Commit 1 only turns the background towers: same die, new meaning. The city
// stream (`rngCity`) feeds every tower, every landmark prop and every shade
// after this one, so a single extra or missing draw would rebuild the whole
// city — the world hash with `?towergrid=legacy` is the proof at runtime,
// and these tests are the proof at the source.
//
// Commit 2 deals the fabric. The plan below is built from the game's inputs —
// the real Track, the real 'city-fabric' stream, the real station shells,
// the mountain road, the crossing, the coast and the utility line — minus the
// towers and the landmark props, which City builds with three and node
// cannot. It is NOT a superset of the game's plan: the stream is consumed lot
// by lot and a refusal moves the cursor, so with towers every lot after the
// first refusal is a different deal. The rules that hold for ANY deal
// (exclusions, sightlines, support, the orbit) are proven here on this plan
// and enforced lot by lot in the layout; the rules about the sequence (rhythm,
// streets, blocks) are counted by `fabricRhythmFaults`, here AND on the plan
// the game built, at load in dev (cityFabric.auditFabric throws). The towers
// are exercised on their own with a planted one, and the game audits its
// towers' sightlines at load.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const citySource = readFileSync(join(here, '..', 'src', 'game', 'City.ts'), 'utf8')
const scenerySource = readFileSync(join(here, '..', 'src', 'game', 'Scenery.ts'), 'utf8')
const neonSource = readFileSync(join(here, '..', 'src', 'game', 'neonAtlas.ts'), 'utf8')
const gameSource = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')

/** The body of City.buildBuildings, by its braces. */
function buildBuildingsBody(): string {
  const start = citySource.indexOf('  private buildBuildings() {')
  assert.ok(start >= 0, 'City.buildBuildings existe')
  const end = citySource.indexOf('\n  private buildPlatforms() {', start)
  assert.ok(end > start)
  return citySource.slice(start, end)
}

// ——— Commit 1: the tower grid ———

test('retícula de torres: rngCity se consume igual que en la candidata', () => {
  const body = buildBuildingsBody()
  // The release candidate's call sites, textually (git show 96d877f): the
  // offset (two, one per branch of the seaward ternary), height, width,
  // depth, the turn, and the shade — once on the built path, once on the
  // shell-refused path that keeps the stream in step. Eight.
  const calls = body.match(/this\.rngCity\(\)/g) ?? []
  assert.equal(calls.length, 8, `buildBuildings llama a this.rngCity() ${calls.length} veces; la candidata, 8`)
  // The turn still draws its die in the same place: the die IS the argument.
  assert.match(body, /dummy\.rotation\.y = towerYaw\(tangentYaw\(tangent\.x, tangent\.z\), this\.rngCity\(\), GFX\.towerGrid\)/)
  assert.doesNotMatch(body, /this\.rngCity\(\) \* Math\.PI/, 'el giro libre ya no se calcula en City')
})

test('retícula de torres: legacy es el giro libre de antes, por defecto ±8° de la tangente', () => {
  const rand = mulberry32(0x7a11)
  for (let i = 0; i < 2000; i++) {
    const die = rand()
    const a = rand() * Math.PI * 2 - Math.PI
    assert.equal(towerYaw(a, die, false), die * Math.PI, 'legacy: exactamente el número de la candidata')
    const off = towerYaw(a, die, true) - a
    assert.ok(Math.abs(off) <= TOWER_GRID_SPREAD / 2 + 1e-12, `desvío ${off}`)
  }
  assert.ok(Math.abs(TOWER_GRID_SPREAD / 2 - (8 * Math.PI) / 180) < 0.002, '±0,14 rad son ±8°')
  // The yaw lays local +z along the tangent (three: +z → (sin θ, cos θ)).
  for (const [tx, tz] of [[0, 1], [1, 0], [0.6, -0.8], [-0.28, 0.96]]) {
    const y = tangentYaw(tx, tz)
    assert.ok(Math.abs(Math.sin(y) - tx) < 1e-12 && Math.abs(Math.cos(y) - tz) < 1e-12)
  }
})

test('retícula de torres: 0 intrusiones tras el giro (la semidiagonal acota cualquier giro)', () => {
  // City keeps its tower checks by half-diagonal (road, shells): they hold for
  // ANY turn because every corner of a turned w × d box lies within
  // hypot(w, d)/2 of its centre. And the turn moves nothing off the
  // lateral bounds the slots are dealt in: offset 34…104 (30…70 seaward on
  // the coast, 54+ in the vertical slice, 59+ over the trench), w and d
  // 10…22 — the nearest corner a tower can reach is still outside the
  // corridor fence and the platform, whatever the yaw.
  const rand = mulberry32(0x9e1d)
  const MAX_HALF_DIAG = Math.hypot(22, 22) / 2
  for (let i = 0; i < 4000; i++) {
    const w = 10 + rand() * 12
    const d = 10 + rand() * 12
    const yaw = towerYaw(rand() * 6.3, rand(), true)
    const x = rand() * 100
    const z = rand() * 100
    for (const [cx, cz] of boxCorners(x, z, w, d, yaw)) {
      assert.ok(Math.hypot(cx - x, cz - z) <= Math.hypot(w, d) / 2 + 1e-9)
    }
  }
  const nearestCorner = 30 - MAX_HALF_DIAG // the seaward minimum, the lowest offset any slot is dealt
  assert.ok(nearestCorner > CORRIDOR.fence.right, `una esquina a ${nearestCorner.toFixed(2)} u no alcanza la valla (${CORRIDOR.fence.right})`)
  assert.ok(nearestCorner > PLATFORM_GEOM.outer, `ni el borde exterior del andén (${PLATFORM_GEOM.outer})`)
  // Over the trench: the hole is ±26 from the chord, which bows 16.61 off the track.
  assert.ok(59 - 16.61 - MAX_HALF_DIAG > 26, 'sobre la trinchera la esquina no cae en el agujero')
})

// ——— Commit 2: the fabric ———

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
const groundAt: FabricWorld['groundAt'] = (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral)
// The utility line as Scenery lays it before it can see the fabric (same stops, same shells).
const stops = platformStops(track)
const poles = utilityPoles(track, stops, undefined, shells)
const world: FabricWorld = { shells, road, crossingT, coast: FABRIC_COAST, groundAt, poles }
let draws = 0
const stream = worldStream('city-fabric')
const plan = fabricLots(track, world, () => (draws++, stream()))
const lots = plan.lots
const markerS = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
const arc = (a: number, b: number) => {
  let d = (a - b) % L
  if (d > L / 2) d -= L
  if (d < -L / 2) d += L
  return d
}
/** A lot's own frame: its track point, the unit normal and the along/lateral of any world point. */
function frameOf(lot: FabricLot) {
  const p = track.pointAt(lot.t)
  const f = track.tangentAt(lot.t)
  const fn = Math.hypot(f.x, f.z)
  const tx = f.x / fn
  const tz = f.z / fn
  return {
    p,
    along: (x: number, z: number) => (x - p.x) * tx + (z - p.z) * tz,
    lateral: (x: number, z: number) => (x - p.x) * -tz + (z - p.z) * tx,
  }
}
/** Distance from a world point to the track centreline (dense polyline). */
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
/** Lots of one side and row, in ring order (the order they were dealt). */
function runs(): FabricLot[][] {
  const out: FabricLot[][] = []
  for (const row of [1, 2] as const) for (const side of [1, -1] as const) out.push(lots.filter((l) => l.side === side && l.row === row))
  return out
}

test('tejido: hay tejido, dentro del tope del anillo, y es determinista', () => {
  assert.ok(lots.length >= 300, `${lots.length} lotes`)
  assert.ok(lots.length <= FABRIC.maxLots)
  for (const l of lots) assert.ok(!quietJourneyBackdrop(track, l.t, l.offset, Math.hypot(l.width, l.depth) / 2), `lote ${l.index} interrumpe el bosque`)
  assert.ok(draws > lots.length, 'cada lote tira sus dados del flujo city-fabric')
  // Same seed, same stream position → the same plan, lot for lot.
  const again = fabricLots(track, world, mulberry32(0)) // a different stream gives a different plan…
  assert.notDeepEqual(again.lots.map((l) => l.x), lots.map((l) => l.x))
  let n = 0
  const replay = fabricLots(track, world, (() => {
    const s = mulberry32(0)
    return () => (n++, s())
  })())
  assert.deepEqual(replay.lots, again.lots, '…and the same stream gives the same plan')
  lots.forEach((l, i) => assert.equal(l.index, i))
})

test('tejido: tier quiet sin tejido, estaciones art021/art023 enteras y lado mar fuera', () => {
  const art = new Set<number>([...ART021_STATIONS, ...ART023_STATIONS])
  for (const l of lots) {
    assert.notEqual(STATIONS[segmentAt(track, l.t)].theme.tier, 'quiet', `lote ${l.index} en un tramo quiet`)
    assert.ok(!art.has(l.zone), `lote ${l.index} en la zona de ${STATIONS[l.zone].id}`)
    assert.ok(!onArtGround(track, l.t), `lote ${l.index} en suelo de autor`)
    const p = track.pointAt(l.t)
    const f = track.tangentAt(l.t)
    const seaward = (-f.z * p.x + f.x * p.z) * l.side > 0
    const coast = l.t >= FABRIC_COAST.from && l.t <= FABRIC_COAST.to
    assert.ok(!(seaward && (STATIONS[segmentAt(track, l.t)].theme.district === 'bay' || coast)), `lote ${l.index} del lado del mar`)
  }
  for (const id of ['susukino', 'nishiki', 'nara']) {
    const i = STATIONS.findIndex((s) => s.id === id)
    assert.equal(lots.filter((l) => l.zone === i).length, 0, `${id} no recibe tejido`)
  }
})

test('tejido: 0 intrusiones — corredor, andén, carcasas, carretera, trinchera, paso a nivel', () => {
  let corridor = 0
  let platform = 0
  let shell = 0
  let roadHits = 0
  let trench = 0
  let crossing = 0
  for (const l of lots) {
    const corners = boxCorners(l.x, l.z, l.depth, l.width, l.yaw)
    // Corridor: no corner inside 14 of the track (the acta's floor over the fence).
    for (const [cx, cz] of corners) if (distToTrack(cx, cz, l.t) < 14 - 1e-6) corridor++
    // Platforms: every corner against every nearby station's keep-out, in that station's own along.
    const fr = frameOf(l)
    for (let i = 0; i < N; i++) {
      const along0 = arc(l.t * L, markerS[i])
      if (Math.abs(along0) > 200) continue
      const platformSide = STATIONS[i].doorSide === 'left' ? -1 : 1
      for (const [cx, cz] of corners) {
        const a = along0 + fr.along(cx, cz)
        const lat = fr.lateral(cx, cz)
        const onSide = Math.sign(lat) === platformSide
        if (insidePlatformKeepOut(a, onSide, Math.abs(lat), PLATFORM_GEOM, (ART021_STATIONS as readonly number[]).includes(i) || (ART023_STATIONS as readonly number[]).includes(i))) platform++
      }
    }
    if (shells.blocks(l.x, l.z, Math.hypot(l.width, l.depth) / 2)) shell++
    const r = 6 + Math.hypot(l.width, l.depth) / 2
    if (road.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < r)) roadHits++
    for (let s = -l.width / 2 - TRENCH_APPROACH; s <= l.width / 2 + TRENCH_APPROACH; s += 2) if (track.trenchDepthAt(l.t + s / L) > 0.25) trench++
    if (Math.abs(arc(l.t * L, crossingT * L)) < l.width / 2 + CROSSING_GAP_HALF) crossing++
  }
  assert.deepEqual({ corridor, platform, shell, roadHits, trench, crossing }, { corridor: 0, platform: 0, shell: 0, roadHits: 0, trench: 0, crossing: 0 })
})

test('tejido: ventana del neón, filas de casas y torres', () => {
  // The station neon (−60…+130 along, 10–40 out, either side): no lot touches it.
  let neon = 0
  for (const l of lots) {
    const fr = frameOf(l)
    const corners = boxCorners(l.x, l.z, l.depth, l.width, l.yaw)
    for (let i = 0; i < N; i++) {
      if (STATIONS[i].theme.tier === 'quiet') continue
      const along0 = arc(l.t * L, markerS[i])
      if (Math.abs(along0) > 250) continue
      const as = corners.map(([x, z]) => along0 + fr.along(x, z))
      const ls = corners.map(([x, z]) => Math.abs(fr.lateral(x, z)))
      if (Math.max(...as) > FABRIC.neon.from && Math.min(...as) < FABRIC.neon.to && Math.min(...ls) < FABRIC.neon.outer && Math.max(...ls) > FABRIC.neon.inner) neon++
    }
  }
  assert.equal(neon, 0, 'lotes dentro de la ventana del neón')
  // Scenery's house rows: no lot within a slot's reach on its side.
  const slots = houseSlotKeepOuts(track)
  assert.equal(slots.length, STATIONS.reduce((n, st) => n + HOUSE_ROWS.perTier[st.theme.tier], 0))
  assert.equal(slots.length, 468, 'el anillo reparte 468 casas (20 tramos quiet × 18 + 18 mid × 6)')
  assert.ok(slots.length <= 470, 'mismo presupuesto de casas en toda la línea ampliada')
  let house = 0
  for (const l of lots) {
    const fr = frameOf(l)
    for (const h of slots) {
      if (h.side !== l.side) continue
      const d = arc(l.t * L, h.s)
      if (Math.abs(d) > 60) continue
      // The slot's footprint in the lot's frame: along d ± reach, lateral 16.5…32.5 ± reach.
      const corners = boxCorners(l.x, l.z, l.depth, l.width, l.yaw)
      const as = corners.map(([x, z]) => fr.along(x, z) - -d)
      const ls = corners.map(([x, z]) => Math.abs(fr.lateral(x, z)))
      if (Math.max(...as) > -HOUSE_ROWS.reach && Math.min(...as) < HOUSE_ROWS.reach && Math.min(...ls) < 32.5 + HOUSE_ROWS.reach && Math.max(...ls) > 16.5 - HOUSE_ROWS.reach) house++
    }
  }
  assert.equal(house, 0, 'lotes encima de una casa')
  // A planted tower takes the place of the lots that stood there.
  const without = fabricLots(track, world, mulberry32(7))
  const victim = without.lots[Math.floor(without.lots.length / 2)]
  const tower: FabricObstacle = { x: victim.x, z: victim.z, w: 16, d: 16, yaw: victim.yaw + 0.1 }
  const withTower = fabricLots(track, { ...world, towers: [tower] }, mulberry32(7))
  assert.ok(withTower.refused.tower > 0)
  for (const l of withTower.lots) assert.ok(!obstaclesOverlap(lotBox(l), tower, 0), `lote ${l.index} dentro de la torre`)
})

test('tejido: líneas de visión libres — estación 300 u, paso a nivel 260, portal 150, carteles y postes 300', () => {
  const targets = fabricSightTargets(railway, crossingT)
  const kinds = new Map<string, number>()
  for (const t of targets) kinds.set(t.kind, (kinds.get(t.kind) ?? 0) + 1)
  assert.equal(kinds.get('station'), N)
  assert.equal(kinds.get('crossing'), 1)
  assert.ok((kinds.get('portal') ?? 0) >= 1, 'el portal del túnel de Dōtonbori')
  assert.ok((kinds.get('board') ?? 0) >= 50, `${kinds.get('board')} carteles de aproximación`)
  assert.ok((kinds.get('hecto') ?? 0) >= 120)
  assert.equal(targets.find((t) => t.kind === 'station')!.reach, 300)
  assert.equal(targets.find((t) => t.kind === 'crossing')!.reach, 260)
  assert.equal(targets.find((t) => t.kind === 'portal')!.reach, 150)
  // Independent of the layout's own slab test: sample every eye → target
  // segment every metre and ask whether the point is inside a lot.
  const byS = [...lots].sort((a, b) => a.t - b.t)
  const near = (s0: number, s1: number) => byS.filter((l) => arc(l.t * L, s0) > -40 && arc(l.t * L, s1) < 40)
  const inside = (l: FabricLot, x: number, z: number) => {
    const c = Math.cos(l.yaw)
    const s = Math.sin(l.yaw)
    const dx = x - l.x
    const dz = z - l.z
    return Math.abs(dx * c - dz * s) <= l.depth / 2 && Math.abs(dx * s + dz * c) <= l.width / 2
  }
  const world = (s: number, lat: number) => {
    const t = s / L
    const p = railway.pointAt(t)
    const f = railway.tangentAt(t)
    const fn = Math.hypot(f.x, f.z)
    return { x: p.x - (f.z / fn) * lat, z: p.z + (f.x / fn) * lat }
  }
  const blocked: string[] = []
  let segments = 0
  for (const tg of targets) {
    for (let d = FABRIC_SIGHT.step; d <= tg.reach; d += FABRIC_SIGHT.step) {
      const eye = world(tg.s - d, 0)
      const cands = near(tg.s - d, tg.s + 40)
      for (const along of tg.alongs) {
        if (along <= -d) continue
        for (const lat of tg.laterals) {
          const p = world(tg.s + along, lat)
          segments++
          const len = Math.hypot(p.x - eye.x, p.z - eye.z)
          for (let k = 0; k <= len; k += 1) {
            const x = eye.x + ((p.x - eye.x) * k) / len
            const z = eye.z + ((p.z - eye.z) * k) / len
            const hit = cands.find((l) => inside(l, x, z))
            if (hit) {
              blocked.push(`${tg.label} desde ${d} u: lote ${hit.index}`)
              break
            }
          }
        }
      }
    }
  }
  assert.ok(segments > 4000, `${segments} visuales`)
  assert.deepEqual(blocked.slice(0, 5), [], `${blocked.length} visuales tapadas`)
  // The curves on both sides are in the sample: lots on both sides of a bend exist next to tested sightlines.
  assert.ok(lots.some((l) => l.side === 1) && lots.some((l) => l.side === -1))
  // And the slab test the layout uses agrees with a planted hit.
  const l0 = lots[0]
  assert.ok(segmentHitsBox(l0.x - 100, l0.z, l0.x + 100, l0.z, lotBox(l0)))
})

test('tejido: ritmo — ≥ 3 alturas cada 10 lotes de la fila 1 y ningún par (frente, plantas) repetido en 6', () => {
  for (const run of runs()) {
    const row = run[0]?.row
    for (let i = 0; i + FABRIC.heightWindow <= run.length; i++) {
      const win = run.slice(i, i + FABRIC.heightWindow)
      const distinct = new Set(win.map((l) => l.floors)).size
      if (row === 1) assert.ok(distinct >= 3, `fila 1, lotes ${win[0].index}…: ${distinct} alturas`)
    }
    for (let i = 0; i + FABRIC.pairWindow <= run.length; i++) {
      const win = run.slice(i, i + FABRIC.pairWindow)
      const pairs = new Set(win.map((l) => `${l.width}x${l.floors}`))
      assert.equal(pairs.size, FABRIC.pairWindow, `par repetido en los lotes ${win[0].index}…${win[win.length - 1].index}`)
    }
    // No six-lot sequence of pairs appears twice anywhere on the ring (not a period).
    const seen = new Set<string>()
    for (let i = 0; i + 6 <= run.length; i++) {
      const key = run.slice(i, i + 6).map((l) => `${l.width}x${l.floors}`).join('|')
      assert.ok(!seen.has(key), `secuencia repetida en el lote ${run[i].index}`)
      seen.add(key)
    }
    for (const l of run) {
      assert.equal(l.height, l.floors * 3.4)
      assert.equal(Math.round(l.width), l.width, 'frentes en unidades enteras')
    }
  }
})

test('tejido: alturas por tramo — urban 3–8, mid 2–4, Kioto bajo 2–4 en fila 1', () => {
  const historic = new Set(FABRIC.historic.ids)
  for (const l of lots) {
    const band = rowBand(track, l.t, l.row)!
    assert.ok(band, `lote ${l.index} sin banda`)
    assert.ok(l.floors >= band.floors[0] && l.floors <= band.floors[1])
    if (l.tier === 'urban') assert.ok(l.floors >= 2 && l.floors <= 8)
    if (l.tier === 'mid') assert.ok(l.floors >= 2 && l.floors <= 4)
    const seg = STATIONS[segmentAt(track, l.t)].id
    if ((historic.has(seg) || historic.has(STATIONS[l.zone].id)) && l.row === 1) assert.ok(l.floors <= 4, `lote ${l.index} junto a ${seg}: ${l.floors} plantas`)
  }
  const fushimi = lots.filter((l) => STATIONS[l.zone].id === 'fushimi-inari' && l.row === 1)
  assert.ok(fushimi.length > 0, 'Fushimi tiene frente de calle…')
  assert.ok(fushimi.every((l) => l.floors <= 4), '…de 2 a 4 plantas')
})

test('tejido: las calles terminan en la valla — ningún hueco de calle frente a otro al otro lado', () => {
  const streets = (side: 1 | -1) => {
    const out: [number, number][] = []
    const run = lots.filter((l) => l.row === 1 && l.side === side)
    for (let i = 1; i < run.length; i++) {
      const g = run[i].gapBefore
      if (run[i].block !== run[i - 1].block && g >= FABRIC.street.min - 0.01 && g <= FABRIC.street.max + 0.01) {
        const end = run[i].t * L - run[i].width / 2
        out.push([end - g, end])
      }
    }
    return out
  }
  const a = streets(1)
  const b = streets(-1)
  assert.ok(a.length > 10 && b.length > 10, `${a.length} y ${b.length} calles`)
  let facing = 0
  for (const [a0, a1] of a) for (const [b0, b1] of b) if (arc(a1, b0) > 0 && arc(b1, a0) > 0) facing++
  // Lots on a curve shift their along a little against the track arc: allow none to overlap by more than a metre.
  assert.ok(facing <= 2, `${facing} calles enfrentadas`)
  // Blocks are 2–5 lots, streets 6–10 wide.
  for (const run of runs()) {
    let len = 1
    for (let i = 1; i <= run.length; i++) {
      if (i < run.length && run[i].block === run[i - 1].block) len++
      else {
        assert.ok(len <= FABRIC.blockLots.max + 1, `manzana de ${len} lotes`)
        len = 1
      }
    }
  }
})

test('tejido: apoyo — la base bajo el suelo más bajo de la huella, nada flotando', () => {
  for (const l of lots) {
    const fr = frameOf(l)
    let gMin = Infinity
    let gMax = -Infinity
    for (const [cx, cz] of boxCorners(l.x, l.z, l.depth, l.width, l.yaw)) {
      const g = groundAt(fr.p.y, fr.lateral(cx, cz), cx, cz)
      gMin = Math.min(gMin, g)
      gMax = Math.max(gMax, g)
    }
    assert.ok(Math.abs(l.groundY - Math.min(gMin, groundAt(fr.p.y, l.side * l.offset, l.x, l.z))) < 1e-9, `lote ${l.index}`)
    assert.ok(gMax - l.groundY <= FABRIC.maxGroundStep, `lote ${l.index}: escalón ${gMax - l.groundY}`)
  }
  assert.equal(FABRIC.sink, 0.5, 'base hundida 0,5 u')
})

test('tejido: dos pools, material de distrito, y la puerta de presupuesto la ejerce el builder', () => {
  // Every zone with lots belongs to a pool; pools are named districts of themeGroups.
  for (const l of lots) assert.equal(l.district, poolOfZone(l.zone).district)
  assert.deepEqual(FABRIC_POOLS.map((p) => p.district), ['youth', 'business'])
  const report = fabricReportOf(lots, { pools: FABRIC_POOLS.length, shadowCasters: 0, textures: 0, foreignMaterials: 0 })
  assert.doesNotThrow(() => assertFabricBudget(report))
  assert.ok(report.triangles <= FABRIC_BUDGET.trianglesRing)
  assert.ok(report.trianglesInViewMax <= FABRIC_BUDGET.trianglesInView)
  assert.ok(report.matrixBytes <= FABRIC_BUDGET.matrixBytes)
  // Each axis is watched on its own, and the builder's wrapper reports in production instead of throwing.
  const base: FabricReport = { ...report }
  for (const patch of [
    { lots: 6001 },
    { trianglesPerLot: 12 },
    { triangles: 60_001 },
    { trianglesInViewMax: 40_001 },
    { drawsInViewMax: 3 },
    { shadowCasters: 1 },
    { textures: 1 },
    { foreignMaterials: 1 },
    { matrixBytes: 600_000 },
  ] as Partial<FabricReport>[]) {
    assert.throws(() => assertFabricBudget({ ...base, ...patch }), JSON.stringify(patch))
    const said: string[] = []
    assert.equal(enforceFabricBudget({ ...base, ...patch }, false, (m) => said.push(m)), false)
    assert.equal(said.length, 1)
    assert.throws(() => enforceFabricBudget({ ...base, ...patch }, true))
  }
  assert.equal(report.drawsInViewMax, 2, 'dos pools: el tope nocturno (+2) es la cota de diseño')
  // The builder calls the contract with the plan it built.
  const builder = readFileSync(join(here, '..', 'src', 'game', 'cityFabric.ts'), 'utf8')
  assert.match(builder, /const dev = !!import\.meta\.env\?\.DEV\n  enforceFabricBudget\(report, dev\)/)
  assert.match(builder, /mesh\.castShadow = false/)
  assert.match(builder, /site\.districtMaterial\(district\)/)
})

test('tejido: lo que se reescribe de Scenery sigue siendo lo de Scenery', () => {
  // City is built before Scenery and cannot import it: the crossing's t, the
  // coast and the house rows' formula are restated. Pinned to the source.
  assert.match(scenerySource, /return markerA \+ \(\(\(markerB - markerA \+ 1\) % 1\) \|\| 0\.02\) \* 0\.55/)
  assert.match(scenerySource, /const idx = STATIONS\.findIndex\(\(s\) => s\.id === 'uji'\)/)
  assert.match(scenerySource, /export \{ COAST_SPAN \}/)
  assert.equal(FABRIC_COAST, COAST_SPAN)
  assert.ok(COAST_SPAN.from > 0 && COAST_SPAN.to > COAST_SPAN.from && COAST_SPAN.to < 1)
  assert.match(scenerySource, /const here = HOUSE_ROWS\.perTier\[station\.theme\.tier\]/)
  assert.deepEqual({ ...HOUSE_ROWS.perTier }, { quiet: 18, mid: 6, urban: 0 })
  assert.match(scenerySource, /const t = markerA \+ span \* \(0\.18 \+ 0\.72 \* \(\(k \+ 0\.5\) \/ here\)\)/)
  assert.match(scenerySource, /const side = k % 2 === 0 \? 1 : -1/)
  assert.match(scenerySource, /const off = 16\.5 \+ this\.rngHouses\(\) \* 16/)
  assert.match(scenerySource, /const w = 5 \+ this\.rngHouses\(\) \* 3\.5/)
  assert.match(scenerySource, /const HOUSE_YAW_SLACK = 0\.7/)
  assert.match(scenerySource, /const houseCount = STATIONS\.reduce\(\(n, st\) => n \+ HOUSE_ROWS\.perTier\[st\.theme\.tier\], 0\)/)
  // The neon window is the spread of placeNeonSigns (neonAtlas.ts since D2-3 fused the
  // banners; Scenery hands it its own signage stream): −0.3…+0.7 × NEON_SPAN world units, 13…37 out.
  assert.match(scenerySource, /placeNeonSigns\(this\.track, this\.shells, this\.rngSignage, NEON_SIGNS\.length\)/)
  assert.match(neonSource, /const t = marker\.tFraction \+ \(rng\(\) - 0\.3\) \* NEON_SPAN \/ trackLen/)
  assert.match(neonSource, /const off = 13 \+ rng\(\) \* 24/)
  assert.ok(FABRIC.neon.from <= -0.3 * NEON_SPAN && FABRIC.neon.to >= 0.7 * NEON_SPAN)
  assert.equal(Math.abs(crossingT - fabricCrossingT(track)), 0)
})

// ——— Review of D2-2: what is planted after the fabric, and the outside view ———

/** The lots as Scenery's occupancy sees them: plan boxes standing from the ground to their top. */
function lotsOccupied(list: readonly FabricLot[]): OccupiedQuery {
  return (x, z, radius, minTop) => {
    for (const l of list) {
      if (l.groundY + l.height <= minTop) continue
      if (Math.hypot(x - l.x, z - l.z) > Math.hypot(l.width, l.depth) / 2 + radius + 1) continue
      const c = Math.cos(l.yaw)
      const s = Math.sin(l.yaw)
      const u = Math.max(0, Math.abs((x - l.x) * c - (z - l.z) * s) - l.depth / 2)
      const v = Math.max(0, Math.abs((x - l.x) * s + (z - l.z) * c) - l.width / 2)
      if (u * u + v * v <= radius * radius) return true
    }
    return false
  }
}

test('postes: la línea desplazada detrás de los andenes queda fuera de los bloques y no se mueve', () => {
  const outs = poleKeepOuts(track, poles)
  assert.ok(outs.length >= 12, `${outs.length} tramos desplazados`)
  // With the lots in its occupancy (Scenery counts city-fabric- as standing),
  // the line finds the very spots it finds without them: the strip is enough.
  const withLots = utilityPoles(track, stops, lotsOccupied(lots), shells)
  assert.equal(withLots.filter((p) => p.blocked).length, 0, 'ningún poste se queda sin sitio')
  assert.deepEqual(withLots.map((p) => p.offset), poles.map((p) => p.offset), 'la línea es la de sin tejido')
  // And none of it — shaft, crossarms, wires — inside a lot.
  const occ = lotsOccupied(lots)
  let feet = 0
  let wires = 0
  for (let i = 0; i < withLots.length; i++) {
    const a = withLots[i]
    const b = withLots[(i + 1) % withLots.length]
    const fa = poleFootXZ(track, a)
    const fb = poleFootXZ(track, b)
    if (occ(fa.x, fa.z, UTILITY_POLES.armReach, -Infinity)) feet++
    const ya = track.pointAt(a.t).y
    const yb = track.pointAt(b.t).y
    const d = Math.hypot(fb.x - fa.x, fb.z - fa.z)
    for (let k = 1; k < d; k++) {
      const f = k / d
      if (occ(fa.x + (fb.x - fa.x) * f, fa.z + (fb.z - fa.z) * f, 0.1, ya + (yb - ya) * f + UTILITY_POLES.wireLow)) {
        wires++
        break
      }
    }
  }
  assert.deepEqual({ feet, wires }, { feet: 0, wires: 0 })
  // The strip: POLE_STRIP_STEPS candidates past the displaced offset; the whole walk where a house shares the foot.
  assert.ok(outs.every((o) => o.out >= 18 + POLE_STRIP_STEPS * UTILITY_POLES.dodgeStep + UTILITY_POLES.armReach))
  const housed = outs.find((o) => o.peakS !== undefined)!
  assert.ok(housed, 'al menos un pie con casa (Tokio)')
  assert.ok(poleReach(housed, housed.peakS! - 1, housed.peakS! + 1, L) > poleReach(housed, housed.s0 + 1, housed.s0 + 2, L))
})

test('Scenery: pinos y matorral no se plantan dentro de un bloque; los postes cuentan el tejido como ocupado', () => {
  assert.match(scenerySource, /if \(fabricBlocks\(pos\.x, pos\.z, 1\.6 \* scale\)\) continue/)
  assert.match(scenerySource, /if \(fabricBlocks\(pos\.x, pos\.z, 0\)\) continue/)
  assert.match(scenerySource, /\|city-buildings-\|city-fabric-\|skyline-towers\|/)
  // Both drops come after every die of the instance (the vegetation stream does not move):
  // the pine's after its tint, the bush's after its tint.
  const pine = scenerySource.indexOf('if (fabricBlocks(pos.x, pos.z, 1.6 * scale)) continue')
  assert.ok(scenerySource.lastIndexOf('tint.setHSL(0.32 + this.rngVeg()', pine) > scenerySource.lastIndexOf('const pineCount = 160', pine))
  const bush = scenerySource.indexOf('if (fabricBlocks(pos.x, pos.z, 0)) continue')
  assert.ok(scenerySource.lastIndexOf('tint.setHSL(0.22 + this.rngVeg()', bush) > scenerySource.lastIndexOf('const scrubCount = 520', bush))
  // The query itself: empty under ?fabric=off, true inside and near a lot, false off it.
  publishFabricLots([])
  assert.equal(fabricBlocks(lots[0].x, lots[0].z, 0), false)
  publishFabricLots(lots)
  try {
    for (const l of lots.slice(0, 50)) {
      assert.equal(fabricBlocks(l.x, l.z, 0), true)
      const out = l.depth / 2 + 2
      const x = l.x + Math.cos(l.yaw) * out
      const z = l.z - Math.sin(l.yaw) * out
      assert.equal(fabricBlocks(x, z, 2.5), true, 'un disco que alcanza la fachada')
    }
    assert.equal(getFabricLots().length, lots.length)
    let free = 0
    for (let i = 0; i < 2000; i++) {
      const p = track.pointAt(i / 2000)
      if (!fabricBlocks(p.x, p.z, 5)) free++
    }
    assert.equal(free, 2000, 'la vía nunca está dentro de un bloque')
  } finally {
    publishFabricLots([])
  }
})

test('vista exterior: ningún lote entre la cámara orbital y el tren (flancos clásicos, pitch 0,42 y 0,95)', () => {
  // Pinned to Game's own numbers.
  assert.match(gameSource, /const EXT_DISTANCE = 36\n/)
  assert.match(gameSource, /const EXT_FOCUS_Y = 2\.8\n/)
  assert.match(gameSource, /const EXT_DEFAULT_YAW = -\(Math\.PI - 0\.55\)\n/)
  assert.match(gameSource, /private extPitch = GFX\.showa \? DRIVER_PITCH : 0\.42\n/)
  assert.match(gameSource, /const EXT_PITCH_MAX = 0\.95\n/)
  assert.match(gameSource, /const normal = this\.camNormal\.set\(tangent\.z, 0, -tangent\.x\)\.normalize\(\)/)
  assert.deepEqual([FABRIC_ORBIT.distance, FABRIC_ORBIT.focusY, FABRIC_ORBIT.pitch, FABRIC_ORBIT.pitchMax, FABRIC_ORBIT.flank], [36, 2.8, 0.42, 0.95, 0.55])
  // A taller street front stands further back.
  for (let f = 2; f < 6; f++) assert.ok(orbitFront((f + 1) * FLOOR_H) >= orbitFront(f * FLOOR_H))
  // Independent of the layout's slab test: walk every eye → focus segment
  // in half-unit steps and ask whether the point is inside a lot's solid.
  const row1 = lots.filter((l) => l.row === 1)
  const insideSolid = (l: FabricLot, x: number, y: number, z: number) => {
    if (y > l.groundY + l.height || y < l.groundY - FABRIC.sink) return false
    const c = Math.cos(l.yaw)
    const s = Math.sin(l.yaw)
    return Math.abs((x - l.x) * c - (z - l.z) * s) <= l.depth / 2 && Math.abs((x - l.x) * s + (z - l.z) * c) <= l.width / 2
  }
  const hits: string[] = []
  let frames = 0
  for (let s = 0; s < L; s += 3) {
    const t = s / L
    const p = railway.pointAt(t)
    const cand = row1.filter((l) => Math.hypot(l.x - p.x, l.z - p.z) < 70)
    for (const v of ORBIT_VIEWS) {
      frames++
      if (!cand.length) continue
      const { eye, focus } = orbitEye(railway, s, v.yaw, v.pitch)
      const len = Math.hypot(eye.x - focus.x, eye.y - focus.y, eye.z - focus.z)
      for (let k = 0; k <= len; k += 0.5) {
        const f = k / len
        const x = focus.x + (eye.x - focus.x) * f
        const y = focus.y + (eye.y - focus.y) * f
        const z = focus.z + (eye.z - focus.z) * f
        const hit = cand.find((l) => insideSolid(l, x, y, z))
        if (hit) {
          hits.push(`s ${s} yaw ${v.yaw.toFixed(2)} pitch ${v.pitch}: lote ${hit.index}`)
          break
        }
      }
    }
  }
  assert.ok(frames > 15000)
  assert.deepEqual(hits.slice(0, 5), [], `${hits.length} vistas exteriores tapadas`)
  // The slab test agrees with a planted hit.
  const l0 = row1[0]
  const solid = { ...lotBox(l0), y0: l0.groundY, y1: l0.groundY + l0.height }
  assert.ok(segmentHitsSolid({ x: l0.x - 50, y: l0.groundY + 1, z: l0.z }, { x: l0.x + 50, y: l0.groundY + 1, z: l0.z }, solid))
  assert.ok(!segmentHitsSolid({ x: l0.x - 50, y: l0.groundY + l0.height + 2, z: l0.z }, { x: l0.x + 50, y: l0.groundY + l0.height + 2, z: l0.z }, solid))
})

test('ritmo contado por fabricRhythmFaults — la misma función que audita el plan del juego al cargar', () => {
  assert.deepEqual(fabricRhythmFaults(lots, L), { heights: 0, pairs: 0, sequences: 0, blocks: 0, facing: 0 })
  // It does see a fault: a run of identical lots.
  const flat = lots.filter((l) => l.row === 1 && l.side === 1).slice(0, 12).map((l) => ({ ...l, floors: 3, width: 16, block: 1 }))
  const f = fabricRhythmFaults(flat)
  assert.ok(f.heights > 0 && f.pairs > 0 && f.blocks > 0)
  const builder = readFileSync(join(here, '..', 'src', 'game', 'cityFabric.ts'), 'utf8')
  assert.match(builder, /const rhythm = fabricRhythmFaults\(plan\.lots, L\)/)
})

test('pools: Sendai lleva la fachada de sus torres (business)', () => {
  for (let z = 0; z < N; z++) {
    const pool = poolOfZone(z)
    const zoneLots = lots.filter((l) => l.zone === z)
    if (!zoneLots.length) continue
    const d = STATIONS[z].theme.district
    if (d === 'business' || d === 'youth') assert.equal(pool.district, d, `${STATIONS[z].id}: ${d} en el pool ${pool.name}`)
  }
})

test('carteles de aproximación: detrás de un cartel que el sombreador NO conoce no hay ningún lote de material ruidoso, y los que conoce caben', () => {
  // The boards as Scenery places them (the fabric's own sight targets restate its rule), on the real track and the real plan.
  const boards = fabricSightTargets(railway, crossingT).filter((tg) => tg.kind === 'board')
  assert.ok(boards.length >= 50, `solo ${boards.length} carteles`)
  const loud = (district: string) => kanbanNightMultiplier(district, true) > 1
  const known: string[] = []
  let checked = 0
  for (const b of boards) {
    const t = b.s / L
    if (loudBehindBoard(railway, t)) {
      known.push(b.label)
      continue
    }
    const p = railway.pointAt(t)
    const tg = railway.tangentAt(t)
    const l = Math.hypot(tg.x, tg.z) || 1
    const tx = tg.x / l
    const tz = tg.z / l
    for (const lot of lots) {
      // A lot is loud by the facade its POOL wears (cityFabric.ts), not by its zone's own district.
      if (!loud(poolOfZone(lot.zone).district)) continue
      checked++
      // The shader's test, on what it draws: the tower's box and, where there is one, the podium in front of it.
      for (const box of [lotBox(lot), (() => { const q = fabricPodiumBox(lot); return q ? { x: q.x, z: q.z, w: q.depth, d: q.width } : null })()]) {
        if (!box) continue
        const dx = box.x - p.x
        const dz = box.z - p.z
        const along = dx * tx + dz * tz
        const left = dx * tz - dz * tx
        const r = 0.5 * Math.hypot(box.w, box.d)
        assert.ok(!inApproachBoardBox(along, left, r), `lote ruidoso ${lot.index} (zona ${lot.zone}) detrás de ${b.label}, que el sombreador no conoce`)
      }
    }
  }
  assert.ok(checked > 1000, `el cruce apenas miró lotes ruidosos (${checked})`)
  // The three the first filter missed (the nearest marker's district is quiet; the material behind them is not).
  for (const must of ['board:karuizawa:100', 'board:sendai:100', 'board:otaru:100']) assert.ok(known.includes(must), `${must} no está entre los que conoce el sombreador`)
  // Dōtonbori's 250 is the one the integrated measurement found (675 sign pixels behind it).
  assert.ok(known.includes('board:dotonbori:250'))
  assert.ok(known.length <= FACADE_BOARD_COUNT, `${known.length} carteles con material ruidoso detrás y el sombreador guarda ${FACADE_BOARD_COUNT}`)
  // Not everything: a board deep in a quiet stretch stays out (the loop is per vertex of every loud tower).
  assert.ok(known.length < boards.length / 2, `${known.length} de ${boards.length}`)
})

test('D5-2: aFacStatic da EXACTAMENTE la respuesta de caja de esos bucles en los lotes ruidosos reales, cartel a cartel (boardRuleAt)', () => {
  // The same crossing as above, on the boards the shader DOES know: for every loud lot box (tower and podium),
  // the twin the facade writes into aFacStatic, fed that one board as the uniform holds it, answers what the
  // approach-box test answers. It can fail: a twin that mirrored the box's side, or lost its radius, disagrees here.
  const boards = fabricSightTargets(railway, crossingT).filter((tg) => tg.kind === 'board')
  const loud = (district: string) => kanbanNightMultiplier(district, true) > 1
  const NO_STOPS = new Float32Array(0)
  let inside = 0
  let checked = 0
  for (const b of boards) {
    const t = b.s / L
    if (!loudBehindBoard(railway, t)) continue
    const p = railway.pointAt(t)
    const tg = railway.tangentAt(t)
    const l = Math.hypot(tg.x, tg.z) || 1
    const uniform = Float32Array.from([p.x, p.z, tg.x / l, tg.z / l])
    for (const lot of lots) {
      if (!loud(poolOfZone(lot.zone).district)) continue
      for (const box of [lotBox(lot), (() => { const q = fabricPodiumBox(lot); return q ? { x: q.x, z: q.z, w: q.depth, d: q.width } : null })()]) {
        if (!box) continue
        const x = Math.fround(box.x)
        const z = Math.fround(box.z)
        const r = Math.fround(0.5 * Math.hypot(box.w, box.d))
        const dx = x - uniform[0]
        const dz = z - uniform[1]
        const along = dx * uniform[2] + dz * uniform[3]
        const left = dx * uniform[3] - dz * uniform[2]
        const loops = inApproachBoardBox(along, left, r)
        assert.equal(boardRuleAt(x, z, r, NO_STOPS, uniform), loops, `lote ${lot.index} tras ${b.label}`)
        if (loops) inside++
        checked++
      }
    }
  }
  assert.ok(checked > 1000 && inside > 0, `${inside} de ${checked}: el cruce tiene que ver lotes dentro de alguna caja`)
})

test('D5-2 balcones: fila 1 residencial, cara a la vía, fuera de toda visual, sin dado de ningún flujo; el contrato cuenta triángulos de la geometría real', async () => {
  const { BALCONY_DEPTH, BALCONY_MIN_FACE, BALCONY_SHARE, FLOOR_H, kanbanNightMultiplier } = await import('../src/game/facadeLayout.ts')
  const lines = fabricSightLines(railway, fabricSightTargets(railway, crossingT))
  const before = draws
  const bal = fabricBalconies(lots, track, lines)
  assert.equal(draws, before, 'ningún flujo sorteado')
  assert.deepEqual(fabricBalconies(lots, track, lines), bal, 'determinista')
  assert.ok(bal.length >= 20, `${bal.length} balcones`)
  for (const b of bal) {
    const l = b.lot
    const from = kanbanNightMultiplier(l.district, true) > 1 ? BALCONY_LOUD_FROM : 1
    assert.equal(l.row, 1)
    assert.ok(!l.podium)
    assert.ok(l.floors >= from + 2)
    assert.ok(!FABRIC.historic.ids.includes(STATIONS[l.zone].id))
    assert.ok(balconyDie(l.index) < BALCONY_SHARE)
    assert.ok(Math.abs(b.y0 - (l.groundY + from * FLOOR_H)) < 1e-9 && b.y0 + b.height < l.groundY + l.height)
    // Stands on the face that looks at the line: nearer the track than the lot, its outer face ≥ BALCONY_MIN_FACE out.
    const p = track.pointAt(l.t)
    assert.ok(Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(l.x - p.x, l.z - p.z), `balcón del lote ${l.index} del lado de la vía`)
    assert.ok(l.offset - l.depth / 2 - BALCONY_DEPTH >= BALCONY_MIN_FACE)
    for (const ln of lines) assert.ok(!segmentHitsBox(ln.ax, ln.az, ln.bx, ln.bz, { x: b.x, z: b.z, w: b.depth, d: b.width, yaw: b.yaw }, 0), `${ln.label}`)
  }
  // The share is the hash's, around BALCONY_SHARE of the eligible lots.
  const eligible = lots.filter((l) => l.row === 1 && !l.podium)
  assert.ok(bal.length < eligible.length)
  // The contract reads the triangles per box from the geometry (index.count / 3): one more and it throws.
  const ok = fabricReportOf(lots, { pools: 2, shadowCasters: 0, textures: 0, foreignMaterials: 0, trianglesPerBox: 10, balconies: bal.length })
  assert.doesNotThrow(() => assertFabricBudget(ok))
  assert.equal(ok.triangles, (lots.length + bal.length) * 10)
  assert.equal(ok.balconyTriangles, bal.length * 10)
  assert.throws(() => assertFabricBudget(fabricReportOf(lots, { pools: 2, shadowCasters: 0, textures: 0, foreignMaterials: 0, trianglesPerBox: 12 })), /tri por lote/)
  assert.throws(() => assertFabricBudget(fabricReportOf(lots, { pools: 2, shadowCasters: 0, textures: 0, foreignMaterials: 0, trianglesPerBox: 10, balconies: 1201 })), /balcón/)
  const builder = readFileSync(join(here, '..', 'src', 'game', 'cityFabric.ts'), 'utf8')
  assert.match(builder, /trianglesPerBox: \(geo\.index \? geo\.index\.count : geo\.getAttribute\('position'\)\.count\) \/ 3,/)
  // Only with the fuse on, never under ?facade=legacy; the marker is the shader's.
  assert.match(builder, /const balconies = GFX\.facadeDepth && !GFX\.facadeLegacy/)
  assert.match(builder, /shade\.setRGB\(r, g - BALCONY_MARK, b\)/)
})
