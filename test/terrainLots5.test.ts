import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  OCC_WORDS,
  PARCEL,
  PARCEL_ALBEDO,
  PARCEL_LOTS5,
  PARCEL_SEQ,
  PARCEL_TONES,
  RIBBON_PITCH,
  URBAN_DISTRICTS,
  RIBBON_EDGE,
  cityParcelStops,
  urbanUniform,
  URBAN_SLOTS,
  isOccupied,
  isOccupiedBytes,
  occupancyBytes,
  parcelAt,
  parcelGlsl,
  parcelGlslFast,
  OCC_SALT,
  OCC_TEX_W,
  occTexRow,
  PARCEL_BIAS,
  NEAR_ROW_LEFT,
  NEAR_ROW_RIGHT,
  parcelOccupancy,
  urbanCellXZ,
  urbanSlots,
  type UrbanStop,
} from '../src/game/terrainArt.ts'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { srgbToLinear } from '../src/game/trackBed.ts'

// ————————————————————————————————————————————————————————————————
// D5-3, the fifth design meeting: the occupancy table as a texture (the
// optimisation, `?parcelfast`) and the declared change of the lots (`?lots`).
// parcelAt stays the twin of the shader; what D5-1 reads from it — the
// lattice, the family dice and the ribbon's asphalt/gravel decision — does
// not move.
// ————————————————————————————————————————————————————————————————

const track = new Track()
const L = track.getLength()
const ALL = track.stationMarkers.map((m) => {
  const p = track.pointAt(m.tFraction)
  return { id: STATIONS[m.index].id, place: STATIONS[m.index].placeId, x: p.x, z: p.z, s: m.tFraction * L, district: STATIONS[m.index].theme.district }
})
const STOPS: UrbanStop[] = cityParcelStops(ALL)
const MATERIAL = readFileSync(new URL('../src/game/terrainMaterial.ts', import.meta.url), 'utf8')

test('ocupación D5-3: los bytes de la textura dicen lo mismo que la tabla (bit a bit, en cualquier anfitrión)', () => {
  const pts: [number, number][] = []
  for (let i = 0; i < 3000; i++) pts.push([(i % 60) * 33.1 - 1000, Math.floor(i / 60) * 29.7 - 700])
  const { occ } = parcelOccupancy(pts)
  const bytes = occupancyBytes(occ)
  assert.equal(bytes.length, OCC_WORDS * 4)
  for (let key = 0; key < 200000; key += 7) assert.equal(isOccupiedBytes(bytes, key), isOccupied(occ, key))
  // Little-endian by construction, written out explicitly.
  const one = new Uint32Array(OCC_WORDS)
  one[5] = 0x80402010
  const b = occupancyBytes(one)
  assert.deepEqual([...b.subarray(20, 24)], [0x10, 0x20, 0x40, 0x80])
})

test('ocupación D5-3: la textura es la de la regla 5 del cascarón (sin mips, Nearest, datos) y publica sus bytes', () => {
  for (const k of ['THREE.NearestFilter', 'tex.generateMipmaps = false', 'THREE.NoColorSpace', "get: () => {", 'occupancyHalf(emb)', "Object.defineProperty(mat.userData, 'worldBytes'"]) {
    assert.ok(MATERIAL.includes(k), k)
  }
  // BOTH routes publish the table (the review of the integrated train): where it travels — shader text or
  // texture — is an optimisation, so `?parcelfast=legacy` gives the same world hash as the fast path.
  assert.ok(MATERIAL.includes('if (GFX.parcels) {\n    // The table is world data'))
  assert.ok(!MATERIAL.includes('if (fast) {\n    // The table is world data'))
})

