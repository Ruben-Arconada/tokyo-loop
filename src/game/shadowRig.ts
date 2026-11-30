/**
 * The sun's shadow rig: where the shadow box sits, how deep it is, how it
 * fades, and how often it is redrawn.
 *
 * Pure math and one string transform — no three import, no DOM — so the
 * native test runner can exercise exactly what DayNightCycle calls.
 *
 * ── Why any of this exists ──────────────────────────────────────────────────
 * Until 0.2.3 the box was ±300 units around the camera with a 0.5..3000 depth
 * range and a −0.0015 bias. Three adds the bias to NORMALISED depth, which is
 * linear in an orthographic camera: −0.0015 × 2999.5 = 4.5 world units along
 * the sun ray. Nothing lower than about four units cast a shadow at all and
 * every other shadow started up to 3.7 units away from the foot of its caster
 * — the "everything floats" look. On top of that, 600 units over 1024 texels
 * is 0.59 units per texel, re-centred on the camera every frame without ever
 * landing on a texel, so every shadow edge crawled as the train moved.
 *
 * ── What the numbers below buy ──────────────────────────────────────────────
 *   depth 2 × 450 = 900     → the same kind of bias is now 0.45 units
 *   box ±130 over 1024      → 0.25 units per texel in the cab
 *   centre on a 16-texel lattice → the map only ever moves by whole texels
 *
 * Every knob is gathered here on purpose: none of it could be looked at while
 * it was written (no browser), so the integrator tunes this block live.
 */

// ── Calibration ─────────────────────────────────────────────────────────────

/** Shadow map side, in texels. Certified at 1024 on the phone — not a tuning knob. */
export const SHADOW_MAP_SIZE = 1024

/**
 * Half-size of the orthographic box (world units) from the driver's seat.
 * 260 / 1024 = 0.254 units per texel: a fence, an eave and a platform edge
 * all resolve. Smaller is sharper but pulls the fade-out closer to the eye.
 */
export const SHADOW_BOX_CAB = 130
/**
 * Half-size for the exterior orbit and the platform CCTV. Wider because both
 * look DOWN at the scene from a distance and see more ground around the train
 * than the cab ever does; 400 / 1024 = 0.39 units per texel.
 */
export const SHADOW_BOX_WIDE = 200
/**
 * How far ahead of the driver's eye the cab box is centred (world units,
 * along the track). Everything the windscreen shows is in front, so a box
 * centred on the eye would spend half its texels on ground nobody can see:
 * with this lead the cab keeps 200 units of shadow ahead and 60 behind.
 */
export const SHADOW_CAB_LEAD = 70
/**
 * Half the depth range of the shadow camera, centred on the box (the light
 * itself sits `sunDistance` away). Casters further than this from the box
 * centre ALONG THE SUN RAY are clipped: with a low sun a tower more than 450
 * units toward it stops shadowing the box. Raising it costs bias precision
 * one for one (see SHADOW_BIAS).
 */
export const SHADOW_DEPTH_HALF = 450
/**
 * Depth bias, in normalised depth. World-space size = |bias| × 2 ×
 * SHADOW_DEPTH_HALF = 0.45 units along the sun ray. Casters draw their BACK
 * faces into the map (three's default shadowSide), so this only has to cover
 * depth quantisation and the PCF kernel, not self-shadowing of lit faces.
 */
export const SHADOW_BIAS = -0.0005
/**
 * Receiver offset along its own normal, in WORLD UNITS (three applies it to
 * worldPosition, unscaled). About two cab texels. This is the knob for acne
 * on curved, smooth-shaded receivers (the train body near its terminator);
 * raise it before touching SHADOW_BIAS, which detaches contact shadows.
 */
export const SHADOW_NORMAL_BIAS = 0.5
/**
 * The box centre only ever lands on multiples of this many texels (per light
 * axis), so the map slides over the world in whole texels and static shadow
 * edges stop crawling. 16 texels = 4.06 units in the cab: coarse enough that
 * float error can never straddle a texel, fine enough that the box never
 * trails the camera by more than 2.9 units.
 */
