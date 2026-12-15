import test from 'node:test'
import assert from 'node:assert/strict'
import { LOCALES, getLocale, setLocale, t } from '../src/i18n/index.ts'
import { doorLegend } from '../src/ui/doorSign.ts'
import { DOOR_REPRESS_GUARD_MS, DoorTapGuard, doorPhaseActionable, type DoorPhase } from '../src/ui/doorButton.ts'

// ————————————————————————————————————————————————————————————————
// The door button shipped disabled for the whole boarding. Cutting a boarding
// short is the timetable's central decision and the train has always accepted
// it — but a disabled <button> emits no click, so on a touch screen the
// decision did not exist. The first test fails against that rule
// (`phase !== 'can-open' && phase !== 'can-close'` → disabled).
// ————————————————————————————————————————————————————————————————

test('the button is live while passengers are still boarding', () => {
  assert.equal(doorPhaseActionable('boarding'), true)
})

test('it is live exactly when the train would act on a press', () => {
  // Mirrors Train.requestDoorAction(): 'stopped' opens, 'doors_open' closes
  // (finished or not), everything else is a no-op.
  const live: Record<DoorPhase, boolean> = {
    idle: false,
    'can-open': true,
    boarding: true,
    'can-close': true,
    closing: false,
  }
  for (const phase of Object.keys(live) as DoorPhase[]) {
    assert.equal(doorPhaseActionable(phase), live[phase], phase)
  }
})

// ————————————————————————————————————————————————————————————————
// Making 'boarding' live turns the second tap of a double tap into "close on
// a full platform". These pin the guard that swallows it; each fails with the
// guard removed (press() always true).
// ————————————————————————————————————————————————————————————————

test('the second tap of a double tap does not shut the doors it just opened', () => {
  const guard = new DoorTapGuard()
  assert.equal(guard.press('can-open', 1000), true, 'the opening tap goes through')
  // 180 ms later the HUD has repainted and the button reads «close».
  assert.equal(guard.press('boarding', 1180), false)
})

test('the guard holds even if the HUD has not repainted yet', () => {
  // A hitching frame: the second tap arrives while the button still shows
  // OPEN. The train is already in doors_open and would close on it.
  const guard = new DoorTapGuard()
  assert.equal(guard.press('can-open', 1000), true)
  assert.equal(guard.press('can-open', 1120), false)
})

test('a deliberate close after the guard window is honoured', () => {
  const guard = new DoorTapGuard()
  guard.press('can-open', 1000)
  guard.doorsOpened(1016) // the next frame confirms it
  assert.equal(guard.press('boarding', 1016 + DOOR_REPRESS_GUARD_MS - 1), false)
  assert.equal(guard.press('boarding', 1016 + DOOR_REPRESS_GUARD_MS), true)
})

test('a tap aimed at OPEN that lands just after the conductor opened them is swallowed too', () => {
  // Nobody pressed anything: the doors opened on their own after the wait.
  const guard = new DoorTapGuard()
  guard.doorsOpened(5000)
  assert.equal(guard.press('boarding', 5100), false)
  assert.equal(guard.press('boarding', 5000 + DOOR_REPRESS_GUARD_MS), true)
})

test('the guard never delays opening, nor the clean close', () => {
  const guard = new DoorTapGuard()
  // First stop of the session — nothing armed.
  assert.equal(guard.press('can-open', 0), true)
  // The shortest boarding is several seconds; the window is long gone.
  assert.equal(guard.press('can-close', 6000), true)
  // Next station.
  assert.equal(guard.press('can-open', 60000), true)
})

test('each spoken door action keeps its visible name and distinguishes an interrupted exchange', () => {
  const initial = getLocale()
  try {
    for (const { id } of LOCALES) {
      setLocale(id)
      const names = new Set<string>()
      for (const phase of ['idle', 'can-open', 'boarding', 'can-close', 'closing'] as const) {
        const { label, spoken } = doorLegend(phase, true)
        assert.doesNotMatch(label + spoken, /[▶◀]/)
        assert.ok(spoken.toLowerCase().includes(label.replace('…', '').toLowerCase()), id + ' ' + phase)
        names.add(spoken)
      }
      assert.equal(names.size, 5)
      const early = doorLegend('boarding', true)
      const ready = doorLegend('can-close', true)
      assert.notEqual(early.label, ready.label)
      assert.equal(early.spoken, t('door.spoken.boarding'))
      assert.equal(ready.spoken, t('door.spoken.can-close'))
    }
  } finally { setLocale(initial) }
})

test('the comparison switch restores the arrow labels and short spoken names', () => {
  const initial = getLocale()
  try {
    setLocale('es')
    assert.deepEqual(doorLegend('can-open', false), { label: '▶ ABRIR', spoken: 'puertas: abrir' })
    assert.deepEqual(doorLegend('boarding', false), { label: '◀ FORZAR', spoken: 'puertas: forzar' })
    assert.deepEqual(doorLegend('can-close', false), { label: '◀ CERRAR', spoken: 'puertas: cerrar' })
  } finally { setLocale(initial) }
})
