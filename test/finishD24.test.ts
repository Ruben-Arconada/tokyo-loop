import test from 'node:test'
import assert from 'node:assert/strict'
import { Track, groundHeightAt } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { makeStationKitParams, planStationKit, stationKitRngs } from '../src/game/stationKitRecipe.ts'
import { CONTRACT_DOOR_ZS, recordStation, type KitPiece } from '../src/game/stationKitContract.ts'
import { family as terminal } from '../src/game/stationkit/terminal.ts'
import {
  AmbienceTrack,
  DISTRICT_AMBIENCE,
  GREEN_CHROMA_KEEP,
  NARA_CHROMA_KEEP,
  NIGHT_GROUND_CITY,
  STATION_GROUND_TONE,
  STATION_GROUND_TONE_RC,
  CORRIDOR_GRASS,
  GroundToneSwap,
  groundToneSet,
  nightGroundTint,
  chromaScaled,
  groundPulls,
  darkGroundSoak,
  rgb,
  type RGB,
} from '../src/game/zoneAmbience.ts'
import { WET } from '../src/game/trackBed.ts'
import { TERRAIN_ALBEDO, applyGroundTone, relAlbedo, writeGroundTone } from '../src/game/terrainArt.ts'
import { seasonalColor, type Season } from '../src/game/Seasons.ts'

// ————————————————————————————————————————————————————————————————
// D2-4, the finish of the release candidate: what the blind test saw and
// these three fixes answer. Each is behind its own URL fuse (gfxFlags.ts);
// under node the defaults run, so this is the fixed build.
// ————————————————————————————————————————————————————————————————

const track = new Track()

function recordTerminal(id: string) {
  const plan = planStationKit([terminal])
  const entry = plan.find((e) => e && STATIONS[e.index].id === id)!
  const station = STATIONS[entry.index]
  const side = station.doorSide === 'left' ? 1 : -1
  const railY = track.pointAt(track.markerFor(entry.index).tFraction).y
  const rng = stationKitRngs().get(entry.index) ?? (() => 0.5)
  const params = makeStationKitParams(entry, (x) => groundHeightAt(railY, side * x) - railY, rng, CONTRACT_DOOR_ZS)
  return recordStation(entry.recipe, params)
}

/** x extent of a piece in the x–y plane, rotation about z included. */
function xSpan(p: KitPiece): [number, number] {
  const c = Math.abs(Math.cos(p.rot[2]))
  const s = Math.abs(Math.sin(p.rot[2]))
  const half = (p.size[0] * c + p.size[1] * s) / 2
  return [p.center[0] - half, p.center[0] + half]
}

test('Tokio y Otaru (truss-gable): una sola cubierta, sin hueco bajo el lucernario', () => {
  for (const id of ['tokyo', 'otaru']) {
    const rec = recordTerminal(id)
    // The two corrugated sheets: roof pieces, not glowing, longer than the platform, tilted.
    const sheets = rec.own.filter((p) => p.role === 'roof' && !p.glow && p.size[2] > 60 && Math.abs(p.rot[2]) > 0.05)
    assert.equal(sheets.length, 2, `${id}: dos faldones`)
    const spans = sheets.map(xSpan).sort((a, b) => a[0] - b[0])
    // From the platform the two slopes must meet: the RC left the monitor's
    // pale underside visible between them over 1.7 u (7.55 → 9.25).
    assert.ok(spans[1][0] - spans[0][1] < 0.05, `${id}: hueco de ${(spans[1][0] - spans[0][1]).toFixed(2)} u entre faldones`)
  }
})

test('el banco de la familia terminal ya no es la «cuña naranja»: asiento frío sobre patas claras', () => {
  const rec = recordTerminal('tokyo')
  // The bench seat: 0.6 × 0.06 × 2.3 at x 10.6.
  const seats = rec.own.filter((p) => Math.abs(p.size[0] - 0.6) < 1e-6 && Math.abs(p.size[2] - 2.3) < 1e-6 && Math.abs(p.center[0] - 10.6) < 1e-6)
  assert.equal(seats.length, 2)
  for (const s of seats) {
    const c = rgb(s.color)
    // Not warm: blue ≥ red (the RC's 0x6b4a32 was r 0.42, b 0.20).
    assert.ok(c.b >= c.r, `asiento ${s.color.toString(16)} sigue siendo cálido`)
  }
})

test('noche de ciudad: business y downtown bajan, youth (Dōtonbori) y el resto no', () => {
  assert.equal(DISTRICT_AMBIENCE.business.groundNight, NIGHT_GROUND_CITY)
  assert.equal(DISTRICT_AMBIENCE.downtown.groundNight, NIGHT_GROUND_CITY)
  for (const d of ['youth', 'shitamachi', 'green', 'bay']) assert.equal(DISTRICT_AMBIENCE[d].groundNight, 1, d)
  assert.ok(NIGHT_GROUND_CITY > 0 && NIGHT_GROUND_CITY < 1)
})

