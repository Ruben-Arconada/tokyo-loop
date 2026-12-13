import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CrossingCinema, crossingFov } from '../src/game/crossingCinema.ts'
import { crossingModel } from '../src/game/crossingModel.ts'
import { Fumikiri, CLEAR_TAIL } from '../src/game/fumikiri.ts'
import { MAX_SPEED_KMH, Train } from '../src/game/Train.ts'
import { Track } from '../src/game/Track.ts'

test('Uji · driving the actual train from the platform gives a single shot sequence without changing the controls', () => {
  const track = new Track()
  const t = track.markerFor(8).tFraction * .45 + track.markerFor(9).tFraction * .55
  for (const hz of [20, 60, 120]) {
    const train = new Train(track)
    train.departFrom(8)
    const gate = new Fumikiri()
    const cine = new CrossingCinema()
    const dt = 1 / hz
    let start = 0, end = 0, seen = false
    for (let tick = 1; tick < 60 * hz; tick++) {
      train.setNotch(5)
      train.update(dt)
      const d = (t - train.progressFraction) * track.getLength()
      const before = cine.playing
      cine.step(dt, d, train.speedKmh, 'auto', !before, gate.closed)
      gate.update(dt, d, train.speedKmh)
      if (cine.playing && !before) {
        assert.equal(start, 0)
        assert.ok(d > CLEAR_TAIL && gate.alarm && gate.closed < 1)
        start = tick
      }
      if (Math.abs(d) < 1) {
        assert.ok(cine.playing && gate.closed === 1 && gate.cars.every(car => car.v === 0))
        assert.equal(train.notch, 5)
        seen = true
      }
      if (before && !cine.playing) {
        end = tick
        assert.ok(d < -CLEAR_TAIL && gate.closed < .1 && train.distanceToTarget > 110)
      }
      if (d < -110) break
    }
    assert.ok(seen && start > 0 && end > start)
    assert.ok((end - start) * dt > 7 && (end - start) * dt < 9.5)
  }
})

test('Uji · the manual invitation needs consent and a cancelled pass cannot restart until another approach', () => {
  const c = new CrossingCinema()
  c.accept()
  assert.equal(c.playing, false)
  c.step(.05, 105, 50, 'manual', true, 0)
  assert.equal(c.state, 'offer')
  c.accept()
  assert.ok(c.playing)
  c.cancel()
  for (const d of [83, 74, 51, 35, 18, 0, -70]) {
    c.step(.05, d, 50, 'manual', true, 1)
    assert.equal(c.state, 'idle')
    c.step(.05, d, 50, 'auto', true, 1)
    assert.equal(c.state, 'idle')
  }
  c.step(.05, -160, 50, 'auto', true, 0)
  c.step(.05, 71, 50, 'auto', true, .5)
  assert.ok(c.playing)
  c.step(.05, 68, 50, 'off', false, .6)
  assert.ok(!c.playing)
})

test('Uji · no unsolicited cuts outside the cab or in a crawl, no indefinite hold when braking', () => {
  const c = new CrossingCinema()
  for (const d of [90, 72, 49, 18, 0, -50]) {
    c.step(.05, d, 65, 'auto', false, .5)
    c.step(.05, d, MAX_SPEED_KMH, 'off', true, .5)
    c.step(.05, d, 3, 'auto', true, .5)
    assert.equal(c.state, 'idle')
  }
  c.step(.05, 60, 55, 'auto', true, 1)
  assert.ok(c.playing)
  c.step(.05, 12, 0, 'auto', false, 1)
  assert.ok(!c.playing)
  c.step(.05, 250, 0, 'auto', true, 0)
  c.step(.05, 47, 22, 'auto', true, 1)
  assert.ok(c.playing)
  for (let tick = 0; tick < 250; ++tick) c.step(.05, 47 - tick * .14, 8.75, 'auto', false, 1)
  assert.equal(c.state, 'idle')
})

test('Uji · the roadside signal and deck stay in the picture across both cuts and device rotations', () => {
  const frame = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, .123, 1))
  const c = new CrossingCinema()
  for (const aspect of [430 / 932, 320 / 568, 1, 4 / 3, 932 / 430]) {
    const camera = new THREE.PerspectiveCamera(crossingFov(aspect), aspect, .1, 9000)
    for (const d of [130, 73, 34, 32, 0, -31, -79]) {
      c.step(.05, d, 55, 'auto', !c.playing, 1)
      for (const motion of [0, .5, 1]) {
        c.place(camera, frame, motion)
        camera.updateMatrixWorld()
        for (const point of [[6.39, 2.4, 3.88], [0, 2, 0]]) {
          const v = new THREE.Vector3(...point).applyMatrix4(frame).project(camera)
          assert.ok(Math.abs(v.x) < .78 && Math.abs(v.y) < .42 && Math.abs(v.z) < 1)
        }
      }
    }
  }
  const geometry = crossingModel()
  const pos = geometry.getAttribute('position')
  const p = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) assert.ok(geometry.boundingSphere!.containsPoint(p.fromBufferAttribute(pos, i)))
  assert.ok(geometry.index!.count / 3 < 5000)
})
