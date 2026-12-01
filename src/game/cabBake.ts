/**
 * The cab lit by its own windows, baked once into the vertex colours it
 * already has (design meeting 3, D3-1).
 *
 * `bakeShading` in CabInterior gives every face ONE value, from its normal
 * alone: the header comes out a flat black slab across a third of a 4:3
 * frame, the desk a flat grey, and nothing tells you that the bright thing in
 * front of you is a window letting light into a room. This module keeps that
 * value structure — the legacy shade is a factor of every vertex here — and
 * redistributes it by POSITION:
 *
 *   colour = tint × shadeLegacy(n) × factor
 *   factor ∝ (a + b · window(p, n)) × ao(p)
 *
 *   · window — approximate form factors toward the three openings the cab
 *     really has: the panoramic windscreen and the two 運転士側/助士側 side
 *     windows. No sun direction and no heading, so the old failure (the
 *     pillar at 49, 19 and 106 depending on which way the train pointed)
 *     cannot come back: the light is a property of the room.
 *   · ao — soft darkening into the corners the room's planes make.
 *   · ENERGY-NEUTRAL per merged mesh: the area-weighted mean luma is scaled
 *     back to the legacy bake's, and each vertex stays within a band of its
 *     legacy value. The night exposure the team certified, the dark-cab /
 *     bright-outside contrast and the room multiplier are therefore untouched;
 *     only where the light sits moves.
 *   · luma only, never hue: the factor is one scalar per vertex, so every
 *     vertex keeps the legacy colour's exact hue (Lena's colour-blind gate).
 *
 * PURE: no three, no DOM, no renderer. Typed arrays in, typed arrays out, so
 * it is tested in node (test/cabBake.test.ts). It receives the room's
 * geometry and nothing else — no hour, no night or tunnel factor: darkening
 * at night and underground stays the multiplier's job in CabInterior.update.
 *
 * WHY ONE AXIS PER FACE. Vertex colours are interpolated across triangles; a
 * quad whose four corners do not agree bilinearly shows its diagonal as a
 * crease (the "Gouraud diagonal" Yui's gate forbids). So every planar face is
 * evaluated along ONE in-plane axis — whichever carries the larger change —
 * with the other coordinate held at the face's centre. A face then varies in
 * strips, which its segmentation (CabInterior's `box(..., segs)`) resolves,
 * and no quad can fold.
 */

export interface CabAperture {
  /** Corners as [x, y, z] of a planar rectangle: origin, and the two edge vectors. */
  readonly origin: readonly [number, number, number]
  readonly edgeU: readonly [number, number, number]
  readonly edgeV: readonly [number, number, number]
  /** Unit normal pointing INTO the room. */
  readonly inward: readonly [number, number, number]
  /** Sample grid across the opening. */
  readonly samplesU: number
  readonly samplesV: number
}

/**
 * The room, in the cab rig's frame (origin at the eye, −Z ahead, +Y up). Every
 * number is handed over by CabInterior from the shared constants — this
 * module never imports TrainConsist and never chooses a dimension.
 */
export interface CabRoom {
  readonly floor: number
  readonly ceil: number
  /** Clear inside half-width (HALF_W − WALL_T). */
  readonly halfW: number
  /** Windscreen plane. */
  readonly screenZ: number
  /** Rear bulkhead plane. */
  readonly bulkheadZ: number
  /** The desk top and its footprint (the desk's occlusion only reaches what stands on or beside it). */
  readonly desk: { readonly top: number; readonly halfW: number; readonly nearZ: number; readonly farZ: number }
  /** Windscreen: x across ±halfW, y from bottom to top, on the plane z. */
  readonly windscreen: { readonly halfW: number; readonly bottom: number; readonly top: number; readonly z: number }
  /** Side windows, one each side at ±x: z from front (ahead) to back, y from bottom to top. */
  readonly side: { readonly x: number; readonly front: number; readonly back: number; readonly bottom: number; readonly top: number }
}

/**
 * The art numbers, and the only new numbers this module owns. Everything
 * else is geometry handed in by CabInterior.
 */
