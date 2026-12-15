import * as THREE from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ATMO_UNIFORMS,
  HAZE_BASE_Y,
  HAZE_HEIGHT_STRENGTH,
  SUN_HAZE_MAX,
  atmosphereStrengths,
  findUnhazed,
  hazeDepthScaleTotal,
  hazeFogFactor,
  installAtmosphere,
  morningMist,
  patchFogChunks,
  streetFogFactor,
  withAtmosphere,
  type AtmoMaterial,
  type FogChunks,
} from '../src/game/atmosphere.ts'

// ————————————————————————————————————————————————————————————————
// The haze (LUZ-3) is a global patch: every fogged material in the game runs
// it. What these tests hold down is what nobody would see go wrong on one
// screenshot — the tunnel cancels it, low things never fog LESS than 0.2.3,
// the patch never splits a program, and a material that missed it is named.
// ————————————————————————————————————————————————————————————————

const chunksOf = (): FogChunks => ({
  fog_pars_vertex: THREE.ShaderChunk.fog_pars_vertex,
  fog_vertex: THREE.ShaderChunk.fog_vertex,
  fog_pars_fragment: THREE.ShaderChunk.fog_pars_fragment,
  fog_fragment: THREE.ShaderChunk.fog_fragment,
})

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

test('el parche entra en los cuatro chunks de niebla de la three instalada, y una segunda vez no hace nada', () => {
  const c = chunksOf()
  assert.equal(patchFogChunks(c), true)
  assert.match(c.fog_pars_vertex, /varying vec4 vAtmo;/)
  assert.match(c.fog_vertex, /vAtmo\.w = /)
  assert.match(c.fog_pars_fragment, /uniform vec4 uAtmo;/)
  assert.match(c.fog_fragment, /mix\( fogColor, uAtmoSunTint, atmoSun \)/)
  // three's own linear factor is gone, replaced by the one fed a scaled depth.
  assert.doesNotMatch(c.fog_fragment, /smoothstep\( fogNear, fogFar, vFogDepth \);/)
  const once = { ...c }
  assert.equal(patchFogChunks(c), true)
  assert.deepEqual(c, once)
})

test('si three cambia los chunks, no se instala medio parche', () => {
  const c = chunksOf()
  c.fog_fragment = c.fog_fragment.replace('smoothstep( fogNear, fogFar, vFogDepth )', 'smoothstep( fogNear, fogFar, vFogDepth * 1.0 )')
  const before = { ...c }
  assert.equal(patchFogChunks(c), false)
  assert.deepEqual(c, before)
})

test('dentro del túnel no queda ni bruma por altura ni brillo hacia el sol, a ninguna hora', () => {
  for (const el of [-10, 0, 5, 11, 30, 60, 85]) {
    for (const overcast of [0, 0.5, 1.2]) {
      const s = atmosphereStrengths({ lightElevationDeg: el, overcast, tunnel: 1, legacy: false })
      assert.equal(s.height, 0, `el ${el}`)
      assert.equal(s.sun, 0, `el ${el}`)
    }
  }
  // Half-way through the portal, half the effect: no jump at the mouth.
  const half = atmosphereStrengths({ lightElevationDeg: 10, overcast: 0, tunnel: 0.5, legacy: false })
  const open = atmosphereStrengths({ lightElevationDeg: 10, overcast: 0, tunnel: 0, legacy: false })
  assert.ok(Math.abs(half.height - open.height / 2) < 1e-9)
  assert.ok(Math.abs(half.sun - open.sun / 2) < 1e-9)
})

test('el brillo hacia el sol es de hora dorada: nada a mediodía, nada de noche, nada con el cielo cerrado', () => {
  const at = (el: number, overcast = 0) => atmosphereStrengths({ lightElevationDeg: el, overcast, tunnel: 0, legacy: false }).sun
  assert.equal(at(60), 0)
  assert.equal(at(-12), 0)
  assert.ok(at(10) > 0.8 * SUN_HAZE_MAX, `17:30 de Kiyomizu (≈11°): ${at(10)}`)
  assert.equal(at(10, 1), 0)
  assert.equal(at(10, 1.4), 0, 'una tormenta pide más que un cielo cerrado: el factor no puede volverse negativo')
})

test('la bruma del alba: entera al amanecer, NADA a las 7:30 (el primer fotograma del juego) ni después', () => {
  // The mist belongs to the dawn. At 7:30 it flattened the opening frame into
  // an overcast day: in three blind sessions nobody could say where the sun was.
  assert.equal(morningMist(6.2), 1)
  for (const h of [0, 3, 5.3, 7.2, 7.5, 9, 10.5, 13, 16, 17.5, 18.75, 21.5]) assert.equal(morningMist(h), 0, `hora ${h}`)
  // Rises and burns off smoothly: no step a moving camera would see.
  for (let t = 0; t < 24; t += 0.01) assert.ok(Math.abs(morningMist(t + 0.01) - morningMist(t)) < 0.03, `salto en ${t}`)
})

