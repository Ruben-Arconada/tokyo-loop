import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\.\\.?\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}`),
)

import { BASE_GROUND_Y, Track } from '../src/game/Track.ts'
import { FLYOVER, PIERS, junctionFrame } from '../src/game/junctionLayout.ts'

test('Tokio: tiendas y carteles quedan fuera de la acera, las pilas y la calzada en dos mallas', async () => {
  const canvases = installRecordingDocument()
  const { buildJunctionShops } = await import('../src/game/JunctionShops.ts')
  const track = new Track()
  const frame = junctionFrame(track)
  const root = new THREE.Group()
  buildJunctionShops(root, track)
  const pieces = root.children[0].children as THREE.Mesh<THREE.BufferGeometry>[]
  assert.deepEqual(pieces.map(m => m.userData.semanticGroup), ['tokyo-shophouses', 'tokyo-enamel'])
  assert.ok(pieces.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0) <= 7000)
  assert.equal(canvases.filter(c => c.width === 1024 && c.height === 512).length, 1)
  for (const mesh of pieces) {
    const { geometry } = mesh
    assert.ok(mesh.userData.seedTable)
    assert.ok(mesh.matrix.elements.every((n, i) => Math.abs(n - frame.elements[i]) < 1e-8))
    const pos = geometry.getAttribute('position')
    const blocks = new Set<number>()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      assert.ok(Math.abs(x) >= 15.6 && Math.abs(x) <= 22.6)
      assert.ok(Math.abs(z) >= 15 && Math.abs(z) <= 64)
      assert.ok(y >= BASE_GROUND_Y && y < FLYOVER.level - FLYOVER.girderDepth)
      assert.ok(PIERS.every(p => Math.hypot(p.x - x, p.z - z) > 6.2))
      blocks.add(2 * Math.sign(x) + Math.sign(z))
    }
    assert.equal(blocks.size, 4)
  }
  assert.equal(pieces[0].geometry.boundingBox!.min.y, BASE_GROUND_Y)
  const panels = pieces[1].geometry
  const uv = panels.getAttribute('uv'), normal = panels.getAttribute('normal')
  assert.equal(uv.count, normal.count)
  for (let i = 0; i < uv.count; i += 4) {
    assert.ok(uv.getX(i) < uv.getX(i + 1) && uv.getY(i) > uv.getY(i + 2))
    assert.ok(uv.getX(i) > 0 && uv.getX(i + 1) < 1 && uv.getY(i + 2) > 0 && uv.getY(i) < 1)
  }
  // Twenty-four projecting signs, facing both along and against the track.
  let fronts = 0, backs = 0
  for (let i = 0; i < uv.count; i += 4) {
    if (uv.getY(i) - uv.getY(i + 2) < .5) continue
    if (normal.getZ(i) > .99) fronts++
    if (normal.getZ(i) < -.99) backs++
  }
  assert.deepEqual([fronts, backs], [24, 24])
})
