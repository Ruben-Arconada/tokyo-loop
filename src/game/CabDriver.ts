import * as THREE from 'three'
import { DriverGestures, type DriverInput, type LessonTarget } from './driverGestures.ts'
import { cabInstruments } from './cabView.ts'
import type { CabPushButton } from './CabPushButton.ts'
import { DriverArms } from './DriverArms.ts'

/** Handle measurements come from the rotating parts of the real desk. */
export interface Grip {
  pivot: THREE.Object3D
  spindle: number
  arm: number
}

// Each cross section runs through the centre of the cotton, with the two
// following radii measured across and through the hand respectively.
type Section = [x: number, y: number, z: number, width: number, height: number]
const cotton = 0xeeede6
const seam = 0xb7c4c6
const navy = 0x273c55
const wool = 0x16293e
const braid = 0xd8ad61
const SCALE = 0.84
// The pole of the extended finger. The rounded glove meets the button
// slightly to one side of it, on the soft pad facing the sloping panel.
const indexTip = new THREE.Vector3(-0.0895, 0.10, -0.224)
const leftTip = indexTip.clone().multiply(new THREE.Vector3(-SCALE, SCALE, SCALE))
const lessonWrist = {
  speed: new THREE.Euler(-.07, -.76, .13, 'YXZ'),
  compact: new THREE.Euler(.29, -.02, .14, 'YXZ'),
  left: new THREE.Euler(.75, -.25, .16, 'YXZ'),
  right: new THREE.Euler(.38, -.91, .18, 'YXZ'),
}
const pressAngle = new THREE.Euler(0.18, -0.59, 0.11, 'YXZ')
// Lift the forearm clear of the desk. Solve from the end of the index
// again instead of moving the plunger to accommodate the wrist.
const reachAngle = new THREE.Euler(-0.175, -0.59, 0.11, 'YXZ')

/** One opaque vertex-coloured mesh per hand, including cuff and sleeve.
 * Sections follow the skeleton in the direction from the wrist to the tips.
 * Knuckles curl around the knob, with an opposing thumb on its inner side. */
