import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pauseHold, removeDialog } from '../src/ui/pauseHold.ts'

// UI.ts cannot be imported under node, so this is a stand-in for the four
// places that move the hold, in the order UI.ts runs them: toggleMenu,
// toggleTeleport, openPauseMenu and the sheet's station button. A dialog
// stack stands in for setModalOpen/onModalKey: Escape closes the innermost.
// Atmosphere holds the game from either the HUD or Pause.
class Shell {
  menuOpen = false
  sheetOpen = false
  atmoOpen = false
  paused = false
  calls: boolean[] = []
  stack: ('menu' | 'sheet' | 'atmo')[] = []

  private hold() {
    const next = pauseHold(this.paused, this.menuOpen, this.sheetOpen, this.atmoOpen)
    if (next === null) return
    this.paused = next
    this.calls.push(next)
  }
  private dialog(name: 'menu' | 'sheet' | 'atmo', open: boolean) {
    if (open) this.stack.push(name)
    else this.stack = this.stack.filter((d) => d !== name)
  }
  toggleMenu() {
    this.menuOpen = !this.menuOpen
    this.hold()
    this.dialog('menu', this.menuOpen)
  }
  toggleTeleport(open: boolean) {
    if (open === this.sheetOpen) return
    this.sheetOpen = open
    this.dialog('sheet', open)
    this.hold()
  }
  toggleAtmo(open: boolean) {
    this.atmoOpen = open
    this.dialog('atmo', open)
    this.hold()
  }
  openPauseMenu() {
    if (this.menuOpen) return
    this.toggleMenu()
    if (this.sheetOpen) this.toggleTeleport(false)
    if (this.atmoOpen) this.toggleAtmo(false)
  }
  pickStation() {
    this.toggleTeleport(false)
    if (this.menuOpen) this.toggleMenu()
  }
  escape() {
    const top = this.stack.at(-1)
    if (top === 'menu') this.toggleMenu()
    else if (top === 'sheet') this.toggleTeleport(false)
    else if (top === 'atmo') this.toggleAtmo(false)
  }
  /** Something on screen while held, nothing on screen while running. */
  coherent() {
    return this.paused === (this.menuOpen || this.sheetOpen || this.atmoOpen)
  }
}

// This one used to describe the pending visual order: the menu opened UNDER
// the sheet and the first Escape closed it unseen. Pause from code now leaves
// only Pause, so there is no silent Escape.
test('hoja abierta y página oculta: queda solo la Pausa, y un Escape la cierra y reanuda', () => {
  const ui = new Shell()
  ui.toggleTeleport(true) // the station pill in the HUD
  ui.openPauseMenu() // visibilitychange / webglcontextlost
  assert.deepEqual(ui.stack, ['menu'])
  assert.equal(ui.sheetOpen, false)
  // Held from the sheet to the menu without a gap: no «resume» in between.
  assert.deepEqual(ui.calls, [true])
  ui.escape()
  assert.deepEqual(ui.stack, [])
  assert.equal(ui.paused, false)
  assert.deepEqual(ui.calls, [true, false])
  assert.ok(ui.coherent())
})

test('Atmósfera abierta y página oculta: queda solo la Pausa, retenida, y un Escape reanuda', () => {
  const ui = new Shell()
  ui.toggleAtmo(true) // the clock chip holds the game immediately
  assert.deepEqual(ui.calls, [true])
  ui.openPauseMenu()
  assert.deepEqual(ui.stack, ['menu'])
  assert.equal(ui.atmoOpen, false)
  assert.deepEqual(ui.calls, [true])
  ui.escape()
  assert.deepEqual(ui.stack, [])
  assert.deepEqual(ui.calls, [true, false])
  assert.ok(ui.coherent())
})

