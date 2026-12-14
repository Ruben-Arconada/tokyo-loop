import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { WORLD_SEED, worldStream } from '../src/game/Rng.ts'
import { FABRIC_COAST, fabricBalconies, fabricCrossingT, fabricLots, fabricNeonSpots, fabricSightLines, fabricSightTargets, type FabricWorld } from '../src/game/cityFabricLayout.ts'
import { UTILITY_POLES, platformStops, poleFootXZ, utilityPoles } from '../src/game/poleLayout.ts'
import { SIGNAL_COLOURS } from '../src/game/facadeLayout.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { Track, groundHeightAt, mountainRoadPath, terrainRelief } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { STOPPED_EYE, planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'
import {
  NEON_ATLAS_W,
  NEON_BANNER_H,
  NEON_RECORD,
  SODE,
  SODE_DESIGNS,
  SODE_POOL_RECORD,
  appendSodeGeometry,
  fuseNeonBanners,
  hangSodeSigns,
  inBoardBox,
  inBoardWedge,
  neonCellU,
  SODE_ZONES,
  placeSodeSigns,
  sodeFacadeFronts,
  sodeLot,
  sodeNamedAt,
  sodeReach,
  sodeRecords,
  type Vec4Like,
} from '../src/game/neonAtlas.ts'
import { SODE_HALO_GAIN } from '../src/game/glowCards.ts'
import { scaleLinear, worstSignalDelta } from './glowCardsColour.ts'

// ————————————————————————————————————————————————————————————————
// The 袖看板 of the loud streets (D5-4, `?sode`). The acta's conditions, on
// the real ring and the fabric's real plan: never mirrored, faces apart,
// never behind a 駅名標 or an approach board (sign, halo or pool), never in
// a station, never buried nor more than 0.6 u off its facade, colours far
// from every signal also for deutan and protan, its own dice, and fused into
// the one neon mesh: the semantic hash moves in 'neon-signs' only.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
// As in Game, street objects stay at grade while the railway climbs the viaduct.
const railway = new Track()
const track = new Track(railway)
const L = railway.getLength()
const N = STATIONS.length

// The fabric's plan as City builds it with the tall front on (cityFabric.buildCityFabric; City's own towers and the
// landmarks are not built under node, so a few lots stand here that the browser refuses).
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  if (mod.family) modules.push(mod.family)
}
const shells = ShellClearance.fromRecords(railway, recordStationKit(railway, planStationKit(modules, STATION_KIT_SUBSTRATES)))
const groundAt: FabricWorld['groundAt'] = (trackY, lateral, x, z) => groundHeightAt(trackY, lateral) + terrainRelief(x, z, lateral)
const world: FabricWorld = { shells, road: mountainRoadPath(track), crossingT: fabricCrossingT(railway), coast: FABRIC_COAST, groundAt, poles: utilityPoles(track, platformStops(track), undefined, shells), tall: true, neonSpots: fabricNeonSpots(track, WORLD_SEED) }
const lots = fabricLots(track, world, worldStream('city-fabric')).lots

/** The stops as City fills FACADE_STOPS_UNIFORM: the stopped eye, and the travel direction ×1 (board on the left) or ×2. */
const stops: Vec4Like[] = STATIONS.map((st, s) => {
  const t = railway.markerFor(s).tFraction
  const p = railway.pointAt(t)
  const tg = railway.tangentAt(t)
  tg.y = 0
  tg.normalize()
  const k = st.doorSide === 'left' ? 1 : 2
  return { x: p.x + tg.x * STOPPED_EYE.z, y: p.z + tg.z * STOPPED_EYE.z, z: tg.x * k, w: tg.z * k }
})
/** Every approach board as Scenery places them, in facadeShader's board layout. */
const boards: Vec4Like[] = []
for (let s = 0; s < N; s++) {
  const m = railway.markerFor(s).tFraction
  const prev = railway.markerFor((s - 1 + N) % N).tFraction
  const gap = ((((m - prev) % 1) + 1) % 1) * L
  for (const d of [500, 250, 100]) {
    if (d > gap - 70) continue
    const t = m - d / L
    if (railway.trenchDepthAt(t) > 0.5) continue
    const p = railway.pointAt(t)
    const tg = railway.tangentAt(t)
    const l = Math.hypot(tg.x, tg.z)
    boards.push({ x: p.x, y: p.z, z: tg.x / l, w: tg.z / l })
  }
}

/**
 * The street fronts the browser reads back from the built strip and edges
 * (sodeFacadeFronts), made here the same way from real geometry: a row of
 * two-storey house boxes (the strip's own form: an instanced box from under
 * the ground to 5.5) down both sides of every SODE_ZONES street, 10.8 u out,
 * and the one-storey houses of the strip (to 2.6) that must hang nothing.
 */
