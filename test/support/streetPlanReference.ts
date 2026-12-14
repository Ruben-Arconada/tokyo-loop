// The street's plan and obstacle grid exactly as 2413d75 computed them — before the caches, prefilters and the grid
// stored once per box (rc/npc-plan-coste). test/streetLife.test.ts holds today's to these: the same plan field by
// field and the same answers from the grid, on worlds with a grid, boards, crossings, ground and bicycles. Frozen code,
// today's numbers (the constants and the small helpers are imported, unchanged): if the plan's rules change on
// purpose, this is changed with them. 0.5.0 bounds the board sightline
// by the street population radius so distant return bends stay populated.
import * as THREE from 'three'
import { STATIONS } from '../../src/data/stations.ts'
import { groundHeightAt } from '../../src/game/Track.ts'
import { PLATFORM_GEOM } from '../../src/game/platformGeom.ts'
import { cityParcelStops, parcelAt, type UrbanStop } from '../../src/game/terrainArt.ts'
import { GFX } from '../../src/game/gfxFlags.ts'
import { CORRIDOR } from '../../src/game/corridorLayout.ts'
import {
  ASIDE_IN,
  ASIDE_OUT,
  BOARD_SIGHT,
  BUCKET_U,
  SCHOOL,
  STREET,
  STREET_FINE_GROUPS,
  STREET_LIFE,
  STREET_QUIET,
  fileRunMin,
  groundWalkable,
  lotMarked,
  probesInARow,
  quietStreetZone,
  streetZone,
  zoneOfT,
  type StreetCorridorMask,
  type StreetGround,
  type StreetGroundFlags,
  type StreetPlanOptions,
  type StreetRefusal,
  type StreetSpots,
  type StreetTrack,
  type StreetWorld,
} from '../../src/game/streetLife.ts'

const IDENTITY = new THREE.Matrix4()

export function streetGroundSamplerRef(
  track: StreetTrack,
  mineralOf: (t: number) => number,
  flags: StreetGroundFlags,
): ((x: number, z: number, t: number, lateral: number) => StreetGround) | undefined {
  if (!flags.parcels) return undefined
  const L = track.getLength()
  const mineralCache = new Map<number, number>()
  const mineralAt = (s: number) => {
    if (!flags.groundTone) return 0
    const bin = Math.floor(s / 4)
    let m = mineralCache.get(bin)
    if (m === undefined) {
      const t = ((((bin + 0.5) * 4) / L) % 1 + 1) % 1
      if (track.trenchDepthAt(t) > 0.4) m = 0
      else m = mineralOf(t)
      mineralCache.set(bin, m)
    }
    return m
  }
  let urban: UrbanStop[] | null = null
  if (flags.lots5) {
    const p = new THREE.Vector3()
    urban = cityParcelStops(
      STATIONS.map((st, i) => {
        const t = track.markerFor(i).tFraction
        track.pointAt(t, p)
        return { x: p.x, z: p.z, s: t * L, district: st.theme.district }
      }),
    )
  }
  const opts = { urban }
  return (x, z, t, lateral) => {
    const s = (((t * L) % L) + L) % L
    return parcelAt(x, z, mineralAt(s), lateral, s, 0, opts)
  }
}

export function inBoardSightlineRef(boards: readonly { x: number; y: number; z: number; w: number }[], x: number, z: number, r: number): boolean {
  const B = BOARD_SIGHT
  const half = B.halfW * (1 + 2 * B.grow)
  const halfH = B.halfH * (1 + 2 * B.grow)
  for (const bd of boards) {
    const dx = x - bd.x
    const dz = z - bd.y
    if (Math.hypot(dx, dz) > STREET.radius + Math.max(...B.eyes) + r) continue
    const a = dx * bd.z + dz * bd.w
    const l = dx * bd.w - dz * bd.z
    if (l + r < B.lateral - half) continue
    for (const D of B.eyes) {
      if (D + a < 1) continue
      const f = D / (D + a)
      if (l * f + r * f < B.lateral - half || (l - r) * f > B.lateral + half) continue
      const yLow = B.eyeY + (STREET.bodyFrom - B.eyeY) * f
      const yHigh = B.eyeY + (STREET.bodyTo - B.eyeY) * f
      if (Math.max(yLow, yHigh) < B.y - halfH || Math.min(yLow, yHigh) > B.y + halfH) continue
      return true
    }
  }
  return false
}

function wrapDelta(to: number, from: number): number {
  let d = to - from
  d -= Math.round(d)
  return d
}

