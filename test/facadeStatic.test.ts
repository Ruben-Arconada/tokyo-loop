import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { mulberry32 } from '../src/game/Rng.ts'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { STOPPED_EYE } from '../src/game/stationKitRecipe.ts'
import { sectorizeWorld, setSectorsEnabled } from '../src/game/sectorize.ts'
import { tagGroup } from '../src/game/worldHash.ts'
import { parseGfxFlags } from '../src/game/gfxFlags.ts'
import {
  ARCHETYPES,
  FACADE_BOARD_COUNT,
  FACADE_PALETTES,
  FACADE_STOP_COUNT,
  FAC_STATIC_NO_FAMILY,
  FAMILY_MASKS,
  FAMILY_TRACK_POINTS,
  boardRuleAt,
  boardRuleGlsl,
  districtPalette,
  facStaticOf,
  facadeHashJs,
  familyGlsl,
  familyTrackPolyline,
  type FamilySite,
} from '../src/game/facadeLayout.ts'
import {
  FACADE_BOARDS_UNIFORM,
  FACADE_STATIC_UNIFORM,
  FACADE_STOPS_UNIFORM,
  FACADE_TOKYO_UNIFORM,
  FACADE_TRACK_UNIFORM,
  facStaticReport,
  makeFacadeMaterial,
  resetFacStaticForTests,
  setFacadeBoards,
  setFacadeAllBoards,
  harvestBoards,
  BOARD_LEFT,
  prepareFacadeStatic,
} from '../src/game/facadeShader.ts'

// ————————————————————————————————————————————————————————————————
// D5-2 · the per-building answer of the facade's vertex stage, computed once.
//
// The two rules (finish family; quiet backdrop behind a 駅名標 or an approach
// board) are emitted as GLSL by facadeLayout.ts and pasted by the shader. The
// optimisation reads their answer from `aFacStatic`, which facStaticOf writes
// per instance. These tests hold the three to each other:
//
//   · the GLSL, EXECUTED here as JS, against the TypeScript twin — on the
//     instances of a city laid on the real track and real stops;
//   · `?sectors=1,4,8` and two round trips of setSectorsEnabled: no geometry
//     carrying aFacStatic is shared by two InstancedMesh, and every piece's
//     attribute is ITS instances' answer (0 discrepancies);
//   · the vertex stage reads the attribute behind a uniform branch, and the
//     loops are only on the other side of it.
//
// The image check (facstatic on = legacy, ≤ 1/255, in the 66 poses) and the
// GPU check (the same GLSL run with transform feedback on the real pools) are
// browser measurements; they are in the package's report.
// ————————————————————————————————————————————————————————————————

const SHADER = readFileSync(new URL('../src/game/facadeShader.ts', import.meta.url), 'utf8')

test('instanced facades shade each window inside its existing bay, leaving landmarks and parallax separate', () => {
  const opts = { palette: FACADE_PALETTES.downtown, glass: 0x334455 }
  const mat = makeFacadeMaterial(opts)
  const baked = makeFacadeMaterial({ ...opts, baked: true })
  assert.equal(mat.defines?.FACADE_SHADE, '')
  assert.equal(mat.defines?.FACADE_REVEAL, undefined)
  assert.equal(baked.defines?.FACADE_SHADE, undefined)
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
  mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const table = shader.fragmentShader.match(/const vec3 FACADE_RECESS.*;/)?.[0]
  assert.ok(table)
  const profiles = [...table.matchAll(/vec3\(([^)]+)\)/g)]
  assert.equal(profiles.length, ARCHETYPES.length)
  for (const [i, { x0, x1, y0, y1 }] of ARCHETYPES.entries()) {
    const [scale, slope, offset] = profiles[i][1].split(',').map(Number)
    assert.ok(Math.abs((x1 - x0) * scale - 1) < 1e-5)
    assert.ok(slope * ((y0 + y1) / 2) + offset < 0, 'centre of the pane is clear')
    assert.ok(slope * y1 + offset > 1, 'lintel is in full shadow')
  }
})

