import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { STATIONS } from '../src/data/stations.ts'
import { STATION_JINGLE_DEFS } from '../src/data/jingles.ts'
import { JINGLE_IDEAS, jingleCardsMarkdown, jingleDistancesMarkdown, jingleMeasurementsMarkdown } from './support/jingleCards.ts'

// ————————————————————————————————————————————————————————————————
// docs/JINGLES.md says what the code says.
//
// Its three tables — the card of each jingle, how far apart the closest ones
// are, and what the muted browser measured — are generated
// (test/support/jingleCards.ts). This test compares
// them with the document and fails on the first difference; run it with
// UPDATE_JINGLE_DOCS=1 and it rewrites them instead:
//
//   UPDATE_JINGLE_DOCS=1 node --experimental-strip-types --test test/jingleDocs.test.ts
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const DOC = join(here, '../docs/JINGLES.md')
const REPORT = join(here, '../docs/rc/rc-0.5.0/jingles-render.json')
const UPDATE = process.env.UPDATE_JINGLE_DOCS === '1'

function block(text: string, name: string): { body: string; replace: (body: string) => string } {
  const open = `<!-- ${name}:start -->`
  const close = `<!-- ${name}:end -->`
  const from = text.indexOf(open)
  const to = text.indexOf(close)
  assert.ok(from !== -1 && to > from, `docs/JINGLES.md has no ${open} … ${close} block`)
  return {
    body: text.slice(from + open.length, to).trim(),
    replace: (body) => `${text.slice(0, from + open.length)}\n${body}\n${text.slice(to)}`,
  }
}

function check(name: string, generated: string) {
  const text = readFileSync(DOC, 'utf8')
  const found = block(text, name)
  if (UPDATE && found.body !== generated) {
    writeFileSync(DOC, found.replace(generated))
    return
  }
  assert.equal(found.body, generated, `the «${name}» table of docs/JINGLES.md is out of step with the code — UPDATE_JINGLE_DOCS=1 node --experimental-strip-types --test test/jingleDocs.test.ts`)
}

test('every station has an idea written down, and no idea is for a station that does not exist', () => {
  const places = STATIONS.map((s) => s.placeId).sort()
  assert.equal(places.length, 47)
  assert.deepEqual(places, Object.keys(JINGLE_IDEAS).sort())
  assert.deepEqual(places, Object.keys(STATION_JINGLE_DEFS).sort())
  for (const [id, idea] of Object.entries(JINGLE_IDEAS)) assert.ok(idea.length > 30 && idea.length < 220, `${id}: ${idea.length} characters`)
})

test('the cards in docs/JINGLES.md are the scores: key, tempo, metre, length, instruments and opening notes', () => {
  const cards = jingleCardsMarkdown()
  const rows = cards.split('\n').slice(2)
  assert.equal(rows.length, STATIONS.length)
  STATIONS.forEach(({ nameEn, nameJa, placeId }, index) => {
    const code = 'JL' + String(index + 1).padStart(2, '0')
    const { bpm } = STATION_JINGLE_DEFS[placeId]
    assert.ok(rows[index].startsWith(`| ${code} | ${nameEn} ${nameJa} | ${JINGLE_IDEAS[placeId]} |`), placeId)
    assert.ok(rows[index].includes(`| ${bpm} · `), placeId)
  })
  check('cards', cards)
})

test('the distances in docs/JINGLES.md are the ones the metric gives today, against the melodies it replaced', () => {
  check('distances', jingleDistancesMarkdown())
})

test('the measurements in docs/JINGLES.md are the ones in the render report', () => {
  check('measurements', jingleMeasurementsMarkdown(REPORT))
})