export const CAB_BAKE = Object.freeze({
  /** Ambient share of the light before normalisation. */
  a: 1,
  /** Window share: how much brighter a surface that sees the glass gets. */
  b: 9,
  /**
   * Receiver wrap: a surface square to the opening still catches some of it
   * (the bounce off the desk and the sill that a one-bounce bake would give).
   * Without it the header — in the windscreen's own plane — could never see
   * the glass under it.
   */
  receiverWrap: 1,
  /** Emitter wrap: the glass sends a little light along itself, for the same reason. */
  emitterWrap: 0.6,
  /** Occlusion: reach of a corner's shadow into the room (m), and how dark it may get. */
  aoReach: 0.42,
  aoFloor: 0.45,
  /** A part smaller than this (m) is lit as a whole, at its centre, facing the way it faces on average. */
  smallPart: 0.3,
  /**
   * The forward picture (degrees from the line of sight) the on-screen mean
   * is REPORTED in (viewWeight): 68° vertical lens and a 2.2:1 landscape
   * frame. It is a proxy for the screen gate, published beside the area
   * mean; the match itself is on area, as signed.
   */
  viewHalfV: 36,
  viewHalfH: 48,
  /**
   * Per-vertex band, as a multiple of that vertex's legacy value: the
   * meeting's [0.75, 1.35], for every surface of the room. A wall the driver
   * turns to (LOOK_YAW_LIMIT reaches the 運転士側窓 and past it) can never go
   * darker than three quarters of what it was.
   */
  minFactor: 0.75,
  maxFactor: 1.35,
  /**
   * The header alone (BAKE_KIND.open) gets a wider band. Aiko's condition (1)
   * says to open it here — and only here, never the mean — if the header
   * cannot reach 1.6× lip/roof on screen inside [0.75, 1.35]. It could not:
   * the screen is gamma-encoded, so a linear 1.35/0.75 = 1.8 lands at ~1.3×
   * in pixels. Only the header: opened for the whole room, it put the walls
   * behind the eye at 0.39 × legacy the moment the driver looked aside.
   */
  openMin: 0.39,
  openMax: 2.4,
  /**
   * The header's light is its window light to this power before it is
   * scaled: the lip is the one place the redistribution has to SHOW (Aiko's
   * 1.6× lip/roof on screen), and at 1 it measured 1.29×. The header is
   * matched on its own on-screen mean (bakeCabLight), so a steeper header is
   * not a brighter one.
   */
  openContrast: 1.6,
  /** 防眩: the desk top by the glass is anti-glare, matte — never brighter than this × legacy (Haruto b). CabInterior holds it at legacy outright. */
  antiGlareMax: 1.15,
  /** Instrument faces (binnacle, frames, timetable, switch bank) stay this close to legacy. */
  keepTolerance: 0.03,
  /**
   * The energy match per merged mesh, as the meeting signed it: the
   * AREA-weighted mean luma within this of legacy. The match itself is exact
   * (to the search's precision); this is what the test allows.
   */
  energyTolerance: 0.02,
})

/** What a vertex is, for the normalisation. */
export const BAKE_KIND = Object.freeze({
  /** Free to take the window's light within the band. */
  room: 0,
  /** An instrument face: kept at its legacy value (±keepTolerance). */
  keep: 1,
  /** Like room, capped at antiGlareMax (the 防眩 rule for any matte top that takes the light). */
  antiGlare: 2,
  /**
   * Lit by the mesh's scale like `room`, but left out of the mean that sets
   * it: fabrication added behind its own fuse (cabceil) takes the light of
   * where it hangs without moving a single other vertex of the mesh it is
   * merged into — the fuse can fall without dragging the bake with it.
   */
  follow: 3,
  /**
   * The header (Aiko's clause 1): its face toward the driver is lit inside
   * CAB_BAKE's open band, with its window light steepened (openContrast), and
   * matched on its own on-screen mean first (bakeCabLight). Its other faces
   * (the soffit, the top) are held at legacy.
   */
  open: 4,
  /**
   * `follow` for what hangs on the header's face (the access cover and its
   * screws): lit by the header's own scale and steepened light, inside its
   * open band, and left out of the header's mean. Lit at the room's scale,
   * the cover came out twice as bright as the darkened header around it.
   */
  followOpen: 5,
})

/** cabLightFactors' mark for a vertex of a face the eye can never see. */
export const HIDDEN_FACE = -1

/**
 * cabLightFactors' mark for a face the forward picture never contains — the
 * side walls beside and behind the eye, the rear bulkhead. The driver sees
 * them only by turning his head (Game's LOOK_YAW_LIMIT reaches past the
 * 運転士側窓), and there the room must look as it always did: such a face
 * keeps its legacy value, like a hidden one. Without this the area match
 * pushed them to the bottom of the band, and the wall behind the side
 * window came out 61 % darker the moment the driver looked out of it.
 */
export const OFF_FRAME = -2

/** Whether a point is inside the forward frame viewWeight integrates (with its 4° feather). */
export function inForwardFrame(px: number, py: number, pz: number): boolean {
  const ahead = -pz
  if (ahead <= 1e-6) return false
  return Math.abs(py) / ahead < Math.tan(((CAB_BAKE.viewHalfV + 4) * Math.PI) / 180) && Math.abs(px) / ahead < Math.tan(((CAB_BAKE.viewHalfH + 4) * Math.PI) / 180)
}

