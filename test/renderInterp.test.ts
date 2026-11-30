import test from 'node:test'
import assert from 'node:assert/strict'
import { interpolateLoopProgress, shortestLoopDelta, stepAlpha } from '../src/game/renderInterp.ts'

// ————————————————————————————————————————————————————————————————
// Render interpolation of the fixed-step train.
//
// The bug these pin had no symptom a frame-time log could show: physics ran
// at exactly 1/60 s and the picture drew the latest step as-is, so whenever a
// frame owed 0 steps the world stood still and whenever it owed 2 it jumped
// double — at a certified 59.9 fps. The first half of this file is the ring
// maths (seam, snap, exactness at rest); the second replays Game.tick()'s
// accumulator against real display cadences and measures what the log never
// could: how far the picture moved in each frame.
// ————————————————————————————————————————————————————————————————

const FIXED_DT = 1 / 60
// Game.ts: MAX_FRAME_DT and MAX_CATCHUP_STEPS.
const MAX_FRAME_DT = 0.25
const MAX_CATCHUP_STEPS = 15
// Line speed (95 km/h × SPEED_SCALE 0.32) on a ring of a realistic length.
const LOOP_UNITS = 6000
const SPEED = (95 * 0.32) / LOOP_UNITS // loop fractions per second
const STEP = SPEED * FIXED_DT
// Same shape as Game's INTERP_SNAP_UNITS: four steps of top speed.
const SNAP = STEP * 4

const wrap = (t: number) => ((t % 1) + 1) % 1

test('shortestLoopDelta takes the short way round, signed', () => {
  assert.ok(Math.abs(shortestLoopDelta(0.2, 0.3) - 0.1) < 1e-12)
  assert.ok(Math.abs(shortestLoopDelta(0.3, 0.2) + 0.1) < 1e-12)
  // Across the seam, both directions.
  assert.ok(Math.abs(shortestLoopDelta(0.999, 0.001) - 0.002) < 1e-12)
  assert.ok(Math.abs(shortestLoopDelta(0.001, 0.999) + 0.002) < 1e-12)
  // Unwrapped inputs mean the same points.
  assert.ok(Math.abs(shortestLoopDelta(1.999, -0.999) - 0.002) < 1e-12)
  assert.equal(shortestLoopDelta(0.4, 0.4), 0)
  for (let i = 0; i < 200; i++) {
    const d = shortestLoopDelta((i * 0.6180339887) % 1, (i * 0.7548776662) % 1)
    assert.ok(d >= -0.5 && d < 0.5, `delta ${d} out of range`)
  }
})

test('stepAlpha is the leftover fraction of a step, fenced to 0..1', () => {
  assert.equal(stepAlpha(0, FIXED_DT), 0)
  assert.ok(Math.abs(stepAlpha(FIXED_DT / 4, FIXED_DT) - 0.25) < 1e-12)
  assert.equal(stepAlpha(-1, FIXED_DT), 0)
  assert.equal(stepAlpha(FIXED_DT, FIXED_DT), 1)
  assert.equal(stepAlpha(1, FIXED_DT), 1)
  // A broken step length must fall back to "draw the latest state".
  assert.equal(stepAlpha(0, 0), 1)
  assert.equal(stepAlpha(NaN, FIXED_DT), 1)
})

test('the two ends of the blend are the two physics states', () => {
  const prev = 0.25
  const curr = prev + STEP
  assert.ok(Math.abs(interpolateLoopProgress(prev, curr, 0, SNAP) - prev) < 1e-15)
  // At alpha 1 the answer is the physics value ITSELF, to the last bit: it is
  // what the start screen and the dev harness (step() by hand) get.
  assert.equal(interpolateLoopProgress(prev, curr, 1, SNAP), curr)
  assert.equal(interpolateLoopProgress(prev, 0.1, 1, SNAP), 0.1)
  const mid = interpolateLoopProgress(prev, curr, 0.5, SNAP)
  assert.ok(Math.abs(mid - (prev + STEP / 2)) < 1e-15)
  // Alpha outside 0..1 never extrapolates.
  assert.ok(Math.abs(interpolateLoopProgress(prev, curr, -3, SNAP) - prev) < 1e-15)
  assert.equal(interpolateLoopProgress(prev, curr, 7, SNAP), curr)
  assert.equal(interpolateLoopProgress(prev, curr, NaN, SNAP), curr)
})

