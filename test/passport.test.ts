import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { Passport, PASSPORT_KEY, FIRST_SERVICE } from '../src/game/passport.ts'

const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
function storage(get: () => unknown) {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get })
}

function memory(raw?: string) {
  const values = new Map<string, string>()
  if (raw !== undefined) values.set(PASSPORT_KEY, raw)
  const store = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
  storage(() => store)
  return values
}

afterEach(() => {
  if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})

test('a fresh book has no stamp for the departure platform; all 47 arrivals survive a reload', () => {
  const saved = memory()
  const book = new Passport()
  assert.equal(book.count, 0)
  assert.equal(STATIONS[0].placeId, 'nagoya')
  assert.equal(book.best(STATIONS[0].placeId), undefined)
  assert.equal(book.best('tokyo'), undefined)
  assert.equal(saved.size, 0)
  for (let i = 1; i <= STATIONS.length; i++) {
    assert.equal(book.record(i % STATIONS.length, 'good').improved, true)
    assert.equal(book.count, i)
  }
  assert.equal(book.count, STATIONS.length)
  assert.match(PASSPORT_KEY, /^yamanote-/)
  assert.deepEqual([...saved.keys()], [PASSPORT_KEY])
  const reopened = new Passport()
  for (const { placeId } of STATIONS) assert.equal(reopened.best(placeId), 'good', placeId)
  assert.equal(reopened.count, STATIONS.length)
})

test('each station keeps its best grade, without touching the score or rewriting on a tie', () => {
  const saved = memory()
  saved.set('yamanote-best-score', '300')
  const book = new Passport()
  assert.equal(book.record(0, 'ok').improved, true)
  assert.equal(book.record(0, 'good').improved, true)
  assert.equal(book.record(1, 'ok').improved, true)
  assert.equal(book.record(0, 'perfect').improved, true)
  storage(() => ({ getItem: (key: string) => saved.get(key), setItem() { throw Error('full') } }))
  assert.equal(book.record(0, 'perfect').improved, false)
  assert.equal(book.record(0, 'good').improved, false)
  assert.equal(book.sessionOnly, false)
  const reopened = new Passport()
  assert.equal(reopened.best('nagoya'), 'perfect')
  assert.equal(reopened.best(STATIONS[1].placeId), 'ok')
  assert.equal(reopened.best('tokyo'), undefined)
  assert.equal(reopened.best('yokohama'), undefined)
  assert.equal(reopened.count, 2)
  assert.equal(saved.get('yamanote-best-score'), '300')
})

test('the bookmark follows the latest arrival while the record keeps the closest signed stop at each station', () => {
  memory()
  const book = new Passport()
  assert.equal(book.latestStamp, undefined)
  const last = STATIONS.length - 1
  const id = STATIONS[last].placeId
  book.record(last, 'good', 5.7)
  assert.equal(book.record(last, 'perfect', -2.95).improved, true)
  assert.equal(book.record(last, 'perfect', 0.81).improved, false)
  book.record(last, 'perfect', -0.81)
  assert.equal(book.bestOffset(id), 0.81)
  book.record(last, 'perfect', -0.308)
  book.record(0, 'perfect', 0)
  assert.equal(new Passport().latestStamp, 'nagoya')
  book.record(last, 'ok', 10)
  book.record(1, 'overshot', 27)
  book.interrupt()
  const reopened = new Passport()
  assert.equal(reopened.latestStamp, id)
  assert.equal(reopened.best(id), 'perfect')
  assert.equal(reopened.bestOffset(id), -0.308)
  assert.equal(reopened.bestOffset('nagoya'), 0)
  assert.equal(reopened.count, 2)
})

test('old medals never borrow an offset from a lower grade or a souvenir sharing their former platform', () => {
  memory(JSON.stringify({ stamps: { himeji: 'perfect', yokohama: 'good', nagoya: 'ok' } }))
  const book = new Passport()
  assert.equal(book.latestStamp, undefined)
  assert.equal(book.bestOffset('himeji'), undefined)
  book.record(1, 'good', 3.01)
  assert.equal(new Passport().latestStamp, 'himeji')
  assert.equal(new Passport().bestOffset('himeji'), undefined)
  book.record(1, 'perfect', -3)
  book.record(0, 'good', 8)
  const saved = new Passport()
  assert.equal(saved.bestOffset('himeji'), -3)
  assert.equal(saved.bestOffset('nagoya'), 8)
  assert.equal(saved.bestOffset('yokohama'), undefined)
  assert.equal(saved.archive.length, 1)
})