function stripMeshes(): THREE.Mesh[] {
  const two: THREE.Matrix4[] = []
  const one: THREE.Matrix4[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (const id of SODE_ZONES) {
    const s = STATIONS.findIndex((st) => st.id === id)
    const m = track.markerFor(s).tFraction
    for (let d = 420; d >= 120; d -= 14) {
      const t = m - d / L
      track.pointAt(t, p)
      track.tangentAt(t, tg)
      tg.y = 0
      tg.normalize()
      for (const side of [1, -1] as const) {
        const lat = 10.8 + 4
        const x = p.x - tg.z * side * lat
        const z = p.z + tg.x * side * lat
        const g = groundHeightAt(p.y, lat)
        const tall = (Math.round(d / 14) + (side > 0 ? 0 : 1)) % 3 !== 0
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(tg.x, tg.z))
        // A box 8 deep across the line, 9 along it: its face toward the rails at 10.8.
        const h = tall ? 9 : 6.1
        ;(tall ? two : one).push(new THREE.Matrix4().compose(new THREE.Vector3(x, g - 3.5 + h / 2, z), q, new THREE.Vector3(8, h, 9)))
      }
    }
  }
  const out: THREE.Mesh[] = []
  for (const list of [two, one]) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), list.length)
    list.forEach((m, i) => mesh.setMatrixAt(i, m))
    out.push(mesh)
  }
  return out
}
const strip = stripMeshes()
const fronts = sodeFacadeFronts(strip, track)

let draws = 0
const sodeStream = worldStream('neon-sode')
const { signs, refused } = placeSodeSigns(track, lots, () => (draws++, sodeStream()), { stops, boards }, fronts)

test('D5-4 los frentes de calle se leen del mundo construido: dos plantas que miran a la vía, nunca una casa de una planta', () => {
  // Every two-storey box of the strip gave one front (the stations' own zones may lose a few to the zone test).
  assert.ok(fronts.length > 60, `${fronts.length} frentes`)
  for (const f of fronts) {
    assert.ok(Math.abs(f.face - 10.8) < 0.3, `cara a ${f.face.toFixed(2)}`)
    assert.ok(Math.abs(f.width - 9) < 0.6, `ancho ${f.width.toFixed(2)}`)
    assert.ok(f.top - f.groundY <= SODE.top + 1e-6 && f.top - f.groundY >= 5.5 - 0.05)
    // The unit toward the rails points at the line.
    const p = track.pointAt(f.t)
    assert.ok((p.x - f.x) * f.ax + (p.z - f.z) * f.az > 10)
  }
  // The one-storey houses (to 2.6 over the ground) hang nothing: not one front sits on them.
  const low = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 0)
  assert.equal(sodeFacadeFronts([low], track).length, 0)
  assert.equal(sodeFacadeFronts([strip[1]], track).length, 0, 'una planta: ningún frente')
})

test('D5-4 cada calle del acta tiene sus 袖看板: Dōtonbori, Shinsekai, Susukino y Nagoya', () => {
  const zoneOf = (t: number) => {
    let best = 0
    let bd = Infinity
    for (let s = 0; s < N; s++) {
      let d = Math.abs(t - track.markerFor(s).tFraction)
      d = Math.min(d, 1 - d)
      if (d < bd) {
        bd = d
        best = s
      }
    }
    return best
  }
  for (const id of SODE_ZONES) {
    const s = STATIONS.findIndex((st) => st.id === id)
    // In its zone or on the approach to it (the pose stands 300 u short).
    const mine = signs.filter((x) => zoneOf(x.t) === s || (sodeNamedAt(track, x.t) >= 0 && zoneOf(x.t) === (s - 1 + N) % N))
    assert.ok(mine.length >= 1, `${id}: ${mine.length} 袖看板`)
    assert.ok(mine.some((x) => x.kind === 'facade'), `${id}: ninguno en un frente que vea la cabina`)
  }
  // A green zone is not loud because a lot wears a loud material (Karuizawa had seven).
  const karuizawa = STATIONS.findIndex((st) => st.id === 'karuizawa')
  assert.equal(signs.filter((x) => zoneOf(x.t) === karuizawa).length, 0)
  assert.ok(!lots.some((l) => STATIONS[l.zone].id === 'karuizawa' && sodeLot(l)))
})

test('D5-4 los 袖看板 cuelgan, con su propio flujo y cuatro dados por intento', () => {
  assert.ok(signs.length > 40, `${signs.length} 袖看板 ${JSON.stringify(refused)}`)
  assert.ok(signs.length <= SODE.max)
  assert.equal(draws % 4, 0)
  // The signage loop is not touched: placeSodeSigns never sees that stream (test/neonAtlas.test.ts counts it).
  const SRC = readFileSync(join(here, '..', 'src', 'game', 'neonAtlas.ts'), 'utf8')
  const sode = SRC.slice(SRC.indexOf('export function placeSodeSigns'))
  assert.ok(!/signage/.test(sode.slice(0, sode.indexOf('export function sodeRecords'))))
  // The refusals are what the acta asks: some lots lose theirs to the wedge and the boards.
  assert.ok(refused.wedge + refused.board > 0, JSON.stringify(refused))
  // Dōtonbori, by both sides.
  const doto = STATIONS.findIndex((s) => s.id === 'dotonbori')
  const near = signs.filter((s) => {
    let d = s.t - track.markerFor(doto).tFraction
    d -= Math.round(d)
    return Math.abs(d * L) < 600
  })
  assert.ok(near.some((s) => s.side > 0) && near.some((s) => s.side < 0), 'Dōtonbori por los dos lados')
})

