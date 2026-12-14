import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, MeshStandardMaterial, Group, Vector3 } from 'three'
import { PlatformCutaway } from '../src/game/platformCutaway.ts'

function orbit() {
  const root = new Group()
  const make = (name: string) => {
    const m = new Mesh(undefined, new MeshStandardMaterial())
    m.userData.semanticGroup = name
    root.add(m)
    return m.material
  }
  const station = make('stationkit-terminal')
  const art = make('art021-nishiki-station-opaque')
  const slab = make('platform-slab')
  const lamp = make('platform-lamp-bodies')
  const phone = make('platform-payphones')
  const people = make('passengers')
  const cut = new PlatformCutaway(root)
  const open = (x: number, y: number, z: number) => {
    cut.update(new Vector3(100, 8, 205), new Vector3(0, .03, 1), new Vector3(x + 100, y + 8, z + 205), 56.4)
    cut.beforeRender(true)
  }
  const clipped = (x: number, z: number) => station.clippingPlanes?.every(p => p.distanceToPoint(new Vector3(100 + x, 14, 205 + z)) < 0)
  return { cut, station, art, slab, lamp, phone, people, open, clipped }
}

test('manual orbit clears the near station and its lamps, leaving the opposite platform, slab and crowd alone', () => {
  const { cut, station, art, slab, lamp, phone, people, open, clipped } = orbit()
  const hosts: unknown[] = []
  cut.warm(h => hosts.push(h))
  assert.equal(hosts.length, 4)
  open(19.6, 9.24, 29.5) // B04, Fukuoka
  assert.ok(clipped(18, 22))
  assert.ok(clipped(5, -12))
  assert.ok(!clipped(-5, 0))
  assert.ok(!clipped(5, 44))
  assert.equal(station.clipIntersection, true)
  assert.equal(station.clipShadows, false)
  assert.equal(station.clippingPlanes, art.clippingPlanes)
  assert.equal(station.clippingPlanes, lamp.clippingPlanes)
  assert.equal(station.clippingPlanes, phone.clippingPlanes)
  assert.equal(slab.clippingPlanes, null)
  assert.equal(people.clippingPlanes, null)
  assert.ok(cut.haloPlanes.some(Boolean))
  open(-19.9, 12.75, 28.5) // mirror B06, Himeji
  assert.ok(clipped(-8, 0))
  assert.ok(!clipped(8, 0))
  assert.ok(!clipped(-20, 0))
  open(0, 9, 35)
  assert.ok(!clipped(4, 0))
  cut.beforeRender(false)
  assert.equal(station.clippingPlanes, null)
  assert.equal(art.clippingPlanes, null)
  assert.equal(lamp.clippingPlanes, null)
  assert.equal(phone.clippingPlanes, null)
  assert.ok(!cut.haloPlanes.some(Boolean))
})
