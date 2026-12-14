import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { worldStream } from '../src/game/Rng.ts'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { CROSSING_GAP_HALF } from '../src/game/corridorLayout.ts'
import { ARCHETYPES, SIGNAL_COLOURS } from '../src/game/facadeLayout.ts'
import { FABRIC_NIGHT_ENERGY_TALL } from '../src/game/fabricContract.ts'
import { PARCEL, cityParcelStops, parcelAt } from '../src/game/terrainArt.ts'
import { AmbienceTrack } from '../src/game/zoneAmbience.ts'
import { platformStops, poleFootXZ, utilityPoles } from '../src/game/poleLayout.ts'
import { planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'
import { FABRIC_COAST, fabricCrossingT, houseSlotKeepOuts } from '../src/game/cityFabricLayout.ts'
import {
  CAR_DICE,
  DRESS_DICE,
  FACADE_VALUE_RANGE,
  NEAR_ROW,
  NEAR_ROW_BUDGET,
  NEAR_ROW_CLADDINGS,
  NEAR_ROW_DRESS_PALETTE,
  NEAR_ROW_HOUSE_PALETTE,
  NEAR_ROW_HOUSE_PALETTE_LIFE,
  NEAR_ROW_HOUSE_SHADE_LIFE,
  NEAR_ROW_LIFE,
  NEAR_ROW_WALL_NIGHT,
  NEAR_ROW_WALL_VALUES,
  PART_TRIANGLES,
  NEAR_ROW_PALETTE,
  NEAR_ROW_ROOFS,
  NEAR_ROW_SHADES,
  assertNearRowBudget,
  claddingColour,
  claddingFor,
  dressOther,
  emittedTriangles,
  floorlessIndex,
  iconLowShed,
  NEAR_ROW_GLAZED_BLUE,
  NEAR_ROW_ICON,
  nearRowCarKeep,
  partSeasonTriangles,
  nearRowWallNightScalar,
  enforceNearRowBudget,
  facadeWallMix,
  foundationDepth,
  houseFacadeRows,
  isOldZone,
  nearRowAudit,
  nearRowCarAudit,
  nearRowHouseColourLife,
  nearRowIconLines,
  nearRowPlan,
  nearRowReportOf,
  nearRowRhythmFaults,
  partTriangles,
  shade,
  type NearRowLifeInput,
  type NearRowWorld,
} from '../src/game/nearRowLayout.ts'

// ————————————————————————————————————————————————————————————————
// D5-1 (fifth design meeting): the barrio that is not a clone and lights up.
// The same real Track, shells, road, crossing and utility line as
// test/nearRow.test.ts; the dress and the cars from their own streams; the
// parcels from terrainArt.parcelAt itself with the mineral weight the
// ground is painted with (zoneAmbience), the way nearRow.ts asks it live.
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
const shells = ShellClearance.fromRecords(railway, recordStationKit(railway, planStationKit(modules, STATION_KIT_SUBSTRATES)))
const groundAt: NearRowWorld['groundAt'] = (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral)
const poleFeet = utilityPoles(track, platformStops(track), undefined, shells).map((p) => poleFootXZ(track, p))
function worldAt(s: number, lat: number) {
  const t = (((s / L) % 1) + 1) % 1
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const fn = Math.hypot(f.x, f.z)
  return { x: p.x + (-f.z / fn) * lat, z: p.z + (f.x / fn) * lat, y: p.y }
}
const houseDiscs = houseSlotKeepOuts(track).map((h) => ({ ...worldAt(h.s, h.side * 24.5), reach: 8 + 11.6 }))
const world: NearRowWorld = { shells, road: mountainRoadPath(track), crossingT: fabricCrossingT(railway), coast: FABRIC_COAST, groundAt, houses: houseDiscs, poles: poleFeet }

const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
const mineralAt = (s: number) => {
  const t = ((s / L) % 1 + 1) % 1
  return track.trenchDepthAt(t) > 0.4 ? 0 : ambience.sample(t).groundMineral.w
}
// As nearRow.ts asks it: the lot with a margin on the ground's weight, and only where that weight paints it fully.
const parcel: NearRowLifeInput['parcel'] = (x, z, lateral, s) => parcelAt(x, z, mineralAt(s) * NEAR_ROW_LIFE.carLotMargin, lateral, ((s % L) + L) % L)

let dressDraws = 0
let carDraws = 0
const dress = worldStream('near-row-dress')
const cars = worldStream('near-row-cars')
const life: NearRowLifeInput = {
  life: true,
  cars: true,
  night: true,
  dress: () => (dressDraws++, dress()),
  carRand: () => (carDraws++, cars()),
  parcel,
  lotsPossible: (s) => mineralAt(s) >= NEAR_ROW_LIFE.carMineral,
}
const today = nearRowPlan(track, world, worldStream('near-row'))
const plan = nearRowPlan(track, world, worldStream('near-row'), undefined, life)
const houses = plan.pieces.filter((p) => p.kind === 'house')

// ── Accessibility helpers (the same formulas as test/nearRow.test.ts) ──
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
const MACHADO = {
  none: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
} as const
function seenLin([r, g, b]: [number, number, number], m: readonly number[]) {
  const c = (v: number) => Math.min(1, Math.max(0, v))
  return labOfLinear([c(m[0] * r + m[1] * g + m[2] * b), c(m[3] * r + m[4] * g + m[5] * b), c(m[6] * r + m[7] * g + m[8] * b)])
}
const worst = (l: [number, number, number]) => {
  let w = Infinity
  for (const m of Object.values(MACHADO)) for (const sig of SIGNAL_COLOURS) w = Math.min(w, deltaE2000(seenLin(l, m), seenLin(linRGB(sig), m)))
  return w
}
const scaled = (hex: number, k: number) => linRGB(hex).map((v) => v * k) as [number, number, number]
const mixLin = (t: number, v: number) => {
  const a = linRGB(NEAR_ROW_HOUSE_PALETTE_LIFE.wallA)
  const b = linRGB(NEAR_ROW_HOUSE_PALETTE_LIFE.wallB)
  return a.map((x, i) => (x + (b[i] - x) * t) * v) as [number, number, number]
}

test('D5-1 accesibilidad (A5-B): las paredes claras en todo su recorrido y sus sombras, tejados, aderezo, coches y los lit en pantalla, a ΔE2000 ≥ 15 de las señales', () => {
  // A5-B: the published pair again (cream ↔ pale blue-grey). Each cladding over the WHOLE span of the facade's mix
  // it reads in (the hue is the facade's, not the dress's), at every value the shade cycle gives it, as painted on
  // the facade; and the wall colour the fused mesh writes (a 切妻's end, a 片流れ's sides) with its darkened foot.
  // The facade's base occlusion (BASE_AO ×0.62 at the foot of every facade, a shading like the sun's shadow) is
  // checked apart, below, at a lower floor: see there.
  assert.deepEqual([NEAR_ROW_HOUSE_PALETTE_LIFE.wallA, NEAR_ROW_HOUSE_PALETTE_LIFE.wallB], [NEAR_ROW_HOUSE_PALETTE.wallA, NEAR_ROW_HOUSE_PALETTE.wallB])
  let checked = 0
  for (const c of NEAR_ROW_CLADDINGS) {
    for (let t = c.t[0]; t <= c.t[1] + 1e-9; t += 0.01) {
      for (const k of NEAR_ROW_HOUSE_SHADE_LIFE) {
        const v = Math.min(FACADE_VALUE_RANGE[1], Math.max(FACADE_VALUE_RANGE[0], c.value * k))
        const w = worst(mixLin(t, v))
        assert.ok(w >= 15, `${c.name} t=${t.toFixed(2)} ×${v.toFixed(2)}: ΔE ${w.toFixed(1)}`)
        checked++
        const hex = claddingColour(t, v)
        for (const d of [1, NEAR_ROW_SHADES.foot]) {
          const wf = worst(linRGB(shade(hex, d)))
          assert.ok(wf >= 15, `${c.name} t=${t.toFixed(2)} #${hex.toString(16)} sombra ×${d}: ΔE ${wf.toFixed(1)}`)
          checked++
        }
      }
    }
  }
  assert.ok(checked > 1500)
  // KNOWN EXCEPTION, not silent (review of A5-B): at the facade's base occlusion the light walls do not reach 15.
  // The published pair at the published shade (0.92–1.08) sits at ΔE 8.65 there (the worst signal, the worst
  // vision), and no light wall of this hue can pass it; the first version's answer (dark walls) is what the blind
  // look rejected. The floor here is that number: the dressed claddings may never be worse at the foot than the
  // published walls already were. The decision (this ×0.62 floor, the pairs' ΔE ≥ 8 relaxed to 3 below) goes to
  // the acta / SISTEMAS-0.2.4 with the integrator.
  assert.match(src('game', 'facadeShader.ts'), /const BASE_AO = 0\.62\b/)
  let foot = Infinity
  for (const c of NEAR_ROW_CLADDINGS) for (let t = c.t[0]; t <= c.t[1] + 1e-9; t += 0.01) for (const k of NEAR_ROW_HOUSE_SHADE_LIFE) {
    const v = Math.min(FACADE_VALUE_RANGE[1], Math.max(FACADE_VALUE_RANGE[0], c.value * k))
    foot = Math.min(foot, worst(mixLin(t, v * 0.62)))
  }
  let published = Infinity
  for (let t = 0; t <= 1 + 1e-9; t += 0.01) for (const k of [0.92, 1.08]) published = Math.min(published, worst(mixLin(t, k * 0.62)))
  assert.ok(published >= 8.6 && published < 8.7, `publicada al pie: ΔE ${published.toFixed(2)}`)
  assert.ok(foot >= 8.6, `vestida al pie: ΔE ${foot.toFixed(2)}`)
  assert.ok(foot >= published - 1e-9, `vestida al pie ΔE ${foot.toFixed(2)} peor que la publicada ${published.toFixed(2)}`)
  // The darkest wall a dressed house wears is a light one (≥ 0.9 of the mix: the scan's own floor), never a mid grey.
  assert.ok(NEAR_ROW_WALL_VALUES[0] >= 0.9, `pared más oscura ×${NEAR_ROW_WALL_VALUES[0].toFixed(3)}`)
  // Everything else the dress paints, flat.
  const flat: number[] = [
    NEAR_ROW_HOUSE_PALETTE_LIFE.plinth,
    ...NEAR_ROW_ROOFS.old,
    ...NEAR_ROW_ROOFS.other,
    ...NEAR_ROW_DRESS_PALETTE.car,
    NEAR_ROW_DRESS_PALETTE.gutter,
    NEAR_ROW_DRESS_PALETTE.gate,
    NEAR_ROW_DRESS_PALETTE.kuraWindow,
    NEAR_ROW_DRESS_PALETTE.shelterSheet,
    ...NEAR_ROW_DRESS_PALETTE.laundry,
    ...NEAR_ROW_PALETTE.car,
    ...NEAR_ROW_PALETTE.carDark,
  ]
  for (const c of flat) for (const k of [1, NEAR_ROW_SHADES.foot, NEAR_ROW_SHADES.soffit, NEAR_ROW_SHADES.farSlope, 1.05]) {
    const w = worst(linRGB(shade(c, k)))
    assert.ok(w >= 15, `#${c.toString(16)} ×${k}: ΔE ${w.toFixed(1)}`)
  }
  // Every colour a dressed piece really carries (the plan, cars included).
  for (const p of [...plan.pieces, ...plan.cars]) for (const part of p.parts) if (!part.facade) {
    for (const c of [part.colour, part.top, part.ends]) if (c !== undefined) assert.ok(worst(linRGB(c)) >= 15, `pieza ${p.index} (${p.kind}) #${c.toString(16)}`)
  }
  // The lit windows as they leave the facade: full, and at the energy they show at (× FABRIC_NIGHT_ENERGY.other).
  // Every energy a window passes through as it lights at dusk (onShare climbs from 0), not only the two ends.
  for (const c of NEAR_ROW_HOUSE_PALETTE_LIFE.lit) for (const k of [1, FABRIC_NIGHT_ENERGY_TALL.other, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.22, 0.15, 0.1, 0.05]) {
    const w = worst(scaled(c, k))
    assert.ok(w >= 15, `lit #${c.toString(16)} ×${k}: ΔE ${w.toFixed(1)}`)
  }
})

test('D5-1 sin clones (A5-B): dos tonos claros por mitad de la mezcla, todos usados, ninguno más de un tercio', () => {
  // Light walls cannot keep the first version's ΔE ≥ 8 between every pair (that came from dark ones): the pairs
  // measure 3.5–8.4. The variety between neighbours is carried by the roof's shape and its published colour and the
  // dress (the terna below); the claddings still differ by a visible step, a bright and a soft value per hue.
  const nominal = NEAR_ROW_CLADDINGS.map((c) => labOfLinear(mixLin((c.t[0] + c.t[1]) / 2, c.value)))
  for (let i = 0; i < nominal.length; i++) {
    for (let j = i + 1; j < nominal.length; j++) {
      const de = deltaE2000(nominal[i], nominal[j])
      assert.ok(de >= 3, `${NEAR_ROW_CLADDINGS[i].name} / ${NEAR_ROW_CLADDINGS[j].name}: ΔE ${de.toFixed(1)}`)
    }
  }
  const used = new Map<number, number>()
  for (const h of houses) used.set(h.house!.cladding, (used.get(h.house!.cladding) ?? 0) + 1)
  assert.equal(used.size, NEAR_ROW_CLADDINGS.length, `revestimientos usados: ${[...used.keys()].join(',')}`)
  for (const n of used.values()) assert.ok(n <= houses.length / 3)
})

test('D5-1 tipología (Haruto): tres tejados; teja roja ninguna; las familias old solo 瓦 y la madera tostada solo en old', () => {
  const kinds = new Map<string, number>()
  for (const h of houses) kinds.set(h.house!.roof, (kinds.get(h.house!.roof) ?? 0) + 1)
  for (const k of ['hip', 'gable', 'mono']) assert.ok((kinds.get(k) ?? 0) >= houses.length * 0.1, `${k}: ${kinds.get(k)}`)
  // Red tile: none at all (≤ 10 % allowed; under protan it is the red aspect).
  for (const c of [...NEAR_ROW_ROOFS.old, ...NEAR_ROW_ROOFS.other]) {
    const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255]
    assert.ok(!(r > g + 30 && r > b + 30 && r > 110), `#${c.toString(16)} es teja roja`)
  }
  // The roof keeps the walk's published colour (the blue and brown the blind look named); only an old family's
  // house that drew the glazed blue takes one of the old 瓦 instead.
  const walkRoof = new Map<string, number>()
  for (const p of today.pieces) if (p.kind === 'house') walkRoof.set(`${p.side}|${p.s}`, p.parts.find((q) => q.shape === 'hip')!.colour)
  let kept = 0
  for (const h of houses) {
    const old = isOldZone(h.zone)
    const roof = h.parts.find((p) => p.shape === 'hip' || p.shape === 'gable' || (p.shape === 'mono' && p.ends !== undefined))!
    assert.ok((NEAR_ROW_PALETTE.roof as readonly number[]).includes(roof.colour), `casa ${h.index}: tejado #${roof.colour.toString(16)} fuera de la paleta publicada`)
    const was = walkRoof.get(`${h.side}|${h.s}`)
    if (was !== undefined && roof.colour === was) kept++
    // Changed only where an old family's house drew one of the two glazed blues, never otherwise.
    if (was !== undefined && roof.colour !== was) assert.ok(old && NEAR_ROW_GLAZED_BLUE.includes(was), `casa ${h.index}: #${was.toString(16)} → #${roof.colour.toString(16)}`)
    if (was !== undefined && old && NEAR_ROW_GLAZED_BLUE.includes(was)) assert.ok(!NEAR_ROW_GLAZED_BLUE.includes(roof.colour))
    if (old) assert.ok((NEAR_ROW_ROOFS.old as readonly number[]).includes(roof.colour), `casa ${h.index} (old) con tejado #${roof.colour.toString(16)}`)
    if (NEAR_ROW_CLADDINGS[h.house!.cladding].only === 'old') assert.ok(old)
    if (NEAR_ROW_CLADDINGS[h.house!.cladding].only === 'urban') assert.equal(h.tier, 'urban')
    if (NEAR_ROW_CLADDINGS[h.house!.cladding].notOld) assert.ok(!old)
  }
  assert.ok(kept >= houses.length * 0.85, `${kept} de ${houses.length} casas con su tejado publicado`)
  // Kamakura: houses of one or two storeys (the strip never built three).
  for (const h of houses) assert.ok(h.parts.filter((p) => p.facade).every((p) => p.y1 <= 2 * 2.9 + 0.25 + 1e-9))
})

