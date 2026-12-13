import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'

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
;(globalThis as { window?: unknown }).window = { location: { search: '' } }
const { Track } = await import('../src/game/Track.ts')
const { TempleSites } = await import('../src/game/TempleSites.ts')
const { artStationFrame } = await import('../src/game/ArtKit.ts')
const { PRECINCTS, RELIGIOUS_CLEARANCE, religiousClearance } = await import('../src/game/landmarkLayout.ts')
const { STATIONS } = await import('../src/data/stations.ts')

const track = new Track()
const root = new THREE.Group()
const sites = new TempleSites(root, track)
const plots = root.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]

test('templos · las cubiertas, escalones y faroles reales también respetan la distancia al andén', () => {
  assert.deepEqual(
    PRECINCTS.map((s) => s.name),
    ['hall', 'pagoda', 'gates', 'shrine'],
  )
  assert.equal(plots.length, PRECINCTS.length)
  for (const [j, plot] of plots.entries()) {
    const plan = PRECINCTS[j]
    const station = STATIONS.findIndex((s) => s.id === plan.station)
    const sign = STATIONS[station].doorSide === 'left' ? 1 : -1
    assert.ok(religiousClearance({ ...plan, religious: true }, sign) >= RELIGIOUS_CLEARANCE)
    const box = plot.geometry.clone().applyMatrix4(artStationFrame(track, station).invert())
    box.computeBoundingBox()
    const { min, max } = box.boundingBox!
    assert.ok(min.x >= plan.x - plan.halfX && max.x <= plan.x + plan.halfX, plan.name)
    assert.ok(min.z >= plan.z - plan.halfZ && max.z <= plan.z + plan.halfZ, plan.name)
    assert.ok(min.y < -0.54 && max.y > 9, plan.name)
    assert.ok(plot.userData.seedTable.every(Number.isFinite))
    assert.ok(plot.geometry.getAttribute('aFx').array.includes(255))
  }
})

test('templos · una sola malla visible, sin texturas, luces, sombras ni cambios de búfer al acercarse', () => {
  const c = new THREE.PerspectiveCamera(60, 2, 0.1, 1200)
  assert.equal(new Set(plots.map((p) => p.material)).size, 1)
  for (const mesh of plots) {
    assert.ok(mesh.isMesh && !mesh.castShadow && !mesh.material.map)
    const { geometry: g } = mesh
    const ix = g.index!,
      before = ix.version
    const pos = g.boundingSphere!.center
    c.position.copy(pos).addScalar(1000)
    sites.beforeRender(c, 860)
    assert.ok(!mesh.visible)
    c.position.copy(pos)
    c.position.y += 300
    sites.beforeRender(c, 860)
    assert.ok(mesh.visible)
    const far = g.drawRange.count
    assert.ok(far > 0 && far < ix.count && far / 3 < 1700)
    c.position.copy(pos)
    c.position.y += 34
    sites.beforeRender(c, 860)
    assert.deepEqual(
      plots.filter((m) => m.visible),
      [mesh],
    )
    assert.equal(Math.min(g.drawRange.count, ix.count), ix.count)
    assert.ok(ix.count / 3 <= 3700)
    assert.equal(before, ix.version)
  }
})