// The game's site: the real track, the stops City fills (fillFacadeSite), a few approach boards.
const track = new Track()
const poly = familyTrackPolyline(track)
FACADE_TRACK_UNIFORM.value.forEach((v, i) => v.set(poly[4 * i], poly[4 * i + 1], poly[4 * i + 2], poly[4 * i + 3]))
{
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let s = 0; s < STATIONS.length && s < FACADE_STOP_COUNT; s++) {
    const t = track.markerFor(s).tFraction
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    if (s === 0) FACADE_TOKYO_UNIFORM.value.set(p.x, p.z)
    const k = STATIONS[s].doorSide === 'left' ? 1 : 2
    FACADE_STOPS_UNIFORM.value[s].set(p.x + tg.x * STOPPED_EYE.z, p.z + tg.z * STOPPED_EYE.z, tg.x * k, tg.z * k)
  }
}
// Boards where Scenery stands them: 7.5 u to the driver's left of the track point, before each of a dozen stations.
const boardList: { x: number; z: number; tx: number; tz: number }[] = []
for (let s = 0; s < 12; s++) {
  const t = (track.markerFor(s).tFraction - 0.004 + 1) % 1
  const p = track.pointAt(t)
  const tg = track.tangentAt(t)
  const l = Math.hypot(tg.x, tg.z)
  boardList.push({ x: p.x, z: p.z, tx: tg.x / l, tz: tg.z / l })
}
setFacadeBoards(boardList)
const stops4 = () => Float32Array.from(FACADE_STOPS_UNIFORM.value.flatMap((v) => [v.x, v.y, v.z, v.w]))
const boards4 = () => Float32Array.from(FACADE_BOARDS_UNIFORM.value.flatMap((v) => [v.x, v.y, v.z, v.w]))
const tokyo = { x: Math.fround(FACADE_TOKYO_UNIFORM.value.x), z: Math.fround(FACADE_TOKYO_UNIFORM.value.y) }
const siteOf = (tier: 'urban' | 'mid' | 'quiet'): FamilySite => ({ ...FAMILY_MASKS[tier], track: poly, tokyo })

type V = { x: number; y: number; z?: number; w?: number }

/** The emitted family GLSL run as JS (the same translation as test/facadeLayout.test.ts). */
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
    .replace(/famC \/ famK5/, 'Math.floor(famC / famK5)')
  const run = new Function('famP', 'uFacTrack', 'uFacFamMask', 'uFacTokyo', 'h', 'U', 'clamp', `${js}; return famPick`)
  const tr = Array.from({ length: site.track.length / 4 }, (_, i) => ({ x: site.track[4 * i], y: site.track[4 * i + 1], z: site.track[4 * i + 2], w: site.track[4 * i + 3] }))
  return run(
    { x: Math.fround(x), y: Math.fround(z) },
    tr,
    { x: site.far, y: site.near },
    { x: site.tokyo.x, y: site.tokyo.z },
    (n: number) => facadeHashJs(n >>> 0),
    (v: number) => Math.trunc(v) >>> 0,
    (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  ) as number
}

/**
 * The emitted wedge-and-box GLSL run as JS. It is vector GLSL, so this
 * translates exactly the statement forms it contains — and fails loudly the
 * day the text grows one it does not know (every `vec` must be gone).
 */
const boardJs = (() => {
  let js = boardRuleGlsl()
    .replace(/\/\/[^\n]*\n/g, '\n')
    .replace(/for \(int i = 0; i < (\d+); i\+\+\)/g, 'for (let i = 0; i < $1; i++)')
    .replace(/vec4 (\w+) = (\w+)\[i\];/g, 'const $1 = $2[i];')
    .replace(/float (\w+) = length\((\w+)\.zw\);/g, 'const $1 = Math.hypot($2.z, $2.w);')
    .replace(/vec2 (\w+) = (\w+)\.zw \/ ([^;]+);/g, 'const $1 = { x: $2.z / ($3), y: $2.w / ($3) };')
    .replace(/vec2 (\w+) = (\([^;]+\)) \* vec2\(([^,]+), ([^)]+)\);/g, 'const $1 = { x: $2 * ($3), y: $2 * ($4) };')
    .replace(/vec2 (\w+) = (\w+) - (\w+)\.xy;/g, 'const $1 = { x: $2.x - $3.x, y: $2.y - $3.y };')
    .replace(/float (\w+) = dot\((\w+), (\w+)\.zw\);/g, 'const $1 = $2.x * $3.z + $2.y * $3.w;')
    .replace(/float (\w+) = dot\((\w+), vec2\(([^,]+), ([^)]+)\)\);/g, 'const $1 = $2.x * ($3) + $2.y * ($4);')
    .replace(/float (\w+) = dot\((\w+), (\w+)\);/g, 'const $1 = $2.x * $3.x + $2.y * $3.y;')
    .replace(/\bmax\(/g, 'Math.max(')
  assert.ok(!/\bvec|\bfloat |\bdot\(|\blength\(/.test(js), `forma GLSL sin traducir:\n${js}`)
  js = js.replace(/(\d+\.\d+)/g, (m) => String(Math.fround(Number(m))))
  return new Function('wP', 'wR', 'uFacStops', 'uFacBoards', `let kBoard = false;\n${js}\nreturn kBoard`) as (wP: V, wR: number, s: V[], b: V[]) => boolean
})()
const asVec = (a: Float32Array): V[] => Array.from({ length: a.length / 4 }, (_, i) => ({ x: a[4 * i], y: a[4 * i + 1], z: a[4 * i + 2], w: a[4 * i + 3] }))

/** A city of instanced boxes along the real line (both flanks, 10-140 u out, all sizes the city deals). */
function cityPool(n: number, seed: number, geo: THREE.BufferGeometry, material: THREE.Material): THREE.InstancedMesh {
  const rnd = mulberry32(seed)
  const mesh = new THREE.InstancedMesh(geo, material, n)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(0.5), 3)
  const o = new THREE.Object3D()
  for (let i = 0; i < n; i++) {
    const t = rnd()
    const p = track.pointAt(t)
    const tg = track.tangentAt(t)
    const l = Math.hypot(tg.x, tg.z)
    const lat = (rnd() < 0.5 ? -1 : 1) * (10 + rnd() * 130)
    o.position.set(p.x + (tg.z / l) * lat, 10, p.z - (tg.x / l) * lat)
    o.rotation.set(0, rnd() * Math.PI, 0)
    o.scale.set(6 + rnd() * 20, 4 + rnd() * 120, 6 + rnd() * 20)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  }
  return mesh
}

