import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { CatenaryCurve, Track } from '../src/game/Track.ts'
import { catenaryMasts } from '../src/game/poleLayout.ts'
import { tagGroup } from '../src/game/worldHash.ts'
import {
  BOGIE_Z,
  CAR_COUNT,
  CAR_LEN,
  CONTACT_WIRE_RADIUS,
  CONTACT_WIRE_Y,
  ContactWire,
  PANTOGRAPH,
  PANTOGRAPH_ENTERS,
  TrainConsist,
  ROOF_HALF_SPAN,
  ROOF_SLAB,
  ROOF_TOP_Y,
  ROOF_Y,
  TRAIN_ROOF,
  buildBogie,
  buildCarShell,
  buildPantograph,
  buildRoofHalf,
  placeCar,
  placePantograph,
  roofSkinProfile,
} from '../src/game/TrainConsist.ts'

// ————————————————————————————————————————————————————————————————
// D3-3 · the train's roof: grey sheet, air conditioning, both pantograph variants.
//
// The pantograph is checked against the wire GAME BUILDS — the same
// CatenaryCurve, pole count, sag, segment count and radius, read out of
// Game.ts so a change there is a change here — and the check is geometric:
// the head is placed the way update() places it, then the wire's tube is
// searched for the chord over the head's own x/z. Nothing is checked against
// the formula the pantograph itself uses to find the wire.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const gameSrc = readFileSync(join(here, '../src/game/Game.ts'), 'utf8')
const scenerySrc = readFileSync(join(here, '../src/game/Scenery.ts'), 'utf8')

function grab(src: string, re: RegExp, what: string): RegExpMatchArray {
  const m = src.match(re)
  assert.ok(m, `could not find ${what} in the source — has it moved?`)
  return m
}

const wireHeightExpr = grab(gameSrc, /const wireHeight = ([^\n]+)/, "Game's wireHeight")[1].trim()
const SAG = Number(grab(gameSrc, /new CatenaryCurve\(this\.track, wireHeight, ([\d.]+), poleCount\)/, "the catenary's sag")[1])
const tubeArgs = grab(gameSrc, /new THREE\.TubeGeometry\(wireCurve, poleCount \* (\d+), ([\d.]+), (\d+), true\)/, "the wire's tube")
const SEGS_PER_SPAN = Number(tubeArgs[1])
const WIRE_R = Number(tubeArgs[2])
const WIRE_RADIAL = Number(tubeArgs[3])
const CLEAR_H = Number(grab(scenerySrc, /const CLEAR_H = ([\d.]+)/, "the tunnel's clear height")[1])
const WALL_X = Number(grab(scenerySrc, /const WALL_X = ([\d.]+)/, "the tunnel's wall offset")[1])

test('the contact wire is 6.6 up, and Game builds the catenary at exactly that height', () => {
  // Moving this number moves the catenary, which is vetoed.
  assert.equal(CONTACT_WIRE_Y, 6.6)
  assert.ok(
    wireHeightExpr === 'CONTACT_WIRE_Y' || Number(wireHeightExpr) === CONTACT_WIRE_Y,
    `Game's wire height (${wireHeightExpr}) is not CONTACT_WIRE_Y`,
  )
  assert.equal(SAG, 0.18, 'the acta measured the head against an 18 cm sag')
})

// The real wire, built the way Game builds it.
const track = new Track()
const len = track.getLength()
const poleCount = catenaryMasts(track).length
const curve = new CatenaryCurve(track, CONTACT_WIRE_Y, SAG, poleCount)
const tube = new THREE.TubeGeometry(curve, poleCount * SEGS_PER_SPAN, WIRE_R, WIRE_RADIAL, true)
const wireMesh = tagGroup(new THREE.Mesh(tube), 'catenary-wire')
const scene = new THREE.Scene()
scene.add(new THREE.Mesh(new THREE.BoxGeometry()), wireMesh)

