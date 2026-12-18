import test from 'node:test'
import * as THREE from 'three'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { Track, groundHeightAt } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import {
  FAMILY_DISTRICT,
  FAMILY_SILHOUETTES,
  STATION_ART,
  silhouetteWindowRepeats,
  stationArtAt,
} from '../src/data/stationArt.ts'
import {
  DRIVER_BOARD,
  LEGACY_FIXTURES,
  LEGACY_POOL_LAYOUT,
  PRIMITIVE_TRIANGLES,
  RAIL_LAYER,
  RETIRED_LEGACY_POOLS,
  coneTop,
  KEPT_LEGACY_POOLS,
  STOPPED_EYE,
  addSlabReading,
  legacyPoolCounts,
  makeStationKitParams,
  planStationKit,
  stationKitRngs,
  type StationKitFamilyModule,
  type StationKitPlanEntry,
  type StationKitRecipe,
} from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { parseGfxFlags } from '../src/game/gfxFlags.ts'
import { PAYPHONE, payphones } from '../src/game/payphoneLayout.ts'
import { NAGOYA, SHOPS } from '../src/game/nagoyaLayout.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import {
  CCTV_EYE,
  CONTRACT_DOOR_ZS,
  GALIBO,
  LOD0_ON_PX,
  MAX_OVERHANG,
  STATIONKIT_BUDGET,
  STATIONKIT_LOD,
  KitRecorder,
  assertStationKitReport,
  cctvOccludedShare,
  PAINT_MAX,
  checkBudget,
  checkCctv,
  checkDoorLanes,
  checkDriverBoard,
  checkFixtures,
  checkSubstrate,
  endFenceOwned,
  inWindscreen,
  driverBoardPoints,
  isPaint,
  pieceAabb,
  lodCost,
  checkGalibo,
  checkOverhang,
  checkStationKitStation,
  checkSupports,
  enforceStationKit,
  recordStation,
  stationKitLod0,
  type StationKitReport,
} from '../src/game/stationKitContract.ts'
import { focalPixelsFromFov } from '../src/game/projectedSize.ts'

// ————————————————————————————————————————————————————————————————
// The StationKit contract, at all thirty stations, under node.
//
// Every family module found in src/game/stationkit/ is loaded the way the
// game loads it (a family is a file; nobody registers it by hand), every
// recipe is run through the recording builder with the REAL track, ground and
// door positions, and every rule of stationKitContract.ts must come back
// empty. The rules themselves are then proven to bite, each with a planted
// fault: a contract that cannot fail is decoration.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const familyFiles = readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()
const modules: StationKitFamilyModule[] = []
for (const file of familyFiles) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  assert.ok(mod.family, `${file} debe exportar 'family'`)
  modules.push(mod.family)
}

const track = new Track()
const plan = planStationKit(modules, STATION_KIT_SUBSTRATES)
const entries = plan.filter((e): e is StationKitPlanEntry => e !== null)

function paramsFor(entry: StationKitPlanEntry) {
  const station = STATIONS[entry.index]
  const side = station.doorSide === 'left' ? 1 : -1
  const railY = track.pointAt(track.markerFor(entry.index).tFraction).y
  // Substrate stations are in no family stream: they roll no dice.
  const rng = stationKitRngs().get(entry.index) ?? (() => 0.5)
  return makeStationKitParams(entry, (x) => groundHeightAt(railY, side * x) - railY, rng, CONTRACT_DOOR_ZS)
}

/** A fixed, flat-crown site to plant faults in: Tokyo's own params, with the recipe swapped. */
const tokyoEntry = (recipe: StationKitRecipe): StationKitPlanEntry => {
  const real = planStationKit([{ family: 'terminal', recipes: { tokyo: recipe } }])[0]!
  return real
}
const flatParams = () => makeStationKitParams(tokyoEntry({ lod0: () => {}, lod1: () => {} }), () => -0.48, () => 0.5, CONTRACT_DOOR_ZS)

test('Tokio, Fukuoka y Kumamoto: el canto de la marquesina y la banda tienen caras propias', () => {
  for (const place of ['tokyo', 'fukuoka', 'kumamoto']) {
    const entry = plan[STATIONS.findIndex(s => s.placeId === place)]!
    const { own, lod1 } = recordStation(entry.recipe, paramsFor(entry))
    const roof = own.filter(p => p.role === 'roof')
    const webs = roof.filter(p => p.size[0] === .16 && p.size[2] === 71)
    assert.equal(webs.length, 2)
    for (const web of webs) {
      const band = roof.find(p => p.center[0] === web.center[0] && p.size[0] === .2)!
      const bottom = web.center[1] - web.size[1] / 2
      assert.ok(Math.abs(bottom - band.center[1] - band.size[1] / 2) < 1e-6, place)
      assert.ok(Math.abs(web.size[1] + band.size[1] - .5) < 1e-6)
    }
    for (const parts of [roof, lod1.filter(p => p.role === 'roof')]) {
      const sheets = parts.filter(p => p.rot[2] !== 0)
      const ridge = parts.find(p => p.size[0] === .5)!
      assert.equal(sheets.length, 2)
      assert.ok(sheets.every(s => s.size[2] < ridge.size[2] && ridge.size[2] < 71))
    }
  }
})