function legacyGlove(right: boolean, point: boolean) {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = []
  const side = right ? 1 : -1
  const forward = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3()
  const light = new THREE.Vector3(-0.4, 0.81, -0.43).normalize()
  const shade = new THREE.Color()

  function loft(rows: Section[], tints: number | number[], n = 8, thumb = false) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], a = rows[Math.max(i - 1, 0)], b = rows[Math.min(i + 1, rows.length - 1)]
      forward.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      // The thumb lies diagonally across the grip. A separate reference
      // direction keeps its cross sections from turning inside out.
      if (thumb) across.set(0, 0, 1)
      else across.set(1, 0, 0)
      up.crossVectors(across, forward).normalize()
      across.crossVectors(forward, up).normalize()
      shade.setHex(typeof tints === 'number' ? tints : tints[i])
      const offset = pos.length / 3
      for (let j = 0; j < n; ++j) {
        const angle = j * Math.PI * 2 / n
        const c = Math.cos(angle), s = Math.sin(angle)
        const x = c * row[3], y = s * row[4]
        pos.push(side * (row[0] + across.x * x + up.x * y), row[1] + across.y * x + up.y * y,
          row[2] + across.z * x + up.z * y)
        const nd = side * (c * across.x + s * up.x) * light.x +
          (c * across.y + s * up.y) * light.y + (c * across.z + s * up.z) * light.z
        // A little cool bounce beneath the fingers. Keep the seams and
        // thumb readable in ivory without blowing out the top of the fist.
        const k = 0.28 + 0.68 * Math.max(0, nd) + 0.065 * s
        rgb.push(shade.r * k, shade.g * k + 0.002, shade.b * k + (1 - k) * 0.019)
        if (i > 0) {
          const p = offset + j, q = offset + (j + 1) % n
          if (right) indices.push(p - n, p, q, p - n, q, q - n)
          else indices.push(p - n, q, p, p - n, q - n, q)
        }
      }
    }
  }

  // Wool sleeve, a narrow braid over the cuff and an ivory shirt showing.
  loft([
    [0.09,-0.32,1.22,0.167,0.157], [0.05,-0.04,0.58,0.138,0.118],
    [0.03,0.018,0.43,0.126,0.113], [0.022,0.042,0.388,0.113,0.102],
    [0.018,0.046,0.352,0.123,0.108], [0.014,0.053,0.316,0.115,0.101],
    [0.013,0.055,0.313,0.116,0.102], [0.011,0.057,0.297,0.115,0.101],
    [0.01,0.058,0.295,0.113,0.10], [0.008,0.06,0.259,0.111,0.096],
    [0.008,0.06,0.252,0.107,0.092], [0.007,0.061,0.251,0.082,0.076],
    [0.006,0.062,0.25,0.082,0.076], [0.004,0.063,0.218,0.078,0.071],
    [0.003,0.064,0.215,0.06,0.055],
  ], [wool,navy,navy,wool,navy,navy,braid,braid,navy,navy,wool,wool,seam,0xdbe4ec,0x82919c], 10)

  // Palm and rolled hem. The last rows taper into the finger roots.
  loft([
    [0,0.066,0.235,0.069,0.06], [0,0.067,0.204,0.073,0.061],
    [0,0.069,0.195,0.078,0.064], [0,0.07,0.187,0.073,0.06],
    [0,0.075,0.155,0.073,0.057], [0,0.078,0.107,0.093,0.061],
    [0,0.087,0.047,0.103,0.06], [0,0.084,-0.006,0.10,0.054],
    [-0.003,0.079,-0.036,0.093,0.045], [0,0.073,-0.052,0.065,0.026],
    [0,0.07,-0.058,0.001,0.001],
  ], [cotton,seam,cotton,seam,cotton,cotton,cotton,cotton,0xe1e4df,seam,seam], 10)
  // Three raised stitched tucks on the back of the glove.
  for (const k of [-1,0,1]) {
    const lift = k === 0 ? 0 : -0.004
    loft([
      [k*0.018,0.13+lift,0.147,0.001,0.001], [k*0.023,0.139+lift,0.11,0.0037,0.003],
      [k*0.031,0.147+lift,0.051,0.0036,0.003], [k*0.032,0.142+lift,0.021,0.001,0.001],
    ], 0xe1e5e3, 4)
  }

  for (let i=0;i<4;i++) {
    const x = (i - 1.5) * 0.047
    const radius = [0.026,0.027,0.025,0.021][i]
    const y = [0.094,0.097,0.089,0.075][i]
    const z = [-0.007,-0.013,-0.006,0.008][i]
    const spread = x * 1.06
    const extended = point && i === 0
    const rows: Section[] = [
      [x,y,0.042,radius*0.9,radius*1.1],
      [x,y+0.006,z,radius*1.07,radius*1.25],
    ]
    if (extended) {
      rows.push(
        [x-0.004,0.106,-0.074,0.026,0.028], [x-0.008,0.113,-0.098,0.026,0.027],
        [x-0.012,0.115,-0.123,0.023,0.024], [x-0.017,0.111,-0.173,0.022,0.023],
        [x-0.019,0.105,-0.201,0.021,0.022], [x-0.019,0.102,-0.217,0.015,0.016],
        [indexTip.x,indexTip.y,indexTip.z,0.001,0.001])
    } else {
      const dz = z + (point ? 0.02 : 0)
      rows.push(
        [spread,y-0.003,dz-0.049,radius,radius*1.10],
        [spread,y-0.018,dz-0.076,radius,radius*1.05],
        [spread,y-0.047,dz-0.088,radius*0.95,radius],
        [x,y-0.083,dz-0.083,radius*0.94,radius],
        [x*0.92,y-0.108,dz-0.056,radius*0.9,radius*0.94],
        [x*0.86,y-0.115,dz-0.038,radius*0.75,radius*0.8],
        [x*0.83,y-0.118,dz-0.026,0.001,0.001])
    }
    loft(rows, [seam,cotton,cotton,0xfaf8f1,0xe3e6e1,cotton,seam,seam,seam])
  }

  loft([
    [-0.04,0.066,0.128,0.036,0.044], [-0.074,0.05,0.088,0.045,0.043],
    [-0.096,0.03,0.052,0.04,0.039], [-0.104,0.022,0.02,0.034,0.034],
    [-0.099,0.023,-0.014,0.031,0.033], [-0.086,0.029,-0.042,0.029,0.03],
    [-0.073,0.032,-0.054,0.02,0.021], [-0.062,0.032,-0.062,0.001,0.001]
  ], cotton, 8, true)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb,3))
  geo.setIndex(indices)
  return geo
}

/**
 * A single skin from the jacket to all five fingertips. Loops face back
 * towards the wrist; adjacent fingers share the two edges of each web.
 * Local coordinates are for a right hand and mirrored once at the end.
 */