test('regla de cuña y caja: el GLSL que pega el sombreador, ejecutado aquí, ES boardRuleAt (0 discrepancias)', () => {
  assert.match(SHADER, /\$\{boardRuleGlsl\(\)\}/)
  const stops = stops4()
  const boards = boards4()
  const S = asVec(stops)
  const B = asVec(boards)
  let yes = 0
  let n = 0
  const rnd = mulberry32(0xd52)
  // Dense around the stops and boards (where the answer flips) and anywhere on the ring.
  const centres = [...S.slice(0, STATIONS.length), ...B.slice(0, boardList.length)]
  for (let i = 0; i < 40000; i++) {
    const c = centres[i % centres.length]
    const x = Math.fround(i % 4 === 0 ? (rnd() - 0.5) * 5000 : c.x + (rnd() - 0.5) * 400)
    const z = Math.fround(i % 4 === 0 ? (rnd() - 0.5) * 5600 : c.y + (rnd() - 0.5) * 400)
    const r = Math.fround(2 + rnd() * 20)
    const glsl = boardJs({ x, y: z }, r, S, B)
    assert.equal(boardRuleAt(x, z, r, stops, boards), glsl, `(${x}, ${z}) r ${r}`)
    if (glsl) yes++
    n++
  }
  assert.ok(yes > 2000 && yes < n - 2000, `la muestra tiene que ver las dos respuestas (${yes} de ${n})`)
})

test('aFacStatic: la familia y la cuña de cada instancia salen de las mismas reglas (familia = GLSL ejecutado en JS)', () => {
  const stops = stops4()
  const boards = boards4()
  const S = asVec(stops)
  const B = asVec(boards)
  const box = new THREE.BoxGeometry(1, 1, 1)
  const mat = new THREE.MeshStandardMaterial()
  for (const tier of ['urban', 'mid', 'quiet'] as const) {
    const pool = cityPool(3000, 0x5a + tier.length, box, mat)
    const m = pool.instanceMatrix.array as Float32Array
    for (let i = 0; i < pool.count; i++) {
      const o = i * 16
      const r = 0.5 * Math.hypot(Math.hypot(m[o], m[o + 1], m[o + 2]), Math.hypot(m[o + 8], m[o + 9], m[o + 10]))
      const [fam, board] = facStaticOf(m[o + 12], m[o + 14], r, siteOf(tier), true, stops, boards)
      assert.equal(fam, familyFromGlsl(m[o + 12], m[o + 14], siteOf(tier)), `${tier} #${i}`)
      assert.equal(board, boardJs({ x: m[o + 12], y: m[o + 14] }, Math.fround(r), S, B) ? 1 : 0, `${tier} #${i} cuña`)
    }
  }
  // No family dealt, not loud: the shader never asks, and the attribute says so.
  assert.deepEqual(facStaticOf(100, 100, 5, null, false, stops, boards), [FAC_STATIC_NO_FAMILY, 0])
})

/** A frame of draws: the material hook runs for every InstancedMesh in the scene, as three calls it. */
function drawAll(scene: THREE.Scene, frame: number) {
  const renderer = { info: { render: { frame } } } as unknown as THREE.WebGLRenderer
  const camera = new THREE.PerspectiveCamera()
  scene.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.isInstancedMesh || !(m.material as THREE.Material).onBeforeRender) return
    // As three's renderObject: the material's hook, the draw (which reads `count` now), the object's after-hook.
    ;(m.material as THREE.Material).onBeforeRender(renderer, scene, camera, m.geometry, m, null as unknown as THREE.Group)
    drawn.set(m, m.count)
    m.onAfterRender(renderer, scene, camera, m.geometry, m.material as THREE.Material, null as unknown as THREE.Group)
  })
}
/** The instance count each pool was DRAWN with in the last drawAll (0: its draw was held). */
const drawn = new Map<THREE.InstancedMesh, number>()

