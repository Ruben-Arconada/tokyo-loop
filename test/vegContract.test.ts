import test from 'node:test'
import assert from 'node:assert/strict'
import { Track } from '../src/game/Track.ts'
import { COAST_SPAN, STATIONS, TOTAL_LOOP_KM, spanKm } from '../src/data/stations.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import {
  CORRIDOR,
  PLATFORM_GAP_HALF,
  chunksInViewBound,
  corridorGaps,
  digitSegments,
  elementRuns,
  fencePosts,
  gapped,
  hectometrePosts,
  corridorScore,
  trimCorridorView,
  worstChunkSum,
  type CorridorWorld,
} from '../src/game/corridorLayout.ts'
import { VEG_CORRIDOR_BUDGET, assertVegCorridorBudget, enforceVegCorridorBudget, type VegCorridorReport } from '../src/game/vegContract.ts'

// ————————————————————————————————————————————————————————————————
// The railway corridor: its budget, and where it may and may not stand.
// The layout runs on the REAL Track and the real station list — a gap that
// only holds for a replica of the ring would be the same bug with a longer
// fuse. Scenery's own numbers (crossing, coast, hill walls) are passed in by
// Trackside at runtime; here they are restated, because Scenery cannot load
// under node.
// ————————————————————————————————————————————————————————————————

const track = new Track()
const L = track.getLength()
const N = STATIONS.length
const uji = STATIONS.findIndex((s) => s.id === 'uji')
const hill = STATIONS.findIndex((s) => s.id === 'kiyomizu')
const crossingT = (() => {
  const a = track.markerFor(uji).tFraction
  const b = track.markerFor((uji + 1) % N).tFraction
  return a + (((b - a + 1) % 1) || 0.02) * 0.55
})()
const world: CorridorWorld = {
  crossingT,
  coast: { ...COAST_SPAN, seaSide: 1 },
  hill: { center: track.markerFor(hill).tFraction, window: spanKm(2.04), minTrackY: 3.2, crossingClear: 15, stationClear: 46, segment: 7.2 },
}
const gaps = corridorGaps(track, world)

const report = (patch: Partial<VegCorridorReport> = {}): VegCorridorReport => ({
  chunks: CORRIDOR.chunks,
  meshes: CORRIDOR.chunks,
  triangles: 30_000,
  trianglesPerChunkMax: 1_100,
  drawsInViewMax: VEG_CORRIDOR_BUDGET.drawsInView,
  trianglesInViewMax: VEG_CORRIDOR_BUDGET.trianglesInView,
  shadowCasters: 0,
  textures: 0,
  lights: 0,
  alphaTest: 0,
  materials: 1,
  hectometrePosts: 100,
  cutMax: 742,
  ...patch,
})

test('el presupuesto del acta (§2.4, C7) se acepta justo en su límite', () => {
  assert.doesNotThrow(() => assertVegCorridorBudget(report()))
})

test('cada eje del presupuesto se vigila por separado', () => {
  for (const patch of [
    { drawsInViewMax: 5 },
    { trianglesInViewMax: 3_501 },
    { shadowCasters: 1 },
    { textures: 1 },
    { lights: 1 },
    { alphaTest: 1 },
    { materials: 2 },
    { meshes: CORRIDOR.chunks - 1 },
  ]) {
    assert.throws(() => assertVegCorridorBudget(report(patch)), JSON.stringify(patch))
  }
})

test('en producción una infracción se registra y el juego sigue', () => {
  const messages: string[] = []
  assert.equal(enforceVegCorridorBudget(report({ alphaTest: 1 }), false, (m) => messages.push(m)), false)
  assert.equal(messages.length, 1)
  assert.throws(() => enforceVegCorridorBudget(report({ alphaTest: 1 }), true))
})

test('la cota de vista: con el corte máximo, nunca más de tres tramos a la vez', () => {
  const chunk = L / CORRIDOR.chunks
  assert.ok(chunk > 380 && chunk < 410, `tramo de ${chunk}`)
  assert.equal(chunksInViewBound(742, 18, chunk), 3)
  // The bound must grow when the reach does — otherwise it is not a bound.
  assert.equal(chunksInViewBound(2 * chunk, 18, chunk), 4)
  assert.equal(worstChunkSum([1, 2, 3, 10, 1], 2), 13)
  // Round the seam: the last and first chunks are neighbours.
  assert.equal(worstChunkSum([9, 1, 1, 9], 2), 18)
  assert.equal(worstChunkSum([9, 1, 9, 1], 2), 18)
})

