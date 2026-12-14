import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS, nextStationIndex } from '../src/data/stations.ts'
import { departureFocus, departureIndex, rememberDeparture } from '../src/game/departure.ts'
import { Passport, PASSPORT_KEY } from '../src/game/passport.ts'
import { DWELL_ALLOWANCE, SCHEDULE_LEVELS, Schedule, minimumRunTime } from '../src/game/Schedule.ts'
import { Track } from '../src/game/Track.ts'
import { MAX_SPEED_KMH, SPEED_SCALE, Train } from '../src/game/Train.ts'

const track = new Track()
const dt = 1 / 30
const maxSpeed = MAX_SPEED_KMH * SPEED_SCALE
const pref = 'yamanote-departure'
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

function memory() {
  const saved = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    },
  })
  return saved
}

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})

function leg(origin: number) {
  const a = track.markerFor(origin).tFraction
  const b = track.markerFor(nextStationIndex(origin)).tFraction
  return ((b - a + 1) % 1) * track.getLength()
}

test('departure links and preferences follow the public place, including the renamed platforms', () => {
  const saved = memory()
  assert.equal(departureIndex(''), 0)
  for (const [i, station] of STATIONS.entries()) {
    assert.equal(departureIndex('?quality=low&from=' + station.placeId), i, station.nameEn)
    rememberDeparture(i)
    assert.equal(saved.get(pref), station.placeId)
    assert.equal(departureIndex(''), i)
  }
  rememberDeparture(8)
  assert.equal(saved.get(pref), 'ureshino')
  assert.equal(departureIndex('?from=nagoya'), 0)
  assert.equal(departureIndex('?from=tokyo'), 16)
  assert.equal(departureIndex('?from=nara'), 4)
  assert.equal(departureIndex('?from=%20KiYoMiZu%20'), 9)
  assert.equal(departureIndex('?from=not-a-place'), 8)
  for (const index of [-1, 0.5, NaN, STATIONS.length]) rememberDeparture(index)
  assert.equal(departureIndex(''), 8)
  assert.deepEqual([...saved.keys()], [pref])
})

test('a stale preference or blocked storage cannot prevent a departure', () => {
  const saved = memory()
  for (const id of ['', 'NaN', 'constructor', 'unknown']) {
    saved.set(pref, id)
    assert.equal(departureIndex(''), 0)
    assert.equal(departureIndex('?from=uji'), 8)
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('blocked') },
  })
  assert.doesNotThrow(() => rememberDeparture(8))
  assert.equal(departureIndex(''), 0)
  assert.equal(departureIndex('?from=uji'), 8)
})

test('all 47 origins stay exactly on their mark until traction, even downhill at Gokayama', () => {
  assert.equal(STATIONS.length, 47)
  for (const [origin, station] of STATIONS.entries()) {
    const events: string[] = []
    const train = new Train(track, {
      onDepartAnnounce: () => events.push('depart'),
      onArrivingAnnounce: () => events.push('arriving'),
      onStopped: () => events.push('stop'),
      onMissed: () => events.push('miss'),
      onDoorsOpen: () => events.push('open'),
      onDoorsClose: () => events.push('close'),
    })
    train.departFrom(origin)
    const t = track.markerFor(origin).tFraction
    assert.equal(train.progressFraction, t)
    assert.equal(train.prevProgressFraction, t)
    assert.equal(train.notch, 0)
    assert.equal(train.requestDoorAction(), false)
    for (let i = 0; i < 15 / dt; i++) train.update(dt)
    assert.deepEqual(events, [], station.nameEn)
    assert.equal(train.state, 'running')
    assert.equal(train.currentStationIndex, origin)
    assert.equal(train.originStationIndex, origin)
    assert.equal(train.targetStationIndex, nextStationIndex(origin))
    assert.equal(train.lastStopResult, null)
    assert.equal(train.doorsOpenAmount, 0)
    assert.equal(train.speedKmh, 0)
    assert.equal(train.prevSpeedKmh, 0)
    assert.ok(Math.abs(train.distanceToTarget - leg(origin)) < 1e-7, station.nameEn)
    train.setNotch(5)
    train.update(dt)
    assert.ok(train.speedKmh > 0 && train.distanceToTarget < leg(origin), station.nameEn)
  }
})