test('lots D5-3: parcelAt sin `urban` es el de hoy; con él, solo los dos 畑 por mineral junto a una parada de ciudad cambian', () => {
  const R = PARCEL_LOTS5.urbanRadius
  let changed = 0
  let checked = 0
  const near = (x: number, z: number) => STOPS.some((s) => Math.hypot(s.x - x, s.z - z) < R + 60)
  // 10 000 points of the world grid round the city stops and away from them, at several mineral weights.
  for (let i = 0; i < 10000; i++) {
    const st = STOPS[i % STOPS.length]
    const a = (i * 2.399963) % (2 * Math.PI)
    const r = 40 + ((i * 37) % 520)
    const x = st.x + Math.cos(a) * r
    const z = st.z + Math.sin(a) * r
    const mineral = [0, 0.2, 0.35, 0.55, 0.8, 0.9][i % 6]
    const before = parcelAt(x, z, mineral)
    const after = parcelAt(x, z, mineral, undefined, undefined, 0, { urban: STOPS })
    checked++
    // The lattice, the cell, its dice and tone never move.
    assert.equal(after.key, before.key)
    assert.equal(after.drawn, before.drawn)
    assert.equal(after.tone, before.tone)
    assert.equal(after.edge, before.edge)
    if (after.family === before.family) continue
    changed++
    // Only the declared rule: a 畑 on ground too mineral for water (a paddy that could not be one, a
    // field the dice drew there, a kitchen 畑 among the lots) → a gravel lot; only near a city stop,
    // and asphalt never appears nor disappears.
    assert.ok(near(x, z), `lejos de toda parada: ${x.toFixed(0)}, ${z.toFixed(0)}`)
    assert.ok(before.family === 'field' && after.family === 'gravel' && ['paddy', 'field'].includes(before.drawn), `${before.drawn}/${before.family} → ${after.family}`)
  }
  assert.ok(changed > 300 && checked === 10000, `${changed} cambiadas`)
  // On the ribbon: same lattice and the asphalt/gravel decision of every cell is the same (D5-1 parks on it).
  for (let s = 0; s < L; s += 3.7) {
    for (const lat of [12, -30, 55, -78]) {
      for (const mineral of [0.35, 0.9]) {
        const b = parcelAt(0, 0, mineral, lat, s)
        const a = parcelAt(0, 0, mineral, lat, s, 0, { urban: STOPS })
        assert.equal(a.key, b.key)
        assert.equal(a.family === 'asphalt', b.family === 'asphalt')
        if (a.family !== b.family) assert.ok(a.family === 'gravel' && b.family === 'field')
      }
    }
  }
})

test('lots D5-3: ningún 畑 por mineral al pie del andén de Tokio (la regla del acta, en la cinta y en el plano)', () => {
  const tokyo = STOPS.find((s) => s.s === ALL.find((a) => a.place === 'tokyo')!.s)!
  assert.ok(tokyo, 'Tokio es una parada de ciudad')
  for (let s = -250; s <= 250; s += 2.1) {
    for (const lat of [-80, -60, -40, -20, 20, 40, 60, 80]) {
      const p = parcelAt(0, 0, 0.9, lat, (tokyo.s + s + L) % L, 0, { urban: STOPS })
      assert.notEqual(p.family, 'field', `s ${s} lateral ${lat}`)
      const q = parcelAt(tokyo.x + s, tokyo.z + lat, 0.9, undefined, undefined, 0, { urban: STOPS })
      assert.notEqual(q.family, 'field', `x ${s} z ${lat}`)
    }
  }
})