test('malformed bookmarks and measurements cannot create stamps or attach a mismatched record', () => {
  for (const latest of ['missing', 'yokohama', 'himeji', 1, [], null]) {
    memory(JSON.stringify({
      stamps: { nagoya: 'perfect', yokohama: 'good', susukino: 'good', nara: 'ok' },
      offsets: { nagoya: '1', susukino: -1, nara: 27, himeji: 0 },
      latest,
    }))
    const book = new Passport()
    assert.equal(book.latestStamp, undefined)
    assert.equal(book.count, 3)
    for (const id of ['nagoya', 'susukino', 'nara', 'himeji']) assert.equal(book.bestOffset(id), undefined)
    for (const d of [NaN, Infinity, -Infinity, 26]) book.record(0, 'perfect', d)
    assert.equal(new Passport().bestOffset('nagoya'), undefined)
  }
})

test('the nearer result wins across tabs, including the first successful write after storage recovers', () => {
  const saved = memory()
  const a = new Passport()
  const b = new Passport()
  a.record(1, 'perfect', 0.8)
  b.record(1, 'perfect', -0.19)
  a.record(1, 'perfect', 0.46)
  assert.equal(a.bestOffset('himeji'), -0.19)
  storage(() => { throw Error('blocked') })
  a.record(1, 'perfect', 0.09)
  assert.equal(a.sessionOnly, true)
  assert.equal(a.bestOffset('himeji'), 0.09)
  memory(saved.get(PASSPORT_KEY))
  a.record(2, 'good', 4)
  const reopened = new Passport()
  assert.equal(reopened.bestOffset('himeji'), 0.09)
  assert.equal(reopened.latestStamp, 'susukino')
  assert.equal(a.sessionOnly, false)
})

test('missed stops and invalid indices earn nothing and break a run', () => {
  memory()
  const book = new Passport()
  book.record(1, 'perfect')
  assert.equal(book.progress, 1)
  for (const grade of ['undershot', 'overshot'] as const) {
    assert.deepEqual(book.record(2, grade), { improved: false, firstService: false })
  }
  for (const idx of [-1, NaN, 1.5, STATIONS.length]) assert.equal(book.record(idx, 'good').improved, false)
  assert.equal(book.progress, 0)
  assert.equal(book.count, 1)
  assert.equal(new Passport().count, 1)
})

test('first service requires three consecutive arrivals, awarded once even with earlier better medals', () => {
  memory()
  assert.deepEqual(STATIONS.slice(1, 4).map(s => s.placeId), FIRST_SERVICE)
  assert.deepEqual(FIRST_SERVICE, ['himeji', 'susukino', 'nishiki'])
  const book = new Passport()
  for (const i of [1, 2]) book.record(i, 'perfect')
  book.interrupt() // A jump followed by another perfectly valid stop.
  assert.equal(book.record(3, 'perfect').firstService, false)
  assert.equal(book.count, 3)
  for (const i of [2, 1, 3, 1, 2, 4, 3]) assert.equal(book.record(i, 'good').firstService, false)
  assert.equal(book.progress, 0)
  book.record(0, 'ok') // Back at JL01, start another service.
  book.record(1, 'good')
  book.record(2, 'good')
  assert.equal(book.progress, 2)
  assert.equal(new Passport().progress, 0) // partial runs are session-only
  assert.deepEqual(book.record(3, 'ok'), { improved: false, firstService: true })
  assert.equal(book.progress, 3)
  book.interrupt()
  const next = new Passport()
  assert.equal(next.firstService, true)
  assert.equal(next.progress, 0)
  assert.equal(next.bestMilestone, 3)
  for (const i of [1, 2, 3]) assert.equal(next.record(i, 'perfect').firstService, false)
})

test('jumping straight to JL02 gives stamps, but does not count as leaving Nagoya', () => {
  memory()
  const book = new Passport()
  book.interrupt()
  for (const i of [1, 2, 3]) book.record(i, 'good')
  assert.equal(book.count, 3)
  assert.equal(book.firstService, false)
  assert.equal(book.progress, 0)
  const tokyo = STATIONS.findIndex(s => s.placeId === 'tokyo')
  assert.ok(tokyo > 0)
  for (const i of [tokyo, 1, 2, 3]) book.record(i, 'good')
  assert.equal(book.firstService, false)
  assert.equal(book.progress, 0)
  for (const i of [0, 1, 2, 3]) book.record(i, 'good')
  assert.equal(book.firstService, true)
})