// ——— The table ———

test('las 47 estaciones tienen arte, y la familia sale del distrito', () => {
  for (const [i, s] of STATIONS.entries()) {
    const art = stationArtAt(i)
    assert.equal(FAMILY_DISTRICT[art.family], s.theme.district, `${s.id}: familia ${art.family} en distrito ${s.theme.district}`)
    if (art.shell === 'kit') assert.equal(art.silhouette, FAMILY_SILHOUETTES[art.family][art.subvariant - 1], s.id)
  }
  assert.equal(Object.keys(STATION_ART).length, STATIONS.length)
  const authored = STATIONS.filter((s) => STATION_ART[s.id].shell === 'authored').map((s) => s.id)
  assert.deepEqual(authored, ['susukino', 'nishiki', 'nara'])
})

test('los teléfonos del andén dejan libres puertas, señales, comercios y cámaras', () => {
  const { top } = PLATFORM_GEOM
  const { x, z, height, radius } = PAYPHONE
  const stand = new KitRecorder()
  stand.box([x, top + height / 2, z], [2 * radius, height, 2 * radius], 0, { rest: 'slab' })
  const stops = payphones()
  assert.equal(stops.length, 15)
  assert.deepEqual(new Set(stops.map(s => STATIONS[s.index].doorSide)), new Set(['left', 'right']))
  for (const { index, boxes: [site], avoidOnExit } of stops) {
    const entry = plan[index]!
    const params = paramsFor(entry)
    const station = STATIONS[index].placeId
    assert.ok(avoidOnExit)
    const reserve = pieceAabb(stand.pieces[0])
    for (const corner of ['min', 'max'] as const) {
      assert.ok(site[corner].every((v, i) => Math.abs(v - reserve[corner][i]) < 1e-6))
    }
    assert.deepEqual(checkSupports(stand.pieces, params.ground), [])
    const { lod0, lod1 } = recordStation(entry.recipe, params, { kind: entry.kind, boardingMarks: true })
    const scene = lod0.concat(stand.pieces)
    assert.deepEqual(checkDoorLanes(scene), [], station)
    assert.deepEqual(checkCctv(scene), [], station)
    assert.deepEqual(checkGalibo(scene), [], station)
    assert.deepEqual(checkDriverBoard(scene), [], station)
    assert.deepEqual(checkFixtures(scene, params), [], station)
    const neighbours = lod0.concat(lod1).filter(p => !isPaint(p)).map(pieceAabb)
    if (index === NAGOYA) neighbours.push(...SHOPS.map(s => s.bounds))
    for (const box of neighbours) {
      assert.ok(site.min.some((v, i) => v >= box.max[i] || site.max[i] <= box.min[i]), station)
    }
  }
})

test('terminal: 12 estaciones y 3 subvariantes; market: 11 de kit y 3 subvariantes', () => {
  const kitOf = (family: string) => STATIONS.filter((s) => STATION_ART[s.id].family === family && STATION_ART[s.id].shell === 'kit')
  assert.equal(kitOf('terminal').length, 12)
  assert.equal(new Set(kitOf('terminal').map((s) => STATION_ART[s.id].subvariant)).size, 3)
  assert.equal(kitOf('market').length, 11)
  assert.equal(new Set(kitOf('market').map((s) => STATION_ART[s.id].subvariant)).size, 3)
  assert.equal(STATION_ART.tokyo.family, 'terminal')
  assert.equal(STATION_ART.tokyo.subvariant, 1)
})

test('ninguna ventana de 3 paradas seguidas repite silueta, costura 46 → 0 incluida', () => {
  const order = STATIONS.map((s) => STATION_ART[s.id].silhouette)
  assert.deepEqual(silhouetteWindowRepeats(order), [])
})

test('la regla de la ventana caza una repetición plantada, también a través de la costura', () => {
  const order = STATIONS.map((s) => STATION_ART[s.id].silhouette as string)
  const inside = [...order]
  inside[6] = inside[5] // Kanazawa dressed as Kōyasan
  assert.deepEqual(silhouetteWindowRepeats(inside), [4, 5, 6])
  const seam = [...order]
  seam[46] = seam[0]
  assert.deepEqual(silhouetteWindowRepeats(seam), [45, 46])
  const twoApart = [...order]
  twoApart[1] = twoApart[46]
  assert.deepEqual(silhouetteWindowRepeats(twoApart), [46])
})

// ——— Discovery and plan ———

test('un fichero por familia, con el nombre de su familia', () => {
  assert.ok(familyFiles.length >= 1)
  for (const [i, file] of familyFiles.entries()) assert.equal(file, `${modules[i].family}.ts`)
})

test('el plan solo admite estaciones de kit de la propia familia, y una familia una vez', () => {
  const r: StationKitRecipe = { lod0: () => {}, lod1: () => {} }
  assert.throws(() => planStationKit([{ family: 'terminal', recipes: { nara: r } }]), /familia/)
  assert.throws(() => planStationKit([{ family: 'market', recipes: { nishiki: r } }]), /autoral/)
  assert.throws(() => planStationKit([{ family: 'terminal', recipes: {} }, { family: 'terminal', recipes: {} }]), /dos veces/)
  assert.throws(() => planStationKit([{ family: 'terminal', recipes: { atlantis: r } }]), /no existe/)
  // Without any module there is nothing to build and nothing to retire.
  assert.ok(planStationKit([]).every((e) => e === null))
})

