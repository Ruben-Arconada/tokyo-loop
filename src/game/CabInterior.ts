import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CAB_SIDE_WINDOW, FLOOR_Y, HALF_W, ROOF_Y, WALL_T, WINDSCREEN } from './TrainConsist'
import { CAB_FIT } from './cabDimensions.ts'
import { MAX_NOTCH, MAX_SPEED_KMH, MIN_NOTCH } from './Train'
import {
  gaugeAngle,
  makeCabAnnunciatorTexture,
  makeCabEquipmentTexture,
  makeCabSwitchBankTexture,
  makeCabTimetableTexture,
  makeDestinationTexture,
  makeGaugeFaceTexture,
  makeSpeedIndex,
  makeScuffedPanelTexture,
  roundRect,
} from './signage'
import { enforceCab0212Budget, type Cab0212Report } from './cab0212Contract'
import { GFX, OPAQUE_ORDER, type GfxFlags } from './gfxFlags'
import { BAKE_KIND, apertureSamples, bakeCabLight, cabLightFactors, type CabRoom } from './cabBake'
import { recordBuildMs } from './buildTimes.ts'
import { GlassRepaintGate, glassKeyFrost, glassKeyNight } from './glassRepaint'
import type { CabFraming, CabInstrumentExtent } from './framing'
import { provideCabInstruments } from './cabView'
import type { Grip } from './CabDriver'
import { CHARM, KEY_BANK, PAPER_WIDTH, WORKTOP, lampMask, finishEnamel, paintHandleWell, paintLining } from './deskCraft.ts'
import { CabPushButton } from './CabPushButton.ts'
import { mulberry32 } from './Rng.ts'

/**
 * The driver's cab, built from the SAME numbers as the train you see from
 * outside.
 *
 * The cab that came before this one was four dark slabs arranged like a
 * picture frame: two uprights at x = ±0.86, a visor, a console, and a stick
 * with a ball on it. The uprights were the tell — the car is 4.30 wide and its
 * windscreen reaches ±1.96, so the "cab" was barely half the width of the
 * train it was supposed to be inside. Nothing here is chosen by eye any more.
 * Every measurement is derived from `TrainConsist`'s constants, and the
 * windscreen frame is built from the very `WINDSCREEN` record the nose glass
 * is built from, so the two cannot drift apart again.
 *
 * ── The frame of reference ──────────────────────────────────────────────────
 * The rig is re-planted at the driver's eye every frame with the base heading,
 * so in here: origin = the eye, −Z = the way the train is going, +Y = up.
 * `up()` and `fwd()` convert from the train's own frame, which is the frame all
 * the shared constants are written in.
 */

/** Driver's eye above the rail head — Game's CAB_EYE_Y, which is where this rig gets planted. */
const EYE_Y = CAB_FIT.eyeHeight
/** The eye sits this far behind the leading car's front face (Game's CAB_OFFSET is CONSIST_LEN/2 − 0.7). */
const EYE_BEHIND_NOSE = CAB_FIT.eyeBehindNose

/** Train-frame height → rig-local Y. */
const up = (yTrain: number) => yTrain - EYE_Y
/** Distance ahead of the eye → rig-local Z. */
const fwd = (ahead: number) => -ahead

/** Clear inside face of the body side. */
const INNER_HALF_W = HALF_W - WALL_T
/** The windscreen plane, as a rig-local Z. */
const SCREEN_Z = fwd(EYE_BEHIND_NOSE + WINDSCREEN.z)
/** How far back the cab runs before the bulkhead that separates it from the saloon. */
const BULKHEAD_Z = fwd(-CAB_FIT.bulkheadBehindEye)

const FLOOR = up(FLOOR_Y)
const CEIL = up(ROOF_Y)
const SCREEN_TOP = up(WINDSCREEN.top)
const SCREEN_BOTTOM = up(WINDSCREEN.bottom)

/**
 * The glazing as the lens sees it from the eye (framing.ts): tangents of the
 * windscreen's edges and the side windows' opening, all derived from the same
 * shared constants the glass and the nose are built from. The framing places
 * THIS glass in the HUD's free gap; nothing here moves to make it fit.
 */
export const CAB_FRAMING: CabFraming = Object.freeze({
  glassTop: SCREEN_TOP / -SCREEN_Z,
  glassBottom: SCREEN_BOTTOM / -SCREEN_Z,
  glassHalf: WINDSCREEN.outer / -SCREEN_Z,
  side: Object.freeze({
    x: INNER_HALF_W,
    near: EYE_BEHIND_NOSE + CAB_SIDE_WINDOW.z0,
    far: EYE_BEHIND_NOSE + CAB_SIDE_WINDOW.z1,
    bottom: up(CAB_SIDE_WINDOW.y0),
    top: up(CAB_SIDE_WINDOW.y1),
  }),
})

/**
 * Desk top surface, and the binnacle that rises off the back of it.
 *
 * The gap between the two is the whole vertical budget of the cab's furniture:
 * the binnacle carries the dials and its top edge must land ON the windscreen
 * sill — an instrument panel that grows up into the glass is the one mistake
 * that would undo all of this, and a desk set too high leaves the dials taller
 * than the housing they are mounted in (which is exactly what the first
 * version did: 0.49-wide dials on a 0.34 panel, sliced in half by its edge).
 */
const BINNACLE_H = CAB_FIT.consoleHeight
// Keep the speedometer's bezel on the stamping, clear of the service
// seam (6 mm half-width), its lower lip, and the pressing of the door key.
const SPEED_RADIUS = BINNACLE_H / 2 - 0.035
const LEGACY_SPEED_RADIUS = 0.175
const speedRadius = (flags: CabFlags) => flags.cabFinish && flags.cabCraft ? SPEED_RADIUS : LEGACY_SPEED_RADIUS
const BINNACLE_TILT = CAB_FIT.consoleTilt
const DESK_TOP = SCREEN_BOTTOM - BINNACLE_H * Math.cos(BINNACLE_TILT)
const DESK_NEAR_Z = fwd(CAB_FIT.deskNear)
const DESK_FAR_Z = SCREEN_Z + CAB_FIT.setback
/**
 * Centre of the binnacle face. It is tilted by −BINNACLE_TILT so its surface
 * normal points up AND back at the driver — the sign matters: +tilt aims the
 * face down at the floor, where nobody is sitting. Its top edge lands on the
 * windscreen sill and its bottom edge on the desk, by construction.
 */
const BINNACLE_MID_Y = DESK_TOP + (BINNACLE_H / 2) * Math.cos(BINNACLE_TILT)
const BINNACLE_MID_Z = DESK_FAR_Z + (BINNACLE_H / 2) * Math.sin(BINNACLE_TILT)
/** Thickness of the binnacle slab. */
const BINNACLE_T = 0.09
/**
 * How far off the binnacle's MID-plane a mounted thing has to sit to be on its
 * FACE. Nothing may be mounted closer than half the slab's thickness, or it is
 * simply inside the panel — which is where the dials spent one whole iteration,
 * invisible and apparently missing.
 */
const BINNACLE_FACE = BINNACLE_T / 2 + 0.012
/** Thickness of the interior lining (walls, header, roof): its inner faces sit half of it inside each plane. */
const LINING_T = 0.11
const BLIND_RADIUS = 0.05
const BLIND_Y = SCREEN_TOP - 0.10
// The far lip of the opening occludes its edges when looking across the
// desk. The stowed blind hides the top strip even when looking straight on.
const VISIBLE_WINDSCREEN = {
  halfW: WINDSCREEN.outer,
  top: BLIND_Y - BLIND_RADIUS,
  bottom: SCREEN_BOTTOM,
  z: SCREEN_Z - LINING_T / 2,
}
/** The inner faces of the header and the roof lining — where the cabceil fabrication hangs. */
const HEADER_FACE_Z = SCREEN_Z + LINING_T / 2
const ROOF_FACE_Y = CEIL - LINING_T / 2
/**
 * The cabceil pieces' art numbers (buildCeilingFabrication), sized for a
 * 667×375 phone frame: joints and slats ≥ 2 px, slats ≥ 6 px apart. `albedo`
 * scales the accent tint down to the dark lining the pieces are fixed to.
 */
const CEIL_FAB = Object.freeze({
  /**
   * Albedo against the lining's own (the pieces are merged into it), per
   * kind of piece, measured on screen to land each within ±8 % of the panel
   * around it (Yui) and the diffuser within +10 % of the roof beside it
   * (Haruto): relief, not a pattern.
   */
  albedo: Object.freeze({ fabric: 0.9, diffuser: 1.0, outlet: 1.1, alongRoof: 0.95 }),
  joint: Object.freeze({ width: 0.03, depth: 0.014 }),
  screw: 0.022,
  lamp: Object.freeze({ w: 0.62, d: 0.2, h: 0.04 }),
  outlet: Object.freeze({ w: 0.26, d: 0.3, slats: 4, slat: Object.freeze({ w: 0.016, h: 0.026 }), pitch: 0.05 }),
  /** `at`: the cover's centre, as a fraction of the header from the glass up to the roof. */
  cover: Object.freeze({ w: 0.56, h: 0.12, t: 0.012, at: 0.8 }),
})

/** Half-width of the desk: short of the side walls, so the cab reads as a room with a desk in it rather than a bulkhead with holes. */
const DESK_HALF_W = CAB_FIT.halfDesk

/**
 * The room as the window bake sees it (cabBake.ts, D3-1). Nothing here is a
 * new dimension: every field is one of the constants above, which are the
 * shared ones from TrainConsist — the windscreen is `WINDSCREEN` and the side
 * windows are `CAB_SIDE_WINDOW` through `CAB_FRAMING.side`, the same record
 * the lens and the wall openings read. Both side windows are one record
 * mirrored, so the light is symmetric by construction.
 */
export const CAB_ROOM: CabRoom = Object.freeze({
  floor: FLOOR,
  ceil: CEIL,
  halfW: INNER_HALF_W,
  screenZ: SCREEN_Z,
  bulkheadZ: BULKHEAD_Z,
  desk: Object.freeze({ top: DESK_TOP, halfW: DESK_HALF_W, nearZ: DESK_NEAR_Z, farZ: DESK_FAR_Z }),
  windscreen: Object.freeze({ halfW: WINDSCREEN.outer, bottom: SCREEN_BOTTOM, top: SCREEN_TOP, z: SCREEN_Z }),
  side: Object.freeze({
    x: CAB_FRAMING.side.x,
    front: fwd(CAB_FRAMING.side.far),
    back: fwd(CAB_FRAMING.side.near),
    bottom: CAB_FRAMING.side.bottom,
    top: CAB_FRAMING.side.top,
  }),
})

/** The openings of CAB_ROOM as light samples, built once. */
const CAB_SAMPLES = apertureSamples(CAB_ROOM)

/** Read once at construction. Older art comparisons pass the pre-finish flags. */
export type CabFlags = Pick<GfxFlags, 'cabBake' | 'cabCeil' | 'cabSky'> & Partial<Pick<GfxFlags, 'cabFinish' | 'cabDriver' | 'cabPatina' | 'cabCraft' | 'portraitDesk'>>

// One static sheet. The lower 48 rows fit a plan view of the top at the
// correct aspect, the return of the front lip and neutral hardware samples.
const DESK_FACE_W = DESK_HALF_W * 1.86
const DESK_ATLAS = { width: 1024, height: 192, face: KEY_BANK.height } as const
// The large and narrow desks share the cab shell, instruments and materials.
// Each grip, its engraved detents and the contact shadow use the same dimensions.
const STANDARD = {
  x: CAB_FIT.handlesX, z: fwd(CAB_FIT.handlesAhead), spindle: .125, powerArm: .25, brakeArm: .24,
  powerAngle: (amount: number) => .20 + amount * .85,
  brakeAngle: (amount: number) => -.18 - amount * .95,
}
const LEGACY_DESK = { ...STANDARD, z: fwd(1.52), spindle: .20, powerArm: .30, brakeArm: .28 }
const COMPACT = {
  x: .215, z: fwd(1.29), spindle: .078, powerArm: .166, brakeArm: .16,
  powerAngle: (amount: number) => -.035 + amount * .63,
  brakeAngle: (amount: number) => .60 - amount * .52,
}
type DeskLayout = typeof STANDARD
interface ControlSet {
  layout: DeskLayout
  power: THREE.BufferGeometry
  brake: THREE.BufferGeometry
  fittings: THREE.BufferGeometry
}
// A second 160 × 48 patch fits in the unused strip of the same texture.
const COMPACT_U = 192 / DESK_ATLAS.width
const WORKTOP_MID_U = (WORKTOP.x + WORKTOP.w / 2) / DESK_ATLAS.width

