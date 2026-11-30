import test from 'node:test'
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
  LEGACY_FIXTURES,
  RETIRED_LEGACY_POOLS,
  KEPT_LEGACY_POOLS,
  makeStationKitParams,
  planStationKit,
  stationKitRngs,
  type StationKitFamilyModule,
  type StationKitPlanEntry,
  type StationKitRecipe,
} from '../src/game/stationKitRecipe.ts'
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
  checkBudget,
  checkCctv,
  checkDoorLanes,
  checkFixtures,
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
const plan = planStationKit(modules)
const entries = plan.filter((e): e is StationKitPlanEntry => e !== null)

function paramsFor(entry: StationKitPlanEntry) {
  const station = STATIONS[entry.index]
  const side = station.doorSide === 'left' ? 1 : -1
  const railY = track.pointAt(track.markerFor(entry.index).tFraction).y
  const rng = stationKitRngs().get(entry.index)!
  return makeStationKitParams(entry, (x) => groundHeightAt(railY, side * x) - railY, rng, CONTRACT_DOOR_ZS)
}

/** A fixed, flat-crown site to plant faults in: Tokyo's own params, with the recipe swapped. */
const tokyoEntry = (recipe: StationKitRecipe): StationKitPlanEntry => {
  const real = planStationKit([{ family: 'terminal', recipes: { tokyo: recipe } }])[0]!
  return real
}
const flatParams = () => makeStationKitParams(tokyoEntry({ lod0: () => {}, lod1: () => {} }), () => -0.48, () => 0.5, CONTRACT_DOOR_ZS)

// ——— The table ———

test('las 30 estaciones tienen arte, y la familia sale del distrito', () => {
  for (const [i, s] of STATIONS.entries()) {
    const art = stationArtAt(i)
    assert.equal(FAMILY_DISTRICT[art.family], s.theme.district, `${s.id}: familia ${art.family} en distrito ${s.theme.district}`)
    if (art.shell === 'kit') assert.equal(art.silhouette, FAMILY_SILHOUETTES[art.family][art.subvariant - 1], s.id)
  }
  assert.equal(Object.keys(STATION_ART).length, STATIONS.length)
  const authored = STATIONS.filter((s) => STATION_ART[s.id].shell === 'authored').map((s) => s.id)
  assert.deepEqual(authored, ['susukino', 'nishiki', 'nara'])
})

test('terminal: 9 estaciones y 3 subvariantes; market: 6 de kit y 3 subvariantes', () => {
  const kitOf = (family: string) => STATIONS.filter((s) => STATION_ART[s.id].family === family && STATION_ART[s.id].shell === 'kit')
  assert.equal(kitOf('terminal').length, 9)
  assert.equal(new Set(kitOf('terminal').map((s) => STATION_ART[s.id].subvariant)).size, 3)
  assert.equal(kitOf('market').length, 6)
  assert.equal(new Set(kitOf('market').map((s) => STATION_ART[s.id].subvariant)).size, 3)
  assert.equal(STATION_ART.tokyo.family, 'terminal')
  assert.equal(STATION_ART.tokyo.subvariant, 1)
})

test('ninguna ventana de 3 paradas seguidas repite silueta, costura 29 → 0 incluida', () => {
  const order = STATIONS.map((s) => STATION_ART[s.id].silhouette)
  assert.deepEqual(silhouetteWindowRepeats(order), [])
})

test('la regla de la ventana caza una repetición plantada, también a través de la costura', () => {
  const order = STATIONS.map((s) => STATION_ART[s.id].silhouette as string)
  const inside = [...order]
  inside[6] = inside[5] // Kanazawa dressed as Kōyasan
  assert.deepEqual(silhouetteWindowRepeats(inside), [4, 5, 6])
  const seam = [...order]
  seam[29] = seam[0] // Ginza dressed as Tokyo
  assert.deepEqual(silhouetteWindowRepeats(seam), [28, 29])
  const twoApart = [...order]
  twoApart[1] = twoApart[29] // Yokohama like Ginza: two apart, same window (29, 0, 1)
  assert.deepEqual(silhouetteWindowRepeats(twoApart), [29])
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
  test(`${entry.site.id}: la carcasa cumple el contrato entero`, () => {
    const params = paramsFor(entry)
    const rec = recordStation(entry.recipe, params)
    assert.deepEqual(checkStationKitStation(rec, params), [])
  })

  test(`${entry.site.id}: determinista — la misma semilla da las mismas piezas`, () => {
    const a = recordStation(entry.recipe, paramsFor(entry))
    const b = recordStation(entry.recipe, paramsFor(entry))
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
  for (const patch of [{ lod0Draws: 3 }, { lod0Triangles: 2801 }, { lod1Draws: 2 }, { lod1Triangles: 201 }, { textures: 1 }, { lights: 1 }, { violations: ['x'] }]) {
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