test('?sectors=1,4,8 y dos vueltas de setSectorsEnabled: ninguna geometría con aFacStatic la comparten dos InstancedMesh, y cada trozo lleva SU respuesta', () => {
  assert.equal(FACADE_STATIC_UNIFORM.value, 1, 'el fusible nace encendido')
  for (const sectors of [1, 4, 8]) {
    resetFacStaticForTests()
    const scene = new THREE.Scene()
    // Two districts: a loud one (signs ×2.2, so the wedge is asked) and a quiet one; the towers of
    // each share ONE box per district, and the fabric's two pools share one box between them (cityFabric.ts).
    const loud = makeFacadeMaterial({ palette: districtPalette('youth', true), glass: 0x334455, families: true, kanbanNight: 2.2, familyMask: [FAMILY_MASKS.urban.far, FAMILY_MASKS.urban.near] })
    const quiet = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455, families: true, familyMask: [FAMILY_MASKS.quiet.far, FAMILY_MASKS.quiet.near] })
    const towerBox = new THREE.BoxGeometry(1, 1, 1)
    const fabricBox = new THREE.BoxGeometry(1, 1, 1)
    scene.add(tagGroup(cityPool(270, 1, towerBox, loud), 'city-buildings-youth'))
    scene.add(tagGroup(cityPool(270, 2, new THREE.BoxGeometry(1, 1, 1), quiet), 'city-buildings-shitamachi'))
    scene.add(tagGroup(cityPool(400, 3, fabricBox, loud), 'city-fabric-youth'))
    scene.add(tagGroup(cityPool(400, 4, fabricBox, quiet), 'city-fabric-shitamachi'))
    const report = sectorizeWorld(scene, { sectors })
    if (sectors > 1) assert.ok(report.pairs.length >= 4, `${sectors}: ${report.pairs.length} pools partidos`)
    // First frame, then the A/B probe's round trips, a frame each.
    let frame = 1
    drawAll(scene, frame++)
    for (let k = 0; k < 2; k++) {
      setSectorsEnabled(report, false)
      drawAll(scene, frame++)
      setSectorsEnabled(report, true)
      drawAll(scene, frame++)
    }
    // Every mesh that ever drew: what is in the scene now plus what the probe parked.
    const meshes = new Set<THREE.InstancedMesh>()
    scene.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) meshes.add(o as THREE.InstancedMesh) })
    for (const p of report.pairs) { meshes.add(p.original); for (const q of p.pieces) meshes.add(q) }
    const byGeo = new Map<THREE.BufferGeometry, THREE.InstancedMesh>()
    const stops = stops4()
    const boards = boards4()
    let checked = 0
    for (const mesh of meshes) {
      if (!mesh.count) continue
      const a = mesh.geometry.getAttribute('aFacStatic') as THREE.InstancedBufferAttribute | undefined
      assert.ok(a, `${mesh.userData.group ?? mesh.name}: sin aFacStatic tras dibujarse`)
      const other = byGeo.get(mesh.geometry)
      assert.ok(!other, `${sectors} sectores: dos InstancedMesh comparten la geometría de aFacStatic`)
      byGeo.set(mesh.geometry, mesh)
      assert.equal(mesh.geometry.userData.facStaticOwner, mesh.id)
      assert.deepEqual(mesh.geometry.userData.derived, ['aFacStatic'], 'declarado derivado: ningún hash lo digiere')
      const u = (mesh.material as THREE.Material).userData.facadeUniforms
      const site: FamilySite = { far: u.uFacFamMask.value.x, near: u.uFacFamMask.value.y, track: poly, tokyo }
      // The flag is written for every district (the awnings ask it too), loud or not.
      const m = mesh.instanceMatrix.array as Float32Array
      for (let i = 0; i < mesh.count; i++) {
        const o = i * 16
        const r = 0.5 * Math.hypot(Math.hypot(m[o], m[o + 1], m[o + 2]), Math.hypot(m[o + 8], m[o + 9], m[o + 10]))
        const want = facStaticOf(m[o + 12], m[o + 14], r, site, true, stops, boards)
        assert.equal(a.array[2 * i], want[0], `${sectors} sectores: familia del trozo, instancia ${i}`)
        assert.equal(a.array[2 * i + 1], want[1], `${sectors} sectores: cuña del trozo, instancia ${i}`)
        assert.equal(a.array[2 * i], familyFromGlsl(m[o + 12], m[o + 14], site), 'familia = GLSL')
        checked++
      }
      // The copy keeps what the hashes key on.
      assert.equal(mesh.geometry.type, 'BoxGeometry')
    }
    assert.ok(checked >= 1340, `${sectors}: ${checked} instancias`)
    const rep = facStaticReport()
    // The canonical world (no sectors) is answered on its first frame: 0 late.
    if (sectors === 1) assert.equal(rep.late, 0, JSON.stringify(rep))
  }
})

test('un cambio de carteles (setFacadeBoards) hace que cada pool vuelva a responder antes de su siguiente dibujo', () => {
  resetFacStaticForTests()
  const scene = new THREE.Scene()
  const loud = makeFacadeMaterial({ palette: districtPalette('youth', true), glass: 0x334455, families: true, kanbanNight: 2.2 })
  const pool = cityPool(500, 9, new THREE.BoxGeometry(1, 1, 1), loud)
  scene.add(pool)
  drawAll(scene, 1)
  const before = Float32Array.from((pool.geometry.getAttribute('aFacStatic') as THREE.BufferAttribute).array as Float32Array)
  // A board in front of every pool's first instance: its flag must come on.
  const m = pool.instanceMatrix.array as Float32Array
  setFacadeBoards([{ x: m[12] - 30, z: m[14], tx: 1, tz: 0 }, { x: m[12] - 30, z: m[14] + 20, tx: 1, tz: 0 }])
  drawAll(scene, 2)
  const after = (pool.geometry.getAttribute('aFacStatic') as THREE.BufferAttribute).array as Float32Array
  assert.notDeepEqual(Array.from(after), Array.from(before))
  setFacadeBoards(boardList)
  drawAll(scene, 3)
  assert.deepEqual(Array.from((pool.geometry.getAttribute('aFacStatic') as THREE.BufferAttribute).array as Float32Array), Array.from(before))
})