// Ring centres of the tube: what is actually drawn.
const rings: THREE.Vector3[] = []
{
  const pos = tube.attributes.position
  const perRing = WIRE_RADIAL + 1
  for (let r = 0; r * perRing < pos.count; r++) {
    const c = new THREE.Vector3()
    for (let j = 0; j < WIRE_RADIAL; j++) c.add(new THREE.Vector3().fromBufferAttribute(pos, r * perRing + j))
    rings.push(c.multiplyScalar(1 / WIRE_RADIAL))
  }
  // A closed tube repeats its first ring at the end; drop it so the ring list
  // wraps cleanly (k − 1 of ring 0 is the last distinct ring).
  assert.ok(rings[rings.length - 1].distanceTo(rings[0]) < 1e-3)
  rings.pop()
}

/** The drawn wire's centre over a world point: the chord whose x/z the point projects onto. */
function wireOver(p: THREE.Vector3): { y: number; at: THREE.Vector3 } {
  let best = 0
  let bestD = Infinity
  for (let k = 0; k < rings.length; k++) {
    const d = (rings[k].x - p.x) ** 2 + (rings[k].z - p.z) ** 2
    if (d < bestD) {
      bestD = d
      best = k
    }
  }
  let out = { y: rings[best].y, at: rings[best].clone(), d: Infinity }
  for (const [a, b] of [
    [best - 1, best],
    [best, best + 1],
  ]) {
    const A = rings[(a + rings.length) % rings.length]
    const B = rings[b % rings.length]
    const dx = B.x - A.x
    const dz = B.z - A.z
    const f = THREE.MathUtils.clamp(((p.x - A.x) * dx + (p.z - A.z) * dz) / (dx * dx + dz * dz), 0, 1)
    const at = new THREE.Vector3().lerpVectors(A, B, f)
    const d = (at.x - p.x) ** 2 + (at.z - p.z) ** 2
    if (d < out.d) out = { y: at.y, at, d }
  }
  return out
}

const wire = ContactWire.find(scene)

test('the pantograph finds the wire Game built, with its radius', () => {
  assert.ok(wire, 'ContactWire.find did not see the tagged tube')
  assert.equal(wire.radius, WIRE_R)
  // The nominal head height and the no-wire fallback use TrainConsist's copy
  // of Game's literal radius: the two may never drift apart.
  assert.equal(CONTACT_WIRE_RADIUS, WIRE_R)
})

/** Track fractions to sweep: the whole ring, plus the tunnel bore and its portals sampled densely. */
function sweep(): number[] {
  const out: number[] = []
  for (let i = 0; i < 6000; i++) out.push(i / 6000)
  const c = track.trenchCenterFraction
  for (let i = 0; i <= 3000; i++) out.push(c - 0.03 + (0.06 * i) / 3000)
  return out
}