function tailoredGlove(right: boolean, extension: number, contactPad?: THREE.Vector3) {
  const pos: number[] = [], rgb: number[] = [], indices: number[] = []
  const ivory = 0xfffdf5
  const palmOffset = 0.021
  const shade = new THREE.Color()
  function vertex(x: number, y: number, z: number, tint = ivory, exposure = 1) {
    shade.setHex(tint).multiplyScalar(exposure)
    rgb.push(shade.r, shade.g, shade.b)
    return pos.push(x+palmOffset, y, z) / 3 - 1
  }
  function triangle(a: number, b: number, c: number) {
    if (a === b || b === c || a === c) return
    if (right) indices.push(a,b,c)
    else indices.push(a,c,b)
  }
  function join(a: number[], b: number[]) {
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length
      // The four quads incident to the missing vertex form the thumb aperture.
      if (a[j] < 0 || a[k] < 0 || b[j] < 0 || b[k] < 0) continue
      triangle(a[j], b[j], b[k])
      triangle(a[j], b[k], a[k])
    }
  }
  function cap(ring: number[], end: number) {
    for (let j = 0; j < ring.length; j++) triangle(ring[j], end, ring[(j+1) % ring.length])
  }
  // Wrist, shirt and braid share the sleeve's edge loops. A fixed slope
  // keeps even the narrow return on the braid clear of its neighbours.
  const sleeve: Section[] = [
    [0.18,-0.20,1.95,0.175,0.165], [0.05,0.03,0.66,0.138,0.118],
    [0.03,0.018,0.43,0.126,0.113], [0.025,0.036,0.406,0.121,0.107],
    [0.022,0.042,0.388,0.113,0.102], [0.018,0.046,0.352,0.123,0.108],
    [0.014,0.053,0.316,0.115,0.101], [0.013,0.055,0.313,0.116,0.102],
    [0.012,0.055,0.31,0.117,0.103], [0.011,0.057,0.301,0.116,0.102],
    [0.011,0.057,0.297,0.115,0.101], [0.01,0.058,0.295,0.113,0.10],
    [0.008,0.06,0.259,0.111,0.096], [0.008,0.06,0.252,0.107,0.092],
    [0.007,0.061,0.251,0.082,0.076], [0.006,0.062,0.248,0.082,0.076],
    [0.004,0.063,0.218,0.078,0.071], [0.003,0.064,0.215,0.069,0.06],
    [0,0.067,0.204,0.078,0.065], [0,0.069,0.198,0.083,0.068],
    [0,0.070,0.184,0.076,0.061],
  ]
  const uniform = [0x122135,0x293f5a,0x314866,0x1e3048,0x0d1d32,0x344964,
    0x14293e,0xb27c38,0xf1cc86,0xe0b363,0x976829,0x142539,
    0x304562,0x12243a,0x0d1828,0x8c9fae,0xf6f5ee,0x8c999d,0xc7d1cd,ivory,0xd9d9cc]
  let wrist: number[] = []
  for (let i = 0; i < sleeve.length; i++) {
    const [x,y,z,w,h] = sleeve[i]
    const ring: number[] = []
    for (let j = 0; j < 10; j++) {
      const c = Math.cos(j * Math.PI / 5), s = Math.sin(j * Math.PI / 5)
      const bias = i >= 2 && i <= 5 ? (i === 3 ? 0.009 : -0.005) * c : 0
      // A shallow diagonal gather where the cotton meets the shirt.
      const fold = i >= 18 ? 0.005*c + 0.0015*Math.sin(3*j*Math.PI/5) : 0
      ring.push(vertex(x+w*c, y+h*s, z+0.06*h*s+bias+fold, uniform[i], j === 5 ? 0.74 : 1))
    }
    join(wrist, ring)
    wrist = ring
  }

  // Ten vertices round the cuff become twenty round the palm. Each of
  // the three raised dorsal seams adds a vertex on either side of its
  // crest, then tapers out before the knuckles.
  const palm: Section[] = [
    [0,0.075,0.153,0.084,0.062], [0,0.081,0.108,0.099,0.065],
    [0,0.096,0.063,0.107,0.058], [0,0.103,0.024,0.106,0.050],
  ]
  const tops = [0,0.54,0.81,0.96,1,1.02,1,0.96,0.83,0.56,0]
  const rings: number[][] = []
  for (let i = 0; i < palm.length; i++) {
    const [,y,z,w,h] = palm[i]
    const ring: number[] = []
    for (let j = 0; j < 20; j++) {
      const p = j <= 10 ? j : 20-j
      const x = w * (p === 0 ? 1 : p === 10 ? -1 : (5-p)*0.239)
      const height = y + (j < 10 ? 1 : -1) * tops[p] * h - Math.max(0,x)*0.07
      if (j >= 4 && j <= 6) {
        const end = i === 0 || i === 3
        const reach = end ? 0.0013 : 0.0034
        ring.push(vertex(x+reach,height,z,0xd4d8d1))
        ring.push(vertex(x,height+(end ? 0.0004 : 0.0020),z,0xfffefa))
        ring.push(vertex(x-reach,height,z,0xe3e4da))
      } else {
        // Leave out the vertex in the middle of the thumb aperture.
        ring.push(i === 1 && j === 10 ? -1 : vertex(x,height,z,ivory,j > 10 ? 0.78 : 1))
      }
    }
    rings.push(ring)
  }
  // Repeat vertex IDs where the two loops differ, making a single
  // triangle instead of a quad. No coincident but disconnected faces.
  function tuckEnds(ring: number[]) {
    const result: number[] = []
    for (let j = 0; j < 20; j++) {
      const v = ring[ring.length === 10 ? Math.floor(j/2) : j]
      if (j >= 4 && j <= 6) result.push(v,v)
      result.push(v)
    }
    return result
  }
  join(tuckEnds(wrist), rings[0])
  for (let i = 0; i < 3; i++) join(rings[i],rings[i+1])

  // The thumb starts on the actual rim of the thenar pad and turns
  // forward beside the lever, clear of the index throughout its sweep.
  const [a,b,c] = rings
  let thumb = [b[15],a[15],a[16],a[17],b[17],c[17],c[16],c[15]]
  const opposition = THREE.MathUtils.smoothstep(extension,0.25,0.95)
  for (const [x,y,z,r,turn] of [
    [-0.113,0.066,0.094,0.039,0.16], [-0.129,0.042,0.071,0.033,0.86],
    [-0.126,0.028-0.001*opposition,0.039,0.033,1.54],
    [-0.108+0.009*opposition,0.024+0.002*opposition,0.013-0.008*opposition,0.031,1.94+0.22*opposition],
    [-0.100+0.022*opposition,0.018+0.019*opposition,-0.007-0.017*opposition,0.021,2.22+0.48*opposition],
  ]) {
    const next: number[] = []
    for (let j = 0; j < 8; j++) {
      const c = Math.cos(j*Math.PI/4), s = Math.sin(j*Math.PI/4)
      next.push(vertex(x-r*s*Math.sin(turn),y+r*c,z+r*s*Math.cos(turn),ivory,0.90+0.10*s))
    }
    join(thumb,next)
    thumb = next
  }
  cap(thumb,vertex(-0.087+0.022*opposition,0.015+0.026*opposition,-0.016-0.017*opposition,ivory,0.76))

  // One common row of metacarpals. Each pair of fingers meets along
  // a web of three vertices; beyond it they occupy disjoint widths.
  const cuts = [-0.096,-0.046,0.004,0.052,0.095]
  const height = [0.100,0.102,0.097,0.086]
  const rootZ = -0.010
  const knuckles = new Array<number>(20)
  const webs: number[] = []
  for (let i = 0; i <= 4; i++) {
    const y = (height[Math.max(0,i-1)] + height[Math.min(3,i)]) / 2
    const j = 9-2*i
    const edge = i === 0 || i === 4
    const z = edge ? rootZ : rootZ-0.007
    const edgeX = cuts[i] + (i === 0 ? 0.004 : i === 4 ? -0.004 : 0)
    knuckles[j] = vertex(edgeX,y+0.029,z,ivory,0.94)
    knuckles[20-j] = vertex(edgeX,y-0.023,z,ivory,0.66)
    webs.push(vertex(cuts[i],y,z,ivory,edge ? 0.98 : 0.63))
    if (i < 4) {
      const x = (cuts[i]+cuts[i+1])/2
      knuckles[j-1] = vertex(x,height[i]+0.041,rootZ)
      knuckles[21-j] = vertex(x,height[i]-0.040,rootZ,ivory,0.76)
    }
  }
  knuckles[0] = webs[4]
  knuckles[10] = webs[0]
  join(rings[3], tuckEnds(knuckles))

  // Walk the proximal, middle and distal phalanges by length. The
  // orientation of a ring bisects its two segments, so a bent joint has
  // the same thickness as a straight one.
  const lengths = [0.043,0.030,0.021,0.028,0.028,0.030,0.026,0.008]
  const angles = [0.25,0.78,1.16,1.44,1.64,1.85,2.26,2.50]
  const curled = [0.71,1.25,1.89,2.20,2.55,2.97,3.38,3.70]
  // Keep the socket lengths in the grip. During extension redistribute
  // the last three sections over the pad, like the end of an ellipsoid.
  const indexLengths = [0.043,0.037,0.040,0.039,0.033,0.012,0.008,0.003]
  const straight = [-0.101,-0.067,-0.015,0.048,0.091,0.102,0.106,0.108]
  const indexWidths = [1,0.978,0.928,0.875,0.84,0.716,0.421]
  const widths = [1,1,0.98,0.91,0.88,0.86,0.61]
  let padVertex = 0
  for (let i = 0; i < 4; i++) {
    const j = 8-2*i
    let ring = [webs[i+1],knuckles[j-1],knuckles[j],knuckles[j+1],
      webs[i],knuckles[19-j],knuckles[20-j],knuckles[21-j]]
    const x = (cuts[i]+cuts[i+1])/2
    const radius = (cuts[i+1]-cuts[i])/2 - 0.0016
    const length = [1,1.05,0.98,0.83][i]
    const bend = [1.08,1,1.06,1.16][i]
    const pose = i === 0 ? straight : curled
    const angleAt = (k: number) => THREE.MathUtils.lerp(angles[k]*bend, pose[k], extension)
    const reach = i === 0 ? extension : 0
    const spread = reach * (indexTip.x-palmOffset-x) / (rootZ-indexTip.z)
    const lateral = 1 / Math.sqrt(1 + spread*spread)
    let y = height[i], z = rootZ, along = 0
    for (let k = 0; k < lengths.length; k++) {
      const joint = angleAt(k)
      const step = THREE.MathUtils.lerp(lengths[k],indexLengths[k],reach)*length
      along += step
      y -= step*Math.sin(joint)
      z -= step*Math.cos(joint)
      const cx = x + spread*along
      if (k === 7) {
        if (reach === 1) cap(ring,vertex(indexTip.x-palmOffset,indexTip.y,indexTip.z,ivory,0.92))
        else cap(ring, vertex(cx,y,z,ivory,0.78 + 0.14*reach))
        break
      }
      const a = (joint+angleAt(k+1))*0.5
      const r = radius*THREE.MathUtils.lerp(widths[k],indexWidths[k],reach)
      const sa = Math.sin(a), ca = Math.cos(a)
      const next: number[] = []
      for (let m = 0; m < 8; m++) {
        const c = Math.cos(m*Math.PI/4), s = Math.sin(m*Math.PI/4)
        const gap = c > 0 ? i < 3 : i > 0
        const occlusion = gap ? 0.29*c**4*(i === 0 || (i === 1 && c < 0) ? 1-extension : 1) : 0
        const contact = 1 - 0.22*Math.max(0,-s)*bend
        // Round the knuckle and the outside of each padded finger.
        // On the inside preserve the contact line on the handle.
        const outer = (i === 0 && c < 0) || (i === 3 && c > 0)
        const across = c*r*lateral * (outer ? 1.16 - 0.10*reach : 1.025)
        const fullness = 1.0 + (s > 0 ? 0.28 : 0.13*extension) * (1-0.34*k/7)
        const pad = s*r*fullness
        // The pad leans out with the index. Keep its cross-section normal
        // to that direction instead of shearing it at the last joint.
        next.push(vertex(cx+across,y+pad*ca+across*spread*sa,z-pad*sa+across*spread*ca,
          ivory,(1-occlusion)*contact))
      }
      // The first point on the last ring is the button-facing pad.
      if (i === 0 && k === 6) padVertex = next[0]
      join(ring,next)
      ring = next
    }
  }

  if (!right) for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i]
  contactPad?.fromArray(pos, padVertex*3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geometry.setIndex(indices)
  // Smooth the lighting across the same shared vertices as the cotton.
  // Bake once per pose. No normal buffer or lit material reaches the GPU.
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal')
  const light = new THREE.Vector3(-0.4,0.81,-0.43).normalize()
  for (let i = 0; i < normal.count; i++) {
    const dot = normal.getX(i)*light.x + normal.getY(i)*light.y + normal.getZ(i)*light.z
    const cloth = i >= 150
    const diffuse = cloth
      ? 0.205 + 0.795 * THREE.MathUtils.clamp((dot+0.31)/1.36,0,1)
      : 0.16 + 0.84 * THREE.MathUtils.clamp((dot+0.22)/1.22,0,1)
    rgb[i*3] *= diffuse
    rgb[i*3+1] = rgb[i*3+1]*diffuse + (1-diffuse)*(cloth ? 0.035 : 0.003)
    rgb[i*3+2] = rgb[i*3+2]*diffuse + (1-diffuse)*(cloth ? 0.092 : 0.013)
  }
  geometry.deleteAttribute('normal')
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
  return geometry
}

