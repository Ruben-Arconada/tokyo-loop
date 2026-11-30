// ————————————————————————————————————————————————————————————————
// The only door to localStorage.
//
// Every preference used to be read with a bare `localStorage.getItem(...)`,
// several of them in FIELD INITIALISERS of Game. That has two failure modes,
// and both ended in a screen with nothing on it:
//
//  · Storage that is not there. With site data blocked (Safari and Chrome
//    «block all cookies», a sandboxed iframe) merely touching the
//    `localStorage` property throws SecurityError, and a WebView with DOM
//    storage off hands back null. A field initialiser that throws aborts
//    `new Game()` before a single element is mounted.
//  · Storage that is full. The whole origin shares one quota (see AGENTS.md:
//    every project lives under ruben-arconada.github.io), and a setItem that
//    throws QuotaExceededError from inside the animation callback stops the
//    loop for good — three calls the callback BEFORE re-requesting the frame.
//
// So nothing in here throws, ever: a read that cannot happen answers with the
// fallback, a write that cannot happen answers `false`. The game then simply
// runs on its defaults and forgets them on reload, which is the correct
// behaviour for a browser that was told not to remember anything.
//
// The typed readers VALIDATE as well. A stored value is input, not state: an
// id renamed by a later version, a hand edit, or a neighbour on the shared
// origin can leave a string here that is no season, and `find(...)!` on it
// used to throw on every single launch because the bad value stays stored.
//
// Keys keep their `yamanote-` prefix (shared origin, again). This module does
// not add it for you: the key written here must stay byte-identical to the one
// existing players already have on their phones.
//
// No DOM or three import at the top level — test/storage.test.ts runs this
// under node, where `localStorage` does not exist until the test provides one.
// ————————————————————————————————————————————————————————————————

/** The store, or null when the platform will not give us one. Never throws. */
function store(): Storage | null {
  try {
    // The property ACCESS is what throws when storage is blocked — which is
    // why this cannot be a module-level constant.
    return (globalThis as { localStorage?: Storage | null }).localStorage ?? null
  } catch {
    return null
  }
}

/** The raw stored string; `fallback` (null unless given) when absent or unreadable. */
export function readPref(key: string): string | null
export function readPref(key: string, fallback: string): string
export function readPref(key: string, fallback: string | null = null): string | null {
  try {
    return store()?.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

/** Stores a value. Returns whether it actually landed — callers may ignore it, none may crash on it. */
export function writePref(key: string, value: string): boolean {
  try {
    const s = store()
    if (!s) return false
    s.setItem(key, value)
    return true
  } catch {
    // Quota, private mode, or a store that vanished mid-session.
    return false
  }
}

export function removePref(key: string): void {
  try {
    store()?.removeItem(key)
  } catch {
    // Nothing to do: a key we cannot remove is a key we cannot read either.
  }
}

/** One of a closed set of ids. Anything else stored there — including nothing — is the fallback. */
export function readEnumPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const raw = readPref(key)
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

/** A '1' / '0' switch. Only those two strings decide; anything else keeps the default. */
export function readFlagPref(key: string, fallback: boolean): boolean {
  const raw = readPref(key)
  return raw === '1' ? true : raw === '0' ? false : fallback
}

/**
 * A stored tally (the best score). `Number('x')` is NaN, and `score > NaN` is
 * false for every score there is — one corrupt value and the record could
 * never be beaten again. Negative and infinite are no tally either.
 */
export function readCountPref(key: string, fallback = 0): number {
  const raw = readPref(key)
  if (raw === null || raw.trim() === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}