// The sheet opened FROM the pause menu never had the bug: it is on top of the
// menu, drawn on top, and the two hold the game together. Hiding the page
// leaves it exactly as it was — the player comes back to the sheet they had.
test('hoja abierta DESDE la Pausa y página oculta: no se toca nada, y elegir estación arranca una vez', () => {
  const ui = new Shell()
  ui.toggleMenu()
  ui.toggleTeleport(true)
  ui.openPauseMenu()
  assert.deepEqual(ui.stack, ['menu', 'sheet'])
  assert.equal(ui.sheetOpen, true)
  assert.deepEqual(ui.calls, [true], 'no second «pause», no «resume»')
  ui.pickStation()
  assert.deepEqual(ui.stack, [])
  assert.deepEqual(ui.calls, [true, false])
  assert.ok(ui.coherent())
})

test('hoja abierta DESDE la Pausa y página oculta: cancelar la hoja deja la Pausa a la vista y retenida', () => {
  const ui = new Shell()
  ui.toggleMenu()
  ui.toggleTeleport(true)
  ui.openPauseMenu()
  ui.escape() // the sheet is the innermost dialog
  assert.deepEqual(ui.stack, ['menu'])
  assert.equal(ui.paused, true)
  assert.deepEqual(ui.calls, [true])
})

test('no regresión: pausa normal, hoja desde el HUD y hoja desde la Pausa', () => {
  // (1) pause and resume
  let ui = new Shell()
  ui.toggleMenu()
  ui.toggleMenu()
  assert.deepEqual(ui.calls, [true, false])

  // (2) sheet from the HUD, pick a station
  ui = new Shell()
  ui.toggleTeleport(true)
  ui.pickStation()
  assert.deepEqual(ui.calls, [true, false])
  assert.ok(ui.coherent())

  // (3) sheet from the HUD, cancel
  ui = new Shell()
  ui.toggleTeleport(true)
  ui.escape()
  assert.deepEqual(ui.calls, [true, false])

  // (4) sheet from the pause menu, pick a station: back to driving
  ui = new Shell()
  ui.toggleMenu()
  ui.toggleTeleport(true)
  ui.pickStation()
  assert.deepEqual(ui.calls, [true, false])
  assert.deepEqual(ui.stack, [])

  // (5) sheet from the pause menu, cancel: back in the menu, still held
  ui = new Shell()
  ui.toggleMenu()
  ui.toggleTeleport(true)
  ui.escape()
  assert.deepEqual(ui.stack, ['menu'])
  assert.deepEqual(ui.calls, [true])
  assert.equal(ui.paused, true)
})

// The tests above play the rule against a stand-in: UI.ts cannot be loaded
// under node. This is the other half — that UI.ts really goes through it. A
// toggle writing the flag on its own again is exactly the bug, and nothing
// above would notice.
test('UI.ts: the menu, sheets and third-stop question all go through one pause hold', () => {
  const ui = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  const method = (name: string) => {
    const at = ui.indexOf(`  private ${name}(`)
    assert.ok(at >= 0, name)
    return ui.slice(at, ui.indexOf('\n  }\n', at))
  }
  const hold = method('holdGame')
  assert.match(hold, /pauseHold\(this\.paused, this\.menuOpen, this\.teleportOpen, this\.atmoOpen, this\.reviewing\)/)
  // The only write of the flag and the only word to Game, both inside it.
  assert.equal(ui.split('this.paused = ').length - 1, 1)
  assert.equal(ui.split('.onPauseToggle(').length - 1, 1)
  assert.ok(hold.includes('this.paused = next') && hold.includes('this.cb.onPauseToggle(next)'))
  for (const name of ['toggleMenu', 'toggleTeleport', 'toggleAtmo', 'askInstructor']) assert.ok(method(name).includes('this.holdGame()'), name)
  assert.match(ui, /reviewLesson\(\) \{[^}]*this\.reviewing = true\s+this\.holdGame\(\)/)
})

