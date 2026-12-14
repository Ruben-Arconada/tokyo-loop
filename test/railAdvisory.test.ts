import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Track } from '../src/game/Track.ts'
import { Train, RAIL_ADVISORY_KMH, RAIL_ADVISORY_BOARD_UNITS, railAdvisoryKmh, type RailCondition } from '../src/game/Train.ts'
import { STATIONS, nextStationIndex } from '../src/data/stations.ts'

// ————————————————————————————————————————————————————————————————
// The HUD's wet/snow advice is a promise: "from the 250 m board, below X,
// and B5 stops you in the zone". The figure was worked out on the flat, and
// the grade is added AFTER the adhesion cap — so on Shirakawa-go's descent
// (gradeYAt ≈ −0.148) doing exactly what it said rolled through the platform
// at ~40 km/h, wet or snowy. The advice is now per destination: checked here
// at every station, with the real track and the real train, at the game's
// physics step and at twice it. Stopping SHORT of the zone keeps the promise
// (the advice is a ceiling; on Uji's, Kiyomizu's or Otaru's climb B5 from the
// board at 65 halts 34, 52 and 31 u before the mark — the zone starts at 26 —
// and the driver simply eases off sooner);
// rolling through it is what must never happen.
// ————————————————————————————————————————————————————————————————

const track = new Track()
const CONDS: RailCondition[] = ['wet', 'snow']

function brakeFromBoard(idx: number, cond: RailCondition, kmh: number, dt: number) {
  let out: { kind: 'stopped' | 'missed'; err: number } | null = null
  const train = new Train(track, {
    onStopped: (_i, r) => { out = { kind: 'stopped', err: r.errorUnits } },
    onMissed: (_i, r) => { out = { kind: 'missed', err: r.errorUnits } },
  })
  train.jumpToApproach(idx, RAIL_ADVISORY_BOARD_UNITS)
  train.railCondition = cond
  train.announcedArriving = true
  train.speedKmh = kmh
  train.setNotch(-5)
  for (let k = 0; k < 120 / dt && !out; k++) train.update(dt)
  return out as { kind: 'stopped' | 'missed'; err: number } | null
}
/** Kept the promise: stopped in the zone, or held short of it (no event) — anything but a skip. */
const kept = (r: ReturnType<typeof brakeFromBoard>) => r?.kind !== 'missed'

for (const cond of CONDS) {
  test(`B5 from the board at the shown advisory never rolls through a station (${cond})`, () => {
    const bad: string[] = []
    for (let idx = 0; idx < STATIONS.length; idx++) {
      const kmh = railAdvisoryKmh(track, cond, idx)
      for (const dt of [1 / 60, 1 / 30]) {
        const r = brakeFromBoard(idx, cond, kmh, dt)
        if (!kept(r)) bad.push(`${STATIONS[idx].id} @${kmh} dt=${dt.toFixed(4)}: missed by ${r!.err.toFixed(1)} u`)
      }
    }
    assert.deepEqual(bad, [])
  })

  test(`the advisory is the published ${RAIL_ADVISORY_KMH[cond]} wherever that already held, lower only where it did not (${cond})`, () => {
    const published = RAIL_ADVISORY_KMH[cond]
    for (let idx = 0; idx < STATIONS.length; idx++) {
      const kmh = railAdvisoryKmh(track, cond, idx)
      const heldBefore = [1 / 60, 1 / 30].every((dt) => kept(brakeFromBoard(idx, cond, published, dt)))
      if (heldBefore) assert.equal(kmh, published, STATIONS[idx].id)
      else {
        assert.ok(kmh < published && kmh % 5 === 0, `${STATIONS[idx].id}: ${kmh}`)
        // The highest step that keeps the promise, not just any lower one.
        assert.ok([1 / 60, 1 / 30].some((dt) => !kept(brakeFromBoard(idx, cond, kmh + 5, dt))), STATIONS[idx].id)
      }
    }
  })
}

test('Shirakawa-go is where the published figure broke, and its advice comes down', () => {
  const idx = STATIONS.findIndex((s) => s.id === 'shirakawa-go')
  assert.equal(brakeFromBoard(idx, 'wet', RAIL_ADVISORY_KMH.wet, 1 / 60)?.kind, 'missed')
  assert.equal(brakeFromBoard(idx, 'snow', RAIL_ADVISORY_KMH.snow, 1 / 60)?.kind, 'missed')
  assert.equal(railAdvisoryKmh(track, 'wet', idx), 45)
  assert.equal(railAdvisoryKmh(track, 'snow', idx), 35)
  // And at the lowered figure it is a real stop in the zone, not a halt short of it.
  for (const cond of CONDS) assert.equal(brakeFromBoard(idx, cond, railAdvisoryKmh(track, cond, idx), 1 / 60)?.kind, 'stopped')
})