export const SHADOW_SNAP_TEXELS = 16
/**
 * Where the shadow starts dissolving toward the faces of the box, as a
 * fraction of the half-size (Chebyshev distance in light space; 1 = the
 * face). Without it the box ends in a hard line where shadows simply stop.
 * All SIX faces: with the sun under ~16° the ground leaves the box through
 * its near and far planes (130·cot(el) > SHADOW_DEPTH_HALF) before it
 * reaches the sides, and that cut would be just as hard.
 */
export const SHADOW_EDGE_FADE_START = 0.82
/**
 * Overcast range over which sun shadows dissolve. The upper bound IS the
 * `castShadow` cut in DayNightCycle (overcast < 0.55): intensity reaches zero
 * exactly where the pass is switched off, so nothing pops.
 */
export const SHADOW_OVERCAST_FADE: readonly [number, number] = [0.25, 0.55]
/**
 * Sun elevation range (degrees, the clock's own elevation) over which shadows
 * fade in at dawn and out at dusk. The lower bound IS the other half of the
 * `castShadow` cut (elevation > −2).
 */
export const SHADOW_HORIZON_FADE: readonly [number, number] = [-2, 4]
/**
 * PCF radius in texels: tight under a high sun, wide once the light drops
 * below `lowDeg` so long shadows go soft the way they do at golden hour.
 * A uniform — changing it never recompiles anything.
 */
export const SHADOW_RADIUS = { high: 1.5, low: 3, lowDeg: 15, highDeg: 30 } as const

/** The 0.2.3 rig, kept verbatim behind `?shadow=legacy` for A/B. */
export const SHADOW_LEGACY = { box: 300, far: 3000, bias: -0.0015 } as const

// ── Box ─────────────────────────────────────────────────────────────────────

/** `cab` = the driver's eye; `wide` = exterior orbit and platform CCTV. */
export type ShadowView = 'cab' | 'wide'

export interface Vec3Like {
  x: number
  y: number
  z: number
}

export function shadowBoxHalf(view: ShadowView): number {
  return view === 'cab' ? SHADOW_BOX_CAB : SHADOW_BOX_WIDE
}

/** World units covered by one shadow texel. */
export function shadowTexelSize(view: ShadowView): number {
  return (shadowBoxHalf(view) * 2) / SHADOW_MAP_SIZE
}

/** World-space pitch of the lattice the box centre snaps to. */
export function shadowSnapStep(view: ShadowView): number {
  return shadowTexelSize(view) * SHADOW_SNAP_TEXELS
}

// ── Light space ─────────────────────────────────────────────────────────────

/**
 * The shadow camera's own right/up axes for a unit vector pointing TOWARD the
 * sun. `up` is perpendicular to `sunDir` by construction, and the caller
 * hands it to the shadow camera as its `up`: three rebuilds the camera basis
 * with lookAt() every time it renders the map, and with the default world-up
 * that basis is undefined at the zenith (the legacy sun path passes straight
 * through it at 12:00) and merely EQUAL to this one elsewhere. Feeding it
 * back makes the two agree always, which is the whole precondition for
 * snapping to texels.
 */
export function shadowAxes(sunDir: Vec3Like, right: Vec3Like, up: Vec3Like): void {
  const h = Math.hypot(sunDir.x, sunDir.z)
  if (h > 0) {
    right.x = sunDir.z / h
    right.y = 0
    right.z = -sunDir.x / h
  } else {
    // Dead overhead: every horizontal axis is as good as any other.
    right.x = 1
    right.y = 0
    right.z = 0
  }
  // up = sunDir × right
  up.x = sunDir.y * right.z - sunDir.z * right.y
  up.y = sunDir.z * right.x - sunDir.x * right.z
  up.z = sunDir.x * right.y - sunDir.y * right.x
}