test('lots D5-3: el sombreador mira las paradas más cercanas al ojo y nunca le falta una que decida', () => {
  // A drawn cell is within the fade (250 u) of the eye; its reference point within ~20 u of the
  // fragment; a stop counts within urbanRadius of it; the slots are re-sorted every 20 u (×√2).
  // A ribbon cell is asked along the track, so its fragment can also stand up to RIBBON_EDGE off it
  // (the review of D5-3: the reach once forgot the ribbon's lateral).
  const reach = (s: UrbanStop) => PARCEL.fadeFar + RIBBON_EDGE + 20 + s.r! + 20 * Math.SQRT2
  let worst = 0
  function check(x: number, z: number) {
    const slots = urbanSlots(STOPS, x, z)
    let n = 0
    for (const s of STOPS) {
      if (Math.hypot(s.x - x, s.z - z) > reach(s) + 1e-6) continue
      n++
      let found = false
      for (let k = 0; k < URBAN_SLOTS; k++) if (slots[k * 4] === Math.fround(s.x) && slots[k * 4 + 1] === Math.fround(s.z)) found = true
      assert.ok(found, `fuera del uniforme en (${x}, ${z})`)
    }
    worst = Math.max(worst, n)
  }
  // Check every possible overlap, even off the tracks. A nonempty intersection
  // of discs contains a centre or the crossing of two circles. Both orders
  // of each pair give both crossings.
  for (const a of STOPS) {
    check(a.x, a.z)
    for (const b of STOPS) {
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
      const ra = reach(a), rb = reach(b)
      if (!d || d > ra + rb || d < Math.abs(ra - rb)) continue
      const u = (ra * ra - rb * rb + d * d) / (2 * d)
      const v = Math.sqrt(Math.max(0, ra * ra - u * u))
      check(a.x + (u * dx - v * dz) / d, a.z + (u * dz + v * dx) / d)
    }
  }
  for (let i = 0; i < 4000; i++) {
    const p = track.pointAt(i / 4000)
    for (const [dx, dz] of [[0, 0], [120, 0], [-120, 0], [0, 120], [0, -120]]) {
      check(p.x + dx, p.z + dz)
    }
  }
  assert.ok(worst <= URBAN_SLOTS, `${worst} paradas a su alcance`)
  // The text asks a cell by the same reference point as urbanCell.
  const plane = parcelGlslFast(false, false, true).color
  const emb = parcelGlslFast(true, false, true).color
  assert.ok(emb.includes(`terrPUrban((pCell + 0.5) * ${RIBBON_PITCH.toFixed(6)} - (vTerrLat < 0.0 ? ${(0.5 * RIBBON_PITCH).toFixed(6)} : 0.0))`))
  assert.ok(plane.includes('terrPUrban(vec2(((pCell + 0.5) * pWP + pWO) * '))
  const [x, z] = urbanCellXZ(3, 7)
  const wp = PARCEL.pitchMin + PARCEL.pitchSpan * ((3 * PARCEL_SEQ.gold) % 1)
  assert.ok(Number.isFinite(x + z + wp))
})

test('lots D5-3: el asfalto baja del balasto sin ser un agujero, y ningún color nuevo roza una señal', () => {
  const lum = (c: readonly number[]) => 0.2126 * srgbToLinear(c[0]) + 0.7152 * srgbToLinear(c[1]) + 0.0722 * srgbToLinear(c[2])
  // Today's asphalt (the luma 144–173 plate) against the new one: well below, never black.
  assert.ok(lum(PARCEL_LOTS5.asphalt) < 0.6 * lum(PARCEL_ALBEDO.asphalt))
  assert.ok(lum(PARCEL_LOTS5.asphalt) > 0.03)
  // ± per lot, and each lot's tones: the darkest lot still above a pit.
  const darkest = lum(PARCEL_LOTS5.asphalt) * (1 - PARCEL_LOTS5.lotSpread) * Math.min(...PARCEL_TONES)
  assert.ok(darkest > 0.02, `${darkest}`)
  // The curb and the stalls read against it.
  assert.ok(lum(PARCEL_LOTS5.curb) > 2.5 * lum(PARCEL_LOTS5.asphalt) && lum(PARCEL_LOTS5.stall) > 4 * lum(PARCEL_LOTS5.asphalt))
})