/** Rec. 709 luma — what "luma" means in every gate that measures this bake. */
export const luma709 = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** The legacy key light, exactly as CabInterior.bakeShading computes it. */
export const LEGACY_LIGHT = Object.freeze({ x: 0.28, y: 0.86, z: 0.43 })

/** CabInterior's `bakeShading` shade for a normal: 0.55 + 0.45·(n·L·0.5 + 0.5). */
export function shadeLegacy(nx: number, ny: number, nz: number): number {
  const d = nx * LEGACY_LIGHT.x + ny * LEGACY_LIGHT.y + nz * LEGACY_LIGHT.z
  return 0.55 + 0.45 * (d * 0.5 + 0.5)
}

/** The three openings of the room, as sample grids. Symmetric by construction: the side windows are one record mirrored. */
export function cabApertures(room: CabRoom): CabAperture[] {
  const w = room.windscreen
  const s = room.side
  const out: CabAperture[] = [
    {
      origin: [-w.halfW, w.bottom, w.z],
      edgeU: [2 * w.halfW, 0, 0],
      edgeV: [0, w.top - w.bottom, 0],
      inward: [0, 0, 1],
      samplesU: 6,
      samplesV: 2,
    },
  ]
  for (const side of [-1, 1]) {
    out.push({
      origin: [side * s.x, s.bottom, s.front],
      edgeU: [0, 0, s.back - s.front],
      edgeV: [0, s.top - s.bottom, 0],
      inward: [-side, 0, 0],
      samplesU: 2,
      samplesV: 2,
    })
  }
  return out
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * The openings as a flat list of samples: x, y, z, inward normal, and the
 * share of the opening's area each one stands for. Built once per bake.
 */
export function apertureSamples(room: CabRoom): Float64Array {
  const aps = cabApertures(room)
  let n = 0
  for (const ap of aps) n += ap.samplesU * ap.samplesV
  const out = new Float64Array(n * 7)
  let k = 0
  for (const ap of aps) {
    const cx = ap.edgeU[1] * ap.edgeV[2] - ap.edgeU[2] * ap.edgeV[1]
    const cy = ap.edgeU[2] * ap.edgeV[0] - ap.edgeU[0] * ap.edgeV[2]
    const cz = ap.edgeU[0] * ap.edgeV[1] - ap.edgeU[1] * ap.edgeV[0]
    const a = Math.sqrt(cx * cx + cy * cy + cz * cz) / (ap.samplesU * ap.samplesV)
    for (let i = 0; i < ap.samplesU; i++) {
      const u = (i + 0.5) / ap.samplesU
      for (let j = 0; j < ap.samplesV; j++) {
        const v = (j + 0.5) / ap.samplesV
        out[k++] = ap.origin[0] + ap.edgeU[0] * u + ap.edgeV[0] * v
        out[k++] = ap.origin[1] + ap.edgeU[1] * u + ap.edgeV[1] * v
        out[k++] = ap.origin[2] + ap.edgeU[2] * u + ap.edgeV[2] * v
        out[k++] = ap.inward[0]
        out[k++] = ap.inward[1]
        out[k++] = ap.inward[2]
        out[k++] = a
      }
    }
  }
  return out
}

/**
 * The light a point with normal n receives through the openings: the sum of
 * approximate form factors max(0, N·L)·max(0, −Nap·L)·A / (π·d² + A) over
 * every sample, with both cosines wrapped (CAB_BAKE.receiverWrap/emitterWrap).
 *
 * One occluder: the desk top. A sample whose ray from a point below the desk
 * crosses the desk's plane inside its footprint is blocked — otherwise the
 * floor and the lower walls, which no pose ever shows, would "see" the glass
 * straight through the furniture and soak up the energy the normalisation
 * has to share with the surfaces that are actually on screen.
 */
export function windowLight(room: CabRoom, px: number, py: number, pz: number, nx: number, ny: number, nz: number, samples: Float64Array): number {
  const wr = CAB_BAKE.receiverWrap
  const we = CAB_BAKE.emitterWrap
  const desk = room.desk
  const under = py < desk.top - 1e-4
  let sum = 0
  for (let k = 0; k < samples.length; k += 7) {
    let lx = samples[k] - px
    let ly = samples[k + 1] - py
    let lz = samples[k + 2] - pz
    if (under && ly > 0) {
      const t = (desk.top - py) / ly
      if (t < 1) {
        const hx = px + lx * t
        const hz = pz + lz * t
        if (Math.abs(hx) <= desk.halfW && hz >= desk.farZ && hz <= desk.nearZ) continue
      }
    }
    const d2 = lx * lx + ly * ly + lz * lz
    const inv = 1 / (Math.sqrt(d2) || 1e-6)
    lx *= inv
    ly *= inv
    lz *= inv
    const receive = (nx * lx + ny * ly + nz * lz + wr) / (1 + wr)
    if (receive <= 0) continue
    const emit = (we - (samples[k + 3] * lx + samples[k + 4] * ly + samples[k + 5] * lz)) / (1 + we)
    if (emit <= 0) continue
    const a = samples[k + 6]
    sum += (receive * emit * a) / (Math.PI * d2 + a)
  }
  return sum
}

/**
 * Whether the desk top stands between the eye (the rig's origin) and a point:
 * the fascia's own top edge, the floor under the desk, the inside faces of
 * its returns. Such a surface is as invisible as a back face.
 */
export function hiddenByDesk(room: CabRoom, px: number, py: number, pz: number): boolean {
  const d = room.desk
  if (py >= d.top - 1e-4) return false
  const t = d.top / py
  const hx = px * t
  const hz = pz * t
  return Math.abs(hx) <= d.halfW && hz >= d.farZ && hz <= d.nearZ
}

/**
 * Soft occlusion into the corners: the product, over the room's planes, of
 * smoothstep(0, reach, distance) floored at aoFloor — weighted by how square
 * the surface stands to that plane, so a surface is never occluded by the
 * plane it lies in (the ceiling by the ceiling).
 */
export function cornerOcclusion(room: CabRoom, px: number, py: number, pz: number, nx: number, ny: number, nz: number): number {
  const reach = CAB_BAKE.aoReach
  const d = room.desk
  let ao = occlusionBy(py - room.floor, ny, reach)
  ao *= occlusionBy(room.ceil - py, ny, reach)
  ao *= occlusionBy(room.halfW - px, nx, reach)
  ao *= occlusionBy(room.halfW + px, nx, reach)
  ao *= occlusionBy(pz - room.screenZ, nz, reach)
  ao *= occlusionBy(room.bulkheadZ - pz, nz, reach)
  // The desk top only shades what stands on it or rises off it.
  if (Math.abs(px) <= d.halfW + reach && pz >= d.farZ - reach && pz <= d.nearZ + reach) ao *= occlusionBy(Math.abs(py - d.top), ny, reach)
  return ao
}

/** One plane's share of the occlusion: none for a surface lying in it, full for one square to it. */
function occlusionBy(distance: number, alongNormal: number, reach: number): number {
  const square = 1 - Math.min(1, Math.abs(alongNormal))
  const floor = CAB_BAKE.aoFloor
  const o = floor + (1 - floor) * smoothstep(0, reach, distance > 0 ? distance : 0)
  return 1 - square * (1 - o)
}

/** Raw (un-normalised) light at a point: (a + b·window) × ao. */
export function rawCabLight(room: CabRoom, px: number, py: number, pz: number, nx: number, ny: number, nz: number, samples = apertureSamples(room)): number {
  return (CAB_BAKE.a + CAB_BAKE.b * windowLight(room, px, py, pz, nx, ny, nz, samples)) * cornerOcclusion(room, px, py, pz, nx, ny, nz)
}

/**
 * Raw light for every vertex of ONE part (a box, a cylinder…), before it is
 * merged with others. Planar faces — runs of consecutive vertices sharing a
 * normal, which is how BoxGeometry lays out each side — are evaluated along a
 * single in-plane axis (see the header comment); a vertex with a normal of its
 * own (a cylinder's side) is evaluated where it stands.
 */
export function cabLightFactors(room: CabRoom, positions: ArrayLike<number>, normals: ArrayLike<number>, samples = apertureSamples(room), out = new Float32Array(positions.length / 3)): Float32Array {
  const count = positions.length / 3
  // A small fitting (a screw, a hub, a detent mark) takes the light of the
  // place it stands in, once: a gradient across two centimetres is invisible,
  // and its facets keep the legacy shade by normal anyway.
  let x0 = Infinity
  let y0 = Infinity
  let z0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  let z1 = -Infinity
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3]
    const y = positions[i * 3 + 1]
    const z = positions[i * 3 + 2]
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
    if (z < z0) z0 = z
    if (z > z1) z1 = z
  }
  if (Math.max(x1 - x0, y1 - y0, z1 - z0) < CAB_BAKE.smallPart) {
    // Facing the way the part faces on average: a screw head on the header
    // looks at the driver, a cylinder (whose normals cancel) is taken as up.
    let ax = 0
    let ay = 0
    let az = 0
    for (let i = 0; i < count; i++) {
      ax += normals[i * 3]
      ay += normals[i * 3 + 1]
      az += normals[i * 3 + 2]
    }
    const len = Math.sqrt(ax * ax + ay * ay + az * az) / count
    const [fx, fy, fz] = len > 0.5 ? [ax / (len * count), ay / (len * count), az / (len * count)] : [0, 1, 0]
    const value = rawCabLight(room, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, fx, fy, fz, samples)
    out.fill(value, 0, count)
    return out
  }
  let start = 0
  while (start < count) {
    let end = start + 1
    const nx = normals[start * 3]
    const ny = normals[start * 3 + 1]
    const nz = normals[start * 3 + 2]
    while (end < count && normals[end * 3] === nx && normals[end * 3 + 1] === ny && normals[end * 3 + 2] === nz) end++
    if (end - start < 3) {
      for (let i = start; i < end; i++) out[i] = rawCabLight(room, positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], nx, ny, nz, samples)
    } else {
      // Two in-plane axes from the normal.
      const ax = Math.abs(nx) < 0.9 ? [1, 0, 0] : [0, 1, 0]
      let ux = ny * ax[2] - nz * ax[1]
      let uy = nz * ax[0] - nx * ax[2]
      let uz = nx * ax[1] - ny * ax[0]
      const ul = Math.hypot(ux, uy, uz) || 1
      ux /= ul
      uy /= ul
      uz /= ul
      const vx = ny * uz - nz * uy
      const vy = nz * ux - nx * uz
      const vz = nx * uy - ny * ux
      let cx = 0
      let cy = 0
      let cz = 0
      for (let i = start; i < end; i++) {
        cx += positions[i * 3]
        cy += positions[i * 3 + 1]
        cz += positions[i * 3 + 2]
      }
      const n = end - start
      cx /= n
      cy /= n
      cz /= n
      // A face turned away from the eye (the rig's origin) is never drawn —
      // the lining's outer skins, the underside of the desk. It keeps its
      // legacy value and stays out of the energy match (bakeCabLight), so
      // light "saved" on a face nobody sees is not spent on one everybody does.
      if (nx * -cx + ny * -cy + nz * -cz <= 0 || hiddenByDesk(room, cx, cy, cz)) {
        out.fill(HIDDEN_FACE, start, end)
        start = end
        continue
      }
      let framed = inForwardFrame(cx, cy, cz)
      for (let i = start; i < end && !framed; i++) framed = inForwardFrame(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2])
      if (!framed) {
        out.fill(OFF_FRAME, start, end)
        start = end
        continue
      }
      let u0 = Infinity
      let u1 = -Infinity
      let v0 = Infinity
      let v1 = -Infinity
      const rowsU = new Set<number>()
      const rowsV = new Set<number>()
      for (let i = start; i < end; i++) {
        const dx = positions[i * 3] - cx
        const dy = positions[i * 3 + 1] - cy
        const dz = positions[i * 3 + 2] - cz
        const u = dx * ux + dy * uy + dz * uz
        const v = dx * vx + dy * vy + dz * vz
        u0 = Math.min(u0, u)
        u1 = Math.max(u1, u)
        v0 = Math.min(v0, v)
        v1 = Math.max(v1, v)
        rowsU.add(Math.round(u * 1e5))
        rowsV.add(Math.round(v * 1e5))
      }
      const at = (s: number, t: number) => rawCabLight(room, cx + ux * s + vx * t, cy + uy * s + vy * t, cz + uz * s + vz * t, nx, ny, nz, samples)
      // The axis the face was segmented along carries the gradient — that is
      // what the segments were bought for. An unsplit face can only show a
      // linear ramp between its two edges, so it takes the axis whose edges
      // differ most (a curve along the other would be sampled at its ends
      // only: a header darkened by both wall corners would read flat dark).
      // Only what the choice needs is evaluated: it is construction time,
      // paid once, but on a phone.
      let useU = rowsU.size > rowsV.size
      const seen = new Map<number, number>()
      if (rowsU.size === rowsV.size) {
        const atU0 = at(u0, 0)
        const atU1 = at(u1, 0)
        const atV0 = at(0, v0)
        const atV1 = at(0, v1)
        useU = Math.abs(atU1 - atU0) >= Math.abs(atV1 - atV0)
        seen.set(Math.round((useU ? u0 : v0) * 1e5), useU ? atU0 : atV0)
        seen.set(Math.round((useU ? u1 : v1) * 1e5), useU ? atU1 : atV1)
      }
      // A segmented face repeats each coordinate along its rows: evaluate each once.
      for (let i = start; i < end; i++) {
        const dx = positions[i * 3] - cx
        const dy = positions[i * 3 + 1] - cy
        const dz = positions[i * 3 + 2] - cz
        const c = useU ? dx * ux + dy * uy + dz * uz : dx * vx + dy * vy + dz * vz
        const key = Math.round(c * 1e5)
        let value = seen.get(key)
        if (value === undefined) {
          value = useU ? at(c, 0) : at(0, c)
          seen.set(key, value)
        }
        out[i] = value
      }
    }
    start = end
  }
  return out
}

