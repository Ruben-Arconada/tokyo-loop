// Offline-capable service worker for Japan Loop.
//
// TEMPLATE. The build (see the swGeneration plugin in vite.config.ts) fills in
// the generation id and the asset list and emits the real sw.js, so the worker
// can never disagree with the bundle that shipped and nobody has to remember
// to bump a cache name by hand.
//
// The values are baked IN rather than fetched at runtime. A first attempt read
// them from a generated manifest over the network, and it failed the offline
// test immediately: a service worker is killed and restarted constantly, and a
// restarted one with no network could not even learn the name of its own cache
// — so it served nothing at all. Anything the worker needs in order to answer
// a request offline has to live inside the worker.
//
// CacheStorage is scoped to the ORIGIN, not the path, and every one of our
// projects lives under ruben-arconada.github.io — Abismo and Abismo 2 share
// this namespace. Cache names therefore carry a project prefix, and the sweep
// in activate() may only ever touch keys wearing it. A plain
// `keys.filter(k => k !== CACHE)` deletes the neighbours' offline caches; it
// did, for months. See AGENTS.md.
const CACHE_PREFIX = 'tokyo-loop-'
/** Replaced at build time with a hash of this build's asset names. */
const GENERATION = '__GENERATION__'
const SHELL_SHA256 = '__SHELL_SHA256__'
const SHELL_URL = new URL('./index.html', location.href).href
/** Replaced at build time with the files this build actually emitted. */
const ASSETS = __ASSETS__
/**
 * Replaced at build time with the entries of ASSETS whose NAME carries their
 * content hash — the bundles, which the plugin takes from Rollup's output and
 * nowhere else. Everything else in ASSETS keeps its name (the icon, the
 * privacy page) and is revalidated at install.
 */
const CONTENT_NAMED = __CONTENT_NAMED__
const CACHE = CACHE_PREFIX + GENERATION
const RETIRED_PA_PATH = new URL('./audio/pa/', location.href).pathname
const BUNDLES = new Set(CONTENT_NAMED.map((name) => new URL(name, location.href).href))

// A 200 with an empty body is a successful fetch and even passes addAll.
// Check the actual decoded bytes. Content-Length may be absent or compressed.
async function hasBytes(res, allowHtml = false) {
  if (!res || res.status !== 200 || (!allowHtml && isHtml(res))) return false
  try {
    return (await res.arrayBuffer()).byteLength > 0
  } catch {
    return false
  }
}

// During a rolling deploy the CDN can send a perfectly readable index.html
// from another build. Activating that pair would delete the only cache that
// contains the scripts named by the page. Hash just this small document.
async function matchesShell(res) {
  if (!res || res.status !== 200 || !isHtml(res)) return false
  try {
    const bytes = await crypto.subtle.digest('SHA-256', await res.arrayBuffer())
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('') === SHELL_SHA256
  } catch {
    return false
  }
}

// Check what was stored, once per installation. Retry a broken entry outside
// the HTTP cache. A second failure aborts this generation before activation.
async function checkStored(cache, key) {
  const valid = key === './index.html' ? matchesShell : res => hasBytes(res, key.endsWith('.html'))
  if (await valid(await cache.match(key))) return
  const retry = await fetch(key, { cache: 'reload' })
  if (await valid(retry.clone())) {
    await cache.put(key, retry)
    if (await valid(await cache.match(key))) return
  }
  throw new Error(`Incomplete offline file: ${key}`)
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      try {
        // ORDER MATTERS. Every bundle is stored FIRST; the HTML that points
        // at them goes in last. If a bundle fails, addAll rejects, install
        // fails, and the previous generation keeps serving — instead of
        // leaving a page cached that asks for scripts nobody has. An
        // interrupted update costs you the update, never the working copy.
        //
        // A file whose name never changes goes PAST the HTTP cache ('no-cache':
        // revalidated with its ETag, the same mode as index.html below). The
        // generation id is computed from those files' CONTENT, so a new
        // generation promises their new bytes — but Pages serves them with
        // max-age=600, and a player who opened the game in the ten minutes
        // before a deploy had the old ones still "fresh" in the HTTP cache. A
        // plain addAll would save the old icon and privacy page in the new
        // generation, then activate() would sweep the old one. A hashed bundle
        // cannot be stale under its own name, so it keeps the default mode and
        // is not downloaded again for nothing. The split is by provenance, not
        // by a pattern on the name: anything the plugin does not declare
        // content-named — including any fixed file added later — gets the safe
        // mode by default.
        await cache.addAll(
          ASSETS.map((f) => (CONTENT_NAMED.includes(f) ? `./${f}` : new Request(`./${f}`, { cache: 'no-cache' }))),
        )
        // Serial reads bound peak memory to a single file even on mobile.
        for (const file of ASSETS) await checkStored(cache, `./${file}`)
        const shell = await fetch('./index.html', { cache: 'no-cache' })
        if (!shell.ok) throw new Error(`index.html: ${shell.status}`)
        await cache.put('./index.html', shell)
        await checkStored(cache, './index.html')
        await cache.put('./', await cache.match('./index.html'))
        if (!(await matchesShell(await cache.match('./')))) throw new Error('Incomplete offline launch page')
        await cache.add(new Request('./manifest.webmanifest', { cache: 'no-cache' }))
        await checkStored(cache, './manifest.webmanifest')
      } catch (err) {
        // caches.open() has already created the generation by the time a
        // download fails, so a half-deployed update would leave an empty
        // cache sitting there until some later activate() swept it. Drop it
        // now: a failed install should leave no trace at all.
        await caches.delete(CACHE)
        throw err
      }
      // Only now is this generation complete and safe to switch to.
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          // Our own superseded generations, and nothing else on this origin.
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  )
})