test('the first announcement and the only first-leg stamp are for the station actually reached', () => {
  for (const [origin, station] of STATIONS.entries()) {
    const saved = memory()
    const book = new Passport()
    const next = nextStationIndex(origin)
    const calls: number[] = []
    const stops: number[] = []
    const normal = STATIONS[next].announceUnitsBefore ?? 260
    const threshold = leg(origin) <= normal ? 0.65 * leg(origin) : normal
    const train = new Train(track, {
      onArrivingAnnounce: (index) => {
        calls.push(index)
        const remaining = train.distanceToTarget
        assert.ok(remaining <= threshold && remaining >= threshold - maxSpeed * dt, station.nameEn)
      },
      onStopped: (index, stop) => {
        stops.push(index)
        book.record(index, stop.grade)
      },
      onMissed: () => assert.fail(station.nameEn),
    })
    train.departFrom(origin)
    train.update(dt)
    assert.equal(saved.has(PASSPORT_KEY), false)
    assert.equal(book.count, 0)
    // Drive with the actual lever, including the hill, the tunnel and the seam.
    for (let i = 0; i < 120 / dt && train.state === 'running'; i++) {
      const target = train.distanceToTarget > 78 ? 28 : 14
      const cruise = train.speedKmh < target - 1 ? 5 : train.speedKmh > target + 1 ? -5 : 0
      train.setNotch(train.distanceToTarget < 10 ? -7 : cruise)
      train.update(dt)
    }
    assert.deepEqual(calls, [next], station.nameEn)
    assert.deepEqual(stops, [next], station.nameEn)
    assert.equal(train.state, 'stopped')
    assert.equal(book.count, 1)
    assert.equal(book.best(station.placeId), undefined)
    assert.ok(book.best(STATIONS[next].placeId))
    assert.equal(book.bestMilestone, 0)
  }
})

test('the short first-leg announcement limit cannot follow the train after a miss or a tester jump', () => {
  const calls: number[] = []
  const train = new Train(track, { onArrivingAnnounce: () => calls.push(train.distanceToTarget) })
  train.departFrom(3) // Nishiki → Nara, under the usual 260-unit threshold.
  train.setNotch(5)
  for (let i = 0; i < 60 / dt && calls.length < 2; i++) train.update(dt)
  assert.equal(train.targetStationIndex, 5)
  assert.equal(calls.length, 2)
  assert.ok(calls[0] < leg(3) * 0.65)
  assert.ok(calls[1] > 258 && calls[1] <= 260)
  train.departFrom(6) // Kanazawa → Takayama is the other short first leg.
  train.jumpToApproach(9, 250)
  train.update(dt)
  assert.equal(train.originStationIndex, 6)
  assert.equal(calls.length, 3)
})

test('every departure starts on time and keeps the timetable across JL47 → JL01 → JL02', () => {
  const schedule = new Schedule(track, maxSpeed)
  const margin = SCHEDULE_LEVELS.find(l => l.id === schedule.level)!.margin
  for (const [origin, station] of STATIONS.entries()) {
    const train = new Train(track)
    train.departFrom(origin)
    schedule.reset(train.targetStationIndex)
    schedule.update(0, false, train.distanceToTarget)
    assert.ok(Math.abs(schedule.delay()) < 1e-7, station.nameEn)
    let from = origin
    for (let i = 0; i <= STATIONS.length; i++) {
      const to = nextStationIndex(from)
      schedule.update(minimumRunTime(leg(from), maxSpeed) * margin, false, 0)
      assert.ok(Math.abs(schedule.arrive(to)) < 1e-7, station.nameEn)
      schedule.update(DWELL_ALLOWANCE, true, 0)
      schedule.depart(nextStationIndex(to))
      assert.ok(Math.abs(schedule.delay()) < 1e-7, station.nameEn)
      from = to
    }
  }
})

test('origin grid follows its current columns and leaves activation to the button', () => {
  let index = 0
  for (let k = 0; k < 4; k++) index = departureFocus(index, 4, 'ArrowDown')!
  assert.equal(index, 16)
  assert.equal(departureFocus(16, 2, 'ArrowUp'), 14)
  assert.equal(departureFocus(43, 4, 'ArrowDown'), 46)
  assert.equal(departureFocus(44, 4, 'ArrowDown'), 44)
  assert.equal(departureFocus(3, 4, 'ArrowUp'), 3)
  assert.equal(departureFocus(0, 4, 'ArrowLeft'), 0)
  assert.equal(departureFocus(46, 2, 'ArrowRight'), 46)
  assert.equal(departureFocus(16, 4, 'Home'), 0)
  assert.equal(departureFocus(0, 4, 'End'), 46)
  for (const key of ['Enter', 'Tab', 'Escape', ' ']) assert.equal(departureFocus(3, 2, key), null)
})
