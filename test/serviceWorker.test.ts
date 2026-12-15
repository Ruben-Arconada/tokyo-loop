import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// ————————————————————————————————————————————————————————————————
// The service worker's request handling, run from the real template.
//
// AGENTS.md's recipe for this worker is a manual one (serve dist/, kill the
// server, look), and it cannot see the two faults fixed here: the recipe
// requests with fetch() from the page, which is not a NAVIGATION, and it only
// ever takes the server away — it never leaves it up and silent. So the
// handler is exercised directly: the template is loaded with its placeholders
// filled in and handed a fake cache, a fake network and a fake clock.
//
// This is a model of the handler's logic, not of a browser. The four cases in
// AGENTS.md still have to be run by hand before a release.
// ————————————————————————————————————————————————————————————————

const SCOPE = 'https://ruben-arconada.github.io/tokyo-loop/'
const GENERATION = 'g1'
const CACHE = `tokyo-loop-${GENERATION}`
/** What the plugin bakes as content-named: the bundles, and only them. */
const CONTENT_NAMED = ['assets/index-g1.css', 'assets/index-g1.js']
const ASSETS = [...CONTENT_NAMED, 'icons/icon-512.png', 'privacy/index.html']

interface FakeResponse {
  ok: boolean
  status: number
  type: string
  body: string
  headers: { get(name: string): string | null }
  arrayBuffer(): Promise<ArrayBuffer>
  clone(): FakeResponse
}

function response(body: string, init: { status?: number; type?: string; contentType?: string } = {}): FakeResponse {
  const status = init.status ?? 200
  // Use the platform's UTF-8 bytes and single-use body. A worker that reads
  // the original instead of a clone cannot clone it afterwards for storage.
  const payload = new Response(body)
  const res: FakeResponse = {
    ok: status >= 200 && status < 300,
    status,
    type: init.type ?? 'basic',
    body,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? (init.contentType ?? 'application/octet-stream') : null) },
    arrayBuffer: () => payload.arrayBuffer(),
    clone: () => {
      if (payload.bodyUsed) throw new TypeError('body already consumed')
      return response(body, init)
    },
  }
  return res
}
const html = (body: string, status = 200) => response(body, { status, contentType: 'text/html; charset=utf-8' })

type Listener = (event: any) => void
type RequestLike = string | { url: string; cache?: string }

