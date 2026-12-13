import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BOOT_MESSAGES,
  deviceLanguages,
  pickBootLocale,
  resolveBootLocale,
  isReportableError,
  isReportableRejection,
  describeError,
  type BootLocale,
  type BootMessages,
} from '../src/boot/messages.ts'
import { ScreenWakeLock, type WakeLockSentinelLike } from '../src/boot/wakeLock.ts'
// Only the TEST may join the two: the shell itself must not depend on src/i18n.
import { resolveLocale } from '../src/i18n/index.ts'

// ————————————————————————————————————————————————————————————————
// The boot shell's pure parts: which language the failure screens speak,
// which uncaught errors are worth showing a player, the wake lock's three
// rules, and the inline watchdog of index.html.
// ————————————————————————————————————————————————————————————————

test('navigator.language picks one of the three, English for everything else', () => {
  assert.equal(pickBootLocale('ja'), 'ja')
  assert.equal(pickBootLocale('ja-JP'), 'ja')
  assert.equal(pickBootLocale('es-419'), 'es')
  assert.equal(pickBootLocale('ES_es'), 'es')
  assert.equal(pickBootLocale('en-GB'), 'en')
  assert.equal(pickBootLocale('fr-FR'), 'en')
  // Some WebViews report nothing at all.
  assert.equal(pickBootLocale(''), 'en')
  assert.equal(pickBootLocale(undefined), 'en')
  assert.equal(pickBootLocale(null), 'en')
  // A whole subtag, not a prefix: Estonian is not Spanish.
  assert.equal(pickBootLocale('et-EE'), 'en')
  assert.equal(pickBootLocale('est'), 'en')
})

test('the language chosen in the game outranks the device, and only a real choice counts', () => {
  // Switched to Japanese on an English phone: the notice over a Japanese pause
  // menu must not be the one English sentence on the screen.
  assert.equal(resolveBootLocale('ja', 'en-US'), 'ja')
  assert.equal(resolveBootLocale('es', 'ja-JP'), 'es')
  // Choosing English is a choice too — it must beat a Japanese device.
  assert.equal(resolveBootLocale('en', 'ja-JP'), 'en')
  // Nothing chosen yet (or storage blocked): the device decides.
  assert.equal(resolveBootLocale(null, 'es-419'), 'es')
  assert.equal(resolveBootLocale(undefined, 'ja'), 'ja')
  assert.equal(resolveBootLocale(null, undefined), 'en')
  // A stored value that is no language of ours is not a choice: it falls
  // through to the DEVICE, not to English. Region tags are not ids either —
  // the game stores the bare id.
  assert.equal(resolveBootLocale('klingon', 'es-ES'), 'es')
  assert.equal(resolveBootLocale('', 'ja-JP'), 'ja')
  assert.equal(resolveBootLocale('ja-JP', 'es-ES'), 'es')
})

test('with nothing chosen, the shell walks the device list exactly as the interface does', () => {
  // navigator.language is only the FIRST entry. A Catalan phone with Spanish
  // second plays the game in Spanish (src/i18n walks navigator.languages), and
  // asking only 'ca-ES' put «Recovering graphics…» in English over a Spanish
  // pause menu.
  const devices: (readonly string[])[] = [
    ['ca-ES', 'es-ES'],
    ['eu', 'es'],
    ['gl-ES', 'es-ES'],
    ['fr-FR', 'ja-JP'],
    ['de-DE', 'es-419'],
    // An English entry ahead of the rest stops the walk at English.
    ['fr-FR', 'en-GB', 'ja-JP'],
    ['EN_us', 'es'],
    [' ja-JP ', 'es'],
    ['', 'es-MX'],
    ['jam', 'est', 'ja'],
    ['fr', 'de'],
    [],
  ]
  for (const langs of devices) {
    const ui = resolveLocale(langs, null)
    assert.equal(resolveBootLocale(null, langs), ui, JSON.stringify(langs))
    // A choice still wins over the whole list, on both sides.
    assert.equal(resolveBootLocale('ja', langs), resolveLocale(langs, 'ja'), JSON.stringify(langs))
  }
  assert.equal(resolveBootLocale(null, ['ca-ES', 'es-ES']), 'es')
})