test('sin receta, las fijaciones conservadas quedan en su sitio de 0.2.3', () => {
  const entry = tokyoEntry({ lod0: () => {}, lod1: () => {} })
  assert.deepEqual(entry.anchors, LEGACY_FIXTURES)
  assert.deepEqual([...LEGACY_FIXTURES.lamps.map((l) => l[2])], [-28, -14, 0, 14, 28])
})

test('16 pools retirables y los 8 de cableado vivo, que nunca se retiran', () => {
  assert.equal(RETIRED_LEGACY_POOLS.length, 16)
  assert.deepEqual([...KEPT_LEGACY_POOLS].sort(), [
    'platform-hanging-signs',
    'platform-lamp-bodies',
    'platform-lanterns',
    'platform-led-strips',
    'platform-safety-strip',
    'platform-slab',
    'platform-tactile-strip',
    'platform-vending',
  ])
  assert.equal(new Set([...RETIRED_LEGACY_POOLS, ...KEPT_LEGACY_POOLS]).size, 24)
})

test('Tokyo es la primera: la familia terminal la trae', () => {
  assert.ok(plan[0], 'Tokyo debe tener carcasa del kit')
  assert.equal(plan[0]!.site.art.family, 'terminal')
})

// ——— Every recipe that exists, at its real station ———

for (const entry of entries) {
  for (const boardingMarks of [true, false]) {
    test(`${entry.site.id} (${entry.kind}${boardingMarks ? '' : ', ?boarding=off'}): cumple el contrato entero, capa común incluida`, () => {
      const params = paramsFor(entry)
      const rec = recordStation(entry.recipe, params, { kind: entry.kind, boardingMarks })
      assert.deepEqual(checkStationKitStation(rec, params), [])
    })
  }

  test(`${entry.site.id}: determinista — la misma semilla da las mismas piezas`, () => {
    const a = recordStation(entry.recipe, paramsFor(entry), { kind: entry.kind })
    const b = recordStation(entry.recipe, paramsFor(entry), { kind: entry.kind })
    assert.deepEqual(a, b)
  })
}

// ——— The rules bite ———

const rec = () => new KitRecorder()

test('gálibo: nada a |x| < 2,2 por debajo de 7,2; por encima sí', () => {
  const b = rec()
  b.box([2.4, 6, 0], [0.6, 0.2, 10], 0) // reaches x = 2.1
  b.box([0, GALIBO.height + 0.3, 0], [8, 0.2, 1], 0) // a portal beam above the envelope
  b.box([3, 5, 0], [1, 1, 1], 0) // clear
  const v = checkGalibo(b.pieces)
  assert.equal(v.length, 1)
  assert.match(v[0], /gálibo/)
  // A piece that straddles the track with its vertices outside still fails.
  const c = rec()
  c.box([0, 5, 0], [6, 0.2, 1], 0)
  assert.equal(checkGalibo(c.pieces).length, 1)
})

test('voladizo: ≤ 4,5 desde la fila de pilares, y ninguna cubierta sin pilares', () => {
  const ok = rec()
  ok.box([8.4, 3.8, 0], [0.3, 5.2, 0.3], 0, { role: 'column' })
  ok.box([6.2, 6.8, 0], [4.4, 0.1, 10], 0, { role: 'roof' })
  assert.deepEqual(checkOverhang(ok.pieces), [])
  const far = rec()
  far.box([13.4, 3.8, 0], [0.3, 5.2, 0.3], 0, { role: 'column' })
  far.box([7.2, 6.8, 0], [12.4, 0.1, 10], 0, { role: 'roof' }) // the 0.2.3 canopy: 12.4 from its columns
  assert.match(checkOverhang(far.pieces)[0], new RegExp(`máx. ${MAX_OVERHANG}`))
  const floating = rec()
  floating.box([6, 6.8, 0], [4, 0.1, 10], 0, { role: 'roof' })
  assert.match(checkOverhang(floating.pieces)[0], /sin|no tiene pilares/)
})

test('colas de puerta y jefe de estación despejados', () => {
  const b = rec()
  b.box([5.5, 2, 4.6], [0.3, 1.6, 0.3], 0)
  b.box([4.7, 2, 29.5], [0.2, 1.6, 0.2], 0)
  b.box([5.5, 2, 9.5], [0.3, 1.6, 0.3], 0) // between doors: fine
  assert.equal(checkDoorLanes(b.pieces).length, 2)
})

