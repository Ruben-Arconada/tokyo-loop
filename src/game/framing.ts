// ————————————————————————————————————————————————————————————————
// Framing: how much of a landscape phone the windscreen gets.
//
// The game's lens used to be a fixed VERTICAL field of view of 68°. On a 4:3
// or 16:10 screen that is a fine picture. On a phone held sideways (19.5:9) it
// is a 111° horizontal lens: the windscreen — the only place the world shows
// — shrank to a quarter of the screen, and the top third of the frame was a
// plain cab ceiling sitting behind the HUD's top band.
//
// Two moves, neither of which touches the driver's eye, the glass or any
// dimension of the cab (they are shared with the train seen from outside):
//
//  1. A CAPPED HORIZONTAL field of view. Past 16:10 the vertical angle closes
//     until the glass spans the gap the HUD leaves free — measured on the real
//     HUD (its DOM rects and the safe-area), not assumed. The cap can only
//     ever narrow the lens: 4:3 and 16:10 keep their 68° exactly, by a floor
//     on the horizontal angle equal to what 68° gives at 16:10.
//  2. A vertical LENS SHIFT (an off-axis frustum, `camera.setViewOffset`) in
//     the cab only, that slides the picture up or down until the glass sits
//     in the free band between the HUD's top strip and its bottom row. It is
//     a crop, not a tilt: verticals stay vertical and the horizon stays flat.
//
// Pure, no three and no DOM at import time: the solver is exercised under
// node's own runner (test/framing.test.ts). The one DOM reader at the bottom
// is called by Game, never at import.
// ————————————————————————————————————————————————————————————————

/**
 * The cab's glazing as seen from the driver's eye, in TANGENTS (offset / depth),
 * so it is independent of where the cab is in the world. Exported by
 * CabInterior as `CAB_FRAMING`, derived from TrainConsist's shared constants.
 */
// One number for the station camera's lens: the kit's contract (which keeps
// that view clear) and this module must read the same one.
import { CCTV_FOV } from './cctvMount.ts'
export interface CabFraming {
  /** Top edge of the windscreen glass: y / depth, positive up. */
  readonly glassTop: number
  /** Bottom edge (the sill): y / depth, negative. */
  readonly glassBottom: number
  /** Half-width of the glass: |x| / depth. */
  readonly glassHalf: number
  /** The 運転士側窓 openings in eye-local metres: wall plane |x|, the near and far edge of the opening (distance ahead), and its sill and head (y). */
  readonly side: { readonly x: number; readonly near: number; readonly far: number; readonly bottom: number; readonly top: number }
}

export type FramingMode = 'cab' | 'exterior' | 'platform'

/** A rectangle in CSS pixels, y down — what getBoundingClientRect gives. */
export interface ScreenRect {
  x0: number
  y0: number
  x1: number
  y1: number
  /**
   * Shown only in some states (the wet/snowy rail advisory, the tester's fps
   * chip). Counted by the instrument as cover, ignored by the fit: the lens
   * is only re-solved on a resize or a change of view, and must not depend on
   * whether it happened to be raining at that moment.
   */
  transient?: boolean
}

export interface SafeInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface FramingInput {
  /** Viewport in CSS px — the canvas's size. */
  width: number
  height: number
  mode: FramingMode
  /** `?frame=legacy`: the 0.2.3 lens, fixed 68° vertical, no shift. */
  legacy: boolean
  /** The persistent HUD's rectangles, in CSS px. */
  hud: readonly ScreenRect[]
  safe: SafeInsets
  cab: CabFraming
  /** Override of `FRAMING.clearCore`, for calibration sweeps and tests. */
  clearCore?: number
}

export interface Framing {
  /** Vertical field of view in degrees — what goes in `camera.fov`. */
  fovY: number
  /** Resulting horizontal field of view, degrees (reported, not applied). */
  fovX: number
  /** Lens shift in NDC: the picture moves UP by this much (0 outside the cab). */
  shiftY: number
}

