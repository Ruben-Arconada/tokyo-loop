import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite'

// ————————————————————————————————————————————————————————————————
// The two flavours of the build, checked where the pipeline looks.
//
// `npm run build:store` carries its own guard (vite.config.ts fails the build
// if a `/tokyo-loop/` path or a service worker leaks into it) — but a guard
// only bites when somebody runs it, and nobody runs the store build until the
// day the game is packaged for a store. Everything in between is edited
// against the Pages build alone: one absolute link, one `navigator.
// serviceWorker` added for a web-only nicety, and the store flavour is broken
// with every check still green.
//
// deploy.yml runs `npm test` before it builds, so building both flavours HERE
// is what makes that guard part of every push. Nothing is written to disk
// (`write: false`), and `public/` is not involved: these are the emitted
// files, in memory.
// ————————————————————————————————————————————————————————————————

const root = fileURLToPath(new URL('..', import.meta.url))

/** Builds one flavour in memory and returns every emitted file as text, by name. */
async function buildFlavour(store: boolean, extraPlugins: Plugin[] = []): Promise<Map<string, string>> {
  // The same switch `npm run build:store` flips. vite.config.ts and the game
  // code both read it through Vite's env loading, which includes process.env.
  if (store) process.env.VITE_STORE_BUILD = '1'
  else delete process.env.VITE_STORE_BUILD
  try {
    const result = await build({ root, logLevel: 'silent', plugins: extraPlugins, build: { write: false } })
    const files = new Map<string, string>()
    for (const bundle of Array.isArray(result) ? result : [result]) {
      if (!('output' in bundle)) continue
      for (const file of bundle.output) {
        files.set(file.fileName, file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '')
      }
    }
    return files
  } finally {
    delete process.env.VITE_STORE_BUILD
  }
}

const scripts = (files: Map<string, string>) => [...files].filter(([name]) => name.endsWith('.js') && name !== 'sw.js')