/** Loads src/sw-template.js into a sandbox of fakes and returns the handles to drive it. */
function loadWorker(options: { failPut?: boolean; shell?: string } = {}) {
  const source = readFileSync(new URL('../src/sw-template.js', import.meta.url), 'utf8')
    .replace('__GENERATION__', GENERATION)
    .replace('__SHELL_SHA256__', createHash('sha256').update(options.shell ?? 'shell G1').digest('hex'))
    .replace('__ASSETS__', JSON.stringify(ASSETS))
    .replace('__CONTENT_NAMED__', JSON.stringify(CONTENT_NAMED))
  const listeners = new Map<string, Listener>()
  const stores = new Map<string, Map<string, FakeResponse>>()
  const absolute = (req: string | { url: string }) => new URL(typeof req === 'string' ? req : req.url, SCOPE).href
  const openCache = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (req: string | { url: string }) => store.get(absolute(req))?.clone(),
      put: async (req: string | { url: string }, res: FakeResponse) => {
        if (options.failPut) throw new DOMException('quota', 'QuotaExceededError')
        store.set(absolute(req), res.clone())
      },
      // Like the real ones, add/addAll hand the request to fetch AS GIVEN: a
      // Request keeps its cache mode. (Turning it into a URL string here
      // would silently test the default mode instead.)
      add: async (req: RequestLike) => void store.set(absolute(req), await network.fetch(req)),
      addAll: async (reqs: RequestLike[]) => {
        // Like the real one: all or nothing.
        const fetched = await Promise.all(reqs.map(async (r) => [absolute(r), await network.fetch(r)] as const))
        for (const [url, res] of fetched) {
          if (!res.ok) throw new TypeError(`bad response for ${url}`)
        }
        for (const [url, res] of fetched) store.set(url, res)
      },
    }
  }
  const caches = {
    open: async (name: string) => openCache(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  }
  /**
   * The network: a handler per test. Rejecting = offline; never settling = a
   * connection that hangs.
   *
   * In front of it sits the browser's HTTP cache, empty unless a test fills
   * it (and off — no store, no answer — unless `httpCacheOn`, so the older
   * tests keep their plain online/offline model), behaving as Fetch specifies
   * for a FRESH entry (Pages: max-age=600):
   * mode 'default' answers from it without asking the server; 'no-cache' and
   * 'reload' go to the server, and a 200 they get replaces the stored entry.
   * (A 'no-cache' revalidation that the server answers 304 would reuse the
   * stored body — correct, since the server just vouched for it; the fake
   * server always sends the full body, which is the case that matters here.)
   */
  const network = {
    handler: (async () => {
      throw new TypeError('offline')
    }) as (url: string) => Promise<FakeResponse>,
    calls: [] as string[],
    /** The cache mode of every request the worker made, by URL (last one wins). */
    modes: new Map<string, string>(),
    /** URLs that actually reached the server. */
    server: [] as string[],
    httpCacheOn: false,
    httpCache: new Map<string, FakeResponse>(),
    signal: undefined as AbortSignal | undefined,
    fetch: async (req: RequestLike, init?: { cache?: string; signal?: AbortSignal }) => {
      network.signal = init?.signal
      const url = absolute(req)
      const mode = init?.cache ?? (typeof req === 'string' ? undefined : req.cache) ?? 'default'
      network.calls.push(url)
      network.modes.set(url, mode)
      const fresh = network.httpCacheOn ? network.httpCache.get(url) : undefined
      // 'force-cache' and 'only-if-cached' take a stored entry whatever its
      // age: for a file that changed they are WORSE than the default mode.
      if (fresh && (mode === 'default' || mode === 'force-cache' || mode === 'only-if-cached')) return fresh.clone()
      network.server.push(url)
      const res = await network.handler(url)
      if (network.httpCacheOn && res.ok && mode !== 'no-store') network.httpCache.set(url, res.clone())
      return res
    },
  }
  /** The worker's `Request`: node's own throws on the relative URLs a worker uses. */
  class FakeRequest {
    url: string
    cache: string
    constructor(input: string, init: { cache?: string } = {}) {
      this.url = new URL(input, SCOPE).href
      this.cache = init.cache ?? 'default'
    }
  }
  /** The clock: timers are collected and fired by the test. */
  const timers: { fn: () => void; ms: number }[] = []
  const self = {
    addEventListener: (type: string, fn: Listener) => void listeners.set(type, fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  new Function('self', 'caches', 'fetch', 'location', 'Response', 'Request', 'setTimeout', source)(
    self,
    caches,
    network.fetch,
    new URL('sw.js', SCOPE),
    Response,
    FakeRequest,
    (fn: () => void, ms: number) => timers.push({ fn, ms }),
  )

  /** Dispatches a fetch event. `handled` is false when the worker let the browser deal with it. */
  const request = (url: string, mode: 'navigate' | 'cors' = 'cors', method = 'GET') => {
    let responded: Promise<FakeResponse> | null = null
    const background: Promise<unknown>[] = []
    listeners.get('fetch')!({
      request: { url: new URL(url, SCOPE).href, method, mode },
      respondWith: (p: Promise<FakeResponse>) => void (responded = p),
      waitUntil: (p: Promise<unknown>) => void background.push(p),
    })
    return { handled: responded !== null, response: responded as Promise<FakeResponse> | null, background }
  }
  const lifecycle = (type: 'install' | 'activate') => {
    let done: Promise<unknown> = Promise.resolve()
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => void (done = p) })
    return done
  }
  return { stores, network, timers, request, lifecycle }
}

/** A worker whose generation is already installed: the G1 shell, bundle, icon and privacy page. */
function installedWorker(options: { failPut?: boolean } = {}) {
  const w = loadWorker(options)
  w.stores.set(
    CACHE,
    new Map([
      [`${SCOPE}index.html`, html('shell G1')],
      [`${SCOPE}`, html('shell G1')],
      [`${SCOPE}assets/index-g1.js`, response('bundle G1')],
      [`${SCOPE}assets/index-g1.css`, response('style G1')],
      [`${SCOPE}icons/icon-512.png`, response('icon G1')],
      [`${SCOPE}privacy/index.html`, html('privacy G1')],
    ]),
  )
  return w
}

