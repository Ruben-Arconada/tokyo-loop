import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { STATIONS } from '../src/data/stations.ts'
import { Track } from '../src/game/Track.ts'
import { CAB_OFFSET, HALF_W } from '../src/game/TrainConsist.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { PassingLine } from '../src/game/passingLine.ts'
import { buildStopDiamonds, CAB_EYE_Y, stopSight } from '../src/game/stopDiamond.ts'

const track = new Track()

test('the split diamond closes at zero stop error from either cab framing, and opens on the correct side', () => {
  for (const { index, tFraction } of track.stationMarkers) {
    const { near, far, side } = stopSight(track, index)
    assert.equal(side, STATIONS[index].doorSide === 'left' ? -1 : 1)
    for (const [width, height, fov, tilt] of [[932, 430, 52, 0], [390, 844, 78, 11], [390, 844, 68, 0]]) {
      const cam = new PerspectiveCamera(fov, width / height)
      for (const before of [6, 1, 0, -1]) {
        const t = tFraction + (CAB_OFFSET - before) / track.getLength()
        cam.position.copy(track.pointAt(t))
        cam.position.y += CAB_EYE_Y
        cam.lookAt(cam.position.clone().add(track.tangentAt(t)))
        cam.rotateX(-tilt * Math.PI / 180)
        cam.updateMatrixWorld()
        const a = near.centre.clone().project(cam)
        const b = far.centre.clone().project(cam)
        assert.ok(Math.max(Math.abs(a.x), Math.abs(b.x), Math.abs(a.y), Math.abs(b.y)) < 1)
        if (before === 0) {
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-8)
        } else {
          assert.equal(Math.sign(side * (b.x - a.x)), Math.sign(before))
        }
      }
    }
  }
})

test('the two halves stay beyond the slab, outside both trains and above the ground', () => {
  const parallel = new PassingLine(track)
  for (const { index, tFraction } of track.stationMarkers) {
    const { near, far } = stopSight(track, index)
    for (const { centre, lateral, radius, ground } of [near, far]) {
      const ahead = centre.clone().sub(track.pointAt(tFraction)).dot(track.tangentAt(tFraction))
      assert.ok(ahead > PLATFORM_GEOM.len / 2 + 2)
      assert.ok(centre.y - radius > ground + 1)
      assert.ok(Math.abs(lateral) - radius > HALF_W + .2)
      const other = parallel.offset(tFraction + ahead / track.getLength())
      if (other > 0) assert.ok(Math.abs(other - lateral) - radius > HALF_W + .2)
    }
  }
})

test('one opaque mesh per station with a shared palette and no zero-area faces', () => {
  const meshes = buildStopDiamonds(new Scene(), track)
  assert.equal(meshes.length, STATIONS.length)
  for (const mesh of meshes) {
    assert.equal(mesh.material, meshes[0].material)
    assert.equal(mesh.material.transparent, false)
    const points = mesh.geometry.getAttribute('position')
    assert.ok(points.count / 3 <= 90)
    const vertex = (i: number) => new Vector3().fromBufferAttribute(points, i)
    for (let i = 0; i < points.count; i += 3) {
      const a = vertex(i)
      assert.ok(vertex(i + 1).sub(a).cross(vertex(i + 2).sub(a)).lengthSq() > 1e-12)
    }
  }
})
