import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Track } from './Track'
import type { RidePose } from './trainRide'
// Explicit `.ts`: test/trainRoof.test.ts loads this module under node's own
// runner, which will not guess an extension.
import { makeScuffedPanelTexture } from './signage.ts'
import { GFX } from './gfxFlags.ts'
import { tagGroup } from './worldHash.ts'
import { CAB_FIT } from './cabDimensions.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { DOOR_LIGHT, piercedSheet, SASH, sashReflection } from './saloon.ts'
import { OccupiedWindows } from './occupiedWindows.ts'
import { ENAMEL, PLUM, HEAD, TAIL, finishEnamel, finishRoof, lightCab, lightSaloon, showaAtlas, showaFace, showaLeaf, showaSaloon, showaWaist } from './showaExterior.ts'

type RunningLine = Pick<Track, 'pointAt' | 'tangentAt' | 'getLength'>

// ————————————————————————————————————————————————————————————————
// The train itself, seen from outside. Until now the player drove a camera:
// there was no vehicle in the world at all, which is why the doors could be
// "implied" and the passengers boarded thin air.
//
// The Shōwa set carries high round headlights and a mechanical blind over
// the panoramic cab, small red tail lamps at the waist, and a cream belt
// wrapping the end. ?showa=off in dev restores the earlier green body with
// low lights. Both share the door pockets and the cab's structural dimensions.
//
// Draw-call budget is the constraint that shapes everything here: the three
// cars share one geometry (instanced), both cab noses share another, and all
// 24 door leaves are one instanced mesh whose matrices are rewritten as the
// doors slide. Nine draw calls for the whole train (shells, band, glazing,
// noses, nose glass, bogies, leaves, leaf panes, lamps) — ten with the
// pantograph (D3-3), eleven with the JL glazing. One more during boarding
// for all six footboards. None in the default cab camera.
// ————————————————————————————————————————————————————————————————

export const CAR_COUNT = 3
export const CAR_LEN = 18.4
const CAR_GAP = 0.6
export const CAR_PITCH = CAR_LEN + CAR_GAP
/** Half-width of the body shell. */
export const HALF_W = 2.15
/** Floor sits level with the platform slab (City's PLATFORM_TOP). */
export const FLOOR_Y = 1.2
export const ROOF_Y = 4.35
const ROOF_CAP_Y = 4.62
export const WALL_T = 0.16
/** Clear width of one doorway; each of its two leaves is half that. */
const DOOR_W = 1.55
/** The tread overlaps both floors, even where the car curves away from the slab. */
export const TREAD_INSET = .17
export const TREAD_OVERLAP = .10
const LEAF_W = DOOR_W / 2
const DOOR_TOP = 3.62
/** Doorway centres within a car. */
const CAR_DOOR_ZS = [-4.6, 4.6]
/** Where a SHUT leaf's mid-plane sits: a hair proud of the wall's own (HALF_W). */
const LEAF_X = HALF_W + 0.01
/** Leaf thickness. */
const LEAF_T = 0.1
/**
 * The white waist band: its section, its height, and the plane it rides in —
 * just off the body side, and therefore just off a shut door leaf too.
 */
const BAND_T = 0.06
const BAND_H = 0.26
const BAND_Y = FLOOR_Y + 0.58
const BAND_X = HALF_W + WALL_T / 2 + 0.03
const BAND_HALF_LEN = (CAR_LEN - 0.1) / 2
/** From a leaf's mid-plane out to the band's: what keeps a leaf's strip of band in the band's plane while the door is shut. */
const LEAF_BAND_OUT = BAND_X - LEAF_X
/**
 * A leaf's strip of band is this much longer than the leaf, so that shut it
 * LAPS its neighbours instead of merely touching them. Instance matrices are
 * 32-bit floats holding world coordinates in the thousands: two pieces that
 * meet exactly on paper land up to a quarter of a millimetre apart, and a
 * hairline of door green through a white band is a seam that sparkles as the
 * train moves. Lapped, the only thing behind a joint is more band.
 */
const LEAF_BAND_LEN = LEAF_W + 0.004
/** Nose length ahead of the leading car's body. */
export const NOSE_LEN = 1.5

/**
 * The windscreen, as ONE set of numbers.
 *
 * These used to be literals inside `buildNoseGlass`, which was fine while the
 * only thing that knew about the windscreen was the thing that drew it from
 * outside. The cab interior has to agree with it pane for pane — that
 * agreement is the whole point of sitting inside this train rather than a
 * generic box — so the numbers live here and both sides read them.
 *
 * One panoramic pane. It was two panes with a centre pillar — the classic
 * JNR commuter face — but a real driver sits OFFSET from a pillar like that,
 * and this cab pins the eye to the axis (off-centre made the track read as
 * crooked), which planted the pillar exactly on the vanishing point. It was
 * slimmed from 0.56 to 0.16 and it still owned the horizon, so it is gone:
 * the view won over the prototype (Rubén, 2026-07-30).
 */
export const WINDSCREEN = {
  /** Pane centre height above the rail head. */
  centreY: 3.12,
  /**
   * The glass must end at |x| ≤ 1.76: the nose is a rounded box of shoulder
   * radius 0.34, and an earlier widening pushed the edge to 2.11 — 0.14 PAST
   * the shoulder — and the windscreen flew off the side of the train. This
   * span is the two old panes' outer edges, so the jambs did not move.
   */
  paneW: HALF_W * 1.634,
  paneH: 1.35,
  /** Glass plane, measured from the nose's mounting face. */
  z: NOSE_LEN + 0.01,
  get outer() {
    return this.paneW / 2
  },
  get top() {
    return this.centreY + this.paneH / 2
  },
  get bottom() {
    return this.centreY - this.paneH / 2
  },
} as const

/** Destination board over the windscreen, on the outside of the nose. */
export const NOSE_BOARD = { y: 4.02, w: HALF_W * 1.05, h: 0.42 } as const

// The same plane for both glass lenses and the shared beam.
const LENS_PLANE_Z = WINDSCREEN.z + 0.2
const LOW_LENS_Y = FLOOR_Y + 0.05

/**
 * How far back into the leading car the cab reaches. Saloon glazing has to
 * stop here — behind this line is passenger space, ahead of it is the driver.
 */
export const CAB_LEN_IN_CAR = 2.3

/**
 * 運転士側窓 — the cab's sliding side window, the one a Japanese driver leans
 * out of to watch the platform.
 *
 * Shared for the same reason `WINDSCREEN` is. The interior cuts this opening in
 * its side wall and the nose carries the matching glass, so the window a driver
 * looks through is the window you can see from the platform. Z is measured
 * forward from the nose's mounting face, which is where `buildNose` works.
 */
export const CAB_SIDE_WINDOW = { z0: 0.04, z1: 1.3, y0: 2.565, y1: 3.655 } as const

/** Car centres along the consist, front car first (+Z is the direction of travel). */
export const CAR_OFFSETS = Array.from({ length: CAR_COUNT }, (_, i) => ((CAR_COUNT - 1) / 2 - i) * CAR_PITCH)

/**
 * Every doorway's position along the consist, in local Z, sorted back to
 * front. The platform passengers queue at these — they are the real doors
 * now, not an assumption about where doors might be.
 */
export const DOOR_ZS: number[] = CAR_OFFSETS.flatMap((c) => CAR_DOOR_ZS.map((d) => c + d)).sort((a, b) => a - b)

export const CONSIST_LEN = CAR_COUNT * CAR_LEN + (CAR_COUNT - 1) * CAR_GAP

/**
 * The driver's eye, inside the leading cab just behind the windscreen — which
 * is where Rubén wants it and where it belongs now that there is a train to be
 * inside of. The consequence is deliberate: with the consist centred on the
 * platform (what lines the doorways up with the queues), a perfect stop leaves
 * the cab at the platform's LEADING end, alongside the attendant standing at
 * the stopping mark. That attendant is now the visual reference you stop by,
 * exactly as on the real thing.
 */
export const CAB_OFFSET = CONSIST_LEN / 2 - CAB_FIT.eyeBehindNose

/** Uguisu green — the loop's own colour, matching the HUD's line diagram. */
const BODY_COLOR = 0x8fc31f
const BAND_COLOR = 0xf2f4ef
const SKIRT_COLOR = 0x2b2f36
/**
 * D3-3: the roof's neutral grey (ねずみ色), darker than the white band and
 * lighter than today's under-gear. Shared with the bogies — see skirtMat.
 */
const ROOF_COLOR = 0x5c6066
/**
 * D3-3: the pantograph — dark grey steel, a fine silhouette against the sky
 * (Yui), never a light surface competing with the wire. A lighter 0x4a4e55
 * was tried for kiyomizu-exterior-dusk, where the arm crosses dark roofs: it
 * lost more than it gained — there the arm also crosses a lit wall, and in
 * enoshima and both tunnel portals it stands against sky and pale ground,
 * where darker is what reads. At 1.9 m tall from 300 m, dusk is its limit.
 */