test('D5-4 [lectura ferroviaria] ningún 袖看板, halo ni charco tras el 駅名標 o un cartel de aproximación, ni en una estación', () => {
  let bad = 0
  for (const s of signs) {
    const r = sodeReach(s.scale)
    if (inBoardWedge(stops, s.x, s.z, r) || inBoardBox(boards, s.x, s.z, r)) bad++
    if (s.poolR > 0 && (inBoardWedge(stops, s.poolX, s.poolZ, s.poolR) || inBoardBox(boards, s.poolX, s.poolZ, s.poolR))) bad++
    for (let k = 0; k < N; k++) {
      let d = s.t - track.markerFor(k).tFraction
      d -= Math.round(d)
      // The platform, the canopy and the fascia, both sides of the line: nothing of the sign within its outer edge plus its reach.
      if (Math.abs(d * L) < PLATFORM_GEOM.len / 2 + 3 && s.lateral - s.w / 2 - r < PLATFORM_GEOM.outer + 3) bad++
    }
  }
  assert.equal(bad, 0)
  // The halo's reach is the faded edge of its card (6 % alpha at 70 %) or the pool, whichever is larger.
  assert.equal(sodeReach(1), Math.max(SODE.halo * 0.7, SODE.pool))
})

test('D5-4 [lectura ferroviaria] ningún charco en el balasto ni a menos de 4 u del carril exterior: detrás de la valla', () => {
  for (const s of signs) {
    if (s.poolR <= 0) continue
    const p = track.pointAt(s.t)
    const tg = track.tangentAt(s.t)
    tg.y = 0
    tg.normalize()
    const lat = Math.abs((s.poolX - p.x) * -tg.z + (s.poolZ - p.z) * tg.x)
    assert.ok(lat - s.poolR >= SODE.poolInner - 1e-6, `charco a ${(lat - s.poolR).toFixed(2)} u del eje`)
    assert.ok(SODE.poolInner > 0.6 + 4, 'la valla (7.0 / −6.6) queda entre el carril y el charco')
    assert.ok(Math.abs(s.poolY - 0.05 - groundHeightAt(p.y, lat)) < 0.05)
  }
})

test('D5-4 [acabado] ningún 袖看板 enterrado ni a más de 0,6 u de su fachada; la banda de 3–9 m, nunca levantada', () => {
  for (const s of signs) {
    const p = track.pointAt(s.t)
    const bottom = s.y - s.h / 2
    const ground = groundHeightAt(p.y, s.lateral)
    assert.ok(bottom - ground >= SODE.bottom - 1e-6, `fondo a ${(bottom - ground).toFixed(2)} sobre el suelo`)
    // Inner edge to facade.
    const gap = s.face - (s.lateral + s.w / 2)
    assert.ok(gap >= 0 && gap <= 0.6, `a ${gap.toFixed(3)} u de la fachada`)
    // The acta's band, 3–9 m over its ground: the revision found 80 of 85 lifted to ~17 m, where the cab saw thin strips over the roofs.
    assert.ok(s.y + s.h / 2 - s.groundY <= SODE.top + 1e-6, `arriba a ${(s.y + s.h / 2 - s.groundY).toFixed(2)} m`)
    assert.ok(bottom - s.groundY >= SODE.bottom - 1e-6)
    assert.ok(s.scale >= SODE.minScale && s.scale <= SODE.scale[1] + 1e-9)
    assert.ok(Math.abs(s.h - NEON_BANNER_H * s.scale) < 1e-9)
  }
  // On the street fronts the cab sees, and under the ring cap and each zone's share of it.
  assert.ok(signs.filter((s) => s.kind === 'facade').length > signs.length / 2)
  const SRC = readFileSync(join(here, '..', 'src', 'game', 'neonAtlas.ts'), 'utf8')
  assert.ok(!/sodeBandBottom|stripTop/.test(SRC), 'sin banda levantada')
})

test('D5-4 [acabado] ningún charco atraviesa un muro: su disco busca suelo libre entre la valla y la fachada, o no hay charco', () => {
  // A wall along every street front, from the fence's line +1.2 to the face: no pool may lie on it.
  // A porch 1.2 deep before every face (9.6–10.8): the pool's disc keeps to the ground between it and the fence.
  const wall = (x: number, z: number, _y: number, r: number) => {
    const lat = lateralOf(x, z)
    return lat + r > 9.6 && lat - r < 10.8
  }
  let rolls = 0
  const r = placeSodeSigns(track, lots, () => ((rolls = (rolls * 9301 + 49297) % 233280), rolls / 233280), { stops, boards, solid: wall }, fronts)
  let pools = 0
  for (const s of r.signs) {
    if (s.poolR <= 0) continue
    pools++
    assert.ok(!wall(s.poolX, s.poolZ, s.poolY, s.poolR * 0.8), 'un charco sobre un muro')
  }
  assert.ok(pools > 0, `quedan charcos donde hay suelo libre (${r.signs.length} letreros, ${r.signs.filter((x) => x.kind === 'facade').length} en frentes, ${JSON.stringify(r.refused)})`)
  // With every street solid, none at all.
  const none = placeSodeSigns(track, lots, () => 0.5, { stops, boards, solid: () => true }, fronts)
  assert.equal(none.signs.filter((s) => s.poolR > 0).length, 0)
})