test('groundNightAt es exactamente el groundNight del muestreo completo', () => {
  const amb = new AmbienceTrack(
    track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })),
  )
  for (let i = 0; i <= 400; i++) {
    const t = i / 400
    const full = amb.sample(t).groundNight
    assert.ok(Math.abs(amb.groundNightAt(t) - full) < 1e-12, `t=${t}`)
  }
  // At Nagoya and at Dōtonbori themselves.
  const at = (id: string) => amb.groundNightAt(track.markerFor(STATIONS.findIndex((s) => s.id === id)).tFraction)
  assert.equal(at('nagoya'), NIGHT_GROUND_CITY)
  assert.equal(at('dotonbori'), 1)
})

test('la lluvia sigue oscureciendo el suelo de ciudad: misma caída de albedo, continua, sin salto', () => {
  for (const soaked of [WET.ground, WET.embankment]) {
    // Untouched districts: exactly the RC's multiplier.
    assert.equal(darkGroundSoak(soaked, 1), soaked)
    // The albedo the rain takes away is the same on the darker ground, while above the floor.
    for (const share of [0.9, 0.7, 0.5, NIGHT_GROUND_CITY]) {
      const s = darkGroundSoak(soaked, share)
      if (s > 0.2 + 1e-9) assert.ok(Math.abs(share * (1 - s) - (1 - soaked)) < 1e-9, `share ${share}`)
      // And the contrast (wet/dry ratio) never gets weaker.
      assert.ok(s <= soaked)
    }
    // Continuous as the night falls (share goes 1 → NIGHT_GROUND_CITY).
    let prev = darkGroundSoak(soaked, 1)
    for (let k = 1; k <= 100; k++) {
      const share = 1 + (NIGHT_GROUND_CITY - 1) * (k / 100)
      const s = darkGroundSoak(soaked, share)
      assert.ok(Math.abs(s - prev) < 0.02, `salto en share ${share}`)
      prev = s
    }
  }
})

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const lum = (c: RGB) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
const chroma = (c: RGB) => {
  const l = [lin(c.r), lin(c.g), lin(c.b)]
  return Math.max(...l) - Math.min(...l)
}

test('verde de Nara: mismo valor, menos croma, el mismo peso', () => {
  const tone = STATION_GROUND_TONE.nara
  const was = rgb(0x66903a)
  assert.ok(Math.abs(lum(tone.albedo) - lum(was)) / lum(was) < 0.005, 'luminancia conservada')
  assert.ok(Math.abs(chroma(tone.albedo) / chroma(was) - NARA_CHROMA_KEEP) < 0.02, 'croma escalado')
  assert.equal(tone.weight, 0.55)
  assert.equal(tone.mineral, 0, 'orgánico: sigue a las estaciones del año')
})

test('verde de Nishiki: el césped de siempre con menos croma, SIN peso (los matorrales no se mueven)', () => {
  assert.deepEqual(TERRAIN_ALBEDO.corridor, [(CORRIDOR_GRASS >> 16) & 255, (CORRIDOR_GRASS >> 8) & 255, CORRIDOR_GRASS & 255])
  const tone = STATION_GROUND_TONE.nishiki
  assert.ok(tone?.grass)
  // Same kind of ground as the shitamachi district: Scenery's scrub filter compares weights.
  const pulls = groundPulls(tone)
  const plain = groundPulls(DISTRICT_AMBIENCE.shitamachi.groundTone)
  assert.equal(pulls.organic.w, plain.organic.w)
  assert.equal(pulls.mineral.w, plain.mineral.w)
  // And through the shader's arithmetic a corridor-coloured vertex becomes the recoloured grass.
  const org = new Float32Array(4)
  const min = new Float32Array(4)
  writeGroundTone(org, min, 0, pulls.organic, pulls.mineral, 1)
  const c = relAlbedo(TERRAIN_ALBEDO.corridor)
  const out = applyGroundTone(c, org, min, 0)
  const want = chromaScaled(CORRIDOR_GRASS, GREEN_CHROMA_KEEP)
  const wantRel = relAlbedo([want.r * 255, want.g * 255, want.b * 255] as unknown as typeof TERRAIN_ALBEDO.corridor)
  for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(out[ch] - wantRel[ch]) < 1e-4, `canal ${ch}: ${out[ch]} vs ${wantRel[ch]}`)
  // Value kept, chroma down.
  const lumRel = (v: readonly number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
  assert.ok(Math.abs(lumRel(out) - lumRel(c)) / lumRel(c) < 0.005)
  assert.ok(Math.max(...out) - Math.min(...out) < (Math.max(...c) - Math.min(...c)) * (GREEN_CHROMA_KEEP + 0.02))
})

// ——— Revision of D2-4 ———

const NIGHT_RING = [0.56, 0.55, 0.7] as const

