import * as THREE from 'three'
import type { Track } from './Track'
import { addNishikiStation, addSusukinoStation, ART_STATION, MARKET, URBAN, type ArtSinks } from './artStations'
import { worldStream } from './Rng'
import { AWNING_COLOURS, inApproachBoardBox } from './facadeLayout'
import { GFX } from './gfxFlags'
import { tagGroup } from './worldHash'
import type { Season } from './Seasons'
import { enforceStaticArtBudget, type Art021StaticReport } from './art021Contract'
import { SODE } from './neonAtlas'
import {
  artFrameAt as frameAt,
  artStationFrame as stationFrame,
  artTrianglesOf as trianglesOf,
  artSink,
  createArtBatches,
  GeometryBatch,
  makeArtMaterial as makeMaterial,
  type ArtBatchKind as BatchKind,
} from './ArtKit'

/**
 * 0.2.1 visual vertical slice.
 *
 * Susukino (dense/urban) and Nishiki (quiet/market) deliberately sit beside
 * each other on the loop. The pair is the art pipeline's proof that a district
 * can change its architecture — not merely its tint or its building height.
 *
 * Everything here is authored from reusable hard-surface modules, then merged
 * by material. A whole station is three draws (opaque/glass/light); a whole
 * near-track neighbourhood is two (opaque/light). Distant procedural dressing
 * remains the cheap backdrop it is good at being.
 */

const SUSUKINO = ART_STATION.susukino
const NISHIKI = ART_STATION.nishiki

/** The station's recipe (artStations.ts, shared with the waiting crowd's obstacles) drawn into its batches. */
function stationSinks(batches: Record<BatchKind, GeometryBatch>, frame: THREE.Matrix4): ArtSinks {
  return { opaque: artSink(batches.opaque, frame), glass: artSink(batches.glass, frame), light: artSink(batches.light, frame), snow: artSink(batches.snow, frame) }
}

// ————————————————————————————————————————————————————————————————
// D5-2 · Susukino's edge, finished (`?facdepth=off` gives back the 0.2.1 row).
//
// The blind judges, on susukino-cab-day: «prismas con ventanas como parches
// planos», «planta baja muerta». The cream patches were the `light` batch's
// window panes, lit at 0.14 even at noon. Now by day that batch is GLASS —
// a dark slate (≈ 0x3a4652) that the lamps take back to the authored warm
// panes as the evening comes (update(), the factor it already receives) —
// and every pane gets a light frame of four slats, standing EDGE_FRAME_GAP
// in front of the pane and more than 0.03 u off the wall, with a meeting
// stile on the balcony panes; the shop on the track face gets mullions and
// a transom. The slats are PLANES (2 triangles, the kit's `add`), and the
// balcony posts of the end walls (four 12-triangle boxes a storey, under a
// pixel from the cab) go: the vertical keeps inside its 50k triangles.
// Not one new rng() call: the frame follows each pane the old code places.
// ————————————————————————————————————————————————————————————————

/** Light anodised frame (Yui: it must still read on the winter slate). */
const EDGE_FRAME = 0xb0b4bc
/** Slat width and how far in front of the pane's outer face the frame stands. */
const EDGE_FRAME_W = 0.09
const EDGE_FRAME_GAP = 0.04
/**
 * The panes' own colour on the finished edge: dark slate glass, two shades
 * (the old warm and cool panes), and a darker display window. The light
 * batch's diffuse is the vertex colour, its glow is white × the lamp factor:
 * so by day a pane is glass and a sign keeps its colour, and after dark both
 * glow as they did (the diffuse under the night sky is a sliver of the glow).
 */
export const SUSUKINO_PANE_GLASS = 0x4a5664
const SUSUKINO_PANE_GLASS_COOL = 0x44525f
const SUSUKINO_SHOP_GLASS = 0x46505c
const PLANE = new THREE.PlaneGeometry(1, 1)
const pane = (finished: boolean, c: number) => (finished ? (c === 0xffc77a ? SUSUKINO_PANE_GLASS : SUSUKINO_PANE_GLASS_COOL) : c)
/**
 * A block kept in its 0.2.1 dress inside the finished edge (behind an
 * approach board, boardBacked) shares the edge's light batch, which no
 * longer glows by day (update(): the 0.14 noon glow was the cream of the
 * «parches»). Its lit colours are lifted toward white by this share, so by
 * day it shows the board about the backdrop it had with the glow. (Moving
 * them to the station's light batch, which still glows, gave the exact
 * backdrop but widened that mesh's bounds: +1 draw from the exterior camera.)
 */
