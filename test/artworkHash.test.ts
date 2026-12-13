import * as THREE from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import { artworkDiff, artworkHash, artworkTotal, hashBytes } from '../src/dev/artworkHash.ts'
import { tagGroup } from '../src/game/worldHash.ts'

// ————————————————————————————————————————————————————————————————
// `__artworkHash()` is the instrument that says whether a change repainted a
// texture. An instrument that under-reports is worse than none: it turns "I
// did not check" into "I checked and it was fine". So the parts that decide
// what gets reported — which textures are found, what they are called, when
// two reports count as different — are pinned here on synthetic scenes.
//
// What CANNOT be tested in node is the readback of a real canvas. The fake
// below stands in for `getContext('2d').getImageData`, nothing more.
// ————————————————————————————————————————————————————————————————

const GEO = new THREE.PlaneGeometry(1, 1)

/** A DataTexture of one flat byte value — the simplest picture with an identity. */
function flat(value: number, w = 2, h = 2): THREE.DataTexture {
  return new THREE.DataTexture(new Uint8Array(w * h * 4).fill(value), w, h)
}

/** A CanvasTexture over a stand-in canvas whose 2D context reads back `value`. */
function canvasTexture(value: number, w = 4, h = 2, readable = true): THREE.CanvasTexture {
  const canvas = {
    width: w,
    height: h,
    getContext: (kind: string) =>
      readable && kind === '2d' ? { getImageData: () => ({ data: new Uint8ClampedArray(w * h * 4).fill(value) }) } : null,
  }
  return new THREE.CanvasTexture(canvas as unknown as HTMLCanvasElement)
}

const mesh = (material: THREE.Material) => new THREE.Mesh(GEO, material)

test('hashBytes moves for a changed byte, a swapped pair, an extra zero, and the salt', () => {
  const a = hashBytes([1, 2, 3, 4])
  assert.equal(a, hashBytes(new Uint8Array([1, 2, 3, 4])), 'the container must not matter, only the bytes')
  assert.match(a, /^[0-9a-f]{16}$/)
  assert.notEqual(a, hashBytes([1, 2, 3, 5]))
  assert.notEqual(a, hashBytes([1, 3, 2, 4]))
  // Length is part of the picture: a transparent canvas is all zeros, and a
  // bigger transparent canvas is not the same texture.
  assert.notEqual(hashBytes([0, 0, 0, 0]), hashBytes([0, 0, 0, 0, 0]))
  assert.notEqual(a, hashBytes([1, 2, 3, 4], 7))
})

test('textures are named after the tagged group they hang on, the slot, and their size', () => {
  const scene = new THREE.Scene()
  const bed = mesh(new THREE.MeshStandardMaterial({ map: flat(10, 4, 2), roughnessMap: flat(20, 4, 2) }))
  scene.add(tagGroup(bed, 'ballast-bed'))
  // The tag is looked for up the tree: a pool's pieces sit under their group.
  const group = tagGroup(new THREE.Group(), 'station-landmarks')
  group.add(mesh(new THREE.MeshBasicMaterial({ map: canvasTexture(30) })))
  scene.add(group)

  const report = artworkHash(scene)
  assert.deepEqual(Object.keys(report), ['ballast-bed/map@4x2', 'ballast-bed/roughnessMap@4x2', 'station-landmarks/map@4x2'])
  // Same shape, different pixels: three different hashes.
  assert.equal(new Set(Object.values(report)).size, 3)
})

test('the hash is of the pixels, and nothing else about the texture', () => {
  const report = (value: number) => {
    const scene = new THREE.Scene()
    scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: canvasTexture(value) })), 'sign'))
    return artworkHash(scene)
  }
  // Two loads build two different Texture objects (new uuid, new canvas)
  // around the same picture; that has to be the same report.
  assert.deepEqual(report(77), report(77))
  assert.notDeepEqual(report(77), report(78))
})

test('one picture is one entry, however many materials or cloned textures show it', () => {
  const scene = new THREE.Scene()
  const shared = flat(5)
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: shared })), 'ground-plane'))
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: shared })), 'embankment'))
  // A clone is a second Texture over the SAME image (its own repeat/offset).
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: shared.clone() })), 'elsewhere'))
  assert.deepEqual(Object.keys(artworkHash(scene)), ['ground-plane/map@2x2'])
})

test('untagged repeats are numbered in the order they are met, so each keeps a name of its own', () => {
  const scene = new THREE.Scene()
  // Thirty station boards look like this: same mesh type, same slot, same size.
  for (const value of [1, 2, 3]) scene.add(mesh(new THREE.MeshBasicMaterial({ map: flat(value) })))
  const report = artworkHash(scene)
  assert.deepEqual(Object.keys(report), ['(Mesh)/map@2x2', '(Mesh)/map@2x2#2', '(Mesh)/map@2x2#3'])
  assert.equal(report['(Mesh)/map@2x2#2'], hashBytes(new Uint8Array(16).fill(2), (2 << 16) ^ 2))
})

test('a name given to the object or to the texture itself beats the fallback', () => {
  const scene = new THREE.Scene()
  const named = new THREE.Group()
  named.name = 'cab'
  named.add(mesh(new THREE.MeshBasicMaterial({ map: flat(1) })))
  const own = flat(2)
  own.name = 'timetable'
  named.add(mesh(new THREE.MeshBasicMaterial({ map: own })))
  scene.add(named)
  assert.deepEqual(Object.keys(artworkHash(scene)), ['cab/map@2x2', 'timetable@2x2'])
})