/**
 * How long a navigation waits for the network before the offline copy answers
 * instead. Long enough that an ordinary connection wins, short enough that
 * nobody is left staring at an empty launch screen.
 */
const NAVIGATION_TIMEOUT_MS = 3000

/**
 * Where a navigated-to document lives in the cache: looked up by PATH.
 *
 * `cache.match(request)` compares the query string as well, so
 * `…/tokyo-loop/?seed=kioto` found nothing offline unless that exact URL had
 * been visited with a connection. The query never selects a different
 * document here — `?seed`, `?canon` and `?sectors` are read by the page — and
 * a directory URL is simply its index.html, which is the name install() stored
 * it under.
 */
function documentKey(url) {
  return url.origin + (url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname)
}

function isHtml(res) {
  return (res.headers.get('content-type') || '').includes('text/html')
}

/**
 * A response worth showing in place of the offline copy. An opaque redirect
 * has to be passed through for the browser to follow it; a 404 or a 5xx from
 * a host having a bad minute is no improvement on a working game.
 */
function usable(res) {
  return !!res && (res.ok || res.type === 'opaqueredirect')
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin) return

  event.respondWith(
    (async () => {
      // activate() removed the old app caches, but a tab claimed mid-game
      // can still request the retired recordings. Even a fetch for a file
      // deleted from Pages could copy it back from the browser's HTTP cache.
      if (url.pathname.startsWith(RETIRED_PA_PATH)) {
        return new Response(null, { status: 410, headers: { 'Cache-Control': 'no-store' } })
      }
      const cache = await caches.open(CACHE)
      const isNavigation = event.request.mode === 'navigate'
      const documentUrl = documentKey(url)
      const cached = await cache.match(isNavigation ? documentUrl : event.request)
      // An immutable bundle cannot improve on revalidation. Avoid a second
      // writer and recover even if storage lost the body after activation.
      const bundle = !isNavigation && BUNDLES.has(url.href)
      if (bundle && cached && await hasBytes(cached.clone())) return cached
      // The write is part of the promise, not fired and forgotten: a response
      // that never reaches the cache is a revalidation that did not happen.
      const controller = isNavigation && cached ? new AbortController() : null
      const options = controller ? { signal: controller.signal } : bundle ? { cache: 'reload' } : undefined
      const network = fetch(event.request, options)
        .then(async (res) => {
          // HTML is NEVER written here. A document belongs to the generation
          // whose install() stored it, next to the exact bundles it asks for.
          // This handler used to store whatever HTML a navigation fetched —
          // and right after a deploy the worker still in charge is the OLD
          // one, so it filed the NEW shell in its own cache, on top of the
          // shell that matched its bundles. If the new generation then failed
          // to install (a closed app, a dropped connection: install cleans up
          // after itself), the next launch without network served a page
          // asking for scripts nobody had. Install's whole promise — an
          // interrupted update costs you the update, never the working copy —
          // undone by a second writer. The new shell arrives with its own
          // generation or not at all.
          if (isNavigation) {
            // Until the new worker has installed the matching assets, the
            // active generation is the only one guaranteed to start. This
            // also rejects a stale or truncated HTML 200 after activation.
            if (cached && documentUrl === SHELL_URL && res.ok && !(await matchesShell(res.clone()))) return null
            return res
          }
          // A fetch from script can also receive a text/plain maintenance
          // message at either launch URL. The URL itself is reserved.
          if (documentUrl === SHELL_URL) return res
          if (!(await hasBytes(res.clone()))) return bundle ? Response.error() : res
          try {
            await cache.put(event.request, res.clone())
          } catch {
            // Out of quota. The response itself is perfectly good; before
            // this guard a failed write turned it into "no network".
          }
          return res
        })
        .catch(() => null)
      // Serving `cached` returns BEFORE the network settles, and a worker with
      // nothing left to do gets killed — taking the pending write with it. The
      // browser keeps it alive for whatever waitUntil is given, so the
      // background revalidation actually completes.
      event.waitUntil(network)
      // The only hashed assets left here were missing or unreadable.
      if (!isNavigation) return (!bundle && cached) || (await network) || Response.error()
      // With nothing stored there is nothing to fall back to: wait for the
      // network however long it takes.
      if (!cached) return (await network) || Response.error()
      // …but with a complete offline copy in hand, "prefer" is not "wait for
      // ever". fetch() only REJECTS when there is no network at all. On a
      // connection that is present and not answering — a tunnel, one bar of
      // signal, a captive portal swallowing HTTPS — it hangs until the
      // browser's own timeout, a minute or more, and for all of it the
      // installed game showed an empty launch screen while holding every file
      // it needed. Cancel a stalled request once its offline copy wins.
      let timer
      const fresh = await Promise.race([
        network,
        new Promise((resolve) => {
          timer = setTimeout(() => {
            controller.abort()
            resolve(null)
          }, NAVIGATION_TIMEOUT_MS)
        }),
      ])
      clearTimeout(timer)
      return usable(fresh) ? fresh : cached
    })(),
  )
})
