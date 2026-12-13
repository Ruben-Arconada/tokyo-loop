import test from 'node:test'
import assert from 'node:assert/strict'
import { AmbienceTrack, DISTRICT_AMBIENCE, HEMI_W_SCALE, STATION_GROUND_TONE, groundPulls, type GroundPull } from '../src/game/zoneAmbience.ts'
import { TERRAIN_ALBEDO, TERRAIN_BASE, applyGroundTone, relAlbedo, writeGroundTone } from '../src/game/terrainArt.ts'

// ————————————————————————————————————————————————————————————————
// The ring's air. Stations hold their district's profile around the
// platform and cross-fade through the middle of each gap; the seam
// (t wrapping 1 → 0) is a segment like any other.
// ————————————————————————————————————————————————————————————————

const STOPS = [
  { tFraction: 0.0, district: 'business' },
  { tFraction: 0.25, district: 'shitamachi' },
  { tFraction: 0.5, district: 'bay' },
  { tFraction: 0.75, district: 'downtown' },
]

test('at a station marker the district profile is exact', () => {
  const track = new AmbienceTrack(STOPS)
  const s = track.sample(0.25)
  assert.equal(s.fogNearMul, DISTRICT_AMBIENCE.shitamachi.fogNearMul)
  assert.equal(s.fogTintW, DISTRICT_AMBIENCE.shitamachi.fogTintW)
})

test('the identity holds flat for the first fifth of the gap', () => {
  const track = new AmbienceTrack(STOPS)
  // 0.25 → 0.5 is shitamachi → bay; u = 0.15 is inside the flat head.
  const s = track.sample(0.25 + 0.25 * 0.15)
  assert.equal(s.fogNearMul, DISTRICT_AMBIENCE.shitamachi.fogNearMul)
})

test('mid-gap is the exact midpoint of the two profiles', () => {
  const track = new AmbienceTrack(STOPS)
  const s = track.sample(0.375)
  const want = (DISTRICT_AMBIENCE.shitamachi.fogNearMul + DISTRICT_AMBIENCE.bay.fogNearMul) / 2
  assert.ok(Math.abs(s.fogNearMul - want) < 1e-9, `${s.fogNearMul} vs ${want}`)
})

test('the seam segment blends the last station into the first', () => {
  const track = new AmbienceTrack(STOPS)
  // 0.75 → 1.0/0.0 is downtown → business; sample the middle of the seam.
  const s = track.sample(0.875)
  const want = (DISTRICT_AMBIENCE.downtown.fogFarMul + DISTRICT_AMBIENCE.business.fogFarMul) / 2
  assert.ok(Math.abs(s.fogFarMul - want) < 1e-9, `${s.fogFarMul} vs ${want}`)
})

test('an unknown district falls back instead of crashing', () => {
  const track = new AmbienceTrack([
    { tFraction: 0.0, district: 'atlantis' },
    { tFraction: 0.5, district: 'atlantis' },
  ])
  const s = track.sample(0.2)
  assert.ok(Number.isFinite(s.fogNearMul))
})

test('sampling is allocation-free after construction (same object back)', () => {
  const track = new AmbienceTrack(STOPS)
  const a = track.sample(0.1)
  const b = track.sample(0.6)
  assert.equal(a, b)
})

// LUZ-1: the hemisphere is a pale dome now, not the navy zenith, so the same
// district pull would turn every shadow cream. The sampler hands out a fixed
// share of each district's hemiW — the identity (order and ratios between
// districts) survives, the cool shade survives too.
test('el tinte de rebote por distrito se reparte escalado, sin cambiar el orden entre distritos', () => {
  const track = new AmbienceTrack(STOPS)
  for (const [t, d] of [[0.0, 'business'], [0.25, 'shitamachi'], [0.5, 'bay'], [0.75, 'downtown']] as const) {
    const s = track.sample(t)
    assert.ok(Math.abs(s.hemiW - DISTRICT_AMBIENCE[d].hemiW * HEMI_W_SCALE) < 1e-12, d)
    // Never as strong as the pull tuned against the old navy sky.
    assert.ok(s.hemiW <= 0.13, `${d}: ${s.hemiW}`)
    // The sun weight is untouched: a lerp toward a tint is a relative shift.
    assert.equal(s.sunW, DISTRICT_AMBIENCE[d].sunW)
  }
  assert.ok(HEMI_W_SCALE > 0 && HEMI_W_SCALE < 1)
})

// ————————————————————————————————————————————————————————————————
// WP-32 · the ground's tone per district (SUE-3, tonal). The sampler hands
// out two premultiplied pulls; terrainArt writes them into two vertex
// attributes and the terrain shader applies them. These tests run the
// shader's arithmetic in numbers (applyGroundTone) on the as-built corridor
// grass, so they speak in the albedo the ground ends up with.
// ————————————————————————————————————————————————————————————————

