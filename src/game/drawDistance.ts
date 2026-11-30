// Explicit `.ts`, like worldHash and PerfLog: test/drawDistance.test.ts runs
// this under node's own runner, which will not guess an extension.
import { GFX } from './gfxFlags.ts'

// ————————————————————————————————————————————————————————————————
// Draw distance = fog.
//
// Frustum culling was never the problem; it had nothing to bite on for the
// small, LOCAL things. A station's two name boards are in the cone from four
// stations away, and three submits them: twelve to twenty-four planes per cab
// frame, of which one pair can be read. The level crossing is twenty meshes
// that used to be drawn from Susukino to Kiyomizu. All of it was coming out in
// exactly the colour of the fog.
//
// So anything registered here is switched off while it is past the fog — and
// "past the fog" is measured the way the fog itself measures it. three's
// linear fog is a function of VIEW DEPTH (`vFogDepth = -mvPosition.z`), not of
// distance: something 1.1 fog-lengths away is a flat fog-coloured silhouette
// in the middle of the screen and only two-thirds fogged at the edge of a
// phone's 110° frame. Comparing straight-line distance against `fog.far` — the
// obvious version — would have hidden boards the player could still see, at
// the side of the windscreen, and popped them back as the train turned toward
// them. On depth the rule is exact: hidden ⇔ every vertex of it would have
// been drawn in pure fog colour. That is also why it needs no notion of field
// of view, and holds for the cab, the outside orbit and the 95° platform lens
// without knowing which one is live.
//
// What may be registered:
//   · a GROUP that exists only to be switched (never a leaf some other system
//     already toggles — the season hides and shows snow meshes on its own),
//   · whose materials all keep `fog: true` (anything unfogged is still visible
//     out there: Fuji, the bridge, the towers are deliberately not here),
//   · and low enough not to stand against the sky as a silhouette.
//
// Only `visible` is ever touched. The world fingerprint walks the graph and
// reads counts and matrices, never `visible`, so this cannot move a hash;
// removing an object from the tree or zeroing a count to the same end would
// (the lesson `setSectorsEnabled` already paid for).
// ————————————————————————————————————————————————————————————————

/** Calibration, in one place. Fractions are of the frame's open-air `fog.far`. */
export const DRAW_DISTANCE = Object.freeze({
  /**
   * How far past the fog's end something must be, nearest point first, before
   * it is switched off. Anything ≥ 1 is already invisible; the margin is what
   * absorbs the one-frame lag between this pass and the camera solve that
   * follows it in the same step. Raise it if a probe ever shows a pop.
   */
  hideBeyondFog: 1.08,
  /**
   * Width of the dead band, as a fraction of the hide depth: switched back on
   * at `hideBeyondFog × (1 − hysteresis)`. The band lies entirely past full
   * fog (1.08 × 0.95 = 1.026), so both transitions happen where neither can be
   * seen, and a train idling on the threshold does not flicker the flag.
   */
  hysteresis: 0.05,
  /**
   * A camera that moved further than this between the pass and the draw did
   * not drive there: it was cut (teleport, change of view, the platform camera
   * handing over to the next station). The fastest train covers 0.5 units a
   * frame, 8 in the worst stall the physics clamp allows.
   */
  cutJumpUnits: 24,
  /** Same idea for a head that turned: more than this many degrees since the pass and the answer is stale. */
  cutTurnDegrees: 3,
})

/** Plain shapes, so node can drive this with no three in the process. */
export interface Vec3Like {
  readonly x: number
  readonly y: number
  readonly z: number
}
export interface QuatLike extends Vec3Like {
  readonly w: number
}
/** A camera, as far as this module is concerned. It must not sit under a moving parent — ours hangs off the scene root. */
export interface PoseLike {
  readonly position: Vec3Like
  readonly quaternion: QuatLike
}
export interface Hideable {
  visible: boolean
}

export interface DrawDistanceOptions {
  /** Never hidden while the camera is within this many units, whatever the fog says. */
  keepWithin?: number
  /** Never hidden while this answers true. Called once per pass — keep it to a field read. */
  keepWhile?: () => boolean
}

interface Entry {
  target: Hideable
  x: number
  y: number
  z: number
  radius: number
  keepWithin: number
  keepWhile: (() => boolean) | null
}

const SHOW_WITHIN_FOG = DRAW_DISTANCE.hideBeyondFog * (1 - DRAW_DISTANCE.hysteresis)
const CUT_JUMP_SQ = DRAW_DISTANCE.cutJumpUnits * DRAW_DISTANCE.cutJumpUnits
const CUT_TURN_COS = Math.cos((DRAW_DISTANCE.cutTurnDegrees * Math.PI) / 180)

/**
 * The one decision, on its own so the tests can pin it: is something whose
 * nearest point lies `depthNear` units down the view axis drawn this frame?
 * `wasVisible` is what makes it a band and not a line.
 */
export function visibleThroughFog(wasVisible: boolean, depthNear: number, fogFar: number): boolean {
  return depthNear < fogFar * (wasVisible ? DRAW_DISTANCE.hideBeyondFog : SHOW_WITHIN_FOG)
}

/** Flags a material the fog does not reach: hiding its mesh by fog would be a visible lie. Duck-typed — no three here. */
function findUnfogged(target: unknown): boolean {
  let found = false
  const look = (obj: unknown) => {
    const held = (obj as { material?: unknown } | null)?.material
    for (const m of Array.isArray(held) ? held : held ? [held] : []) {
      if ((m as { fog?: unknown }).fog === false) found = true
    }
  }
  const traverse = (target as { traverse?: (fn: (o: unknown) => void) => void }).traverse
  if (typeof traverse === 'function') traverse.call(target, look)
  else look(target)
  return found
}