/** Lateral distance of (x, z) from the line, by the nearest of the line's samples every 2 u. */
const SAMPLES = (() => {
  const n = Math.ceil(L / 2)
  const out = new Float64Array(n * 4)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let k = 0; k < n; k++) {
    railway.pointAt(k / n, p)
    railway.tangentAt(k / n, tg)
    tg.y = 0
    tg.normalize()
    out.set([p.x, p.z, tg.x, tg.z], k * 4)
  }
  return out
})()
function lateralOf(x: number, z: number): number {
  let best = 0
  let bd = Infinity
  for (let k = 0; k < SAMPLES.length; k += 4) {
    const d = (SAMPLES[k] - x) ** 2 + (SAMPLES[k + 1] - z) ** 2
    if (d < bd) {
      bd = d
      best = k
    }
  }
  return Math.abs((x - SAMPLES[best]) * -SAMPLES[best + 3] + (z - SAMPLES[best + 1]) * SAMPLES[best + 2])
}

test('D5-4 [lectura ferroviaria] ningún kanji en espejo: la u crece hacia la derecha vista desde la normal de cada cara, y las caras distan ≥ 0,02 u', () => {
  const base = fuseNeonBanners([[new THREE.Matrix4()]])
  const geo = appendSodeGeometry(base, signs)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute
  const v0 = base.getAttribute('position').count
  assert.equal(pos.count, v0 + signs.length * 8)
  assert.equal(geo.getIndex()!.count, base.getIndex()!.count + signs.length * 12)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const n = new THREE.Vector3()
  const right = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  let faces = 0
  for (let q = 0; q < signs.length * 2; q++) {
    const o = v0 + q * 4
    // Corners in PlaneGeometry's order: (0,1) (1,1) (0,0) (1,0) — vertex 0 → 1 is +u.
    a.fromBufferAttribute(pos, o)
    b.fromBufferAttribute(pos, o + 1)
    n.fromBufferAttribute(nor, o)
    right.crossVectors(up, n)
    assert.ok(uv.getX(o + 1) > uv.getX(o), 'u crece de 0 a 1 en la arista')
    assert.ok(b.sub(a).dot(right) > 0, 'y crece hacia la derecha vista desde la normal')
    // The triangles face their normal (no back face shown as a mirror).
    const idx = geo.getIndex()!
    const i0 = idx.getX(base.getIndex()!.count + q * 6)
    const i1 = idx.getX(base.getIndex()!.count + q * 6 + 1)
    const i2 = idx.getX(base.getIndex()!.count + q * 6 + 2)
    const p0 = new THREE.Vector3().fromBufferAttribute(pos, i0)
    const e1 = new THREE.Vector3().fromBufferAttribute(pos, i1).sub(p0)
    const e2 = new THREE.Vector3().fromBufferAttribute(pos, i2).sub(p0)
    assert.ok(e1.cross(e2).dot(n) > 0, 'el triángulo mira hacia su normal')
    faces++
  }
  assert.equal(faces, signs.length * 2)
  // The two faces of a sign: opposite normals, apart along them by the box's thickness.
  for (let s = 0; s < signs.length; s++) {
    const f = v0 + s * 8
    const nf = new THREE.Vector3().fromBufferAttribute(nor, f)
    const nb = new THREE.Vector3().fromBufferAttribute(nor, f + 4)
    assert.ok(nf.dot(nb) < -0.999)
    const pf = new THREE.Vector3().fromBufferAttribute(pos, f)
    const pb = new THREE.Vector3().fromBufferAttribute(pos, f + 4)
    assert.ok(Math.abs(pf.sub(pb).dot(nf)) >= 0.02, 'caras separadas ≥ 0,02 u')
    // Glyphs only from the atlas cells of makeNeonSignTexture's designs (no new texture).
    const { u0, u1 } = neonCellU(signs[s].design)
    for (let k = 0; k < 8; k++) assert.ok(uv.getX(f + k) >= u0 - 1e-6 && uv.getX(f + k) <= u1 + 1e-6)
  }
  assert.ok(NEON_ATLAS_W > 0)
  // The front face looks back down the line, at the oncoming driver.
  for (const s of signs) {
    const tg = track.tangentAt(s.t)
    assert.ok(s.nx * tg.x + s.nz * tg.z < 0)
  }
})

