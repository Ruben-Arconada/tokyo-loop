import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { APPROACH_BOARD_UNITS } from '../src/game/approachCard.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'
import { exteriorLateral } from '../src/game/cameraModes.ts'
import { TunnelCamera } from '../src/game/tunnelCamera.ts'
import { PassingLine } from '../src/game/passingLine.ts'
import { PassingTrack } from '../src/game/PassingTrack.ts'
import { arcStarts, arcVisible, SLEEPER_ARCS } from '../src/game/trackArcs.ts'
import { isStopSleeper, SLEEPER_PITCH } from '../src/game/trackBed.ts'
import { filterSleepers, filteredArcFocal, GUIDE_FULL, GUIDE_END, prepareStopGuides } from '../src/game/sleeperFilter.ts'
import { makeSleeperGeometry } from '../src/game/sleeperTexture.ts'
import { worldFingerprint, semanticFingerprint, tagGroup } from '../src/game/worldHash.ts'

const track = new Track()
const length = track.getLength()
const n = Math.floor(length / SLEEPER_PITCH)
const markers = track.stationMarkers.map(m => m.tFraction)
const start = arcStarts(n)
const attr = (mesh: THREE.InstancedMesh) =>
  mesh.geometry.getAttribute('aStopGuide') as THREE.InstancedBufferAttribute

test('guide masks cover every stop including both sides of the Nagoya seam, independent of tint', () => {
  const box = makeSleeperGeometry(true)
  const mark = prepareStopGuides(box, n)
  const total = markers.map(() => 0)
  const masks = new Set<THREE.InstancedBufferAttribute>()
  for (let a = 0; a < SLEEPER_ARCS; a++) {
    const arc = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial(), start[a+1] - start[a])
    for (let i = start[a]; i < start[a+1]; i++) {
      const t = i / n
      const slot = i - start[a]
      const marked = isStopSleeper(t, markers, length)
      if (marked) mark(arc, slot)
      // Deliberately invert the channels used by the old heuristic.
      arc.setColorAt(slot, new THREE.Color(marked ? 0x0000ff : 0xff0000))
      const mask = attr(arc)
      assert.equal(mask.getX(Math.floor(slot / mask.meshPerAttribute)), Number(marked))
      const station = markers.findIndex(m => {
        const delta = Math.abs(t - m)
        return Math.min(delta, 1 - delta) * length < 26
      })
      assert.equal(marked, station >= 0)
      if (station < 0) continue
      total[station]++
      assert.ok(arcVisible(false, 0, 0, 0, GUIDE_END, 0, 0, 0, filteredArcFocal(1, arc.geometry !== box)))
    }
    masks.add(attr(arc))
    assert.equal(arc.geometry.index, box.index)
    for (const key of ['position','normal','uv']) assert.equal(arc.geometry.getAttribute(key), box.getAttribute(key))
  }
  assert.equal(total[0], 31)
  assert.ok(total.every(k => k === 30 || k === 31))
  assert.equal(total.reduce((a,b) => a+b, 0), 1437)
  const bytes = [...masks].reduce((sum, mask) => sum + mask.array.byteLength, 0)
  assert.ok(bytes < n)
  assert.equal(filteredArcFocal(1, false), 175)
  assert.equal(filteredArcFocal(900, true), 450)
})

