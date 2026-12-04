import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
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
  // The one request the game makes while running — the announcement clips —
  // has to resolve against the document too, or the PA is silent with no
  // error anywhere (the loader swallows a failed clip on purpose).
  assert.ok(
    scripts(files).some(([, code]) => code.includes('./audio/pa/')),
    'the PA clips are not requested relative to the document',
  )
  // The tester's listening screen (ui/jukebox.ts) and the catalogue it speaks
  // through are lab tools: neither the markup nor the wording may ship…
  for (const [name, code] of scripts(files)) {
    assert.equal(code.includes('jukebox-'), false, `${name} carries the tester's listening screen`)
    // The pause-menu button that opens it, and its listener: `jukebox-` does not match `btn-jukebox`.
    assert.equal(code.includes('btn-jukebox'), false, `${name} carries the button to the listening screen`)
    assert.equal(code.includes('Station jingles'), false, `${name} carries the tester catalogue`)
  }
  // …and the jingles themselves must: they are the game, not a tool.
  assert.ok(
    scripts(files).some(([, code]) => code.includes('miyakoBushi')),
    'the store build lost the station jingles',
  )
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
  // The web build is the one a tester opens with ?tester=1: the listening screen has to be in it. Each
  // needle the store test forbids is found here, or a rename would let that test pass on nothing.
  assert.ok(scripts(files).some(([, code]) => code.includes('jukebox-')), 'the Pages build lost the listening screen')
  assert.ok(scripts(files).some(([, code]) => code.includes('btn-jukebox')), 'the Pages build lost the button to the listening screen')
  assert.ok(scripts(files).some(([, code]) => code.includes('Station jingles')), 'the Pages build lost the tester catalogue')

  const worker = files.get('sw.js')
  assert.ok(worker, 'sw.js was not emitted')
  // Baked in, not left as placeholders (AGENTS.md: the worker cannot learn
  // its own cache name from the network).
  assert.doesNotMatch(worker, /__GENERATION__|__ASSETS__/)
  assert.match(worker, /const GENERATION = '[0-9a-f]{8}'/)
  const listed = JSON.parse(worker.match(/const ASSETS = (\[.*?\])/)![1]) as string[]
  // Every bundle the build produced is in the precache list…
  for (const name of files.keys()) {
    if (/\.(js|css)$/.test(name) && name !== 'sw.js') assert.ok(listed.includes(name), `${name} is not precached`)
  }
  // …and nothing in the list is a bundle that was not produced.
  for (const name of listed.filter((f) => f.startsWith('assets/'))) assert.ok(files.has(name), `${name} is precached but was not emitted`)
  // The files that live in public/ and never pass through the bundle — so
  // nothing but this list makes them available offline: every announcement
  // clip on disk, and the privacy page an installed PWA links to.
  const clips = readdirSync(new URL('../public/audio/pa/', import.meta.url)).filter((f) => f.endsWith('.m4a'))
  assert.ok(clips.length > 0, 'no announcement clips found in public/audio/pa')
  for (const clip of clips) assert.ok(listed.includes(`audio/pa/${clip}`), `${clip} is not precached: silent PA offline`)
  assert.ok(listed.includes('privacy/index.html'))
})
