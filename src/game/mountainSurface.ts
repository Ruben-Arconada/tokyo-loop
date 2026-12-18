import * as THREE from 'three'
import { BASE_GROUND_Y } from './Track.ts'

/** In the original route two cross-sections are joined by a pair of triangles.
 * Keep their plan, UVs and taper. Project the asphalt only when the terrain
 * has been built, since neither the hill formula nor the source noise describes
 * the faces that the renderer actually draws between samples. */
export function mountainAsphalt(pts: readonly THREE.Vector3[]) {
  const SAMPLES = pts.length - 1
  const HALF_W = 2.8
  const roadPositions: number[] = []
  const roadUvs: number[] = []
  const roadIndices: number[] = []
  let dist = 0
  for (let i = 0; i <= SAMPLES; i++) {
    const prev = pts[Math.max(0, i - 1)]
    const next = pts[Math.min(SAMPLES, i + 1)]
    const dir = new THREE.Vector3().subVectors(next, prev)
    dir.y = 0
    dir.normalize()
    const side = new THREE.Vector3(-dir.z, 0, dir.x)
    if (i > 0) dist += pts[i].distanceTo(pts[i - 1])
    const c = pts[i]
    // Taper the first few metres from nothing: a full-width square cut edge
    // simply popped into existence beside the tracks.
    const hw = HALF_W * Math.min(1, i / 10)
    roadPositions.push(
      c.x + side.x * hw, c.y, c.z + side.z * hw,
      c.x - side.x * hw, c.y, c.z - side.z * hw,
    )
    const v = dist / 11 // one dash cycle every ~11 units
    roadUvs.push(0, v, 1, v)
    if (i < SAMPLES) {
      // Vertex 0 of each pair is the RIGHT edge (opposite of the embankment
      // ribbon), so the winding flips too — the other order faced the road
      // at the dirt and backface culling erased it from above.
      const a = i * 2, b = i * 2 + 1, c2 = (i + 1) * 2, d = (i + 1) * 2 + 1
      roadIndices.push(a, c2, b, b, c2, d)
    }
  }
  const roadGeo = new THREE.BufferGeometry()
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3))
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2))
  roadGeo.setIndex(roadIndices)
  roadGeo.computeVertexNormals()
  return roadGeo
}

type Vertex = { x: number; z: number; u: number; v: number }
type Face = { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; normal: THREE.Vector3; bounds: THREE.Box3 }
const LIFT = 0.1

/** Restrict this one-off overlay to the road's XZ rectangle before doing
 * polygon work. The coarse plain is in local XY, the bank in world XZ. */
function faces(geo: THREE.BufferGeometry, region: THREE.Box3, plain: boolean) {
  const pos = geo.getAttribute('position')
  const ids = geo.index!
  const faces: Face[] = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const bounds = new THREE.Box3()
  function read(v: THREE.Vector3, i: number) {
    v.fromBufferAttribute(pos, ids.getX(i))
    if (plain) v.set(v.x, BASE_GROUND_Y + v.z, -v.y)
  }
  for (let i = 0; i < ids.count; i += 3) {
    read(a, i)
    read(b, i + 1)
    read(c, i + 2)
    bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c)
    if (!region.intersectsBox(bounds) || (!plain && bounds.max.y <= BASE_GROUND_Y)) continue
    const normal = THREE.Triangle.getNormal(a, b, c, new THREE.Vector3())
    if (normal.y > 0) faces.push({ a: a.clone(), b: b.clone(), c: c.clone(), normal, bounds: bounds.clone() })
  }
  return faces
}

function height(f: Face, v: Vertex) {
  return f.a.y - ((v.x - f.a.x) * f.normal.x + (v.z - f.a.z) * f.normal.z) / f.normal.y
}

/** Sutherland–Hodgman in XZ. Carry the original UV through each cut so even
 * the centre dashes continue uninterrupted across a change of slope. */
function cut(poly: Vertex[], distance: (v: Vertex) => number, rest: Vertex[][]) {
  const inside: Vertex[] = [], outside: Vertex[] = []
  let a = poly[poly.length - 1]
  let da = distance(a)
  for (const b of poly) {
    const db = distance(b)
    if ((da < 0) !== (db < 0)) {
      const t = da / (da - db)
      const mid = {
        x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t,
        u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t,
      }
      inside.push(mid)
      outside.push(mid)
    }
    ;(db >= 0 ? inside : outside).push(b)
    a = b
    da = db
  }
  if (outside.length >= 3) rest.push(outside)
  return inside
}

