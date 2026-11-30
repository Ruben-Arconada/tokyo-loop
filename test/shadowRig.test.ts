import * as THREE from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SHADOW_BIAS,
  SHADOW_DEPTH_HALF,
  SHADOW_EDGE_FADE_MARK,
  SHADOW_LEGACY,
  SHADOW_MAP_SIZE,
  SHADOW_SNAP_TEXELS,
  installShadowEdgeFade,
  makeShadowCadence,
  parseShadowStride,
  patchShadowEdgeFade,
  shadowAxes,
  shadowBoxHalf,
  shadowIntensityFor,
  shadowRadiusFor,
  shadowRefreshDue,
  shadowSnapStep,
  shadowTexelSize,
  snapShadowCenter,
  type ShadowView,
} from '../src/game/shadowRig.ts'

// ————————————————————————————————————————————————————————————————
// The sun's shadow rig. Nothing here can be looked at from a test runner, so
// these pin the arithmetic the picture depends on — each one against the
// specific way the 0.2.3 rig (or the obvious first attempt at fixing it) was
// wrong.
// ————————————————————————————————————————————————————————————————

const v = (x = 0, y = 0, z = 0) => ({ x, y, z })
const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z

/** Unit vector toward a sun at the given elevation/azimuth, the way DayNightCycle builds it. */
function sunAt(elevationDeg: number, azimuthDeg: number) {
  const e = (elevationDeg * Math.PI) / 180
  const a = (azimuthDeg * Math.PI) / 180
  return v(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a))
}

test('the depth bias is worth less than half a unit of world, not four and a half', () => {
  // Three adds the bias to normalised depth; in an orthographic camera that
  // is a plain fraction of far − near.
  const world = Math.abs(SHADOW_BIAS) * 2 * SHADOW_DEPTH_HALF
  assert.ok(world <= 0.5, `bias = ${world} world units along the sun ray`)
  // The rig this replaces, by the same sum: nothing under ~4 units tall could
  // shadow the ground at all.
  const legacy = Math.abs(SHADOW_LEGACY.bias) * (SHADOW_LEGACY.far - 0.5)
  assert.ok(legacy > 4, `legacy bias = ${legacy}`)
})

test('a texel is a quarter unit in the cab and never coarser than the old rig', () => {
  assert.ok(Math.abs(shadowTexelSize('cab') - 260 / SHADOW_MAP_SIZE) < 1e-12)
  assert.ok(shadowTexelSize('cab') < 0.26)
  const legacyTexel = (SHADOW_LEGACY.box * 2) / SHADOW_MAP_SIZE
  for (const view of ['cab', 'wide'] as ShadowView[]) assert.ok(shadowTexelSize(view) < legacyTexel, view)
  // The snap lattice is a whole number of texels by construction.
  assert.equal(shadowSnapStep('wide') / shadowTexelSize('wide'), SHADOW_SNAP_TEXELS)
})

test('the light axes are an orthonormal frame around the sun, at every hour including the zenith', () => {
  const right = v()
  const up = v()
  for (const [el, az] of [[83, 121], [45, 132], [5, 112], [-20, 140], [90, 124], [89.999999, 124], [33, 300]]) {
    const dir = sunAt(el, az)
    shadowAxes(dir, right, up)
    const msg = `el ${el} az ${az}`
    assert.ok(Math.abs(dot(right, right) - 1) < 1e-9, msg)
    assert.ok(Math.abs(dot(up, up) - 1) < 1e-9, msg)
    assert.ok(Math.abs(dot(right, up)) < 1e-9, msg)
    assert.ok(Math.abs(dot(right, dir)) < 1e-9, msg)
    assert.ok(Math.abs(dot(up, dir)) < 1e-9, msg)
    assert.equal(right.y, 0, `${msg}: right stays horizontal`)
    assert.ok(up.y >= 0, `${msg}: up points up`)
  }
})