/** Only the fingers change shape. Store and upload their span, including
 * the baked highlights which rotate with the uncurled finger joints. */
class GloveFlex {
  private readonly changes: {
    attr: THREE.BufferAttribute
    offset: number
    poses: Float32Array[]
  }[] = []
  private curl = -0.5

  constructor(mesh: THREE.Mesh, right: boolean, crafted: boolean, articulated: boolean, contactPad?: THREE.Vector3) {
    const closed = mesh.geometry
    // Sample the joint arc. A single straight blend from closed to open
    // folds the fingertip back through the middle joint halfway through.
    const poses = [closed]
    if (crafted) {
      for (const t of [0.25, 0.5, 0.75]) poses.push(tailoredGlove(right, t))
      poses.push(tailoredGlove(right, 1, contactPad))
    } else poses.push(legacyGlove(right, true))
    // Both glove styles use ten vertices per sleeve section. The tailored
    // cuff starts one fold later. Preserve its baked edge colours when we
    // hand the rest of the sleeve over to the articulated arms.
    if (articulated) {
      const skip = (crafted ? 5 : 4) * 10
      for (const pose of poses) {
        for (const name of ['position','color']) {
          const a = pose.getAttribute(name).array
          pose.setAttribute(name,new THREE.BufferAttribute(a.subarray(skip*3),3))
        }
      }
      const index = closed.index!.array.slice(skip*6)
      for (let i = 0; i < index.length; i++) index[i] -= skip
      closed.setIndex(new THREE.BufferAttribute(index,1))
    }
    closed.computeBoundingSphere()
    for (const pose of poses.slice(1)) {
      pose.computeBoundingSphere()
      closed.boundingSphere!.union(pose.boundingSphere!)
    }
    for (const name of ['position', 'color']) {
      const attr = closed.getAttribute(name) as THREE.BufferAttribute
      attr.setUsage(THREE.DynamicDrawUsage)
      const a = attr.array
      const arrays = poses.map(p => p.getAttribute(name).array)
      let first = 0, end = a.length
      while (first < end && arrays.every(b => a[first] === b[first])) first++
      while (end > first && arrays.every(b => a[end-1] === b[end-1])) end--
      if (first < end) this.changes.push({
        attr, offset: first,
        poses: arrays.map(b => new Float32Array(b.subarray(first,end))),
      })
    }
    this.curl = 0
    for (const pose of poses.slice(1)) pose.dispose()
  }

