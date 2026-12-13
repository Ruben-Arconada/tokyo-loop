import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readPref, writePref, removePref, readEnumPref, readFlagPref, readCountPref } from '../src/storage.ts'

// ————————————————————————————————————————————————————————————————
// The storage door. Every case here is a way the game used to die at launch
// (a field initialiser of Game reading localStorage) or mid-drive (a setItem
// inside the animation callback), and each test fails against a bare
// `localStorage.getItem/setItem`.
// ————————————————————————————————————————————————————————————————

/** Installs whatever `localStorage` should evaluate to — or throw — for one test. */
function installStorage(get: () => unknown) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get })
}

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage
})

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const

test('blocked storage: the property access itself throws, and nothing here does', () => {
  // Safari / Chrome with site data blocked: SecurityError on `localStorage`.
  installStorage(() => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  })
  assert.equal(readPref('yamanote-season'), null)
  assert.equal(readPref('yamanote-season', 'spring'), 'spring')
  assert.equal(writePref('yamanote-season', 'winter'), false)
  assert.doesNotThrow(() => removePref('yamanote-season'))
  assert.equal(readEnumPref('yamanote-season', SEASONS, 'spring'), 'spring')
  assert.equal(readFlagPref('yamanote-weather-auto', true), true)
  assert.equal(readCountPref('yamanote-best-score'), 0)
})

test('a WebView without DOM storage hands back null', () => {
  installStorage(() => null)
  assert.equal(readPref('yamanote-camera', 'cab'), 'cab')
  assert.equal(writePref('yamanote-camera', 'exterior'), false)
  assert.doesNotThrow(() => removePref('yamanote-camera'))
})

test('no storage global at all (node, some embedded engines)', () => {
  assert.equal(readPref('yamanote-camera'), null)
  assert.equal(writePref('yamanote-camera', 'exterior'), false)
})

test('a full store: the write reports false instead of throwing into the frame', () => {
  const store = memoryStore({ 'yamanote-best-score': '300' })
  installStorage(() => ({
    ...store,
    setItem: () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    },
  }))
  assert.equal(writePref('yamanote-best-score', '420'), false)
  // …and what was there is still readable.
  assert.equal(readCountPref('yamanote-best-score'), 300)
})

test('a read that throws answers with the fallback', () => {
  installStorage(() => ({
    getItem: () => {
      throw new Error('store went away')
    },
  }))
  assert.equal(readPref('yamanote-weather', 'clear'), 'clear')
  assert.equal(readEnumPref('yamanote-weather', ['clear', 'cloudy', 'rain', 'storm'] as const, 'clear'), 'clear')
})

test('a working store round-trips under the exact key it was given', () => {
  const store = memoryStore()
  installStorage(() => store)
  assert.equal(writePref('yamanote-season', 'autumn'), true)
  // No prefixing, no renaming: existing players already hold these keys.
  assert.deepEqual([...store.data.keys()], ['yamanote-season'])
  assert.equal(readPref('yamanote-season'), 'autumn')
  removePref('yamanote-season')
  assert.equal(readPref('yamanote-season'), null)
})

test('an id that is not in the list falls back instead of reaching a find(...)!', () => {
  installStorage(() => memoryStore({ 'yamanote-season': 'monsoon', 'yamanote-camera': 'exterior', 'yamanote-schedule': '' }))
  // A season renamed by a later version, a hand edit, a neighbour on the
  // shared origin — it stays stored, so without validation it throws on
  // every launch.
  assert.equal(readEnumPref('yamanote-season', SEASONS, 'spring'), 'spring')
  assert.equal(readEnumPref('yamanote-camera', ['cab', 'exterior', 'platform'] as const, 'cab'), 'exterior')
  assert.equal(readEnumPref('yamanote-schedule', ['relaxed', 'normal', 'strict'] as const, 'normal'), 'normal')
  assert.equal(readEnumPref('yamanote-absent', SEASONS, 'summer'), 'summer')
  // Object.prototype members are not ids either.
  installStorage(() => memoryStore({ 'yamanote-season': 'constructor' }))
  assert.equal(readEnumPref('yamanote-season', SEASONS, 'spring'), 'spring')
})

test('a flag is decided only by "1" and "0" — the auto-weather default survives junk', () => {
  installStorage(() => memoryStore({ off: '0', on: '1', junk: 'true', empty: '' }))
  // `getItem(WEATHER_AUTO_KEY) !== '0'` was the old rule: on unless told off.
  assert.equal(readFlagPref('off', true), false)
  assert.equal(readFlagPref('on', true), true)
  assert.equal(readFlagPref('junk', true), true)
  assert.equal(readFlagPref('absent', true), true)
  // `=== '1'` was the rule for the one-shot hints and mute: off unless told on.
  assert.equal(readFlagPref('on', false), true)
  assert.equal(readFlagPref('junk', false), false)
  assert.equal(readFlagPref('empty', false), false)
  assert.equal(readFlagPref('absent', false), false)
})

test('a corrupt best score cannot become NaN and freeze the record', () => {
  installStorage(() => memoryStore({ ok: '1280', text: 'mil', empty: '', neg: '-40', inf: 'Infinity', nan: 'NaN' }))
  assert.equal(readCountPref('ok'), 1280)
  for (const key of ['text', 'empty', 'neg', 'inf', 'nan', 'absent']) {
    const n = readCountPref(key)
    assert.equal(n, 0, key)
    // The property that matters: a new score can still beat it.
    assert.ok(1 > n, key)
  }
})
