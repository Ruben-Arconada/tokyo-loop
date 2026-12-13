import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { routeDriveKey } from '../src/ui/pauseHold.ts'

test('al conducir, se ignoran los modificadores y la repetición de una orden de un solo toque', () => {
  assert.deepEqual(routeDriveKey('none', false, false), { toTrain: true })
  assert.equal(routeDriveKey('none', true, false).toTrain, false)
  assert.equal(routeDriveKey('none', false, true).toTrain, false)
})

test('Atmósfera, Pausa y todos los diálogos dejan el teclado al panel', () => {
  for (const modifier of [false, true]) for (const repeat of [false, true]) {
    assert.equal(routeDriveKey('holding', modifier, repeat).toTrain, false)
  }
})

test('el teclado nunca mueve el tren tras un diálogo y soltar un freno no activa un botón', () => {
  const ui = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  const at = ui.indexOf('  private onModalKey(')
  assert.ok(at >= 0)
  const body = ui.slice(at, ui.indexOf('\n  }\n', at))
  assert.match(body, /const top = modal \? 'holding' : 'none'/)
  assert.match(body, /routeDriveKey\(top, e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey, e\.repeat && ONE_SHOT_KEYS\.has\(e\.code\)\)/)
  assert.match(body, /if \(route\.toTrain && e\.code === 'Space'\) this\.keysToTrain\.add\(e\.code\)/)
  assert.match(body, /if \(!route\.toTrain \|\| \(e\.code === 'KeyD' && !this\.doorTapGuard\.press\(/)
  assert.match(ui, /window\.addEventListener\(\s*'keyup',\s*\(e\) => \{\s*if \(this\.keysToTrain\.delete\(e\.code\)\) e\.preventDefault\(\)\s*\},\s*true,\s*\)/)
})
