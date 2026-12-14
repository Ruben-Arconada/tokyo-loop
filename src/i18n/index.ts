// ————————————————————————————————————————————————————————————————
// Interface languages.
//
// The game shipped in Spanish only, with ~200 strings written straight into
// the templates. That closed every market but one for a game whose natural
// audience is in Japan, so the text now lives in catalogues keyed by name and
// the screen asks `t()` for it.
//
// ADDING A LANGUAGE is one file and one line: write `xx.ts` typed as
// `Messages` (the compiler lists every key you still owe) and register it in
// REGISTRY below. The selector, the detection and the test pick it up from
// there — nothing else names the languages.
//
// This module is pure at import time: no window, no document, no storage
// until a function is called, and each of those is guarded. That is what lets
// node's test runner import it — and PerfLog and Schedule with it, which are
// game code that the tests already exercise.
//
// The interface language does not change the signs painted into the 3D
// world (station boards, cab legends, destination roll) or romaji names.
// ————————————————————————————————————————————————————————————————

// Explicit `.ts`: node's runner will not guess an extension, and this module
// is reached from tests through PerfLog.
import { en, type Messages, type MessageKey } from './en.ts'
import { ja } from './ja.ts'
import { es } from './es.ts'

export type { Messages, MessageKey }

/**
 * `name` is the language's own name for itself — a selector that lists
 * 日本語 as "Japonés" is no use to the one person who needs it. `heading` is
 * its word for "language", for the same reason: the selector's title has to
 * be readable in whatever language the interface is currently stuck in.
 */
const REGISTRY = {
  en: { name: 'English', heading: 'Language', messages: en },
  ja: { name: '日本語', heading: '言語', messages: ja },
  es: { name: 'Español', heading: 'Idioma', messages: es },
} satisfies Record<string, { name: string; heading: string; messages: Messages }>

export type Locale = keyof typeof REGISTRY

/** Where every unknown language lands, and what a missing string falls back to. */
export const FALLBACK_LOCALE: Locale = 'en'

export const LOCALES: readonly { id: Locale; name: string }[] = (Object.keys(REGISTRY) as Locale[]).map((id) => ({
  id,
  name: REGISTRY[id].name,
}))

/** A language's whole catalogue. For the tests, which walk LOCALES so a newly registered language is checked without being named. */
export function messagesFor(locale: Locale): Messages {
  return REGISTRY[locale].messages
}

/** «Language · 言語 · Idioma» — the one title that is never in a single language. */
export const LANGUAGE_HEADING: string = (Object.keys(REGISTRY) as Locale[]).map((id) => REGISTRY[id].heading).join(' · ')

/** Shared origin (see AGENTS.md): every key this game stores wears the prefix. */
const STORAGE_KEY = 'yamanote-lang'

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(REGISTRY, value)
}

/**
 * Picks the interface language.
 *
 * A saved choice wins outright — the player said so. Otherwise the browser's
 * list is walked IN ORDER and the first language we have is taken, by primary
 * subtag only: `ja-JP` is Japanese, `es-419` and `es-MX` are Spanish, `en-GB`
 * is English. Order matters because the list is a ranking: someone on
 * `['fr-CA', 'es-MX', 'en']` reads Spanish better than English and has told
 * the browser so.
 *
 * Anything else is English, not Spanish: English is what a player in Germany
 * or Korea can get by in, and it is the language both store listings fall
 * back to.
 */
export function resolveLocale(preferred: readonly string[], saved?: string | null): Locale {
  if (isLocale(saved)) return saved
  for (const tag of preferred) {
    if (typeof tag !== 'string') continue
    const primary = tag.trim().toLowerCase().split(/[-_]/)[0]
    if (isLocale(primary)) return primary
  }
  return FALLBACK_LOCALE
}

export type Vars = Record<string, string | number>

const PLACEHOLDER = /\{(\w+)\}/g

