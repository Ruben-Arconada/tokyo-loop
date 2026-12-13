// ————————————————————————————————————————————————————————————————
// The shell around the game: what is on screen BEFORE there is a game, and
// what is on screen when there stops being one.
//
// Until now there was neither. index.html shipped an empty #app, the whole
// world was built synchronously inside `new Game()`, and nothing caught
// anything: a phone without WebGL 2, a builder that threw on one GPU, or an
// exception inside the animation callback all ended the same way — the page
// background, #05060a, with no text on it. To a player that is "the app does
// not open"; to a store reviewer it is a binary with an obvious technical
// problem.
//
// Three layers, from earliest to latest:
//
//  1. index.html itself — a static splash (title + loading bar, inline CSS)
//     and a small classic script that turns it into a failure message if the
//     bundle never runs at all (download failed, or an engine too old to parse
//     it). Nothing in this file can help there: this file IS the bundle.
//  2. beginBoot()…bootReady() — this module takes over from that script,
//     puts the splash line in the player's language, and removes the splash
//     once Game has rendered its first frame.
//  3. showFatalError() and the two notices — a blocking screen when the game
//     cannot continue, a dismissable line when it probably can.
//
// The styles (`boot-*`) are inline in index.html, not in style.css: they have
// to be there before any stylesheet has arrived, and still be there if it
// never does.
// ————————————————————————————————————————————————————————————————

import { readPref } from '../storage'
import {
  BOOT_MESSAGES,
  deviceLanguages,
  resolveBootLocale,
  isReportableError,
  isReportableRejection,
  describeError,
  type BootLocale,
  type BootMessages,
} from './messages'

/**
 * Who owns error reporting right now. Shared with the inline script in
 * index.html through `window.__jlBoot`, which is why it is a plain object on
 * window rather than module state: that script runs before any module exists.
 *
 *   html    the static page; the inline script reports a bundle that never ran
 *   failed  …and it did report one
 *   module  this module is running and has taken over
 *   ready   Game is built and has drawn its first frame
 */
type BootPhase = 'html' | 'failed' | 'module' | 'ready'

function bootFlag(): { phase: BootPhase } {
  const w = window as unknown as { __jlBoot?: { phase: BootPhase } }
  return (w.__jlBoot ??= { phase: 'html' })
}

/**
 * Where the game keeps the interface language the player picked (src/i18n owns
 * and writes it; this is the same key, read as a plain string so the shell
 * does not depend on the translation tables it exists to outlive).
 */
const LANGUAGE_KEY = 'yamanote-lang'

/**
 * The language of the shell's screens: the player's own choice if they made
 * one in the game, the device's otherwise.
 *
 * Asked every time, never cached. The language can be changed mid-session
 * without a reload, and these screens appear at arbitrary moments afterwards;
 * a value remembered from start-up would answer in the language the player had
 * just switched away from. It is one storage read on a path that runs a
 * handful of times per session.
 */
export function bootLocale(): BootLocale {
  // The whole ordered list, as src/i18n reads it: navigator.language is only
  // its first entry, and the game may speak the second.
  const languages = deviceLanguages(typeof navigator === 'undefined' ? undefined : navigator)
  return resolveBootLocale(readPref(LANGUAGE_KEY), languages)
}

function messages(): BootMessages {
  return BOOT_MESSAGES[bootLocale()]
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  // textContent, never innerHTML: an error message is arbitrary text.
  if (text !== undefined) node.textContent = text
  return node
}

function reloadButton(className: string): HTMLButtonElement {
  const btn = el('button', className, messages().reload)
  btn.type = 'button'
  btn.addEventListener('click', () => location.reload())
  return btn
}

// ————————————————————————————————————————————————————————————————
// Splash
// ————————————————————————————————————————————————————————————————

/**
 * First statement of main.ts. From here on the inline script in index.html
 * stands down and this module reports failures instead.
 */
export function beginBoot(): void {
  bootFlag().phase = 'module'
  // If the inline script had already given up (a stray early error), it was
  // wrong: the bundle is running. Put the splash back to "loading".
  document.getElementById('boot-splash')?.classList.remove('boot-failed')
  setBootStatus(messages().loading)
  installErrorNet()
}

/**
 * Replaces the line under the loading bar. A no-op once the splash is gone.
 *
 * The world is still built synchronously, so a status set in the middle of
 * that work is only SEEN if the caller yields a frame afterwards
 * (`await splashPainted()`); the function exists so that a later phased
 * build can report progress without learning how the splash is made.
 */