test('el vértice lee la respuesta tras una rama UNIFORME; los bucles 64/30/24 solo viven al otro lado', () => {
  // This switch (aFacStatic or the loops) is a shared uniform, not a define: one program either way (155 keys).
  assert.match(SHADER, /FACADE_STATIC_UNIFORM = \{ value: GFX\.facadeStatic \? 1 : 0 \}/)
  assert.match(SHADER, /uFacStaticOn: FACADE_STATIC_UNIFORM,/)
  assert.ok(!/defines[^\n]*STATIC/i.test(SHADER) && !/#if(n?def)?[^\n]*STATIC/i.test(SHADER))
  const vert = SHADER.slice(SHADER.indexOf('const VERTEX_MAIN'), SHADER.indexOf('function familyTableGlsl'))
  // Family: the walk is in the else of `if (uFacStaticOn > 0.5)`.
  const fam = vert.slice(vert.indexOf('if (uFacStaticOn > 0.5) {\n      famPickS'))
  assert.ok(fam.length > 0, 'la familia lee aFacStatic tras la rama uniforme')
  assert.ok(fam.indexOf('} else {') < fam.indexOf('${familyGlsl(false)}'))
  assert.match(vert, /famPickS = uint\(min\(aFacStatic\.x, 4\.0\) \+ 0\.5\);/)
  // Wedge and box: the same.
  const brd = vert.slice(vert.indexOf('if (uFacStaticOn > 0.5) {\n      // D5-2: the same answer'))
  assert.ok(brd.indexOf('kBoard = aFacStatic.y > 0.5;') < brd.indexOf('} else {'))
  assert.ok(brd.indexOf('} else {') < brd.indexOf('${boardRuleGlsl()}'))
  // The shared layout defines the number of packed vec4s in the fallback shader.
  assert.ok(familyGlsl(false).includes(`for (int i = 0; i < ${FAMILY_TRACK_POINTS}; i++)`))
  assert.ok(FAMILY_TRACK_POINTS % 2 === 0)
  assert.ok(FAMILY_TRACK_POINTS / 2 + FACADE_STOP_COUNT + FACADE_BOARD_COUNT <= 144, 'margen para matrices, iluminación y atmósfera de WebGL2')
  assert.match(boardRuleGlsl(), new RegExp(`i < ${FACADE_STOP_COUNT};[\\s\\S]*i < ${FACADE_BOARD_COUNT};`))
  assert.equal((vert.match(/\bfor \(/g) ?? []).length, 0, 'ningún bucle escrito a mano en VERTEX_MAIN')
  // The attribute is the instanced variant's only (the landmarks bake theirs and never loop).
  assert.match(SHADER, /#ifndef FACADE_BAKED\nattribute vec2 aFacStatic;\n#endif/)
  // Its cost goes to the production header, the late part too.
  assert.match(SHADER, /addBuildMs\('facStatic', ms\)/)
  // Behind a board (lectura ferroviaria): no awning and no extra-lit display window, in every district.
  assert.match(SHADER, /vFacBoard = uFacStaticOn > 0\.5 \? aFacStatic\.y : \(kBoard \? 1\.0 : 0\.0\);/)
  assert.match(SHADER, /: k1 >= \$\{f5\(AWNING_NONE_SHARE\)\}\) && vFacBoard < 0\.5\)/)
  assert.match(SHADER, /\(loud \? 1\.0 : 0\.0\) \* \(1\.0 - vFacBoard\)\);/)
  // The flag is asked for every material (loud or not) against the uniform's boards AND every board placed.
  assert.match(SHADER, /facStaticOf\(m\[o \+ 12\], m\[o \+ 14\], r, site, true, stops, boards\)/)
})