test('?air=legacy es la niebla de 0.2.3 exacta', () => {
  const s = atmosphereStrengths({ lightElevationDeg: 10, overcast: 0, tunnel: 0, legacy: true })
  assert.deepEqual(s, { height: 0, sun: 0 })
  // And with the strengths at 0 the patched factor IS three's.
  for (const d of [50, 300, 900, 1600, 2400]) {
    for (const y of [0, 40, 400]) assert.equal(hazeFogFactor(d, y, 220, 1600, 0), smoothstep(220, 1600, d))
  }
})

test('lo bajo nunca se nubla MENOS que en 0.2.3: tablones y pasos a nivel siguen invisibles en fog.far', () => {
  // drawDistance.ts hides them past fog.far trusting they are pure fog colour.
  for (const y of [-1, 0, 2, 5, HAZE_BASE_Y]) {
    assert.ok(hazeDepthScaleTotal(y) >= 1, `y ${y}`)
    for (const d of [100, 500, 1000, 1600]) assert.ok(hazeFogFactor(d, y, 220, 1600) >= smoothstep(220, 1600, d) - 1e-12)
    assert.equal(hazeFogFactor(1600, y, 220, 1600), 1)
  }
})

test('una torre lejana se funde por el pie y conserva la cima (puerta de profundidad)', () => {
  // A 150-u tower at 600..1400 u, the noon fog: the mean fog factor of its
  // lower third must beat that of its upper third by a clear margin. 0.1 of
  // a ~150-luma contrast against the fog is the acta's 15 points.
  const third = (d: number, y0: number, y1: number) => {
    let s = 0
    for (let i = 0; i < 16; i++) s += hazeFogFactor(d, y0 + ((i + 0.5) / 16) * (y1 - y0), 220, 1600)
    return s / 16
  }
  for (const d of [600, 900, 1200, 1400]) {
    const lower = third(d, 0, 50)
    const upper = third(d, 100, 150)
    assert.ok(lower - upper >= 0.1, `${d} u: abajo ${lower.toFixed(3)} arriba ${upper.toFixed(3)}`)
  }
  // And far enough out even a summit is gone: height delays the fog, it does not abolish it.
  assert.ok(hazeFogFactor(5200, 400, 220, 1600) > 0.95)
  assert.ok(HAZE_HEIGHT_STRENGTH > 0 && HAZE_HEIGHT_STRENGTH <= 1)
})

const fakeBuiltIn = (fog = true): AtmoMaterial => {
  const m = new THREE.MeshStandardMaterial({ fog })
  return m as unknown as AtmoMaterial
}

test('el reparto de uniforms encadena el onBeforeCompile que ya había y conserva la clave de programa', () => {
  // Default hook: the key three would have used is the hook's source text.
  const plain = fakeBuiltIn()
  const plainKey = plain.customProgramCacheKey()
  assert.equal(withAtmosphere(plain), true)
  assert.equal(plain.customProgramCacheKey(), plainKey, 'una clave nueva partiría el programa')

  // A patched material (progressive windows, terrain…) with its own key.
  const own = fakeBuiltIn()
  let ran = 0
  own.onBeforeCompile = (shader) => {
    ran++
    shader.uniforms.uWindowDusk = { value: 0 }
  }
  own.customProgramCacheKey = () => 'progressive-windows'
  withAtmosphere(own)
  assert.equal(own.customProgramCacheKey(), 'progressive-windows')
  const shader = { uniforms: {} as Record<string, unknown> }
  own.onBeforeCompile(shader, null)
  assert.equal(ran, 1, 'el parche previo sigue corriendo')
  assert.ok('uWindowDusk' in shader.uniforms)
  assert.equal(shader.uniforms.uAtmo, ATMO_UNIFORMS.uAtmo, 'los uniforms son los compartidos, no copias')
  assert.equal(shader.uniforms.uAtmoSunDir, ATMO_UNIFORMS.uAtmoSunDir)
  assert.equal(shader.uniforms.uAtmoSunTint, ATMO_UNIFORMS.uAtmoSunTint)

  // A hook without its own key: wrapping must not erase the old source from the key.
  const unkeyed = fakeBuiltIn()
  unkeyed.onBeforeCompile = function legacyPatch() {}
  const unkeyedKey = unkeyed.customProgramCacheKey()
  withAtmosphere(unkeyed)
  assert.equal(unkeyed.customProgramCacheKey(), unkeyedKey)

  // Twice is once.
  const hook = plain.onBeforeCompile
  assert.equal(withAtmosphere(plain), false)
  assert.equal(plain.onBeforeCompile, hook)
})

