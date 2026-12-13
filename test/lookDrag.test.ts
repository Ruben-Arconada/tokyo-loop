import test from 'node:test'
import assert from 'node:assert/strict'
import { LookDrag, ViewDoubleTap } from '../src/ui/lookDrag.ts'

test('doble toque para volver a la vía solo si los dos toques son próximos y consecutivos', () => {
  const taps = new ViewDoubleTap()
  assert.equal(taps.tap(90, 300, 30), false)
  assert.equal(taps.tap(100, 310, 260), true)
  assert.equal(taps.tap(100, 310, 350), false)
  assert.equal(taps.tap(104, 310, 690), false)
  assert.equal(taps.tap(140, 310, 800), false)
  taps.reset()
  assert.equal(taps.tap(140, 310, 930), false)
})

test('only a short stationary viewport tap may operate the desk', () => {
  const drag = new LookDrag()
  drag.begin(1, 200, 320)
  drag.move(2, 0, 0)
  assert.equal(drag.isTap(2, 200, 320), false)
  assert.equal(drag.isTap(1, 202, 321), true)
  drag.move(1, 250, 320)
  drag.move(1, 200, 320)
  assert.equal(drag.isTap(1, 200, 320), false)
  drag.end(1)
  drag.begin(3, 200, 320)
  assert.equal(drag.isTap(3, 212, 330), false)
  assert.equal(drag.isTap(3, 200, 320), true)
  drag.end(3)
  assert.equal(drag.isTap(3, 200, 320), false)
})

// ————————————————————————————————————————————————————————————————
// The look-drag kept one "last position" and no idea whose it was. Every
// pointer bubbles through its listeners, so with one thumb looking around, a
// second thumb on the lever was read as the first one jumping across the
// screen, and lifting either ended the drag. Pointer ids 1 and 2 below are
// those two thumbs. The first two tests fail against the id-less version.
// ————————————————————————————————————————————————————————————————

test("another finger's movement is not the looking finger's", () => {
  const drag = new LookDrag()
  assert.equal(drag.begin(1, 100, 300), true)
  // The lever thumb, 250px to the right, moves. It used to yield dx = +250.
  assert.equal(drag.move(2, 350, 420), false)
  // The looking thumb then moves 4px; the delta is ITS 4px, not a jump back.
  assert.equal(drag.move(1, 104, 301), true)
  assert.equal(drag.dx, 4)
  assert.equal(drag.dy, 1)
})

test("lifting another finger does not end the look", () => {
  const drag = new LookDrag()
  drag.begin(1, 100, 300)
  // Letting go of the lever, or tapping the door button.
  assert.equal(drag.end(2), false)
  assert.equal(drag.active, true)
  assert.equal(drag.move(1, 110, 300), true)
  assert.equal(drag.dx, 10)
})

test('a second press on the viewport does not steal the drag', () => {
  const drag = new LookDrag()
  drag.begin(1, 100, 300)
  assert.equal(drag.begin(2, 500, 300), false)
  assert.equal(drag.move(2, 520, 300), false)
  assert.equal(drag.move(1, 101, 300), true)
  assert.equal(drag.dx, 1)
})

test('the owner releasing ends it, and the next press starts clean', () => {
  const drag = new LookDrag()
  drag.begin(1, 100, 300)
  drag.move(1, 160, 340)
  assert.equal(drag.end(1), true)
  assert.equal(drag.active, false)
  // Movement with no button down (a mouse hovering) is not a look.
  assert.equal(drag.move(1, 400, 400), false)
  // A fresh press measures from where IT lands — no leftover from the last drag.
  assert.equal(drag.begin(3, 700, 100), true)
  assert.equal(drag.move(3, 702, 99), true)
  assert.equal(drag.dx, 2)
  assert.equal(drag.dy, -1)
})
