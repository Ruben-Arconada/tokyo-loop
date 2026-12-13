import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHouseWallArrays,
  HOUSE_STYLE,
  HOUSE_STYLE_ATTRIBUTE,
  HOUSE_WALL_CHAMFER,
  HOUSE_WALL_FLAT_U0,
  HOUSE_WALL_FLAT_U1,
} from '../src/game/houseWall.ts'
import { sectorizeWorld } from '../src/game/sectorize.ts'
import { semanticFingerprint, tagGroup } from '../src/game/worldHash.ts'

// ————————————————————————————————————————————————————————————————
// The 22-triangle wall block that replaces a 108-triangle rounded box on 536
// instances, twice a frame. "Nobody can see the difference" is the claim, so
// that is what gets pinned: it faces out, it has no holes where a camera can
// look, and every window is where the rounded box had it.
// ————————————————————————————————————————————————————————————————

const wall = buildHouseWallArrays()
const P = (i: number) => new THREE.Vector3(wall.position[i * 3], wall.position[i * 3 + 1], wall.position[i * 3 + 2])
const Nrm = (i: number) => new THREE.Vector3(wall.normal[i * 3], wall.normal[i * 3 + 1], wall.normal[i * 3 + 2])
const UV = (i: number) => new THREE.Vector2(wall.uv[i * 2], wall.uv[i * 2 + 1])
const TRIS: [number, number, number][] = []
for (let i = 0; i < wall.index.length; i += 3) TRIS.push([wall.index[i], wall.index[i + 1], wall.index[i + 2]])
const faceNormal = ([a, b, c]: [number, number, number]) => P(b).sub(P(a)).cross(P(c).sub(P(a))).normalize()

test('the block is 22 triangles, not 108', () => {
  assert.equal(TRIS.length, 22)
  assert.equal(wall.position.length / 3, 40)
  // What it replaces, counted rather than believed: the comment beside the
  // old geometry said 44.
  assert.equal(new RoundedBoxGeometry(1, 1, 1, 1, 0.05).getAttribute('position').count / 3, 108)
})

test('every triangle faces out of the block', () => {
  // Wound the wrong way a wall is back-face culled: the house would show its
  // far walls from inside and cast its shadow from the lit side.
  for (const tri of TRIS) {
    const n = faceNormal(tri)
    const centroid = P(tri[0]).add(P(tri[1])).add(P(tri[2])).divideScalar(3)
    if (Math.abs(n.y) > 0.5) {
      assert.ok(n.y > 0.999, 'the only horizontal face is the lid, facing up')
      assert.ok(Math.abs(centroid.y - 0.5) < 1e-9)
    } else {
      assert.ok(n.x * centroid.x + n.z * centroid.z > 0.3, `side triangle ${tri} faces the axis`)
    }
    // …and the stored normals agree with the winding (a bevel's are the two
    // walls it joins, 45° either side of its own plane).
    for (const i of tri) assert.ok(Nrm(i).dot(n) > 0.7, `vertex ${i}`)
  }
})

test('it fills the unit box, bevels only the vertical edges, and has no floor', () => {
  const box = new THREE.Box3()
  for (let i = 0; i < 40; i++) box.expandByPoint(P(i))
  assert.deepEqual(box.min.toArray(), [-0.5, -0.5, -0.5])
  assert.deepEqual(box.max.toArray(), [0.5, 0.5, 0.5])
  for (let i = 0; i < 40; i++) {
    const p = P(i)
    assert.ok(Math.abs(Math.abs(p.y) - 0.5) < 1e-9, 'no horizontal bevel: every vertex is on the top or bottom ring')
    assert.ok(Math.abs(p.x) + Math.abs(p.z) <= 1 - HOUSE_WALL_CHAMFER + 1e-6, 'no sharp vertical corner survives')
  }
  for (const tri of TRIS) {
    assert.ok(!tri.every((i) => P(i).y < 0), 'no triangle lies in the floor plane')
  }
})

test('the side walls close into one ring: no gap to see daylight through', () => {
  // Each bottom-ring position must be shared by exactly two side quads.
  const uses = new Map<string, number>()
  for (const tri of TRIS) {
    if (Math.abs(faceNormal(tri).y) > 0.5) continue
    for (const i of tri) {
      const p = P(i)
      if (p.y > 0) continue
      const key = `${p.x.toFixed(4)},${p.z.toFixed(4)}`
      uses.set(key, (uses.get(key) ?? 0) + 1)
    }
  }
  assert.equal(uses.size, 8, 'an octagon')
  // A quad touches each of its bottom corners with 1 or 2 of its triangles;
  // two quads meeting at a corner give 3 touches in total (2 + 1).
  for (const [key, n] of uses) assert.equal(n, 3, key)
})

test('walls map the texture upright, left to right as seen from outside', () => {
  // BoxGeometry's convention, which the window texture was drawn for.
  const up = new THREE.Vector3(0, 1, 0)
  let flats = 0
  for (const tri of TRIS) {
    const n = faceNormal(tri)
    const axisAligned = Math.abs(n.y) < 0.5 && Math.abs(Math.abs(n.x) + Math.abs(n.z) - 1) < 1e-6
    if (!axisAligned) continue
    flats++
    const right = new THREE.Vector3().crossVectors(up, n)
    for (const i of tri) {
      const p = P(i)
      const uv = UV(i)
      const along = (p.dot(right) + (0.5 - HOUSE_WALL_CHAMFER)) / (1 - 2 * HOUSE_WALL_CHAMFER) // 0 at the left edge, 1 at the right
      assert.ok(Math.abs(uv.x - (HOUSE_WALL_FLAT_U0 + along * (HOUSE_WALL_FLAT_U1 - HOUSE_WALL_FLAT_U0))) < 1e-6)
      assert.ok(Math.abs(uv.y - (p.y + 0.5)) < 1e-6)
    }
  }
  assert.equal(flats, 8, 'four walls, two triangles each')
})

