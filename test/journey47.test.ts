import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS, TOTAL_LOOP_KM } from '../src/data/stations.ts'
import { Track } from '../src/game/Track.ts'

const track = new Track()
const length = track.getLength()
function curvature(t: number) {
  const a = track.tangentAt(t - 4 / length)
  const b = track.tangentAt(t + 4 / length)
  return Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / 8
}

test('the 47-stop extension preserves the timetable scale and a smooth closing curve', () => {
  assert.ok(Math.abs(length - TOTAL_LOOP_KM * 12675.28 / 38.5) < 0.01)
  assert.ok(track.tangentAt(-1 / length).angleTo(track.tangentAt(1 / length)) < 0.01)
  for (let m = 0; m < length; m += 2) {
    assert.ok(Math.abs(curvature(m / length)) < 1 / 120, 'minimum 120-unit radius at ' + m)
  }
  // Opposite sides of the northern fold must leave room for both rail corridors.
  const steps = Math.ceil(length / 10)
  const samples = Array.from({ length: steps }, (_, k) => track.pointAt(k / steps))
  for (let a = 0; a < steps; a++) for (let b = a + 25; b < Math.min(steps, steps + a - 24); b++) {
    if (samples[a].distanceToSquared(samples[b]) < 160 ** 2) assert.fail('corridors overlap at ' + a + ', ' + b)
  }
})

test('there are real left bends in the first service and at the inn, with straight platform approaches', () => {
  const left: string[] = []
  for (const { index, tFraction: t } of track.stationMarkers) {
    const p = track.pointAt(t)
    const dir = track.tangentAt(t)
    const prev = track.markerFor((index + STATIONS.length - 1) % STATIONS.length).tFraction
    const leg = (t > prev ? t - prev : 1 + t - prev) * length
    let radians = 0
    for (let m = 0; m < leg; m++) radians += Math.min(curvature(prev + m / length), 0)
    if (radians < -Math.PI / 24) left.push(STATIONS[index].placeId)
    for (let m = -35; m <= 35; m++) {
      const q = track.pointAt(t + m / length).sub(p)
      const deviation = Math.abs(q.x * dir.z - q.z * dir.x)
      assert.ok(deviation <= (index >= 30 ? 0.25 : 0.9), STATIONS[index].placeId)
    }
  }
  assert.ok(left.length >= 8)
  assert.equal(left[0], 'nagoya') // the previous station is JL47
  assert.ok(left.includes('koyasan'))
  assert.ok(left.includes('ginzan-onsen'))
})