/** Area each vertex stands for: a third of every triangle it belongs to. */
export function vertexAreas(positions: ArrayLike<number>, index: ArrayLike<number> | null): Float64Array {
  const count = positions.length / 3
  const area = new Float64Array(count)
  const tris = index ? index.length / 3 : count / 3
  for (let t = 0; t < tris; t++) {
    const a = index ? index[t * 3] : t * 3
    const b = index ? index[t * 3 + 1] : t * 3 + 1
    const c = index ? index[t * 3 + 2] : t * 3 + 2
    const e1x = positions[b * 3] - positions[a * 3]
    const e1y = positions[b * 3 + 1] - positions[a * 3 + 1]
    const e1z = positions[b * 3 + 2] - positions[a * 3 + 2]
    const e2x = positions[c * 3] - positions[a * 3]
    const e2y = positions[c * 3 + 1] - positions[a * 3 + 1]
    const e2z = positions[c * 3 + 2] - positions[a * 3 + 2]
    const s = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x) / 6
    area[a] += s
    area[b] += s
    area[c] += s
  }
  return area
}

export interface CabBakeInput {
  positions: ArrayLike<number>
  normals: ArrayLike<number>
  index: ArrayLike<number> | null
  /** Raw light per vertex: cabLightFactors, run per part BEFORE the merge (a merged mesh no longer knows where one face ends). */
  raw: ArrayLike<number>
  /** BAKE_KIND per vertex; room when omitted. */
  kind?: ArrayLike<number>
}

