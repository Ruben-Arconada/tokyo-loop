import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GLASS_FROST_STEPS,
  GLASS_REPAINT_INTERVAL,
  GlassRepaintGate,
  glassKeyFrost,
  glassKeyNight,
  glassStateKey,
} from '../src/game/glassRepaint.ts'

// ————————————————————————————————————————————————————————————————
// The cab's windscreen pane is one 1024×400 canvas texture, and a repaint is a
// full-canvas draw plus a 1.56 MiB upload. Before this gate it repainted on
// every 1/100 of frost and every 1/20 of night:
//
//   · 20 times per dusk in spring, summer and autumn, for identical pixels;
//   · 28 times in the first second of a blizzard frost ramp — at the tunnel
//     portal, twice per passage.
//
// Each test below drives the gate the way Game drives the cab (60 fps, the
// same exponential easing) and fails against that behaviour.
// ————————————————————————————————————————————————————————————————

const DT = 1 / 60

// Absolute on purpose. The spacing assertions below are written against the
// module's own constants, so they would still pass if someone "tuned" the
// interval to 0 and the steps back to 100 — which is the bug. These two do not
// move with the calibration: measured, the gate gives 5 a second and 19–27 a
// transition, against 28 and 85 before.
const MAX_REPAINTS_PER_SECOND = 8
const MAX_REPAINTS_PER_TRANSITION = 40

/** Game's own frost easing (Game.ts, the windshield block). */
const ease = (frost: number, goal: number) => frost + (goal - frost) * Math.min(1, DT * 0.4)

/** Runs the gate for `seconds`, drawing the pane every frame, and returns when it repainted. */
function drive(
  gate: GlassRepaintGate,
  seconds: number,
  state: (t: number, frost: number) => { goal: number; night: number },
  startFrost = 0,
) {
  const repaints: number[] = []
  let frost = startFrost
  let lastKey = -1
  let night = 0
  const frames = Math.round(seconds / DT)
  for (let f = 0; f < frames; f++) {
    const t = f * DT
    const s = state(t, frost)
    night = s.night
    frost = ease(frost, s.goal)
    gate.advance(DT, frost, night)
    if (gate.due) {
      lastKey = gate.take()
      repaints.push(t)
    }
  }
  return { repaints, frost, night, lastKey }
}

test('a dusk with no frost on the pane repaints nothing', () => {
  // Night only ever tints the frost. Three seasons out of four there is none,
  // and the 13.6 s of twilight used to repaint and re-upload 20 times.
  const gate = new GlassRepaintGate()
  const { repaints } = drive(gate, 13.6, (t) => ({ goal: 0, night: Math.min(1, t / 13.6) }))
  assert.equal(repaints.length, 0)
  for (let n = 0; n <= 1; n += 0.05) assert.equal(glassStateKey(0, n), 0)
})

test('a frost that is under the painter\'s own floor is no frost at all', () => {
  // paintGlassDressing draws frost only above 0.01; a key that told 0.004
  // apart from 0 would buy a repaint of the same picture.
  assert.equal(glassStateKey(0.004, 1), 0)
  assert.equal(glassStateKey(0.01, 0.5), 0)
  assert.notEqual(glassStateKey(0.03, 0.5), 0)
})

test('the blizzard at the tunnel portal: never two repaints closer than the interval', () => {
  // Frost resting at 0.85, then the goal collapses as the cab goes under
  // (tunnelF 0 → 1 in about 1.5 s). The old cadence peaked at 34 a second.
  const gate = new GlassRepaintGate()
  const { repaints, lastKey, frost } = drive(
    gate,
    30,
    (t) => ({ goal: 0.85 * (1 - Math.min(1, t / 1.5)), night: 1 }),
    0.85,
  )
  assert.ok(repaints.length > 2, 'the thaw is drawn in steps, not skipped')
  for (let i = 1; i < repaints.length; i++) {
    assert.ok(
      repaints[i] - repaints[i - 1] >= GLASS_REPAINT_INTERVAL - 1e-6,
      `repaints ${i - 1} and ${i} are ${(repaints[i] - repaints[i - 1]).toFixed(3)} s apart`,
    )
  }
  // And the whole transition costs no more than one repaint per frost step it
  // crosses — it used to be 85.
  assert.ok(repaints.length <= GLASS_FROST_STEPS * 0.85 + 1, `${repaints.length} repaints`)
  assert.ok(repaints.length <= MAX_REPAINTS_PER_TRANSITION, `${repaints.length} repaints`)
  // It must not stop short either: the pane ends on the picture it should show.
  assert.equal(lastKey, glassStateKey(frost, 1))
  assert.equal(lastKey, 0)
})

test('winter arriving: the steepest second is bounded, not just the average', () => {
  const gate = new GlassRepaintGate()
  const { repaints } = drive(gate, 20, () => ({ goal: 0.85, night: 0 }))
  const perSecondCap = Math.min(MAX_REPAINTS_PER_SECOND, Math.floor(1 / GLASS_REPAINT_INTERVAL) + 1)
  for (const start of repaints) {
    const inWindow = repaints.filter((t) => t >= start && t < start + 1).length
    assert.ok(inWindow <= perSecondCap, `${inWindow} repaints in the second from ${start.toFixed(2)}`)
  }
  assert.ok(repaints.length <= MAX_REPAINTS_PER_TRANSITION, `${repaints.length} repaints`)
})

test('the pane at rest is the certified picture: 0.5 and 0.85 land exactly on a step', () => {
  // Game rests the frost at 0.5 (winter) and 0.85 (blizzard). A resting value
  // halfway between two steps is painted one step off, on whichever side the
  // last float rounding leaves it — which is what 50 steps did to 0.85.
  for (const rest of [0.5, 0.85]) {
    assert.equal(glassKeyFrost(glassStateKey(rest, 0)), rest)
    // Approached from below, as the easing does, it is the same picture.
    assert.equal(glassStateKey(rest - 1e-6, 1), glassStateKey(rest, 1))
  }
  assert.equal(glassKeyNight(glassStateKey(0.5, 1)), 1)
  assert.equal(glassKeyNight(glassStateKey(0.5, 0)), 0)
})

test('a settled pane stops asking', () => {
  const gate = new GlassRepaintGate()
  const { lastKey } = drive(gate, 40, () => ({ goal: 0.5, night: 0 }))
  assert.equal(glassKeyFrost(lastKey), 0.5)
  // Ten more seconds at rest, drawn every frame: not one repaint.
  const { repaints } = drive(gate, 10, () => ({ goal: 0.5, night: 0 }), 0.5)
  assert.equal(repaints.length, 0)
})

test('a hidden cab paints nothing, and is current on the first frame it is drawn again', () => {
  // Outside views: the gate is advanced every frame but the pane is never
  // drawn, so nobody asks `due` and nothing is painted. Frost builds meanwhile.
  const gate = new GlassRepaintGate()
  let frost = 0
  for (let f = 0; f < 60 * 20; f++) {
    frost = ease(frost, 0.5)
    gate.advance(DT, frost, 0)
  }
  // Back in the cab: the very first draw repaints, with today's frost — not
  // the first step of a ramp that happened while nobody was looking.
  assert.equal(gate.due, true)
  assert.equal(gate.take(), glassStateKey(frost, 0))
  assert.equal(gate.due, false)
})