test('CCTV: el montaje, la línea a cada cola y lo que tapa la carcasa', () => {
  const [ex, ey, ez] = CCTV_EYE
  const mount = rec()
  mount.box([ex, ey, ez + 0.3], [0.3, 0.3, 0.3], 0)
  assert.match(checkCctv(mount.pieces)[0], /montaje/)
  const post = rec()
  // A post standing on the sight line to the door at z = 4.6.
  const t = 0.55
  const tx = ex + (5.5 - ex) * t
  const tz = ez + (4.6 - ez) * t
  post.box([tx, 2.5, tz], [0.4, 4, 0.4], 0, { rest: 'slab' })
  assert.ok(checkCctv(post.pieces).some((v) => /4.6/.test(v)))
  const wall = rec()
  wall.box([9, 3.5, -16], [8, 4.6, 0.3], 0, { rest: 'slab' }) // a kiosk wall six units in front of the lens
  assert.ok(cctvOccludedShare(wall.pieces) > 0.12)
  assert.ok(checkCctv(wall.pieces).some((v) => /tapa el/.test(v)))
  // Glass does not count against the view, and the empty platform is clear.
  const glass = rec()
  glass.box([9, 3.5, -16], [8, 4.6, 0.3], 0, { glass: true })
  assert.equal(cctvOccludedShare(glass.pieces), 0)
})

test('apoyos: lo que baja del andén pregunta al suelo, y lo que dice apoyarse se apoya', () => {
  const ground = (x: number) => (x < 24 ? -0.48 : -0.48 - (x - 24) * 0.01)
  const floating = rec()
  floating.box([18, 2.0, 0], [4, 4, 4], 0, { rest: 'ground' }) // foot at 0.0, ground at −0.48
  assert.match(checkSupports(floating.pieces, ground)[0], /flota/)
  const undeclared = rec()
  undeclared.box([18, 1.4, 0], [4, 4, 4], 0)
  assert.match(checkSupports(undeclared.pieces, ground)[0], /sin preguntar al suelo/)
  const low = rec()
  low.box([18, 1.1, 0], [1, 0.4, 1], 0) // beside the platform, foot at 0.9, nothing under it
  assert.match(checkSupports(low.pieces, ground)[0], /fuera del andén/)
  const slab = rec()
  slab.box([16, 1.8, 0], [0.2, 1.2, 0.2], 0, { rest: 'slab' }) // "on the slab" but past its edge
  assert.match(checkSupports(slab.pieces, ground)[0], /se sale de la losa/)
  const good = rec()
  good.box([18, -0.6 + 2, 0], [4, 4, 4], 0, { rest: 'ground' })
  good.box([9, 1.2 + 0.6, 0], [0.2, 1.2, 0.2], 0, { rest: 'slab' })
  assert.deepEqual(checkSupports(good.pieces, ground), [])
})

test('fijaciones: lámparas, tablillas, tira LED y rótulo cuelgan del kit; la expendedora conserva su sitio', () => {
  const p = flatParams()
  const none = checkFixtures([], p)
  assert.equal(none.filter((v) => /lámpara/.test(v)).length, 5)
  assert.equal(none.filter((v) => /のりば/.test(v)).length, 2)
  assert.ok(none.some((v) => /tira LED/.test(v)))
  assert.ok(none.some((v) => /marco/.test(v)))
  const vend = rec()
  vend.box([p.vending.x, p.vending.y, p.vending.z], [0.4, 0.4, 0.4], 0)
  assert.ok(checkFixtures(vend.pieces, p).some((v) => /expendedora/.test(v)))
  // A quiet station hangs lanterns instead of the LED strip.
  const quiet = { ...p, tier: 'quiet' as const }
  const q = checkFixtures([], quiet)
  assert.ok(q.some((v) => /farol/.test(v)))
  assert.ok(!q.some((v) => /tira LED/.test(v)))
})

test('presupuesto: LOD0 ≤ 2 draws y 2.800 tri; LOD1 1 draw, sin vidrio, ≤ 200 tri', () => {
  const boxes = (n: number, glass = false) => {
    const b = rec()
    for (let i = 0; i < n; i++) b.box([10, 3, i], [1, 1, 1], 0, { glass })
    return b.pieces
  }
  const max0 = Math.floor(STATIONKIT_BUDGET.lod0Triangles / 12)
  const max1 = Math.floor(STATIONKIT_BUDGET.lod1Triangles / 12)
  assert.deepEqual(checkBudget({ lod0: [...boxes(max0 - 1), ...boxes(1, true)], lod1: boxes(max1) }), [])
  assert.equal(checkBudget({ lod0: [...boxes(max0), ...boxes(1, true)], lod1: boxes(max1) }).length, 1)
  assert.equal(checkBudget({ lod0: boxes(10), lod1: boxes(max1 + 1) }).length, 1)
  assert.equal(checkBudget({ lod0: boxes(10), lod1: [...boxes(2), ...boxes(1, true)] }).length, 2)
})

