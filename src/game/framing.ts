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
import { cabInstruments, getCabView, getCabViewSource, type CabView, type CabViewSource } from './cabView.ts'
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

/** A box in the same TANGENTS as CabFraming (x right, y up, per unit of depth ahead of the eye). */
export interface TangentBox {
  readonly x0: number
  readonly x1: number
  readonly y0: number
  readonly y1: number
}

/**
 * The instruments the driver may never lose (D4-1), as the eye sees them:
 * each one's bounding box in tangents. Exported by CabInterior as
 * `CAB_INSTRUMENT_EXTENT`, derived from the desk's own dimensions.
 */
export interface CabInstrumentExtent {
  /** 速度計, its whole bezel. */
  readonly speedometer: TangentBox
  /** The BC/MR pressure gauge, its whole bezel. */
  readonly pressure: TangentBox
  /** The 戸締 / ATS / 非常 annunciator strip with its printed legend. */
  readonly annunciators: TangentBox
  /** The 次は / NEXT screen. */
  readonly next: TangentBox
}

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
  /**
   * Some reference layouts include a reserved subtitle rectangle even
   * when empty. The classic lens counts that space as cover. Wide framing
   * and the measurements treat it as transient (D4-1).
   */
  speaking?: boolean
  /**
   * A child of a `display: contents` wrapper — the load and score chips in
   * `.hud-left-stack` everywhere but the landscape `hud-rc` column. The
   * wrapper has no box, so until D4-1's review these chips were never read:
   * the CLASSIC fit has always framed without them and keeps doing so (its
   * lens must not move a pixel); the WIDE view and every measurement count
   * them, because they are on screen all the time.
   */
  unboxed?: boolean
}

/** Cover that is there all the time — what the wide view and the gates measure against. */
export const persistentCover = (r: ScreenRect) => !r.transient && !r.speaking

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
  /** Which cab framing (cabView.ts). Missing = the one in force, `getCabView()`. */
  view?: CabView
  /** The mandatory instruments. Missing = the ones CabInterior registered (cabView.ts). */
  instruments?: CabInstrumentExtent
  /** A compact physical desk is available in the wide portrait view. */
  portraitDesk?: boolean
}