const PANTOGRAPH_COLOR = 0x3a3d42

/**
 * D3-3 · whether the pantograph goes in at all (the roof sheet and the air
 * conditioning do not depend on it). It is the one part of the roof kit that
 * costs a draw (+1, only with the train in frame), and the acta says that if
 * that draw breaks a pose's cap — fukuoka-platform-2200 at night has none to
 * spare once round 2 is in — the pantograph does NOT go in; the cap is not
 * raised. It cannot be "folded into the bogie mesh" instead: that geometry is
 * instanced six times, so it would draw six pantographs. This switch is that
 * "does not go in": false here (or `pantograph: false` to the constructor)
 * keeps the grey roof and the AC at +0 draws and drops the pantograph.
 *
 * INTEGRATION GATE: `__table()` is re-measured at fukuoka-platform-2200 AFTER
 * D2-2, D2-3 and D2-5 are merged, with `?trainroof=off` and without. If the
 * difference breaks the night cap, this goes to false in the merge commit.
 */
export const PANTOGRAPH_ENTERS = true

/**
 * The curved roof slab of `buildCarShell`, as numbers the roof kit can read.
 * The values are the ones the shell has always used (4.2 × 0.5 × 18.34,
 * corner radius 0.22): the slab itself does not change, and it stays in the
 * shell — the only part of the car that casts a shadow — so the shadow pass
 * is untouched by D3-3.
 */
export const ROOF_SLAB = { halfW: HALF_W - 0.05, h: 0.5, halfLen: (CAR_LEN - 0.06) / 2, radius: 0.22 } as const

/** Bogie centres in a car's own frame, either side of the middle. */
export const BOGIE_Z = CAR_LEN / 2 - 3.1
/** Wheelsets either side of a bogie centre, shared with the rail-joint clock. */
export const AXLE_Z = 0.95

/**
 * Height of the contact wire above the rail head. Game builds the catenary
 * at exactly this height (it used to be a literal 6.6 there), so the wire and
 * the pantograph that reaches up to it read ONE number. Moving it moves the
 * catenary, which is vetoed: test/trainRoof.test.ts pins it at 6.6.
 */
export const CONTACT_WIRE_Y = 6.6

/**
 * D3-3 · the roof as the railway builds it (`?trainroof=off` takes it all away).
 *
 * Until now the train seen from outside was a box with a roof in body green,
 * bare, under a contact wire it never touched — an electric train with no way
 * to take current. Three things go on top, and none of them costs a program,
 * a texture or a shadow caster:
 *
 * - A GREY ROOF SHEET. Not a recolour of the green slab: that is the shell,
 *   drawn with `bodyMat`, and giving it vertex colours would compile a new
 *   program. The sheet is a thin arched skin `skin` proud of the slab, from
 *   the top of the side walls (ROOF_Y) over the crown, and it is merged into
 *   the BOGIE geometry as HALF a roof per bogie instance. The bogie instances
 *   are already this.carMatrices[i] × a translation — rigid in the car's frame —
 *   so the two halves of a car cannot open a seam in a curve. The rear bogie
 *   of each car turns 180° (a bogie is symmetric, so nothing else changes)
 *   so that ONE half-roof geometry covers both halves. The noses keep their
 *   own green roof, as on the real cab end. The bogie material takes the
 *   roof's grey (ROOF_COLOR) — one material, one colour — so the bogies go
 *   from near-black to the same railway grey; with the fuse off they are
 *   exactly as before.
 * - AIR CONDITIONING: low, flat units with a lid (分散式), two per half-roof,
 *   at most `maxRise` above the roof. They sit INBOARD of the bogies, never on
 *   one: the pantograph stands on a bogie of the middle car, and a unit must
 *   not share its bogie (Haruto's condition) — with one geometry for all six
 *   instances, the units move towards the middle on every car alike: their
 *   centres are ±1.6 m and ±3.9 m from the middle of the car, the bogies at
 *   ±6.1 m. The acta's sketch said "over the bogies"; Haruto's (c) allows
 *   "moved towards the centre of the car", and a per-car exception would
 *   need a second geometry or a second draw. His sign-off is on the sheet.
 *   The roof sheet, the units and the bogies RECEIVE shadow (a uniform, not
 *   a program): the slab under the sheet used to, so canopies, towers and
 *   trench walls still shade the roof. Nothing new casts.
 * - A diamond pantograph (菱形, PS16-style) on the middle car, the M of a
 *   Tc-M-Tc set, over its rear bogie. ?showa=off keeps the single arm.
 *   Its own InstancedMesh of one, culled on its own bounding sphere: +1 draw
 *   only when the pantograph itself is in frame, none from the cab, none from
 *   a platform or CCTV camera with the train elsewhere. If that +1 breaks a
 *   pose's cap, it does not go in: see PANTOGRAPH_ENTERS. It is raised until its head meets the wire: every frame the
 *   head is put `contactGap` under the wire's centre, read from the wire mesh
 *   Game actually built (sag, rigid tunnel conductor and all), so it neither
 *   cuts through the wire nor hovers under it.
 *
 * Every number below is metres in the car's own frame, measured from the rail
 * head like FLOOR_Y and ROOF_Y.
 */
export const TRAIN_ROOF = {
  /** How far the grey sheet stands proud of the green slab — enough for the depth buffer at 300 m. */
  skin: 0.03,
  /** Where the sheet starts at each side: just above the side walls' top. */
  eaveY: ROOF_Y + 0.005,
  /** Arc facets per rounded shoulder. 3 keeps every chord outside the slab's own 0.22 radius. */
  shoulderSegments: 3,
  /** Air-conditioning units: footprint, body height, lid. */
  ac: {
    w: 1.3,
    len: 1.5,
    h: 0.22,
    lid: 0.06,
    lidOver: 0.06,
    /** Centres, as distances from the middle of the car (so all inboard of the bogies). */
    fromCentre: [1.6, 3.9],
    /** Haruto: 分散式 units are low — never more than this over the roof. */
    maxRise: 0.35,
  },
} as const

/** Top of the grey roof sheet: where the AC units and the pantograph stand. */
export const ROOF_TOP_Y = ROOF_CAP_Y + TRAIN_ROOF.skin

/**
 * The pantograph, in its own frame: origin on the roof sheet over the bogie
 * centre, +Y up, +Z towards the rear knee (see `facing`).
 * `headTop` is the nominal height of the contact strips above the roof; at
 * run time the whole thing is stretched vertically (a few per cent) to meet
 * the wire where it actually is.
 */
export const PANTOGRAPH = {
  /** The middle car: the motor car of a Tc-M-Tc set. */
  car: Math.floor(CAR_COUNT / 2),
  /**
   * Car-local Z of its base: over the REAR bogie, not mid-car, turned so the
   * knee points to the rear end of the car. (Front or rear is the railway's
   * coin toss; at the rear it stands clear of the mast that hid it in front
   * of the front bogie in enoshima-exterior-day.)
   */
  z: -BOGIE_Z,
  /** Orientation of the original single-arm knee, still used by ?showa=off. */
  facing: -1,
  /** Lower arm hinge on the base frame, and the knee (Y, Z). */
  hinge: [0.3, -0.5],
  knee: [1.0, 1.05],
  /** The contact strips (舟体): their half-length is the useful width of the head. */
  stripHalfW: 0.55,
  stripGap: 0.12,
  strip: 0.08,
  /** The horns at each end of the head, reaching out and down. */
  hornReach: 0.32,
  hornDrop: 0.22,
  /** Arm sections: thick enough to stay ≥ 2 px at 667×375 (quality=low, DPR 1.5) from the outside camera (Lena). */
  lowerArm: [0.16, 0.12],
  upperArm: [0.12, 0.11],
  /** Between the strips' top and the underside of the wire: a hair, so they touch without z-fighting. */
  contactClear: 0.005,
  /** The head's top, nominal: touching a wire at full height over level rails. Stretched at run time. */
  get headTop() {
    return CONTACT_WIRE_Y - CONTACT_WIRE_RADIUS - this.contactClear - ROOF_TOP_Y
  },
} as const

/**
 * The contact wire's radius: Game builds the wire as a TubeGeometry of this
 * radius (a literal there — the acta allows one line of Game.ts, and that one
 * is the height). Used for the nominal head height and when no wire mesh can
 * be found; at run time `ContactWire.find` reads the real tube's radius, and
 * test/trainRoof.test.ts fails if Game's literal and this ever disagree.
 */
export const CONTACT_WIRE_RADIUS = 0.035

/**
 * Merge that survives mixed inputs. RoundedBoxGeometry comes back NON-indexed
 * while BoxGeometry is indexed, and mergeGeometries silently returns null when
 * the two are mixed — which showed up as a car with no geometry at all and a
 * null-deref inside the renderer. Normalise first, then merge.
 */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list = parts.some((p) => !p.index) ? parts.map((p) => (p.index ? p.toNonIndexed() : p)) : parts
  const merged = mergeGeometries(list, false)
  if (!merged) throw new Error('TrainConsist: incompatible geometries in merge')
  return merged
}

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g
}