export function setBootStatus(text: string): void {
  const status = document.getElementById('boot-status')
  if (!status) return
  status.textContent = text
  status.lang = bootLocale()
}

/**
 * Resolves once the browser has had a chance to put the splash on screen.
 *
 * Needed because `new Game()` blocks the main thread for the whole build —
 * around 0.7 s on a desktop, several seconds on a modest phone. A module
 * served from cache starts executing before the first paint, so without this
 * the splash would be in the DOM and never on the glass.
 *
 * Two frames: the first callback runs BEFORE the next paint, the second after
 * it. Raced against a timer because requestAnimationFrame does not fire at all
 * in a background tab — and an automation tab is exactly that (AGENTS.md: the
 * canonical world check hung on rAF once already).
 */
export function splashPainted(maxWaitMs = 150): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    requestAnimationFrame(() => requestAnimationFrame(finish))
    window.setTimeout(finish, maxWaitMs)
  })
}

/**
 * How this launch went, for the performance log: `wait` is the time from
 * navigation until the world build began (download, parse, the frame the
 * splash is painted in), `build` the synchronous build itself — the stretch
 * during which the splash is all there is. Milliseconds; null until the game
 * is up.
 *
 * Kept because nobody had the number. The build was measured once, on a
 * desktop; what a modest phone makes of it was an estimate, and a tester's log
 * is the one channel that reaches us from a real device.
 */
let timing: { wait: number; build: number } | null = null

export function bootTiming(): { wait: number; build: number } | null {
  return timing
}

/**
 * Game is built and has rendered: hand the screen over to it.
 *
 * @param buildStartedAt `performance.now()` taken just before `new Game()`.
 */
export function bootReady(buildStartedAt?: number): void {
  bootFlag().phase = 'ready'
  if (buildStartedAt !== undefined) {
    timing = { wait: Math.round(buildStartedAt), build: Math.round(performance.now() - buildStartedAt) }
  }
  const splash = document.getElementById('boot-splash')
  if (!splash) return
  splash.classList.add('boot-done')
  // A timer, not `transitionend`: that event never fires in a hidden tab, and
  // a splash that stays in the tree keeps covering the start button.
  window.setTimeout(() => splash.remove(), 320)
}

// ————————————————————————————————————————————————————————————————
// Blocking error screen
// ————————————————————————————————————————————————————————————————

/**
 * webgl    no WebGL 2 context to be had — nothing in the game can fix it
 * start    construction threw for any other reason
 * runtime  the animation loop died mid-session
 */
export type FatalKind = 'webgl' | 'start' | 'runtime'

let fatalShown = false

/** Only asked AFTER construction has failed, to tell "no WebGL" from "a bug": a probe context costs memory a healthy start should not pay. */
export function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/**
 * Replaces everything with a readable screen: what happened, in one sentence,
 * and the one thing the player can do about it. The first call wins — after a
 * fatal error more errors follow, and they are consequences, not news.
 */
export function showFatalError(kind: FatalKind, cause?: unknown): void {
  if (fatalShown) return
  fatalShown = true
  console.error(`[boot] fatal (${kind})`, cause)
  window.clearTimeout(stuckTimer)
  hideNotice()
  document.getElementById('boot-splash')?.remove()

  const m = messages()
  const title = kind === 'webgl' ? m.webglTitle : kind === 'start' ? m.startTitle : m.runtimeTitle
  const body = kind === 'webgl' ? m.webglBody : kind === 'start' ? m.startBody : m.runtimeBody

  const screen = el('div', 'boot-screen boot-error')
  screen.lang = bootLocale()
  screen.setAttribute('role', 'alertdialog')
  screen.setAttribute('aria-modal', 'true')
  screen.setAttribute('aria-labelledby', 'boot-error-title')
  screen.setAttribute('aria-describedby', 'boot-error-body')
  // The game underneath is dead or dying; its keyboard handlers on window
  // (lever, doors, recorder) must not go on reacting to keys typed here.
  screen.addEventListener('keydown', (e) => e.stopPropagation())

  const card = el('div', 'boot-card')
  const heading = el('h1', 'boot-title', title)
  heading.id = 'boot-error-title'
  const text = el('p', 'boot-text', body)
  text.id = 'boot-error-body'
  const reload = reloadButton('boot-btn')
  // Which build, and the error in one line: enough for a screenshot from a
  // tester or a reviewer to be actionable. No stack — nobody can read one on
  // a phone, and it is in the console for whoever can.
  const detail = [`v${__APP_VERSION__} · ${__APP_COMMIT__}`, describeError(cause)].filter(Boolean).join(' · ')
  card.append(heading, text, reload, el('p', 'boot-detail', detail))
  screen.append(card)
  document.body.append(screen)
  reload.focus()
}