test('D5-4 [accesibilidad] fondo, tubo, halo y charco a ΔE2000 ≥ 15 de toda señal, también en deután y protán', () => {
  // Scenery.NEON_SIGNS (not importable under node): the three designs a 袖看板 may wear.
  const DESIGNS: Record<number, { bg: number; fg: number }> = {
    1: { bg: 0x182a66, fg: 0x7de0ff },
    3: { bg: 0x5c1660, fg: 0xff9df2 },
  }
  const SCENERY = readFileSync(join(here, '..', 'src', 'game', 'Scenery.ts'), 'utf8')
  for (const [d, c] of Object.entries(DESIGNS)) {
    assert.ok(SCENERY.includes(`bg: '#${c.bg.toString(16).padStart(6, '0')}', fg: '#${c.fg.toString(16).padStart(6, '0')}'`), `diseño ${d} igual que en Scenery`)
  }
  assert.deepEqual([...SODE_DESIGNS], [1, 3])
  for (const d of SODE_DESIGNS) {
    const { bg, fg } = DESIGNS[d]
    // By day (×1) and lit (the neon material's 2.4 at night), the ground and the tube;
    // the halo and the pool are the tube's colour, from faint to full.
    const shown: [string, number][] = [
      [`fondo ${d}`, bg],
      [`fondo ${d} ×2,4`, scaleLinear(bg, 2.4)],
      [`tubo ${d}`, fg],
      [`tubo ${d} ×2,4`, scaleLinear(fg, 2.4)],
      ...[0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, SODE_HALO_GAIN].map((k): [string, number] => [`halo/charco ${d} ×${k}`, scaleLinear(fg, k)]),
    ]
    for (const [tag, c] of shown) {
      const w = worstSignalDelta(c, SIGNAL_COLOURS)
      assert.ok(w.de >= 15, `${tag} #${c.toString(16)}: ΔE ${w.de.toFixed(1)} (${w.vision}) de #${w.signal.toString(16)}`)
    }
  }
})

test('D5-4 un solo draw: los 袖看板 se funden en la malla del neón y solo cambia su tabla (el semántico solo en neon-signs)', () => {
  const scene = new THREE.Scene()
  const base = fuseNeonBanners([[new THREE.Matrix4(), new THREE.Matrix4()]])
  const table = new Float32Array(2 * NEON_RECORD)
  const mat = new THREE.MeshStandardMaterial()
  const neon = new THREE.Mesh(base, mat)
  neon.userData.semanticGroup = 'neon-signs'
  neon.userData.seedTable = table
  scene.add(neon)
  let rolls = 0
  const stream = () => ((rolls = (rolls * 9301 + 49297) % 233280), rolls / 233280)
  const report = hangSodeSigns(scene, track, lots, stream, { stops, boards }, fronts)!
  assert.ok(report && report.signs > 0)
  // Same object, same material: no draw, no program.
  assert.equal(scene.children.length, 1)
  assert.equal(neon.material, mat)
  assert.equal(report.triangles, report.signs * 4)
  const t2 = neon.userData.seedTable as Float32Array
  assert.equal(t2.length, (2 + report.signs * 2) * NEON_RECORD)
  assert.deepEqual([...t2.subarray(0, table.length)], [...table], 'los rótulos de siempre, intactos y primeros')
  assert.equal(neon.userData.sodeFrom, 2)
  assert.equal((neon.userData.sodePools as Float32Array).length, report.pools * SODE_POOL_RECORD)
  // The records carry each face's centre and scale (what the halos read back).
  const rec = sodeRecords(signs.slice(0, 1))
  const m = new THREE.Matrix4().fromArray(rec, 1)
  const p = new THREE.Vector3().setFromMatrixPosition(m)
  assert.ok(Math.abs(p.y - signs[0].y) < 1e-4)
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixColumn(m, 0).length() - signs[0].scale) < 1e-5)
  // With the fuse off nothing runs: Game only calls hangSodeSigns under GFX.sodeKanban.
  const GAME = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')
  assert.match(GAME, /const sode = GFX\.sodeKanban\s*\?\s*hangSodeSigns\(/)
  assert.ok(GAME.indexOf('this.buildStreetNight()') < GAME.indexOf('auditShellClearance(this.scene'), 'antes de la auditoría de carcasas')
  assert.ok(GAME.indexOf('this.buildStreetNight()') < GAME.indexOf('new GlowCards('), 'antes de los halos')
})

// ——— A5-N: the wires, the balconies and the eaves the signs hang among ———

/** A sign's plane: its centre, its normal, the unit across it (out from the wall) and its half extents. */
function signPlane(s: (typeof signs)[number]) {
  return { cx: s.x, cy: s.y, cz: s.z, nx: s.nx, nz: s.nz, dx: -s.nz, dz: s.nx, hw: s.w / 2, hh: s.h / 2 }
}

/**
 * The utility line as Scenery.buildUtilityPoles draws it, from poleLayout's placements and its constants: a
 * pole of 8.4 over a foot sunk 0.58 (its top 7.85 over the track's height), crossarms at 7.9 and 7.2 reaching
 * 1.1 either side across the line, two wires from top to top (0.05 and 0.7 under it) sagging 0.9 at mid-span.
 */