export interface CabBakeResult {
  /** RGB per vertex, the attribute CabInterior sets as `color`. */
  colors: Float32Array
  /** Final factor per vertex against its legacy value. */
  factors: Float32Array
  /** Area-weighted mean luma over the whole mesh, legacy and baked. */
  legacyMean: number
  bakedMean: number
  /** The same, weighted by how much of the forward view each piece fills (viewWeight): reported as the on-screen proxy, not matched. */
  legacyView: number
  bakedView: number
}

/**
 * How much of the driver's forward picture a piece of surface fills: its
 * solid angle from the eye (area × how squarely it faces the eye ÷ distance²)
 * stretched the way a flat screen stretches the edges (÷ cos³ to the line of
 * sight), and only inside the frames the cab is shown in (CAB_BAKE.viewHalfV
 * up and down, viewHalfH across).
 *
 * Reported beside the area mean (bakeCabLight's legacyView/bakedView) as the
 * proxy for the on-screen gate (±3 %): the area match governs, this says
 * whether the picture the player sees moved with it.
 */
export function viewWeight(px: number, py: number, pz: number, nx: number, ny: number, nz: number, area: number): number {
  const ahead = -pz
  if (ahead <= 1e-6) return 0
  const d2 = px * px + py * py + pz * pz
  const d = Math.sqrt(d2)
  const facing = -(nx * px + ny * py + nz * pz) / d
  if (facing <= 0) return 0
  const tanV = Math.abs(py) / ahead
  const tanH = Math.abs(px) / ahead
  const inV = 1 - smoothstep(Math.tan(((CAB_BAKE.viewHalfV - 4) * Math.PI) / 180), Math.tan(((CAB_BAKE.viewHalfV + 4) * Math.PI) / 180), tanV)
  const inH = 1 - smoothstep(Math.tan(((CAB_BAKE.viewHalfH - 4) * Math.PI) / 180), Math.tan(((CAB_BAKE.viewHalfH + 4) * Math.PI) / 180), tanH)
  if (inV <= 0 || inH <= 0) return 0
  const cos = ahead / d
  return (area * facing * inV * inH) / (d2 * cos * cos * cos)
}

