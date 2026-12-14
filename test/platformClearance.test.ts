import test from 'node:test'
import assert from 'node:assert/strict'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import {
  CATENARY_MASTS,
  UTILITY_POLES,
  POLE_CLEARANCE,
  catenaryMasts,
  utilityPoles,
  streetCableRoute,
  platformStops,
  poleInStationFrame,
  polesInsidePlatforms,
  wireSpansOverPlatforms,
  poleClearanceReport,
  enforcePoleClearance,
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
// Train 0 confirmed it (23 masts in 14 right-door stations, 21 utility poles
// in 16 left-door ones) with this file's last test marked `todo`. RC2 (WP-P)
// moved those instances, and the todo is gone: the contract is now "0 posts
// inside any platform footprint ±1 u, at all thirty", no wire across a
// canopy, and nothing inside the train's gauge. The legacy line (no stops
// passed) is still pinned instance by instance below, because it is what
// `?poles=legacy` builds and what every untouched pole still is.
// ————————————————————————————————————————————————————————————————

/** Clearance demanded around the slab, in world units — the acta's "±1 u". */
const MARGIN = 1

const track = new Track()
const stops: PlatformStop[] = platformStops(track)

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
  assert.equal(stops.length, 47)
  // The same markers and sides as the station list itself.
  stops.forEach((s, i) => {
    assert.equal(s.id, STATIONS[i].id)
    assert.equal(s.t, track.markerFor(i).tFraction)
    assert.equal(s.doorSide, STATIONS[i].doorSide)
  })
  assert.deepEqual(stops.filter((s) => s.authored).map((s) => s.id).sort(), ['nara', 'nishiki', 'susukino'])
  assert.equal(stops.filter((s) => s.doorSide === 'left').length + stops.filter((s) => s.doorSide === 'right').length, 47)
  assert.ok(PLATFORM_GEOM.inner > 0 && PLATFORM_GEOM.outer > PLATFORM_GEOM.inner && PLATFORM_GEOM.len > 0)
})