test('the head is between 0 and 0.18 under the wire all round the ring, tunnel included, and the wire stays on the strips', () => {
  const car = new THREE.Matrix4()
  const pm = new THREE.Matrix4()
  const head = new THREE.Vector3()
  const across = new THREE.Vector3()
  let minGap = Infinity
  let maxGap = -Infinity
  let maxLateral = 0
  let rigidSamples = 0
  let minStretch = Infinity
  let maxStretch = -Infinity
  for (const progress of sweep()) {
    const t = placeCar(track, progress, PANTOGRAPH.car, car)
    const stretch = placePantograph(car, t, track, wire, pm)
    minStretch = Math.min(minStretch, stretch)
    maxStretch = Math.max(maxStretch, stretch)
    head.set(0, PANTOGRAPH.headTop, 0).applyMatrix4(pm)
    const w = wireOver(head)
    const gap = w.y - head.y
    if (gap < minGap) minGap = gap
    if (gap > maxGap) maxGap = gap
    // Lateral: the wire's offset from the head's centre, along the head.
    across.setFromMatrixColumn(pm, 0).normalize()
    const lateral = Math.abs(w.at.clone().sub(head).dot(across))
    maxLateral = Math.max(maxLateral, lateral)
    if (track.trenchDepthAt(t + PANTOGRAPH.z / len) >= 1) rigidSamples++
  }
  // The measured envelope, for the report.
  console.log(
    `pantograph: gap ${minGap.toFixed(4)}…${maxGap.toFixed(4)} (wire r ${WIRE_R}), lateral ≤ ${maxLateral.toFixed(3)}, ` +
      `stretch ${minStretch.toFixed(3)}…${maxStretch.toFixed(3)}, rigid-conductor samples ${rigidSamples}`,
  )
  assert.ok(rigidSamples > 500, `the sweep must cross the rigid tunnel conductor (${rigidSamples} samples)`)
  assert.ok(minGap >= 0, `the head cuts the wire: min gap ${minGap.toFixed(4)}`)
  assert.ok(maxGap <= 0.18, `the head hangs under the wire: max gap ${maxGap.toFixed(4)}`)
  // Touching, not hovering: the head sits within a few cm of the wire's underside everywhere.
  assert.ok(maxGap - WIRE_R <= 0.03, `the head floats ${(maxGap - WIRE_R).toFixed(3)} under the wire's underside`)
  assert.ok(maxLateral <= PANTOGRAPH.stripHalfW, `the wire runs off the strips: ${maxLateral.toFixed(3)} > ${PANTOGRAPH.stripHalfW}`)
  // A real single arm works through a range; the stretch must stay a stretch, not a different machine.
  assert.ok(minStretch > 0.85 && maxStretch < 1.1, `stretch ${minStretch.toFixed(3)}…${maxStretch.toFixed(3)}`)
})

test('the roof kit fits the tunnel bore, the air-conditioning units are low, and none shares the pantograph bogie', () => {
  const roof = buildRoofHalf()
  const pos = roof.attributes.position
  const car = new THREE.Matrix4()
  const bogie = new THREE.Matrix4()
  const turn = new THREE.Matrix4().makeRotationY(Math.PI)
  const v = new THREE.Vector3()
  const local = new THREE.Vector3()
  const inv = new THREE.Matrix4()
  const trackP = new THREE.Vector3()
  const c = track.trenchCenterFraction
  let minHeadroom = Infinity
  let checked = 0
  for (let i = 0; i <= 400; i++) {
    const progress = c - 0.02 + (0.04 * i) / 400
    for (let k = 0; k < CAR_COUNT; k++) {
      const t = placeCar(track, progress, k, car)
      if (track.trenchDepthAt(t) < 1) continue
      inv.copy(car).invert()
      for (const b of [0, 1]) {
        bogie.copy(car).multiply(new THREE.Matrix4().makeTranslation(0, 0, (b === 0 ? -1 : 1) * BOGIE_Z))
        if (b === 0) bogie.multiply(turn)
        for (let j = 0; j < pos.count; j++) {
          v.fromBufferAttribute(pos, j).applyMatrix4(bogie)
          local.copy(v).applyMatrix4(inv)
          track.pointAt(t + local.z / len, trackP)
          minHeadroom = Math.min(minHeadroom, trackP.y + CLEAR_H - v.y)
          assert.ok(Math.abs(local.x) < WALL_X, 'roof kit outside the bore')
          checked++
        }
      }
    }
  }
  assert.ok(checked > 0)
  assert.ok(minHeadroom > 1, `roof kit within ${minHeadroom.toFixed(3)} of the tunnel ceiling`)
  // The pantograph's head is under the wire, which is under the ceiling.
  assert.ok(CONTACT_WIRE_Y < CLEAR_H)

  // Low 分散式 units, flat, with a lid.
  const ac = TRAIN_ROOF.ac
  assert.ok(ac.h + ac.lid <= ac.maxRise && ac.maxRise <= 0.35)
  // In the car's frame: no unit over a bogie, and none under the pantograph.
  const panto = buildPantograph()
  panto.computeBoundingBox()
  const ends = [panto.boundingBox!.min.z, panto.boundingBox!.max.z].map((z) => PANTOGRAPH.z + PANTOGRAPH.facing * z)
  const pz0 = Math.min(...ends)
  const pz1 = Math.max(...ends)
  // Over its bogie: the base frame's footprint lies within the bogie's.
  assert.ok(pz0 < PANTOGRAPH.z && pz1 > PANTOGRAPH.z)
  for (const fc of ac.fromCentre) {
    for (const s of [-1, 1]) {
      const z0 = s * fc - ac.len / 2 - ac.lidOver
      const z1 = s * fc + ac.len / 2 + ac.lidOver
      assert.ok(z1 < BOGIE_Z - 1.3 || z0 > BOGIE_Z + 1.3, 'an AC unit stands over the front bogie')
      assert.ok(z1 < -BOGIE_Z - 1.3 || z0 > -BOGIE_Z + 1.3, 'an AC unit stands over the rear bogie')
      assert.ok(z1 < pz0 || z0 > pz1, 'an AC unit stands under the pantograph')
    }
  }
})