export const BACKED_LIFT = 0.6
const lifted = (c: number) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), BACKED_LIFT).getHex()

/**
 * The sky in the glass: the upper share of each pane mirrors it, lighter and
 * cooler than the slate below — so the pane reads as glass, not as a painted
 * patch (review: «se lee como pintura plana»). A pane is now two planes on
 * its outer face (4 triangles) instead of a box (12): the box's edges were
 * 0.08 u, under a pixel from the cab, and the triangles go to the awnings
 * and the balcony posts.
 */
export const SUSUKINO_SKY_GLASS = 0x8696aa
const SKY_SHARE = 0.42
/** The awnings' canvas on the finished edge (facadeLayout AWNING_COLOURS, the ones held off every signal), its valance a shade darker. */
const awningOf = (variant: number) => (variant % 3 === 0 ? URBAN.accent : AWNING_COLOURS[variant % 4])
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex()
/**
 * The track face's awning: a plate RUN long off the wall, SLOPE rad down
 * toward the line. A 袖看板 hangs from this face too (neonAtlas, from
 * SODE.bottom above the ground, SODE.wallGap off the wall), so the plate's
 * highest point — its top edge at the wall — stays AIR under the signs' band:
 * the plate's centre is worked out from that, never chosen by eye. The
 * ground under a sign is never lower than the block's own (the embankment
 * only falls away from the line), so the frame's 0 is the signs' lowest base.
 * It still clears the display window's head (2.725) below it.
 */
const EDGE_AWNING = Object.freeze({ run: 1.45, thick: 0.08, slope: 0.3, air: 0.05, out: 0.74 })
const EDGE_AWNING_Y = SODE.bottom - EDGE_AWNING.air - (EDGE_AWNING.run / 2) * Math.sin(EDGE_AWNING.slope) - (EDGE_AWNING.thick / 2) * Math.cos(EDGE_AWNING.slope)
/**
 * Its valance hangs from the plate's outer edge, short enough that its foot
 * stays over the display window's transom (2.25): the cab sees the window
 * read in three lights under it, as before the plate came down.
 */
const EDGE_VALANCE = Object.freeze({ h: 0.2, drop: 0.28 })
const EDGE_VALANCE_Y = EDGE_AWNING_Y - EDGE_VALANCE.drop
/**
 * The height band the plate fills (its slope's half rise and half its
 * thickness either side of the centre), with AIR: a fire-escape step on the
 * same face (0.155–0.805 off the wall, across the plate's z) inside it would
 * pierce the canvas, so the finished edge leaves that step out.
 */
const EDGE_AWNING_HALF = (EDGE_AWNING.run / 2) * Math.sin(EDGE_AWNING.slope) + (EDGE_AWNING.thick / 2) * Math.cos(EDGE_AWNING.slope)
const EDGE_AWNING_BAND = Object.freeze([EDGE_AWNING_Y - EDGE_AWNING_HALF - EDGE_AWNING.air, EDGE_AWNING_Y + EDGE_AWNING_HALF + EDGE_AWNING.air] as const)
const FIRE_STEP = Object.freeze({ y0: 2.1, rise: 0.72, h: 0.12 })
/** Whether fire-escape step `s` crosses the finished awning's band. No die: the loop draws nothing. */
const stepUnderAwning = (s: number) => {
  const y = FIRE_STEP.y0 + s * FIRE_STEP.rise
  return y + FIRE_STEP.h / 2 > EDGE_AWNING_BAND[0] && y - FIRE_STEP.h / 2 < EDGE_AWNING_BAND[1]
}

/** A pane as glass: its outer face, the sky above SKY_SHARE of it and `low` below. */
function glassPane(lights: GeometryBatch, frame: THREE.Matrix4, c: readonly [number, number, number], axis: 'x' | 'z', sign: number, front: number, w: number, h: number, low: number) {
  const rot = axis === 'z' ? new THREE.Euler(0, sign > 0 ? 0 : Math.PI, 0) : new THREE.Euler(0, sign > 0 ? Math.PI / 2 : -Math.PI / 2, 0)
  const at = (y: number) => (axis === 'z' ? new THREE.Vector3(c[0], y, front) : new THREE.Vector3(front, y, c[2]))
  const hs = h * SKY_SHARE
  // The merged light batch can emit its own painted colours. Let each
  // pane keep its warm/cool roll. A dim flat occupies part of each row,
  // always the same one, without consuming another world draw.
  let upper = SUSUKINO_SKY_GLASS
  if (GFX.polish) {
    const address = Math.floor(frame.elements[12] * .47 + frame.elements[14] * .39 + c[1] + c[0] + c[2] + sign)
    if (low === SUSUKINO_SHOP_GLASS) {
      upper = 0xc49962
      low = 0x865033
    } else if (Math.abs(address % 5) === 0) {
      upper = 0x243146
      low = 0x121c28
    } else if (low === SUSUKINO_PANE_GLASS) {
      upper = 0x997e5e
      low = 0x70462c
    } else {
      upper = 0x759aaf
      low = 0x3d5768
    }
  }
  lights.add(PLANE, frame, at(c[1] + h / 2 - hs / 2), new THREE.Vector3(w, hs, 1), upper, rot)
  lights.add(PLANE, frame, at(c[1] - hs / 2), new THREE.Vector3(w, h - hs, 1), low, rot)
}

