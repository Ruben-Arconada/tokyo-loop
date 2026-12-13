/**
 * Which cab framing the player sees: the CLASSIC one (today's lens, exactly)
 * or the WIDE one (design meeting 4, D4-1) — a tighter lens and a view offset
 * that crop the cab's header down to the visor's lip, so the windscreen and
 * everything built outside it take more of the frame. Same eye, same glass,
 * same cab: it is a crop, not a move.
 *
 * The state lives here and not in framing.ts, which stays pure and is tested
 * under node. It follows quality.ts: resolved once, at import, from
 *
 *   1. `?cabview=classic|wide` (GFX.cabView ≠ 'auto')  → source 'url'. Never saved.
 *   2. `?canon`                                         → 'classic', source 'canon'.
 *      Every capture, cost table and world check is taken with it; a browser
 *      somebody once left in 'wide' must not hand back a different frame.
 *   3. the player's choice in Pause, `yamanote-cab-view` → source 'pref'.
 *   4. nothing                                          → 'wide', source 'default'.
 *
 * Unlike the quality level, a change applies at once: the lens is re-solved
 * on a `yamanote-cabview` event (Game listens), with no `renderer.setSize`
 * and no new program — the projection matrix is the whole of it.
 *
 * Which of the two is the default is Rubén's decision. Changing it is ONE
 * constant, `DEFAULT_VIEW` below (the fallback of the stored preference).
 * `GFX_DEFAULTS.cabView` in gfxFlags.ts is 'auto' — "no choice in the URL" —
 * and is not a default view: leave it as it is.
 */
import { GFX } from './gfxFlags.ts'
import { readEnumPref, writePref } from '../storage.ts'
import type { CabInstrumentExtent } from './framing.ts'

export type CabView = 'classic' | 'wide'
export type CabViewSource = 'url' | 'canon' | 'pref' | 'default'

/** Stored preference. Shared-origin storage, hence the project prefix. */
export const CAB_VIEW_KEY = 'yamanote-cab-view'
export const CAB_VIEWS: readonly CabView[] = Object.freeze(['classic', 'wide'])
/** Fired on `window` when the view changes; Game re-solves the lens on it. */
export const CAB_VIEW_EVENT = 'yamanote-cabview'

// The public view gives the gauges the full vertical space. The diagnostic
// lens and an explicit choice of Classic stay untouched.
const DEFAULT_VIEW: CabView = 'wide'

/**
 * The resolution, pure: what a load with this URL, this URL flag and this
 * stored string runs with. `stored` is read through storage.ts, so a bogus
 * value (a renamed id, a neighbour on the shared origin) is already the fallback.
 */
export function resolveCabView(search: string, urlView: 'auto' | CabView, stored: CabView | null): { view: CabView; source: CabViewSource } {
  if (urlView !== 'auto') return { view: urlView, source: 'url' }
  if (new URLSearchParams(search).has('canon')) return { view: 'classic', source: 'canon' }
  if (stored) return { view: stored, source: 'pref' }
  return { view: DEFAULT_VIEW, source: 'default' }
}

/** The stored choice, or null when there is none (or it is not one of ours). */
function readStored(): CabView | null {
  const v = readEnumPref<CabView | ''>(CAB_VIEW_KEY, [...CAB_VIEWS, ''], '')
  return v === '' ? null : v
}

let current: { view: CabView; source: CabViewSource } =
  typeof window === 'undefined'
    ? { view: 'classic', source: 'default' }
    : resolveCabView(import.meta.env?.DEV ? window.location.search : '', GFX.cabView, readStored())

/** The view in force right now. 'classic' under node. */
export function getCabView(): CabView {
  return current.view
}

/** Where the view in force came from: 'url', 'canon', 'pref' or 'default'. */
export function getCabViewSource(): CabViewSource {
  return current.source
}

/**
 * The player's choice from Pause. Applies at once (the event) and is stored,
 * unless the view came from the URL: a link that says `?cabview=` is an A/B or
 * a tester's comparison, and must leave the browser's own choice as it found
 * it — so the pick then lasts for this load only.
 */
export function setCabView(view: CabView): void {
  if (!CAB_VIEWS.includes(view)) return
  const fromUrl = current.source === 'url'
  if (!fromUrl) writePref(CAB_VIEW_KEY, view)
  current = { view, source: fromUrl ? 'url' : 'pref' }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CAB_VIEW_EVENT))
}

/** Tests only: re-run the resolution as a fresh load would. */
export function _resetCabViewForTest(search: string, urlView: 'auto' | CabView): void {
  current = resolveCabView(search, urlView, readStored())
}

// ── The cab's mandatory instruments, as the lens sees them ──────────────────
//
// CabInterior exports CAB_INSTRUMENT_EXTENT and hands it in here as it does
// so; framing.ts takes it from its input or, failing that, from here. That
// keeps framing.ts free of three (CabInterior is three through and through)
// and keeps Game's call to the solver as it was.
let instruments: CabInstrumentExtent | null = null

export function provideCabInstruments(extent: CabInstrumentExtent): CabInstrumentExtent {
  instruments = extent
  return extent
}

export function cabInstruments(): CabInstrumentExtent | null {
  return instruments
}