const never = () => new Promise<FakeResponse>(() => {})
const pendingMarker = Symbol('pending')
/** Whether a promise has settled yet, without waiting for it. */
async function state<T>(p: Promise<T>): Promise<T | typeof pendingMarker> {
  return Promise.race([p, new Promise<typeof pendingMarker>((resolve) => setImmediate(() => resolve(pendingMarker)))])
}

// ————————————————————————————————————————————————————————————————
// LIFE-6 — a generation is written by its install and by nobody else
// ————————————————————————————————————————————————————————————————

test('a different shell waits for the worker with its own scripts, including after an interrupted update', async () => {
  const w = installedWorker()
  // G2 is live on the server; G1 is still the worker in charge.
  w.network.handler = async () => html('shell G2')
  const before = new Map(w.stores.get(CACHE))
  const nav = w.request('./', 'navigate')
  assert.equal((await nav.response)!.body, 'shell G1')
  await Promise.all(nav.background)
  // …and the generation is exactly as install left it. Stored here, the G2
  // shell would sit next to G1's bundles asking for scripts nobody has.
  assert.deepEqual([...w.stores.get(CACHE)!.keys()], [...before.keys()])
  for (const [url, res] of before) assert.equal(w.stores.get(CACHE)!.get(url)!.body, res.body, url)

  // The update never finished (app closed, signal lost). Next launch, no
  // network: the working copy is still the working copy.
  w.network.handler = async () => {
    throw new TypeError('offline')
  }
  assert.equal((await w.request('./', 'navigate').response)!.body, 'shell G1')
})

test('both launch URLs reject stale and truncated 200s but leave other documents alone', async () => {
  const w = installedWorker()
  for (const body of ['shell G0', 'shell G', '']) {
    w.network.handler = async () => html(body)
    for (const url of ['./?from=tokyo', './index.html?v=rc']) {
      assert.equal(await readBody(w.request(url, 'navigate').response), 'shell G1')
    }
  }
  w.network.handler = async () => html('privacy G2')
  assert.equal(await readBody(w.request('./privacy/', 'navigate').response), 'privacy G2')
  w.network.handler = async () => html('shell G1')
  assert.equal(await readBody(w.request('./', 'navigate').response), 'shell G1')
  assert.equal(w.network.calls.length, 8)
})

test('HTML fetched by script is not written either', async () => {
  // The route by which the manual recipe itself (fetch from the page) could
  // overwrite the shell.
  const w = installedWorker()
  w.network.handler = async () => html('shell G2')
  const req = w.request('./index.html')
  assert.equal((await req.response)!.body, 'shell G1')
  await Promise.all(req.background)
  assert.equal(w.stores.get(CACHE)!.get(`${SCOPE}index.html`)!.body, 'shell G1')
})

test('a mislabelled 200 fetched by script cannot overwrite either installed launch URL', async () => {
  const w = installedWorker()
  w.network.handler = async () => response('maintenance', { contentType: 'text/plain' })
  for (const path of ['./index.html', './']) {
    const req = w.request(path)
    assert.equal(await readBody(req.response), 'shell G1')
    await Promise.all(req.background)
    assert.equal(w.stores.get(CACHE)!.get(new URL(path, SCOPE).href)!.body, 'shell G1')
  }
})

test('other files still revalidate in the background', async () => {
  const w = installedWorker()
  w.network.handler = async () => response('icon v2', { contentType: 'image/png' })
  const req = w.request('./icons/icon-192.png')
  assert.equal((await req.response)!.body, 'icon v2')
  await Promise.all(req.background)
  assert.equal(w.stores.get(CACHE)!.get(`${SCOPE}icons/icon-192.png`)!.body, 'icon v2')
  // A cached asset answers from the cache without waiting for the network.
  w.network.handler = never
  assert.equal((await w.request('./assets/index-g1.js').response)!.body, 'bundle G1')
})

test('a cache write that fails does not turn a good response into no response', async () => {
  const w = installedWorker({ failPut: true })
  w.network.handler = async () => response('icon', { contentType: 'image/png' })
  // Out of quota: the file arrived, it just could not be stored.
  assert.equal((await w.request('./icons/icon-192.png').response)!.body, 'icon')
})