/**
 * The four slats (and an optional stile) round a pane, as planes facing the
 * pane's outward normal. `c` is the pane's centre, `n` its outward axis
 * ('x' or 'z') and sign, `front` the pane's outer face along that axis,
 * `w` and `h` the pane's width (along the wall) and height.
 */
function paneFrame(opaque: GeometryBatch, frame: THREE.Matrix4, c: readonly [number, number, number], axis: 'x' | 'z', sign: number, front: number, w: number, h: number, stile: boolean) {
  const k = EDGE_FRAME_W
  const at = front + sign * EDGE_FRAME_GAP
  // A plane looks down +z: turn it to face the pane's outward normal.
  const rot = axis === 'z' ? new THREE.Euler(0, sign > 0 ? 0 : Math.PI, 0) : new THREE.Euler(0, sign > 0 ? Math.PI / 2 : -Math.PI / 2, 0)
  const put = (u: number, y: number, sw: number, sh: number) => {
    const pos = axis === 'z' ? new THREE.Vector3(c[0] + u, y, at) : new THREE.Vector3(at, y, c[2] + u)
    opaque.add(PLANE, frame, pos, new THREE.Vector3(sw, sh, 1), EDGE_FRAME, rot)
  }
  put(0, c[1] + h / 2 - k / 2, w, k)
  put(0, c[1] - h / 2 + k / 2, w, k)
  put(-w / 2 + k / 2, c[1], k, h - 2 * k)
  put(w / 2 - k / 2, c[1], k, h - 2 * k)
  if (stile) put(0, c[1], k * 0.8, h - 2 * k)
}

