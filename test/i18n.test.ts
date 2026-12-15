import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveLocale,
  stopOffset,
  interpolate,
  t,
  tn,
  getLocale,
  setLocale,
  onLocaleChange,
  messagesFor,
  LOCALES,
  FALLBACK_LOCALE,
  type MessageKey,
} from '../src/i18n/index.ts'
import { en } from '../src/i18n/en.ts'
import { tt, TESTER_CATALOGUES } from '../src/i18n/tester.ts'
import { PerfLog, perfHeadline } from '../src/game/PerfLog.ts'

// ————————————————————————————————————————————————————————————————
// The interface was Spanish only, written straight into the templates. These
// tests hold the three things that go wrong with a translation layer once
// nobody is looking: the wrong language gets picked, a catalogue drifts from
// the master, or a placeholder is lost in translation and a toast prints
// «{station}» at a player.
//
// Everything walks LOCALES rather than naming en/ja/es, so a language
// registered later is covered the moment it is added.
// ————————————————————————————————————————————————————————————————

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

test('a regional tag resolves to its language', () => {
  assert.equal(resolveLocale(['ja-JP']), 'ja')
  assert.equal(resolveLocale(['es-419']), 'es')
  assert.equal(resolveLocale(['es-MX']), 'es')
  assert.equal(resolveLocale(['en-GB']), 'en')
  // Case and separator are not ours to assume.
  assert.equal(resolveLocale(['JA_jp']), 'ja')
})

test('a language we do not have lands on English — not on the language the game was written in', () => {
  assert.equal(FALLBACK_LOCALE, 'en')
  assert.equal(resolveLocale(['de-DE']), 'en')
  assert.equal(resolveLocale(['ko', 'zh-Hant-TW']), 'en')
  assert.equal(resolveLocale([]), 'en')
  // "estonian" starts with "es" and is not Spanish: the match is on the
  // primary subtag, never on a prefix of the string.
  assert.equal(resolveLocale(['est']), 'en')
})

test('the browser list is a ranking: the first language we have wins', () => {
  assert.equal(resolveLocale(['fr-CA', 'es-MX', 'en']), 'es')
  assert.equal(resolveLocale(['de', 'ja', 'es']), 'ja')
})

test('a saved choice beats the browser, and a saved value we do not know is ignored', () => {
  assert.equal(resolveLocale(['es-ES'], 'ja'), 'ja')
  assert.equal(resolveLocale(['ja-JP'], 'en'), 'en')
  assert.equal(resolveLocale(['ja-JP'], 'fr'), 'ja')
  assert.equal(resolveLocale(['ja-JP'], ''), 'ja')
  assert.equal(resolveLocale(['ja-JP'], null), 'ja')
  // Object.prototype is not a catalogue.
  assert.equal(resolveLocale(['ja-JP'], 'toString'), 'ja')
  assert.equal(resolveLocale(['constructor']), 'en')
})

test('placeholders are filled, repeated ones too, and an unknown one stays visible', () => {
  assert.equal(interpolate('{a} + {a} = {b}', { a: 2, b: 4 }), '2 + 2 = 4')
  assert.equal(interpolate('{station} — {verdict}', { station: 'Nara' }), 'Nara — {verdict}')
  assert.equal(interpolate('no slots'), 'no slots')
  // A zero is a value, not an absence.
  assert.equal(interpolate('{n}', { n: 0 }), '0')
})

test('every language has exactly the master keys', () => {
  const master = Object.keys(en).sort()
  for (const { id } of LOCALES) {
    assert.deepEqual(Object.keys(messagesFor(id)).sort(), master, `${id}: key set differs from en`)
  }
})

test('no catalogue has an empty string', () => {
  for (const { id } of LOCALES) {
    for (const [key, value] of Object.entries(messagesFor(id))) {
      assert.ok(typeof value === 'string' && value.trim().length > 0, `${id}: «${key}» is empty`)
    }
  }
})