test('0 postes dentro de la huella de andén ±1 u en las 47 estaciones', (t) => {
  const masts = catenaryMasts(track, stops)
  const poles = utilityPoles(track, stops)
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

test('el trazado de 47 sin despeje reproduce el fallo de andenes', () => {
  // Without this, the contract above could pass because the check went blind.
  const legacyMasts = polesInsidePlatforms(track, catenaryMasts(track), stops, PLATFORM_GEOM, MARGIN)
  const legacyPoles = polesInsidePlatforms(track, utilityPoles(track), stops, PLATFORM_GEOM, MARGIN)
  assert.equal(legacyMasts.length, 42)
  assert.equal(new Set(legacyMasts.map((h) => h.station)).size, 23)
  assert.equal(legacyPoles.length, 29)
  assert.equal(new Set(legacyPoles.map((h) => h.station)).size, 24)
})

test('solo se mueven las instancias afectadas, y conservan su t y su número', () => {
  const legacyMasts = catenaryMasts(track)
  const masts = catenaryMasts(track, stops)
  const legacyPoles = utilityPoles(track)
  const poles = utilityPoles(track, stops)
  assert.equal(masts.length, legacyMasts.length)
  assert.equal(poles.length, legacyPoles.length)

  const mastHits = new Set(polesInsidePlatforms(track, legacyMasts, stops, PLATFORM_GEOM, MARGIN).map((h) => h.pole))
  masts.forEach((m, i) => {
    const old = legacyMasts[i]
    assert.equal(m.t, old.t)
    assert.equal(m.buried, old.buried)
    if (mastHits.has(i)) {
      // Across the track, same distance out: the arm reaches the wire from the left.
      assert.equal(m.relocated, true)
      assert.equal(m.offset, -CATENARY_MASTS.offset)
    } else {
      // Untouched: the very same placement object shape the builder always got.
      assert.deepEqual(m, old)
    }
  })

  const poleHits = new Set(polesInsidePlatforms(track, legacyPoles, stops, PLATFORM_GEOM, MARGIN).map((h) => h.pole))
  const originalSpan = new Set(wireSpansOverPlatforms(track, legacyPoles, stops).flatMap(hit => [hit.from, hit.to]))
  let neighbours = 0
  poles.forEach((p, i) => {
    const old = legacyPoles[i]
    assert.equal(p.t, old.t)
    if (!p.relocated) {
      assert.deepEqual(p, old)
      return
    }
    // Behind the platform, on the same side as before: never across the track.
    assert.ok(p.offset < -PLATFORM_GEOM.outer - POLE_CLEARANCE.margin, `poste ${i} a ${p.offset}`)
    if (!poleHits.has(i)) {
      neighbours++
      // A span can clip a canopy even when both poles clear the platform.
      const n = legacyPoles.length
      assert.ok(originalSpan.has(i) || poleHits.has((i + 1) % n) || poleHits.has((i - 1 + n) % n), `poste ${i} movido sin vecino dentro`)
    }
  })
  for (const i of poleHits) assert.equal(poles[i].relocated, true)
  // The neighbours that step back with them — at most one each side of every platform.
  assert.ok(neighbours <= 2 * 24, `${neighbours} vecinos movidos`)
})

test('ningún hilo de servicios cruza una marquesina ni pasa sobre la vía', () => {
  const legacy = wireSpansOverPlatforms(track, utilityPoles(track), stops)
  // The legacy line ran its wires straight over every left-door canopy.
  assert.ok(legacy.length > 0)
  const spans = wireSpansOverPlatforms(track, utilityPoles(track, stops), stops)
  assert.deepEqual(spans, [])
  // And every pole stays on the left: a span from one side to the other would cross the rails.
  assert.ok(utilityPoles(track, stops).every((p) => p.offset < 0))
})

test('ningún poste queda dentro del gálibo de la vía', () => {
  // Measured against the REAL centreline, not the nominal offset: on a curve
  // the inner side is where a post could creep towards the train. The nearest
  // track point is searched within ±80 units along the line, 0.5 apart.
  const len = track.getLength()
  const nearest = (pole: PolePlacement) => {
    const p = track.pointAt(pole.t)
    const tan = track.tangentAt(pole.t)
    const tn = Math.hypot(tan.x, tan.z) || 1
    const x = p.x + (-tan.z / tn) * pole.offset
    const z = p.z + (tan.x / tn) * pole.offset
    let best = Infinity
    for (let du = -80; du <= 80; du += 0.5) {
      const q = track.pointAt((((pole.t + du / len) % 1) + 1) % 1)
      best = Math.min(best, Math.hypot(q.x - x, q.z - z))
    }
    return best
  }
  for (const [name, line] of [['catenaria', catenaryMasts(track, stops)], ['servicios', utilityPoles(track, stops)]] as const) {
    for (const [i, pole] of line.entries()) {
      if (pole.buried) continue
      const d = nearest(pole)
      assert.ok(d >= POLE_CLEARANCE.gauge, `${name} ${i}: ${d.toFixed(2)} u del eje`)
    }
  }
})

test('el contrato de carga lanza en desarrollo y solo registra en producción', () => {
  const clean = poleClearanceReport('utility', track, utilityPoles(track, stops), stops)
  assert.deepEqual({ inside: clean.inside, spans: clean.spans, inGauge: clean.inGauge }, { inside: 0, spans: 0, inGauge: 0 })
  assert.ok(clean.relocated >= 29)
  assert.equal(enforcePoleClearance(clean, true), true)

  // The 0.2.3 line, measured by the same report the builder files.
  const dirty = poleClearanceReport('catenary', track, catenaryMasts(track), stops)
  assert.equal(dirty.inside, 42)
  assert.throws(() => enforcePoleClearance(dirty, true), /42 postes dentro/)
  const logged: string[] = []
  assert.equal(enforcePoleClearance(dirty, false, (m) => logged.push(m)), false)
  assert.equal(logged.length, 1)

  // A pole inside the gauge is caught even off any platform.
  const inGauge = poleClearanceReport('catenary', track, [{ t: 0.123, offset: 1.5, buried: false }], stops)
  assert.equal(inGauge.inGauge, 1)
  assert.throws(() => enforcePoleClearance(inGauge, true), /gálibo|eje de la vía/)
})

test('en una recta, el mástil cambia de lado y el poste se retira detrás del andén', () => {
  const tr = straightTrack()
  const right: PlatformStop[] = [{ id: 'r', t: 0.5, doorSide: 'right' }]
  const left: PlatformStop[] = [{ id: 'l', t: 0.5, doorSide: 'left' }]
  const masts = catenaryMasts(tr, right)
  const moved = masts.filter((m) => m.relocated)
  // 70 + 2 units of footprint over 42-unit spacing: one or two masts.
  assert.ok(moved.length >= 1 && moved.length <= 2)
  assert.ok(moved.every((m) => m.offset === -CATENARY_MASTS.offset))
  assert.equal(polesInsidePlatforms(tr, masts, right, PLATFORM_GEOM, MARGIN).length, 0)

  const poles = utilityPoles(tr, left)
  assert.equal(polesInsidePlatforms(tr, poles, left, PLATFORM_GEOM, MARGIN).length, 0)
  assert.deepEqual(wireSpansOverPlatforms(tr, poles, left), [])
  assert.ok(poles.filter((p) => p.relocated).every((p) => p.offset === -(PLATFORM_GEOM.outer + UTILITY_POLES.behind)))
  // Authored stations: deeper, past their halls.
  const authored = utilityPoles(tr, [{ ...left[0], authored: true }])
  assert.ok(authored.filter((p) => p.relocated).every((p) => p.offset === -(PLATFORM_GEOM.outer + UTILITY_POLES.behindAuthored)))
})

test('detrás del andén, el poste esquiva lo que ya está plantado y su hilo pasa por encima de lo bajo', () => {
  const tr = straightTrack()
  const left: PlatformStop[] = [{ id: 'l', t: 0.5, doorSide: 'left' }]
  const free = utilityPoles(tr, left)
  const moved = free.map((p, i) => [p, i] as const).filter(([p]) => p.relocated)
  assert.ok(moved.length > 0)
  // On the straight test track a left offset lands at world +X (normal = (-1, 0, 0)).
  // A house 6 tall, 4 across, centred where the first displaced pole would stand.
  const [first, idx] = moved[0]
  const fx = -first.offset
  const fz = first.t * 4000
  const house = (x: number, z: number, r: number, minTop: number) => 6 > minTop && Math.hypot(x - fx, z - fz) <= r + 2
  const dodged = utilityPoles(tr, left, house)
  // Same count, same t; only displaced poles may differ from the free layout.
  assert.equal(dodged.length, free.length)
  dodged.forEach((p, i) => {
    assert.equal(p.t, free[i].t)
    if (!free[i].relocated) assert.deepEqual(p, free[i])
  })
  // The pole stepped out, past the house, and nothing ended up blocked.
  assert.ok(dodged[idx].offset < first.offset, `${dodged[idx].offset}`)
  assert.ok(-dodged[idx].offset - fx > 2, 'el fuste sigue dentro de la casa')
  assert.ok(dodged.every((p) => !p.blocked))
  // Still a clean line.
  assert.equal(polesInsidePlatforms(tr, dodged, left, PLATFORM_GEOM, MARGIN).length, 0)
  assert.deepEqual(wireSpansOverPlatforms(tr, dodged, left), [])

  // Something lower than the wires, away from every foot, moves nothing.
  const shed = (x: number, z: number, _r: number, minTop: number) => 2 > minTop && Math.abs(z - fz - 20) < 3 && Math.abs(x - fx) < 3
  assert.deepEqual(utilityPoles(tr, left, shed), free)

  // Nowhere to stand: the run keeps its first spot and says so.
  const blocked = utilityPoles(tr, left, () => true)
  assert.ok(blocked.filter((p) => p.relocated).every((p) => p.blocked && Math.abs(p.offset) === PLATFORM_GEOM.outer + UTILITY_POLES.behind))
  assert.ok(poleClearanceReport('utility', tr, blocked, left).blocked > 0)
})

test('street cables have no airborne spans across a buried run or a crowded yard', () => {
  const route: PolePlacement[] = [
    { t: .3, offset: -9, buried: false },
    { t: .4, offset: -18, buried: false, blocked: true },
    { t: .5, offset: -9, buried: false },
    { t: .6, offset: -9, buried: false },
  ]
  streetCableRoute(route, t => t === .5)
  assert.deepEqual(route.map(p => p.buried), [false, true, true, false])
  assert.deepEqual(wireSpansOverPlatforms(straightTrack(), route, [{ id: 'woods', t: .5, doorSide: 'left' }]), [])
})
