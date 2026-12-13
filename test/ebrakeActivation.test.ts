import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isNonPointerClick } from '../src/ui/ebrakeActivation.ts'
import { MIN_NOTCH } from '../src/game/Train.ts'

// ————————————————————————————————————————————————————————————————
// The on-screen EB button only listened to pointerdown: Enter on it (Tab
// focus) or an assistive technology's bare click did nothing. A stand-in
// button with the two listeners Controls.bindEmergency registers, driven by
// the event sequences a browser produces; then the wiring, read from source
// (Controls.ts needs a DOM and extensionless imports node cannot resolve).
// ————————————————————————————————————————————————————————————————

class Lever {
  notch = 5 // P5, running
  set(n: number) {
    this.notch = n
  }
}

/** Controls.bindEmergency, as wired. */
function bind(btn: EventTarget, lever: Lever) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    lever.set(MIN_NOTCH)
  })
  btn.addEventListener('click', (e) => {
    if (isNonPointerClick(e as unknown as { detail: number })) lever.set(MIN_NOTCH)
  })
}

const click = (detail: number) => Object.assign(new Event('click'), { detail })

test('Enter sobre el botón enfocado (click con detail 0): frena en EB', () => {
  const btn = new EventTarget()
  const lever = new Lever()
  bind(btn, lever)
  btn.dispatchEvent(click(0))
  assert.equal(lever.notch, MIN_NOTCH)
})

test('toque normal: frena al apoyar el dedo, como antes', () => {
  const btn = new EventTarget()
  const lever = new Lever()
  bind(btn, lever)
  btn.dispatchEvent(new Event('pointerdown', { cancelable: true }))
  assert.equal(lever.notch, MIN_NOTCH)
  btn.dispatchEvent(click(1))
  assert.equal(lever.notch, MIN_NOTCH)
})

test('toque en EB y, antes de soltar, otro dedo lleva la palanca a P3: el click del final no la devuelve a EB', () => {
  const btn = new EventTarget()
  const lever = new Lever()
  bind(btn, lever)
  btn.dispatchEvent(new Event('pointerdown', { cancelable: true }))
  lever.set(3) // the other thumb, on the rail
  btn.dispatchEvent(click(1)) // the release on the button
  assert.equal(lever.notch, 3)
})

test('la regla: solo el click que no viene de un puntero', () => {
  assert.equal(isNonPointerClick({ detail: 0 }), true)
  assert.equal(isNonPointerClick({ detail: 1 }), false)
  assert.equal(isNonPointerClick({ detail: 2 }), false)
})

test('cableado: bindEmergency conserva pointerdown y añade click filtrado por isNonPointerClick', () => {
  const src = readFileSync(new URL('../src/ui/Controls.ts', import.meta.url), 'utf8')
  assert.match(src, /import \{ isNonPointerClick \} from '\.\/ebrakeActivation'/)
  const from = src.indexOf('private bindEmergency()')
  const body = src.slice(from, src.indexOf('\n  }\n', from))
  assert.match(body, /btn\.addEventListener\('pointerdown', \(e\) => \{\s*e\.preventDefault\(\)\s*this\.setNotch\(MIN_NOTCH\)/)
  assert.match(body, /btn\.addEventListener\('click', \(e\) => \{\s*if \(isNonPointerClick\(e as MouseEvent\)\) this\.setNotch\(MIN_NOTCH\)/)
  // Exactly those two: no unfiltered click that would undo a lever moved mid-touch.
  assert.equal(body.match(/addEventListener\(/g)?.length, 2)
})