// A public PWA can retain a previous tester flag for years. Both bundles
// must omit the controls and translations even when that flag is present.
function assertPlayerBuild(files: Map<string, string>) {
  const bundles = scripts(files)
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const stamp = pkg.releaseCandidate ? `${pkg.version} RC${pkg.releaseCandidate}` : pkg.version
  assert.ok(bundles.some(([, code]) => code.includes(stamp)), 'missing player build label')
  for (const name of ['icons/jl301.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'manifest.webmanifest', 'privacy/index.html']) {
    assert.ok(files.has(name), 'missing ' + name)
  }
  for (const name of files.keys()) assert.doesNotMatch(name, /^audio\/pa\/|\.m4a$/i)
  for (const [name, code] of bundles) {
    assert.doesNotMatch(code, /audio\/pa\/|data-pa=["'](?:es|en)|yamanote-pa-lang|speechSynthesis/, name + ' still references retired speech')
  }
  const packs = bundles.filter(([, code]) => code.includes('data:audio/mpeg;base64,'))
  assert.equal(packs.length, 48, '47 station modules and one shared door module')
  for (const [file] of packs) {
    assert.ok(!file.startsWith('assets/index-'), 'audio bytes leaked into main')
    if (files.has('sw.js')) assert.ok(files.get('sw.js')!.includes(file), file + ' missing offline')
  }
  for (const [name, code] of files) {
    if (!name.endsWith('.js') && !name.endsWith('.css')) continue
    for (const marker of [
      'cabfinish', 'npclife', 'shadowStride=', 'yamanote-tester', 'tokyo-loop-perf-log',
      'btn-teleport', 'teleport-grid', 'data-tp', 'teleport.title', 'Go to a station',
      'btn-perf', 'btn-probe', 'perf-chip', 'probe-progress', 'KeyP',
      'btn-jukebox', 'jukebox-', 'Station jingles',
      '__game', '__audio', '__worldHash', '__semanticHash', '__checkWorld', '__harness', '__artworkHash',
      '__pose', '__shot', '__measure', 'checkWorld',
    ]) {
      assert.equal(code.includes(marker), false, name + ' still includes developer feature ' + marker)
    }
  }
  assert.ok(bundles.some(([, code]) => code.includes('miyakoBushi')), 'lost the station jingles')
  assert.ok(bundles.some(([, code]) => code.includes('btn-passport')), 'lost the station passport')
}

test('store flavour: relative paths, no service worker emitted or registered', async () => {
  const files = await buildFlavour(true)
  const html = files.get('index.html')
  assert.ok(html, 'index.html was not emitted')
  // A wrapper serves the folder from the ROOT of its own origin: an absolute
  // /tokyo-loop/… is a 404 for every script, i.e. the page background.
  assert.match(html, /<script type="module"[^>]* src="\.\/assets\//)
  assert.doesNotMatch(html, /(?:src|href)="\/tokyo-loop\//)
  assert.equal(files.has('sw.js'), false, 'the store build emitted a service worker')
  for (const [name, code] of scripts(files)) {
    assert.equal(code.includes('serviceWorker'), false, `${name} still registers a service worker`)
    assert.doesNotMatch(code, /["'`]\/tokyo-loop\//, `${name} carries the GitHub Pages base path`)
  }
  assertPlayerBuild(files)
})

test('store flavour: the guard fails the build when a service worker leaks back in', async () => {
  // The mutation the guard exists for, injected rather than imagined: a chunk
  // that mentions navigator.serviceWorker must stop the build, not ship.
  const leak: Plugin = {
    name: 'test-leak',
    renderChunk(code, chunk) {
      return chunk.isEntry ? `${code}\n;globalThis.__leak = () => navigator.serviceWorker;` : null
    },
  }
  await assert.rejects(buildFlavour(true, [leak]), /store build: .*serviceWorker/)
})

test('pages flavour: the Pages base, and a worker that precaches exactly what was emitted', async () => {
  const files = await buildFlavour(false)
  const html = files.get('index.html')
  assert.ok(html, 'index.html was not emitted')
  assert.match(html, /<script type="module"[^>]* src="\/tokyo-loop\/assets\//)
  assert.ok(scripts(files).some(([, code]) => code.includes('serviceWorker')), 'the Pages build no longer registers its worker')
  assertPlayerBuild(files)

  const worker = files.get('sw.js')
  assert.ok(worker, 'sw.js was not emitted')
  // Baked in, not left as placeholders (AGENTS.md: the worker cannot learn
  // its own cache name from the network).
  assert.doesNotMatch(worker, /__GENERATION__|__ASSETS__|__SHELL_SHA256__/)
  assert.match(worker, /const GENERATION = '[0-9a-f]{8}'/)
  assert.equal(worker.match(/const SHELL_SHA256 = '([0-9a-f]{64})'/)?.[1], createHash('sha256').update(html).digest('hex'))
  const listed = JSON.parse(worker.match(/const ASSETS = (\[.*?\])/)![1]) as string[]
  // Every bundle the build produced is in the precache list…
  for (const name of files.keys()) {
    if (/\.(js|css)$/.test(name) && name !== 'sw.js') assert.ok(listed.includes(name), `${name} is not precached`)
  }
  // …and nothing in the list is a bundle that was not produced.
  for (const name of listed.filter((f) => f.startsWith('assets/'))) assert.ok(files.has(name), `${name} is precached but was not emitted`)
  assert.ok(!listed.some(name => name.startsWith('audio/pa/') || name.endsWith('.m4a')))
  assert.ok(listed.includes('privacy/index.html'))
  for (const icon of ['jl301', 'icon-512', 'icon-192', 'icon-maskable-512', 'apple-touch-icon', 'favicon-32']) {
    assert.ok(listed.includes('icons/' + icon + '.png'), icon + ' must be available on the first offline launch')
  }
  // What the worker may take from the HTTP cache at install: exactly the
  // emitted bundles (content-hashed names). A fixed-name file on this list
  // would be precached stale for up to max-age after a deploy; a bundle
  // missing from it would only be downloaded again.
  assert.doesNotMatch(worker, /__CONTENT_NAMED__/)
  const contentNamed = JSON.parse(worker.match(/const CONTENT_NAMED = (\[.*?\])/)![1]) as string[]
  const emittedBundles = [...files.keys()].filter((name) => /\.(js|css)$/.test(name) && name !== 'sw.js').sort()
  assert.deepEqual(contentNamed, emittedBundles)
  for (const name of contentNamed) assert.ok(listed.includes(name), `${name} is content-named but not precached`)
  for (const fixed of listed.filter((f) => !f.startsWith('assets/'))) {
    assert.ok(!contentNamed.includes(fixed), `${fixed} keeps its name but would be precached through the HTTP cache`)
  }
})

test('neither flavour packages retired speech, even if a plugin reintroduces it', async () => {
  assert.equal(existsSync(new URL('../public/audio/pa/ja-frag.m4a', import.meta.url)), false)
  const leak: Plugin = {
    name: 'test-retired-pa',
    buildStart() {
      this.emitFile({ type: 'asset', fileName: 'audio/pa/ja-frag.m4a', source: 'fixture' })
    },
  }
  for (const store of [false, true]) await assert.rejects(buildFlavour(store, [leak]), /Uncleared PA audio/)
})
