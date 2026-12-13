import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track } from '../src/game/Track.ts'
import { worldStream } from '../src/game/Rng.ts'
import {
  NEON_ATLAS,
  NEON_ATLAS_W,
  NEON_DESIGNS,
  NEON_RECORD,
  fuseNeonBanners,
  neonAtlasBytes,
  neonCellU,
  neonCellX,
  neonLegacyBytes,
  neonRecords,
  placeNeonSigns,
  type NeonShells,
} from '../src/game/neonAtlas.ts'

// ————————————————————————————————————————————————————————————————
// The station neon in one mesh (D2-3, first commit). What the acta asks of
// it, each held here: the signage dice are consumed exactly as before
// (counted), the fused geometry is the same banners from the same matrices
// (vertex for vertex), and the atlas cannot bleed one design into another at
// any level it uploads.
// ————————————————————————————————————————————////////////////////////////

const track = new Track()
const MIB = 1024 * 1024

/** The signage stream with a call counter on it. */
function countedSignage() {
  const rng = worldStream('signage')
  const counter = { calls: 0 }
  const counted = () => {
    counter.calls++
    return rng()
  }
  return { rng: counted, counter }
}

const open: NeonShells = { propBlocked: () => false }
const wall: NeonShells = { propBlocked: () => true }

/**
 * Calls to the 'signage' stream that buildNeonSigns made at the candidate
 * (6679b89 → 96d877f), measured on the real ring with the default seed. The
 * placement was lifted out of Scenery verbatim; if this number moves, every
 * signage roll after the neon reshuffles and the world hash will say so.
 */
const SIGNAGE_CALLS = 812

test('las señales consumen el flujo signage exactamente como antes (mismo número de llamadas)', () => {
  const a = countedSignage()
  const placed = placeNeonSigns(track, open, a.rng)
  assert.equal(a.counter.calls, SIGNAGE_CALLS)
  // A shell turns a pylon away AFTER all seven of its dice: what the shells
  // say can change where signs stand, never how many dice were rolled.
  const b = countedSignage()
  const none = placeNeonSigns(track, wall, b.rng)
  assert.equal(b.counter.calls, SIGNAGE_CALLS)
  assert.equal(none.poles.length, 0)
  assert.ok(none.shellRefusals > 0)
  assert.ok(placed.poles.length > 40, `${placed.poles.length} pilones`)
})

test('cada pareja de rótulo tiene su poste y su cara trasera girada π', () => {
  const placed = placeNeonSigns(track, open, worldStream('signage'))
  const banners = placed.banners.reduce((a, b) => a + b.length, 0)
  assert.equal(banners, placed.poles.length * 2)
  const q0 = new THREE.Quaternion()
  const q1 = new THREE.Quaternion()
  const v = new THREE.Vector3()
  for (const list of placed.banners) {
    assert.equal(list.length % 2, 0)
    assert.ok(list.length <= 60)
    for (let k = 0; k < list.length; k += 2) {
      list[k].decompose(v, q0, v)
      list[k + 1].decompose(v, q1, v)
      assert.ok(Math.abs(Math.abs(q0.angleTo(q1)) - Math.PI) < 1e-4)
    }
  }
})

test('la malla fusionada es la misma geometría: 2 triángulos por rótulo, esquinas por la matriz de cada instancia', () => {
  const placed = placeNeonSigns(track, open, worldStream('signage'))
  const geo = fuseNeonBanners(placed.banners)
  const total = placed.banners.reduce((a, b) => a + b.length, 0)
  assert.equal(geo.getIndex()!.count / 3, total * 2, 'los mismos triángulos que dibujaban las seis pools')
  const plane = new THREE.PlaneGeometry(1.1, 5.8)
  const pp = plane.getAttribute('position')
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  const v = new THREE.Vector3()
  let inst = 0
  placed.banners.forEach((list, design) => {
    const { u0, u1 } = neonCellU(design)
    for (const m of list) {
      for (let k = 0; k < 4; k++) {
        v.fromBufferAttribute(pp, k).applyMatrix4(m)
        const o = inst * 4 + k
        assert.ok(Math.abs(pos.getX(o) - v.x) < 1e-3 && Math.abs(pos.getY(o) - v.y) < 1e-3 && Math.abs(pos.getZ(o) - v.z) < 1e-3)
        assert.ok(uv.getX(o) >= u0 - 1e-6 && uv.getX(o) <= u1 + 1e-6, 'la U se queda en la celda de su diseño')
      }
      inst++
    }
  })
  const rec = neonRecords(placed.banners)
  assert.equal(rec.length, total * NEON_RECORD)
})

test('atlas: canal ≥ 4 px por celda y el último nivel subido es el último que el canal protege', () => {
  assert.ok(NEON_ATLAS.pad >= 4)
  const last = NEON_ATLAS.levels - 1
  // Bilinear reads half a texel past the cell: the gutter must be ≥ 1 texel at every uploaded level…
  assert.ok(NEON_ATLAS.pad / 2 ** last >= 1, 'el último nivel aún tiene canal')
  // …and the next level would not have it: deeper is exactly where it would bleed.
  assert.ok(NEON_ATLAS.pad / 2 ** (last + 1) < 1, 'un nivel más sangraría')
  // Every cell lands on whole texels at every uploaded level.
  for (let i = 0; i < NEON_DESIGNS; i++) {
    for (let k = 0; k <= last; k++) {
      assert.equal(neonCellX(i) % 2 ** k, 0)
      assert.equal(NEON_ATLAS.cellW % 2 ** k, 0)
    }
  }
  assert.equal(NEON_ATLAS_W % 2 ** last, 0)
  // Neighbouring cells never overlap, gutters included.
  for (let i = 1; i < NEON_DESIGNS; i++) assert.ok(neonCellX(i) - (neonCellX(i - 1) + NEON_ATLAS.cellW) >= 2 * NEON_ATLAS.pad)
})

test('atlas: memoria neta ≤ +0,5 MiB frente a las seis texturas', () => {
  const net = (neonAtlasBytes() - neonLegacyBytes()) / MIB
  assert.ok(net <= 0.5, `${net.toFixed(3)} MiB`)
})
