// ————————————————————————————————————————————————————————————————
// Graphics URL flags, read ONCE at startup.
//
// Every visual change of the release candidate ships behind a flag so it can
// be compared against the image it replaces and switched off one rung at a
// time if a device probe fails. They live together here for two reasons: a
// flag parsed in the middle of a builder is a flag nobody can list, and the
// performance log has to be able to say which ones were on — two laps driven
// under different flags are not the same experiment, however alike their
// numbers look.
//
// To add a flag: a field in `GfxFlags`, its shipped value in `GFX_DEFAULTS`,
// its parsing in `parseGfxFlags`. `activeGfxFlags()` then reports it in the
// PerfLog header by itself — it lists whatever differs from the defaults.
//
// Pure on purpose (no three, no DOM at import time): PerfLog imports it and
// PerfLog is exercised under node's own test runner.
// ————————————————————————————————————————————————————————————————

export interface GfxFlags {
  /**
   * `?dpr=N` — forces the renderer's pixel ratio instead of the shipped rule
   * (`min(devicePixelRatio, 2)`). It exists to measure headroom: the same
   * probe at 2.6 on a phone that normally runs at 2 says how far the frame is
   * from the edge. A measuring tool, so it only answers in dev or tester mode;
   * `null` everywhere else, and `null` means "the shipped rule".
   */
  readonly dpr: number | null
  /**
   * `?warmup=off` skips the load-time program warm-up (see warmup.ts) and
   * leaves three to link every shader on its first draw, exactly as 0.2.3
   * did. It is the A/B for the dusk / tunnel / overcast hitches, and the
   * fuse if a device ever chokes on linking everything up front.
   */
  readonly warmup: boolean
}

/** What every player gets. A flag is "active" when it differs from this. */
export const GFX_DEFAULTS: GfxFlags = Object.freeze({ dpr: null, warmup: true })

/** Below this the picture is not the game any more; above it a phone runs out of memory before it runs out of time. */
const DPR_MIN = 0.5
const DPR_MAX = 4

/**
 * Pure parser, so the rules can be tested without a browser.
 * `tools` says whether measuring flags are honoured at all — see `gfxToolsAllowed`.
 */
export function parseGfxFlags(search: string, tools: boolean): GfxFlags {
  const params = new URLSearchParams(search)
  let dpr: number | null = null
  const rawDpr = params.get('dpr')
  if (tools && rawDpr !== null && rawDpr.trim() !== '') {
    const n = Number(rawDpr)
    // Garbage falls back to the shipped rule rather than to a guess: a typo
    // must not quietly become a third configuration nobody asked for.
    if (Number.isFinite(n) && n > 0) dpr = Math.min(DPR_MAX, Math.max(DPR_MIN, n))
  }
  // Not a measuring tool but a fuse: honoured for everyone.
  const warmup = params.get('warmup') !== 'off'
  return { dpr, warmup }
}

/**
 * Whether measuring flags are honoured: always in dev, and in a deployed
 * build only in tester mode.
 *
 * Tester mode belongs to `src/tester.ts` (`isTesterMode()`), which another
 * package of this release creates and which does not exist on this branch's
 * base. This mirrors its agreed contract READ-ONLY — never in a store build,
 * otherwise `localStorage['yamanote-tester'] === '1'` or `?tester=1` on the
 * URL — and persists nothing: remembering the switch is that module's job.
 * Once both have landed, this body becomes a call to `isTesterMode()`.
 */
export function gfxToolsAllowed(): boolean {
  if (typeof window === 'undefined') return false
  // `?.` because `import.meta.env` is a Vite injection; under plain node it
  // does not exist and a bare `.DEV` would throw on import.
  if (import.meta.env?.VITE_STORE_BUILD === '1') return false
  if (import.meta.env?.DEV) return true
  try {
    const asked = new URLSearchParams(window.location.search).get('tester')
    if (asked === '0') return false
    if (asked === '1') return true
    return window.localStorage.getItem('yamanote-tester') === '1'
  } catch {
    // Storage can throw outright (private mode, blocked cookies). No tools then.
    return false
  }
}

/** The flags this page was loaded with. Frozen: a flag that changes mid-session is a second experiment. */
export const GFX: GfxFlags = Object.freeze(
  typeof window === 'undefined' ? GFX_DEFAULTS : parseGfxFlags(window.location.search, gfxToolsAllowed()),
)

/**
 * The flags that differ from what ships, as `name=value` — the form the
 * PerfLog header carries. Generic over the fields, so a flag added above is
 * reported without anyone remembering to list it here.
 */
export function activeGfxFlags(flags: GfxFlags = GFX, defaults: GfxFlags = GFX_DEFAULTS): string[] {
  const out: string[] = []
  const a = flags as unknown as Record<string, unknown>
  const d = defaults as unknown as Record<string, unknown>
  for (const key of Object.keys(a).sort()) {
    if (a[key] !== d[key]) out.push(`${key}=${String(a[key])}`)
  }
  return out
}
