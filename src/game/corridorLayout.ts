// Explicit `.ts` on the runtime imports: test/vegContract.test.ts loads this
// module under node's own runner, which will not guess an extension. No three
// and no DOM here — Trackside.ts wraps these numbers in meshes.
import { STATIONS, TOTAL_LOOP_KM } from '../data/stations.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'

// ————————————————————————————————————————————————————————————————
// The railway corridor, as numbers (WP-V · VEG-1 opaque).
//
// Between the ballast foot (4.7 out) and the first house fence (~10.3) the
// ring was an empty lawn: one mast every 42 units on the right, one pole
// every 58 on the left. From the cab nothing ran parallel to the rails, so
// nothing said "railway" past the sleepers and nothing said how fast — a
// continuous line that slides along itself carries no speed; posts going by
// do.
//
// This module decides WHERE every piece goes: which stretches are open,
// which are gaps, where the hectometre posts stand and what they read.
// Everything is in ARC LENGTH along the track (`s`, world units from the
// Tokyo marker), because that is what a fence, a post every 100 units and a
// platform footprint all are measured in. The track's own parameter `t` is
// arc-length too (Track.pointAt uses getPointAt), so `t = s / length`.
//
// Lateral offsets use the builders' convention: `normal = (−tangent.z, 0,
// tangent.x)`, positive = the driver's RIGHT.
// ————————————————————————————————————————————————————————————————

/** What the corridor needs from a Track — structural, so the tests can hand in the real one and this file stays free of three. */
export interface CorridorTrack {
  getLength(): number
  pointAt(t: number): { x: number; y: number; z: number }
  trenchDepthAt(t: number): number
  markerFor(stationIndex: number): { tFraction: number }
}

/** The pieces of the corridor. Each one has its own gap rules. */
export type CorridorElement = 'fence' | 'trough' | 'ditch' | 'hecto'
export type CorridorSide = 1 | -1

/**
 * Cross-section. Every lateral number is placed against what already stands
 * beside the rails (see `_VEG-como-funciona.md`, "Ocupación lateral"):
 * ballast foot ±4.7, catenary masts +5.6 (r 0.16), approach boards −7.5
 * (board bottom 1.52 up), utility poles −9, hill walls ±8.35, house fences
 * from ~10.3, platforms 3…14 on the door side. Nothing comes inside 4.8, so
 * the gauge (|x| < 2.2 under 7.2 up) is untouched by construction.
 */
export const CORRIDOR = Object.freeze({
  /** Chunks round the ring — one fused mesh each, so culling and the draw-distance cut can drop them. */
  chunks: Math.round(TOTAL_LOOP_KM / 1.2), // ~395 world units per mesh regardless of route length.
  /** Longest ribbon segment. 20 units on the tightest bend (R ≈ 1100) sags 4.5 cm from the arc. */
  segmentMax: 20,
  fence: {
    /** Right fence: outside the catenary masts (5.6 ± 0.16). */
    right: 7.0,
    /**
     * Left fence: outside the hectometre posts, inside the approach boards.
     * The boards' faces start 1.52 up, so a 1.2 fence passes under them.
     */
    left: -6.6,
    /** Top-rail apex. Kept under the approach boards' lower edge on purpose. */
    height: 1.18,
    /** Post spacing along the track (posts also stand at every run end). */
    postSpacing: 10,
  },
  /** Cable trough (トラフ) on the right, between the ballast foot and the masts: inner face, outer edge, lid height. */
  trough: { inner: 4.83, outer: 5.27, top: 0.2 },
  /** Drainage ditch on the left: a raised concrete U, dark floor between two lips. */
  ditch: { inner: -4.85, outer: -5.4, lip: 0.14, floor: 0.08 },
  /** Hectometre posts (距離標) on the left, between the ditch and the fence. */
  hecto: { lateral: -5.98, spacing: 100, width: 0.3, height: 1.15, kmHeight: 1.4 },
})

