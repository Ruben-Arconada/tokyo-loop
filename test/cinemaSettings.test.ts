import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import type { CinemaMode } from '../src/game/cinemaSettings.ts'

let launch = 0
function load(): Promise<typeof import('../src/game/cinemaSettings.ts')> {
  return import(new URL(`../src/game/cinemaSettings.ts?launch=${++launch}`, import.meta.url).href)
}

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

test('cámaras automáticas de inicio, con validación y memoria entre viajes', async () => {
  const values = new Map<string, string>([['yamanote-cinema', 'unknown']])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } })
  let settings = await load()
  assert.equal(settings.getCinemaMode(), 'auto')
  for (const mode of ['manual', 'off', 'auto'] as const) {
    settings.setCinemaMode(mode)
    settings.setCinemaMode('invalid' as CinemaMode)
    assert.equal(settings.getCinemaMode(), mode)
    assert.equal(values.get('yamanote-cinema'), mode)
    settings = await load()
    assert.equal(settings.getCinemaMode(), mode)
  }
})

test('si el navegador bloquea el almacenamiento, la opción se conserva durante el viaje', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, get() { throw new DOMException('Denied', 'SecurityError') },
  })
  const settings = await load()
  assert.equal(settings.getCinemaMode(), 'auto')
  settings.setCinemaMode('off')
  assert.equal(settings.getCinemaMode(), 'off')
  assert.equal((await load()).getCinemaMode(), 'auto')
})