test('D5-1 el aderezo sale de su flujo: el paseo es el de hoy, near-row no gana ni pierde un dado, y los dados del aderezo son fijos por pieza', () => {
  // The walk: the same pieces, in the same places, as without the pass (the ones the tower's line moves aside).
  const moved = new Set(plan.misses.filter((m) => m.why === 'sight').map((m) => Math.round(m.s)))
  let same = 0
  for (const p of today.pieces) if (plan.pieces.some((q) => Math.abs(q.s - p.s) < 1e-9 && q.side === p.side)) same++
  assert.ok(today.pieces.length - same <= plan.life!.icon, `${today.pieces.length - same} piezas movidas, ${plan.life!.icon} por la torre`)
  assert.ok(moved.size >= 0)
  // B3 guard: the line to Kamakura's tower is ONE narrow window (one arrival, one height), and it may move at most
  // two pieces aside — never the half front the first version emptied («una explanada vacía»).
  assert.equal(NEAR_ROW_ICON.arrivals.length, 1)
  assert.equal(NEAR_ROW_ICON.heights.length, 1)
  assert.ok(plan.life!.icon <= 2, `${plan.life!.icon} piezas quitadas por la línea a la torre`)
  // A walk that draws its own stream identically with the pass on and off.
  let a = 0
  let b = 0
  const sa = worldStream('near-row')
  const sb = worldStream('near-row')
  nearRowPlan(track, world, () => (a++, sa()))
  nearRowPlan(track, world, () => (b++, sb()), undefined, { ...life, dress: dress, carRand: cars })
  assert.equal(a, b, 'el flujo near-row tira exactamente los mismos dados con el paquete')
  // The dress: DRESS_DICE per piece standing after the tower's line, never more; the cars: CAR_DICE per asphalt stall.
  assert.equal(dressDraws, plan.pieces.length * DRESS_DICE)
  assert.equal(carDraws % CAR_DICE, 0)
  assert.ok(plan.cars.length > 100, `${plan.cars.length} coches`)
  // Each stream asked once, by the builder, only behind its fuse.
  const nr = src('game', 'nearRow.ts')
  assert.equal((nr.match(/worldStream\('near-row-dress'\)/g) ?? []).length, 1)
  assert.equal((nr.match(/worldStream\('near-row-cars'\)/g) ?? []).length, 1)
  assert.match(nr, /dress: GFX\.rowLife \? worldStream\('near-row-dress'\)/)
  assert.match(nr, /carRand: GFX\.rowCars \? worldStream\('near-row-cars'\)/)
  // Off: no pass at all.
  assert.match(nr, /if \(!GFX\.rowLife && !GFX\.rowCars\) return undefined/)
  assert.equal(today.life, null)
  assert.deepEqual(today.cars, [])
  for (const f of ['nearRowLayout.ts', 'nearRow.ts']) assert.doesNotMatch(src('game', f), /Math\.random/)
})