/** Fluted alloy, a dark joint and a narrow ochre edge. Unit reach along
 * +X, scaled to the individual opening. All colours share one material. */
function buildFootboards() {
  const width = DOOR_W - .08
  const parts: THREE.BufferGeometry[] = []
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const colour = new THREE.Color(hex)
    const rgb = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    for (let i = 0; i < rgb.count; i++) rgb.setXYZ(i, colour.r, colour.g, colour.b)
    parts.push(g.setAttribute('color', rgb))
  }
  paint(box(1, .075, width, .5, -.0375), 0x9ea5a2)
  const strip = (x: number, span: number, colour: number) =>
    paint(new THREE.PlaneGeometry(span, width - .03).rotateX(-Math.PI / 2).translate(x, .004, 0), colour)
  for (let i = 1; i < 9; i++) strip(i * .1, i === 5 ? .034 : .017, i === 5 ? 0x374240 : 0x596564)
  strip(.945, .066, 0xe9b84f)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .57, metalness: .28 })
  const steps = new THREE.InstancedMesh(merge(parts), mat, DOOR_ZS.length)
  steps.frustumCulled = steps.visible = false
  steps.receiveShadow = true
  return steps
}

// Keep the end light clear of the cab bulkhead and all lights clear of
// the moving leaf pockets. Fixed windows, seats and hand straps share bays.
const SALOON_BAYS = (() => {
  const ends = [...CAR_DOOR_ZS.map(z => z - DOOR_W / 2 - .35), CAR_LEN / 2 - CAB_LEN_IN_CAR]
  return ends.map((end, i) => {
    const start = i ? CAR_DOOR_ZS[i - 1] + DOOR_W / 2 + .35 : -CAR_LEN / 2 + .5
    const count = Math.max(1, Math.round((end - start) / 1.7))
    const pitch = (end - start) / count
    return Array.from({ length: count }, (_, n) => ({ z: start + pitch * (n + .5), width: pitch - .13 }))
  })
})()
const LEAF_LIGHT = { z: 0, width: LEAF_W - .17 }

// One thin reflection per opening, sharing the transforms of the metalwork.
const coating = (side: number, x: number, z: number, width: number, light: typeof SASH) =>
  new THREE.Matrix4().makeRotationY(side * Math.PI / 2)
    .scale(new THREE.Vector3(width - 2 * light.lip, light.height - 2 * light.lip, 1))
    .setPosition(side * x, light.y, z)
const SIDE_PANES = [-1, 1].flatMap(side => SALOON_BAYS.flat().map(({ z, width }) =>
  coating(side, HALF_W + WALL_T / 2 + .012, z, width, SASH)))
const LEAF_PANES = [-1, 1].map(side => coating(side, -.012, 0, LEAF_LIGHT.width, DOOR_LIGHT))
const CAB_PANES = [
  new THREE.Matrix4().makeScale(WINDSCREEN.paneW, WINDSCREEN.paneH, 1)
    .setPosition(0, WINDSCREEN.centreY, WINDSCREEN.z),
  ...[-1, 1].map(s => new THREE.Matrix4().makeRotationY(s * Math.PI / 2)
    .scale(new THREE.Vector3(CAB_SIDE_WINDOW.z1 - CAB_SIDE_WINDOW.z0, CAB_SIDE_WINDOW.y1 - CAB_SIDE_WINDOW.y0, 1))
    .setPosition(s * (HALF_W + .012), (CAB_SIDE_WINDOW.y0 + CAB_SIDE_WINDOW.y1) / 2, (CAB_SIDE_WINDOW.z0 + CAB_SIDE_WINDOW.z1) / 2)),
]
// The rear cab has the same saloon setback as the leading one. Turn only
// the asymmetric bodywork, leaving the real door indices and car frame alone.
const TAIL_TURN = new THREE.Matrix4().makeRotationY(Math.PI)
const shellFrame = new THREE.Matrix4()

/**
 * One car's painted shell: skirt, side walls broken by the doorways, ends and
 * roof. Built once and instanced three times.
 */
export function buildCarShell(showa = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const halfLen = CAR_LEN / 2

  // Underframe skirt — slightly narrower so the body reads as overhanging it.
  parts.push(box(HALF_W * 2 - 0.25, 0.36, CAR_LEN, 0, FLOOR_Y - 0.18, 0))

  // Side walls, segmented around the two doorways.
  const cuts: [number, number][] = []
  let from = -halfLen
  for (const dz of CAR_DOOR_ZS) {
    cuts.push([from, dz - DOOR_W / 2])
    from = dz + DOOR_W / 2
  }
  cuts.push([from, halfLen])
  for (const side of [-1, 1]) {
    for (const [i, [a, b]] of cuts.entries()) {
      const len = b - a
      if (len <= 0.01) continue
      parts.push(showa
        ? piercedSheet(side * HALF_W, WALL_T, FLOOR_Y, ROOF_Y, a, b, SASH, SALOON_BAYS[i])
        : box(WALL_T, ROOF_Y - FLOOR_Y, len, side * HALF_W, (FLOOR_Y + ROOF_Y) / 2, (a + b) / 2))
    }
    // Header panel over each doorway, so the opening is a door-shaped hole
    // rather than a slot running to the roof.
    for (const dz of CAR_DOOR_ZS) {
      parts.push(box(WALL_T, ROOF_Y - DOOR_TOP, DOOR_W, side * HALF_W, (DOOR_TOP + ROOF_Y) / 2, dz))
    }
  }

  // The driver sits behind the mounting face of the nose. Close the car
  // at the actual partition instead of blocking the room at the window.
  for (const end of [-1, 1]) {
    const recess = showa && end > 0 ? CAB_FIT.eyeBehindNose + CAB_FIT.bulkheadBehindEye : 0
    parts.push(box(HALF_W * 2 - WALL_T, ROOF_Y - FLOOR_Y, WALL_T, 0, (FLOOR_Y + ROOF_Y) / 2, end * halfLen - recess))
    // Keep the lintel above the opening where the cab roof meets the car.
    if (recess) parts.push(box(HALF_W * 2 - WALL_T, .28, WALL_T, 0, ROOF_Y - .14, halfLen))
  }

  // Curved roof: a rounded slab is what separates an old EMU from a shoebox.
  const roof = new RoundedBoxGeometry(ROOF_SLAB.halfW * 2, ROOF_SLAB.h, ROOF_SLAB.halfLen * 2, 2, ROOF_SLAB.radius)
  roof.translate(0, ROOF_CAP_Y - ROOF_SLAB.h / 2, 0)
  parts.push(roof)

  return merge(parts)
}

/**
 * The white waist band that runs the length of the car under the windows — as
 * ONE METRE of it. Every piece of band on the train is this box, stretched
 * along Z and placed by its instance matrix.
 *
 * It used to be a single box per side, the full length of the car. The walls
 * are cut at the doorways and the leaves slide away, but the band was neither:
 * with the doors open a white bar stayed hanging across every doorway at
 * shin height, exactly where the passengers walk through. Simply cutting it at
 * the doorways would take it off the SHUT doors too, and the band crossing the
 * doors is part of the train's face.
 *
 * So the band is in pieces that know what they belong to: the stretches of
 * wall between doorways (`BAND_WALL_SPANS`), which never move, and one strip
 * per door leaf, which rides its leaf into the pocket. Shut, the pieces close
 * up into the same unbroken line as before (the strips lap their neighbours
 * by a hair — see LEAF_BAND_LEN). Still one instanced mesh and one material:
 * the alternative, a strip merged into the leaf's own geometry, would have
 * needed the band's colour on the door material or a tenth draw.
 */
function buildBandUnit(): THREE.BufferGeometry {
  return box(BAND_T, BAND_H, 1, 0, BAND_Y, 0)
}

/** The lengths of body side between doorways, in the car's own Z — the same cuts the walls use. */
const BAND_WALL_SPANS: [number, number][] = (() => {
  const spans: [number, number][] = []
  let from = -BAND_HALF_LEN
  for (const dz of CAR_DOOR_ZS) {
    spans.push([from, dz - DOOR_W / 2])
    from = dz + DOOR_W / 2
  }
  spans.push([from, BAND_HALF_LEN])
  return spans
})()

/** Car-local placement of each fixed band piece: both sides × every wall span. Built once. */
const BAND_WALL_LOCAL: THREE.Matrix4[] = [-1, 1].flatMap((side) =>
  BAND_WALL_SPANS.map(([a, b]) => new THREE.Matrix4().makeScale(1, 1, b - a).setPosition(side * BAND_X, 0, (a + b) / 2)),
)
const BAND_WALL_COUNT = CAR_COUNT * BAND_WALL_LOCAL.length