test('dos ramales visibles comparten el mismo presupuesto, priorizando lo cercano y el centro de pantalla', () => {
  const centre = corridorScore(540 ** 2, 540)
  const side = corridorScore(530 ** 2, 390)
  const scores = new Float64Array([side, 7 ** 2, Infinity, 325 ** 2, centre, 690 ** 2, 714 ** 2])
  trimCorridorView(scores, 3)
  assert.deepEqual([...scores], [Infinity, 7 ** 2, Infinity, 325 ** 2, centre, Infinity, Infinity])
  // A seam can give identical scores to adjacent chunks. Resolve the tie
  // deterministically without drawing a fourth mesh.
  const tie = new Float64Array([1, 5, 5, 5])
  trimCorridorView(tie, 3)
  assert.deepEqual([...tie], [1, 5, 5, Infinity])
  trimCorridorView(tie, 0)
  assert.ok(tie.every((n) => n === Infinity))
})

test('nada del corredor entra en el gálibo ni en el balasto', () => {
  const laterals = [
    CORRIDOR.fence.right,
    CORRIDOR.fence.left,
    CORRIDOR.trough.inner,
    CORRIDOR.trough.outer,
    CORRIDOR.ditch.inner,
    CORRIDOR.ditch.outer,
    CORRIDOR.hecto.lateral,
  ]
  // Ballast foot 4.7 (trackBed.ts) and gauge |x| < 2.2: the nearest thing is
  // the trough's inner face and the ditch's inner lip, both past the foot.
  for (const x of laterals) assert.ok(Math.abs(x) >= 4.8, `lateral ${x}`)
  // The catenary masts stand at +5.6 with r 0.16: the trough ends before them
  // and the fence starts after them.
  assert.ok(CORRIDOR.trough.outer < 5.6 - 0.16)
  assert.ok(CORRIDOR.fence.right > 5.6 + 0.16 + 0.15)
  // The approach boards (−7.5, faces from 1.52 up) stay in sight over the left fence.
  assert.ok(CORRIDOR.fence.left > -7.5 + 0.85 - 0.01)
  assert.ok(CORRIDOR.fence.height < 1.52)
})

test('el lado de puertas de las 47 estaciones queda libre en toda la huella del andén', () => {
  assert.ok(PLATFORM_GAP_HALF >= PLATFORM_GEOM.len / 2 + 6)
  for (let i = 0; i < N; i++) {
    const s = track.markerFor(i).tFraction * L
    const door = STATIONS[i].doorSide === 'left' ? -1 : 1
    for (const element of ['fence', 'trough', 'ditch', 'hecto'] as const) {
      const side = element === 'fence' ? door : element === 'trough' ? 1 : -1
      if (side !== door) continue
      // Sample the whole slab plus its clearance: nothing may be built there.
      for (let d = -PLATFORM_GAP_HALF + 0.5; d < PLATFORM_GAP_HALF; d += 1) {
        const at = (((s + d) % L) + L) % L
        assert.ok(gapped(gaps, element, side, at - 0.01, at + 0.01), `${STATIONS[i].id} ${element} a ${d.toFixed(1)}`)
      }
    }
    // …and the far side keeps its fence: a side platform faces a fenced cess.
    const far = -door as 1 | -1
    // (unless something else — an authored edge, the coast — owns that side there).
    const ownedElsewhere = gaps.some((g) => g.reason !== 'platform' && (g.side === 0 || g.side === far) && g.elements.includes('fence') && g.from <= s && g.to >= s)
    assert.ok(ownedElsewhere || elementRuns(gaps, 'fence', far, s - 20, s + 20).length > 0, `${STATIONS[i].id}: sin valla enfrente`)
  }
})

test('el paso a nivel y la trinchera cortan todo, a los dos lados', () => {
  const sx = crossingT * L
  for (const element of ['fence', 'trough', 'ditch', 'hecto'] as const) {
    for (const side of [1, -1] as const) {
      assert.ok(gapped(gaps, element, side, sx - 14, sx + 14), `paso a nivel: ${element} ${side}`)
    }
  }
  const trench = gaps.filter((g) => g.reason === 'trench')
  assert.ok(trench.length >= 1)
  for (let s = 0; s < L; s += 3) {
    if (track.trenchDepthAt(s / L) <= 0.25) continue
    for (const side of [1, -1] as const) assert.ok(gapped(gaps, 'fence', side, s - 1, s + 1), `trinchera en ${s}`)
  }
  // The approach is open for 46 units past the lip too.
  const deep = trench[0]
  assert.ok(track.trenchDepthAt((deep.from + 40) / L) <= 0.25)
})