test('nightGroundTint: la curva del anillo exacta fuera de ciudad, y el soak conserva la caída de albedo también al anochecer', () => {
  for (const night of [0, 0.13, 0.5, 0.87, 1]) {
    const ring = { ...nightGroundTint(NIGHT_RING, night, 1) }
    for (let ch = 0; ch < 3; ch++) assert.equal([ring.r, ring.g, ring.b][ch], 1 + (NIGHT_RING[ch] - 1) * night)
    assert.equal(ring.share, 1)
    const city = { ...nightGroundTint(NIGHT_RING, night, NIGHT_GROUND_CITY) }
    // share is the exact ratio, so dry and wet albedo drops match the ring's.
    assert.ok(Math.abs(city.g - ring.g * city.share) < 1e-12)
    for (const soaked of [WET.ground, WET.embankment]) {
      const s = darkGroundSoak(soaked, city.share)
      if (s > 0.2 + 1e-9) assert.ok(Math.abs(city.g * (1 - s) - ring.g * (1 - soaked)) < 1e-9, `night ${night}`)
    }
  }
})

/** Hue (degrees) of a linear rgb triple. */
function hue(c: readonly number[]) {
  const [r, g, b] = c
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const d = mx - mn
  if (d === 0) return 0
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return h < 0 ? h + 360 : h
}

function stationPulls(id: string) {
  const amb = new AmbienceTrack(
    track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })),
  )
  const z = amb.sample(track.markerFor(STATIONS.findIndex((s) => s.id === id)).tFraction)
  return { green: { ...z.groundOrganic }, dry: { ...z.groundOrganicDry }, mineral: { ...z.groundMineral } }
}

function shade(season: Season, pull: { r: number; g: number; b: number; w: number }, mineral: { r: number; g: number; b: number; w: number }) {
  const c = relAlbedo(TERRAIN_ALBEDO.corridor)
  const sc = seasonalColor('terrain', season, 0, c[0], c[1], c[2])
  const org = new Float32Array(4)
  const min = new Float32Array(4)
  writeGroundTone(org, min, 0, pull, mineral, 1)
  return applyGroundTone([sc.r, sc.g, sc.b], org, min, 0)
}

test('otoño de Nara y Nishiki: el suelo es el de la RC (el tirón verde volvía salmón la paja)', () => {
  assert.equal(groundToneSet('spring'), 'green')
  assert.equal(groundToneSet('summer'), 'green')
  assert.equal(groundToneSet('autumn'), 'dry')
  assert.equal(groundToneSet('winter'), 'dry')
  // The dry set is the release candidate's table exactly.
  assert.deepEqual(STATION_GROUND_TONE_RC.nara.albedo, rgb(0x66903a))
  assert.equal(STATION_GROUND_TONE_RC.nishiki, undefined)
  for (const id of ['nara', 'nishiki']) {
    const p = stationPulls(id)
    const rc = groundPulls(STATION_GROUND_TONE_RC[id] ?? DISTRICT_AMBIENCE.shitamachi.groundTone).organic
    for (const k of ['r', 'g', 'b', 'w'] as const) assert.ok(Math.abs(p.dry[k] - rc[k]) < 1e-12, `${id}.${k}`)
    // What the finding measured: the green set on autumn's straw turns it towards red…
    const plain = shade('autumn', groundPulls(DISTRICT_AMBIENCE.shitamachi.groundTone).organic, p.mineral)
    const wrong = shade('autumn', p.green, p.mineral)
    const right = shade('autumn', p.dry, p.mineral)
    const rcShade = shade('autumn', rc, p.mineral)
    assert.ok(hue(wrong) < hue(rcShade) - 2, `${id}: el verde en otoño gira ${(hue(rcShade) - hue(wrong)).toFixed(1)}° hacia el rojo`)
    // …and the dry set is the RC to the bit (hue within a hair of the plain straw on Nishiki).
    for (let ch = 0; ch < 3; ch++) assert.equal(right[ch], rcShade[ch])
    if (id === 'nishiki') assert.ok(Math.abs(hue(right) - hue(plain)) < 0.5)
  }
})

test('GroundToneSwap: guarda solo lo que difiere, cambia de juego una vez y vuelve exacto', () => {
  const live = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8])
  const dry = new Float32Array([1, 2, 9, 4, 5, 6, 7, 0])
  const swap = new GroundToneSwap(live, dry)
  assert.equal(swap.size, 2)
  assert.equal(swap.apply('green'), false, 'ya está en verde')
  assert.equal(swap.apply('dry'), true)
  assert.deepEqual([...live], [...dry])
  assert.equal(swap.apply('dry'), false)
  assert.equal(swap.apply('green'), true)
  assert.deepEqual([...live], [1, 2, 3, 4, 5, 6, 7, 8])
  // Identical sets (?greentone=legacy): nothing kept, nothing ever uploaded.
  const same = new GroundToneSwap(new Float32Array([1, 2]), new Float32Array([1, 2]))
  assert.equal(same.size, 0)
  assert.equal(same.apply('dry'), false)
})
