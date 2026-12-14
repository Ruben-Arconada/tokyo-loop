import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS, nextStationIndex } from '../src/data/stations.ts'
// Public names in JL order. An old world-generation key such as 'tokyo'
// must never select the lettering or stamp at its former platform.
const route = [
  'Nagoya', 'Himeji', 'Susukino', 'Nishiki', 'Nara', 'Koyasan',
  'Kanazawa', 'Takayama', 'Ureshino', 'Yasugi', 'Gokayama', 'Kochi',
  'Fukuoka', 'Karuizawa', 'Hiroshima', 'Nagasaki', 'Tokyo', 'Sendai',
  'Motonosumi', 'Dotonbori', 'Beppu', 'Hirosaki', 'Shizuoka', 'Yokkaichi',
  'Chiba', 'Naha', 'Kurashiki', 'Kamakura', 'Niigata', 'Omiya',
  'Mito', 'Utsunomiya', 'Kusatsu', 'Aizu', 'Ginzan Onsen', 'Morioka',
  'Akita', 'Fukui', 'Kofu', 'Otsu', 'Tottori', 'Takamatsu', 'Naruto',
  'Matsuyama', 'Kumamoto', 'Miyazaki', 'Kagoshima',
]

test('all 47 prefectures appear exactly once', () => {
  const japan = `Hokkaido Aomori Iwate Miyagi Akita Yamagata Fukushima Ibaraki Tochigi Gunma
    Saitama Chiba Tokyo Kanagawa Niigata Toyama Ishikawa Fukui Yamanashi Nagano
    Gifu Shizuoka Aichi Mie Shiga Kyoto Osaka Hyogo Nara Wakayama Tottori Shimane
    Okayama Hiroshima Yamaguchi Tokushima Kagawa Ehime Kochi Fukuoka Saga Nagasaki
    Kumamoto Oita Miyazaki Kagoshima Okinawa`.split(/\s+/)
  assert.deepEqual(STATIONS.map(s => s.prefecture).sort(), japan.sort())
})

test('JL01 remains the start, Tokyo is surrounded by towers and Kamakura looks onto the open beach', () => {
  assert.deepEqual(STATIONS.map(s => s.nameEn), route)
  for (const field of ['id', 'placeId', 'nameEn', 'nameJa', 'nameKana', 'prefectureJa'] as const) {
    assert.equal(new Set(STATIONS.map(s => s[field])).size, 47, field)
  }
  for (const station of STATIONS) {
    assert.equal(station.nameEn.toLowerCase().replaceAll(' ', '-'), station.placeId)
  }
  const [start, tokyo, kamakura] = [STATIONS[0], STATIONS[16], STATIONS[27]]
  assert.deepEqual([start.id, start.nameJa, start.nameKana], ['tokyo', '名古屋', 'なごや'])
  assert.deepEqual([tokyo.theme.tier, tokyo.landmark, tokyo.nameJa, tokyo.nameKana], ['urban', true, '東京', 'とうきょう'])
  assert.deepEqual([kamakura.theme.district, kamakura.nameJa, kamakura.nameKana], ['bay', '鎌倉', 'かまくら'])
  assert.equal(STATIONS[20].announceUnitsBefore, 450)
  assert.equal(STATIONS[26].announceUnitsBefore, undefined)
})

test('the next destination still wraps at JL47 and each stop retains its door side', () => {
  for (const [index, station] of STATIONS.entries()) {
    assert.equal(STATIONS[nextStationIndex(index)].nameEn, route[(index + 1) % route.length])
    assert.ok(station.doorSide === 'left' || station.doorSide === 'right')
  }
})