test('cono: los triángulos que cuenta el contrato son los que three construye', () => {
  // The budget is only honest if the table matches the geometry StationKit
  // actually fuses (StationKit.unitCone builds exactly these).
  const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3
  assert.equal(tris(new THREE.BoxGeometry(1, 1, 1)), PRIMITIVE_TRIANGLES.box)
  assert.equal(tris(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)), PRIMITIVE_TRIANGLES.cylinder8)
  assert.equal(tris(new THREE.ConeGeometry(0.5, 1, 6)), PRIMITIVE_TRIANGLES.cone6)
  assert.equal(tris(new THREE.ConeGeometry(0.5, 1, 8)), PRIMITIVE_TRIANGLES.cone8)
  assert.equal(tris(new THREE.CylinderGeometry(0.2, 0.5, 1, 6)), PRIMITIVE_TRIANGLES.frustum6)
  assert.equal(tris(new THREE.CylinderGeometry(0.2, 0.5, 1, 8)), PRIMITIVE_TRIANGLES.frustum8)

  const b = rec()
  b.cone([10, 3, 0], [2, 4, 2], 0x335533, { snow: true, glow: false, rest: 'ground', rot: [0, 0.3, 0] })
  b.cone([10, 3, 4], [2, 4, 2], 0x335533, { sides: 6, top: 0.43 })
  b.cone([10, 3, 8], [2, 4, 2], 0x335533, { top: 7 })
  const [pointed, frustum, clamped] = b.pieces
  assert.equal(pointed.shape, 'cone')
  assert.equal(pointed.top, 0)
  assert.equal(pointed.snow, true)
  assert.equal(pointed.rest, 'ground')
  assert.deepEqual(pointed.rot, [0, 0.3, 0])
  assert.equal(frustum.top, 0.4, 'top se ajusta a décimas: una geometría por valor')
  assert.equal(clamped.top, 0.9, 'top nunca llega a 1 (eso es un cilindro)')
  assert.equal(coneTop(undefined), 0)
  assert.equal(lodCost(b.pieces).triangles, PRIMITIVE_TRIANGLES.cone8 + PRIMITIVE_TRIANGLES.frustum6 + PRIMITIVE_TRIANGLES.frustum8)
  // A cone occupies its cylinder's box: the clearance checks treat it like one.
  b.cone([1, 4, 0], [1, 2, 1], 0)
  assert.equal(checkGalibo(b.pieces.slice(3)).length, 1)
})

test('LOD0 siempre a ≤ 300 u, nunca a la vez que el anuncio de 260, y más lejos en pantallas grandes', () => {
  const phone = focalPixelsFromFov(STATIONKIT_LOD.refFovDeg, STATIONKIT_LOD.refViewportPx)
  const cctv = focalPixelsFromFov(95, 400) // the wide lens on a small screen: smallest focal we ship
  const desktop = focalPixelsFromFov(68, 1600)
  // Approaching from far away: where does LOD0 come on?
  const onAt = (focal: number) => {
    let was = false
    for (let d = 2000; d >= 0; d -= 1) {
      if (stationKitLod0(was, d, focal)) return d
      was = false
    }
    return -1
  }
  assert.equal(onAt(phone), STATIONKIT_LOD.lod0MinDistance)
  assert.equal(onAt(cctv), STATIONKIT_LOD.lod0MinDistance)
  assert.ok(onAt(desktop) > 600)
  for (const f of [phone, cctv, desktop]) {
    assert.ok(stationKitLod0(false, 260, f))
    assert.ok(stationKitLod0(true, 260, f))
  }
  // The band: once on, it stays on a little past where it came on, so a
  // train idling on the threshold does not swap shells every frame.
  assert.ok(stationKitLod0(true, 320, phone))
  assert.ok(!stationKitLod0(false, 320, phone))
  assert.ok(!stationKitLod0(true, 400, phone))
  assert.ok(LOD0_ON_PX > 1)
})

test('enforce: en desarrollo lanza, en producción registra y sigue', () => {
  const report = (patch: Partial<StationKitReport['stations'][number]> = {}): StationKitReport => ({
    families: ['terminal'],
    stations: [
      {
        id: 'tokyo',
        family: 'terminal',
        subvariant: 1,
        kind: 'shell',
        commonTriangles: 0,
        lod0Draws: 2,
        lod0Triangles: 2800,
        lod1Draws: 1,
        lod1Triangles: 200,
        textures: 0,
        lights: 0,
        violations: [],
        ...patch,
      },
    ],
    retired: {},
    meshes: 3,
    triangles: 3000,
  })
  assert.doesNotThrow(() => assertStationKitReport(report()))
  for (const patch of [{ lod0Draws: 3 }, { lod0Triangles: 3101 }, { commonTriangles: 301 }, { lod1Draws: 2 }, { lod1Triangles: 201 }, { textures: 1 }, { lights: 1 }, { violations: ['x'] }]) {
    assert.throws(() => assertStationKitReport(report(patch)))
  }
  const messages: string[] = []
  assert.equal(enforceStationKit(report({ lights: 1 }), false, (m) => messages.push(m)), false)
  assert.equal(messages.length, 1)
  assert.throws(() => enforceStationKit(report({ lights: 1 }), true, () => {}))
})

test('las semillas: una por estación de kit, y añadir una receta no resiembra a las vecinas', () => {
  const rngs = stationKitRngs()
  const kitStations = STATIONS.filter((s) => STATION_ART[s.id].shell === 'kit').length
  assert.equal(rngs.size, kitStations)
  // The draw a station gets does not depend on which recipes exist.
  const a = stationKitRngs().get(17)!()
  const b = stationKitRngs(['terminal']).get(17)!()
  assert.equal(a, b)
})

// ——— Substrate under the three authored shells ———