/** Station-door clearance along the track: the 70-unit slab plus six, exactly as the hill walls and the acta's ±41. */
export const PLATFORM_GAP_HALF = PLATFORM_GEOM.len / 2 + 6
/** Level crossing: the road needs this much open along the track on each side of its centre. */
export const CROSSING_GAP_HALF = 15
/** Past the trench lip: nothing at street level within this many units of the cutting along the track (portal hoods, the hole in the ground plane). */
export const TRENCH_APPROACH = 46
/** Trench depth past which the ground plane has a hole beside the rails. */
export const TRENCH_DEPTH_GAP = 0.25

/**
 * The authored neighbourhoods close their own edge with their own fences and
 * railings (ArtPass021/023). The corridor fence stops there — two fences one
 * behind the other read as a mistake. Ranges are fractions of the stretch
 * that DEPARTS from `segment`, padded past each builder's outermost centre
 * plus its reach:
 *   · Yokohama→Susukino, ArtPass021.buildUrbanEdge: centres 0.28…0.74 ± 0.009
 *     jitter, service edge 0.31…0.73 — both sides;
 *   · Susukino→Nishiki, ArtPass021.buildMarketEdge: centres 0.20…0.73 ± 0.011,
 *     boundaries 0.24…0.72 — both sides;
 *   · Nishiki→Nara, ArtPass023.buildNaraEdge: fence 0.25…0.59 (+ panel reach)
 *     — the park side only, across the rails from Nara's platform.
 * The trough, the ditch and the hectometre posts are railway, not
 * neighbourhood: they keep running through all three.
 */
export interface AuthoredFenceGap {
  stationId: string
  from: number
  to: number
  /** 0 = both sides, else the side in the normal convention. */
  side: 0 | CorridorSide
}
const NARA_INDEX = STATIONS.findIndex((s) => s.id === 'nara')
/** The Nara park side: across from the platform (doors left → park right). */
const NARA_PARK_SIDE: CorridorSide = STATIONS[NARA_INDEX]?.doorSide === 'left' ? 1 : -1
export const AUTHORED_FENCE_GAPS: readonly AuthoredFenceGap[] = [
  { stationId: 'yokohama', from: 0.26, to: 0.76, side: 0 },
  { stationId: 'susukino', from: 0.18, to: 0.76, side: 0 },
  { stationId: 'nishiki', from: 0.22, to: 0.62, side: NARA_PARK_SIDE },
]

/** Which element sits on which side. The fence runs on both. */
export function elementSides(element: CorridorElement): readonly CorridorSide[] {
  return element === 'fence' ? [1, -1] : element === 'trough' ? [1] : [-1]
}

/** A stretch of track where some elements on some side are not built. `from < to`, both in [0, length) after splitting at the seam. */
export interface CorridorGap {
  from: number
  to: number
  /** 0 = both sides. */
  side: 0 | CorridorSide
  elements: readonly CorridorElement[]
  reason: 'platform' | 'crossing' | 'trench' | 'hill-wall' | 'coast' | 'authored'
}

const ALL: readonly CorridorElement[] = ['fence', 'trough', 'ditch', 'hecto']

/** Pushes [a, b] (may run past either end of the ring) as one or two in-range gaps. */
function pushWrapped(out: CorridorGap[], length: number, a: number, b: number, gap: Omit<CorridorGap, 'from' | 'to'>) {
  if (b - a >= length) {
    out.push({ ...gap, from: 0, to: length })
    return
  }
  const lo = ((a % length) + length) % length
  const hi = lo + (b - a)
  if (hi <= length) out.push({ ...gap, from: lo, to: hi })
  else {
    out.push({ ...gap, from: lo, to: length })
    out.push({ ...gap, from: 0, to: hi - length })
  }
}

/** What the corridor needs to know about the world that only Scenery knows. Passed in, so this file stays pure. */
export interface CorridorWorld {
  /** `levelCrossingT(track)` in Scenery. */
  crossingT: number
  /** `COAST_SPAN` in Scenery, and which side of the track the sea is on there. */
  coast: { from: number; to: number; seaSide: CorridorSide }
  /** `HILL_WALLS` in Scenery and the loop fraction of the hill station. */
  hill: { center: number; window: number; minTrackY: number; crossingClear: number; stationClear: number; segment: number }
  /**
   * The StationKit shells (stationShells.ts), per station: the stretch of
   * track, as arc length from the marker, along which a shell piece stands
   * where the corridor would run on the platform side. A vignette that runs
   * past the slab (relay huts, staff steps, a pipe rack) widens that
   * station's platform gap to its real extent. Optional: with no shells the
   * gap is the 0.2.4 one.
   */
  shells?: readonly ShellCorridorSpan[]
}