function makeDeskFinish(doorButton: boolean, patina: boolean, crafted: boolean): THREE.CanvasTexture {
  const { width, height, face } = DESK_ATLAS
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const metal = (top: number, bottom: number, stops: [number, string][]) => {
    const ramp = ctx.createLinearGradient(0, top, 0, bottom)
    for (const [t, c] of stops) ramp.addColorStop(t, c)
    return ramp
  }
  ctx.fillStyle = metal(face, height, [[0, '#253337'], [0.4, '#596762'], [1, '#283536']])
  ctx.fillRect(0, face, width, height - face)
  // Hard light from the glass along the rolled top edge, a cool return
  // under the lip, then a soft falloff towards the driver's knees.
  ctx.fillStyle = metal(0, face, [
    [0, '#1a2629'], [0.045, '#354b50'], [0.063, '#aac2ba'], [0.085, '#667e79'],
    [0.13, '#3c5353'], [0.32, '#687e79'], [0.84, '#425859'], [1, '#192627'],
  ])
  ctx.fillRect(0, 0, width, face)
  const scale = width / DESK_FACE_W
  const X = (x: number) => width / 2 + scale * x
  const stripe = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(X(x) - w * scale / 2, y, w * scale, h)
  }
  // The pressings are baked on the same sheet as the desk. A bright lower
  // bevel and a darker upper return make the switch modules sit down in it.
  const inset = (x: number, y: number, w: number, h: number, r: number) => {
    const left = X(x) - w * scale / 2
    const edge = (d: number, below: number, ink: string | CanvasGradient) => {
      ctx.fillStyle = ink
      roundRect(ctx, left + d, y + d + below, w * scale - d * 2, h - d * 2, r - d)
      ctx.fill()
    }
    edge(0, 2, '#91a59d')
    edge(0, 0, '#101e23')
    edge(2, 0, metal(y, y + h, [[0, '#192629'], [0.19, '#45565b'], [0.63, '#2b3c40'], [1, '#132124']]))
  }
  for (const x of [-1.365, -0.695, 0.6, 1.24]) {
    stripe(x, 12, 0.016, 128, '#152226')
    stripe(x + 0.01, 12, 0.006, 128, '#9cb2aa')
  }
  inset(-0.05, 12, 1.24, 126, 12)
  inset(-1.02, 29, 0.65, 118, 7)
  inset(0.947, 30, 0.65, 73, 7)
  // Both push buttons take the centre bay, leaving the narrow speaker
  // beside the pressure gauge. Its mounting well is part of the same sheet.
  for (const x of [KEY_BANK.x, 0.495]) {
    const center = x < 0
    if (center && doorButton) {
      inset(x, 10, .178, 120, 8)
      stripe(x, 56, .123, 2, '#0f1f22')
      continue
    }
    inset(x, center ? 29 : 41, center ? 0.178 : 0.123, center ? 85 : 63, 8)
    for (let i = 0; i < (center ? 8 : 6); i++) {
      const w = center ? 0.131 : 0.085
      const y = (center ? 39 : 49) + i * 8
      stripe(x, y + 2, w, 5, '#80918a')
      stripe(x, y, w, 5, '#091214')
    }
  }
  // Edge shadow under each metal bezel. The driver's side of the well is
  // darker, where the casing blocks the light from the windshield.
  for (const [x, r] of [[-0.36, crafted ? SPEED_RADIUS : LEGACY_SPEED_RADIUS], [0.24, 0.125]]) {
    const shadow = ctx.createRadialGradient(X(x), 76, r * scale, X(x) + 2, 79, (r + 0.068) * scale)
    shadow.addColorStop(0, '#03080b')
    shadow.addColorStop(0.42, 'rgba(0,6,9,0.93)')
    shadow.addColorStop(1, 'rgba(0,6,9,0)')
    ctx.fillStyle = shadow
    if (crafted) {
      // The speed dial shadow is larger than the pressing. Let it fade
      // all the way round the rim, without a rectangular cut at the top.
      ctx.fillRect(X(x) - 80, 0, 164, face)
    } else ctx.fillRect(X(x) - 78, 14, 156, 126)
  }
  // Enamel line-colour inlays and slotted screws.
  for (const x of [-1.02, 0.94]) {
    stripe(x, 16, 0.57, 8, '#172525')
    stripe(x, 16, 0.56, 5, '#bed47d')
    stripe(x, 16, 0.56, 1, '#f2f6cc')
  }
  // The score overlaps the foot of this bay on small landscape screens.
  // Leave the return below the LED free of lettering.
  for (const y of [114, 122, 130]) {
    stripe(0.945, y + 2, 0.38, 4, '#768580')
    stripe(0.945, y, 0.38, 4, '#19292b')
  }
  for (const x of [-1.46, -0.58, 0.48, 1.385]) {
    for (const y of [23, 121]) {
      if (x > 1 && y > 23) continue
      const bolt = ctx.createLinearGradient(0, y - 5, 0, y + 5)
      bolt.addColorStop(0, '#f4f4e3')
      bolt.addColorStop(0.42, '#869c9a')
      bolt.addColorStop(1, '#425759')
      ctx.fillStyle = bolt
      ctx.strokeStyle = '#0e1a1b'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(X(x), y, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(X(x) - 3, y - 2)
      ctx.lineTo(X(x) + 3, y + 2)
      ctx.stroke()
    }
  }
  if (patina) {
    // Olive enamel, brass edge stripes and the stamped series number. Grain
    // and contact shadows live in this same atlas, never on a screen overlay.
    const edge = ctx.createLinearGradient(0, 0, width, 0)
    edge.addColorStop(0, '#08140f8c')
    edge.addColorStop(0.23, '#32633424')
    edge.addColorStop(0.56, '#82754316')
    edge.addColorStop(0.8, '#266b4933')
    edge.addColorStop(1, '#06191294')
    ctx.fillStyle = edge
    ctx.fillRect(0, 0, width, height)
    const grain = mulberry32(0x301cafe)
    if (!crafted) for (const ink of ['#060c0e21', '#ffedcf1f']) {
      ctx.fillStyle = ink
      for (let n = 0; n < 6800; n++) ctx.fillRect(Math.floor(grain() * width), Math.floor(grain() * height), 2, 1)
    }
    for (const x of [-1.02, 0.94]) {
      stripe(x, 15, 0.56, 7, '#c5994f')
      stripe(x, 15, 0.56, 2, '#fff0bd')
      stripe(x, 21, 0.56, 2, '#855632')
      for (const side of [-1, 1]) {
        const corner = x + side * 0.28
        for (let i = 0; i < 13; i++) stripe(corner - side * grain() * 0.075, 15 + grain() * 7, 0.008, 1, '#40332796')
      }
    }
    stripe(0.945, 109, 0.287, 26, '#0f1717')
    stripe(0.945, 110, 0.279, 23, '#c9b986')
    stripe(0.945, 112, 0.267, 19, '#15362e')
    ctx.fillStyle = '#fff2ca'
    ctx.textAlign = 'center'
    ctx.font = 'bold 17px monospace'
    ctx.fillText('JL 301', X(0.945), 128)
  }
  // The old comparison uses streaks across every surface.
  if (!crafted) for (let y = 0; y < height; y += 3) {
    ctx.fillStyle = 'rgba(225,237,226,0.035)'
    ctx.fillRect(0, y, width, 1)
  }
  if (crafted) {
    finishEnamel(ctx, width, X, doorButton)
    const sx = WORKTOP.w / (2 * DESK_HALF_W)
    const sy = WORKTOP.h / (DESK_NEAR_Z - DESK_FAR_Z)
    lampMask(ctx, X)
    const offset = COMPACT_U * width
    // The alpha channel carries the lamp pools. Copying source-over onto
    // opaque enamel would erase both pools on the portrait desk.
    ctx.clearRect(offset, face, 160, 48)
    ctx.drawImage(canvas, 0, face, 160, 48, offset, face, 160, 48)
    for (const layout of [STANDARD, COMPACT]) {
      const centre = WORKTOP.x + WORKTOP.w / 2 + (layout === COMPACT ? offset : 0)
      for (const x of [-layout.x, layout.x]) {
        paintHandleWell(ctx, centre + x * sx, WORKTOP.y + (layout.z - DESK_FAR_Z) * sy, sx, sy)
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function deskUvs(g: THREE.BufferGeometry, binnacle: boolean, crafted: boolean, writingSurface: boolean) {
  const uv = g.getAttribute('uv')
  const normal = g.getAttribute('normal')
  const { width, height, face } = DESK_ATLAS
  for (let i = 0; i < uv.count; i++) {
    // After rotation only the panel's front has a z-normal above 0.9.
    const front = binnacle && normal.getZ(i) > 0.9
    const v = uv.getY(i)
    if (front) uv.setY(i, 1 - (1 - v) * face / height)
    else if (!crafted) uv.setY(i, (5 + v * (height - face - 10)) / height)
    else if (writingSurface && normal.getY(i) > 0.9) {
      uv.setXY(i, (WORKTOP.x + uv.getX(i) * WORKTOP.w) / width, 1 - (WORKTOP.y + (1 - v) * WORKTOP.h) / height)
    } else {
      // The narrow returns get their own vertical shading. Do not spread
      // the entire width of the atlas over a 1 cm part or a circular cap.
      const sample = writingSurface ? .75 : .50
      uv.setXY(i, sample, 1 - (150 + (1 - v) * 36) / height)
    }
  }
}

/** What the window bake may do to a part: see BAKE_KIND. Carried on the part until it is merged. */
const bakeKind = (g: THREE.BufferGeometry, kind: number) => {
  g.userData.bakeKind = kind
  return g
}

/**
 * `segs` subdivides the box (width, height, depth segments) so a baked
 * gradient has vertices to live on. Only the window bake asks for it; without
 * it the box is built exactly as it always was, which `?cabbake=legacy`
 * depends on byte for byte.
 */
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0, segs?: readonly [number, number, number]) => {
  const g = segs ? new THREE.BoxGeometry(w, h, d, segs[0], segs[1], segs[2]) : new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g
}

/**
 * A box tilted about its OWN centre, then placed.
 *
 * Worth its own function because doing it the obvious way is wrong in a way
 * that looks like a modelling mistake rather than a bug: `box(...).rotateX(a)`
 * translates first and rotates second, so the piece swings around the rig's
 * origin — which is the driver's eye. The sun visor built that way came to rest
 * hanging across the middle of the windscreen.
 */
const tilted = (w: number, h: number, d: number, rotX: number, x: number, y: number, z: number) => {
  const g = new THREE.BoxGeometry(w, h, d)
  g.rotateX(rotX)
  g.translate(x, y, z)
  return g
}

/** A slender box joining two points on the windscreen plane. */
const barBetween = (x0: number, y0: number, x1: number, y1: number, width: number, depth: number, z: number) => {
  const dx = x1 - x0
  const dy = y1 - y0
  const g = new THREE.BoxGeometry(Math.hypot(dx, dy), width, depth)
  g.rotateZ(Math.atan2(dy, dx))
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, z)
  return g
}

/**
 * `mergeGeometries` returns null when the list mixes indexed and non-indexed
 * geometry, which is the trap this project has already fallen into once
 * (RoundedBoxGeometry is not indexed, BoxGeometry is). Normalise first.
 */
const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const list = parts.some((p) => !p.index) ? parts.map((p) => (p.index ? p.toNonIndexed() : p)) : parts
  const merged = mergeGeometries(list, false)
  if (!merged) throw new Error('CabInterior: mergeGeometries returned null')
  for (const p of parts) p.dispose()
  return merged
}

/** Scratch for the per-frame windscreen projection — this runs every rainy frame. */
const SCRATCH = new THREE.Vector3()

/** A circular face — gauge dials and their bezels. */
const disc = (radius: number) => new THREE.CircleGeometry(radius, 40)

/**
 * Bakes a fixed key light into the geometry's vertex colours.
 *
 * The cab is a sealed room, so lighting it with the WORLD's sun was wrong in a
 * way that showed: the centre pillar measured 49 at midday on one heading and
 * 19 at midday on another, 21 at night — and 106 inside a tunnel, where the
 * cab lamp was the only thing reaching it. The room changed colour according to
 * which way the train happened to be pointing, and came out five times
 * brighter underground than in the sun.
 *
 * Baking the shading here and drawing the cab unlit fixes all of that at once:
 * the room has one permanent value structure, and `update()` scales the whole
 * thing by a single day/night/tunnel factor. It also drops the cab out of every
 * light's per-fragment work in the one view that is on-screen most of the time.
 */
function bakeShading(geo: THREE.BufferGeometry, tint: THREE.Color) {
  const normal = geo.getAttribute('normal')
  const colors = new Float32Array(normal.count * 3)
  // Down the length of the cab and a little from above: a roof that is darker
  // than the desk, side walls that separate from both.
  const lx = 0.28
  const ly = 0.86
  const lz = 0.43
  const c = new THREE.Color()
  for (let i = 0; i < normal.count; i++) {
    const d = normal.getX(i) * lx + normal.getY(i) * ly + normal.getZ(i) * lz
    // Wrapped diffuse: nothing goes fully black, so no face loses its material.
    const shade = 0.55 + 0.45 * (d * 0.5 + 0.5)
    c.copy(tint).multiplyScalar(shade)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

/** Measures the actual post-merge cost rather than an aspirational design list. */
function measureCab0212(group: THREE.Group): Cab0212Report {
  let draws = 0
  let triangles = 0
  let lights = 0
  let unlit = true
  const textures = new Set<THREE.Texture>()
  group.traverse((object) => {
    if ((object as THREE.Light).isLight) lights++
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    draws += materials.length
    const count = mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position')?.count ?? 0
    triangles += Math.floor(count / 3)
    for (const material of materials) {
      if (!(material as THREE.MeshBasicMaterial).isMeshBasicMaterial) unlit = false
      const map = (material as THREE.MeshBasicMaterial).map
      if (map) textures.add(map)
    }
  })
  return { draws, triangles, textures: textures.size, lights, unlit }
}

export interface CabInstrumentState {
  /** Transient loss at the left shade only, independent of the instruments. */
  lampDip?: number
  speedKmh: number
  notch: number
  /** 0 shut, 1 fully open — drives the 戸締 annunciator. */
  doorsOpenAmount: number
  nightFactor: number
  tunnelFactor: number
  /**
   * 0..1 — how hostile the world outside the glass is (winter). The cab
   * answers by reading warmer: the tungsten leans in, the instruments glow a
   * touch harder. The cozy contrast is the point — a blizzard outside should
   * make the inside feel like somewhere you want to stay (Rubén, 2026-07-30).
   */
  coldOutside: number
  /** 0..1 — winter's grip on the pane; Game eases it, the pane repaints in gated steps (glassRepaint.ts). */
  frost: number
  /**
   * The sky's colour at the horizon this frame — DayNightCycle.horizonColor,
   * by reference, never copied. A colour in three's LINEAR working space,
   * the same space the room materials' `color` is in, so the two are mixed
   * as they are: converting it to sRGB first would encode it twice (Marco).
   * Only its chroma is used (cabRoomMultiplier). Optional: without it, or
   * without `?cabsky=on` (the default), the room is the release candidate's.
   */
  skyTint?: { readonly r: number; readonly g: number; readonly b: number }
}

/**
 * The hour's colour in the room (design meeting 3, D3-2), as art numbers.
 * `mix` is the most the room leans toward the sky's chroma (≤ 0.12, the
 * meeting's cap); `nightKeep` is how much of that the night takes away — at
 * full night the cab is its certified tungsten, mixing at most
 * mix × (1 − nightKeep) = 0.036; `chroma` caps how far from grey the room's
 * multiplier may end up, measured AFTER winter's warmth (cozy) is in, so a
 * blizzard sunset cannot stack two oranges. `warmth` is how far the
 * horizon's red must stand above its blue (luma-normalised) for the full lean.
 * `hueMax` is Yui's condition (2): the uguisu lining, as it is drawn, never
 * turns more than this many degrees of CIELAB hue — the lean is scaled back
 * until it does not.
 */
export const CAB_SKY = Object.freeze({ mix: 0.12, nightKeep: 0.7, chroma: 0.24, warmth: 0.6, hueMax: 10 })

/**
 * The lining as it is drawn before the room multiplier, linear: the shell's
 * scuffed texture base (#272c28) × its tint (0xdfe6df). The bake and the
 * texture's scuffs only scale it, so its hue is the lining's hue everywhere —
 * this is what Yui's hue condition is measured on.
 */
export const CAB_LINING: { readonly r: number; readonly g: number; readonly b: number } = Object.freeze(
  (() => {
    const c = new THREE.Color('#272c28').multiply(new THREE.Color(0xdfe6df))
    return { r: c.r, g: c.g, b: c.b }
  })(),
)

const luma709 = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** CIELAB hue angle (degrees) of a linear-sRGB colour, D65. Allocation-free: it runs in the frame. */
const labF = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
function labHue(r: number, g: number, b: number): number {
  const f = labF
  const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
  const fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return (Math.atan2(200 * (fy - fz), 500 * (fx - fy)) * 180) / Math.PI
}

/** The smaller angle between two hues, in degrees. */
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/**
 * The room multiplier: ONE term for the whole room, the same for every room
 * material (roomMats), written into `out` — no allocation, it runs every
 * frame.
 *
 * `sky` false (the default; `?cabsky=on` turns it on): exactly the release candidate's expression,
 * float for float — day/night/tunnel dimming and winter's warmth.
 *
 * `sky` true: that multiplier, leaned toward the chroma of the horizon by at
 * most CAB_SKY.mix and then put back to its own luma, so only the colour
 * moves: the exposure of the cab is untouched at every hour. The lean is
 * scaled by (1 − tunnelFactor) — the very value Game passes to the audio's
 * setTunnel, read here and nowhere stored or smoothed, so underground the
 * tint is exactly zero and it starts to fade on the frame the reverb is told
 * to change — and by (1 − nightKeep · nightFactor). Last, it is scaled back
 * until `lining` (the surface it is drawn on) turns no more than
 * CAB_SKY.hueMax degrees from where the release candidate put it.
 */
export function cabRoomMultiplier(
  s: Pick<CabInstrumentState, 'nightFactor' | 'tunnelFactor' | 'coldOutside' | 'skyTint'>,
  sky: boolean,
  out: { r: number; g: number; b: number },
  lining: { readonly r: number; readonly g: number; readonly b: number } = CAB_LINING,
) {
  const dark = Math.max(s.nightFactor, s.tunnelFactor)
  const room = 1 - dark * 0.55
  // Warm as it dims: after dark a cab is lit by its own tungsten, not by a
  // grey dimmer. Tinting the multiplier gets that for free. When winter
  // rides outside the glass, the warmth leans in further — most after dark,
  // clearly visible even at noon. (Round 1: four judges read v1's whisper
  // as no contrast at all; the amber must survive a JPEG.)
  const cozy = s.coldOutside * (0.55 + 0.45 * dark)
  out.r = Math.min(1.12, room * (1 + cozy * 0.13))
  out.g = room * (1 - dark * 0.07 - cozy * 0.02)
  out.b = room * (1 - dark * 0.2 - cozy * 0.22)
  const t = s.skyTint
  if (!sky || !t) return out
  const tl = luma709(t.r, t.g, t.b)
  if (!(tl > 1e-6)) return out
  // The sky's chroma: its colour at luma 1, as a deviation from grey. Only
  // its WARMTH counts: a day sky's blue is the white the eye has adapted to
  // (the horizon at a clear noon is (0.49, 0.66, 0.89) — taken as it is, the
  // cab went blue at midday), so the lean fades in as the horizon turns from
  // blue to warm and is gone while it is blue. The blue hour gets no cold
  // lean either: toward blue the uguisu green turns cyan within a few
  // degrees, which Yui's condition (2) forbids as a white-balance fault.
  const cr = t.r / tl - 1
  const cg = t.g / tl - 1
  const cb = t.b / tl - 1
  const warm = cr - cb
  const w = warm <= 0 ? 0 : warm >= CAB_SKY.warmth ? 1 : (warm / CAB_SKY.warmth) * (warm / CAB_SKY.warmth) * (3 - (2 * warm) / CAB_SKY.warmth)
  const mix = CAB_SKY.mix * w * (1 - s.tunnelFactor) * (1 - CAB_SKY.nightKeep * s.nightFactor)
  if (!(mix > 0)) return out
  const r0 = out.r
  const g0 = out.g
  const b0 = out.b
  const l0 = luma709(r0, g0, b0)
  const c0r = r0 / l0 - 1
  const c0g = g0 / l0 - 1
  const c0b = b0 / l0 - 1
  const cap = Math.max(CAB_SKY.chroma, Math.sqrt(c0r * c0r + c0g * c0g + c0b * c0b))
  const hue0 = labHue(lining.r * r0, lining.g * g0, lining.b * b0)
  if (leanRoom(out, r0, g0, b0, l0, cr, cg, cb, cap, mix, lining, hue0) <= CAB_SKY.hueMax) return out
  // Too far round the wheel: the largest lean that keeps the hue, by
  // bisection (the turn grows with the lean). A dozen steps, no allocation.
  let lo = 0
  let hi = mix
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2
    if (leanRoom(out, r0, g0, b0, l0, cr, cg, cb, cap, m, lining, hue0) <= CAB_SKY.hueMax) lo = m
    else hi = m
  }
  leanRoom(out, r0, g0, b0, l0, cr, cg, cb, cap, lo, lining, hue0)
  return out
}

/**
 * cabRoomMultiplier's lean at `m`: (r0, g0, b0) tinted by the sky's chroma
 * (cr, cg, cb), put back to the room's luma l0, its chroma capped after cozy
 * (never further from grey than `cap`), written into `out`. Returns how many
 * degrees it turns the lining's hue from hue0. A plain function of numbers —
 * no closure, nothing allocated in the frame.
 */
function leanRoom(
  out: { r: number; g: number; b: number },
  r0: number,
  g0: number,
  b0: number,
  l0: number,
  cr: number,
  cg: number,
  cb: number,
  cap: number,
  m: number,
  lining: { readonly r: number; readonly g: number; readonly b: number },
  hue0: number,
): number {
  let r = r0 * (1 + m * cr)
  let g = g0 * (1 + m * cg)
  let b = b0 * (1 + m * cb)
  const k = l0 / luma709(r, g, b)
  r *= k
  g *= k
  b *= k
  const dr = r / l0 - 1
  const dg = g / l0 - 1
  const db = b / l0 - 1
  const chroma = Math.sqrt(dr * dr + dg * dg + db * db)
  const f = chroma > cap ? cap / chroma : 1
  out.r = l0 * (1 + dr * f)
  out.g = l0 * (1 + dg * f)
  out.b = l0 * (1 + db * f)
  return hueGap(labHue(lining.r * out.r, lining.g * out.g, lining.b * out.b), hue0)
}

/** cabRoomMultiplier's outputs, reused every frame: the room as it was, and the lining with the hour in it. */
const ROOM = { r: 1, g: 1, b: 1 }
const LINING = { r: 1, g: 1, b: 1 }

/** Tiny deterministic PRNG for the frost speckle — artwork, not gameplay. */
function frostRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class CabInterior {
  readonly group = new THREE.Group()
  readonly report: Cab0212Report

  private readonly glassCanvas = document.createElement('canvas')
  private glassTex!: THREE.CanvasTexture
  /** Decides when the pane's dressing is worth a repaint and an upload. */
  private readonly glassGate = new GlassRepaintGate()

  private readonly mascon = new THREE.Object3D()
  private readonly brakeHandle = new THREE.Object3D()
  readonly masterGrip: Grip = { pivot: this.mascon, arm: 0, spindle: 0 }
  readonly brakeGrip: Grip = { pivot: this.brakeHandle, arm: 0, spindle: 0 }
  readonly doorControl = new CabPushButton('door')
  readonly emergencyControl = new CabPushButton('emergency')
  handleLight!: THREE.Color
  private readonly speedNeedle = new THREE.Object3D()
  setSpeedReference!: ReturnType<typeof makeSpeedIndex>
  /** ブレーキシリンダ — brake cylinder pressure, the needle that RISES as you brake. */
  private readonly bcNeedle = new THREE.Object3D()
  /** 元空気だめ — main reservoir, which just sits high and full. */
  private readonly mrNeedle = new THREE.Object3D()
  private readonly doorLamp: THREE.MeshBasicMaterial
  private readonly atsLamp: THREE.MeshBasicMaterial
  /** 非常 — lit only under emergency brake, which is the one state that earns a red light. */
  private readonly ebLamp: THREE.MeshBasicMaterial
  private readonly destinationMat: THREE.MeshBasicMaterial
  private readonly gaugeGlow: THREE.MeshBasicMaterial[] = []
  /** The room's unlit materials, scaled together by one day/night/tunnel term. */
  private timetableLight?: THREE.MeshBasicMaterial
  private readonly readingLamp = { value: 0 }
  private readonly lampDip = { value: 0 }
  private readonly roomMats: THREE.MeshBasicMaterial[] = []
  /**
   * The ones that also take the hour's colour (D3-2): the lining only —
   * header, roof, jambs, walls. Everything an instrument is read against
   * (the desk and binnacle, the accent frames and bezels, the handles, the
   * printed planes) keeps the luma-only term: tinted, the warm binnacle cost
   * the annunciators and the NEXT screen up to 0.9 % of contrast under a
   * deutan simulation at sunset (Lena's gate). Same luma either way.
   */
  private readonly skyMats: THREE.MeshBasicMaterial[] = []
  private readonly disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = []
  /** Wall fittings, handed to the desk's lighter material so they are visible against the wall. */
  private readonly trim: THREE.BufferGeometry[] = []
  private controls: ControlSet
  private alternateControls?: ControlSet
  readonly powerMesh: THREE.Mesh
  readonly brakeMesh: THREE.Mesh
  private readonly fittingMesh: THREE.Mesh
  private deskUV!: THREE.BufferAttribute
  private readonly topVertices: number[] = []

  /** Notified with the per-frame change in cylinder pressure, so the mix can voice it. */
  onBrakeAir: ((delta: number) => void) | null = null

  /** Smoothed so the needle has the weight of a real one instead of snapping. */
  private shownSpeed = 0
  private shownBc = 0
  /**
   * The handles are damped like the needles are. Rubén's word for the old
   * lever was "lamentable", and a control that teleports between detents while
   * every gauge beside it has inertia is exactly the tell.
   */
  private shownPower = 0
  private shownBrake = 0
  /** The four corners of the glass, in rig-local space, for the rain overlay's clip. */
  private readonly screenCorners = [
    new THREE.Vector3(-WINDSCREEN.outer, SCREEN_BOTTOM, SCREEN_Z),
    new THREE.Vector3(WINDSCREEN.outer, SCREEN_BOTTOM, SCREEN_Z),
    new THREE.Vector3(-WINDSCREEN.outer, SCREEN_TOP, SCREEN_Z),
    new THREE.Vector3(WINDSCREEN.outer, SCREEN_TOP, SCREEN_Z),
  ]

  /** Free-running phase for the compressor cycle the MR needle rides on. */
  private compressorPhase = 0

  /** Box segments, only when the window bake will use them (`?cabbake=legacy` builds every box unsplit). */
  private readonly bakeSegs = (s: readonly [number, number, number]) => (this.flags.cabBake === 'on' ? s : undefined)

  /** The cabceil pieces that were built, by name — the list Haruto signed, checked by the test. */
  readonly ceilPieces: string[] = []

  /** What the window bake did, mesh by mesh — published with the contract in dev. */
  private readonly bakeLog: { mesh: string; legacy: number; baked: number; legacyView: number; bakedView: number }[] = []
  private bakeMs = 0

  private readonly flags: CabFlags

  constructor(scene: THREE.Scene, flags: CabFlags = GFX) {
    this.flags = flags
    // Re-planted at the eye every frame, so it is placed by the simulation and
    // not by the world seed. Inherited by everything below — one line keeps the
    // whole cab out of the world fingerprint.
    this.group.userData.dynamic = true
    scene.add(this.group)

    // Repeat hard. `makeScuffedPanelTexture` draws its scratches for a panel
    // roughly a metre across; a cab wall is three metres of one uninterrupted
    // face, and at repeat 1.6 each scuff came out the size of a hand — the
    // walls read as if it were snowing indoors. High repeat turns the same
    // marks into the fine grain they are meant to be.
    // The hue is pulled toward the body's uguisu green and heavily desaturated.
    // It is the cheapest way to make inside and outside read as the same train:
    // a neutral blue-grey cab could belong to anything, and Rubén's complaint
    // was precisely that the two did not look related.
    const panelTex = this.flags.cabFinish
      ? makeDeskFinish(!!this.flags.cabDriver, !!this.flags.cabPatina, !!this.flags.cabCraft)
      : makeScuffedPanelTexture('#3d4440')
    if (!this.flags.cabFinish) panelTex.repeat.set(5, 5)
    const satin = this.flags.cabFinish && this.flags.cabCraft
    const darkTex = satin ? paintLining() : makeScuffedPanelTexture('#272c28')
    if (!satin) darkTex.repeat.set(7, 7)
    this.disposables.push(panelTex, darkTex)

    // A real cab IS dark against a bright outside, and that contrast is what
    // makes the windscreen read as a window rather than a hole. But the first
    // pass was so dark the desk lost its shape, so both materials carry a floor
    // of self-illumination: enough to keep an edge on every surface at noon,
    // not enough to stop the cab lamp mattering after dark.
    // UNLIT, with the key light baked into vertex colours (see bakeShading).
    // The cab keeps one permanent value structure and update() scales it by a
    // single day/night/tunnel term — so the room no longer changes colour with
    // the train's heading, and it is brighter in sunlight than underground.
    const shellMat = new THREE.MeshBasicMaterial({ map: darkTex, vertexColors: true, toneMapped: false })
    const deskMat = new THREE.MeshBasicMaterial({ map: panelTex, vertexColors: true, toneMapped: false })
    if (satin) {
      deskMat.customProgramCacheKey = () => 'cab-desk-lamp'
      deskMat.onBeforeCompile = shader => {
        shader.uniforms.uReading = this.readingLamp
        shader.uniforms.uDip = this.lampDip
        // The bottom quarter of the atlas holds a separate 139px worktop.
        // Isolate the left pool in both UV regions. Only the brightest part
        // of the diffuser loses any of its baked daytime colour.
        shader.fragmentShader = 'uniform float uReading, uDip;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          float mask = 1.0 - diffuseColor.a;
          float worktop = ${WORKTOP_MID_U} + ${COMPACT_U} * step(.18, vMapUv.x);
          float split = mix(worktop, .5, step(.25, vMapUv.y));
          float dip = uDip * (1.0 - smoothstep(split - .008, split + .008, vMapUv.x));
          // Keep the daylight reflection even when the ballast sags. Only
          // the bright strip itself contains baked light to subtract.
          float lamp = mask * mix(.26, 1.0, uReading) * (1.0 - .90 * dip);
          diffuseColor.rgb *= 1.0 - .65 * dip * smoothstep(.38, .62, mask);
          diffuseColor.rgb *= 1.0 + lamp * vec3(3.75, 1.12, 0.18);
          diffuseColor.rgb += lamp * vec3(.064, .019, .003);
          diffuseColor.a = 1.0;
        `)
      }
    }
    this.roomMats.push(shellMat, deskMat)
    this.skyMats.push(shellMat)
    this.disposables.push(shellMat, deskMat)

    this.buildShell(shellMat)
    this.buildDesk(deskMat)
    this.buildGauges()
    this.destinationMat = this.buildScreens()
    // Over the 戸締 and ATS cells of the annunciator strip (its centre is at −1.02
    // and it is 0.54 wide, so its three cells sit at −1.20, −1.02 and −0.84).
    this.doorLamp = this.makeLamp(0x36ff7a, -1.2)
    this.atsLamp = this.makeLamp(0xffa93a, -1.02)
    this.ebLamp = this.makeLamp(0xff4436, -0.84)
    const handleMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    this.handleLight = handleMat.color
    this.roomMats.push(handleMat)
    this.disposables.push(handleMat)
    this.controls = this.buildControls(this.flags.cabFinish ? STANDARD : LEGACY_DESK)
    // Keep resize out of the geometry builders. The alternate buffers
    // share all materials and are uploaded only when actually shown.
    if (this.flags.cabCraft && this.flags.cabFinish && this.flags.portraitDesk !== false) {
      this.alternateControls = this.buildControls(COMPACT)
    }
    this.powerMesh = new THREE.Mesh(this.controls.power, handleMat)
    this.brakeMesh = new THREE.Mesh(this.controls.brake, handleMat)
    this.fittingMesh = new THREE.Mesh(this.controls.fittings, deskMat)
    this.mascon.add(this.powerMesh)
    this.brakeHandle.add(this.brakeMesh)
    this.group.add(this.mascon, this.brakeHandle, this.fittingMesh)
    this.placeControls()
    this.buildDetails()
    this.buildGlass()
    this.claimDrawOrder()

    // No light in here at all. Every surface is unlit with its shading baked
    // in, so a lamp would have nothing to illuminate — the warm pool it used
    // to cast is now a tint on the room multiplier, which costs nothing and
    // cannot be thrown off by whichever way the train is pointing.
    this.report = measureCab0212(this.group)
    enforceCab0212Budget(this.report, import.meta.env?.DEV === true)
    // The bake's time goes to the PerfLog header in every build (buildTimes.ts).
    // Only ?cabbake=on enables the window bake.
    recordBuildMs('cabBake', this.bakeMs)
    // The bake's own numbers ride along (time, and each mesh's mean luma
    // against legacy), so an audit reads the cost where it is paid.
    if (import.meta.env?.DEV) {
      const bake = this.flags.cabBake === 'on' ? { ms: Math.round(this.bakeMs * 100) / 100, meshes: this.bakeLog } : 'legacy'
      document.documentElement.dataset.cab0212 = JSON.stringify({ ...this.report, bake, ceil: this.flags.cabCeil, sky: this.flags.cabSky, finish: !!this.flags.cabFinish })
    }
  }

  /**
   * Merges the parts of one mesh and bakes its vertex colours.
   *
   * `?cabbake=legacy`: exactly the release candidate — merge, then
   * `bakeShading`, one value per face from the normal alone.
   *
   * Optional: the window bake (cabBake.ts). The raw light is evaluated PER PART
   * before the merge, because only a part still knows where each of its faces
   * begins and ends (a face is lit along one axis — see cabBake's header);
   * then the merged mesh is normalised as a whole so its area-weighted mean
   * luma stays the legacy one (the energy does not move, only where the
   * light sits). Parts tagged `keep` — the instruments and everything they
   * are read against — hold their legacy value; the header (`open`) alone
   * may leave the room's band.
   */
  private bakeMerged(name: string, input: THREE.BufferGeometry[], tint: THREE.Color): THREE.BufferGeometry {
    // merge() turns EVERY part non-indexed as soon as one is (the
    // RoundedBoxGeometry trap above), which changes vertex counts: do it here
    // first, carrying each part's tags, so the per-part light, kinds and
    // albedo ranges below are laid out exactly as the merged mesh will be.
    const parts = input.some((p) => !p.index)
      ? input.map((p) => {
          if (!p.index) return p
          const flat = p.toNonIndexed()
          flat.userData = p.userData
          p.dispose()
          return flat
        })
      : input
    // A part may carry its own albedo against the mesh's tint (the cabceil
    // pieces, matched to the panel they hang on). Applied after the bake,
    // over that part's own vertices — no albedo part, no change at all.
    const albedo: [number, number, number][] = []
    {
      let at = 0
      for (const p of parts) {
        const n = p.getAttribute('position').count
        if (p.userData.albedo !== undefined) albedo.push([at, at + n, p.userData.albedo])
        at += n
      }
    }
    const applyAlbedo = (geo: THREE.BufferGeometry) => {
      const color = geo.getAttribute('color') as THREE.BufferAttribute
      for (const [from, to, k] of albedo) for (let i = from * 3; i < to * 3; i++) color.array[i] *= k
    }
    if (this.flags.cabBake !== 'on') {
      const geo = merge(parts)
      const t = performance.now()
      bakeShading(geo, tint)
      this.bakeMs += performance.now() - t
      applyAlbedo(geo)
      return geo
    }
    const t0 = performance.now()
    let count = 0
    for (const p of parts) count += p.getAttribute('position').count
    const raw = new Float32Array(count)
    const kind = new Uint8Array(count)
    let at = 0
    for (const p of parts) {
      const position = p.getAttribute('position')
      const normal = p.getAttribute('normal')
      const k = p.userData.bakeKind ?? BAKE_KIND.room
      // A held part never reads its light: skip the evaluation.
      if (k !== BAKE_KIND.keep) raw.set(cabLightFactors(CAB_ROOM, position.array, normal.array, CAB_SAMPLES), at)
      kind.fill(k, at, at + position.count)
      at += position.count
    }
    this.bakeMs += performance.now() - t0
    const geo = merge(parts)
    const position = geo.getAttribute('position')
    if (position.count !== count) throw new Error(`CabInterior: ${name} changed vertex count in the merge`)
    const t1 = performance.now()
    const result = bakeCabLight(
      { positions: position.array, normals: geo.getAttribute('normal').array, index: geo.index ? geo.index.array : null, raw, kind },
      [tint.r, tint.g, tint.b],
    )
    geo.setAttribute('color', new THREE.BufferAttribute(result.colors, 3))
    applyAlbedo(geo)
    this.bakeMs += performance.now() - t1
    const r4 = (v: number) => Math.round(v * 1e4) / 1e4
    this.bakeLog.push({ mesh: name, legacy: r4(result.legacyMean), baked: r4(result.bakedMean), legacyView: r4(result.legacyView), bakedView: r4(result.bakedView) })
    return geo
  }

  /**
   * The cab as an occluder: its opaque meshes are drawn BEFORE the world.
   *
   * It is the nearest thing in every cab frame and it covers most of the
   * screen, but three orders opaques by material id before depth, and these
   * materials are the last ones built — so the cab used to be drawn at the
   * very end, over a world that had already been shaded in full behind it.
   * Drawn first it lays its depth down and the early depth test discards the
   * hidden world before its fragment shader runs. A GPU with hidden-surface
   * removal (every iPhone) already did that on its own, which is why the
   * certified phone never showed it; the GPUs in most Android phones do it
   * partly or not at all, and those are the ones nobody has measured.
   *
   * Done here, as one walk over what was actually built, rather than at each
   * `new Mesh`: the rule is "every opaque mesh, and only those", and a walk
   * cannot forget the next one somebody adds.
   *
   * · On the MESHES, never on the group — a Group's renderOrder becomes
   *   three's `groupOrder` and would drag the pane and the lamps along.
   * · Not on the transparent ones: the pane and the three annunciator lamps
   *   stay at 0 so they keep their place among the clouds, halos and rain.
   * · `fog: false` on every cab material. MeshBasicMaterial defaults to
   *   fogged and the scene has fog, so every cab fragment was computing a fog
   *   factor that is exactly 0: nothing in here is 4 units from the eye, and
   *   the fog never starts closer than ~20. Same pixels, less shader — and a
   *   later change to how the world's air is computed cannot reach the cab.
   */
  private claimDrawOrder() {
    if (!GFX.occluder) return
    let opaque = 0
    let transparent = 0
    this.group.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      // Every cab material is a MeshBasicMaterial — the contract's `unlit`
      // check throws in development if one ever is not.
      const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshBasicMaterial[]
      for (const material of materials) material.fog = false
      if (materials.some((material) => material.transparent)) {
        transparent++
        return
      }
      mesh.renderOrder = OPAQUE_ORDER.cab
      opaque++
    })
    // Readable from an automated audit: 16 opaque meshes took the slot and the
    // 4 transparent ones (pane + three lamps) were left where they were.
    if (import.meta.env?.DEV) document.documentElement.dataset.cabOrder = JSON.stringify({ opaque, transparent, renderOrder: OPAQUE_ORDER.cab })
  }

  // ── Structure ─────────────────────────────────────────────────────────────

  /**
   * The room itself: the front bulkhead with the two-pane windscreen cut out of
   * it, side walls with the sliding window a Japanese driver leans out of at
   * the platform, ceiling, floor and the rear bulkhead through to the saloon.
   *
   * The windscreen opening is described by `WINDSCREEN`, the same record the
   * exterior nose glass uses — that is the agreement Rubén was missing.
   */
  private buildShell(mat: THREE.MeshBasicMaterial) {
    const parts: THREE.BufferGeometry[] = []
    const T = LINING_T
    const W = INNER_HALF_W
    const segs = this.bakeSegs

    // ── Front bulkhead, built AROUND the two panes ──
    const sillH = SCREEN_BOTTOM - FLOOR
    // Below the glass the bulkhead is the backdrop the 時刻表 and the NEXT
    // screen are read against: the window bake holds it at legacy (Lena).
    parts.push(bakeKind(box(W * 2, sillH, T, 0, FLOOR + sillH / 2, SCREEN_Z), BAKE_KIND.keep))
    const headH = CEIL - SCREEN_TOP
    // The header is the slab a 4:3 frame gives a third of its height to: it
    // carries the lip-to-roof gradient, so it gets rows to carry it on.
    // It alone takes the open band (BAKE_KIND.open, Aiko's clause 1).
    parts.push(bakeKind(box(W * 2, headH, T, 0, SCREEN_TOP + headH / 2, SCREEN_Z, segs([1, 4, 1])), BAKE_KIND.open))
    // Jambs outboard of the glass. No centre pillar: the pane is panoramic
    // now — see the note on WINDSCREEN for why the pillar lost.
    const glassH = SCREEN_TOP - SCREEN_BOTTOM
    for (const side of [-1, 1]) {
      const jambW = W - WINDSCREEN.outer
      parts.push(box(jambW, glassH, T, side * (WINDSCREEN.outer + jambW / 2), SCREEN_BOTTOM + glassH / 2, SCREEN_Z, segs([2, 1, 1])))
    }

    // ── Side walls, with the 運転士側窓 opening ──
    // Straight off the shared constant, so this hole and the glass on the nose
    // are the same window. Before, the interior had an opening at coordinates
    // it had chosen for itself and the exterior nose was a solid block: you
    // were leaning out of a window that did not exist from the platform.
    const winBack = fwd(EYE_BEHIND_NOSE + CAB_SIDE_WINDOW.z0)
    const winFront = fwd(EYE_BEHIND_NOSE + CAB_SIDE_WINDOW.z1)
    const winBottom = up(CAB_SIDE_WINDOW.y0)
    const winTop = up(CAB_SIDE_WINDOW.y1)
    for (const side of [-1, 1]) {
      const x = side * W
      // Ahead of the opening, behind it, under it and over it.
      // The strip ahead of the opening stands right beside the 時刻表 in a wide
      // frame: the window bake holds it at legacy so the timetable keeps its contrast (Lena).
      parts.push(bakeKind(box(T, CEIL - FLOOR, Math.abs(SCREEN_Z - winFront), x, (FLOOR + CEIL) / 2, (SCREEN_Z + winFront) / 2), BAKE_KIND.keep))
      parts.push(box(T, CEIL - FLOOR, Math.abs(winBack - BULKHEAD_Z), x, (FLOOR + CEIL) / 2, (winBack + BULKHEAD_Z) / 2))
      // Under the opening: no window reaches it (its own is above it, in its
      // plane), so the bake would push it to the bottom of the band — a black
      // panel beside the held strip ahead of it, the moment the driver looks
      // out. Held at legacy instead, like that strip.
      parts.push(bakeKind(box(T, winBottom - FLOOR, Math.abs(winFront - winBack), x, (FLOOR + winBottom) / 2, (winFront + winBack) / 2), BAKE_KIND.keep))
      parts.push(box(T, CEIL - winTop, Math.abs(winFront - winBack), x, (winTop + CEIL) / 2, (winFront + winBack) / 2, segs([1, 1, 3])))
    }

    // ── What is ON the walls ──
    // A cab is not a bare box, and the player can turn their head: without
    // these the whole right-hand side of the view was an unbroken dark plane.
    // They go in `trim`, NOT here: sharing the wall's own dark material made
    // them technically present and visually absent — the placard survived as a
    // one-pixel line. The desk material is two stops lighter and reads.
    for (const side of [-1, 1]) {
      const x = side * (W - T / 2)
      // Vertical grab pole by the rear corner, and a stub rail under the window.
      this.trim.push(box(0.055, CEIL - FLOOR - 0.1, 0.055, x - side * 0.09, (FLOOR + CEIL) / 2, fwd(-0.55)))
      this.trim.push(box(0.04, 0.04, 0.62, x - side * 0.07, SCREEN_BOTTOM - 0.02, fwd(1.5)))
      // A placard and a small locker, the odds and ends bolted to every cab wall.
      // The voltage meter occupies the old placard's footprint. Leaving
      // both in place blanks the upper half of the dial in side views.
      if (!this.flags.cabFinish || !this.flags.cabCraft) {
        this.trim.push(box(0.014, 0.2, 0.3, x - side * 0.014, SCREEN_TOP - 0.28, fwd(0.42)))
      }
      this.trim.push(box(0.16, 0.34, 0.26, x - side * 0.09, FLOOR + 0.52, fwd(0.1)))
    }

    // ── Ceiling and floor ──
    const depth = Math.abs(SCREEN_Z - BULKHEAD_Z)
    const midZ = (SCREEN_Z + BULKHEAD_Z) / 2
    // The roof runs from over the glass back to the bulkhead: light to dark.
    parts.push(box(W * 2, T, depth, 0, CEIL, midZ, segs([1, 1, 6])))
    parts.push(box(W * 2, T, depth, 0, FLOOR, midZ))

    // ── Rear bulkhead, with the doorway through to the saloon offset to one
    // side the way it really is (the driver's seat takes the other half) ──
    const doorW = CAB_FIT.saloonDoor.width
    const doorTop = up(CAB_FIT.saloonDoor.top)
    const doorX = CAB_FIT.saloonDoor.x
    parts.push(box(W - (doorX + doorW / 2), CEIL - FLOOR, T, (doorX + doorW / 2 + W) / 2, (FLOOR + CEIL) / 2, BULKHEAD_Z))
    parts.push(box(W + doorX - doorW / 2, CEIL - FLOOR, T, (-W + doorX - doorW / 2) / 2, (FLOOR + CEIL) / 2, BULKHEAD_Z))
    parts.push(box(doorW, CEIL - doorTop, T, doorX, (doorTop + CEIL) / 2, BULKHEAD_Z))

    // ── Sun visor under the header: the hood that keeps low sun off the glass.
    // Tucked right up against the header so it shades without cropping.
    // Its underside is the dark step between the lit lip of the header and
    // the glass — the layering header → visor → gasket → glass. Lit by the
    // window bake it went as bright as the lip and the step was lost (review
    // of D3-1), so the window bake holds it at legacy.
    parts.push(bakeKind(tilted(W * 1.9, 0.06, 0.30, -0.26, 0, SCREEN_TOP - 0.035, SCREEN_Z + 0.17), BAKE_KIND.keep))

    // ── 遮光幕 — the roller blind, stowed. One roll of cloth on a spindle
    // spanning the pane. Cheap geometry for the single most recognisable thing
    // in a Japanese cab, and it gives the header a volume that stops the whole
    // frame reading as cardboard.
    {
      const roll = new THREE.CylinderGeometry(BLIND_RADIUS, BLIND_RADIUS, WINDSCREEN.paneW * 0.92, 10)
      roll.rotateZ(Math.PI / 2)
      roll.translate(0, BLIND_Y, SCREEN_Z + 0.11)
      parts.push(roll)
    }

    // cabceil: the roof's fabrication, merged into the lining it is fixed to
    // — same material, texture and tint, so it takes the same light and the
    // same hour (`?cabsky`) as the panel around it; appended after every
    // lining part and kept out of the mean (`follow`), so the lining's own
    // vertices do not move by a bit when the fuse falls.
    if (this.flags.cabCeil) parts.push(...this.buildCeilingFabrication())
    const geo = this.bakeMerged('shell', parts, new THREE.Color(0xdfe6df))
    if (this.flags.cabFinish) {
      // Raking light from the window. Keep the upper fascia quiet below
      // the HUD, and pick out its lower edge and the inner jambs. No colour
      // shift, moving light or additional shader work on the cab.
      const pos = geo.getAttribute('position')
      const normals = geo.getAttribute('normal')
      const color = geo.getAttribute('color')
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i)
        if (pos.getZ(i) > SCREEN_Z + 0.30 || y < SCREEN_BOTTOM) continue
        const dx = Math.abs(pos.getX(i))
        const facing = Math.max(0, normals.getZ(i))
        const edge = Math.max(0, 1 - Math.abs(dx - WINDSCREEN.outer) * 5)
        const gain = y > SCREEN_TOP - 0.16
          ? 0.78 + (0.32 + 1.65 * Math.max(0, 1 - Math.abs(y - SCREEN_TOP) * 3.2)) * facing
          : 0.9 + 1.7 * edge * facing
        color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain, color.getZ(i) * gain)
      }
    }
    const mesh = new THREE.Mesh(geo, mat)
    this.group.add(mesh)
    this.disposables.push(geo)
  }

  /**
   * The desk (運転台): a full-width top with a fascia under it, and an
   * instrument binnacle angled back toward the driver at the far edge. The
   * binnacle's top edge stops short of the windscreen sill on purpose — it is
   * furniture in a room, and it must never grow up into the view.
   */
  private buildDesk(mat: THREE.MeshBasicMaterial) {
    const parts: THREE.BufferGeometry[] = []
    const depth = Math.abs(DESK_NEAR_Z - DESK_FAR_Z)
    const midZ = (DESK_NEAR_Z + DESK_FAR_Z) / 2
    const segs = this.bakeSegs

    // Level top slab, continuous from one control to the other.
    // Held at its legacy value under the window bake, like everything the
    // instruments sit in: the strip of it in frame is the floor of the dials'
    // surround, and lighting it moved their contrast (Lena's gate). It is the
    // 防眩 top, matte, so it is the last place a highlight belongs anyway.
    const top = bakeKind(box(DESK_HALF_W * 2, 0.09, depth, 0, DESK_TOP, midZ), BAKE_KIND.keep)
    parts.push(top)
    // Fascia down the front, and returns at each end so the desk has thickness.
    // The window bake puts it in penumbra under the desk's lip.
    parts.push(box(DESK_HALF_W * 2, 0.44, 0.08, 0, DESK_TOP - 0.26, DESK_NEAR_Z, segs([1, 2, 1])))
    for (const side of [-1, 1]) parts.push(box(0.08, 0.44, depth, side * DESK_HALF_W, DESK_TOP - 0.26, midZ))

    // Binnacle: an angled face rising from the back of the desk to meet the
    // windscreen sill exactly, carrying the dials.
    // It carries the dials: an instrument face, held at its legacy value.
    const panel = bakeKind(tilted(DESK_FACE_W, BINNACLE_H, BINNACLE_T, -BINNACLE_TILT, 0, BINNACLE_MID_Y, BINNACLE_MID_Z), BAKE_KIND.keep)
    parts.push(panel)
    // Cheeks either side of the binnacle so it is a moulded housing, not a card.
    for (const side of [-1, 1]) {
      parts.push(bakeKind(box(0.09, BINNACLE_H * 0.8, 0.28, side * DESK_HALF_W * 0.95, DESK_TOP + 0.17, DESK_FAR_Z + 0.07), BAKE_KIND.keep))
    }

    // The switches and clipped paper now have their own mounts on the
    // upright panel. Keep the abandoned blocks only for the old comparison.
    if (!this.flags.cabFinish || !this.flags.cabCraft) {
      parts.push(bakeKind(tilted(0.32, 0.02, 0.22, 0.30, -1.2, DESK_TOP + 0.07, fwd(1.5)), BAKE_KIND.keep))
      parts.push(bakeKind(tilted(0.46, 0.035, 0.20, 0.16, -1.24, DESK_TOP + 0.06, fwd(1.16)), BAKE_KIND.keep))
      parts.push(tilted(0.50, 0.025, 0.34, 0.30, 1.22, DESK_TOP + 0.075, fwd(1.2)))
      parts.push(box(0.055, 0.075, 0.055, 0.9, DESK_TOP + 0.08, fwd(1.22)))
    }

    parts.push(...this.trim)
    if (this.flags.cabFinish) for (const part of parts) deskUvs(part, part === panel, !!this.flags.cabCraft, part === top)
    const geo = this.bakeMerged('desk', parts, new THREE.Color(0xffffff))
    if (this.flags.cabFinish && this.flags.cabCraft) {
      this.deskUV = geo.getAttribute('uv') as THREE.BufferAttribute
      for (let i = 0; i < this.deskUV.count; i++) {
        if (this.deskUV.getY(i) < .25 && this.deskUV.getX(i) < .16) this.topVertices.push(i)
      }
    }
    const mesh = new THREE.Mesh(geo, mat)
    this.group.add(mesh)
    this.disposables.push(geo)
  }

  // ── Instruments ───────────────────────────────────────────────────────────

  /**
   * A point ON the binnacle face, lifted `off` along its normal. Everything
   * mounted to the panel goes through here so nothing floats in front of it or
   * sinks into it — the dials, their needles, the annunciators and the screen
   * all share one surface.
   */
  private gaugeMount(x: number, off = BINNACLE_FACE, along = 0): { pos: THREE.Vector3; rotX: number } {
    const n = { y: Math.sin(BINNACLE_TILT), z: Math.cos(BINNACLE_TILT) }
    // "Along" runs up the face: up in Y, forward in Z.
    const u = { y: Math.cos(BINNACLE_TILT), z: -Math.sin(BINNACLE_TILT) }
    return {
      pos: new THREE.Vector3(x, BINNACLE_MID_Y + n.y * off + u.y * along, BINNACLE_MID_Z + n.z * off + u.z * along),
      rotX: -BINNACLE_TILT,
    }
  }

  /**
   * 速度計 and 圧力計. The faces are drawn once into canvases; the needles are
   * separate meshes on pivots, because the alternative — redrawing a dial every
   * frame — is exactly the per-frame cost this project measures and refuses.
   */
  private buildGauges() {
    const { cabFinish, cabCraft = false } = this.flags
    const speedTex = makeGaugeFaceTexture({ max: 120, majorEvery: 20, unit: 'km/h', redFrom: MAX_SPEED_KMH }, cabFinish, cabCraft)
    // Both needles share the same 0–1000 kPa dial. The red one reads
    // cylinder pressure, the white one the main reservoir.
    const pressTex = makeGaugeFaceTexture({ max: 1000, majorEvery: 200, unit: 'kPa', inner: { max: 400, majorEvery: 100, color: '#ff8f6b' } }, cabFinish, cabCraft)
    this.disposables.push(speedTex, pressTex)
    this.setSpeedReference = makeSpeedIndex(speedTex, !!cabFinish && cabCraft)

    // Speedometer left of the axis, where the driver's seat is on a Japanese
    // train; the pressure gauge to its right, smaller, as on the real desk.
    const mountSpeed = this.gaugeMount(-0.36)
    const mountPress = this.gaugeMount(0.24)

    /**
     * Dials are OPAQUE. They were transparent, with `update()` driving their
     * opacity as if it were brightness — which meant the desk's scratch
     * texture showed straight through the dial face, and the instrument came
     * out dimmer in broad daylight than in a tunnel. A gauge is a piece of
     * enamel; `toneMapped: false` already makes it independent of the light,
     * so it needs no help from the alpha channel.
     */
    const faceOf = (tex: THREE.CanvasTexture, radius: number, mount: { pos: THREE.Vector3; rotX: number }) => {
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
      const mesh = new THREE.Mesh(disc(radius), mat)
      mesh.position.copy(mount.pos)
      mesh.rotation.x = mount.rotX
      this.group.add(mesh)
      this.disposables.push(mesh.geometry, mat)
      this.gaugeGlow.push(mat)
      return mesh
    }

    faceOf(speedTex, speedRadius(this.flags), mountSpeed)
    faceOf(pressTex, 0.125, mountPress)

    // Needles. Each hangs off a pivot at the dial's hub so the rotation is a
    // single number per frame and nothing is rebuilt.
    const needle = (len: number, color: number, width: number) => {
      if (cabFinish && cabCraft) {
        // A pressed blade with a rolled spine and a short counterweight.
        // The same 12 triangles as the box, spent on the side the driver
        // can see. Keep its tip at 84% and within its own 3 mm depth.
        const blade = new THREE.PlaneGeometry(1, 1, 3, 2)
        const p = blade.getAttribute('position')
        const tint = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
        const paint = new THREE.Color(color)
        const spine = paint.clone().lerp(new THREE.Color(0xfff1d0), 0.34)
        const edge = paint.clone().multiplyScalar(0.30)
        const sections = [[-0.23, 0.72], [-0.13, 0.79], [0.07, 0.6], [0.84, 0.27]]
        for (let i = 0; i < p.count; i++) {
          const [x, half] = sections[i % 4]
          const side = p.getY(i) * 2
          const shade = side === 0 ? spine : side > 0 ? paint : edge
          const light = x < 0 ? 0.56 : 1
          p.setXYZ(i, x * len, side * half * width, side === 0 ? 0.0015 : -0.0015)
          tint.setXYZ(i, shade.r * light, shade.g * light, shade.b * light)
        }
        blade.setAttribute('color', tint)
        blade.computeVertexNormals()
        const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
        this.disposables.push(blade, material)
        return new THREE.Mesh(blade, material)
      }
      const g = new THREE.BoxGeometry(len, width, this.flags.cabFinish ? 0.003 : 0.012)
      if (this.flags.cabFinish) {
        // Thin, tapered blades on separate planes, including where the
        // pressure needles cross. The broad tails remain visible at phone scale.
        const pos = g.getAttribute('position')
        for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) * (pos.getX(i) > 0 ? 0.52 : 1.4))
      }
      g.translate(len / 2 - len * 0.16, 0, 0)
      const m = new THREE.MeshBasicMaterial({ color, toneMapped: false })
      this.disposables.push(g, m)
      return new THREE.Mesh(g, m)
    }

    const hang = (pivot: THREE.Object3D, x: number, child: THREE.Mesh, off: number) => {
      const m = this.gaugeMount(x, off)
      pivot.position.copy(m.pos)
      pivot.rotation.x = m.rotX
      const holder = new THREE.Object3D()
      holder.add(child)
      pivot.add(holder)
      this.group.add(pivot)
      return holder
    }

    // The short amber pointer meets the inner scale at r=56/128.
    // Leave the numerals clear at every speed, including the 40 km/h mark.
    const pointer = cabFinish && cabCraft
      ? needle(SPEED_RADIUS * 56 / (128 * 0.84), 0xff821b, 0.021)
      : needle(0.183, 0xffb703, 0.014)
    hang(this.speedNeedle, -0.36, pointer, BINNACLE_FACE + 0.008)
    // Red for ブレーキシリンダ, white for 元空気溜 — the Japanese convention.
    hang(this.mrNeedle, 0.24, needle(0.131, 0xe8ecf2, 0.011), BINNACLE_FACE + 0.009)
    hang(this.bcNeedle, 0.24, needle(0.131, 0xff6b4a, 0.011), BINNACLE_FACE + 0.013)
  }

  /** The annunciator row and the next-stop screen. */
  private buildScreens(): THREE.MeshBasicMaterial {
    // The door cell still reads 戸締. Haruto and the localisation research both
    // believe a real desk says 戸閉 (the 戸閉め表示灯, "doors closed" — 戸締り
    // being the household word for locking up), and they are probably right.
    // But the team's minutes hold that correction for a native reviewer's
    // confirmation and Rubén's word, so it does not ride in on a graphics
    // package. When it is confirmed, it is this one string.
    const annTex = makeCabAnnunciatorTexture(['戸締', 'ATS', '非常'], this.flags.cabFinish, this.flags.cabCraft)
    this.disposables.push(annTex)
    const annMat = new THREE.MeshBasicMaterial({ map: annTex, toneMapped: false })
    const ann = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.18), annMat)
    const annMount = this.gaugeMount(-1.02, BINNACLE_FACE, 0.02)
    ann.position.copy(annMount.pos)
    ann.rotation.x = annMount.rotX
    this.group.add(ann)
    this.disposables.push(ann.geometry, annMat)

    const destMat = new THREE.MeshBasicMaterial({ map: makeDestinationTexture('---', GFX.cabNextLabel, this.flags.cabFinish, this.flags.cabPatina, this.flags.cabCraft), toneMapped: false })
    if (this.flags.cabFinish && this.flags.cabCraft) {
      destMat.customProgramCacheKey = () => 'cab-destination-reflection'
      destMat.onBeforeCompile = shader => {
        shader.uniforms.uReading = this.readingLamp
        shader.fragmentShader = 'uniform float uReading;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          vec2 uv0 = vMapUv;
          float y0 = uv0.y - 0.39*uv0.x + .26*uv0.x*uv0.x;
          float light = smoothstep(.47,.49,y0)*(1.0-smoothstep(.55,.88,y0));
          float edge = smoothstep(.02,.09,uv0.x)*(1.0-smoothstep(.78,.97,uv0.x));
          diffuseColor.rgb += vec3(.022,.028,.032) * light * edge * (1.-.88*uReading);
        `)
      }
    }
    const dest = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), destMat)
    const destMount = this.gaugeMount(0.95, BINNACLE_FACE, 0.02)
    dest.position.copy(destMount.pos)
    dest.rotation.x = destMount.rotX
    this.group.add(dest)
    this.disposables.push(dest.geometry, destMat)
    return destMat
  }

  /** One annunciator lamp: a small emissive square that sits over its label. */
  /**
   * One annunciator lamp: a small pane of colour over its cell of the printed
   * strip. ADDITIVE, not opaque — an opaque lit lamp painted the cell solid
   * green and swallowed the 戸締 underneath it, which is the opposite of what
   * an annunciator does. Adding light leaves the legend readable through it.
   */
  private makeLamp(color: number, x: number): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.115), mat)
    const m = this.gaugeMount(x, BINNACLE_FACE + 0.004, 0.02)
    mesh.position.copy(m.pos)
    mesh.rotation.x = m.rotX
    this.group.add(mesh)
    this.disposables.push(mesh.geometry, mat)
    return mat
  }

  // ── Controls ──────────────────────────────────────────────────────────────

  /**
   * Two handles, the way a 205-series desk has them: 主幹制御器 (the master
   * controller) under the left hand and the brake under the right.
   *
   * This is not decoration, it is what resolves the tension between Japanese
   * practice and this game's controls. Japanese cabs are driven from the left,
   * so a SINGLE handle belongs on the left — but the player's notch lever lives
   * down the RIGHT edge of the screen where a thumb reaches it, and a 3D handle
   * moving on the opposite side from the finger dragging it reads as broken.
   *
   * Two handles dissolve that rather than splitting the difference, and the
   * correspondence is exact rather than convenient: of the DOM lever's fourteen
   * detents, eight (EB and B7…B1) are brake and five are power. By weight of
   * travel the thing down the right-hand edge already IS a brake control, and a
   * brake valve is precisely what a Japanese two-handle desk puts under the
   * right hand.
   */
  private buildControls(layout: DeskLayout): ControlSet {
    const fittings: THREE.BufferGeometry[] = []
    // Hubs, so the needles look pinned rather than floating.
    for (const x of [-0.36, 0.24]) {
      const m = this.gaugeMount(x, BINNACLE_FACE + 0.018)
      const hub = new THREE.CylinderGeometry(0.019, 0.019, 0.03, 10)
      hub.rotateX(Math.PI / 2 + m.rotX)
      hub.translate(m.pos.x, m.pos.y, m.pos.z)
      fittings.push(hub)
    }

    /**
     * Both handles SWEEP THE DESK — they turn about a vertical axis, not a
     * horizontal one. That is what the real valves do, and it is also the only
     * version that reads: seen from an eye 0.8 above the desk, a handle
     * rocking toward you is pure foreshortening and barely moves on screen,
     * while one sweeping across the desk moves a long way.
     *
     * Everything that moves with a handle is ONE merged geometry, and
     * everything that does not (the mounting bases) goes to the fittings mesh.
     * Built as ten separate little meshes this was ten draw calls in the view
     * that is on screen most of the time.
     */
    const build = (x: number, armLen: number, sweepOut: number, tint: number) => {
      // A closer pivot, shorter arm and lower spindle keep the ENTIRE
      // sweep below the display and the annunciators from the seated eye.
      // Moving the lens cannot fix a handle between the eye and the text.
      const finished = this.flags.cabFinish
      const spindle = layout.spindle
      const crafted = finished && this.flags.cabCraft
      const baseAt = new THREE.Vector3(x, DESK_TOP + 0.075, layout.z)
      // The spindle closes the middle. Spend the triangles formerly on
      // the invisible bottom on a stepped, turned edge and a metal collar.
      if (crafted) {
        // Separate vertices at material boundaries keep the thin metal
        // shoulder from bleeding down the painted body or across the dial.
        const body = new THREE.CylinderGeometry(.137, .137, .043, 16, 1, true).translate(0, -.0095, 0)
        const collar = new THREE.LatheGeometry([
          new THREE.Vector2(.137, .012), new THREE.Vector2(.126, .023), new THREE.Vector2(.113, .028),
        ], 16)
        const face = new THREE.RingGeometry(.023, .113, 16).rotateX(-Math.PI / 2).translate(0, .028, 0)
        body.userData.drum = 'body'
        collar.userData.drum = 'collar'
        face.userData.drum = 'face'
        for (const part of [body, collar, face]) fittings.push(part.translate(baseAt.x, baseAt.y, baseAt.z))
      } else {
        fittings.push(new THREE.CylinderGeometry(0.115, 0.13, 0.055, 16).translate(baseAt.x, baseAt.y, baseAt.z))
      }

      // 段位表示 — seat the inlaid notches ON the drum. The old boxes
      // extended beyond the rim and appeared to float over the desk.
      if (crafted) {
        // Worn nickel surrounds on the spindles and contrasting screw heads.
        for (const sign of [-1, 1]) {
          const x = baseAt.x + .067 * sign
          const z = baseAt.z + .061
          const pin = new THREE.CircleGeometry(.010, 8).rotateX(-Math.PI / 2)
          pin.userData.detent = sign === 1 ? 0xb9a77d : 0xe7d2a4
          fittings.push(pin.translate(x, baseAt.y + .029, z))
          const slot = new THREE.PlaneGeometry(.014, .003).rotateX(-Math.PI / 2).rotateY(sign * .6)
          slot.userData.detent = 0x28251c
          fittings.push(slot.translate(x, baseAt.y + .0298, z))
        }
      }
      const marks = sweepOut > 0 ? 6 : 9
      const angle = sweepOut > 0 ? layout.powerAngle : layout.brakeAngle
      // Narrow ticks stay distinct on the shorter arc of the compact brake.
      const tickWidth = layout === COMPACT && sweepOut < 0 ? .0025 : .005
      for (let i = 0; i < marks; i++) {
        const t = i / (marks - 1)
        const a = crafted ? angle(t) : sweepOut * (0.16 + t * 0.9)
        const mark = crafted
          ? new THREE.PlaneGeometry(i === 0 || i === marks - 1 ? tickWidth * 1.8 : tickWidth, i ? .024 : .033).rotateX(-Math.PI / 2)
          : new THREE.BoxGeometry(0.012, 0.008, 0.042)
        mark.translate(0, 0, crafted ? -.085 : -.155)
        mark.rotateY(a)
        mark.translate(baseAt.x, baseAt.y + (crafted ? .029 : .03), baseAt.z)
        mark.userData.detent = i === 0 ? 0xf6e7c9 : i === 8 ? 0xed5834 : 0xe7be79
        fittings.push(mark)
      }

      const parts: THREE.BufferGeometry[] = []
      const post = crafted ? new THREE.LatheGeometry([
        new THREE.Vector2(.032, 0), new THREE.Vector2(.029, spindle + .014),
        new THREE.Vector2(.024, spindle + .024), new THREE.Vector2(.016, spindle + .024),
      ], 10) : new THREE.CylinderGeometry(0.026, 0.032, spindle, 12).translate(0, spindle / 2, 0)
      parts.push(post)
      const postEnd = post.getAttribute('position').count
      let screwEnd = postEnd
      let grooveEnd = postEnd
      if (crafted) {
        const screw = new THREE.CircleGeometry(.016, 10).rotateX(-Math.PI / 2)
        const groove = new THREE.PlaneGeometry(.023, .0038).rotateX(-Math.PI / 2).rotateY(-.54)
        parts.push(screw.translate(0, spindle + .024, 0), groove.translate(0, spindle + .0248, 0))
        screwEnd += screw.getAttribute('position').count
        grooveEnd = screwEnd + groove.getAttribute('position').count
      }
      const arm = new THREE.CylinderGeometry(0.022, 0.022, armLen, 10, 1, crafted)
      arm.rotateX(Math.PI / 2)
      arm.translate(0, spindle, -armLen / 2)
      parts.push(arm)
      // Turned Bakelite cap with a polished shoulder and inset end disc.
      const knob = finished
        ? new THREE.LatheGeometry([
            new THREE.Vector2(0, -0.035), new THREE.Vector2(0.047, -0.035),
            new THREE.Vector2(0.051, -0.024), new THREE.Vector2(0.051, 0.027),
            new THREE.Vector2(0.043, 0.041), new THREE.Vector2(0.034, 0.043),
            new THREE.Vector2(0.032, 0.038), new THREE.Vector2(0, 0.038),
          ], crafted ? 13 : 14)
        : new THREE.SphereGeometry(0.052, 14, 10)
      knob.translate(0, spindle, -armLen)
      parts.push(knob)

      const knobStart = grooveEnd + arm.getAttribute('position').count
      const geo = merge(parts)
      bakeShading(geo, new THREE.Color(tint))
      if (finished) {
        const color = geo.getAttribute('color')
        const pos = geo.getAttribute('position')
        const normal = geo.getAttribute('normal')
        const steel = new THREE.Color(0xa6b8b6)
        const enamel = new THREE.Color(sweepOut > 0 ? 0x30424c : 0x804632)
        for (let i = 0; i < color.count; i++) {
          const y = pos.getY(i) - spindle
          const c = i < knobStart || y > 0.040 ? steel : enamel
          let k = 0.27 + 0.9 * Math.max(0, 0.78 * normal.getY(i) - 0.48 * normal.getX(i) + 0.4 * normal.getZ(i))
          if (crafted && c === steel) {
            const glint = Math.max(0, -.5 * normal.getX(i) + .866 * normal.getZ(i))
            k = .69 * k + .81 * glint ** 12
            if (i < postEnd && y < -.06) k *= .57
            if (i >= postEnd && i < grooveEnd) k = i < screwEnd ? .43 : .065
          }
          color.setXYZ(i, c.r * k, c.g * k, c.b * k)
        }
      }
      this.disposables.push(geo)
      return geo
    }

    // Dark bakelite, and two DIFFERENT darks. Measured on the captures, the
    // pale handles came out three times the luminance of the desk beside them:
    // in a room deliberately kept dark, the two biggest bright objects in frame
    // were a pair of identical white tubes at the bottom edge, and the eye went
    // to them before the speedometer or the track. A real 205 desk keeps both
    // handles dark precisely so they do not run the picture — and giving each
    // its own tint is what lets you tell the 主幹制御器 from the brake by
    // something other than which side it is on.
    const power = build(-layout.x, layout.powerArm, 1, 0x4a4f57)
    const brake = build(layout.x, layout.brakeArm, -1, 0x5a4340)

    // 逆転ハンドル — the reverser, on the master controller's housing. A
    // two-handle desk without one is not a desk: it is the handle that decides
    // 前 / 切 / 後 before the mascon does anything at all. Fixed, because this
    // game only ever goes forward.
    const rev = new THREE.CylinderGeometry(0.019, 0.019, 0.10, 8)
    const seated = this.flags.cabFinish && this.flags.cabCraft
    rev.translate(-layout.x - 0.17, DESK_TOP + (seated ? 0.094 : 0.12), layout === COMPACT ? layout.z + .02 : fwd(1.34))
    fittings.push(rev)
    const revGrip = new THREE.BoxGeometry(0.115, 0.022, 0.022)
    revGrip.translate(-layout.x - 0.17, DESK_TOP + (seated ? 0.144 : 0.17), layout === COMPACT ? layout.z + .02 : fwd(1.34))
    fittings.push(revGrip)
    return { layout, power, brake, fittings: this.buildFittings(layout, fittings) }
  }

  /** The bits bolted to the desk that never move: handle bases and dial hubs. */
  private buildFittings(layout: DeskLayout, fittings: THREE.BufferGeometry[]) {
    const crafted = this.flags.cabFinish && this.flags.cabCraft
    if (crafted) {
      // A constant UV on unpainted hardware prevents the highest mips of
      // the desk atlas bleeding through tiny caps (notably the dial hubs).
      const tint = new THREE.Color()
      for (const piece of fittings) {
        const normals = piece.getAttribute('normal'), pos = piece.getAttribute('position')
        const uv = piece.getAttribute('uv')
        const color = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
        piece.setAttribute('color', color)
        const { drum, detent } = piece.userData
        for (let i = 0; i < pos.count; i++) {
          uv.setXY(i, .925, .125)
          if (detent) tint.setHex(detent)
          else if (drum) {
            const x = pos.getX(i)
            const height = pos.getY(i) - DESK_TOP
            const dx = (x - Math.sign(x) * layout.x) / .137
            const dz = (pos.getZ(i) - layout.z) / .137
            const key = Math.max(0, -.67 * dx - .74 * dz)
            // Navy traction, oxblood brake. Two narrow rings of machined
            // alloy around each face catch the light from the windshield.
            if (drum === 'face') {
              tint.setHex(x < 0 ? 0x2d4648 : 0x69372b)
              tint.multiplyScalar(.085 + 1.14 * (dx * dx + dz * dz) + .42 * key)
            } else if (drum === 'collar') {
              tint.setHex(height > .1 ? 0x6c5132 : height > .095 ? 0xf1d596 : 0x887556)
              const reflection = Math.max(0, .38 * dx + .924 * dz)
              tint.multiplyScalar(.32 + .46 * key + .91 * key ** 6 + .88 * reflection ** 12)
            } else {
              tint.setHex(0x283532).multiplyScalar((height > .08 ? .84 : .27) + .67 * key)
            }
          } else {
            const lit = Math.max(0, -.46 * normals.getX(i) + .64 * normals.getY(i) + .58 * normals.getZ(i))
            tint.setHex(0x57615d).multiplyScalar(.18 + .52 * lit + .96 * lit ** 7)
          }
          color.setXYZ(i, tint.r, tint.g, tint.b)
        }
      }
    }
    const geo = merge(fittings)
    if (!crafted) {
      if (this.flags.cabFinish) deskUvs(geo, false, false, false)
      bakeShading(geo, new THREE.Color(0x9aa0a8))
    }
    this.disposables.push(geo)
    return geo
  }

  /** A rotation or a view change is the only time these meshes can change.
   * Keep the same pivots, lighting and damped notch, even mid-gesture. */
  setPortraitDesk(active: boolean) {
    if (!this.alternateControls || active === (this.controls.layout === COMPACT)) return
    const previous = this.controls
    this.controls = this.alternateControls
    this.alternateControls = previous
    this.powerMesh.geometry = this.controls.power
    this.brakeMesh.geometry = this.controls.brake
    this.fittingMesh.geometry = this.controls.fittings
    const offset = active ? COMPACT_U : -COMPACT_U
    for (const i of this.topVertices) this.deskUV.setX(i, this.deskUV.getX(i) + offset)
    this.deskUV.needsUpdate = true
    this.placeControls()
  }

  private placeControls() {
    const layout = this.controls.layout
    this.masterGrip.arm = layout.powerArm
    this.brakeGrip.arm = layout.brakeArm
    this.masterGrip.spindle = this.brakeGrip.spindle = layout.spindle
    this.mascon.position.set(-layout.x, DESK_TOP + .075, layout.z)
    this.brakeHandle.position.set(layout.x, DESK_TOP + .075, layout.z)
    this.turnControls()
  }

  private turnControls() {
    this.mascon.rotation.y = this.controls.layout.powerAngle(this.shownPower)
    this.brakeHandle.rotation.y = this.controls.layout.brakeAngle(this.shownBrake)
  }

  /**
   * The 0.2.1.2 manufacturing pass.
   *
   * The previous cab had the correct room and correct instruments but most of
   * them still read as artwork stuck to one grey slab. One fused dark-accent
   * mesh now supplies the things that make a desk feel assembled: rubber
   * gasket, steel wipers, gauge bezels, panel seams, screws and switch toggles.
   * Three small authored planes carry information that geometry cannot at
   * phone size: the switch labels, timetable and side-wall service plate.
   */
  private buildDetails() {
    const accents: THREE.BufferGeometry[] = []
    const crafted = !!(this.flags.cabFinish && this.flags.cabCraft)
    // Keep the entire desk in the same mesh. Finish only specified pieces
    // after merging, preserving the rubber, blades and non-metallic parts.
    const alloy = new Map<THREE.BufferGeometry, number>()
    const mark = (piece: THREE.BufferGeometry, gain: number) => {
      if (this.flags.cabFinish) alloy.set(piece, gain)
      return piece
    }
    const z = SCREEN_Z + 0.078
    const glassW = WINDSCREEN.outer * 2.06
    const trimW = this.flags.cabFinish ? glassW + 0.045 : glassW
    const glassH = this.flags.cabFinish ? SCREEN_TOP - SCREEN_BOTTOM + 0.024 - 0.045 : (SCREEN_TOP - SCREEN_BOTTOM) * 1.035

    // Panoramic rubber gasket. Still no centre pillar: the view contract wins.
    // The foot of the gasket is the top edge of the instruments' surround: held at legacy (Lena).
    accents.push(bakeKind(box(trimW, 0.045, 0.035, 0, SCREEN_BOTTOM - 0.012, z), BAKE_KIND.keep))
    // Its head is the dark step between the lit lip of the header and the
    // glass: held at legacy too, or the lip and the gasket fuse into one
    // bright band and the layering header → gasket → glass is lost.
    accents.push(bakeKind(box(trimW, 0.045, 0.035, 0, SCREEN_TOP + 0.012, z), BAKE_KIND.keep))
    for (const side of [-1, 1]) {
      accents.push(box(0.045, glassH, 0.035, side * glassW / 2, (SCREEN_TOP + SCREEN_BOTTOM) / 2, z))
    }

    // Two real parked wipers, built in pane space. The glass dressing already
    // carries the faint swept haze; these are the hardware that explains it.
    for (const side of [-1, 1]) {
      const pivotX = side * 1.25
      const elbowX = side * 0.58
      const tipX = side * 0.14
      const baseY = SCREEN_BOTTOM + 0.055
      const arm = barBetween(pivotX, baseY, elbowX, baseY + 0.08, 0.026, 0.024, z + 0.015)
      const link = barBetween(elbowX, baseY + 0.08, tipX, baseY + 0.14, 0.018, 0.021, z + 0.018)
      accents.push(crafted ? mark(arm, .24) : arm, crafted ? mark(link, .46) : link)
      accents.push(barBetween(side * 0.86, baseY + 0.075, side * 0.17, baseY + 0.165, 0.034, 0.018, z + 0.022))
    }

    // Raised frames around the flat instruments.
    const frame = (x: number, along: number, w: number, h: number) => {
      const top = this.gaugeMount(x, BINNACLE_FACE + 0.007, along + h / 2)
      const bottom = this.gaugeMount(x, BINNACLE_FACE + 0.007, along - h / 2)
      const left = this.gaugeMount(x - w / 2, BINNACLE_FACE + 0.007, along)
      const right = this.gaugeMount(x + w / 2, BINNACLE_FACE + 0.007, along)
      // Instrument frames hold their legacy value under the window bake.
      const keep = (g: THREE.BufferGeometry, gain: number) => accents.push(bakeKind(mark(g, gain), BAKE_KIND.keep))
      keep(tilted(w, 0.018, 0.018, -BINNACLE_TILT, top.pos.x, top.pos.y, top.pos.z), 0.9)
      keep(tilted(w, 0.018, 0.018, -BINNACLE_TILT, bottom.pos.x, bottom.pos.y, bottom.pos.z), 0.12)
      keep(tilted(0.018, h, 0.018, -BINNACLE_TILT, left.pos.x, left.pos.y, left.pos.z), 0.51)
      keep(tilted(0.018, h, 0.018, -BINNACLE_TILT, right.pos.x, right.pos.y, right.pos.z), 0.2)
    }
    if (this.flags.cabFinish) {
      // Build the frames as two assemblies. The shared sill and upright
      // used to put differently lit faces on exactly the same depth plane.
      const rail = (x: number, along: number, w: number, h: number, gain: number) => {
        const { pos, rotX } = this.gaugeMount(x, BINNACLE_FACE + 0.007, along)
        accents.push(bakeKind(mark(tilted(w, h, 0.018, rotX, x, pos.y, pos.z), gain), BAKE_KIND.keep))
      }
      const upright = (x: number, bottom: number, top: number, gain: number) =>
        rail(x, (bottom + top) / 2, 0.018, top - bottom + 0.018, gain)
      const crossbar = (left: number, right: number, y: number, gain: number) =>
        rail((left + right) / 2, y, right - left - 0.018, 0.018, gain)
      upright(-1.33, -0.232, 0.12, 0.58)
      upright(-0.71, -0.232, 0.12, 0.22)
      crossbar(-1.33, -0.71, 0.12, 0.98)
      crossbar(-1.33, -0.71, -0.076, 0.36)
      crossbar(-1.33, -0.71, -0.232, 0.12)
      const divider = 1.257
      upright(0.64, -0.075, 0.115, 0.58)
      upright(divider, -0.22, 0.115, 0.38)
      upright(1.605, -0.22, 0.07, 0.22)
      crossbar(0.64, divider, 0.115, 0.98)
      crossbar(0.64, divider, -0.075, 0.12)
      crossbar(divider, 1.605, 0.07, 0.84)
      crossbar(divider, 1.605, -0.22, 0.12)
    } else {
      frame(-1.02, 0.075, 0.60, 0.20)
      frame(-1.02, -0.145, 0.62, 0.18)
      frame(0.95, 0.02, 0.62, 0.19)
      frame(1.43, -0.075, 0.35, 0.29)
    }

    // Physical bezels around both dial textures.
    for (const [x, radius] of [[-0.36, speedRadius(this.flags)], [0.24, 0.125]] as const) {
      const mount = this.gaugeMount(x, BINNACLE_FACE + 0.007)
      const ring = new THREE.TorusGeometry(radius + 0.011, 0.012, 6, 28)
      ring.rotateX(mount.rotX)
      ring.translate(mount.pos.x, mount.pos.y, mount.pos.z)
      accents.push(bakeKind(mark(ring, 1.0), BAKE_KIND.keep))
    }

    // Binnacle seam and fasteners: enough to show separate service panels
    // without drawing a grid over the controls.
    {
      const seam = this.gaugeMount(this.flags.cabFinish ? -0.05 : 0, BINNACLE_FACE + 0.006, crafted ? -0.224 : this.flags.cabFinish ? -0.215 : -0.19)
      accents.push(bakeKind(tilted(this.flags.cabFinish ? 1.23 : DESK_HALF_W * 1.75, 0.012, 0.016, -BINNACLE_TILT, seam.pos.x, seam.pos.y, seam.pos.z), BAKE_KIND.keep))
      for (const x of [-1.53, -0.68, 0.58, 1.52]) {
        for (const along of [-0.18, 0.19]) {
          if (this.flags.cabFinish && x === 1.52 && along < 0) continue // paper covers this fastening
          const mount = this.gaugeMount(x, BINNACLE_FACE + 0.014, along)
          const screw = new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6)
          screw.rotateX(Math.PI / 2 - BINNACLE_TILT)
          screw.translate(mount.pos.x, mount.pos.y, mount.pos.z)
          accents.push(bakeKind(mark(screw, 0.8), BAKE_KIND.keep))
        }
      }
    }

    // Five physical toggles over their single labelled face, on the front
    // plane where the driver's normal view can actually see them.
    const switchY = this.flags.cabFinish ? -0.155 : -0.145
    for (let i = 0; i < 5; i++) {
      const mount = this.gaugeMount(-1.02 + (i - 2) * (this.flags.cabFinish ? 0.12 : 0.112), BINNACLE_FACE + 0.021, switchY)
      accents.push(bakeKind(mark(tilted(0.024, 0.052, 0.025, -BINNACLE_TILT, mount.pos.x, mount.pos.y, mount.pos.z), 1.2), BAKE_KIND.keep))
    }

    // A dark lip at the near edge makes the desk read as a moulded assembly
    // rather than one uninterrupted horizontal plane.
    const rim = box(DESK_HALF_W * 1.98, 0.035, 0.035, 0, DESK_TOP + 0.047, DESK_NEAR_Z - 0.015, crafted ? [6,1,1] : undefined)
    accents.push(rim)

    if (this.flags.cabDriver) {
      const mount = (y: number) => this.gaugeMount(KEY_BANK.x, BINNACLE_T / 2, (.5 - y / KEY_BANK.height) * BINNACLE_H).pos
      const firstPart = accents.length
      this.doorControl.append(accents, mount(KEY_BANK.door), BINNACLE_TILT)
      this.emergencyControl.append(accents, mount(KEY_BANK.emergency), BINNACLE_TILT)
      for (let i = firstPart; i < accents.length; i++) bakeKind(accents[i], BAKE_KIND.keep)
    }
    const accentGeo = this.bakeMerged('accents', accents, new THREE.Color(0x303531))
    if (this.flags.cabDriver) {
      this.doorControl.bind(accentGeo, crafted)
      this.emergencyControl.bind(accentGeo, crafted)
    }
    if (alloy.size) {
      const color = accentGeo.getAttribute('color')
      const normal = accentGeo.getAttribute('normal')
      let at = 0
      for (const piece of accents) {
        const end = at + piece.getAttribute('position').count
        const gain = alloy.get(piece)
        if (gain) {
          for (let i = at; i < end; i++) {
            // A broad glint along the top-left rolled edge and dark inner
            // chamfer. The driver's eye and the room move together.
            const incidence = Math.max(0, -0.42 * normal.getX(i) + 0.68 * normal.getY(i) + 0.6 * normal.getZ(i))
            const k = gain * (0.027 + 0.22 * incidence + 0.76 * incidence ** 10)
            color.setXYZ(i, k * 0.89, k, k * 1.03)
          }
        }
        if (crafted && piece === rim) {
          const pos = accentGeo.getAttribute('position')
          for (let i = at; i < end; i++) {
            const t = pos.getX(i)
            const wear = .69 * Math.exp(-((t + .65) ** 2) / .128) + .50 * Math.exp(-((t - .59) ** 2) / .096)
            const k = normal.getY(i) > .7 ? 1 : Math.max(0, normal.getZ(i)) * .37
            color.setXYZ(i, .018 + k * (.055 + .16 * wear), .023 + k * (.048 + .092 * wear), .02 + k * (.036 + .045 * wear))
          }
        }
        at = end
      }
    }
    const accentMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    const accentMesh = new THREE.Mesh(accentGeo, accentMat)
    this.group.add(accentMesh)
    this.roomMats.push(accentMat)
    this.disposables.push(accentGeo, accentMat)

    const addMappedPlane = (
      geometry: THREE.BufferGeometry,
      texture: THREE.CanvasTexture,
      position: THREE.Vector3,
      rotation: THREE.Euler,
    ) => {
      const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.copy(position)
      mesh.rotation.copy(rotation)
      this.group.add(mesh)
      this.roomMats.push(material)
      this.disposables.push(geometry, texture, material)
      return material
    }

    // Switch labels under the annunciators, in the normal driving view.
    const switches = this.gaugeMount(-1.02, BINNACLE_FACE + 0.004, switchY)
    addMappedPlane(
      new THREE.PlaneGeometry(0.60, this.flags.cabFinish ? 0.146 : 0.18),
      makeCabSwitchBankTexture(this.flags.cabFinish, crafted),
      switches.pos,
      new THREE.Euler(-BINNACLE_TILT, 0, 0),
    )

    // A real clipped 時刻表, raised onto the right service panel so it remains
    // legible without changing the driver's eye or tilting the camera down.
    const timetable = this.gaugeMount(1.43, BINNACLE_FACE + 0.004, -0.075)
    const sheet = new THREE.PlaneGeometry(0.33, 0.27)
    const paperTex = makeCabTimetableTexture(this.flags.cabFinish, crafted)
    if (crafted) {
      // Share the timetable's draw. Transform both pieces to cab space so
      // the keepsake stays on the opaque jamb during free look and sway.
      const { width, height } = paperTex.image as HTMLCanvasElement
      const uv = sheet.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * PAPER_WIDTH / width)
      sheet.rotateX(-BINNACLE_TILT).translate(timetable.pos.x, timetable.pos.y, timetable.pos.z)
      const { x, y, w, h } = CHARM
      const patch = new THREE.BufferGeometry()
      const outline = [[0, h], [w, h], [w, 19], [w - 17, 0], [17, 0], [0, 19]]
      patch.setAttribute('position', new THREE.Float32BufferAttribute(
        outline.flatMap(([u, v]) => [(u - w / 2) * .00122, (h / 2 - v) * .00122, 0]), 3))
      patch.setAttribute('uv', new THREE.Float32BufferAttribute(
        outline.flatMap(([u, v]) => [(x + u) / width, 1 - (y + v) / height]), 2))
      patch.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5])
      patch.computeVertexNormals()
      patch.rotateZ(-.055).translate(-INNER_HALF_W + .11, -.18, z + .024)
      this.timetableLight = addMappedPlane(merge([sheet, patch]), paperTex, new THREE.Vector3(), new THREE.Euler())
    } else addMappedPlane(sheet, paperTex, timetable.pos, new THREE.Euler(-BINNACLE_TILT, 0, 0))

    // Side-wall line-voltage/speaker/safety assemblies. Both share one merged
    // geometry and one texture, so looking either way reveals a working room
    // without paying a second draw.
    {
      const panels: THREE.BufferGeometry[] = []
      for (const side of [-1, 1]) {
        // A 1:2 plate matches the voltage dial's circular artwork. Lower
        // the meter clear of the route strip at a seated sideways glance.
        const panel = new THREE.PlaneGeometry(crafted ? 0.53 : 0.62, 1.06)
        panel.rotateY(-side * Math.PI / 2)
        panel.translate(side * (INNER_HALF_W - 0.062), crafted ? -0.20 : -0.02, fwd(0.42))
        panels.push(panel)
      }
      const geometry = merge(panels)
      const texture = makeCabEquipmentTexture(crafted)
      const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
      const mesh = new THREE.Mesh(geometry, material)
      this.group.add(mesh)
      this.roomMats.push(material)
      this.disposables.push(geometry, texture, material)
    }
  }

  /**
   * cabceil — the fabrication of the cab's upper third (design meeting 3,
   * D3-1, second commit; `?cabceil=legacy` leaves it out). The same class of
   * work as the 0.2.1.2 pass, and only what is on the list Haruto signed:
   *
   *   · FRP panel joints with their screws: the cornice where header meets
   *     roof, two across the roof at its own panel pitch and two along it;
   *   · the 室内灯 housing, OFF: a housing and an opaque diffuser, no colour
   *     of its own and no emission — it takes the room's light like the roof;
   *   · a LINEAR air outlet (ラインデリア / 冷房吹出口): four slats parallel to
   *     the car's axis — never a round diffuser or a 扇風機, which read as a bus;
   *   · the access cover with its four screws on the header, over the 遮光幕.
   *
   * No joint crosses the header. Vertical joints there were tried and read
   * well in 4:3, but on a 667×375 phone the HUD's top strip ends 52 px down
   * and every one of them ran straight through that edge — Aiko's condition
   * (3) is that no joint or slat comes within 6 px of it, and her remedy is
   * to cut the piece. The cover sits high on the header so its lower edge
   * clears the strip too.
   *
   * Nothing functional, no text, no colour that could read as a lamp or a
   * label, no RNG. Every position hangs off ROOF_FACE_Y, HEADER_FACE_Z,
   * SCREEN_TOP, SCREEN_Z, BULKHEAD_Z and INNER_HALF_W; the sizes are
   * CEIL_FAB's, chosen for 667×375 (every piece ≥ 2 px, slat pitch ≥ 6 px)
   * and checked there. Each piece stands its full thickness proud of its
   * panel — never closer than half of it, the rule the dials taught — and
   * nothing goes below SCREEN_TOP − 0.035.
   *
   * Merged into the lining (shell) mesh — one draw, no new material, the
   * lining's texture and tint, and so its hour under `?cabsky` — as BAKE_KIND
   * `follow` (`followOpen` for what hangs on the header's face, which takes
   * the header's own light): lit by the window bake where it hangs without
   * moving any lining vertex, and given an albedo that puts it within a few
   * percent of the panel it is fixed to — relief, not a high-contrast pattern
   * in the top of the frame (Yui).
   */
  private buildCeilingFabrication(): THREE.BufferGeometry[] {
    const out: THREE.BufferGeometry[] = []
    const piece = (name: string, g: THREE.BufferGeometry, albedo: number = CEIL_FAB.albedo.fabric, kind: number = BAKE_KIND.follow) => {
      g.userData.bakeKind = kind
      // A slight brushed edge on the access hatch, darker gasket beside
      // the cornice and a highlight on each existing fastener.
      g.userData.albedo = this.flags.cabFinish
        ? name === 'access cover' ? 2.95 : name === 'screw' ? 6.2 : name === 'joint' ? 0.45 : albedo
        : albedo
      out.push(g)
      this.ceilPieces.push(name)
    }
    const W = INNER_HALF_W
    const { joint, screw } = CEIL_FAB
    /** A square screw head, turned to face the driver, a little proud of what it holds. */
    const screwOnHeader = (x: number, y: number, proud: number) => {
      const g = new THREE.PlaneGeometry(screw, screw)
      g.translate(x, y, HEADER_FACE_Z + proud + screw / 4)
      piece('screw', g, CEIL_FAB.albedo.fabric, BAKE_KIND.followOpen)
    }
    const screwOnRoof = (x: number, z: number, proud: number) => {
      const g = new THREE.PlaneGeometry(screw, screw)
      g.rotateX(Math.PI / 2) // its face turned down, at the driver
      g.translate(x, ROOF_FACE_Y - proud - screw / 4, z)
      piece('screw', g)
    }

    // The cornice: header meets roof.
    const cornice = joint.depth * 2.5
    piece('joint', box(W * 2, cornice, cornice, 0, ROOF_FACE_Y - cornice / 2, HEADER_FACE_Z + cornice / 2))

    // The roof in eight bays from the glass to the bulkhead: two joints across
    // it at that pitch and two along it, outboard of the lamp and the outlet.
    const bay = (BULKHEAD_Z - SCREEN_Z) / 8
    for (let j = 1; j <= 2; j++) {
      const z = HEADER_FACE_Z + bay * j
      piece('joint', box(W * 2, joint.depth, joint.width, 0, ROOF_FACE_Y - joint.depth / 2, z))
      for (const side of [-1, 1]) screwOnRoof(side * W * 0.6, z, joint.depth)
    }
    {
      const z0 = HEADER_FACE_Z + cornice
      const z1 = BULKHEAD_Z - LINING_T / 2
      for (const side of [-1, 1]) {
        const x = side * W * 0.6
        // Cross members stand proud of the two longitudinal ribs.
        const depth = this.flags.cabFinish ? joint.depth - 0.002 : joint.depth
        piece('joint', box(joint.width, depth, z1 - z0, x, ROOF_FACE_Y - depth / 2, (z0 + z1) / 2), CEIL_FAB.albedo.alongRoof)
        screwOnRoof(x, HEADER_FACE_Z + bay * 1.5, depth)
      }
    }

    // In the first bay: the 室内灯 (off) on the driver's side, the air outlet on the other.
    const bayZ = HEADER_FACE_Z + bay / 2
    {
      const { w, d, h } = CEIL_FAB.lamp
      const x = -W * 0.4
      piece('lamp housing', box(w, h, d, x, ROOF_FACE_Y - h / 2, bayZ))
      // The opaque diffuser, set into the housing's face.
      piece('lamp diffuser', box(w * 0.86, h * 0.3, d * 0.7, x, ROOF_FACE_Y - h - (h * 0.3) / 2, bayZ), CEIL_FAB.albedo.diffuser)
    }
    {
      const { w, d, slats, slat, pitch } = CEIL_FAB.outlet
      const x = W * 0.4
      // The outlet's frame plate, flush-mounted.
      piece('outlet frame', box(w, joint.depth, d, x, ROOF_FACE_Y - joint.depth / 2, bayZ), CEIL_FAB.albedo.outlet)
      for (let i = 0; i < slats; i++) {
        const sx = x + (i - (slats - 1) / 2) * pitch
        piece('outlet slat', box(slat.w, slat.h, d * 0.92, sx, ROOF_FACE_Y - joint.depth - slat.h / 2, bayZ), CEIL_FAB.albedo.outlet)
      }
    }

    // The access cover, high on the header over the 遮光幕 (see above for why high).
    {
      const { w, h, t, at } = CEIL_FAB.cover
      const y = SCREEN_TOP + (ROOF_FACE_Y - SCREEN_TOP) * at
      // On the header's face: it takes the header's own light (followOpen).
      piece('access cover', box(w, h, t, 0, y, HEADER_FACE_Z + t / 2), CEIL_FAB.albedo.fabric, BAKE_KIND.followOpen)
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) screwOnHeader(sx * (w / 2 - 0.035), y + sy * (h / 2 - 0.03), t)
    }
    return out
  }

  /**
   * The pane itself, carrying its own dressing as a texture: the faint tint
   * (fading toward the edges — a constant-alpha quad drew a hard vertical
   * exposure line when the head turned), the top band, corner shading, old
   * wiper haze, and winter's frost. This all lived on the 2D screen overlay
   * first, clipped to the pane's projected bbox — and Rubén caught it on his
   * first lap: a screen-space rectangle can neither foreshorten nor keep up
   * with a head turn, so the dressing "accompanied" the look-around instead
   * of sitting on the glass. On the 3D pane it is nailed down by the
   * renderer itself. Repainted only when the frost takes a visible step, and
   * never in bursts (see glassRepaint.ts); a still cab costs nothing.
   */
  private buildGlass() {
    this.glassCanvas.width = 1024
    this.glassCanvas.height = 400
    this.paintGlassDressing(0, 0)
    this.glassTex = new THREE.CanvasTexture(this.glassCanvas)
    // LINEAR, and said so. This is the one colour canvas in the project that
    // is not tagged sRGB, and until now it was simply untagged, which three
    // reads the same way: the bytes are taken as linear light and encoded once
    // on the way out, so the tint painted as (159,196,255) reaches the screen
    // as (207,227,255) and the corner shade (4,8,14) as (34,50,66). That
    // lifted, slightly whiter glass is the one every panel since 0.2.0 looked
    // at and signed, so it is now a declared choice instead of an omission.
    //
    // Do NOT "fix" it to SRGBColorSpace in passing. That darkens the corners
    // and cools the frost — a re-grade of a certified cab — and pre-encoding
    // the palette to compensate does not bring the picture back: the layers
    // are composited by the canvas in byte space, so wherever two of them
    // overlap (band over corner shade, frost over corner shade) the mix comes
    // out 4–6 levels darker than this. Moving to sRGB means re-tuning the
    // alphas by eye and a cab review by day, by night and in a blizzard.
    this.glassTex.colorSpace = THREE.LinearSRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({ map: this.glassTex, transparent: true, depthWrite: false, toneMapped: false })
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(WINDSCREEN.outer * 2.1, (SCREEN_TOP - SCREEN_BOTTOM) * 1.06), mat)
    glass.position.set(0, (SCREEN_TOP + SCREEN_BOTTOM) / 2, SCREEN_Z + 0.05)
    // The repaint hangs off the draw itself. three calls this immediately
    // before the pane's own draw call and uploads a dirty texture within it,
    // so the canvas is only ever painted for a frame that will show it: the
    // outside views (cab hidden) paint nothing at all, and the first cab frame
    // after coming back — even a lone render while paused — is current.
    glass.onBeforeRender = () => this.repaintGlassIfDue()
    this.group.add(glass)
    this.disposables.push(this.glassTex, mat, glass.geometry)
  }

  /** Repaints the pane's texture when the gate says a step is both visible and due. */
  private repaintGlassIfDue() {
    if (!this.glassGate.due) return
    const key = this.glassGate.take()
    this.paintGlassDressing(glassKeyFrost(key), glassKeyNight(key))
    this.glassTex.needsUpdate = true
  }

  private paintGlassDressing(frost: number, night: number) {
    const ctx = this.glassCanvas.getContext('2d')!
    const w = this.glassCanvas.width
    const h = this.glassCanvas.height
    ctx.clearRect(0, 0, w, h)
    // The base tint, fading toward the sides like the old alphaMap did.
    const base = ctx.createLinearGradient(0, 0, w, 0)
    base.addColorStop(0, 'rgba(159,196,255,0)')
    base.addColorStop(0.26, 'rgba(159,196,255,0.05)')
    base.addColorStop(0.74, 'rgba(159,196,255,0.05)')
    base.addColorStop(1, 'rgba(159,196,255,0)')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    // A breath of sky along the top edge, the way laminated glass bands.
    const band = ctx.createLinearGradient(0, 0, 0, h * 0.22)
    band.addColorStop(0, 'rgba(122,160,186,0.10)')
    band.addColorStop(1, 'rgba(122,160,186,0)')
    ctx.fillStyle = band
    ctx.fillRect(0, 0, w, h * 0.22)
    // Corner shading pulls the eye to the middle of the pane.
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.62)
    vig.addColorStop(0, 'rgba(4,8,14,0)')
    vig.addColorStop(1, 'rgba(4,8,14,0.11)')
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, w, h)
    // Old wiper haze: two faint arcs of slightly lighter glass.
    ctx.strokeStyle = 'rgba(205,224,240,0.028)'
    for (let i = 0; i < 2; i++) {
      ctx.lineWidth = h * (0.06 - i * 0.018)
      ctx.beginPath()
      ctx.arc(w * (0.34 + i * 0.36), h * 1.72, h * (0.92 + i * 0.1), Math.PI * 1.22, Math.PI * 1.78)
      ctx.stroke()
    }
    if (frost > 0.01) {
      // Blue-leaning, brighter after dark (Lena and Haruto's tuning survives
      // the move — same colours, now in pane space where they belong).
      const nightLift = 1 + 0.45 * night
      const edge = (gx0: number, gy0: number, gx1: number, gy1: number, a: number) => {
        const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1)
        g.addColorStop(0, `rgba(203,225,243,${Math.min(1, a * frost * nightLift)})`)
        g.addColorStop(1, 'rgba(203,225,243,0)')
        return g
      }
      ctx.fillStyle = edge(0, h, 0, h * 0.8, 0.23)
      ctx.fillRect(0, h * 0.8, w, h * 0.2)
      ctx.fillStyle = edge(0, 0, 0, h * 0.12, 0.16)
      ctx.fillRect(0, 0, w, h * 0.12)
      ctx.fillStyle = edge(0, 0, w * 0.07, 0, 0.19)
      ctx.fillRect(0, 0, w * 0.07, h)
      ctx.fillStyle = edge(w, 0, w * 0.93, 0, 0.19)
      ctx.fillRect(w * 0.93, 0, w * 0.07, h)
      // Frost crystals creep in from the corners — fixed seed, artwork.
      const rnd = frostRng(0xc0ffee)
      const count = Math.floor(170 * frost)
      ctx.fillStyle = 'rgba(222,238,252,0.55)'
      for (let i = 0; i < count; i++) {
        const cornerX = rnd() < 0.5 ? 0 : w
        const cornerY = rnd() < 0.62 ? h : 0
        const reach = rnd() * rnd()
        const px = cornerX + (cornerX === 0 ? 1 : -1) * reach * w * 0.3 + (rnd() - 0.5) * w * 0.05
        const py = cornerY + (cornerY === 0 ? 1 : -1) * rnd() * rnd() * h * 0.34 + (rnd() - 0.5) * h * 0.04
        const r = 0.9 + rnd() * 2.6
        ctx.globalAlpha = Math.min(1, (0.1 + 0.34 * (1 - reach)) * frost * nightLift)
        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
  }

  // ── Per-frame ─────────────────────────────────────────────────────────────

  set visible(v: boolean) {
    this.group.visible = v
  }

  get visible() {
    return this.group.visible
  }

  /** Project only on a tap, following the actual lens, cab roll and free look. */
  buttonAt(camera: THREE.Camera, canvas: DOMRect, x: number, y: number): 'door' | 'emergency' | null {
    if (!this.flags.cabDriver || !this.visible) return null
    // Only the visible EB key should brake. Don't extend it toward the
    // door key, whose generous touch target is useful while boarding.
    if (this.hitsButton(this.emergencyControl, camera, canvas, x, y, 0)) return 'emergency'
    if (this.hitsButton(this.doorControl, camera, canvas, x, y, 22)) return 'door'
    return null
  }

  private hitsButton(button: CabPushButton, camera: THREE.Camera, canvas: DOMRect, x: number, y: number, minRadius: number): boolean {
    const p = SCRATCH.copy(button.contact).applyMatrix4(this.group.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    if (p.z >= 0) return false
    const radius = Math.max(minRadius, button.radius * canvas.height * camera.projectionMatrix.elements[5] / (-2 * p.z))
    p.applyMatrix4(camera.projectionMatrix)
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) return false
    const dx = x - canvas.left - (1 + p.x) * canvas.width / 2
    const dy = y - canvas.top - (1 - p.y) * canvas.height / 2
    return dx * dx + dy * dy <= radius * radius
  }

  /**
   * Optics need the visible polygon. Capture probes asking for the full
   * structural bounds keep their original four-corner reference frame.
   */
  windscreenNdc(camera: THREE.Camera, out: { x0: number; y0: number; x1: number; y1: number } | import('./windscreenClip.ts').WindscreenClip) {
    if ('project' in out) {
      out.project(camera, this.group.matrixWorld, CAB_ROOM, VISIBLE_WINDSCREEN)
      return
    }
    out.x0 = Infinity
    out.y0 = Infinity
    out.x1 = -Infinity
    out.y1 = -Infinity
    for (const c of this.screenCorners) {
      SCRATCH.copy(c).applyMatrix4(this.group.matrixWorld).project(camera)
      if (SCRATCH.x < out.x0) out.x0 = SCRATCH.x
      if (SCRATCH.x > out.x1) out.x1 = SCRATCH.x
      if (SCRATCH.y < out.y0) out.y0 = SCRATCH.y
      if (SCRATCH.y > out.y1) out.y1 = SCRATCH.y
    }
  }

  /** Places the rig at the driver's eye with the train's heading. */
  place(position: THREE.Vector3, quaternion: THREE.Quaternion) {
    this.group.position.copy(position)
    this.group.quaternion.copy(quaternion)
  }

  /** Context loss detaches the old GPU binding. Keep the roll's canvas
   * and its map so three can upload the same destination on the next draw. */
  releaseDestinationGpuResources() {
    this.destinationMat.map?.dispose()
  }

  setDestination(text: string, onTexture?: (tex: THREE.Texture | null) => void) {
    const previous = this.destinationMat.map
    onTexture?.(previous)
    previous?.dispose()
    // No `needsUpdate` on the material: it has had a map since it was built,
    // so swapping one texture for another changes no shader. Flagging it
    // anyway made three re-key this unlit material at every station under
    // whatever lights were current, and link a duplicate program for each
    // new light signature — one hitch at the first stop of the day, another
    // under the first overcast, another at night.
    // 次は / NEXT on the panel itself (signage.ts): the same one texture,
    // repainted here and only here, when the destination changes.
    this.destinationMat.map = makeDestinationTexture(text, GFX.cabNextLabel, this.flags.cabFinish, this.flags.cabPatina, this.flags.cabCraft)
    return this.destinationMat.map
  }

  /**
   * Everything that moves. Nothing here allocates and nothing here redraws a
   * texture — it is four rotations, two opacities and a light level.
   */
  update(dt: number, s: CabInstrumentState) {
    // Needles have mass. A speedometer that tracks the simulation exactly looks
    // like a number, not an instrument; this lag is the difference.
    const k = 1 - Math.exp(-dt * 6)
    this.shownSpeed += (s.speedKmh - this.shownSpeed) * k

    const power = Math.max(0, s.notch) / MAX_NOTCH
    const brake = Math.max(0, -s.notch) / -MIN_NOTCH
    // ブレーキシリンダ pressure RISES as the brake is applied. It is the
    // consequence of the handle, which is what a driver actually watches — and
    // it is BC, not brake-pipe: a falling needle would be an automatic air
    // brake, a generation older than the electrically-commanded brake whose
    // seven service steps this game's B1…B7 already are.
    // A train parked at a platform holds its brake — a BC needle at zero on
    // a standing train would roll on any grade (Haruto, round 3). The hold
    // shows whenever the train is stopped with the doors working, whatever
    // the handle says.
    const parked = s.speedKmh < 0.3 && s.doorsOpenAmount > 0.02
    const targetBc = Math.max(brake * 0.46, parked ? 0.3 : 0)
    const beforeBc = this.shownBc
    this.shownBc += (targetBc - this.shownBc) * (1 - Math.exp(-dt * 4))
    // The air you hear is the pressure the needle reads — one number, so the
    // hiss and the instrument can never disagree.
    this.onBrakeAir?.(this.shownBc - beforeBc)

    this.speedNeedle.children[0].rotation.z = -gaugeAngle(this.shownSpeed / 120)
    this.bcNeedle.children[0].rotation.z = -gaugeAngle(this.shownBc)
    // 元空気溜 breathes with the compressor instead of being a painted-on
    // constant: it bleeds down under use and the pump tops it back up.
    this.compressorPhase = (this.compressorPhase + dt * 0.08) % 1
    const mr = 0.83 + Math.sin(this.compressorPhase * Math.PI * 2) * 0.055 - this.shownBc * 0.06
    this.mrNeedle.children[0].rotation.z = -gaugeAngle(mr)

    // Each handle sweeps OUTWARD, away from the centre of the desk, and parks
    // at its detent when the other is doing the work — a two-handle desk is
    // never driven with both at once.
    //
    // Outward is not arbitrary. Swinging inward, the master controller's knob
    // travelled to x = −0.36 at P5, which is the exact centre of the
    // speedometer: at full power the handle sat on top of the instrument you
    // most need to read. The brake did the same to the pressure gauge at EB.
    const kh = 1 - Math.exp(-dt * 16)
    this.shownPower += (power - this.shownPower) * kh
    this.shownBrake += (brake - this.shownBrake) * kh
    this.turnControls()

    // 戸締灯 is a DOORS-SECURED lamp, not a doors-open one: it is lit while
    // every door is shut and locked, and going dark is the thing that tells the
    // driver they cannot take power. Getting this backwards would have been a
    // small light telling a large lie.
    this.doorLamp.opacity = s.doorsOpenAmount > 0.02 ? 0.02 : this.flags.cabFinish ? 0.32 : 0.5
    this.atsLamp.opacity = this.flags.cabFinish ? 0.24 : 0.34
    this.ebLamp.opacity = s.notch === MIN_NOTCH ? 0.62 : 0.02

    // Instrument backlighting: a faint warm lift after dark, applied as COLOUR
    // on an opaque face rather than as transparency. Winter adds its own
    // notch — dials burn a little brighter when the world outside is cold.
    const lift = 1 + Math.max(s.nightFactor, s.tunnelFactor) * 0.18 + s.coldOutside * 0.1
    for (const m of this.gaugeGlow) m.color.setScalar(Math.min(1.3, lift))

    // ONE term for the whole room, and it goes the right way round: full value
    // in daylight, dimmed underground and at night, never inverted. The lamp is
    // now only the warm pool on top of it, and it follows max(night, tunnel)
    // rather than their sum — adding them made a night-time tunnel brightest of
    // all, which is nonsense twice over.
    // The pane's dressing follows winter and dusk. This only tells the gate
    // what the pane SHOULD show; the repaint itself waits for the pane's own
    // draw (buildGlass), so nothing is painted for a frame that will not show
    // it and a steady cab never touches the texture.
    this.glassGate.advance(dt, s.frost, s.nightFactor)

    // ONE term for the whole room (cabRoomMultiplier): dimming and winter's
    // warmth; and, under `?cabsky=on`, the hour's colour on the lining —
    // the same luma, so the room still dims and warms as one.
    const dark = Math.max(s.tunnelFactor, s.nightFactor)
    this.readingLamp.value = .045 + .955 * dark
    this.lampDip.value = s.lampDip ?? 0
    cabRoomMultiplier(s, false, ROOM)
    for (const m of this.roomMats) m.color.setRGB(ROOM.r, ROOM.g, ROOM.b)
    this.timetableLight?.color.setRGB(ROOM.r + .36 * dark, ROOM.g + .18 * dark, ROOM.b + .065 * dark)
    if (this.flags.cabSky) {
      cabRoomMultiplier(s, true, LINING)
      for (const m of this.skyMats) m.color.setRGB(LINING.r, LINING.g, LINING.b)
    }
  }

  /** Two points on the same tilted gauge face as the speed needle.
   * Used to check that the pointing glove stays clear of the needle. */
  speedReference(kmh: number) {
    const r = speedRadius(this.flags) + .019
    const angle = gaugeAngle(kmh / 120)
    return {
      centre: this.gaugeMount(-.36, BINNACLE_FACE + .008).pos,
      rim: this.gaugeMount(-.36 + r * Math.cos(angle), BINNACLE_FACE + .008, -r * Math.sin(angle)).pos,
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose()
    this.destinationMat.map?.dispose()
  }
}