test('offline, a query string still finds the shell', async () => {
  const w = installedWorker()
  assert.equal((await w.request('./?seed=kioto', 'navigate').response)!.body, 'shell G1')
  assert.equal((await w.request('./index.html?canon', 'navigate').response)!.body, 'shell G1')
})

test('offline, the privacy page opens from the precache under both of its URLs', async () => {
  const w = installedWorker()
  assert.equal((await w.request('./privacy/', 'navigate').response)!.body, 'privacy G1')
  assert.equal((await w.request('./privacy/index.html', 'navigate').response)!.body, 'privacy G1')
  // …and it is the privacy page, not the game shell wearing its URL.
  assert.notEqual((await w.request('./privacy/', 'navigate').response)!.body, 'shell G1')
})

// ————————————————————————————————————————————————————————————————
// LIFE-5 — a connection that is present but silent
// ————————————————————————————————————————————————————————————————

test('a navigation on a hung connection falls back to the offline copy after the time limit', async () => {
  const w = installedWorker()
  // fetch() neither resolves nor rejects: a tunnel, one bar, a captive portal.
  w.network.handler = never
  const nav = w.request('./', 'navigate')
  assert.equal(await state(nav.response!), pendingMarker)
  assert.equal(w.timers.length, 1)
  // A few seconds — not the browser's minute-long timeout, and not so short
  // that an ordinary connection loses the race and a deploy stops landing.
  assert.ok(w.timers[0].ms >= 2000 && w.timers[0].ms <= 5000, `limit was ${w.timers[0].ms} ms`)
  w.timers[0].fn()
  assert.equal((await nav.response)!.body, 'shell G1')
  assert.equal(w.network.signal?.aborted, true)
})

test('with nothing stored there is no time limit: the network is the only answer', async () => {
  const w = loadWorker()
  let arrive!: (res: FakeResponse) => void
  w.network.handler = () => new Promise<FakeResponse>((resolve) => (arrive = resolve))
  const nav = w.request('./', 'navigate')
  assert.equal(await state(nav.response!), pendingMarker)
  // First visit on a slow line: cutting it off would show an error page.
  for (const t of w.timers) t.fn()
  assert.equal(await state(nav.response!), pendingMarker)
  arrive(html('shell G1'))
  assert.equal((await nav.response)!.body, 'shell G1')
})

test('a server error is no improvement on a working offline copy; a redirect is passed through', async () => {
  const w = installedWorker()
  w.network.handler = async () => html('503 Service Unavailable', 503)
  assert.equal((await w.request('./', 'navigate').response)!.body, 'shell G1')
  // An opaque redirect has status 0 and ok=false, and the browser must get it.
  w.network.handler = async () => response('', { status: 0, type: 'opaqueredirect' })
  assert.equal((await w.request('./', 'navigate').response)!.type, 'opaqueredirect')
})

test('offline with no copy at all is an error response, not a hang', async () => {
  const w = loadWorker()
  assert.equal((await w.request('./', 'navigate').response)!.type, 'error')
})

// ————————————————————————————————————————————————————————————————
// The invariants this worker already had, pinned so the next edit keeps them
// ————————————————————————————————————————————————————————————————

test('only same-origin GETs are handled', () => {
  const w = installedWorker()
  assert.equal(w.request('https://example.com/x.js').handled, false)
  assert.equal(w.request('./api', 'cors', 'POST').handled, false)
})

test('activate sweeps our own old generations and NOTHING else on the shared origin', async () => {
  const w = installedWorker()
  // The 2026-07-28 incident: every project lives on this origin, and a plain
  // `k !== CACHE` filter deleted the neighbours' offline caches.
  for (const name of ['tokyo-loop-g0', 'abismo-v7', 'abismo2-v3', 'tokyo-loopback-x']) w.stores.set(name, new Map())
  await w.lifecycle('activate')
  assert.deepEqual([...w.stores.keys()].sort(), ['abismo-v7', 'abismo2-v3', CACHE, 'tokyo-loopback-x'].sort())
})