/**
 * Unsigned offsets the scan below samples on the platform side: the trough
 * or ditch (4.83…5.4), the hectometre posts (5.98), the fences (6.6 / 7.0).
 */
export const CORRIDOR_SAMPLE_LATERALS: readonly number[] = [4.8, 5.4, 6.0, 6.6, 7.0]
/** Air left between a corridor run's end and the nearest shell piece it would meet. */
export const SHELL_GAP_PAD = 2
/** How far past the marker the scan looks (a vignette ends by ±67), and its step. */
const SHELL_SCAN = { reach: 80, step: 1 } as const

export interface ShellCorridorSpan {
  stationIndex: number
  /** Arc length from the marker (negative = arrival side) of the first and last corridor sample a shell piece stands on. */
  from: number
  to: number
}

/**
 * Walks the corridor's own laterals past each shell station, in WORLD space,
 * and asks the shells where they would be hit. Not the station's box
 * coordinates: several stations sit on a curve, where a corridor run 7.0 out
 * is 8.7 out in the station's straight frame 57 units along (Karuizawa).
 * Structural types, so this file needs nothing of stationShells but the query.
 */
export function shellCorridorSpans(
  track: CorridorTrack & { tangentAt(t: number): { x: number; y: number; z: number } },
  shells: {
    shells: readonly { index: number }[]
    blocks(x: number, z: number, radius: number, minTop?: number, maxBottom?: number): boolean
  },
): ShellCorridorSpan[] {
  const L = track.getLength()
  const out: ShellCorridorSpan[] = []
  for (const s of shells.shells) {
    const i = s.index
    const t0 = track.markerFor(i).tFraction
    // normal = (−t.z, 0, t.x) is the driver's RIGHT; a doors-left platform is −1.
    const side = STATIONS[i].doorSide === 'left' ? -1 : 1
    let from = Infinity
    let to = -Infinity
    for (let d = -SHELL_SCAN.reach; d <= SHELL_SCAN.reach; d += SHELL_SCAN.step) {
      const t = (((t0 + d / L) % 1) + 1) % 1
      const p = track.pointAt(t)
      const f = track.tangentAt(t)
      const fn = Math.hypot(f.x, f.z) || 1
      for (const lat of CORRIDOR_SAMPLE_LATERALS) {
        const o = side * lat
        // 0.3: the widest corridor piece's half-thickness plus air; up to 1.6, the hectometre post's top plus air.
        if (shells.blocks(p.x + (-f.z / fn) * o, p.z + (f.x / fn) * o, 0.3, -Infinity, p.y + 1.6)) {
          from = Math.min(from, d)
          to = Math.max(to, d)
          break
        }
      }
    }
    if (from <= to) out.push({ stationIndex: i, from, to })
  }
  return out
}

