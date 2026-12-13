import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { LOCALES } from '../src/i18n/index.ts'

// ————————————————————————————————————————————————————————————————
// The store listings (docs/tiendas/fichas.json) are written once and pasted
// into two consoles that reject a field one character too long — and Apple
// only says so after you have filled in the rest of the form. The limits, the
// locale codes of each console and the words that must never reach a listing
// are checked here, next to the game's own language list.
// ————————————————————————————————————————————————————————————————

interface Texts {
  name: string
  subtitle: string
  shortDescription: string
  promotionalText: string
  keywords: string
  description: string
}
interface Listing {
  limits: { apple: Record<string, number>; google: Record<string, number> }
  apple: { primary: string; locales: Record<string, string> }
  google: { default: string; locales: Record<string, string> }
  texts: Record<string, Texts>
}

const here = dirname(fileURLToPath(import.meta.url))
const listing = JSON.parse(readFileSync(join(here, '..', 'docs', 'tiendas', 'fichas.json'), 'utf8')) as Listing
/** Both consoles count characters, not bytes: a kanji is one. */
const len = (s: string) => [...s].length

test('fichas: cada campo cabe en el límite de su consola, en todos los idiomas', () => {
  const { apple, google } = listing.limits
  for (const [lang, t] of Object.entries(listing.texts)) {
    assert.ok(len(t.name) <= apple.name, `${lang} name ${len(t.name)} > ${apple.name}`)
    assert.ok(len(t.name) <= google.title, `${lang} title ${len(t.name)} > ${google.title}`)
    assert.ok(len(t.subtitle) <= apple.subtitle, `${lang} subtitle ${len(t.subtitle)} > ${apple.subtitle}`)
    assert.ok(len(t.promotionalText) <= apple.promotionalText, `${lang} promo ${len(t.promotionalText)} > ${apple.promotionalText}`)
    assert.ok(len(t.keywords) <= apple.keywords, `${lang} keywords ${len(t.keywords)} > ${apple.keywords}`)
    assert.ok(len(t.shortDescription) <= google.shortDescription, `${lang} short ${len(t.shortDescription)} > ${google.shortDescription}`)
    assert.ok(len(t.description) <= apple.description && len(t.description) <= google.fullDescription, `${lang} description ${len(t.description)}`)
    // Nothing empty, nothing that is only whitespace.
    for (const [field, value] of Object.entries(t)) assert.ok(value.trim().length > 0, `${lang}.${field} vacío`)
  }
})

test('fichas: las palabras clave de Apple van separadas por comas, sin espacios tras la coma y sin repetir el nombre', () => {
  for (const [lang, t] of Object.entries(listing.texts)) {
    assert.ok(!/,\s/.test(t.keywords), `${lang}: espacio tras una coma (gasta un carácter y Apple no lo necesita)`)
    const words = t.keywords.split(',')
    assert.equal(new Set(words).size, words.length, `${lang}: palabra clave repetida`)
    // Apple already indexes the name and the subtitle: repeating a word there wastes keyword space.
    const titled = (t.name + ' ' + t.subtitle).toLowerCase()
    // A script written without spaces has no word boundary to anchor on: 電車 inside ミニチュアの日本を電車で一周
    // is a repeat, and a `\p{L}`-bounded match never sees it (every neighbour is a letter). There the test is
    // plain containment, from two characters up — one kanji alone (駅) is part of too many words to mean anything.
    const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
    for (const w of words) {
      const repeated = unspaced.test(w)
        ? [...w].length >= 2 && titled.includes(w.toLowerCase())
        : w.length >= 3 && new RegExp(`(^|[^\\p{L}])${w.toLowerCase()}([^\\p{L}]|$)`, 'u').test(titled)
      assert.ok(!repeated, `${lang}: «${w}» ya está en el nombre o el subtítulo`)
    }
  }
})

test('fichas: ninguna marca ferroviaria real, ningún «fan game», ninguna promesa de «×4»', () => {
  const banned = [/\bJR\b/, /yamanote/i, /山手/, /shinkansen/i, /新幹線/, /fan[\s-]?game/i, /ファンゲーム/, /[x×]\s?4\b/i, /E235/i, /official/i, /公式/, /oficial/i]
  for (const [lang, t] of Object.entries(listing.texts)) {
    const all = Object.values(t).join('\n')
    for (const re of banned) assert.ok(!re.test(all), `${lang}: contiene ${re}`)
  }
})

test('fichas: los idiomas de cada consola existen, el principal es en-US y cada idioma del juego tiene ficha', () => {
  assert.equal(listing.apple.primary, 'en-US')
  assert.equal(listing.google.default, 'en-US')
  for (const consoleLocales of [listing.apple.locales, listing.google.locales]) {
    assert.ok('en-US' in consoleLocales)
    for (const [code, key] of Object.entries(consoleLocales)) assert.ok(listing.texts[key], `${code} apunta a «${key}», que no tiene textos`)
  }
  // Every interface language of the game has a listing in its own language, in both stores.
  for (const { id } of LOCALES) {
    assert.ok(listing.texts[id], `el idioma de interfaz «${id}» no tiene ficha`)
    assert.ok(Object.values(listing.apple.locales).includes(id), `App Store sin ficha en «${id}»`)
    assert.ok(Object.values(listing.google.locales).includes(id), `Google Play sin ficha en «${id}»`)
  }
})

test('fichas: lo que la ficha promete del idioma coincide con el juego (tres idiomas)', () => {
  assert.deepEqual(LOCALES.map((l) => l.id).sort(), ['en', 'es', 'ja'])
})
