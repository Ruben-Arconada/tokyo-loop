import test from 'node:test'
import assert from 'node:assert/strict'
import { CRUISE_OFF_KMH, CRUISE_ON_KMH, HUD_WAKE_MS, accessoriesDimmed, nextRunning } from '../src/ui/hudCruise.ts'
import { GFX_DEFAULTS, activeGfxFlags, parseGfxFlags } from '../src/game/gfxFlags.ts'

test('el HUD no parpadea al arrastrarse hasta la marca: histéresis 5/8 km/h', () => {
  assert.ok(CRUISE_OFF_KMH < CRUISE_ON_KMH)
  // Pulling away: 7 km/h is not yet running, 9 is.
  let running = false
  running = nextRunning(running, 7, true)
  assert.equal(running, false)
  running = nextRunning(running, 9, true)
  assert.equal(running, true)
  // Braking for the mark: 6 still counts, so hovering around 6-7 does not
  // flick the HUD; 4 is a stand.
  running = nextRunning(running, 6, true)
  assert.equal(running, true)
  running = nextRunning(running, 7.5, true)
  assert.equal(running, true)
  running = nextRunning(running, 4, true)
  assert.equal(running, false)
  // And back under the upper threshold it stays at rest.
  assert.equal(nextRunning(false, 6, true), false)
})

test('con una acción de puertas pendiente nunca se está circulando', () => {
  assert.equal(nextRunning(true, 60, false), false)
  assert.equal(nextRunning(false, 60, false), false)
})

test('lo accesorio se atenúa solo en marcha, sin toque reciente y sin tutorial ni sonda', () => {
  const now = 10_000
  assert.equal(accessoriesDimmed(true, now, 0, false), true)
  assert.equal(accessoriesDimmed(false, now, 0, false), false)
  // A tap wakes it for HUD_WAKE_MS, then it dims again.
  const wake = now + HUD_WAKE_MS
  assert.equal(accessoriesDimmed(true, now + 1, wake, false), false)
  assert.equal(accessoriesDimmed(true, wake, wake, false), true)
  // A hint card or a probe holds the whole HUD at full strength.
  assert.equal(accessoriesDimmed(true, now, 0, true), false)
})

test('?hud=legacy y ?hudblur=legacy son fusibles para cualquiera y salen en la cabecera', () => {
  assert.equal(GFX_DEFAULTS.hudLandscape, true)
  assert.equal(GFX_DEFAULTS.hudBlurLegacy, false)
  assert.equal(parseGfxFlags('?hud=legacy', false).hudLandscape, false)
  assert.equal(parseGfxFlags('?hudblur=legacy', false).hudBlurLegacy, true)
  // One position each: anything else is what ships.
  assert.equal(parseGfxFlags('?hud=1', true).hudLandscape, true)
  assert.equal(parseGfxFlags('?hudblur=on', true).hudBlurLegacy, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?hud=legacy&hudblur=legacy', false)), ['hudBlurLegacy=true', 'hudLandscape=false'])
})