test("handing `up` to the shadow camera makes three's own basis the one we snapped along", () => {
  // This is the hinge of the texel snap: three rebuilds the shadow camera
  // with lookAt() and we never see that matrix. If its right/up were not
  // ours, we would be snapping along axes the map does not have.
  const right = v()
  const up = v()
  const m = new THREE.Matrix4()
  const x = new THREE.Vector3()
  const y = new THREE.Vector3()
  const z = new THREE.Vector3()
  const center = new THREE.Vector3(1840.5, 3.15, -960.25)
  for (const [el, az] of [[83, 121], [45, 132], [5, 112], [90, 124], [33, 300]]) {
    const dir = sunAt(el, az)
    shadowAxes(dir, right, up)
    const eye = center.clone().addScaledVector(new THREE.Vector3(dir.x, dir.y, dir.z), 2000)
    m.lookAt(eye, center, new THREE.Vector3(up.x, up.y, up.z))
    m.extractBasis(x, y, z)
    assert.ok(x.distanceTo(new THREE.Vector3(right.x, right.y, right.z)) < 1e-6, `right, el ${el}`)
    assert.ok(y.distanceTo(new THREE.Vector3(up.x, up.y, up.z)) < 1e-6, `up, el ${el}`)
  }
})

test('the snapped centre stays within half a lattice step of the focus and keeps its depth', () => {
  const dir = sunAt(52, 131)
  const right = v()
  const up = v()
  shadowAxes(dir, right, up)
  const step = shadowSnapStep('cab')
  const anchor = v(1200, 0, -400)
  const out = v()
  for (let i = 0; i < 200; i++) {
    const focus = v(1200 + i * 7.3, 3.15 + Math.sin(i) * 20, -400 + i * 2.9)
    snapShadowCenter(focus, anchor, right, up, step, out)
    const d = v(out.x - focus.x, out.y - focus.y, out.z - focus.z)
    assert.ok(Math.abs(dot(d, right)) <= step / 2 + 1e-9)
    assert.ok(Math.abs(dot(d, up)) <= step / 2 + 1e-9)
    assert.ok(Math.abs(dot(d, dir)) < 1e-9, 'depth along the ray is not snapped')
  }
})

test('under a still sun the box only ever moves by whole texels', () => {
  // The property that stops shadow edges crawling as the train moves. The
  // 0.2.3 rig centred the box on the camera itself: every frame a new
  // sub-texel phase.
  const dir = sunAt(47, 128)
  const right = v()
  const up = v()
  shadowAxes(dir, right, up)
  for (const view of ['cab', 'wide'] as ShadowView[]) {
    const texel = shadowTexelSize(view)
    const step = shadowSnapStep(view)
    const center = v(2010.3, 3.15, 377.7) // the anchor is fed back, as DayNightCycle does
    snapShadowCenter(v(2010.3, 3.15, 377.7), center, right, up, step, center)
    const first = { ...center }
    let moved = 0
    for (let frame = 1; frame <= 600; frame++) {
      // 30 units/s at 60 fps, on a gentle curve and a climb.
      const focus = v(2010.3 + frame * 0.5, 3.15 + frame * 0.02, 377.7 + Math.sin(frame / 90) * 40)
      const before = { ...center }
      snapShadowCenter(focus, center, right, up, step, center)
      if (center.x !== before.x || center.z !== before.z) moved++
      const off = v(center.x - first.x, center.y - first.y, center.z - first.z)
      for (const axis of [right, up]) {
        const texels = dot(off, axis) / texel
        assert.ok(Math.abs(texels - Math.round(texels)) < 1e-6, `${view}: ${texels} texels off the lattice at frame ${frame}`)
        assert.ok(Math.abs(texels / SHADOW_SNAP_TEXELS - Math.round(texels / SHADOW_SNAP_TEXELS)) < 1e-6)
      }
    }
    assert.ok(moved > 10, `${view}: the box did follow the train (${moved} jumps)`)
  }
})