/** Windows plus the dark interior box seen through them and through open doors. */
function buildCarGlass(showa: boolean, riders?: OccupiedWindows): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const halfLen = CAR_LEN / 2
  if (showa) return showaSaloon(SALOON_BAYS, HALF_W + WALL_T / 2 + .03, halfLen, FLOOR_Y, ROOF_Y, riders)
  const winY = 2.86
  const winH = 1.45
  // Interior shell, inset so it never z-fights the walls.
  parts.push(box(HALF_W * 2 - 0.34, ROOF_Y - FLOOR_Y - 0.2, CAR_LEN - 0.34, 0, (FLOOR_Y + ROOF_Y) / 2, 0))
  const segs: [number, number][] = []
  let from = -halfLen + 0.5
  for (const dz of CAR_DOOR_ZS) {
    segs.push([from, dz - DOOR_W / 2 - 0.35])
    from = dz + DOOR_W / 2 + 0.35
  }
  // The last segment stops well short of the front end. That end of the LEAD
  // car is the driver's cab, and saloon windows used to run right over it: from
  // outside you saw passenger glazing along 1.25 m of what is, from the inside,
  // the cab's blind rear bulkhead. The geometry is shared by all three cars, so
  // the setback costs nothing and gives every car a more believable end panel.
  segs.push([from, halfLen - CAB_LEN_IN_CAR])
  for (const side of [-1, 1]) {
    for (const [a, b] of segs) {
      const len = b - a
      if (len <= 0.4) continue
      parts.push(box(0.07, winH, len, side * (HALF_W + WALL_T / 2 + 0.03), winY, (a + b) / 2))
    }
  }
  return merge(parts)
}

/** One sliding leaf: a panel with its own little window. */
function buildDoorLeaf(showa: boolean): THREE.BufferGeometry {
  if (showa) return piercedSheet(0, LEAF_T, FLOOR_Y, DOOR_TOP, -LEAF_W / 2, LEAF_W / 2, DOOR_LIGHT, [LEAF_LIGHT])
  return merge([box(LEAF_T, DOOR_TOP - FLOOR_Y, LEAF_W, 0, (FLOOR_Y + DOOR_TOP) / 2, 0)])
}

/** How thick the leaf's pane is, and how far its mid-plane stands out from the leaf's. */
const LEAF_PANE_T = 0.06
const LEAF_PANE_OUT = 0.07

/**
 * The dark pane set into each door leaf, drawn with the window material.
 *
 * Centred on x = 0 and pushed OUTWARD per instance (`side × LEAF_PANE_OUT`).
 * It used to carry a fixed +0.04 inside the geometry with a `side × 0.03`
 * nudge on top: on the +X side that left it 0.05 proud of the leaf, and on
 * the −X side it landed wholly inside the leaf's 0.1 of thickness — twelve
 * doors down one flank of the train had no window at all from outside. The
 * +X panes are exactly where they were; the −X ones are now their mirror.
 */
function buildDoorGlass(): THREE.BufferGeometry {
  return merge([box(LEAF_PANE_T, 0.95, LEAF_W - 0.22, 0, 2.86, 0)])
}

/** The cab nose: rounded front, windscreen recess, headlight and board mounts. */
function buildNose(showa: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const radius = .34
  const nose = new RoundedBoxGeometry(HALF_W * 2, ROOF_Y - FLOOR_Y + 0.3, NOSE_LEN, showa ? 2 : 3, radius)
  nose.translate(0, (FLOOR_Y + ROOF_Y) / 2 + 0.12, NOSE_LEN / 2)
  if (!showa) parts.push(nose)
  else {
    // Keep the rounded crown, skirt and corner posts. Stretch the flat
    // side up to the exact limits of the driver's sliding windows. Only
    // the four flat, vertical faces are replaced by pierced panels.
    const { position, normal } = nose.attributes
    const keep: number[] = []
    const side = CAB_SIDE_WINDOW
    const n = new THREE.Vector3()
    let low = Infinity, high = -Infinity
    for (let i = 0; i < position.count; i++) {
      const z = position.getZ(i)
      const front = z > NOSE_LEN / 2
      const scale = (front ? NOSE_LEN - side.z1 : side.z0) / radius
      position.setZ(i, front ? NOSE_LEN + (z - NOSE_LEN) * scale : z * scale)
      n.fromBufferAttribute(normal, i)
      n.z /= scale
      n.normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    for (let i = 0; i < normal.count; i += 3) {
      const flat = (k: number) => [i, i + 1, i + 2].every(j => Math.abs(normal.getComponent(j, k)) > .99999)
      if (flat(0) || flat(2)) {
        for (let j = i; j < i + 3; j++) {
          low = Math.min(low, position.getY(j))
          high = Math.max(high, position.getY(j))
        }
      } else keep.push(i, i + 1, i + 2)
    }
    nose.setIndex(keep)
    parts.push(nose.toNonIndexed())
    const span = HALF_W - radius
    const depth = side.z1 - side.z0
    const thickness = .055
    for (const [a, b] of [[low, WINDSCREEN.bottom], [WINDSCREEN.top, high]]) {
      parts.push(box(2 * span, b - a, thickness, 0, (a + b) / 2, NOSE_LEN - thickness / 2))
    }
    for (const sign of [-1, 1]) {
      parts.push(box(span - WINDSCREEN.outer, WINDSCREEN.paneH, thickness,
        sign * (span + WINDSCREEN.outer) / 2, WINDSCREEN.centreY, NOSE_LEN - thickness / 2))
      for (const [a, b] of [[low, side.y0], [side.y1, high]]) {
        parts.push(box(thickness, b - a, depth, sign * (HALF_W - thickness / 2), (a + b) / 2, side.z0 + depth / 2))
      }
    }
  }
  // Skirt under the nose, deeper than the car's — the classic heavy front.
  parts.push(box(HALF_W * 2 - 0.3, 0.75, NOSE_LEN * 0.9, 0, FLOOR_Y - 0.34, NOSE_LEN * 0.45))
  return merge(parts)
}

/** Windscreen glass + the destination board, both dark. */
function buildNoseGlass(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  // Panoramic windscreen — the face of the thing. The cab interior builds its
  // own frame from these same numbers.
  const pane = box(WINDSCREEN.paneW, WINDSCREEN.paneH, 0.1, 0, WINDSCREEN.centreY, WINDSCREEN.z)
  parts.push(pane)
  // Destination board above the screen, and the route board under it.
  parts.push(box(NOSE_BOARD.w, NOSE_BOARD.h, 0.1, 0, NOSE_BOARD.y, WINDSCREEN.z))
  // 運転士側窓 on each flank. The cab cuts this same opening in its interior
  // wall, so the window the driver leans out of is a window that exists on the
  // outside of the train too — it used to be a hole into a solid block. Free:
  // this geometry is already an InstancedMesh over the two noses.
  {
    const w = CAB_SIDE_WINDOW
    const len = w.z1 - w.z0
    const h = w.y1 - w.y0
    for (const side of [-1, 1]) {
      parts.push(box(0.07, h, len, side * (HALF_W + 0.02), (w.y0 + w.y1) / 2, w.z0 + len / 2))
    }
  }
  return merge(parts)
}

/**
 * One bogie: frame and four wheels. With `roof` (D3-3), the same instance also
 * carries the grey half-roof over it and its air-conditioning units — up on
 * top of the car, but rigid in the car's frame exactly like the bogie, and
 * drawn in the same call with the same grey material.
 */
export function buildBogie(roof = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [box(HALF_W * 1.5, 0.42, 2.6, 0, 0.72, 0)]
  if (roof) parts.push(buildRoofHalf())
  const wheel = new THREE.CylinderGeometry(0.43, 0.43, 0.16, 12)
  wheel.rotateZ(Math.PI / 2)
  for (const z of [-AXLE_Z, AXLE_Z]) {
    for (const x of [-0.78, 0.78]) {
      const w = wheel.clone()
      w.translate(x, 0.43, z)
      parts.push(w)
    }
  }
  return merge(parts)
}

/**
 * The arched profile of the grey roof sheet, left eave to right eave, in
 * (x, y) with its outward normal. It follows the slab's section `skin` further
 * out: a vertical lip from the wall top, the rounded shoulders, the flat crown.
 */
export function roofSkinProfile(): { x: number; y: number; nx: number; ny: number }[] {
  const r = ROOF_SLAB.radius + TRAIN_ROOF.skin
  const cx = ROOF_SLAB.halfW - ROOF_SLAB.radius
  const cy = ROOF_CAP_Y - ROOF_SLAB.radius
  const right: { x: number; y: number; nx: number; ny: number }[] = [{ x: cx + r, y: TRAIN_ROOF.eaveY, nx: 1, ny: 0 }]
  for (let k = 0; k <= TRAIN_ROOF.shoulderSegments; k++) {
    const a = (k / TRAIN_ROOF.shoulderSegments) * (Math.PI / 2)
    right.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) })
  }
  // Left eave up to the crown, then the right side mirrored back down to its eave.
  const left = right.map((p) => ({ x: -p.x, y: p.y, nx: -p.nx, ny: p.ny }))
  return [...left, ...right.reverse()]
}