/** The levelled plain is exactly at BASE_GROUND_Y everywhere under the
 * railway ribbon. Take the exposed part of its bank first. Paint only the
 * remaining area on the plain. Each point has a single asphalt surface. */
export function fitMountainRoad(road: THREE.BufferGeometry, plain: THREE.BufferGeometry, bank: THREE.BufferGeometry) {
  road.computeBoundingBox()
  const region = road.boundingBox!.clone()
  region.min.y = -Infinity
  region.max.y = Infinity
  const emb = faces(bank, region, false), ground = faces(plain, region, true)
  const pos = road.getAttribute('position'), uv = road.getAttribute('uv'), index = road.index!
  const xz = (k: number) => ({ x: pos.getX(k), z: pos.getZ(k), u: uv.getX(k), v: uv.getY(k) })
  const positions: number[] = [], coords: number[] = [], indices: number[] = []
  const bounds = new THREE.Box3()
  bounds.min.y = -Infinity
  bounds.max.y = Infinity
  for (let i = 0; i < index.count; i += 3) {
    const a = xz(index.getX(i)), b = xz(index.getX(i + 1)), c = xz(index.getX(i + 2))
    bounds.min.x = Math.min(a.x, b.x, c.x)
    bounds.min.z = Math.min(a.z, b.z, c.z)
    bounds.max.x = Math.max(a.x, b.x, c.x)
    bounds.max.z = Math.max(a.z, b.z, c.z)
    let pieces = [[a, b, c]]
    for (const layer of [emb, ground]) {
      for (const face of layer) {
        if (!pieces.length) break
        if (!face.bounds.intersectsBox(bounds)) continue
        const rest: Vertex[][] = []
        const corners = [face.a, face.b, face.c]
        for (let poly of pieces) {
          for (let e = 0; e < 3 && poly.length >= 3; e++) {
            const m = corners[e], n = corners[(e + 1) % 3]
            poly = cut(poly, v => (v.x - m.x) * (n.z - m.z) - (v.z - m.z) * (n.x - m.x), rest)
          }
          if (poly.length >= 3 && layer === emb) poly = cut(poly, v => height(face, v) - BASE_GROUND_Y, rest)
          if (poly.length < 3) continue
          const start = positions.length / 3
          for (const v of poly) {
            positions.push(Math.fround(v.x), height(face, v) + LIFT, Math.fround(v.z))
            coords.push(v.u, v.v)
          }
          for (let j = 2; j < poly.length; j++) {
            // Omit zero-area intersections at grid corners after Float32 rounding.
            const p = start * 3, q = (start + j - 1) * 3, r = q + 3
            if ((positions[q + 2] - positions[p + 2]) * (positions[r] - positions[p]) >
                (positions[q] - positions[p]) * (positions[r + 2] - positions[p + 2])) {
              indices.push(start, start + j - 1, start + j)
            }
          }
        }
        pieces = rest
      }
    }
  }
  const fitted = new THREE.BufferGeometry()
  fitted.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  fitted.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2))
  fitted.setIndex(indices)
  fitted.computeVertexNormals()
  return fitted
}

// The four traffic models don't share a wheelbase. Read their contacts from
// the packed mesh once: local +Z is the nose, +X the driver's left and y=0
// is the bottom edge of each tread. The painted chassis shadow is at +0.012.
function footprint(cars: THREE.BufferGeometry, slot: number) {
  const pos = cars.getAttribute('position'), joint = cars.getAttribute('joint')
  let inner = Infinity, outer = 0, axle = 0
  for (let i = 0; i < pos.count; i++) {
    if (joint.getX(i) !== slot + 1 || Math.abs(pos.getY(i)) > 1e-5) continue
    const x = Math.abs(pos.getX(i))
    inner = Math.min(inner, x)
    outer = Math.max(outer, x)
    axle = Math.max(axle, Math.abs(pos.getZ(i)))
  }
  if (!axle || !outer) throw new Error('Falta el apoyo de los neumáticos en el vehículo ' + slot)
  return { half: (inner + outer) * .5, axle, inner, outer }
}

// Tread and hub polygons in makeCar use the two faces read from the contact
// edge and the concentric hub rings (up to 0.009 proud). Keep the wheel
// arches on the rigid body. Both vertices of a tread move by the same amount.
function tagWheels(cars: THREE.BufferGeometry, wheels: ReturnType<typeof footprint>[]) {
  const pos = cars.getAttribute('position'), joint = cars.getAttribute('joint')
  const diagonal = new Int8Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const { inner, outer, axle } = wheels[joint.getX(i) - 1]
    const x = Math.abs(pos.getX(i)), z = Math.abs(pos.getZ(i))
    if (pos.getY(i) > .63 || Math.abs(z - axle) > .32) continue
    if (Math.abs(x - inner) < 1e-5 || (x >= outer - 1e-5 && x <= outer + .01)) {
      diagonal[i] = Math.sign(pos.getX(i) * pos.getZ(i))
    }
  }
  cars.setAttribute('wheelDiagonal', new THREE.BufferAttribute(diagonal, 1))
}

