// ————————————————————————————————————————————————————————————————
// Tester mode: who gets to see the lab tools.
//
// The pause menu used to offer everyone a frame-time recorder, two automated
// probes that take the train away from you for up to six minutes, and a
// button to copy a log holding your user agent and GPU. Those tools are how
// this game gets certified on a real phone, so they stay — but they are a
// workbench, not a feature, and a player (or a store reviewer) has no
// business finding them.
//
// Three tiers, in this order:
//
//  1. STORE BUILD (`VITE_STORE_BUILD=1` at build time): never. And not merely
//     switched off — Vite replaces the flag with a literal, so every branch
//     guarded by it is deleted from the bundle. A binary sent for review must
//     not contain a dormant switch; both stores say so in as many words.
//  2. DEV SERVER: always, so nobody has to remember a flag to do their job.
//     `?tester=0` turns it off for one load, to look at the menu a player gets.
//  3. THE DEPLOYED WEB BUILD: off, until `?tester=1` is opened once. That is
//     remembered on the device, so an installed PWA keeps its tools without
//     the URL; `?tester=0` forgets it again.
//
// Every caller writes `import.meta.env.VITE_STORE_BUILD !== '1' &&
// isTesterMode()` — both halves. The first is what the bundler can see and
// prune by; the second is the runtime answer. Hiding the flag inside this
// function alone would leave the guarded code in the store bundle, reachable
// by nothing but still there.
// ————————————————————————————————————————————————————————————————

/** Shared origin (see AGENTS.md): prefixed like every other key of this game. */
const TESTER_KEY = 'yamanote-tester'

export interface TesterInputs {
  /** `import.meta.env.DEV`. */
  dev: boolean
  /** The raw `?tester=` value, or null when the parameter is absent. */
  query: string | null
  /** What `yamanote-tester` holds on this device, or null. */
  stored: string | null
}

export interface TesterDecision {
  on: boolean
  /** What to write back: true stores the flag, false clears it, null leaves storage alone. */
  remember: boolean | null
}

/**
 * The decision, with nothing read from the environment — so it can be tested.
 *
 * Only `1` and `0` mean anything in the URL. Any other value is ignored
 * rather than read as "on": `?tester=` with a typo must not hand out the tools.
 */
export function decideTesterMode({ dev, query, stored }: TesterInputs): TesterDecision {
  if (query === '1') return { on: true, remember: true }
  if (query === '0') return { on: false, remember: false }
  return { on: dev || stored === '1', remember: null }
}

let decided: boolean | null = null

/** Are the tester tools available in this session? Decided once: nothing it reads can change without a reload. */
export function isTesterMode(): boolean {
  if (import.meta.env.VITE_STORE_BUILD === '1') return false
  if (decided !== null) return decided
  let query: string | null = null
  let stored: string | null = null
  // Each read on its own: storage can throw (private mode, blocked site data)
  // and that must not cost a tester the URL flag, nor a player the game.
  try {
    query = new URLSearchParams(window.location.search).get('tester')
  } catch {
    // No location to read — treated as no parameter.
  }
  try {
    stored = localStorage.getItem(TESTER_KEY)
  } catch {
    // Unreadable storage is the same as an empty one.
  }
  const decision = decideTesterMode({ dev: import.meta.env.DEV, query, stored })
  if (decision.remember !== null) {
    try {
      if (decision.remember) localStorage.setItem(TESTER_KEY, '1')
      else localStorage.removeItem(TESTER_KEY)
    } catch {
      // The flag still holds for this load; it just will not be remembered.
    }
  }
  decided = decision.on
  return decided
}

// ————————————————————————————————————————————————————————————————
// The way in for an INSTALLED app.
//
// `?tester=1` works in a browser tab. A PWA on a home screen opens its
// `start_url`, which carries no query — and on iOS it does not share storage
// with Safari, so a flag remembered in the tab is not there either. The phone
// the game is certified on could not reach its own probes.
//
// So: seven taps on the build stamp of the About screen, inside four seconds,
// flip the flag and reload. Not discoverable by accident, harmless if found
// (it shows a workbench), and absent from the store build like everything
// else here.
// ————————————————————————————————————————————————————————————————

export const TESTER_TAPS = 7
export const TESTER_TAP_WINDOW_MS = 4000

/**
 * One more tap at `now` on top of `taps` (the times kept so far, mutated in
 * place): true when it completes the gesture. Pure apart from the array, so
 * the rhythm can be tested without a DOM.
 */
export function tapCompletesGesture(taps: number[], now: number): boolean {
  taps.push(now)
  while (taps.length > 0 && now - taps[0] > TESTER_TAP_WINDOW_MS) taps.shift()
  if (taps.length < TESTER_TAPS) return false
  taps.length = 0
  return true
}

/** Arms the gesture on the About screen's build stamp. A no-op in the store build. */
export function armTesterGesture(target: Element | null): void {
  if (import.meta.env.VITE_STORE_BUILD === '1' || !target) return
  const taps: number[] = []
  target.addEventListener('click', () => {
    if (!tapCompletesGesture(taps, performance.now())) return
    try {
      if (isTesterMode()) localStorage.removeItem(TESTER_KEY)
      else localStorage.setItem(TESTER_KEY, '1')
    } catch {
      // Storage refused: nothing would survive the reload, so do not reload.
      return
    }
    // The tools are wired when the UI is built (and `isTesterMode` is decided
    // once per load): a reload is the honest way to apply the change. Without
    // the query, or `?tester=0` in the URL would switch them straight back off.
    window.location.replace(window.location.pathname)
  })
}