test('D5-1 reglas de la franja con el aderezo: auditoría a cero (con lit-sight y la línea a la torre), ritmo de la terna, y nada fuera de su huella', () => {
  const audit = nearRowAudit(track, world, plan.pieces, { icon: true })
  assert.deepEqual(audit, { band: 0, station: 0, board: 0, skirt: 0, silhouette: 0, orbit: 0, sight: 0, 'lit-sight': 0 })
  // The terna class + cladding + roof: never three in a row.
  assert.deepEqual(nearRowRhythmFaults(plan.pieces), { kinds: 0, repeats: 0 })
  for (const p of plan.pieces) {
    if (!p.dressKey) continue
    for (const part of p.parts) {
      assert.ok(part.out0 >= -1e-6 && part.out1 <= p.depth + 1e-6, `pieza ${p.index} (${p.kind}) sale de su fondo`)
      assert.ok(part.along0 >= -p.length / 2 - 1e-6 && part.along1 <= p.length / 2 + 1e-6, `pieza ${p.index} (${p.kind}) sale de su largo`)
    }
  }
  // Eaves, balconies, gutters and canopies stand off the wall (≥ 0.05 u): nothing shares the wall's plane.
  for (const h of houses) {
    const core = h.parts.filter((p) => p.facade).sort((a, b) => b.y1 - a.y1)[0]
    for (const part of h.parts) {
      if (part.facade || part.shape === 'hip' || part.shape === 'gable') continue
      if (part.shape === 'face' || (part.shape === 'mono' && part.ends === undefined && part.out1 <= core.out0)) {
        if (part.out1 <= core.out0) assert.ok(core.out0 - part.out1 >= 0.05 - 1e-9 || part.shape !== 'face', `casa ${h.index}: cara a ${(core.out0 - part.out1).toFixed(2)} del muro`)
      }
    }
  }
  // The tower's line: no piece cuts it.
  assert.ok(nearRowIconLines(track, world).length > 0)
  // The terna (class, cladding, roof) is what the rhythm compares for a dressed house — not its size — and no
  // three houses of a side in a row share it, other pieces between them or not.
  for (const h of houses) assert.equal(h.dressKey, `house|${h.house!.cladding}|${h.house!.roof}`)
  assert.match(src('game', 'nearRowLayout.ts'), /const key = \(p: NearRowPiece\) => p\.dressKey \?\? p\.sizeKey/)
  for (const side of [1, -1]) {
    const run = houses.filter((h) => h.side === side).map((h) => h.dressKey)
    for (let i = 2; i < run.length; i++) assert.ok(!(run[i] === run[i - 1] && run[i] === run[i - 2]), `tres casas seguidas ${run[i]}`)
  }
  // …and two houses in a row wear different claddings (a bright and a soft one, or the other hue): the neighbour's
  // goes last in claddingOrder. A5-B: no longer a ×1.5 value step — that is what made half the row dark.
  let apart = 0
  let pairs = 0
  for (const side of [1, -1]) {
    const run = houses.filter((h) => h.side === side)
    for (let i = 1; i < run.length; i++, pairs++) if (run[i].house!.cladding !== run[i - 1].house!.cladding) apart++
  }
  assert.ok(apart >= pairs * 0.8, `${apart} de ${pairs} vecinas con revestimiento distinto`)
  // Every wall the dress paints is light: the darkest value at or over 0.9 of the published mix.
  for (const h of houses) assert.ok(h.house!.value >= 0.9 - 1e-9 && h.house!.value <= 1.2, `casa ${h.index}: valor ${h.house!.value.toFixed(2)}`)
  // The 切妻 with its gable end to the track: about a third of the houses (a 切妻 that cannot stand falls to a lower one or a 寄棟 with the whole dress).
  const gable = houses.filter((h) => h.house!.roof === 'gable').length
  assert.ok(gable >= houses.length * 0.25, `切妻 ${gable} de ${houses.length}`)
})

