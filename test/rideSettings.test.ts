import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'

// Each import simulates a fresh launch, including the first storage read.
let launch = 0
function load(): Promise<typeof import('../src/game/rideSettings.ts')> {
  return import(new URL(`../src/game/rideSettings.ts?launch=${++launch}`, import.meta.url).href)
}

const original = Object.getOwnPropertyDescriptors(globalThis)
function install(key: 'window' | 'navigator' | 'localStorage', value: unknown) {
  Object.defineProperty(globalThis, key, { configurable: true, value })
}
afterEach(() => {
  for (const key of ['window', 'navigator', 'localStorage'] as const) {
    if (original[key]) Object.defineProperty(globalThis, key, original[key])
    else Reflect.deleteProperty(globalThis, key)
  }
})

test('sin vibración disponible se mantiene el balanceo y no se ofrece el interruptor', async () => {
  install('navigator', undefined)
  install('localStorage', null)
  const settings = await load()
  assert.equal(settings.getRideMotion(), 1)
  assert.equal(settings.hasRideHaptics(), false)
  settings.setRideHaptics(true)
  assert.equal(settings.getRideHaptics(), false)
  install('navigator', { get vibrate() { throw new DOMException('Denied', 'SecurityError') } })
  assert.equal(settings.hasRideHaptics(), false)
  settings.setRideMotion(0.5)
  assert.equal(settings.getRideMotion(), 0.5, 'la opción sigue funcionando sin almacenamiento')
})

test('movimiento reducido de inicio y dos preferencias independientes, sin lecturas por frame', async () => {
  install('window', { matchMedia: (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) })
  install('navigator', { vibrate: () => assert.fail('la detección de soporte no debe activar el motor') })
  let reads = 0
  const store = new Map<string, string>([['yamanote-ride-motion', '-2'], ['yamanote-ride-haptics', 'bad']])
  install('localStorage', {
    getItem: (key: string) => { reads++; return store.get(key) ?? null },
    setItem: (key: string, value: string) => store.set(key, value),
  })
  const first = await load()
  assert.equal(first.getRideMotion(), 0)
  assert.equal(first.getRideHaptics(), true)
  first.setRideMotion(0.5)
  first.setRideHaptics(false)
  first.setRideMotion(NaN)
  first.setRideMotion(2)
  const next = await load()
  const atStart = reads
  assert.equal(next.getRideMotion(), 0.5)
  assert.equal(next.getRideHaptics(), false)
  next.setRideHaptics(true)
  assert.equal(next.getRideMotion(), 0.5)
  assert.equal(next.getRideHaptics(), true)
  assert.equal(reads, atStart)
})