export function planStreetSpotsRef(track: StreetTrack, world: StreetWorld, rng: () => number, opts: StreetPlanOptions = {}): StreetSpots {
  const L = track.getLength()
  const n = STATIONS.length
  const markers = Array.from({ length: n }, (_, s) => track.markerFor(s).tFraction)
  const quietOn = opts.quiet ?? GFX.npcLife
  const quietZone = Array.from({ length: n }, (_, s) => quietOn && quietStreetZone(s))
  const eligible = Array.from({ length: n }, (_, s) => streetZone(s, quietOn))
  // Steps in a quiet zone: only the path (the first STREET_QUIET.lanes lanes) is walked there.
  const quietStep = new Uint8Array(perLaneOf(L))
  const perLane = perLaneOf(L)
  const refused: Record<StreetRefusal, number> = { zone: 0, trench: 0, station: 0, crossing: 0, board: 0, surface: 0, lot: 0, solid: 0 }
  const xs: number[] = []
  const ys: number[] = []
  const zs: number[] = []
  const ts: number[] = []
  const sides: number[] = []
  const lats: number[] = []
  const runs: number[] = []
  const bikes: number[] = []
  const runStart: number[] = []
  const runLength: number[] = []
  const walkOnly: number[] = []
  // What does not depend on the lane, once per step along the line.
  const why = new Int8Array(perLane) // 0 open, else the refusal's index + 1
  const REASON: StreetRefusal[] = ['zone', 'trench', 'station']
  const px = new Float32Array(perLane)
  const py = new Float32Array(perLane)
  const pz = new Float32Array(perLane)
  const tx = new Float32Array(perLane)
  const tz = new Float32Array(perLane)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let k = 0; k < perLane; k++) {
    const t = (k + 0.5) / perLane
    const zone = zoneOfT(markers, t)
    if (!eligible[zone]) {
      why[k] = 1
      continue
    }
    quietStep[k] = quietZone[zone] ? 1 : 0
    if (track.trenchDepthAt(t) > 0.25) {
      why[k] = 2
      continue
    }
    let inStation = false
    for (let s = 0; s < n && !inStation; s++) if (Math.abs(wrapDelta(t, markers[s])) * L < STREET.stationHalf) inStation = true
    if (inStation) {
      why[k] = 3
      continue
    }
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    px[k] = p.x
    py[k] = p.y
    pz[k] = p.z
    tx[k] = tg.x
    tz[k] = tg.z
  }

  /** Why a body may not stand at lateral `lat` of step k (null: it may). The dice are rolled before, never here. */
  const refusal = (k: number, t: number, side: number, lat: number): StreetRefusal | null => {
    const x = px[k] - tz[k] * side * lat
    const z = pz[k] + tx[k] * side * lat
    for (const [cx, cz] of world.crossings) if (Math.hypot(x - cx, z - cz) < STREET.crossingClear) return 'crossing'
    if (inBoardSightlineRef(world.boards, x, z, STREET.bodyR)) return 'board'
    if (world.blocked(x, z, groundHeightAt(py[k], lat), STREET.bodyR)) return 'solid'
    // (After the cheaper grid: five parcel lookups a candidate.)
    // A pavement or a street, never a field, nor its very edge: the reviewers found people walking on 畑 furrows and
    // standing on a flooded paddy. The spot and its four neighbours (along the line and across it) are walked ground.
    if (!world.ground) return null
    const marks = !!world.lotMarks
    const c = world.ground(x, z, t, side * lat)
    if (!groundWalkable(c)) return 'surface'
    const d = STREET.groundAround
    // …and never in the middle of a marked car park: on its edge, its curb. An edge is a joint with something that
    // is not a marked lot on its other side (a neighbour that is not one): the joint between two stall cells, or two
    // rows of one car park, is the middle of the car park (revision: the aisle at Enoshima).
    let outerEdge = false
    for (let q = 0; q < 4; q++) {
      const along = q === 0 ? d : q === 1 ? -d : 0
      const across = q === 2 ? d : q === 3 ? -d : 0
      const nx = x + tx[k] * along - tz[k] * side * across
      const nz = z + tz[k] * along + tx[k] * side * across
      const nt = (((t + along / L) % 1) + 1) % 1
      const n = world.ground(nx, nz, nt, side * (lat + across))
      if (!groundWalkable(n)) return 'surface'
      if (!lotMarked(n, marks)) outerEdge = true
    }
    if (lotMarked(c, marks) && (c.edge > STREET.lotEdge || !outerEdge)) return 'lot'
    return null
  }

  const fronts: number[] = []
  const quiets: number[] = []
  const asides: number[] = []
  for (const side of [1, -1] as const) {
    // Steps where an inner lane of this side met something solid: what stands between the line and the lanes beyond.
    const wallInner = new Uint8Array(perLane)
    const wallLane = new Uint8Array(perLane)
    // Quiet steps of this side between the hill's walls (STREET_QUIET.wallLateral): no fence, a stone wall instead.
    const hillWall = new Uint8Array(perLane)
    const fenceAt = side > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left
    for (let k = 0; k < perLane; k++) {
      if (!quietStep[k] || why[k]) continue
      const at = (lat: number, r: number) => world.blocked(px[k] - tz[k] * side * lat, pz[k] + tx[k] * side * lat, py[k], r)
      if (!at(fenceAt, STREET_QUIET.fenceProbe) && at(STREET_QUIET.wallLateral, STREET_QUIET.wallProbe)) {
        for (let d = -STREET_QUIET.wallReach; d <= STREET_QUIET.wallReach; d++) hillWall[(k + d + perLane) % perLane] = 1
      }
    }
    for (let li = 0; li < STREET.lanes.length; li++) {
      const lane = STREET.lanes[li]
      wallLane.fill(0)
      let open = -1
      let jitter = 0
      const close = () => {
        if (open >= 0) {
          runLength.push(xs.length - runStart[open])
          open = -1
        }
      }
      for (let k = 0; k < perLane; k++) {
        const t = (k + 0.5) / perLane
        // Fixed dice per candidate, whatever happens to it.
        const jRoll = rng()
        const kindRoll = rng()
        if (why[k]) {
          refused[REASON[why[k] - 1]]++
          close()
          continue
        }
        // A quiet zone has no pavements: beyond its path (the lanes nearest the fence) nobody walks — and behind the
        // hill's walls nobody at all (STREET_QUIET.wallLateral: only a head would show over them).
        if (quietStep[k] && (li >= STREET_QUIET.lanes || hillWall[k])) {
          refused.zone++
          close()
          continue
        }
        // Each quiet lane ends at the district boundary. Otherwise the rural run's jitter carries on
        // into town and moves or removes urban spots when quiet paths are enabled.
        const path = li === 0 && quietStep[k] === 1
        if (open >= 0 && k > 0 && quietStep[k - 1] !== quietStep[k]) close()
        // A run takes its lane offset once, at its first spot: a walker does not weave.
        if (open < 0) jitter = (jRoll - 0.5) * 2 * STREET.laneJitter
        const fence = side > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left
        const lat = path ? fence + STREET_QUIET.pathBehindFence + jitter * STREET_QUIET.pathJitter : Math.max(STREET.innerMin, lane + jitter)
        // Pressed to the fence only where there is one (not at a crossing's gap, a hill wall's, a platform's).
        if (path && !world.blocked(px[k] - tz[k] * side * fence, pz[k] + tx[k] * side * fence, py[k], STREET_QUIET.fenceProbe)) {
          refused.zone++
          close()
          continue
        }
        const no = refusal(k, t, side, lat)
        if (no === 'solid' || no === 'crossing' || no === 'board' || no === 'surface') {
          refused[no]++
          if (no === 'solid') wallLane[k] = 1
          close()
          continue
        }
        // The middle of a marked car park is a place to walk THROUGH, never to stand or leave a bicycle in (the
        // brief: «en el borde/acera del solar o caminando por él»). Refusing it emptied the lot nearest the cab at
        // Nishiki (revision: 14 figures of ≥ 12 px down to 3); its walkway goes on through it instead.
        const lotMiddle = no === 'lot'
        if (lotMiddle) refused.lot++
        const x = px[k] - tz[k] * side * lat
        const z = pz[k] + tx[k] * side * lat
        const y = groundHeightAt(py[k], lat)
        walkOnly.push(lotMiddle ? 1 : 0)
        // A step aside, either way, asked as the spot was (no die: what the world refuses never shifts a roll).
        // (Only with life, whose adults step aside: `?npclife=off` plans at the published cost.)
        let bits = 0
        const sideStep = STREET_LIFE.sideStep
        const outNo = quietOn ? refusal(k, t, side, lat + sideStep) : 'solid'
        if (outNo === null || outNo === 'lot') bits |= ASIDE_OUT
        if (quietOn && !path && lat - sideStep >= STREET.innerMin) {
          const inNo = refusal(k, t, side, lat - sideStep)
          if (inNo === null || inNo === 'lot') bits |= ASIDE_IN
        }
        asides.push(bits)
        if (kindRoll < STREET.bikeShare && !lotMiddle) {
          // A parked bicycle stands where it is and ends the walkway there.
          close()
          bikes.push(xs.length)
          runs.push(-1)
        } else {
          if (open < 0) {
            open = runStart.length
            runStart.push(xs.length)
          }
          runs.push(open)
        }
        xs.push(x)
        ys.push(y)
        zs.push(z)
        ts.push(t)
        sides.push(side)
        lats.push(side * lat)
        fronts.push(wallInner[k] || wallInner[(k + perLane - 1) % perLane] || wallInner[(k + 1) % perLane] ? 0 : 1)
        quiets.push(quietStep[k])
      }
      close()
      for (let k = 0; k < perLane; k++) wallInner[k] |= wallLane[k]
    }
  }
  // Buckets by arc, for the per-frame search near the eye (and the links below).
  const buckets = Math.max(1, Math.ceil(L / BUCKET_U))
  const counts = new Int32Array(buckets + 1)
  const bucketOf = (t: number) => Math.min(buckets - 1, Math.floor(t * buckets))
  for (const t of ts) counts[bucketOf(t) + 1]++
  for (let b = 0; b < buckets; b++) counts[b + 1] += counts[b]
  const bucketSpots = new Int32Array(ts.length)
  const fill = counts.slice(0, buckets)
  ts.forEach((t, i) => {
    bucketSpots[fill[bucketOf(t)]++] = i
  })
  // What the cab sees of the walkways a file may take (StreetSpots.sight): no die, only the world asked.
  const sight = new Uint8Array(xs.length)
  const veil = new Uint8Array(xs.length)
  const runVeil = new Uint8Array(runStart.length)
  const linkRun = new Int32Array(runStart.length).fill(-1)
  // The children's stretch of each walkway (StreetSpots.kidLo/kidHi): all of it where nothing is veiled.
  const kidLo = new Int32Array(runStart.length)
  const kidHi = Int32Array.from(runLength, (n) => n - 1)
  const linkSpot = new Int32Array(runStart.length).fill(-1)
  const linkEnd = new Uint8Array(runStart.length)
  if (opts.sight ?? GFX.schoolKids) {
    const shortest = fileRunMin(SCHOOL.fileMin)
    const e = new THREE.Vector3()
    // A probe `step` wide every `step` along the line: the band is continuous (a wall a hand thick is not missed).
    const step = 1.2
    // From just past the corridor's fence (a mesh at knee-to-chest height the line passes over; the rails nearer the
    // line) to just short of the body, a probe every `step` of lateral: anything above the line from the eye at `e`
    // (height ey) to a point `h` over spot q's feet?
    const clearTo = (q: number, ey: number, h: number) => {
      const lat = Math.abs(lats[q])
      const ty = ys[q] + h
      for (let l = Math.max(CORRIDOR.fence.left, CORRIDOR.fence.right) + step / 2 + 0.05; l < lat - 0.6; l += step) {
        const f = l / lat
        const x = e.x + (xs[q] - e.x) * f
        const z = e.z + (zs[q] - e.z) * f
        const y = ey + (ty - ey) * f
        // blocked() asks a body's column over a ground: the column standing from the line's height up.
        if (world.blocked(x, z, y - STREET.bodyFrom, step / 2)) return false
      }
      return true
    }
    // Does something LOW cross the line from the eye at `e` (height ey) to a point `h` over spot q's feet? Asked
    // densely (every SCHOOL.veilStep in plan, a probe SCHOOL.veilProbe wide: the band is continuous however oblique
    // the line), from just past the corridor's fence (a mesh the eye sees through; a hedge against it is not) to just
    // short of the body. By lateral steps from 7.65 a spot nearer the line than 8.25 was never asked, and a long
    // oblique line was asked every several units (revision: caps over the corridor hedge at Tokyo's start).
    // blocked() asks a body's column (STREET.bodyFrom to bodyTo over the ground it is given): something crosses the
    // line's height y where the column from y up AND the column down to y both touch it. What reaches SCHOOL.veilTall
    // over the ground (a house, a wall, a roof — whose box the grid takes down to the ground —, the station's canopy
    // the cab stops under, the city's fabric, which the world answers at every height) is not asked: it hides the
    // child whole, or hangs over it.
    // The grid behind the world's `blocked` (ObstacleGridRef.asked), to ask one box at a time (lowAcross). A world
    // without one (the tests' walls) is asked by columns, as before.
    ObstacleGridRef.asked = null
    if (xs.length > 0) world.blocked(xs[0], zs[0], ys[0], STREET.bodyR)
    const lowGrid = ObstacleGridRef.asked as ObstacleGridRef | null
    ObstacleGridRef.asked = null
    // The platforms (PLATFORM_GEOM, City's slab on the station's door side: a group looking along the tangent, its
    // +X the driver's left, i.e. this plan's side −1): a slab PLATFORM_GEOM.top over the rail the line to a child
    // beyond a station passes over (revision: caps over Tokyo's platform on the approach at 8:00). Not in the grid:
    // the corridor mask drops what stands where no spot is.
    const plat: { x: number; y: number; z: number; tx: number; tz: number; side: number; t: number }[] = []
    for (let k = 0; k < n; k++) {
      const P = track.pointAt(markers[k], new THREE.Vector3())
      const T = track.tangentAt(markers[k], new THREE.Vector3())
      T.y = 0
      T.normalize()
      plat.push({ x: P.x, y: P.y, z: P.z, tx: T.x, tz: T.z, side: STATIONS[k]?.doorSide === 'left' ? -1 : 1, t: markers[k] })
    }
    const platReach = (SCHOOL.veilFar + PLATFORM_GEOM.len) / L
    // Over a platform, the line from the eye at `e` (height ey) to heights h (the body) and hc (the cap) over spot q's
    // feet: does the slab hide the body along veilRun probes while the cap clears it? (Hidden whole: allowed.)
    const platformHides = (q: number, ey: number, h: number, hc: number) => {
      for (const k of plat) {
        if (Math.abs(wrapDelta(ts[q], k.t)) > platReach) continue
        // Station-local along (a) and across (l, positive on the platform's side) at both ends of the line.
        const ax = e.x - k.x, az = e.z - k.z, bx = xs[q] - k.x, bz = zs[q] - k.z
        const a0 = ax * k.tx + az * k.tz, a1 = bx * k.tx + bz * k.tz
        const l0 = k.side * (-ax * k.tz + az * k.tx), l1 = k.side * (-bx * k.tz + bz * k.tx)
        let f0 = 0, f1 = 1
        const clip = (v0: number, v1: number, lo: number, hi: number) => {
          const d = v1 - v0
          if (Math.abs(d) < 1e-9) {
            if (v0 < lo || v0 > hi) f1 = -1
            return
          }
          const u = (lo - v0) / d, w = (hi - v0) / d
          f0 = Math.max(f0, Math.min(u, w))
          f1 = Math.min(f1, Math.max(u, w))
        }
        clip(a0, a1, -PLATFORM_GEOM.len / 2, PLATFORM_GEOM.len / 2)
        clip(l0, l1, PLATFORM_GEOM.inner, PLATFORM_GEOM.outer)
        if (f1 <= f0) continue
        const top = k.y + PLATFORM_GEOM.top
        const yAt = (f: number, hh: number) => ey + (ys[q] + hh - ey) * f
        // The cap clears the slab over its whole crossing (lines are straight: the ends say it), or nothing shows.
        if (Math.min(yAt(f0, hc), yAt(f1, hc)) < top) continue
        // The body's line under the top along at least veilRun probes' worth of plan.
        const y0 = yAt(f0, h), y1 = yAt(f1, h)
        let g0 = f0, g1 = f1
        if (y0 >= top && y1 >= top) continue
        if (y0 >= top) g0 = f0 + ((f1 - f0) * (y0 - top)) / (y0 - y1)
        else if (y1 >= top) g1 = f0 + ((f1 - f0) * (y0 - top)) / (y0 - y1)
        const plan = Math.hypot(xs[q] - e.x, zs[q] - e.z)
        if ((g1 - g0) * plan >= SCHOOL.veilRun * SCHOOL.veilStep) return true
      }
      return false
    }
    // Does something LOW cross the line from the eye at `e` (height ey) to a point `h` over spot q's feet, while the
    // line to its cap (`hc`) passes over it? Asked densely (every SCHOOL.veilStep in plan, a probe SCHOOL.veilProbe
    // wide: the band is continuous however oblique the line), from the ballast's foot (CORRIDOR: nothing stands
    // inside it; without a grid, from past the corridor's fence) to just short of the body. The corridor's fence is
    // asked too: its rail hides no body (a box hides a line only if it also reaches down to the feet's line there),
    // its curb does where the ground falls away behind it (revision: Tokyo's start, children 0.48 under the rail
    // seen from the cap down to the chest over the curb, 3 of 3 loads). By lateral steps from 7.65 a spot nearer
    // the line than 8.25 was never asked, and a long oblique line was asked every several units (revision: caps over
    // the corridor hedge at Tokyo's start). Low: one box across the line (ObstacleGridRef.lowAcross) whose top is under
    // the cap's line there and under SCHOOL.veilTall over the ground; what is taller hides the cap too (a child
    // hidden whole is allowed). Without a grid, by columns: what crosses the line's height y has the column from y
    // up AND the column down to y touching it, and nothing at SCHOOL.veilTall over the ground.
    // One box across height y at (x, z) whose top is under `under` (with the grid), or by columns (without).
    const lowAt = (x: number, z: number, y: number, under: number, ground: number) =>
      lowGrid
        ? lowGrid.lowAcross(x, z, y, SCHOOL.veilProbe, under)
        : world.blocked(x, z, y - STREET.bodyFrom, SCHOOL.veilProbe) &&
          world.blocked(x, z, y - STREET.bodyTo, SCHOOL.veilProbe) &&
          !world.blocked(x, z, ground + SCHOOL.veilTall - STREET.bodyFrom, SCHOOL.veilProbe)
    // The probes of one line, where the loop that walked it put them (s from its start, += SCHOOL.veilStep, under
    // `to`: the very sums), and what each answered (−1 not asked yet). The answer is whether veilRun probes IN A ROW
    // answer the same bit — wherever along the line —, so not every probe need be asked: every such run holds
    // exactly one probe whose index is veilRun − 1 modulo veilRun. Those are asked; round one that answers, its
    // neighbours (revision: the veil asked the grid 1.2 M times a load, 97 % of them for nothing — 60 % of the
    // plan's time).
    let probeS = new Float64Array(256)
    let probeBits = new Int8Array(256)
    let probeN = 0
    const lineProbes = (s0: number, to: number) => {
      probeN = 0
      for (let s = s0; s < to; s += SCHOOL.veilStep) {
        if (probeN === probeS.length) {
          const grown = new Float64Array(probeN * 2)
          grown.set(probeS)
          probeS = grown
          probeBits = new Int8Array(probeN * 2)
        }
        probeS[probeN++] = s
      }
      probeBits.fill(-1, 0, probeN)
    }
    // The line asked: from the eye at `e` (height ey) to spot q, `len` long in plan; the waist's and the feet's
    // heights over its feet (crossesLow) or the cap's and the feet's (capHidden), the cap's for `under`.
    let lq = 0, ley = 0, llen = 1, la = 0, lb = 0, lc = 0, lcap = false
    const probeAt = (k: number) => {
      if (probeBits[k] >= 0) return probeBits[k]
      const f = probeS[k] / llen
      const x = e.x + (xs[lq] - e.x) * f
      const z = e.z + (zs[lq] - e.z) * f
      const ya = ley + (la - ley) * f
      const yb = ley + (lb - ley) * f
      let bits: number
      if (lcap) {
        // (The cap's line crossed by something that reaches down to the feet's line: a rail hides no child.)
        bits = lowGrid!.lowAcrossBoth(x, z, ya, yb, SCHOOL.veilProbe, Infinity) & 1
      } else {
        const ground = e.y + (ys[lq] - e.y) * f
        const under = Math.min(ley + (lc - ley) * f, ground + SCHOOL.veilTall)
        bits = lowGrid
          ? lowGrid.lowAcrossBoth(x, z, ya, yb, SCHOOL.veilProbe, under)
          : (lowAt(x, z, ya, under, ground) ? 1 : 0) | (lowAt(x, z, yb, under, ground) ? 2 : 0)
      }
      probeBits[k] = bits
      return bits
    }
    // veilRun probes in a row answering `bit` (1 or 2), anywhere on the line?
    const inARow = (bit: number) => probesInARow(probeN, SCHOOL.veilRun, bit, probeAt)
    const crossesLow = (q: number, ey: number, hw: number, hf: number, hc: number) => {
      const lat = Math.abs(lats[q])
      const fromLat = lowGrid
        ? SCHOOL.veilFrom
        : (lats[q] > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left) + SCHOOL.veilProbe + 0.15
      if (lat <= fromLat) return false
      // The two lines of the body (waist, feet) asked at the same probes: one pass.
      const tc = ys[q] + hc
      const len = Math.hypot(xs[q] - e.x, zs[q] - e.z)
      const to = len - SCHOOL.veilProbe - 0.25
      lineProbes((fromLat / lat) * len, to)
      lq = q
      ley = ey
      llen = len
      la = ys[q] + hw
      lb = ys[q] + hf
      lc = tc
      lcap = false
      // (A post or a rail the line passes by hides no body: what hides one stays across the line veilRun probes.)
      if (!inARow(1) && !inARow(2)) return false
      return !lowGrid || !capHidden(q, ey, tc, fromLat, lat, len, to)
    }
    // With the grid: is the line to the cap crossed too (anything across it veilRun probes in a row)? Then from this
    // eye nothing of the child shows over the low thing either — hidden whole, which is allowed (revision: of 360
    // walkways veiled, 198 by an eye that, asked in the real scene, saw nothing of the child at all).
    const capHidden = (q: number, ey: number, tc: number, fromLat: number, lat: number, len: number, to: number) => {
      lineProbes((fromLat / lat) * len, to)
      lq = q
      ley = ey
      llen = len
      la = tc
      lb = ys[q] + SCHOOL.veilFeet
      lcap = true
      return inARow(1)
    }
    for (let r = 0; r < runStart.length; r++) {
      if (runLength[r] < shortest && !(runLength[r] >= SCHOOL.gatherRun && Math.abs(lats[runStart[r]]) <= SCHOOL.gatherLat)) continue
      // Every other spot is asked (a walkway is read as a whole), its neighbour takes its answer: a third of the cost.
      for (let q = runStart[r]; q < runStart[r] + runLength[r]; q += 2) {
        let seen = 0
        for (const D of SCHOOL.sightEyes) {
          track.pointAt((((ts[q] - D / L) % 1) + 1) % 1, e)
          if (clearTo(q, e.y + BOARD_SIGHT.eyeY, SCHOOL.sightY)) seen++
        }
        sight[q] = seen
        if (q + 1 < runStart[r] + runLength[r]) sight[q + 1] = seen
      }
      // Seen whole or not at all (SCHOOL.veil*): every spot, from every eye, something low across the line to its
      // waist or its feet while its cap clears it is one too many — over it the cap shows. Behind what is taller (a
      // house, a wall) the child is not seen at all, which is allowed (revision: veiling on whatever hid the waist,
      // the city's fabric and the canopies included, left Fukuoka, Fushimi-inari and Dotonbori without a single
      // schoolchild). Every spot of a file's walkway is asked: the children keep to its longest unveiled stretch
      // (kidLo…kidHi), the rest is the grown-ups' (revision: veiling the whole walkway on its first veiled spot left
      // Hiroshima and Fushimi-inari without a child). A gathering stretch is short: one veiled spot is no child's.
      const gather = runLength[r] < shortest
      let veiled = false
      for (let q = runStart[r]; q < runStart[r] + runLength[r] && !(gather && veiled); q++) {
        for (let D = SCHOOL.veilNear; D <= SCHOOL.veilFar; D += SCHOOL.veilEvery) {
          if (D < Math.abs(lats[q])) continue
          track.pointAt((((ts[q] - D / L) % 1) + 1) % 1, e)
          const ey = e.y + BOARD_SIGHT.eyeY
          // The body is its waist and its feet (SCHOOL.veilWaist, veilFeet): either hidden under a cap that shows.
          if (
            platformHides(q, ey, SCHOOL.veilFeet, SCHOOL.veilCap) ||
            crossesLow(q, ey, SCHOOL.veilWaist, SCHOOL.veilFeet, SCHOOL.veilCap)
          ) {
            veil[q] = 1
            runVeil[r] = 1
            veiled = true
            break
          }
        }
      }
      // The children's stretch: the longest run of unveiled spots (the first such, on a tie).
      let best = 0
      let bestAt = 0
      let at = 0
      for (let k = 0; k <= runLength[r]; k++) {
        if (k < runLength[r] && !veil[runStart[r] + k]) continue
        if (k - at > best) {
          best = k - at
          bestAt = at
        }
        at = k + 1
      }
      kidLo[r] = best > 0 ? bestAt : 0
      kidHi[r] = best > 0 ? bestAt + best - 1 : -1
    }
    // Where a gathering stretch's children may set off for (SCHOOL.link*): from one of its ends, straight across
    // ground asked as a spot is (no wall, crossing, board sightline, field, bicycle), to the nearest spot of a
    // walkway long enough for a file. No die.
    const bikeAt = new Uint8Array(xs.length)
    for (const b of bikes) bikeAt[b] = 1
    // Candidates and neighbours from the arc buckets round the end (a reach in world units is more arc on a curve's
    // inside: twice it, and a bucket more). In plan order, as reading the whole plan was (revision: +200 ms a load).
    const reachB = Math.min(buckets >> 1, Math.ceil((2 * SCHOOL.linkReach) / BUCKET_U) + 1)
    const near: number[] = []
    const nearAt = (e: number) => {
      near.length = 0
      const c = bucketOf(ts[e])
      for (let o = -reachB; o <= reachB; o++) {
        const b = (((c + o) % buckets) + buckets) % buckets
        for (let q = counts[b]; q < counts[b + 1]; q++) near.push(bucketSpots[q])
        if (buckets === 1) break
      }
      near.sort((u, v) => u - v)
      let w = 0
      for (let q = 0; q < near.length; q++) if (q === 0 || near[q] !== near[q - 1]) near[w++] = near[q]
      near.length = w
    }
    for (let r = 0; r < runStart.length; r++) {
      const a = runStart[r]
      const len = runLength[r]
      if (len >= shortest || len < SCHOOL.gatherRun || Math.abs(lats[a]) > SCHOOL.gatherLat || runVeil[r]) continue
      let best: number = SCHOOL.linkReach
      for (let end = 0; end < 2; end++) {
        const e = end === 0 ? a : a + len - 1
        nearAt(e)
        for (const k of near) {
          const rk = runs[k]
          // (Never to a walkway where only a child's head would show: SCHOOL.veil*.)
          // (Onto its children's stretch only, kidLo…kidHi, long enough for a file.)
          if (rk < 0 || rk === r || kidHi[rk] - kidLo[rk] + 1 < shortest || sides[k] !== sides[e] || quiets[k] !== quiets[e]) continue
          const at = k - runStart[rk]
          if (at < kidLo[rk] || at > kidHi[rk]) continue
          const d = Math.hypot(xs[k] - xs[e], zs[k] - zs[e])
          if (d >= best || d < 0.5) continue
          // Room on the walkway past that spot for the whole group, the last of them still crossing (setOff).
          if (Math.max(at - kidLo[rk], kidHi[rk] - at) * STREET.pitch < (SCHOOL.gatherMax - 1) * SCHOOL.gap + d + SCHOOL.gap) continue
          // The step off the stretch goes on the way it was going (never back through the group): out past its end.
          const ax = xs[e] - xs[end === 0 ? Math.min(a + 1, a + len - 1) : Math.max(a, a + len - 2)]
          const az = zs[e] - zs[end === 0 ? Math.min(a + 1, a + len - 1) : Math.max(a, a + len - 2)]
          if (ax * (xs[k] - xs[e]) + az * (zs[k] - zs[e]) < 0) continue
          let ok = true
          const steps = Math.ceil(d / SCHOOL.linkProbe)
          for (let j = 1; j < steps && ok; j++) {
            const f = j / steps
            const x = xs[e] + (xs[k] - xs[e]) * f
            const z = zs[e] + (zs[k] - zs[e]) * f
            const y = ys[e] + (ys[k] - ys[e]) * f
            for (const [cx, cz] of world.crossings) if (Math.hypot(x - cx, z - cz) < STREET.crossingClear) ok = false
            if (!ok || inBoardSightlineRef(world.boards, x, z, STREET.bodyR) || world.blocked(x, z, y, STREET.bodyR)) ok = false
            if (ok && world.ground && !groundWalkable(world.ground(x, z, ts[e] + (ts[k] - ts[e]) * f, lats[e] + (lats[k] - lats[e]) * f))) ok = false
          }
          // Nobody walks through a parked bicycle.
          for (const b of bikes) if (ok && segDist2(xs[b], zs[b], xs[e], zs[e], xs[k], zs[k]) < (STREET.bodyR * 2) ** 2) ok = false
          // Nor through another walkway's people (revision: a group crossing passed 0.42 u from a child of another
          // group waiting on its stretch): the step keeps SCHOOL.linkClear from every other walkway's spots and
          // the line between them.
          const c2 = SCHOOL.linkClear * SCHOOL.linkClear
          for (let qi = 0; qi < near.length && ok; qi++) {
            const q = near[qi]
            const rq = runs[q]
            if (rq < 0 || rq === r || rq === rk) continue
            if (segDist2(xs[q], zs[q], xs[e], zs[e], xs[k], zs[k]) < c2) ok = false
            else if (q + 1 < xs.length && runs[q + 1] === rq && segSegDist2(xs[q], zs[q], xs[q + 1], zs[q + 1], xs[e], zs[e], xs[k], zs[k]) < c2) ok = false
          }
          if (!ok) continue
          best = d
          linkRun[r] = rk
          linkSpot[r] = k
          linkEnd[r] = end
        }
      }
    }
  }
  const bucketQuiet = new Uint8Array(buckets)
  const bucketZone = new Int16Array(buckets)
  for (let b = 0; b < buckets; b++) {
    bucketZone[b] = zoneOfT(markers, (b + 0.5) / buckets)
    bucketQuiet[b] = quietZone[bucketZone[b]] ? 1 : 0
  }
  const bucketFront = new Uint8Array(buckets)
  for (let b = 0; b < buckets; b++) {
    for (let q = counts[b]; q < counts[b + 1] && !bucketFront[b]; q++) if (fronts[bucketSpots[q]]) bucketFront[b] = 1
  }
  return {
    count: xs.length,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    z: Float32Array.from(zs),
    t: Float32Array.from(ts),
    side: Int8Array.from(sides),
    lateral: Float32Array.from(lats),
    run: Int32Array.from(runs),
    bikes: Int32Array.from(bikes),
    runStart: Int32Array.from(runStart),
    runLength: Int32Array.from(runLength),
    runCount: runStart.length,
    bucketStart: counts,
    bucketSpots,
    buckets,
    refused,
    walkOnly: Uint8Array.from(walkOnly),
    front: Uint8Array.from(fronts),
    quiet: Uint8Array.from(quiets),
    bucketQuiet,
    bucketZone,
    bucketFront,
    aside: Uint8Array.from(asides),
    sight,
    veil,
    kidLo,
    kidHi,
    linkRun,
    linkSpot,
    linkEnd,
  }
}