test('D5-1 de noche: solo celdas de ventana, ninguna bajo 1,5 m, ninguna en la cuña del 駅名標, la caja de un cartel ni el cono del 踏切', () => {
  const lit = houses.filter((h) => h.house!.lit)
  assert.ok(lit.length > houses.length * 0.5, `${lit.length} de ${houses.length} casas encendidas`)
  assert.ok(plan.life!.dark.wedge + plan.life!.dark.board > 0, 'las zonas de los carteles apagan casas')
  for (const h of houses) {
    const core = h.parts.filter((p) => p.facade).sort((a, b) => b.y1 - a.y1)[0]
    const rows = houseFacadeRows(core.y0, core.y1)
    // The shopfront (its glass and its night glow) is buried: no lit band at the foot of a house.
    assert.ok(rows.shopTop <= -NEAR_ROW_LIFE.shopMargin + 1e-9, `casa ${h.index}: escaparate a ${rows.shopTop.toFixed(2)}`)
    // The storeys the facade counts are the house's own: the buried foundation plus one or two.
    assert.ok(rows.storeys === 2 || rows.storeys === 3)
    if (h.house!.lit) {
      assert.ok(h.house!.windowBase >= NEAR_ROW_LIFE.litBase, `casa ${h.index}: ventana a ${h.house!.windowBase.toFixed(2)}`)
      assert.ok(h.baseY + rows.windowBottom - h.groundMax >= NEAR_ROW_LIFE.litBase - 1e-9)
    }
  }
  // The window mask the material lights: the punched archetype, from 0.32 of each storey over the ground one.
  assert.equal(ARCHETYPES[1].y0, 0.32)
  const sh = src('game', 'facadeShader.ts')
  assert.match(sh, /float litOne = step\(k0, uFacLitChance\)/)
  assert.match(sh, /emit \+= winE \* gain \* glassM \* fNight;/)
  // houseFacadeRows copies the shader's shopfront (glass to 0.7 of the ground storey: `fh - fh * 0.3`): the buried
  // shop and the ≥ 1.5 m sill hang on it. If the facade's ground storey moves (D5-2 works there), this fails first.
  assert.match(sh, /float shopM = shopX \* facadeStep\(0\.3, fp\.y, py\) \* \(1\.0 - facadeStep\(fh - fh \* 0\.3, fp\.y, py\)\)/)
  // Static: the light depends only on uWindowDusk (no time uniform in the material).
  assert.doesNotMatch(sh, /uniform float uTime/)
  // A foundation that buries the shop for one and two storeys, and sills over 1.5 with the dress's eaves.
  for (const [wall, n] of [[NEAR_ROW_LIFE.oneStoreyWall, 1], [2 * 2.9 + 0.25, 2]] as const) {
    const d = foundationDepth(wall, n)
    const rows = houseFacadeRows(-d, wall)
    assert.equal(rows.storeys, n + 1)
    assert.ok(rows.shopTop < 0 && rows.windowBottom >= NEAR_ROW_LIFE.litBase + 0.1, `${n} plantas: ventana a ${rows.windowBottom.toFixed(2)}`)
  }
  // The instance colour carries the night: red − blue = 1 − energy, dark houses at 0.
  const [r0, , b0] = nearRowHouseColourLife(1, 0)
  assert.ok(Math.abs(1 - (r0 - b0)) < 1e-12)
  const [r1, , b1] = nearRowHouseColourLife(1, 0.6)
  assert.ok(Math.abs(1 - (r1 - b1) - 0.6) < 1e-12)
  // The crossing's cone is honoured.
  const cs = world.crossingT * L
  for (const h of lit) {
    let d = (h.s - cs) % L
    if (d > L / 2) d -= L
    if (d < -L / 2) d += L
    assert.ok(Math.abs(d) >= CROSSING_GAP_HALF + NEAR_ROW_LIFE.crossingCone)
  }
})

