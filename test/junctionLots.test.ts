import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityFabric } from '../src/game/cityFabric.ts'
import { FABRIC, FABRIC_COAST, fabricBoxes, fabricCrossingT } from '../src/game/cityFabricLayout.ts'
import { fabricBlocks, getFabricLots, getFabricReservations } from '../src/game/cityFabricTypes.ts'
import { junctionReserve } from '../src/game/junctionLayout.ts'
import { placeSodeSigns, sodeLot } from '../src/game/neonAtlas.ts'
import { ShellClearance } from '../src/game/stationShells.ts'
import { Track, groundHeightAt, terrainRelief } from '../src/game/Track.ts'

test('Tokio conserva las parcelas del nudo sin pabellones, bajos ni rótulos en el aire', () => {
  const track = new Track(new Track())
  const material = new THREE.MeshBasicMaterial()
  const built = buildCityFabric({
    scene: new THREE.Scene(), track, shells: ShellClearance.none, districtMaterial: () => material,
    towers: [], crossingT: fabricCrossingT(track), coast: FABRIC_COAST, tall: true,
  })!
  const reserved = junctionReserve(track)
  const slots = getFabricReservations()
  const removed = new Set(fabricBoxes(slots, track, (y, l, x, z) => groundHeightAt(y, l) + terrainRelief(x, z, l))
    .filter(b => reserved(b.x, b.z, Math.hypot(b.width, b.depth) / 2, b.groundY - FABRIC.sink, b.groundY + b.height))
    .map(b => b.lot))
  assert.ok(removed.size > 0)
  assert.deepEqual(built.roadLots, removed)
  assert.deepEqual(getFabricLots(), slots.filter(lot => !removed.has(lot)))
  for (const lot of removed) assert.ok(fabricBlocks(lot.x, lot.z, 0))

  const fronts = [...removed].filter(sodeLot)
  assert.ok(fronts.length > 0)
  let draws = 0
  let roadDraws = 0
  const world = { stops: [], boards: [] }
  const ordinary = placeSodeSigns(track, fronts, () => { draws++; return .5 }, world)
  const cleared = placeSodeSigns(track, fronts, () => { roadDraws++; return .5 }, { ...world, roadLots: built.roadLots })
  assert.ok(ordinary.signs.length > 0)
  assert.equal(cleared.signs.length, 0)
  assert.equal(roadDraws, draws)
})
