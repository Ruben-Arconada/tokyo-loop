import test from 'node:test'
import assert from 'node:assert/strict'

// ————————————————————————————————————————————————————————————————
// D4-1 — which cab view a load runs with (cabView.ts). What has to hold:
//   · URL > canon > preference > default, exactly in that order;
//   · `?cabview=` is never written to the preference (a tester's link or an
//     A/B leaves the browser's own choice as it found it), and `?canon`
//     ignores whatever the preference says;
//   · a choice from Pause is stored and announced with ONE event, which is
//     all Game listens to (no resize, no setSize);
//   · without a window (node) it is the classic view.
// ————————————————————————————————————————————————————————————————

const store = new Map<string, string>()
const g = globalThis as { localStorage?: unknown; window?: unknown }
g.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
}

const { CAB_VIEW_KEY, CAB_VIEW_EVENT, resolveCabView, getCabView, getCabViewSource, setCabView, _resetCabViewForTest } = await import(
  '../src/game/cabView.ts'
)
const { parseGfxFlags } = await import('../src/game/gfxFlags.ts')

test('sin window (node) es la clásica, de origen «default»', () => {
  assert.equal(getCabView(), 'classic')
  assert.equal(getCabViewSource(), 'default')
})

test('orden: URL > canon > preferencia > defecto', () => {
  const url = (q: string) => parseGfxFlags(q, false).cabView
  // URL wins over everything, in both directions, with or without canon.
  assert.deepEqual(resolveCabView('?cabview=wide', url('?cabview=wide'), 'classic'), { view: 'wide', source: 'url' })
  assert.deepEqual(resolveCabView('?canon&cabview=wide', url('?canon&cabview=wide'), null), { view: 'wide', source: 'url' })
  assert.deepEqual(resolveCabView('?cabview=classic', url('?cabview=classic'), 'wide'), { view: 'classic', source: 'url' })
  // Canon beats the preference.
  assert.deepEqual(resolveCabView('?canon&capture', url('?canon&capture'), 'wide'), { view: 'classic', source: 'canon' })
  // The preference beats the default.
  assert.deepEqual(resolveCabView('', url(''), 'wide'), { view: 'wide', source: 'pref' })
  assert.deepEqual(resolveCabView('', url(''), 'classic'), { view: 'classic', source: 'pref' })
  // Nothing anywhere: the classic view (Rubén's default until he says otherwise).
  assert.deepEqual(resolveCabView('', url(''), null), { view: 'classic', source: 'default' })
  // A typo on the URL is no choice at all.
  assert.deepEqual(resolveCabView('?cabview=amplia', url('?cabview=amplia'), null), { view: 'classic', source: 'default' })
})

test('lo guardado se valida: un valor ajeno es «sin preferencia»', () => {
  store.set(CAB_VIEW_KEY, 'panoramic')
  _resetCabViewForTest('', 'auto')
  assert.deepEqual([getCabView(), getCabViewSource()], ['classic', 'default'])
  store.set(CAB_VIEW_KEY, 'wide')
  _resetCabViewForTest('', 'auto')
  assert.deepEqual([getCabView(), getCabViewSource()], ['wide', 'pref'])
  store.clear()
})

test('?canon ignora la preferencia guardada', () => {
  store.set(CAB_VIEW_KEY, 'wide')
  _resetCabViewForTest('?canon&capture', 'auto')
  assert.deepEqual([getCabView(), getCabViewSource()], ['classic', 'canon'])
  store.clear()
})

test('Pausa guarda y avisa con un evento; la URL no se guarda nunca', () => {
  const events: string[] = []
  g.window = { dispatchEvent: (e: Event) => events.push(e.type) }
  try {
    _resetCabViewForTest('', 'auto')
    setCabView('wide')
    assert.equal(store.get(CAB_VIEW_KEY), 'wide')
    assert.deepEqual([getCabView(), getCabViewSource()], ['wide', 'pref'])
    setCabView('classic')
    assert.equal(store.get(CAB_VIEW_KEY), 'classic')
    assert.deepEqual(events, [CAB_VIEW_EVENT, CAB_VIEW_EVENT])

    // Loaded with ?cabview=wide: the pick in Pause applies, for this load only.
    store.clear()
    _resetCabViewForTest('?cabview=wide', 'wide')
    setCabView('classic')
    assert.deepEqual([getCabView(), getCabViewSource()], ['classic', 'url'])
    assert.equal(store.has(CAB_VIEW_KEY), false, 'una vista de la URL no se guarda')
    assert.equal(events.length, 3)

    // Anything that is not a view is ignored outright.
    setCabView('panoramic' as never)
    assert.equal(events.length, 3)
  } finally {
    delete g.window
    store.clear()
  }
})