test('every language uses the same placeholders as the master, key by key', () => {
  for (const { id } of LOCALES) {
    const messages = messagesFor(id)
    for (const key of Object.keys(en) as MessageKey[]) {
      assert.deepEqual(placeholders(messages[key]), placeholders(en[key]), `${id}: «${key}» placeholders differ from en`)
    }
  }
})

test('the tester catalogues obey the same two rules', () => {
  const master = TESTER_CATALOGUES.en!
  for (const [id, messages] of Object.entries(TESTER_CATALOGUES)) {
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(master).sort(), `${id}: tester key set differs`)
    for (const [key, value] of Object.entries(messages)) {
      assert.ok(value.trim().length > 0, `${id}: tester «${key}» is empty`)
      assert.deepEqual(placeholders(value), placeholders(master[key as keyof typeof master]), `${id}: tester «${key}» placeholders differ`)
    }
  }
})

test('t() speaks the active language and follows a switch', () => {
  setLocale('es')
  assert.equal(getLocale(), 'es')
  assert.equal(t('door.boarding'), 'FORZAR')
  assert.equal(t('hud.onboard', { n: 264 }), 'A BORDO 264')
  setLocale('ja')
  assert.equal(t('season.spring'), '春')
  assert.equal(t('punctuality.onTime'), '定時 ⏱')
  setLocale('en')
  assert.equal(t('stop.verdict', { station: 'Nara', verdict: t('stop.perfect') }), 'Nara — Perfect stop! 🎯')
  assert.equal(tt('perf.copied', { kb: 13 }), 'Log copied (13 KB)')
})

test('a key that is not in the catalogue comes back as itself, never as "undefined"', () => {
  setLocale('ja')
  assert.equal(t('menu.resum' as MessageKey), 'menu.resum')
})

test('door instructions name the same buttons the player sees before and after the exchange', () => {
  for (const { id } of LOCALES) {
    const m = messagesFor(id)
    for (const key of ['howto.service', 'help.doors'] as const) {
      for (const action of ['door.can-open', 'door.boarding', 'door.can-close'] as const) {
        assert.ok(m[key].includes(m[action]), id + ' ' + key + ' ' + action)
      }
    }
    assert.ok(m['coach.clear'].includes(m['door.can-close']), id)
    assert.ok(m['hint.interrupt'].includes(m['door.can-close']), id)
  }
})

test('the 100 m target and the receipt identify the board, separate from the stop offset', () => {
  for (const { id } of LOCALES) {
    const m = messagesFor(id)
    const board = { es: /placa/i, en: /board/i, ja: /標識/ }[id]
    for (const key of ['lesson.target', 'hud.passBoard', 'hud.passSummary'] as const) {
      assert.match(m[key], board)
      assert.match(m[key], /100 m/)
    }
  }
})

test('counts pick their plural: the toasts no longer read «1 se quedaron»', () => {
  setLocale('es')
  assert.equal(tn('transfer.missed', 1), '1 no pudo bajar o subir')
  assert.equal(tn('transfer.missed', 14), '14 no pudieron bajar o subir')
  assert.equal(tn('skip.carried', 1), '1 quería bajar')
  assert.equal(tn('skip.carried', 3), '3 querían bajar')
  // Zero is plural in Spanish and English alike.
  assert.equal(tn('skip.carried', 0), '0 querían bajar')
  setLocale('en')
  assert.equal(tn('skip.carried', 1), '1 wanted to get off')
  // Japanese has no singular: the rules never ask for `.one`.
  setLocale('ja')
  assert.equal(tn('transfer.missed', 1), '1人が乗り降りできませんでした')
  assert.equal(tn('transfer.missed', 14), '14人が乗り降りできませんでした')
})