test('the pantograph: one, on the middle car, over a bogie, ≤ 120 triangles; the whole kit ≤ +700', () => {
  assert.equal(PANTOGRAPH.car, 1)
  assert.equal(CAR_COUNT, 3)
  assert.equal(Math.abs(PANTOGRAPH.z), BOGIE_Z)
  const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3
  const perBogie = tri(buildBogie(true)) - tri(buildBogie(false))
  for (const showa of [true, false]) {
    const arms = tri(buildPantograph(showa))
    assert.ok(arms <= 120, `${arms} triangles`)
    const extra = CAR_COUNT * 2 * perBogie + arms
    assert.ok(extra <= 700, `the roof kit adds ${extra} triangles`)
  }
})

test('the Showa diamond has two knees, an open centre and exactly the legacy contact head', () => {
  const mesh = (showa: boolean) => new TrainConsist(new THREE.Scene(), track, true, true, showa).pantograph!
  const diamond = mesh(true), single = mesh(false)
  const armAt = (p: THREE.InstancedMesh, z: number) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(-1, PANTOGRAPH.knee[0], z), new THREE.Vector3(1, 0, 0))
    return ray.intersectObject(new THREE.Mesh(p.geometry, p.material)).length > 0
  }
  for (const p of [single, diamond]) {
    assert.equal(p.count, 1)
    assert.equal(armAt(p, 0), false)
    assert.equal(armAt(p, PANTOGRAPH.knee[1] - .03), true)
    assert.equal(armAt(p, -PANTOGRAPH.knee[1] + .03), p === diamond)
  }
  // The head frame, two shoes and two horns are the same five solids.
  const head = (g: THREE.BufferGeometry) => {
    const expanded = g.index ? g.toNonIndexed() : g
    return expanded.attributes.position.array.slice(-5 * 12 * 3 * 3)
  }
  assert.deepEqual(head(diamond.geometry), head(single.geometry))
})