/** viewWeight integrated per triangle (at its centroid) and shared among its three vertices. */
export function vertexViewWeights(positions: ArrayLike<number>, normals: ArrayLike<number>, index: ArrayLike<number> | null, areaOut?: Float64Array): Float64Array {
  const count = positions.length / 3
  const out = new Float64Array(count)
  const tris = index ? index.length / 3 : count / 3
  for (let t = 0; t < tris; t++) {
    const a = index ? index[t * 3] : t * 3
    const b = index ? index[t * 3 + 1] : t * 3 + 1
    const c = index ? index[t * 3 + 2] : t * 3 + 2
    const e1x = positions[b * 3] - positions[a * 3]
    const e1y = positions[b * 3 + 1] - positions[a * 3 + 1]
    const e1z = positions[b * 3 + 2] - positions[a * 3 + 2]
    const e2x = positions[c * 3] - positions[a * 3]
    const e2y = positions[c * 3 + 1] - positions[a * 3 + 1]
    const e2z = positions[c * 3 + 2] - positions[a * 3 + 2]
    const area = Math.sqrt((e1y * e2z - e1z * e2y) ** 2 + (e1z * e2x - e1x * e2z) ** 2 + (e1x * e2y - e1y * e2x) ** 2) / 2
    const nx = (normals[a * 3] + normals[b * 3] + normals[c * 3]) / 3
    const ny = (normals[a * 3 + 1] + normals[b * 3 + 1] + normals[c * 3 + 1]) / 3
    const nz = (normals[a * 3 + 2] + normals[b * 3 + 2] + normals[c * 3 + 2]) / 3
    const cx = (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3
    const cy = (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1]) / 3
    const cz = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3
    const w = viewWeight(cx, cy, cz, nx, ny, nz, area) / 3
    out[a] += w
    out[b] += w
    out[c] += w
    if (areaOut) {
      areaOut[a] += area / 3
      areaOut[b] += area / 3
      areaOut[c] += area / 3
    }
  }
  return out
}

