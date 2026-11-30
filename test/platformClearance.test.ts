import test from 'node:test'
import assert from 'node:assert/strict'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import {
  CATENARY_MASTS,
  UTILITY_POLES,
  catenaryMasts,
  utilityPoles,
  poleInStationFrame,
  polesInsidePlatforms,
  type PlatformStop,
  type PoleFrameTrack,
  type PolePlacement,
} from '../src/game/poleLayout.ts'

// ————————————————————————————————————————————————————————————————
// Do the two pole lines stand inside the platforms?
//
// The claim on the table: neither the catenary masts nor the street utility
// poles ask where the platforms are, so both lines run straight through the
// slab and canopy of every station on their side of the track. It was read
// off the coordinates, not seen — close up, a grey post among grey columns
// passes for one more column, which is why no visual review caught it.
//
// This file settles it with the REAL Track, the REAL station list, the REAL
// footprint and the placements the builders themselves consume
// (poleLayout.ts). It does not build a scene: a pole's foot and a platform's
// rectangle are four numbers each.
//
// The verdict is marked `todo` on purpose. Moving the poles changes the world
// hash and belongs to a later train of the release; until then a red test
// would block every deploy for a fault the players already live with. A todo
// that fails reports the count and lets the run pass. When the fix lands,
// delete `{ todo: true }` and this becomes the contract "0 posts inside any
// platform footprint ±1 u, at all thirty".
// ————————————————————————————————————————————————————————————————

/** Clearance demanded around the slab, in world units — the acta's "±1 u". */
const MARGIN = 1

const track = new Track()
const stops: PlatformStop[] = STATIONS.map((s, i) => ({
  id: s.id,
  t: track.markerFor(i).tFraction,
  doorSide: s.doorSide,
}))

/** A dead-straight line along +Z, flat, with no trench: the simplest world the frame maths can be wrong in. */
function straightTrack(length = 4000): PoleFrameTrack {
  return {
    getLength: () => length,
    trenchDepthAt: () => 0,
    pointAt: (t) => ({ x: 0, y: 0, z: t * length }),
    tangentAt: () => ({ x: 0, y: 0, z: 1 }),
  }
}

test('el marco de estación es el de City: +X es la IZQUIERDA del maquinista', () => {
  const tr = straightTrack()
  // Heading +Z, the builders' normal (-tz, 0, tx) is (-1, 0, 0): a positive
  // offset lands at world -X, which is the driver's right — station-local -X.
  const right: PolePlacement = { t: 0.5, offset: 5.6, buried: false }
  const left: PolePlacement = { t: 0.5, offset: -9, buried: false }
  assert.ok(Math.abs(poleInStationFrame(tr, right, 0.5).x + 5.6) < 1e-9)
  assert.ok(Math.abs(poleInStationFrame(tr, left, 0.5).x - 9) < 1e-9)
  // And 20 units further along the line is +20 in the frame's Z.
  assert.ok(Math.abs(poleInStationFrame(tr, { t: 0.505, offset: 0, buried: false }, 0.5).z - 20) < 1e-9)
})

test('la comprobación de huella acierta en los casos que se pueden hacer a mano', () => {
  const tr = straightTrack()
  const at = (doorSide: 'left' | 'right'): PlatformStop[] => [{ id: 'x', t: 0.5, doorSide }]
  const mast: PolePlacement[] = [{ t: 0.5, offset: CATENARY_MASTS.offset, buried: false }]
  const util: PolePlacement[] = [{ t: 0.5, offset: UTILITY_POLES.offset, buried: false }]

  // A mast on the right stands in a right-door platform and clear of a left-door one…
  assert.equal(polesInsidePlatforms(tr, mast, at('right'), PLATFORM_GEOM, MARGIN).length, 1)
  assert.equal(polesInsidePlatforms(tr, mast, at('left'), PLATFORM_GEOM, MARGIN).length, 0)
  // …and the utility pole is the mirror image.
  assert.equal(polesInsidePlatforms(tr, util, at('left'), PLATFORM_GEOM, MARGIN).length, 1)
  assert.equal(polesInsidePlatforms(tr, util, at('right'), PLATFORM_GEOM, MARGIN).length, 0)

  // Along the platform: inside up to len/2 + margin, clear one unit past it.
  const edge = PLATFORM_GEOM.len / 2 + MARGIN
  const alongAt = (units: number): PolePlacement[] => [{ t: 0.5 + units / 4000, offset: CATENARY_MASTS.offset, buried: false }]
  assert.equal(polesInsidePlatforms(tr, alongAt(edge - 0.5), at('right'), PLATFORM_GEOM, MARGIN).length, 1)
  assert.equal(polesInsidePlatforms(tr, alongAt(edge + 0.5), at('right'), PLATFORM_GEOM, MARGIN).length, 0)
  assert.equal(polesInsidePlatforms(tr, alongAt(-edge - 0.5), at('right'), PLATFORM_GEOM, MARGIN).length, 0)

  // Laterally: the track side of the slab is clear below inner - margin, and
  // a pole pushed behind the platform is clear past outer + margin. These are
  // the two ways the later fix can go, so both must read as clean here.
  const lateralAt = (offset: number): PolePlacement[] => [{ t: 0.5, offset, buried: false }]
  assert.equal(polesInsidePlatforms(tr, lateralAt(PLATFORM_GEOM.inner - MARGIN - 0.1), at('right'), PLATFORM_GEOM, MARGIN).length, 0)
  assert.equal(polesInsidePlatforms(tr, lateralAt(PLATFORM_GEOM.outer + MARGIN + 0.1), at('right'), PLATFORM_GEOM, MARGIN).length, 0)
  assert.equal(polesInsidePlatforms(tr, lateralAt(PLATFORM_GEOM.outer + MARGIN - 0.1), at('right'), PLATFORM_GEOM, MARGIN).length, 1)

  // A buried mast is underground: it cannot be on a platform.
  assert.equal(polesInsidePlatforms(tr, [{ t: 0.5, offset: CATENARY_MASTS.offset, buried: true }], at('right'), PLATFORM_GEOM, MARGIN).length, 0)
})

