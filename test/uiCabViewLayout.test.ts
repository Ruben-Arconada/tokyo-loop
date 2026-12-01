import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { WIDE_HUD_CLASS, paintWideHud, wideHudActive } from '../src/ui/cabViewHud.ts'

// D5-H (Lena): the wide cab view lays the HUD out around the desk it frames.
// The classic view (the default), the outside cameras and `?hud=legacy` must
// keep 0.2.4's HUD exactly — the classic lens is fitted to the HUD's rects,
// so a moved chip there is a moved picture.

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const block = css.slice(css.indexOf('Wide cab view: the HUD around the desk'))

test('el diseño amplio solo cuando la lente amplia enmarca de verdad la cabina', () => {
  assert.equal(wideHudActive('wide', 'cab', false), true)
  // The view the player asked for is not enough: ?frame=legacy keeps 0.2.3's
  // lens whatever the preference, and the outside cameras have their own.
  assert.equal(wideHudActive('wide', 'cab', true), false)
  assert.equal(wideHudActive('wide', 'exterior', false), false)
  assert.equal(wideHudActive('wide', 'platform', false), false)
  for (const cam of ['cab', 'exterior', 'platform'] as const) assert.equal(wideHudActive('classic', cam, false), false)
})

test('pintar la clase la pone y la quita en el elemento raíz', () => {
  const on = new Set<string>()
  const root = { classList: { toggle: (n: string, f?: boolean) => (f ? on.add(n) : on.delete(n), !!f) } }
  paintWideHud(root, true)
  assert.ok(on.has(WIDE_HUD_CLASS))
  paintWideHud(root, false)
  assert.equal(on.size, 0)
})

test('UI repinta la clase con la vista, con la cámara y antes de que Game vuelva a medir el HUD', () => {
  const src = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  // Registered in UI's constructor, which runs before Game adds its own
  // CAB_VIEW_EVENT listener (the lens is re-solved from the HUD's rects).
  const ctor = src.slice(src.indexOf('constructor(mount: HTMLElement'), src.indexOf('this.buildHud()'))
  assert.match(ctor, /addEventListener\(CAB_VIEW_EVENT, \(\) => this\.paintWideHud\(\)\)/)
  // Game.setCameraMode calls ui.setCameraMode before it re-solves the lens.
  const setCam = src.slice(src.indexOf('  setCameraMode(mode: CameraMode) {'))
  assert.match(setCam.slice(0, setCam.indexOf('\n  }')), /this\.paintWideHud\(\)/)
  assert.match(src, /wideHudActive\(getCabView\(\), this\.cameraMode, GFX\.frame === 'legacy'\)/)
})

test('cada regla del bloque D5-H cuelga de :root.hud-rc.cabview-wide, también las de 4:3', () => {
  assert.ok(block.length > 0, 'falta el bloque de la vista amplia en style.css')
  const queries = [...block.matchAll(/@media ([^{]+)\{/g)]
  assert.ok(queries.length >= 3)
  for (const m of queries) {
    const body = block.slice(m.index! + m[0].length)
    const rules = body.slice(0, body.indexOf('\n}'))
    const selectors = rules.replace(/\/\*[\s\S]*?\*\//g, '').match(/^\s*[^\s}][^{}]*\{/gm) ?? []
    assert.ok(selectors.length > 0, `consulta vacía: ${m[1]}`)
    for (const sel of selectors) {
      for (const one of sel.replace(/\{\s*$/, '').split(',')) {
        assert.match(one.trim(), /^:root\.hud-rc\.cabview-wide\b/, `regla fuera de :root.hud-rc.cabview-wide en «${m[1].trim()}»: ${one.trim()}`)
      }
    }
  }
})
