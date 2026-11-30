import test from 'node:test'
import assert from 'node:assert/strict'
import { ToastStack } from '../src/ui/toastStack.ts'

// ————————————————————————————————————————————————————————————————
// The toast was one slot. Stopping raises two messages in the same call — the
// stop's accuracy, then its punctuality — and the second replaced the first
// before the browser painted, so «¡Parada perfecta! +100» was never seen at
// any stop. The first two tests fail against a single slot.
// ————————————————————————————————————————————————————————————————

const texts = (s: ToastStack) => s.lines.map((l) => l.text)

test('a stop verdict survives the punctuality verdict raised right behind it', () => {
  const stack = new ToastStack()
  stack.push('Nishiki — ¡Parada perfecta! 🎯  +100', 'perfect', 1000)
  stack.push('En horario ⏱', 'perfect', 1000)
  assert.deepEqual(texts(stack), ['Nishiki — ¡Parada perfecta! 🎯  +100', 'En horario ⏱'])
})

test('the transfer summary survives the departure bonus', () => {
  const stack = new ToastStack()
  stack.push('Nara  ↓12 ↑30', 'good', 0)
  stack.push('¡Salida puntual!  +30', 'good', 0)
  assert.deepEqual(texts(stack), ['Nara  ↓12 ↑30', '¡Salida puntual!  +30'])
})

test('nothing waits its turn: a later message shows at once, under the others', () => {
  // The door bonus arrives about a second after the stop. A queue would hold
  // it back until the two verdicts had finished.
  const stack = new ToastStack()
  stack.push('stop', 'good', 0)
  stack.push('punctuality', 'ok', 0)
  stack.push('doors', 'good', 900)
  assert.deepEqual(texts(stack), ['stop', 'punctuality', 'doors'])
})

test('lines that share the screen leave one after another, oldest first', () => {
  const stack = new ToastStack(3, 3200, 600)
  stack.push('first', 'good', 0)
  stack.push('second', 'good', 0)
  assert.equal(stack.nextExpiry(), 3200)
  stack.prune(3199)
  assert.deepEqual(texts(stack), ['first', 'second'])
  stack.prune(3200)
  assert.deepEqual(texts(stack), ['second'], 'the first is gone, the second has its extra beat')
  assert.equal(stack.nextExpiry(), 3800)
  stack.prune(3800)
  assert.deepEqual(texts(stack), [])
  assert.equal(stack.nextExpiry(), null)
})

test('a message raised alone gets the plain lifetime', () => {
  const stack = new ToastStack(3, 3200, 600)
  stack.push('old', 'ok', 0)
  // Long after the first has gone.
  stack.push('new', 'ok', 10000)
  assert.deepEqual(texts(stack), ['new'])
  assert.equal(stack.nextExpiry(), 13200)
})

test('a fourth message pushes out the oldest, never the newest', () => {
  const stack = new ToastStack(3)
  for (const t of ['a', 'b', 'c', 'd']) stack.push(t, 'ok', 0)
  assert.deepEqual(texts(stack), ['b', 'c', 'd'])
})

test('repeating a message keeps it up longer instead of stacking a copy', () => {
  const stack = new ToastStack(3, 3200, 600)
  stack.push('Copia el texto seleccionado a mano', 'ok', 0)
  stack.push('Copia el texto seleccionado a mano', 'ok', 2000)
  assert.equal(stack.lines.length, 1)
  assert.equal(stack.nextExpiry(), 5200)
})

test('each line keeps a stable id for the DOM to hold on to', () => {
  const stack = new ToastStack()
  stack.push('a', 'ok', 0)
  const idA = stack.lines[0].id
  stack.push('b', 'ok', 100)
  assert.equal(stack.lines[0].id, idA)
  assert.notEqual(stack.lines[1].id, idA)
})