/** The car-local Z span one half-roof covers, in the FRONT bogie's frame. */
export const ROOF_HALF_SPAN = { z0: -BOGIE_Z - 0.004, z1: ROOF_SLAB.halfLen + 0.02 - BOGIE_Z } as const

/**
 * Half a roof sheet plus its two air-conditioning units, in the frame of the
 * FRONT bogie of a car (+Z towards the car end). It runs from the middle of
 * the car (with a 4 mm lap over the other half, so the joint is never a
 * hairline — see LEAF_BAND_LEN) to the end of the slab, and is closed at
 * that end. The rear bogie, turned round, lays the same geometry over the
 * other half.
 */
export function buildRoofHalf(): THREE.BufferGeometry {
  const prof = roofSkinProfile()
  const { z0, z1 } = ROOF_HALF_SPAN
  const pos: number[] = []
  const nrm: number[] = []
  const idx: number[] = []
  // The sheet: one strip of quads along Z. Shoulder vertices carry their
  // radial normal, so the arch shades smooth while the crown stays flat.
  for (const p of prof) {
    pos.push(p.x, p.y, z0, p.x, p.y, z1)
    nrm.push(p.nx, p.ny, 0, p.nx, p.ny, 0)
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const a = i * 2
    // Outward-facing: counter-clockwise seen from outside the arch.
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  // The end cap at the car end: a fan over the (convex) arch.
  const base = pos.length / 3
  for (const p of prof) {
    pos.push(p.x, p.y, z1)
    nrm.push(0, 0, 1)
  }
  for (let i = 1; i < prof.length - 1; i++) idx.push(base, base + i + 1, base + i)
  const sheet = new THREE.BufferGeometry()
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  sheet.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  sheet.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2))
  sheet.setIndex(idx)

  const parts: THREE.BufferGeometry[] = [sheet]
  const ac = TRAIN_ROOF.ac
  for (const c of ac.fromCentre) {
    const z = c - BOGIE_Z
    parts.push(box(ac.w, ac.h, ac.len, 0, ROOF_TOP_Y + ac.h / 2, z))
    parts.push(box(ac.w + ac.lidOver * 2, ac.lid, ac.len + ac.lidOver * 2, 0, ROOF_TOP_Y + ac.h + ac.lid / 2, z))
  }
  return merge(parts)
}

/** A box of section w × t whose long axis runs from a to b (both in the Y–Z plane). */
function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a)
  const g = new THREE.BoxGeometry(w, dir.length(), t)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return g
}

/**
 * A closed diamond with mitred joints, modelled in side elevation as one
 * continuous frame (32 triangles). PS16 reference: Toyo Denki, centenary
 * history, pp. 228–229, https://www.toyodenki.co.jp/100th/history_pdf/theme.pdf#page=36
 */
function diamondArms(headY: number) {
  const P = PANTOGRAPH
  const centre = P.knee[0]
  const outline = (scale: number) => [
    new THREE.Vector2(0, centre + (.25 - centre) * scale),
    new THREE.Vector2(-P.knee[1] * scale, centre),
    new THREE.Vector2(0, centre + (headY + .02 - centre) * scale),
    new THREE.Vector2(P.knee[1] * scale, centre),
  ]
  const frame = new THREE.Shape(outline(1))
  // Parallel inner edges leave a 12 cm section like the original lower arm.
  frame.holes.push(new THREE.Path(outline(.8).reverse()))
  const depth = P.lowerArm[0]
  const arms = new THREE.ExtrudeGeometry(frame, { depth, bevelEnabled: false })
  return arms.translate(0, 0, -depth / 2).rotateY(-Math.PI / 2)
}

/** Both versions keep the same contact shoes, horns, mounting and 120-triangle budget. */
export function buildPantograph(showa = GFX.showa): THREE.BufferGeometry {
  const P = PANTOGRAPH
  const top = P.headTop
  const parts: THREE.BufferGeometry[] = []
  for (const z of [-0.55, 0.55]) {
    const foot = box(0.9, 0.2, 0.12, 0, 0.1, z)
    if (showa) {
      // Caps hidden against the base frame and roof pay for the second arm.
      foot.setIndex(Array.from(foot.index!.array).filter(i => foot.attributes.normal.getY(i) === 0))
      foot.clearGroups()
    }
    parts.push(foot)
  }
  parts.push(box(1.0, 0.06, 1.3, 0, 0.23, 0))
  const head = new THREE.Vector3(0, top - P.strip - 0.1, 0)
  if (showa) {
    parts.push(diamondArms(head.y))
  } else {
    const hinge = new THREE.Vector3(0, P.hinge[0], P.hinge[1])
    const knee = new THREE.Vector3(0, P.knee[0], P.knee[1])
    parts.push(beam(hinge, knee, P.lowerArm[0], P.lowerArm[1]))
    parts.push(beam(knee, head, P.upperArm[0], P.upperArm[1]))
  }
  // The head's frame: a short block from the arm's end up under the strips.
  parts.push(box(0.12, 0.1, P.stripGap * 2 + P.strip, 0, top - P.strip - 0.05, 0))
  for (const z of [-P.stripGap, P.stripGap]) parts.push(box(P.stripHalfW * 2, P.strip, P.strip, 0, top - P.strip / 2, z))
  // Horns: each spans both strips and bends down and out.
  for (const side of [-1, 1]) {
    const a = new THREE.Vector3(side * P.stripHalfW, top - P.strip / 2, 0)
    const b = new THREE.Vector3(side * (P.stripHalfW + P.hornReach), top - P.strip / 2 - P.hornDrop, 0)
    const dir = new THREE.Vector3().subVectors(b, a)
    const g = new THREE.BoxGeometry(dir.length(), P.strip, P.stripGap * 2 + P.strip)
    g.rotateZ(Math.atan2(dir.y, dir.x))
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, 0)
    parts.push(g)
  }
  return merge(parts)
}

/**
 * The contact wire as Game actually built it — its tube's ring centres, by
 * track fraction — so that the pantograph meets THE wire, sag, rigid tunnel
 * conductor and chords included, not a formula that agrees with it on paper.
 * (TubeGeometry samples its path at equal ARC LENGTH, getPointAt(k / n): the
 * wire's rings are not at equal track fraction once the hill and the trench
 * stretch it, which is exactly the kind of quarter-span drift a formula
 * would miss.)
 */
export class ContactWire {
  readonly radius: number
  private readonly ts: Float64Array
  private readonly ys: Float64Array

  constructor(path: THREE.Curve<THREE.Vector3>, segments: number, radius: number) {
    this.radius = radius
    this.ts = new Float64Array(segments + 1)
    this.ys = new Float64Array(segments + 1)
    const p = new THREE.Vector3()
    for (let k = 0; k <= segments; k++) {
      const u = k / segments
      // 0 = "no distance": three then maps the fraction u, as getPointAt does.
      this.ts[k] = path.getUtoTmapping(u, 0)
      path.getPointAt(u, p)
      this.ys[k] = p.y
    }
    // A closed tube's last ring IS its first: pin the end of the table to t = 1.
    this.ts[segments] = 1
    this.ys[segments] = this.ys[0]
  }

  /** The wire mesh Game built, or null. Read once, the first time the train is drawn. */
  static find(root: THREE.Object3D): ContactWire | null {
    let found: ContactWire | null = null
    root.traverse((o) => {
      if (found || !(o as THREE.Mesh).isMesh || o.userData.semanticGroup !== 'catenary-wire') return
      const geo = (o as THREE.Mesh).geometry as THREE.TubeGeometry
      if (geo.type !== 'TubeGeometry') return
      found = new ContactWire(geo.parameters.path, geo.parameters.tubularSegments, geo.parameters.radius)
    })
    return found
  }

  /** World Y of the wire's centre over track fraction t (straight chords between rings, like the tube). */
  centreY(t: number): number {
    const tt = THREE.MathUtils.euclideanModulo(t, 1)
    const ts = this.ts
    let lo = 0
    let hi = ts.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (ts[mid] <= tt) lo = mid
      else hi = mid
    }
    const span = ts[hi] - ts[lo]
    const f = span > 0 ? (tt - ts[lo]) / span : 0
    return this.ys[lo] + (this.ys[hi] - this.ys[lo]) * f
  }
}

/**
 * Where a car stands: its matrix from the track at the consist's progress.
 * The one placement update() uses — exported so the roof test places the
 * cars exactly as the game does. Returns the car's own track fraction.
 */
