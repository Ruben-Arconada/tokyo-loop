import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { setLocale, LOCALES, stopOffset, t } from '../src/i18n/index.ts'
import { lessonRoute, boardingEntry } from '../src/ui/workingCard.ts'

test('the first service starts at the selected origin, including the wrap to JL01', () => {
  for (const { id: locale } of LOCALES) {
    setLocale(locale)
    const name = (s: typeof STATIONS[number]) => locale === 'ja' ? s.nameJa : s.nameEn
    for (let i = 0; i < STATIONS.length; i++) {
      const expected = [...STATIONS.slice(i), ...STATIONS.slice(0, i)].slice(0, 4)
      let remaining = lessonRoute(i, name)
      for (const station of expected) {
        const pos = remaining.indexOf(name(station))
        assert.ok(pos >= 0, remaining)
        remaining = remaining.slice(pos + name(station).length)
      }
    }
  }
})

test('the closing entry keeps gross flows distinct from the passenger count', () => {
  for (const { id: locale } of LOCALES) {
    setLocale(locale)
    assert.equal(boardingEntry(0, 0), t('transfer.none'))
    assert.equal(boardingEntry(8, 0), t('hud.gotOn', { n: 8 }))
    assert.equal(boardingEntry(0, 8), t('hud.gotOff', { n: 8 }))
    assert.equal(boardingEntry(8, 13), t('hud.gotOn', { n: 8 }) + ' · ' + t('hud.gotOff', { n: 13 }))
    assert.notEqual(stopOffset(2), stopOffset(-2))
    assert.ok(t('hud.approachCard', { kmh: 22 }).includes('22'))
  }
})
