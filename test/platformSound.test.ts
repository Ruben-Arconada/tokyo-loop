import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import { Track } from '../src/game/Track.ts'
import { platformSound } from '../src/game/platformSound.ts'

const track = new Track()
const length = track.getLength()
const start = track.markerFor(0).tFraction
const fresh = () => ({ level: 0, pan: 0, stationDistance: 0, trainDistance: 0 })

test('el andén sigue junto al tren parado justo antes de JL01, aunque haya cambiado el destino', () => {
  const mix = fresh()
  const t = (1 + start - 1 / length) % 1
  platformSound(mix, track, t, STATIONS.length - 1, 0, 'cab', 0, 0)
  assert.ok(Math.abs(mix.stationDistance - 1) < 1e-7)
  const before = { ...mix }
  platformSound(mix, track, t, 0, 1, 'cab', 1, 0)
  assert.deepEqual(mix, before)
  assert.ok(mix.level > 0.53)
  assert.equal(mix.trainDistance, 0)
})

test('la panorámica sigue al lado de las puertas y gira con la cámara exterior', () => {
  const mix = fresh()
  const side = STATIONS[0].doorSide === 'left' ? -0.55 : 0.55
  platformSound(mix, track, start, 0, 1, 'cab', 0, 0)
  assert.equal(mix.pan, side)
  platformSound(mix, track, start, 0, 1, 'exterior', 0, Math.PI / 2)
  assert.equal(mix.pan, -side)
  platformSound(mix, track, start, 0, 1, 'exterior', 0, -Math.PI / 2)
  assert.equal(mix.pan, side)
})

test('la cámara fija mantiene el murmullo local aunque se aleje el tren', () => {
  const mix = fresh()
  const t = start + 210 / length
  platformSound(mix, track, t, 0, 1, 'cab', 0, 0)
  assert.equal(mix.level, 0)
  platformSound(mix, track, t, 0, 1, 'platform', 0, 0)
  assert.equal(mix.level, STATIONS[0].landmark ? 1 : 0.55)
  assert.equal(mix.stationDistance, 0)
  assert.equal(mix.pan, 0)
  assert.ok(Math.abs(mix.trainDistance - 210) < 1e-7)
})
