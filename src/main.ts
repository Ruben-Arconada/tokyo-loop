import './style.css'
import './ui/cabDesk.css'
import './ui/analog.css'
import './ui/enamel.css'
import * as THREE from 'three'
import { Game } from './game/Game'
import { GFX } from './game/gfxFlags'
import { audio } from './audio/AudioEngine'
import {
  worldFingerprint,
  fingerprintDiff,
  semanticFingerprint,
  semanticDiff,
  tagGroup,
  describeScenario,
  isCanonicalScenario,
  CANONICAL_SCENARIO,
} from './game/worldHash'
import { WORLD_SEED } from './game/Rng'
import { SEASONS } from './game/Seasons'
import { compareToReference, summariseReferences, CAPTURE_RECIPE } from './game/worldReferences'
import { beginBoot, bootReady, splashPainted, hasWebGL2, showFatalError } from './boot'

// From this line on, failures are ours to report: the inline script in
// index.html (which covers a bundle that never ran at all) stands down, and
// the global error net is installed before anything below can throw.
beginBoot()
document.documentElement.classList.toggle('finish-055', GFX.polish)

/**
 * Builds the game behind the splash and hands the screen over.
 *
 * Construction is synchronous and long — the whole ring is built in Game's
 * constructor — so the two things this adds around it are the two things that
 * were missing: a frame for the splash to be painted in BEFORE the main
 * thread disappears into the build, and a net underneath for when the build
 * does not come back.
 */
async function boot(): Promise<void> {
  // Skipped when nobody can see a splash anyway. That is not only a saving:
  // `?canon&checkWorld` runs in automation tabs where requestAnimationFrame is
  // frozen (AGENTS.md), and with no `await` on the way the constructor and the
  // check below still run synchronously, exactly as they always have.
  const unattended = document.hidden || (import.meta.env.DEV && new URLSearchParams(location.search).has('checkWorld'))
  if (!unattended) await splashPainted()

  // Since navigation: everything before this instant was download, parse and
  // the splash frame; everything from here to bootReady() is the build.
  const buildStartedAt = performance.now()
  let game: Game
  try {
    game = new Game(document.querySelector<HTMLDivElement>('#app')!)
  } catch (err) {
    // three throws when it cannot get a WebGL 2 context; so does any builder
    // with a bug. Asked only now, on the failure path — which one was it?
    showFatalError(hasWebGL2() ? 'start' : 'webgl', err)
    // Never swallowed in development: the budget reports throw there ON
    // PURPOSE (AGENTS.md, rule 8), and the world check depends on the failure
    // being loud. Rethrown, it reaches the console with its real stack.
    if (import.meta.env.DEV) throw err
    return
  }
  bootReady(buildStartedAt)
  if (import.meta.env.DEV) exposeDevHandles(game)
}

boot().catch((err) => {
  showFatalError('start', err)
  if (import.meta.env.DEV) throw err
})

