import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  THREE_CONSTANTS,
  bytesPerPixel,
  collectTextures,
  estimateTextureBytes,
  hasMipmaps,
  summariseInventory,
  type TextureLike,
} from '../src/dev/textureInventory.ts'

// ————————————————————————————————————————————————————————————————
// The texture budget is written in MiB and compared before and after, so the
// rule that turns a texture into bytes has to be the same rule every time —
// and has to count one upload once, however many materials point at it.
// ————————————————————————————————————————————————————————————————

const MIB = 1024 * 1024

test('las constantes restadas son las del three instalado', () => {
  // The module restates them to stay importable without three. If three ever
  // renumbers one, this is where it shows — not as a silently wrong byte count.
  for (const [name, value] of Object.entries(THREE_CONSTANTS)) {
    assert.equal((THREE as unknown as Record<string, number>)[name], value, name)
  }
})

test('bytes = ancho × alto × 4, y un tercio más si lleva mipmaps', () => {
  assert.equal(estimateTextureBytes(1024, 1024), 4 * MIB)
  assert.equal(estimateTextureBytes(1024, 384), 1024 * 384 * 4)
  assert.equal(estimateTextureBytes(1024, 1024, { mipmaps: true }), Math.round((4 * MIB * 4) / 3))
  assert.equal(estimateTextureBytes(256, 256, { layers: 6 }), 256 * 256 * 4 * 6)
  assert.equal(estimateTextureBytes(0, 512), 0)
})

test('bytes por píxel: 4 salvo donde eso escondería la mitad de la textura', () => {
  assert.equal(bytesPerPixel(new THREE.Texture()), 4)
  // The PMREM environment: RGBA half float.
  const pmrem = new THREE.Texture()
  pmrem.type = THREE.HalfFloatType
  assert.equal(bytesPerPixel(pmrem), 8)
  const float = new THREE.Texture()
  float.type = THREE.FloatType
  assert.equal(bytesPerPixel(float), 16)
  const red = new THREE.Texture()
  red.format = THREE.RedFormat
  assert.equal(bytesPerPixel(red), 1)
  // A shadow map's depth attachment: one 32-bit channel.
  assert.equal(bytesPerPixel(new THREE.DepthTexture(1024, 1024)), 4)
})

test('una textura muestreada sin filtro de mipmap no lleva cadena', () => {
  const canvasLike = new THREE.Texture()
  assert.equal(hasMipmaps(canvasLike), true, 'el valor por defecto de three: mipmaps y filtro trilineal')
  const linear = new THREE.Texture()
  linear.minFilter = THREE.LinearFilter
  assert.equal(hasMipmaps(linear), false)
  const off = new THREE.Texture()
  off.generateMipmaps = false
  assert.equal(hasMipmaps(off), false)
})

/** A texture over a fake image of the given size. */
function tex(width: number, height: number, name = ''): THREE.Texture {
  const t = new THREE.Texture({ width, height } as unknown as HTMLImageElement)
  t.name = name
  return t
}

function sceneWith(...meshes: THREE.Object3D[]): THREE.Scene {
  const scene = new THREE.Scene()
  scene.add(...meshes)
  return scene
}

type SceneArg = Parameters<typeof collectTextures>[0]

test('recorre materiales, uniforms, entorno y mapa de sombra', () => {
  const board = tex(1024, 384, 'station-sign')
  const standard = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: board, emissiveMap: tex(64, 64) }))
  standard.userData.semanticGroup = 'platform-signs'
  const shader = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.ShaderMaterial({ uniforms: { atlas: { value: tex(512, 512) }, layers: { value: [tex(32, 32), tex(16, 16)] }, t: { value: 0 } } }),
  )
  shader.name = 'blossom'
  const scene = sceneWith(standard, shader)
  scene.environment = tex(768, 1024, 'pmrem')
  scene.environment.type = THREE.HalfFloatType
  scene.environment.generateMipmaps = false
  const sun = new THREE.DirectionalLight()
  sun.shadow.map = new THREE.WebGLRenderTarget(1024, 1024, { depthTexture: new THREE.DepthTexture(1024, 1024) }) as unknown as typeof sun.shadow.map
  scene.add(sun)

  const entries = collectTextures(scene as unknown as SceneArg)
  const byName = new Map(entries.map((e) => [e.name, e]))
  assert.equal(entries.length, 8)
  assert.equal(byName.get('station-sign')!.group, 'platform-signs/map')
  assert.equal(byName.get('station-sign')!.bytes, estimateTextureBytes(1024, 384, { mipmaps: true }))
  assert.equal(byName.get('platform-signs/emissiveMap')!.width, 64)
  assert.equal(byName.get('blossom/u:atlas')!.width, 512)
  assert.equal(entries.filter((e) => e.group === 'blossom/u:layers').length, 2)
  assert.equal(byName.get('pmrem')!.bytes, 768 * 1024 * 8, 'media precisión, sin mipmaps')
  assert.ok(entries.some((e) => e.group.endsWith('/shadowMap')))
  assert.ok(entries.some((e) => e.group.endsWith('/shadowDepth') && e.bytes === 1024 * 1024 * 4))
  // Largest first, so the top of the list is where the megabytes are.
  for (let i = 1; i < entries.length; i++) assert.ok(entries[i - 1].bytes >= entries[i].bytes)
})

test('una imagen compartida por varias texturas y materiales se cuenta UNA vez', () => {
  const sheet = tex(512, 512, 'sheet')
  // Second Texture over the SAME source (what .clone() gives): one upload.
  const sameSource = sheet.clone()
  sameSource.minFilter = THREE.LinearFilter
  const a = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: sheet }))
  const b = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: sheet }))
  const c = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: sameSource }))
  const entries = collectTextures(sceneWith(a, b, c) as unknown as SceneArg)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].users, 3)
  // The mip chain is kept because ONE of the users wants it.
  assert.equal(entries[0].mipmaps, true)
  assert.equal(entries[0].bytes, estimateTextureBytes(512, 512, { mipmaps: true }))
})

test('el resumen separa lo referenciado de lo que está en la GPU, y agrupa por uso', () => {
  const up = tex(1024, 1024, 'arriba')
  const pending = tex(1024, 384, 'pendiente')
  const a = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: up }))
  a.userData.semanticGroup = 'ballast'
  const b = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: pending }))
  b.userData.semanticGroup = 'platform-signs'
  const b2 = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex(1024, 384) }))
  b2.userData.semanticGroup = 'platform-signs'
  const scene = sceneWith(a, b, b2) as unknown as SceneArg

  const inv = summariseInventory(collectTextures(scene, (t: TextureLike) => t === up))
  assert.equal(inv.count, 3)
  assert.equal(inv.uploadedCount, 1)
  assert.equal(inv.uploadedBytes, estimateTextureBytes(1024, 1024, { mipmaps: true }))
  assert.ok(inv.bytes > inv.uploadedBytes!)
  assert.equal(inv.maxSide, 1024)
  const signs = inv.groups.find((g) => g.name === 'platform-signs/map')!
  assert.equal(signs.count, 2)
  assert.equal(signs.bytes, 2 * estimateTextureBytes(1024, 384, { mipmaps: true }))
  assert.equal(inv.groups.reduce((s, g) => s + g.bytes, 0), inv.bytes, 'los grupos suman el total')

  // Without a way to ask, "uploaded" is unknown — not zero.
  const blind = summariseInventory(collectTextures(scene))
  assert.equal(blind.uploadedBytes, null)
  assert.equal(blind.uploadedMib, null)
  assert.equal(blind.bytes, inv.bytes)
})