test('a turning sun does not drag the lattice across a parked train', () => {
  // The ring sits ~2000 units from the world origin and the sun turns up to
  // 1.2°/s of game clock. Snapping to a lattice anchored at the ORIGIN looks
  // identical on paper and swings that lattice through the scene by
  // |position| × rotation every frame — the "obvious" implementation, kept
  // below as the control this test must tell apart.
  const focus = v(-1850, 71.15, 1320)
  const right = v()
  const up = v()
  const step = shadowSnapStep('cab')
  const texel = shadowTexelSize('cab')
  const center = v(focus.x - 1.3, focus.y, focus.z + 0.9) // parked after having moved: not exactly on the eye
  const naive = v()
  const origin = v()
  // Where the parked eye sits inside its lattice cell, in light space. How
  // far that moves between frames is how far every texel slid over the world
  // around it. Wrapped to ±half a cell so a whole-cell hop (16 texels, no
  // texel moves) does not count.
  const phase = (c: { x: number; y: number; z: number }) => {
    const d = v(focus.x - c.x, focus.y - c.y, focus.z - c.z)
    return [dot(d, right), dot(d, up)]
  }
  const slid = (a: number[], b: number[]) => {
    const wrap = (x: number) => x - Math.round(x / step) * step
    return Math.hypot(wrap(a[0] - b[0]), wrap(a[1] - b[1])) / texel
  }
  let worst = 0
  let worstNaive = 0
  let prev: number[] | null = null
  let prevNaive: number[] | null = null
  for (let frame = 0; frame < 600; frame++) {
    // 16:00 on the legacy path: elevation falling ~1°/s, azimuth creeping.
    const dir = sunAt(45 - frame * (1 / 60), 132 + frame * (0.1 / 60))
    shadowAxes(dir, right, up)
    snapShadowCenter(focus, center, right, up, step, center)
    snapShadowCenter(focus, origin, right, up, step, naive)
    const now = phase(center)
    const nowNaive = phase(naive)
    if (prev) worst = Math.max(worst, slid(now, prev))
    if (prevNaive) worstNaive = Math.max(worstNaive, slid(nowNaive, prevNaive))
    prev = now
    prevNaive = nowNaive
  }
  assert.ok(worst < 0.02, `the lattice slid ${worst} texels under a parked train in one frame`)
  assert.ok(worstNaive > 1, `control: an origin-anchored lattice slides ${worstNaive} texels per frame`)
})

test('degenerate input falls back to the unsnapped focus instead of NaN', () => {
  const out = v()
  snapShadowCenter(v(1, 2, 3), v(), v(1, 0, 0), v(0, 1, 0), 0, out)
  assert.deepEqual(out, v(1, 2, 3))
  snapShadowCenter(v(1, 2, 3), v(Number.NaN, 0, 0), v(1, 0, 0), v(0, 1, 0), 4, out)
  assert.deepEqual(out, v(1, 2, 3))
})

test('shadows are gone before castShadow is cut, on both thresholds', () => {
  // DayNightCycle: castShadow = elevation > −2 && overcast < 0.55. That cut
  // must stay (it keeps the night program free of shadow code), so the
  // intensity has to reach zero exactly there or the pass pops off.
  for (let el = -10; el <= 90; el += 0.5) {
    for (let o = 0; o <= 1.2; o += 0.05) {
      const casting = el > -2 && o < 0.55
      const i = shadowIntensityFor(el, o)
      assert.ok(i >= 0 && i <= 1)
      if (!casting) assert.equal(i, 0, `el ${el} overcast ${o}`)
    }
  }
  assert.equal(shadowIntensityFor(60, 0), 1)
  assert.ok(shadowIntensityFor(-1.99, 0) < 1e-3, 'continuous into the horizon cut')
  assert.ok(shadowIntensityFor(60, 0.5499) < 1e-3, 'continuous into the overcast cut')
  // …and it is a dissolve, not a step.
  const half = shadowIntensityFor(60, 0.4)
  assert.ok(half > 0.2 && half < 0.8, `${half}`)
  assert.ok(shadowIntensityFor(60, 0.3) > shadowIntensityFor(60, 0.4))
  assert.ok(shadowIntensityFor(1, 0) < shadowIntensityFor(3, 0))
})

test('long shadows are soft shadows', () => {
  assert.equal(shadowRadiusFor(80), 1.5)
  assert.equal(shadowRadiusFor(5), 3)
  const mid = shadowRadiusFor(22)
  assert.ok(mid > 1.5 && mid < 3)
})