test('the grey sheet covers the green slab and stops short of the nose', () => {
  // Every facet of the sheet's shoulder (vertices AND chord midpoints) stays
  // outside the slab's own corner radius, so no green pokes through.
  const prof = roofSkinProfile()
  // One arch, left eave → crown → right eave: x never runs backwards (a
  // profile that crossed under the crown once drew the sheet INSIDE the slab).
  for (let i = 1; i < prof.length; i++) assert.ok(prof[i].x >= prof[i - 1].x, `profile runs backwards at ${i}`)
  assert.ok(prof[0].x < 0 && prof[prof.length - 1].x > 0)
  // Outward normals: the crown's points up.
  const crown = prof.findIndex((p) => p.y === Math.max(...prof.map((q) => q.y)))
  assert.ok(prof[crown].ny > 0.99)
  const slabHalfW = ROOF_SLAB.halfW
  const slabR = ROOF_SLAB.radius
  const cx = slabHalfW - slabR
  const cy = ROOF_TOP_Y - TRAIN_ROOF.skin - slabR
  for (let i = 0; i < prof.length - 1; i++) {
    for (const f of [0, 0.5]) {
      const x = Math.abs(prof[i].x + (prof[i + 1].x - prof[i].x) * f)
      const y = prof[i].y + (prof[i + 1].y - prof[i].y) * f
      if (x < cx || y < cy) continue // crown or lip: plain offsets, checked below
      assert.ok(Math.hypot(x - cx, y - cy) > slabR + 0.005, `shoulder facet inside the slab at (${x.toFixed(3)}, ${y.toFixed(3)})`)
    }
  }
  assert.ok(Math.max(...prof.map((p) => p.y)) > ROOF_TOP_Y - 1e-9)
  assert.ok(Math.min(...prof.map((p) => p.y)) > ROOF_Y, 'the sheet must start above the side walls')
  // Car-local end of the sheet: past the slab's end, short of the car end (where the nose's face is).
  const end = BOGIE_Z + ROOF_HALF_SPAN.z1
  assert.ok(end > CAR_LEN / 2 - 0.03 - 1e-9 && end < CAR_LEN / 2, `sheet ends at ${end}`)
  // The two halves lap in the middle.
  assert.ok(BOGIE_Z + ROOF_HALF_SPAN.z0 < 0)
})

test('with ?trainroof=off the car and bogie geometry are the release candidate\'s, byte for byte', () => {
  // FNV-1a over the exact float32 bits of every attribute and the index —
  // position, normal, uv, index: no rounding. The numbers were taken from
  // acc8b64's own buildCarShell() and buildBogie(), loaded side by side with
  // these (git show), and they agree to the bit.
  const fp = (g: THREE.BufferGeometry) => {
    const out: Record<string, [number, number]> = {}
    const arrays: [string, ArrayLike<number>][] = Object.entries(g.attributes).map(([k, a]) => [k, a.array as ArrayLike<number>])
    if (g.index) arrays.push(['index', g.index.array as ArrayLike<number>])
    for (const [k, a] of arrays) {
      const bits = new Uint32Array(Float32Array.from(a).buffer)
      let h = 2166136261
      for (let i = 0; i < bits.length; i++) h = Math.imul(h ^ bits[i], 16777619) >>> 0
      out[k] = [a.length, h]
    }
    return out
  }
  assert.deepEqual(fp(buildCarShell()), {
    position: [4104, 3105966393],
    normal: [4104, 2978204469],
    uv: [2736, 1621997317],
  })
  assert.deepEqual(fp(buildBogie(false)), {
    position: [984, 3720526337],
    normal: [984, 4067036709],
    uv: [656, 3501742341],
    index: [612, 1421748373],
  })
})

// The train itself, built the way Game builds it. Its body texture is a
// canvas: node has none, so a canvas that accepts every call and draws nothing.
{
  const ctx = new Proxy({}, {
    get: (_, key) => key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {},
    set: () => true,
  })
  const g = globalThis as unknown as { document?: unknown }
  g.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
}

/** Private fields a test may look at, by name. */
const peek = (c: TrainConsist) => c as unknown as { bogies: THREE.InstancedMesh; shells: THREE.InstancedMesh; noses: THREE.InstancedMesh; group: THREE.Group }
const rearBogieTurn = (c: TrainConsist): number => {
  // Bogie instance 0 is car 0's rear bogie: compare its basis with car 0's.
  const m = new THREE.Matrix4()
  peek(c).bogies.getMatrixAt(0, m)
  const bx = new THREE.Vector3().setFromMatrixColumn(m, 0)
  const cx = new THREE.Vector3().setFromMatrixColumn(c.carMatrix(0), 0)
  return bx.angleTo(cx)
}