test('D5-1 el color de instancia pinta el revestimiento: el JS del sombreador, y el valor dentro de lo que la fachada lleva', () => {
  // facadeWallMix is the shader's own mix (VERTEX_MAIN): the seed of the metre cell, the wall mixed by its rand.
  const sh = src('game', 'facadeShader.ts')
  assert.match(sh, /ivec2 fCell = ivec2\(floor\(instanceMatrix\[3\]\.xz\)\);/)
  assert.match(sh, /vFacadeSeed = facadeHash\(\(uint\(fCell\.x \+ 65536\) \* 0x8da6b343u\) \^ \(uint\(fCell\.y \+ 65536\) \* 0xd8163841u\)\);/)
  assert.match(sh, /vFamWall = mix\(uFacWallA, uFacWallB, facadeRand\(vFacadeSeed\)\);/)
  assert.match(sh, /float facadeRand\(uint x\) \{ return float\(facadeHash\(x\) >> 8\) \* \(1\.0 \/ 16777216\.0\); \}/)
  // The houses' material never takes a finish family (that would replace the mix).
  assert.doesNotMatch(src('game', 'nearRow.ts'), /families: true/)
  // Uniform over the ring, and every cladding reachable.
  let lo = 0
  for (let i = 0; i < 4000; i++) if (facadeWallMix(i * 7.31, i * 3.17) < 0.3) lo++
  assert.ok(lo > 1000 && lo < 1400)
  for (const tier of ['urban', 'mid'] as const) for (const old of [true, false]) for (let t = 0; t <= 1; t += 0.05) for (let i = 0; i < 6; i++) assert.ok(claddingFor(t, tier, old, i) !== undefined)
  // The value the instance colour carries: mean in the shade clamp, plane in its own.
  for (const v of [0.56, 0.8, 1, 1.3, 1.5]) {
    const [r, g, b] = nearRowHouseColourLife(v, 0.6)
    const m = (r + g + b) / 3
    const plane = 1 + 2 * (g - (r + b) / 2)
    assert.ok(m >= 0.92 - 1e-9 && m <= 1.08 + 1e-9)
    assert.ok(Math.abs(m * plane - v) < 1e-9)
  }
  // claddingColour is the shader's mix in linear, times the value.
  const c = claddingColour(0, 1)
  assert.equal(c, NEAR_ROW_HOUSE_PALETTE_LIFE.wallA)
  // Today's palette stays as it was (the fuse off).
  assert.deepEqual({ ...NEAR_ROW_HOUSE_PALETTE, lit: [...NEAR_ROW_HOUSE_PALETTE.lit] }, { wallA: 0xf2ede4, wallB: 0xc8d0d8, plinth: 0x6f6b64, accent: 0x6f6b64, accentAmount: 0, lit: [0xffe9c4, 0xfff3dc, 0xffe9c4, 0xfff3dc], litChance: 0.4 })
})