test('Sendai: the 250 m board is on the summit and B5 stops on the platform after descending', () => {
  const idx = STATIONS.findIndex(s => s.placeId === 'sendai')
  const marker = track.markerFor(idx).tFraction
  const before = (d: number) => marker - d / track.getLength()
  const board = before(RAIL_ADVISORY_BOARD_UNITS)
  assert.equal(track.pointAt(board).y, 9.2)
  assert.equal(track.gradeYAt(board), 0)
  assert.ok(track.gradeYAt(before(100)) < -.07)
  assert.equal(track.gradeYAt(before(60)), 0)

  // A street-level survey would still advertise 65/55. Both cause a skip
  // on the railway. Check a real stop, not merely a halt before the zone.
  const street = new Track(track)
  for (const [cond, kmh, tolerance] of [['wet', 60, 3], ['snow', 50, 12], ['dry', 70, 8]] as const) {
    if (cond !== 'dry') {
      assert.equal(railAdvisoryKmh(street, cond, idx), RAIL_ADVISORY_KMH[cond])
      assert.equal(railAdvisoryKmh(track, cond, idx), kmh)
    }
    for (const dt of [1 / 60, 1 / 30]) {
      if (cond !== 'dry') assert.equal(brakeFromBoard(idx, cond, RAIL_ADVISORY_KMH[cond], dt)?.kind, 'missed')
      const result = brakeFromBoard(idx, cond, kmh, dt)
      assert.equal(result?.kind, 'stopped', cond)
      assert.ok(Math.abs(result.err) <= tolerance, `${cond}: ${result.err} m`)
    }
  }
})

test('only the descents into Shirakawa-go and Sendai lower the advisory', () => {
  for (const cond of CONDS) {
    const lowered = STATIONS.filter((_, idx) => railAdvisoryKmh(track, cond, idx) !== RAIL_ADVISORY_KMH[cond]).map((s) => s.id)
    assert.deepEqual(lowered, ['shirakawa-go', 'sendai'], cond)
  }
})

test('dry rail has no advice, as before', () => {
  for (let idx = 0; idx < STATIONS.length; idx++) assert.equal(railAdvisoryKmh(track, 'dry', idx), 0)
})

// Game re-asks the advice at the three moments the destination changes, and
// names the station each time from what Train tells it. These pin what it
// relies on — WHEN the target moves around each event — so a reordering in
// Train.update cannot leave the HUD advising for the station behind.
test('the destination the advice is asked for: next after a skip, the new target on departure, the one jumped to', () => {
  const shirakawa = STATIONS.findIndex((s) => s.id === 'shirakawa-go')
  const before = (shirakawa - 1 + STATIONS.length) % STATIONS.length

  // A skip: onMissed fires with the target still on the station rolled
  // through; only after it does the train aim at the next one.
  let atMiss = -1
  let missed = -1
  const skipper: Train = new Train(track, {
    onMissed: (i) => { missed = i; atMiss = skipper.targetStationIndex },
  })
  skipper.jumpToApproach(before, 60)
  assert.equal(skipper.targetStationIndex, before, 'a jump aims at the station jumped to')
  skipper.announcedArriving = true
  skipper.speedKmh = 60
  for (let k = 0; k < 60 * 30 && missed < 0; k++) skipper.update(1 / 60)
  assert.equal(missed, before)
  assert.equal(atMiss, before, 'the target had already moved when onMissed fired')
  assert.equal(skipper.targetStationIndex, nextStationIndex(missed))
  assert.equal(skipper.targetStationIndex, shirakawa)

  // A departure: by the time onDepartAnnounce fires the target IS `next`.
  let announced = -1
  let atDepart = -1
  const leaver: Train = new Train(track, {
    onDepartAnnounce: (_cur, next) => { announced = next; atDepart = leaver.targetStationIndex },
  })
  leaver.jumpToApproach(before, 3)
  leaver.announcedArriving = true
  leaver.speedKmh = 0
  for (let k = 0; k < 60 * 60 && announced < 0; k++) {
    leaver.update(1 / 60)
    // Open as soon as it stands, shut as soon as they are open.
    if (leaver.state === 'stopped' || leaver.state === 'doors_open') leaver.requestDoorAction()
  }
  assert.equal(announced, shirakawa)
  assert.equal(atDepart, announced)
})

// And that Game asks at each of them (it cannot be built under node): lose
// the call on departure and the chip says 65 all the way down to
// Shirakawa-go again, with every test above still green.
test('Game.ts: the advice is re-asked on departure, after a skip, after a jump and when the rail changes — and the tip quotes it', () => {
  const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  const within = (from: string, to: string) => {
    const at = game.indexOf(from)
    assert.ok(at >= 0, from)
    return game.slice(at, game.indexOf(to, at))
  }
  assert.ok(within('onDepartAnnounce: (', 'onArrivingAnnounce:').includes('this.applyRailCondition(next)'))
  assert.ok(within('onMissed: (', 'onDoorsOpen:').includes('this.applyRailCondition(nextStationIndex(idx))'))
  assert.match(game, /this\.train\.jumpToApproach\(idx, UNITS_BEFORE\)\s*this\.applyRailCondition\(idx\)/)
  assert.match(game, /railAdvisoryKmh\(this\.track, cond, stationIdx\)/)
  const rail = within('  private applyRailCondition(newTarget?: number) {', '\n  }\n')
  assert.ok(rail.includes('this.train.setRailCondition(cond, newTarget !== undefined)'))
  assert.ok(rail.includes('if (newTarget !== undefined) this.syncRailAdvisory(newTarget)'))
  assert.ok(rail.includes('this.schedule.setRailCondition(cond)'))
  assert.ok(rail.includes('const kmh = this.syncRailAdvisory(newTarget ?? this.train.targetStationIndex)'))
  // The one-off tip carries the chip's figure, not a number of its own.
  assert.match(rail, /t\(cond === 'wet' \? 'hint\.rail\.wet' : 'hint\.rail\.snow', \{ kmh \}\)/)
  // Never per frame: the published constant is no longer read by Game at all.
  assert.ok(!game.includes('RAIL_ADVISORY_KMH'))
})