/**
 * The mandatory instruments as the lens sees them (D4-1, the wide cab view):
 * each one's bounding box in TANGENTS from the eye, like CAB_FRAMING.
 *
 * Measured on the desk's own mount — `gaugeMount`, the one surface every dial,
 * lamp and screen is fixed to — at the positions and sizes the builders above
 * use (buildGauges, the bezels in buildFabrication, buildScreens). Nothing is
 * read off a screenshot: move a dial and this moves with it, and
 * test/framing.test.ts checks these boxes against the meshes the cab really
 * builds. framing.ts derives the wide lens from them; it never holds a field
 * of view of its own.
 *
 *   · 速度計 and BC/MR: the whole bezel (dial + 0.011 gap + the 0.012 torus);
 *   · 戸締 / ATS / 非常: the printed strip, legends included (0.54 × 0.18);
 *   · 次は / NEXT: the screen (0.56 × 0.14).
 */
export const CAB_INSTRUMENT_EXTENT: CabInstrumentExtent = provideCabInstruments(
  ((): CabInstrumentExtent => {
    const mount = (CabInterior.prototype as unknown as { gaugeMount: (x: number, off?: number, along?: number) => { pos: THREE.Vector3 } }).gaugeMount
    const box = (points: THREE.Vector3[]) => {
      const tx = points.map((p) => p.x / -p.z)
      const ty = points.map((p) => p.y / -p.z)
      return Object.freeze({ x0: Math.min(...tx), x1: Math.max(...tx), y0: Math.min(...ty), y1: Math.max(...ty) })
    }
    const dial = (x: number, radius: number) => {
      const r = radius + 0.011 + 0.012
      const pts: THREE.Vector3[] = []
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2
        pts.push(mount(x + Math.cos(a) * r, BINNACLE_FACE + 0.007, Math.sin(a) * r).pos)
      }
      return box(pts)
    }
    const panel = (x: number, w: number, h: number, along: number) =>
      box([-1, 1].flatMap((sx) => [-1, 1].map((sy) => mount(x + (sx * w) / 2, BINNACLE_FACE, along + (sy * h) / 2).pos)))
    return Object.freeze({
      speedometer: dial(-0.36, speedRadius(GFX)),
      pressure: dial(0.24, 0.125),
      annunciators: panel(-1.02, 0.54, 0.18, 0.02),
      next: panel(0.95, 0.56, 0.14, 0.02),
    })
  })(),
)
