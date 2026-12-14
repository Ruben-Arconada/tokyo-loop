import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { STATIONS } from '../src/data/stations.ts'
import { CatenaryCurve, Track } from '../src/game/Track.ts'
import { Train, SPEED_SCALE } from '../src/game/Train.ts'
import { ContactWire, CONTACT_WIRE_Y, CONTACT_WIRE_RADIUS, TrainConsist, HALF_W, CAR_COUNT, CAR_OFFSETS, placeCar } from '../src/game/TrainConsist.ts'
import { TrainRide } from '../src/game/trainRide.ts'
import { PARALLEL, PassingLine, PassingService, TURNOUT_END, mastShift } from '../src/game/passingLine.ts'
import { PassingTrack } from '../src/game/PassingTrack.ts'
import { CATENARY_MASTS } from '../src/game/poleLayout.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

const track = new Track()
const line = new PassingLine(track)
const length = line.length
const dt = 1 / 60

test('passing routes run on the right, with a continuous return through the Nagoya seam and no platform or street intrusion', () => {
  for (const section of line.sections) {
    for (let d = -TURNOUT_END; d <= section.span + TURNOUT_END; d += 0.5) {
      const t = section.start + d / length
      const x = line.offset(t)
      const main = track.pointAt(t)
      const dir = track.tangentAt(t)
      const sibling = line.pointAt(-t)
      assert.ok(Math.abs(main.distanceTo(sibling) - x) < 1e-5)
      assert.equal(main.y, 0)
      assert.ok(line.tangentAt(-t).dot(dir) < -0.99)
      if (d >= -60 && d <= section.span + 60) {
        assert.equal(x, PARALLEL)
        assert.ok(x > 2 * HALF_W + 1)
        assert.ok(line.insideFence(t, 8, 0.45))
        assert.ok(!line.insideFence(t, -8, 0.45))
        assert.ok(!line.insideFence(t, 11, 0.45))
      }
      assert.ok(CATENARY_MASTS.offset + mastShift(x) - x > HALF_W + 0.6)
    }
    for (const d of [-TURNOUT_END, section.span + TURNOUT_END]) assert.ok(line.offset(section.start + d / length) < 1e-9)
  }
  for (const m of track.stationMarkers) if (STATIONS[m.index].doorSide === 'right') assert.equal(line.offset(m.tFraction), 0)
})

test('one nose-to-nose meeting at every notch, even on snow, without changing driving or rewinding the other train', () => {
  for (const origin of [0, 22])
    for (const rail of ['dry', 'snow'] as const)
      for (let power = 1; power <= 5; power++) {
        const train = new Train(track),
          service = new PassingService(line)
        train.departFrom(origin)
        train.setRailCondition(rail)
        const advance = () => {
          train.update(dt)
          service.step(train.progressFraction, dt)
          service.sample(train.progressFraction, train.speedKmh, 1)
        }
        advance()
        const before = service.gap
        for (let i = 0; i < 600; i++) advance()
        assert.equal(service.gap, before)
        train.setNotch(power)
        let crossings = 0,
          last = service.gap
        for (let i = 0; i < 4800; i++) {
          advance()
          if (last > 0 && service.gap <= 0) {
            crossings++
            assert.ok(train.distanceToTarget > 100)
            assert.ok(service.closingSpeed > train.speedKmh * SPEED_SCALE)
            assert.equal(line.offset(train.progressFraction), PARALLEL)
            assert.equal(line.offset(-service.reverseProgress), PARALLEL)
            train.setNotch(-8)
          }
          if (isFinite(service.gap)) assert.ok(service.gap <= last + 1e-7)
          last = service.gap
        }
        assert.equal(crossings, 1)
        service.reset()
        assert.equal(service.sample(train.progressFraction, 0, 1), false)
        assert.equal(service.gap, Infinity)
      }
})

test('both consists keep separate transforms while using the same rail geometry in reverse order', () => {
  installRecordingDocument()
  const scene = new THREE.Scene()
  const own = new TrainConsist(scene, track)
  const other = own.returnService(scene, line)
  const t = 0.015
  own.setVisible(true)
  other.setVisible(true)
  own.update(t, 0.5, 'left', 0.2)
  const fixed = own.carMatrix(0).clone()
  other.update(-t, 0, 'left', 0.2)
  assert.deepEqual(own.carMatrix(0), fixed)
  for (const [i, child] of scene.children[0].children.entries()) {
    const copy = scene.children[1].children[i] as THREE.InstancedMesh
    assert.equal(copy.geometry, (child as THREE.InstancedMesh).geometry)
    assert.notEqual(copy.instanceMatrix, (child as THREE.InstancedMesh).instanceMatrix)
  }
  for (let i = 0; i < CAR_COUNT; i++) {
    const expected = new THREE.Matrix4()
    placeCar(line, -t, i, expected)
    assert.deepEqual(other.carMatrix(i), expected)
    const centre = new THREE.Vector3().setFromMatrixPosition(expected)
    assert.ok(centre.distanceTo(track.pointAt(t - CAR_OFFSETS[i] / length)) > 2 * HALF_W + 1)
  }
})

