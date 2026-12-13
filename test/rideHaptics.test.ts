import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { controlHaptic, railHaptic, stopRideHaptics } from '../src/game/rideHaptics.ts'
import { setRideHaptics } from '../src/game/rideSettings.ts'

function phone(t: TestContext) {
  const calls: VibratePattern[] = []
  const page = { hidden: false, now: 0 }
  const device: { vibrate?: (pattern: VibratePattern) => boolean } = {
    vibrate(pattern) { calls.push(pattern); return true },
  }
  t.mock.method(performance, 'now', () => page.now)
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: device })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: page })
  setRideHaptics(true)
  t.after(() => {
    stopRideHaptics()
    Reflect.deleteProperty(globalThis, 'document')
    if (old) Object.defineProperty(globalThis, 'navigator', old)
    else Reflect.deleteProperty(globalThis, 'navigator')
  })
  return { calls, page, device }
}

test('cada eje se siente al cruzar la junta, sin acumular golpes tras un fotograma lento', (t) => {
  const { calls, page } = phone(t)
  railHaptic(0, 1)
  railHaptic(1, 0)
  railHaptic(0.1, 0.6)
  for (const ms of [0, 10, 65, 120, 200, 600]) {
    page.now = ms
    railHaptic(1, 1)
  }
  assert.deepEqual(calls, [4, 7, 7])
})

test('mandos con prioridad sobre la vía, pausa cancela el doble pulso y no deja cola', (t) => {
  const { calls, page } = phone(t)
  railHaptic(1, 1)
  controlHaptic('notch')
  page.now = 65
  railHaptic(1, 1)
  controlHaptic('doors')
  controlHaptic('emergency')
  page.hidden = true
  stopRideHaptics()
  stopRideHaptics()
  page.hidden = false
  railHaptic(1, 1)
  assert.deepEqual(calls, [7, 8, 12, [18, 32, 18], 0, 7])
})

test('sin vibración al desactivarla o con la página oculta. Fallos de la API no interrumpen la marcha', (t) => {
  const { calls, page, device } = phone(t)
  const drive = () => { railHaptic(1, 1); controlHaptic('notch') }
  setRideHaptics(false)
  drive()
  setRideHaptics(true)
  page.hidden = true
  drive()
  page.hidden = false
  const vibrate = device.vibrate
  delete device.vibrate
  drive()
  device.vibrate = () => false
  drive()
  device.vibrate = () => { throw new Error('denied') }
  drive()
  device.vibrate = vibrate
  drive()
  assert.deepEqual(calls, [7, 8])
})

test('el puente local de iPhone recibe la intensidad y el tipo de golpe sin duplicar la vibración web', t => {
  const { calls, page } = phone(t)
  const messages: { kind: string; intensity: number }[] = []
  const bridge = { postMessage: (m: typeof messages[number]) => messages.push(m) }
  Object.defineProperty(globalThis, 'webkit', {configurable: true, value: { messageHandlers: { japanLoopHaptics: bridge } }})
  t.after(() => { Reflect.deleteProperty(globalThis, 'webkit') })
  railHaptic(0.3, 0.8)
  page.now = 500
  railHaptic(1, 0.9)
  controlHaptic('doors')
  controlHaptic('notch')
  controlHaptic('emergency')
  stopRideHaptics()
  setRideHaptics(false)
  railHaptic(1, 1)
  assert.deepEqual(messages.map(m => m.kind), ['rail','rail','doors','notch','emergency','stop'])
  assert.ok(messages[0].intensity < messages[1].intensity)
  assert.ok(messages.every(m => m.intensity >= 0 && m.intensity <= 1))
  assert.deepEqual(calls, [])
})

test('dos ejes en fotogramas consecutivos a 24 y 30 Hz conservan ambos pulsos', t => {
  const { calls, page } = phone(t)
  for (const hz of [24, 30]) {
    page.now += 500
    railHaptic(1, 1)
    page.now += 1000 / hz
    railHaptic(1, 0.8)
    page.now += 1000 / hz
    railHaptic(1, 1) // extra pulse inside 240 ms
  }
  assert.deepEqual(calls, [7, 6, 7, 6])
})