export class DrawDistance {
  private readonly entries: Entry[] = []
  private readonly enabled: boolean
  /** The last open-air `fog.far` handed in — what a re-check from inside the render uses. */
  private fogFar = Infinity
  /** The pose the last pass was decided for. */
  private px = 0
  private py = 0
  private pz = 0
  private fx = 0
  private fy = 0
  private fz = -1
  /** False until the first pass: the start screen is one static render and nothing has been decided for it. */
  private decided = false
  private hiddenNow = 0

  constructor(enabled = true) {
    this.enabled = enabled
  }

  /**
   * Registers something to switch. `center`/`radius` are a world-space sphere
   * around ALL of it — the test is on the sphere's nearest point, so it errs
   * toward drawing.
   */
  add(target: Hideable, center: Vec3Like, radius: number, options: DrawDistanceOptions = {}) {
    if (findUnfogged(target)) {
      // Loud in production too: the alternative is an object that vanishes in
      // plain sight, and nobody would look here for the reason.
      console.error('[drawDistance] registrado algo con un material sin niebla (fog:false): se vería desaparecer.', target)
    }
    this.entries.push({
      target,
      x: center.x,
      y: center.y,
      z: center.z,
      radius,
      keepWithin: options.keepWithin ?? 0,
      keepWhile: options.keepWhile ?? null,
    })
  }

  /**
   * The per-frame pass. `openAirFogFar` must be the fog's far distance BEFORE
   * the tunnel pulls it in to 260: decided on the tunnel's fog, everything
   * would switch off inside and come back in a sweep as the portal opened —
   * the pop at the exit the far-plane restore was written to prevent.
   *
   * No cadence. The test is on view depth, so a turn of the head changes the
   * answer, and at this size (thirty-odd spheres) a full pass costs less than
   * working out whether one can be skipped. `f:drawdist` carries the number.
   */
  update(camera: PoseLike, openAirFogFar: number) {
    if (!this.enabled) return
    // No fog, or a value that cannot be compared: hide nothing rather than everything.
    this.fogFar = openAirFogFar > 0 ? openAirFogFar : Infinity
    this.pass(camera)
  }

  /**
   * Re-runs the pass from inside the render when the camera is no longer where
   * the pass saw it. In the running loop the pass comes before the frame's
   * camera solve, which is fine while the train merely moves — and is exactly
   * one frame late when the platform camera hands over to the next station,
   * drawing that platform for a frame without its name board. Frames drawn
   * outside the loop (paused, dragging the outside view) never run the pass at
   * all. Wire this to `scene.onBeforeRender`, which three calls before it
   * collects what to draw.
   */
  beforeRender(camera: PoseLike) {
    if (!this.enabled || !this.decided) return
    const p = camera.position
    const dx = p.x - this.px
    const dy = p.y - this.py
    const dz = p.z - this.pz
    if (dx * dx + dy * dy + dz * dz > CUT_JUMP_SQ) {
      this.pass(camera)
      return
    }
    const q = camera.quaternion
    const fx = -2 * (q.x * q.z + q.w * q.y)
    const fy = 2 * (q.w * q.x - q.y * q.z)
    const fz = 2 * (q.x * q.x + q.y * q.y) - 1
    if (fx * this.fx + fy * this.fy + fz * this.fz < CUT_TURN_COS) this.pass(camera)
  }

  private pass(camera: PoseLike) {
    const p = camera.position
    const q = camera.quaternion
    // The camera looks down its own −Z: rotate (0, 0, −1) by the quaternion.
    // Read from the quaternion, not matrixWorld — after a teleport the pose
    // has been written and the matrix has not been rebuilt yet.
    const fx = -2 * (q.x * q.z + q.w * q.y)
    const fy = 2 * (q.w * q.x - q.y * q.z)
    const fz = 2 * (q.x * q.x + q.y * q.y) - 1
    this.px = p.x
    this.py = p.y
    this.pz = p.z
    this.fx = fx
    this.fy = fy
    this.fz = fz
    this.decided = true

    const far = this.fogFar
    let hidden = 0
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i]
      const dx = e.x - p.x
      const dy = e.y - p.y
      const dz = e.z - p.z
      // Depth of the sphere's NEAREST point along the view axis — the same
      // quantity the fog shader interpolates, taken at its most generous.
      let visible = visibleThroughFog(e.target.visible, dx * fx + dy * fy + dz * fz - e.radius, far)
      if (!visible && e.keepWithin > 0) {
        const reach = e.keepWithin + e.radius
        if (dx * dx + dy * dy + dz * dz < reach * reach) visible = true
      }
      if (!visible && e.keepWhile !== null && e.keepWhile()) visible = true
      if (e.target.visible !== visible) e.target.visible = visible
      if (!visible) hidden++
    }
    this.hiddenNow = hidden
  }

  /** How many things are registered, and how many of them the last pass left switched off. */
  get registered(): number {
    return this.entries.length
  }
  get hidden(): number {
    return this.hiddenNow
  }
}

/**
 * The game's one instance. A module singleton because the things that register
 * are built by different systems (City its boards, Scenery its crossing) and
 * the thing that runs it is a third (Game); threading an instance through
 * three constructors would have bought nothing. `?draw=legacy` builds it
 * switched off: registrations are accepted and nothing is ever hidden.
 */
export const drawDistance = new DrawDistance(GFX.drawDistance)
