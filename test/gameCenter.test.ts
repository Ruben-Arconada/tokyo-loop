import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { Passport } from '../src/game/passport.ts'
import { ON_TIME_TOLERANCE } from '../src/game/Schedule.ts'
import { type StopResult } from '../src/game/Train.ts'
import { gameCenterBridge, gameCenterResults, perfectStops, PrecisionService, precisionService } from '../src/game/gameCenter.ts'

const original = ['localStorage', 'webkit'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const)
afterEach(() => {
  for (const [k, desc] of original) {
    if (desc) Object.defineProperty(globalThis, k, desc)
    else Reflect.deleteProperty(globalThis, k)
  }
})
function memory() {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } })
  return values
}

function stop(errorUnits: number): StopResult {
  return { grade: Math.abs(errorUnits) <= 3 ? 'perfect' : 'ok', errorUnits }
}

function complete(run: PrecisionService, errors = [1, -2, 0]) {
  errors.forEach((value, i) => run.stop(i+1, stop(value), ON_TIME_TOLERANCE, 'normal', 'dry'))
}

test('Game Center is dormant without a configured native bridge and never posts during discovery', () => {
  assert.ok(precisionService instanceof PrecisionService)
  assert.equal(gameCenterBridge(), undefined)
  Object.defineProperty(globalThis, 'webkit', {configurable: true, get() { throw Error('unavailable') }})
  assert.equal(gameCenterBridge(), undefined)
  const bridge = { postMessage() { assert.fail('unexpected transmission') } }
  Object.defineProperty(globalThis, 'webkit', {configurable: true, value: {messageHandlers: {japanLoopGameCenter: bridge}}})
  assert.equal(gameCenterBridge(), bridge)
  assert.deepEqual(gameCenterResults(new Passport(), new PrecisionService()), { awards: [] })
})

test('JL01→04 uses the sum of absolute errors, rounded once, and only improves a lower score', () => {
  assert.deepEqual(STATIONS.slice(0, 4).map(s => s.placeId), ['nagoya', 'himeji', 'susukino', 'nishiki'])
  const values = memory()
  const run = new PrecisionService()
  run.start(0, 'normal', 'dry')
  complete(run, [1.004, -1.004, -0.003])
  assert.equal(run.bestCm, 201)
  assert.equal(values.size, 1)
  assert.equal(new PrecisionService().bestCm, 201)
  run.start(0, 'normal', 'dry')
  complete(run, [26, -26, 26])
  assert.equal(run.bestCm, 201)
  run.start(0, 'normal', 'dry')
  complete(run, [0, 0, 0])
  assert.equal(new PrecisionService().bestCm, 0)
})

test('a late stop, changed conditions, missing stop, malformed arrival or jump voids that attempt', () => {
  const values = memory()
  for (const breakRun of [
    (s: PrecisionService) => s.interrupt(),
    (s: PrecisionService) => s.stop(2, stop(0), ON_TIME_TOLERANCE + 0.001, 'normal', 'dry'),
    (s: PrecisionService) => s.stop(2, stop(0), NaN, 'normal', 'dry'),
    (s: PrecisionService) => s.stop(2, stop(Infinity), 1, 'normal', 'dry'),
    (s: PrecisionService) => s.stop(2, stop(-26.01), 1, 'normal', 'dry'),
    (s: PrecisionService) => s.stop(2, {grade:'overshot', errorUnits: 1}, 1, 'normal', 'dry'),
    (s: PrecisionService) => s.stop(2, stop(0), 0, 'strict', 'dry'),
    (s: PrecisionService) => s.stop(2, stop(0), 0, 'normal', 'wet'),
    (s: PrecisionService) => s.stop(1, stop(0), 0, 'normal', 'dry'),
    (s: PrecisionService) => s.stop(3, stop(0), 0, 'normal', 'dry'),
  ]) {
    const run = new PrecisionService()
    run.start(0, 'normal', 'dry')
    run.stop(1, stop(0), 0, 'normal', 'dry')
    breakRun(run)
    run.stop(3, stop(0), 0, 'normal', 'dry')
    assert.equal(run.bestCm, undefined)
  }
  for (const args of [[1,'normal','dry'],[0,'relaxed','dry'],[0,'normal','snow']] as const) {
    const run = new PrecisionService()
    run.start(args[0], args[1], args[2])
    complete(run)
    assert.equal(run.bestCm, undefined)
  }
  assert.equal(values.size, 0)
})

test('invalid saved marks are ignored and a full device can still finish a session', () => {
  for (const bad of ['-1','0.1','1e3','NaN','7801','0x1','', ' 1']) {
    Object.defineProperty(globalThis,'localStorage',{ configurable:true, value:{ getItem:()=>bad } })
    assert.equal(new PrecisionService().bestCm, undefined)
  }
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get() { throw Error('blocked') }})
  const run = new PrecisionService()
  run.start(0,'normal','dry')
  complete(run)
  assert.equal(run.bestCm, 300)
})

test('the five local awards include old services and require 47 different perfect seals', () => {
  memory()
  const book = new Passport()
  const run = new PrecisionService()
  const awards = (b = book) => gameCenterResults(b, run).awards
  for (let i=1;i<=47;i++) {
    book.record(i % 47, i===1 ? 'good' : 'perfect')
    if (i===3) assert.deepEqual(awards(), ['service3'])
    if (i===5) assert.deepEqual(awards(), ['service3','service5'])
    if (i===10) assert.deepEqual(awards(), ['service3','service5','service10'])
  }
  assert.deepEqual(awards(new Passport()), ['service3','service5','service10','collector'])
  assert.equal(perfectStops(book), 46)
  book.record(1, 'perfect')
  assert.equal(perfectStops(book), 47)
  run.start(0, 'normal', 'dry')
  complete(run)
  assert.deepEqual(gameCenterResults(new Passport(), run), {
    awards: ['service3','service5','service10','collector','perfect'], cm: 300,
  })
})