// Pause from code must open the menu BEFORE closing the others: closing the
// sheet first would hand Game a «resume» and then a «pause» again.
test('UI.ts: openPauseMenu abre la Pausa primero y después cierra la hoja y Atmósfera', () => {
  const ui = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  const at = ui.indexOf('  openPauseMenu() {')
  assert.ok(at >= 0)
  const body = ui.slice(at, ui.indexOf('\n  }\n', at))
  // Already open, nothing moves (the sheet opened from the menu stays on top)…
  const already = body.indexOf('if (this.menuOpen || this.reviewing) return')
  const menu = body.indexOf('this.toggleMenu()')
  const sheet = body.indexOf('if (this.teleportOpen) this.toggleTeleport(false)')
  const atmo = body.indexOf('if (this.atmoOpen) this.toggleAtmo(false)')
  assert.ok(already >= 0 && menu > already && sheet > menu && atmo > menu, body)
  // And closing them under the menu keeps focus in the menu (removeDialog).
  const modal = ui.slice(ui.indexOf('  private setModalOpen('), ui.indexOf('\n  }\n', ui.indexOf('  private setModalOpen(')))
  assert.match(modal, /removeDialog\(this\.modalStack, at, /)
  assert.ok(!modal.includes('closed.returnFocus?.focus()'))
})

// The stack the real UI keeps, with fake elements: a box «contains» the nodes listed in it.
type Box = { name: string; holds: string[] }
const inBox = (b: Box, node: string) => b.holds.includes(node)

test('removeDialog: cerrar el de arriba devuelve el foco a quien lo abrió', () => {
  const atmo: Box = { name: 'atmo', holds: ['sunrise'] }
  const stack = [{ el: atmo, returnFocus: 'clock-chip' as string | null }]
  assert.equal(removeDialog(stack, 0, inBox), 'clock-chip')
  assert.deepEqual(stack, [])
})

test('removeDialog: Atmósfera cerrada DEBAJO de la Pausa no saca el foco del menú, y la Pausa vuelve al reloj', () => {
  const atmo: Box = { name: 'atmo', holds: ['sunrise', 'noon'] }
  const menu: Box = { name: 'menu', holds: ['resume'] }
  // Pause opened from code while «sunrise» had the focus.
  const stack = [
    { el: atmo, returnFocus: 'clock-chip' as string | null },
    { el: menu, returnFocus: 'sunrise' as string | null },
  ]
  assert.equal(removeDialog(stack, 0, inBox), null, 'focus stays in the menu')
  assert.deepEqual(stack, [{ el: menu, returnFocus: 'clock-chip' }])
  // Escape on the menu now lands on the chip, not on a hidden preset.
  assert.equal(removeDialog(stack, 0, inBox), 'clock-chip')
})

test('removeDialog: un diálogo de arriba que no apuntaba dentro conserva su vuelta', () => {
  const menu: Box = { name: 'menu', holds: ['credits-btn'] }
  const about: Box = { name: 'about', holds: [] }
  const sheet: Box = { name: 'sheet', holds: ['jl01'] }
  const stack = [
    { el: sheet, returnFocus: 'pill' as string | null },
    { el: menu, returnFocus: 'jl01' as string | null },
    { el: about, returnFocus: 'credits-btn' as string | null },
  ]
  assert.equal(removeDialog(stack, 0, inBox), null)
  assert.deepEqual(
    stack.map((d) => d.returnFocus),
    ['pill', 'credits-btn'],
  )
})

test('Atmósfera desde reloj o menú detiene el tren una vez y vuelve al mismo sitio', () => {
  for (const menu of [false, true]) {
    const ui = new Shell()
    if (menu) ui.toggleMenu()
    ui.toggleAtmo(true)
    assert.equal(ui.paused, true)
    assert.deepEqual(ui.calls, [true])
    ui.escape()
    assert.equal(ui.paused, menu)
    if (menu) {
      assert.deepEqual(ui.stack, ['menu'])
      assert.deepEqual(ui.calls, [true])
      ui.escape()
    }
    assert.deepEqual(ui.calls, [true, false])
  }
})
