import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { mulberry32, worldStream } from '../src/game/Rng.ts'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief } from '../src/game/Track.ts'
import { FABRIC, FABRIC_COAST, fabricCrossingT, fabricLots, type FabricWorld } from '../src/game/cityFabricLayout.ts'
import { STATIONS } from '../src/data/stations.ts'
import { platformStops, utilityPoles } from '../src/game/poleLayout.ts'
import { planStationKit, STOPPED_EYE, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'
import {
  ACCENT_MAX_SHARE,
  DEPARTURE,
  ARCHETYPES,
  FACADE_FAMILIES,
  FAMILY_MASKS,
  FAMILY_MIN_STOREYS,
  FAMILY_NEAR_LAT,
  FAMILY_SALT,
  FAMILY_TOKYO_RADIUS,
  NAGOYA_TOWER_SEED,
  familyMaskAt,
  familyTrackPolyline,
  lineDistance,
  type FamilySite,
  FAMILY_SEED_KEY,
  FAMILY_TALL_STOREYS,
  FAMILY_TALL_VALUE,
  districtPalette,
  facadeHashJs,
  familyAt,
  familyGlsl,
  familyOfSeed,
  kanbanNightMultiplier,
  takesFamily,
  FACADE_PALETTES,
  FLOOR_H,
  LANDMARK_PALETTES,
  LEGACY_EMISSIVE,
  LEGACY_WINDOW_FRACTION,
  MIN_BUILDING_H,
  SKYLINE_PALETTE,
  TOKYO_FLOOR_H,
  accentShare,
  baysFor,
  storeysFor,
  windowFraction,
  windowRadiance,
  windowsOn,
} from '../src/game/facadeLayout.ts'

/** Every height the city, the belt and the Nagoya towers deal: 8 u (quiet) to 175 u (skyline), in quarter steps. */
const DEALT_HEIGHTS = Array.from({ length: (175 - 8) * 4 + 1 }, (_, i) => 8 + i / 4)

// ————————————————————————————————————————————————————————————————
// The metric facade (WP-23) promises numbers the release plan can check
// (acta §2.2, lectura 1): storeys you can count and that are the right
// size, an accent that stays an accent, and the 0.2.3 night energy. The
// shader writes every constant here into its GLSL as a literal, so these
// tests hold the picture, not a copy of it.
// ————————————————————————————————————————————————————————————————

test('una torre de 130 u enseña 36-40 plantas y un bloque de 14 u, 4', () => {
  const tower = storeysFor(130)
  assert.ok(tower >= 36 && tower <= 40, `130 u → ${tower} plantas`)
  assert.equal(storeysFor(14), 4)
  // 0.2.3 drew twenty rows on any box: the rule must not be height-blind.
  assert.notEqual(storeysFor(130), storeysFor(14))
})

test('el techo del tren mide 1,2-1,35 plantas', () => {
  // ROOF_Y in TrainConsist.ts is 4.35 above the railhead datum.
  const ratio = 4.35 / FLOOR_H
  assert.ok(ratio >= 1.2 && ratio <= 1.35, `ratio ${ratio}`)
})

test('las plantas son iguales y la última acaba en la cornisa, a cualquier altura que reparta la ciudad', () => {
  for (const h of DEALT_HEIGHTS) {
    const n = storeysFor(h)
    const storey = h / n
    // Within a quarter of the target either way: never a 6.5 u "storey"
    // (0.2.3's 130 u tower) nor a 0.7 u one (its 14 u block).
    assert.ok(storey > FLOOR_H * 0.75 && storey < FLOOR_H * 1.34, `${h} u → ${n} × ${storey.toFixed(2)}`)
  }
  assert.equal(storeysFor(1), 1, 'a stub still has one storey')
})

test('la terminal de ladrillo tiene dos plantas en los 80 y tres en el modelo antiguo', () => {
  assert.equal(storeysFor(2 * TOKYO_FLOOR_H, TOKYO_FLOOR_H), 2)
  assert.equal(storeysFor(16, TOKYO_FLOOR_H), 3)
})

test('los vanos redondean igual que las plantas y nunca dan cero', () => {
  assert.equal(baysFor(10, 3), 3)
  assert.equal(baysFor(1, 3), 1)
  for (const a of ARCHETYPES) {
    for (let w = 10; w <= 75; w += 0.5) {
      const bay = w / baysFor(w, a.bay)
      assert.ok(Math.abs(bay - a.bay) / a.bay < 0.5, `${a.name} ${w} u → ${bay}`)
    }
  }
})

test('el acento de zócalo no pasa del 4 % de ninguna fachada que reparta la ciudad', () => {
  for (let h = MIN_BUILDING_H; h <= 175; h += 0.25) {
    assert.ok(accentShare(h) <= ACCENT_MAX_SHARE, `${h} u → ${(accentShare(h) * 100).toFixed(2)} %`)
  }
})

test('acento saturado solo en downtown y youth; shitamachi y green, piedra y madera', () => {
  const sat = (hex: number) => {
    const r = (hex >> 16) & 255
    const g = (hex >> 8) & 255
    const b = hex & 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    // Chroma, not HSV saturation: a dark timber brown has a high HSV
    // saturation and is still the sober colour the rule asks for.
    return (max - min) / 255
  }
  // The strip shows plinth → accent by accentAmount: its effective saturation is what the eye gets.
  const shown = (p: { accent: number; plinth: number; accentAmount: number }) => {
    const mix = (s: number) => {
      const a = (p.accent >> s) & 255
      const b = (p.plinth >> s) & 255
      return Math.round(b + (a - b) * p.accentAmount)
    }
    return (mix(16) << 16) | (mix(8) << 8) | mix(0)
  }
  for (const loud of ['downtown', 'youth'] as const) assert.ok(sat(shown(FACADE_PALETTES[loud])) > 0.45, loud)
  for (const sober of ['business', 'bay', 'shitamachi', 'green'] as const) {
    assert.ok(sat(shown(FACADE_PALETTES[sober])) < 0.3, `${sober} ${sat(shown(FACADE_PALETTES[sober]))}`)
  }
})

test('el muro es un muro: albedo lineal 0,35-0,55 en todos los distritos', () => {
  const lum = (hex: number) => {
    const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => {
      const s = v / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  for (const [name, p] of Object.entries({ ...FACADE_PALETTES, skyline: SKYLINE_PALETTE, nagoya: LANDMARK_PALETTES.nagoya })) {
    for (const wall of [p.wallA, p.wallB]) {
      const a = lum(wall)
      assert.ok(a >= 0.35 && a <= 0.55, `${name} ${wall.toString(16)} → ${a.toFixed(3)}`)
    }
  }
})

test('de noche, la misma energía media que las rejillas de 0.2.3', () => {
  for (const a of ARCHETYPES) {
    // Lit glass per unit of facade × radiance of one lit window = the old grid's.
    const energy = windowFraction(a) * windowRadiance(a)
    assert.ok(Math.abs(energy - LEGACY_WINDOW_FRACTION * LEGACY_EMISSIVE) < 1e-9, a.name)
  }
})

test('el encendido progresivo conserva la regla de 0.2.3', () => {
  // A window with threshold key lights once dusk > 1 − key, key = 0.08 + 0.9 r.
  assert.equal(windowsOn(0), 0)
  assert.equal(windowsOn(0.02), 0, 'the earliest window waits for dusk 0.02')
  assert.equal(windowsOn(1), 1)
  assert.ok(Math.abs(windowsOn(0.47) - 0.5) < 1e-9, 'half are on at dusk 0.47')
  // Monotone: a window never switches off as night deepens.
  let last = -1
  for (let d = 0; d <= 1.0001; d += 0.01) {
    const on = windowsOn(d)
    assert.ok(on >= last)
    last = on
  }
})

// ————————————————————————————————————————————————————————————————
// Finish families (design meeting 4, D4-3, `?facadefam=off`). What the acta
// asks of them that a number can hold: the rule the vertex shader runs IS
// familyAt / familyOfSeed (emitted from the same constants and evaluated
// here), only volumes of more than two storeys, never from vColor, no world
// die, and no pattern on the plan the city really builds (Yui's finish).
// ————————————————————————————————————————————————————————————————

const SHADER_SRC = readFileSync(new URL('../src/game/facadeShader.ts', import.meta.url), 'utf8')

// The site the game builds (City.fillFacadeSite): the default track's polyline and Tokyo's station.
const siteTrack = new Track()
const sitePoly = familyTrackPolyline(siteTrack)
const tokyoP = siteTrack.pointAt(siteTrack.markerFor(0).tFraction)
const siteOf = (district: string): FamilySite => {
  const tier = STATIONS.find((s) => s.theme.district === district)!.theme.tier
  return { ...FAMILY_MASKS[tier], track: sitePoly, tokyo: { x: tokyoP.x, z: tokyoP.z } }
}

/** The emitted GLSL of the family rule, run as JS with GLSL ES 3.00 uint semantics (it is written component by component for this). */
function familyFromGlsl(x: number, z: number, site: FamilySite): number {
  const js = familyGlsl(false)
    .replace(/>> /g, '>>> ')
    .replace(/\b(float|int|uint|vec4) /g, 'let ')
    .replace(/\((\w+) \* (0x[0-9a-f]+)u\)/g, '(Math.imul($1, $2) >>> 0)')
    .replace(/(\d+)u\b/g, '$1')
    .replace(/\buint\(/g, 'U(')
    .replace(/\batan\(/g, 'Math.atan2(')
    .replace(/\b(min|max|floor|sqrt)\(/g, 'Math.$1(')
    .replace(/facadeHash\(/g, 'h(')
    // uint / uint truncates.
    .replace(/famC \/ famK5/, 'Math.floor(famC / famK5)')
  const run = new Function('famP', 'uFacTrack', 'uFacFamMask', 'uFacTokyo', 'h', 'U', 'clamp', `${js}; return famPick`)
  const track = Array.from({ length: site.track.length / 4 }, (_, i) => ({ x: site.track[4 * i], y: site.track[4 * i + 1], z: site.track[4 * i + 2], w: site.track[4 * i + 3] }))
  return run(
    { x: Math.fround(x), y: Math.fround(z) },
    track,
    { x: site.far, y: site.near },
    { x: site.tokyo.x, y: site.tokyo.z },
    (n: number) => facadeHashJs(n >>> 0),
    (v: number) => Math.trunc(v) >>> 0,
    (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  ) as number
}

test('familia: el GLSL del vértice ES familyAt (mismas constantes, evaluado aquí)', () => {
  // The vertex shader pastes familyGlsl(); nothing else picks a family.
  assert.match(SHADER_SRC, /\$\{familyGlsl\(false\)\}/)
  assert.match(SHADER_SRC, /\$\{familyGlsl\(true\)\}/)
  const rnd = mulberry32(0xd43)
  let same = 0
  for (let i = 0; i < 20000; i++) {
    const x = (rnd() - 0.5) * 5000
    const z = (rnd() - 0.5) * 5600
    const site = siteOf(['business', 'youth', 'shitamachi', 'bay', 'downtown', 'green'][i % 6])
    const g = familyFromGlsl(x, z, site)
    assert.ok(g >= 0 && g < FACADE_FAMILIES.length)
    if (g === familyAt(x, z, site)) same++
  }
  // float32 on the GPU can tip a point sitting on a cell edge or the near/far line; nothing else may differ.
  assert.ok(same >= 19980, `${same} de 20000`)
  // The baked variant hashes the seed the vertex stage already has, with the same key and salt.
  assert.match(familyGlsl(true), new RegExp(`vFacadeSeed \\^ ${FAMILY_SEED_KEY >>> 0}u \\^ ${FAMILY_SALT >>> 0}u\\) % 5u`))
})

test('familia: cerca de la vía nunca hormigón blanco (se lee como el muro de hoy); quiet sin cristal ni panel; sin azulejo junto a Tokio', () => {
  const rnd = mulberry32(0x43d)
  for (let i = 0; i < 6000; i++) {
    const t = rnd()
    const p = siteTrack.pointAt(t)
    const tg = siteTrack.tangentAt(t)
    const n = Math.hypot(tg.x, tg.z)
    const lat = (rnd() < 0.5 ? -1 : 1) * (15 + rnd() * 200)
    const x = p.x + (tg.z / n) * lat
    const z = p.z - (tg.x / n) * lat
    for (const d of ['youth', 'business', 'shitamachi', 'green'] as const) {
      const f = familyAt(x, z, siteOf(d))
      const near = lineDistance(sitePoly, x, z) < FAMILY_NEAR_LAT
      if (near && d !== 'shitamachi' && d !== 'green') assert.notEqual(f, 1, `${d} a ${lat.toFixed(0)} u`)
      if (d === 'shitamachi' || d === 'green') assert.ok(f === 1 || f === 2 || f === 3, `${d}: ${f}`)
      if (Math.hypot(x - tokyoP.x, z - tokyoP.z) < FAMILY_TOKYO_RADIUS) assert.notEqual(f, 2)
    }
  }
  // The polyline is the line to a few units (its chord sag), so «near» is a distance from the track.
  for (let k = 0; k < 400; k++) {
    const p = siteTrack.pointAt(k / 400)
    assert.ok(lineDistance(sitePoly, p.x, p.z) < 8, `t ${k / 400}`)
  }
  assert.equal(familyMaskAt(siteOf('youth'), tokyoP.x, tokyoP.z) & 4, 0)
})

test('familia: solo volúmenes de más de dos plantas, con el redondeo del sombreador', () => {
  for (const h of DEALT_HEIGHTS) assert.equal(takesFamily(h), storeysFor(h) > 2, `h ${h}`)
  // A two-storey shop podium (6.8 u + the fabric's 0.5 sink) keeps its district wall.
  assert.equal(takesFamily(2 * FLOOR_H + 0.5), false)
  assert.equal(takesFamily(3 * FLOOR_H + 0.5), true)
  assert.equal(FAMILY_MIN_STOREYS, 3)
  assert.match(SHADER_SRC, /float famStoreys = floor\(famH \/ uFacFloorH \+ 0\.5\);/)
  assert.match(SHADER_SRC, /if \(famStoreys >= \$\{f5\(FAMILY_MIN_STOREYS\)\}\)/)
  // Everything a family decides is per building, in the vertex stage: the fragment only selects.
  const frag = SHADER_SRC.slice(SHADER_SRC.indexOf('const FRAGMENT_MAIN'))
  assert.ok(!/FAM_(WALL|GLASS|CFG|STEP)/.test(frag), 'la tabla de familias no se lee en el fragmento')
})

test('familia: no lee vColor (r − b es energía y g el plano de fila del tejido) ni sortea con rngCity', () => {
  const vert = SHADER_SRC.slice(SHADER_SRC.indexOf('// Finish family (D4-3'), SHADER_SRC.indexOf('// Signs (D2-1), decided once'))
  assert.ok(vert.length > 0)
  assert.ok(!/color|Color/.test(vert), 'el bloque de familia no toca el color de instancia')
  assert.ok(!/color|Color/i.test(familyGlsl(false) + familyGlsl(true)))
  // The fragment learns the family only from the flat varying.
  assert.match(SHADER_SRC, /bool fam = vFamCfg\.w >= 8\.0;/)
  const city = readFileSync(new URL('../src/game/City.ts', import.meta.url), 'utf8')
  const layout = readFileSync(new URL('../src/game/facadeLayout.ts', import.meta.url), 'utf8')
  assert.ok(!/Math\.random\(|worldStream\(|rngCity\(/.test(layout.slice(layout.indexOf('// Finish families'))), 'familia = artwork de semilla fija')
  assert.ok(!/rngCity\(\)[^\n]*famil|famil[^\n]*rngCity/i.test(city))
})

test('familia: cinco acabados con valor de verdad (no ±8 %): del muro cortina al hormigón blanco', () => {
  const lum = (hex: number) => {
    const c = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * c(((hex >> 16) & 255) / 255) + 0.7152 * c(((hex >> 8) & 255) / 255) + 0.0722 * c((hex & 255) / 255)
  }
  assert.equal(FACADE_FAMILIES.length, 5)
  const means = FACADE_FAMILIES.map((f) => (lum(f.wallA) + lum(f.wallB)) / 2)
  // The lightest wall is several times the darkest: value, not a tint.
  assert.ok(Math.max(...means) / Math.min(...means) >= 6, means.map((m) => m.toFixed(3)).join(' '))
  for (const f of FACADE_FAMILIES) {
    assert.ok(f.shade[0] < f.shade[1] && f.shade[0] >= 0.8 && f.shade[1] <= 1.2, f.name)
    assert.ok(f.archetype >= 0 && f.archetype < ARCHETYPES.length, f.name)
  }
  assert.ok(FAMILY_TALL_VALUE > 0 && FAMILY_TALL_VALUE < 1 && FAMILY_TALL_STOREYS > FAMILY_MIN_STOREYS)
})

test('fusible: apagado, las paletas y el rótulo nocturno son los de hoy; encendido, el refuerzo solo en youth y downtown', () => {
  for (const d of Object.keys(FACADE_PALETTES) as (keyof typeof FACADE_PALETTES)[]) {
    assert.equal(districtPalette(d, false), FACADE_PALETTES[d], d)
    assert.equal(kanbanNightMultiplier(d, false), 1, d)
    const k = kanbanNightMultiplier(d, true)
    if (d === 'youth' || d === 'downtown') assert.ok(k >= 1.6 && k <= 2.2, `${d} ${k}`)
    else assert.equal(k, 1, d)
  }
  // The shader reads the fuse through uniforms only: no define, the same two programs.
  assert.match(SHADER_SRC, /FACADE_FAMILY_UNIFORM = \{ value: GFX\.facadeFamilies \? 1 : 0 \}/)
  assert.match(SHADER_SRC, /uFacFam: \{ value: new THREE\.Vector2\(GFX\.facadeFamilies && opts\.families \? 1 : 0, opts\.family \?\? -1\) \}/)
  assert.ok(!/defines[^\n]*FAM/i.test(SHADER_SRC) && !/#if(n?def)?[^\n]*FAM/i.test(SHADER_SRC))
  assert.match(SHADER_SRC, /customProgramCacheKey = \(\) => \(baked \? 'metric-facade-v2-baked' : 'metric-facade-v2'\)/)
})

test('Nagoya: sus seis torres horneadas enseñan ≥ 2 familias y nunca tres seguidas por flanco', () => {
  // City.ts bakes seeds NAGOYA_TOWER_SEED + 0..5 at x = -88, -60, -34 | 34, 62, 90.
  assert.match(readFileSync(new URL('../src/game/City.ts', import.meta.url), 'utf8'), /bakeFacadeAttributes\(towerGeo, NAGOYA_TOWER_SEED \+ i\)/)
  const fams = [0, 1, 2, 3, 4, 5].map((i) => familyOfSeed(NAGOYA_TOWER_SEED + i))
  assert.ok(new Set(fams).size >= 2, fams.join(','))
  for (const flank of [fams.slice(0, 3), fams.slice(3)]) assert.ok(!(flank[0] === flank[1] && flank[1] === flank[2]), fams.join(','))
})

// The fabric plan, built exactly as test/cityFabric.test.ts builds it (no towers or landmarks: the
// game's own plan is audited by City.ts at load, data-facade-families).
const familyDirD43 = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'game', 'stationkit')
const kitModules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDirD43).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDirD43, file)).href)) as { family?: StationKitFamilyModule }
  if (mod.family) kitModules.push(mod.family)
}
const fTrack = new Track()
const fShells = ShellClearance.fromRecords(fTrack, recordStationKit(fTrack, planStationKit(kitModules, STATION_KIT_SUBSTRATES)))
const fWorld: FabricWorld = {
  shells: fShells,
  road: mountainRoadPath(fTrack),
  crossingT: fabricCrossingT(fTrack),
  coast: FABRIC_COAST,
  groundAt: (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral),
  poles: utilityPoles(fTrack, platformStops(fTrack), undefined, fShells),
}
const fLots = fabricLots(fTrack, fWorld, worldStream('city-fabric')).lots

test('sin patrón: ninguna fila del tejido con la misma familia seis lotes seguidos (plan real)', () => {
  const rows = new Map<string, (typeof fLots)[number][]>()
  for (const l of fLots) {
    const k = `${l.side}:${l.row}`
    if (!rows.has(k)) rows.set(k, [])
    rows.get(k)!.push(l)
  }
  let worst = 0
  const counts = FACADE_FAMILIES.map(() => 0)
  for (const list of rows.values()) {
    list.sort((a, b) => a.t - b.t)
    let run = 0
    let prev = -1
    for (const l of list) {
      const f = takesFamily(l.height + FABRIC.sink) ? familyAt(l.x, l.z, siteOf(l.district)) : -1
      run = f >= 0 && f === prev ? run + 1 : f >= 0 ? 1 : 0
      prev = f
      if (f >= 0) counts[f]++
      worst = Math.max(worst, run)
    }
  }
  assert.ok(fLots.length > 300)
  assert.ok(worst <= 5, `racha de ${worst}`)
  // Every finish a near-the-line street may deal is dealt, none swamping it (white concrete is the far plane).
  const total = counts.reduce((a, b) => a + b, 0)
  counts.forEach((c, f) => (f === 1 ? assert.ok(c / total < 0.1, counts.join(',')) : assert.ok(c / total > 0.15 && c / total < 0.36, counts.join(','))))
})

test('la paleta de salida cubre ambos márgenes del primer tramo y se pierde antes de Susukino', () => {
  const track = new Track()
  const t = track.markerFor(DEPARTURE.portStop)
  assert.equal(t.id, 'yokohama')
  const terminal = track.pointAt(0)
  const harbour = track.pointAt(t.tFraction).addScaledVector(track.tangentAt(t.tFraction), STOPPED_EYE.z)
  const radius = (p: typeof terminal) => Math.min(p.distanceTo(terminal), p.distanceTo(harbour))
  for (let step = 0; step <= 100; step++) {
    const phase = t.tFraction * step / 100
    const tangent = track.tangentAt(phase)
    const normal = tangent.clone().set(-tangent.z, 0, tangent.x)
    for (const side of [-1, 1]) {
      const p = track.pointAt(phase).addScaledVector(normal, side * 75)
      assert.ok(radius(p) < DEPARTURE.fullRadius, `paso ${step}, margen ${side}: ${radius(p)} u`)
    }
  }
  assert.ok(DEPARTURE.fullRadius < DEPARTURE.outerRadius)
  assert.ok(radius(track.pointAt(track.markerFor(2).tFraction)) > DEPARTURE.outerRadius)
})