test('carteles de aproximación: el toldo y el escaparate preguntan por TODOS los colocados, no solo por los del uniform ruidoso', () => {
  // Scenery's convention, pinned to its source: the board 7.5 to the driver's left (normal (−tz, tx) × −7.5), facing −tangent.
  const scenery = readFileSync(new URL('../src/game/Scenery.ts', import.meta.url), 'utf8')
  assert.match(scenery, /const pos = p\.clone\(\)\.addScaledVector\(normal, -7\.5\)/)
  assert.match(scenery, /const normal = new THREE\.Vector3\(-tangent\.z, 0, tangent\.x\)\.normalize\(\)/)
  assert.match(scenery, /dummy\.rotation\.set\(0, Math\.atan2\(-tangent\.x, -tangent\.z\), 0\)/)
  assert.match(scenery, /tagGroup\(mesh, `approach-boards-\$\{DISTANCES\[di\]\}m`\)/)
  assert.equal(BOARD_LEFT, 7.5)
  // A scene with boards placed as Scenery places them, before a dozen stations (the same twelve as boardList).
  const scene = new THREE.Scene()
  const boards = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.25), new THREE.MeshBasicMaterial(), boardList.length)
  const o = new THREE.Object3D()
  boardList.forEach((b, i) => {
    const nx = -b.tz, nz = b.tx
    o.position.set(b.x - 7.5 * nx, 3, b.z - 7.5 * nz)
    o.rotation.set(0, Math.atan2(-b.tx, -b.tz), 0)
    o.updateMatrix()
    boards.setMatrixAt(i, o.matrix)
  })
  scene.add(tagGroup(boards, 'approach-boards-250m'))
  const got = harvestBoards(scene)
  assert.equal(got.length, boardList.length * 4)
  boardList.forEach((b, i) => {
    for (const [k, v] of [b.x, b.z, b.tx, b.tz].entries()) assert.ok(Math.abs(got[i * 4 + k] - v) < 1e-3, `cartel ${i}.${k}: ${got[i * 4 + k]} ≠ ${v}`)
  })
  // The loud uniform keeps none of them (a quiet line): a QUIET building right behind one must still get the flag.
  resetFacStaticForTests()
  setFacadeBoards([])
  const quiet = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455 })
  const pool = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), quiet, boardList.length)
  boardList.forEach((b, i) => {
    // 20 ahead of the board's track point and 15 to its left: inside KANBAN_APPROACH_BOX.
    o.position.set(b.x + 20 * b.tx + 15 * b.tz, 6, b.z + 20 * b.tz - 15 * b.tx)
    o.rotation.set(0, 0, 0)
    o.scale.set(6, 12, 6)
    o.updateMatrix()
    pool.setMatrixAt(i, o.matrix)
  })
  scene.add(pool)
  drawAll(scene, 1)
  const a = pool.geometry.getAttribute('aFacStatic') as THREE.BufferAttribute
  for (let i = 0; i < pool.count; i++) assert.equal(a.array[2 * i + 1], 1, `edificio ${i} detrás de un cartel no ruidoso`)
  // …and the explicit list (setFacadeAllBoards, the integrator's call) gives the same answer.
  resetFacStaticForTests()
  setFacadeAllBoards(boardList)
  drawAll(scene, 2)
  for (let i = 0; i < pool.count; i++) assert.equal((pool.geometry.getAttribute('aFacStatic') as THREE.BufferAttribute).array[2 * i + 1], 1)
  assert.equal(facStaticReport().loudMismatch, 0)
  setFacadeBoards(boardList)
})

test('un pool que aparece tarde no se dibuja ni un frame sin su atributo: ese dibujo se retiene y el siguiente es completo', () => {
  resetFacStaticForTests()
  const scene = new THREE.Scene()
  const loud = makeFacadeMaterial({ palette: districtPalette('youth', true), glass: 0x334455, families: true, kanbanNight: 2.2 })
  const first = cityPool(300, 11, new THREE.BoxGeometry(1, 1, 1), loud)
  scene.add(first)
  drawAll(scene, 1)
  // The first frame: every pool swept is held (its draw would have used the geometry without aFacStatic)…
  assert.equal(drawn.get(first), 0)
  assert.equal(first.count, 300, 'y su cuenta vuelve justo después')
  drawAll(scene, 2)
  assert.equal(drawn.get(first), 300)
  // A pool attached later (a sector piece, the A/B's round trip): held on its first draw, whole on the next.
  const late = cityPool(200, 12, new THREE.BoxGeometry(1, 1, 1), loud)
  scene.add(late)
  drawAll(scene, 3)
  assert.equal(drawn.get(late), 0)
  assert.equal(drawn.get(first), 300, 'los demás no se tocan')
  assert.equal(late.count, 200)
  drawAll(scene, 4)
  assert.equal(drawn.get(late), 200)
  const rep = facStaticReport()
  assert.equal(rep.late, 1)
  assert.equal(rep.held, 2)
  assert.equal(late.onAfterRender, THREE.Object3D.prototype.onAfterRender, 'el gancho del objeto queda como estaba')
})

