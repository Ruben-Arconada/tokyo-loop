import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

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
const ASSETS = ['assets/index-g1.js', 'audio/pa/ja-frag.m4a', 'privacy/index.html']

interface FakeResponse {
  ok: boolean
  status: number
  type: string
  body: string
  headers: { get(name: string): string | null }
  clone(): FakeResponse
}

function response(body: string, init: { status?: number; type?: string; contentType?: string } = {}): FakeResponse {
  const status = init.status ?? 200
  const res: FakeResponse = {
    ok: status >= 200 && status < 300,
    status,
    type: init.type ?? 'basic',
    body,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? (init.contentType ?? 'application/octet-stream') : null) },
    clone: () => res,
  }
  return res
}
const html = (body: string, status = 200) => response(body, { status, contentType: 'text/html; charset=utf-8' })

type Listener = (event: any) => void

/** Loads src/sw-template.js into a sandbox of fakes and returns the handles to drive it. */
function loadWorker(options: { failPut?: boolean } = {}) {
  const source = readFileSync(new URL('../src/sw-template.js', import.meta.url), 'utf8')
    .replace('__GENERATION__', GENERATION)
    .replace('__ASSETS__', JSON.stringify(ASSETS))
  const listeners = new Map<string, Listener>()
  const stores = new Map<string, Map<string, FakeResponse>>()
  const absolute = (req: string | { url: string }) => new URL(typeof req === 'string' ? req : req.url, SCOPE).href
  const openCache = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (req: string | { url: string }) => store.get(absolute(req)),
      put: async (req: string | { url: string }, res: FakeResponse) => {
        if (options.failPut) throw new DOMException('quota', 'QuotaExceededError')
        store.set(absolute(req), res)
      },
      add: async (req: string) => void store.set(absolute(req), await network.fetch(req)),
      addAll: async (reqs: string[]) => {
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
  /** The network: a handler per test. Rejecting = offline; never settling = a connection that hangs. */
  const network = {
    handler: (async () => {
      throw new TypeError('offline')
    }) as (url: string) => Promise<FakeResponse>,
    calls: [] as string[],
    fetch: (req: string | { url: string }) => {
      const url = absolute(req)
      network.calls.push(url)
      return network.handler(url)
    },
  }
  /** The clock: timers are collected and fired by the test. */
  const timers: { fn: () => void; ms: number }[] = []
  const self = {
    addEventListener: (type: string, fn: Listener) => void listeners.set(type, fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  const FakeResponseStatic = { error: () => response('', { status: 0, type: 'error' }) }
  new Function('self', 'caches', 'fetch', 'location', 'Response', 'setTimeout', source)(
    self,
    caches,
    network.fetch,
    new URL(SCOPE),
    FakeResponseStatic,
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

/** A worker whose generation is already installed: the G1 shell, bundle, sprite and privacy page. */
function installedWorker(options: { failPut?: boolean } = {}) {
  const w = loadWorker(options)
  w.stores.set(
    CACHE,
    new Map([
      [`${SCOPE}index.html`, html('shell G1')],
      [`${SCOPE}`, html('shell G1')],
      [`${SCOPE}assets/index-g1.js`, response('bundle G1')],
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

test('after a deploy, the old worker shows the new shell but does not file it in its own cache', async () => {
  const w = installedWorker()
  // G2 is live on the server; G1 is still the worker in charge.
  w.network.handler = async () => html('shell G2')
  const before = new Map(w.stores.get(CACHE))
  const nav = w.request('./', 'navigate')
  // «A deploy lands at once» still holds: fresh HTML when the network answers.
  assert.equal((await nav.response)!.body, 'shell G2')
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
  assert.equal((await w.request('./icons/icon-512.png').response)!.body, 'icon')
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

test('install is transactional: a failed download leaves no generation behind', async () => {
  const w = loadWorker()
  // The sprite fails; everything else is fine.
  w.network.handler = async (url) => (url.endsWith('.m4a') ? response('', { status: 404 }) : url.endsWith('.html') ? html('shell G1') : response('ok'))
  await assert.rejects(w.lifecycle('install'))
  assert.equal(w.stores.has(CACHE), false)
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
