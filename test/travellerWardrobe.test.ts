import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import * as THREE from 'three'
import { mulberry32 } from '../src/game/Rng.ts'
import { CLOTH_INK, travellerFabric } from '../src/game/travellerArt.ts'
import { BACK, CHAT, REST, TRAVELLER_SHEET, travellerRow } from '../src/game/travellerPoses.ts'
import type { Neighbour } from '../src/game/Passengers.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\.\\.?\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}`),
)
installRecordingDocument()
;(globalThis as { window?: unknown }).window = { location: { search: '' } }
const { Track } = await import('../src/game/Track.ts')
const { Passengers } = await import('../src/game/Passengers.ts')
const { StreetLife, streetCapacity } = await import('../src/game/streetLife.ts')
const track = new Track()

function cast(capacity: number) {
  const scene = new THREE.Scene()
  const rng = mulberry32(125)
  const random = Math.random
  try {
    Math.random = rng
    const p = new Passengers(scene, track, new THREE.PerspectiveCamera(), true, capacity)
    assert.equal(scene.children.length, 2)
    const [people, shadows] = scene.children as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[]
    const attrs = people.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>
    return { p, people, shadows, attrs, total: people.geometry.instanceCount, next: rng() }
  } finally {
    Math.random = random
  }
}

test('vecinos · solo amplían la cola de las dos geometrías, sin más sorteos, dibujos ni subidas por visibilidad', () => {
  const before = cast(0)
  const { p, people, shadows, attrs, total, next } = cast(12)
  assert.equal(total, before.total)
  assert.equal(next, before.next)
  const names = ['aDrawing', 'aOffset', 'aData', 'aMisc', 'aModel']
  const neighbours: Neighbour[] = Array.from({ length: 10 }, (_, k) => ({
    x: k, y: 1.5, z: -k, scale: 1, row: k % 2 ? 13 : 4, flip: k % 2 === 1,
    pose: k < 2 ? 'talk' : k === 2 ? 'back' : 'rest',
  }))
  p.setNeighbours(neighbours)
  assert.equal(people.geometry.instanceCount, total)
  for (const n of names) {
    const a = attrs[n]
    assert.equal(a.count, total + 8)
    assert.deepEqual(a.array.subarray(0, total * a.itemSize), before.attrs[n].array)
    if (n !== 'aDrawing') assert.equal(a, shadows.geometry.getAttribute(n))
  }
  assert.ok(attrs.aModel.array.every(v => v === 0))
  assert.deepEqual(Array.from(attrs.aDrawing.array.slice(2 * total, 2 * total + 8)), [CHAT, 4, -CHAT, 13, BACK, 4, -REST, 13])
  const versions = names.map(n => attrs[n].version)
  for (const visible of [true, false, false, true]) {
    p.setNeighboursVisible(visible)
    p.setWet(visible)
    assert.equal(people.geometry.instanceCount, total + (visible ? 8 : 0))
    assert.equal(shadows.geometry.instanceCount, people.geometry.instanceCount)
    assert.deepEqual(names.map(n => attrs[n].version), versions)
  }
})

test('ropa · 64 colores de abrigo reproducidos en RGB lineal, sin teñir la piel, las gorras ni el uniforme', () => {
  const { people } = cast(0)
  const delta = people.material.uniforms.uFabric.value as Float32Array
  assert.equal(delta.length, 3 * 4 * TRAVELLER_SHEET.rows)
  const dye = (colour: string, offset: number) => {
    const c = new THREE.Color(colour)
    const key = Math.max(0, c.g - Math.max(c.r, c.b))
    return '#' + c.add(new THREE.Color().fromArray(delta, offset).multiplyScalar(key)).getHexString()
  }
  for (let row = 0; row < TRAVELLER_SHEET.rows; row++) {
    const results = new Set<string>()
    for (let i = 0; i < 4; i++) {
      const offset = (4 * row + i) * 3
      for (const ink of ['#efbf9b', '#deb08d', '#d9a07c', '#ded7c9', '#f8c934', '#000000']) {
        assert.equal(dye(ink, offset), ink)
      }
      const result = dye(CLOTH_INK, offset)
      assert.equal(result, travellerFabric(row, i))
      results.add(result)
    }
    assert.equal(results.size, row >= 8 && row <= 10 ? 1 : 4)
  }
})

test('calle · la misma persona conserva su retrato al girarse, acelerarse y empezar a llover', () => {
  const { p, attrs, total } = cast(0)
  // A short quiet path ending in town. A walker speeds up to give
  // way to a school file, which used to be able to change their portrait.
  const capacity = streetCapacity(true, true)
  const first = total - capacity
  // The slot determines the portrait and moves when platforms are added.
  const slot = Array.from({ length: capacity }, (_, i) => i).find((i) =>
    travellerRow(3, first + i, 1, 0, true) === 13 && travellerRow(3, first + i, 1.5) === 14)
  assert.ok(slot !== undefined)
  const street = Object.create(StreetLife.prototype)
  Object.assign(street, {
    spots: { quiet: [1, 0], runStart: [0] }, kind: { [slot]: 0 }, run: { [slot]: 0 }, pos: { [slot]: 0 },
    teacher: { [slot]: 0 }, look: { [slot]: 0 }, chat: { [slot]: 0 }, gait: { [slot]: 0 }, writes: { reseeded: false },
    worldSpeedOf: () => street.pos[slot] ? 1.5 : 1,
  })
  const k = first + slot
  const state = p as unknown as { dressStreet: (s: typeof street) => void }
  attrs.aData.setXYZ(k, 3, 0, 0)
  attrs.aMisc.setXY(k, 1, 1)
  state.dressStreet(street)
  assert.equal(attrs.aDrawing.getY(k), 13)
  street.pos[slot] = 1
  street.look[slot] = 1
  p.setWet(true)
  state.dressStreet(street)
  assert.equal(attrs.aDrawing.getY(k), 13)
  street.writes.reseeded = true
  state.dressStreet(street)
  assert.equal(attrs.aDrawing.getY(k), 14)
})
