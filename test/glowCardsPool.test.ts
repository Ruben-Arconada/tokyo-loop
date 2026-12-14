import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { NEON_RECORD, SODE, SODE_POOL_RECORD } from '../src/game/neonAtlas.ts'
import { WET, nextWetness } from '../src/game/trackBed.ts'

// ————————————————————————————————————————————————————————————————
// The halos and pools of light of the 袖看板 (D5-4, glowCards.ts): one draw
// and one program, the pools lying down in it; never under a roof; no clock;
// the pool's wetness is Game's `wetShown` and nothing else; and with
// `?sode=off` the halo program of today.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(here, '..', 'src', 'game', 'glowCards.ts'), 'utf8')
const GAME = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')

// glowCards paints its halo sprite on a canvas: a stand-in that records nothing.
const g = globalThis as any
g.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, set fillStyle(_v: unknown) {} }),
  }),
}
const { GlowCards, POOL_GAIN, POOL_WET, wetShownOf } = await import('../src/game/glowCards.ts')

const COLOURS = ['#ffd9a0', '#7de0ff', '#fff2c8', '#ff9df2', '#a5ffd8', '#ffcf8a']

/** A neon mesh with two banner pairs and two 袖看板 (one with a pool, one without), and optionally a canopy over a second pool. */
function scene(withRoof: boolean) {
  const sc = new THREE.Scene()
  const m = new THREE.Matrix4()
  const rec = new Float32Array(8 * NEON_RECORD)
  for (let r = 0; r < 8; r++) {
    m.makeTranslation(r * 10, 5, 0)
    rec[r * NEON_RECORD] = r < 4 ? 0 : 1
    rec.set(m.elements, r * NEON_RECORD + 1)
  }
  const neon = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  neon.userData.semanticGroup = 'neon-signs'
  neon.userData.seedTable = rec
  neon.userData.sodeFrom = 4
  neon.userData.sodePools = Float32Array.from([40, 0.05, 3, 2.5, 1, 200, 0.05, 3, 2, 3])
  sc.add(neon)
  if (withRoof) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 10), new THREE.MeshBasicMaterial())
    roof.position.set(200, 5.5, 3)
    roof.userData.semanticGroup = 'stationkit-urban'
    sc.add(roof)
  }
  return sc
}