  set(curl: number): void {
    if (this.curl === curl) return
    this.curl = curl
    for (const { attr, offset, poses } of this.changes) {
      const t = curl * (poses.length - 1)
      const i0 = Math.min(Math.floor(t), poses.length-2)
      const rest = poses[i0], open = poses[i0+1]
      for (let i = 0; i < rest.length; i++) attr.array[offset + i] = rest[i] + (t-i0) * (open[i] - rest[i])
      attr.clearUpdateRanges()
      attr.addUpdateRange(offset, rest.length)
      attr.needsUpdate = true
    }
  }
}

/** The hand sockets follow the damped handles in eye space, including
 * during free look. A seated driver adds one shared draw for both arms. */
export class CabDriver {
  readonly gestures = new DriverGestures()
  /** Current departure/approach check. Read by the head after posing the gloves. */
  checkLift = 0
  readonly group = new THREE.Group()
  readonly material = new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false, fog:false })
  readonly left: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly right: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly arms?: DriverArms
  private readonly leftFlex: GloveFlex
  private readonly rightFlex: GloveFlex
  private readonly point = new THREE.Vector3()
  private readonly wrist: THREE.Euler
  private readonly fingertip: THREE.Vector3

  constructor(renderOrder: number, crafted = true, articulated = false) {
    this.wrist = crafted || articulated ? reachAngle : pressAngle
    this.fingertip = crafted ? new THREE.Vector3() : leftTip.clone().applyEuler(this.wrist)
    this.left = new THREE.Mesh(crafted ? tailoredGlove(false, 0) : legacyGlove(false, false), this.material)
    this.right = new THREE.Mesh(crafted ? tailoredGlove(true, 0) : legacyGlove(true, false), this.material)
    this.leftFlex = new GloveFlex(this.left, false, crafted, articulated, this.fingertip)
    this.rightFlex = new GloveFlex(this.right, true, crafted, articulated)
    if (crafted) {
      this.fingertip.multiplyScalar(SCALE).applyEuler(this.wrist)
      // Pin the cotton to the closed glove. Never stream cloth coordinates
      // when a finger moves. The sleeve uses the same unlit material.
      for (const hand of [this.left,this.right]) {
        const rest = hand.geometry.getAttribute('position').clone()
        hand.geometry.setAttribute('clothPos',rest.setUsage(THREE.StaticDrawUsage))
      }
      this.material.customProgramCacheKey = () => 'cab-driver-cotton'
      this.material.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute vec3 clothPos; varying vec4 vFabric;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vec2 plane = clothPos.xz + clothPos.y*vec2(.37,-.43);
          float seam = clothPos.z + .38*clothPos.x + .005*sin(45.*clothPos.x + 19.*clothPos.z);
          vFabric = vec4(plane*vec2(270.,290.), seam, clothPos.z);
        `)
        shader.fragmentShader = 'varying vec4 vFabric;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          // Evaluate derivatives before the sleeve branch. Fade the weave
          // as either thread pitch falls below two pixels.
          vec2 pitch = fwidth(vFabric.xy);
          if (vFabric.w < .25) {
            float lod = 1.-smoothstep(.25,.55,max(pitch.x,pitch.y));
            vec2 yarn = abs(2.*fract(vFabric.xy+vec2(0.,-.25))-1.);
            vec2 weave = 2.*smoothstep(0.,1.,yarn)-1.;
            float gather = smoothstep(.03,.12,vFabric.w)*(1.-smoothstep(.166,.20,vFabric.w));
            vec2 fold = abs(2.*fract(vFabric.z*vec2(25.3,44.9)+vec2(0.,.16))-1.);
            float cotton = dot(2.*smoothstep(0.,1.,fold)-1.,vec2(.027,.019));
            float glove = 1.-smoothstep(.21,.25,vFabric.w);
            diffuseColor.rgb *= 1. + glove*(.062*weave.x*weave.y*lod + cotton*gather);
          }
        `)
      }
    }
    this.group.userData.dynamic = true
    this.group.name = 'Driver'
    this.left.renderOrder = this.right.renderOrder = renderOrder
    this.left.scale.setScalar(SCALE)
    this.right.scale.setScalar(SCALE)
    this.group.add(this.left, this.right)
    if (articulated) {
      this.arms = new DriverArms(this.left, this.right)
      this.group.add(this.arms.mesh)
    }
  }

  private atGrip(mesh: THREE.Mesh, grip: Grip) {
    mesh.position.set(0,grip.spindle,-grip.arm).applyQuaternion(grip.pivot.quaternion).add(grip.pivot.position)
  }

  /** Mirror the same cotton pad and wrist about the centreline. The cap
   * moves with the finger throughout the stroke, including release. */
  private reachButton(hand: THREE.Mesh, button: CabPushButton, reach: number) {
    const side = hand === this.left ? 1 : -1
    const r = hand.rotation
    r.set(
      THREE.MathUtils.lerp(r.x, this.wrist.x, reach),
      THREE.MathUtils.lerp(r.y, side * this.wrist.y, reach),
      THREE.MathUtils.lerp(r.z, side * this.wrist.z, reach), 'YXZ',
    )
    this.point.copy(this.fingertip)
    this.point.x *= side
    this.point.subVectors(button.contact, this.point)
    hand.position.lerp(this.point, reach)
    const clear = Math.sin(Math.PI * reach)
    hand.position.y += clear * .14
    hand.position.z += clear * .075
  }

  private showLesson(target: LessonTarget, lift: number, portrait: boolean): number {
    const dial = target === 'speed'
    const wrist = lessonWrist[dial && portrait ? 'compact' : target]
    // Solve the wrist from the tip. Follow the actual bezel at nine
    // o'clock, or six in portrait where the left margin is too narrow.
    const goal = this.point.copy(leftTip).applyEuler(wrist).negate()
    if (dial) {
      const box = cabInstruments()?.speedometer
      if (!box) return 0
      const depth = portrait ? 1.27 : 1.42
      goal.x += THREE.MathUtils.lerp(box.x0, box.x1, portrait ? .52 : .04) * depth
      goal.y += THREE.MathUtils.lerp(box.y0, box.y1, portrait ? .025 : .4) * depth
      goal.z -= depth
    } else {
      // Indicate the side, keeping the finger below the signs themselves.
      goal.x -= target === 'left' ? .30 : .02
      goal.y -= .20
      goal.z -= 1.42
    }

    // Release the knob first. On the compact desk it sits immediately
    // below the speedometer, so swing out before lifting past the dial.
    const p = this.left.position
    const travel = THREE.MathUtils.smoothstep(lift, .17, 1)
    const arc = Math.sin(Math.PI * travel)
    const swing = portrait && !dial
    const rise = swing ? THREE.MathUtils.smoothstep(travel, .22, 1) : travel
    const width = dial ? .04 : swing && target === 'right' ? .4 : .26
    p.y += (portrait ? .078 : .1) * THREE.MathUtils.smoothstep(lift, 0, .17)
    p.x = THREE.MathUtils.lerp(p.x, goal.x, travel) - arc * width
    p.y = THREE.MathUtils.lerp(p.y, goal.y, rise) + (dial ? arc * .052 : 0)
    p.z = THREE.MathUtils.lerp(p.z, goal.z, travel) + arc * .075
    const r = this.left.rotation
    r.set(
      THREE.MathUtils.lerp(r.x, wrist.x, rise),
      THREE.MathUtils.lerp(r.y, wrist.y, rise),
      THREE.MathUtils.lerp(r.z, wrist.z, rise), 'YXZ',
    )
    return lift
  }

  update(dt: number, input: DriverInput, master: Grip, brake: Grip, light: THREE.Color, portrait: boolean, door?: CabPushButton, torso?: THREE.Object3D | 'exterior', emergency?: CabPushButton) {
    const lift = this.checkLift = this.gestures.update(dt, input)
    if (!this.group.visible) return
    this.material.color.copy(light)
    this.atGrip(this.left, master)
    this.atGrip(this.right, brake)

    // Reach from the right for EB so the driver can still read the speed.
    const reach = input.enabled && door ? this.gestures.doorReach : 0
    const press = input.enabled && emergency ? this.gestures.emergencyReach : 0
    door?.update(input.enabled ? this.gestures.doorDepth : 0, this.gestures.doorCommand)
    emergency?.update(input.enabled ? this.gestures.emergencyDepth : 0)
    this.left.rotation.set(.06, -.24 - .20 * master.pivot.rotation.y, .09, 'YXZ')
    const lesson = input.enabled ? this.gestures.lessonTarget : null
    const signal = lesson ? this.showLesson(lesson, this.gestures.lessonReach, portrait) : 0
    if (reach > 0 && door) this.reachButton(this.left, door, reach)
    this.leftFlex.set(THREE.MathUtils.smoothstep(Math.max(reach, signal), 0.13, 0.84))

    // Uncurl the index once the glove has cleared the handle, then lower
    // the wrist into the very same socket, even if the brake is moving.
    if (portrait) this.point.set(0.174, -0.25, -1.22)
    else this.point.set(0.425, -0.20, -1.145)
    this.right.position.lerp(this.point, lift)
    const arc = Math.sin(Math.PI * lift)
    // Swing the elbow out past the route display in landscape. In portrait
    // tuck it in so the finger clears the on-screen traction slider.
    this.right.position.x += arc * (portrait ? -0.03 : 0.15)
    this.right.position.y += arc * (portrait ? 0.085 : 0.045)
    this.right.position.z += arc * (portrait ? 0 : 0.08)
    this.right.rotation.set(
      0.06 + (portrait ? 0.56 : 0.44) * lift,
      0.24 - 0.20 * brake.pivot.rotation.y + (portrait ? 0.09 : 0.615) * lift,
      -0.09 - (portrait ? 0.21 : 0.12) * lift, 'YXZ',
    )
    if (press > 0 && emergency) this.reachButton(this.right, emergency, press)
    this.rightFlex.set(Math.max(THREE.MathUtils.smoothstep(lift, .18, .82), THREE.MathUtils.smoothstep(press, .13, .84)))
    // ExteriorDriver fits the sleeves after the button gestures have
    // determined the lean of the third-person jacket.
    if (torso !== 'exterior') this.arms?.update(torso, light)
  }

  dispose() {
    this.left.geometry.dispose()
    this.right.geometry.dispose()
    this.material.dispose()
    this.arms?.dispose()
  }
}