test('the shell reads the device the way the interface does: the whole list, the single tag only without one', () => {
  // What bootLocale() hands to resolveBootLocale. Passing `navigator.language`
  // alone is the whole bug again, and index.ts cannot be loaded here to show it.
  assert.equal(resolveBootLocale(null, deviceLanguages({ languages: ['ca-ES', 'es-ES'], language: 'ca-ES' })), 'es')
  assert.deepEqual(deviceLanguages({ languages: ['fr-FR', 'ja-JP'], language: 'fr-FR' }), ['fr-FR', 'ja-JP'])
  // Some WebViews give no list, or an empty one: then the single tag is the list.
  assert.deepEqual(deviceLanguages({ languages: [], language: 'ja-JP' }), ['ja-JP'])
  assert.deepEqual(deviceLanguages({ language: 'es-MX' }), ['es-MX'])
  assert.deepEqual(deviceLanguages({ languages: [], language: '' }), [])
  // No navigator at all (a worker, a test): nothing, which reads English.
  assert.deepEqual(deviceLanguages(undefined), [])
  assert.equal(resolveBootLocale(null, deviceLanguages(undefined)), 'en')
  // And bootLocale() is the caller that must use it (index.ts has imports node cannot resolve).
  const shell = readFileSync(new URL('../src/boot/index.ts', import.meta.url), 'utf8')
  const body = shell.slice(shell.indexOf('export function bootLocale()'), shell.indexOf('function messages()'))
  assert.match(body, /resolveBootLocale\(readPref\(LANGUAGE_KEY\), languages\)/)
  assert.match(body, /const languages = deviceLanguages\(/)
  assert.ok(!/navigator\.language\b(?!s)/.test(body.replace(/\/\/.*$/gm, '')), 'bootLocale reads the single tag again')
})

test('every screen has its words in all three languages', () => {
  const keys = Object.keys(BOOT_MESSAGES.en) as (keyof BootMessages)[]
  assert.ok(keys.length >= 10)
  for (const locale of ['en', 'ja', 'es'] as BootLocale[]) {
    for (const key of keys) {
      const text = BOOT_MESSAGES[locale][key]
      assert.equal(typeof text, 'string', `${locale}.${key}`)
      assert.ok(text.trim().length > 0, `${locale}.${key} is empty`)
    }
  }
  // A translation pasted over with the English line is the mistake nobody
  // sees until a Japanese player hits the error screen.
  for (const key of keys) {
    assert.notEqual(BOOT_MESSAGES.ja[key], BOOT_MESSAGES.en[key], `ja.${key} is still English`)
    assert.notEqual(BOOT_MESSAGES.es[key], BOOT_MESSAGES.en[key], `es.${key} is still English`)
  }
})

const ORIGIN = 'https://ruben-arconada.github.io'

test('errors that are not the game failing do not reach the player', () => {
  // Cross-origin script: no file, no object.
  assert.equal(isReportableError({ message: 'Script error.', filename: '' }, ORIGIN), false)
  // ResizeObserver's routine complaint arrives with the page URL as its file.
  assert.equal(
    isReportableError({ message: 'ResizeObserver loop completed with undelivered notifications.', filename: `${ORIGIN}/tokyo-loop/` }, ORIGIN),
    false,
  )
  // A browser extension's script.
  assert.equal(isReportableError({ message: 'boom', filename: 'chrome-extension://abc/content.js', error: new Error('boom') }, ORIGIN), false)
  // Another project on the SAME origin is still our origin — but another origin is not.
  assert.equal(isReportableError({ message: 'boom', filename: 'https://example.com/x.js', error: new Error('boom') }, ORIGIN), false)
})

test('errors from the bundle do', () => {
  assert.equal(isReportableError({ message: 'x is not a function', filename: `${ORIGIN}/tokyo-loop/assets/index-abc.js`, error: new TypeError('x is not a function') }, ORIGIN), true)
  // Some engines omit the file but hand over the object.
  assert.equal(isReportableError({ message: 'boom', error: new Error('boom') }, ORIGIN), true)
})

test('a rejection is reported only when it is a real error the platform did not simply refuse', () => {
  assert.equal(isReportableRejection(new TypeError('undefined is not an object')), true)
  // The platform saying no to something optional: audio without a gesture,
  // a wake lock on low battery, the clipboard, an aborted fetch.
  assert.equal(isReportableRejection(new DOMException('denied', 'NotAllowedError')), false)
  assert.equal(isReportableRejection(new DOMException('aborted', 'AbortError')), false)
  assert.equal(isReportableRejection(new DOMException('nope', 'NotSupportedError')), false)
  // Nothing true can be said about these.
  assert.equal(isReportableRejection('failed'), false)
  assert.equal(isReportableRejection(undefined), false)
  assert.equal(isReportableRejection({ message: 'looks like an error' }), false)
})

test('the detail line is one short line, whatever was thrown', () => {
  assert.equal(describeError(new TypeError('x is not a function')), 'TypeError: x is not a function')
  assert.equal(describeError('plain text'), 'plain text')
  assert.equal(describeError(null), '')
  assert.equal(describeError(undefined), '')
  assert.equal(describeError(new Error('line one\n   line two')), 'Error: line one line two')
  const long = describeError(new Error('x'.repeat(500)), 60)
  assert.equal(long.length, 60)
  assert.ok(long.endsWith('…'))
  // An object whose toString throws must not take the error screen down with it.
  const hostile = { toString: () => { throw new Error('no') } }
  assert.equal(describeError(hostile), '')
})

// ————————————————————————————————————————————————————————————————
// Wake lock
// ————————————————————————————————————————————————————————————————

/** A stand-in for navigator.wakeLock whose requests the test settles by hand. */
function fakePlatform() {
  const pending: { resolve: (s: WakeLockSentinelLike) => void; reject: (e: unknown) => void }[] = []
  const sentinels: { released: boolean; fireRelease: () => void }[] = []
  const state = { visible: true, requests: 0 }
  const makeSentinel = () => {
    let onRelease: (() => void) | null = null
    const record = { released: false, fireRelease: () => onRelease?.() }
    sentinels.push(record)
    const sentinel: WakeLockSentinelLike = {
      release: async () => {
        record.released = true
        onRelease?.()
      },
      addEventListener: (_type, listener) => {
        onRelease = listener
      },
    }
    return sentinel
  }
  return {
    state,
    sentinels,
    platform: {
      request: () => {
        state.requests++
        return new Promise<WakeLockSentinelLike>((resolve, reject) => pending.push({ resolve, reject }))
      },
      visible: () => state.visible,
    },
    grant: () => pending.shift()!.resolve(makeSentinel()),
    refuse: () => pending.shift()!.reject(new DOMException('low battery', 'NotAllowedError')),
  }
}

/** Lets the promise callbacks inside ScreenWakeLock run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve))

test('no Wake Lock API: holding is a silent no-op', () => {
  const lock = new ScreenWakeLock({ request: null, visible: () => true })
  assert.doesNotThrow(() => lock.hold(true))
  assert.equal(lock.held, false)
  assert.doesNotThrow(() => lock.hold(false))
  assert.doesNotThrow(() => lock.reacquire())
})

test('a refused or throwing request never reaches the game, and the next one still goes out', async () => {
  const f = fakePlatform()
  const lock = new ScreenWakeLock(f.platform)
  lock.hold(true)
  f.refuse()
  await settle()
  assert.equal(lock.held, false)
  // Refused once (low battery) must not mean refused for the session.
  lock.reacquire()
  assert.equal(f.state.requests, 2)
  f.grant()
  await settle()
  assert.equal(lock.held, true)

  const throwing = new ScreenWakeLock({
    request: () => {
      throw new DOMException('not allowed here', 'NotAllowedError')
    },
    visible: () => true,
  })
  assert.doesNotThrow(() => throwing.hold(true))
  assert.equal(throwing.held, false)
})

test('pausing while the request is in flight releases the lock when it arrives', async () => {
  // start → request pending → pause. Without this rule the sentinel resolves
  // into nobody's hands and the phone stays lit on the pause menu for ever.
  const f = fakePlatform()
  const lock = new ScreenWakeLock(f.platform)
  lock.hold(true)
  lock.hold(false)
  f.grant()
  await settle()
  assert.equal(lock.held, false)
  assert.equal(f.sentinels.length, 1)
  assert.equal(f.sentinels[0].released, true)
})

test('stopping the loop releases a held lock', async () => {
  const f = fakePlatform()
  const lock = new ScreenWakeLock(f.platform)
  lock.hold(true)
  f.grant()
  await settle()
  assert.equal(lock.held, true)
  lock.hold(false)
  assert.equal(lock.held, false)
  assert.equal(f.sentinels[0].released, true)
})

test('one request at a time, and none while already holding', async () => {
  const f = fakePlatform()
  const lock = new ScreenWakeLock(f.platform)
  lock.hold(true)
  lock.hold(true)
  lock.reacquire()
  assert.equal(f.state.requests, 1)
  f.grant()
  await settle()
  lock.hold(true)
  lock.reacquire()
  assert.equal(f.state.requests, 1)
})

test('the system takes the lock when the page hides; coming back asks again — only if still driving', async () => {
  const f = fakePlatform()
  const lock = new ScreenWakeLock(f.platform)
  lock.hold(true)
  f.grant()
  await settle()
  // The system releases it behind our back.
  f.state.visible = false
  f.sentinels[0].fireRelease()
  assert.equal(lock.held, false)
  // Still hidden: asking would only be refused.
  lock.reacquire()
  assert.equal(f.state.requests, 1)
  f.state.visible = true
  lock.reacquire()
  assert.equal(f.state.requests, 2)
  f.grant()
  await settle()
  assert.equal(lock.held, true)

  // Paused in the meantime: returning must NOT light the screen again.
  lock.hold(false)
  lock.reacquire()
  assert.equal(f.state.requests, 2)
})

// ————————————————————————————————————————————————————————————————
// The watchdog in index.html — the classic inline script that reports a
// bundle which never ran. It is the one piece of the shell no module can
// test by importing it, so it is lifted out of the page and run against a
// fake window, the way the service worker's template is.
// ————————————————————————————————————————————————————————————————

const PAGE_ORIGIN = 'https://ruben-arconada.github.io'

function loadWatchdog() {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  // The only script element with neither a type nor a src.
  const inline = page.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(inline, 'index.html has lost its inline watchdog script')
  const source = inline[1]
  const listeners = new Map<string, ((event: any) => void)[]>()
  const splash = { className: 'boot-screen' }
  const reload: { onclick: (() => void) | null } = { onclick: null }
  let reloads = 0
  const win: any = {
    addEventListener: (type: string, fn: (event: any) => void) => void listeners.set(type, [...(listeners.get(type) ?? []), fn]),
  }
  const doc = { getElementById: (id: string) => (id === 'boot-splash' ? splash : id === 'boot-reload' ? reload : null) }
  const loc = { origin: PAGE_ORIGIN, protocol: 'https:', host: 'ruben-arconada.github.io', reload: () => void reloads++ }
  new Function('window', 'document', 'location', source)(win, doc, loc)
  return {
    source,
    win,
    reload,
    reloads: () => reloads,
    phase: () => win.__jlBoot.phase as string,
    failedShown: () => splash.className.split(' ').includes('boot-failed'),
    fire: (type: string, event: object = {}) => {
      for (const fn of listeners.get(type) ?? []) fn(event)
    },
  }
}

test('watchdog: a bundle that never took over is reported when the page finishes loading', () => {
  const w = loadWatchdog()
  assert.equal(w.phase(), 'html')
  assert.equal(w.failedShown(), false)
  // 'load' only fires once the module script has run or failed for good.
  w.fire('load')
  assert.equal(w.phase(), 'failed')
  assert.equal(w.failedShown(), true)
  // The reload button of the static message works without any module.
  assert.equal(typeof w.reload.onclick, 'function')
  w.reload.onclick!()
  assert.equal(w.reloads(), 1)
})

test('watchdog: once the bundle is running it stands down', () => {
  const w = loadWatchdog()
  // What beginBoot() does, first statement of main.ts.
  w.win.__jlBoot.phase = 'module'
  w.fire('load')
  w.fire('error', { target: w.win, filename: `${PAGE_ORIGIN}/tokyo-loop/assets/index-abc.js`, error: new Error('later') })
  assert.equal(w.phase(), 'module')
  assert.equal(w.failedShown(), false)
})

test('watchdog: our own bundle failing is reported at once, without waiting for load', () => {
  // The file did not download: 'error' on the script element itself.
  const download = loadWatchdog()
  download.fire('error', { target: { tagName: 'SCRIPT', src: `${PAGE_ORIGIN}/tokyo-loop/assets/index-abc.js` } })
  assert.equal(download.failedShown(), true)
  // An engine that cannot parse or evaluate it: 'error' on window, with our file.
  const evaluate = loadWatchdog()
  evaluate.fire('error', { target: evaluate.win, filename: `${PAGE_ORIGIN}/tokyo-loop/assets/index-abc.js`, error: new SyntaxError('Unexpected token') })
  assert.equal(evaluate.failedShown(), true)
  // Some engines hand over the object and no file.
  const bare = loadWatchdog()
  bare.fire('error', { target: bare.win, filename: '', error: new Error('boom') })
  assert.equal(bare.failedShown(), true)
})

test('watchdog: somebody else failing while the bundle downloads says nothing about us', () => {
  // On a slow connection the page sits in this state for seconds. Any of these
  // used to put «could not start» on screen over a download that was fine.
  const w = loadWatchdog()
  // A browser extension's script throwing…
  w.fire('error', { target: w.win, filename: 'chrome-extension://abcdef/content.js', error: new Error('boom') })
  // …or failing to load a script it injected into the page.
  w.fire('error', { target: { tagName: 'SCRIPT', src: 'safari-web-extension://abcdef/inject.js' } })
  // A cross-origin error the browser refuses to describe.
  w.fire('error', { target: w.win, message: 'Script error.', filename: '', error: null })
  // An image or a stylesheet that did not arrive is not the bundle.
  w.fire('error', { target: { tagName: 'LINK', href: `${PAGE_ORIGIN}/tokyo-loop/assets/index-abc.css` } })
  w.fire('error', { target: { tagName: 'IMG', src: `${PAGE_ORIGIN}/tokyo-loop/icons/favicon-32.png` } })
  assert.equal(w.phase(), 'html')
  assert.equal(w.failedShown(), false)
})

test('watchdog: stays within what the engines it exists for can parse', () => {
  // It reports browsers too old for the bundle, so it must run on them: one
  // arrow function or `const` in here and those are exactly the browsers left
  // with the empty page again.
  const code = loadWatchdog().source.replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(code, /=>|`|\b(const|let|class|async|await)\b|\?\.|\?\?/)
})