test('upgrading removes old voices and an open tab cannot restore them from the HTTP cache', async () => {
  const w = afterARecentVisit()
  const clips = ['ja-frag.m4a', 'es-name0.m4a', 'en-name4.m4a?v=old'].map(name => `${SCOPE}audio/pa/${name}`)
  const old = new Map(clips.map(url => [url, response('old voice')]))
  w.stores.set('tokyo-loop-g0', old)
  for (const [url, clip] of old) w.network.httpCache.set(url, clip)

  await w.lifecycle('install')
  assert.equal(w.stores.get('tokyo-loop-g0'), old)
  await w.lifecycle('activate')
  assert.deepEqual([...w.stores.keys()], [CACHE])

  for (const url of clips) {
    const req = w.request(url)
    const res = await req.response
    assert.equal(res?.status, 410)
    assert.equal(res?.headers.get('Cache-Control'), 'no-store')
    await Promise.all(req.background)
    assert.ok(!w.network.calls.includes(url), 'even an HTTP cache hit must be avoided')
    assert.ok(!w.stores.get(CACHE)!.has(url))
  }
  // Only this project's old directory is retired on the shared origin.
  w.network.handler = async () => response('other project')
  assert.equal((await w.request('/abismo/audio/pa/ja-frag.m4a').response)!.body, 'other project')
})

test('a failed download leaves the previous generation working until a successful update', async () => {
  const w = loadWorker()
  const old = new Map([[`${SCOPE}index.html`, html('shell G0')], [`${SCOPE}audio/pa/ja-frag.m4a`, response('old voice')]])
  w.stores.set('tokyo-loop-g0', old)
  // The icon fails; everything else is fine.
  w.network.handler = async (url) => (url.endsWith('.png') ? response('', { status: 404 }) : url.endsWith('.html') ? html('shell G1') : response('ok'))
  await assert.rejects(w.lifecycle('install'))
  assert.equal(w.stores.has(CACHE), false)
  assert.equal(w.stores.get('tokyo-loop-g0'), old)
})

test('a stale HTML 200 retries with reload and never replaces an installed generation on failure', async () => {
  for (const retry of ['shell G0', 'shell G1']) {
    const w = loadWorker()
    const previous = new Map([[SCOPE + 'index.html', html('shell G0')]])
    w.stores.set('tokyo-loop-g0', previous)
    w.stores.set('abismo-7', new Map())
    let attempts = 0
    w.network.handler = async url => url === SCOPE + 'index.html' ? html(++attempts === 1 ? 'shell G0' : retry) : response('asset')
    if (retry === 'shell G0') {
      await assert.rejects(w.lifecycle('install'), /index\.html/)
      assert.equal(w.stores.has(CACHE), false)
    } else {
      await w.lifecycle('install')
      for (const path of ['', 'index.html']) assert.equal(w.stores.get(CACHE)?.get(SCOPE + path)?.body, 'shell G1')
    }
    assert.equal(attempts, 2)
    assert.equal(w.network.modes.get(SCOPE + 'index.html'), 'reload')
    assert.equal(w.stores.get('tokyo-loop-g0'), previous)
    assert.ok(w.stores.has('abismo-7'))
  }
})

test('install stores the shell and the privacy page alongside the bundles', async () => {
  const w = loadWorker()
  w.network.handler = async (url) => (url.endsWith('.html') ? html(url.includes('privacy') ? 'privacy G1' : 'shell G1') : response('ok'))
  await w.lifecycle('install')
  const stored = w.stores.get(CACHE)!
  for (const f of ASSETS) assert.ok(stored.has(`${SCOPE}${f}`), f)
  assert.equal(stored.get(`${SCOPE}index.html`)!.body, 'shell G1')
  // And what install stored is what an offline navigation gets back.
  w.network.handler = async () => {
    throw new TypeError('offline')
  }
  assert.equal((await w.request('./', 'navigate').response)!.body, 'shell G1')
  assert.equal((await w.request('./privacy/', 'navigate').response)!.body, 'privacy G1')
})

// ————————————————————————————————————————————————————————————————
// A generation is made of the bytes its id promises — not of what the HTTP
// cache still had (vuelta 16, deferred to 17)
// ————————————————————————————————————————————————————————————————

