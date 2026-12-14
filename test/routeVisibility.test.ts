import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RouteVisibility } from '../src/game/routeVisibility.ts'
import { sectorizeWorld } from '../src/game/sectorize.ts'

test('only immutable pools on the explicit list are split, even with other large pools in range', () => {
  const scene = new THREE.Scene()
  function pool(name: string) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 48)
    m.userData.semanticGroup = name
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.cos(i) * 2000, 0, Math.sin(i) * 2000))
    scene.add(m)
    return m
  }
  const lamp = pool('platform-lamp-bodies')
  const scrub = pool('scrub')
  const report = sectorizeWorld(scene, { sectors: 8, only: new Set(['platform-lamp-bodies']) })
  assert.equal(report.pairs.length, 1)
  assert.equal(report.pairs[0].original, lamp)
  assert.equal(report.pairs[0].pieces.reduce((n, piece) => n + piece.count, 0), 48)
  assert.ok(scene.children.includes(scrub))
})

for (const indexed of [true, false]) test('route visibility respects the wide lens, the fog and a camera reversal, indexed=' + indexed, () => {
  const geo = new THREE.BufferGeometry()
  const positions = new THREE.Float32BufferAttribute([
    0, 0, -60, 2, 0, -60, 1, 1, -60,
    -125, 0, -96, -124, 0, -96, -125, 1, -96,
    0, 0, 480, 2, 0, 480, 1, 1, 480,
    0, 0, -400, 1, 0, -400, 0, 1, -400,
  ], 3)
  geo.setAttribute('position', positions)
  if (indexed) geo.setIndex([0,2,1,3,5,4,6,8,7,9,11,10])
  const pass = new RouteVisibility()
  pass.add(geo)
  const cam = new THREE.PerspectiveCamera(80, 2.2, 0.1, 5000)
  const draw = (fog: number) => {
    cam.updateMatrixWorld()
    pass.beforeRender(cam, fog)
    assert.equal(geo.getAttribute('position'), positions)
    return Array.from(geo.index!.array.slice(0, geo.drawRange.count))
  }
  const front = indexed ? [0,2,1,3,5,4] : [0,1,2,3,4,5]
  assert.deepEqual(draw(100), front)
  const version = geo.index!.version
  assert.deepEqual(draw(100), front)
  assert.equal(geo.index!.version, version)
  assert.equal(draw(Infinity).length, 9)
  cam.rotation.y = Math.PI
  assert.deepEqual(draw(100), [])
  assert.deepEqual(draw(600), indexed ? [6,8,7] : [6,7,8])
  cam.position.z = 420
  assert.deepEqual(draw(100), indexed ? [6,8,7] : [6,7,8])
  cam.position.z = cam.rotation.y = 0
  assert.deepEqual(draw(100), front)
})