test('the train with ?trainroof=off is the release candidate\'s: no pantograph, under-gear colour, bogies not turned, no new receivers', () => {
  const off = new TrainConsist(new THREE.Scene(), track, false)
  off.setVisible(true)
  off.update(0.3, 0, 'left', 0)
  assert.equal(off.pantograph, null)
  const mat = peek(off).bogies.material as THREE.MeshStandardMaterial
  assert.equal(mat.color.getHex(), 0x2b2f36)
  assert.equal(mat.roughness, 0.75)
  assert.equal(mat.metalness, 0.3)
  assert.ok(rearBogieTurn(off) < 1e-6, 'the rear bogie is turned with the fuse off')
  assert.equal(peek(off).bogies.receiveShadow, false)
  // No pantograph. The legacy body still has nine batches, while
  // the JL adds just the single reflection batch across all three cars.
  const legacy = new TrainConsist(new THREE.Scene(), track, false, false, false)
  assert.equal(peek(legacy).group.children.length, 9)
  assert.equal(peek(off).group.children.length, 10)
  // Shadow casters unchanged either way (Marco): shells and noses only.
  assert.deepEqual(peek(off).group.children.filter((o) => o.castShadow).length, 2)
})

test('the train with the roof kit: one tagged pantograph, culled with its sphere, receiving shadow, never casting', () => {
  const on = new TrainConsist(new THREE.Scene(), track, true)
  on.setVisible(true)
  on.update(0.3, 0, 'left', 0)
  assert.equal(PANTOGRAPH_ENTERS, true)
  const p = on.pantograph
  assert.ok(p)
  assert.equal(p.count, 1)
  assert.equal(p.userData.semanticGroup, 'train-pantograph')
  assert.equal(p.castShadow, false)
  assert.equal(p.receiveShadow, true)
  assert.equal(peek(on).bogies.receiveShadow, true)
  assert.deepEqual(peek(on).group.children.filter((o) => o.castShadow).length, 2)
  // Same material type and parameters as the bogies' (so the same program); only the colour differs.
  const pm = p.material as THREE.MeshStandardMaterial
  const bm = peek(on).bogies.material as THREE.MeshStandardMaterial
  assert.equal(pm.type, bm.type)
  assert.equal(pm.roughness, bm.roughness)
  assert.equal(pm.metalness, bm.metalness)
  assert.equal(pm.map, null)
  assert.equal(pm.vertexColors, bm.vertexColors)
  assert.ok(Math.abs(rearBogieTurn(on) - Math.PI) < 1e-6, 'the rear bogie must turn to carry the rear half-roof')
  // Culled, and the sphere it is culled by contains the head where update() put it.
  assert.equal(p.frustumCulled, true)
  assert.ok(p.boundingSphere)
  const m = new THREE.Matrix4()
  p.getMatrixAt(0, m)
  const head = new THREE.Vector3(0, PANTOGRAPH.headTop, 0).applyMatrix4(m)
  assert.ok(p.boundingSphere.containsPoint(head), 'the culling sphere misses the head')
  // …and follows it: move the train and the sphere moves.
  const before = p.boundingSphere.center.clone()
  on.update(0.6, 0, 'left', 0)
  assert.ok(p.boundingSphere.center.distanceTo(before) > 100, 'the culling sphere did not follow the pantograph')
  // The pantograph can stay out (the acta's «no entra») and the roof stays in.
  const noPanto = new TrainConsist(new THREE.Scene(), track, true, false)
  noPanto.setVisible(true)
  noPanto.update(0.3, 0, 'left', 0)
  assert.equal(noPanto.pantograph, null)
  const legacy = new TrainConsist(new THREE.Scene(), track, true, false, false)
  assert.equal(peek(legacy).group.children.length, 9)
  assert.equal(peek(noPanto).group.children.length, 10)
  assert.equal(peek(on).group.children.length, 11)
  assert.equal((peek(noPanto).bogies.material as THREE.MeshStandardMaterial).color.getHex(), bm.color.getHex())
  assert.ok(Math.abs(rearBogieTurn(noPanto) - Math.PI) < 1e-6)
})