/** Every instance of `mesh` carries the answer the rules give (family and quiet-backdrop flag), on a geometry of its own. */
function assertAnswered(mesh: THREE.InstancedMesh, label: string) {
  const a = mesh.geometry.getAttribute('aFacStatic') as THREE.InstancedBufferAttribute | undefined
  assert.ok(a, `${label}: sin aFacStatic`)
  assert.equal(mesh.geometry.userData.facStaticOwner, mesh.id, `${label}: la geometría es suya`)
  assert.ok((mesh.geometry.userData.derived as string[]).includes('aFacStatic'), `${label}: declarado derivado`)
  const u = (mesh.material as THREE.Material).userData.facadeUniforms
  const site: FamilySite | null = u.uFacFam.value.x > 0.5 ? { far: u.uFacFamMask.value.x, near: u.uFacFamMask.value.y, track: poly, tokyo } : null
  const stops = stops4()
  const boards = boards4()
  const m = mesh.instanceMatrix.array as Float32Array
  for (let i = 0; i < mesh.count; i++) {
    const o = i * 16
    const r = 0.5 * Math.hypot(Math.hypot(m[o], m[o + 1], m[o + 2]), Math.hypot(m[o + 8], m[o + 9], m[o + 10]))
    const want = facStaticOf(m[o + 12], m[o + 14], r, site, true, stops, boards)
    assert.equal(a.array[2 * i], want[0], `${label}: familia, instancia ${i}`)
    assert.equal(a.array[2 * i + 1], want[1], `${label}: cuña, instancia ${i}`)
  }
}

test('A5-F1 · prepareFacadeStatic responde a todos los pools ANTES del primer render: la única imagen de la pantalla de inicio sale entera (nada retenido), y repetirla no hace nada', () => {
  resetFacStaticForTests()
  const scene = new THREE.Scene()
  const loud = makeFacadeMaterial({ palette: districtPalette('youth', true), glass: 0x334455, families: true, kanbanNight: 2.2, familyMask: [FAMILY_MASKS.urban.far, FAMILY_MASKS.urban.near] })
  const quiet = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455, families: true, familyMask: [FAMILY_MASKS.quiet.far, FAMILY_MASKS.quiet.near] })
  const row = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455, archetype: 1 })
  row.name = 'near-row-facade'
  const shared = new THREE.BoxGeometry(1, 1, 1)
  const pools = [cityPool(300, 21, shared, loud), cityPool(300, 22, shared, quiet), cityPool(200, 23, new THREE.BoxGeometry(1, 1, 1), row)]
  for (const p of pools) scene.add(p)
  const renderer = { info: { render: { frame: 30 } } } as unknown as THREE.WebGLRenderer
  prepareFacadeStatic(scene, renderer)
  pools.forEach((p, i) => assertAnswered(p, `pool ${i}`))
  assert.notEqual(pools[0].geometry, pools[1].geometry, 'la caja compartida se separa: cada pool la suya')
  let rep = facStaticReport()
  assert.equal(rep.pools, 3)
  assert.equal(rep.held, 0, 'fuera de un render no se retiene nada')
  // Idempotent and cheap: the same geometries, nothing recomputed.
  const geos = pools.map((p) => p.geometry)
  prepareFacadeStatic(scene, renderer)
  assert.deepEqual(pools.map((p) => p.geometry), geos)
  assert.equal(facStaticReport().pools, 3)
  // The first render (frame 31, the start screen): every pool drawn whole, none held, none late.
  drawAll(scene, 31)
  for (const p of pools) assert.equal(drawn.get(p), p.count, 'dibujado entero en el primer frame')
  rep = facStaticReport()
  assert.equal(rep.held, 0)
  assert.equal(rep.late, 0)
  assert.equal(rep.pools, 3)
  // `?facstatic=legacy`: it does nothing. (Without the call, the material hook still answers on the first draw, held once: the test above.)
  assert.match(SHADER.slice(SHADER.indexOf('export function prepareFacadeStatic')), /^[^\n]*\n\s*if \(FACADE_STATIC_UNIFORM\.value < 0\.5\) return/)
})

test('A5-F2 · el barrido reconoce la fachada por lo que ES (sus uniforms, no horneada), no por su nombre: las casas de la franja (near-row-facade) se responden en el primer frame aunque no se dibujen en él', () => {
  resetFacStaticForTests()
  const scene = new THREE.Scene()
  const loud = makeFacadeMaterial({ palette: districtPalette('youth', true), glass: 0x334455, families: true, kanbanNight: 2.2 })
  const row = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455, archetype: 1 })
  row.name = 'near-row-facade'
  const baked = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455, baked: true })
  const towers = cityPool(300, 31, new THREE.BoxGeometry(1, 1, 1), loud)
  const houses = cityPool(200, 32, new THREE.BoxGeometry(1, 1, 1), row)
  const landmark = cityPool(40, 33, new THREE.BoxGeometry(1, 1, 1), baked)
  scene.add(towers, houses, landmark)
  // Frame 1 draws only the towers (the strip's houses out of the starting view).
  const renderer = { info: { render: { frame: 1 } } } as unknown as THREE.WebGLRenderer
  const camera = new THREE.PerspectiveCamera()
  ;(towers.material as THREE.Material).onBeforeRender(renderer, scene, camera, towers.geometry, towers, null as unknown as THREE.Group)
  towers.onAfterRender(renderer, scene, camera, towers.geometry, towers.material as THREE.Material, null as unknown as THREE.Group)
  assertAnswered(houses, 'near-row-facade')
  assert.equal(landmark.geometry.getAttribute('aFacStatic'), undefined, 'la variante horneada no lleva atributo')
  // Its first draw, later: nothing to do, not held, not late.
  drawAll(scene, 2)
  assert.equal(drawn.get(houses), houses.count)
  const rep = facStaticReport()
  assert.equal(rep.late, 0, JSON.stringify(rep))
  assert.equal(rep.pools, 2)
  assert.match(SHADER, /function facadeUniformsOf\(o: THREE\.Object3D\)/)
  assert.ok(!/\.name === 'facade'/.test(SHADER), 'ningún barrido pregunta por el nombre')
})

