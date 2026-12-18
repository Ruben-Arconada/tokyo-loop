import { bakeHouses } from './scripts/bakeHouses.ts'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

/**
 * Emits the real `sw.js` from `src/sw-template.js`, baking in this build's
 * generation id and the exact list of files it produced.
 *
 * The worker used to precache by parsing index.html for script/href tags at
 * install time, with a cache name bumped by hand. Two problems followed:
 * forget the bump and every deploy piled its hashed assets into the same cache
 * forever, and a hand-written list can disagree with what the build actually
 * emitted. Generated here, the worker cannot fall out of step with the bundle,
 * and each build gets its own cache generation to sweep the previous one
 * against.
 *
 * Baked in rather than fetched: values the worker needs in order to serve a
 * request offline cannot themselves require the network. See the template.
 */
function swGeneration(): Plugin {
  return {
    name: 'sw-generation',
    apply: 'build',
    // Hash the HTML that Vite actually emits, including the final asset URLs.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const shell = bundle['index.html']
      if (shell?.type !== 'asset') this.error('sw-generation: index.html was not emitted')
      const shellHash = createHash('sha256').update(shell.source).digest('hex')
      // Icons requested before the first worker takes control won't have
      // passed through its fetch handler when the player next starts offline.
      const docs = [
        'privacy/index.html', 'icons/jl301.png', 'icons/icon-512.png', 'icons/icon-192.png',
        'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
      ].filter((f) => existsSync(fileURLToPath(new URL(`./public/${f}`, import.meta.url))))
      const bundles = Object.keys(bundle).filter((name) => /\.(js|css)$/.test(name))
      const files = bundles.concat(docs).sort()
      const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
      const template = read('./src/sw-template.js')
      // The id covers EVERYTHING a generation consists of, not just the asset
      // names. Hashing only the bundles left a hole: change the worker (or the
      // HTML, or the manifest) without touching a chunk and the new worker
      // reuses the LIVE cache's name — so if its install then failed, the
      // clean-up would delete the generation that was working. Fold in the
      // template, the HTML shell and the manifest and that cannot happen: a
      // different worker is always a different generation.
      // The bundles carry a content hash in their NAME, so listing them is
      // enough. For fixed names, include the actual bytes.
      const joined = [
        files.join('|'),
        template,
        shellHash,
        read('./public/manifest.webmanifest'),
        // Fixed names again, so their content goes in too: an edited privacy
        // page must be a new generation, not the old one served from cache.
        // One code unit per byte, including binary PNGs.
        ...docs.map((f) => readFileSync(new URL(`./public/${f}`, import.meta.url), 'latin1')),
      ].join('\0')
      let h = 0x811c9dc5
      for (let i = 0; i < joined.length; i++) {
        h ^= joined.charCodeAt(i)
        h = Math.imul(h, 0x01000193)
      }
      const generation = (h >>> 0).toString(16).padStart(8, '0')
      const source = template
        .replace('__GENERATION__', generation)
        .replace('__SHELL_SHA256__', shellHash)
        .replace('__ASSETS__', JSON.stringify(files))
        // Rollup's output is content-hashed by name (the same fact that lets
        // the id above list bundles by name only); what came from disk is not.
        // The worker revalidates everything NOT on this list at install.
        .replace('__CONTENT_NAMED__', JSON.stringify([...bundles].sort()))
      if (/__GENERATION__|__SHELL_SHA256__|__ASSETS__|__CONTENT_NAMED__/.test(source)) {
        throw new Error('sw-generation: the template placeholders were not substituted')
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

/**
 * Version and commit, baked in so a performance log can say WHICH build
 * produced it. Two laps are only comparable if you know that, and up to now
 * the log recorded the seed and the device but not the code.
 *
 * Both are best-effort: a tarball without git still builds, it just reports
 * an unknown commit rather than failing the deploy over a label.
 */
function buildStamp(): { version: string; commit: string } {
  const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
  // Keep the numeric version shared with iOS. Remove releaseCandidate on
  // stable builds so About and performance reports show just the version.
  const pkg = JSON.parse(read('./package.json'))
  const version = pkg.releaseCandidate ? `${pkg.version} RC${pkg.releaseCandidate}` : pkg.version
  let commit = 'desconocido'
  try {
    // Asked of THIS tree, not of wherever vite was launched from: a worktree
    // served from the main checkout (`vite .claude/worktrees/x`) used to wear
    // the main checkout's commit, so two trees measured side by side carried
    // the same label. The stamp is still taken once, at startup: a dev server
    // left running across a commit keeps the old one until it is restarted.
    // And a plain copy with no `.git` of its own, sitting inside some other
    // checkout, still answers with that checkout's commit: git walks up.
    const here = fileURLToPath(new URL('.', import.meta.url))
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', cwd: here }).trim()
  } catch {
    // No git here (tarball, or a build sandbox without it) — not worth failing over.
  }
  return { version, commit }
}

// Opt in to the same static assets on Pages and in the native wrapper.
// An old checkout may still contain the former, non-redistributable PA files.
function publicAssets(): Plugin {
  return {
    name: 'japan-loop-public-assets',
    apply: 'build',
    enforce: 'post',
    buildStart() {
      const icons = new URL('./public/icons/', import.meta.url)
      const names = ['manifest.webmanifest', 'privacy/index.html',
        ...readdirSync(icons).filter(name => name.endsWith('.png')).map(name => 'icons/' + name)]
      for (const fileName of names) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(new URL('./public/' + fileName, import.meta.url)) })
      }
    },
    generateBundle(_options, bundle) {
      for (const [name, file] of Object.entries(bundle)) {
        if (name.startsWith('audio/pa/') || /\.m4a$/i.test(name)
          || (file.type === 'chunk' && file.code.includes('audio/pa/'))) {
          this.error('Uncleared PA audio in release: ' + name)
        }
      }
    },
  }
}

