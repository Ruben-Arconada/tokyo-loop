import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { STATIONS } from '../src/data/stations.ts'

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('la versión de web, bloqueo de paquetes y aplicación iOS coincide', () => {
  const pkg = JSON.parse(read('package.json'))
  const lock = JSON.parse(read('package-lock.json'))
  const ios = read('ios/Info.plist')
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages[''].version, pkg.version)
  assert.equal(ios.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1], pkg.version)
})

test('la portada, la instalación y la vista previa compartida anuncian la misma línea', () => {
  const html = read('index.html')
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  assert.equal(html.match(/<title>([^<]+)<\/title>/)?.[1], manifest.name)
  assert.equal(html.match(/property="og:title" content="([^"]+)"/)?.[1], manifest.name)
  assert.equal(html.match(/name="apple-mobile-web-app-title" content="([^"]+)"/)?.[1], manifest.short_name)
  const preview = html.match(/property="og:description"[^>]+content="([^"]+)"/)?.[1]
  for (const summary of [manifest.description, preview]) {
    assert.match(summary, new RegExp('\\b' + STATIONS.length + '\\b'))
  }
})