function perLaneOf(L: number): number {
  return Math.floor(L / STREET.pitch)
}

export class ObstacleGridRef {
  static readonly CELL = 4
  /**
   * Where the corridor mask asks for it (StreetCorridorMask.fine: the quiet
   * zones' paths), a triangle of the railway's own long pieces
   * (STREET_FINE_GROUPS: the corridor fence, the hill walls) wider than this in plan keeps its
   * triangle too, and a body is blocked by it only within reach of the
   * triangle itself, not of its box: the corridor fence's 20 u rail
   * on a diagonal stretch is one box 14 u square, which closed the whole path
   * behind it (revision: «Karuizawa y Kōyasan, nadie a ninguna hora»). What
   * asks only for the hard ones (the 袖看板, the pools of light,
   * `blocked(…, hardOnly)`) still meets a hill wall's box: it sees the grid
   * it always saw.
   */
  static readonly FINE = 0.5
  /**
   * Floats per box: x0, x1, y0, y1, z0, z1, kind (0 hard, 1 soft; ±(2 + i): soft / hard, a body decided by its
   * plan triangle i), and its plan shape's index in `shapes` (lowAcross only).
   */
  static readonly STRIDE = 8
  private readonly minX: number
  private readonly minZ: number
  private readonly cols: number
  private readonly rows: number
  private readonly start: Int32Array
  private readonly boxes: Float32Array
  /** Plan triangles (ax, az, bx, bz, cx, cz) of the boxes of kind ≥ 2 (ObstacleGridRef.FINE). */
  private readonly tris: Float32Array
  /**
   * Every box's plan shape, four corners (x, z) in order: a triangle's three (its last repeated), an instance's
   * rectangle. Only lowAcross reads it: `blocked` answers by the boxes as it always did.
   */
  private readonly shapes: Float32Array
  /**
   * lowAcross's own order of each cell's boxes, by their top (ascending), built the first time the veil asks the
   * cell: it reads only the boxes whose top lies between the line's height and `under` (revision: of 25 M boxes the
   * veil read on a load, 22 M were above `under` or under the line). The answer is an OR over the boxes, so their
   * order does not change it.
   */
  private lowRef: Int32Array | null = null
  private lowTop: Float32Array | null = null
  private lowReady: Uint8Array | null = null
  readonly boxCount: number