test('shader uniforms, material arrays, sprites and points are all searched', () => {
  const scene = new THREE.Scene()
  // The passenger sheet and the halo card live in ShaderMaterial uniforms.
  const shader = new THREE.ShaderMaterial({ uniforms: { uMap: { value: flat(1) }, uTime: { value: 0 } } })
  scene.add(tagGroup(mesh(shader), 'passengers'))
  const multi = new THREE.Mesh(GEO, [new THREE.MeshBasicMaterial({ map: flat(2) }), new THREE.MeshBasicMaterial({ map: flat(3) })])
  scene.add(tagGroup(multi, 'multi'))
  scene.add(tagGroup(new THREE.Sprite(new THREE.SpriteMaterial({ map: flat(4) })), 'moon'))
  scene.add(tagGroup(new THREE.Points(GEO, new THREE.PointsMaterial({ map: flat(5) })), 'petals'))
  assert.deepEqual(Object.keys(artworkHash(scene)), [
    'moon/map@2x2',
    'multi/map@2x2',
    'multi/map@2x2#2',
    'passengers/uniforms.uMap@2x2',
    'petals/map@2x2',
  ])
})

test('what the game did not paint is left out, without taking the report down with it', () => {
  const scene = new THREE.Scene()
  // A render target's texture has a size and no pixels to read.
  const target = new THREE.WebGLRenderTarget(8, 8)
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: target.texture })), 'env'))
  // A canvas owned by WebGL answers null to getContext('2d').
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: canvasTexture(1, 4, 2, false) })), 'gl-canvas'))
  // A texture nobody has given an image yet.
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: new THREE.Texture() })), 'empty'))
  scene.add(tagGroup(mesh(new THREE.MeshBasicMaterial({ map: flat(9) })), 'real'))
  assert.deepEqual(Object.keys(artworkHash(scene)), ['real/map@2x2'])
})

test('the total follows the report, not the order its keys were written in', () => {
  const a = { 'x/map@2x2': '00', 'y/map@2x2': '11' }
  const b = { 'y/map@2x2': '11', 'x/map@2x2': '00' }
  assert.equal(artworkTotal(a), artworkTotal(b))
  assert.notEqual(artworkTotal(a), artworkTotal({ ...a, 'y/map@2x2': '12' }))
  // A hash that changed hands between two names is a different report.
  assert.notEqual(artworkTotal(a), artworkTotal({ 'x/map@2x2': '11', 'y/map@2x2': '00' }))
})

test('artworkDiff: identical reports are identical, and say how much they covered', () => {
  const report = { 'a/map@2x2': '01', 'b/map@2x2': '02' }
  assert.deepEqual(artworkDiff(report, { ...report }), { identical: true, unchanged: 2, changed: [], moved: [], missing: [], added: [] })
})

test('artworkDiff: same name with other pixels is CHANGED — the case the whole tool exists for', () => {
  const diff = artworkDiff({ 'ballast-bed/map@256x256': 'aa', 'sign/map@2x2': '01' }, { 'ballast-bed/map@256x256': 'bb', 'sign/map@2x2': '01' })
  assert.equal(diff.identical, false)
  assert.equal(diff.unchanged, 1)
  assert.deepEqual(diff.changed, [{ name: 'ballast-bed/map@256x256', before: 'aa', after: 'bb' }])
})

test('artworkDiff: retiring one of a numbered run is one loss, not a repaint of every board behind it', () => {
  // Retiring the first of three boards shifts every `#n` after it. The two
  // survivors are the same pictures under new numbers; matching names first
  // would call both of them "changed" and blame the wrong texture.
  const before = { '(Mesh)/map@2x2': '01', '(Mesh)/map@2x2#2': '02', '(Mesh)/map@2x2#3': '03' }
  const after = { '(Mesh)/map@2x2': '02', '(Mesh)/map@2x2#2': '03' }
  const diff = artworkDiff(before, after)
  assert.deepEqual(diff.changed, [])
  assert.deepEqual(diff.moved, [
    { from: '(Mesh)/map@2x2#2', to: '(Mesh)/map@2x2', hash: '02' },
    { from: '(Mesh)/map@2x2#3', to: '(Mesh)/map@2x2#2', hash: '03' },
  ])
  // The picture that is really gone, reported under the name it had.
  assert.deepEqual(diff.missing, ['(Mesh)/map@2x2'])
  assert.deepEqual(diff.added, [])
  assert.equal(diff.identical, false)
})

test('artworkDiff: a retagged mesh is MOVED; a new picture under a new name is ADDED', () => {
  const diff = artworkDiff({ 'old-tag/map@2x2': '07', 'gone/map@2x2': '08' }, { 'new-tag/map@2x2': '07', 'fresh/map@2x2': '09' })
  assert.deepEqual(diff.moved, [{ from: 'old-tag/map@2x2', to: 'new-tag/map@2x2', hash: '07' }])
  assert.deepEqual(diff.missing, ['gone/map@2x2'])
  assert.deepEqual(diff.added, ['fresh/map@2x2'])
  assert.equal(diff.unchanged, 0)
  assert.equal(diff.identical, false)
})

test('artworkDiff: two identical pictures are matched one for one, never both to the same survivor', () => {
  const diff = artworkDiff({ 'a/map@2x2': '05', 'b/map@2x2': '05' }, { 'c/map@2x2': '05' })
  assert.deepEqual(diff.moved, [{ from: 'a/map@2x2', to: 'c/map@2x2', hash: '05' }])
  assert.deepEqual(diff.missing, ['b/map@2x2'])
})
