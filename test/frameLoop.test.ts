import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameClock, FrameLoop } from '../src/boot/frameLoop.ts'

test('el reloj entrega el intervalo real en segundos, incluso con origen cero o fotogramas repetidos', () => {
  const clock = new FrameClock()
  assert.equal(clock.getDelta(0), 0)
  assert.equal(clock.getDelta(16.125), 16.125 / 1000)
  assert.equal(clock.getDelta(16.125), 0)
  assert.equal(clock.getDelta(4016.125), 4)
})

test('descartar la pausa o iniciar otra partida deja solo el tiempo del siguiente fotograma', () => {
  const clock = new FrameClock()
  clock.start(100)
  assert.equal(clock.getDelta(116), 0.016)
  clock.getDelta(60000)
  assert.equal(clock.getDelta(60008), 0.008)
  clock.start(90000)
  assert.equal(clock.getDelta(90012.5), 0.0125)
})

// ————————————————————————————————————————————————————————————————
// The zombie rAF. Driven against three's REAL WebGLAnimation — the bug is a
// property of its exact order of operations (callback first, re-request
// after, unconditionally), so a hand-written stand-in would only prove that
// the fix matches our idea of three. If an upgrade moves or rewrites that
// file this suite fails loudly, which is the right moment to re-read it.
//
// The wiring below is WebGLRenderer.setAnimationLoop, verbatim in shape:
// keep the callback, and start or stop the animation on null.
// ————————————————————————————————————————————————————————————————

// A variable specifier on purpose: three ships no type declarations for its
// internals, and this keeps the typecheck out of a file it cannot describe.
const WEBGL_ANIMATION = 'three/src/renderers/webgl/WebGLAnimation.js'
const { WebGLAnimation } = await import(WEBGL_ANIMATION)

function rig() {
  // A fake requestAnimationFrame: requests queue up, pump() delivers one vsync.
  let nextId = 1
  const queue = new Map<number, (time: number) => void>()
  const context = {
    requestAnimationFrame: (cb: (time: number) => void) => {
      const id = nextId++
      queue.set(id, cb)
      return id
    },
    cancelAnimationFrame: (id: number) => void queue.delete(id),
  }
  let userCallback: (() => void) | null = null
  const animation = new WebGLAnimation()
  animation.setAnimationLoop(() => {
    if (userCallback) userCallback()
  })
  animation.setContext(context)
  const host = {
    setAnimationLoop(callback: (() => void) | null) {
      userCallback = callback
      if (callback === null) animation.stop()
      else animation.start()
    },
  }
  /** One vsync: every pending request fires once, then microtasks drain — as in a browser. */
  const pump = async (frames = 1) => {
    let delivered = 0
    for (let i = 0; i < frames; i++) {
      const due = [...queue.entries()]
      queue.clear()
      for (const [, cb] of due) {
        delivered++
        cb(0)
      }
      await Promise.resolve()
    }
    return delivered
  }
  return { host, pump, pending: () => queue.size }
}

test('the bug, as three behaves on its own: stopping from inside the callback leaves a chain alive and resuming doubles it', async () => {
  // Not a test of our code — the premise the fix stands on. If three ever
  // changes this, FrameLoop can go.
  const { host, pump } = rig()
  let ticks = 0
  let stopNow = false
  const tick = () => {
    ticks++
    if (stopNow) host.setAnimationLoop(null)
  }
  host.setAnimationLoop(tick)
  await pump(3)
  stopNow = true
  await pump(1)
  // "Paused": yet rAF callbacks are still being delivered, one per frame.
  assert.equal(await pump(10), 10)
  stopNow = false
  ticks = 0
  host.setAnimationLoop(tick)
  await pump(10)
  assert.equal(ticks, 20)
})

test('stopped from inside a frame: no zombie requests while paused', async () => {
  const { host, pump, pending } = rig()
  let frames = 0
  let stops = 0
  let stopNow = false
  const loop: FrameLoop = new FrameLoop(
    host,
    () => {
      frames++
      if (stopNow) loop.stop()
    },
    () => stops++,
  )
  loop.start()
  await pump(3)
  assert.equal(frames, 3)
  stopNow = true
  await pump(1)
  assert.equal(frames, 4)
  // The frame that asked to stop has ended; the request three made after it
  // has been cancelled, and the pause repaint has happened exactly once.
  assert.equal(pending(), 0)
  assert.equal(stops, 1)
  assert.equal(await pump(10), 0)
  assert.equal(frames, 4)
})

test('…and resuming runs ONE frame per vsync, across repeated pauses', async () => {
  const { host, pump } = rig()
  let frames = 0
  let stopNow = false
  const loop: FrameLoop = new FrameLoop(
    host,
    () => {
      frames++
      if (stopNow) loop.stop()
    },
    () => {},
  )
  loop.start()
  await pump(2)
  // Pause from inside (the probe finishing), resume, pause from outside (the
  // menu button), resume again: the rate must never exceed one per vsync.
  stopNow = true
  await pump(1)
  stopNow = false
  frames = 0
  loop.start()
  await pump(10)
  assert.equal(frames, 10)
  loop.stop()
  assert.equal(await pump(5), 0)
  frames = 0
  loop.start()
  await pump(10)
  assert.equal(frames, 10)
})

test('stopped from outside a frame: immediate, and the repaint is synchronous', async () => {
  const { host, pump, pending } = rig()
  let stops = 0
  const loop = new FrameLoop(host, () => {}, () => stops++)
  loop.start()
  await pump(2)
  loop.stop()
  // No microtask needed: the pause menu's backdrop is painted in the same
  // task as the click that opened it.
  assert.equal(stops, 1)
  assert.equal(pending(), 0)
  assert.equal(await pump(5), 0)
})

test('stopped and restarted within the same frame: the chain is left alone', async () => {
  const { host, pump } = rig()
  let frames = 0
  let stops = 0
  let bounce = false
  const loop: FrameLoop = new FrameLoop(
    host,
    () => {
      frames++
      if (bounce) {
        loop.stop()
        loop.start()
      }
    },
    () => stops++,
  )
  loop.start()
  bounce = true
  await pump(1)
  bounce = false
  frames = 0
  await pump(10)
  assert.equal(frames, 10)
  assert.equal(stops, 0)
})

test('a frame that throws: the exception propagates, and a stop from its handler still ends the loop cleanly', async () => {
  const { host, pump, pending } = rig()
  let frames = 0
  let explode = false
  const loop: FrameLoop = new FrameLoop(
    host,
    () => {
      frames++
      if (!explode) return
      // What Game.tick does: stop, report, and (in development) rethrow.
      loop.stop()
      throw new Error('frame failed')
    },
    () => {},
  )
  loop.start()
  await pump(1)
  explode = true
  await assert.rejects(pump(1), /frame failed/)
  await Promise.resolve()
  explode = false
  assert.equal(pending(), 0)
  assert.equal(await pump(5), 0)
  // three is left stopped, not stuck believing it is animating: a restart works.
  frames = 0
  loop.start()
  await pump(4)
  assert.equal(frames, 4)
})