test('la costa no lleva valla por el lado del mar, pero sí canaleta, cuneta y postes', () => {
  const s = (COAST_SPAN.from + COAST_SPAN.to) * 0.5 * L
  assert.ok(gapped(gaps, 'fence', world.coast.seaSide, s - 1, s + 1))
  assert.ok(!gapped(gaps, 'fence', -world.coast.seaSide as 1 | -1, s - 1, s + 1) || gaps.some((g) => g.reason === 'platform' && g.from <= s && g.to >= s))
})

test('los barrios autorales cierran su borde: sin valla del corredor delante de la suya', () => {
  const at = (id: string, f: number) => {
    const i = STATIONS.findIndex((st) => st.id === id)
    const a = track.markerFor(i).tFraction
    const b = track.markerFor((i + 1) % N).tFraction
    return (a + (((b - a + 1) % 1) || 1) * f) * L
  }
  for (const side of [1, -1] as const) {
    assert.ok(gapped(gaps, 'fence', side, at('yokohama', 0.5) - 1, at('yokohama', 0.5) + 1))
    assert.ok(gapped(gaps, 'fence', side, at('susukino', 0.5) - 1, at('susukino', 0.5) + 1))
    // Railway, not neighbourhood: the trough and the ditch keep running.
    assert.ok(!gapped(gaps, side > 0 ? 'trough' : 'ditch', side, at('susukino', 0.5) - 1, at('susukino', 0.5) + 1))
  }
})

test('los postes hectométricos van cada 100 u de mundo y dicen la verdad', () => {
  const posts = hectometrePosts(track, gaps)
  assert.ok(posts.length > 80, `${posts.length} postes`)
  for (const p of posts) {
    assert.equal(p.s, p.index * CORRIDOR.hecto.spacing)
    assert.equal(p.label, p.km ? String(p.index / 10) : String(p.index % 10))
    assert.ok(!gapped(gaps, 'hecto', -1, p.s - 0.1, p.s + 0.1))
  }
  // A km post reads its kilometre in WORLD units: the ring is ≈19.5 km of
  // them, about a third of the nominal sum of `distanceToNextKm`, and the posts
  // must count the former (a gap may swallow the odd one, never the scale).
  const km = posts.filter((p) => p.km).map((p) => Number(p.label))
  assert.ok(Math.max(...km) >= Math.floor(L / 1000) - 1, `último km ${Math.max(...km)} con L=${L.toFixed(0)}`)
  assert.ok(Math.max(...km) <= Math.floor(L / 1000) && Math.max(...km) < TOTAL_LOOP_KM / 2, `los km son de mundo, no nominales (${TOTAL_LOOP_KM})`)
})

test('los postes de la valla mantienen el ritmo a través de las costuras', () => {
  const a = fencePosts(3, 47)
  assert.deepEqual(a, [3, 10, 20, 30, 40, 47])
  // Two runs that meet at a chunk seam put posts on the same global grid.
  const left = fencePosts(100, 150)
  const right = fencePosts(150, 210)
  assert.deepEqual(left.slice(1, -1), [110, 120, 130, 140])
  assert.deepEqual(right.slice(1, -1), [160, 170, 180, 190, 200])
  // No post squeezed against a run end.
  assert.deepEqual(fencePosts(0, 12), [0, 12])
})

test('los huecos se restan bien de un tramo', () => {
  const g = [
    { from: 10, to: 20, side: 0 as const, elements: ['fence' as const], reason: 'crossing' as const },
    { from: 50, to: 70, side: 1 as const, elements: ['fence' as const], reason: 'platform' as const },
  ]
  assert.deepEqual(elementRuns(g, 'fence', 1, 0, 100), [[0, 10], [20, 50], [70, 100]])
  assert.deepEqual(elementRuns(g, 'fence', -1, 0, 100), [[0, 10], [20, 100]])
  assert.deepEqual(elementRuns(g, 'trough', 1, 0, 100), [[0, 100]])
  // Slivers shorter than the minimum are dropped, not built.
  assert.deepEqual(elementRuns(g, 'fence', 1, 8, 52), [[20, 50]])
})

test('los números son de siete segmentos', () => {
  assert.equal(digitSegments('8').length, 7)
  assert.deepEqual([...digitSegments('1')], ['b', 'c'])
  assert.throws(() => digitSegments('x'))
})
