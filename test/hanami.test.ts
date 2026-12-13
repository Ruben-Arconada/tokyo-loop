import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track, EMBANKMENT, groundHeightAt } from '../src/game/Track.ts'
import { cherryWalk, carpetPlane, flowering, HANAMI_STOPS } from '../src/game/hanamiLayout.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { showaRoads } from '../src/game/showaRoads.ts'
import { family } from '../src/game/stationkit/green.ts'
import { planStationKit } from '../src/game/stationKitRecipe.ts'
import { ShellClearance, recordStationKit } from '../src/game/stationShells.ts'

const track = new Track()
const shells = ShellClearance.fromRecords(track, recordStationKit(track, planStationKit([family])))
const plan = (id: typeof HANAMI_STOPS[number]) => cherryWalk(track, id, (x, z, r) => shells.blocks(x, z, r))

test('hanami · las dos arboledas se apoyan en el terreno y respetan la estación y la carretera de Yoshino', () => {
  const street = showaRoads(track, new THREE.Scene()).find(s => s.id === 'yoshino')!
  for (const id of HANAMI_STOPS) {
    const walk = plan(id)
    assert.deepEqual(walk, plan(id))
    assert.ok(walk.trees.length >= (id === 'yoshino' ? 25 : 8))
    for (const tree of walk.trees) {
      const p = track.pointAt(tree.t)
      const dist = Math.hypot(tree.x - p.x, tree.z - p.z)
      assert.ok(dist > 11)
      assert.ok(Math.abs(tree.y - groundHeightAt(p.y, dist)) < 1e-6)
      assert.equal(shells.blocks(tree.x, tree.z, 3.2 * tree.scale), false)
      assert.equal(tree.evergreen, false)
      for (const q of street.path) assert.ok(Math.hypot(tree.x - q.x, tree.z - q.z) > 6.25)
    }
    const blocked = cherryWalk(track, id, () => true)
    assert.equal(blocked.trees.length, 0)
    assert.deepEqual(blocked.beds, walk.beds)
  }
})

test('hanami · los pétalos del andén quedan en la losa y no invaden las baldosas táctiles', () => {
  const { top, len, inner, outer } = PLATFORM_GEOM
  for (const id of HANAMI_STOPS) {
    const { centre, forward, right, side, beds } = plan(id)
    assert.ok(beds.length > 0)
    for (const b of beds) {
      const delta = new THREE.Vector3(b.x, b.y, b.z).sub(centre)
      const x = delta.dot(right) * side
      assert.ok(x - b.radius >= inner + 1.2 && x + b.radius <= outer)
      assert.ok(Math.abs(delta.dot(forward)) + b.alongRadius! < len * .5)
      assert.ok(Math.abs(delta.y - top) < 1e-6)
      assert.equal(b.evergreen, id === 'kiyomizu')
    }
  }
})

test('hanami · la alfombra acompaña el talud en las dos laderas sin quedar en el aire en la arista', () => {
  const { centre, right, t } = plan('kiyomizu')
  for (const side of [-1, 1]) {
    const offset = (EMBANKMENT.crown + .5) * side
    const p = centre.clone().addScaledVector(right, offset)
    const { rot, y, size } = carpetPlane(track, p.x, p.z, t, 3)
    assert.ok(Math.abs(y - groundHeightAt(centre.y, offset)) < 1e-6)
    assert.ok(Math.abs(size - .5) < 1e-6)
    const normal = new THREE.Vector3().setFromMatrixColumn(rot, 2)
    assert.ok(normal.y > 0 && normal.dot(right) * side > .5)
    assert.ok(Math.abs(rot.determinant() - 1) < 1e-6)
  }
})

test('hanami · el jardín conserva flor todo el año y la brisa de primavera arrastra más pétalos', () => {
  const seasons = (['spring', 'summer', 'autumn', 'winter'] as const).map(flowering)
  assert.equal(seasons[0].petals, 1)
  assert.ok(seasons.slice(1).every(s => s.petals > 0 && s.petals < 1))
  assert.equal(new Set(seasons.map(s => s.hue)).size, 4)
})