test('sustrato: exactamente las tres estaciones autorales, y nunca en una de kit', () => {
  const authored = STATIONS.filter((s) => STATION_ART[s.id].shell === 'authored').map((s) => s.id).sort()
  assert.deepEqual(Object.keys(STATION_KIT_SUBSTRATES).sort(), authored)
  const p = planStationKit([], STATION_KIT_SUBSTRATES)
  assert.deepEqual(
    p.filter((e) => e).map((e) => [e!.site.id, e!.kind]),
    [['susukino', 'substrate'], ['nishiki', 'substrate'], ['nara', 'substrate']],
  )
  assert.throws(() => planStationKit([], { tokyo: { lod0: () => {} } }), /autoral/)
  assert.throws(() => planStationKit([], { atlantis: { lod0: () => {} } }), /no existe/)
})

test('sustrato: nunca una segunda cubierta, ni pilares, ni LOD1', () => {
  const roofed = rec()
  roofed.box([8, 6.5, 0], [10, 0.2, 60], 0) // a sheet over the platform: what the legacy canopy was
  assert.match(checkSubstrate(roofed.pieces)[0], /segunda cubierta/)
  const role = rec()
  role.box([8, 3, 0], [0.3, 4, 0.3], 0, { role: 'column', rest: 'slab' })
  assert.match(checkSubstrate(role.pieces)[0], /ArtPass/)
  const furniture = rec()
  furniture.box([8, 5.9, 0], [0.5, 0.12, 0.5], 0) // a lamp housing: overhead but small
  furniture.box([10, 1.6, 0], [0.6, 0.06, 2.3], 0) // a bench seat: broad but low
  assert.deepEqual(checkSubstrate(furniture.pieces), [])
  const withLod1 = rec()
  withLod1.box([10, 3, 0], [1, 1, 1], 0)
  assert.ok(checkBudget({ kind: 'substrate', lod0: [], lod1: withLod1.pieces }).some((v) => /sustrato no tiene LOD1/.test(v)))
  assert.deepEqual(checkBudget({ kind: 'substrate', lod0: [], lod1: [] }), [])
})

test('sustrato: lámparas, faroles y tira LED solo se mueven donde la ArtPass lo exige', () => {
  const p = planStationKit([], STATION_KIT_SUBSTRATES)
  const at = (id: string) => p[STATIONS.findIndex((s) => s.id === id)]!.anchors
  // Kept fixture POSITIONS are fingerprinted (live pools): only these change.
  assert.deepEqual(at('susukino').lamps, LEGACY_FIXTURES.lamps)
  assert.notDeepEqual(at('susukino').ledStrip, LEGACY_FIXTURES.ledStrip)
  assert.ok(at('susukino').ledStrip[0] >= GALIBO.halfWidth, 'la tira LED deja de colgar sobre el tren')
  for (const id of ['nishiki', 'nara']) {
    assert.deepEqual(at(id).lamps.map((l) => [l[0], l[2]]), LEGACY_FIXTURES.lamps.map((l) => [l[0], l[2]]), `${id}: solo baja la altura`)
    assert.ok(at(id).lamps.every((l) => l[1] < LEGACY_FIXTURES.lamps[0][1]))
    assert.deepEqual(at(id).lanterns.map((l) => Math.abs(l[2])), [26.6, 26.6])
  }
  for (const id of ['susukino', 'nishiki', 'nara']) assert.deepEqual(at(id).hangingSigns, LEGACY_FIXTURES.hangingSigns)
})

// ——— Retiring the sixteen pools ———

test('pools retirados: hoy cuentan lo legacy menos las estaciones con carcasa o sustrato', () => {
  const none = legacyPoolCounts(planStationKit([]))
  const quiet = STATIONS.filter((s) => s.theme.tier === 'quiet').length
  assert.equal(none['platform-roof'], STATIONS.length)
  assert.equal(none['platform-columns'], STATIONS.length * 5)
  assert.equal(none['platform-ridges'], quiet)
  assert.equal(none['platform-lantern-posts'], quiet * 2)
  assert.equal(none['platform-windbreaks'], (STATIONS.length - quiet) * 2)
  // Whatever this build ships — counted from the plan itself, so the test
  // holds with one family landed or with all six (when every pool is zero).
  const today = legacyPoolCounts(plan)
  const planned = STATIONS.filter((_, i) => plan[i])
  const plannedQuiet = planned.filter((s) => s.theme.tier === 'quiet').length
  assert.equal(planned.length, entries.length)
  assert.equal(today['platform-roof'], STATIONS.length - planned.length)
  assert.equal(today['platform-ridges'], quiet - plannedQuiet)
  assert.equal(today['platform-windbreaks'], (STATIONS.length - quiet - (planned.length - plannedQuiet)) * 2)
  assert.deepEqual(Object.keys(LEGACY_POOL_LAYOUT).sort(), [...RETIRED_LEGACY_POOLS].sort())
})

