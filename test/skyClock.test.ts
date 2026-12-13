import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { advanceSky, readSkyClock, saveSkyClock, SKY_CLOCK_KEY } from '../src/game/skyClock.ts'

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
function saved(initial: string | null = null) {
  const store = {
    getItem: (key: string) => key === SKY_CLOCK_KEY ? initial : null,
    setItem: (key: string, value: string) => { if (key === SKY_CLOCK_KEY) initial = value },
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
}
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})

test('viaje, clásico y rápido conservan la hora tras un día de 1600, 480 y 120 segundos', () => {
  saved()
  assert.deepEqual(readSkyClock(false), { pace: 0.3, fixed: null })
  for (const [pace, duration] of [[0.3, 1600], [1, 480], [4, 120]]) {
    assert.equal(advanceSky(7.5, duration / 2, pace), 19.5)
    assert.equal(advanceSky(7.5, duration, pace), 7.5)
  }
  assert.equal(advanceSky(6.2, 382, 0), 6.2)
})

test('hora fija y ritmo persisten juntos, se puede reanudar y canon los ignora', () => {
  saved()
  for (const hour of [0, 17.6, 23.99, null]) {
    saveSkyClock(4, hour)
    assert.deepEqual(readSkyClock(false), { pace: 4, fixed: hour })
    assert.deepEqual(readSkyClock(true), { pace: 1, fixed: null })
  }
})

test('un reloj dañado o almacenamiento bloqueado no impide jugar', () => {
  for (const value of ['{', 'null', '{"pace":0,"fixed":"13"}', '{"pace":-1,"fixed":24}', '{"pace":false,"fixed":-2}']) {
    saved(value)
    assert.deepEqual(readSkyClock(false), { pace: 0.3, fixed: null })
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('blocked') } })
  saveSkyClock(1, 2)
  assert.equal(readSkyClock(false).pace, 0.3)
})

test('la hora fija no congela nubes, rayos ni el paso de física, y el panel corta antes de horario y flujo', () => {
  const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  const day = readFileSync(new URL('../src/game/DayNightCycle.ts', import.meta.url), 'utf8')
  assert.match(game, /this\.dayNight\.update\(dt, this\.camera\.position, this\.cameraMode, this\.camTangent, this\.timeScale\)/)
  assert.match(day, /advanceSky\(this\.timeOfDay, dt, skyRate\)/)
  assert.match(day, /this\.updateLightning\(dt\)/)
  assert.match(day, /this\.overcastGoal - this\.overcast\) \* Math.min\(1, dt \*/)
  const frame = game.slice(game.indexOf('  private step('))
  const preview = frame.slice(frame.indexOf('if (preview) {'), frame.indexOf('this.flow.update('))
  assert.match(preview, /this\.ui\.updateClock\(/)
  assert.match(preview, /\n      return\n/)
  assert.doesNotMatch(preview, /this\.(train|schedule|flow)\.update\(/)
})