/** Every gap round the ring. Built once; order is irrelevant. */
export function corridorGaps(track: CorridorTrack, world: CorridorWorld): CorridorGap[] {
  const L = track.getLength()
  const gaps: CorridorGap[] = []

  // Platforms: the door side, the slab plus six each way. The far side keeps
  // its fence — a real side platform faces a fenced cess across the rails.
  // With a StationKit shell the gap runs to wherever the shell would meet
  // the corridor, if that is further (shellCorridorSpans).
  for (let i = 0; i < STATIONS.length; i++) {
    const s = track.markerFor(i).tFraction * L
    const side: CorridorSide = STATIONS[i].doorSide === 'left' ? -1 : 1
    const shell = world.shells?.find((sp) => sp.stationIndex === i)
    const back = Math.max(PLATFORM_GAP_HALF, shell ? -shell.from + SHELL_GAP_PAD : 0)
    const ahead = Math.max(PLATFORM_GAP_HALF, shell ? shell.to + SHELL_GAP_PAD : 0)
    pushWrapped(gaps, L, s - back, s + ahead, { side, elements: ALL, reason: 'platform' })
  }

  // The level crossing: the road crosses everything, both sides.
  const sx = world.crossingT * L
  pushWrapped(gaps, L, sx - CROSSING_GAP_HALF, sx + CROSSING_GAP_HALF, { side: 0, elements: ALL, reason: 'crossing' })

  // The trench and its approaches: a scan, because the cutting is a profile,
  // not a pair of numbers this module should re-derive.
  {
    const step = 2
    let runStart = -1
    for (let s = 0; s <= L; s += step) {
      const deep = s < L && track.trenchDepthAt(s / L) > TRENCH_DEPTH_GAP
      if (deep && runStart < 0) runStart = s
      if (!deep && runStart >= 0) {
        pushWrapped(gaps, L, runStart - step - TRENCH_APPROACH, s + TRENCH_APPROACH, { side: 0, elements: ALL, reason: 'trench' })
        runStart = -1
      }
    }
  }

  // The hill's retaining walls: exactly the stretches Scenery walls, same
  // arithmetic (deliberately without wrap, like the builder), widened by
  // half a wall segment so the fence ends where the stone begins.
  {
    const h = world.hill
    const step = 1
    const half = h.segment / 2 + 0.2
    let runStart = -1
    const sFrom = (h.center - h.window) * L
    const sTo = (h.center + h.window) * L
    for (let s = sFrom; s <= sTo + step; s += step) {
      const t = s / L
      const inside =
        s <= sTo &&
        track.pointAt(t).y >= h.minTrackY &&
        Math.abs(t - world.crossingT) * L >= h.crossingClear &&
        Math.abs(t - h.center) * L >= h.stationClear
      if (inside && runStart < 0) runStart = s
      if (!inside && runStart >= 0) {
        pushWrapped(gaps, L, runStart - half, s - step + half, { side: 0, elements: ['fence'], reason: 'hill-wall' })
        runStart = -1
      }
    }
  }

  // The coast: no fence between the train and the sea.
  pushWrapped(gaps, L, world.coast.from * L, world.coast.to * L, { side: world.coast.seaSide, elements: ['fence'], reason: 'coast' })

  // The authored neighbourhoods bring their own edge.
  for (const a of AUTHORED_FENCE_GAPS) {
    const i = STATIONS.findIndex((s) => s.id === a.stationId)
    if (i < 0) continue
    const t0 = track.markerFor(i).tFraction
    const t1 = track.markerFor((i + 1) % STATIONS.length).tFraction
    const span = ((t1 - t0 + 1) % 1) || 1
    pushWrapped(gaps, L, (t0 + span * a.from) * L, (t0 + span * a.to) * L, { side: a.side, elements: ['fence'], reason: 'authored' })
  }

  return gaps
}

/** Does any gap remove `element` on `side` somewhere in (a, b)? Touching ends do not count. */
export function gapped(gaps: readonly CorridorGap[], element: CorridorElement, side: CorridorSide, a: number, b: number): boolean {
  for (const g of gaps) {
    if (g.side !== 0 && g.side !== side) continue
    if (!g.elements.includes(element)) continue
    if (g.to > a && g.from < b) return true
  }
  return false
}

/**
 * The open runs of one element on one side inside [a, b]: the interval minus
 * every gap that applies. Sorted, disjoint, and each at least `minRun` long
 * (a few units of fence between two gaps is noise, not a fence).
 */
export function elementRuns(gaps: readonly CorridorGap[], element: CorridorElement, side: CorridorSide, a: number, b: number, minRun = 4): [number, number][] {
  let runs: [number, number][] = [[a, b]]
  for (const g of gaps) {
    if (g.side !== 0 && g.side !== side) continue
    if (!g.elements.includes(element)) continue
    const next: [number, number][] = []
    for (const [lo, hi] of runs) {
      if (g.to <= lo || g.from >= hi) {
        next.push([lo, hi])
        continue
      }
      if (g.from > lo) next.push([lo, g.from])
      if (g.to < hi) next.push([g.to, hi])
    }
    runs = next
  }
  return runs.filter(([lo, hi]) => hi - lo >= minRun).sort((p, q) => p[0] - q[0])
}