test('un ShaderMaterial con niebla recibe los uniforms en los suyos; sin niebla no se toca nada', () => {
  const sm = new THREE.ShaderMaterial({ fog: true, uniforms: { uTime: { value: 0 } } }) as unknown as AtmoMaterial
  const key = sm.customProgramCacheKey()
  withAtmosphere(sm)
  assert.equal(sm.uniforms!.uAtmo, ATMO_UNIFORMS.uAtmo)
  assert.ok('uTime' in sm.uniforms!)
  assert.equal(sm.customProgramCacheKey(), key)
  const off = fakeBuiltIn(false)
  const hook = off.onBeforeCompile
  assert.equal(withAtmosphere(off), false)
  assert.equal(off.onBeforeCompile, hook)
})

test('el assert de desarrollo nombra lo que se quedó sin bruma, y lo que perdió el gancho después', () => {
  const scene = new THREE.Scene()
  const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  a.name = 'ok'
  const b = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ fog: false }))
  scene.add(a, b)
  assert.equal(installAtmosphere(scene as never), 1)
  assert.deepEqual(findUnhazed(scene as never), [])

  const late = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial())
  late.name = 'late'
  late.material.name = 'made-after'
  scene.add(late)
  assert.deepEqual(findUnhazed(scene as never), ['MeshLambertMaterial "made-after" on "late"'])

  // Someone re-assigns the hook after install (applyProgressiveWindows called
  // twice, a clone…): flagged, because its program would lose the uniforms.
  const m = a.material as unknown as AtmoMaterial
  m.onBeforeCompile = () => {}
  assert.equal(findUnhazed(scene as never).length, 2)
})

test('un clon hecho tras la instalación se puede arreglar con withAtmosphere (userData no cuenta como parche)', () => {
  // Material.copy() carries userData to the clone but neither the hook nor
  // the shared uniforms: the assert must flag the clone AND the fix it asks
  // for must take.
  const scene = new THREE.Scene()
  const src = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  const sm = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({ fog: true, uniforms: { uTime: { value: 0 } } }))
  scene.add(src, sm)
  installAtmosphere(scene as never)
  const clone = new THREE.Mesh(new THREE.BoxGeometry(), (src.material as THREE.MeshStandardMaterial).clone())
  const smClone = new THREE.Mesh(new THREE.BoxGeometry(), (sm.material as THREE.ShaderMaterial).clone())
  scene.add(clone, smClone)
  assert.equal(findUnhazed(scene as never).length, 2)
  assert.equal(withAtmosphere(clone.material as unknown as AtmoMaterial), true)
  assert.equal(withAtmosphere(smClone.material as unknown as AtmoMaterial), true)
  assert.deepEqual(findUnhazed(scene as never), [])

  // A clobbered hook, re-wrapped: keyed by the NEW hook's source, not the
  // key pinned for the hook it replaced — two shaders under one key would
  // share a program.
  const m = src.material as unknown as AtmoMaterial
  m.onBeforeCompile = function otherPatch() {}
  const expected = m.onBeforeCompile.toString()
  assert.equal(withAtmosphere(m), true)
  assert.equal(m.customProgramCacheKey(), expected)
})

test('la bruma intermedia respeta la parada, el portal, la cima y el color del horizonte', () => {
  const c = chunksOf(), old = chunksOf()
  assert.ok(patchFogChunks(c))
  assert.ok(patchFogChunks(old, false))
  assert.match(c.fog_fragment, /streetAir/)
  assert.doesNotMatch(old.fog_fragment, /streetAir/)
  for (const distance of [0, 30, 50, 100, 150, 300, 600, 900, 1400, 1600]) {
    const base = (y: number) => hazeFogFactor(distance, y, 220, 1600)
    const result = (y: number) => streetFogFactor(base(y), distance, y)
    assert.equal(streetFogFactor(base(0), distance, 0, 0), base(0))
    assert.equal(streetFogFactor(1, distance, 0), 1)
    if (distance <= 50) assert.equal(result(0), base(0))
    if (distance === 150) assert.ok(result(0) > .09 && result(0) < .17)
    assert.ok(result(0) >= result(150))
    for (const y of [0, 80, 175, 300]) {
      assert.ok(result(y) >= base(y) && result(y) <= 1)
      assert.ok(result(y) - base(y) < .3)
    }
  }
})