function addUrbanBuilding(
  opaque: GeometryBatch,
  lights: GeometryBatch,
  frame: THREE.Matrix4,
  side: number,
  variant: number,
  rng: () => number,
  finishedAt: (radius: number) => boolean = () => false,
  glowless = false,
) {
  const w = 8 + rng() * 5
  const d = 8 + rng() * 8
  const h = 15 + rng() * 22
  // (Asked after the dice of the footprint: they are the same in either dress.)
  // The block's centre, not its reach: a block standing BESIDE the board (its
  // near end in the box) keeps the finished dress — the measured backdrop
  // did not move for it, and it is the edge's most visible block from the cab.
  const finished = finishedAt(0)
  // A 0.2.1 block in the finished edge (behind a board): its lit colours lifted for the day glow its batch lost.
  const lit = (c: number) => (!finished && glowless ? lifted(c) : c)
  const body = [0x68717b, 0x86766b, 0x526474, 0x8b8176][variant % 4]
  const dark = [0x252d34, 0x372d34, 0x263b3f][variant % 3]
  // frameAt's local +X points opposite the radial normal. A building placed
  // at `side * offset` therefore faces the track on `side * width/2`.
  // Getting this sign wrong hid every authored balcony on the back wall.
  const face = side * w / 2

  if (variant % 4 === 0) {
    opaque.box(frame, [0, h / 2, 0], [w, h, d], body)
    opaque.box(frame, [side * 0.8, h + 2.4, 0], [w * 0.72, 4.8, d * 0.72], dark)
  } else if (variant % 4 === 1) {
    opaque.box(frame, [0, h * 0.32, 0], [w * 1.18, h * 0.64, d], body)
    opaque.box(frame, [side * 0.7, h * 0.78, 0], [w * 0.72, h * 0.92, d * 0.82], dark)
  } else if (variant % 4 === 2) {
    opaque.box(frame, [0, h / 2, -d * 0.22], [w, h, d * 0.58], body)
    opaque.box(frame, [side * 0.9, h * 0.42, d * 0.28], [w * 0.72, h * 0.84, d * 0.46], dark)
  } else {
    opaque.box(frame, [0, h / 2, 0], [w, h, d], body)
    opaque.box(frame, [-side * w * 0.38, h * 0.56, d * 0.32], [w * 0.3, h * 0.56, d * 0.34], dark)
  }

  // Balcony slabs, escape stair and service hardware occupy the facade that
  // the driver actually sees. This is the near-track detail layer the old
  // single scaled cube could never supply.
  for (let y = 4.5; y < h - 1.5; y += 3.3) {
    opaque.box(frame, [face + side * 0.28, y, 0], [0.55, 0.16, d * 0.82], dark)
    for (const zc of [-d * 0.18, d * 0.18]) {
      // (The colour is rolled either way: the stream draws what it always drew.)
      const c = pane(finished, rng() < 0.7 ? 0xffc77a : 0xa6c6d5)
      if (!finished) lights.box(frame, [face + side * 0.31, y + 1.0, zc], [0.08, 1.15, d * 0.22], lit(c))
      else {
        glassPane(lights, frame, [face + side * 0.31, y + 1.0, zc], 'x', side, face + side * 0.35, d * 0.22, 1.15, c)
        paneFrame(opaque, frame, [face + side * 0.31, y + 1.0, zc], 'x', side, face + side * 0.35, d * 0.22, 1.15, false)
      }
    }
    // A straight approach mostly sees the buildings' END walls, not their
    // track-facing long facade. Dress both ends or the authored city turns
    // back into blank cuboids from the driver's actual camera.
    for (const zFace of [-1, 1]) {
      for (const xBand of [-0.24, 0.24]) {
        const c = pane(finished, rng() < 0.68 ? 0xffc77a : 0xa6c6d5)
        if (!finished) lights.box(frame, [xBand * w, y + 1.0, zFace * (d / 2 + 0.035)], [w * 0.24, 1.15, 0.07], lit(c))
        else {
          glassPane(lights, frame, [xBand * w, y + 1.0, 0], 'z', zFace, zFace * (d / 2 + 0.07), w * 0.24, 1.15, c)
          paneFrame(opaque, frame, [xBand * w, y + 1.0, 0], 'z', zFace, zFace * (d / 2 + 0.07), w * 0.24, 1.15, false)
        }
      }
      // Deep balcony lips catch light and break the slab silhouette from the
      // driver's approach; hairline facade bands did not survive at 300 m.
      opaque.box(frame, [0, y - 0.45, zFace * (d / 2 + 0.23)], [w * 0.86, 0.14, 0.5], dark)
      if (!finished) {
        opaque.box(frame, [-w * 0.4, y + 0.12, zFace * (d / 2 + 0.46)], [0.09, 1.0, 0.09], dark)
        opaque.box(frame, [w * 0.4, y + 0.12, zFace * (d / 2 + 0.46)], [0.09, 1.0, 0.09], dark)
      } else {
        // The posts stay, as planes facing the approach (2 triangles, not 12).
        const rot = new THREE.Euler(0, zFace > 0 ? 0 : Math.PI, 0)
        for (const px of [-w * 0.4, w * 0.4]) opaque.add(PLANE, frame, new THREE.Vector3(px, y + 0.12, zFace * (d / 2 + 0.505)), new THREE.Vector3(0.09, 1.0, 1), dark, rot)
      }
    }
  }
  if (variant % 2 === 0) {
    for (let s = 0; s < 7; s++) {
      if (finished && stepUnderAwning(s)) continue
      opaque.box(frame, [face + side * 0.48, FIRE_STEP.y0 + s * FIRE_STEP.rise, -d * 0.35 + s * d * 0.1], [0.65, FIRE_STEP.h, d * 0.25], 0x20252a)
    }
  }
  for (let a = 0; a < 2; a++) {
    opaque.box(frame, [face + side * 0.48, 2.2 + a * 2.6, d * (a ? 0.28 : -0.28)], [0.65, 0.55, 1.0], 0xa1a5a2)
  }
  // Street-level commerce: broad warm openings and a shallow coloured awning
  // are legible long before individual windows.
  if (!finished) {
    lights.box(frame, [face + side * 0.38, 1.55, 0], [0.1, 2.35, d * 0.58], lit(0xffb96a))
    opaque.box(frame, [face + side * 0.62, 2.9, 0], [0.85, 0.16, d * 0.7], variant % 3 === 0 ? URBAN.accent : URBAN.roof)
  } else {
    glassPane(lights, frame, [face + side * 0.38, 1.55, 0], 'x', side, face + side * 0.43, d * 0.58, 2.35, SUSUKINO_SHOP_GLASS)
    // A canvas awning of its own colour over the shop: a sloped plate off
    // the wall and its valance (review: the strip alone did not read).
    const aw = awningOf(variant)
    opaque.box(frame, [face + side * EDGE_AWNING.out, EDGE_AWNING_Y, 0], [EDGE_AWNING.run, EDGE_AWNING.thick, d * 0.7], aw, [0, 0, -side * EDGE_AWNING.slope])
    opaque.box(frame, [face + side * 1.44, EDGE_VALANCE_Y, 0], [0.04, EDGE_VALANCE.h, d * 0.7], shade(aw, 0.72))
  }
  if (finished) {
    // The shop on the track face: a framed display window in three lights, under its awning.
    const sw = d * 0.58
    paneFrame(opaque, frame, [face + side * 0.38, 1.55, 0], 'x', side, face + side * 0.43, sw, 2.35, false)
    const at = face + side * (0.43 + EDGE_FRAME_GAP)
    const rot = new THREE.Euler(0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0)
    for (const zc of [-sw / 6, sw / 6]) opaque.add(PLANE, frame, new THREE.Vector3(at, 1.55, zc), new THREE.Vector3(EDGE_FRAME_W, 2.35 - 2 * EDGE_FRAME_W, 1), EDGE_FRAME, rot)
    opaque.add(PLANE, frame, new THREE.Vector3(at, 2.25, 0), new THREE.Vector3(sw - 2 * EDGE_FRAME_W, EDGE_FRAME_W, 1), EDGE_FRAME, rot)
  }
  for (const zFace of [-1, 1]) {
    if (!finished) {
      lights.box(frame, [-w * 0.18, 1.55, zFace * (d / 2 + 0.09)], [w * 0.3, 2.35, 0.08], lit(0xffb96a))
      lights.box(frame, [w * 0.18, 1.55, zFace * (d / 2 + 0.09)], [w * 0.3, 2.35, 0.08], lit(variant % 2 ? 0xa9d4dc : 0xffc58a))
      opaque.box(frame, [0, 2.9, zFace * (d / 2 + 0.15)], [w * 0.78, 0.16, 0.3], variant % 3 === 0 ? URBAN.accent : URBAN.roof)
    } else {
      for (const xc of [-w * 0.18, w * 0.18]) glassPane(lights, frame, [xc, 1.55, 0], 'z', zFace, zFace * (d / 2 + 0.13), w * 0.3, 2.35, SUSUKINO_SHOP_GLASS)
      const aw = awningOf(variant)
      opaque.box(frame, [0, 2.95, zFace * (d / 2 + 0.74)], [w * 0.78, 0.08, 1.45], aw, [zFace * 0.3, 0, 0])
      opaque.box(frame, [0, 2.62, zFace * (d / 2 + 1.44)], [w * 0.78, 0.3, 0.04], shade(aw, 0.72))
    }
    if (variant % 3 === 0) {
      lights.box(
        frame,
        [w * 0.39, h * 0.55, zFace * (d / 2 + 0.2)],
        [0.72, Math.min(7.5, h * 0.42), 0.08],
        lit(variant % 2 ? 0x49c5cf : URBAN.accent),
      )
    }
    if (variant % 4 === 2) {
      opaque.box(
        frame,
        [-w * 0.12, h * 0.45, zFace * (d / 2 + 0.5)],
        [w * 0.58, 0.16, 0.16],
        0x20252a,
        [0, 0, zFace * 0.55],
      )
    }
  }
  opaque.box(frame, [side * w * 0.18, h + 0.55, 0], [w * 0.28, 1.1, d * 0.32], dark)
  opaque.cylinder(frame, [-side * w * 0.22, h + 1.0, d * 0.2], [1.05, 2.0, 1.05], 0x9aa4a4, 8)
  opaque.box(frame, [0, h + 2.5, 0], [0.11, 3.8, 0.11], 0x30383d)
}