function utilityLine(poles: readonly { t: number; offset: number }[]) {
  const tops: THREE.Vector3[] = []
  const arms: [THREE.Vector3, THREE.Vector3][] = []
  const shafts: { x: number; z: number; y0: number; y1: number }[] = []
  for (const pole of poles) {
    const f = poleFootXZ(track, pole as Parameters<typeof poleFootXZ>[1])
    const p = track.pointAt(pole.t)
    const tg = track.tangentAt(pole.t)
    tg.y = 0
    tg.normalize()
    const y = Math.max(p.y, -0.02)
    tops.push(new THREE.Vector3(f.x, y + 8.4 - 0.55, f.z))
    shafts.push({ x: f.x, z: f.z, y0: y - 0.58, y1: y + 8.4 - 0.58 })
    for (const ay of [7.9, 7.2]) arms.push([new THREE.Vector3(f.x + tg.z * 1.1, y + ay, f.z - tg.x * 1.1), new THREE.Vector3(f.x - tg.z * 1.1, y + ay, f.z + tg.x * 1.1)])
  }
  const wires: [THREE.Vector3, THREE.Vector3][] = []
  for (let i = 0; i < tops.length; i++) {
    const a = tops[i]
    const b = tops[(i + 1) % tops.length]
    for (const dy of [-0.05, -0.7]) {
      for (let k = 0; k < 5; k++) {
        const at = (f: number) => new THREE.Vector3().lerpVectors(a, b, f).setY(a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * 0.9 + dy)
        wires.push([at(k / 5), at((k + 1) / 5)])
      }
    }
  }
  return { wires: [...wires, ...arms], shafts }
}

/** Does a segment cross a sign's plane inside its rectangle grown by `air`? */
function segmentThroughSign(a: THREE.Vector3, b: THREE.Vector3, s: (typeof signs)[number], air: number): boolean {
  const q = signPlane(s)
  const da = (a.x - q.cx) * q.nx + (a.z - q.cz) * q.nz
  const db = (b.x - q.cx) * q.nx + (b.z - q.cz) * q.nz
  if (Math.sign(da) === Math.sign(db) && Math.min(Math.abs(da), Math.abs(db)) > SODE.thickness / 2) return false
  const inRect = (x: number, y: number, z: number) => Math.abs((x - q.cx) * q.dx + (z - q.cz) * q.dz) <= q.hw + air && Math.abs(y - q.cy) <= q.hh + air
  // A segment lying in the sign's own slab (a crossarm beside a pole runs across the line, as the sign does): any of
  // its points inside the rectangle is a clash — the crossing point of the plane is not defined there.
  if (Math.abs(da) <= SODE.thickness / 2 && Math.abs(db) <= SODE.thickness / 2) {
    for (let k = 0; k <= 32; k++) {
      const f = k / 32
      if (inRect(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f)) return true
    }
    return false
  }
  const f = Math.abs(da - db) < 1e-9 ? 0 : da / (da - db)
  const x = a.x + (b.x - a.x) * f
  const y = a.y + (b.y - a.y) * f
  const z = a.z + (b.z - a.z) * f
  return Math.abs((x - q.cx) * q.dx + (z - q.cz) * q.dz) <= q.hw + air && Math.abs(y - q.cy) <= q.hh + air
}

function wireClashes(list: readonly (typeof signs)[number][], line: ReturnType<typeof utilityLine>): number {
  let n = 0
  for (const s of list) {
    if (s.side !== Math.sign(UTILITY_POLES.offset)) continue
    let hit = false
    for (const [a, b] of line.wires) {
      // Only the spans near the sign (the ring is long).
      if (Math.min(Math.hypot(a.x - s.x, a.z - s.z), Math.hypot(b.x - s.x, b.z - s.z)) > 40) continue
      if (segmentThroughSign(a, b, s, 0.05)) hit = true
    }
    for (const sh of line.shafts) {
      if (Math.hypot(sh.x - s.x, sh.z - s.z) > 3) continue
      if (segmentThroughSign(new THREE.Vector3(sh.x, sh.y0, sh.z), new THREE.Vector3(sh.x, sh.y1, sh.z), s, 0.15)) hit = true
    }
    if (hit) n++
  }
  return n
}

/**
 * The strip's two-storey houses on the wires' side as close to the line as nearRowLayout lets them stand
 * (|offset| + wireReach + 0.05 + the 0.45 eave: 9.9) and a little further (10.3): the faces the review measured
 * between ~9.5 and ~10.6, where a sign's width covers the wire.
 */
function wireSideFronts(): ReturnType<typeof sodeFacadeFronts> {
  const list: THREE.Matrix4[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (const id of SODE_ZONES) {
    const s = STATIONS.findIndex((st) => st.id === id)
    const m = track.markerFor(s).tFraction
    for (let d = 580; d >= -580; d -= 14) {
      const t = m - d / L
      track.pointAt(t, p)
      track.tangentAt(t, tg)
      tg.y = 0
      tg.normalize()
      const face = Math.round(d / 14) % 2 ? 9.9 : 10.3
      const lat = face + 4
      const side = -1
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(tg.x, tg.z))
      const g = groundHeightAt(p.y, lat)
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x - tg.z * side * lat, g - 3.5 + 4.5, p.z + tg.x * side * lat), q, new THREE.Vector3(8, 9, 9)))
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), list.length)
  list.forEach((m, i) => mesh.setMatrixAt(i, m))
  return sodeFacadeFronts([mesh], track)
}