const CORRIDOR = relAlbedo(TERRAIN_ALBEDO.corridor)

/** The corridor grass (or `base`) after the pull at track fraction t, as 8-bit sRGB albedo. */
function groundAt(track: AmbienceTrack, t: number, snow = 0, base: readonly [number, number, number] = CORRIDOR): number[] {
  return groundLinear(track, t, snow, base).map((lin) => {
    const c = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055
    return c * 255
  })
}

/** The same in linear albedo — what the shader mixes. */
function groundLinear(track: AmbienceTrack, t: number, snow = 0, base: readonly [number, number, number] = CORRIDOR): number[] {
  const s = track.sample(t)
  // Float64 here: the attributes are Float32 on the GPU, but the tests check the arithmetic, not the rounding.
  const org = new Float64Array(4) as unknown as Float32Array
  const min = new Float64Array(4) as unknown as Float32Array
  writeGroundTone(org, min, 0, s.groundOrganic, s.groundMineral, 1)
  return applyGroundTone(base, org, min, 0, snow).map((v) => v * TERRAIN_BASE)
}

const sat = (c: number[]) => (Math.max(...c) - Math.min(...c)) / Math.max(...c)
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

// The stations the tests need, with their real districts.
const RING = [
  { tFraction: 0.0, district: 'shitamachi', id: 'takayama' },
  { tFraction: 0.2, district: 'shitamachi', id: 'uji' },
  { tFraction: 0.4, district: 'downtown', id: 'nagoya' },
  { tFraction: 0.6, district: 'shitamachi', id: 'koyasan' },
  { tFraction: 0.8, district: 'green', id: 'nara' },
  { tFraction: 0.9, district: 'green', id: 'karuizawa' },
]

test('cada distrito declara su suelo, con un peso entre 0 y 1', () => {
  for (const [name, p] of Object.entries(DISTRICT_AMBIENCE)) {
    assert.ok(p.groundTone, name)
    assert.ok(p.groundTone.weight >= 0 && p.groundTone.weight <= 1, name)
    assert.ok(p.groundTone.mineral >= 0 && p.groundTone.mineral <= 1, name)
  }
})

test('el suelo urbano deja de ser césped: gris-pardo con saturación ≤ 0,15', () => {
  const track = new AmbienceTrack(RING)
  const nagoya = groundAt(track, 0.4)
  assert.ok(sat(nagoya) <= 0.15, `saturación ${sat(nagoya).toFixed(3)} en ${nagoya.map(Math.round)}`)
  // And it is a ground, not a hole: near the corridor grass in brightness.
  const grass = groundAt(track, 0.0)
  const y = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  assert.ok(Math.abs(y(nagoya) - y(grass)) < 20, `${y(nagoya)} vs ${y(grass)}`)
})

test('Nagoya y Takayama quedan a ≥ 25 unidades RGB (sin tono eran el mismo césped)', () => {
  const track = new AmbienceTrack(RING)
  const d = dist(groundAt(track, 0.4), groundAt(track, 0.0))
  assert.ok(d >= 25, `distancia ${d.toFixed(1)}`)
})

test('a mitad de tramo el suelo es la media de los dos distritos', () => {
  const track = new AmbienceTrack(RING)
  // uji (0.2) → nagoya (0.4): organic on one side, mineral on the other.
  // Exact in LINEAR albedo, which is what the shader mixes.
  const a = groundLinear(track, 0.2)
  const b = groundLinear(track, 0.4)
  const mid = groundLinear(track, 0.3)
  for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(mid[ch] - (a[ch] + b[ch]) / 2) < 1e-12, `canal ${ch}: ${mid[ch]} vs ${(a[ch] + b[ch]) / 2}`)
  // On screen (sRGB) the curve bends a dark-to-light pair — tea to dust is
  // the worst on the ring, ~12 — but the gate's pair, a grass town against a
  // city, stays inside its ±10.
  const pair = new AmbienceTrack([
    { tFraction: 0, district: 'shitamachi', id: 'takayama' },
    { tFraction: 0.5, district: 'downtown', id: 'nagoya' },
  ])
  const ga = groundAt(pair, 0)
  const gb = groundAt(pair, 0.5)
  const gm = groundAt(pair, 0.25)
  for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(gm[ch] - (ga[ch] + gb[ch]) / 2) <= 10, `canal ${ch}: ${gm[ch]} vs ${(ga[ch] + gb[ch]) / 2}`)
  // And the pulls themselves are the plain average (premultiplied, so a lerp is exact).
  const s = track.sample(0.3)
  const pa = groundPulls(STATION_GROUND_TONE.uji)
  const pb = groundPulls(DISTRICT_AMBIENCE.downtown.groundTone)
  const avg = (x: GroundPull, y: GroundPull, k: keyof GroundPull) => (x[k] + y[k]) / 2
  for (const k of ['r', 'g', 'b', 'w'] as const) {
    assert.ok(Math.abs(s.groundOrganic[k] - avg(pa.organic, pb.organic, k)) < 1e-12, k)
    assert.ok(Math.abs(s.groundMineral[k] - avg(pa.mineral, pb.mineral, k)) < 1e-12, k)
  }
})