// Dev-only handles so tooling (and curious devs) can poke the running game
// from the console; stripped from production builds (the only call is behind
// import.meta.env.DEV, so the whole function is dropped).
function exposeDevHandles(game: Game) {
  ;(window as unknown as Record<string, unknown>).__game = game
  ;(window as unknown as Record<string, unknown>).__THREE = THREE
  // Browser automation runs in an isolated JS world on some engines, so the
  // ordinary console handles above are not always reachable. A read-only DOM
  // report gives auditors the real post-build budgets without adding a
  // production byte or inventing a duplicate scene in a unit test.
  document.documentElement.dataset.art021 = JSON.stringify({
    static: game.artReport,
    hybrid: game.passengerArtReport,
  })
  document.documentElement.dataset.art023 = JSON.stringify(game.art023Report)
  // The corridor's design budget (vegContract.ts); `null` under ?corridor=off.
  // Live counts: `__game.trackside.stats()`.
  document.documentElement.dataset.vegcorridor = JSON.stringify(game.trackside?.report ?? null)
  // RC2 station shells: per station the real post-merge LOD0/LOD1 cost and the
  // contract's verdict, plus what each legacy pool gave up (StationKit.ts).
  document.documentElement.dataset.stationkit = JSON.stringify(game.stationKitReport)
  // The audio singleton has no other reachable handle, and every sound in the
  // game is synthesized — reading gain nodes from the console is the only way
  // to check a mix without ears on the device.
  ;(window as unknown as Record<string, unknown>).__audio = audio
  // Determinism check: `__worldHash()` fingerprints the generated world so two
  // loads can be compared as DATA. Screenshots can't do this job — WebGL
  // output varies with GPU, driver and antialiasing even when the world is
  // identical. `?seed=` deals a different one.
  //
  // Both hashes are taken WITH the scenario (seed + season + weather + auto)
  // and shout when it is not the canonical one — a reference captured on a
  // profile left in winter is a different number, and the only thing worse
  // than no reference is one that looks right.
  const warnIfOffCanon = () => {
    if (isCanonicalScenario(game.scenario)) return
    console.warn(
      `[worldHash] Escenario NO canónico: ${describeScenario(game.scenario)}.\n` +
        `Canónico: ${describeScenario(CANONICAL_SCENARIO)}. Recarga con ?canon para fijarlo — ` +
        `este hash NO se puede comparar con las referencias del repo.`,
    )
  }
  ;(window as unknown as Record<string, unknown>).__worldHash = () => {
    warnIfOffCanon()
    return worldFingerprint(game.scene, game.scenario)
  }
  ;(window as unknown as Record<string, unknown>).__fingerprintDiff = fingerprintDiff
  // The partition-blind twin: `__semanticHash()` groups instances by the name
  // their builder declares and hashes each group as an unordered SET, so
  // splitting a pool across sectors leaves it unchanged. That is the check
  // sectorising has to pass — the structural hash above cannot answer it.
  ;(window as unknown as Record<string, unknown>).__semanticHash = () => {
    warnIfOffCanon()
    return semanticFingerprint(game.scene, game.scenario)
  }
  ;(window as unknown as Record<string, unknown>).__semanticDiff = semanticDiff
  // Raw handles so the harness can hash a SYNTHETIC scene: the partition
  // tests build the same instances split 1/2/8 ways and demand one answer.
  ;(window as unknown as Record<string, unknown>).__semanticOf = semanticFingerprint
  ;(window as unknown as Record<string, unknown>).__tag = tagGroup
  ;(window as unknown as Record<string, unknown>).__seed = WORLD_SEED
  // `__artworkHash()` / `__artworkDiff(a, b)` — the world hash's blind spot:
  // what is PAINTED on the textures. Imported on demand from inside this block
  // so the module cannot reach a production build; `?artworkHash` for automation.
  void import('./dev/artworkHash').then((m) => m.installArtworkHash(game.scene))

  // `__checkWorld()` — the whole verification in one call: walks the four
  // seasons, hashes each, and compares against the table baked into
  // worldReferences.ts. This is the browser half of the check (the partition
  // properties themselves are a real test, in test/worldHash.test.ts); it
  // lives here because building the actual world needs canvas and GL, which
  // a node runner has not got.
  ;(window as unknown as Record<string, unknown>).__checkWorld = () => {
    if (!isCanonicalScenario(game.scenario)) {
      console.error(
        `[worldHash] ${describeScenario(game.scenario)} no es el escenario canónico. ${CAPTURE_RECIPE}`,
      )
      return null
    }
    const before = game.scenario.season
    const results = SEASONS.map((s) => {
      game.setSeasonForCapture(s.id)
      return compareToReference(s.id, semanticFingerprint(game.scene).total, worldFingerprint(game.scene).total)
    })
    // Put the world back the way it was found, so a check is never a change.
    game.setSeasonForCapture(before)
    const summary = summariseReferences(results)
    document.documentElement.dataset.worldCheck = JSON.stringify({ results, summary })
    console.table(results)
    console.log(summary)
    return results
  }

  // `?canon&checkWorld` is the automation-friendly twin of typing
  // `__checkWorld()` by hand. Game's constructor has already built the whole
  // scene synchronously, so run it now: requestAnimationFrame is deliberately
  // NOT used because background automation tabs can freeze rAF indefinitely
  // and leave data-world-check empty.
  if (new URLSearchParams(location.search).has('checkWorld')) {
    ;((window as unknown as Record<string, unknown>).__checkWorld as () => unknown)()
  }

  // The capture harness and the cost instruments: `__pose()`, `__shot()`,
  // `__stats()`, `__measure()` and their `?pose=…` URL twin (src/dev/).
  //
  // Loaded with a dynamic import from INSIDE this block, so the production
  // bundle gets neither the code nor an empty chunk for it. The price is that
  // the handles appear a tick after the page loads rather than with it, so
  // the promise is published too: automation does `await window.__harness`
  // before its first call, or waits for data-capture-harness="ready" on
  // <html>. Like `?checkWorld` above, nothing in there waits on a frame
  // callback — it runs in tabs whose requestAnimationFrame never fires.
  ;(window as unknown as Record<string, unknown>).__harness = import('./dev/captureHarness').then((m) => m.installCaptureHarness(game))
}

// PWA: register the service worker only on the deployed build — in dev it
// would fight Vite's module server and cache stale HMR chunks. And never in
// the store build: inside a native wrapper the files are already in the
// package, so a worker would only add a second cache between the player and
// the version the store just installed.
//
// Deliberately OUTSIDE boot() and its try/catch: a build that fails to start
// must still be able to register the worker that will fetch the next one.
if (import.meta.env.PROD && import.meta.env.VITE_STORE_BUILD !== '1' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