test('a train at a stand is drawn exactly where physics put it, at any alpha', () => {
  // prev === curr is every frame of a station dwell. Any wobble here, even in
  // the last bit, is a cab that shimmers against the platform.
  for (let i = 0; i < 500; i++) {
    const p = (i * 0.6180339887) % 1
    const alpha = (i * 0.137) % 1
    assert.equal(interpolateLoopProgress(p, p, alpha, SNAP), p)
  }
})

test('across the seam the blend stays AT the seam', () => {
  const prev = 1 - STEP * 0.4
  const curr = wrap(prev + STEP) // just past 0
  assert.ok(curr < prev, 'the step must actually wrap')
  for (const alpha of [0, 0.1, 0.25, 0.4, 0.5, 0.75, 0.99]) {
    const p = interpolateLoopProgress(prev, curr, alpha, SNAP)
    assert.ok(p >= 0 && p < 1, `alpha ${alpha}: ${p} left [0,1)`)
    // A plain lerp between 0.9999… and 0.0000… walks BACKWARDS through the
    // whole ring: at alpha 0.5 it draws the train on the opposite side.
    const fromPrev = shortestLoopDelta(prev, p)
    assert.ok(fromPrev >= -1e-15 && fromPrev <= STEP + 1e-15, `alpha ${alpha}: drew ${p}, ${fromPrev} from prev`)
    assert.ok(Math.abs(fromPrev - STEP * alpha) < 1e-12, `alpha ${alpha}: not proportional`)
  }
})

test('a jump is drawn at its landing point, never blended across', () => {
  // The tester sheet, a probe leg, a console assigning progressFraction: the
  // previous state is somewhere else entirely.
  const jumps: [number, number][] = [
    [0.1, 0.4],
    [0.4, 0.1],
    [0.02, 0.97], // short way round crosses the seam
    [0.2, 0.7], // exactly opposite
    [0.3, 0.3 + SNAP * 1.01], // only just too far to be travel
  ]
  for (const [prev, curr] of jumps) {
    for (const alpha of [0, 0.3, 0.5, 0.9]) {
      assert.equal(interpolateLoopProgress(prev, curr, alpha, SNAP), curr, `${prev}→${curr} at ${alpha}`)
    }
  }
  // …while one real step, even at top speed, is still blended.
  const p = interpolateLoopProgress(0.3, 0.3 + STEP, 0.5, SNAP)
  assert.ok(Math.abs(p - (0.3 + STEP / 2)) < 1e-15)
  // A poisoned state snaps too rather than leaking NaN into the camera.
  assert.equal(interpolateLoopProgress(NaN, 0.6, 0.5, SNAP), 0.6)
})

test('unwrapped inputs come back folded onto [0, 1)', () => {
  assert.ok(Math.abs(interpolateLoopProgress(1.25, 1.25 + STEP, 0.5, SNAP) - (0.25 + STEP / 2)) < 1e-12)
  assert.ok(Math.abs(interpolateLoopProgress(-0.75, -0.75 + STEP, 1, SNAP) - (0.25 + STEP)) < 1e-12)
  const nearOne = interpolateLoopProgress(1 - 1e-18, 1 - 1e-18, 0.5, SNAP)
  assert.ok(nearOne >= 0 && nearOne < 1)
})

// ————————————————————————————————————————————————————————————————
// The accumulator, replayed.
//
// `replay` is Game.tick()'s loop with a constant-speed train: clamp the frame
// delta, add it to the accumulator, drain whole steps (recording the previous
// state on each, as Train.update does), then draw at stepAlpha. It returns,
// per frame, how many steps ran and how far the PICTURE moved.
// ————————————————————————————————————————————————————————————————