test('Uji, Kōyasan y Nara tienen su propio suelo dentro de su distrito', () => {
  const track = new AmbienceTrack(RING)
  const takayama = groundAt(track, 0.0)
  const uji = groundAt(track, 0.2)
  const koyasan = groundAt(track, 0.6)
  const nara = groundAt(track, 0.8)
  const karuizawa = groundAt(track, 0.9)
  // Tea: a darker field, still green.
  assert.ok(uji[1] < takayama[1] - 15 && uji[1] > uji[0] && uji[1] > uji[2], `uji ${uji.map(Math.round)}`)
  // Cedar floor: browner — green leads red by less than half of what it does in Takayama.
  assert.ok(koyasan[1] - koyasan[0] < (takayama[1] - takayama[0]) / 2, `koyasan ${koyasan.map(Math.round)}`)
  // The deer park is a meadow, brighter than the forest floor of its own district.
  assert.ok(nara[1] > karuizawa[1] + 15, `nara ${nara.map(Math.round)} vs karuizawa ${karuizawa.map(Math.round)}`)
})

test('el tono orgánico sigue a la estación; el mineral no', () => {
  const track = new AmbienceTrack(RING)
  const straw = relAlbedo(TERRAIN_ALBEDO.autumn)
  // Uji in autumn is not Uji in spring (the seasons repaint the vertex colour)…
  assert.ok(dist(groundAt(track, 0.2, 0, straw), groundAt(track, 0.2)) > 10)
  // …but Nagoya's dust barely moves: only the grass left under it does.
  assert.ok(dist(groundAt(track, 0.4, 0, straw), groundAt(track, 0.4)) < 8)
})

test('bajo la nieve el tono se aparta: el invierno es neutro en todos los distritos', () => {
  const track = new AmbienceTrack(RING)
  const snow = relAlbedo(TERRAIN_ALBEDO.snow)
  const ref = groundAt(new AmbienceTrack([{ tFraction: 0, district: 'shitamachi' }]), 0, 1, snow)
  for (const t of [0.0, 0.2, 0.4, 0.6, 0.8]) {
    assert.ok(dist(groundAt(track, t, 1, snow), ref) < 1e-6, `t=${t}`)
  }
})

test('sin atributos (el valor por defecto de WebGL, 0,0,0,1) el suelo es el césped de siempre', () => {
  const zero = new Float32Array([0, 0, 0, 1])
  const out = applyGroundTone(CORRIDOR, zero, zero, 0)
  for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(out[ch] - CORRIDOR[ch]) < 1e-12)
  // A pull scaled to nothing (the plane far from the line, or ?groundtone=off) is the same.
  const org = new Float32Array(4)
  const min = new Float32Array(4)
  const s = new AmbienceTrack(RING).sample(0.4)
  writeGroundTone(org, min, 0, s.groundOrganic, s.groundMineral, 0)
  const off = applyGroundTone(CORRIDOR, org, min, 0)
  for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(off[ch] - CORRIDOR[ch]) < 1e-9)
})

test('los granitos de Tokio y Yokohama se distinguen sin cambiar la siembra ni teñir la nieve', () => {
  const track = new AmbienceTrack([
    { id: 'tokyo', district: 'business', tFraction: 0 },
    { id: 'yokohama', district: 'business', tFraction: 0.5 },
  ])
  const base = groundPulls(DISTRICT_AMBIENCE.business.groundTone)
  const tokyo = groundAt(track, 0)
  const port = groundAt(track, 0.5)
  assert.ok(tokyo[0] > tokyo[2] && port[2] > port[0])
  assert.ok(dist(tokyo, port) > 15)
  for (const t of [0, 0.25, 0.5]) {
    const s = track.sample(t)
    assert.equal(s.groundMineral.w, base.mineral.w)
    assert.equal(s.groundOrganic.w, base.organic.w)
    assert.ok(sat(groundAt(track, t)) <= 0.15, `saturación ${sat(groundAt(track, t))} en ${groundAt(track, t)}`)
  }
  const snow = relAlbedo(TERRAIN_ALBEDO.snow)
  assert.deepEqual(groundAt(track, 0, 1, snow), groundAt(track, 0.5, 1, snow))
})
