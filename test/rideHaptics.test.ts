import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { controlHaptic, passingHaptic, railHaptic, stopRideHaptics } from '../src/game/rideHaptics.ts'
import { setRideHaptics } from '../src/game/rideSettings.ts'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { TrainRide } from '../src/game/trainRide.ts'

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

test('salida de Nagoya en iPhone: el primer par llega pronto y cada pulso sigue a su eje', t => {
  const { calls, page } = phone(t)
  const taps: Array<{ kind: string; intensity: number }> = []
  const bridge = { postMessage: (m: typeof taps[number]) => taps.push(m) }
  Object.defineProperty(globalThis, 'webkit', {configurable: true, value: { messageHandlers: { japanLoopHaptics: bridge } }})
  t.after(() => { Reflect.deleteProperty(globalThis, 'webkit') })
  const track = new Track()
  for (const power of [1, 5]) {
    const train = new Train(track)
    const ride = new TrainRide(track)
    stopRideHaptics()
    taps.length = 0
    page.now = 0
    train.setNotch(power)
    controlHaptic('notch')
    assert.ok(taps[0].kind === 'notch' && taps[0].intensity >= 0.75)
    const times: number[] = []
    for (let tick = 1; tick <= 20 * 60; tick++) {
      page.now = tick * 1000 / 60
      train.update(1 / 60)
      ride.step(train, 1 / 60)
      ride.sample(1, 0) // The player can disable camera motion and still feel the axles.
      const strike = ride.takeStrike()
      if (!strike) continue
      times.push(page.now)
      railHaptic(train.speed01, strike)
      assert.equal(taps.length, 1 + times.length)
      const pulse = taps[taps.length - 1]
      assert.equal(pulse.kind, 'rail')
      assert.ok(pulse.intensity >= 0.58 && pulse.intensity <= 1)
      if (times.length % 2 === 0) assert.ok(pulse.intensity < taps[taps.length - 2].intensity)
    }
    assert.ok(times.length >= 2 && times[0] < (power === 1 ? 7000 : 4000))
    assert.ok(times[1] - times[0] > 100 && times[1] - times[0] < 1100)
  }
  assert.deepEqual(calls, [])
})

test('cruce de trenes · reserva la ráfaga sin duplicar ejes ni interrumpir los mandos', t => {
  const { calls, page } = phone(t)
  railHaptic(1, 1, 8, 40)
  page.now = 100
  railHaptic(1, 1, 4, 40)
  page.now = 200
  passingHaptic(1)
  page.now = 235
  railHaptic(1, 1, -1.4, 40)
  assert.deepEqual(calls, [16])
  page.now = 400
  railHaptic(1, 1, -8, 40)
  page.now = 800
  controlHaptic('notch')
  page.now = 845
  passingHaptic(1)
  page.now = 1400
  setRideHaptics(false)
  passingHaptic(1)
  setRideHaptics(true)
  page.hidden = true
  passingHaptic(1)
  assert.deepEqual(calls, [16, 7, 8])
})