// ── Calibration ─────────────────────────────────────────────────────────────
export const FRAMING = Object.freeze({
  /** The game's own lens (cab and outside orbit) — unchanged from 0.2.3. */
  normalFov: 68,
  /** The platform CCTV lens: Rubén's choice (2026-07-30), never touched by the fit. */
  cctvFov: CCTV_FOV,
  /**
   * The widest aspect that keeps `normalFov` untouched. The floor on the
   * horizontal angle is what 68° vertical gives here (94.66°): narrower
   * screens can never be zoomed, wider ones can be zoomed up to that cap.
   */
  untouchedAspect: 16 / 10,
  /**
   * How much of the glass, about its centre, must be clear of the HUD. The
   * acta's gate is the central 70 %; 0.72 plus `marginPx` keeps that gate
   * with room to spare while letting the glass's corners slip under the
   * left chip column and the speed box. Measured on the 0.2.3 HUD at
   * 852×393 / 844×390 with the island's safe-area (59/0/59/21): 0.86 gives
   * 32 % of visible glass, 0.75 gives 37–38 %, 0.72 gives 39 % — the cap
   * then binds before the HUD does. Without insets the cap binds at any of
   * them (45 %). Raise toward 1 for a smaller, fully clear windscreen.
   */
  clearCore: 0.72,
  /** Breathing room, CSS px, between that clear core and any HUD rect. */
  marginPx: 6,
  /** The furthest the lens may shift, in NDC (1 = half a screen). Beyond this the desk eats the frame. */
  maxShift: 0.3,
  /** Never narrower than this, whatever the HUD does: a floor against a bogus measurement (a HUD rect across the middle). */
  minFov: 48,
})

const RAD = Math.PI / 180
const tanHalf = (deg: number) => Math.tan((deg * RAD) / 2)
const fromTanHalf = (t: number) => (2 * Math.atan(t)) / RAD

/** Horizontal field of view (degrees) for a vertical one at an aspect. */
export function horizontalFov(fovY: number, aspect: number): number {
  return fromTanHalf(tanHalf(fovY) * aspect)
}

/**
 * The narrowest vertical fov the cap allows at this aspect: the one whose
 * horizontal angle equals 68° at 16:10. ≥ 68 at 16:10 and below, so those
 * screens are never touched.
 */
export function fovFloorFor(aspect: number): number {
  return fromTanHalf((tanHalf(FRAMING.normalFov) * FRAMING.untouchedAspect) / aspect)
}

/**
 * Where the windscreen lands on screen, in CSS px, for a lens.
 * `e5` = 1 / tan(fovY/2); the shift moves the picture up by `shift` NDC.
 */
export function glassRect(cab: CabFraming, width: number, height: number, e5: number, shift: number): ScreenRect {
  const halfPx = (cab.glassHalf * e5 * height) / 2
  const cx = width / 2
  const topNdc = cab.glassTop * e5 + shift
  const botNdc = cab.glassBottom * e5 + shift
  return { x0: cx - halfPx, x1: cx + halfPx, y0: ((1 - topNdc) * height) / 2, y1: ((1 - botNdc) * height) / 2 }
}

/** A rect shrunk about its centre to `k` of its width and height. */
export function coreOf(r: ScreenRect, k: number): ScreenRect {
  const hx = ((r.x1 - r.x0) * (1 - k)) / 2
  const hy = ((r.y1 - r.y0) * (1 - k)) / 2
  return { x0: r.x0 + hx, x1: r.x1 - hx, y0: r.y0 + hy, y1: r.y1 - hy }
}

/**
 * The lens shift (NDC) that puts the glass's clear core in a free band, the
 * one nearest to no shift at all; `null` if no shift within ±maxShift does.
 *
 * The glass is centred horizontally, so only the HUD rects that overlap the
 * core's columns matter, and each one forbids an interval of core positions.
 */
