import test from 'node:test'
import assert from 'node:assert/strict'
import { CREDIT_CAP, DWELL_ALLOWANCE, SCHEDULE_LEVELS, Schedule, minimumRunTime, type ScheduleLevel } from '../src/game/Schedule.ts'
import { STATIONS } from '../src/data/stations.ts'
import type { Track } from '../src/game/Track.ts'

// ————————————————————————————————————————————————————————————————
// The timetable had no idea what a lap was. Its table of arrivals is one lap
// long and was read as absolute, so a driver who was on time at all thirty
// stations pulled into the thirty-first 27 minutes "late" — and into every
// one after it, at the capped −90 points each, for as long as the session
// lasted. The same table put a whole lap's worth of lead on the chip for the
// first segment of every run, and a teleport to station 1 showed 0 on the
// chip and then charged the full lap on arrival.
//
// Nothing here drives a train. A punctual run is simply one that spends the
// booked time on each leg and the standard dwell at each stop; whatever the
// clock then reads is the timetable's own doing.
// ————————————————————————————————————————————————————————————————

const N = STATIONS.length
const SPEED = 95 * 0.32

// Uneven hops on purpose: with a regular ring an off-by-one in which
// segment's run time is used would cancel out and pass.
const HOPS = Array.from({ length: N }, (_, i) => 240 + ((i * 97) % 310))
const RING = HOPS.reduce((a, b) => a + b, 0)
const MARKS: number[] = []
{
  let at = 0
  for (const hop of HOPS) {
    MARKS.push(at / RING)
    at += hop
  }
}
const track = {
  getLength: () => RING,
  markerFor: (i: number) => ({ index: i % N, id: STATIONS[i % N].id, tFraction: MARKS[i % N] }),
} as unknown as Track

const marginOf = (level: ScheduleLevel) => SCHEDULE_LEVELS.find((l) => l.id === level)!.margin
/** What `level` books for the hop out of station `from`. */
const booked = (from: number, level: ScheduleLevel = 'normal') => minimumRunTime(HOPS[from], SPEED) * marginOf(level)
const LAP_SECONDS = HOPS.reduce((sum, _, i) => sum + booked(i), 0) + (N - 1) * DWELL_ALLOWANCE

function freshRun(level: ScheduleLevel = 'normal') {
  const schedule = new Schedule(track, SPEED, level)
  schedule.reset(1)
  return schedule
}

/** Runs the hop out of `from` in `seconds`, at an even pace. Returns the chip's reading at the halfway point. */
function run(schedule: Schedule, from: number, seconds = booked(from, schedule.level)) {
  schedule.update(seconds / 2, false, HOPS[from] / 2)
  const halfway = schedule.delay()
  schedule.update(seconds / 2, false, 0)
  return halfway
}

function dwell(schedule: Schedule, seconds = DWELL_ALLOWANCE) {
  schedule.update(seconds, true, 0)
}

const near = (actual: number, expected: number, what: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${what}: expected ${expected}, got ${actual}`)

test('a fresh run starts on time, not a lap ahead', () => {
  const schedule = freshRun()
  near(schedule.delay(), 0, 'at the first platform, before a second has passed')
  // Sitting still for five seconds is five seconds late — not 26:50 early.
  schedule.update(5, false, HOPS[0])
  near(schedule.delay(), 5, 'after five idle seconds')
  // Sanity check on the fixture: the reading this replaced was a lap out.
  assert.ok(LAP_SECONDS > 600, 'the test ring is long enough for a lap to be unmistakable')
})

test('a punctual train is on time at every stop, lap after lap', () => {
  const schedule = freshRun()
  // Three laps and a bit. The second lap is where it used to break; the
  // third is there because "works twice" has fooled people before.
  for (let stop = 0; stop < N * 3 + 4; stop++) {
    const from = stop % N
    const to = (stop + 1) % N
    near(run(schedule, from), 0, `halfway from ${from} to ${to}, stop #${stop}`)
    near(schedule.arrive(to), 0, `arriving at ${to}, stop #${stop}`)
    dwell(schedule)
    near(schedule.delay(), 0, `end of the dwell at ${to}, stop #${stop}`)
    schedule.depart((to + 1) % N)
    near(schedule.delay(), 0, `pulling out of ${to}, stop #${stop}`)
  }
})

test('a delay is carried round the ring as it is — a lap neither forgives nor multiplies it', () => {
  const schedule = freshRun()
  const LOST = 20
  for (let stop = 0; stop < N * 2 + 3; stop++) {
    const from = stop % N
    const to = (stop + 1) % N
    // Twenty seconds dropped on the very first hop, and never again.
    run(schedule, from, booked(from) + (stop === 0 ? LOST : 0))
    near(schedule.arrive(to), LOST, `arriving at ${to}, stop #${stop}`)
    dwell(schedule)
    schedule.depart((to + 1) % N)
  }
})

test('lead beyond the cap is handed back once and stays handed back across the lap', () => {
  const schedule = freshRun()
  const EARLY = CREDIT_CAP + 15
  // One impossibly fast hop. The arrival may bank the cap and no more.
  run(schedule, 0, booked(0) - EARLY)
  near(schedule.arrive(1), -CREDIT_CAP, 'the capped arrival')
  for (let stop = 1; stop < N + 4; stop++) {
    const from = stop % N
    const to = (stop + 1) % N
    dwell(schedule)
    schedule.depart(to)
    run(schedule, from)
    // Punctual from here on: the banked lead neither grows back to 40 s nor
    // evaporates when the table wraps at station 0.
    near(schedule.arrive(to), -CREDIT_CAP, `arriving at ${to}`)
  }
})