test('A5-F3 · un trozo cortado DESPUÉS de responder su pool (la A/B de sectores) adopta el atributo copiado: ni recálculo, ni frame retenido, ni tardío; y sigue siendo suyo y correcto', () => {
  resetFacStaticForTests()
  const scene = new THREE.Scene()
  const loud = makeFacadeMaterial({ palette: districtPalette('youth', true), glass: 0x334455, families: true, kanbanNight: 2.2, familyMask: [FAMILY_MASKS.urban.far, FAMILY_MASKS.urban.near] })
  const quiet = makeFacadeMaterial({ palette: FACADE_PALETTES.shitamachi, glass: 0x334455, families: true, familyMask: [FAMILY_MASKS.quiet.far, FAMILY_MASKS.quiet.near] })
  const box = new THREE.BoxGeometry(1, 1, 1)
  scene.add(tagGroup(cityPool(500, 41, box, loud), 'city-buildings-youth'))
  scene.add(tagGroup(cityPool(500, 42, box, quiet), 'city-fabric-shitamachi'))
  drawAll(scene, 1)
  drawAll(scene, 2)
  const before = facStaticReport()
  // The probe's lazy cut, in the middle of the run.
  const report = sectorizeWorld(scene, { sectors: 6 })
  const pieces = report.pairs.flatMap((p) => p.pieces)
  assert.ok(pieces.length >= 6, `${pieces.length} trozos`)
  drawAll(scene, 3)
  for (const q of pieces) {
    assert.equal(drawn.get(q), q.count, 'el trozo se dibuja entero en su primer frame')
    assertAnswered(q, `trozo ${q.name}`)
  }
  let rep = facStaticReport()
  assert.equal(rep.pools, before.pools, 'nada recalculado')
  assert.equal(rep.geometries, before.geometries, 'ninguna geometría nueva')
  assert.equal(rep.held, before.held)
  assert.equal(rep.late, before.late)
  assert.equal(rep.adopted, pieces.length)
  // No geometry shared by two pieces.
  assert.equal(new Set(pieces.map((q) => q.geometry)).size, pieces.length)
  // The round trips of the probe: the pools come back answered, the pieces keep theirs.
  setSectorsEnabled(report, false)
  drawAll(scene, 4)
  setSectorsEnabled(report, true)
  drawAll(scene, 5)
  rep = facStaticReport()
  assert.equal(rep.pools, before.pools)
  assert.equal(rep.held, before.held)
  // A new input (the boards) still refreshes an adopted piece in place, on its own geometry.
  const geos = pieces.map((q) => q.geometry)
  setFacadeBoards(boardList.slice(0, 3))
  drawAll(scene, 6)
  assert.deepEqual(pieces.map((q) => q.geometry), geos)
  for (const q of pieces) assertAnswered(q, `trozo ${q.name} tras cambiar carteles`)
  setFacadeBoards(boardList)
  drawAll(scene, 7)
  // A geometry somebody owns is never adopted: only a fresh copy nobody owns.
  assert.match(SHADER, /if \(geo\.userData\.facStaticOwner !== undefined\) return/)
})

test('A5-F4/F5 · sin respuesta por edificio no hay profundidad (?facstatic=legacy apaga toldo, alféizar y hueco); el diagnóstico de carteles ruidosos es solo de desarrollo', () => {
  // The painted depth is `facadeReveal`, which gfxFlags only grants with the per-building answer (and with what it is painted over).
  assert.match(SHADER, /export const FACADE_DEPTH_UNIFORM = \{ value: GFX\.facadeReveal \? 1 : 0 \}/)
  assert.equal(parseGfxFlags('?facreveal=on&facstatic=legacy', false).facadeReveal, false)
  assert.equal(parseGfxFlags('?facreveal=on&facdepth=off', false).facadeReveal, false)
  assert.equal(parseGfxFlags('?facreveal=on', false).facadeReveal, true)
  // Every depth effect hangs off that: the vertex view by the uniform, depthK by the define (a compile-time zero without it).
  assert.match(SHADER, /#ifdef FACADE_REVEAL\n  float depthK = uFacDepthOn \* [^\n]+\n#else\n  const float depthK = 0\.0;\n#endif/)
  assert.match(SHADER, /if \(uFacDepthOn > 0\.5 && vFacadeFace < 4u\)/)
  assert.match(SHADER, /if \(import\.meta\.env\?\.DEV && loudMaterial && board !== facStaticOf\(/)
})