/** Pages served G1 recently: its fixed-name files sit FRESH in the HTTP cache (max-age=600). */
function afterARecentVisit() {
  const w = loadWorker({ shell: 'shell G2' })
  w.network.httpCacheOn = true
  for (const [f, body] of [
    ['assets/index-g1.js', 'bundle G1'],
    ['assets/index-g1.css', 'style G1'],
    ['icons/icon-512.png', 'icon G1'],
    ['privacy/index.html', 'privacy G1'],
    ['manifest.webmanifest', 'manifest G1'],
  ]) {
    w.network.httpCache.set(`${SCOPE}${f}`, f.endsWith('.html') ? html(body) : response(body))
  }
  // G2 is deployed now. The bundle keeps its name only because its content
  // did not change (a hashed name); the others changed under the same name.
  w.network.handler = async (url) => {
    if (url.endsWith('index-g1.js')) return response('bundle G1')
    if (url.endsWith('index-g1.css')) return response('style G1')
    if (url.endsWith('icons/icon-512.png')) return response('icon G2')
    if (url.endsWith('privacy/index.html')) return html('privacy G2')
    if (url.endsWith('manifest.webmanifest')) return response('manifest G2')
    if (url.endsWith('index.html')) return html('shell G2')
    throw new TypeError(`unexpected ${url}`)
  }
  return w
}

test('the fake HTTP cache really answers a plain request with the stale copy (the double does not cheat)', async () => {
  const w = afterARecentVisit()
  // What the worker USED to do: a URL string, default mode.
  assert.equal((await w.network.fetch('./icons/icon-512.png')).body, 'icon G1')
  assert.equal((await w.network.fetch('./privacy/index.html')).body, 'privacy G1')
  assert.deepEqual(w.network.server, [])
  // …and a Request in 'no-cache' really goes past it.
  assert.equal((await w.network.fetch({ url: `${SCOPE}icons/icon-512.png`, cache: 'no-cache' })).body, 'icon G2')
  assert.deepEqual(w.network.server, [`${SCOPE}icons/icon-512.png`])
})

test('a new generation stores what the server serves NOW for every fixed-name file, not the fresh HTTP copy', async () => {
  const w = afterARecentVisit()
  await w.lifecycle('install')
  const stored = w.stores.get(CACHE)!
  assert.equal(stored.get(`${SCOPE}icons/icon-512.png`)!.body, 'icon G2')
  assert.equal(stored.get(`${SCOPE}privacy/index.html`)!.body, 'privacy G2')
  assert.equal(stored.get(`${SCOPE}manifest.webmanifest`)!.body, 'manifest G2')
  assert.equal(stored.get(`${SCOPE}index.html`)!.body, 'shell G2')
  // Offline afterwards, the privacy page is the new one (nothing at runtime
  // would ever correct it: HTML is never written outside install).
  w.network.handler = async () => {
    throw new TypeError('offline')
  }
  assert.equal((await w.request('./privacy/', 'navigate').response)!.body, 'privacy G2')
})

test('hashed bundles are still requested in the default mode and are not downloaded again', async () => {
  const w = afterARecentVisit()
  await w.lifecycle('install')
  for (const f of CONTENT_NAMED) {
    assert.equal(w.network.modes.get(`${SCOPE}${f}`), 'default', f)
    assert.ok(!w.network.server.includes(`${SCOPE}${f}`), `${f} went to the server`)
  }
  assert.equal(w.stores.get(CACHE)!.get(`${SCOPE}assets/index-g1.js`)!.body, 'bundle G1')
  // Everything else is revalidated — a fixed file nobody declared content-named included.
  for (const f of [...ASSETS.filter((a) => !CONTENT_NAMED.includes(a)), 'index.html', 'manifest.webmanifest']) {
    assert.equal(w.network.modes.get(`${SCOPE}${f}`), 'no-cache', f)
  }
})

// A fresh HTTP 200 can still be a broken transfer. There is deliberately
// no Content-Length to trust. Exercise both entries of the generated list.
async function readBody(res: Promise<FakeResponse> | null) {
  // Read as the page would. A validator must leave the returned body usable.
  assert.ok(res)
  return new TextDecoder().decode(await (await res).arrayBuffer())
}