export function placeCar(track: RunningLine, progress: number, i: number, out: THREE.Matrix4, ride?: RidePose): number {
  const t = THREE.MathUtils.euclideanModulo(progress + CAR_OFFSETS[i] / track.getLength(), 1)
  const point = track.pointAt(t, PT)
  const tangent = track.tangentAt(t, TAN).normalize()
  FWD.copy(point).add(tangent)
  // Object convention: +Z faces the target (see Passengers' station frames).
  M.lookAt(FWD, point, UP)
  Q.setFromRotationMatrix(M)
  out.compose(point, Q, S)
  // The roof, nose, lamps, doors and pantograph all use this same sprung frame.
  // Pivot close to the rails to keep the wheelsets over the track.
  if (ride && (ride.roll || ride.pitch || ride.heave || ride.sway)) {
    M.makeRotationZ(ride.roll).setPosition(ride.sway, ride.heave, 0)
    out.multiply(M).multiply(M.makeRotationX(ride.pitch))
  }
  return t
}

const PB = new THREE.Vector3()
const PU = new THREE.Vector3()
const PH = new THREE.Vector3()
const PTP = new THREE.Vector3()
const PTT = new THREE.Vector3()
const PS = new THREE.Matrix4()

/**
 * The pantograph's matrix on its car: base on the roof over the bogie, then
 * stretched vertically until the top of the strips sits `contactClear` under
 * the wire's underside. Returns the stretch.
 *
 * The wire is read where the HEAD is, not at the bogie's track fraction. On
 * the 16 % hill a car stands tilted, and everything 4.6 m up on its roof and
 * 1.9 m up the pantograph leans back with it: the head is a metre behind the
 * bogie along the track, where the wire is 17 cm lower. So the head's own
 * fraction is found by projecting it on the track (three passes converge to
 * well under a millimetre).
 */
export function placePantograph(
  car: THREE.Matrix4,
  carT: number,
  track: Pick<Track, 'pointAt' | 'tangentAt' | 'getLength'>,
  wire: Pick<ContactWire, 'radius' | 'centreY'> | null,
  out: THREE.Matrix4,
): number {
  const P = PANTOGRAPH
  const len = track.getLength()
  out.makeTranslation(0, ROOF_TOP_Y, P.z).premultiply(car)
  if (P.facing < 0) out.multiply(PS.makeRotationY(Math.PI))
  PB.setFromMatrixPosition(out)
  PU.setFromMatrixColumn(car, 1)
  const radius = wire ? wire.radius : CONTACT_WIRE_RADIUS
  let stretch = 1
  let t = carT + P.z / len
  for (let pass = 0; pass < 3; pass++) {
    PH.copy(PB).addScaledVector(PU, stretch * P.headTop)
    // Track fractions are arc length of the flat plan (the hill and the
    // trench are added on top), so the step is the head's offset along the
    // track's horizontal direction.
    track.pointAt(t, PTP)
    track.tangentAt(t, PTT).setY(0).normalize()
    t += ((PH.x - PTP.x) * PTT.x + (PH.z - PTP.z) * PTT.z) / len
    // No wire mesh to read (it should always exist): the wire's nominal height there.
    const wireY = wire ? wire.centreY(t) : track.pointAt(t, PTP).y + CONTACT_WIRE_Y
    const target = wireY - radius - P.contactClear
    stretch = (target - PB.y) / (P.headTop * PU.y)
  }
  out.multiply(PS.makeScale(1, stretch, 1))
  return stretch
}

const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const P = new THREE.Vector3()
const S = new THREE.Vector3(1, 1, 1)
const UP = new THREE.Vector3(0, 1, 0)
const FWD = new THREE.Vector3()
// update() runs every frame in the two outside views. These three exist so it
// allocates nothing: pointAt/tangentAt would each hand back a fresh Vector3
// per car, and the bogie and nose maths used to build a throwaway Matrix4 per
// placement — around a thousand short-lived objects a second between them.
const PT = new THREE.Vector3()
const TAN = new THREE.Vector3()
const M2 = new THREE.Matrix4()

export class TrainConsist {
  private readonly carMatrices = Array.from({ length: CAR_COUNT }, () => new THREE.Matrix4())
  private group = new THREE.Group()
  private shells: THREE.InstancedMesh
  private bands: THREE.InstancedMesh
  private glass: THREE.InstancedMesh
  private noses: THREE.InstancedMesh
  private noseGlass: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private bogies: THREE.InstancedMesh
  private leaves: THREE.InstancedMesh
  private doorGlass: THREE.InstancedMesh
  private readonly reflections?: THREE.InstancedMesh
  private lamps: THREE.InstancedMesh
  /** D3-3's single-arm pantograph, or null under `?trainroof=off` (or PANTOGRAPH_ENTERS = false). */
  readonly pantograph: THREE.InstancedMesh | null = null
  /** D3-3: the rear bogie of each car turns round to carry the other half-roof. */
  private readonly turnRearBogie: boolean
  /** The contact wire it reaches, read from the scene the first time the train is drawn (undefined = not looked yet). */
  private wire: Pick<ContactWire, 'radius' | 'centreY'> | null | undefined
  private scene: THREE.Scene
  private glassMat: THREE.MeshStandardMaterial
  private lampMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial
  private readonly showa: boolean
  private readonly riders?: OccupiedWindows
  private readonly glassNight = new THREE.Uniform(0)
  private track: RunningLine
  private readonly returnBounds?: THREE.Sphere
  /** Set once on opening, held through the last closing frame, even after
   * the queue is released. Standalone previews default to the whole flank. */
  platformDoors = -1
  private readonly toPlatform = new THREE.Matrix4()
  private footboards?: THREE.InstancedMesh
  /** Per-leaf identity: [carIndex, side(-1|1), doorwayZ, leafDirection]. */
  private leafDefs: { car: number; bit: number; side: number; z: number; dir: number }[] = []