test('A5-N ningún 袖看板 atravesado por el tendido: ni cable, ni cruceta, ni poste (las constantes de poleLayout)', () => {
  const poles = utilityPoles(track, platformStops(track), undefined, shells)
  const line = utilityLine(poles)
  const tightFronts = wireSideFronts()
  assert.ok(tightFronts.length > 20 && tightFronts.every((f) => f.side < 0 && f.face < 10.6), `${tightFronts.length} frentes junto al tendido`)
  const tight = placeSodeSigns(track, lots, worldStream('neon-sode'), { stops, boards, poles }, tightFronts)
  assert.equal(wireClashes(tight.signs, line), 0)
  assert.ok(tight.refused.wire > 0, JSON.stringify(tight.refused))
  const tightBlind = placeSodeSigns(track, lots, worldStream('neon-sode'), { stops, boards, poles: [] }, tightFronts)
  assert.ok(wireClashes(tightBlind.signs, line) > 0, 'sin el tendido, los letreros de esas fachadas lo atravesaban')
  // The constants the placement reads are the line's own.
  assert.equal(UTILITY_POLES.offset, -9)
  assert.equal(UTILITY_POLES.wireLow, 6.0)
  assert.equal(UTILITY_POLES.wireReach, 0.4)
  const r = placeSodeSigns(track, lots, worldStream('neon-sode'), { stops, boards, poles }, fronts)
  assert.equal(wireClashes(r.signs, line), 0)
  // Both sides of Dōtonbori keep theirs.
  const doto = STATIONS.findIndex((s) => s.id === 'dotonbori')
  const near = r.signs.filter((s) => {
    let d = s.t - track.markerFor(doto).tFraction
    d -= Math.round(d)
    return Math.abs(d * L) < 600
  })
  assert.ok(near.some((s) => s.side > 0) && near.some((s) => s.side < 0), 'Dōtonbori por los dos lados')
  // The default line (none passed) is utilityPoles' own.
  assert.equal(wireClashes(signs, utilityLine(utilityPoles(track))), 0)
})

/**
 * Fronts on the wires' side centred on each pole of the line inside the 袖看板 streets, their face at `face` u: a
 * sign there hangs right beside the pole, under its head (revision: faces at 10.6–11.4 u crossed the crossarms,
 * which the shaft's 0.35 did not see).
 */
function poleSideFronts(poles: readonly { t: number; offset: number }[], face: number): ReturnType<typeof sodeFacadeFronts> {
  const list: THREE.Matrix4[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const ms = SODE_ZONES.map((id) => track.markerFor(STATIONS.findIndex((st) => st.id === id)).tFraction)
  for (const pole of poles) {
    if (Math.sign(pole.offset) !== -1) continue
    if (!ms.some((m) => {
      let d = m - pole.t
      d -= Math.round(d)
      return d * L > 120 && d * L < 420
    })) continue
    track.pointAt(pole.t, p)
    track.tangentAt(pole.t, tg)
    tg.y = 0
    tg.normalize()
    const lat = face + 4.5
    const side = -1
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(tg.x, tg.z))
    const g = groundHeightAt(p.y, lat)
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x - tg.z * side * lat, g - 3.5 + 4.5, p.z + tg.x * side * lat), q, new THREE.Vector3(9, 9, SODE.frontMin + 0.1)))
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), list.length)
  list.forEach((m, i) => mesh.setMatrixAt(i, m))
  return sodeFacadeFronts([mesh], track)
}

/** A plain mulberry32 die for the many tries of the crossarm test. */
function armDice(seed: number): () => number {
  let a = (seed * 0x9e3779b1) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('A5-N ningún 袖看板 por las crucetas: un frente a 10,4–11,6 u justo en el poste cuelga bajo la cruceta baja, o nada', () => {
  const poles = utilityPoles(track, platformStops(track), undefined, shells)
  const line = utilityLine(poles)
  assert.equal(UTILITY_POLES.armReach, 1.3)
  assert.equal(UTILITY_POLES.armLow, 6.8)
  let hung = 0
  let underArm = 0
  for (const face of [10.4, 10.7, 11.0, 11.3, 11.6]) {
    const fr = poleSideFronts(poles, face)
    assert.ok(fr.length > 10, `${fr.length} frentes junto a los postes a ${face} u`)
    // Only these fronts (no lots), under many dice: a front as narrow as SODE.frontMin lets one be, its sign within ±0.5 u of the pole.
    for (let k = 0; k < 160; k++) {
      const r = placeSodeSigns(track, [], armDice(k), { stops, boards, poles }, fr)
      assert.equal(wireClashes(r.signs, line), 0, `a ${face} u, dados ${k}`)
      hung += r.signs.length
      underArm += r.signs.filter((sg) => sg.y + sg.h / 2 <= track.pointAt(sg.t).y + UTILITY_POLES.armLow + 1e-6).length
    }
  }
  assert.ok(hung > 100, `${hung} letreros colgados junto a los postes`)
  assert.ok(underArm > 0, `${underArm} de ellos recortados bajo la cruceta`)
})

/** Points of a sign's plane (a 5 × 5 grid, edges included) inside a balcony's box. */
function signInBalcony(s: (typeof signs)[number], b: { x: number; z: number; yaw: number; depth: number; width: number; height: number; y0: number }): boolean {
  const q = signPlane(s)
  const ax = Math.cos(b.yaw)
  const az = -Math.sin(b.yaw)
  const fx = Math.sin(b.yaw)
  const fz = Math.cos(b.yaw)
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const x = q.cx + q.dx * q.hw * (i / 2)
      const z = q.cz + q.dz * q.hw * (i / 2)
      const y = q.cy + q.hh * (j / 2)
      const lx = (x - b.x) * ax + (z - b.z) * az
      const lz = (x - b.x) * fx + (z - b.z) * fz
      if (Math.abs(lx) < b.depth / 2 && Math.abs(lz) < b.width / 2 && y > b.y0 && y < b.y0 + b.height) return true
    }
  }
  return false
}