for (const file of CONTENT_NAMED) {
  const url = SCOPE + file
  const contentType = file.endsWith('.js') ? 'text/javascript' : 'text/css'
  const empty = () => response('', { contentType })

  test(`install repairs a zero-byte 200 for ${file} with one reload`, async () => {
    const w = afterARecentVisit()
    const expected = w.network.httpCache.get(url)!.body
    w.network.httpCache.set(url, empty())
    await w.lifecycle('install')
    assert.equal(w.network.calls.filter(u => u === url).length, 2)
    assert.equal(w.network.modes.get(url), 'reload')
    assert.equal(w.network.server.filter(u => u === url).length, 1)
    assert.equal(w.stores.get(CACHE)!.get(url)!.body, expected)
    for (const other of CONTENT_NAMED) {
      if (other !== file) assert.ok(!w.network.server.includes(SCOPE + other), other)
    }
  })

  test(`install rejects two zero-byte 200s for ${file} without touching the previous generation`, async () => {
    const w = loadWorker()
    const previous = new Map([
      [SCOPE + 'index.html', html('shell G0')],
      [SCOPE + 'assets/index-g0.js', response('bundle G0')],
      [SCOPE + 'assets/index-g0.css', response('style G0')],
    ])
    const before = new Map(previous)
    w.stores.set('tokyo-loop-g0', previous)
    w.network.handler = async u => u === url ? empty() : u.endsWith('.html') ? html('shell G1') : response('ok')
    await assert.rejects(w.lifecycle('install'))
    assert.equal(w.network.server.filter(u => u === url).length, 2)
    assert.equal(w.network.modes.get(url), 'reload')
    assert.ok(!w.network.calls.includes(SCOPE + 'index.html'))
    assert.equal(w.stores.has(CACHE), false)
    assert.deepEqual(w.stores.get('tokyo-loop-g0'), before)
  })

  test(`a complete immutable ${file} has no network revalidation that could overwrite it`, async () => {
    const w = installedWorker()
    const expected = w.stores.get(CACHE)!.get(url)!.body
    w.network.handler = async () => empty()
    const req = w.request(url)
    assert.equal(await readBody(req.response), expected)
    await Promise.all(req.background)
    assert.deepEqual(w.network.calls, [])
    assert.equal(w.stores.get(CACHE)!.get(url)!.body, expected)
  })

  test(`losing the body of ${file} after activation triggers a reload that works offline afterwards`, async () => {
    const w = installedWorker()
    const stored = w.stores.get(CACHE)!
    const expected = stored.get(url)!.body
    // Both layers have lost the body. A plain fetch cannot fix this.
    stored.set(url, empty())
    w.network.httpCacheOn = true
    w.network.httpCache.set(url, empty())
    w.network.handler = async () => response(expected, { contentType })
    const req = w.request(url)
    assert.equal(await readBody(req.response), expected)
    await Promise.all(req.background)
    assert.equal(w.network.modes.get(url), 'reload')
    assert.deepEqual(w.network.server, [url])
    assert.equal(stored.get(url)!.body, expected)

    w.network.httpCache.clear()
    w.network.handler = async () => { throw new TypeError('offline') }
    assert.equal(await readBody(w.request(url).response), expected)
    assert.deepEqual(w.network.server, [url])
  })

  test(`a failed reload of the lost ${file} body never serves an empty HTTP 200`, async () => {
    const w = installedWorker()
    w.stores.get(CACHE)!.set(url, empty())
    w.network.handler = async () => empty()
    const req = w.request(url)
    assert.equal((await req.response)!.type, 'error')
    await Promise.all(req.background)
    assert.equal(w.network.modes.get(url), 'reload')
    assert.deepEqual(w.network.server, [url])
  })
}

test('a zero-byte 200 during icon revalidation preserves the complete cached response', async () => {
  const w = installedWorker()
  const url = SCOPE + 'icons/icon-512.png'
  w.network.handler = async () => response('', { contentType: 'image/png' })
  const req = w.request(url)
  assert.equal((await req.response)!.body, 'icon G1')
  assert.ok(req.background.length > 0)
  await Promise.all(req.background)
  assert.deepEqual(w.network.server, [url])
  assert.equal(w.stores.get(CACHE)!.get(url)!.body, 'icon G1')
})