/**
 * The bake itself: legacy colour × a per-vertex factor, the factor being the
 * raw window light scaled by ONE number per mesh, then held inside its band
 * (the room's, the header's open one, the 防眩 cap, or legacy for the
 * instruments). That number is chosen so the mesh's AREA-weighted mean luma
 * equals the legacy bake's, as the meeting signed: same energy, only
 * redistributed. Found by a safeguarded Newton search — the clamp makes the
 * mean a monotone but not linear function of it.
 *
 * Faces the eye cannot see (HIDDEN_FACE) and faces outside the forward frame
 * (OFF_FRAME) keep their legacy value and count in the mean at it. `follow` vertices are lit by the same number and left
 * out of the mean (see BAKE_KIND.follow).
 */
export function bakeCabLight(input: CabBakeInput, tint: readonly [number, number, number]): CabBakeResult {
  const { positions, normals, index } = input
  const count = positions.length / 3
  const raw = input.raw
  const area = new Float64Array(count)
  const view = vertexViewWeights(positions, normals, index, area)
  const legacy = new Float64Array(count)
  const tintLuma = luma709(tint[0], tint[1], tint[2])
  // Per vertex: its weight in the mean, and its band (cap 0 = held at legacy).
  const w = new Float64Array(count)
  const low = new Float64Array(count)
  const cap = new Float64Array(count)
  // The light each vertex is scaled from, and which pool it is matched in.
  const eraw = new Float64Array(count)
  const group = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const nx = normals[i * 3]
    const ny = normals[i * 3 + 1]
    const nz = normals[i * 3 + 2]
    // shadeLegacy, inlined: this loop runs over every vertex of the mesh.
    legacy[i] = 0.55 + 0.45 * ((nx * LEGACY_LIGHT.x + ny * LEGACY_LIGHT.y + nz * LEGACY_LIGHT.z) * 0.5 + 0.5)
    const kind = input.kind ? input.kind[i] : BAKE_KIND.room
    const hidden = raw[i] === HIDDEN_FACE || raw[i] === OFF_FRAME
    if (hidden || kind === BAKE_KIND.keep) {
      low[i] = 1
      cap[i] = 0
    } else if ((kind === BAKE_KIND.open && nz > 0.5) || kind === BAKE_KIND.followOpen) {
      low[i] = CAB_BAKE.openMin
      cap[i] = CAB_BAKE.openMax
      group[i] = 1
    } else if (kind === BAKE_KIND.open) {
      low[i] = 1
      cap[i] = 0
    } else {
      low[i] = CAB_BAKE.minFactor
      cap[i] = kind === BAKE_KIND.antiGlare ? CAB_BAKE.antiGlareMax : CAB_BAKE.maxFactor
    }
    w[i] = kind === BAKE_KIND.follow || kind === BAKE_KIND.followOpen ? 0 : area[i] * legacy[i] * tintLuma
    eraw[i] = group[i] === 1 ? Math.pow(raw[i], CAB_BAKE.openContrast) : raw[i]
  }
  // Two pools: the header's face (group 1) and the rest of the mesh (group
  // 0). The header is matched FIRST, on the picture: its mean weighted by
  // how much of the forward view each part fills is its legacy one — the
  // sun visor hides its lip in most frames, so matched on area it lit what
  // nobody sees and darkened the cab on screen. Then the rest is scaled so
  // the WHOLE mesh's area-weighted mean is legacy, as signed: the energy
  // the header moved is given back or taken by the room, inside its band.
  const vw = new Float64Array(count)
  for (let i = 0; i < count; i++) vw[i] = w[i] > 0 ? view[i] * legacy[i] * tintLuma : 0
  let targetView1 = 0
  for (let i = 0; i < count; i++) if (group[i] === 1) targetView1 += vw[i]
  const scale = [1, 1]
  scale[1] = solveScale(1, vw, targetView1)
  let targetArea0 = 0
  for (let i = 0; i < count; i++) {
    if (!(w[i] > 0)) continue
    targetArea0 += w[i]
    if (group[i] === 1) targetArea0 -= w[i] * (cap[i] === 0 ? 1 : Math.min(cap[i], Math.max(low[i], scale[1] * eraw[i])))
  }
  scale[0] = solveScale(0, w, targetArea0)
  function solveScale(g: number, weight: Float64Array, target: number): number {
    // Only the vertices the scale can move take part in the search; the held
    // ones add a constant.
    let fixed = 0
    let active = 0
    for (let i = 0; i < count; i++) {
      if (group[i] !== g || !(weight[i] > 0)) continue
      if (cap[i] === 0) fixed += weight[i]
      else active++
    }
    if (active === 0) return 1
    const aw = new Float64Array(active)
    const araw = new Float64Array(active)
    const alow = new Float64Array(active)
    const acap = new Float64Array(active)
    for (let i = 0, j = 0; i < count; i++) {
      if (group[i] === g && weight[i] > 0 && cap[i] !== 0) {
        aw[j] = weight[i]
        araw[j] = eraw[i]
        alow[j] = low[i]
        acap[j++] = cap[i]
      }
    }
    // The weighted sum is piecewise linear and rising in the scale, so a
    // safeguarded Newton step lands on it in a handful of passes where a plain
    // bisection took two dozen — this runs once per mesh at construction, on a
    // phone, in code the JIT has not warmed yet.
    let slope = 0
    const sumAt = (k: number) => {
      let s = fixed
      slope = 0
      for (let j = 0; j < active; j++) {
        const f = k * araw[j]
        if (f < alow[j]) s += aw[j] * alow[j]
        else if (f > acap[j]) s += aw[j] * acap[j]
        else {
          s += aw[j] * f
          slope += aw[j] * araw[j]
        }
      }
      return s
    }
    let lo = 0
    let hi = 1
    while (sumAt(hi) < target && hi < 1e6) hi *= 2
    let k = hi / 2
    for (let it = 0; it < 40; it++) {
      const s = sumAt(k)
      const miss = target - s
      if (Math.abs(miss) <= target * 1e-9) break
      if (miss > 0) lo = k
      else hi = k
      const step = slope > 0 ? k + miss / slope : NaN
      k = step > lo && step < hi ? step : (lo + hi) / 2
    }
    return k
  }
  const factorAt = (i: number) => (cap[i] === 0 ? 1 : Math.min(cap[i], Math.max(low[i], scale[group[i]] * eraw[i])))
  const colors = new Float32Array(count * 3)
  const factors = new Float32Array(count)
  let areaAll = 0
  let legacyAll = 0
  let bakedAll = 0
  let viewAll = 0
  let legacyViewSum = 0
  let bakedViewSum = 0
  for (let i = 0; i < count; i++) {
    const f = factorAt(i)
    factors[i] = f
    const shade = legacy[i] * f
    colors[i * 3] = tint[0] * shade
    colors[i * 3 + 1] = tint[1] * shade
    colors[i * 3 + 2] = tint[2] * shade
    const kind = input.kind ? input.kind[i] : BAKE_KIND.room
    if (kind === BAKE_KIND.follow || kind === BAKE_KIND.followOpen) continue
    areaAll += area[i]
    legacyAll += area[i] * legacy[i] * tintLuma
    bakedAll += area[i] * shade * tintLuma
    viewAll += view[i]
    legacyViewSum += view[i] * legacy[i] * tintLuma
    bakedViewSum += view[i] * shade * tintLuma
  }
  return {
    colors,
    factors,
    legacyMean: areaAll > 0 ? legacyAll / areaAll : 0,
    bakedMean: areaAll > 0 ? bakedAll / areaAll : 0,
    legacyView: viewAll > 0 ? legacyViewSum / viewAll : 0,
    bakedView: viewAll > 0 ? bakedViewSum / viewAll : 0,
  }
}