test('lots D5-3: una parada de ciudad no se come el barrio verde o de bahía de al lado (Karuizawa, Chiba y Kagoshima)', () => {
  const R = PARCEL_LOTS5.urbanRadius
  // Every city stop reaches at most urbanRadius, and never more than urbanShare of the way to a station of another district.
  for (const st of STOPS) {
    assert.ok(st.r! <= R && st.r! > 0)
    for (const o of ALL) if (!URBAN_DISTRICTS.includes(o.district)) assert.ok(st.r! <= PARCEL_LOTS5.urbanShare * Math.hypot(o.x - st.x, o.z - st.z) + 1e-9)
  }
  // Tokyo keeps its full reach (its 畑 at the foot of the platform is the one the acta names).
  const tokyo = ALL.find((a) => a.place === 'tokyo')!
  assert.equal(STOPS.find((s) => s.s === tokyo.s)!.r, R)
  // Across the seam Nagoya now borders Kagoshima Bay. Its radius must end before the bay.
  const bay = ALL[ALL.length - 1]
  assert.equal(bay.place, 'kagoshima')
  assert.equal(STOPS.find((s) => s.s === 0)!.r, PARCEL_LOTS5.urbanShare * Math.hypot(bay.x - ALL[0].x, bay.z - ALL[0].z))
  // Within 150 u of Karuizawa (296 u from Fukuoka) and of Kamakura (296 u from Kawasaki), on the
  // plane and on the ribbon, no cell changes family.
  for (const id of ['karuizawa', 'kamakura', 'kagoshima']) {
    const st = ALL.find((a) => a.id === id)!
    let n = 0
    for (let i = 0; i < 4000; i++) {
      const a = (i * 2.399963) % (2 * Math.PI)
      const r = 150 * Math.sqrt(((i * 0.618034) % 1))
      const x = st.x + Math.cos(a) * r
      const z = st.z + Math.sin(a) * r
      for (const mineral of [0.35, 0.6, 0.9]) {
        assert.equal(parcelAt(x, z, mineral, undefined, undefined, 0, { urban: STOPS }).family, parcelAt(x, z, mineral).family, `${id} ${x.toFixed(0)} ${z.toFixed(0)}`)
        n++
      }
    }
    for (let ds = -150; ds <= 150; ds += 1.7) {
      for (const lat of [-80, -50, -20, 20, 50, 80]) {
        const s = (st.s + ds + L) % L
        assert.equal(parcelAt(0, 0, 0.9, lat, s, 0, { urban: STOPS }).family, parcelAt(0, 0, 0.9, lat, s).family, `${id} s ${ds} lat ${lat}`)
      }
    }
    assert.ok(n === 12000)
  }
  // Without the cap (every stop at urbanRadius) Karuizawa did lose fields: the test bites.
  const uncapped = STOPS.map((s) => ({ ...s, r: R }))
  const kz = ALL.find((a) => a.id === 'karuizawa')!
  let lost = 0
  for (let ds = -150; ds <= 150; ds += 1.7) for (const lat of [-80, -50, 50, 80]) if (parcelAt(0, 0, 0.9, lat, (kz.s + ds + L) % L, 0, { urban: uncapped }).family !== parcelAt(0, 0, 0.9, lat, (kz.s + ds + L) % L).family) lost++
  assert.ok(lost > 0)
})

test('lots D5-3: el uniforme de cada superficie dice lo mismo que urbanCell (en la cinta, en los dos sentidos del anillo)', () => {
  const slots = urbanSlots(STOPS, ALL[0].x, ALL[0].z)
  const rib = urbanUniform(slots, true)
  const pla = urbanUniform(slots, false)
  for (let k = 0; k < URBAN_SLOTS; k++) {
    const r = slots[k * 4 + 3]
    assert.equal(rib[k * 4], slots[k * 4 + 2])
    assert.equal(rib[k * 4 + 1], r)
    assert.equal(rib[k * 4 + 2], Math.fround(PARCEL.trackLength - r))
    assert.equal(pla[k * 4], slots[k * 4])
    assert.equal(pla[k * 4 + 2], Math.fround(r * r))
    // A distance along either way round is below r exactly when it is below r or above ring − r.
    for (let d = 0; d < PARCEL.trackLength; d += 13.7) assert.equal(Math.min(d, PARCEL.trackLength - d) < r, d < r || d > PARCEL.trackLength - r)
  }
  // An empty slot never matches.
  const few = urbanSlots(STOPS.slice(0, 2), 0, 0)
  assert.equal(few[2 * 4 + 3], 0)
  const fr = urbanUniform(few, true)
  assert.ok(fr[2 * 4 + 1] === 0 && fr[2 * 4 + 2] > PARCEL.trackLength)
  // The selection is the nearest URBAN_SLOTS, nearest first (no sort, no allocation in the game).
  const edge = (s: UrbanStop) => Math.hypot(s.x - ALL[0].x, s.z - ALL[0].z) - s.r!
  const order = [...STOPS].sort((a, b) => edge(a) - edge(b))
  for (let k = 0; k < URBAN_SLOTS; k++) assert.equal(slots[k * 4 + 2], Math.fround(order[k].s))
})

