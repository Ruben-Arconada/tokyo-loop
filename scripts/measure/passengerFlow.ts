// How full the train and the platforms get over several laps, for a list of
// arrival rates — a MEASURE, not a test (AGENTS.md, Personajes 12): it prints
// a table and exits 0.
//
//   node --experimental-strip-types scripts/measure/passengerFlow.ts [rate ...]
//   (no arguments: the published rate and the ladder 0.2 0.1 0.06 0.04 0.03 0.02 0.012)
//
// Why it exists (round 16, 2026-12-12): PEAK_ARRIVALS in PassengerFlow.ts was
// tuned on «about 45 s between stops», but every platform gathers people for a
// whole LAP between two visits (~27 min by the timetable). With the published
// 0.42 the train is 320/320 at every stop from the second lap on and 26 of the
// 30 platforms sit at the 420 cap, small hours included. What the rate should
// be is a balance call (Rubén's); this prints what each candidate does.
//
// The driver is the BEST case: the booked run of Schedule plus its 12 s dwell,
// every station served, doors held until everyone who fits is aboard. The
// clock runs at 1× (a day in 8 real minutes, as Game runs it). The first lap
// is warm-up and is not counted. PassengerFlow's constructor rolls its opening
// crowd with Math.random: seeded here so two runs print the same table.
//
// The rate is a module constant, so the run patches a COPY of PassengerFlow.ts
// in the temp folder and loads that — nothing in src/ is touched.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const src = (p: string) => fileURLToPath(new URL(`../../src/${p}`, import.meta.url))
const { Schedule, DWELL_ALLOWANCE } = await import(pathToFileURL(src('game/Schedule.ts')).href)
const { Track } = await import(pathToFileURL(src('game/Track.ts')).href)
const { STATIONS } = await import(pathToFileURL(src('data/stations.ts')).href)
const { MAX_SPEED_KMH, SPEED_SCALE } = await import(pathToFileURL(src('game/Train.ts')).href)

const LAPS = 6
const REAL_SECONDS_PER_DAY = 480
const N = STATIONS.length
const flowSource = readFileSync(src('game/PassengerFlow.ts'), 'utf8')
const published = Number(/const PEAK_ARRIVALS = ([0-9.]+)/.exec(flowSource)?.[1])
if (!Number.isFinite(published)) throw new Error('PEAK_ARRIVALS not found in PassengerFlow.ts: the measure needs updating')

const rates = process.argv.slice(2).map(Number).filter((r) => r > 0)
if (!rates.length) rates.push(published, 0.2, 0.1, 0.06, 0.04, 0.03, 0.02, 0.012)

const dir = mkdtempSync(join(tmpdir(), 'japan-loop-flow-'))
const track = new Track()
const sched = new Schedule(track, MAX_SPEED_KMH * SPEED_SCALE) as unknown as { runTarget: number[] }
let lapSeconds = 0
for (let k = 0; k < N; k++) lapSeconds += sched.runTarget[k] + DWELL_ALLOWANCE

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN)
const quantile = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))]
const pct = (x: number) => `${(x * 100).toFixed(0)} %`

console.log(`lap by the timetable: ${lapSeconds.toFixed(0)} s (${(lapSeconds / REAL_SECONDS_PER_DAY).toFixed(1)} game days) · ${LAPS} laps, the first not counted · capacity 320, platform cap 420`)
console.log('| rate | stops with a full train | aboard after the stop (p10 / median / p90) | boarded per stop | stops leaving someone behind (mean left) | platforms at the cap at the end | queue figures on arrival, of 18: quiet / mid / urban / big hub | waiting at a quiet platform in the small hours |')
console.log('|---|---|---|---|---|---|---|---|')

try {
  for (const [n, rate] of rates.entries()) {
    const file = join(dir, `PassengerFlow-${n}.ts`)
    writeFileSync(
      file,
      flowSource
        .replace("from '../data/stations.ts'", `from ${JSON.stringify(pathToFileURL(src('data/stations.ts')).href)}`)
        .replace(/const PEAK_ARRIVALS = [0-9.]+/, `const PEAK_ARRIVALS = ${rate}`),
    )
    const { PassengerFlow, TRAIN_CAPACITY } = await import(pathToFileURL(file).href)

    // The opening crowd is a roll; the same one for every rate.
    let seed = 12345
    const random = Math.random
    Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0), seed / 4294967296)
    const flow = new PassengerFlow(7.5)
    Math.random = random

    let hour = 7.5
    const advance = (sec: number) => {
      for (let t = 0; t < sec; t += 0.1) {
        flow.update(0.1, hour)
        hour = (hour + (0.1 * 24) / REAL_SECONDS_PER_DAY) % 24
      }
    }
    const aboard: number[] = []
    const boarded: number[] = []
    const left: number[] = []
    const nightQuiet: number[] = []
    const figures: Record<string, number[]> = { quiet: [], mid: [], urban: [], hub: [] }
    let s = 1
    for (let stop = 0; stop < N * LAPS; stop++, s = (s + 1) % N) {
      advance(sched.runTarget[(s - 1 + N) % N])
      const waiting = flow.waiting[s]
      const plan = flow.planStop(s)
      flow.alight(s, plan.toAlight)
      const moved = flow.board(s, plan.toBoard)
      if (stop >= N) {
        const station = STATIONS[s]
        aboard.push(flow.onboard)
        boarded.push(moved)
        left.push(Math.max(0, Math.floor(waiting) - moved))
        // What the platform shows: about eight people a figure, eighteen at most (Passengers.setWaitingCounts).
        const shown = Math.min(18, Math.round(waiting / 8))
        const big = station.landmark && station.theme.tier === 'urban'
        figures[big ? 'hub' : station.theme.tier === 'urban' ? 'urban' : station.theme.tier === 'mid' ? 'mid' : 'quiet'].push(shown)
        if (hour < 5 && !station.landmark && station.theme.tier !== 'urban') nightQuiet.push(waiting)
      }
      advance(DWELL_ALLOWANCE)
    }
    let capped = 0
    for (let i = 0; i < N; i++) if (flow.waiting[i] >= 419) capped++
    const strandedStops = left.filter((x) => x > 0).length / left.length
    console.log(
      `| ${rate}${rate === published ? ' (published)' : ''} | ${pct(aboard.filter((x) => x >= TRAIN_CAPACITY).length / aboard.length)} | ${quantile(aboard, 0.1)} / ${quantile(aboard, 0.5)} / ${quantile(aboard, 0.9)} | ${mean(boarded).toFixed(0)} | ${pct(strandedStops)} (${mean(left).toFixed(0)}) | ${capped}/${N} | ${mean(figures.quiet).toFixed(1)} / ${mean(figures.mid).toFixed(1)} / ${mean(figures.urban).toFixed(1)} / ${mean(figures.hub).toFixed(1)} | ${mean(nightQuiet).toFixed(0)} (n ${nightQuiet.length}) |`,
    )
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