test('D5-1 coches: en asfalto, dentro de su solar, a < 64 u, lejos del 踏切, en el suelo', () => {
  assert.ok(plan.cars.length > 100)
  const cross = worldAt(world.crossingT * L, 0)
  for (const c of plan.cars) {
    assert.equal(c.kind, 'car')
    assert.ok(c.front >= NEAR_ROW_LIFE.carInner - 1e-9 && c.front + c.depth <= NEAR_ROW_LIFE.carReach + 1e-9, `coche a ${c.front.toFixed(1)}–${(c.front + c.depth).toFixed(1)}`)
    // The four corners on the same asphalt lot, the paint's strength full: never across a joint.
    const keys = new Set<number>()
    for (const l of [c.front + 0.1, c.front + c.depth - 0.1]) for (const a of [-c.length / 2, c.length / 2]) {
      const w = worldAt(c.s + a, c.side * l)
      const q = parcel!(w.x, w.z, c.side * l, c.s + a)
      assert.equal(q.family, 'asphalt')
      keys.add(q.key)
    }
    assert.equal(keys.size, 1, 'un coche cruza una linde de solar')
    assert.ok(Math.hypot(c.x - cross.x, c.z - cross.z) >= PARCEL.crossingClear)
    // On the ground: the base under the lowest corner, a step a car tolerates.
    assert.ok(c.groundMax - c.groundMin <= NEAR_ROW_LIFE.carStep + 1e-9)
    assert.ok(c.baseY <= c.groundMin && c.baseY >= c.groundMin - 0.1)
    // 2 boxes, ≤ 30 triangles, no light of its own (no 'face' that could be a lamp).
    const tri = c.parts.reduce((n, p) => n + partTriangles(p), 0)
    assert.ok(tri >= 12 && tri <= 30)
  }
  // Every stall lies past the band: no car among the strip's pieces.
  for (const c of plan.cars) assert.ok(c.front > NEAR_ROW.outer.quiet)
  // Only on a lot the ground paints at nearly full weight (the review saw cars on a wash of asphalt over the field):
  // every car's column, and its corners asked at the real weight too (the margin is only ever stricter).
  for (const c of plan.cars) {
    assert.ok(mineralAt(c.s) >= NEAR_ROW_LIFE.carMineral, `coche en s=${c.s.toFixed(0)} con mineral ${mineralAt(c.s).toFixed(2)}`)
    const w = worldAt(c.s, c.side * (c.front + c.depth / 2))
    assert.equal(parcelAt(w.x, w.z, mineralAt(c.s), c.side * (c.front + c.depth / 2), ((c.s % L) + L) % L).family, 'asphalt')
  }
  // `?lots` on or legacy (the integrator may leave D5-3's rule off): its only change of family turns a mineral 畑 by
  // a city stop into gravel — never an asphalt cell into anything else — so every car stands on asphalt in both grounds.
  const urban = cityParcelStops(track.stationMarkers.map((m) => {
    const p = track.pointAt(m.tFraction)
    return { x: p.x, z: p.z, s: m.tFraction * L, district: STATIONS[m.index].theme.district }
  }))
  assert.ok(urban.length > 5)
  for (const c of plan.cars) for (const l of [c.front + 0.1, c.front + c.depth - 0.1]) for (const a of [-c.length / 2, c.length / 2]) {
    const w = worldAt(c.s + a, c.side * l)
    const s = (((c.s + a) % L) + L) % L
    const legacy = parcelAt(w.x, w.z, mineralAt(c.s) * NEAR_ROW_LIFE.carLotMargin, c.side * l, s)
    const lots5 = parcelAt(w.x, w.z, mineralAt(c.s) * NEAR_ROW_LIFE.carLotMargin, c.side * l, s, 0, { urban })
    assert.equal(legacy.family, 'asphalt')
    assert.equal(lots5.family, 'asphalt')
  }
  // B4, what this test can say: a stall is asked a third to a half of the time. How many cars the GAME parks is
  // NOT measured here — node's world is not the game's (it has no Scenery houses' live keep-outs as the game
  // builds them, and it never reaches the 46k cap: 607 cars here against 324 in the game, data-nearRow), so the
  // per-station counts of this plan describe nothing on screen. The cap's own choice is tested below on its own.
  assert.ok(NEAR_ROW_LIFE.carShare >= 1 / 3 && NEAR_ROW_LIFE.carShare <= 0.5)
  // The game's own car audit (data-near-row-audit 'car-*') says the same on this plan.
  assert.deepEqual(nearRowCarAudit(track, plan.cars, parcel), { crossing: 0, lot: 0 })
  // A low weight holds no car: the same ring with the weight under the threshold everywhere parks none.
  const low = nearRowPlan(track, world, worldStream('near-row'), undefined, { ...life, dress: worldStream('near-row-dress'), carRand: worldStream('near-row-cars'), lotsPossible: (s) => Math.min(NEAR_ROW_LIFE.carMineral - 0.05, mineralAt(s)) >= NEAR_ROW_LIFE.carMineral })
  assert.equal(low.cars.length, 0)
  // `?parcels=off` paints no lot, so nearRow.ts asks no parcel and no column can hold a lot.
  const nr = src('game', 'nearRow.ts')
  assert.match(nr, /parcel: GFX\.parcels \? /)
  assert.match(nr, /lotsPossible: \(s\) => GFX\.parcels && mineralAt\(s\) >= NEAR_ROW_LIFE\.carMineral/)
  const none = nearRowPlan(track, world, worldStream('near-row'), undefined, { ...life, dress: worldStream('near-row-dress'), carRand: worldStream('near-row-cars'), parcel: undefined, lotsPossible: () => false })
  assert.equal(none.cars.length, 0)
})

