import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import * as THREE from 'three'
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
const canvases = installRecordingDocument()
const { City } = await import('../src/game/City.ts')
const { CabInterior } = await import('../src/game/CabInterior.ts')
const { makeStationSignTexture, makeStationSignPlaceholderTexture, makeDestinationTexture } = await import('../src/game/signage.ts')

const paint = { nameEn: 'Susukino', nameJa: 'すすきの', nameKana: 'すすきの', code: 'JL03', prevNameEn: 'Himeji', nextNameEn: 'Nishiki' }

test('a restored platform gets its lettering back, without changing the resident set or repainting pending boards', () => {
  const city: InstanceType<typeof City> = Object.create(City.prototype)
  const placeholder = makeStationSignPlaceholderTexture()
  const uploaded = makeStationSignTexture(paint)
  const artwork = canvases.at(-1)!.digest()
  // paintSign discards the full canvas once three has uploaded it.
  uploaded.image = placeholder.image
  const pending = makeStationSignTexture(paint)
  const signs = [uploaded, pending, null].map((texture, index) => {
    const map = texture ?? placeholder
    return { texture, index, paint, material: new THREE.MeshStandardMaterial({ map, emissiveMap: map }) }
  })
  Object.assign(city, { signEntries: signs, signPlaceholder: placeholder })
  const watched = new Set<THREE.Texture>()
  city.collectSignTextures({
    watch(t) { if (t) watched.add(t) },
    forget(t) { if (t) watched.delete(t) },
  })
  const uploads: THREE.Texture[] = []
  city.useSignUploader({ initTexture(t) {
    assert.ok(t instanceof THREE.CanvasTexture)
    assert.equal(t.image.width, 1024)
    uploads.push(t)
    t.onUpdate?.(t)
  } })
  let releases = 0
  uploaded.addEventListener('dispose', () => releases++)

  city.releaseSignGpuResources()
  assert.equal(releases, 1)
  assert.equal(uploads.length, 0)
  city.restoreSignImages()

  const fresh = signs[0].texture!
  assert.notEqual(fresh, uploaded)
  assert.equal(canvases.at(-1)!.digest(), artwork)
  assert.deepEqual(uploads, [fresh])
  assert.equal(fresh.image, placeholder.image)
  assert.equal(signs[0].material.map, fresh)
  assert.equal(signs[0].material.emissiveMap, fresh)
  assert.equal(signs[1].texture, pending)
  assert.equal(signs[2].texture, null)
  assert.deepEqual(watched, new Set([fresh, pending]))
})

test('the cab drops the old GPU binding but keeps the roll until the next destination', () => {
  const cab: InstanceType<typeof CabInterior> = Object.create(CabInterior.prototype)
  const roll = makeDestinationTexture('SUSUKINO')
  const canvas = roll.image
  const material = new THREE.MeshBasicMaterial({ map: roll })
  Object.assign(cab, { destinationMat: material, flags: {} })
  let releases = 0
  roll.addEventListener('dispose', () => releases++)
  cab.releaseDestinationGpuResources()
  assert.equal(releases, 1)
  assert.equal(material.map, roll)
  assert.equal(material.map.image, canvas)
  const next = cab.setDestination('NISHIKI')
  assert.equal(releases, 2)
  assert.notEqual(roll, next)
  assert.equal(material.map, next)
})

test('the enamel payphone faces both platforms with the same sheet and keeps its cord inside the passenger reserve', async () => {
  const { makePayphone } = await import('../src/game/Payphone.ts')
  const { PAYPHONE } = await import('../src/game/payphoneLayout.ts')
  const phone = makePayphone()
  const geometry = phone.geometry
  const p = geometry.getAttribute('position')
  assert.equal(geometry.getAttribute('uv').count, p.count)
  assert.ok(geometry.index!.count / 3 <= 320)
  const map = phone.material.map
  assert.ok(map instanceof THREE.CanvasTexture)
  assert.equal(map.image.width, 256)
  assert.equal(map.image.height, 256)
  for (const side of [-1, 1]) {
    const stand = phone.clone()
    assert.equal(stand.geometry, geometry)
    assert.equal(stand.material, phone.material)
    stand.rotation.y = -side * (Math.PI / 2 + PAYPHONE.tilt)
    const bounds = new THREE.Box3().setFromObject(stand, true)
    assert.ok(Math.abs(bounds.min.y) < 1e-6)
    assert.ok(bounds.max.y <= PAYPHONE.height + 1e-6)
    for (const point of [bounds.min, bounds.max]) {
      assert.ok(Math.max(Math.abs(point.x), Math.abs(point.z)) <= PAYPHONE.radius)
    }
  }
})
