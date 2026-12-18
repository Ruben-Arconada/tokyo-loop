import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
import { bakeHouses, reliefMaps } from '../scripts/bakeHouses.ts'
import { decodeHouses } from '../src/game/bakedHouses.ts'
import { HOUSE_ART_SIZE, MID_TILE, paintHouseArt } from '../src/game/houseArt.ts'
import { bakedReads } from './support/bakedHouseArt.ts'

test('El paquete móvil reproduce las tres capas de Alba sin NPU en el dispositivo', () => {
  const data = bakeHouses()
  assert.equal(createHash('sha256').update(reliefMaps()).digest('hex'),
    '19c80eb4dae84daaeaa9b141ddcd103f1bdd0d19ab712e99a832d27477a5f92d')
  assert.equal(createHash('sha256').update(data).digest('hex'),
    'c1c84889f99befd68ecdcaf65e9e3698d3bc54f9b60ab18ca839c27a0da2d090')
  const art = decodeHouses(data.toString('base64'))
  const orig = paintHouseArt()
  for (const [index, layer] of [art.quiet, art.mid, art.glow].entries()) {
    assert.equal(layer.byteLength, 65536)
    assert.deepEqual(Buffer.from(layer), data.subarray(index * 65536, (index + 1) * 65536))
  }
  assert.notDeepEqual(art.mid, orig.mid)
  assert.notDeepEqual(art.quiet, orig.quiet)
  assert.deepEqual(art.glow, orig.glow)
  assert.throws(() => decodeHouses('AA=='))
})

test('Relieve de Alba · sin bajante en el lateral, banda sobre el dintel ni travesaño en el cristal', () => {
  const orig = paintHouseArt()
  const art = decodeHouses(bakeHouses().toString('base64'))
  const S = HOUSE_ART_SIZE
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const o = 4 * (y * S + x)
      const u = (x + 0.5) / S
      const v = (y + 0.5) / S
      const blind = u < MID_TILE.sill.u0 || u >= MID_TILE.sill.u1
      if (blind || orig.glow[o]) assert.deepEqual(art.quiet.subarray(o, o + 4), orig.quiet.subarray(o, o + 4))
      if (blind || v >= MID_TILE.window.v1 || v < MID_TILE.sill.v0 - 3 / S || orig.glow[o + 1]) {
        assert.deepEqual(art.mid.subarray(o, o + 4), orig.mid.subarray(o, o + 4))
      }
    }
  }
})

describe('Atlas precalculado y decodificado · contrato artístico original', async () => {
  // Re-run the exact suite with its painter replaced only for this import.
  // Never redirect the baker itself or the source of the unshaded reference.
  const suite = new URL('./houseArt.test.ts', import.meta.url).href
  const adapter = new URL('./support/bakedHouseArt.ts', import.meta.url).href
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === suite && specifier === '../src/game/houseArt.ts') return next(adapter, context)
      return next(specifier, context)
    },
  })
  try {
    await import('./houseArt.test.ts')
  } finally {
    hook.deregister()
  }
  test('las dos generaciones de la suite anterior usaron el atlas del paquete', () => {
    assert.equal(bakedReads, 2)
  })
})