// ————————————————————————————————————————————————————————————————
// Notices — one line across the top, for things the game can survive
// ————————————————————————————————————————————————————————————————

type NoticeKind = 'graphics' | 'error'

let noticeEl: HTMLDivElement | null = null
let noticeText: HTMLSpanElement | null = null
let noticeKind: NoticeKind | null = null

function hideNotice(): void {
  noticeEl?.remove()
  noticeEl = null
  noticeText = null
  noticeKind = null
}

function showNotice(kind: NoticeKind, text: string): void {
  hideNotice()
  const m = messages()
  const box = el('div', 'boot-notice')
  box.lang = bootLocale()
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status')
  const span = el('span', 'boot-notice-text', text)
  box.append(span, reloadButton('boot-notice-btn'))
  if (kind === 'error') {
    const close = el('button', 'boot-notice-btn boot-notice-x', '×')
    close.type = 'button'
    close.setAttribute('aria-label', m.dismiss)
    close.addEventListener('click', () => hideNotice())
    box.append(close)
  }
  document.body.append(box)
  noticeEl = box
  noticeText = span
  noticeKind = kind
}

/** How long a lost context may stay lost, with the page VISIBLE, before we stop promising it is coming back. */
const GRAPHICS_STUCK_MS = 6000
let stuckTimer = 0
let stuckWatchInstalled = false

function armStuckTimer(): void {
  window.clearTimeout(stuckTimer)
  // Only visible time counts. Phones drop the context while the app is in the
  // background and restore it on return; a timer that ran out behind the lock
  // screen would greet the player with "it did not come back" before the
  // browser had even tried.
  if (document.hidden) return
  stuckTimer = window.setTimeout(() => {
    if (noticeKind === 'graphics' && noticeText) noticeText.textContent = messages().graphicsStuck
  }, GRAPHICS_STUCK_MS)
}

/** The WebGL context was lost. Says so, offers a reload, and escalates if the browser does not restore it. */
export function graphicsLost(): void {
  if (fatalShown) return
  showNotice('graphics', messages().graphicsLost)
  if (!stuckWatchInstalled) {
    stuckWatchInstalled = true
    document.addEventListener('visibilitychange', () => {
      if (noticeKind === 'graphics') armStuckTimer()
    })
  }
  armStuckTimer()
}

/** The context is back and the game has put its own GL state back on it. */
export function graphicsRestored(): void {
  window.clearTimeout(stuckTimer)
  if (noticeKind === 'graphics') hideNotice()
}

// ————————————————————————————————————————————————————————————————
// The global net
// ————————————————————————————————————————————————————————————————

let errorNoticeShown = false

function onUncaught(cause: unknown): void {
  if (fatalShown) return
  // NEVER fatal from here, not even while the splash is still up. The two
  // failures that do end a session are reported by the code that owns them:
  // main.ts catches a build that threw, and Game reports a loop that died.
  // Whatever reaches this net is by construction something else — and while
  // the splash waits for its frame, "something else" is not ours at all (a
  // script injected into the page by an extension, say). This used to answer
  // that with the «could not start» screen, and then the game built perfectly
  // well underneath it: a working start button behind a wall telling the
  // player to reload.
  //
  // So: one handler gave up, the loop is probably still turning. Ending the
  // session over it would do more damage than the error did — say it once,
  // offer the reload, and get out of the way. (Raised during the splash, the
  // notice simply sits under it and is there when the splash goes.)
  console.error('[boot] uncaught', cause)
  if (errorNoticeShown || noticeKind === 'graphics') return
  errorNoticeShown = true
  showNotice('error', messages().errorNotice)
  window.setTimeout(() => {
    if (noticeKind === 'error') hideNotice()
  }, 12000)
}

function installErrorNet(): void {
  // Bubble phase on purpose: resource load failures (an icon, an audio clip)
  // only reach window while CAPTURING, and a missing icon is not a crash.
  window.addEventListener('error', (e) => {
    if (isReportableError(e, location.origin)) onUncaught(e.error ?? e.message)
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (isReportableRejection(e.reason)) onUncaught(e.reason)
  })
}