interface Frame {
  dt: number
  steps: number
  /** How far the drawn position advanced this frame (loop fractions, short way round). */
  moved: number
  /** How far the drawn position trails the latest physics state. */
  lag: number
}

function replay(timestampsMs: number[], start: number, draw: (prev: number, curr: number, alpha: number) => number): Frame[] {
  let acc = 0
  let prev = start
  let curr = start
  let lastDrawn = start
  const frames: Frame[] = []
  for (let k = 1; k < timestampsMs.length; k++) {
    const dt = Math.min((timestampsMs[k] - timestampsMs[k - 1]) / 1000, MAX_FRAME_DT)
    acc = Math.min(acc + dt, FIXED_DT * MAX_CATCHUP_STEPS)
    let steps = 0
    while (acc >= FIXED_DT) {
      prev = curr
      curr = wrap(curr + STEP)
      acc -= FIXED_DT
      steps++
    }
    const drawn = draw(prev, curr, stepAlpha(acc, FIXED_DT))
    frames.push({ dt, steps, moved: shortestLoopDelta(lastDrawn, drawn), lag: shortestLoopDelta(drawn, curr) })
    lastDrawn = drawn
  }
  return frames
}

const interpolated = (prev: number, curr: number, alpha: number) => interpolateLoopProgress(prev, curr, alpha, SNAP)
/** What the game did before: draw the latest physics state, whatever the frame owed. */
const latestState = (_prev: number, curr: number) => curr

/** rAF timestamps for a display of `hz`, as the page's clock reports them. */
function cadence(hz: number, seconds: number, clockMs: number, jitterMs = 0): number[] {
  const period = 1000 / hz
  const out: number[] = []
  // Deterministic jitter (LCG) — a test that rolls dice proves nothing twice.
  let seed = 0x2f6e2b1
  for (let k = 0; k * period < seconds * 1000; k++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const t = k * period + (seed / 0xffffffff - 0.5) * 2 * jitterMs
    out.push(clockMs > 0 ? Math.floor(t / clockMs) * clockMs : t)
  }
  return out
}

// The period of the certified 0.2.3 lap (419.7 s / 25,149 frames) on WebKit's
// 1 ms clock; Android's two high-refresh modes; and a 60 Hz panel with the
// jitter that lap's p95 implies.
const CADENCES: { name: string; ts: number[] }[] = [
  { name: '59.92 Hz, 1 ms clock', ts: cadence(1000 / 16.688, 60, 1) },
  { name: '90 Hz', ts: cadence(90, 20, 0) },
  { name: '120 Hz', ts: cadence(120, 20, 0) },
  { name: '60 Hz ± 1.5 ms', ts: cadence(60, 30, 0, 1.5) },
]
// Start a second short of the seam so every replay drives across it.
const START = 1 - SPEED * 1.0
// Until the first step has run there is nothing to blend between.
const WARMUP_FRAMES = 4

test('the replay owes what the audit counted: 1,1,0 at 90 Hz, every other frame at 120 Hz, bursts at 59.92', () => {
  // Counted, not just "some": if `replay` ever drifts from Game.tick()'s
  // accumulator, or a cadence stops being the one that was audited, the
  // evenness tests below would go on passing against the wrong scenario.
  const share = (name: string, steps: number) => {
    const frames = replay(CADENCES.find((c) => c.name === name)!.ts, START, latestState).slice(WARMUP_FRAMES)
    return frames.filter((f) => f.steps === steps).length / frames.length
  }
  // 90 Hz: three frames per two steps — a third of what is rendered is a repeat.
  assert.ok(Math.abs(share('90 Hz', 0) - 1 / 3) < 0.005, `90 Hz zero-step share ${share('90 Hz', 0)}`)
  assert.equal(share('90 Hz', 2), 0)
  // 120 Hz: half the frames are paid for and show nothing new.
  assert.ok(Math.abs(share('120 Hz', 0) - 1 / 2) < 0.005, `120 Hz zero-step share ${share('120 Hz', 0)}`)
  assert.equal(share('120 Hz', 2), 0)
  // The certified iPhone lap: rare, but both kinds, and in step with each
  // other — every frozen frame is paid back by a double one.
  const frozen = share('59.92 Hz, 1 ms clock', 0)
  const doubled = share('59.92 Hz, 1 ms clock', 2)
  assert.ok(frozen > 0.002 && frozen < 0.05, `59.92 Hz zero-step share ${frozen}`)
  assert.ok(doubled > 0.002 && doubled < 0.05, `59.92 Hz two-step share ${doubled}`)
  assert.ok(Math.abs(frozen - doubled) < 0.005, `59.92 Hz: ${frozen} frozen against ${doubled} doubled`)
})