/**
 * The approach boards before Susukino as Scenery stands them (500 / 250 /
 * 100 before the marker, on the driver's left; test/art021*.test.ts pins
 * the distances to Scenery's source): a block of the edge whose centre
 * stands in a board's KANBAN_APPROACH_BOX keeps its 0.2.1 dress — the backdrop the board's silhouette was
 * measured against (tableros-tanda4: against slate glass where the cream
 * panes had been, the 250 m board lost contrast at noon).
 */
export const SUSUKINO_BOARD_DISTANCES = [500, 250, 100] as const
function boardBacked(track: Track): (x: number, z: number, r: number) => boolean {
  const len = track.getLength()
  const m = track.markerFor(SUSUKINO).tFraction
  const boards = SUSUKINO_BOARD_DISTANCES.map((d) => {
    const t = (m - d / len + 1) % 1
    const p = track.pointAt(t)
    const tg = track.tangentAt(t)
    const l = Math.hypot(tg.x, tg.z) || 1
    return { x: p.x, z: p.z, tx: tg.x / l, tz: tg.z / l }
  })
  return (x, z, r) => boards.some((b) => {
    const ox = x - b.x
    const oz = z - b.z
    const along = ox * b.tx + oz * b.tz
    const left = ox * b.tz - oz * b.tx
    return inApproachBoardBox(along, left, r)
  })
}