test('wider suspension stays within the former travel and reacts to the air wave, one car after another', () => {
  const quiet = new TrainRide(track, false),
    normal = new TrainRide(track),
    passing = new TrainRide(track)
  const train = new Train(track)
  train.departFrom(0)
  train.setNotch(5)
  let a = 0,
    b = 0
  const hits = CAR_OFFSETS.map(() => -1)
  for (let i = 0; i < 1300; i++) {
    train.update(dt)
    const gap = 38 * (17 - i * dt)
    quiet.step(train, dt)
    normal.step(train, dt)
    passing.step(train, dt, gap, 38)
    for (const ride of [quiet, normal, passing]) ride.sample(1, 1)
    a += quiet.headSway ** 2
    b += normal.headSway ** 2
    for (let k = 0; k < hits.length; k++) {
      if (hits[k] < 0 && Math.abs(passing.cars[k].roll - normal.cars[k].roll) > 0.001) hits[k] = i
      assert.ok(Math.abs(passing.cars[k].roll) <= 0.021)
    }
    passing.sample(1, 0)
    assert.equal(Math.abs(passing.headSway) + Math.abs(passing.cars[0].roll), 0)
  }
  assert.ok(Math.sqrt(b / a) > 1.12)
  assert.ok(hits[0] > 0 && hits[1] > hits[0] + 15 && hits[2] > hits[1] + 15)
})

test('each passing loop uses three local batches and the main line’s winter atlas', () => {
  const group = new THREE.Group(),
    mat = new THREE.MeshBasicMaterial()
  const view = new PassingTrack(group, line, mat, mat, new THREE.BoxGeometry())
  assert.equal(group.children.length, 2)
  for (const run of group.children) {
    assert.equal(run.children.length, 3)
    const mesh = run.children[2] as THREE.Mesh
    const uv = mesh.geometry.getAttribute('uv')
    const u = uv.getX(3)
    view.setWinter(true)
    assert.ok(Math.abs(uv.getX(3) - u - 0.5) < 1e-6)
    view.setWinter(false)
    assert.equal(uv.getX(3), u)
  }
  const camera = new THREE.PerspectiveCamera()
  camera.position.copy(track.pointAt(track.markerFor(8).tFraction))
  view.beforeRender(camera)
  assert.ok(group.children.every((g) => !g.visible))
})

test('starting at the receiving platform does not spawn a return service', () => {
  for (const section of line.sections) {
    const s = new PassingService(line)
    for (const d of [0, 5, 50, 100, 150, 500, 700]) {
      const t = section.start + (section.span + d) / length
      s.step(t, dt)
      assert.equal(s.sample(t, 50, 1), false)
      assert.equal(s.gap, Infinity)
    }
  }
})

test('the 302 returns to the height of the main contact wire after the turnout', () => {
  const local = new PassingLine(track)
  const poles = Math.floor(length / CATENARY_MASTS.spacing)
  const wire = new ContactWire(new CatenaryCurve(track, CONTACT_WIRE_Y, 0.18, poles), poles * 4, CONTACT_WIRE_RADIUS)
  local.useWire(wire)
  const { start, span } = local.sections[1]
  const seam = [start - (TURNOUT_END + 12) / length, start + (span + TURNOUT_END + 12) / length]
  for (const t of seam) {
    assert.equal(local.offset(t), 0)
    assert.equal(local.centreY(-t), wire.centreY(t))
    assert.ok(local.centreY(-t) < CONTACT_WIRE_Y)
  }
  assert.equal(local.centreY(-start), CONTACT_WIRE_Y)
})

test('the pressure wave moves the cab only near the encounter and produces exactly one impact per service', () => {
  for (const origin of [0, 22]) {
    const train = new Train(track), service = new PassingService(line)
    const normal = new TrainRide(track), passing = new TrainRide(track)
    train.departFrom(origin)
    train.setNotch(5)
    let impacts = 0, peak = 0, head = 0, recovered = false
    for (let frame = 0; frame < 2000; frame++) {
      train.update(dt)
      service.step(train.progressFraction, dt)
      service.sample(train.progressFraction, train.speedKmh, 1)
      normal.step(train, dt)
      passing.step(train, dt, service.gap, service.closingSpeed)
      normal.sample(1, 1)
      passing.sample(1, 1)
      if (frame % 3 === 0 && passing.takePassingImpact() > 0) {
        assert.ok(service.gap <= 0 && service.gap > -3)
        assert.equal(passing.takePassingImpact(), 0)
        impacts++
      }
      const roll = Math.abs(passing.cars[0].roll - normal.cars[0].roll)
      if (service.gap > 10) assert.equal(roll, 0)
      peak = Math.max(peak, roll)
      head = Math.max(head, Math.abs(passing.headSway - normal.headSway))
      assert.ok(Math.abs(passing.cars[0].roll) <= .021)
      assert.ok(Math.abs(passing.headPitch) <= .011 && Math.abs(passing.headSway) <= .017)
      const current = passing.headRoll
      passing.sample(1, .5)
      assert.equal(passing.headRoll, current / 2)
      if (service.gap < -190) {
        assert.ok(roll < .0001)
        recovered = true
        break
      }
    }
    assert.ok(peak > .012 && head > .012 && recovered)
    assert.equal(impacts, 1)
    passing.reset()
    passing.step(train, dt, -1, 40)
    assert.equal(passing.takePassingImpact(), 0, 'a jump never replays a crossing')
  }
})