test('D5-1 presupuesto (B5b): los triángulos que la malla recibe, contados en node con la función del builder, son la previsión del plan — coches incluidos — y caben en 46k', () => {
  // emitNearRowPart is the function nearRow.ts writes the fused mesh with; emittedTriangles runs it into a counter.
  // Every part of the dressed plan and every car: what is written equals partTriangles, the plan's forecast, and
  // the season split equals partSeasonTriangles (the buffers are sized from it). The houses' unit box is the
  // builder's own floorless index list over three's BoxGeometry: PART_TRIANGLES.facade per instance.
  let facade = 0
  let fused = 0
  let parts = 0
  const box = new THREE.BoxGeometry(1, 1, 1)
  const perHouse = floorlessIndex(box.groups, box.getIndex()!).length / 3
  assert.equal(perHouse, PART_TRIANGLES.facade)
  for (const p of [...plan.pieces, ...plan.cars]) for (const part of p.parts) {
    if (part.facade) {
      facade += perHouse
      assert.equal(partTriangles(part), perHouse)
      continue
    }
    const e = emittedTriangles(p, part)
    const n = e.roof + e.pine + e.scrub + e.none
    assert.equal(n, partTriangles(part), `pieza ${p.index} (${p.kind}) parte ${part.shape}: ${n} emitidos, ${partTriangles(part)} previstos`)
    // And per season: Fused reserves each season's range from partSeasonTriangles — a face in the wrong one overflows it.
    assert.deepEqual(e, partSeasonTriangles(part), `pieza ${p.index} (${p.kind}) parte ${part.shape}: reparto por estación`)
    fused += n
    parts++
  }
  assert.ok(parts > 5000)
  assert.deepEqual(plan.triangles, { facade, fused })
  const sr = src('game', 'nearRow.ts')
  assert.match(sr, /emitNearRowPart\(fused, piece, part\)/)
  assert.match(sr, /geo\.setIndex\(floorlessIndex\(box\.groups, box\.getIndex\(\)!\)\)/)
  const report = nearRowReportOf(plan, { meshes: 2, shadowCasters: 0, textures: 0, emissiveMaterials: 1, triangles: facade + fused, houseTriangles: facade })
  assertNearRowBudget(report)
  assert.ok(report.triangles <= 46_000 && report.houseTriangles <= 15_000, `${report.triangles} tri`)
  assert.equal(NEAR_ROW_BUDGET.triangles, 46_000)
  assert.equal(NEAR_ROW_BUDGET.emissiveMaterials, 1)
  assert.equal(NEAR_ROW_BUDGET.draws, 2)
  // A plan over 46k throws (dev) and reports (production).
  assert.throws(() => assertNearRowBudget({ ...report, triangles: 46_001 }))
  assert.throws(() => assertNearRowBudget({ ...report, emissiveMaterials: 2 }))
  assert.throws(() => enforceNearRowBudget({ ...report, triangles: 50_000 }, true))
  let told = ''
  enforceNearRowBudget({ ...report, triangles: 50_000 }, false, (m) => (told = m))
  assert.match(told, /PRESUPUESTO EXCEDIDO/)
  // The builder reports what it built, measured on its meshes (index.count / 3 × instances).
  assert.match(sr, /const report = nearRowReportOf\(plan, measureNearRowMeshes\(built\)\)/)
  assert.match(sr, /geo\.index \? geo\.index\.count : geo\.getAttribute\('position'\)\.count\) \/ 3/)
  assert.match(sr, /enforceNearRowBudget\(report, import\.meta\.env\.DEV\)/)
  // No pass, no change: the walk alone stays where it was (≈ 32k).
  assert.ok(today.triangles.facade + today.triangles.fused < 34_000)
})

test('B4: con el tope de 46k forzado, se quedan los coches de la banda más cercana a una estación, y el reparto no depende del orden del anillo', () => {
  const markersS = STATIONS.map((_, i) => track.markerFor(i).tFraction * L)
  const nearest = (s: number) => {
    let best = Infinity
    for (const m of markersS) {
      let d = (s - m) % L
      if (d > L / 2) d -= L
      if (d < -L / 2) d += L
      best = Math.min(best, Math.abs(d))
    }
    return best
  }
  const bandOf = (s: number) => Math.min(NEAR_ROW_LIFE.carStationBands, Math.floor(nearest(s) / NEAR_ROW_LIFE.carStationBand))
  const cars = plan.cars
  const triOf = (c: (typeof cars)[number]) => c.parts.reduce((n, p) => n + partTriangles(p), 0)
  const all = cars.reduce((n, c) => n + triOf(c), 0)
  // Every band is represented in the plan, so a cap can cut between them.
  const bands = new Set(cars.map((c) => bandOf(c.s)))
  assert.ok(bands.size >= 2, `bandas: ${[...bands].join(',')}`)
  // Room for everything: everything stays.
  assert.equal(nearRowCarKeep(cars, markersS, L, all).size, cars.length)
  assert.equal(nearRowCarKeep(cars, markersS, L, 0).size, 0)
  // Room for a third: what stays is exactly the nearest bands, and the band it cuts in is the only partial one.
  const room = Math.floor(all / 3)
  const keep = nearRowCarKeep(cars, markersS, L, room)
  const used = [...keep].reduce((n, c) => n + triOf(c), 0)
  assert.ok(used <= room && used > room - 30, `${used} de ${room}`)
  const keptMax = Math.max(...[...keep].map((c) => bandOf(c.s)))
  for (const c of cars) {
    const b = bandOf(c.s)
    if (b < keptMax) assert.ok(keep.has(c), `coche de la banda ${b} fuera con la ${keptMax} dentro`)
    if (b > keptMax) assert.ok(!keep.has(c), `coche de la banda ${b} dentro antes que la ${keptMax}`)
  }
  // The ring's order does not choose: reversed, rotated and interleaved lists keep the same cars.
  const key = (set: Set<(typeof cars)[number]>) => [...set].map((c) => `${c.side}|${c.s.toFixed(3)}|${c.front.toFixed(3)}`).sort().join(';')
  const want = key(keep)
  const half = Math.floor(cars.length / 2)
  for (const order of [[...cars].reverse(), [...cars.slice(half), ...cars.slice(0, half)], cars.filter((_, i) => i % 2).concat(cars.filter((_, i) => !(i % 2)))]) {
    assert.equal(key(nearRowCarKeep(order, markersS, L, room)), want)
  }
  // Inside the cut band the choice is the stall's hash, not the start of the loop: the kept cars of that band
  // are spread over more than one station.
  const cut = [...keep].filter((c) => bandOf(c.s) === keptMax)
  if (cut.length > 0 && cut.length < cars.filter((c) => bandOf(c.s) === keptMax).length) {
    const stops = new Set(cut.map((c) => markersS.findIndex((m) => Math.abs(m - c.s) <= nearest(c.s) + 1e-6 || Math.abs(Math.abs(m - c.s) - L) <= nearest(c.s) + 1e-6)))
    assert.ok(stops.size >= 3, `la banda cortada solo en ${stops.size} estaciones`)
  }
  // A cap that falls inside the second band: the whole nearest band stays, then part of the next, nothing farther.
  const band0 = cars.filter((c) => bandOf(c.s) === 0)
  const band1 = cars.filter((c) => bandOf(c.s) === 1)
  assert.ok(band0.length > 0 && band1.length > 1)
  const room2 = band0.reduce((n, c) => n + triOf(c), 0) + Math.floor(band1.reduce((n, c) => n + triOf(c), 0) / 2)
  const keep2 = nearRowCarKeep(cars, markersS, L, room2)
  for (const c of band0) assert.ok(keep2.has(c))
  const kept1 = band1.filter((c) => keep2.has(c)).length
  assert.ok(kept1 > 0 && kept1 < band1.length, `${kept1} de ${band1.length} en la segunda banda`)
  for (const c of cars) if (bandOf(c.s) > 1) assert.ok(!keep2.has(c))
  // The builder chooses with this function.
  assert.match(src('game', 'nearRowLayout.ts'), /const keep = nearRowCarKeep\(cars, markersS, L, NEAR_ROW\.maxTriangles - triFacade - triFused\)/)
})