test('at the 100 m plate even the rear inspection orbit and a low focal keep the entire braking guide', () => {
  const train = new Train(track)
  const tunnel = new TunnelCamera()
  const eye = new THREE.Vector3()
  const focus = new THREE.Vector3()
  const focal = filteredArcFocal(1, true) // smallest possible focal, arc initially hidden
  const stops: THREE.Vector3[][] = markers.map(() => [])
  for (const [station, m] of markers.entries()) {
    const marker = [m]
    for (let i = 0; i < n; i++) {
      const t = i / n
      if (isStopSleeper(t, marker, length)) stops[station].push(track.pointAt(t))
    }
  }
  assert.equal(stops[0].length, 31)
  let furthest = 0
  for (const [station, boards] of stops.entries()) {
    // The plate passes the cab, NOT the train centre around which Game orbits.
    train.jumpToApproach(station, APPROACH_BOARD_UNITS)
    const t = train.progressFraction
    const cab = track.pointAt(t + CAB_OFFSET / length)
    assert.ok(cab.distanceTo(track.pointAt(markers[station] - 100 / length)) < 1e-7)
    const centre = track.pointAt(t)
    const tangent = track.tangentAt(t)
    const normal = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize()
    // Include the extreme pitch limits, the low rear shot (yaw = -π/2),
    // both ends of tracking lead and the real blend at the tunnel mouths.
    for (const pitch of [.018, .18, .42, .95]) {
      for (let k = -12; k < 12; k++) {
        const yaw = k * Math.PI / 12
        for (const lead of [0, 1]) {
          const dist = 36 * Math.cos(pitch)
          focus.copy(centre).y += 2.8
          eye.copy(focus).addScaledVector(normal, exteriorLateral(Math.cos(yaw) * dist, pitch))
            .addScaledVector(tangent, Math.sin(yaw) * dist + 18 * lead)
          eye.y += 36 * Math.sin(pitch)
          tunnel.blend(track, t, yaw, pitch, eye, focus)
          for (const board of boards) furthest = Math.max(furthest, eye.distanceTo(board))
        }
      }
    }
  }
  assert.ok(furthest > 185, 'exercise the old thinning band')
  // Cover ±0.025 horizontal jitter, the sleeper centre drop and float rounding.
  assert.ok(furthest + .1 < GUIDE_FULL, `rear eye to guide: ${furthest}`)
  assert.ok(arcVisible(false, 0, 0, 0, furthest + .1, 0, 0, 0, focal))
  assert.ok(GUIDE_FULL < GUIDE_END)
  assert.equal(GUIDE_END, 210, 'do not extend far arc visibility for ordinary boards')
})

test('the passing sections always bind the shared zero, even when the first main arc is gold', () => {
  const box = makeSleeperGeometry(false)
  const mat = new THREE.MeshStandardMaterial()
  assert.equal(box.getAttribute('aStopGuide'), undefined)
  const first = new THREE.InstancedMesh(box, mat, 2)
  const scene = new THREE.Scene()
  scene.add(tagGroup(first, 'sleepers'))
  const world = worldFingerprint(scene)
  const semantic = semanticFingerprint(scene)
  const mark = prepareStopGuides(box, n)
  mark(first, 0)
  assert.equal(attr(first).getX(0), 1)
  assert.equal(attr(first).getX(1), 0)
  assert.deepEqual(worldFingerprint(scene), world)
  assert.deepEqual(semanticFingerprint(scene), semantic)
  const loops = new THREE.Group()
  new PassingTrack(loops, new PassingLine(track), mat, mat, box)
  assert.equal(loops.children.length, 2)
  for (const group of loops.children) {
    const run = group.children[0] as THREE.InstancedMesh
    assert.equal(run.geometry, box)
    assert.equal(attr(run).array.byteLength, 1)
    assert.equal(attr(run).getX(0), 0)
    assert.ok(attr(run).meshPerAttribute >= run.count)
  }
})

test('the shader keeps the original unmarked filter, protects the full guide and never reads the tint', () => {
  const mat = new THREE.MeshStandardMaterial()
  const setFocal = filterSleepers(mat)
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader } as Parameters<typeof mat.onBeforeCompile>[0]
  mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  setFocal(530)
  assert.equal(shader.uniforms.uPitchFocal.value, 530 * SLEEPER_PITCH)
  assert.match(shader.vertexShader, /attribute float aStopGuide;/)
  assert.match(shader.vertexShader, /smoothstep\(1\.35, 3\.8, px\)/)
  assert.ok(shader.vertexShader.includes(`aStopGuide * (1.0 - smoothstep(${GUIDE_FULL**2}.0, ${GUIDE_END**2}.0, d2))`))
  assert.doesNotMatch(shader.vertexShader, /instanceColor\./)
})