function bestShift(input: FramingInput, e5: number): number | null {
  const { cab, width: w, height: h, safe, hud } = input
  const k = input.clearCore ?? FRAMING.clearCore
  const m = FRAMING.marginPx
  const g0 = coreOf(glassRect(cab, w, h, e5, 0), k)
  const coreH = g0.y1 - g0.y0
  // The core's top edge (px), unshifted, and the shift → px conversion: +1 NDC is h/2 px up.
  const top0 = g0.y0
  const pxPerNdc = h / 2
  // Allowed range for the core's top edge on screen.
  let lo = Math.max(safe.top, top0 - FRAMING.maxShift * pxPerNdc)
  let hi = Math.min(h - safe.bottom - coreH, top0 + FRAMING.maxShift * pxPerNdc)
  if (g0.x0 < safe.left || g0.x1 > w - safe.right) return null
  if (lo > hi) return null
  // Forbidden intervals of the core's top edge, from every rect in its columns.
  const forbidden: Array<[number, number]> = []
  for (const r of hud) {
    if (r.transient) continue
    if (r.x1 <= g0.x0 - m || r.x0 >= g0.x1 + m) continue
    // core [t, t+coreH] intersects [r.y0 - m, r.y1 + m] ⇔ t in (r.y0 - m - coreH, r.y1 + m)
    forbidden.push([r.y0 - m - coreH, r.y1 + m])
  }
  // Candidate positions: the unshifted one, and every edge of a forbidden interval.
  let best: number | null = null
  const consider = (t: number) => {
    if (t < lo - 1e-9 || t > hi + 1e-9) return
    for (const [a, b] of forbidden) if (t > a + 1e-9 && t < b - 1e-9) return
    if (best === null || Math.abs(t - top0) < Math.abs(best - top0)) best = t
  }
  consider(Math.min(hi, Math.max(lo, top0)))
  for (const [a, b] of forbidden) {
    consider(a)
    consider(b)
  }
  if (best === null) return null
  // Core top moved from top0 to best px; moving up (smaller y) is a positive shift.
  return (top0 - (best as number)) / pxPerNdc
}

/**
 * The lens for this screen, HUD and camera.
 *
 * Exterior shares the cab's capped angle so a change of view is not also a
 * change of zoom, but never the shift: the orbit has no glass to place. The
 * platform camera keeps its own wide lens.
 */
export function solveFraming(input: FramingInput): Framing {
  const aspect = input.width / input.height
  const out = (fovY: number, shiftY: number): Framing => ({ fovY, fovX: horizontalFov(fovY, aspect), shiftY })
  if (input.mode === 'platform') return out(FRAMING.cctvFov, 0)
  const normal = FRAMING.normalFov
  if (input.legacy || !(aspect > 0) || !Number.isFinite(aspect)) return out(normal, 0)
  const floor = Math.max(FRAMING.minFov, fovFloorFor(aspect))
  if (floor >= normal) return out(normal, 0)

  // Largest glass (narrowest fov) whose clear core fits the free band.
  // Feasibility is monotone in the glass size — a bigger core only overlaps
  // more — so a bisection on tan(fov/2) finds the edge.
  const feasible = (fov: number) => bestShift(input, 1 / tanHalf(fov)) !== null
  let fovY: number
  if (feasible(floor)) fovY = floor
  else if (!feasible(normal)) fovY = normal
  else {
    let wide: number = normal
    let narrow: number = floor
    for (let i = 0; i < 40; i++) {
      const mid = (wide + narrow) / 2
      if (feasible(mid)) wide = mid
      else narrow = mid
    }
    fovY = wide
  }
  if (fovY >= normal) return out(normal, 0)
  const shift = input.mode === 'cab' ? (bestShift(input, 1 / tanHalf(fovY)) ?? 0) : 0
  return out(fovY, shift)
}

// ── The instrument (`data-frame`) ───────────────────────────────────────────

export interface FrameReport {
  /** Windscreen on screen and not under the HUD, % of the screen. */
  moonPct: number
  /** Windscreen on screen, HUD or not, %. */
  moonOnScreenPct: number
  /** World through any glass (windscreen + side windows), not under the HUD, %. */
  freeWorldPct: number
  /** PERSISTENT HUD pixels inside the central 70 % of the glass (the acta's gate: 0). */
  hudInCorePx: number
}