test('B5a: el 物置 bajo que deja la línea a la torre lleva las tres partes del paseo, y el aderezo no rompe una pieza de otra forma', () => {
  const host = plan.pieces.find((p) => p.kind === 'house')!
  for (const sign of [true, false]) {
    const q = iconLowShed(host, sign, 3)
    assert.deepEqual(q.parts.map((x) => x.shape), ['box', 'face', 'mono'])
    // The door stands on the body's near face, off it by a hair (no shared plane), inside the body's length.
    assert.ok(q.parts[1].out0 < q.parts[0].out0 && q.parts[0].out0 - q.parts[1].out0 <= 0.02)
    assert.ok(q.parts[1].along0 >= q.parts[0].along0 && q.parts[1].along1 <= q.parts[0].along1)
    // The dress reshapes it without a TypeError (the game did not start) and keeps three parts.
    const d = dressOther(q, [0.1, 0.9, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
    assert.equal(d.parts.length, 3)
    for (const part of d.parts) assert.ok(Number.isFinite(part.y1) && part.colour !== undefined)
  }
  // A shed of any other shape (a pass that hands over two parts) comes out whole, untouched.
  const two = iconLowShed(host, false, 0)
  two.parts = [two.parts[0], two.parts[2]]
  const d2 = dressOther(two, [0.1, 0.9, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
  assert.equal(d2.parts, two.parts)
  // The icon pass builds its shed with this function.
  assert.match(src('game', 'nearRowLayout.ts'), /const lowShed = \(\): NearRowPiece => iconLowShed\(p, sign, i\)/)
})

test('B2: de noche la pared de las casas vestidas baja con la lámpara por uniform, solo con el aderezo y su fusible nocturno', () => {
  assert.equal(nearRowWallNightScalar(0, true), 1)
  assert.equal(nearRowWallNightScalar(1, true), NEAR_ROW_WALL_NIGHT)
  assert.equal(nearRowWallNightScalar(2, true), NEAR_ROW_WALL_NIGHT)
  assert.equal(nearRowWallNightScalar(-1, true), 1)
  assert.equal(nearRowWallNightScalar(1, false), 1)
  assert.ok(NEAR_ROW_WALL_NIGHT > 0 && NEAR_ROW_WALL_NIGHT < 1)
  const nr = src('game', 'nearRow.ts')
  // Two uniforms, written from their noon copies, only inside setNearRowLamp (which returns while the lamp stands still).
  assert.match(nr, /if \(GFX\.rowLife && GFX\.rowNightLit\) \{\n\s+const u = material\.userData\.facadeUniforms/)
  assert.match(nr, /if \(lamp === rowNight\.shown\) return/)
  assert.match(nr, /w\.a\.copy\(w\.a0\)\.multiplyScalar\(k\)/)
  assert.equal((nr.match(/multiplyScalar\(k\)/g) ?? []).length, 2)
  // Winter: Game hands a lamp of 0 (no darkening on the snow), as for the fused pieces.
  assert.match(src('game', 'Game.ts'), /setNearRowLamp\(this\.season === 'winter' \? 0 : this\.dayNight\.lampFactor\)/)
  // A lean-to keeps its facade wall and its windows, never lit.
  let leanTos = 0
  for (const h of houses) for (const part of h.parts) if (part.unlit) {
    assert.ok(part.facade)
    leanTos++
  }
  assert.ok(leanTos > 10, `${leanTos} 下屋`)
  assert.match(nr, /life\.lit && !part\.unlit \? FABRIC_NIGHT_ENERGY\.other : 0/)
})

test('D5-1 casas de Scenery (A5-B): vuelven a sus tonos publicados, sin fusible, con los mismos dados', () => {
  const sc = src('game', 'Scenery.ts')
  assert.match(sc, /const wallTones = \[0xcfc4b0, 0xbfb6a6, 0xd8d2c4, 0xa89c8a, 0xc4b8b0, 0xb0a898, 0xd6cbb2\]/)
  assert.match(sc, /const roofTones = \[0x3a4453, 0x46424a, 0x54423a, 0x3d4a42, 0x424b58, 0x5a3a30, 0x2e3a4e\]/)
  assert.doesNotMatch(sc, /GFX\.rowLife/)
  assert.match(sc, /walls\.setColorAt\(iWall, tint\.setHex\(wallTone\)\.multiplyScalar\(1\.2\)\)/)
  assert.match(sc, /walls\.setColorAt\(iWall, tint\.setHex\(wallTone\)\.multiplyScalar\(1\.14\)\)/)
  // The dice: the slot is picked by the same draw from a table of the same length.
  assert.match(sc, /const wallTone = wallTones\[Math\.floor\(this\.rngHouses\(\) \* wallTones\.length\)\]/)
  assert.match(sc, /const roofTone = roofTones\[Math\.floor\(this\.rngHouses\(\) \* roofTones\.length\)\]/)
})