test('unknown stations and malformed saves cannot create stamps or unlock a service', () => {
  for (const raw of ['{', 'null', '[]', '1', '{"stamps":null}', '{"stamps":["ok"]}']) {
    memory(raw)
    assert.equal(new Passport().count, 0)
  }
  memory(JSON.stringify({
    stamps: { elsewhere: 'perfect', tokyo: 'constructor', nishiki: 3, nara: 'good', ginza: ['ok'] },
    firstService: true,
  }))
  const book = new Passport()
  assert.equal(book.count, 1)
  assert.equal(book.best('nara'), 'good')
  assert.equal(book.firstService, false)
})

test('blocked storage keeps stamps in memory and retries the whole book after recovery', () => {
  storage(() => { throw Error('blocked') })
  const book = new Passport()
  for (const i of [1, 2, 3]) book.record(i, 'perfect')
  assert.equal(book.sessionOnly, true)
  assert.equal(book.count, 3)
  assert.equal(book.firstService, true)
  memory()
  book.record(1, 'ok')
  assert.equal(book.sessionOnly, false)
  assert.equal(new Passport().count, 3)
  assert.equal(new Passport().firstService, true)
})

test('two sessions preserve the best grade from each when taking turns', () => {
  memory()
  const a = new Passport()
  const b = new Passport()
  a.record(1, 'perfect')
  b.record(2, 'ok')
  assert.equal(b.record(1, 'good').improved, false)
  a.record(3, 'good')
  const book = new Passport()
  assert.equal(book.count, 3)
  assert.equal(book.best(STATIONS[1].placeId), 'perfect')
  assert.equal(book.firstService, false)
})

test('one continuous service reaches Nishiki, Koyasan and Gokayama with no reset or repeated toast', () => {
  memory()
  const book = new Passport()
  assert.equal(STATIONS[5].id, 'koyasan')
  assert.equal(STATIONS[10].id, 'shirakawa-go')
  assert.deepEqual([3, 5, 10].map(i => STATIONS[i].placeId), ['nishiki', 'koyasan', 'gokayama'])
  for (let i = 1; i <= 10; i++) {
    assert.equal(book.record(i, 'good').firstService, i === 3)
    assert.equal(book.latestMilestone, [3, 5, 10].includes(i) ? i : 0)
    assert.equal(book.progress, i)
    assert.equal(book.nextTarget, i < 3 ? 3 : i < 5 ? 5 : i < 10 ? 10 : undefined)
  }
  const reloaded = new Passport()
  assert.equal(reloaded.bestMilestone, 10)
  for (let i = 1; i <= 10; i++) {
    reloaded.record(i, 'perfect')
    assert.equal(reloaded.latestMilestone, 0)
  }
})

test('interrupted runs retain the award but cannot extend it until a new full service from Nagoya', () => {
  const saved = memory()
  const book = new Passport()
  for (let i = 1; i <= 5; i++) book.record(i, 'good')
  book.interrupt()
  for (let i = 6; i <= 10; i++) book.record(i, 'good')
  const reloaded = new Passport()
  assert.equal(reloaded.bestMilestone, 5)
  assert.equal(reloaded.progress, 0)
  assert.equal(reloaded.nextTarget, 10)
  for (let i = 1; i <= 10; i++) reloaded.record(i, 'ok')
  assert.equal(reloaded.latestMilestone, 10)
  assert.equal(new Passport().bestMilestone, 10)
  const raw = JSON.parse(saved.get(PASSPORT_KEY)!)
  delete raw.stamps[STATIONS[6].placeId]
  saved.set(PASSPORT_KEY, JSON.stringify(raw))
  assert.equal(new Passport().bestMilestone, 5)
  delete raw.milestone
  saved.set(PASSPORT_KEY, JSON.stringify(raw))
  assert.equal(new Passport().bestMilestone, 3)
})

const originalRoute = ['yokohama', 'susukino', 'nishiki', 'nara', 'koyasan', 'kanazawa', 'takayama', 'uji', 'kiyomizu', 'shirakawa-go']
const previousRoute = ['himeji', ...originalRoute.slice(1)]
const currentRoute = STATIONS.slice(1, 11).map(s => s.placeId)
const routeStamps = (route: string[]) => Object.fromEntries(route.map(id => [id, 'good']))