for (const { name, ts } of CADENCES) {
  test(`${name}: the cadence really does owe 0 and 2 steps to some frames`, () => {
    // Guards the tests below against passing on a scenario that never
    // exercises the problem. With the latest state drawn as-is, these are
    // frames where the world stands still or jumps double.
    const raw = replay(ts, START, latestState).slice(WARMUP_FRAMES)
    const frozen = raw.filter((f) => f.steps === 0)
    assert.ok(frozen.length > 0, 'no frame owed zero steps')
    for (const f of frozen) assert.equal(f.moved, 0)
    const worst = Math.max(...raw.map((f) => Math.abs(f.moved - SPEED * f.dt)))
    assert.ok(worst > STEP * 0.3, `drawing the latest state should be visibly uneven here (worst ${worst})`)
  })

  test(`${name}: every frame moves the picture by exactly speed × frame time`, () => {
    const frames = replay(ts, START, interpolated).slice(WARMUP_FRAMES)
    assert.ok(frames.some((f) => f.steps !== 1), 'scenario must include uneven frames')
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i]
      assert.ok(f.moved > 0, `frame ${i} did not move (${f.steps} steps)`)
      assert.ok(
        Math.abs(f.moved - SPEED * f.dt) < 1e-9,
        `frame ${i}: moved ${f.moved}, frame time says ${SPEED * f.dt} (${f.steps} steps)`,
      )
    }
  })

  test(`${name}: the picture never runs ahead of physics, nor more than a step behind`, () => {
    for (const f of replay(ts, START, interpolated).slice(WARMUP_FRAMES)) {
      assert.ok(f.lag > -1e-12 && f.lag <= STEP + 1e-12, `lag ${f.lag}`)
    }
  })
}

test('a teleport mid-run snaps on the frame it happens and blends again from the next step', () => {
  // The probe teleports from inside the frame, after physics has run: prev is
  // still the old place, the accumulator still holds a fraction of a step.
  let prev = 0.3
  let curr = 0.3 + STEP
  const alpha = 0.4
  assert.ok(Math.abs(interpolateLoopProgress(prev, curr, alpha, SNAP) - (0.3 + STEP * 0.4)) < 1e-15)
  curr = 0.82 // jumped; nobody told the interpolation
  assert.equal(interpolateLoopProgress(prev, curr, alpha, SNAP), 0.82)
  // Next physics step: prev becomes the landing point, and blending resumes
  // from THERE.
  prev = curr
  curr = curr + STEP
  const p = interpolateLoopProgress(prev, curr, alpha, SNAP)
  assert.ok(Math.abs(p - (0.82 + STEP * 0.4)) < 1e-15)
})

test('a long stall catches up without the picture leaving the last step', () => {
  // One 400 ms frame in the middle of a smooth run: MAX_FRAME_DT clamps it to
  // fifteen steps, and the frame after must still be drawn inside the latest
  // step rather than somewhere along the fifteen.
  const ts = cadence(60, 2, 0)
  for (let k = 60; k < ts.length; k++) ts[k] += 400
  const frames = replay(ts, 0.5, interpolated)
  const stall = frames[59]
  assert.equal(stall.steps, MAX_CATCHUP_STEPS)
  for (const f of frames.slice(WARMUP_FRAMES)) assert.ok(f.lag > -1e-12 && f.lag <= STEP + 1e-12, `lag ${f.lag}`)
})
