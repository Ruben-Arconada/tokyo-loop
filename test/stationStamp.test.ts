import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/ui/stationStamp.css', import.meta.url), 'utf8')
const rules = [...css.matchAll(/(:root\.finish-055[^{]+)\{([^}]+)\}/g)]
const paper = rules.filter(([, selector]) => !selector.includes('.toast'))

test('cambiar de cámara con la hoja abierta respeta la cabina, con y sin gesto', () => {
  // The HUD and the toast rail are siblings, in this order even during a stamp.
  const ui = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  assert.match(ui, /new StationStamp\(mount\)[\s\S]+mount\.appendChild\(this\.hud\)[\s\S]+mount\.appendChild\(this\.toastEl\)/)
  assert.match(ui, /this\.hud\.dataset\.view = mode/)
  assert.ok(paper.length)
  for (const [, selector] of paper) {
    assert.match(selector, /:has\(~ \.hud.*data-view="(?:exterior|platform)"/)
    assert.doesNotMatch(selector, /"cab"|stamp-moving|stamp-press/)
  }
  for (const [, selector] of rules.filter(([, s]) => s.includes('.toast'))) {
    assert.match(selector, /\.station-stamp:not\(:empty\) ~ \.hud.* ~ \.toast/)
  }
})

test('Sendai en exterior y Ginzan Onsen en andén dejan libres el frontal, REC y el reloj', () => {
  // Landscape 852 × 393 with 59 px side insets. The frontal view starts at
  // x = 300. The longest platform caption crosses the paper's x range, so
  // the top of the glove (up to 4em above the page) must clear y = 143.
  const base = paper.find(([, , body]) => body.includes('transform: none'))![2]
  const [, min, vw, max] = base.match(/font-size: clamp\(([\d.]+)px, ([\d.]+)vw, ([\d.]+)px\)/)!
  const em = Math.max(+min, Math.min(8.52 * +vw, +max))
  const width = Number(css.match(/\.stamp-page \{[^}]*width: ([\d.]+)em/)![1]) * em
  const offset = Number(base.match(/left: calc\(var\(--safe-left\) \+ (\d+)px/)![1])
  assert.ok(59 + offset + width < 300)
  const platform = paper.find(([, selector]) => selector.trimEnd().endsWith('.hud[data-view="platform"])'))![2]
  const top = Number(platform.match(/top: max\(calc\(var\(--safe-top\) \+ (\d+)px/)![1])
  assert.ok(top - 4 * em > 143)
})

test('en Completa el sello se aparta del andén izquierdo solo en la vista de cabina ancha', () => {
  const stamp = readFileSync(new URL('../src/ui/stationStamp.ts', import.meta.url), 'utf8')
  assert.match(stamp, /this\.root\.dataset\.platform = station\.doorSide/)
  const cab = css.match(/:root\.cabview-wide:not\(\.analog-drive\) \.station-stamp\[data-platform="left"\]:has\(~ \.hud\[data-view="cab"\]\) \{([^}]+)\}/)
  assert.ok(cab)
  assert.match(cab[1], /left: auto/)
  assert.match(cab[1], /right: calc\(var\(--safe-right\) \+ \d+px\)/)
})