test('pools retirados: con las 44 recetas y los 3 sustratos no queda NINGUNO (ni con cero instancias)', () => {
  // Every family file the other trains will write, planted as stubs: the
  // plan must then leave no station on the legacy platform.
  const stub: StationKitRecipe = { lod0: () => {}, lod1: () => {} }
  const stubModules: StationKitFamilyModule[] = (['terminal', 'market', 'urban', 'green', 'bay', 'youth'] as const).map((family) => ({
    family,
    recipes: Object.fromEntries(
      STATIONS.filter((s) => STATION_ART[s.id].family === family && STATION_ART[s.id].shell === 'kit').map((s) => [s.id, stub]),
    ),
  }))
  const full = planStationKit(stubModules, STATION_KIT_SUBSTRATES)
  assert.equal(full.filter((e) => e).length, STATIONS.length)
  const counts = legacyPoolCounts(full)
  for (const name of RETIRED_LEGACY_POOLS) assert.equal(counts[name], 0, `${name} debe desaparecer`)
  // And the converse: one station short and its pools come back, sized for it alone.
  const missing = full.map((e, i) => (STATIONS[i].id === 'kobe' ? null : e))
  const one = legacyPoolCounts(missing)
  assert.equal(one['platform-roof'], 1)
  assert.equal(one['platform-columns'], 5)
  assert.equal(one['platform-windbreaks'], 2) // Kobe is bay: mid tier
  assert.equal(one['platform-ridges'], 0)
})

// ——— The common railway layer ———

const commonOf = (boardingMarks = true, fenceArrival = true, fenceDeparture = true) => {
  const b = rec()
  addSlabReading(b, flatParams(), { boardingMarks, fenceArrival, fenceDeparture })
  return b.pieces
}

test('capa común: línea de borde blanca, 6 marcas en DOOR_ZS, valla en cada extremo y rótulo del maquinista', () => {
  const pieces = commonOf()
  const tri = lodCost(pieces).triangles
  assert.ok(tri <= STATIONKIT_BUDGET.commonTriangles, `${tri} triángulos`)
  assert.equal(lodCost(pieces).draws, 1)
  // The edge line runs the platform on the coping.
  const edge = pieces.filter((p) => p.color === RAIL_LAYER.edge.color)
  assert.equal(edge.length, 1)
  assert.ok(edge[0].size[2] > PLATFORM_GEOM.len - 1)
  // Two lines bracketing each door, all paint, all on the queue's span.
  const marks = pieces.filter((p) => p.color === RAIL_LAYER.marks.color)
  assert.equal(marks.length, 2 * CONTRACT_DOOR_ZS.length)
  for (const z of CONTRACT_DOOR_ZS) {
    const pair = marks.filter((m) => Math.abs(m.center[2] - z) < 1.5)
    assert.equal(pair.length, 2, `puerta z = ${z}`)
    assert.ok(Math.abs(pair[0].center[2] + pair[1].center[2] - 2 * z) < 1e-9, 'centradas en la puerta')
  }
  assert.ok(marks.every((m) => isPaint(m)) && edge.every((e) => isPaint(e)))
  // A fence at each end.
  const fence = pieces.filter((p) => p.color === RAIL_LAYER.fence.color && Math.abs(p.center[2]) > PLATFORM_GEOM.len / 2 - 0.5)
  assert.ok(fence.some((f) => f.center[2] < 0) && fence.some((f) => f.center[2] > 0))
  // Nothing of it in the gálibo, the lanes, the CCTV, the ground rules; the board is framed and seen.
  const p = flatParams()
  assert.deepEqual(
    [...checkGalibo(pieces), ...checkDoorLanes(pieces), ...checkCctv(pieces), ...checkSupports(pieces, p.ground), ...checkDriverBoard(pieces)],
    [],
  )
})

test('capa común: ?boarding=off quita las marcas y nada más', () => {
  const on = commonOf(true)
  const off = commonOf(false)
  assert.equal(on.length - off.length, 2 * CONTRACT_DOOR_ZS.length)
  assert.ok(!off.some((p) => p.color === RAIL_LAYER.marks.color))
  assert.equal(parseGfxFlags('', true).boardingMarks, true)
  assert.equal(parseGfxFlags('?boarding=off', false).boardingMarks, false)
})

test('capa común: la pintura no es un obstáculo, pero 4 cm ya lo son', () => {
  const top = PLATFORM_GEOM.top
  const paint = rec()
  paint.box([5.5, top + 0.006, 4.6], [2, 0.012, 0.12], 0, { rest: 'slab' })
  assert.deepEqual(checkDoorLanes(paint.pieces), [])
  assert.equal(cctvOccludedShare(paint.pieces), 0)
  const kerb = rec()
  kerb.box([5.5, top + 0.02, 4.6], [2, 0.04, 0.12], 0, { rest: 'slab' })
  assert.ok(kerb.pieces[0].size[1] > PAINT_MAX)
  assert.equal(checkDoorLanes(kerb.pieces).length, 1)
})

test('capa común: no duplica la valla de una viñeta que ya cierra el andén', () => {
  const railing = rec()
  const endZ = PLATFORM_GEOM.len / 2 - 0.15
  for (const y of [1.75, 2.3]) railing.box([8.95, y, endZ], [9.7, 0.06, 0.05], 0)
  assert.ok(endFenceOwned(railing.pieces, 1))
  assert.ok(!endFenceOwned(railing.pieces, -1))
  // A short stub across a third of the end does not close it.
  const stubRail = rec()
  stubRail.box([5, 1.75, endZ], [3, 0.06, 0.05], 0)
  assert.ok(!endFenceOwned(stubRail.pieces, 1))
  // A rail at foot height (steps, a kerb) is not a fence.
  const low = rec()
  low.box([8.95, 1.3, endZ], [9.7, 0.1, 0.5], 0)
  assert.ok(!endFenceOwned(low.pieces, 1))
  // Recorded through recordStation, the core then lays only the other end's fence.
  const recipe: StationKitRecipe = { lod0: (b) => { for (const y of [1.75, 2.3]) b.box([8.95, y, endZ], [9.7, 0.06, 0.05], 0) }, lod1: () => {} }
  const r = recordStation(recipe, flatParams())
  const coreFence = r.common.filter((p) => p.color === RAIL_LAYER.fence.color && Math.abs(Math.abs(p.center[2]) - endZ) < 0.1)
  assert.ok(coreFence.length > 0 && coreFence.every((p) => p.center[2] < 0))
  // …and `ownsEndFence` says the same without any geometry.
  const declared = recordStation({ lod0: () => {}, lod1: () => {}, ownsEndFence: { arrival: true } }, flatParams())
  assert.ok(declared.common.filter((p) => p.color === RAIL_LAYER.fence.color && Math.abs(Math.abs(p.center[2]) - endZ) < 0.1).every((p) => p.center[2] > 0))
})