test('stamps follow the city through renumbering and never transfer to a different city', () => {
  const saved = memory(JSON.stringify({ stamps: { tokyo: 'perfect', nagoya: 'ok', yokohama: 'good', kamakura: 'perfect' } }))
  const book = new Passport()
  assert.equal(book.best(STATIONS[0].placeId), 'ok')
  assert.equal(book.best(STATIONS[1].placeId), undefined)
  assert.equal(book.best(STATIONS[24].placeId), undefined)
  assert.equal(book.best(STATIONS[27].placeId), 'perfect')
  assert.equal(book.best(STATIONS[28].placeId), undefined)
  assert.equal(book.best('yokohama'), 'good')
  assert.deepEqual(book.archive.map(s => s.placeId), ['yokohama'])
  assert.equal(book.record(STATIONS.findIndex(s => s.placeId === 'tokyo'), 'good').improved, false)
  assert.equal(book.record(0, 'good').improved, true)
  assert.equal(book.record(1, 'perfect').improved, true)
  assert.deepEqual(JSON.parse(saved.get(PASSPORT_KEY)!).stamps, {
    tokyo: 'perfect', nagoya: 'good', yokohama: 'good', kamakura: 'perfect', himeji: 'perfect',
  })
  assert.equal(new Passport().count, 4)
})

test('all three routes retain only earned milestones, including the oldest three-stop books', () => {
  for (const route of [originalRoute, previousRoute, currentRoute]) {
    for (const milestone of [undefined, 3, 5, 10]) {
      const n = milestone ?? 3
      memory(JSON.stringify({ stamps: routeStamps(route.slice(0, n)), firstService: true, milestone }))
      const book = new Passport()
      assert.equal(book.bestMilestone, n)
      assert.equal(book.count + book.archive.length, n)
      assert.equal(book.progress, n === 10 ? 10 : 0)
      assert.equal(book.latestMilestone, 0)
      book.record(0, 'ok') // Re-save with another medal, then resume on the new route.
      assert.equal(new Passport().bestMilestone, n)
      for (let i = 1; i <= 10; i++) {
        book.record(i, 'good')
        assert.equal(book.latestMilestone, i > n && [5, 10].includes(i) ? i : 0)
      }
      assert.equal(new Passport().bestMilestone, 10)
    }
  }
})

test('a service needs its own saved evidence, not loose stamps combined across game sessions', () => {
  for (const route of [originalRoute, previousRoute, currentRoute]) {
    const saved = memory(JSON.stringify({ stamps: routeStamps(route), firstService: false, milestone: 10 }))
    const book = new Passport()
    assert.equal(book.bestMilestone, 0)
    const incomplete = routeStamps(route.slice(1))
    incomplete[route[0]] = 'invalid'
    saved.set(PASSPORT_KEY, JSON.stringify({ stamps: incomplete, firstService: true, milestone: 10 }))
    book.interrupt()
    book.record(0, 'ok')
    assert.equal(book.bestMilestone, 0)
    assert.equal(new Passport().bestMilestone, 0)
    for (const milestone of [null, 0, '10', 100]) {
      memory(JSON.stringify({ stamps: routeStamps(route), firstService: true, milestone }))
      assert.equal(new Passport().bestMilestone, 0)
    }
  }
})

test('a full 30-stop book retains the original 30 seals alongside an independent 47-stop collection', () => {
  const old = 'nagoya himeji susukino nishiki nara koyasan kanazawa takayama uji kiyomizu shirakawa-go arashiyama fukuoka karuizawa hiroshima chukagai tokyo sendai fushimi-inari dotonbori shinsekai yoshino shizuoka kawasaki kobe enoshima otaru kamakura yokohama ginza'.split(' ')
  memory(JSON.stringify({ stamps: routeStamps(old), milestone: 10, firstService: true }))
  const book = new Passport()
  assert.equal(book.bestMilestone, 10)
  assert.equal(book.count, 16)
  assert.equal(book.archive.length, 14)
  for (const [i, s] of STATIONS.entries()) {
    if (!old.includes(s.placeId)) assert.equal(book.best(s.placeId), undefined)
    book.record(i, 'perfect')
  }
  const reloaded = new Passport()
  assert.equal(reloaded.count, 47)
  assert.equal(reloaded.archive.length, 14)
  for (const s of reloaded.archive) assert.equal(reloaded.best(s.placeId), 'good')
})