test('leaving before the booked departure banks exactly the dwell not used', () => {
  const schedule = freshRun()
  run(schedule, 0)
  schedule.arrive(1)
  // Nine seconds of doors, then the 1.4 s they take to shut. All of it is
  // time AT the platform: the clock must keep comparing against this stop.
  dwell(schedule, 9)
  near(schedule.delay(), 0, 'doors open')
  dwell(schedule, 1.4)
  near(schedule.delay(), 0, 'doors closing')
  schedule.depart(2)
  near(schedule.delay(), -(DWELL_ALLOWANCE - 10.4), 'released')
  run(schedule, 1)
  near(schedule.arrive(2), -(DWELL_ALLOWANCE - 10.4), 'next arrival')
})

test('rolling through a platform moves the timetable on with the train', () => {
  const schedule = freshRun()
  run(schedule, 0)
  schedule.arrive(1)
  dwell(schedule)
  schedule.depart(2)
  run(schedule, 1)
  // No stop at 2: the train is released toward 3 on the spot. It is now
  // ahead by the dwell it did not take — and the chip has to say so against
  // the leg it is actually on, not against the platform behind it.
  schedule.depart(3)
  schedule.update(0, false, HOPS[2])
  near(schedule.delay(), -DWELL_ALLOWANCE, 'just past the skipped platform')
  near(run(schedule, 2), -DWELL_ALLOWANCE, 'halfway down the next hop')
  near(schedule.arrive(3), -DWELL_ALLOWANCE, 'arriving at the stop after')
})

test('skipping station 0 still turns the lap over', () => {
  const schedule = freshRun()
  for (let stop = 0; stop < N - 1; stop++) {
    const to = stop + 1
    run(schedule, stop)
    schedule.arrive(to)
    dwell(schedule)
    schedule.depart((to + 1) % N)
  }
  // Heading for station 0 — and straight through it.
  run(schedule, N - 1)
  schedule.depart(1)
  run(schedule, 0)
  near(schedule.arrive(1), -DWELL_ALLOWANCE, 'first stop of the second lap')
})

test('an arrival whose release was never reported still lands on the right lap', () => {
  // arrive() is the last line of defence: if the game ever stops at a station
  // the timetable was not aimed at, it has to re-aim — lap count included —
  // rather than judge the stop against the row it happened to be holding.
  const schedule = freshRun()
  for (let stop = 0; stop < N; stop++) {
    const to = (stop + 1) % N
    run(schedule, stop)
    schedule.arrive(to)
    dwell(schedule)
    // No depart(): the timetable is still aimed at the station being left.
  }
  // Standing at station 0 with a lap behind us, and on into the second one.
  run(schedule, 0)
  near(schedule.arrive(1), 0, 'first stop of the second lap')
  dwell(schedule)
  run(schedule, 1)
  near(schedule.arrive(2), 0, 'and the one after it')
})

test('a teleport reads on time where it lands and on time where it arrives', () => {
  // Not hop 0: its far end is station 1, which is already on the list for its own reason.
  const shortHop = HOPS.findIndex((hop, i) => i > 0 && hop < 300)
  assert.ok(shortHop > 0, 'the fixture has a hop shorter than the landing distance')
  // Station 1 is the case that used to charge a whole lap; the short hop is
  // the Nara/Takayama case, where the landing sits before the previous stop.
  for (const target of [1, 12, (shortHop + 1) % N]) {
    const schedule = freshRun()
    // Some history first, deliberately messy, so the jump has something to absorb.
    run(schedule, 0, booked(0) + 33)
    schedule.arrive(1)
    dwell(schedule, 20)
    schedule.depart(2)
    schedule.update(7, false, HOPS[1] * 0.8)

    const LANDING = 300
    schedule.resync(target, LANDING)
    near(schedule.delay(), 0, `landing ${LANDING} u short of ${target}`)

    // From a stand, 300 units, to a stand: that is the run the level books.
    const allowed = minimumRunTime(LANDING, SPEED) * marginOf('normal')
    schedule.update(allowed / 2, false, LANDING / 2)
    near(schedule.delay(), 0, `halfway in to ${target}`)
    schedule.update(allowed / 2, false, 0)
    near(schedule.arrive(target), 0, `arriving at ${target}`)

    // And the ordinary timetable picks up from there.
    dwell(schedule)
    schedule.depart((target + 1) % N)
    run(schedule, target)
    near(schedule.arrive((target + 1) % N), 0, `the stop after ${target}`)
  }
})

test('changing the level keeps the clock where it was and re-books the rest', () => {
  const schedule = freshRun()
  run(schedule, 0, booked(0) + 9)
  schedule.arrive(1)
  dwell(schedule)
  schedule.depart(2)
  // Mid-hop, nine seconds down.
  schedule.update(booked(1) * 0.4, false, HOPS[1] * 0.6)
  near(schedule.delay(), 9, 'before the change')

  schedule.setLevel('strict', track, SPEED)
  near(schedule.delay(), 9, 'normal → strict, on the move')
  // The 60 % still to run is now booked at Strict's pace.
  schedule.update(booked(1, 'strict') * 0.6, false, 0)
  near(schedule.arrive(2), 9, 'first arrival under strict')

  dwell(schedule, 5)
  schedule.setLevel('relaxed', track, SPEED)
  near(schedule.delay(), 9, 'strict → relaxed, at a stand')
  dwell(schedule, DWELL_ALLOWANCE - 5)
  schedule.depart(3)
  run(schedule, 2)
  near(schedule.arrive(3), 9, 'first arrival under relaxed')
})
