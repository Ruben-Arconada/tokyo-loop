import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// ————————————————————————————————————————————————————————————————
// The build times reach the PerfLog header from where each builder is
// called, and the cab's bake only ever runs while the cab is being built.
// Both are source facts, checked on the source.
// ————————————————————————————————————————————————————————————————

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const read = (rel: string) => readFileSync(join(SRC, rel), 'utf8')

function sources(dir = SRC): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [p] : []
  })
}

/** The class members of a source file, by name, with their bodies (two-space indented declarations). */
function members(src: string): Map<string, string> {
  const out = new Map<string, string>()
  const re = /^ {2}(?:(?:private|protected|public|static|readonly|async|get|set) )*(\w+)\s*(?:<[^>]*>)?\(/gm
  const starts: { name: string; at: number }[] = []
  for (let m = re.exec(src); m; m = re.exec(src)) starts.push({ name: m[1], at: m.index })
  starts.forEach((s, i) => out.set(s.name, (out.get(s.name) ?? '') + src.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : src.length)))
  return out
}

test('Diego: bakeCabLight solo se llama al construir la cabina — nunca por frame', () => {
  // Nobody outside CabInterior calls it (its own definition aside).
  for (const file of sources()) {
    const src = readFileSync(file, 'utf8')
    const calls = (src.match(/\bbakeCabLight\(/g) ?? []).length
    if (file.endsWith('cabBake.ts')) assert.equal(calls, 1, 'cabBake.ts solo la define')
    else if (file.endsWith('CabInterior.ts')) assert.equal(calls, 1, 'una sola llamada en CabInterior')
    else assert.equal(calls, 0, `${file} llama a bakeCabLight`)
  }
  const cab = members(read('game/CabInterior.ts'))
  const callers = (needle: string) => [...cab].filter(([, body]) => body.includes(needle)).map(([name]) => name)
  // In CabInterior: only bakeMerged bakes…
  assert.deepEqual(callers('bakeCabLight('), ['bakeMerged'])
  // …bakeMerged is only called by builders…
  const mergers = callers('this.bakeMerged(')
  assert.ok(mergers.length >= 3, `${mergers.join(', ')}`)
  for (const name of mergers) assert.ok(/^build/.test(name), `${name} hornea y no es un builder`)
  // …and builders are only called from the constructor or from other builders.
  for (const [name, body] of cab) {
    if (name === 'constructor' || /^build/.test(name)) continue
    assert.ok(!/this\.build\w*\(/.test(body), `${name} llama a un builder`)
    assert.ok(!body.includes('this.bakeMerged('), `${name} hornea`)
  }
  assert.ok(cab.has('update') && cab.has('constructor'))
})

test('los cuatro tiempos de construcción se toman donde se construye, una vez, también en producción', () => {
  // Each one sits right around its builder's call, not behind import.meta.env.DEV.
  const city = read('game/City.ts')
  assert.match(city, /timeBuild\('fabric', \(\) =>\s*buildCityFabric\(/)
  const scenery = read('game/Scenery.ts')
  assert.match(scenery, /timeBuild\('ridge', \(\) => this\.buildDistantRanges\(\)\)/)
  assert.match(scenery, /timeBuild\('groves', \(\) => this\.buildGroves\(\)\)/)
  const cab = read('game/CabInterior.ts')
  const ctor = members(cab).get('constructor')!
  assert.ok(ctor.includes("recordBuildMs('cabBake', this.bakeMs)"))
  for (const [file, src] of [['City.ts', city], ['Scenery.ts', scenery], ['CabInterior.ts', ctor]] as const) {
    for (const line of src.split('\n').filter((l) => /timeBuild\(|recordBuildMs\(/.test(l))) {
      assert.ok(!line.includes('DEV'), `${file}: ${line.trim()}`)
    }
  }
  // Once: no builder is timed from a per-frame method.
  for (const [name, body] of members(scenery)) {
    if (['update', 'beforeRender'].includes(name)) assert.ok(!/timeBuild|recordBuildMs/.test(body), `Scenery.${name}`)
  }
  for (const [name, body] of members(cab)) {
    if (name !== 'constructor') assert.ok(!/recordBuildMs/.test(body), `CabInterior.${name}`)
  }
})