function buildUrbanEdge(opaque: GeometryBatch, lights: GeometryBatch, track: Track, finished = false) {
  const rng = worldStream('art021-susukino-edge')
  const a = track.markerFor(1).tFraction
  const b = track.markerFor(SUSUKINO).tFraction
  const span = ((b - a + 1) % 1) || 0.02
  const behindBoard = boardBacked(track)
  const at = new THREE.Vector3()

  for (let i = 0; i < 22; i++) {
    const lane = rng() < 0.5 ? 1 : -1
    const jitter = (rng() - 0.5) * 0.018
    // Stop the authored row before the station's 70 m footprint. The old
    // 0.98 endpoint put the final tower around the fixed CCTV mount.
    const t = (a + span * (0.28 + 0.46 * ((i + 0.5) / 22) + jitter)) % 1
    // The authored row owns the near field: close enough for balconies and
    // fire stairs to sweep past the side window, still clear of the 14 m
    // platform envelope.
    const offset = lane * (15.8 + rng() * 7.2)
    const frame = frameAt(track, t, offset, (rng() - 0.5) * 0.18)
    at.setFromMatrixPosition(frame)
    addUrbanBuilding(opaque, lights, frame, lane, i, rng, finished ? (r: number) => !behindBoard(at.x, at.z, r) : () => false, finished)
  }

  // A continuous service edge makes the city touch the railway. Without it,
  // even detailed facades still floated as isolated props on an empty lawn.
  // Every cabinet, guard and pipe is baked into the two existing district
  // draws.
  for (let i = 0; i < 15; i++) {
    const side = i % 3 === 0 ? -1 : 1
    const t = (a + span * (0.31 + 0.42 * ((i + 0.5) / 15))) % 1
    const frame = frameAt(track, t, side * (12.4 + (i % 2) * 1.2))
    opaque.box(frame, [0, 0.48, 0], [0.28, 0.96, 7.2], 0x394148)
    for (const z of [-3.25, 0, 3.25]) {
      opaque.box(frame, [0, 1.35, z], [0.18, 1.75, 0.18], 0x252b30)
    }
    opaque.box(frame, [0, 1.7, 0], [0.14, 0.12, 6.8], 0x252b30)
    if (i % 2 === 0) {
      opaque.box(frame, [side * 0.55, 0.95, -1.7], [0.9, 1.9, 1.45], i % 4 ? 0x7f8582 : 0x52685d)
      opaque.box(frame, [side * 0.58, 1.96, -1.7], [0.98, 0.14, 1.53], 0x262d31)
      lights.box(frame, [side * 1.06, 1.15, -1.7], [0.04, 0.18, 0.32], 0xffa95d)
    }
  }
}