const STEPS = 4
function orient(f: THREE.Vector3, l: THREE.Vector3, up: THREE.Vector3, pitch: number, roll: number) {
  // pitch, roll are the vertical components of the two unit axes.
  const c = Math.sqrt(1 - pitch * pitch)
  const sin = THREE.MathUtils.clamp(roll / c, -1, 1)
  const cos = Math.sqrt(1 - sin * sin)
  const horizontal = Math.hypot(f.x, f.z)
  const x = f.x / horizontal, z = f.z / horizontal
  f.set(x * c, pitch, z * c)
  l.set(z * cos - x * pitch * sin, c * sin, -x * cos - z * pitch * sin)
  up.crossVectors(f, l)
}

/** Fit one rigid plane through the four tread centres in each car's own
 * direction, including the longitudinal slope of that lane. Reproject the
 * contacts after pitching and rolling because their XZ positions also move.
 * Keep just four floats per pose. No intersection tests while driving. */
export function mountainLanes(road: THREE.Mesh, path: THREE.Vector3[], headings: THREE.Vector3[], lane: number, cars: THREE.BufferGeometry) {
  const tris = faces(road.geometry, new THREE.Box3().setFromObject(road), false)
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  const hit = new THREE.Vector3(), f = new THREE.Vector3(), l = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3()
  const region = new THREE.Box3()
  const wheels = Array.from({ length: 4 }, (_, k) => footprint(cars, k))
  tagWheels(cars, wheels)
  const out = wheels.map(() => new Float32Array(((path.length - 1) * STEPS + 1) * 4))
  let local: Face[] = []
  function contact(x: number, z: number) {
    ray.origin.set(p.x + x * l.x + z * f.x, 500, p.z + x * l.z + z * f.z)
    for (const tri of local) if (ray.intersectTriangle(tri.a, tri.b, tri.c, true, hit)) return hit.y
    return p.y // Fallback for off-road samples at the ends.
  }
  for (let j = 0; j < path.length - 1; j++) {
    region.makeEmpty().expandByPoint(path[j]).expandByPoint(path[j + 1]).expandByScalar(lane + 2.5)
    local = tris.filter(t => t.bounds.intersectsBox(region))
    const last = j === path.length - 2 ? STEPS : STEPS - 1
    for (let s = 0; s <= last; s++) {
      const t = s / STEPS, at = (j * STEPS + s) * 4
      for (let k = 0; k < wheels.length; k++) {
        const { half, axle } = wheels[k]
        f.lerpVectors(headings[j], headings[j + 1], t).normalize().multiplyScalar(k < 2 ? 1 : -1)
        l.set(f.z, 0, -f.x).normalize()
        p.lerpVectors(path[j], path[j + 1], t).addScaledVector(l, lane)
        for (let iter = 0; iter < 3; iter++) {
          const fl = contact(half, axle), fr = contact(-half, axle)
          const bl = contact(half, -axle), br = contact(-half, -axle)
          const pitch = THREE.MathUtils.clamp((fl + fr - bl - br) / (4 * axle), -.99, .99)
          const roll = (fl + bl - fr - br) / (4 * half)
          orient(f, l, up, pitch, roll)
          out[k][at] = (fl + fr + bl + br) * .25
          out[k][at + 1] = pitch
          out[k][at + 2] = roll
          // The residual of a four-contact plane fit has one degree of
          // freedom. Opposite wheels on the same diagonal travel together.
          out[k][at + 3] = (fl + br - fr - bl) * .25
        }
      }
    }
  }
  return out
}

export function applyMountainSeat(table: Float32Array, u: number, point: THREE.Vector3, forward: THREE.Vector3, left: THREE.Vector3, up: THREE.Vector3) {
  const a = u * STEPS, i = Math.min(Math.floor(a), table.length / 4 - 2), t = a - i, at = i * 4
  point.y = THREE.MathUtils.lerp(table[at], table[at + 4], t)
  const pitch = THREE.MathUtils.lerp(table[at + 1], table[at + 5], t)
  const roll = THREE.MathUtils.lerp(table[at + 2], table[at + 6], t)
  orient(forward, left, up, pitch, roll)
  return THREE.MathUtils.lerp(table[at + 3], table[at + 7], t)
}