test('capa común: el presupuesto de la capa es aparte y no admite vidrio', () => {
  const own = rec()
  own.box([10, 3, 0], [1, 1, 1], 0)
  const lod1 = rec()
  lod1.box([10, 3, 0], [1, 1, 1], 0)
  const heavy = rec()
  for (let i = 0; i <= STATIONKIT_BUDGET.commonTriangles / 12; i++) heavy.box([10, 1.21, i], [1, 0.01, 0.1], 0)
  const tooMuch = checkBudget({ lod0: [...own.pieces, ...heavy.pieces], lod1: lod1.pieces, own: own.pieces, common: heavy.pieces })
  assert.ok(tooMuch.some((v) => /capa ferroviaria común/.test(v)))
  const glassy = rec()
  glassy.box([10, 3, 0], [1, 1, 1], 0, { glass: true })
  assert.ok(checkBudget({ lod0: [...own.pieces, ...glassy.pieces], lod1: lod1.pieces, own: own.pieces, common: glassy.pieces }).some((v) => /vidrio/.test(v)))
  // A family at its full 2,800 keeps it: the common layer does not eat into it.
  const full = rec()
  for (let i = 0; i < Math.floor(STATIONKIT_BUDGET.lod0Triangles / 12); i++) full.box([10, 3, i], [1, 1, 1], 0)
  const common = commonOf()
  assert.deepEqual(checkBudget({ lod0: [...full.pieces, ...common], lod1: lod1.pieces, own: full.pieces, common }), [])
})

test('rótulo del maquinista: dentro del parabrisas desde la parada, enmarcado y sin nada delante', () => {
  for (const x of STOPPED_EYE.xs) for (const pt of driverBoardPoints()) assert.ok(inWindscreen(pt, x), `(${pt}) desde x = ${x}`)
  // The 0.2.3 board (z = +10) is behind the stopped driver: that is why this one exists.
  assert.ok(!inWindscreen([4.2, 4.15, 10], 0))
  // Outside the gálibo, on the slab, ahead of the queues and the station master.
  assert.ok(DRIVER_BOARD.x - DRIVER_BOARD.width / 2 >= GALIBO.halfWidth)
  // …and on the platform, never over the gap: a real 駅名標 does not overhang the edge.
  assert.ok(DRIVER_BOARD.x - DRIVER_BOARD.width / 2 >= PLATFORM_GEOM.inner)
  assert.ok(DRIVER_BOARD.z > 29.5 + 0.5 && DRIVER_BOARD.z < PLATFORM_GEOM.len / 2)
  // Planted faults: no frame; a post between the eye and the board.
  const bare = commonOf().filter((p) => p.color !== 0x3a3f45)
  assert.ok(checkDriverBoard(bare).some((v) => /marco/.test(v)))
  const blocked = rec()
  blocked.box([2.8, 2.7, 33], [0.6, 3, 0.3], 0, { rest: 'slab' }) // a column 1.5 u in front of the board
  assert.ok(checkDriverBoard([...commonOf(), ...blocked.pieces]).some((v) => /lo tapa/.test(v)))
})

test('report: un sustrato informa 0 draws de LOD1 y la capa común se presupuesta aparte', () => {
  const base = {
    id: 'nara',
    family: 'green',
    subvariant: 0,
    kind: 'substrate' as const,
    lod0Draws: 1,
    lod0Triangles: 900,
    commonTriangles: 300,
    lod1Draws: 0,
    lod1Triangles: 0,
    textures: 0,
    lights: 0,
    violations: [],
  }
  const report = (patch = {}): StationKitReport => ({ families: [], stations: [{ ...base, ...patch }], retired: {}, meshes: 1, triangles: 900 })
  assert.doesNotThrow(() => assertStationKitReport(report()))
  assert.throws(() => assertStationKitReport(report({ lod1Draws: 1 })))
  assert.throws(() => assertStationKitReport(report({ commonTriangles: 301 })))
  assert.throws(() => assertStationKitReport(report({ kind: 'shell' })), /LOD1/)
  assert.doesNotThrow(() => assertStationKitReport(report({ kind: 'shell', lod1Draws: 1, lod0Triangles: 3100 })))
  assert.throws(() => assertStationKitReport(report({ kind: 'shell', lod1Draws: 1, lod0Triangles: 3101 })))
})
