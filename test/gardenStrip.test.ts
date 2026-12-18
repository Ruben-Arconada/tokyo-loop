import test from 'node:test'
import assert from 'node:assert/strict'
import { parcelGlsl, parcelGlslFast } from '../src/game/terrainArt.ts'
import { gardenGlsl, gardenStrip, reliefWeight } from '../src/game/gardenStrip.ts'
import { EMBANKMENT, Track } from '../src/game/Track.ts'

test('ningún triángulo del relieve alcanza la franja del ferrocarril', () => {
  const pitch = 14000 / 96, sample = new Track().getLength() / 256
  const reach = EMBANKMENT.crown + EMBANKMENT.skirt
  const edge = Math.hypot(pitch, pitch) + sample / 2 + reach
  for (let d = 0; d < edge; d++) assert.equal(reliefWeight(d, pitch, sample, reach), 0)
  assert.equal(reliefWeight(edge + pitch + 1, pitch, sample, reach), 1)
  assert.ok(Math.abs(reliefWeight(edge + pitch / 2, pitch, sample, reach) - .5) < 1e-6)
})

test('los jardines no cruzan de vía ni borran las huertas vecinas, incluso al cerrar el bucle', () => {
  const yard = { side: -1, t: 0, near: 15, far: 27, alongBack: 5.5, alongAhead: 7 }
  const len = new Track().getLength()
  const { count, width, rows, step, data } = gardenStrip([yard, { ...yard, side: 1, near: 29, far: 36 }], len)
  const grass = (lat: number, along: number) => {
    const s = ((along + len) % len) / step
    const k = Math.min(count - 1, Math.floor(s))
    const i = 4 * (k + (lat < 0 ? rows * width : 0))
    const local = 128 + (s - k - .5) * step * 4
    return Math.abs(lat) * 4 >= data[i] && Math.abs(lat) * 4 <= data[i + 1] &&
      local >= data[i + 2] && local <= data[i + 3]
  }
  assert.ok(grass(-21.13, -5.2) && grass(-21.13, 6.7))
  assert.ok(grass(31, -5.2) && grass(31, 6.7))
  assert.ok(!grass(-31, 0) && !grass(21, 0))
  assert.ok(!grass(-21, -6) && !grass(-21, 7.3) && !grass(31, 20))
})

test('ambos caminos del shader reservan el jardín antes de sembrar y no cambian la llanura', () => {
  const mask = gardenGlsl(gardenStrip([], new Track().getLength()))
  for (const lite of [true, false]) {
    const paths = [
      (emb: boolean, code: string) => parcelGlsl(emb, lite, null, code),
      (emb: boolean, code: string) => parcelGlslFast(emb, lite, false, code),
    ]
    for (const path of paths) {
      assert.deepEqual(path(false, mask), path(false, ''))
      const { color } = path(true, mask)
      assert.ok(color.indexOf(mask) > color.indexOf('float pK ='))
      assert.ok(color.indexOf(mask) < color.indexOf('bool isPaddy'))
    }
  }
})