test('A5-N ningún 袖看板 dentro de un balcón de su lote: el plan real, con ?facadefam encendido y apagado', () => {
  const lines = fabricSightLines(railway, fabricSightTargets(railway, fabricCrossingT(railway)))
  let bitten = 0
  for (const familiesOn of [true, false]) {
    const balconies = fabricBalconies(lots, track, lines, familiesOn)
    assert.ok(balconies.length > 0)
    const inside = (list: readonly (typeof signs)[number][]) => list.filter((s) => s.kind === 'lot' && balconies.some((b) => signInBalcony(s, b))).length
    // Challenge exactly the same balconies with the production dice and a
    // second set of placements. Any collision in the blind pass must be
    // caught with the gate on, irrespective of how lots were indexed.
    for (let k = -1; k < 8; k++) {
      const stream = () => k < 0 ? worldStream('neon-sode') : armDice(k)
      const r = placeSodeSigns(track, lots, stream(), { stops, boards, balconies }, fronts)
      assert.equal(inside(r.signs), 0, `facadefam ${familiesOn ? 'on' : 'off'}, dados ${k}`)
      const blind = placeSodeSigns(track, lots, stream(), { stops, boards }, fronts)
      const hits = inside(blind.signs)
      bitten += hits
      if (hits > 0) assert.ok(r.refused.balcony > 0)
    }
  }
  assert.ok(bitten > 0, 'sin los balcones, algún letrero quedaba dentro de uno')
  // Game hands it the balconies cityFabric built (the same fuses), asked for the sign lots only and with NEITHER
  // of the two things that can only take a balcony away — the driver's sight lines and the orbit's gate (which
  // the builder runs with its own `tall`) — so what Game asks is always a superset of what was built, whatever
  // the front: a sign is refused where a balcony might be, never hung where one is.
  const GAME = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')
  assert.match(GAME, /balconies: GFX\.facadeDepth && !GFX\.facadeLegacy \? fabricBalconies\(getFabricLots\(\)\.filter\(sodeLot\), this\.streetTrack, \[\], GFX\.facadeFamilies, false, false\) : \[\]/)
  for (const familiesOn of [true, false]) {
    const asked = fabricBalconies(lots.filter(sodeLot), track, [], familiesOn, false, false)
    for (const tall of [true, false]) {
      const built = fabricBalconies(lots, track, lines, familiesOn, tall).filter((b) => sodeLot(b.lot))
      assert.ok(built.every((b) => asked.some((a) => a.lot === b.lot && a.x === b.x && a.z === b.z && a.y0 === b.y0 && a.height === b.height)), 'cada balcón construido está en lo que se pregunta')
    }
  }
  const FABRIC = readFileSync(join(here, '..', 'src', 'game', 'cityFabric.ts'), 'utf8')
  assert.match(FABRIC, /GFX\.facadeDepth && !GFX\.facadeLegacy\s*\?\s*fabricBalconies\(plan\.lots, track, fabricSightLines\(track, fabricSightTargets\(track, site\.crossingT\)\), GFX\.facadeFamilies, tall\)/)
  assert.match(GAME, /poles: utilityPoles\(this\.streetTrack, GFX\.poleClearance \? platformStops\(this\.streetTrack\) : \[\], undefined, GFX\.poleClearance \? this\.shells : undefined\)/)
})

test('A5-N un 袖看板 que sube por encima de la pared cuelga bajo el alero: separado lo que vuela (0,45) + 0,05', () => {
  assert.equal(SODE.eaveGap, 0.45 + 0.05)
  assert.ok(SODE.eaveGap <= 0.6, 'dentro de los 0,6 u del acta')
  let above = 0
  let below = 0
  for (const s of signs) {
    if (s.kind !== 'facade') continue
    // Its front: the nearest of the same side.
    let best = fronts[0]
    let bd = Infinity
    for (const f of fronts) {
      if (f.side !== s.side) continue
      let d = (f.t - s.t) * L
      d -= Math.round(d / L) * L
      if (Math.abs(d) < bd) {
        bd = Math.abs(d)
        best = f
      }
    }
    const gap = s.face - (s.lateral + s.w / 2)
    if (s.y + s.h / 2 > best.wallTop + 1e-6) {
      above++
      assert.ok(gap >= SODE.eaveGap - 1e-6, `sobre el alero a ${gap.toFixed(3)} u de la pared`)
    } else {
      below++
      assert.ok(Math.abs(gap - SODE.wallGap) < 1e-6)
    }
  }
  assert.ok(above > 0, `${above} sobre la pared, ${below} bajo ella`)
})