export interface Framing {
  /** Fixed downward angle of the seated eye in portrait, in radians. */
  pitchDown?: number
  /** Vertical field of view in degrees — what goes in `camera.fov`. */
  fovY: number
  /** Resulting horizontal field of view, degrees (reported, not applied). */
  fovX: number
  /** Lens shift in NDC: the picture moves UP by this much (0 outside the cab). */
  shiftY: number
  /**
   * The cab view this screen EFFECTIVELY gets — not the one asked for: a
   * request for 'wide' that the solver cannot honour (no instruments known,
   * nothing up to 68° holds them, `?frame=legacy`) is 'classic' here. Set in
   * every mode (outside the cab it says what the cab would get), so the
   * PerfLog and `data-frame` can always state it (D4-1, Sam).
   */
  view?: CabView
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

/**
 * The WIDE cab view (design meeting 4, D4-1). Not one number of it is a field
 * of view: the lens is DERIVED, in tangents from the eye, from the glass and
 * from CAB_INSTRUMENT_EXTENT, so a change to the desk moves it by itself.
 */
export const WIDE_FRAMING = Object.freeze({
  /**
   * Tangent kept above the glass's top edge: the visor's lip, a dark frame
   * that says "cab" above the world. Never 0 — then the header is gone and
   * the glass reads as a picture with no room around it (Yui).
   */
  lip: 0.03,
  /** Tangent kept around every mandatory instrument (≈ 2 % of the frame at 4:3). */
  instrumentMargin: 0.03,
  /** The furthest the wide lens may shift, NDC. The classic keeps FRAMING.maxShift. */
  maxShift: 0.45,
  /** Clear core of the glass against the HUD, reached `coreRamp` past 16:10 (`wideCoreShare`; classic: FRAMING.clearCore). */
  clearCore: 0.7,
  /** The instrument gate: this share of each instrument inside the frame and clear of the HUD… */
  instrumentsIn: 0.95,
  /** …with the frame taken this far in from every edge (fraction of the screen). */
  frameMargin: 0.02,
  /** A partly covered instrument may lose at most this share of what the classic view shows of it (`instrumentFloor`). */
  instrumentGive: 0.5,
  /** Aspect span past 16:10 over which the clear core grows from 0 to `clearCore` (`wideCoreShare`). */
  coreRamp: 0.15,
  /** Even steps tried along the admissible shift range at each lens. */
  shiftSteps: 24,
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
    if (r.transient || r.unboxed) continue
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
  const classic: Framing = { ...solveClassic(input), view: 'classic' }
  if (input.legacy || (input.view ?? getCabView()) !== 'wide') return classic
  if (input.portraitDesk && input.width > 0 && input.width < input.height) {
    if (input.mode !== 'cab') return { ...classic, view: 'wide' }
    // At 430 × 932 give both hands room below the gauges. A shorter or
    // wider screen already has more room across the desk. Keep more track.
    const aspect = input.width / input.height
    const narrow = Math.max(0, Math.min(1, (.60 - aspect) / .138))
    const fovY = 72 + 6 * narrow
    return { fovY, fovX: horizontalFov(fovY, aspect), shiftY: 0, pitchDown: (9 + 2 * narrow) * RAD, view: 'wide' }
  }
  const instruments = input.instruments ?? cabInstruments()
  if (!instruments) return classic
  // Outside the cab the lens stays the classic one; the wide solve only
  // decides what the cab would get, for the report.
  const cabInput: FramingInput = input.mode === 'cab' ? input : { ...input, mode: 'cab' }
  const cabClassic = input.mode === 'cab' ? classic : solveClassic(cabInput)
  const wide = solveWide(cabInput, instruments, cabClassic)
  if (!wide) return classic
  return input.mode === 'cab' ? { ...wide, view: 'wide' } : { ...classic, view: 'wide' }
}

/** Today's lens (0.2.3 + the landscape fit): the classic view, and every camera but the wide cab. */
function solveClassic(input: FramingInput): Framing {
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

// ── The wide cab view (D4-1) ────────────────────────────────────────────────

/** The mandatory instruments as a list, in a fixed order. */
export function instrumentBoxes(inst: CabInstrumentExtent): Array<[keyof CabInstrumentExtent, TangentBox]> {
  return [
    ['speedometer', inst.speedometer],
    ['pressure', inst.pressure],
    ['annunciators', inst.annunciators],
    ['next', inst.next],
  ]
}

/** The tangents every wide lens keeps in frame: the visor's lip, the lowest instrument, the outermost one. */
export function wideBounds(cab: CabFraming, inst: CabInstrumentExtent) {
  const boxes = instrumentBoxes(inst).map(([, b]) => b)
  const lowest = Math.min(...boxes.map((b) => b.y0))
  const outer = Math.max(...boxes.map((b) => Math.max(Math.abs(b.x0), Math.abs(b.x1))))
  return {
    top: cab.glassTop + WIDE_FRAMING.lip,
    bottom: lowest - WIDE_FRAMING.instrumentMargin,
    side: outer + WIDE_FRAMING.instrumentMargin,
  }
}

/** A tangent box on screen (CSS px, y down) under a lens given by tan(fovY/2) and its shift. */
export function tangentRect(b: TangentBox, width: number, height: number, tanHalfY: number, shift: number): ScreenRect {
  const tanHalfX = tanHalfY * (width / height)
  const px = (tx: number) => ((tx / tanHalfX + 1) * width) / 2
  const py = (ty: number) => ((1 - (ty / tanHalfY + shift)) * height) / 2
  return { x0: px(b.x0), x1: px(b.x1), y0: py(b.y1), y1: py(b.y0) }
}

/** Project a rig-local angular box after lowering the eye. The upper
 * corners of the desk are closer to the lens than the lower ones. */
function pitchedBox(b: TangentBox, pitch: number): TangentBox {
  if (!pitch) return b
  const c = Math.cos(pitch), s = Math.sin(pitch)
  const near = c - b.y1 * s, far = c - b.y0 * s
  return {
    x0: b.x0 / (b.x0 < 0 ? near : far),
    x1: b.x1 / (b.x1 > 0 ? near : far),
    y0: (c * b.y0 + s) / far,
    y1: (c * b.y1 + s) / near,
  }
}

/**
 * How much of the glass, about its centre, the wide lens keeps clear of the
 * persistent HUD at this aspect. Up to 16:10 the acta frames the wide view by
 * the cab alone (lip, lowest instrument, 戸締) and asks no clear core, so
 * the share is 0 — the glass's centre point, the track's vanishing point,
 * still has to be free. Past 16:10 it grows to `WIDE_FRAMING.clearCore` over
 * `coreRamp` of aspect instead of switching on at once: a constraint that
 * appears all at once at one aspect opens the lens all at once there, and a
 * window dragged across 16:10 jumped by up to 9° (D4-1 review).
 */
export function wideCoreShare(aspect: number): number {
  const u = Math.min(1, Math.max(0, (aspect - FRAMING.untouchedAspect) / WIDE_FRAMING.coreRamp))
  return WIDE_FRAMING.clearCore * u * u * (3 - 2 * u)
}

/**
 * The wide lens: the tightest one, scanned outward from the acta's closed
 * form, that holds every bound at once —
 *
 *  · the glass's top plus the lip, the lowest instrument and the outermost
 *    one (the 戸締 cell at 4:3) inside the frame: the closed form
 *    `tMin = max((top − bottom)/2, side/aspect)`, centred on them by the view
 *    offset — a crop, no tilt;
 *  · each mandatory instrument ≥ 95 % inside the frame, 2 % in from its edges;
 *  · each one as clear of the persistent HUD as `instrumentFloor` asks — the
 *    acta's "out of every HUD rect where today it is", with a floor where
 *    today it is only partly out;
 *  · the glass's clear core (`wideCoreShare`) under no persistent HUD rect.
 *
 * ONE search at every aspect: with no HUD in the way the first lens it tries
 * is the closed form itself, so 4:3 and 16:10 come out exactly as the acta
 * derives them, and when the HUD does get in the way (the 4:3 load and score
 * chips over the 戸締 strip, a phone-sized HUD in a 16:10 window) it is
 * answered the same way on both sides of 16:10 — no second branch to jump to.
 *
 * null (= the classic lens) where nothing up to the game's 68° does.
 */
function solveWide(input: FramingInput, inst: CabInstrumentExtent, classic: Framing): Framing | null {
  const { width: w, height: h } = input
  const aspect = w / h
  if (!(aspect >= 1) || !Number.isFinite(aspect)) return null
  const { top, bottom, side } = wideBounds(input.cab, inst)
  const out = (t: number, shiftY: number): Framing => {
    const fovY = fromTanHalf(t)
    return { fovY, fovX: horizontalFov(fovY, aspect), shiftY }
  }
  const tMin = Math.max((top - bottom) / 2, side / aspect, tanHalf(FRAMING.minFov))
  if (tMin >= tanHalf(FRAMING.normalFov)) return null
  const centred = (t: number) => -(top + bottom) / (2 * t)

  const hud = input.hud.filter(persistentCover)
  const classicShares = instrumentShares(input, classic, inst)
  const floor = instrumentFloor(classicShares)
  const gate = 100 * WIDE_FRAMING.instrumentsIn
  // Instruments the classic lens keeps clear: the shifts where one of them
  // just touches a HUD rect are candidates (`passes` then decides, at 95 %).
  const keepClear = instrumentBoxes(inst)
    .filter(([name]) => floor[name] >= gate)
    .map(([, box]) => box)
  const passes = (f: Framing) => {
    const s = instrumentShares(input, f, inst)
    return instrumentBoxes(inst).every(([name]) => s[name].inFrame >= gate && s[name].clear >= floor[name])
  }
  const k = wideCoreShare(aspect)
  const m = FRAMING.marginPx
  const pxPerNdc = h / 2
  const { safe } = input
  /** Every admissible shift at this lens, nearest the centred one first. */
  const shifts = (t: number): number[] => {
    if (side > t * aspect) return []
    // The lip and the lowest instrument on screen: (1 − s)·t ≥ top and −(1 + s)·t ≤ bottom.
    let a = Math.max(-WIDE_FRAMING.maxShift, -bottom / t - 1)
    let b = Math.min(WIDE_FRAMING.maxShift, 1 - top / t)
    const core0 = coreOf(glassRect(input.cab, w, h, 1 / t, 0), k)
    if (k > 0 && (core0.x0 < safe.left || core0.x1 > w - safe.right)) return []
    // A shift s moves everything up by s·h/2 px; the core stays inside the safe band.
    a = Math.max(a, (core0.y1 - (h - safe.bottom)) / pxPerNdc)
    b = Math.min(b, (core0.y0 - safe.top) / pxPerNdc)
    if (a > b + 1e-12) return []
    // Forbidden shifts: [y0, y1] at s = 0 sits at [y0 − s·p, y1 − s·p], which meets [r0, r1] for s in ((y0 − r1)/p, (y1 − r0)/p).
    const forbidden: Array<[number, number]> = []
    for (const r of hud) {
      if (r.x1 <= core0.x0 - m || r.x0 >= core0.x1 + m) continue
      forbidden.push([(core0.y0 - (r.y1 + m)) / pxPerNdc, (core0.y1 - (r.y0 - m)) / pxPerNdc])
    }
    const want = Math.max(a, Math.min(b, centred(t)))
    const free = (s: number) => s >= a - 1e-12 && s <= b + 1e-12 && forbidden.every(([f0, f1]) => !(s > f0 + 1e-9 && s < f1 - 1e-9))
    const cands = [want, a, b]
    for (const [f0, f1] of forbidden) cands.push(f0, f1)
    for (const box of keepClear) {
      const ir = tangentRect(box, w, h, t, 0)
      for (const r of hud) {
        if (r.x1 <= ir.x0 || r.x0 >= ir.x1) continue
        cands.push((ir.y0 - r.y1) / pxPerNdc, (ir.y1 - r.y0) / pxPerNdc)
      }
    }
    // A partly covered instrument's share changes along the shift without an
    // edge to snap to: a few even steps between the bounds find it.
    for (let i = 1; i < WIDE_FRAMING.shiftSteps; i++) cands.push(a + ((b - a) * i) / WIDE_FRAMING.shiftSteps)
    return cands.filter(free).sort((p, q) => Math.abs(p - want) - Math.abs(q - want))
  }
  // Scanned, not bisected — the HUD and the instruments make feasibility
  // non-monotone. A resize or a change of view only; 0.05° steps keep an
  // aspect sweep free of visible jumps.
  //
  // It may come out WIDER than the classic lens. On a landscape phone the
  // classic fit closes the lens until the glass fills the HUD's gap and lets
  // the desk fall off the bottom (the 速度計 is ~10 % on screen at 852×393);
  // the wide view promises every mandatory instrument in frame, and there that
  // costs a few degrees. Never past the game's own 68°.
  const tMax = tanHalf(FRAMING.normalFov)
  for (let t = tMin; t <= tMax; t += tanHalf(0.05) * (1 + t * t)) {
    for (const s of shifts(t)) {
      const f = out(t, s)
      if (passes(f)) return f
    }
  }
  return null
}

/**
 * How clear of the persistent HUD each instrument must stay in the wide view,
 * % — from what the classic lens leaves of it on the same screen.
 *
 *  · Wholly clear today (≥ 95 %): stays ≥ 95 % — the acta's words, "out of
 *    every HUD rect where today it is".
 *  · Partly covered today: it may lose at most `instrumentGive` of what it
 *    shows. At 4:3 the HUD sits on the desk's bottom corners (the load and
 *    score chips on the left, the lever column on the right) and NO lens up
 *    to 68° clears all four: the classic leaves the 速度計 at 46 %, the
 *    gauge at 62 %, 戸締 at 50 % and 次は at 92 %; the wide crop raises the
 *    first two to ~71 % and ~91 % and slides the other two under the chips
 *    and the lever. The floor keeps every instrument legible — never below
 *    half of what the player had — without making "no worse than today, on
 *    every one" the rule: that is a neutrality condition (acta, rule 2) and
 *    it hands back the classic 67° at 4:3. The next station's name is also
 *    in the HUD's own top row at all times.
 */
export function instrumentFloor(classicShares: Record<keyof CabInstrumentExtent, InstrumentShare>): Record<keyof CabInstrumentExtent, number> {
  const gate = 100 * WIDE_FRAMING.instrumentsIn
  const out = {} as Record<keyof CabInstrumentExtent, number>
  for (const name of Object.keys(classicShares) as Array<keyof CabInstrumentExtent>) {
    const c = classicShares[name].clear
    out[name] = c >= gate ? gate : c * (1 - WIDE_FRAMING.instrumentGive)
  }
  return out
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
  /** The cab view this lens EFFECTIVELY is (`Framing.view`), and where the choice came from (D4-1: always stated). */
  view: CabView
  viewSource: CabViewSource
  /**
   * The worst mandatory instrument: the smallest share (%) of any of them
   * inside the frame taken 2 % in from every edge. The D4-1 gate is ≥ 95 in
   * the wide view, in every format. null when no instruments are known.
   */
  instrumentsInFrame: number | null
  /**
   * Same, counting only what no persistent HUD rect covers. The gate holds it
   * ≥ 95 wherever the classic view keeps the instruments clear of the HUD
   * (on a landscape phone the classic lens leaves some under the bottom row).
   */
  instrumentsClear: number | null
  /** Each instrument's shares — which one it is when a minimum fails. */
  instruments: Record<string, InstrumentShare> | null
  /** The cab header above the glass, % of the screen's height. */
  headerPct: number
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
  const pitch = f.pitchDown ?? 0
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const glass = tangentRect(pitchedBox({
    x0: -cab.glassHalf, x1: cab.glassHalf, y0: cab.glassBottom, y1: cab.glassTop,
  }, pitch), w, h, 1 / e5, f.shiftY)
  const core = coreOf(glass, 0.7)
  let total = 0
  let moon = 0
  let moonAll = 0
  let world = 0
  let coreHud = 0
  const s = cab.side
  for (let y = step / 2; y < h; y += step) {
    // Pixel → NDC → view-ray tangent (x right, y up, per unit of depth ahead).
    const tyView = ((1 - (2 * y) / h) - f.shiftY) / e5
    const depthScale = cp + tyView * sp
    const ty = (tyView * cp - sp) / depthScale
    for (let x = step / 2; x < w; x += step) {
      total++
      const tx = ((2 * x) / w - 1) / (e0 * depthScale)
      let underHud = false
      let underPersistent = false
      for (let i = 0; i < hud.length; i++) {
        if (inside(hud[i], x, y)) {
          underHud = true
          if (persistentCover(hud[i])) {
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
  const inst = input.instruments ?? cabInstruments()
  const shares = inst ? instrumentShares(input, f, inst) : null
  const glassTopNdc = 1 - 2 * glass.y0 / h
  return {
    moonPct: pct(moon),
    moonOnScreenPct: pct(moonAll),
    freeWorldPct: pct(world),
    hudInCorePx: coreHud * step * step,
    view: f.view ?? input.view ?? getCabView(),
    viewSource: getCabViewSource(),
    instrumentsInFrame: shares ? Math.min(...Object.values(shares).map((s) => s.inFrame)) : null,
    instrumentsClear: shares ? Math.min(...Object.values(shares).map((s) => s.clear)) : null,
    instruments: shares,
    headerPct: Math.round(1000 * Math.min(1, Math.max(0, (1 - glassTopNdc) / 2))) / 10,
  }
}

export interface InstrumentShare {
  /** % of the instrument's area inside the frame taken `WIDE_FRAMING.frameMargin` in from every edge. */
  inFrame: number
  /** % of it inside that frame AND under no persistent HUD rect. */
  clear: number
}

/**
 * Each mandatory instrument's shares, EXACT: areas of rectangles, not
 * samples. (A 24 × 24 grid quantised a share to 4 % steps; the wide solve's
 * floor sits on those shares, so a one-column step flipped it, and the grid
 * cost the solver over a second at some sizes.)
 */
export function instrumentShares(input: FramingInput, f: Framing, inst: CabInstrumentExtent): Record<keyof CabInstrumentExtent, InstrumentShare> {
  const { width: w, height: h } = input
  const t = tanHalf(f.fovY)
  const frame: ScreenRect = { x0: w * WIDE_FRAMING.frameMargin, y0: h * WIDE_FRAMING.frameMargin, x1: w * (1 - WIDE_FRAMING.frameMargin), y1: h * (1 - WIDE_FRAMING.frameMargin) }
  const hud = input.hud.filter(persistentCover)
  const out = {} as Record<keyof CabInstrumentExtent, InstrumentShare>
  for (const [name, box] of instrumentBoxes(inst)) {
    const r = tangentRect(pitchedBox(box, f.pitchDown ?? 0), w, h, t, f.shiftY)
    const area = (r.x1 - r.x0) * (r.y1 - r.y0)
    const seen = clipRect(r, frame)
    const inFrame = seen ? (seen.x1 - seen.x0) * (seen.y1 - seen.y0) : 0
    const covered = seen ? unionArea(hud.map((q) => clipRect(q, seen)).filter((q): q is ScreenRect => q !== null)) : 0
    const p = (a: number) => (area > 0 ? Math.round((1000 * a) / area) / 10 : 0)
    out[name] = { inFrame: p(inFrame), clear: p(inFrame - covered) }
  }
  return out
}

/** The part of `r` inside `c`, or null. */
function clipRect(r: ScreenRect, c: ScreenRect): ScreenRect | null {
  const x0 = Math.max(r.x0, c.x0)
  const y0 = Math.max(r.y0, c.y0)
  const x1 = Math.min(r.x1, c.x1)
  const y1 = Math.min(r.y1, c.y1)
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null
}

/** Area of a union of rectangles: slabs between their x edges, merged y spans in each. A dozen rects at most. */
function unionArea(rects: readonly ScreenRect[]): number {
  if (rects.length === 0) return 0
  if (rects.length === 1) return (rects[0].x1 - rects[0].x0) * (rects[0].y1 - rects[0].y0)
  const xs = [...new Set(rects.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b)
  let total = 0
  for (let i = 0; i + 1 < xs.length; i++) {
    const xa = xs[i]
    const xb = xs[i + 1]
    const spans = rects.filter((r) => r.x0 <= xa && r.x1 >= xb).map((r) => [r.y0, r.y1] as const).sort((p, q) => p[0] - q[0])
    let len = 0
    let curA = -Infinity
    let curB = -Infinity
    for (const [a, b] of spans) {
      if (a > curB) {
        len += curB - curA > 0 ? curB - curA : 0
        curA = a
        curB = b
      } else if (b > curB) curB = b
    }
    len += curB - curA > 0 ? curB - curA : 0
    total += len * (xb - xa)
  }
  return total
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
export const TRANSIENT_HUD = import.meta.env?.DEV ? ['rail-chip', 'perf-chip'] as const : ['rail-chip'] as const

export function readHudRects(layers: readonly Element[], viewportWidth: number): ScreenRect[] {
  const out: ScreenRect[] = []
  const visit = (el: Element, depth: number, unboxed = false) => {
    const cls = el.classList
    if (cls.contains('hidden') || cls.contains('cctv') || cls.contains('sr-announcer')) return
    const style = getComputedStyle(el)
    // A `display: contents` wrapper has no box of its own (its rect is 0×0)
    // but its children are laid out and painted: read them (see `unboxed`).
    if (style.display === 'contents') {
      for (const child of Array.from(el.children)) visit(child, depth, true)
      return
    }
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return
    // A wide bar with a fill of its own (the line diagram's track) IS cover;
    // only a transparent layout box is looked through.
    const painted = !/^(transparent|rgba\(.*,\s*0\))$/.test(style.backgroundColor) || (style.backdropFilter && style.backdropFilter !== 'none')
    if (!painted && r.width > viewportWidth * 0.6 && el.children.length > 0 && depth < 3) {
      for (const child of Array.from(el.children)) visit(child, depth + 1, unboxed)
      return
    }
    const transient = TRANSIENT_HUD.some((c) => cls.contains(c))
    const rect: ScreenRect = { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, transient }
    if (cls.contains('hud-subtitles')) rect.speaking = true
    if (unboxed) rect.unboxed = true
    out.push(rect)
  }
  for (const layer of layers) for (const child of Array.from(layer.children)) visit(child, 0)
  return out
}