/**
 * Moves `focus` to the nearest point of the texel lattice, across the light's
 * right/up axes only (depth along the ray is left alone — it does not move a
 * texel).
 *
 * The lattice is anchored at `anchor`, and the caller passes the PREVIOUS
 * result back in. That detail is what makes the snap worth having. Anchoring
 * at the world origin looks equivalent and is not: the ring sits ~2000 units
 * from the origin and the sun never stops turning (0.1–1.2°/s of game
 * clock), so a lattice pinned to the origin swings through the scene at
 * |position| × rotation — a texel or two PER FRAME for most of the day — and
 * every edge boils even with the train parked. Anchored one step behind the
 * camera, a point r units from the box centre only sees r × rotation: a few
 * thousandths of a texel at the centre and ~0.15 at the rim, which is the
 * sun genuinely moving and nothing a snap could or should remove.
 *
 * `out` may be the same object as `anchor` (and should be); it must not be
 * `focus`.
 */
export function snapShadowCenter(focus: Vec3Like, anchor: Vec3Like, right: Vec3Like, up: Vec3Like, step: number, out: Vec3Like): void {
  const dx = focus.x - anchor.x
  const dy = focus.y - anchor.y
  const dz = focus.z - anchor.z
  if (!(step > 0) || !Number.isFinite(dx + dy + dz)) {
    out.x = focus.x
    out.y = focus.y
    out.z = focus.z
    return
  }
  const u = dx * right.x + dy * right.y + dz * right.z
  const v = dx * up.x + dy * up.y + dz * up.z
  // What is left over after stepping whole lattice cells toward the focus.
  const ru = u - Math.round(u / step) * step
  const rv = v - Math.round(v / step) * step
  out.x = focus.x - ru * right.x - rv * up.x
  out.y = focus.y - ru * right.y - rv * up.y
  out.z = focus.z - ru * right.z - rv * up.z
}

// ── Fades ───────────────────────────────────────────────────────────────────