/** One hectometre post. */
export interface HectoPost {
  /** Arc length from the Tokyo marker, a multiple of 100 world units. */
  s: number
  /** Ordinal: s / 100. */
  index: number
  /** What it reads: the kilometre on a kilometre post, the hectometre digit (1…9) elsewhere. */
  label: string
  km: boolean
}

/**
 * The 距離標: one every 100 WORLD units of arc length, counted from the origin
 * marker. Not the nominal kilometres of `distanceToNextKm` (the ring is
 * ≈19.5 km in world units against a nominal 59.3 km): a post
 * that reads 100 must stand 100 units from the last one, or it lies about
 * speed — which is the only thing it is for.
 */
export function hectometrePosts(track: CorridorTrack, gaps: readonly CorridorGap[]): HectoPost[] {
  const L = track.getLength()
  const { spacing, width } = CORRIDOR.hecto
  const out: HectoPost[] = []
  for (let k = 1; k * spacing < L - 1; k++) {
    const s = k * spacing
    if (gapped(gaps, 'hecto', -1, s - width, s + width)) continue
    const km = k % 10 === 0
    out.push({ s, index: k, label: km ? String(k / 10) : String(k % 10), km })
  }
  return out
}

/** Fence post positions inside a run: every `spacing` of global arc length (so the rhythm does not restart at chunk seams), plus both ends. */
export function fencePosts(a: number, b: number, spacing = CORRIDOR.fence.postSpacing): number[] {
  const out = [a]
  const min = spacing * 0.35
  for (let s = Math.ceil(a / spacing) * spacing; s < b; s += spacing) {
    if (s - out[out.length - 1] >= min && b - s >= min) out.push(s)
  }
  out.push(b)
  return out
}

/** Seven-segment patterns, a…g: top, top-right, bottom-right, bottom, bottom-left, top-left, middle. */
const SEGMENTS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
}

/** Which of the seven segments a digit lights. Built as geometry on the post's face — no texture. */
export function digitSegments(digit: string): readonly ('a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g')[] {
  const pattern = SEGMENTS[digit]
  if (!pattern) throw new Error(`corridorLayout: no hay dígito «${digit}»`)
  return pattern.split('') as ('a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g')[]
}

/**
 * The budget for one straight stretch of track: pad behind the camera plane,
 * cut + pad ahead. A stretch of length ℓ touches at most ⌈ℓ / chunk⌉ + 1
 * chunks. On bends and parallel legs we enforce that same bound explicitly.
 */
export function chunksInViewBound(cutMax: number, pad: number, chunkLength: number): number {
  return Math.ceil((cutMax + 2 * pad) / chunkLength) + 1
}

/** The largest possible sum across ANY set of chunks, including facing bends. Build time only. */
export function worstChunkSum(values: readonly number[], count: number): number {
  return [...values].sort((a, b) => b - a).slice(0, count).reduce((sum, n) => sum + n, 0)
}

/** Nearest visible sample first, with a ~9% distance advantage at the centre of the frame. */
export function corridorScore(distanceSq: number, depth: number): number {
  return distanceSq - 0.17 * Math.max(0, depth) ** 2
}

/**
 * Facing bends can put a second, distant leg in the same frustum. Keep the
 * best scores, with index order breaking ties. Infinity means invisible.
 * The caller only takes this path when more than `limit` meshes survive the
 * usual cull. No sorting or scratch allocations on the frame loop.
 */
export function trimCorridorView(scores: Float64Array, limit: number): void {
  for (;;) {
    let count = 0
    let last = -1
    for (let i = 0; i < scores.length; i++) {
      if (scores[i] === Infinity) continue
      count++
      if (last < 0 || scores[i] >= scores[last]) last = i
    }
    if (count <= limit || last < 0) return
    scores[last] = Infinity
  }
}