test('D5-4 con ?sode=off el programa de los halos es el de hoy: sin atributo ni charco', () => {
  const glow = new GlowCards(scene(false), COLOURS)
  const mat = glow.mesh!.material as THREE.ShaderMaterial
  assert.ok(!/aFlat|uWet/.test(mat.vertexShader + mat.fragmentShader))
  assert.equal(glow.mesh!.geometry.getAttribute('aFlat'), undefined)
  // Four pairs: four halos, the 袖看板 among them at the banners' size (the pools come with the fuse only).
  assert.equal((glow.mesh!.geometry as THREE.InstancedBufferGeometry).instanceCount, 4)
  assert.equal(glow.report.pools, 0)
  // The legacy shaders are kept character for character and chosen when the option is off.
  assert.match(SOURCE, /const vertex = poolsOn \? GLOW_VERTEX_POOL : GLOW_VERTEX/)
  assert.doesNotMatch(mat.vertexShader, /uCanopy/)
  assert.match(SOURCE, /fragmentShader: poolsOn \? GLOW_FRAGMENT_POOL : GLOW_FRAGMENT,/)
  assert.match(GAME, /new GlowCards\(this\.scene, NEON_SIGNS\.map\(\(d\) => d\.fg\), \{\s*pools: GFX\.sodeKanban\b/)
})

test('el recorte manual mueve también el halo cubierto, con y sin los reflejos de los rótulos', () => {
  for (const pools of [false, true]) {
    const canopy = new Float32Array(16)
    const glow = new GlowCards(scene(true), COLOURS, { pools, canopy })
    const mat = glow.mesh!.material as THREE.ShaderMaterial
    assert.equal(mat.uniforms.uCanopy.value, canopy)
    assert.match(mat.vertexShader, /aCeil < .+dot\(lamp, uCanopy\[0\]\)/)
    assert.match(mat.vertexShader, /dot\(lamp, uCanopy\[3\]\) < 0\./)
    assert.equal(mat.vertexShader.includes('aFlat'), pools)
  }
})

const festival = [
  { x: 200, y: 3.5, z: 3, size: 1.25, color: 0xc98d46, flat: false, ceiling: 4.25 },
  { x: 201, y: 1.25, z: 3, size: 2, color: 0x80512a, flat: true, ceiling: 4.25 },
] as const

test('Takayama: los faroles y su luz en el suelo no cambian los índices, las sondas ni el dibujo de la ciudad', () => {
  const sc = scene(true)
  const roof = sc.children.find(m => m.userData.semanticGroup === 'stationkit-urban')!
  const raycast = roof.raycast.bind(roof)
  let probes = 0
  roof.raycast = (ray, hits) => { probes++; raycast(ray, hits) }
  const base = new GlowCards(sc, COLOURS, { pools: true })
  const original = base.mesh!.geometry
  const before = sc.children.length
  const baseProbes = probes
  assert.ok(baseProbes > 0)
  const glow = new GlowCards(sc, COLOURS, { pools: true, festival })
  const geo = glow.mesh!.geometry
  assert.equal(sc.children.length, before + 1)
  assert.equal(probes - baseProbes, baseProbes)
  assert.deepEqual(glow.report, base.report)
  const start = original.instanceCount
  assert.equal(geo.instanceCount, start)
  for (const key of ['aPos', 'aSize', 'aColor', 'aCeil', 'aFlat']) {
    const attr = geo.getAttribute(key)
    const old = original.getAttribute(key)
    assert.equal(attr.count, start + festival.length)
    assert.deepEqual(attr.array.slice(0, old.array.length), old.array)
  }
  glow.update(1)
  glow.showFestival(true)
  assert.equal(geo.instanceCount, start + festival.length)
  for (const [i, light] of festival.entries()) {
    const k = start + i
    const rgb = new THREE.Color(light.color).toArray().map(Math.fround)
    assert.deepEqual(Array.from(geo.getAttribute('aColor').array.slice(3 * k, 3 * k + 3)), rgb)
    assert.deepEqual(Array.from(geo.getAttribute('aPos').array.slice(3 * k, 3 * k + 3)), [light.x, light.y, light.z])
    assert.equal(geo.getAttribute('aSize').getX(k), light.size)
    assert.equal(geo.getAttribute('aCeil').getX(k), light.ceiling)
    assert.equal(geo.getAttribute('aFlat').getX(k), Number(light.flat))
  }
  glow.showFestival(false)
  assert.equal(geo.instanceCount, start)
  assert.ok(glow.mesh!.visible)
  glow.update(0)
  glow.showFestival(true)
  assert.equal(glow.mesh!.visible, false)
})

test('Takayama: con ?sode=off se mantiene el farol sin levantar el reflejo del suelo', () => {
  const glow = new GlowCards(new THREE.Scene(), COLOURS, { festival })
  const geo = glow.mesh!.geometry
  assert.equal(geo.instanceCount, 0)
  glow.showFestival(true)
  assert.equal(geo.instanceCount, 1)
  assert.equal(geo.getAttribute('aFlat'), undefined)
  assert.equal(geo.getAttribute('aSize').getX(0), festival[0].size)
  const empty = new GlowCards(new THREE.Scene(), COLOURS, { festival: [festival[1]] })
  empty.showFestival(true)
  assert.equal(empty.mesh, null)
})

test('D5-4 los charcos: en el mismo draw y programa, tumbados, a su tamaño; ninguno bajo una marquesina', () => {
  const glow = new GlowCards(scene(true), COLOURS, { pools: true })
  const geo = glow.mesh!.geometry as THREE.InstancedBufferGeometry
  const flat = geo.getAttribute('aFlat') as THREE.InstancedBufferAttribute
  const size = geo.getAttribute('aSize') as THREE.InstancedBufferAttribute
  assert.equal(geo.instanceCount, 4 + 1)
  assert.equal(glow.report.pools, 1)
  assert.equal(glow.report.poolsUnderRoof, 1, 'el charco bajo la cubierta de estación no se tiende')
  assert.equal(glow.report.sodeHalos, 2)
  let pools = 0
  for (let i = 0; i < geo.instanceCount; i++) {
    if (flat.getX(i) === 1) {
      pools++
      assert.equal(size.getX(i), 2.5)
    }
  }
  assert.equal(pools, 1)
  // The 袖看板's halos are their own size (SODE.halo per unit of scale); the banners keep theirs.
  assert.ok(Math.abs(size.getX(0) - 7.2) < 1e-5)
  assert.ok(Math.abs(size.getX(2) - SODE.halo) < 1e-5)
  assert.ok(glow.mesh!.userData.dynamic, 'atmósfera, fuera de la huella del mundo')
  assert.equal(SODE_POOL_RECORD, 5)
  // A pool lies on the ground facing up; a halo faces the camera — one attribute decides.
  assert.match(SOURCE, /aFlat > 0\.5\s*\n\s*\? aPos \+ vec3\(position\.x, 0\.0, -position\.y\) \* aSize/)
})

test('D5-4 [accesibilidad] nada parpadea: ni el 袖看板, ni el halo, ni el charco tienen reloj', () => {
  const glow = new GlowCards(scene(false), COLOURS, { pools: true })
  const mat = glow.mesh!.material as THREE.ShaderMaterial
  assert.ok(!/uTime|time\b/i.test(mat.vertexShader + mat.fragmentShader))
  assert.deepEqual(Object.keys(mat.uniforms).sort(), ['uGlow', 'uMap', 'uWet'])
  // The pool's light: its gain and the wet street's, and nothing else.
  assert.match(mat.fragmentShader, /float k = mix\(1\.0, [\d.]+ \* \(1\.0 \+ [\d.]+ \* uWet\), vFlat\);/)
  assert.ok(POOL_GAIN > 0 && POOL_WET > 0)
  // The neon material has no clock either (Scenery drives its emissive by the night alone).
  const SCENERY = readFileSync(join(here, '..', 'src', 'game', 'Scenery.ts'), 'utf8')
  assert.match(SCENERY, /for \(const mat of this\.neonMats\) \{\s*mat\.emissiveIntensity = THREE\.MathUtils\.lerp\(0\.08, 2\.4, night\)\s*\}/)
})

test('D5-4 el charco sigue a wetShown y a nada más: lluvia → seco → túnel', () => {
  const glow = new GlowCards(scene(false), COLOURS, { pools: true })
  // Game.updateTrackView's own arithmetic, shared: the ballast and the pools read one function.
  assert.match(GAME, /const shown = wetShownOf\(this\.wetness, this\.viewTunnelF\)/)
  assert.equal(wetShownOf(0.7, 0), 0.7)
  assert.equal(wetShownOf(0.7, 1), 0)
  assert.equal(wetShownOf(0.6, 0.5), 0.3)
  assert.match(GAME, /this\.glowCards\.update\(this\.dayNight\.lampFactor, Math\.max\(0, this\.wetShown\)\)/)
  let wetness = 0
  let linger = 0
  const dt = 1 / 30
  let checked = 0
  const phases: [number, boolean, number][] = [
    [40, true, 0], // rain
    [120, false, 0], // the rain stops: the street stays wet, then dries
    [20, true, 1], // raining outside, the eye in the tunnel: no pool
  ]
  for (const [seconds, falling, tunnel] of phases) {
    for (let t = 0; t < seconds; t += dt) {
      if (falling) linger = WET.lingerSeconds
      else linger = Math.max(0, linger - dt)
      wetness = nextWetness(wetness, falling, linger, dt)
      const shown = wetShownOf(wetness, tunnel)
      glow.update(1, Math.max(0, shown))
      assert.equal(glow.poolWet, shown)
      if (tunnel === 1) assert.equal(glow.poolWet, 0)
      if (!falling && tunnel === 0 && linger > 0) assert.ok(glow.poolWet > 0, 'la calle sigue mojada cuando deja de llover')
      checked++
    }
  }
  assert.ok(checked > 5000)
  assert.equal(glow.poolWet, 0, 'en el túnel no hay charco')
  // The rain's SOUND level is not what the pools read.
  assert.ok(!/setRain|audioLevel|rainLevel/.test(SOURCE))
})