function smoothstep(x: number, lo: number, hi: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

/**
 * `shadow.intensity` for the frame: 1 under a clear, risen sun, easing to 0
 * exactly at the two thresholds where DayNightCycle switches `castShadow`
 * off. The cut itself stays where it was — it is what keeps the night and
 * overcast programs free of shadow code — this only makes sure there is
 * nothing left on screen when it happens.
 */
export function shadowIntensityFor(elevationDeg: number, overcast: number): number {
  const clear = 1 - smoothstep(overcast, SHADOW_OVERCAST_FADE[0], SHADOW_OVERCAST_FADE[1])
  const risen = smoothstep(elevationDeg, SHADOW_HORIZON_FADE[0], SHADOW_HORIZON_FADE[1])
  return clear * risen
}

/** PCF radius (texels) for the LIGHT's real elevation — long shadows are soft shadows. */
export function shadowRadiusFor(lightElevationDeg: number): number {
  const t = smoothstep(lightElevationDeg, SHADOW_RADIUS.lowDeg, SHADOW_RADIUS.highDeg)
  return SHADOW_RADIUS.low + (SHADOW_RADIUS.high - SHADOW_RADIUS.low) * t
}

// ── Edge fade (shader chunk patch) ──────────────────────────────────────────

/** Left in the patched chunk so installing twice is a no-op. */
export const SHADOW_EDGE_FADE_MARK = '// japan-loop: shadow box edge fade'

const PCF_GET_SHADOW = 'float getShadow( sampler2DShadow shadowMap'
const GET_SHADOW_RETURN = 'return mix( 1.0, shadow, shadowIntensity );'

/**
 * Returns three's `shadowmap_pars_fragment` chunk with the PCF `getShadow`
 * easing to "lit" toward the faces of the shadow box — sides and depth —
 * or `null` if the chunk no longer has the shape this was written against
 * (three 0.185.1). By the `return`, shadowCoord is already divided by w and
 * sits in 0..1 on all three axes inside the box.
 *
 * Only the first `return` after the PCF signature is touched: the same line
 * closes the VSM, basic and point-light variants further down, and none of
 * those is the function a directional light under PCFShadowMap compiles.
 * +3 ALU per shadowed fragment, no extra texture read, and none of it exists
 * in a program built without shadows — the night path is byte-for-byte what
 * the preprocessor already produced.
 */
export function patchShadowEdgeFade(chunk: string, fadeStart: number = SHADOW_EDGE_FADE_START): string | null {
  if (chunk.includes(SHADOW_EDGE_FADE_MARK)) return chunk
  const fn = chunk.indexOf(PCF_GET_SHADOW)
  if (fn < 0) return null
  const ret = chunk.indexOf(GET_SHADOW_RETURN, fn)
  if (ret < 0) return null
  const fade = [
    SHADOW_EDGE_FADE_MARK,
    '\t\t\tvec3 jlShadowEdge = abs( shadowCoord.xyz * 2.0 - 1.0 );',
    `\t\t\tshadow = mix( shadow, 1.0, smoothstep( ${fadeStart.toFixed(4)}, 1.0, max( jlShadowEdge.x, max( jlShadowEdge.y, jlShadowEdge.z ) ) ) );`,
    '\t\t\t',
  ].join('\n')
  return chunk.slice(0, ret) + fade + chunk.slice(ret)
}

/**
 * Installs the edge fade into a ShaderChunk table (pass `THREE.ShaderChunk`).
 * Must run before the first shadow-receiving program is compiled; programs
 * built earlier keep the hard edge. Returns false — and leaves the chunk
 * alone — if the anchor is gone, so a three upgrade degrades to a visible
 * hard edge instead of a broken shader.
 */
export function installShadowEdgeFade(chunks: { shadowmap_pars_fragment: string }): boolean {
  const patched = patchShadowEdgeFade(chunks.shadowmap_pars_fragment)
  if (patched === null) return false
  chunks.shadowmap_pars_fragment = patched
  return true
}

// ── Cadence (`?shadowStride=N`, off by default) ─────────────────────────────

/** 1 = redraw the map every frame (the default); 2..8 = every Nth frame in the cab. */
export function parseShadowStride(raw: string | null | undefined): number {
  if (!raw) return 1
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n >= 2 && n <= 8 ? n : 1
}

export interface ShadowCadence {
  /** Frames since the map was last redrawn. */
  framesSince: number
  /** Whether the sun was casting on the previous frame. */
  wasCasting: boolean
  /** View the last redraw was made for; null before the first one. */
  view: ShadowView | null
  /** Box centre of the last redraw. */
  x: number
  y: number
  z: number
}

export function makeShadowCadence(): ShadowCadence {
  return { framesSince: 0, wasCasting: false, view: null, x: 0, y: 0, z: 0 }
}

/**
 * Whether the shadow map must be redrawn this frame under a stride of N.
 * Mutates `state`.
 *
 * Skipping is only ever safe in the cab, where the consist is hidden and so
 * every caster is static: the old map and its matrix stay coherent with each
 * other, and with the centre on a lattice the picture does not change. The
 * exterior and the CCTV watch the one moving caster — the train — so they
 * redraw every frame. A redraw is also forced whenever the sun starts casting
 * again, the view changes, or the box has jumped (teleport, probe leg).
 */
export function shadowRefreshDue(state: ShadowCadence, stride: number, view: ShadowView, casting: boolean, center: Vec3Like): boolean {
  if (!casting) {
    state.wasCasting = false
    return false
  }
  state.framesSince++
  const half = shadowBoxHalf(view)
  const jumped =
    Math.abs(center.x - state.x) > half * 0.25 ||
    Math.abs(center.y - state.y) > half * 0.25 ||
    Math.abs(center.z - state.z) > half * 0.25
  const due = stride <= 1 || view === 'wide' || !state.wasCasting || view !== state.view || jumped || state.framesSince >= stride
  state.wasCasting = true
  if (due) {
    state.framesSince = 0
    state.view = view
    state.x = center.x
    state.y = center.y
    state.z = center.z
  }
  return due
}
