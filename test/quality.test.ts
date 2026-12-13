import test from 'node:test'
import assert from 'node:assert/strict'
import {
  QUALITY,
  QUALITY_KEY,
  cappedPixelRatio,
  getQuality,
  getQualityPreference,
  onScreenPixelScale,
  parseQuality,
  qualityProfile,
  renderPixelRatio,
  resolveQuality,
  screenPixelScale,
  setQualityPreference,
} from '../src/game/quality.ts'

// ————————————————————————————————————————————————————————————————
// Render quality is two static levels chosen by hand. What these tests pin is
// the agreement the team reached, not an implementation: nobody lands in the
// uncertified level by accident, a preference only ever applies on the next
// load, and 'low' takes away resolution, MSAA and the shadow pass — nothing
// that could be mistaken for a different picture.
// ————————————————————————————————————————————————————————————————

test('everybody starts in high: no stored choice, no flag, no detection', () => {
  assert.equal(resolveQuality('', null), 'high')
  assert.equal(resolveQuality('?canon&sectors=6', null), 'high')
})

test('the URL wins over the stored preference, in both directions', () => {
  assert.equal(resolveQuality('?quality=low', null), 'low')
  assert.equal(resolveQuality('?quality=low', 'high'), 'low')
  // The direction that matters for a tester link: a phone left in 'low' can
  // still be measured in the certified level without touching its storage.
  assert.equal(resolveQuality('?quality=high', 'low'), 'high')
  assert.equal(resolveQuality('', 'low'), 'low')
})

test('?canon ignores a stored low, as it ignores a stored winter — unless low is asked for by name', () => {
  // Every capture, cost table and world check is taken with ?canon. A browser
  // left in 'low' would hand them frames with no shadow pass and a lower pixel
  // ratio: numbers that pass the cost gates for the wrong reason.
  assert.equal(resolveQuality('?canon', 'low'), 'high')
  assert.equal(resolveQuality('?canon&checkWorld', 'low'), 'high')
  assert.equal(resolveQuality('?sectors=6&canon=1', 'low'), 'high')
  // Measuring 'low' on purpose is still one flag away, in either order.
  assert.equal(resolveQuality('?canon&quality=low', null), 'low')
  assert.equal(resolveQuality('?quality=low&canon', 'high'), 'low')
  // And a typo next to ?canon does not smuggle the stored level back in.
  assert.equal(resolveQuality('?canon&quality=medium', 'low'), 'high')
  // Without ?canon the stored choice stands, which is the player's case.
  assert.equal(resolveQuality('?sectors=6', 'low'), 'low')
})

test('there is no third level, and a typo cannot pick one', () => {
  for (const junk of ['medium', 'auto', 'ultra', '0', '', 'lowest']) {
    assert.equal(parseQuality(junk), null, junk)
    // Unrecognised in the URL: the stored choice still stands…
    assert.equal(resolveQuality(`?quality=${junk}`, 'low'), 'low', junk)
    // …and unrecognised in storage is not a choice at all.
    assert.equal(resolveQuality('', junk), 'high', junk)
  }
  assert.equal(parseQuality(' LOW '), 'low')
  assert.equal(parseQuality(undefined), null)
})

test('high is 0.2.3 exactly: the certified renderer, untouched', () => {
  assert.deepEqual(qualityProfile('high'), {
    level: 'high',
    dprCap: 2,
    antialias: true,
    shadows: true,
    terrainLite: false,
    skyLite: false,
    certified: true,
  })
})

test('low gives up resolution, MSAA, the shadow pass and takes every lite variant', () => {
  const low = qualityProfile('low')
  const high = qualityProfile('high')
  assert.equal(low.antialias, false)
  assert.equal(low.shadows, false)
  assert.equal(low.terrainLite, true)
  assert.equal(low.skyLite, true)
  // A lower cap, but a cap: fixed for the session and never below native 1×.
  assert.ok(low.dprCap < high.dprCap)
  assert.ok(low.dprCap >= 1)
  // It has not been through the phone probes, and must say so.
  assert.equal(low.certified, false)
})

test('a profile cannot be edited at runtime — half of it is baked into the GL context', () => {
  for (const level of ['high', 'low'] as const) {
    const profile = qualityProfile(level) as { antialias: boolean; dprCap: number }
    assert.ok(Object.isFrozen(profile))
    assert.throws(() => { profile.antialias = !profile.antialias }, TypeError)
    assert.throws(() => { profile.dprCap = 3 }, TypeError)
  }
  assert.ok(Object.isFrozen(QUALITY))
})

test('the pixel ratio is the device ratio under a fixed cap — never above, never invented', () => {
  const high = qualityProfile('high')
  const low = qualityProfile('low')
  // A 3× phone: the cap bites in both levels.
  assert.equal(cappedPixelRatio(3, high), 2)
  assert.equal(cappedPixelRatio(3, low), low.dprCap)
  // A 1× desktop: neither level upscales.
  assert.equal(cappedPixelRatio(1, high), 1)
  assert.equal(cappedPixelRatio(1, low), 1)
  // A WebView that reports nothing must not size the buffer with NaN.
  for (const broken of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
    assert.equal(cappedPixelRatio(broken, high), 1, String(broken))
  }
})

test('what is sized on screen does not follow the quality cap — low is not a different sky', () => {
  // three multiplies a PointsMaterial's size by the renderer's pixel ratio
  // itself, so the factor the stars carry is an ON-SCREEN size. Tied to the
  // session's render ratio it shrank every star by a quarter in 'low'.
  const high = qualityProfile('high')
  const low = qualityProfile('low')
  for (const dpr of [1, 1.5, 2, 2.625, 3]) {
    // Exactly the 0.2.3 expression, min(dpr, 2), at every level…
    assert.equal(onScreenPixelScale(dpr), Math.min(dpr, 2), String(dpr))
    assert.equal(onScreenPixelScale(dpr), cappedPixelRatio(dpr, high), String(dpr))
  }
  // …which on a dense phone is NOT what the low renderer draws at.
  assert.notEqual(onScreenPixelScale(3), cappedPixelRatio(3, low))
  // A WebView that reports nothing still gets a size, not NaN.
  assert.equal(onScreenPixelScale(Number.NaN), 1)
})

test('with no browser around, the session is high and nothing throws', () => {
  // Node has neither window nor localStorage: the module resolved at import.
  assert.equal(QUALITY.level, 'high')
  assert.equal(getQuality(), 'high')
  assert.equal(getQualityPreference(), 'high')
  assert.equal(renderPixelRatio(), 1)
  assert.equal(screenPixelScale(), 1)
})

test('a preference is stored for the NEXT load and does not change this one', () => {
  const store = new Map<string, string>()
  const fake = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value) },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true })
  try {
    // Asking for the level we are not running: stored, and a reload is owed.
    assert.equal(setQualityPreference('low'), true)
    assert.equal(store.get(QUALITY_KEY), 'low')
    assert.equal(getQualityPreference(), 'low')
    // The renderer that exists was built in 'high' and stays there.
    assert.equal(getQuality(), 'high')
    assert.equal(QUALITY.antialias, true)
    // Asking for the level already in force owes nothing.
    assert.equal(setQualityPreference('high'), false)
    assert.equal(getQualityPreference(), 'high')
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('storage that throws (private mode, blocked site data) costs the preference, not the game', () => {
  const hostile = {
    getItem: () => { throw new Error('SecurityError') },
    setItem: () => { throw new Error('QuotaExceededError') },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: hostile, configurable: true })
  try {
    assert.equal(getQualityPreference(), 'high')
    assert.doesNotThrow(() => setQualityPreference('low'))
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