test('bevels and lid only ever sample the plain margin of the texture', () => {
  // The window texture paints its panes between u 0.156 and 0.844. Anything
  // that is not a wall must stay outside that band or a corner would show a
  // sliver of window.
  for (const tri of TRIS) {
    const n = faceNormal(tri)
    const wallFace = Math.abs(n.y) < 0.5 && Math.abs(Math.abs(n.x) + Math.abs(n.z) - 1) < 1e-6
    if (wallFace) continue
    for (const i of tri) assert.ok(UV(i).x >= HOUSE_WALL_FLAT_U1 - 1e-6, `vertex ${i} u=${UV(i).x}`)
  }
})

test('every window is where the rounded box had it', () => {
  // The rounded box, read back: on the flat of each wall, how does a position
  // map to a texture coordinate? The new block must give the same answer —
  // within a hundredth vertically, where the old box spent its top and bottom
  // 0.05 on a bevel the new one does not have (0.6 px of a 64 px texture).
  const old = new RoundedBoxGeometry(1, 1, 1, 1, 0.05)
  const pos = old.getAttribute('position')
  const nor = old.getAttribute('normal')
  const uv = old.getAttribute('uv')
  const up = new THREE.Vector3(0, 1, 0)
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  let checked = 0
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(nor, i)
    if (Math.abs(n.y) > 1e-6 || Math.abs(Math.abs(n.x) + Math.abs(n.z) - 1) > 1e-6) continue // flat of a side wall only
    p.fromBufferAttribute(pos, i)
    const right = new THREE.Vector3().crossVectors(up, n)
    const along = (p.dot(right) + (0.5 - HOUSE_WALL_CHAMFER)) / (1 - 2 * HOUSE_WALL_CHAMFER)
    const wantU = HOUSE_WALL_FLAT_U0 + along * (HOUSE_WALL_FLAT_U1 - HOUSE_WALL_FLAT_U0)
    assert.ok(Math.abs(uv.getX(i) - wantU) < 2e-3, `u ${uv.getX(i)} vs ${wantU} at ${p.toArray()}`)
    assert.ok(Math.abs(uv.getY(i) - (p.y + 0.5)) < 0.011, `v ${uv.getY(i)} vs ${p.y + 0.5}`)
    checked++
  }
  // 4 walls × the 3×3 grid's central quad (2 triangles, 6 vertices) + the
  // flat-normal corners of the eight quads around it.
  assert.ok(checked >= 4 * 6, `${checked} flat-wall vertices compared`)
})

test('styles are distinct per tier', () => {
  assert.equal(new Set(Object.values(HOUSE_STYLE)).size, 3)
  assert.equal(HOUSE_STYLE.quiet, 0)
})

test('sectorising a pool keeps each wall with its own style', () => {
  // The style is a per-instance column on the GEOMETRY. A sector piece that
  // went on sharing the parent's geometry would read styles by the parent's
  // indices: houses wearing their neighbours' walls under ?sectors=N.
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(wall.position, 3))
  geo.setIndex(new THREE.BufferAttribute(wall.index, 1))
  const COUNT = 96
  const style = new Float32Array(COUNT)
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), COUNT)
  const m = new THREE.Matrix4()
  const expected = new Map<string, number>()
  for (let i = 0; i < COUNT; i++) {
    const angle = (i / COUNT) * Math.PI * 2
    const x = Math.cos(angle) * 2000
    const z = Math.sin(angle) * 2000
    mesh.setMatrixAt(i, m.makeTranslation(x, 0, z))
    style[i] = i % 3
    expected.set(`${x.toFixed(2)},${z.toFixed(2)}`, style[i])
  }
  geo.setAttribute(HOUSE_STYLE_ATTRIBUTE, new THREE.InstancedBufferAttribute(style, 1))
  const scene = new THREE.Scene()
  scene.add(tagGroup(mesh, 'house-walls'))
  const before = semanticFingerprint(scene)

  const report = sectorizeWorld(scene, { sectors: 8 })
  assert.equal(report.split.length, 1)
  let seen = 0
  for (const piece of report.pairs[0].pieces) {
    assert.notEqual(piece.geometry, geo, 'a piece must not share the instanced column')
    assert.equal(piece.geometry.getAttribute('position'), geo.getAttribute('position'), 'vertex buffers ARE shared')
    const col = piece.geometry.getAttribute(HOUSE_STYLE_ATTRIBUTE)
    assert.equal(col.count, piece.count)
    for (let k = 0; k < piece.count; k++) {
      piece.getMatrixAt(k, m)
      const key = `${m.elements[12].toFixed(2)},${m.elements[14].toFixed(2)}`
      assert.equal(col.getX(k), expected.get(key), `wall at ${key}`)
      seen++
    }
  }
  assert.equal(seen, COUNT)
  // And the cut is still invisible to the semantic hash.
  assert.equal(semanticFingerprint(scene).total, before.total)
})