  /**
   * Game uses the graphics flags. The extra arguments let tests construct
   * both variants of the roof and the train in one process.
   */
  constructor(
    scene: THREE.Scene, track: RunningLine, roof: boolean = GFX.trainRoof,
    pantograph: boolean = PANTOGRAPH_ENTERS, showa: boolean = GFX.showa,
    occupiedWindows: boolean = GFX.occupiedWindows,
    source?: TrainConsist,
  ) {
    this.track = track
    this.showa = showa
    if (showa && occupiedWindows) this.riders = new OccupiedWindows()
    const bandHeight = BAND_H * 1.65
    const atlas = showa ? showaAtlas(!!source) : null
    const panel = makeScuffedPanelTexture(showa ? source ? PLUM : ENAMEL : '#8fc31f')
    const shell = source?.shells.geometry ?? buildCarShell(showa)
    const nose = source?.noses.geometry ?? buildNose(showa)
    const leaves = source?.leaves.geometry ?? buildDoorLeaf(showa)
    if (showa) finishEnamel(panel, shell, nose, leaves, FLOOR_Y, !!source)
    else panel.repeat.set(2, 1)
    const bodyMat = new THREE.MeshStandardMaterial({ color: showa ? 0xffffff : BODY_COLOR, map: panel, roughness: 0.52, metalness: 0.18 })
    const bandMat = new THREE.MeshStandardMaterial({ color: showa ? 0xffffff : BAND_COLOR, map: atlas, roughness: 0.6 })
    this.glassMat = new THREE.MeshStandardMaterial(showa
      ? { map: atlas, roughness: 0.38, metalness: 0.1, emissiveMap: atlas, emissive: 0xffdfae, emissiveIntensity: 0 }
      : { color: 0x11161f, roughness: 0.22, metalness: 0.55, emissive: 0xffd9a0, emissiveIntensity: 0 })
    // With the roof kit this material also paints the roof sheet and AC.
    const skirtMat = new THREE.MeshStandardMaterial({
      color: roof ? showa ? 0xffffff : ROOF_COLOR : SKIRT_COLOR, map: roof ? atlas : null, roughness: 0.75, metalness: 0.3,
    })
    // Doors a shade paler than the body: on the real thing they are a
    // different panel, and it makes the opening legible at a distance.
    const doorMat = new THREE.MeshStandardMaterial({ color: showa ? 0xffffff : 0xa9d84a, map: showa ? panel : null, roughness: 0.5, metalness: 0.2 })
    this.lampMat = showa ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xffe6b0, emissiveIntensity: 1.2, roughness: 0.4 })

    this.shells = new THREE.InstancedMesh(shell, bodyMat, CAR_COUNT)
    this.glass = new THREE.InstancedMesh(source?.glass.geometry ?? buildCarGlass(showa, this.riders), this.glassMat, CAR_COUNT)
    this.noses = new THREE.InstancedMesh(nose, bodyMat, 2)
    const frontGlass = this.glassMat.clone()
    if (showa) {
      lightCab(frontGlass, this.glassNight)
      lightSaloon(this.glassMat, this.riders)
    }
    const face = source?.noseGlass.geometry ?? (showa ? showaFace({
      halfWidth: HALF_W, length: NOSE_LEN, floor: FLOOR_Y, roof: ROOF_Y, wall: WALL_T, glass: WINDSCREEN, side: CAB_SIDE_WINDOW, board: NOSE_BOARD,
      band: { x: BAND_X, y: BAND_Y, h: bandHeight },
    }) : buildNoseGlass())
    this.noseGlass = new THREE.InstancedMesh(face, frontGlass, 2)
    const bogie = source?.bogies.geometry ?? buildBogie(roof)
    if (!source && showa && roof) finishRoof(bogie, ROOF_TOP_Y, ROOF_SLAB.halfW + TRAIN_ROOF.skin, ROOF_HALF_SPAN)
    this.bogies = new THREE.InstancedMesh(bogie, skirtMat, CAR_COUNT * 2)
    this.turnRearBogie = roof
    if (roof && pantograph) {
      // Keep the arm a single shade of dark metal against the sky. The
      // roof's painted seams and grilles belong to the bogie UVs alone.
      const pantoMat = skirtMat.clone()
      pantoMat.map = null
      pantoMat.color.setHex(PANTOGRAPH_COLOR)
      this.pantograph = tagGroup(new THREE.InstancedMesh(source?.pantograph?.geometry ?? buildPantograph(showa), pantoMat, 1), 'train-pantograph')
    }

    const lamp = source?.lamps.geometry ?? (showa ? new THREE.CircleGeometry(1, 14) : new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10))
    if (!showa && !source) lamp.rotateX(Math.PI / 2)
    this.lamps = new THREE.InstancedMesh(lamp, this.lampMat, 4)
    if (showa) {
      // Only the leading end displays white light. The rear has the two
      // smaller red markers lit in the belt and both upper lamps dark.
      for (let i = 0; i < 4; i++) this.lamps.setColorAt(i, new THREE.Color(i < 2 ? 0xffe6ae : 0xff2616))
    }

    // 3 cars × 2 sides × 2 doorways × 2 leaves.
    for (let c = 0; c < CAR_COUNT; c++) {
      for (const side of [-1, 1]) {
        for (const dz of CAR_DOOR_ZS) {
          for (const dir of [-1, 1]) {
            const z = CAR_OFFSETS[c] + dz
            this.leafDefs.push({ car: c, side, z, dir, bit: 1 << DOOR_ZS.indexOf(z) })
          }
        }
      }
    }
    this.leaves = new THREE.InstancedMesh(leaves, doorMat, this.leafDefs.length)
    this.doorGlass = new THREE.InstancedMesh(source?.doorGlass.geometry ?? (showa ? showaLeaf(LEAF_W, LEAF_LIGHT.width) : buildDoorGlass()), this.glassMat, this.leafDefs.length)
    if (!source) this.riders?.tag(this.doorGlass.geometry)
    // The fixed wall pieces first, then one strip per leaf in leafDefs order.
    this.bands = new THREE.InstancedMesh(
      source?.bands.geometry ?? (showa ? showaWaist(BAND_T, bandHeight, BAND_Y) : buildBandUnit()), bandMat, BAND_WALL_COUNT + this.leafDefs.length,
    )

    for (const m of [this.shells, this.bands, this.glass, this.noses, this.noseGlass, this.bogies, this.leaves, this.doorGlass, this.lamps]) {
      m.frustumCulled = false
      this.group.add(m)
    }
    // Not a shadow caster (Marco): a caster is one more draw in the shadow
    // pass, and the pantograph's shadow is a scribble on the ballast.
    // Unlike the rest of the train it IS frustum-culled: it is one instance,
    // its bounding sphere is refreshed in update() from the matrix just
    // written, and so its draw is only paid when it is in frame — not in the
    // platform and CCTV poses where the train stands out of shot.
    if (this.pantograph) this.group.add(this.pantograph)
    if (showa) {
      this.reflections = new THREE.InstancedMesh(source?.reflections?.geometry ?? new THREE.PlaneGeometry(),
        sashReflection(this.glassNight, WINDSCREEN.paneW), CAR_COUNT * SIDE_PANES.length + this.leafDefs.length + 2 * CAB_PANES.length)
      this.reflections.frustumCulled = false
      this.group.add(this.reflections)
    }
    // The grey roof sheet rides the bogie mesh, which used to need no shadow:
    // under the car body the bogies were in its shadow by colour alone. Now
    // the same mesh carries the roof, which the platform canopies, the towers
    // and the trench walls shade like the green slab under it did. Receiving
    // is a uniform, not a define: 0 programs, 0 draws, 0 casters (the shadow
    // pass is unchanged). With the fuse off the bogies stay as they were.
    if (roof) {
      this.bogies.receiveShadow = true
      if (this.pantograph) this.pantograph.receiveShadow = true
    }
    this.scene = scene
    if (source) {
      // Cull all batches together once the rear clears the driver's field
      // of view. One centre per frame, no scan of doors or bogies.
      this.returnBounds = new THREE.Sphere(new THREE.Vector3(), CONSIST_LEN / 2 + NOSE_LEN + 2)
      for (const part of this.group.children) {
        if (part instanceof THREE.InstancedMesh && part !== this.pantograph) {
          part.frustumCulled = true
          part.boundingSphere = this.returnBounds
        }
      }
    }
    // Only the big silhouette casts: every extra caster is a second draw call
    // in the shadow pass, and nobody can tell a door leaf's shadow from the
    // car's. The phone's frame budget is tighter than that detail is worth.
    this.shells.castShadow = true
    this.noses.castShadow = true
    // A 56 m body would self-shadow into a mess at this shadow-map size, and
    // the train is the one object the player never sees a shadow of anyway.
    this.shells.receiveShadow = true
    this.group.visible = false
    // The train is placed by the simulation, not by the world seed: tagging
    // the group keeps all nine of its meshes out of the world fingerprint's
    // static total (see worldHash.ts — the flag is inherited).
    this.group.userData.dynamic = true
    scene.add(this.group)
  }

  /** Same series on the return service. Independent paint, lights, riders
   * and instance transforms, sharing every static vertex buffer. */
  returnService(scene: THREE.Scene, line: RunningLine & { centreY(reverse: number): number; useWire(wire: ContactWire): void }) {
    const unit = new TrainConsist(scene, line, this.turnRearBogie, !!this.pantograph, this.showa, !!this.riders, this)
    const wire = ContactWire.find(scene)
    this.wire = wire
    if (wire) line.useWire(wire)
    unit.wire = { radius: CONTACT_WIRE_RADIUS, centreY: t => line.centreY(t) }
    return unit
  }

  get visible() {
    return this.group.visible
  }

  /** The first two instances are the actual front lenses, in world space.
   * Never expose stale poses when the shell is hidden in the cab. */
  get headlampMatrices(): ArrayLike<number> | null {
    return this.showa && this.group.visible ? this.lamps.instanceMatrix.array : null
  }

  private readonly headFrame = new THREE.Matrix4()

  /** One spot for the two overlapping beams. The cab hides the whole
   * exterior, so its instanced matrices may still be at the previous station.
   * Reconstruct only the lead car, using exactly the shell's sprung pose. */
  aimHeadlight(light: THREE.SpotLight, progress: number, ride?: RidePose) {
    const body = this.headFrame
    placeCar(this.track, progress, 0, body, ride)
    const z = CAR_LEN / 2 + (this.showa ? LENS_PLANE_Z : NOSE_LEN)
    light.position.set(0, this.showa ? HEAD.y : LOW_LENS_Y, z).applyMatrix4(body)
    light.target.position.set(0, 0.3, z + 60).applyMatrix4(body)
    light.target.updateMatrixWorld()
  }

  setVisible(v: boolean) {
    this.group.visible = v
  }

  /** Player train only. Prepare before the scene's haze and shader warmup
   * passes so the first stop needs no new material or geometry. */
  prepareFootboards() {
    if (this.footboards) return
    this.footboards = buildFootboards()
    this.group.add(this.footboards)
  }

  /** One snapshot per stop, held through the last closing frame. */
  setBoardingPlatform(frame: THREE.Matrix4, doors: number) {
    this.platformDoors = doors
    this.toPlatform.copy(frame).invert()
  }

  private updateFootboards(steps: THREE.InstancedMesh, side: number, open: number) {
    steps.visible = open > 0 && this.platformDoors > 0
    if (!steps.visible) return
    // Out before the first crossing. Even an interrupted close leaves the
    // plate in place until the last quarter, while travellers step clear.
    const extension = THREE.MathUtils.smoothstep(open, 0, .25)
    let count = 0
    for (const d of this.leafDefs) {
      if (d.dir < 0 || d.side !== side || !(this.platformDoors & d.bit)) continue
      const car = this.carMatrices[d.car]
      const x = side * (HALF_W - TREAD_INSET), y = FLOOR_Y + .016, z = d.z - CAR_OFFSETS[d.car]
      const e = M2.multiplyMatrices(this.toPlatform, car).elements
      P.set(x, y, z).applyMatrix4(M2)
      // Intersect the actual door plane with the platform lip, including
      // curves, grade and suspension. The far end stays on the slab.
      const dx = side * (PLATFORM_GEOM.inner + TREAD_OVERLAP) - P.x
      const dy = PLATFORM_GEOM.top + .016 - P.y
      const det = e[0] * e[5] - e[4] * e[1]
      const u = (dx * e[5] - dy * e[4]) / det
      const v = (dy * e[0] - dx * e[1]) / det
      const normal = side / Math.hypot(u, v)
      M.set(u * extension, -v * normal, 0, x,
            v * extension,  u * normal, 0, y,
            0,              0,       side, z,
            0,              0,          0, 1)
      steps.setMatrixAt(count++, M.premultiply(car))
    }
    steps.count = count
    steps.instanceMatrix.needsUpdate = true
  }

  /** World matrix of a car, for cameras that want to ride along. Car 0 is the front. */
  carMatrix(i: number): THREE.Matrix4 {
    return this.carMatrices[THREE.MathUtils.clamp(i, 0, CAR_COUNT - 1)]
  }

  /**
   * Places every car along the track and slides the doors. Cars are placed
   * INDIVIDUALLY: over 18 m the track's bend is invisible, but over the whole
   * 56 m consist a single rigid body would visibly cut the corners.
   */
  update(progress: number, doorsOpenAmount: number, doorSide: 'left' | 'right', nightFactor: number, ride?: readonly RidePose[], onboard = 0) {
    // Lit interior after dark, seen through the windows and the open doors.
    if (this.lampMat instanceof THREE.MeshBasicMaterial) {
      this.glassNight.value = nightFactor
      this.glassMat.emissiveIntensity = 0.19 + nightFactor * 1.01
      this.noseGlass.material.emissiveIntensity = 0.04 + nightFactor * 0.005
      this.lampMat.color.setScalar(1.35 + nightFactor * 1.4)
    } else {
      this.glassMat.emissiveIntensity = this.noseGlass.material.emissiveIntensity = nightFactor * 0.55
      this.lampMat.emissiveIntensity = 0.5 + nightFactor * 1.6
    }
    if (!this.group.visible) return
    this.riders?.update(onboard)

    if (this.pantograph && this.wire === undefined) this.wire = ContactWire.find(this.scene)
    for (let i = 0; i < CAR_COUNT; i++) {
      const t = placeCar(this.track, progress, i, this.carMatrices[i], ride?.[i])
      const shell = this.showa && i === CAR_COUNT - 1
        ? shellFrame.multiplyMatrices(this.carMatrices[i], TAIL_TURN) : this.carMatrices[i]
      this.shells.setMatrixAt(i, shell)
      // Written here, in the same pass and frame as its car's matrix, so the
      // head can never lag the car by a frame and shiver against the wire.
      if (this.pantograph && i === PANTOGRAPH.car) {
        placePantograph(this.carMatrices[i], t, this.track, this.wire ?? null, M)
        this.pantograph.setMatrixAt(0, M)
        this.pantograph.instanceMatrix.needsUpdate = true
        // One instance: its sphere is the geometry's, moved by M. Cheap, and
        // it is what lets the renderer cull it with the train out of frame.
        this.pantograph.computeBoundingSphere()
      }
      this.glass.setMatrixAt(i, shell)
      if (this.reflections) {
        for (let k = 0; k < SIDE_PANES.length; k++) {
          this.reflections.setMatrixAt(i * SIDE_PANES.length + k, M.multiplyMatrices(shell, SIDE_PANES[k]))
        }
      }
      // The band's fixed pieces: the stretches of wall between doorways.
      for (let k = 0; k < BAND_WALL_LOCAL.length; k++) {
        M.multiplyMatrices(this.carMatrices[i], BAND_WALL_LOCAL[k])
        this.bands.setMatrixAt(i * BAND_WALL_LOCAL.length + k, M)
      }
      // Bogies sit under the car ends, in the car's own frame.
      for (let b = 0; b < 2; b++) {
        P.set(0, 0, (b === 0 ? -1 : 1) * BOGIE_Z)
        M.copy(this.carMatrices[i]).multiply(M2.makeTranslation(P.x, P.y, P.z))
        // With the roof kit the rear bogie faces backwards, so the one
        // half-roof it carries lands over the REAR half of the car. The bogie
        // itself is symmetric: turned, it is the same bogie.
        if (b === 0 && this.turnRearBogie) M.multiply(M2.makeRotationY(Math.PI))
        this.bogies.setMatrixAt(i * 2 + b, M)
      }
    }
    this.shells.instanceMatrix.needsUpdate = true
    this.returnBounds?.center.setFromMatrixPosition(this.carMatrices[Math.floor(CAR_COUNT / 2)])
    this.glass.instanceMatrix.needsUpdate = true
    this.bogies.instanceMatrix.needsUpdate = true

    // Noses on the outer ends of the outer cars: front faces forward, rear is
    // turned around so the train has a cab at both ends like the real thing.
    for (let n = 0; n < 2; n++) {
      const carIdx = n === 0 ? 0 : CAR_COUNT - 1
      const zLocal = (n === 0 ? 1 : -1) * (CAR_LEN / 2)
      M.makeTranslation(0, 0, zLocal)
      if (n === 1) M.multiply(M2.makeRotationY(Math.PI))
      M.premultiply(this.carMatrices[carIdx])
      this.noses.setMatrixAt(n, M)
      this.noseGlass.setMatrixAt(n, M)
      if (this.reflections) {
        const base = CAR_COUNT * SIDE_PANES.length + this.leafDefs.length + n * CAB_PANES.length
        for (let j = 0; j < CAB_PANES.length; j++) this.reflections.setMatrixAt(base + j, M2.multiplyMatrices(M, CAB_PANES[j]))
      }
      for (let x = -1; x <= 1; x += 2) {
        if (this.showa) {
          const light = n === 0 ? HEAD : TAIL
          M2.makeScale(light.r, light.r, 1).setPosition(x * light.x, light.y, LENS_PLANE_Z)
          M2.premultiply(M)
        } else {
          M2.makeTranslation(x * HALF_W * 0.55, LOW_LENS_Y, zLocal + (n === 0 ? NOSE_LEN : -NOSE_LEN))
          if (n === 1) M2.multiply(M.makeRotationY(Math.PI))
          M2.premultiply(this.carMatrices[carIdx])
        }
        this.lamps.setMatrixAt(n * 2 + (x > 0 ? 1 : 0), M2)
      }
    }
    this.noses.instanceMatrix.needsUpdate = true
    this.noseGlass.instanceMatrix.needsUpdate = true
    this.lamps.instanceMatrix.needsUpdate = true

    // Only the platform side opens. `side` here is the same convention the
    // platforms use: left doors sit on +X of the car's own frame.
    const openSide = doorSide === 'left' ? 1 : -1
    if (this.footboards && (doorsOpenAmount || this.footboards.visible)) {
      this.updateFootboards(this.footboards, openSide, doorsOpenAmount)
    }
    for (let i = 0; i < this.leafDefs.length; i++) {
      const d = this.leafDefs[i]
      const open = d.side === openSide && (this.platformDoors & d.bit) !== 0 ? doorsOpenAmount : 0
      const slide = d.dir * (LEAF_W / 2 + open * (LEAF_W + 0.02))
      const zLocal = d.z - CAR_OFFSETS[d.car] + slide
      // Open leaves tuck just inside the body so they read as pocketed.
      const xLocal = d.side * (LEAF_X - open * 0.12)
      M.makeTranslation(xLocal, 0, zLocal)
      M.premultiply(this.carMatrices[d.car])
      this.leaves.setMatrixAt(i, M)
      // The pane rides with its leaf, standing proud of its OUTER face — which
      // is the −X face on the −X side, hence the `side`.
      M.makeTranslation(xLocal + d.side * LEAF_PANE_OUT, 0, zLocal)
      M.premultiply(this.carMatrices[d.car])
      this.doorGlass.setMatrixAt(i, M)
      this.reflections?.setMatrixAt(CAR_COUNT * SIDE_PANES.length + i, M.multiply(LEAF_PANES[d.side > 0 ? 1 : 0]))
      // And so does its strip of the waist band. Shut, it lies in the band's
      // own plane and closes the line across the doorway; opening, it follows
      // the leaf inward and along, and ends up inside the wall's thickness,
      // behind the fixed piece of band that covers that stretch of wall.
      M.makeScale(1, 1, LEAF_BAND_LEN).setPosition(xLocal + d.side * LEAF_BAND_OUT, 0, zLocal)
      M.premultiply(this.carMatrices[d.car])
      this.bands.setMatrixAt(BAND_WALL_COUNT + i, M)
    }
    this.leaves.instanceMatrix.needsUpdate = true
    this.doorGlass.instanceMatrix.needsUpdate = true
    if (this.reflections) this.reflections.instanceMatrix.needsUpdate = true
    this.bands.instanceMatrix.needsUpdate = true
  }
}