test('listeners hear a change once, not a re-selection, and can leave', () => {
  setLocale('en')
  const heard: string[] = []
  const off = onLocaleChange((l) => heard.push(l))
  setLocale('ja')
  setLocale('ja')
  setLocale('es')
  assert.deepEqual(heard, ['ja', 'es'])
  off()
  setLocale('en')
  assert.deepEqual(heard, ['ja', 'es'])
})

test('the Japanese says 運転士 — a 運転手 drives a bus', () => {
  // The one word a Japanese railway enthusiast checks first. Guarded here so
  // a later edit by someone working from a dictionary cannot put it back.
  const ja = messagesFor('ja')
  assert.ok(Object.values(ja).some((v) => v.includes('運転士')))
  for (const [key, value] of Object.entries(ja)) assert.ok(!value.includes('運転手'), `ja: «${key}» says 運転手`)
})

test('the game no longer calls itself a fan game, in any language', () => {
  // «Juego de fans no oficial» told a store reviewer this was derived from
  // someone else's property. It is not, and no catalogue may say so again.
  const banned = [/\bfans?\b/i, /no oficial/i, /unofficial/i, /非公式/, /ファンゲーム/]
  for (const { id } of LOCALES) {
    for (const [key, value] of Object.entries(messagesFor(id))) {
      for (const pattern of banned) assert.ok(!pattern.test(value), `${id}: «${key}» matches ${pattern}`)
    }
  }
})

test('the crew is declared fiction in every language', () => {
  // The sentence that goes ABOVE the list. Each language must actually say
  // the word, not merely have something under the key.
  const says: Record<string, RegExp> = { en: /fictional/i, es: /ficción/i, ja: /架空/ }
  for (const { id } of LOCALES) {
    const pattern = says[id]
    if (pattern) assert.match(messagesFor(id)['about.crew.fiction'], pattern, `${id}: the fiction notice does not say it`)
  }
})

test('the frame-time headline kept its Spanish wording, and follows the language', () => {
  // It moved out of PerfLog (so a store build can drop it) and into the tester
  // catalogue. Testers read this line off a phone and compare it across
  // builds: the Spanish must be the sentence it always was.
  const log = new PerfLog()
  log.start({}, { programs: 60, textures: 40, texUploads: 0 }, false)
  const frame = (frameMs: number) =>
    log.record({
      frameMs,
      renderMs: 6,
      prevTickMs: 8,
      gapMs: Math.max(0, frameMs - 8),
      draws: 100,
      tris: 400_000,
      speedKmh: 95,
      progress: 0.5,
      stationIdx: 7,
      programs: 60,
      textures: 40,
      texUploads: 0,
      shadowPass: false,
    })
  for (let i = 0; i < 90; i++) frame(16.7)
  frame(80)
  const s = log.summary
  const time = `${Math.floor(s.seconds / 60)}:${String(Math.round(s.seconds % 60)).padStart(2, '0')}`
  setLocale('es')
  assert.equal(
    perfHeadline(log),
    `${time} · ${s.meanFps} fps de media · p95 ${s.p95} ms · ${s.over50} tirones · peor ${s.maxMs} ms · máx ${s.maxDraws} draws`,
  )
  assert.equal(s.over50, 1)
  setLocale('en')
  assert.match(perfHeadline(log), / fps average · p95 /)
  setLocale('ja')
  assert.match(perfHeadline(log), /^\d+:\d\d · 平均 /)
})

test('a stop shows how far to adjust next time in the active language, without signed zero', () => {
  const prev = getLocale()
  try {
    setLocale('es')
    assert.equal(stopOffset(-0.74), '0,74 m antes')
    assert.equal(stopOffset(2.526), '2,53 m de más')
    assert.equal(stopOffset(-0.004), '0 m')
    setLocale('en')
    assert.equal(stopOffset(-1), '1.00 m short')
    setLocale('ja')
    assert.equal(stopOffset(1.02), '1.02 m超過')
  } finally {
    setLocale(prev)
  }
})