/** Fills `{name}` slots. An unknown slot is left as written, so a typo shows up on screen instead of as "undefined". */
export function interpolate(message: string, vars?: Vars): string {
  if (!vars) return message
  return message.replace(PLACEHOLDER, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  )
}

let current: Locale | null = null
let plural: Intl.PluralRules | null = null
const listeners = new Set<(locale: Locale) => void>()

function readSaved(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY)
  } catch {
    // Storage can throw outright (Safari private mode, a blocked cookie
    // jar). Not remembering the language is fine; not starting is not.
    return null
  }
}

function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return []
  if (navigator.languages?.length) return navigator.languages
  return navigator.language ? [navigator.language] : []
}

/**
 * `<html lang>` follows the interface. It is not cosmetic: it is what makes a
 * screen reader pick the right voice, and what makes a phone with no Japanese
 * locale draw kanji with Japanese glyph shapes instead of the Chinese ones
 * that share their code points. The fixed Japanese snippets (the title, the
 * 日本語 buttons) carry their own lang="ja" and are not affected.
 */
function syncDocument(locale: Locale) {
  if (typeof document !== 'undefined') document.documentElement.lang = locale
}

/** The active language. Decided on first use rather than at import — see the header. */
export function getLocale(): Locale {
  if (current === null) {
    current = resolveLocale(browserLanguages(), readSaved())
    syncDocument(current)
  }
  return current
}

/**
 * Switches language and tells everyone who draws text. Always persists, even
 * when nothing changes: tapping the language you are already reading turns a
 * guess from the browser into a decision, and it should then survive the
 * browser's list changing under it.
 */
export function setLocale(locale: Locale): void {
  const changed = locale !== getLocale()
  current = locale
  plural = null
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // Same as readSaved: the switch still happens, it just does not outlive the tab.
  }
  syncDocument(locale)
  if (!changed) return
  // Copied first: a listener may unsubscribe itself while being called.
  for (const cb of [...listeners]) cb(locale)
}

/** Runs `cb` after every language change. Returns the unsubscribe. */
export function onLocaleChange(cb: (locale: Locale) => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/**
 * The text for `key` in the active language.
 *
 * `tsc` guarantees every catalogue has every key, so the two fallbacks only
 * ever matter for a key that reached here as a plain string (a `data-i18n`
 * attribute): English first, and failing that the key itself — a visible
 * `menu.resum` is a bug report, a blank button is a mystery.
 */
export function t(key: MessageKey, vars?: Vars): string {
  const message: string | undefined = REGISTRY[getLocale()].messages[key] ?? en[key]
  return interpolate(message ?? key, vars)
}

/** The stem of every `.one` / `.other` pair in the catalogue. */
export type PluralKey = { [K in MessageKey]: K extends `${infer Stem}.other` ? Stem : never }[MessageKey]

/**
 * `t()` for a count. The old toasts concatenated a number and a fixed plural
 * — «1 se quedaron con las puertas cerradas» — which was already wrong in
 * the one language they were written in. The category comes from the
 * platform's own plural rules, `{n}` is filled with the count, and a language
 * that does not use a category (Japanese has only `other`) never has it asked
 * for.
 */
export function tn(key: PluralKey, n: number, vars?: Vars): string {
  let category = n === 1 ? 'one' : 'other'
  if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
    plural ??= new Intl.PluralRules(getLocale())
    category = plural.select(n)
  }
  const exact = `${key}.${category}`
  const chosen = (Object.prototype.hasOwnProperty.call(en, exact) ? exact : `${key}.other`) as MessageKey
  return t(chosen, { ...vars, n })
}

/** The train's signed error is positive beyond the stop marker. Show the
 * same centimetre resolution as the passport, including at the loop seam. */
export function stopOffset(error: number): string {
  const cm = Math.round(Math.abs(error) * 100)
  if (cm === 0) return '0 m'
  const distance = (cm / 100).toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return t(error < 0 ? 'stop.short' : 'stop.past', { distance })
}