function addMachiya(
  opaque: GeometryBatch,
  lights: GeometryBatch,
  frame: THREE.Matrix4,
  side: number,
  variant: number,
  rng: () => number,
) {
  const w = 5.8 + rng() * 2.2
  // Real machiya are narrow and deep. More importantly for the moving cab,
  // this closes the empty-lawn gaps without adding a single building/draw.
  const d = 11.0 + rng() * 5.0
  const h = 5.0 + rng() * 1.1
  const face = side * w / 2
  const plaster = [0xd1b887, 0xb8916c, 0xddc9a0, 0xa88868][variant % 4]
  const timber = [0x3b281d, 0x553822, 0x292522][variant % 3]
  const roof = [0x34434a, 0x47433e, 0x2c3942][variant % 3]

  opaque.box(frame, [0, h / 2, 0], [w, h, d], plaster)
  opaque.box(frame, [face + side * 0.08, 1.4, 0], [0.22, 2.8, d * 0.9], timber)
  opaque.box(frame, [face + side * 0.16, 3.7, 0], [0.3, 0.22, d * 0.95], timber)

  // Paired kawara planes and long eaves; the ridge runs with the track.
  opaque.box(frame, [-w * 0.27, h + 0.36, 0], [w * 0.58, 0.25, d + 1.1], roof, [0, 0, 0.22])
  opaque.box(frame, [w * 0.27, h + 0.36, 0], [w * 0.58, 0.25, d + 1.1], roof, [0, 0, -0.22])
  opaque.cylinder(frame, [0, h + 0.95, 0], [0.22, d + 1.2, 0.22], roof, 8, [Math.PI / 2, 0, 0])

  // Lattice rhythm, noren and air conditioner: small, repeated signals of a
  // lived-in Japanese street rather than ornamental "Japan" pasted on top.
  // 0.96 m still reads as a dense machiya lattice at cab distance; the old
  // 0.55 m rhythm spent ~2k triangles on bars smaller than a phone pixel.
  for (let z = -d * 0.38; z <= d * 0.38; z += 0.96) {
    opaque.box(frame, [face + side * 0.22, 1.55, z], [0.12, 2.45, 0.1], timber)
  }
  for (const y of [0.55, 1.35, 2.15]) {
    opaque.box(frame, [face + side * 0.24, y, 0], [0.12, 0.1, d * 0.86], timber)
  }
  lights.box(frame, [face + side * 0.28, 3.75, -d * 0.18], [0.08, 1.15, d * 0.18], 0xffc16d)
  lights.box(frame, [face + side * 0.28, 3.75, d * 0.18], [0.08, 1.15, d * 0.18], 0xffc16d)
  // The cab sees the gable ends for most of the approach. Give them the same
  // timber lattice hierarchy as the long elevation.
  for (const zFace of [-1, 1]) {
    const z = zFace * (d / 2 + 0.04)
    // Ground-floor noren/shopfront blocks are large colour masses on the
    // approach, then reveal their lattice as the cab draws alongside.
    opaque.box(
      frame,
      [0, 1.35, z + zFace * 0.06],
      [w * 0.72, 2.35, 0.08],
      [0x7b2f2b, 0x2f4b5e, 0x7a5531, 0x46563b][variant % 4],
    )
    opaque.box(frame, [0, 2.65, z], [w * 0.84, 0.18, 0.12], timber)
    for (const x of [-0.32, -0.16, 0, 0.16, 0.32]) {
      opaque.box(frame, [x * w, 1.45, z], [0.11, 2.45, 0.12], timber)
    }
    lights.box(frame, [-w * 0.22, 3.75, z + zFace * 0.025], [w * 0.24, 1.05, 0.06], 0xffc16d)
    lights.box(frame, [w * 0.22, 3.75, z + zFace * 0.025], [w * 0.24, 1.05, 0.06], 0xffc16d)
    opaque.box(frame, [0, 2.72, z + zFace * 0.35], [w * 0.88, 0.16, 0.72], roof)
    for (const x of [-0.36, 0.36]) {
      opaque.box(frame, [x * w, 2.35, z + zFace * 0.3], [0.12, 0.8, 0.12], timber)
    }
  }
  opaque.box(frame, [face + side * 0.46, 1.5, d * 0.36], [0.65, 0.55, 1.0], 0xb8b7aa)
  if (variant % 3 === 0) {
    opaque.box(frame, [face + side * 0.42, 2.55, 0], [0.5, 0.8, d * 0.48], 0x923d32)
  }
}

function buildMarketEdge(opaque: GeometryBatch, lights: GeometryBatch, track: Track) {
  const rng = worldStream('art021-nishiki-edge')
  const a = track.markerFor(SUSUKINO).tFraction
  const b = track.markerFor(NISHIKI).tFraction
  const span = ((b - a + 1) % 1) || 0.02

  for (let i = 0; i < 24; i++) {
    const lane = rng() < 0.52 ? 1 : -1
    const jitter = (rng() - 0.5) * 0.022
    const t = (a + span * (0.2 + 0.53 * ((i + 0.5) / 24) + jitter)) % 1
    const offset = lane * (14.9 + rng() * 5.8)
    const frame = frameAt(track, t, offset, (rng() - 0.5) * 0.12)
    addMachiya(opaque, lights, frame, lane, i, rng)
  }

  // Low timber boundaries, stone plinths and warm shop markers close the
  // ground plane into a narrow Kyoto lane. This layer is deliberately lower
  // than the houses: it adds parallax and human scale without blocking their
  // roof silhouette.
  for (let i = 0; i < 17; i++) {
    const side = i % 4 < 2 ? 1 : -1
    const t = (a + span * (0.24 + 0.48 * ((i + 0.5) / 17))) % 1
    const frame = frameAt(track, t, side * (12.8 + (i % 3) * 0.7))
    opaque.box(frame, [0, 0.32, 0], [0.7, 0.64, 6.2], 0x807666)
    for (const z of [-2.75, -0.9, 0.95, 2.8]) {
      opaque.box(frame, [0, 1.12, z], [0.18, 1.65, 0.18], 0x3f3026)
    }
    opaque.box(frame, [0, 1.55, 0], [0.16, 0.12, 5.8], 0x3f3026)
    opaque.box(frame, [0, 1.02, 0], [0.12, 0.1, 5.8], 0x5c4432)
    if (i % 3 === 0) {
      opaque.box(frame, [side * 0.52, 1.25, 1.85], [0.72, 1.85, 0.22], i % 2 ? 0x8b3e31 : 0x33465a)
      lights.box(frame, [side * 0.65, 2.25, 1.85], [0.38, 0.55, 0.38], MARKET.warm)
    }
  }
}

