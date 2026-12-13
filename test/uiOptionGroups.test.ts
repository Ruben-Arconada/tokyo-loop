import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { optionGroup } from '../src/ui/optionGroup.ts'

// D5-H (Lena): a screen reader landed on «Wide, toggle button, pressed» and
// never said which option it was. Every row of options in Pause is a named
// group now. UI.ts cannot be imported under node (it pulls `?raw` and the
// build's globals), so the markup is checked on the helper itself and the
// file is checked for rows written around it.

test('una fila de opciones es un grupo cuyo nombre es su propio título', () => {
  const html = optionGroup({ id: 'menu-opt-cabview', titleAttrs: 'data-i18n="menu.cabView"', row: 'pa-lang-row cabview-row', buttons: '<button>a</button>' })
  const title = html.match(/<span class="perf-title" id="([^"]+)" data-i18n="menu.cabView"><\/span>/)
  assert.ok(title, html)
  const row = html.match(/<div class="pa-lang-row cabview-row" role="group" aria-labelledby="([^"]+)">/)
  assert.ok(row, html)
  assert.equal(row[1], title[1])
  // The block keeps the classes style.css lays out.
  assert.ok(html.startsWith('<div class="perf-block">'))
})

test('el título puede ser texto literal y el bloque llevar algo detrás de la fila', () => {
  const html = optionGroup({ id: 'x', titleText: 'Language · 言語', row: 'r', buttons: '', block: 'b', titleClass: '', after: '<p class="hint"></p>' })
  assert.equal(html, '<div class="b"><span id="x">Language · 言語</span><div class="r" role="group" aria-labelledby="x"></div><p class="hint"></p></div>')
})

test('ninguna fila de opciones de UI.ts se escribe a mano, y los ids no se repiten', () => {
  const src = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  // A row of toggle buttons written outside optionGroup would be unnamed again.
  for (const cls of ['pa-lang-row', 'time-scale-buttons']) {
    const handWritten = [...src.matchAll(new RegExp(`<div class="[^"]*\\b${cls}\\b[^"]*"(?![^>]*role="group")`, 'g'))]
    assert.equal(handWritten.length, 0, `${cls} sin role="group": ${handWritten.map((m) => m[0]).join(' | ')}`)
  }
  const ids = [...src.matchAll(/optionGroup\(\{\s*id: '([^']+)'/g)].map((m) => m[1])
  for (const want of ['menu-opt-timescale', 'menu-opt-timetable', 'menu-opt-quality', 'menu-opt-cabview', 'menu-opt-motion', 'menu-opt-haptics', 'menu-opt-lang']) assert.ok(ids.includes(want), `falta ${want}`)
  assert.equal(new Set(ids).size, ids.length)
  assert.doesNotMatch(src, /menu-opt-pa\b|\bdata-pa\b|onPaLangSet|setPaLang/)
  assert.match(src, /class="mute-chip"/)
})

test('las filas del panel Atmósfera (que se abre desde Pausa) también son grupos con nombre y dicen cuál está elegida', () => {
  const src = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  const grids = [...src.matchAll(/<h3 id="([^"]+)"[^>]*><\/h3>\s*<div class="atmo-grid[^"]*"([^>]*)>/g)]
  assert.equal(grids.length, 3, 'hora, estación y clima')
  for (const g of grids) assert.match(g[2], new RegExp(`role="group" aria-labelledby="${g[1]}"`))
  // No grid of the panel written without its group.
  assert.equal([...src.matchAll(/<div class="atmo-grid[^"]*"(?![^>]*role="group")/g)].length, 0)
  // Season and weather carry their state as aria-pressed, not only as colour.
  for (const attr of ['data-season', 'data-weather', 'data-weather-auto']) {
    assert.match(src, new RegExp(`<button[^>]*${attr}[^>]*aria-pressed="false"`), attr)
    assert.doesNotMatch(src, new RegExp(`'\\[${attr}\\]'\\)[^\n]*classList\\.toggle\\('active'`), attr)
  }
})