test('la colocación extraída es la que construían los builders, instancia a instancia', () => {
  // These pin the relocation, not the design: the masts and poles are
  // fingerprinted instance matrices, and a refactor that moved one `t` by a
  // rounding step would change the world hash while looking like a tidy-up.
  const len = track.getLength()
  const masts = catenaryMasts(track)
  assert.equal(masts.length, Math.max(8, Math.floor(len / 42)))
  masts.forEach((m, i) => {
    assert.equal(m.t, i / masts.length)
    assert.equal(m.offset, 5.6)
    assert.equal(m.buried, track.trenchDepthAt(m.t) > 1)
  })
  const poles = utilityPoles(track)
  assert.equal(poles.length, Math.floor(len / 58))
  poles.forEach((p, i) => {
    assert.equal(p.t, i / poles.length)
    assert.equal(p.offset, track.trenchDepthAt(p.t) > 0.25 ? -32 : -9)
    assert.equal(p.buried, false)
  })
  // Both lines do reach the tunnel, or the branches above were never taken.
  assert.ok(masts.some((m) => m.buried), 'ningún mástil enterrado: la trinchera no se ha muestreado')
  assert.ok(poles.some((p) => p.offset === -32), 'ningún poste desviado: la trinchera no se ha muestreado')
})

test('la huella que mide el test es la única que hay', () => {
  // Thirty stations, each with a side: the count below is meaningless otherwise.
  assert.equal(stops.length, 30)
  assert.equal(stops.filter((s) => s.doorSide === 'left').length + stops.filter((s) => s.doorSide === 'right').length, 30)
  assert.ok(PLATFORM_GEOM.inner > 0 && PLATFORM_GEOM.outer > PLATFORM_GEOM.inner && PLATFORM_GEOM.len > 0)
})

test('0 postes dentro de la huella de andén ±1 u en las 30 estaciones', { todo: 'los postes se mueven en un tren posterior: cambia el hash del mundo' }, (t) => {
  const masts = catenaryMasts(track)
  const poles = utilityPoles(track)
  const mastHits = polesInsidePlatforms(track, masts, stops, PLATFORM_GEOM, MARGIN)
  const poleHits = polesInsidePlatforms(track, poles, stops, PLATFORM_GEOM, MARGIN)

  const stationsOf = (hits: { station: string }[]) => [...new Set(hits.map((h) => h.station))]
  const perStation = (hits: { station: string }[]) => {
    const n = new Map<string, number>()
    for (const h of hits) n.set(h.station, (n.get(h.station) ?? 0) + 1)
    return [...n].map(([id, c]) => (c > 1 ? `${id}×${c}` : id)).join(', ')
  }
  const standing = masts.filter((m) => !m.buried).length

  t.diagnostic(
    `catenaria: ${mastHits.length} de ${masts.length} mástiles (${standing} en pie) dentro de un andén, en ${stationsOf(mastHits).length} estaciones — ${perStation(mastHits) || 'ninguna'}`,
  )
  t.diagnostic(
    `servicios: ${poleHits.length} de ${poles.length} postes dentro de un andén, en ${stationsOf(poleHits).length} estaciones — ${perStation(poleHits) || 'ninguna'}`,
  )
  // Which side each line hits is the mechanism, not a detail: masts stand on
  // the right and can only reach right-door platforms, utility poles the left.
  const sideOf = (id: string) => stops.find((s) => s.id === id)!.doorSide
  t.diagnostic(
    `lado: catenaria solo en puerta derecha = ${mastHits.every((h) => sideOf(h.station) === 'right')}, servicios solo en puerta izquierda = ${poleHits.every((h) => sideOf(h.station) === 'left')}`,
  )

  assert.equal(mastHits.length, 0, `${mastHits.length} mástiles de catenaria dentro de la huella de un andén`)
  assert.equal(poleHits.length, 0, `${poleHits.length} postes de servicios dentro de la huella de un andén`)
})
