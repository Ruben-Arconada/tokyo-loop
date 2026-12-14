import assert from 'node:assert/strict'
import test from 'node:test'
import { ShaderChunk, ShaderLib } from 'three'
import { patchFogChunks } from '../src/game/atmosphere.ts'
import { filmFragment, installFilmLook } from '../src/game/filmLook.ts'

test('el color sigue a la bruma en los shaders instalados y no se acumula al reconstruir la escena', () => {
  for (const { fragmentShader } of [ShaderLib.basic, ShaderLib.standard, ShaderLib.physical]) {
    assert.match(fragmentShader, /#include <colorspace_fragment>[\s\S]*#include <fog_fragment>/)
  }
  const chunks = { ...ShaderChunk }
  assert.ok(patchFogChunks(chunks))
  const haze = chunks.fog_fragment
  installFilmLook(chunks, filmFragment('off'))
  assert.equal(chunks.fog_fragment, haze)
  const colour = filmFragment('on')
  installFilmLook(chunks, colour)
  const installed = chunks.fog_fragment
  assert.ok(installed.startsWith(haze))
  assert.match(installed.slice(haze.length), /defined\(OPAQUE\)/)
  assert.ok(installed.includes(colour))
  installFilmLook(chunks, colour)
  assert.equal(chunks.fog_fragment, installed)
})

test('el grano es fijo, no usa textura y el shader de color prescinde de su cálculo', () => {
  const colour = filmFragment('on')
  const grain = filmFragment('grain')
  assert.doesNotMatch(colour, /gl_FragCoord|grain/)
  assert.match(grain, /gl_FragCoord\.xy/)
  assert.doesNotMatch(grain, /uniform|texture|time|gl_FragColor\.a/i)
})
