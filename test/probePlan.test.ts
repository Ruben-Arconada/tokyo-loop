import test from 'node:test'
import assert from 'node:assert/strict'
import {
  graphicsProbeSegment,
  NOON_PORTAL_LINGER_SECONDS,
  NOON_PROBE_LEGS,
  NOON_PROBE_PLACES,
  NOON_PROBE_ROUTE,
  NOON_PROBE_SCENE,
  NOON_TUNNEL_LANDING_UNITS,
  noonProbeLeg,
  noonProbeSegment,
  probeLegPlan,
} from '../src/game/probePlan.ts'
import { Track } from '../src/game/Track.ts'
import { STATIONS as STATION_LIST } from '../src/data/stations.ts'
import { MAX_SPEED_KMH, SPEED_SCALE } from '../src/game/Train.ts'

// ————————————————————————————————————————————————————————————————
// The A/B probe's schedule, which shipped confounded once: station and
// condition both derived from `leg % 2`, so condition A only ever saw one
// station's approach and condition B only ever saw the other's. The log's two
// rows compared scenery, not sectorisation. These tests pin the property that
// run lost, and each fails against that original schedule.
// ————————————————————————————————————————————————————————————————

const LEGS = 8
const STATIONS = 2

test('every station × condition cell is driven equally often', () => {
  const counts = new Map<string, number>()
  for (let leg = 0; leg < LEGS; leg++) {
    const p = probeLegPlan(leg, STATIONS)
    const key = `${p.stationSlot}:${p.sectorsOn}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  // 4 cells, 8 legs → exactly 2 each. The confounded schedule fails here with
  // two cells at 4 and two cells never driven at all.
  assert.equal(counts.size, STATIONS * 2)
  for (const [key, n] of counts) assert.equal(n, LEGS / (STATIONS * 2), `cell ${key}`)
})

test('the condition never sits still long enough to soak up the thermal drift', () => {
  // The phone throttles as it heats; interleaving is the whole reason the
  // probe alternates within one run. No more than two consecutive legs may
  // share a condition (ABBA's pairs), or one condition runs on a hotter chip.
  let run = 1
  for (let leg = 1; leg < LEGS; leg++) {
    const same = probeLegPlan(leg, STATIONS).sectorsOn === probeLegPlan(leg - 1, STATIONS).sectorsOn
    run = same ? run + 1 : 1
    assert.ok(run <= 2, `legs ${leg - 1}..${leg} extend a run of ${run}`)
  }
})

test('stations alternate every leg so the destination roll rebuilds', () => {
  for (let leg = 1; leg < LEGS; leg++) {
    assert.notEqual(probeLegPlan(leg, STATIONS).stationSlot, probeLegPlan(leg - 1, STATIONS).stationSlot)
  }
})

test('both conditions get the same share of legs', () => {
  const on = Array.from({ length: LEGS }, (_, leg) => probeLegPlan(leg, STATIONS)).filter((p) => p.sectorsOn).length
  assert.equal(on, LEGS / 2)
})

test('the six-minute graphics probe balances Nara and Nishiki in both thermal windows', () => {
  const labels = Array.from({ length: 24 }, (_, leg) => {
    const plan = probeLegPlan(leg, STATIONS)
    return graphicsProbeSegment(leg, 24, plan.stationSlot)
  })
  for (const label of [
    'control:nishiki:first-half',
    'green:nara:first-half',
    'control:nishiki:second-half',
    'green:nara:second-half',
  ]) {
    assert.equal(labels.filter((entry) => entry === label).length, 6, label)
  }
  assert.equal(labels[11], 'green:nara:first-half')
  assert.equal(labels[12], 'control:nishiki:second-half')
})

// ————————————————————————————————————————————————————————————————
// The noon probe. Its schedule must keep the comparison honest (every place in
// both thermal halves, interleaved, no place systematically earlier), and its
// tunnel leg must actually cross both portals — the ordinary landing sits
// inside the tunnel and would never show the light change the run is for.
// ————————————————————————————————————————————————————————————————

const noonLegs = Array.from({ length: NOON_PROBE_LEGS }, (_, leg) => noonProbeLeg(leg))
const half = (leg: number) => (leg < NOON_PROBE_LEGS / 2 ? 0 : 1)

test('noon probe: midday, clear, spring — the shadow pass case', () => {
  assert.equal(NOON_PROBE_SCENE.hour, 13)
  assert.equal(NOON_PROBE_SCENE.season, 'spring')
  assert.equal(NOON_PROBE_SCENE.weather, 'clear')
})

test('noon probe: every place is driven equally in both thermal halves, tunnel at least four times', () => {
  for (const place of NOON_PROBE_PLACES) {
    for (const h of [0, 1]) {
      const n = noonLegs.filter((p, leg) => p.place === place && half(leg) === h).length
      assert.equal(n, NOON_PROBE_LEGS / (NOON_PROBE_PLACES.length * 2), `${place} half ${h}`)
    }
  }
  assert.ok(noonLegs.filter((p) => p.place === 'tunnel').length >= 4)
  for (const p of noonLegs) assert.equal(NOON_PROBE_PLACES[p.slot], p.place)
})

test('noon probe: the station changes on every leg', () => {
  for (let leg = 1; leg < NOON_PROBE_LEGS; leg++) {
    assert.notEqual(noonLegs[leg].place, noonLegs[leg - 1].place, `legs ${leg - 1}..${leg}`)
  }
})

test('noon probe: no place runs systematically earlier (cooler) within a half', () => {
  // Plain ABC rotation fails here: the tunnel would sit two legs ahead of the
  // quiet town on average in each half.
  for (const h of [0, 1]) {
    const means = NOON_PROBE_PLACES.map((place) => {
      const legs = noonLegs.map((p, leg) => ({ p, leg })).filter(({ p, leg }) => p.place === place && half(leg) === h)
      return legs.reduce((s, { leg }) => s + leg, 0) / legs.length
    })
    assert.ok(Math.max(...means) - Math.min(...means) <= 0.5, `half ${h}: ${means.join(', ')}`)
  }
})

test('noon probe: six named segments, place × thermal half', () => {
  const labels = noonLegs.map((p, leg) => noonProbeSegment(leg, NOON_PROBE_LEGS, p.place))
  const distinct = new Set(labels)
  assert.equal(distinct.size, 6)
  for (const label of distinct) assert.equal(labels.filter((l) => l === label).length, 4, label)
  assert.equal(labels[0], 'tunnel:dotonbori-otaru:first-half')
  assert.equal(labels[11], 'quiet:takayama:first-half')
  assert.equal(labels[12], 'urban:nagoya:second-half')
})

test('noon probe: every route station exists', () => {
  for (const id of Object.values(NOON_PROBE_ROUTE)) {
    assert.ok(STATION_LIST.some((s) => s.id === id), id)
  }
})

test('noon probe: the tunnel leg drives in through the entry portal and out of the exit portal', () => {
  const track = new Track()
  const L = track.getLength()
  const otaru = STATION_LIST.findIndex((s) => s.id === NOON_PROBE_ROUTE.tunnel)
  assert.equal(STATION_LIST[otaru - 1].id, 'dotonbori', 'the tunnel is the Dōtonbori→Otaru stretch')
  const marker = track.markerFor(otaru).tFraction
  const tunnelAt = (unitsBefore: number) => track.tunnelAmountAt(marker - unitsBefore / L)

  // Why the landing is overridden: the ordinary one is already underground.
  const ordinary = Math.max(300, (STATION_LIST[otaru].announceUnitsBefore ?? 0) + 40)
  assert.ok(tunnelAt(ordinary) > 0, 'the ordinary landing is inside the tunnel')

  // The landing is open air, past Dōtonbori's marker (no stop on the way).
  const segment = ((marker - track.markerFor(otaru - 1).tFraction + 1) % 1) * L
  assert.ok(NOON_TUNNEL_LANDING_UNITS < segment, 'lands after Dōtonbori')
  assert.equal(tunnelAt(NOON_TUNNEL_LANDING_UNITS), 0, 'lands in the open')

  // Walk the leg: the tunnel is entered, left, and left early enough that the
  // post-portal linger at full speed still ends short of Otaru's marker.
  let entry = -1
  let exit = -1
  for (let u = NOON_TUNNEL_LANDING_UNITS; u >= 0; u -= 1) {
    const inside = tunnelAt(u) > 0
    if (inside && entry < 0) entry = u
    if (!inside && entry >= 0 && exit < 0) exit = u
  }
  assert.ok(entry > 0, 'enters the tunnel')
  assert.ok(exit > 0, 'leaves the tunnel before Otaru')
  const lingerUnits = MAX_SPEED_KMH * SPEED_SCALE * NOON_PORTAL_LINGER_SECONDS
  assert.ok(exit - lingerUnits > 0, 'the post-portal linger ends before the platform')
  // The announcement (which the leg also waits for) fires between the portals.
  const announce = STATION_LIST[otaru].announceUnitsBefore ?? 260
  assert.ok(announce < entry && announce > exit)
})