test('lots D5-3: las paradas se calculan en la construcción, no en un frame, y sin ordenar ni reservar al mover el ojo', () => {
  const cs = MATERIAL.indexOf('const stops = cityStops()')
  const create = MATERIAL.indexOf('export function createTerrainMaterial(')
  assert.ok(cs > create && MATERIAL.indexOf('mat.onBeforeRender = (_renderer, _scene, camera) => updateStopSlots(camera, stops)') > cs)
  assert.ok(MATERIAL.includes("addBuildMs('parcels', performance.now() - t0)"))
  const upd = MATERIAL.slice(MATERIAL.indexOf('function updateStopSlots('), MATERIAL.indexOf('function updateStopSlots(') + 600)
  assert.ok(!/new |\.map\(|\.sort\(|cityStops\(/.test(upd), upd)
})

test('parcelas D5-3: el texto que se compila por defecto (rápido, con lots y sin él) lleva la aritmética de parcelAt', () => {
  // The review of D5-3: the twin test only read the LEGACY text. The same literals, on the three texts
  // the material can compile (legacy, fast, fast with lots), on both surfaces and both reads.
  const g = (v: number) => v.toFixed(6)
  const occ = new Uint32Array(OCC_WORDS)
  occ[3] = 0x80000001
  const texts = (emb: boolean, lite: boolean) => [
    ['legacy', parcelGlsl(emb, lite, occ)],
    ['rápido', parcelGlslFast(emb, lite, false)],
    ['rápido+lots', parcelGlslFast(emb, lite, true)],
  ] as const
  const S = Math.sin(PARCEL.angle)
  const C = Math.cos(PARCEL.angle)
  for (const lite of [false, true]) {
    for (const emb of [true, false]) {
      for (const [name, t] of texts(emb, lite)) {
        const all = t.common + t.color
        const has = (k: string) => assert.ok(all.includes(k), `${name} ${emb ? 'cinta' : 'plano'} lite=${lite}: ${k}`)
        // The hash, the key and the occupancy bit.
        for (const k of ['0x9e3779b1u', '0x85ebca77u', '0x632be5abu', 'h ^= h >> 16u;', 'h ^ (h >> 13u)', `${PARCEL.seed >>> 0}u`, `uint(row + ${PARCEL_BIAS})`, `uint(cell + ${PARCEL_BIAS})`]) has(k)
        if (name === 'legacy') has(`const uint TERR_P_OCC[${OCC_WORDS}]`)
        else {
          has(`terrPHash(key ^ ${OCC_SALT >>> 0}u) & ${OCC_WORDS * 32 - 1}u`)
          has(`texelFetch(uTerrPOcc, ivec2(int((b >> 5u) & ${OCC_TEX_W - 1}u), ${occTexRow(emb)} + int(b >> 10u)), 0)`)
          has('uint v = uint(t[int((b >> 3u) & 3u)] * 255.0 + 0.5);')
          has('return ((v >> (b & 7u)) & 1u) != 0u;')
        }
        // Family, tone and lot bytes and their thresholds.
        for (const k of [
          'float fo = float(pH & 255u)',
          'float fm = float((pH >> 8u) & 255u)',
          'float((pH >> 24u) & 255u)',
          '% 3u',
          `fo < ${g(PARCEL.paddy)} && pMin < ${g(PARCEL.waterMineralMax)}`,
          `fo >= ${g(PARCEL.field)}`,
          `fm < ${g(PARCEL.asphalt)} && pRib != 0`,
          `fm < ${g(PARCEL.gravel)}`,
          `smoothstep(${g(PARCEL.waterFlat[0])}, ${g(PARCEL.waterFlat[1])}`,
          `float[${PARCEL_TONES.length}](${PARCEL_TONES.map(g).join(', ')})`,
        ]) has(k)
        has(name === 'legacy' ? `fm >= ${g(PARCEL.earth)}` : `pLot && fm < ${g(PARCEL.earth)}`)
        if (emb) {
          for (const k of [
            `s * ${g(1 / RIBBON_PITCH)}`,
            `mod(n, ${g(PARCEL.ribbonCells)})`,
            `vTerrLat < 0.0 ? ${g(0.5 * RIBBON_PITCH)} : 0.0`,
            `${g(PARCEL.ribbonJitter)} * fract(mod(n, ${g(PARCEL.ribbonCells)}) * ${g(PARCEL_SEQ.gold)} + k * ${g(PARCEL_SEQ.offset)})`,
            `vTerrLat < 0.0 ? ${NEAR_ROW_RIGHT} : ${NEAR_ROW_LEFT}`,
            'pRow = r0 - 2 * pRib;',
            `${g(PARCEL.lateralMin + PARCEL.nearDepthMin)} + ${g(PARCEL.nearDepthSpan)} * float((h0 >> 16u) & 255u)`,
            ...PARCEL.ribbonEdges.map(g),
          ]) has(k)
        } else {
          for (const k of [g(1 / PARCEL.rowW), `${g(PARCEL.pitchMin)} + ${g(PARCEL.pitchSpan)} * fract(row * ${g(PARCEL_SEQ.gold)})`, `fract(row * ${g(PARCEL_SEQ.offset)})`, `fract(row * ${g(PARCEL_SEQ.cutRow)})`, `${g(PARCEL.jitter)} * fract(k * `, `dot(vTerrXZ, vec2(${g(S)}, ${g(C)}))`]) has(k)
        }
        if (name !== 'rápido+lots') {
          assert.ok(!all.includes('terrPUrban') && !all.includes('uTerrStn'), name)
          continue
        }
        // The urban rule: only for a mineral 畑 (a kitchen 畑 among the lots, or a field or paddy on
        // ground too mineral for water), by the cell's reference point, against the packed slots.
        has(`else if (pLot || (fo < ${g(PARCEL.field)} && pMin >= ${g(PARCEL.waterMineralMax)})) { if (terrPUrban(`)
        if (emb) {
          has(`terrPUrban((pCell + 0.5) * ${g(RIBBON_PITCH)} - (vTerrLat < 0.0 ? ${g(0.5 * RIBBON_PITCH)} : 0.0))`)
          for (let i = 0; i < URBAN_SLOTS; i++) has(`d${i} < uTerrStn[${i}].y || d${i} > uTerrStn[${i}].z`)
        } else {
          has(`terrPUrban(vec2(((pCell + 0.5) * pWP + pWO) * ${g(S)} + (float(pRow) + 0.5) * ${g(PARCEL.rowW * C)}, ((pCell + 0.5) * pWP + pWO) * ${g(C)} - (float(pRow) + 0.5) * ${g(PARCEL.rowW * S)}))`)
          for (let i = 0; i < URBAN_SLOTS; i++) has(`dot(d${i}, d${i}) < uTerrStn[${i}].z`)
        }
        // Furrows: three pitches by byte 16 and the turn by bit 0.
        const fp = PARCEL_LOTS5.furrowPeriods
        assert.ok(Math.abs(fp[2] - fp[1] - (fp[1] - fp[0])) < 1e-9, 'los tres pasos son equidistantes (el texto los genera así)')
        has(`${g(fp[0])} + ${g(fp[1] - fp[0])} * float(((pH >> 16u) & 255u) % 3u)`)
        has('(pH & 1u) != 0u && pLevel')
      }
    }
  }
  // And the plane's reference point, evaluated as the text writes it, is urbanCellXZ's.
  for (const [row, cell] of [[3, 7], [-12, 40], [55, -9], [0, 0]]) {
    const wp = PARCEL.pitchMin + PARCEL.pitchSpan * ((((row * PARCEL_SEQ.gold) % 1) + 1) % 1)
    const wo = wp * ((((row * PARCEL_SEQ.offset) % 1) + 1) % 1)
    const a = (cell + 0.5) * wp + wo
    const x = a * S + (row + 0.5) * PARCEL.rowW * C
    const z = a * C - (row + 0.5) * PARCEL.rowW * S
    const [ux, uz] = urbanCellXZ(row, cell)
    assert.ok(Math.abs(x - ux) < 1e-6 && Math.abs(z - uz) < 1e-6, `${row},${cell}`)
  }
})