/**
 * The store flavour's own check. The whole point of that build is what it does
 * NOT contain, and an absence is exactly the kind of property that regresses
 * without anyone noticing: one stray absolute path and the wrapper shows a
 * black screen, one surviving `register()` and Android grows a second cache
 * between the player and the version the store just installed. So the build
 * fails instead of shipping it.
 */
function storeFlavourGuard(): Plugin {
  return {
    name: 'store-flavour-guard',
    apply: 'build',
    // After Vite's own plugins, so index.html is already in the bundle.
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const [name, file] of Object.entries(bundle)) {
        if (name === 'sw.js') this.error('store build: a service worker was emitted')
        const text = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : ''
        if (file.type === 'chunk' && text.includes('serviceWorker')) {
          this.error(`store build: ${name} still references navigator.serviceWorker`)
        }
        // The og:url/og:image metadata in index.html is an absolute https URL
        // and may keep naming the Pages site; a PATH that starts there may not.
        if (/["'`(=]\/tokyo-loop\//.test(text)) {
          this.error(`store build: ${name} contains the GitHub Pages base path /tokyo-loop/`)
        }
      }
    },
  }
}

export default defineConfig(({ command, mode }) => {
  // The store flavour (`npm run build:store`): what goes inside a native
  // wrapper for the App Store / Google Play. Read through loadEnv — the same
  // function that fills `import.meta.env` — so this file and the game code can
  // never disagree about which build this is.
  const store = loadEnv(mode, process.cwd(), 'VITE_').VITE_STORE_BUILD === '1'
  // Pages serves the project site from https://<user>.github.io/tokyo-loop/,
  // so that build needs the absolute base. A wrapper serves the folder from the
  // ROOT of its own origin (capacitor://localhost/, https://localhost/), where
  // /tokyo-loop/… is a 404 for every script: relative paths work at any root.
  const base = command !== 'build' ? '/' : store ? './' : '/tokyo-loop/'
  return {
    base,
    // No service worker in the store build, emitted or registered (main.ts
    // drops the registration behind the same flag). The package already IS the
    // offline copy; a worker on top would serve yesterday's files out of its
    // own cache after the store had installed today's.
    plugins: [publicAssets(), store ? storeFlavourGuard() : swGeneration()],
    define: {
      __JL_BAKED_HOUSES__: JSON.stringify(loadEnv(mode, process.cwd(), 'JL_ALBA_HOUSES').JL_ALBA_HOUSES === '1' ? bakeHouses().toString('base64') : ''),
      __APP_VERSION__: JSON.stringify(buildStamp().version),
      __APP_COMMIT__: JSON.stringify(buildStamp().commit),
    },
    build: {
      // Kept apart so a store build can never be deployed to Pages by mistake
      // (deploy.yml uploads dist/), nor the other way round.
      outDir: store ? 'dist-store' : 'dist',
      copyPublicDir: false,
      // The floor, written down. These are exactly the engines Vite 8 targets
      // by default («baseline widely available» — browsers from the first half
      // of 2023), so pinning them changes no emitted byte today; what it
      // changes is that a future Vite can no longer move the oldest supported
      // phone just by being upgraded. The floor is right for this game on its
      // own terms: all of them have WebGL 2 (three r185 has no fallback),
      // Safari 16.4 is where iOS gained the Screen Wake Lock the game holds
      // while driving, and nothing older has ever been tested. A native wrapper
      // may declare a HIGHER minimum OS; it must not declare a lower one.
      target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
      // The three.js vendor chunk is ~569 kB minified and cannot meaningfully
      // shrink — raise the warning bar so a clean build reads as clean.
      chunkSizeWarningLimit: 620,
      // Code-split (RC gate item): three.js is ~2/3 of the bundle and changes
      // only when the dependency bumps — in its own chunk, a gameplay-only
      // deploy leaves the heavy vendor chunk cached on every returning phone,
      // and the two files download in parallel on a cold start.
      rollupOptions: {
        output: {
          // Rolldown (vite 8) only takes the function form.
          manualChunks(id: string) {
            if (id.includes('node_modules/three')) return 'three'
          },
        },
      },
    },
  }
})