  /**
   * `near(x, z)` says whether a box there can matter at all (a coarse corridor
   * mask); everything else is dropped before it is stored. `soft(mesh)` marks
   * what a body cannot walk through but light can lie under (a hedge, a
   * shrub): `blocked(…, hardOnly)` skips it.
   */
  constructor(meshes: readonly THREE.Mesh[], near: StreetCorridorMask, soft: (mesh: THREE.Mesh) => boolean = () => false) {
    const list: number[] = []
    const fine = near.fine
    const tris: number[] = []
    const shapes: number[] = []
    const m = new THREE.Matrix4()
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false)
      const kind = soft(mesh) ? 1 : 0
      // Only the railway's own long pieces keep their triangles (the corridor fence, the hill walls).
      let group: unknown = undefined
      // (A mesh takes its group from the nearest ancestor that declares one, as Game reads it.)
      for (let a: THREE.Object3D | null = mesh; fine && a && group === undefined; a = a.parent) group = a.userData.semanticGroup
      const thin = !!fine && STREET_FINE_GROUPS.test((group as string) ?? '')
      const geo = mesh.geometry
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        const inst = mesh as THREE.InstancedMesh
        if (!geo.boundingBox) geo.computeBoundingBox()
        // Each instance's box by its centre and the absolute matrix (Arvo): six numbers, not eight corners.
        const bb = geo.boundingBox!
        const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2
        const hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2
        const world = inst.matrixWorld
        const identity = world.equals(IDENTITY)
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, m)
          if (!identity) m.premultiply(world)
          const e = m.elements
          const X = e[0] * cx + e[4] * cy + e[8] * cz + e[12]
          const Z = e[2] * cx + e[6] * cy + e[10] * cz + e[14]
          if (!near(X, Z)) continue
          const Y = e[1] * cx + e[5] * cy + e[9] * cz + e[13]
          const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz
          const ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz
          const ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz
          // An upright box in plan: its rectangle (the up axis's lean pads both sides).
          const pad = Math.hypot(e[4], e[6]) * hy
          const ul = Math.hypot(e[0], e[2]) * hx, vl = Math.hypot(e[8], e[10]) * hz
          const ku = ul > 0 ? (ul + pad) / ul : 1, kv = vl > 0 ? (vl + pad) / vl : 1
          const ux = e[0] * hx * ku, uz = e[2] * hx * ku, vx = e[8] * hz * kv, vz = e[10] * hz * kv
          const shape = shapes.length / 8
          shapes.push(X - ux - vx, Z - uz - vz, X + ux - vx, Z + uz - vz, X + ux + vx, Z + uz + vz, X - ux + vx, Z - uz + vz)
          if (thin && Math.max(ex, ez) * 2 > ObstacleGridRef.FINE && fine!(X, Z)) {
            // …as two triangles.
            const sign = kind === 1 ? 1 : -1
            list.push(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, sign * (2 + tris.length / 6), shape)
            tris.push(X - ux - vx, Z - uz - vz, X + ux - vx, Z + uz - vz, X + ux + vx, Z + uz + vz)
            list.push(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, sign * (2 + tris.length / 6), shape)
            tris.push(X - ux - vx, Z - uz - vz, X + ux + vx, Z + uz + vz, X - ux + vx, Z - uz + vz)
          } else list.push(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, kind, shape)
        }
        continue
      }
      const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined
      if (!pos) continue
      const idx = geo.getIndex()
      const triCount = idx ? idx.count / 3 : pos.count / 3
      // Raw arrays and the matrix's own numbers: this loop sees every triangle
      // of the strip, the edges and the kits (≈ 10⁵), once, at load.
      const P = pos.array as ArrayLike<number>
      const stride = (pos as THREE.BufferAttribute & { data?: { stride: number } }).data ? -1 : pos.itemSize
      const I = idx ? (idx.array as ArrayLike<number>) : null
      const e = mesh.matrixWorld.elements
      const tx = new Float64Array(3)
      const ty = new Float64Array(3)
      const tz = new Float64Array(3)
      for (let f = 0; f < triCount; f++) {
        for (let c = 0; c < 3; c++) {
          const vi = I ? I[f * 3 + c] : f * 3 + c
          let px: number, py: number, pz: number
          if (stride > 0) {
            px = P[vi * stride]
            py = P[vi * stride + 1]
            pz = P[vi * stride + 2]
          } else {
            px = pos.getX(vi)
            py = pos.getY(vi)
            pz = pos.getZ(vi)
          }
          tx[c] = e[0] * px + e[4] * py + e[8] * pz + e[12]
          ty[c] = e[1] * px + e[5] * py + e[9] * pz + e[13]
          tz[c] = e[2] * px + e[6] * py + e[10] * pz + e[14]
        }
        const x0 = Math.min(tx[0], tx[1], tx[2])
        const x1 = Math.max(tx[0], tx[1], tx[2])
        const z0 = Math.min(tz[0], tz[1], tz[2])
        const z1 = Math.max(tz[0], tz[1], tz[2])
        if (!near((x0 + x1) / 2, (z0 + z1) / 2)) continue
        let y0 = Math.min(ty[0], ty[1], ty[2])
        const y1 = Math.max(ty[0], ty[1], ty[2])
        // A roof, a flat top or a soffit: what it covers is solid down to the
        // ground (a body inside a house touches none of its walls' slabs).
        // Walls keep their own height: a sign hanging above the pavement does
        // not close the pavement under it.
        const ax = tx[1] - tx[0], ay = ty[1] - ty[0], az = tz[1] - tz[0]
        const bx = tx[2] - tx[0], by = ty[2] - ty[0], bz = tz[2] - tz[0]
        const nx = ay * bz - az * by
        const ny = az * bx - ax * bz
        const nz = ax * by - ay * bx
        const len = Math.hypot(nx, ny, nz)
        if (len > 1e-9 && Math.abs(ny) / len > 0.5) y0 = -Infinity
        // A wall that starts above any walked ground's head height cannot touch a body (the walked zones lie within a few units of 0).
        else if (y0 > STREET.wallSkipAbove) continue
        const shape = shapes.length / 8
        shapes.push(tx[0], tz[0], tx[1], tz[1], tx[2], tz[2], tx[2], tz[2])
        if (thin && Math.max(x1 - x0, z1 - z0) > ObstacleGridRef.FINE && fine!((x0 + x1) / 2, (z0 + z1) / 2)) {
          // Its box finds it, its plan decides: kind ±(2 + its index in `tris`), + soft, − hard (hardOnly keeps the box).
          list.push(x0, x1, y0, y1, z0, z1, (kind === 1 ? 1 : -1) * (2 + tris.length / 6), shape)
          tris.push(tx[0], tz[0], tx[1], tz[1], tx[2], tz[2])
        } else list.push(x0, x1, y0, y1, z0, z1, kind, shape)
      }
    }
    const B = ObstacleGridRef.STRIDE
    const count = list.length / B
    this.boxCount = count
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    for (let i = 0; i < count; i++) {
      minX = Math.min(minX, list[i * B])
      maxX = Math.max(maxX, list[i * B + 1])
      minZ = Math.min(minZ, list[i * B + 4])
      maxZ = Math.max(maxZ, list[i * B + 5])
    }
    if (count === 0) {
      minX = minZ = 0
      maxX = maxZ = 1
    }
    const C = ObstacleGridRef.CELL
    this.minX = minX
    this.minZ = minZ
    this.cols = Math.max(1, Math.ceil((maxX - minX) / C) + 1)
    this.rows = Math.max(1, Math.ceil((maxZ - minZ) / C) + 1)
    const cells = this.cols * this.rows
    const counts = new Int32Array(cells + 1)
    const span = (i: number, f: (cell: number) => void) => {
      const cx0 = Math.floor((list[i * B] - minX) / C)
      const cx1 = Math.floor((list[i * B + 1] - minX) / C)
      const cz0 = Math.floor((list[i * B + 4] - minZ) / C)
      const cz1 = Math.floor((list[i * B + 5] - minZ) / C)
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) f(cz * this.cols + cx)
    }
    for (let i = 0; i < count; i++) span(i, (c) => counts[c + 1]++)
    for (let c = 0; c < cells; c++) counts[c + 1] += counts[c]
    const fill = counts.slice(0, cells)
    const refs = new Int32Array(counts[cells])
    for (let i = 0; i < count; i++) span(i, (c) => (refs[fill[c]++] = i))
    this.start = counts
    // Store the boxes in reference order: one lookup reads contiguous memory.
    const boxes = new Float32Array(refs.length * B)
    for (let r = 0; r < refs.length; r++) for (let k = 0; k < B; k++) boxes[r * B + k] = list[refs[r] * B + k]
    this.boxes = boxes
    this.tris = Float32Array.from(tris)
    this.shapes = Float32Array.from(shapes)
  }

  /** Is (x, z) within r of plan shape `i` of `shapes` (a convex quad, or a triangle with its last corner twice)? */
  private nearShape(i: number, x: number, z: number, r: number): boolean {
    const S = this.shapes
    const o = i * 8
    let pos = 0
    let neg = 0
    const r2 = r * r
    for (let k = 0; k < 4; k++) {
      const ax = S[o + k * 2], az = S[o + k * 2 + 1]
      const bx = S[o + ((k + 1) % 4) * 2], bz = S[o + ((k + 1) % 4) * 2 + 1]
      const c = (bx - ax) * (z - az) - (bz - az) * (x - ax)
      if (c > 0) pos++
      else if (c < 0) neg++
      if (segDist2(x, z, ax, az, bx, bz) <= r2) return true
    }
    return (pos === 0 || neg === 0) && pos + neg > 0
  }

  /**
   * The grid the last `blocked` call asked. planStreetSpots finds through it
   * the grid behind a StreetWorld's `blocked` (Game's asks the grid first),
   * so the veil can ask one box at a time (lowAcross); a world without one
   * (the tests' walls) keeps the column test. Read and cleared at once.
   */
  static asked: ObstacleGridRef | null = null

  /**
   * Does ONE stored box (soft or hard) span height `y` at (x, z) within r,
   * its top under `under`? The veil's «something low across the line»
   * (StreetSpots.veil). `blocked` answers a body's column, so a box above the
   * line and another below it — the corridor fence's rail and plinth, whose
   * boxes on a curve are many units wide — answered as one across it
   * (revision: 56 of 146 veiled walkways in Tokyo, Nagoya, Hiroshima and
   * Fukuoka were veiled by that pair alone, the children seen whole).
   */
  lowAcross(x: number, z: number, y: number, r: number, under: number): boolean {
    return this.lowAcrossBoth(x, z, y, y, r, under) !== 0
  }

  /**
   * lowAcross at two heights in one walk of the grid (the veil asks a body's
   * waist and feet at every probe): bit 2 for `yb` (the lower line), bit 1
   * for `ya` from a box that also reaches down to `yb` — what crosses the
   * waist's line and not the feet's (a fence's rail, a sign's bottom) leaves
   * the body under it in view.
   */
  lowAcrossBoth(x: number, z: number, ya: number, yb: number, r: number, under: number): number {
    const lo = Math.min(ya, yb)
    const hi = Math.max(ya, yb)
    let bits = 0
    const C = ObstacleGridRef.CELL
    const cx0 = Math.floor((x - r - this.minX) / C)
    const cx1 = Math.floor((x + r - this.minX) / C)
    const cz0 = Math.floor((z - r - this.minZ) / C)
    const cz1 = Math.floor((z + r - this.minZ) / C)
    if (!this.lowReady) {
      this.lowRef = new Int32Array(this.start[this.start.length - 1])
      this.lowTop = new Float32Array(this.lowRef.length)
      this.lowReady = new Uint8Array(this.start.length - 1)
    }
    const ready = this.lowReady
    const ref = this.lowRef!
    const top = this.lowTop!
    for (let cz = cz0; cz <= cz1; cz++) {
      if (cz < 0 || cz >= this.rows) continue
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cx < 0 || cx >= this.cols) continue
        const c = cz * this.cols + cx
        const s0 = this.start[c]
        const s1 = this.start[c + 1]
        if (s0 === s1) continue
        if (!ready[c]) this.sortLow(c)
        // The first box whose top reaches the line's lower height (binary search), up to the first at `under`.
        let a = s0
        let e = s1
        while (a < e) {
          const m = (a + e) >> 1
          if (top[m] < lo) a = m + 1
          else e = m
        }
        for (let i = a; i < s1; i++) {
          const y1 = top[i]
          if (y1 >= under) break
          const b = ref[i] * ObstacleGridRef.STRIDE
          const y0 = this.boxes[b + 2]
          if (hi < y0) continue
          const got = (ya >= y0 && ya <= y1 && yb >= y0 ? 1 : 0) | (yb >= y0 && yb <= y1 ? 2 : 0)
          if ((got & ~bits) === 0) continue
          if (x + r < this.boxes[b] || x - r > this.boxes[b + 1]) continue
          if (z + r < this.boxes[b + 4] || z - r > this.boxes[b + 5]) continue
          // (Its plan shape, not its box: a diagonal low wall's box is many units wider than the wall.)
          if (!this.nearShape(this.boxes[b + 7], x, z, r)) continue
          bits |= got
          if (bits === 3) return 3
        }
      }
    }
    return bits
  }

  /** Cell c's boxes into lowRef/lowTop by their top, ascending (lowAcrossBoth; once per cell, at load). */
  private sortLow(c: number) {
    const s0 = this.start[c]
    const s1 = this.start[c + 1]
    const ref = this.lowRef!
    const top = this.lowTop!
    // Insertion sort: a cell holds a few dozen boxes.
    for (let k = s0; k < s1; k++) {
      const y1 = this.boxes[k * ObstacleGridRef.STRIDE + 3]
      let i = k
      while (i > s0 && top[i - 1] > y1) {
        top[i] = top[i - 1]
        ref[i] = ref[i - 1]
        i--
      }
      top[i] = y1
      ref[i] = k
    }
    this.lowReady![c] = 1
  }

  /** Is (x, z) within r of triangle `i` of `tris`, in plan? */
  private nearTri(i: number, x: number, z: number, r: number): boolean {
    const T = this.tris
    const o = i * 6
    const ax = T[o], az = T[o + 1], bx = T[o + 2], bz = T[o + 3], cx = T[o + 4], cz = T[o + 5]
    const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax)
    const d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx)
    const d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx)
    if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) {
      if (d1 !== 0 || d2 !== 0 || d3 !== 0) return true
    }
    const r2 = r * r
    return segDist2(x, z, ax, az, bx, bz) <= r2 || segDist2(x, z, bx, bz, cx, cz) <= r2 || segDist2(x, z, cx, cz, ax, az) <= r2
  }

  /**
   * Does a body column of radius r on ground y at (x, z) touch a stored box
   * (only the hard ones — walls, not hedges — with `hardOnly`; from `from`
   * over the ground up to head height: from 1.6, a wall but not a garden fence)?
   */
  blocked(x: number, z: number, y: number, r: number, hardOnly = false, from: number = STREET.bodyFrom): boolean {
    ObstacleGridRef.asked = this
    const C = ObstacleGridRef.CELL
    const y0 = y + from
    const y1 = y + STREET.bodyTo
    const cx0 = Math.floor((x - r - this.minX) / C)
    const cx1 = Math.floor((x + r - this.minX) / C)
    const cz0 = Math.floor((z - r - this.minZ) / C)
    const cz1 = Math.floor((z + r - this.minZ) / C)
    for (let cz = cz0; cz <= cz1; cz++) {
      if (cz < 0 || cz >= this.rows) continue
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cx < 0 || cx >= this.cols) continue
        const c = cz * this.cols + cx
        for (let k = this.start[c]; k < this.start[c + 1]; k++) {
          const b = k * ObstacleGridRef.STRIDE
          if (hardOnly && this.boxes[b + 6] > 0) continue
          if (x + r < this.boxes[b] || x - r > this.boxes[b + 1]) continue
          if (z + r < this.boxes[b + 4] || z - r > this.boxes[b + 5]) continue
          if (y1 < this.boxes[b + 2] || y0 > this.boxes[b + 3]) continue
          const kind = this.boxes[b + 6]
          if (kind >= 2 && !this.nearTri(kind - 2, x, z, r)) continue
          // A hard one answers hardOnly (the 袖看板, the pools of light) by its box, as it always did.
          if (kind <= -2 && !hardOnly && !this.nearTri(-kind - 2, x, z, r)) continue
          return true
        }
      }
    }
    return false
  }

  /**
   * Does the segment a → b pass through a stored box (soft ones too: a hedge
   * hides)? The first `skipNear` units from a are not asked: a roof's box
   * reaches down to the ground (see the constructor), so the canopy over a
   * stopped cab or a platform camera would hide the whole street. For the
   * dev report's line of sight (≤ 1 Hz), never inside the frame.
   */
  sightBlocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number, skipNear = 8): boolean {
    const C = ObstacleGridRef.CELL
    const dx = bx - ax
    const dy = by - ay
    const dz = bz - az
    const len = Math.hypot(dx, dy, dz)
    if (len <= skipNear) return false
    const t0 = skipNear / len
    const steps = Math.ceil(len / (C * 0.5))
    let lastCell = -1
    for (let k = 0; k <= steps; k++) {
      const t = t0 + ((1 - t0) * k) / steps
      const cx = Math.floor((ax + dx * t - this.minX) / C)
      const cz = Math.floor((az + dz * t - this.minZ) / C)
      if (cx < 0 || cx >= this.cols || cz < 0 || cz >= this.rows) continue
      const c = cz * this.cols + cx
      if (c === lastCell) continue
      lastCell = c
      for (let q = this.start[c]; q < this.start[c + 1]; q++) {
        const o = q * ObstacleGridRef.STRIDE
        // Slab test of the segment's [t0, 1] against the box.
        let lo = t0
        let hi = 1
        const B = this.boxes
        const axes = 3
        let miss = false
        for (let a = 0; a < axes && !miss; a++) {
          const p = a === 0 ? ax : a === 1 ? ay : az
          const d = a === 0 ? dx : a === 1 ? dy : dz
          const mn = a === 0 ? B[o] : a === 1 ? B[o + 2] : B[o + 4]
          const mx = a === 0 ? B[o + 1] : a === 1 ? B[o + 3] : B[o + 5]
          if (Math.abs(d) < 1e-9) {
            if (p < mn || p > mx) miss = true
            continue
          }
          let u0 = (mn - p) / d
          let u1 = (mx - p) / d
          if (u0 > u1) {
            const w = u0
            u0 = u1
            u1 = w
          }
          if (u0 > lo) lo = u0
          if (u1 < hi) hi = u1
          if (lo > hi) miss = true
        }
        if (!miss) return true
      }
    }
    return false
  }
}

function segDist2(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ux = bx - ax, uz = bz - az
  const len2 = ux * ux + uz * uz
  const q = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / len2)) : 0
  const dx = ax + ux * q - x, dz = az + uz * q - z
  return dx * dx + dz * dz
}

function segSegDist2(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  const o1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
  const o2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax)
  const o3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx)
  const o4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx)
  if (o1 * o2 < 0 && o3 * o4 < 0) return 0
  return Math.min(segDist2(ax, az, cx, cz, dx, dz), segDist2(bx, bz, cx, cz, dx, dz), segDist2(cx, cz, ax, az, bx, bz), segDist2(dx, dz, ax, az, bx, bz))
}