const inside = (r: ScreenRect, x: number, y: number) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1

/**
 * Measures a cab framing by sampling the screen every `step` CSS px: does this
 * pixel see the world, and is it under the HUD. Analytic in the rays, so it
 * needs no render and no GL. Called on resize and change of view, dev only.
 */
export function measureFraming(input: FramingInput, f: Framing, step = 2): FrameReport {
  const { width: w, height: h, cab, hud } = input
  const e5 = 1 / tanHalf(f.fovY)
  const e0 = e5 / (w / h)
  const glass = glassRect(cab, w, h, e5, f.shiftY)
  const core = coreOf(glass, 0.7)
  let total = 0
  let moon = 0
  let moonAll = 0
  let world = 0
  let coreHud = 0
  const s = cab.side
  for (let y = step / 2; y < h; y += step) {
    // Pixel → NDC → view-ray tangent (x right, y up, per unit of depth ahead).
    const ty = ((1 - (2 * y) / h) - f.shiftY) / e5
    for (let x = step / 2; x < w; x += step) {
      total++
      const tx = ((2 * x) / w - 1) / e0
      let underHud = false
      let underPersistent = false
      for (let i = 0; i < hud.length; i++) {
        if (inside(hud[i], x, y)) {
          underHud = true
          if (!hud[i].transient) {
            underPersistent = true
            break
          }
        }
      }
      const inGlass = Math.abs(tx) <= cab.glassHalf && ty <= cab.glassTop && ty >= cab.glassBottom
      let sees = inGlass
      if (!sees && Math.abs(tx) > 1e-6) {
        const depth = s.x / Math.abs(tx)
        const yy = ty * depth
        sees = depth >= s.near && depth <= s.far && yy >= s.bottom && yy <= s.top
      }
      if (inGlass) {
        moonAll++
        if (!underHud) moon++
      }
      if (sees && !underHud) world++
      if (underPersistent && inside(core, x, y)) coreHud++
    }
  }
  const pct = (n: number) => Math.round((1000 * n) / total) / 10
  return {
    moonPct: pct(moon),
    moonOnScreenPct: pct(moonAll),
    freeWorldPct: pct(world),
    hudInCorePx: coreHud * step * step,
  }
}

// ── Reading the real HUD ────────────────────────────────────────────────────

/**
 * The persistent HUD's rectangles: the visible children of the HUD layers. A
 * child that spans most of the screen's width (a flex bar such as the top
 * strip) is replaced by its own children, so the empty middle of a bar does
 * not count as HUD. Toasts and cards are not in these layers; the CCTV
 * overlay and the screen-reader announcer are skipped by class; the chips
 * that come and go with the game's state are marked `transient`.
 */
export const TRANSIENT_HUD = ['rail-chip', 'perf-chip'] as const

export function readHudRects(layers: readonly Element[], viewportWidth: number): ScreenRect[] {
  const out: ScreenRect[] = []
  const visit = (el: Element, depth: number) => {
    const cls = el.classList
    if (cls.contains('hidden') || cls.contains('cctv') || cls.contains('sr-announcer')) return
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return
    // A wide bar with a fill of its own (the line diagram's track) IS cover;
    // only a transparent layout box is looked through.
    const painted = !/^(transparent|rgba\(.*,\s*0\))$/.test(style.backgroundColor) || (style.backdropFilter && style.backdropFilter !== 'none')
    if (!painted && r.width > viewportWidth * 0.6 && el.children.length > 0 && depth < 3) {
      for (const child of Array.from(el.children)) visit(child, depth + 1)
      return
    }
    const transient = TRANSIENT_HUD.some((c) => cls.contains(c))
    out.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, transient })
  }
  for (const layer of layers) for (const child of Array.from(layer.children)) visit(child, 0)
  return out
}