test("the edge fade lands in three's PCF getShadow and nowhere else", () => {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment
  const RETURN = 'return mix( 1.0, shadow, shadowIntensity );'
  const patched = patchShadowEdgeFade(chunk)
  // null here means three changed the chunk under us: the fade is silently
  // gone in the game and this is the only place that says so.
  assert.ok(patched !== null, 'three no longer has the PCF getShadow this patch was written for')
  assert.equal(patched.split(SHADOW_EDGE_FADE_MARK).length - 1, 1)
  const mark = patched.indexOf(SHADOW_EDGE_FADE_MARK)
  assert.ok(mark > patched.indexOf('float getShadow( sampler2DShadow shadowMap'), 'after the PCF signature')
  assert.ok(mark < patched.indexOf('SHADOWMAP_TYPE_VSM'), 'before the VSM variant')
  // The fade is the last thing before that function's return…
  assert.ok(patched.indexOf(RETURN, mark) - mark < 300)
  // …and no return was added, removed or duplicated.
  assert.equal(patched.split(RETURN).length, chunk.split(RETURN).length)
  assert.equal(patched.length - chunk.length, patched.indexOf(RETURN, mark) - chunk.indexOf(RETURN, chunk.indexOf('float getShadow( sampler2DShadow shadowMap')))
  // Sides AND depth: under a low sun the ground leaves the box through its
  // near/far planes first.
  assert.match(patched, /vec3 jlShadowEdge = abs\( shadowCoord\.xyz \* 2\.0 - 1\.0 \);/)
  assert.match(patched, /smoothstep\( 0\.8200, 1\.0, max\( jlShadowEdge\.x, max\( jlShadowEdge\.y, jlShadowEdge\.z \) \) \)/)
})

test('installing the fade twice changes nothing, and a foreign chunk is left alone', () => {
  const chunks = { shadowmap_pars_fragment: THREE.ShaderChunk.shadowmap_pars_fragment }
  assert.equal(installShadowEdgeFade(chunks), true)
  const once = chunks.shadowmap_pars_fragment
  assert.equal(installShadowEdgeFade(chunks), true)
  assert.equal(chunks.shadowmap_pars_fragment, once)

  const foreign = { shadowmap_pars_fragment: 'float getShadow( sampler2D shadowMap ) { return 1.0; }' }
  assert.equal(installShadowEdgeFade(foreign), false)
  assert.equal(foreign.shadowmap_pars_fragment, 'float getShadow( sampler2D shadowMap ) { return 1.0; }')
  assert.equal(patchShadowEdgeFade('nothing to see'), null)
})

test('the stride is off unless asked for, and only whole strides 2..8 count', () => {
  assert.equal(parseShadowStride(null), 1)
  assert.equal(parseShadowStride(''), 1)
  assert.equal(parseShadowStride('2'), 2)
  assert.equal(parseShadowStride('8'), 8)
  assert.equal(parseShadowStride('1'), 1)
  assert.equal(parseShadowStride('9'), 1)
  assert.equal(parseShadowStride('-3'), 1)
  assert.equal(parseShadowStride('abc'), 1)
})

test('with a stride the cab skips frames; the views that watch the train never do', () => {
  const at = v(100, 3, 100)
  const cab = makeShadowCadence()
  const cabFrames = Array.from({ length: 8 }, () => shadowRefreshDue(cab, 2, 'cab', true, at))
  assert.deepEqual(cabFrames, [true, false, true, false, true, false, true, false])

  const wide = makeShadowCadence()
  assert.ok(Array.from({ length: 8 }, () => shadowRefreshDue(wide, 4, 'wide', true, at)).every(Boolean))

  const off = makeShadowCadence()
  assert.ok(Array.from({ length: 8 }, () => shadowRefreshDue(off, 1, 'cab', true, at)).every(Boolean))
})

test('a stride never leaves a stale map across a cut', () => {
  const c = makeShadowCadence()
  const at = v(100, 3, 100)
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, at), true, 'first frame')
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, at), false)
  // Night, or a closed sky: nothing to draw, and nothing counted as drawn.
  assert.equal(shadowRefreshDue(c, 4, 'cab', false, at), false)
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, at), true, 'sun back: redraw at once')
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, at), false)
  // Teleport (probe leg, station jump): the old map shows another place.
  const far = v(100 + shadowBoxHalf('cab'), 3, 100)
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, far), true, 'box jumped')
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, far), false)
  // Camera change: a different box altogether.
  assert.equal(shadowRefreshDue(c, 4, 'wide', true, far), true)
  assert.equal(shadowRefreshDue(c, 4, 'cab', true, far), true, 'back to the cab')
})