export type ArtPass021Report = Art021StaticReport

export class ArtPass021 {
  readonly report: ArtPass021Report
  private readonly snowMeshes: THREE.Mesh[] = []
  private readonly lightMaterials: THREE.MeshStandardMaterial[] = []
  /** D5-2: Susukino's window panes, glass by day (null under `?facdepth=off`). */
  private edgeGlass: THREE.MeshStandardMaterial | null = null

  constructor(scene: THREE.Scene, track: Track) {
    let meshes = 0
    let triangles = 0

    const finishSet = (
      name: string,
      build: (batches: Record<BatchKind, GeometryBatch>) => void,
    ) => {
      const batches = createArtBatches()
      build(batches)
      for (const kind of ['opaque', 'glass', 'light', 'snow'] as const) {
        const geometry = batches[kind].finish()
        if (!geometry) continue
        const glass = kind === 'light' && name === 'susukino-edge' && GFX.facadeDepth
        const material = makeMaterial(kind, { tintEmissive: glass && GFX.polish })
        const mesh = tagGroup(new THREE.Mesh(geometry, material), `art021-${name}-${kind}`)
        // The canopy must shade its own platform. Thousands of sub-pixel
        // facade bars in the moving neighbourhood do not earn a second
        // shadow pass on mobile; they still receive the world's shadows.
        mesh.castShadow = kind === 'opaque' && name.endsWith('-station')
        mesh.receiveShadow = kind === 'opaque' || kind === 'snow'
        if (kind === 'glass') mesh.renderOrder = 2
        if (kind === 'snow') {
          mesh.visible = false
          this.snowMeshes.push(mesh)
        }
        if (kind === 'light') {
          if (glass) this.edgeGlass = material
          else this.lightMaterials.push(material)
        }
        scene.add(mesh)
        meshes++
        triangles += trianglesOf(geometry)
      }
    }

    finishSet('susukino-station', (b) => addSusukinoStation(stationSinks(b, stationFrame(track, SUSUKINO))))
    finishSet('nishiki-station', (b) => addNishikiStation(stationSinks(b, stationFrame(track, NISHIKI))))
    finishSet('susukino-edge', (b) => buildUrbanEdge(b.opaque, b.light, track, GFX.facadeDepth))
    finishSet('nishiki-edge', (b) => buildMarketEdge(b.opaque, b.light, track))

    this.report = {
      stations: ['susukino', 'nishiki'],
      meshes,
      triangles,
      designDrawsDay: meshes - this.snowMeshes.length,
      designDrawsWinter: meshes,
    }
    enforceStaticArtBudget(
      this.report,
      import.meta.env.DEV,
      (message) => console.error(`[ArtPass021] PRESUPUESTO EXCEDIDO; producción continúa: ${message}`),
    )
    if (import.meta.env?.DEV) console.info(`[ArtPass021] ${JSON.stringify(this.report)}`)
  }

  setSeason(season: Season) {
    const winter = season === 'winter'
    for (const mesh of this.snowMeshes) mesh.visible = winter
  }

  update(nightFactor: number) {
    // Keep the authored amber/cyan/magenta hue. At 1.6 these panels clipped
    // to white under the game's tone mapping, turning Susukino into the same
    // monochrome window grid as the legacy skyline.
    const glow = 0.14 + THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.82) * 0.82
    for (const material of this.lightMaterials) material.emissiveIntensity = glow
    if (this.edgeGlass) {
      // D5-2: glass at noon, lit panes once the lamps come on — the same
      // factor, without the 0.14 the panes glowed at in daylight (that glow
      // was the cream of the «parches planos»).
      this.edgeGlass.emissiveIntensity = THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.82) * (GFX.polish ? 1.94 : 0.96)
    }
  }
}
